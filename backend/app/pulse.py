"""Deterministic Pulse intelligence built from persisted CRM events."""
from datetime import datetime, timezone, timedelta
from zoneinfo import ZoneInfo
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select, func
from sqlalchemy.orm import Session
from sqlalchemy.dialects.postgresql import insert
from app.auth import database, local_workspace, scope, check_owner
from app.models import (Lead, Channel, Submission, Assignment, Transition, Task, TaskEvent,
    Visit, VisitEvent, Slot, Unit, Spend, Objection, ObjectionEvent, Interaction,
    PulsePolicy, PulseResolution, PulseResolutionEvent, User)
from app.pipeline import create_task, lock_buyer, PipelineError
from app.visits import book

router = APIRouter(prefix="/api/v1/pulse", dependencies=[Depends(local_workspace)])
CATEGORIES = ("Pricing", "Financing", "Location", "Property configuration", "Availability", "Purchase timeline", "Competitor preference", "Other")
now_utc = lambda: datetime.now(timezone.utc)


def _lead(db, lead_id):
    lead = db.get(Lead, lead_id)
    check_owner(db, lead)
    if not lead: raise HTTPException(404, "Buyer not found")
    return lead


def _active_task(db, lead_id):
    return db.scalar(select(Task).where(Task.lead_id == lead_id, Task.state == "pending").order_by(Task.due.desc()))


def recommendations(db, now=None):
    now = now or now_utc()
    policy = db.get(PulsePolicy, 1)
    stalled_days = policy.stalled_days if policy else 7
    rows = db.execute(scope(db, select(Lead, Channel.source).join(Channel))).all()
    ids=[lead.id for lead,_ in rows]
    if not ids: return []
    owner_names=dict(db.execute(select(User.id,User.name)).all())
    pending=list(db.scalars(select(Task).where(Task.lead_id.in_(ids),Task.state=='pending').order_by(Task.due)))
    pending_by_lead={}
    for task in pending: pending_by_lead.setdefault(task.lead_id,[]).append(task)
    active_visits=set(db.scalars(select(Visit.lead_id).where(Visit.lead_id.in_(ids),Visit.state=='confirmed')))
    no_shows={}
    for visit in db.scalars(select(Visit).where(Visit.lead_id.in_(ids),Visit.state=='no_show').order_by(Visit.reserved.desc())):
        no_shows.setdefault(visit.lead_id,visit)
    changed_at=dict(db.execute(select(Transition.lead_id,func.max(Transition.at)).where(Transition.lead_id.in_(ids)).group_by(Transition.lead_id)).all())
    recovery_titles={(task.lead_id,task.title) for task in db.scalars(select(Task).where(Task.lead_id.in_(ids),Task.title.like('Pulse recovery%')))}
    result = []
    def add(cap, kind, prio, lead, source, reason, evidence, action, target):
        result.append(dict(key=f"{kind}:{lead.id}", capability=cap, priority=prio, lead_id=lead.id,
            buyer=lead.name, owner_id=lead.owner_id, owner=owner_names.get(lead.owner_id), source=source, reason=reason,
            evidence=evidence, action=action, target=target))
    for lead, source in rows:
        if lead.stage in ("booked", "lost"): continue
        tasks = pending_by_lead.get(lead.id,[])
        overdue = [t for t in tasks if t.due < now]
        confirmed = lead.id in active_visits
        changed = changed_at.get(lead.id) or lead.created
        if not lead.owner_id:
            add("Guard", f"unassigned:{lead.version}", 1, lead, source, "Buyer has no assigned representative", "No current owner is recorded", "Review assignment", "buyers")
        if not lead.first_contact: add("Guard", "unanswered", 1, lead, source, "No first response is recorded", "The buyer has no first_contact timestamp", "Record contact", "buyers")
        for task in overdue[:1]:
            item=dict(key=f"overdue:{task.id}",capability="Guard",priority=1,lead_id=lead.id,buyer=lead.name,owner_id=lead.owner_id,owner=owner_names.get(lead.owner_id),source=source,reason="A follow-up is overdue",evidence=f"{task.title} was due {task.due.isoformat()}",action="Open follow-ups",target="tasks",task_id=task.id)
            result.append(item)
        idle = max(0, (now - changed).days)
        if idle >= stalled_days: add("Guard", f"stalled:{lead.stage_version}", 2, lead, source, "The opportunity has remained in its current stage", f"{lead.stage}; no stage change for {idle} days (threshold {stalled_days})", "Review opportunity", "buyers")
        no_show = no_shows.get(lead.id)
        if lead.stage == "qualified" and not confirmed and not no_show: add("Guard", f"no_visit:{lead.stage_version}", 2, lead, source, "Qualified buyer has no confirmed visit", "Current stage is Qualified; no confirmed visit exists", "Schedule a visit", "visits")
        if no_show and not confirmed:
            title=f"Pulse recovery · visit {no_show.id}"
            if (lead.id,title) not in recovery_titles:
                result.append(dict(key=f"missed_visit:{no_show.id}",capability="Recover",priority=1,lead_id=lead.id,buyer=lead.name,owner_id=lead.owner_id,owner=owner_names.get(lead.owner_id),source=source,reason="A missed visit has no recorded recovery outcome",evidence=f"Visit {no_show.id} was recorded as no-show; no recovery task exists",action="Review visit and schedule next step",target="visits",visit_id=no_show.id))
    return result


