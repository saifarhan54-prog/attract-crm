from datetime import datetime, timezone, timedelta
from secrets import token_urlsafe
from fastapi.testclient import TestClient
from sqlalchemy import select, update
from sqlalchemy.orm import Session
import pytest

from app.auth import COOKIE, digest, verifier
from app.main import app
from app.models import Credential, LoginSession, Lead, User, TaskEvent, VisitEvent
from app.response import sweep
from test_intake import API, client, store, PRIYA, ROHAN
from test_routing import create
from test_visits import qualify, slot, reserve

SECRET = token_urlsafe()
HASH = verifier(SECRET)
CONTACT = dict(channel="Phone", note="Discussed the Windsor floor plan")


@pytest.fixture
def accounts(client, store):
    with Session(store) as db, db.begin():
        users = {u.id: u.email for u in db.scalars(select(User))}
        db.add_all(Credential(user_id=i, verifier=HASH) for i in users)

    def sign_in(i):
        c = TestClient(app, headers={"X-Workspace": "local"})
        identity = c.post(
            API + "/login", json=dict(email=users[i], password=SECRET)
        ).raise_for_status()
        assert "HttpOnly" in identity.headers["set-cookie"]
        assert identity.json()["id"] == i
        c.headers["X-CSRF-Token"] = identity.json()["csrf"]
        return c

    return sign_in


def test_authentication(accounts, store):
    c = TestClient(app, headers={"X-Workspace": "local"})
    for path in (
        "/session",
        "/leads",
        "/exports/leads",
        "/visits",
        "/tasks",
        "/notifications",
        "/projects",
        "/reference",
    ):
        assert c.get(API + path).status_code == 401
    assert c.get(API + "/notifications").status_code == 401
    assert c.post(API + "/notifications/read-all").status_code == 401
    assert (
        c.post(
            API + "/login",
            json=dict(email="rajiv.khanna.staff@example.com", password=token_urlsafe()),
        ).status_code
        == 401
    )
    c = accounts(1)
    assert "/api/ready" in c.get(API + "/reference").json()["paths"]
    assert c.get(API + "/session").json()["role"] == "admin"
    assert (
        c.post(API + "/logout", headers={"X-CSRF-Token": "invalid"}).status_code == 403
    )
    token = c.cookies[COOKIE]
    c.post(API + "/logout").raise_for_status()
    c.cookies.set(COOKIE, token)
    assert c.get(API + "/session").status_code == 401
    rep = accounts(3)
    with Session(store) as db, db.begin():
        db.get(LoginSession, digest(rep.cookies[COOKIE])).expires = datetime.now(
            timezone.utc
        ) - timedelta(seconds=1)
    assert rep.get(API + "/leads").status_code == 401


def test_scoped_access(client, accounts, store):
    qualify(client)
    create(client, ROHAN)
    slot(client)
    reserve(client).raise_for_status()
    task = (
        client.post(
            API + "/leads/1/tasks",
            json=dict(
                title="Call Priya",
                description="Confirm arrival",
                due=(datetime.now(timezone.utc) + timedelta(days=1)).isoformat(),
            ),
        )
        .raise_for_status()
        .json()
    )
    owner = accounts(3)
    other = accounts(4)
    for suffix in ("", "/events", "/assignments", "/stages"):
        assert other.get(API + "/leads/1" + suffix).status_code == 404
        owner.get(API + "/leads/1" + suffix).raise_for_status()
    assert other.get(API + "/leads?owner_id=3").json()["total"] == 0
    assert other.get(API + "/tasks?lead_id=1").json()["items"] == []
    assert other.get(API + "/visits").json() == []
    assert len(owner.get(API + "/visits").json()) == 1
    assert other.get(API + "/notifications").json()["unread"] == 0
    assert owner.get(API + "/notifications").json()["unread"] == 1
    assert other.patch(API + "/notifications/1").status_code == 404
    assert (
        other.patch(
            API + "/tasks/1", json=dict(action="completed", version=1)
        ).status_code
        == 404
    )
    assert (
        other.patch(
            API + "/visits/1", json=dict(state="cancelled", reason="Buyer travelling")
        ).status_code
        == 404
    )
    assert other.post(API + "/leads/1/contacts", json=CONTACT).status_code == 404
    assert (
        other.post(
            API + "/leads/1/stages",
            json=dict(stage="lost", reason="Moving away", stage_version=3),
        ).status_code
        == 404
    )
    for path in (
        "/exports/leads",
        "/routing",
        "/conflicts",
        "/reference",
        "/timers",
        "/reports/spend?from=2026-01-01&to=2026-01-01",
    ):
        assert other.get(API + path).status_code == 403
    report = API + "/reports/funnel?from=2000-01-01&to=2100-01-01"
    assert other.get(report).json()["buyers"] == {"2": ROHAN["name"]}
    assert other.get(report + "&owner_id=3").status_code == 422
    owner.patch(
        API + "/tasks/1", json=dict(action="completed", version=task["version"])
    ).raise_for_status()
    with Session(store) as db:
        assert db.scalar(select(TaskEvent.actor_id).filter_by(action="completed")) == 3
        assert db.get(VisitEvent, 1).actor_id == 1


