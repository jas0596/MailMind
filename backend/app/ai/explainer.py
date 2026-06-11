from app.config import settings

class Explainer:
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
            self._pipeline = pipeline(
                "text-generation",
                model="microsoft/Phi-3-mini-4k-instruct",
                device=device,
                model_kwargs={"cache_dir": settings.MODEL_DIR, "trust_remote_code": True}
            )
        except Exception as e:
            print(f"[Explainer] Failed to load Phi-3 model: {str(e)}. Using fallback.")
            self._pipeline = False

    async def explain(
        self,
        category: str,
        subcategory: str,
        priority_level: str,
        priority_score: int,
        deadline: str = None,
        action_items: list = None,
        summary: str = ""
    ) -> str:
        # Load model lazily if needed
        if self._pipeline is None:
            self._init_model()

        if self._pipeline:
            try:
                # Phi-3 instruction format
                prompt = (
                    f"<|system|>\nYou are MailMind, an AI email assistant. Given this email analysis context, "
                    f"explain in 2-3 sentences why this email matters to the user. Keep it professional.<|end|>\n"
                    f"<|user|>\nCategory: {category}\nSubcategory: {subcategory}\nPriority: {priority_level} ({priority_score}%)\n"
                    f"Deadline: {deadline or 'None'}\nAction Items: {', '.join(action_items or [])}\nSummary: {summary}\n\n"
                    f"Why this email matters:<|end|>\n<|assistant|>"
                )
                res = self._pipeline(prompt, max_new_tokens=80, do_sample=False)
                output = res[0]["generated_text"]
                # Extract assistant reply
                if "<|assistant|>" in output:
                    return output.split("<|assistant|>")[-1].strip()
                return output.replace(prompt, "").strip()
            except Exception as e:
                print(f"[Explainer] Model inference error: {str(e)}")

        # Heuristic Templates (extremely clean, fits exact dashboard metrics)
        actions_str = f" with {len(action_items)} action items" if action_items else ""
        deadline_str = f" due by {deadline}" if deadline else ""

        templates = {
            "Account & Security": (
                f"This email contains critical account security or access verification information. "
                f"It is marked as {priority_level} priority because failing to address it promptly "
                f"may lock you out or compromise your accounts."
            ),
            "Meeting & Schedule": (
                f"This email involves scheduling, meetings, or calendar events{deadline_str}. "
                f"It is important to coordinate this to avoid timing conflicts and ensure you are prepared."
            ),
            "Action Required": (
                f"You have been requested to perform a task or submit feedback{deadline_str}. "
                f"Fulfilling this action is necessary to proceed with your workflow or ongoing projects."
            ),
            "Deadline & Reminder": (
                f"This is an urgent reminder about an approaching deadline{deadline_str}. "
                f"Failing to respond or submit on time could result in missed registrations, penalties, or service loss."
            ),
            "Opportunity": (
                f"This email highlights a new opportunity (job position, project offer, or partnership). "
                f"Reviewing it is recommended to expand your professional network and find career growth options."
            ),
            "Financial": (
                f"This email details billing, invoices, or financial transactions{deadline_str}. "
                f"Verifying this is essential to ensure proper payments and check for unauthorized changes."
            ),
            "Spam / Suspicious": (
                f"This message was flagged as spam or potentially dangerous. "
                f"Be cautious of links or attachments, as it could be a phishing attempt or scam."
            )
        }

        # Select matching category template
        explanation = templates.get(category)
        if not explanation:
            # General fallback template
            explanation = (
                f"This email is categorized under {category}{actions_str}{deadline_str}. "
                f"It is flagged as {priority_level} priority ({priority_score}%), suggesting you "
                f"should review its contents to determine if a prompt response is necessary."
            )

        return explanation

    def _clean_response(self, text: str) -> str:
        # Standard cleaning
        return text.strip().replace("\n", " ")

explainer = Explainer()
