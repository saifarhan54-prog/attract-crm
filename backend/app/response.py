"""First response and the two durable escalation steps share the buyer lock."""

from datetime import datetime, timedelta, timezone

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models import Lead, Notice, User
from app.routing import locked_policy, rotate
from app.pipeline import transition, PipelineError


def utcnow():
    return datetime.now(timezone.utc)


def schedule(db, lead):
    policy = locked_policy(db)
    lead.alert_due = lead.created + timedelta(
        seconds=policy.alert_seconds if policy else 300
    )
    lead.replace_due = lead.created + timedelta(
        seconds=policy.replace_seconds if policy else 600
    )


def notify(db, lead, now, kind, reason, rep_id):
    managers = db.scalars(select(User.id).filter_by(role="manager", active=True))
    for manager in managers:
        db.add(
            Notice(
                manager_id=manager,
                lead_id=lead.id,
                rep_id=rep_id,
                kind=kind,
                reason=reason,
                sent=now,
                elapsed=int((now - lead.created).total_seconds()),
            )
        )


def alert(db, lead, now):
    if not lead.alerted_at:
        notify(db, lead, now, "alert", "First response deadline missed", lead.owner_id)
        lead.alerted_at = now


def contact(db, lead_id, channel, note, clock=utcnow, *, reason=None, stage_version=0):
    lead = db.get(Lead, lead_id, with_for_update=True, populate_existing=True)
    from app.auth import check_owner

    check_owner(db, lead)
    if not lead or lead.first_contact:
        return lead
    if lead.stage != "new":
        raise PipelineError("Contact requires an open new buyer")
    now = clock()
    if lead.alert_due and now > lead.alert_due and lead.stage not in ("lost", "booked"):
        alert(db, lead, now)
    lead.first_contact = now
    lead.response_seconds = (now - lead.created).total_seconds()
    lead.contact_rep_id = db.info.get("actor") or lead.owner_id
    lead.contact_channel = channel
    lead.contact_note = note
    transition(
        db, lead, "contacted", note if reason is None else reason, stage_version, now
    )
    return lead


def sweep(engine, clock=utcnow):
    # One locked buyer per transaction. Other workers skip rows already claimed.
    for _ in range(100):
        with Session(engine) as db, db.begin():
            now = clock()
            lead = db.scalar(
                select(Lead)
                .where(
                    Lead.first_contact.is_(None),
                    Lead.escalation.is_(None),
                    Lead.stage.not_in(["lost", "booked"]),
                    Lead.alert_due <= now,
                    or_(Lead.alerted_at.is_(None), Lead.replace_due <= now),
                )
                .order_by(Lead.alert_due, Lead.id)
                .limit(1)
                .with_for_update(skip_locked=True)
            )
            if not lead:
                break
            alert(db, lead, now)
            if now >= lead.replace_due:
                previous = lead.owner_id
                event = rotate(db, lead, "automatic", "Second response deadline missed")
                if event:
                    lead.escalation = "reassigned"
                    reason = (
                        "Second deadline missed. Assigned to "
                        + db.get(User, event.rep_id).name
                    )
                else:
                    lead.escalation = "blocked"
                    reason = "No eligible alternative. Manager intervention required"
                notify(db, lead, now, lead.escalation, reason, previous)
