from sqlalchemy.orm import Session
from sqlalchemy import func
from datetime import datetime, timedelta
from app.models.email_analysis import EmailAnalysis
from app.models.analytics_event import AnalyticsEvent
from app.schemas.analytics import AnalyticsSummaryData, TimelineDataPoint

class AnalyticsService:
    async def get_summary(self, db: Session, user_id: str) -> AnalyticsSummaryData:
        total = db.query(EmailAnalysis).filter(EmailAnalysis.user_id == user_id).count()
        high = db.query(EmailAnalysis).filter(
            EmailAnalysis.user_id == user_id,
            EmailAnalysis.priority_level == "High"
        ).count()
        
        # Deadlines in the future
        deadlines = db.query(EmailAnalysis).filter(
            EmailAnalysis.user_id == user_id,
            EmailAnalysis.deadline_date >= datetime.utcnow()
        ).count()

        # Count total action items
        # Since action items are stored as JSON list, we query them
        all_analyses = db.query(EmailAnalysis.action_items).filter(
            EmailAnalysis.user_id == user_id
        ).all()
        
        actions_count = sum(len(a.action_items) for a in all_analyses if a.action_items)

        return AnalyticsSummaryData(
            total_emails=total,
            high_priority_count=high,
            pending_actions_count=actions_count,  # raw count
            active_deadlines_count=deadlines
        )

    async def get_category_breakdown(self, db: Session, user_id: str) -> dict:
        results = db.query(
            EmailAnalysis.category,
            func.count(EmailAnalysis.id)
        ).filter(
            EmailAnalysis.user_id == user_id
        ).group_by(
            EmailAnalysis.category
        ).all()
        
        return {cat: count for cat, count in results}

    async def get_timeline(self, db: Session, user_id: str) -> list:
        # Get daily metrics for the last 30 days
        end_date = datetime.utcnow()
        start_date = end_date - timedelta(days=30)
        
        emails = db.query(
            EmailAnalysis.email_date,
            EmailAnalysis.priority_level
        ).filter(
            EmailAnalysis.user_id == user_id,
            EmailAnalysis.email_date >= start_date
        ).all()

        # Group by day
        timeline_map = {}
        for i in range(30):
            day = (start_date + timedelta(days=i)).strftime("%Y-%m-%d")
            timeline_map[day] = {"total": 0, "high": 0, "medium": 0, "low": 0}

        for email in emails:
            if not email.email_date:
                continue
            day = email.email_date.strftime("%Y-%m-%d")
            if day in timeline_map:
                prio = (email.priority_level or "Medium").lower()
                if prio in ["high", "medium", "low"]:
                    timeline_map[day][prio] += 1
                timeline_map[day]["total"] += 1

        return [
            TimelineDataPoint(
                date=day,
                total=data["total"],
                high=data["high"],
                medium=data["medium"],
                low=data["low"]
            )
            for day, data in timeline_map.items()
        ]

    async def track_event(self, db: Session, user_id: str, event_type: str, event_data: dict = None):
        event = AnalyticsEvent(
            user_id=user_id,
            event_type=event_type,
            event_data=event_data or {}
        )
        db.add(event)
        db.commit()

analytics_service = AnalyticsService()
