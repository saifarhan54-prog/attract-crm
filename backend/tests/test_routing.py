from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import uuid4

import pytest
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from app.intake import intake
from app.models import Assignment, Lead, Project, Submission
from app.routing import backfill, rotate
from app.team import seed_team
from test_intake import API, PRIYA, ROHAN, store, client

LEADS = API + "/leads"
ROUTING = API + "/routing"
NAMES = [
    "Kavita Sethi",
    "Aman Rao",
    "Ritu Jain",
    "Veer Patel",
    "Lara Das",
    "Kunal Bhatt",
    "Sanya Mitra",
    "Raj Sen",
]


def buyer(i):
    return {**PRIYA, "name": NAMES[i], "phone": f"+91900004000{i}", "email": ""}


def settings(client):
    return client.get(ROUTING).raise_for_status().json()


def save(client, **updates):
    state = settings(client)
    data = dict(
        mode=state["mode"],
        version=state["version"],
        projects=state["projects"],
        global_ids=state["global_ids"],
        active_ids=[r["id"] for r in state["representatives"] if r["active"]],
    )
    return client.put(ROUTING, json={**data, **updates}).raise_for_status().json()


def create(client, data):
    lead = client.post(LEADS, json=data).raise_for_status().json()
    return client.get(LEADS + "/" + str(lead["id"])).raise_for_status().json()


def test_sequence_and_resume(client, store):
    ids = settings(client)["global_ids"]
    assert len(ids) == 4
    assert [create(client, buyer(i))["owner_id"] for i in range(5)] == ids + ids[:1]
    store.dispose()
    with Session(store) as db, db.begin():
        seed_team(db)
    assert create(client, buyer(5))["owner_id"] == ids[1]
    assert client.get(LEADS + f"?owner_id={ids[0]}").json()["total"] == 2


def test_non_turns(client):
    ids = settings(client)["global_ids"]
    create(client, PRIYA)
    create(client, ROHAN)
    before = settings(client)["cursors"]
    assert (
        client.post(LEADS, json={**PRIYA, "email": ROHAN["email"]}).status_code == 409
    )
    assert client.post(LEADS, json={}).status_code == 422
    assert (
        create(client, {**PRIYA, "source": "Google Ads", "sub_source": "Search"})[
            "owner_id"
        ]
        == ids[0]
    )
    assert settings(client)["cursors"] == before
    assert create(client, buyer(0))["owner_id"] == ids[2]


def test_manual_return_and_stale(client):
    first, second, third, last = settings(client)["global_ids"]
    lead = create(client, PRIYA)
    path = LEADS + f"/{lead['id']}/assignments"
    before = settings(client)["cursors"]
    body = dict(
        version=lead["version"],
        actor_id=settings(client)["actors"][1]["id"],
        reason="Project expertise required",
        rep_id=third,
    )
    assert client.post(path, json=body).status_code == 201
    assert client.post(path, json=body).status_code == 409
    assert create(client, PRIYA)["owner_id"] == third
    assert settings(client)["cursors"] == before
    history = client.get(path).json()
    assert [h["method"] for h in history] == ["initial", "manual"]
    assert history[1]["previous_id"] == first and history[1]["rep_id"] == third
    assert (
        history[1]["actor_id"] == body["actor_id"]
        and history[1]["reason"] == body["reason"]
    )
    assert create(client, ROHAN)["owner_id"] == second


@pytest.mark.parametrize(
    "changes",
    [
        {"reason": "  "},
        {"reason": "!!!??"},
        {"reason": "Other"},
        {"rep_id": 3},
        {"rep_id": 500},
        {"rep_id": 2},
        {"actor_id": 4},
        {"rep_id": 6},
    ],
)
def test_reject_manual(client, changes):
    save(client, active_ids=[3, 4, 5])
    create(client, PRIYA)
    body = dict(version=1, actor_id=1, rep_id=4, reason="Buyer requested a change")
    path = LEADS + "/1/assignments"
    assert client.post(path, json={**body, **changes}).status_code == 422
    assert len(client.get(path).json()) == 1


def test_inactive_and_review(client):
    create(client, PRIYA)
    save(client, active_ids=[5, 6])
    old = create(client, PRIYA)
    assert old["owner_id"] == 3 and not old["owner_active"]
    assert client.get(LEADS + "?owner_id=review").json()["total"] == 1
    assert create(client, ROHAN)["owner_id"] == 5


