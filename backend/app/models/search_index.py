import uuid
from sqlalchemy import Column, String, Integer, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.database import Base
from app.models.user import PortableUUID

class SearchIndex(Base):
    __tablename__ = "search_index"

    id = Column(PortableUUID(), primary_key=True, default=uuid.uuid4)
    email_analysis_id = Column(PortableUUID(), ForeignKey("email_analyses.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(PortableUUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    faiss_index_id = Column(Integer, nullable=False, index=True)
    embedding_model = Column(String(100), default="BAAI/bge-small-en-v1.5")
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User", back_populates="search_indexes")
    email_analysis = relationship("EmailAnalysis", back_populates="search_index")
