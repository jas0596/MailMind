from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.database import get_db
from app.schemas.analytics import AnalyticsSummaryResponse, CategoryBreakdownResponse, AnalyticsTimelineResponse
from app.services.analytics_service import analytics_service
from app.middleware.auth_middleware import get_current_user
from app.models.user import User

router = APIRouter(prefix="/analytics", tags=["analytics"])

@router.get("/summary", response_model=AnalyticsSummaryResponse)
async def get_analytics_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    try:
        data = await analytics_service.get_summary(db, str(current_user.id))
        return AnalyticsSummaryResponse(data=data)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch analytics summary: {str(e)}"
        )

@router.get("/categories", response_model=CategoryBreakdownResponse)
async def get_category_breakdown(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    try:
        data = await analytics_service.get_category_breakdown(db, str(current_user.id))
        return CategoryBreakdownResponse(data=data)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch category breakdown: {str(e)}"
        )

@router.get("/timeline", response_model=AnalyticsTimelineResponse)
async def get_analytics_timeline(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    try:
        data = await analytics_service.get_timeline(db, str(current_user.id))
        return AnalyticsTimelineResponse(data=data)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch timeline: {str(e)}"
        )
