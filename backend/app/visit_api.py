from datetime import date, datetime, time, timedelta
from typing import Literal
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field, StrictInt, AwareDatetime
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.leads import database, local_workspace
from app.auth import scope
from app.models import Slot, Visit, VisitEvent, Policy, Lead, Unit, User
from app.visits import IST, create_slot, edit_slot, occupied, book, outcome, allocate
from app.response import utcnow

router = APIRouter(prefix="/api/v1", dependencies=[Depends(local_workspace)])


class Start(BaseModel):
    starts: AwareDatetime
    ends: AwareDatetime
    capacity: StrictInt = Field(default=1, ge=1, le=100)


class Edit(BaseModel):
    capacity: StrictInt = Field(ge=1, le=100)
    enabled: bool


class Reservation(BaseModel):
    lead_id: StrictInt
    slot_id: StrictInt
    reason: str
    notes: str = Field(default="", max_length=1000)
    prior_id: StrictInt | None = None


class Outcome(BaseModel):
    state: Literal["completed", "cancelled", "no_show"]
    reason: str


class Sale(BaseModel):
    unit_code: str
    reason: str
    stage_version: StrictInt


class Reminder(BaseModel):
    reminder_seconds: StrictInt = Field(ge=1, le=86400)


@router.get("/visit-settings")
def settings(db: Session = Depends(database)):
    return {"reminder_seconds": db.get(Policy, 1).reminder_seconds}


@router.put("/visit-settings")
def save(data: Reminder, db: Session = Depends(database)):
    with db.begin():
        db.get(Policy, 1, with_for_update=True).reminder_seconds = data.reminder_seconds
    return data


@router.post("/projects/{project_id}/slots", status_code=201)
def create(project_id: str, data: Start, db: Session = Depends(database)):
    with db.begin():
        slot = create_slot(db, project_id, **data.model_dump())
        return {"id": slot.id, "starts": slot.starts, "ends": slot.ends}


@router.patch("/slots/{slot_id}")
def edit(slot_id: int, data: Edit, db: Session = Depends(database)):
    with db.begin():
        slot = edit_slot(db, slot_id, **data.model_dump())
        return {"id": slot.id, "capacity": slot.capacity, "enabled": slot.enabled}


@router.get("/projects/{project_id}/slots")
def calendar(
    project_id: str,
    day: date,
    days: int = Query(1, ge=1, le=7),
    db: Session = Depends(database),
):
    start = datetime.combine(day, time.min, IST)
    rows = db.execute(
        select(Slot, occupied(Slot.id).scalar_subquery())
        .where(
            Slot.project_id == project_id,
            Slot.starts >= start,
            Slot.starts < start + timedelta(days=days),
        )
        .order_by(Slot.starts)
    )
    now = utcnow()
    return [
        dict(
            id=s.id,
            starts=s.starts,
            ends=s.ends,
            capacity=s.capacity,
            reserved=n,
            enabled=s.enabled,
            available=s.capacity - n if s.enabled and s.starts > now else 0,
        )
        for s, n in rows
    ]


@router.post("/visits", status_code=201)
def reserve(data: Reservation, db: Session = Depends(database)):
    with db.begin():
        visit = book(db, **data.model_dump())
        return {
            "id": visit.id,
            "state": visit.state,
            "reminder_due": visit.reminder_due,
        }


@router.patch("/visits/{visit_id}")
def finish(visit_id: int, data: Outcome, db: Session = Depends(database)):
    with db.begin():
        visit = outcome(db, visit_id, **data.model_dump())
        return {"id": visit.id, "state": visit.state}


@router.get("/visits")
def visits(
    project_id: str = "", lead_id: int | None = None, db: Session = Depends(database)
):
    stmt = (
        select(Visit, Slot, Lead.name, User.name)
        .join_from(Visit, Slot)
        .join_from(Visit, Lead)
        .join_from(Visit, User, Visit.rep_id == User.id)
    )
    stmt = scope(db, stmt)
    if project_id:
        stmt = stmt.where(Slot.project_id == project_id)
    if lead_id is not None:
        stmt = stmt.where(Visit.lead_id == lead_id)
    rows = db.execute(stmt.order_by(Slot.starts, Visit.id)).all()
    history = {}
    for event in db.scalars(
        select(VisitEvent)
        .where(VisitEvent.visit_id.in_([v.id for v, *_ in rows]))
        .order_by(VisitEvent.id)
    ):
        history.setdefault(event.visit_id, []).append(event)
    return [
        dict(
            id=v.id,
            slot_id=s.id,
            lead_id=v.lead_id,
            buyer=name,
            representative=rep,
            project_id=s.project_id,
            starts=s.starts,
            ends=s.ends,
            notes=v.notes,
            state=v.state,
            reserved=v.reserved,
            prior_id=v.prior_id,
            reminder_due=v.reminder_due,
            reminder_state=v.reminder_state,
            history=history.get(v.id, []),
        )
        for v, s, name, rep in rows
    ]


@router.get("/projects/{project_id}/units")
def units(project_id: str, db: Session = Depends(database)):
    owned = set(
        db.scalars(scope(db, select(Lead.id)).join(Unit, Unit.lead_id == Lead.id))
    )
    return [
        dict(
            code=u.code,
            tower=u.tower,
            configuration=u.configuration,
            status="booked" if u.lead_id else "available",
            lead_id=u.lead_id if u.lead_id in owned else None,
            allocated_at=u.allocated_at if u.lead_id in owned else None,
        )
        for u in db.scalars(
            select(Unit).filter_by(project_id=project_id).order_by(Unit.code)
        )
    ]


@router.post("/leads/{lead_id}/booking")
def sale(lead_id: int, data: Sale, db: Session = Depends(database)):
    with db.begin():
        unit = allocate(db, lead_id, data.unit_code, data.reason, data.stage_version)
        return {
            "stage": "booked",
            "unit_code": unit.code,
            "allocated_at": unit.allocated_at,
        }
