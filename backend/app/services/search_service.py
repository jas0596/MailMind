import os
import faiss
import numpy as np
from sqlalchemy.orm import Session
from app.config import settings
from app.models.search_index import SearchIndex
from app.models.email_analysis import EmailAnalysis
# We'll import the embedder from app.ai.pipeline if needed
# But to avoid circular imports, we can directly import sentence-transformers or use pipeline
from sentence_transformers import SentenceTransformer

class SearchService:
    def __init__(self):
        self._embedder = None

    @property
    def embedder(self):
        if self._embedder is None:
            # Load embedder lazily to save startup memory
            self._embedder = SentenceTransformer(
                "BAAI/bge-small-en-v1.5",
                cache_folder=settings.MODEL_DIR
            )
        return self._embedder

    def _get_index_path(self, user_id: str) -> str:
        os.makedirs(settings.FAISS_INDEX_DIR, exist_ok=True)
        return os.path.join(settings.FAISS_INDEX_DIR, f"user_{user_id}.index")

    def _load_index(self, user_id: str):
        path = self._get_index_path(user_id)
        if os.path.exists(path):
            try:
                return faiss.read_index(path)
            except Exception as e:
                print(f"[SearchService] Error reading FAISS index: {str(e)}")
        
        # Create a new inner product flat index (384 dimensions for bge-small)
        return faiss.IndexFlatIP(384)

    def _save_index(self, user_id: str, index):
        path = self._get_index_path(user_id)
        faiss.write_index(index, path)

    async def add_to_index(self, db: Session, user_id: str, email_analysis_id: str, embedding: list):
        # Retrieve or initialize user's FAISS index
        index = self._load_index(user_id)
        
        # Embeddings need to be normalized for cosine similarity (IndexFlatIP)
        vec = np.array(embedding, dtype="float32").reshape(1, -1)
        faiss.normalize_L2(vec)
        
        # Append to index
        faiss_id = index.ntotal
        index.add(vec)
        
        # Save FAISS index file to disk
        self._save_index(user_id, index)

        # Record mapping in PostgreSQL
        search_record = SearchIndex(
            user_id=user_id,
            email_analysis_id=email_analysis_id,
            faiss_index_id=faiss_id
        )
        db.add(search_record)
        db.commit()

    async def search(self, db: Session, user_id: str, query: str, filters: dict = None, top_k: int = 10):
        # 1. Check if user has an index
        path = self._get_index_path(user_id)
        if not os.path.exists(path):
            return []

        index = self._load_index(user_id)
        if index.ntotal == 0:
            return []

        # 2. Embed the search query
        query_vec = self.embedder.encode(query, convert_to_numpy=True).reshape(1, -1)
        faiss.normalize_L2(query_vec)

        # 3. Retrieve candidates
        # Search for a higher candidate size to support post-filtering
        search_k = min(50, index.ntotal)
        scores, indices = index.search(query_vec, search_k)
        
        faiss_ids = [int(idx) for idx in indices[0] if idx != -1]
        if not faiss_ids:
            return []

        # 4. Query DB for email records
        # Map faiss_index_id back to email_analyses
        mappings = db.query(SearchIndex).filter(
            SearchIndex.user_id == user_id,
            SearchIndex.faiss_index_id.in_(faiss_ids)
        ).all()

        analysis_ids = [m.email_analysis_id for m in mappings]
        
        # Query matching email analyses
        query_db = db.query(EmailAnalysis).filter(
            EmailAnalysis.id.in_(analysis_ids)
        )

        # 5. Apply filters if present
        if filters:
            if filters.get("category"):
                query_db = query_db.filter(EmailAnalysis.category == filters["category"])
            if filters.get("priority_level"):
                query_db = query_db.filter(EmailAnalysis.priority_level == filters["priority_level"])
            if filters.get("date_from"):
                query_db = query_db.filter(EmailAnalysis.email_date >= filters["date_from"])
            if filters.get("date_to"):
                query_db = query_db.filter(EmailAnalysis.email_date <= filters["date_to"])

        results = query_db.all()

        # 6. Sort results based on the original FAISS search ranking order
        # Map analysis id to its original ranking index
        id_to_rank = {m.email_analysis_id: faiss_ids.index(m.faiss_index_id) for m in mappings}
        results.sort(key=lambda x: id_to_rank.get(x.id, 999))

        return results[:top_k]

search_service = SearchService()
