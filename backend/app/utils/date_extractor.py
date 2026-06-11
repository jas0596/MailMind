import re
from datetime import datetime
from typing import Dict, Any, List
from dateutil import parser

def extract_deadline(dates: List[str], body: str) -> Dict[str, Any]:
    """
    Extracts the most relevant upcoming deadline date and text from a list of date entities.
    """
    res = {"date": None, "text": None}
    
    deadline_keywords = [
        "deadline", "due", "by", "before", "register by", "submit", "until", 
        "no later than", "respond by", "expires on"
    ]
    
    for dt_str in dates:
        # Check context window around the date in the body
        escaped = re.escape(dt_str)
        match = re.search(r"(.{0,60})" + escaped + r"(.{0,60})", body, re.IGNORECASE)
        
        is_deadline_context = False
        if match:
            context = (match.group(1) + match.group(2)).lower()
            is_deadline_context = any(kw in context for kw in deadline_keywords)

        if is_deadline_context or len(dates) == 1:
            try:
                # Parse into standard date format
                parsed_dt = parser.parse(dt_str, fuzzy=True, default=datetime.now())
                
                # Ignore past dates
                if parsed_dt.date() >= datetime.today().date():
                    res["date"] = parsed_dt.strftime("%Y-%m-%d")
                    res["text"] = f"Action needed by {dt_str}"
                    break
            except Exception:
                continue
                
    return res
