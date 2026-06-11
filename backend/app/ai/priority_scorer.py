from datetime import datetime
from typing import Dict, Any

class PriorityScorer:
    def compute(
        self,
        category: str,
        deadline_date: str = None,
        sender_email: str = "",
        has_action_items: bool = False,
        spam_confidence: float = 0.0
    ) -> Dict[str, Any]:
        """
        Calculates a composite priority score (0-100) and maps it to a priority level.
        """
        # 1. Category Base Urgency
        category_map = {
            "Account & Security": 95,
            "Action Required": 85,
            "Meeting & Schedule": 85,
            "Deadline & Reminder": 80,
            "Opportunity": 75,
            "Financial": 70,
            "Personal Communication": 50,
            "Updates & Notifications": 35,
            "Marketing & Promotions": 15,
            "Spam / Suspicious": 5,
        }
        
        base_urgency = category_map.get(category, 35)

        # 2. Deadline Proximity Score
        deadline_score = 0
        if deadline_date:
            try:
                dt = datetime.strptime(deadline_date, "%Y-%m-%d")
                days_left = (dt.date() - datetime.today().date()).days
                
                if days_left < 0:
                    deadline_score = 100  # Overdue
                elif days_left == 0:
                    deadline_score = 98   # Today
                elif days_left == 1:
                    deadline_score = 90   # Tomorrow
                elif days_left <= 3:
                    deadline_score = 75
                elif days_left <= 7:
                    deadline_score = 55
                elif days_left <= 14:
                    deadline_score = 35
                else:
                    deadline_score = 15
            except Exception:
                deadline_score = 30  # Fallback if parse fails
        
        # 3. Action Required Boost
        action_score = 80 if has_action_items else 20

        # 4. Spam Inverse Factor
        spam_factor = (1.0 - spam_confidence) * 100

        # 5. Composite Score Calculation (Weights)
        # Category: 30%, Deadline: 30% (if exists), Actions: 20%, Spam Inverse: 20%
        if deadline_date:
            score = (
                (0.30 * base_urgency) +
                (0.30 * deadline_score) +
                (0.20 * action_score) +
                (0.20 * spam_factor)
            )
        else:
            # Without deadline, redistribute deadline weight to category and actions
            score = (
                (0.45 * base_urgency) +
                (0.35 * action_score) +
                (0.20 * spam_factor)
            )

        # Ensure bounds
        score = int(max(0, min(100, score)))

        # Priority Level Mapping
        if score >= 75:
            level = "High"
        elif score >= 40:
            level = "Medium"
        else:
            level = "Low"

        return {
            "score": score,
            "level": level
        }

priority_scorer = PriorityScorer()