def acquisition_risk(db, items):
    ids = {r['lead_id'] for r in items}
    today=now_utc().astimezone(ZoneInfo('Asia/Kolkata')).date(); start=today-timedelta(days=29)
    lower=datetime.combine(start,datetime.min.time(),ZoneInfo('Asia/Kolkata')); upper=datetime.combine(today+timedelta(days=1),datetime.min.time(),ZoneInfo('Asia/Kolkata'))
    cohort=db.execute(select(Lead.id,Channel.source).join(Channel).where(Lead.created>=lower,Lead.created<upper)).all()
    pairs = [(lead_id,source) for lead_id,source in cohort if lead_id in ids]
    flagged_ids={lead_id for lead_id,_ in pairs}
    if db.info.get('rep'):
        return {"amount": None, "buyers": len(flagged_ids), "available": False, "basis": "Business-wide acquisition expenditure is limited to administrator and manager workspaces; buyer count uses the same 30-day acquisition cohort"}
    if not ids or not flagged_ids: return {"amount": 0.0, "buyers": 0, "available": True, "basis": f"No currently flagged buyers were acquired in the 30-day cohort ({start} to {today}, IST)"}
    sources = {s for _, s in pairs}
    spend = dict(db.execute(select(Spend.source, func.sum(Spend.amount)).where(Spend.source.in_(sources),Spend.day.between(start,today)).group_by(Spend.source)).all())
    counts = {s: sum(1 for _, src in cohort if src == s) for s in sources}
    missing = sources - set(spend)
    missing_cohorts={s for s in sources if counts.get(s,0)==0}
    if missing or missing_cohorts: return {"amount": None, "buyers": len(flagged_ids), "available": False, "missing_sources": sorted(missing), "missing_cohorts": sorted(missing_cohorts), "basis": "Source expenditure or a same-period acquired-buyer denominator is unavailable"}
    flagged={s:len({lid for lid,source in pairs if source==s}) for s in sources}
    amount = sum(float(spend[s]) / counts[s] * flagged[s] for s in sources if counts[s])
    return {"amount": round(amount, 2), "buyers": len(flagged_ids), "available": True, "basis": f"Estimated source spend allocated to distinct flagged buyers acquired in the same 30-day cohort. Formula by source: cohort spend divided by unique cohort buyers, multiplied by flagged cohort buyers. Cohort: {start} to {today}, IST."}


