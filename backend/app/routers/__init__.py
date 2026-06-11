from app.routers.auth import router as auth_router
from app.routers.analyze import router as analyze_router
from app.routers.search import router as search_router
from app.routers.analytics import router as analytics_router

__all__ = ["auth_router", "analyze_router", "search_router", "analytics_router"]
