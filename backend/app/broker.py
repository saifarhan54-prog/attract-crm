"""Broker-only referral and scorecard routes."""
import os
from datetime import datetime, timedelta, timezone
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import and_, select
from sqlalchemy.orm import Session

from app.auth import database, local_workspace
from app.intake import intake
from app.models import BrokerReferral, Channel, Lead, Project, Unit, User

router = APIRouter(prefix="/api/v1/broker", tags=["Broker portal"])
WINDOW = timedelta(days=60)
LOCAL = ZoneInfo("Asia/Kolkata")
CHANNEL = {"campaign": "Private Preview", "source": "Referral", "sub_source": "Broker portal"}


def commission_inr():
    amount = int(os.getenv("BROKER_COMMISSION_INR", "25000"))
    if not 0 <= amount <= 100_000_000:
        raise RuntimeError("BROKER_COMMISSION_INR is outside the supported range")
    return amount


class Referral(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, str_max_length=160, extra="forbid")

    project_id: str
    name: str = Field(min_length=2)
    phone: str
    email: str = ""
    consent: Literal[True]


def broker(profile=Depends(local_workspace)):
    if profile["role"] != "broker":
        raise HTTPException(403, "Broker account required")
    return profile["id"]


def claim(db, broker_id, referral, clock=lambda: datetime.now(timezone.utc)):
    """Use canonical intake and its identity/lead locks; rollback attempted collisions."""
    result = intake(db, {**referral.model_dump(exclude={"consent"}), **CHANNEL}, "broker")
    if result["result"] == "invalid":
        raise HTTPException(422, result["message"])
    if result["result"] == "conflict":
        raise HTTPException(409, "The details could not be matched to one buyer. Check the contact details.")

    # Intake's lead lock is held until the caller commits, serializing competing brokers and sales.
    lead = db.get(Lead, result["id"])
    if lead.project_id != referral.project_id or lead.stage in {"booked", "lost"}:
        raise HTTPException(409, "This referral cannot be registered for the selected project.")
    now = clock()
    prior = db.scalar(
        select(BrokerReferral)
        .where(BrokerReferral.lead_id == lead.id)
        .order_by(BrokerReferral.id.desc())
        .limit(1)
    )
    if prior and prior.expires_at > now:
        raise HTTPException(
            409,
            "Your referral is already protected until the expiry date shown below."
            if prior.broker_id == broker_id else
            "This buyer already has an active referral. A new claim can be made after it expires.",
        )

    tag = BrokerReferral(lead_id=lead.id, broker_id=broker_id, submitted_name=referral.name,
                         tagged_at=now, expires_at=now + WINDOW, commission_inr=commission_inr())
    db.add(tag)
    db.flush()
    return {"id": tag.id, "expires_at": tag.expires_at}


@router.get("/projects")
def projects(broker_id=Depends(broker), db: Session = Depends(database)):
    with db.begin():
        return [dict(id=p.id, name=p.name) for p in db.scalars(select(Project).order_by(Project.name))]


@router.post("/referrals", status_code=201)
def refer(payload: Referral, broker_id=Depends(broker), db: Session = Depends(database)):
    with db.begin():
        return claim(db, broker_id, payload)


def scorecard(db, broker_id, now):
    user = db.get(User, broker_id)
    local_now = now.astimezone(LOCAL)
    monthly_start = local_now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    # A visit is not a sale. The unit allocation and Booked stage must both exist.
    # Attribute a sale permanently to the non-overlapping 60-day window containing the allocation.
    attribution = and_(
        Unit.lead_id == Lead.id, Lead.stage == "booked",
        Unit.allocated_at >= BrokerReferral.tagged_at,
        Unit.allocated_at < BrokerReferral.expires_at,
        Unit.allocated_at <= now,
    )
    rows = db.execute(
        select(BrokerReferral, Project.name, Unit.allocated_at, Unit.code)
        .join(Lead, Lead.id == BrokerReferral.lead_id)
        .join(Project, Project.id == Lead.project_id)
        .outerjoin(Unit, attribution)
        .where(BrokerReferral.broker_id == broker_id)
        .order_by(BrokerReferral.id.desc())
    )
    activity = [
        dict(id=tag.id, buyer=tag.submitted_name, project=project, tagged_at=tag.tagged_at,
             expires_at=tag.expires_at, booked_at=booked_at, unit=unit,
             commission_inr=tag.commission_inr if booked_at else None,
             status=("Booked" if booked_at else "Protected" if tag.expires_at > now else "Expired"))
        for tag, project, booked_at, unit in rows
    ]
    leadership = db.execute(
        select(BrokerReferral.broker_id, User.id, User.name)
        .join(Lead, Lead.id == BrokerReferral.lead_id)
        .join(Unit, attribution)
        .join(User, User.id == BrokerReferral.broker_id)
        .where(Unit.allocated_at >= monthly_start)
    )
    scores: dict[int, tuple[str, int]] = {}
    for _, id_, name in leadership:
        scores[id_] = (name, scores.get(id_, (name, 0))[1] + 1)
    ranking = sorted(scores.items(), key=lambda x: (-x[1][1], x[1][0].casefold(), x[0]))
    positions = {}
    for i, (_, (_, count)) in enumerate(ranking, start=1):
        positions.setdefault(count, i)
    return dict(
        month=local_now.strftime("%B %Y"),
        referrals=activity,
        protected=sum(row["status"] == "Protected" for row in activity),
        booked=sum(row["status"] == "Booked" for row in activity),
        total_commission_inr=sum(row["commission_inr"] or 0 for row in activity),
        leaderboard=[
            dict(rank=positions[count], broker=name, bookings=count, is_you=id_ == user.id)
            for id_, (name, count) in ranking
        ],
    )


@router.get("/scorecard")
def scores(broker_id=Depends(broker), db: Session = Depends(database)):
    with db.begin():
        return scorecard(db, broker_id, datetime.now(timezone.utc))