@router.get("")
def centre(limit:int=Query(50,ge=1,le=100),offset:int=Query(0,ge=0),q:str=Query('',max_length=100),db: Session = Depends(database)):
    all_items = recommendations(db)
    risk=acquisition_risk(db,all_items)
    if q.strip(): all_items=[item for item in all_items if q.strip().casefold() in item['buyer'].casefold()]
    total=len(all_items)
    all_keys=[item['key'] for item in all_items]
    all_states={r.key:r for r in db.scalars(select(PulseResolution).where(PulseResolution.key.in_(all_keys))).all()} if all_keys else {}
    for item in all_items: item['status']=all_states[item['key']].status if item['key'] in all_states else 'open'
    all_items.sort(key=lambda r:(r['status'] != 'open', r['priority'], r['key']))
    items=all_items[offset:offset+limit]
    keys=[item['key'] for item in items]
    states = {key:all_states[key] for key in keys if key in all_states}
    history={}
    for event in db.scalars(select(PulseResolutionEvent).where(PulseResolutionEvent.key.in_(keys)).order_by(PulseResolutionEvent.at)) if keys else []:
        history.setdefault(event.key,[]).append({"status":event.status,"note":event.note,"actor":db.get(User,event.actor_id).name,"at":event.at})
    for item in items:
        row = states.get(item['key'])
        item.update(resolution=row.note if row else None, updated_at=row.updated_at if row else None, resolution_history=history.get(item['key'],[]))
    missed_visit_recovery_count = sum(
        item['key'].startswith('missed_visit:') and item['status'] == 'open'
        for item in all_items
    )
    open_items = [item for item in all_items if item.get('status', 'open') == 'open']
    no_show_stmt=select(Visit).join(Lead,Visit.lead_id==Lead.id).where(Visit.state=='no_show')
    if db.info.get('rep'): no_show_stmt=no_show_stmt.where(Lead.owner_id==db.info['rep'])
    missed=list(db.scalars(no_show_stmt))
    missed_ids=[v.id for v in missed]
    replacement_stmt=select(Visit).where(Visit.prior_id.in_(missed_ids)) if missed_ids else select(Visit).where(Visit.id==-1)
    replacements=list(db.scalars(replacement_stmt))
    recovered_ids={v.prior_id for v in replacements if v.state=='completed'}
    rescheduled_ids={v.prior_id for v in replacements}
    recovery_tasks=list(db.scalars(select(Task).where(Task.title.like('Pulse recovery%'))))
    if db.info.get('rep'): recovery_tasks=[t for t in recovery_tasks if db.get(Lead,t.lead_id).owner_id==db.info['rep']]
    completed_tasks=sum(t.state=='completed' for t in recovery_tasks)
    return {"items":items,"total":total,"open_count":len(open_items),"open_buyer_count":len({item['lead_id'] for item in open_items}),"missed_visit_recovery_count":missed_visit_recovery_count,"limit":limit,"offset":offset,"risk":risk,"recovery":{"open_tasks":sum(t.state=='pending' for t in recovery_tasks),"completed_tasks":completed_tasks,"cancelled_tasks":sum(t.state=='cancelled' for t in recovery_tasks),"task_completion_rate":completed_tasks/len(recovery_tasks) if recovery_tasks else None,"eligible_no_shows":len(missed),"rescheduled_visits":len(rescheduled_ids),"completed_recoveries":len(recovered_ids),"conversion_rate":len(recovered_ids)/len(missed) if missed else None,"sample_size":len(missed)},"thresholds":{"stalled_days":(db.get(PulsePolicy,1).stalled_days if db.get(PulsePolicy,1) else 7)},"as_of":now_utc()}

@router.get('/buyers')
def pulse_buyers(q:str='',page:int=1,db:Session=Depends(database)):
    stmt=scope(db,select(Lead.id,Lead.name,Lead.stage,Lead.project_id).order_by(Lead.name,Lead.id))
    if q.strip(): stmt=stmt.where(Lead.name.ilike(f"%{q.strip()}%"))
    rows=db.execute(stmt.offset((page-1)*50).limit(50)).all()
    return [{"id":r.id,"name":r.name,"stage":r.stage,"project_id":r.project_id} for r in rows]


class ResolutionIn(BaseModel):
    status: str
    note: str = Field(min_length=5, max_length=500)


