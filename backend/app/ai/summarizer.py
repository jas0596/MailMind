from app.config import settings
import re

class Summarizer:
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
                "summarization",
                model="facebook/bart-large-cnn",
                device=device,
                model_kwargs={"cache_dir": settings.MODEL_DIR}
            )
        except Exception as e:
            print(f"[Summarizer] Failed to load BART model: {str(e)}. Using fallback.")
            self._pipeline = False

    async def summarize(self, subject: str, body: str) -> str:
        if not body:
            return subject or "No content."

        if self._pipeline is None:
            self._init_model()

        if self._pipeline:
            try:
                # Limit input characters
                input_text = body[:2048]
                if len(input_text.split()) > 40:
                    res = self._pipeline(input_text, max_length=60, min_length=20, do_sample=False)
                    return res[0]["summary_text"].strip()
            except Exception as e:
                print(f"[Summarizer] Model inference error: {str(e)}")

        # Extractive Heuristics fallback
        # Split body into sentences
        sentences = re.split(r"(?<=[.!?])\s+", body)
        clean_sentences = [s.strip() for s in sentences if len(s.strip()) > 10]
        
        if not clean_sentences:
            return subject or body[:150]

        # Select first sentence
        summary_sentences = [clean_sentences[0]]
        
        # Look for sentences with high information density (deadlines, action words)
        action_keywords = ["deadline", "please", "meeting", "submit", "invoice", "schedule", "interview"]
        for s in clean_sentences[1:5]:
            if any(kw in s.lower() for kw in action_keywords):
                summary_sentences.append(s)
                break
                
        # If still only 1 sentence, append the second one if available
        if len(summary_sentences) == 1 and len(clean_sentences) > 1:
            summary_sentences.append(clean_sentences[1])

        # Combine
        summary = " ".join(summary_sentences)
        # Clean up double spaces
        summary = re.sub(r"\s+", " ", summary)
        return summary[:250]

summarizer = Summarizer()
