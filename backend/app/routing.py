"""Assignment operations run inside the caller's transaction."""

from datetime import datetime, timezone

from sqlalchemy import select, func
from sqlalchemy.orm import Session

from app.models import Assignment, Lead, Member, Policy, Pool, User


class StaleOwnership(ValueError):
    pass


def locked_policy(db):
    # Readers may route concurrently. Settings writes need an exclusive lock.
    return db.scalar(
        select(Policy)
        .where(Policy.id == 1)
        .with_for_update(read=True)
        .execution_options(populate_existing=True)
    )


def pool_for(db, mode, project_id):
    project = project_id if mode == "project" else None
    return db.scalar(
        select(Pool)
        .filter_by(project_id=project)
        .with_for_update()
        .execution_options(populate_existing=True)
    )


def eligible(db, pool):
    if not pool:
        return []
    return list(
        db.scalars(
            select(User.id)
            .join(Member, Member.rep_id == User.id)
            .where(Member.pool_id == pool.id, User.role == "rep", User.active)
            .order_by(User.id)
        )
    )


def record(db, lead, target, mode, method, reason, actor_id=None):
    previous = lead.owner_id
    lead.owner_id = target
    lead.version += 1
    event = Assignment(
        lead_id=lead.id,
        version=lead.version,
        previous_id=previous,
        rep_id=target,
        method=method,
        mode=mode,
        actor_id=actor_id,
        reason=reason,
        assigned_at=datetime.now(timezone.utc),
    )
    db.add(event)
    db.flush()
    from app.webhooks import emit

    emit(
        db,
        "lead.assigned",
        event.id,
        event.assigned_at,
        lead,
        assignment_id=event.id,
        owner_id=target,
    )
    return event


def rotate(db: Session, lead: Lead, method="initial", reason=None):
    """Caller has inserted or locked this lead. No eligible rep leaves it unchanged."""
    if method not in ("initial", "backfill", "automatic"):
        raise ValueError("Unknown rotation method")
    if lead.owner_id is not None and method != "automatic":
        return None
    policy = locked_policy(db)
    if not policy:
        return None
    pool = pool_for(db, policy.mode, lead.project_id)
    candidates = [rep for rep in eligible(db, pool) if rep != lead.owner_id]
    if not candidates:
        return None
    target = next(
        (rep for rep in candidates if rep > (pool.cursor or 0)), candidates[0]
    )
    pool.cursor = target
    reasons = {
        "initial": "New buyer",
        "backfill": "Existing unassigned buyer",
        "automatic": "Automatic replacement",
    }
    return record(db, lead, target, policy.mode, method, reason or reasons[method])


def reassign(db, lead_id, rep_id, reason, actor_id, version):
    reason = " ".join(reason.split())
    if (
        not 5 <= len(reason) <= 500
        or sum(c.isalpha() for c in reason) < 4
        or len(set(reason.lower())) < 3
        or "\0" in reason
        or reason.lower() in {"other", "other reason", "no reason"}
    ):
        raise ValueError("Explain the change in 5 to 500 characters")
    lead = db.get(Lead, lead_id, with_for_update=True, populate_existing=True)
    if not lead:
        raise LookupError("Unknown buyer")
    if lead.version != version:
        raise StaleOwnership("Ownership changed. Reopen the profile to review.")
    if lead.owner_id == rep_id:
        raise ValueError("Select a different representative")
    policy = locked_policy(db)
    actor = db.get(User, actor_id)
    if not actor or not actor.active or actor.role not in ("manager", "admin"):
        raise ValueError("Record an active manager or administrator")
    if not policy or rep_id not in eligible(
        db, pool_for(db, policy.mode, lead.project_id)
    ):
        raise ValueError("Select an active representative in the current pool")
    if lead.escalation == "blocked":
        lead.escalation = "resolved"
    return record(db, lead, rep_id, policy.mode, "manual", reason, actor_id)


def backfill(db):
    # Lock before reading a policy. Other assignment paths also lock buyer first.
    rows = db.scalars(
        select(Lead)
        .where(Lead.owner_id.is_(None))
        .order_by(Lead.created, Lead.id)
        .with_for_update()
        .execution_options(populate_existing=True)
    ).all()
    assigned = sum(rotate(db, lead, "backfill") is not None for lead in rows)
    remaining = db.scalar(select(func.count(Lead.id)).where(Lead.owner_id.is_(None)))
    return {"assigned": assigned, "unassigned": remaining}