@router.put("/recommendations/{key}")
def resolve(key: str, data: ResolutionIn, db: Session = Depends(database)):
    if data.status not in ('open','resolved','dismissed'): raise HTTPException(422, 'Invalid status')
    item = next((x for x in recommendations(db) if x['key'] == key), None)
    if not item: raise HTTPException(404, 'Recommendation is no longer active')
    clean=' '.join(data.note.split())
    at=now_utc()
    db.execute(insert(PulseResolution).values(key=key,actor_id=db.info['actor'],status=data.status,note=clean,updated_at=at).on_conflict_do_update(index_elements=[PulseResolution.key],set_={"actor_id":db.info['actor'],"status":data.status,"note":clean,"updated_at":at}))
    db.add(PulseResolutionEvent(key=key,status=data.status,note=clean,actor_id=db.info['actor'],at=at))
    db.commit()
    return {"key":key,"status":data.status,"note":clean}


class ObjectionIn(BaseModel):
    category: str
    note: str = Field(min_length=5, max_length=2000)
class ObjectionClose(BaseModel):
    resolution: str = Field(min_length=5, max_length=1000)

@router.post('/objections/{lead_id}')
def add_objection(lead_id:int, data:ObjectionIn, db:Session=Depends(database)):
    lead=_lead(db,lead_id)
    if lead.stage in ('booked','lost'): raise HTTPException(409,'Closed opportunities cannot receive new objections')
    if data.category not in CATEGORIES: raise HTTPException(422,'Choose a supported objection category')
    note=' '.join(data.note.split())
    if len(note)<5: raise HTTPException(422,'Add a meaningful objection note')
    row=Objection(lead_id=lead.id,category=data.category,note=note,status='open',actor_id=db.info['actor'],created_at=now_utc())
    db.add(row); db.flush(); db.add(ObjectionEvent(objection_id=row.id,action='recorded',note=row.note,actor_id=db.info['actor'],at=row.created_at)); db.commit(); db.refresh(row)
    return {"id":row.id,"lead_id":row.lead_id,"category":row.category,"note":row.note,"status":row.status,"actor":db.get(User,row.actor_id).name,"created_at":row.created_at}

@router.patch('/objections/{objection_id}')
def close_objection(objection_id:int,data:ObjectionClose,db:Session=Depends(database)):
    row=db.get(Objection,objection_id,with_for_update=True)
    if not row: raise HTTPException(404,'Objection not found')
    _lead(db,row.lead_id)
    if row.status!='open': raise HTTPException(409,'Objection is already resolved')
    row.status='resolved'; row.resolution=' '.join(data.resolution.split()); row.resolved_at=now_utc(); row.resolved_by=db.info['actor']; db.add(ObjectionEvent(objection_id=row.id,action='resolved',note=row.resolution,actor_id=db.info['actor'],at=row.resolved_at)); db.commit()
    return {"id":row.id,"status":row.status,"resolution":row.resolution,"resolved_at":row.resolved_at}

@router.get('/objections')
def list_objections(db:Session=Depends(database)):
    stmt=select(Objection,Lead.name,Lead.project_id,Lead.stage,Lead.owner_id,Channel.source).select_from(Objection).join(Lead,Objection.lead_id==Lead.id).join(Channel,Lead.channel_id==Channel.id)
    rep=db.info.get('rep')
    if rep: stmt=stmt.where(Lead.owner_id==rep)
    rows=db.execute(stmt.order_by(Objection.created_at.desc())).all()
    result=[]
    for o,name,project,stage,owner,source in rows:
        events=db.scalars(select(ObjectionEvent).where(ObjectionEvent.objection_id==o.id).order_by(ObjectionEvent.at))
        result.append({"id":o.id,"lead_id":o.lead_id,"buyer":name,"project_id":project,"stage":stage,"owner_id":owner,"source":source,"category":o.category,"note":o.note,"status":o.status,"resolution":o.resolution,"actor":db.get(User,o.actor_id).name,"created_at":o.created_at,"resolved_at":o.resolved_at,"history":[{"action":e.action,"note":e.note,"actor":db.get(User,e.actor_id).name,"at":e.at} for e in events]})
    return result

