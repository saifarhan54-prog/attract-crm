from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, StrictInt, Field
from sqlalchemy import func, select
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
    stmt = stmt.where(Notice.manager_id == db.info["actor"])
    return scope(db, stmt)


@router.get("/notifications")
def inbox(
    unread_only: bool = False,
    category: Literal["response", "visits"] | None = None,
    limit: int = Query(40, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(database),
):
    recipient_scope = notice_scope(db, select(Notice.id).join(Lead, Lead.id == Notice.lead_id))
    unread = db.scalar(
        select(func.count()).select_from(
            recipient_scope.where(Notice.seen.is_(None)).subquery()
        )
    )
    kinds = db.scalars(
        notice_scope(db, select(Notice.kind).join(Lead, Lead.id == Notice.lead_id)).distinct()
    ).all()
    categories = sorted(
        {kind_category(kind) for kind in kinds if kind_category(kind) is not None}
    )
    matching_unread = notice_scope(
        db,
        select(Notice.id)
        .join(Lead, Lead.id == Notice.lead_id)
        .where(Notice.seen.is_(None)),
    )
    if category == "response":
        matching_unread = matching_unread.where(Notice.kind.in_(("alert", "reassigned", "blocked")))
    elif category == "visits":
        matching_unread = matching_unread.where(Notice.kind.like("visit_%"))
    matching_unread_count = db.scalar(
        select(func.count()).select_from(matching_unread.subquery())
    )
    stmt = notice_scope(
        db,
        select(Notice, Lead.name, User.name)
        .join_from(Notice, Lead, Lead.id == Notice.lead_id)
        .outerjoin(User, User.id == Notice.rep_id),
    )
    if unread_only:
        stmt = stmt.where(Notice.seen.is_(None))
    if category == "response":
        stmt = stmt.where(Notice.kind.in_(("alert", "reassigned", "blocked")))
    elif category == "visits":
        stmt = stmt.where(Notice.kind.like("visit_%"))
    total = db.scalar(
        select(func.count()).select_from(
            stmt.with_only_columns(Notice.id).order_by(None).subquery()
        )
    )
    rows = db.execute(
        stmt.order_by(Notice.sent.desc(), Notice.id.desc()).offset(offset).limit(limit)
    ).all()
    return {
        "unread": unread,
        "matching_unread": matching_unread_count,
        "total": total,
        "limit": limit,
        "offset": offset,
        "has_more": offset + len(rows) < total,
        "categories": categories,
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


def kind_category(kind: str) -> str | None:
    if kind in ("alert", "reassigned", "blocked"):
        return "response"
    if kind.startswith("visit_"):
        return "visits"
    return None


@router.patch("/notifications/{notice_id}")
def mark(notice_id: int, seen: bool = True, db: Session = Depends(database)):
    with db.begin():
        notice = db.scalar(
            notice_scope(
                db,
                select(Notice)
                .join(Lead, Lead.id == Notice.lead_id)
                .where(Notice.id == notice_id)
                .with_for_update(),
            )
        )
        if not notice:
            raise HTTPException(404, "Unknown notification")
        notice.seen = (notice.seen or utcnow()) if seen else None
        return {"id": notice.id, "seen": notice.seen}


@router.post("/notifications/read-all")
def mark_all(db: Session = Depends(database)):
    with db.begin():
        rows = db.scalars(
            notice_scope(
                db,
                select(Notice)
                .join(Lead, Lead.id == Notice.lead_id)
                .where(Notice.seen.is_(None))
                .with_for_update(of=Notice),
            )
        ).all()
        now = utcnow()
        for notice in rows:
            notice.seen = now
        return {"updated": len(rows)}
