from pydantic import BaseModel
from typing import Optional, List, Dict, Any
from datetime import datetime

class DeadlineInfo(BaseModel):
    date: Optional[str] = None  # ISO format YYYY-MM-DD
    text: Optional[str] = None  # Text phrase like "Due next Friday"

class SpamInfo(BaseModel):
    is_spam: bool = False
    confidence: float = 0.0

class EntityInfo(BaseModel):
    dates: List[str] = []
    organizations: List[str] = []
    persons: List[str] = []
    locations: List[str] = []

class AnalysisData(BaseModel):
    message_id: str
    gmail_message_id: Optional[str] = None  # For backward compatibility
    provider: str = "GMAIL"
    category: str
    subcategory: Optional[str] = None
    priority_score: int
    priority_level: str
    deadline: Optional[DeadlineInfo] = None
    action_items: List[str] = []
    summary: str
    why_it_matters: str
    spam: SpamInfo
    entities: EntityInfo
    analyzed_at: datetime

    class Config:
        from_attributes = True

class AnalysisResponse(BaseModel):
    status: str = "success"
    data: AnalysisData
