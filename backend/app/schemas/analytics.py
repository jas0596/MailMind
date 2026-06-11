from pydantic import BaseModel
from typing import Dict, Any, List

class AnalyticsSummaryData(BaseModel):
    total_emails: int
    high_priority_count: int
    pending_actions_count: int
    active_deadlines_count: int

class AnalyticsSummaryResponse(BaseModel):
    status: str = "success"
    data: AnalyticsSummaryData

class CategoryBreakdownResponse(BaseModel):
    status: str = "success"
    data: Dict[str, int]  # category name -> count

class TimelineDataPoint(BaseModel):
    date: str  # YYYY-MM-DD
    total: int
    high: int
    medium: int
    low: int

class AnalyticsTimelineResponse(BaseModel):
    status: str = "success"
    data: List[TimelineDataPoint]
