"""WhatsApp bonus tests: database and transport are local test doubles."""
from datetime import timedelta
import hashlib
import hmac
import json

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.main import app
from app.models import Lead, Slot, Visit, WhatsAppMessage
from app.response import utcnow
from app.visits import create_slot
from app.whatsapp import handle, open_slots
from test_intake import API, PRIYA, client, store
from test_visits import qualify


def test_simulator_books_through_staff_crm_and_rejects_invalid(client, store, monkeypatch):
    monkeypatch.setenv("WHATSAPP_SIMULATOR", "true")
    with Session(store) as db, db.begin():
        create_slot(db, "TIR-GHY", utcnow() + timedelta(days=2), utcnow() + timedelta(days=2, hours=1), 1)
        create_slot(db, "TIR-GHY", utcnow() + timedelta(days=2, hours=2), utcnow() + timedelta(days=2, hours=3), 1)
    path = API + "/whatsapp-simulator"
    send = lambda text: client.post(path, json={"conversation": "1234567", "text": text}).raise_for_status().json()["reply"]
    assert "Reply YES" in send("START")
    assert "No booking" in send("NO")
    assert send("START").startswith("Imperial Reserve")
    assert "What is your budget" in send("YES")
    assert "Enter your budget" in send("nonsense")
    assert "Which home" in send("150")
    assert "Reply 1" in send("8")
    assert "When do you plan" in send("2")
    offered = send("1")
    assert "Choose an available visit" in offered
    with Session(store) as db:
        slot_id = open_slots(db)[0].id
    # Fill after offer to exercise the stale choice path; another slot is offered.
    buyer = qualify(client, PRIYA)
    client.post(API + "/visits", json={"lead_id": buyer["id"], "slot_id": slot_id,
        "reason": "Buyer confirmed the competing viewing"}).raise_for_status()
    replacement = send("1")
    assert "no longer available" in replacement
    # The alternate was genuinely offered and only a subsequent selection books it.
    assert "Choose an available visit" in replacement
    confirmed = send("1")
    assert "Visit confirmed" in confirmed
    assert client.get(API + "/visits").status_code == 200
    visits = client.get(API + "/visits").json()
    assert any(v["lead_id"] != buyer["id"] and v["state"] == "confirmed" for v in visits)
    with Session(store) as db:
        assert db.scalar(select(func.count(Visit.id))) == 2
        assert db.scalar(select(func.count(Lead.id))) == 2


def test_signed_meta_webhook_uses_fake_transport_and_deduplicates(client, store, monkeypatch):
    import app.whatsapp as whatsapp
    monkeypatch.setenv("WHATSAPP_ENABLED", "true")
    monkeypatch.setenv("WHATSAPP_VERIFY_TOKEN", "local-test-verify")
    monkeypatch.setenv("WHATSAPP_APP_SECRET", "local-test-secret")
    monkeypatch.setenv("WHATSAPP_PHONE_ID", "12345")
    monkeypatch.setenv("WHATSAPP_ACCESS_TOKEN", "fake-only")
    monkeypatch.setenv("WHATSAPP_GRAPH_VERSION", "v99.0")
    monkeypatch.setenv("WHATSAPP_TEST_RECIPIENTS", "919000000019")
    with Session(store) as db:
        assert open_slots(db) == []
    payload = {"object": "whatsapp_business_account", "entry": [{"changes": [{"field": "messages",
        "value": {"metadata": {"phone_number_id": "12345"}, "contacts": [{"wa_id": "919000000019", "profile": {"name": "Fictional Buyer"}}],
        "messages": [{"from": "919000000019", "id": "wamid.test.1", "type": "text", "text": {"body": "START"}}]}}]}]}
    calls = []
    def fake_transport(_env, destination, reply):
        calls.append((destination, reply))
        if len(calls) == 1:
            import httpx
            raise httpx.ConnectError("offline test transport")
    monkeypatch.setattr(whatsapp, "send_text", fake_transport)
    monkeypatch.setattr(whatsapp, "handle", lambda db, env, event: handle(db, env, event, whatsapp.send_text))
    raw = json.dumps(payload, separators=(",", ":")).encode()
    signature = "sha256=" + hmac.new(b"local-test-secret", raw, hashlib.sha256).hexdigest()
    headers = {"Content-Type": "application/json", "X-Hub-Signature-256": signature}
    assert client.post("/api/whatsapp/webhook", content=raw, headers=headers).status_code == 503
    assert client.post("/api/whatsapp/webhook", content=raw, headers=headers).status_code == 200
    assert client.post("/api/whatsapp/webhook", content=raw, headers=headers).status_code == 200
    assert client.post("/api/whatsapp/webhook", content=raw, headers={**headers, "X-Hub-Signature-256": "sha256=bad"}).status_code == 403
    with Session(store) as db:
        assert db.scalar(select(func.count(WhatsAppMessage.id))) == 1
        assert db.scalar(select(func.count(Visit.id))) == 0
    assert len(calls) == 2 and calls[0] == calls[1]
    assert calls[0][0] == "919000000019" and "Reply YES" in calls[0][1]


def test_simulator_reports_no_availability_and_refreshes(client, store, monkeypatch):
    monkeypatch.setenv("WHATSAPP_SIMULATOR", "true")
    path = API + "/whatsapp-simulator"
    def send(text):
        return client.post(path, json={"conversation": "7654321", "text": text}).raise_for_status().json()["reply"]
    send("START")
    send("YES")
    send("150")
    send("1")
    reply = send("1")
    assert "No visits are available" in reply
    assert "No visits are available" in send("SLOTS")
    with Session(store) as db:
        assert db.scalar(select(func.count(Lead.id))) == 0
        assert db.scalar(select(func.count(Visit.id))) == 0
