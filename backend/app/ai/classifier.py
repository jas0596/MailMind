from app.config import settings
from typing import Dict, Any

class Classifier:
    def __init__(self):
        self._pipeline = None

    @property
    def pipeline(self):
        if self._pipeline is None and not settings.LAZY_LOAD_LARGE_MODELS:
            self._init_model()
        return self._pipeline

    def _init_model(self):
        import os
        if os.environ.get("MAILMIND_SKIP_MODEL_DOWNLOAD"):
            self._pipeline = False
            return
        try:
            from transformers import pipeline
            device = -1 if settings.FORCE_CPU_INFERENCE else 0
            # DeBERTa-v3 zero-shot-classification
            self._pipeline = pipeline(
                "zero-shot-classification",
                model="microsoft/deberta-v3-base",
                device=device,
                model_kwargs={"cache_dir": settings.MODEL_DIR}
            )
        except Exception as e:
            print(f"[Classifier] Failed to load DeBERTa model: {str(e)}. Using fallback.")
            self._pipeline = False

    async def classify(self, subject: str, body: str) -> Dict[str, Any]:
        text = f"Subject: {subject}\n\n{body}"
        
        # Load model lazily if needed
        if self._pipeline is None:
            self._init_model()

        candidate_categories = [
            "Action Required", "Deadline & Reminder", "Meeting & Schedule", 
            "Opportunity", "Financial", "Account & Security", 
            "Personal Communication", "Updates & Notifications", 
            "Marketing & Promotions", "Spam / Suspicious"
        ]

        if self._pipeline:
            try:
                res = self._pipeline(text[:800], candidate_labels=candidate_categories)
                top_label = res["labels"][0]
                return {
                    "category": top_label,
                    "subcategory": self._infer_subcategory(top_label, text)
                }
            except Exception as e:
                print(f"[Classifier] Model classification error: {str(e)}")

        # Heuristic fallback (very robust keyword router)
        text_lower = text.lower()
        
        # Scoring map
        scores = {cat: 0 for cat in candidate_categories}
        
        # Rules
        # Account & Security
        if any(w in text_lower for w in ["otp", "verification code", "password reset", "login alert", "2fa", "verify your email"]):
            scores["Account & Security"] += 10
            
        # Meeting & Schedule
        if any(w in text_lower for w in ["interview", "schedule a meeting", "appointment", "calendar invite", "zoom link", "google meet", "rsvp"]):
            scores["Meeting & Schedule"] += 8
            
        # Financial
        if any(w in text_lower for w in ["invoice", "receipt", "salary", "invoice", "refund", "billing", "payment confirmation"]):
            scores["Financial"] += 8
            
        # Opportunity
        if any(w in text_lower for w in ["job opportunity", "hiring", "internship", "scholarship", "freelance project", "partnership"]):
            scores["Opportunity"] += 8
            
        # Deadline & Reminder
        if any(w in text_lower for w in ["deadline", "expiry notice", "due by", "expires", "register before", "due date"]):
            scores["Deadline & Reminder"] += 8
            
        # Action Required
        if any(w in text_lower for w in ["please approve", "action required", "feedback request", "fill out", "signature needed"]):
            scores["Action Required"] += 7

        # Marketing & Promotions
        if any(w in text_lower for w in ["discount", "save 20%", "newsletter", "sale starts", "promo code", "product launch"]):
            scores["Marketing & Promotions"] += 6
            
        # Updates & Notifications
        if any(w in text_lower for w in ["shipping update", "order tracking", "service status", "order status", "your package"]):
            scores["Updates & Notifications"] += 6

        # Check max score
        max_cat = max(scores, key=scores.get)
        if scores[max_cat] == 0:
            # Default fallback
            if "dear" in text_lower or "hi" in text_lower:
                max_cat = "Personal Communication"
            else:
                max_cat = "Updates & Notifications"

        return {
            "category": max_cat,
            "subcategory": self._infer_subcategory(max_cat, text_lower)
        }

    def _infer_subcategory(self, category: str, text_lower: str) -> str:
        # Simple subcategory map
        sub_map = {
            "Action Required": {
                "Approval Request": ["approve", "sign"],
                "Feedback Request": ["feedback", "survey", "comments"],
                "Response Needed": ["reply", "response", "answer"],
                "Document Submission": ["upload", "submit", "send file"]
            },
            "Deadline & Reminder": {
                "Registration Deadline": ["register", "sign up"],
                "Assignment Deadline": ["homework", "assignment", "project"],
                "Payment Deadline": ["pay", "bill", "due by"],
                "Expiry Notice": ["expire", "renew"]
            },
            "Meeting & Schedule": {
                "Interview": ["interview", "hr screening"],
                "Meeting": ["sync", "meeting", "catch up"],
                "Webinar": ["webinar", "seminar", "workshop"],
                "Event": ["conference", "rsvp", "celebration"]
            },
            "Opportunity": {
                "Job Opportunity": ["job", "hiring", "position"],
                "Internship": ["internship", "co-op"],
                "Scholarship": ["scholarship", "grant", "fellowship"],
                "Freelance Project": ["freelance", "contractor", "gig"]
            },
            "Financial": {
                "Invoice": ["invoice", "bill"],
                "Salary": ["salary", "payslip", "payroll"],
                "Refund": ["refund", "cashback"],
                "Billing": ["subscription", "charge"]
            },
            "Account & Security": {
                "OTP": ["otp", "verification code", "one-time"],
                "Password Reset": ["reset password", "change password"],
                "Login Alert": ["login", "sign-in", "new device"]
            }
        }
        
        cat_subs = sub_map.get(category, {})
        for sub, keywords in cat_subs.items():
            if any(kw in text_lower for kw in keywords):
                return sub
                
        # Default subcategory
        defaults = {
            "Action Required": "Response Needed",
            "Deadline & Reminder": "Deadline Reminder",
            "Meeting & Schedule": "Meeting",
            "Opportunity": "Job Opportunity",
            "Financial": "Invoice",
            "Account & Security": "OTP",
            "Updates & Notifications": "Service Update",
            "Marketing & Promotions": "Newsletter",
            "Personal Communication": "General",
            "Spam / Suspicious": "Scam"
        }
        return defaults.get(category, "General")

classifier = Classifier()