def test_notification_read_actions_are_recipient_scoped(accounts, client, store):
    lead = create(client, PRIYA)
    with Session(store) as db:
        created = db.get(Lead, lead["id"]).created
    sweep(store, lambda: created + timedelta(seconds=301))
    qualify(client)
    slot(client)
    reserve(client).raise_for_status()

    admin = client
    manager = accounts(2)
    rep = accounts(3)
    other_rep = accounts(4)
    admin_box = admin.get(API + "/notifications").raise_for_status().json()
    manager_box = manager.get(API + "/notifications").raise_for_status().json()
    rep_box = rep.get(API + "/notifications").raise_for_status().json()
    other_box = other_rep.get(API + "/notifications").raise_for_status().json()
    assert admin_box["unread"] == 0 and admin_box["items"] == []
    assert manager_box["unread"] == 1 and manager_box["items"][0]["kind"] == "alert"
    assert rep_box["unread"] == 1 and rep_box["items"][0]["kind"].startswith("visit_confirmation:")
    assert other_box["unread"] == 0 and other_box["items"] == []
    assert manager.get(API + "/notifications?category=visits").json()["total"] == 0
    manager_responses = manager.get(API + "/notifications?category=response&unread_only=true&limit=1").json()
    assert manager_responses["total"] == 1 and manager_responses["matching_unread"] == 1
    assert manager_responses["has_more"] is False
    assert manager_responses["categories"] == ["response"]
    rep_visits = rep.get(API + "/notifications?category=visits&unread_only=true").json()
    assert rep_visits["total"] == 1 and rep_visits["matching_unread"] == 1

    manager_notice_id = manager_box["items"][0]["id"]
    rep_notice_id = rep_box["items"][0]["id"]
    state_before = client.get(API + f"/leads/{lead['id']}").json()
    manager_bulk = manager.post(API + "/notifications/read-all").raise_for_status().json()
    assert manager_bulk == {"updated": 1}
    assert manager.get(API + "/notifications").json()["unread"] == 0
    assert rep.get(API + "/notifications").json()["unread"] == 1
    assert manager.patch(API + f"/notifications/{rep_notice_id}").status_code == 404
    assert rep.patch(API + f"/notifications/{manager_notice_id}").status_code == 404

    rep.patch(API + f"/notifications/{rep_notice_id}?seen=true").raise_for_status()
    assert accounts(3).get(API + "/notifications").json()["unread"] == 0
    persisted_manager = accounts(2).get(API + "/notifications").json()
    assert persisted_manager["unread"] == 0
    assert next(n for n in persisted_manager["items"] if n["id"] == manager_notice_id)["seen"]
    state_after = client.get(API + f"/leads/{lead['id']}").json()
    assert (state_after["stage"], state_after["first_contact"], state_after["escalation"]) == (
        state_before["stage"], state_before["first_contact"], state_before["escalation"]
    )


def test_manager_actor_and_revocation(client, accounts, store):
    create(client, PRIYA)
    manager = accounts(2)
    rep = accounts(3)
    assert manager.get(API + "/exports/leads").status_code == 200
    assert (
        manager.put(
            API + "/timers", json=dict(alert_seconds=30, replace_seconds=60)
        ).status_code
        == 403
    )
    manager.post(
        API + "/leads/1/contacts", json={**CONTACT, "actor_id": 1}
    ).raise_for_status()
    assert manager.get(API + "/leads/1/stages").json()[0]["actor_id"] == 2
    with Session(store) as db:
        assert db.get(Lead, 1).contact_rep_id == 2
    url = API + "/leads/1/assignments"
    body = dict(rep_id=4, reason="Project expertise", version=1)
    assert rep.post(url, json=body).status_code == 403
    assert manager.post(url, json={**body, "actor_id": 1}).status_code == 422
    manager.post(url, json=body).raise_for_status()
    assert manager.get(url).json()[-1]["actor_id"] == 2
    assert rep.get(API + "/leads/1").status_code == 404
    with Session(store) as db, db.begin():
        db.get(User, 3).active = False
    assert rep.get(API + "/leads").status_code == 401


def test_calendar_and_disabled_session(client, accounts):
    from app.visits import IST
    from test_routing import save

    create(client, PRIYA)
    due = datetime.now(IST) + timedelta(days=2)
    client.post(
        API + "/leads/1/tasks",
        json=dict(
            title="Discuss Windsor",
            description="Review floor plan",
            due=due.isoformat(),
        ),
    ).raise_for_status()
    rep = accounts(3)
    other = accounts(4)
    url = API + "/tasks?day=" + due.date().isoformat() + "&days=1&project_id=TIR-GHY"
    assert len(rep.get(url).json()["items"]) == 1
    assert other.get(url).json()["items"] == []
    assert rep.get(url.replace("TIR-GHY", "UNKNOWN")).json()["items"] == []
    assert (
        rep.get(API + "/session", headers={"X-API-Key": token_urlsafe()}).status_code
        == 403
    )
    save(client, active_ids=[4, 5, 6])
    save(client, active_ids=[3, 4, 5, 6])
    assert rep.get(API + "/session").status_code == 401