@router.get('/objections/analytics')
def objection_analytics(db:Session=Depends(database)):
    stmt=select(Objection.category,Channel.source,Lead.project_id,Lead.stage,User.name,Objection.lead_id).select_from(Objection).join(Lead,Objection.lead_id==Lead.id).join(Channel,Lead.channel_id==Channel.id).outerjoin(User,Lead.owner_id==User.id)
    if db.info.get('rep'): stmt=stmt.where(Lead.owner_id==db.info['rep'])
    rows=db.execute(stmt).all()
    def group(index):
        out={}
        for r in rows: out.setdefault(str(r[index]),set()).add(r[5])
        return [{"name":k,"objections":sum(1 for r in rows if str(r[index])==k),"unique_buyers":len(v)} for k,v in sorted(out.items())]
    return {"total_objections":len(rows),"unique_buyers":len({r[5] for r in rows}),"by_category":group(0),"by_source":group(1),"by_project":group(2),"by_stage":group(3),"by_representative":group(4)}


@router.get('/timeline/{lead_id}')
def timeline(lead_id:int,db:Session=Depends(database)):
    lead=_lead(db,lead_id); events=[]
    def add(at,kind,label,detail,actor=None): events.append(dict(at=at,kind=kind,label=label,detail=detail,actor=actor))
    ch=db.get(Channel,lead.channel_id); add(lead.created,'created','Enquiry created',f'{ch.source} · {ch.campaign}')
    for s in db.scalars(select(Submission).where(Submission.lead_id==lead_id).order_by(Submission.received)):
        c=db.get(Channel,s.channel_id);add(s.received,'enquiry','Repeat enquiry',f'{c.source} · {c.sub_source}')
    for a in db.scalars(select(Assignment).where(Assignment.lead_id==lead_id).order_by(Assignment.assigned_at)):
        add(a.assigned_at,'assignment',a.method,a.reason,db.get(User,a.actor_id).name if a.actor_id else 'System')
    if lead.first_contact: add(lead.first_contact,'response','First response',f'{lead.contact_channel or "Contact"} · {lead.response_seconds or 0:.0f} seconds',db.get(User,lead.contact_rep_id).name if lead.contact_rep_id else None)
    for i in db.scalars(select(Interaction).where(Interaction.lead_id==lead_id).order_by(Interaction.at)):
        add(i.at,'interaction',i.kind,i.note,db.get(User,i.actor_id).name)
    for t in db.scalars(select(Transition).where(Transition.lead_id==lead_id).order_by(Transition.at)):
        add(t.at,'stage',f'{t.previous} → {t.stage}',t.reason,db.get(User,t.actor_id).name)
    for o in db.scalars(select(Objection).where(Objection.lead_id==lead_id).order_by(Objection.created_at)):
        add(o.created_at,'objection',f'Objection: {o.category}',o.note,db.get(User,o.actor_id).name)
        for oe in db.scalars(select(ObjectionEvent).where(ObjectionEvent.objection_id==o.id).order_by(ObjectionEvent.at)):
            add(oe.at,'objection_'+oe.action,f'Objection {oe.action}',oe.note,db.get(User,oe.actor_id).name)
    for task in db.scalars(select(Task).where(Task.lead_id==lead_id)):
        for e in db.scalars(select(TaskEvent).where(TaskEvent.task_id==task.id).order_by(TaskEvent.at)):
            add(e.at,'task',e.action,f'{task.title} · due {e.due.isoformat()}',db.get(User,e.actor_id).name if e.actor_id else None)
    for v in db.scalars(select(Visit).where(Visit.lead_id==lead_id)):
        slot=db.get(Slot,v.slot_id);add(v.reserved,'visit',v.state,f'{slot.starts.isoformat()} · {v.notes}')
        for e in db.scalars(select(VisitEvent).where(VisitEvent.visit_id==v.id).order_by(VisitEvent.at)): add(e.at,'visit_event',e.action,e.reason,db.get(User,e.actor_id).name if e.actor_id else None)
    unit=db.scalar(select(Unit).where(Unit.lead_id==lead_id))
    if unit:add(unit.allocated_at,'booking','Unit allocated',unit.code)
    events.sort(key=lambda e:e['at'])
    return {"items":events,"intervals":[{"from_event":events[i-1]['label'],"to_event":events[i]['label'],"seconds":int((events[i]['at']-events[i-1]['at']).total_seconds())} for i in range(1,len(events))]}


