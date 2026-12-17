import csv
import io
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.schema import CreateSchema, DropSchema

from app.database import Base, engine
from app.intake import intake
from app.lead_csv import COLUMNS, read_rows
from app.leads import database
from app.main import app
from app.models import Contact, Lead, Policy, Submission
from app.seed import catalogue, load_demo

API = "/api/v1"
PRIYA = dict(
    name="Priya Sharma",
    phone="+919000000017",
    email="priya.sharma@example.com",
    project_id="TIR-GHY",
    campaign="Imperial Launch",
    source="Website",
    sub_source="Project page",
)
ROHAN = {
    **PRIYA,
    "name": "Rohan Das",
    "phone": "+919000000018",
    "email": "rohan.das@example.com",
}


@pytest.fixture()
def store():
    schema = "test_" + uuid4().hex
    with engine.begin() as conn:
        conn.execute(CreateSchema(schema))
    isolated = create_engine(
        engine.url, connect_args={"options": f"-csearch_path={schema}"}
    )
    try:
        Base.metadata.create_all(isolated)
        with Session(isolated) as db, db.begin():
            catalogue(db)
        yield isolated
    finally:
        isolated.dispose()
        with engine.begin() as conn:
            conn.execute(DropSchema(schema, cascade=True))


@pytest.fixture()
def client(store):
    def isolated_db():
        with Session(store) as db:
            yield db

    app.dependency_overrides[database] = isolated_db
    try:
        from app.auth import COOKIE, digest
        from app.models import LoginSession
        from datetime import datetime, timedelta, timezone

        token = uuid4().hex
        with Session(store) as db, db.begin():
            db.add(
                LoginSession(
                    digest=digest(token),
                    user_id=1,
                    expires=datetime.now(timezone.utc) + timedelta(hours=1),
                )
            )
        yield TestClient(
            app,
            cookies={COOKIE: token},
            headers={"X-Workspace": "local", "X-CSRF-Token": digest("csrf:" + token)},
        )
    finally:
        app.dependency_overrides.clear()


def test_aliases_and_first_source(client):
    def send(**changes):
        return client.post(API + "/leads", json={**PRIYA, **changes}).json()

    first = send(phone="(90000) 00017", email=" Priya.Sharma@EXAMPLE.com ")
    assert first["result"] == "new"
    assert (
        send(phone="91-9000000017", source="Google Ads", sub_source="Search")["result"]
        == "merged"
    )
    assert send(phone=ROHAN["phone"])["result"] == "merged"
    assert send(phone=ROHAN["phone"], email="priya.s@example.com")["result"] == "merged"
    lead = client.get(API + "/leads/1").json()
    assert lead["source"] == "Website" and lead["stage"] == "new"
    assert lead["phone"] == PRIYA["phone"] and lead["email"] == PRIYA["email"]
    assert len(lead["contacts"]) == 4 and lead["duplicates"] == 3
    history = client.get(API + "/leads/1/events").json()
    assert len(history) == 4 and history[1]["fields"]["source"] == "Google Ads"


def test_conflict_and_review(client):
    for buyer in (PRIYA, ROHAN):
        client.post(API + "/leads", json=buyer).raise_for_status()
    conflict = client.post(API + "/leads", json={**PRIYA, "email": ROHAN["email"]})
    assert conflict.status_code == 409
    (item,) = client.get(API + "/conflicts").json()
    assert (item["phone_match"], item["email_match"]) == (1, 2)
    assert all(x["duplicates"] == 0 for x in client.get(API + "/leads").json()["items"])
    client.post(
        API + f"/conflicts/{item['id']}/review", json={"note": "Kept separate"}
    ).raise_for_status()
    assert client.get(API + "/conflicts").json() == []


@pytest.mark.parametrize(
    "change",
    [
        {"source": "Referral"},
        {"project_id": "unknown"},
        {"phone": "1234"},
        {"email": "bad@@example.com"},
        {"name": " "},
        {"email": "a..b@example.com"},
    ],
)
def test_invalid(client, change):
    assert client.post(API + "/leads", json={**PRIYA, **change}).status_code == 422
    assert client.get(API + "/leads").json()["total"] == 0


def test_concurrent(store):
    barrier = Barrier(6)

    def submit(i):
        with Session(store) as db, db.begin():
            barrier.wait(timeout=10)
            return intake(db, {**PRIYA, "notes": str(i)}, "web")["result"]

    with ThreadPoolExecutor(6) as pool:
        results = list(pool.map(submit, range(6)))
    assert results.count("new") == 1 and results.count("merged") == 5
    with Session(store) as db:
        assert db.scalar(select(func.count(Lead.id))) == 1
        assert db.scalar(select(func.count(Submission.id))) == 6
        db.add(Contact(kind="phone", value=PRIYA["phone"], lead_id=1))
        with pytest.raises(IntegrityError):
            db.commit()


