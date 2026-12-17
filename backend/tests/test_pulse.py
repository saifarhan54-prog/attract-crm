from datetime import datetime, timezone, timedelta
from sqlalchemy import select, func
from sqlalchemy.orm import Session
from app.models import Objection, ObjectionEvent, Interaction, PulsePolicy, Task
from app import pulse as pulse_engine
from test_intake import API, PRIYA, ROHAN, client, store
from test_routing import create
from test_auth import accounts
from test_visits import qualify, slot, reserve, START, END
from app.visits import outcome


def test_action_centre_trace_guard_and_configuration(client, store):
    lead=create(client,PRIYA)
    pulse=client.get(API+"/pulse").raise_for_status().json()
    assert any(x["key"]==f"unanswered:{lead['id']}" for x in pulse["items"])
    assert pulse["open_buyer_count"] == len({item["lead_id"] for item in pulse["items"] if item["status"] == "open"})
    resolved=client.put(API+f"/pulse/recommendations/unanswered:{lead['id']}",json={"status":"resolved","note":"Called and recorded the first successful response"})
    assert resolved.status_code==200
    assert client.get(API+"/pulse").json()["items"][0]["resolution_history"][0]["status"]=="resolved"
    client.post(API+f"/leads/{lead['id']}/contacts",json={"channel":"Phone","note":"Discussed the floor plan"}).raise_for_status()
    client.post(API+f"/pulse/interactions/{lead['id']}",json={"kind":"Follow-up call","note":"Buyer requested the Windsor brochure"}).raise_for_status()
    timeline=client.get(API+f"/pulse/timeline/{lead['id']}").raise_for_status().json()
    assert any(x["kind"]=="interaction" and x["actor"]=="Rajiv Khanna" for x in timeline["items"])
    assert len(timeline["intervals"])==len(timeline["items"])-1
    assert client.put(API+"/pulse/settings",json={"stalled_days":0}).status_code==422
    assert client.put(API+"/pulse/settings",json={"stalled_days":14}).json()=={"stalled_days":14}
    audit=client.get(API+"/pulse/audit").raise_for_status().json()
    visit_metric=next(x for x in audit["measures"] if x["key"]=="visits")
    assert visit_metric["value"] is None and visit_metric["sample_size"]==0
    with Session(store) as db:
        assert db.get(PulsePolicy,1).stalled_days==14


def test_objection_recording_analytics_and_resolution_history(client, store):
    lead=create(client,PRIYA)
    created=client.post(API+f"/pulse/objections/{lead['id']}",json={"category":"Pricing","note":"Buyer needs a clearer payment schedule"})
    assert created.status_code==200
    assert client.post(API+f"/pulse/objections/{lead['id']}",json={"category":"invented","note":"This is not supported"}).status_code==422
    report=client.get(API+"/pulse/objections/analytics").json()
    assert report["total_objections"]==report["unique_buyers"]==1
    assert client.get(API+"/pulse/objections").json()[0]["buyer"]=="Priya Sharma"
    assert report["by_category"][0]["name"]=="Pricing"
    ended=client.patch(API+f"/pulse/objections/{created.json()['id']}",json={"resolution":"Shared the current instalment options"})
    assert ended.status_code==200
    assert client.patch(API+f"/pulse/objections/{created.json()['id']}",json={"resolution":"A second resolution"}).status_code==409
    with Session(store) as db:
        assert len(list(db.scalars(select(ObjectionEvent))))==2
    timeline=client.get(API+f"/pulse/timeline/{lead['id']}").json()["items"]
    assert {x["kind"] for x in timeline}>={"objection","objection_resolved"}


def test_recovery_queue_creates_one_task_for_recorded_no_show(client, store):
    lead=qualify(client)
    place=slot(client)
    reserve(client,lead['id'],place).raise_for_status()
    with Session(store) as db, db.begin():
        outcome(db,1,"no_show","Buyer could not attend",lambda:END+timedelta(minutes=2))
    snapshot=client.get(API+"/pulse").json()
    assert snapshot["missed_visit_recovery_count"]==1
    items=snapshot["items"]
    case=next(x for x in items if x["capability"]=="Recover" and x["lead_id"]==lead["id"])
    future=(datetime.now(timezone.utc)+timedelta(days=2)).isoformat()
    payload={"visit_id":case["visit_id"],"due":future,"description":"Call buyer and agree a new visit date"}
    result=client.post(API+f"/pulse/recover/{lead['id']}",json=payload)
    assert result.status_code==200
    assert client.post(API+f"/pulse/recover/{lead['id']}",json=payload).status_code==409
    reslot=slot(client,offset=2)
    rescheduled=client.post(API+f"/pulse/recover/{lead['id']}/reschedule",json={"visit_id":case["visit_id"],"slot_id":reslot,"reason":"Buyer requested a later Saturday tour","notes":"Rescheduled Windsor visit"})
    assert rescheduled.status_code==200 and rescheduled.json()["prior_id"]==case["visit_id"]
    snapshot=client.get(API+"/pulse").json()
    recovery=snapshot["recovery"]
    assert recovery["eligible_no_shows"]==1 and recovery["rescheduled_visits"]==1 and recovery["completed_recoveries"]==0 and recovery["conversion_rate"]==0
    assert snapshot["missed_visit_recovery_count"]==0
    with Session(store) as db:
        assert len(list(db.scalars(select(Task).where(Task.title.like("Pulse recovery%")))))==1
    timeline=client.get(API+f"/pulse/timeline/{lead['id']}").json()["items"]
    assert any(x["kind"]=="task" and "Pulse recovery" in x["detail"] for x in timeline)


