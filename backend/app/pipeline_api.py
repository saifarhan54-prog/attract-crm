from datetime import date, time, datetime, timedelta, timezone
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field, StrictInt, AwareDatetime
from sqlalchemy import select, case, func
from sqlalchemy.orm import Session

from app.leads import database, local_workspace, visible_leads, scoped_lead
from app.auth import scope
from app.models import Lead, Transition, Task, TaskEvent, User
from app.pipeline import STAGES, lock_buyer, transition, create_task, update_task

router = APIRouter(prefix="/api/v1", dependencies=[Depends(local_workspace)])
IST = ZoneInfo("Asia/Kolkata")


class Move(BaseModel):
    stage: str
    reason: str
    stage_version: StrictInt


class NewTask(BaseModel):
    title: str = Field(max_length=140)
    description: str = Field(max_length=2000)
    due: AwareDatetime


class EditTask(BaseModel):
    action: Literal["completed", "cancelled", "rescheduled"]
    version: StrictInt
    due: AwareDatetime | None = None


@router.get("/stages")
def stages():
    return {"stages": STAGES}


@router.post("/leads/{lead_id}/stages")
def move(lead_id: int, data: Move, db: Session = Depends(database)):
    with db.begin():
        lead = lock_buyer(db, lead_id)
        event = transition(
            db,
            lead,
            data.stage,
            data.reason,
            data.stage_version,
            datetime.now(timezone.utc),
        )
        return {"stage": event.stage, "stage_version": event.version, "id": event.id}


@router.get("/leads/{lead_id}/stages")
def history(lead_id: int, stmt=Depends(visible_leads), db: Session = Depends(database)):
    scoped_lead(db, lead_id, stmt)
    return (
        db.execute(
            select(
                Transition.previous,
                Transition.stage,
                Transition.at,
                Transition.actor_id,
                User.name.label("actor"),
                Transition.reason,
                Transition.version,
            )
            .join(User)
            .where(Transition.lead_id == lead_id)
            .order_by(Transition.version)
        )
        .mappings()
        .all()
    )


@router.post("/leads/{lead_id}/tasks", status_code=201)
def add(lead_id: int, data: NewTask, db: Session = Depends(database)):
    with db.begin():
        task = create_task(db, lead_id, **data.model_dump())
        return {"id": task.id, "version": task.version, "state": task.state}


@router.patch("/tasks/{task_id}")
def change(task_id: int, data: EditTask, db: Session = Depends(database)):
    with db.begin():
        task = update_task(db, task_id, **data.model_dump())
        return {
            "id": task.id,
            "version": task.version,
            "state": task.state,
            "closed_at": task.closed_at,
        }


def task_scope():
    return (
        select(Task, Lead.name.label("buyer"), User.name.label("representative"))
        .join_from(Task, Lead, Task.lead_id == Lead.id)
        .outerjoin(User, User.id == func.coalesce(Task.closed_owner_id, Lead.owner_id))
    )


@router.get("/tasks")
def tasks(
    view: Literal["today", "upcoming", "overdue", "completed", "cancelled"]
    | None = None,
    lead_id: int | None = None,
    page: int = Query(1, ge=1),
    project_id: str = "",
    day: date | None = None,
    days: int = Query(1, ge=1, le=7),
    db: Session = Depends(database),
):
    now = datetime.now(timezone.utc)
    tomorrow = (now.astimezone(IST) + timedelta(days=1)).replace(
        hour=0, minute=0, second=0, microsecond=0
    )
    bucket = case(
        (Task.state != "pending", Task.state),
        (Task.due < now, "overdue"),
        (Task.due < tomorrow, "today"),
        else_="upcoming",
    )
    stmt = scope(db, task_scope())
    if project_id:
        stmt = stmt.where(Lead.project_id == project_id)
    if day:
        start = datetime.combine(day, time.min, IST)
        stmt = stmt.where(
            Task.due >= start,
            Task.due < start + timedelta(days=days),
            Task.state == "pending",
        )
    if lead_id is not None:
        stmt = stmt.where(Task.lead_id == lead_id)
    counts = dict.fromkeys(
        ["overdue", "today", "upcoming", "completed", "cancelled"], 0
    )
    counts.update(
        dict(
            db.execute(
                stmt.with_only_columns(bucket, func.count()).group_by(bucket)
            ).all()
        )
    )
    if view:
        stmt = stmt.where(bucket == view)
    order = Task.closed_at.desc() if view in ("completed", "cancelled") else Task.due
    stmt = stmt.order_by(Task.state.desc(), order, Task.id)
    if lead_id is None and not day:
        stmt = stmt.offset((page - 1) * 30).limit(30)
    rows = db.execute(stmt).all()
    events = {}
    if lead_id is not None:
        for e, name in db.execute(
            select(TaskEvent, User.name)
            .join(User, User.id == TaskEvent.owner_id)
            .where(TaskEvent.task_id.in_([t.id for t, _, _ in rows]))
            .order_by(TaskEvent.id)
        ):
            events.setdefault(e.task_id, []).append(
                dict(
                    action=e.action, at=e.at, due=e.due, owner=name, actor_id=e.actor_id
                )
            )
    return {
        "counts": counts,
        "items": [
            dict(
                id=t.id,
                lead_id=t.lead_id,
                buyer=buyer,
                representative=rep,
                title=t.title,
                description=t.description,
                state=t.state,
                due=t.due,
                closed_at=t.closed_at,
                completed_at=t.closed_at if t.state == "completed" else None,
                version=t.version,
                overdue=t.state == "pending" and t.due < now,
                history=events.get(t.id, []),
            )
            for t, buyer, rep in rows
        ],
    }
