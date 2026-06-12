import pytest
from app.models.user import User
from app.middleware.auth_middleware import create_session_token

def test_health_check(client):
    response = client.get("/v1/health")
    assert response.status_code == 200
    assert response.json()["status"] == "healthy"

def test_unauthenticated_analyze(client):
    # Call without auth headers
    response = client.post("/v1/analyze", json={
        "gmail_message_id": "test_msg_123",
        "subject": "Hello",
        "body": "World"
    })
    assert response.status_code == 401

def test_authenticated_analyze_and_search(client, db_session):
    # 1. Create a test user
    user = User(
        google_id="test_google_123",
        email="test@mailmind.dev",
        name="Test User"
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)

    # 2. Create JWT token
    token = create_session_token(str(user.id))
    headers = {"Authorization": f"Bearer {token}"}

    # 3. Call analyze endpoint with legacy gmail_message_id
    email_payload = {
        "gmail_message_id": "test_msg_987",
        "subject": "Interview Schedule Opportunity",
        "sender_email": "careers@company.com",
        "sender_name": "Careers Team",
        "body": "Dear candidate, please confirm your technical interview on June 20, 2026.",
        "timestamp": "2026-06-11T10:00:00Z"
    }
    response = client.post("/v1/analyze", json=email_payload, headers=headers)
    assert response.status_code == 200, response.json()
    data = response.json()["data"]
    assert data["message_id"] == "test_msg_987"
    assert data["gmail_message_id"] == "test_msg_987"
    assert data["provider"] == "GMAIL"
    assert data["category"] == "Meeting & Schedule"
    assert data["deadline"]["date"] == "2026-06-20"

    # 3b. Call analyze endpoint with new message_id & OUTLOOK provider
    outlook_payload = {
        "message_id": "outlook_msg_555",
        "provider": "OUTLOOK",
        "subject": "Financial invoice review requested",
        "sender_email": "billing@vendor.com",
        "sender_name": "Vendor Billing",
        "body": "Please find attached the invoice for your recent purchase. The due date is June 25, 2026.",
        "timestamp": "2026-06-11T12:00:00Z"
    }
    response = client.post("/v1/analyze", json=outlook_payload, headers=headers)
    assert response.status_code == 200
    outlook_data = response.json()["data"]
    assert outlook_data["message_id"] == "outlook_msg_555"
    assert outlook_data["gmail_message_id"] == "outlook_msg_555"
    assert outlook_data["provider"] == "OUTLOOK"
    assert outlook_data["category"] in ["Financial", "Deadline & Reminder"]

    # 4. Search endpoint test
    search_payload = {
        "query": "interview schedule",
        "top_k": 5
    }
    search_resp = client.post("/v1/search", json=search_payload, headers=headers)
    assert search_resp.status_code == 200
    search_data = search_resp.json()["data"]
    assert len(search_data) > 0
    assert search_data[0]["gmail_message_id"] == "test_msg_987"
