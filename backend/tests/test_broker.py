from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from fastapi import HTTPException
from fastapi.testclient import TestClient
from app.main import app
from app.broker import claim, Referral, scorecard, WINDOW
from app.broker_demo import provision, BROKERS
from app.models import BrokerReferral, Contact, Lead, Submission, Unit
from app.visits import outcome
from test_auth import SECRET
from test_intake import API, client, store, PRIYA, ROHAN
from test_visits import END, race, reserve, slot

PATH = API + "/broker"
DATA = {k: PRIYA[k] for k in ("project_id", "name", "phone", "email")} | {"consent": True}
OTHER = {k: ROHAN[k] for k in ("project_id", "name", "phone", "email")} | {"consent": True}


@pytest.fixture
def brokers(client, store):
    with Session(store) as db, db.begin():
        provision(db, dict.fromkeys(BROKERS, SECRET))
    accounts = []
    for email in BROKERS:
        account = TestClient(app, headers={"X-Workspace": "local"})
        profile = account.post(API + "/login", json={"email": email, "password": SECRET}).raise_for_status().json()
        account.headers["X-CSRF-Token"] = profile["csrf"]
        accounts.append((profile["id"], account))
    return accounts


def test_broker_scope_and_form_validation(client, brokers):
    _, broker = brokers[0]
    assert broker.get(API + "/session").json()["role"] == "broker"
    assert client.get(PATH + "/scorecard").status_code == 403
    assert client.post(PATH + "/referrals", json=DATA).status_code == 403
    assert broker.get(PATH + "/projects").json()[0]["id"] == "TIR-GHY"
    # Regression: the intended role boundaries and mutation protection are enforced.
    for path in ("/leads", "/projects", "/notifications", "/reports/funnel"):
        assert broker.get(API + path).status_code == 403
    assert broker.post(PATH + "/referrals", json=DATA, headers={"X-CSRF-Token": ""}).status_code == 403
    for edits in ({"consent": False}, {"phone": "1234"}, {"project_id": "unknown"}, {"broker_id": 9}):
        assert broker.post(PATH + "/referrals", json=DATA | edits).status_code == 422
    assert broker.get(PATH + "/scorecard").json()["referrals"] == []


def test_first_referral_wins_and_rejected_attempt_changes_nothing(store, brokers):
    (_, first), (_, second) = brokers
    result = first.post(PATH + "/referrals", json=DATA).raise_for_status().json()
    assert first.post(PATH + "/referrals", json=DATA).status_code == 409
    variant = DATA | {"phone": "90000 00017", "email": "different@example.com"}
    assert second.post(PATH + "/referrals", json=variant).status_code == 409
    visible = first.get(PATH + "/scorecard").json()
    assert visible["referrals"][0]["expires_at"] == result["expires_at"]
    assert visible["referrals"][0]["commission_inr"] is None
    assert visible["protected"] == 1
    assert second.get(PATH + "/scorecard").json()["referrals"] == []
    with Session(store) as db:
        assert db.scalar(select(func.count()).select_from(Lead)) == 1
        assert db.scalar(select(func.count()).select_from(Submission)) == 1
        assert not db.scalar(select(Contact).filter_by(value="different@example.com"))


def test_concurrent_brokers_cannot_both_win(store, brokers):
    assert race(lambda i: brokers[i - 1][1].post(PATH + "/referrals", json=DATA)) == [201, 409]
    with Session(store) as db:
        assert db.scalar(select(func.count()).select_from(BrokerReferral)) == 1
        assert db.scalar(select(func.count()).select_from(Lead)) == 1


def test_expiry_and_attribution_boundary(store, brokers):
    (first, _), (second, _) = brokers
    tagged = datetime(2026, 7, 3, tzinfo=timezone.utc)
    expiry = tagged + WINDOW
    with Session(store) as db, db.begin():
        claim(db, first, Referral(**DATA), lambda: tagged)
    with pytest.raises(HTTPException) as conflict, Session(store) as db, db.begin():
        claim(db, second, Referral(**DATA), lambda: expiry - timedelta(microseconds=1))
    assert conflict.value.status_code == 409
    with Session(store) as db, db.begin():
        claim(db, second, Referral(**DATA), lambda: expiry)
        lead = db.scalar(select(Lead))
        lead.stage = "booked"
        unit = db.scalar(select(Unit).filter_by(code="T1-0504"))
        unit.lead_id, unit.allocated_at = lead.id, expiry
    with Session(store) as db:
        old = scorecard(db, first, expiry)
        winner = scorecard(db, second, expiry)
        assert old["referrals"][0]["status"] == "Expired" and old["booked"] == 0
        assert winner["referrals"][0]["status"] == "Booked" and winner["booked"] == 1
        assert old["leaderboard"][0]["is_you"] is False
        assert winner["leaderboard"][0]["is_you"] is True
        assert scorecard(db, second, expiry + timedelta(days=32))["leaderboard"] == []


def test_real_booking_not_visit_earns_commission(client, store, brokers):
    (_, first), (_, second) = brokers
    first.post(PATH + "/referrals", json=DATA).raise_for_status()
    second.post(PATH + "/referrals", json=OTHER).raise_for_status()
    path = API + "/leads/1"
    client.post(path + "/contacts", json={"channel": "Phone", "note": "Confirmed interest"}).raise_for_status()
    client.post(path + "/stages", json={"stage": "qualified", "stage_version": 1, "reason": "Budget verified"}).raise_for_status()
    reserve(client, buyer=1, place=slot(client)).raise_for_status()
    assert first.get(PATH + "/scorecard").json()["total_commission_inr"] == 0
    with Session(store) as db, db.begin():
        outcome(db, 1, "completed", "Tour finished", lambda: END)
    assert first.get(PATH + "/scorecard").json()["total_commission_inr"] == 0
    client.post(path + "/booking", json={
        "unit_code": "T1-0504", "stage_version": 4, "reason": "Buyer selected Windsor",
    }).raise_for_status()
    earned = first.get(PATH + "/scorecard").json()
    assert earned["referrals"][0]["unit"] == "T1-0504"
    assert earned["total_commission_inr"] > 0
    assert earned["leaderboard"][0]["bookings"] == 1 and earned["leaderboard"][0]["is_you"]
    competing = second.get(PATH + "/scorecard").json()
    assert [row["buyer"] for row in competing["referrals"]] == [OTHER["name"]]
    assert competing["total_commission_inr"] == 0
    assert set(competing["leaderboard"][0]) == {"rank", "broker", "bookings", "is_you"}
    assert second.post(PATH + "/referrals", json=DATA).status_code == 409
