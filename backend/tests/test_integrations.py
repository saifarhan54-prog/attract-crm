from datetime import timedelta
from uuid import uuid4
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.main import app
from app.integrations import SCOPES
from app.models import Delivery, Outbox, PartnerKey
from app.webhooks import LOCAL, EVENTS, claim, dispatch, utcnow, emit
from app.visits import outcome
from test_intake import API, client, store, PRIYA
from test_visits import slot, START, END

ADMIN = API + "/integrations"
EXT = API + "/external"
LEADS = EXT + "/leads"


def machine(client, scopes=SCOPES):
    result = (
        client.post(ADMIN + "/keys", json=dict(label="Imperial portal", scopes=scopes))
        .raise_for_status()
        .json()
    )
    return TestClient(
        app, headers={"X-API-Key": result["key"], "Idempotency-Key": str(uuid4())}
    )


@pytest.fixture
def hook(client, monkeypatch):
    monkeypatch.setenv("LOCAL_HOOK_SECRET", uuid4().hex)
    return (
        client.put(ADMIN + "/hooks", json=dict(url=LOCAL, events=EVENTS))
        .raise_for_status()
        .json()["id"]
    )


def test_key_boundary(client, store):
    assert client.get(LEADS).status_code == 401
    assert client.get(LEADS, headers={"X-API-Key": "invalid"}).status_code == 401
    c = machine(client, ["leads.read"])
    assert c.get(LEADS).json()["total"] == 0
    assert c.post(LEADS, json=PRIYA).status_code == 403
    assert c.get(API + "/leads").status_code == 403
    assert c.get(ADMIN).status_code == 403
    raw = c.headers["X-API-Key"]
    assert raw not in client.get(ADMIN).text
    with Session(store) as db:
        assert db.get(PartnerKey, 1).digest != raw
    client.post(ADMIN + "/keys/1/revoke").raise_for_status()
    assert c.get(LEADS).status_code == 401


def test_external_flow(client, store, hook):
    c = machine(client)
    assert c.post(LEADS, json={**PRIYA, "project_id": "unknown"}).status_code == 422
    body = {**PRIYA, "phone": "90000 00017"}
    assert c.post(LEADS, json=body).status_code == 201
    assert c.post(LEADS, json=body).json()["submission_id"] == 1
    assert c.post(LEADS, json={**body, "name": "Ananya Baruah"}).status_code == 422
    buyer = LEADS + "/1"
    lead = c.get(buyer).raise_for_status().json()
    assert (
        lead["phone"] == PRIYA["phone"]
        and lead["owner_id"] == 3
        and lead["replace_due"]
    )
    c.headers["Idempotency-Key"] = str(uuid4())
    assert c.post(LEADS, json=PRIYA).json()["result"] == "merged"
    assert c.get(LEADS).json()["items"] == [lead]
    reason = "Confirmed Windsor budget"
    sale = dict(stage_version=0, reason=reason, unit_code="T1-0504")
    assert c.post(buyer + "/booking", json=sale).status_code == 422
    stages = buyer + "/stages"
    assert (
        c.post(
            stages, json=dict(stage="booked", stage_version=0, reason=reason)
        ).status_code
        == 422
    )
    c.post(
        buyer + "/contacts", json=dict(channel="Phone", note=reason)
    ).raise_for_status()
    c.post(
        stages, json=dict(stage="qualified", stage_version=1, reason=reason)
    ).raise_for_status()
    slot(client)
    assert (
        c.get(EXT + "/projects/TIR-GHY/slots", params=dict(day=START.date())).json()[0][
            "available"
        ]
        == 1
    )
    url = EXT + "/visits"
    c.post(url, json=dict(lead_id=1, slot_id=1, reason=reason)).raise_for_status()
    assert c.get(url).json()[0]["state"] == "confirmed"
    assert (
        c.patch(url + "/1", json=dict(state="completed", reason=reason)).status_code
        == 422
    )
    with Session(store) as db, db.begin():
        outcome(db, 1, "completed", "Tour completed", lambda: END)
    sale["stage_version"] = 4
    c.post(buyer + "/booking", json=sale).raise_for_status()
    assert len(c.get(stages).json()) == 5
    assert c.get(buyer).json()["unit_code"] == "T1-0504"
    with Session(store) as db:
        events = db.scalars(select(Outbox).order_by(Outbox.id)).all()
        assert len(events) == 9 and set(e.kind for e in events) == set(EVENTS)
        assert all(e.data["project_id"] == "TIR-GHY" for e in events)
        assert (
            events[-1].data["phone"] == PRIYA["phone"]
            and events[-1].data["unit_code"] == "T1-0504"
        )
        assert len(db.scalars(select(Delivery)).all()) == 9


def test_recovery(client, store, hook):
    client.post(ADMIN + "/hooks/1/test").raise_for_status()
    now = utcnow()
    first = claim(store, now)
    assert claim(store, now) is None
    store.dispose()
    received = []

    def deliver(url, payload):
        received.append(payload)
        return 503 if len(received) == 1 else 204

    for seconds in (46, 47, 347, 500):
        dispatch(store, lambda: now + timedelta(seconds=seconds), deliver)
    assert received == [first[-1], first[-1]]
    job = client.get(ADMIN).json()["deliveries"][0]
    assert job["state"] == "delivered"
    assert [a["status"] for a in job["attempts"]] == ["unknown", 503, 204]


@pytest.mark.parametrize("status,n", [(429, 4), (302, 1), (400, 1)])
def test_bounded(client, store, hook, status, n):
    client.post(ADMIN + "/hooks/1/test").raise_for_status()
    for i in range(6):
        dispatch(store, lambda: utcnow() + timedelta(hours=i), lambda *_: status)
    job = client.get(ADMIN).json()["deliveries"][0]
    assert len(job["attempts"]) == n and job["state"] == "failed"


def test_unsafe_and_rollback(client, store, hook):
    for url in [
        "http://127.0.0.1",
        "http://db:5432",
        "https://example.com/?secret=x",
        LOCAL + "/other",
    ]:
        assert (
            client.put(ADMIN + "/hooks", json=dict(url=url, events=EVENTS)).status_code
            == 422
        )
    with Session(store) as db:
        assert emit(db, "test", 1, utcnow(), only=hook)
        assert not emit(db, "test", 1, utcnow(), only=hook)
        db.rollback()
    assert client.get(ADMIN).json()["deliveries"] == []