class InteractionIn(BaseModel):
    kind: str = Field(min_length=3,max_length=40)
    note: str = Field(min_length=5,max_length=2000)

@router.post('/interactions/{lead_id}')
def record_interaction(lead_id:int,data:InteractionIn,db:Session=Depends(database)):
    lead=_lead(db,lead_id)
    if lead.stage in ('booked','lost'): raise HTTPException(409,'Closed opportunities cannot receive new activity')
    if not lead.first_contact: raise HTTPException(409,'Record the first successful response through Record Contact before adding later interactions')
    kind=' '.join(data.kind.split()); note=' '.join(data.note.split())
    if len(kind)<3 or len(note)<5: raise HTTPException(422,'Add a meaningful interaction type and note')
    row=Interaction(lead_id=lead_id,kind=kind,note=note,actor_id=db.info['actor'],at=now_utc())
    db.add(row);db.commit();db.refresh(row)
    return {"id":row.id,"lead_id":row.lead_id,"kind":row.kind,"note":row.note,"actor_id":row.actor_id,"at":row.at}

class RecoverIn(BaseModel):
    visit_id: int
    due: datetime
    description: str = Field(min_length=5,max_length=1000)

class RescheduleIn(BaseModel):
    visit_id: int
    slot_id: int
    reason: str = Field(min_length=5,max_length=500)
    notes: str = Field(default='',max_length=1000)

@router.post('/recover/{lead_id}')
def recover(lead_id:int,data:RecoverIn,db:Session=Depends(database)):
    lead=_lead(db,lead_id)
    if lead.stage in ('booked','lost'): raise HTTPException(409,'Closed opportunities cannot be reopened or recovered')
    if data.due.tzinfo is None: raise HTTPException(422,'Due time must include a timezone')
    try: lock_buyer(db,lead_id)
    except PipelineError as e: raise HTTPException(e.status,str(e))
    visit=db.get(Visit,data.visit_id)
    if not visit or visit.lead_id!=lead_id or visit.state!='no_show': raise HTTPException(409,'Select a recorded missed visit for recovery')
    title=f"Pulse recovery · visit {visit.id}"
    if db.scalar(select(Task.id).where(Task.lead_id==lead_id,Task.title==title)): raise HTTPException(409,'A recovery outcome is already recorded for this visit')
    try:
        task=create_task(db,lead_id,title,' '.join(data.description.split()),data.due)
        db.commit()
    except PipelineError as e: db.rollback(); raise HTTPException(e.status,str(e))
    return {"id":task.id,"lead_id":lead_id,"title":task.title,"state":task.state,"due":task.due,"version":task.version}

@router.post('/recover/{lead_id}/reschedule')
def recover_reschedule(lead_id:int,data:RescheduleIn,db:Session=Depends(database)):
    lead=_lead(db,lead_id)
    if lead.stage in ('booked','lost'): raise HTTPException(409,'Closed opportunities cannot be reopened')
    visit_id=data.visit_id; slot_id=data.slot_id; reason=' '.join(data.reason.split())
    if len(reason)<5: raise HTTPException(422,'A rescheduling reason is required')
    try:
        visit=book(db,lead_id,slot_id,reason,data.notes or 'Rescheduled after recovery',prior_id=visit_id)
        db.commit()
    except Exception as e:
        db.rollback()
        if isinstance(e,HTTPException): raise
        raise
    return {"id":visit.id,"lead_id":visit.lead_id,"slot_id":visit.slot_id,"state":visit.state,"prior_id":visit.prior_id,"reminder_due":visit.reminder_due}