def test_representative_cannot_read_another_buyers_pulse_context(client, accounts):
    lead=create(client,PRIYA)
    owner=accounts(lead["owner_id"])
    outsider=accounts(4 if lead["owner_id"]!=4 else 3)
    assert owner.get(API+f"/pulse/timeline/{lead['id']}").status_code==200
    assert outsider.get(API+f"/pulse/timeline/{lead['id']}").status_code==404
    assert outsider.post(API+f"/pulse/interactions/{lead['id']}",json={"kind":"Call","note":"Should not be recorded"}).status_code==404
    scoped=outsider.get(API+"/pulse").json()
    assert all(x["owner_id"]==outsider.get(API+"/session").json()["id"] for x in scoped["items"] if x["lead_id"]==lead["id"])
    assert outsider.put(API+"/pulse/settings",json={"stalled_days":7}).status_code==403
    assert outsider.get(API+"/pulse/audit").json()["measures"][4]["finding"]=="Business-wide expenditure is not available in a representative workspace"


def test_acquisition_risk_uses_unique_same_window_source_cohort(client,store):
    from decimal import Decimal
    from zoneinfo import ZoneInfo
    from app.models import Spend

    create(client,PRIYA)
    second=create(client,ROHAN)
    client.post(API+f"/leads/{second['id']}/contacts",json={"channel":"Phone","note":"Confirmed buyer requirements"}).raise_for_status()
    today=datetime.now(timezone.utc).astimezone(ZoneInfo('Asia/Kolkata')).date()
    with Session(store) as db, db.begin():
        db.add(Spend(source='Website',day=today,amount=Decimal('200.00')))
    repeated=client.post(API+"/leads",json={**PRIYA,"source":"Google Ads","sub_source":"Search"})
    assert repeated.raise_for_status().json()['result']=='merged'
    snapshot=client.get(API+"/pulse").raise_for_status().json()
    assert snapshot['risk']['buyers']==1
    assert snapshot['risk']['amount']==100.0
    assert '30-day cohort' in snapshot['risk']['basis']


def test_acquisition_risk_counts_only_flagged_buyers_in_spend_cohort(client, store):
    from decimal import Decimal
    from zoneinfo import ZoneInfo
    from app.models import Lead, Spend

    old_flagged=create(client,PRIYA)
    recent_unflagged=create(client,ROHAN)
    client.post(API+f"/leads/{recent_unflagged['id']}/contacts",json={"channel":"Phone","note":"Discussed the requested project details"}).raise_for_status()
    today=datetime.now(timezone.utc).astimezone(ZoneInfo('Asia/Kolkata')).date()
    with Session(store) as db, db.begin():
        db.get(Lead,old_flagged['id']).created=datetime.now(timezone.utc)-timedelta(days=45)
        db.add(Spend(source='Website',day=today,amount=Decimal('100.00')))
    risk=client.get(API+"/pulse").raise_for_status().json()['risk']
    assert risk['buyers']==0
    assert risk['amount']==0.0
    assert 'No currently flagged buyers were acquired in the 30-day cohort' in risk['basis']


def test_open_recommendation_count_is_not_limited_to_current_page(client, monkeypatch):
    lead=create(client,PRIYA)
    def recommendation(key):
        return {"key":key,"capability":"Guard","priority":1,"lead_id":lead['id'],"buyer":lead['name'],
            "owner_id":lead['owner_id'],"owner":"Ishita Sen","source":"Website","reason":"Recorded issue",
            "evidence":"Recorded fixture evidence","action":"Review","target":"buyers"}
    monkeypatch.setattr(pulse_engine,"recommendations",lambda _db:[recommendation("flag:one"),recommendation("flag:two"),recommendation("flag:three")])
    page=client.get(API+"/pulse?limit=1").raise_for_status().json()
    assert page['total']==3
    assert page['open_count']==3
    assert len(page['items'])==1
