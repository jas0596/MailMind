import re
from app.config import settings

class NERExtractor:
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
                "ner",
                model="dslim/bert-base-NER",
                aggregation_strategy="simple",
                device=device,
                model_kwargs={"cache_dir": settings.MODEL_DIR}
            )
        except Exception as e:
            print(f"[NERExtractor] Failed to load BERT-NER model: {str(e)}. Using fallback.")
            self._pipeline = False

    async def extract(self, text: str) -> dict:
        if self._pipeline is None:
            self._init_model()

        if self._pipeline:
            try:
                res = self._pipeline(text[:1500])
                entities = {"dates": [], "organizations": [], "persons": [], "locations": []}
                
                for ent in res:
                    word = ent["word"].strip()
                    # Clean up word (remove BERT subword markers ##)
                    word = word.replace("##", "")
                    if len(word) < 2:
                        continue
                        
                    grp = ent["entity_group"]
                    if grp == "PER" and word not in entities["persons"]:
                        entities["persons"].append(word)
                    elif grp == "ORG" and word not in entities["organizations"]:
                        entities["organizations"].append(word)
                    elif grp == "LOC" and word not in entities["locations"]:
                        entities["locations"].append(word)
                
                # Extract dates using regex (since BERT-NER doesn't handle dates as a standard label)
                entities["dates"] = self._extract_dates_regex(text)
                return entities
            except Exception as e:
                print(f"[NERExtractor] Model inference error: {str(e)}")

        # Fallback Heuristics
        entities = {
            "dates": self._extract_dates_regex(text),
            "organizations": [],
            "persons": [],
            "locations": []
        }

        # Simple capitalize phrase extractors for PER and ORG fallback
        # Find capitalised words not starting a sentence
        words = re.findall(r"\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*\b", text)
        for w in words:
            w_str = w.strip()
            if len(w_str) < 3:
                continue
            
            # Simple heuristic classification
            if any(suffix in w_str.lower() for suffix in ["inc", "llc", "corp", "co", "university", "school", "google", "meta", "microsoft", "amazon", "apple"]):
                if w_str not in entities["organizations"]:
                    entities["organizations"].append(w_str)
            else:
                # Add to persons if it looks like a name
                if w_str not in entities["persons"] and len(entities["persons"]) < 5:
                    entities["persons"].append(w_str)

        return entities

    def _extract_dates_regex(self, text: str) -> list:
        # Match standard date formats: YYYY-MM-DD, Month DD, DD Month, MM/DD/YYYY, relative terms
        dates = []
        
        # Format 1: June 15, 2026 or June 15th
        pattern1 = r"\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2}(?:st|nd|rd|th)?(?:,\s+\d{4})?\b"
        # Format 2: 15 June 2026
        pattern2 = r"\b\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*(?:\s+\d{4})?\b"
        # Format 3: YYYY-MM-DD
        pattern3 = r"\b\d{4}-\d{2}-\d{2}\b"
        # Format 4: MM/DD/YYYY
        pattern4 = r"\b\d{1,2}/\d{1,2}/\d{4}\b"
        # Format 5: Relative dates (today, tomorrow, next Monday)
        pattern5 = r"\b(?:today|tomorrow|next\s+Monday|next\s+Friday|this\s+weekend)\b"

        for pattern in [pattern1, pattern2, pattern3, pattern4, pattern5]:
            matches = re.findall(pattern, text, re.IGNORECASE)
            for m in matches:
                m_str = m.strip()
                if m_str not in dates:
                    dates.append(m_str)
        return dates

ner_extractor = NERExtractor()
