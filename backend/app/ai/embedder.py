from app.config import settings
import numpy as np
import hashlib

class Embedder:
    def __init__(self):
        self._model = None

    @property
    def model(self):
        if self._model is None and not settings.LAZY_LOAD_LARGE_MODELS:
            self._init_model()
        return self._model

    def _init_model(self):
        import os
        if os.environ.get("MAILMIND_SKIP_MODEL_DOWNLOAD"):
            self._model = False
            return
        try:
            from sentence_transformers import SentenceTransformer
            self._model = SentenceTransformer(
                "BAAI/bge-small-en-v1.5",
                cache_folder=settings.MODEL_DIR
            )
        except Exception as e:
            print(f"[Embedder] Failed to load BGE embedder model: {str(e)}. Using fallback.")
            self._model = False

    async def generate(self, text: str) -> list:
        if self._model is None:
            self._init_model()

        if self._model:
            try:
                # bge-small returns a 384-dimensional vector
                embedding = self._model.encode(text, convert_to_numpy=True)
                return embedding.tolist()
            except Exception as e:
                print(f"[Embedder] Model inference error: {str(e)}")

        # Heuristics Fallback (deterministic hash to 384 dimensions)
        # It allows adding items to FAISS and searching them deterministically!
        embedding = []
        for i in range(384):
            # Generate a pseudo-random float between -0.1 and 0.1 for this dimension based on string hash
            h = hashlib.sha256(f"{text}_{i}".encode("utf-8")).hexdigest()
            val = (int(h[:8], 16) / 4294967295.0) * 0.2 - 0.1
            embedding.append(val)
            
        # L2 Normalize the mock vector
        norm = np.linalg.norm(embedding)
        if norm > 0:
            embedding = (np.array(embedding) / norm).tolist()
            
        return embedding

embedder = Embedder()
