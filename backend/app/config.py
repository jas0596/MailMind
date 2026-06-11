import os
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    ENVIRONMENT: str = "development"
    JWT_SECRET_KEY: str = "supersecretjwtkeyforlocaldevelopmentonlymailmind2026"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440
    
    DATABASE_URL: str = "postgresql://postgres:postgres@localhost:5432/mailmind"
    
    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""
    
    MODEL_DIR: str = "models/cache"
    FAISS_INDEX_DIR: str = "faiss_indexes"
    
    LAZY_LOAD_LARGE_MODELS: bool = True
    FORCE_CPU_INFERENCE: bool = True

    model_config = SettingsConfigDict(
        env_file=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env"),
        env_file_encoding="utf-8",
        extra="ignore"
    )

settings = Settings()