@router.get('/audit')
def audit(db:Session=Depends(database)):
    stmt=scope(db,select(Lead,Channel.source).join(Channel)); rows=db.execute(stmt).all(); total=len(rows); now=now_utc()
    open_rows=[(l,s) for l,s in rows if l.stage not in ('booked','lost')]
    unanswered=[l for l,s in open_rows if not l.first_contact]
    since=now-timedelta(days=30)
    prior_since=now-timedelta(days=60)
    response=[l.response_seconds for l,s in rows if l.response_seconds is not None and l.created>=since]
    prior_response=[l.response_seconds for l,s in rows if l.response_seconds is not None and prior_since<=l.created<since]
    lead_ids=[l.id for l,_ in rows]
    visits=list(db.scalars(select(Visit).where(Visit.lead_id.in_(lead_ids),Visit.reserved>=since)))
    prior_visits=list(db.scalars(select(Visit).where(Visit.lead_id.in_(lead_ids),Visit.reserved>=prior_since,Visit.reserved<since)))
    completed=sum(v.state=='completed' for v in visits); noshow=sum(v.state=='no_show' for v in visits); eligible=completed+noshow
    prior_completed=sum(v.state=='completed' for v in prior_visits); prior_noshow=sum(v.state=='no_show' for v in prior_visits); prior_eligible=prior_completed+prior_noshow
    overdue=list(db.scalars(select(Task).where(Task.state=='pending',Task.due<now)))
    if db.info.get('rep'): overdue=[t for t in overdue if db.get(Lead,t.lead_id).owner_id==db.info['rep']]
    local_today=now.astimezone(ZoneInfo('Asia/Kolkata')).date(); current_start=local_today-timedelta(days=29); previous_start=current_start-timedelta(days=30); previous_end=current_start-timedelta(days=1)
    spend=list(db.execute(select(Spend.source,func.sum(Spend.amount)).where(Spend.day.between(current_start,local_today)).group_by(Spend.source))) if not db.info.get('rep') else []
    prior_spend=dict(db.execute(select(Spend.source,func.sum(Spend.amount)).where(Spend.day.between(previous_start,previous_end)).group_by(Spend.source)).all()) if not db.info.get('rep') else {}
    leads_source={s:sum(1 for l,src in rows if src==s and current_start<=l.created.astimezone(ZoneInfo('Asia/Kolkata')).date()<=local_today) for s,_ in spend}
    prior_leads={s:sum(1 for l,src in rows if src==s and previous_start<=l.created.astimezone(ZoneInfo('Asia/Kolkata')).date()<=previous_end) for s in prior_spend}
    spend_rows=[{"source":s,"spend":float(a),"buyers":leads_source.get(s,0),"cost_per_buyer":round(float(a)/leads_source[s],2) if leads_source.get(s,0) else None,"previous_spend":float(prior_spend.get(s,0)),"previous_buyers":prior_leads.get(s,0),"previous_cost_per_buyer":round(float(prior_spend.get(s,0))/prior_leads[s],2) if prior_leads.get(s,0) else None,"high_cost":bool(leads_source.get(s,0)>=5 and float(a)/leads_source[s]>50000)} for s,a in spend]
    high_cost=[x for x in spend_rows if x['high_cost']]
    transitions=list(db.scalars(select(Transition).where(Transition.lead_id.in_(lead_ids))))
    stage_order=('new','contacted','qualified','visit_booked','visit_done','booked','lost')
    reached={l.id:{'new',l.stage} for l,_ in rows}
    for transition in transitions: reached.setdefault(transition.lead_id,set()).add(transition.stage)
    current_distribution={stage:sum(l.stage==stage for l,_ in rows) for stage in stage_order}
    progression={stage:sum(stage in reached.get(l.id,set()) for l,_ in rows) for stage in stage_order}
    conversion={}
    for index,stage in enumerate(stage_order):
        denominator=len(rows) if stage in ('new','contacted','lost') else progression[stage_order[index-1]]
        conversion[stage]=progression[stage]/denominator if denominator else None
    objections=list(db.scalars(select(Objection).where(Objection.lead_id.in_(lead_ids),Objection.created_at>=since)))
    category_counts={}
    for objection in objections: category_counts[objection.category]=category_counts.get(objection.category,0)+1
    objection_categories=[{"name":k,"objections":n} for k,n in sorted(category_counts.items())]
    weak_stage=any(rate is not None and rate<0.2 and progression[stage_order[index-1]]>=5 for index,(stage,rate) in enumerate(conversion.items()) if index>1 and stage not in ('lost','new'))
    return {"window_days":30,"thresholds":{"slow_response_seconds":3600,"high_cost_inr_per_buyer":50000,"weak_stage_conversion":0.20,"minimum_response_sample":5,"minimum_visit_sample":5,"minimum_stage_sample":5,"minimum_cost_cohort":5},"measures":[
        {"key":"response","label":"Average first response","value_seconds":round(sum(response)/len(response),1) if response else None,"sample_size":len(response),"previous_value_seconds":round(sum(prior_response)/len(prior_response),1) if prior_response else None,"previous_sample_size":len(prior_response),"period_days":30,"threshold_seconds":3600,"finding":"Recorded responses exceed the one-hour review threshold" if len(response)>=5 and sum(response)/len(response)>3600 else ("Insufficient recent response sample" if len(response)<5 else "Below the review threshold"),"action":"Review first response workflow" if len(response)>=5 and sum(response)/len(response)>3600 else None},
        {"key":"visits","label":"Visit no-show rate","value":noshow/eligible if eligible else None,"no_shows":noshow,"completed":completed,"sample_size":eligible,"previous_value":prior_noshow/prior_eligible if prior_eligible else None,"previous_sample_size":prior_eligible,"period_days":30,"threshold":0.25,"finding":"No-show share exceeds 25%" if eligible>=5 and noshow/eligible>0.25 else ("Insufficient recorded visit outcomes" if eligible<5 else "Below the review threshold"),"action":"Review visit confirmation and recovery process" if eligible>=5 and noshow/eligible>0.25 else None},
        {"key":"followups","label":"Overdue follow-ups","value":len(overdue),"sample_size":len(overdue),"threshold":1,"finding":f"{len(overdue)} pending tasks are past due" if overdue else "No overdue follow-ups recorded","action":"Prioritize overdue follow-ups" if overdue else None},
        {"key":"stages","label":"Stage progression","progression":{"counts":progression,"conversion":conversion,"denominator":"All scoped buyers for New, Contacted and Lost; previous reached stage for subsequent stages"},"current_distribution":current_distribution,"sample_size":len(rows),"period":"Current scoped buyer set; prior recorded transitions are included","threshold":"Review conversion below 20% only when preceding stage has at least 5 buyers","finding":"A stage conversion is below 20% at an eligible sample" if weak_stage else ("Cumulative stage progression and current distribution are separate; counts describe records and do not prove causation" if rows else "Insufficient buyer records"),"action":"Review stage handoffs and follow-up evidence" if weak_stage else ("Compare source and representative cohorts in Sales Performance" if rows else None)},
        {"key":"spend","label":"Acquisition cost per buyer","sources":spend_rows,"sample_size":sum(leads_source.values()),"period_days":30,"previous_window_days":30,"threshold_inr_per_buyer":50000,"minimum_sample":5,"finding":"Business-wide expenditure is not available in a representative workspace" if db.info.get('rep') else ("High source-level recorded cost merits review" if high_cost else ("No eligible acquired buyers for recorded source spend" if not spend_rows else "No eligible source exceeds the review threshold")),"action":"Review campaign quality alongside response and conversion" if high_cost else None},
        {"key":"objections","label":"Recurring objections","categories":objection_categories,"sample_size":len(objections),"period_days":30,"threshold":3,"finding":"Categories with three or more recorded objections merit review" if any(x['objections']>=3 for x in objection_categories) else ("Insufficient objection records" if not objections else "No category meets the review threshold"),"action":"Review buyer feedback and project information" if any(x['objections']>=3 for x in objection_categories) else None},
        {"key":"unanswered","label":"Unanswered open buyers","value":len(unanswered),"sample_size":len(open_rows),"denominator":len(open_rows),"finding":f"{len(unanswered)} of {len(open_rows)} open buyers have no recorded first response" if open_rows else "No open buyers in scope","action":"Open the Action Centre" if unanswered else None}]}
class PulseSettingsIn(BaseModel):
    stalled_days: int = Field(ge=1,le=365)

@router.put('/settings')
def pulse_settings(data:PulseSettingsIn,db:Session=Depends(database)):
    row=db.get(PulsePolicy,1,with_for_update=True)
    if row: row.stalled_days=data.stalled_days
    else: db.add(PulsePolicy(id=1,stalled_days=data.stalled_days))
    db.commit()
    return {"stalled_days":data.stalled_days}
