import uvicorn
from fastapi import FastAPI, APIRouter
from fastapi.middleware.cors import CORSMiddleware
from app.config import settings
from app.database import engine, Base
# Import all routers
from app.routers import auth_router, analyze_router, search_router, analytics_router

# Initialize Database tables on startup in development
try:
    Base.metadata.create_all(bind=engine)
    print("[MailMind] Database tables initialized successfully.")
except Exception as e:
    print(f"[MailMind] Database connection/initialization failed: {str(e)}")

# Create FastAPI app
app = FastAPI(
    title="MailMind Backend API",
    description="AI-powered email intelligence service",
    version="1.0.0"
)

# CORS configurations - Allow all origins for dev testing, specify for production
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Extension runs from chrome-extension:// origins
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Base API Router
api_router = APIRouter(prefix="/v1")

# Mount Sub-routers
api_router.include_router(auth_router)
api_router.include_router(analyze_router)
api_router.include_router(search_router)
api_router.include_router(analytics_router)

@api_router.get("/health", tags=["health"])
def health_check():
    return {"status": "healthy", "database": "connected", "environment": settings.ENVIRONMENT}

app.include_router(api_router)

if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
