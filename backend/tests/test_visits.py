from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from test_intake import client, store, API, PRIYA, ROHAN
from test_routing import create
from app.models import Notice, Project
from app.response import utcnow
from app.seed import catalogue
from app.visits import IST, outcome, sweep_visits

PROJECT = API + "/projects/TIR-GHY"
SLOTS = PROJECT + "/slots"
VISITS = API + "/visits"
BUYER = API + "/leads/1"
START = (utcnow() + timedelta(days=2)).astimezone(IST).replace(hour=10, minute=0)
END = START + timedelta(hours=1)
WHEN = dict(starts=START.isoformat(), ends=END.isoformat())
REASON = "Buyer confirmed the Windsor viewing"


def qualify(client, person=PRIYA):
    buyer = create(client, person)
    path = API + "/leads/" + str(buyer["id"])
    client.post(
        path + "/contacts", json=dict(channel="Phone", note="Confirmed interest")
    ).raise_for_status()
    client.post(
        path + "/stages",
        json=dict(stage="qualified", stage_version=1, reason="Budget verified"),
    ).raise_for_status()
    return client.get(path).json()


def slot(client, capacity=1, offset=0):
    delta = timedelta(hours=offset)
    return (
        client.post(
            SLOTS,
            json=dict(
                starts=(START + delta).isoformat(),
                ends=(END + delta).isoformat(),
                capacity=capacity,
            ),
        )
        .raise_for_status()
        .json()["id"]
    )


def reserve(client, buyer=1, place=1, prior=None):
    return client.post(
        VISITS, json=dict(lead_id=buyer, slot_id=place, reason=REASON, prior_id=prior)
    )


def calendar(client):
    return client.get(SLOTS, params={"day": START.date()}).raise_for_status().json()


def kinds(store):
    with Session(store) as db:
        return list(db.scalars(select(Notice.kind).order_by(Notice.id)))


def race(action):
    gate = Barrier(2)

    def run(i):
        gate.wait(timeout=5)
        return action(i).status_code

    with ThreadPoolExecutor(2) as pool:
        return sorted(pool.map(run, [1, 2]))


def test_slot_bounds_and_project_scope(client, store):
    qualify(client)
    for changes in [
        dict(capacity=0),
        dict(ends=WHEN["starts"]),
        dict(starts="2026-01-01T12:30"),
    ]:
        assert client.post(SLOTS, json={**WHEN, **changes}).status_code == 422
    slot(client)
    assert client.post(SLOTS, json=WHEN).status_code == 409
    with Session(store) as db, db.begin():
        db.add(Project(id="BHM", name="Brahmaputra Heights"))
    client.post(API + "/projects/BHM/slots", json=WHEN).raise_for_status()
    assert len(calendar(client)) == 1
    assert reserve(client, 1, 2).status_code == 422
    client.patch(
        API + "/slots/1", json=dict(enabled=False, capacity=2)
    ).raise_for_status()
    assert calendar(client)[0]["available"] == 0
    assert reserve(client).status_code == 422


def test_last_place_race(client):
    qualify(client)
    qualify(client, ROHAN)
    slot(client)
    assert race(lambda i: reserve(client, i)) == [201, 409]
    assert calendar(client)[0]["reserved"] == 1


def test_single_active_and_capacity(client):
    qualify(client)
    qualify(client, ROHAN)
    slot(client, 2)
    slot(client, offset=1)
    assert race(lambda i: reserve(client, 1, i)) == [201, 409]
    assert sum(s["reserved"] for s in calendar(client)) == 1


def test_shared_capacity(client):
    qualify(client)
    qualify(client, ROHAN)
    slot(client, 2)
    assert race(lambda i: reserve(client, i)) == [201, 201]
    assert (
        client.patch(API + "/slots/1", json=dict(enabled=True, capacity=1)).status_code
        == 409
    )


@pytest.fixture
def booked(client):
    before = qualify(client)
    slot(client)
    reserve(client).raise_for_status()
    return before


