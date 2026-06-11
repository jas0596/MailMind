import pytest
from app.ai.pipeline import ai_pipeline
from app.ai.priority_scorer import priority_scorer
from app.ai.spam_detector import spam_detector

@pytest.mark.asyncio
async def test_spam_detection():
    # Test high confidence spam heuristic
    res_spam = await spam_detector.detect("Get rich quick! Wire cash immediately to claim your lottery prize.")
    assert res_spam["is_spam"] is True
    assert res_spam["confidence"] > 0.60
    
    # Test normal email
    res_ham = await spam_detector.detect("Hi Jasmitha, let's sync tomorrow at 10 AM to review the document.")
    assert res_ham["is_spam"] is False

@pytest.mark.asyncio
async def test_priority_scorer():
    # Test High priority
    prio_high = priority_scorer.compute(
        category="Account & Security",
        deadline_date="2026-06-12",
        has_action_items=True,
        spam_confidence=0.0
    )
    assert prio_high["level"] == "High"
    assert prio_high["score"] >= 75

    # Test Low priority
    prio_low = priority_scorer.compute(
        category="Marketing & Promotions",
        has_action_items=False,
        spam_confidence=0.0
    )
    assert prio_low["level"] == "Low"
    assert prio_low["score"] < 40

@pytest.mark.asyncio
async def test_ai_pipeline_run():
    # Run the orchestrator with simple mock input
    res = await ai_pipeline.run(
        subject="Meeting Scheduled",
        body="Dear Jasmitha, your technical interview is scheduled on June 15, 2026. Please confirm your availability.",
        sender_name="HR Recruiting Team",
        sender_email="hr@company.com"
    )
    
    # Category should be Meeting & Schedule (heuristic keyword: "interview")
    assert res["category"] in ["Meeting & Schedule", "Action Required"]
    # Priority should be Medium or High (interview + deadline + action item)
    assert res["priority_level"] in ["High", "Medium"]
    # Action items should be extracted (heuristic: "Please confirm")
    assert len(res["action_items"]) > 0
    # Deadline should be detected
    assert res["deadline"] is not None
    assert res["deadline"]["date"] == "2026-06-15"
    # Embedding should be 384-dimensional (heuristic hash fallback)
    assert len(res["embedding"]) == 384

@pytest.mark.asyncio
async def test_spam_shortcircuit():
    """Test that high-confidence spam short-circuits the pipeline."""
    res = await ai_pipeline.run(
        subject="YOU WON $5,000,000!!!",
        body="Wire money immediately to claim your lottery winner prize. Verify account details now.",
        sender_name="Nigerian Prince",
        sender_email="prince@scam.ng"
    )
    
    assert res["category"] == "Spam / Suspicious"
    assert res["priority_level"] == "Low"
    assert res["action_items"] == []
    assert res["spam"]["is_spam"] is True
