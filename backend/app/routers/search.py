from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.database import get_db
from app.schemas.search import SearchRequest, SearchResponse
from app.services.search_service import search_service
from app.middleware.auth_middleware import get_current_user
from app.models.user import User
from app.routers.analyze import map_analysis_to_schema

router = APIRouter(prefix="/search", tags=["search"])

@router.post("", response_model=SearchResponse)
async def search_emails(
    payload: SearchRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    try:
        filters = payload.filters.dict() if payload.filters else None
        results = await search_service.search(
            db, 
            str(current_user.id), 
            payload.query, 
            filters, 
            payload.top_k
        )
        data = [map_analysis_to_schema(r) for r in results]
        return SearchResponse(data=data)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Semantic search query failed: {str(e)}"
        )