def test_confirmation_and_restart(client, store, booked):
    assert client.get(BUYER).json()["stage"] == "visit_booked"
    assert kinds(store) == ["visit_confirmation:1"]
    sweep_visits(store, lambda: START - timedelta(seconds=901))
    assert len(kinds(store)) == 1
    store.dispose()
    for _ in range(2):
        sweep_visits(store, lambda: START - timedelta(seconds=900))
    assert kinds(store) == ["visit_confirmation:1", "visit_reminder:1"]
    assert client.get(VISITS).json()[0]["history"][-1]["action"] == "reminded"


def test_expired_window(store, booked, client):
    sweep_visits(store, lambda: START)
    assert client.get(VISITS).json()[0]["reminder_state"] == "missed"
    assert len(kinds(store)) == 1


def test_reschedule_and_cancel(client, store, booked):
    slot(client, offset=1)
    reserve(client, 1, 2, 1).raise_for_status()
    sweep_visits(store, lambda: START)
    rows = client.get(VISITS).json()
    assert rows[0]["reminder_state"] == "cancelled" and rows[1]["prior_id"] == 1
    assert client.get(BUYER).json()["stage"] == "visit_booked"
    client.patch(
        VISITS + "/2", json=dict(state="cancelled", reason="Buyer travelling")
    ).raise_for_status()
    sweep_visits(store, lambda: END)
    assert client.get(BUYER).json()["stage"] == "qualified"
    assert all("confirmation" in n for n in kinds(store))
    assert sum(r["reserved"] for r in calendar(client)) == 0


def test_no_show_recovery(client, store, booked):
    assert (
        client.patch(
            VISITS + "/1", json=dict(state="no_show", reason="Buyer absent")
        ).status_code
        == 422
    )
    with Session(store) as db, db.begin():
        outcome(db, 1, "no_show", "Buyer absent", lambda: END)
    assert client.get(BUYER).json()["stage"] == "qualified"
    reserve(client, 1, slot(client, offset=2), 1).raise_for_status()
    assert [v["state"] for v in client.get(VISITS).json()] == ["no_show", "confirmed"]


def test_lost_cancels_visit(client, booked):
    client.post(
        BUYER + "/stages",
        json=dict(stage="lost", reason="Moving to Mumbai", stage_version=3),
    ).raise_for_status()
    assert client.get(VISITS).json()[0]["reminder_state"] == "cancelled"


def test_unit_race_and_preservation(client, store):
    first = qualify(client)
    qualify(client, ROHAN)
    slot(client, 2)
    for i in (1, 2):
        reserve(client, i).raise_for_status()
        with Session(store) as db, db.begin():
            outcome(db, i, "completed", "Tour finished", lambda: END)
    assert client.get(BUYER).json()["stage"] == "visit_done"
    data = dict(unit_code="T1-0504", stage_version=4, reason="Buyer selected Windsor")
    for invalid in [dict(reason=" "), dict(stage_version=2), dict(unit_code="T1-9999")]:
        assert client.post(
            BUYER + "/booking", json={**data, **invalid}
        ).status_code in (409, 422)
    assert race(lambda i: client.post(f"{API}/leads/{i}/booking", json=data)) == [
        200,
        409,
    ]
    with Session(store) as db, db.begin():
        catalogue(db)
    units = client.get(PROJECT + "/units").json()
    assert len(units) == 9 and sum(u["status"] == "booked" for u in units) == 1
    buyer = client.get(API + "/leads/" + str(units[0]["lead_id"])).json()
    assert buyer["stage"] == "booked" and buyer["unit_code"] == "T1-0504"
    after = client.get(BUYER).json()
    for key in ("first_contact", "owner_id", "created", "email", "response_seconds"):
        assert first[key] == after[key]


def test_reminder_policy(client):
    path = API + "/visit-settings"
    assert client.put(path, json={"reminder_seconds": 0}).status_code == 422
    client.put(path, json={"reminder_seconds": 10}).raise_for_status()
    qualify(client)
    slot(client)
    reserve(client).raise_for_status()
    from datetime import datetime

    assert datetime.fromisoformat(
        client.get(VISITS).json()[0]["reminder_due"]
    ) == START - timedelta(seconds=10)
