from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime

class EmailAnalyzeRequest(BaseModel):
    gmail_message_id: str
    subject: Optional[str] = ""
    sender_email: Optional[str] = ""
    sender_name: Optional[str] = ""
    body: Optional[str] = ""
    timestamp: Optional[str] = None  # Original Gmail date header or ISO string

class BatchEmailAnalyzeRequest(BaseModel):
    emails: List[EmailAnalyzeRequest]
