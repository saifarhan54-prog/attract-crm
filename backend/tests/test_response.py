from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from uuid import uuid4
from threading import Barrier

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from app.auth import COOKIE, digest
from app.main import app
from app.models import Lead, LoginSession, Notice, User
from app.response import contact, sweep
from test_intake import API, PRIYA, store, client
from test_routing import create, save


def setup_clock(client, store):
    create(client, PRIYA)
    with Session(store) as db:
        start = db.get(Lead, 1).created
    return lambda seconds: lambda: start + timedelta(seconds=seconds)


@pytest.fixture
def manager(client, store):
    # Reuse the admin fixture's isolated database override, not its identity.
    session = uuid4().hex
    with Session(store) as db, db.begin():
        manager_id = db.scalars(select(User.id).where(User.role == "manager")).one()
        db.add(
            LoginSession(
                digest=digest(session),
                user_id=manager_id,
                expires=datetime.now(timezone.utc) + timedelta(hours=1),
            )
        )
    with TestClient(
        app,
        cookies={COOKIE: session},
        headers={"X-Workspace": "local", "X-CSRF-Token": digest("csrf:" + session)},
    ) as inbox_client:
        yield inbox_client


def notices(client):
    return client.get(API + "/notifications").raise_for_status().json()


def test_both_thresholds(client, store, manager):
    clock = setup_clock(client, store)
    sweep(store, clock(299))
    assert notices(manager)["unread"] == 0
    sweep(store, clock(300))
    sweep(store, clock(599))
    first = notices(manager)
    assert notices(client)["unread"] == 0
    assert first["unread"] == 1 and first["items"][0]["elapsed"] == 300
    assert client.get(API + "/leads/1").json()["owner_id"] == 3
    sweep(store, clock(600))
    sweep(store, clock(1800))
    assert notices(manager)["unread"] == 2
    manager.patch(API + f"/notifications/{first['items'][0]['id']}").raise_for_status()
    assert notices(manager)["unread"] == 1
    assert client.get(API + "/leads/1").json()["owner_id"] == 4
    assert len(client.get(API + "/leads/1/assignments").json()) == 2


@pytest.mark.parametrize("at", [120, 300, 350, 601])
def test_contact(client, store, at, manager):
    clock = setup_clock(client, store)
    if at == 350:
        sweep(store, clock(300))
    with Session(store) as db, db.begin():
        contact(db, 1, "Phone", "Confirmed interest", clock(at))
    sweep(store, clock(1000))
    row = client.get(API + "/leads/1").json()
    assert row["owner_id"] == 3 and row["response_seconds"] == at
    assert notices(manager)["unread"] == int(at > 300)


def test_duplicate_config_snapshot(client, store):
    first = create(client, PRIYA)
    client.put(
        API + "/timers", json=dict(alert_seconds=30, replace_seconds=60)
    ).raise_for_status()
    second = create(client, PRIYA)
    assert (
        first["alert_due"] == second["alert_due"]
        and first["replace_due"] == second["replace_due"]
    )
    assert not second["first_contact"]
    assert client.get(API + "/leads?response=unanswered").json()["total"] == 1


def test_response_attention_filters_match_their_record_scopes(client, store):
    lead = create(client, PRIYA)
    assert client.get(API + "/leads?response=no_first_response").json()["total"] == 1
    assert client.get(API + "/leads?response=awaiting").json()["total"] == 1
    assert client.get(API + "/leads?response=overdue").json()["total"] == 0

    with Session(store) as db, db.begin():
        row = db.get(Lead, lead["id"])
        row.alert_due = row.created - timedelta(seconds=1)
    assert client.get(API + "/leads?response=no_first_response").json()["total"] == 1
    assert client.get(API + "/leads?response=awaiting").json()["total"] == 0
    assert client.get(API + "/leads?response=overdue").json()["total"] == 1

    client.post(
        API + f"/leads/{lead['id']}/contacts",
        json={"channel": "Phone", "note": "Reached buyer"},
    ).raise_for_status()
    assert client.get(API + "/leads?response=no_first_response").json()["total"] == 0
    assert client.get(API + "/leads?response=awaiting").json()["total"] == 0
    assert client.get(API + "/leads?response=overdue").json()["total"] == 0


def test_recovery(client, store, manager):
    clock = setup_clock(client, store)
    store.dispose()
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(lambda _: sweep(store, clock(700)), range(3)))
    assert notices(manager)["unread"] == 2
    assert len(client.get(API + "/leads/1/assignments").json()) == 2


def test_blocked(client, store, manager):
    clock = setup_clock(client, store)
    save(client, mode="project", projects={"TIR-GHY": [3]})
    sweep(store, clock(600))
    sweep(store, clock(700))
    row = client.get(API + "/leads?response=blocked").json()["items"][0]
    assert row["owner_id"] == 3
    assert notices(manager)["items"][0]["kind"] == "blocked"
    assert notices(manager)["unread"] == 2

    save(client, projects={"TIR-GHY": [3, 4, 5]})
    client.post(
        API + "/leads/1/assignments",
        json=dict(rep_id=4, reason="Manager intervention", version=1),
    ).raise_for_status()
    sweep(store, clock(900))
    assert client.get(API + "/leads?response=blocked").json()["total"] == 0
    assert client.get(API + "/leads/1").json()["owner_id"] == 4


def test_record_http(client):
    create(client, PRIYA)
    path = API + "/leads/1/contacts"
    assert client.post(path, json=dict(channel="Phone", note=" ")).status_code == 422
    initial = (
        client.post(path, json=dict(channel="Phone", note="Confirmed"))
        .raise_for_status()
        .json()
    )
    repeat = (
        client.post(path, json=dict(channel="Email", note="Follow-up"))
        .raise_for_status()
        .json()
    )
    assert initial == repeat and initial["response_seconds"] >= 0
    assert client.get(API + "/leads?response=contacted").json()["total"] == 1


def test_contact_race(client, store):
    clock = setup_clock(client, store)
    gate = Barrier(2)

    def work(i):
        gate.wait(timeout=5)
        if i:
            sweep(store, clock(601))
        else:
            with Session(store) as db, db.begin():
                contact(db, 1, "Phone", "Confirmed", clock(601))

    with ThreadPoolExecutor(2) as pool:
        list(pool.map(work, range(2)))
    sweep(store, clock(700))
    with Session(store) as db:
        lead = db.get(Lead, 1)
        assert lead.contact_rep_id == lead.owner_id
        assert lead.first_contact and lead.version in (1, 2)
        assert db.scalar(select(func.count(Notice.id))) == lead.version


@pytest.mark.parametrize(
    "values", [(0, 60), (60, 30), (30, 30), (1, 86401), (True, 30)]
)
def test_invalid(client, values):
    assert (
        client.put(
            API + "/timers",
            json=dict(alert_seconds=values[0], replace_seconds=values[1]),
        ).status_code
        == 422
    )


def test_legacy(client, store, manager):
    clock = setup_clock(client, store)
    with Session(store) as db, db.begin():
        row = db.get(Lead, 1)
        row.alert_due = row.replace_due = None
    sweep(store, clock(100000))
    result = create(client, PRIYA)
    assert not result["alert_due"] and not result["first_contact"]
    assert result["version"] == 1 and notices(manager)["unread"] == 0
