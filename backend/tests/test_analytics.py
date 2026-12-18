from datetime import datetime
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.models import Lead, Submission
from app.visits import IST, outcome
from test_intake import API, client, store, PRIYA, ROHAN
from test_visits import qualify, slot, reserve, END
from test_routing import create

IMPORT = API + "/imports/spend"
REPORT = API + "/reports/spend?from=2020-01-01&to=2020-01-01"
HEADER = "source,date,amount\n"


def test_import(client):
    assert client.get(API + "/templates/spend").text.strip() == HEADER.strip()
    for raw in [b"invalid", b"\xff", HEADER]:
        assert client.post(IMPORT, content=raw).status_code == 422
    raw = (
        HEADER
        + "Website,2020-01-01,0\nWebsite,2020-01-01,5\nBad,2020-01-01,1\nReferral,2020-02-30,1\nReferral,2020-01-01,-1\nReferral,2020-01-01,1.001"
    )
    result = client.post(IMPORT, content=raw).json()
    assert result["inserted"] == 1 and result["rejected"] == 5
    assert client.post(IMPORT, content=raw).json()["unchanged"] == 1
    total = client.get(REPORT).raise_for_status().json()["total"]
    assert total["amount"] == 0 and total["cpl"] is None and total["coverage"] == 1


def test_costs(client, store):
    qualify(client)
    create(client, ROHAN)
    client.post(
        API + "/leads", json={**PRIYA, "source": "Google Ads", "sub_source": "Search"}
    ).raise_for_status()
    for i in (1, 2):
        slot(client, offset=i)
        reserve(client, 1, i).raise_for_status()
        with Session(store) as db, db.begin():
            outcome(
                db,
                i,
                "completed",
                "Completed tour",
                lambda: END.replace(year=END.year + 1),
            )
    client.post(
        API + "/leads/1/booking",
        json=dict(unit_code="T1-0504", reason="Selected Windsor", stage_version=6),
    ).raise_for_status()
    with Session(store) as db, db.begin():
        for i in (1, 2):
            db.get(Lead, i).created = datetime(2020, 1, i, tzinfo=IST)
        submissions = list(db.scalars(select(Submission).order_by(Submission.id)))
        submissions[0].received = datetime(2020, 1, 1, tzinfo=IST)
        submissions[-1].received = datetime(2020, 1, 2, tzinfo=IST)
    assert client.get(REPORT).json()["total"]["amount"] is None
    client.post(
        IMPORT, content=HEADER + "Website,2020-01-01,100.01\nWebsite,2020-01-02,20"
    )
    row = client.get(REPORT + "&source=Website").json()["total"]
    assert row["leads"] == row["visits"] == row["bookings"] == 1
    assert row["enquiries"] == 1
    assert row["cpb"] == row["cpv"] == row["cpl"] == 100.01
    google = client.get(REPORT + "&source=Google%20Ads").json()["total"]
    assert google["leads"] == 0 and google["enquiries"] == 0
    later = client.get(REPORT.replace("to=2020-01-01", "to=2020-01-02") + "&source=Google%20Ads").json()["total"]
    assert later["leads"] == 0 and later["enquiries"] == 1
    assert (
        client.get(REPORT.replace("to=2020-01-01", "to=2020-01-02")).json()["total"][
            "cpl"
        ]
        == 60.01
    )


FUNNEL = REPORT.replace("spend", "funnel")


def test_funnel(client, store):
    first = qualify(client)
    create(client, ROHAN)
    slot(client)
    reserve(client).raise_for_status()
    client.patch(
        API + "/visits/1", json=dict(state="cancelled", reason="Buyer postponed tour")
    ).raise_for_status()
    client.post(
        API + "/leads/1/stages",
        json=dict(stage="lost", stage_version=4, reason="Moving to Mumbai"),
    ).raise_for_status()
    with Session(store) as db, db.begin():
        for i in (1, 2):
            db.get(Lead, i).created = datetime(2020, 1, 1, tzinfo=IST)
        db.get(Lead, 1).response_seconds = 24
    report = client.get(FUNNEL).raise_for_status().json()
    t = report["total"]
    assert t["avg_seconds"] == 24 and t["unanswered"] == 1
    assert t["reached"]["visit_booked"] == [1] and t["current"]["visit_booked"] == []
    assert t["current"]["lost"] == [1] and t["current"]["new"] == [2]
    assert t["conversion"]["contacted"] == t["conversion"]["lost"] == 0.5
    assert t["conversion"]["qualified"] == 1 and t["conversion"]["booked"] is None
    assert report["daily_acquisitions"] == [{"day": "2020-01-01", "count": 2}]
    assert len(report["by_rep"]) == 2 and len(report["by_source"]) == 1
    rep = client.get(FUNNEL + "&owner_id=" + str(first["owner_id"])).json()["total"]
    assert rep["reached"]["new"] == [1]
    empty = client.get(FUNNEL + "&source=Referral").json()["total"]
    assert empty["avg_seconds"] is None and empty["conversion"]["lost"] is None
    assert client.get(FUNNEL + "&source=Referral").json()["daily_acquisitions"] == []


def test_mean_includes_zero(client, store):
    qualify(client)
    qualify(client, ROHAN)
    with Session(store) as db, db.begin():
        for i in (1, 2):
            lead = db.get(Lead, i)
            lead.created = datetime(2020, 1, 1, tzinfo=IST)
            lead.response_seconds = (i - 1) * 35
    assert client.get(FUNNEL).json()["total"]["avg_seconds"] == 17.5
