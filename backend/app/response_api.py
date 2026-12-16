from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, StrictInt, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.leads import database, local_workspace
from app.auth import scope
from app.models import Lead, Notice, Policy, User
from app.response import contact, utcnow

router = APIRouter(prefix="/api/v1", dependencies=[Depends(local_workspace)])


class Thresholds(BaseModel):
    alert_seconds: StrictInt = Field(gt=0)
    replace_seconds: StrictInt = Field(le=86400)


@router.get("/timers")
def settings(db: Session = Depends(database)):
    policy = db.get(Policy, 1)
    if not policy:
        raise HTTPException(503, "Load the team catalogue")
    return Thresholds(
        alert_seconds=policy.alert_seconds, replace_seconds=policy.replace_seconds
    )


@router.put("/timers")
def save(data: Thresholds, db: Session = Depends(database)):
    if data.alert_seconds >= data.replace_seconds:
        raise HTTPException(422, "Reassignment must follow the alert")
    with db.begin():
        policy = db.get(Policy, 1, with_for_update=True)
        if not policy:
            raise HTTPException(503, "Load the team catalogue")
        policy.alert_seconds = data.alert_seconds
        policy.replace_seconds = data.replace_seconds
    return data


class ContactInput(BaseModel):
    channel: Literal["Phone", "Email", "In person", "WhatsApp"]
    note: str = Field(max_length=500)
    reason: str | None = None
    stage_version: StrictInt = 0


@router.post("/leads/{lead_id}/contacts")
def record(lead_id: int, data: ContactInput, db: Session = Depends(database)):
    if not data.note.strip() or "\0" in data.note:
        raise HTTPException(422, "Enter a contact note")
    with db.begin():
        lead = contact(
            db,
            lead_id,
            data.channel,
            data.note.strip(),
            reason=data.reason,
            stage_version=data.stage_version,
        )
        if not lead:
            raise HTTPException(404, "Unknown buyer")
        return dict(
            first_contact=lead.first_contact, response_seconds=lead.response_seconds
        )


def notice_scope(db, stmt):
    if db.info["rep"]:
        stmt = stmt.where(Notice.manager_id == db.info["rep"])
    return scope(db, stmt)


@router.get("/notifications")
def inbox(db: Session = Depends(database)):
    rows = db.execute(
        notice_scope(
            db,
            select(Notice, Lead.name, User.name)
            .join_from(Notice, Lead, Lead.id == Notice.lead_id)
            .outerjoin(User, User.id == Notice.rep_id)
            .order_by(Notice.id.desc()),
        )
    ).all()
    return {
        "unread": sum(n.seen is None for n, _, _ in rows),
        "items": [
            dict(
                id=n.id,
                lead_id=n.lead_id,
                buyer=buyer,
                representative=rep,
                reason=n.reason,
                elapsed=n.elapsed,
                sent=n.sent,
                seen=n.seen,
                kind=n.kind,
            )
            for n, buyer, rep in rows
        ],
    }


@router.patch("/notifications/{notice_id}")
def mark(notice_id: int, seen: bool = True, db: Session = Depends(database)):
    with db.begin():
        notice = db.scalar(
            notice_scope(
                db,
                select(Notice)
                .join(Lead)
                .where(Notice.id == notice_id)
                .with_for_update(),
            )
        )
        if not notice:
            raise HTTPException(404, "Unknown notification")
        notice.seen = (notice.seen or utcnow()) if seen else None
        return {"id": notice.id, "seen": notice.seen}
