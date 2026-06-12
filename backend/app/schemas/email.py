from pydantic import BaseModel, model_validator
from typing import Optional, List
from datetime import datetime

class EmailAnalyzeRequest(BaseModel):
    message_id: Optional[str] = None
    gmail_message_id: Optional[str] = None  # Keep for backward compatibility
    provider: Optional[str] = "GMAIL"
    subject: Optional[str] = ""
    sender_email: Optional[str] = ""
    sender_name: Optional[str] = ""
    body: Optional[str] = ""
    timestamp: Optional[str] = None  # Original date header or ISO string

    @model_validator(mode="before")
    @classmethod
    def populate_message_id(cls, values: dict) -> dict:
        if isinstance(values, dict):
            if "gmail_message_id" in values and not values.get("message_id"):
                values["message_id"] = values["gmail_message_id"]
            elif "message_id" in values and not values.get("gmail_message_id"):
                values["gmail_message_id"] = values["message_id"]
            
            if not values.get("message_id") and not values.get("gmail_message_id"):
                raise ValueError("Either 'message_id' or 'gmail_message_id' is required.")
        return values

class BatchEmailAnalyzeRequest(BaseModel):
    emails: List[EmailAnalyzeRequest]
