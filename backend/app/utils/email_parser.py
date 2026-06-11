import re

def clean_email_text(text: str) -> str:
    """
    Cleans raw email body text by:
    1. Removing signature blocks (typically after '--' or 'Regards')
    2. Removing forwarded message headers
    3. Normalizing whitespace/newlines
    """
    if not text:
        return ""

    # 1. Truncate signature blocks
    sig_patterns = [
        r"\r?\n--\r?\n",               # standard '--' signature separator
        r"\r?\nRegards,\r?\n",         # common sign-offs
        r"\r?\nSincerely,\r?\n",
        r"\r?\nBest regards,\r?\n",
        r"\r?\nThanks,\r?\n",
        r"\r?\nWarmly,\r?\n"
    ]
    
    for pat in sig_patterns:
        parts = re.split(pat, text, flags=re.IGNORECASE)
        if len(parts) > 1:
            text = parts[0]

    # 2. Remove forwarded email headers
    fwd_patterns = [
        r"---------- Forwarded message ---------",
        r"Original Message"
    ]
    for pat in fwd_patterns:
        parts = re.split(pat, text, flags=re.IGNORECASE)
        if len(parts) > 1:
            text = parts[0]

    # 3. Clean spacing
    text = re.sub(r"\r\n", "\n", text)
    text = re.sub(r"\n\s*\n+", "\n\n", text)  # normalize multi-newlines
    text = re.sub(r"[ \t]+", " ", text)       # normalize spaces
    
    return text.strip()