def test_csv_and_replay(client):
    stream = io.StringIO()
    writer = csv.DictWriter(stream, COLUMNS)
    writer.writeheader()
    writer.writerows(
        [
            PRIYA,
            ROHAN,
            PRIYA,
            {**PRIYA, "phone": "1"},
            {**PRIYA, "email": ROHAN["email"]},
        ]
    )
    path = API + "/imports/leads?batch_id=" + str(uuid4())
    for _ in range(2):
        report = client.post(path, content=stream.getvalue()).json()
        assert [
            report[k] for k in ("total", "new", "merged", "invalid", "conflict")
        ] == [5, 2, 1, 1, 1]
        assert [e["row"] for e in report["errors"]] == [5, 6]
    assert len(client.get(API + "/leads/1/events").json()) == 2


@pytest.mark.parametrize(
    "content",
    [
        b"phone,name\n123,abc",
        b"\xff",
        b'"open',
        b"x" * 2097153,
        (",".join(COLUMNS) + "\n" + "a\n" * 1001).encode(),
    ],
)
def test_bad_files(content):
    with pytest.raises(ValueError):
        read_rows(content)


def test_filters_and_export(client):
    note = '=SUM(2,3)\n"test"'
    client.post(API + "/leads", json={**PRIYA, "notes": note}).raise_for_status()
    client.post(API + "/leads", json=ROHAN).raise_for_status()
    filters = dict(
        q="SHARMA",
        stage="new",
        campaign=PRIYA["campaign"],
        source="Website",
        project_id="TIR-GHY",
    )
    assert client.get(API + "/leads", params=filters).json()["total"] == 1
    assert client.get(API + "/leads?source=Referral").json()["total"] == 0
    assert (
        client.get(API + "/leads?page=2&limit=1").json()["items"][0]["name"]
        == PRIYA["name"]
    )
    body = client.get(API + "/exports/leads", params=filters).text
    (row,) = csv.DictReader(io.StringIO(body))
    assert row["notes"] == "'" + note and row["phone"] == "'" + PRIYA["phone"]


def test_public_privacy(client):
    visitor = TestClient(app)
    for data in [PRIYA, PRIYA, ROHAN, {**PRIYA, "email": ROHAN["email"]}]:
        assert visitor.post(API + "/public/enquiries", json=data).json() == {
            "result": "received"
        }
    assert visitor.get(API + "/leads").status_code == 403
    assert (
        client.get(
            API + "/leads", headers={"Origin": "https://example.com"}
        ).status_code
        == 403
    )
    assert client.get(API + "/leads").json()["total"] == 2


def test_key_and_rollback(client, store):
    headers = {"Idempotency-Key": str(uuid4())}
    with Session(store) as db:
        intake(db, PRIYA, "manual")
        db.rollback()
    first = client.post(API + "/leads", json=PRIYA, headers=headers).json()
    assert first["result"] == "new"
    assert client.post(API + "/leads", json=PRIYA, headers=headers).json() == first
    assert client.post(API + "/leads", json=ROHAN, headers=headers).status_code == 422


def test_complete_demo_seed_is_reproducible_and_safe(store):
    with Session(store) as db:
        first = load_demo(db)
        assert first["project"] == 1
        assert first["sources"] == 5
        assert first["staff"] == 6
        assert first["units"] == 9
        assert first["buyers"] == 486
        assert first["enquiries"] == 507
        assert first["spend_days"] == 155
        assert first["fixture_outcomes"]["leads.csv"]["new"] == 480
        assert first["fixture_outcomes"]["leads.csv"]["merged"] == 20
        earliest = db.scalar(select(Lead).order_by(Lead.id).limit(1))
        assert (earliest.alert_due - earliest.created).total_seconds() == 3600

        second = load_demo(db)
        assert second["buyers"] == first["buyers"]
        assert second["enquiries"] == first["enquiries"]
        assert second["spend_days"] == first["spend_days"]
        assert second["fixture_outcomes"]["leads.csv"] == first["fixture_outcomes"]["leads.csv"]
        assert second["fixture_outcomes"]["spend.csv"]["inserted"] == 0
        assert second["fixture_outcomes"]["spend.csv"]["unchanged"] == 155
        policy = db.get(Policy, 1)
        assert (policy.alert_seconds, policy.replace_seconds) == (300, 600)


def test_demo_seed_refuses_nonfixture_enquiries(store):
    with Session(store) as db:
        with db.begin():
            intake(db, PRIYA, "manual", "manual:owned-record")
        with pytest.raises(ValueError, match="empty database or records created"):
            load_demo(db)
        assert db.scalar(select(func.count()).select_from(Lead)) == 1
        assert db.scalar(select(func.count()).select_from(Submission)) == 1
