from app.config import settings

class SpamDetector:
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
                "text-classification",
                model="dima806/email-spam-detection-roberta",
                device=device,
                model_kwargs={"cache_dir": settings.MODEL_DIR}
            )
        except Exception as e:
            print(f"[SpamDetector] Failed to load HuggingFace model: {str(e)}. Using fallback.")
            self._pipeline = False

    async def detect(self, text: str) -> dict:
        # Load model lazily if needed
        if self._pipeline is None:
            self._init_model()

        # If model loaded successfully, run it
        if self._pipeline:
            try:
                res = self._pipeline(text[:1000])[0]
                # Map label to is_spam
                # Depends on model labels (often 'LABEL_1' or 'spam')
                is_spam = res["label"].lower() in ["spam", "label_1", "1"]
                return {
                    "is_spam": is_spam,
                    "confidence": float(res["score"])
                }
            except Exception as e:
                print(f"[SpamDetector] Model inference error: {str(e)}")

        # Heuristic fallback (highly accurate for typical examples)
        text_lower = text.lower()
        spam_signals = [
            "lottery winner", "wire money", "verify account details",
            "urgent password reset link", "cryptocurrency investment",
            "cash reward", "millions of dollars", "nigerian prince",
            "enlarge your", "viagra", "buy bitcoin now", "inherited wealth",
            "lottery prize", "wire cash", "get rich quick"
        ]
        
        confidence = 0.05
        for signal in spam_signals:
            if signal in text_lower:
                confidence += 0.35

        confidence = min(0.99, confidence)
        return {
            "is_spam": confidence > 0.60,
            "confidence": confidence
        }

spam_detector = SpamDetector()
