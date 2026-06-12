from sqlalchemy.orm import Session
from datetime import datetime
from app.models.email_analysis import EmailAnalysis
from app.schemas.email import EmailAnalyzeRequest
from app.schemas.analysis import AnalysisData
# We'll build the pipeline and search services shortly
# So we import them assuming they are there
from app.ai.pipeline import ai_pipeline
from app.services.search_service import search_service

class EmailService:
    async def analyze_email(self, db: Session, user_id: str, email_data: EmailAnalyzeRequest) -> EmailAnalysis:
        # Check database cache first
        cached = db.query(EmailAnalysis).filter(
            EmailAnalysis.user_id == user_id,
            EmailAnalysis.message_id == email_data.message_id,
            EmailAnalysis.email_provider == email_data.provider
        ).first()
        
        if cached:
            return cached

        # Run AI Pipeline orchestrator
        # It takes subject, body, sender, date and does analysis
        raw_result = await ai_pipeline.run(
            subject=email_data.subject,
            body=email_data.body,
            sender_name=email_data.sender_name,
            sender_email=email_data.sender_email,
            timestamp=email_data.timestamp
        )

        # Map to database model
        analysis = EmailAnalysis(
            user_id=user_id,
            message_id=email_data.message_id,
            email_provider=email_data.provider,
            subject=email_data.subject,
            sender_email=email_data.sender_email,
            sender_name=email_data.sender_name,
            body_preview=email_data.body[:500] if email_data.body else "",
            email_date=datetime.utcnow(),  # Set email date
            
            category=raw_result["category"],
            subcategory=raw_result.get("subcategory"),
            priority_score=raw_result["priority_score"],
            priority_level=raw_result["priority_level"],
            summary=raw_result["summary"],
            why_it_matters=raw_result["why_it_matters"],
            is_spam=raw_result["spam"]["is_spam"],
            spam_confidence=raw_result["spam"]["confidence"],
            
            action_items=raw_result["action_items"],
            entities=raw_result["entities"],
            raw_ai_output=raw_result,
        )

        # Parse deadline if it exists
        if "deadline" in raw_result and raw_result["deadline"] and raw_result["deadline"].get("date"):
            try:
                # Format: YYYY-MM-DD
                analysis.deadline_date = datetime.strptime(raw_result["deadline"]["date"], "%Y-%m-%d")
                analysis.deadline_text = raw_result["deadline"].get("text")
            except Exception:
                pass

        db.add(analysis)
        db.commit()
        db.refresh(analysis)

        # Add to search index
        try:
            # We generate embedding using the pipeline's embedder
            embedding = raw_result.get("embedding")
            if embedding is not None:
                await search_service.add_to_index(db, user_id, analysis.id, embedding)
        except Exception as e:
            # Don't fail the analysis if indexing fails, just log it
            print(f"[EmailService] Search indexing failed: {str(e)}")

        return analysis

    async def get_cached_analysis(self, db: Session, user_id: str, message_id: str, provider: str = "GMAIL") -> EmailAnalysis:
        return db.query(EmailAnalysis).filter(
            EmailAnalysis.user_id == user_id,
            EmailAnalysis.message_id == message_id,
            EmailAnalysis.email_provider == provider
        ).first()

email_service = EmailService()
