from pydantic import BaseModel
from typing import Optional, List, Dict, Any
from app.schemas.analysis import AnalysisData

class SearchFilters(BaseModel):
    category: Optional[str] = None
    priority_level: Optional[str] = None
    date_from: Optional[str] = None  # YYYY-MM-DD
    date_to: Optional[str] = None    # YYYY-MM-DD

class SearchRequest(BaseModel):
    query: str
    filters: Optional[SearchFilters] = None
    top_k: Optional[int] = 10

class SearchResponse(BaseModel):
    status: str = "success"
    data: List[AnalysisData]
