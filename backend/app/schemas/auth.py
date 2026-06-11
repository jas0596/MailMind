from pydantic import BaseModel, EmailStr
from typing import Optional, Dict, Any
from uuid import UUID
from datetime import datetime

class GoogleAuthRequest(BaseModel):
    google_token: str

class UserProfile(BaseModel):
    id: UUID
    email: str
    name: Optional[str] = None
    picture_url: Optional[str] = None
    preferences: Dict[str, Any]

    class Config:
        from_attributes = True

class AuthResponse(BaseModel):
    session_token: str
    user: UserProfile
