from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List
from app.database import get_db
from app.schemas.email import EmailAnalyzeRequest, BatchEmailAnalyzeRequest
from app.schemas.analysis import AnalysisResponse, AnalysisData, DeadlineInfo, SpamInfo, EntityInfo
from app.services.email_service import email_service
from app.middleware.auth_middleware import get_current_user
from app.models.user import User

router = APIRouter(prefix="/analyze", tags=["analyze"])

def map_analysis_to_schema(analysis) -> AnalysisData:
    """Helper to convert ORM model to response schema format"""
    return AnalysisData(
        message_id=analysis.message_id,
        gmail_message_id=analysis.message_id,  # For backward compatibility
        provider=analysis.email_provider,
        category=analysis.category,
        subcategory=analysis.subcategory,
        priority_score=analysis.priority_score,
        priority_level=analysis.priority_level,
        deadline=DeadlineInfo(
            date=analysis.deadline_date.strftime("%Y-%m-%d") if analysis.deadline_date else None,
            text=analysis.deadline_text
        ),
        action_items=analysis.action_items or [],
        summary=analysis.summary or "",
        why_it_matters=analysis.why_it_matters or "",
        spam=SpamInfo(
            is_spam=analysis.is_spam,
            confidence=analysis.spam_confidence or 0.0
        ),
        entities=EntityInfo(
            dates=analysis.entities.get("dates", []) if analysis.entities else [],
            organizations=analysis.entities.get("organizations", []) if analysis.entities else [],
            persons=analysis.entities.get("persons", []) if analysis.entities else [],
            locations=analysis.entities.get("locations", []) if analysis.entities else []
        ),
        analyzed_at=analysis.analyzed_at
    )

@router.post("", response_model=AnalysisResponse)
async def analyze_email(
    payload: EmailAnalyzeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    try:
        analysis = await email_service.analyze_email(db, str(current_user.id), payload)
        return AnalysisResponse(data=map_analysis_to_schema(analysis))
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Email analysis failed: {str(e)}"
        )

@router.post("/batch", response_model=List[AnalysisData])
async def analyze_emails_batch(
    payload: BatchEmailAnalyzeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    results = []
    for email in payload.emails:
        try:
            analysis = await email_service.analyze_email(db, str(current_user.id), email)
            results.append(map_analysis_to_schema(analysis))
        except Exception as e:
            # Continue batch processing even if one email fails
            print(f"[AnalyzeRouter] Batch item failed: {str(e)}")
            continue
    return results

@router.get("/{provider}/{msg_id}", response_model=AnalysisResponse)
async def get_cached_analysis(
    provider: str,
    msg_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    analysis = await email_service.get_cached_analysis(db, str(current_user.id), msg_id, provider.upper())
    if not analysis:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Analysis not cached for this message ID"
        )
    return AnalysisResponse(data=map_analysis_to_schema(analysis))
