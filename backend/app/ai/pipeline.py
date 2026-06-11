import asyncio
from typing import Dict, Any, List
from datetime import datetime

# Import individual model modules
from app.ai.spam_detector import spam_detector
from app.ai.classifier import classifier
from app.ai.ner_extractor import ner_extractor
from app.ai.summarizer import summarizer
from app.ai.action_extractor import action_extractor
from app.ai.priority_scorer import priority_scorer
from app.ai.explainer import explainer
from app.ai.embedder import embedder

# Import utilities
from app.utils.email_parser import clean_email_text
from app.utils.date_extractor import extract_deadline

class AIPipeline:
    async def run(
        self,
        subject: str,
        body: str,
        sender_name: str,
        sender_email: str,
        timestamp: str = None
    ) -> Dict[str, Any]:
        """
        Runs the full 9-step AI pipeline sequentially on incoming email content.
        """
        # Step 0: Preprocess and clean text
        cleaned_body = clean_email_text(body)
        full_text = f"Subject: {subject}\nSender: {sender_name} <{sender_email}>\n\n{cleaned_body}"
        
        # Step 1: Spam detection
        spam_result = await spam_detector.detect(full_text)
        
        # Short-circuit if high confidence spam
        if spam_result["is_spam"] and spam_result["confidence"] > 0.8:
            return {
                "category": "Spam / Suspicious",
                "subcategory": "Phishing" if "bank" in cleaned_body.lower() or "verify" in cleaned_body.lower() else "Scam",
                "priority_score": 5,
                "priority_level": "Low",
                "summary": f"[SPAM WARNING] This email was flagged as spam: {subject}",
                "why_it_matters": "This email has been flagged as high-confidence spam or suspicious content. Do not click links or share credentials.",
                "deadline": None,
                "action_items": [],
                "entities": {"dates": [], "organizations": [], "persons": [], "locations": []},
                "spam": spam_result,
                "embedding": await embedder.generate(full_text)
            }

        # Step 2: Multi-label classification (category & subcategory)
        classification = await classifier.classify(subject, cleaned_body)
        category = classification["category"]
        subcategory = classification["subcategory"]

        # Step 3: Named Entity Recognition
        entities = await ner_extractor.extract(cleaned_body)

        # Step 4: Action items extraction
        action_items = await action_extractor.extract(subject, cleaned_body)

        # Step 5: Summarization
        summary = await summarizer.summarize(subject, cleaned_body)

        # Step 6: Deadline detection & countdown
        deadline = extract_deadline(entities.get("dates", []), cleaned_body)

        # Step 7: Priority scoring
        priority = priority_scorer.compute(
            category=category,
            deadline_date=deadline.get("date"),
            sender_email=sender_email,
            has_action_items=len(action_items) > 0,
            spam_confidence=spam_result["confidence"]
        )

        # Step 8: Explanation generation
        why_it_matters = await explainer.explain(
            category=category,
            subcategory=subcategory,
            priority_level=priority["level"],
            priority_score=priority["score"],
            deadline=deadline.get("text"),
            action_items=action_items,
            summary=summary
        )

        # Step 9: Vector Embedding generation
        embedding = await embedder.generate(full_text)

        return {
            "category": category,
            "subcategory": subcategory,
            "priority_score": priority["score"],
            "priority_level": priority["level"],
            "summary": summary,
            "why_it_matters": why_it_matters,
            "deadline": deadline if deadline["date"] else None,
            "action_items": action_items,
            "entities": entities,
            "spam": spam_result,
            "embedding": embedding
        }

ai_pipeline = AIPipeline()
