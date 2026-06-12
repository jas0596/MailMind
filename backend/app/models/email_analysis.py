import uuid
from sqlalchemy import Column, String, Integer, Float, Boolean, DateTime, Text, ForeignKey, JSON, UniqueConstraint
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.database import Base
from app.models.user import PortableUUID

class EmailAnalysis(Base):
    __tablename__ = "email_analyses"

    id = Column(PortableUUID(), primary_key=True, default=uuid.uuid4)
    user_id = Column(PortableUUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    message_id = Column(String(255), nullable=False, index=True)
    email_provider = Column(String(50), nullable=False, default="GMAIL")
    
    subject = Column(Text, nullable=True)
    sender_email = Column(String(255), nullable=True)
    sender_name = Column(String(255), nullable=True)
    body_preview = Column(Text, nullable=True)
    email_date = Column(DateTime(timezone=True), nullable=True)
    
    category = Column(String(100), nullable=False, index=True)
    subcategory = Column(String(100), nullable=True)
    priority_score = Column(Integer, nullable=True, index=True)
    priority_level = Column(String(10), nullable=True)
    
    summary = Column(Text, nullable=True)
    why_it_matters = Column(Text, nullable=True)
    
    is_spam = Column(Boolean, default=False)
    spam_confidence = Column(Float, nullable=True)
    
    deadline_date = Column(DateTime(timezone=True), nullable=True)
    deadline_text = Column(String(255), nullable=True)
    
    action_items = Column(JSON, default=list)
    entities = Column(JSON, default=dict)
    raw_ai_output = Column(JSON, nullable=True)
    
    analyzed_at = Column(DateTime(timezone=True), server_default=func.now())
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    # Constraints
    __table_args__ = (
        UniqueConstraint('user_id', 'message_id', 'email_provider', name='uq_user_message_provider'),
    )

    user = relationship("User", back_populates="analyses")
    search_index = relationship("SearchIndex", back_populates="email_analysis", uselist=False, cascade="all, delete-orphan")
