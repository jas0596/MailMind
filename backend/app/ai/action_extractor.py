from app.config import settings
import re

class ActionExtractor:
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
                "text2text-generation",
                model="google/flan-t5-base",
                device=device,
                model_kwargs={"cache_dir": settings.MODEL_DIR}
            )
        except Exception as e:
            print(f"[ActionExtractor] Failed to load Flan-T5 model: {str(e)}. Using fallback.")
            self._pipeline = False

    async def extract(self, subject: str, body: str) -> list:
        if self._pipeline is None:
            self._init_model()

        if self._pipeline:
            try:
                prompt = (
                    f"List the action items from this email as short bullet points (max 15 words each).\n\n"
                    f"Subject: {subject}\n"
                    f"Body: {body[:800]}\n\n"
                    f"Action items (dash-separated):"
                )
                res = self._pipeline(
                    prompt,
                    max_new_tokens=80,
                    repetition_penalty=2.5,
                    no_repeat_ngram_size=4
                )
                output = res[0]["generated_text"]
                # Parse lines starting with dashes, numbers, or bullets
                items = []
                for line in output.split("\n"):
                    cleaned = re.sub(r"^[\s\-\*•\d\.\)]+", "", line).strip()
                    # Truncate to 15 words
                    words = cleaned.split()
                    if len(words) > 15:
                        cleaned = " ".join(words[:15]) + "..."
                    if cleaned and len(cleaned) > 5:
                        items.append(cleaned)
                if items:
                    return items[:5]
            except Exception as e:
                print(f"[ActionExtractor] Model inference error: {str(e)}")

        # Heuristics Fallback (highly reliable for emails)
        # Split body into sentences
        sentences = re.split(r"(?<=[.!?])\s+", body)
        
        action_verbs = [
            "submit", "review", "approve", "confirm", "send", "reply", 
            "register", "pay", "fill", "schedule", "attend", "join",
            "complete", "provide", "verify", "update", "check"
        ]
        
        action_phrases = [
            r"please\s+(\w+)", 
            r"need\s+to\s+(\w+)", 
            r"required\s+to\s+(\w+)",
            r"action\s+item:\s*(.*)",
            r"make\s+sure\s+to\s+(\w+)",
            r"remind\s+you\s+to\s+(\w+)"
        ]

        actions = []
        
        # Check subject line
        for verb in action_verbs:
            if verb in subject.lower():
                # Extract action phrase from subject
                actions.append(subject.strip())
                break

        for s in sentences:
            s_lower = s.lower().strip()
            # Try matching action phrases
            matched = False
            for pattern in action_phrases:
                match = re.search(pattern, s_lower)
                if match:
                    # Clean up sentence to make it a concise bullet point
                    # Capitalize first letter
                    cleaned = s.strip()
                    if cleaned not in actions:
                        actions.append(cleaned)
                        matched = True
                        break
            if matched:
                continue

            # Fallback to direct verb check
            if any(s_lower.startswith(v) for v in action_verbs):
                cleaned = s.strip()
                if cleaned not in actions:
                    actions.append(cleaned)

        # Truncate sentence lengths for action items (limit to first 12 words)
        short_actions = []
        for act in actions:
            words = act.split()
            if len(words) > 15:
                short_actions.append(" ".join(words[:15]) + "...")
            else:
                short_actions.append(act)

        # Deduplicate
        seen = set()
        final_actions = []
        for a in short_actions:
            a_clean = a.lower().replace(".", "").strip()
            if a_clean not in seen and len(a_clean) > 8:
                seen.add(a_clean)
                final_actions.append(a)

        return final_actions[:5]

action_extractor = ActionExtractor()
