"""Local internal routing routes. Keep identity enforcement at the API boundary."""

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, StrictInt
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.leads import database, local_workspace
from app.auth import scope
from app.models import (
    LoginSession,
    Assignment,
    Lead,
    Member,
    Policy,
    Pool,
    Project,
    User,
)
from app.routing import StaleOwnership, locked_policy, reassign

router = APIRouter(prefix="/api/v1", dependencies=[Depends(local_workspace)])


class Settings(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mode: Literal["round_robin", "project"]
    version: StrictInt
    active_ids: list[StrictInt]
    global_ids: list[StrictInt]
    projects: dict[str, list[StrictInt]]


class Transfer(BaseModel):
    rep_id: StrictInt
    model_config = ConfigDict(extra="forbid")
    reason: str
    version: StrictInt


@router.get("/representatives")
def representatives(db: Session = Depends(database)):
    rows = db.execute(
        select(
            User.id,
            User.name,
            User.email,
            User.active,
            func.count(Lead.id).label("buyers"),
        )
        .outerjoin(Lead, Lead.owner_id == User.id)
        .where(
            User.role == "rep", User.id == db.info["rep"] if db.info["rep"] else True
        )
        .group_by(User.id)
        .order_by(User.id)
    )
    return rows.mappings().all()


def snapshot(db):
    policy = locked_policy(db)
    if not policy:
        raise HTTPException(503, "Seed the routing catalogue first")
    pools = {p.project_id: p for p in db.scalars(select(Pool))}
    projects = db.scalars(select(Project.id).order_by(Project.id)).all()
    members = {
        key: list(
            db.scalars(
                select(Member.rep_id).filter_by(pool_id=p.id).order_by(Member.rep_id)
            )
        )
        for key, p in pools.items()
    }
    actors = (
        db.execute(
            select(User.id, User.name, User.role)
            .where(User.role.in_(["admin", "manager"]), User.active)
            .order_by(User.id)
        )
        .mappings()
        .all()
    )
    return dict(
        mode=policy.mode,
        version=policy.version,
        actors=actors,
        global_ids=members.get(None, []),
        projects={key: members.get(key, []) for key in projects},
        cursors=[dict(project_id=k, last_rep_id=p.cursor) for k, p in pools.items()],
        representatives=representatives(db),
        unassigned=db.scalar(
            select(func.count(Lead.id)).where(Lead.owner_id.is_(None))
        ),
    )


@router.get("/routing")
def get_settings(db: Session = Depends(database)):
    return snapshot(db)


@router.put("/routing")
def configure(data: Settings, db: Session = Depends(database)):
    # One administrator save includes availability and all pool memberships.
    with db.begin():
        policy = db.get(Policy, 1, with_for_update=True)
        if not policy or data.version != policy.version:
            raise HTTPException(409, "Settings changed. Reload before saving.")
        if set(data.projects) != set(db.scalars(select(Project.id))):
            raise HTTPException(422, "Supply the current project list")
        reps = db.scalars(select(User).filter_by(role="rep")).all()
        valid = {r.id for r in reps}
        choices = {None: data.global_ids, **data.projects}
        for ids in [data.active_ids, *choices.values()]:
            if len(set(ids)) != len(ids) or not set(ids) <= valid:
                raise HTTPException(422, "Use distinct representative IDs")
        for rep in reps:
            rep.active = rep.id in data.active_ids
            if not rep.active:
                db.execute(delete(LoginSession).where(LoginSession.user_id == rep.id))
        for key, ids in choices.items():
            pool = db.scalar(select(Pool).filter_by(project_id=key))
            if not pool:
                pool = Pool(project_id=key)
                db.add(pool)
                db.flush()
            current = set(db.scalars(select(Member.rep_id).filter_by(pool_id=pool.id)))
            db.execute(
                delete(Member).where(
                    Member.pool_id == pool.id, Member.rep_id.not_in(ids)
                )
            )
            db.add_all(Member(pool_id=pool.id, rep_id=i) for i in set(ids) - current)
        policy.mode = data.mode
        policy.version += 1
        db.flush()
        return snapshot(db)


@router.post("/leads/{lead_id}/assignments", status_code=201)
def transfer(lead_id: int, data: Transfer, db: Session = Depends(database)):
    try:
        with db.begin():
            event = reassign(
                db, lead_id, actor_id=db.info["actor"], **data.model_dump()
            )
            return {"id": event.id, "owner_id": event.rep_id, "version": event.version}
    except StaleOwnership as exc:
        raise HTTPException(409, str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    except LookupError as exc:
        raise HTTPException(404, str(exc)) from exc


@router.get("/leads/{lead_id}/assignments")
def history(lead_id: int, db: Session = Depends(database)):
    if not db.scalar(scope(db, select(Lead).filter_by(id=lead_id))):
        raise HTTPException(404, "Unknown buyer")
    names = dict(db.execute(select(User.id, User.name)).all())
    rows = db.execute(
        select(*Assignment.__table__.columns)
        .where(Assignment.lead_id == lead_id)
        .order_by(Assignment.version)
    ).mappings()
    return [
        dict(
            r,
            actor=names.get(r.actor_id),
            previous=names.get(r.previous_id),
            representative=names.get(r.rep_id),
        )
        for r in rows
    ]