def test_two_projects_and_switch(client, store):
    with Session(store) as db, db.begin():
        db.add(Project(id="TEST-RIVER", name="Riverstone Court"))
    create(client, PRIYA)
    save(client, mode="project", projects={"TIR-GHY": [4, 6], "TEST-RIVER": [5]})
    assert create(client, buyer(0))["owner_id"] == 4
    assert create(client, {**buyer(1), "project_id": "TEST-RIVER"})["owner_id"] == 5
    assert create(client, PRIYA)["owner_id"] == 3
    assert create(client, buyer(2))["owner_id"] == 6
    assert (
        client.post(
            LEADS + "/1/assignments",
            json=dict(
                rep_id=5, actor_id=1, version=1, reason="Project expertise required"
            ),
        ).status_code
        == 422
    )
    save(client, projects={"TIR-GHY": [], "TEST-RIVER": [5]})
    assert create(client, buyer(3))["owner_id"] is None
    save(client, mode="round_robin")
    assert create(client, buyer(4))["owner_id"] == 4


def test_empty_pool_backfill(client, store):
    first = create(client, PRIYA)
    save(client, active_ids=[])
    for i in range(3):
        assert create(client, buyer(i))["owner_id"] is None
    assert client.get(LEADS + "?owner_id=unassigned").json()["total"] == 3
    save(client, active_ids=[3, 4, 5, 6])
    assert create(client, buyer(1))["owner_id"] is None
    with Session(store) as db, db.begin():
        assert backfill(db) == {"assigned": 3, "unassigned": 0}
        assert backfill(db)["assigned"] == 0
        assert list(db.scalars(select(Lead.owner_id).order_by(Lead.id))) == [
            first["owner_id"],
            4,
            5,
            6,
        ]
        assert db.scalar(select(func.count(Submission.id))) == 5
        assert (
            db.scalar(select(func.count(Assignment.id)).filter_by(method="backfill"))
            == 3
        )


def test_concurrent_distinct_buyers(store):
    barrier = Barrier(8)

    def submit(i):
        with Session(store) as db, db.begin():
            barrier.wait(timeout=10)
            return intake(db, buyer(i), "web")

    with ThreadPoolExecutor(8) as pool:
        assert all(item["result"] == "new" for item in pool.map(submit, range(8)))
    with Session(store) as db:
        assert (
            list(db.scalars(select(Assignment.rep_id).order_by(Assignment.id)))
            == [3, 4, 5, 6] * 2
        )


def test_public_and_csv(client):
    assert client.post(API + "/public/enquiries", json=PRIYA).json() == {
        "result": "received"
    }
    csv = "name,phone,project_id,campaign,source,sub_source\n" + "".join(
        f"{r['name']},{r['phone']},TIR-GHY,Imperial Launch,Website,Project page\n"
        for r in (ROHAN, PRIYA, buyer(1))
    )
    report = client.post(
        API + "/imports/leads?batch_id=" + str(uuid4()), content=csv
    ).json()
    assert (report["new"], report["merged"]) == (2, 1)
    assert {l["name"]: l["owner_id"] for l in client.get(LEADS).json()["items"]} == {
        PRIYA["name"]: 3,
        ROHAN["name"]: 4,
        NAMES[1]: 5,
    }


def test_future_replacement_excludes_owner(client, store):
    save(client, active_ids=[3])
    create(client, PRIYA)
    with Session(store) as db, db.begin():
        assert rotate(db, db.get(Lead, 1, with_for_update=True), "automatic") is None
    save(client, active_ids=[3, 4])
    with Session(store) as db, db.begin():
        assert (
            rotate(db, db.get(Lead, 1, with_for_update=True), "automatic").rep_id == 4
        )


def test_config_validation_and_stale(client):
    body = dict(
        mode="project",
        version=1,
        projects={"TIR-GHY": [3]},
        global_ids=[3],
        active_ids=[3],
    )
    for key, value in [("active_ids", [2]), ("global_ids", [3, 3]), ("projects", {})]:
        assert client.put(ROUTING, json={**body, key: value}).status_code == 422
    assert client.put(ROUTING, json=body).status_code == 200
    assert client.put(ROUTING, json=body).status_code == 409


def test_rollback_includes_assignment_and_turn(client, store):
    with Session(store) as db:
        intake(db, PRIYA, "web")
        db.rollback()
    assert create(client, ROHAN)["owner_id"] == 3
    with Session(store) as db:
        assert db.scalar(select(func.count(Assignment.id))) == 1
