from datetime import datetime
from sqlalchemy.orm import Session
from app.models import Lead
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
    assert client.get(REPORT).json()["total"]["amount"] is None
    client.post(
        IMPORT, content=HEADER + "Website,2020-01-01,100.01\nWebsite,2020-01-02,20"
    )
    row = client.get(REPORT + "&source=Website").json()["total"]
    assert row["leads"] == row["visits"] == row["bookings"] == 1
    assert row["cpb"] == row["cpv"] == row["cpl"] == 100.01
    assert client.get(REPORT + "&source=Google%20Ads").json()["total"]["leads"] == 0
    assert (
        client.get(REPORT.replace("to=2020-01-01", "to=2020-01-02")).json()["total"][
            "cpl"
        ]
        == 60.01
    )
