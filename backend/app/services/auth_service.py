import httpx
from sqlalchemy.orm import Session
from fastapi import HTTPException, status
from app.config import settings
from app.models.user import User
from app.middleware.auth_middleware import create_session_token

class AuthService:
    async def authenticate_google_user(self, db: Session, google_token: str) -> dict:
        """
        Exchanges Google OAuth token for a session token.
        Supports development bypass when token starts with 'mock_' or credentials are not set.
        """
        # Dev bypass mode
        is_mock = google_token.startswith("mock_") or settings.GOOGLE_CLIENT_ID == "YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com" or not settings.GOOGLE_CLIENT_ID
        
        if is_mock:
            # Generate mock user profile
            email = "jasmitha.lokesh@mailmind.dev"
            if google_token.startswith("mock_email:"):
                email = google_token.split("mock_email:", 1)[1]
            
            # Formulate name from email: e.g. "jasmitha.lokesh" -> "Jasmitha Lokesh"
            if "@" in email:
                local_part = email.split("@")[0]
                name = " ".join([part.capitalize() for part in local_part.replace(".", " ").replace("_", " ").split()])
            else:
                name = "Jasmitha Lokesh"
                
            picture_url = "https://lh3.googleusercontent.com/a/default-user=s80-c"
            google_id = f"mock_google_id_{email}"
        else:
            # Real Google validation
            try:
                async with httpx.AsyncClient() as client:
                    resp = await client.get(
                        "https://www.googleapis.com/oauth2/v3/userinfo",
                        headers={"Authorization": f"Bearer {google_token}"}
                    )
                    if resp.status_code != 200:
                        raise HTTPException(
                            status_code=status.HTTP_401_UNAUTHORIZED,
                            detail="Invalid Google OAuth token"
                        )
                    user_info = resp.json()
                    email = user_info.get("email")
                    name = user_info.get("name")
                    picture_url = user_info.get("picture")
                    google_id = user_info.get("sub")
            except Exception as e:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail=f"Google authentication failed: {str(e)}"
                )

        if not email:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Google OAuth response missing email address"
            )

        # Upsert user record
        user = db.query(User).filter(User.google_id == google_id).first()
        if not user:
            user = User(
                google_id=google_id,
                email=email,
                name=name,
                picture_url=picture_url
            )
            db.add(user)
        else:
            user.name = name
            user.picture_url = picture_url
            user.email = email
        
        db.commit()
        db.refresh(user)

        # Generate JWT session token
        session_token = create_session_token(str(user.id))

        return {
            "session_token": session_token,
            "user": user
        }

auth_service = AuthService()
