from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from threading import Barrier

import pytest
from sqlalchemy.orm import Session

from app.models import Task
from test_intake import API, PRIYA, store, client
from test_routing import create

BUYER = API + "/leads/1"
STAGES = BUYER + "/stages"
TASKS = API + "/tasks"
CONTACT = dict(channel="Phone", note="Confirmed interest in Windsor")


def move(client, stage, version, reason="Budget confirmed by buyer"):
    return client.post(
        STAGES, json=dict(stage=stage, reason=reason, stage_version=version)
    )


def due(days=2):
    return (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()


def follow(client, **kwargs):
    return client.post(
        BUYER + "/tasks",
        json={
            **dict(title="Discuss plan", description="Review layout", due=due()),
            **kwargs,
        },
    )


def test_atomic_contact_and_history(client):
    create(client, PRIYA)
    assert (
        client.post(BUYER + "/contacts", json={**CONTACT, "reason": " "}).status_code
        == 422
    )
    assert client.get(BUYER).json()["first_contact"] is None
    first = client.post(BUYER + "/contacts", json=CONTACT).raise_for_status().json()
    assert client.get(BUYER).json()["stage"] == "contacted"
    assert move(client, "qualified", 0).status_code == 409
    move(client, "qualified", 1).raise_for_status()
    assert client.post(BUYER + "/contacts", json=CONTACT).json() == first
    move(client, "lost", 2, "Buyer chose another location").raise_for_status()
    assert move(client, "contacted", 3).status_code == 422
    history = client.get(STAGES).raise_for_status().json()
    assert [(h["previous"], h["stage"]) for h in history] == [
        ("new", "contacted"),
        ("contacted", "qualified"),
        ("qualified", "lost"),
    ]
    assert history[0]["at"] == first["first_contact"]
    assert all(h["actor"] == "Vikram Malhotra" and h["reason"] for h in history)


@pytest.mark.parametrize(
    "stage", ["contacted", "qualified", "visit_booked", "visit_done", "booked", "other"]
)
def test_no_shortcuts(client, stage):
    create(client, PRIYA)
    assert move(client, stage, 0).status_code == 422
    assert client.get(STAGES).json() == []


@pytest.mark.parametrize("reason", ["", "  ", "other", "!!!123", "aaaaaa"])
def test_reason(client, reason):
    create(client, PRIYA)
    assert move(client, "lost", 0, reason).status_code == 422


def test_concurrent(client):
    create(client, PRIYA)
    client.post(BUYER + "/contacts", json=CONTACT).raise_for_status()
    gate = Barrier(2)

    def race(stage):
        gate.wait(timeout=5)
        return move(client, stage, 1).status_code

    with ThreadPoolExecutor(2) as pool:
        results = sorted(pool.map(race, ["qualified", "lost"]))
    assert results[0] == 200 and results[1] in (409, 422)
    assert len(client.get(STAGES).json()) == 2


def test_task_updates(client):
    create(client, PRIYA)
    follow(client).raise_for_status()
    assert (
        client.get(TASKS + "?view=upcoming")
        .raise_for_status()
        .json()["counts"]["upcoming"]
        == 1
    )
    url = TASKS + "/1"
    client.patch(
        url, json=dict(action="rescheduled", version=1, due=due(4))
    ).raise_for_status()
    assert (
        client.patch(url, json=dict(action="completed", version=1)).status_code == 409
    )
    client.patch(url, json=dict(action="completed", version=2)).raise_for_status()
    task = client.get(TASKS + "?lead_id=1").json()["items"][0]
    assert task["completed_at"] and [h["action"] for h in task["history"]] == [
        "created",
        "rescheduled",
        "completed",
    ]
    assert client.get(TASKS + "?view=completed").json()["counts"]["completed"] == 1
    assert (
        client.patch(url, json=dict(action="cancelled", version=3)).status_code == 409
    )


def test_cancel_and_terminal(client):
    create(client, PRIYA)
    for _ in range(2):
        follow(client).raise_for_status()
    client.patch(
        TASKS + "/1", json=dict(action="cancelled", version=1)
    ).raise_for_status()
    move(client, "lost", 0, "Relocated to another city").raise_for_status()
    assert follow(client).status_code == 422
    assert client.get(TASKS + "?view=cancelled").json()["counts"]["cancelled"] == 2
    assert client.get(API + "/leads?response=unanswered").json()["total"] == 0


def test_validation_and_overdue(client, store):
    create(client, PRIYA)
    for fields in (
        {"title": " "},
        {"description": ""},
        {"due": due(-1)},
        {"due": "2030-01-01T10:00"},
    ):
        assert follow(client, **fields).status_code == 422
    follow(client).raise_for_status()
    with Session(store) as db, db.begin():
        db.get(Task, 1).due = datetime.now(timezone.utc) - timedelta(seconds=30)
    assert client.get(TASKS + "?view=overdue").json()["items"][0]["overdue"]
    assert client.get(TASKS + "?view=today").json()["items"] == []
    assert client.get(TASKS + "?view=upcoming").json()["items"] == []


def test_owner_follow_and_legacy(client, store):
    from app.models import Lead

    create(client, PRIYA)
    original = datetime.now(timezone.utc)
    with Session(store) as db, db.begin():
        buyer = db.get(Lead, 1)
        buyer.first_contact = original
        buyer.response_seconds = 42
    follow(client).raise_for_status()
    client.post(
        BUYER + "/assignments",
        json=dict(actor_id=2, version=1, rep_id=4, reason="Manager decision"),
    ).raise_for_status()
    assert client.get(TASKS).json()["items"][0]["representative"] == "Ishita Sen"
    move(client, "contacted", 0, "Reviewed previous contact").raise_for_status()
    lead = client.get(BUYER).json()
    assert (
        lead["response_seconds"] == 42
        and datetime.fromisoformat(lead["first_contact"]) == original
    )
