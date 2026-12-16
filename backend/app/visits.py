"""Hold the buyer lock before a reservation or unit lock."""

from datetime import timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.webhooks import emit
from app.models import (
    Contact,
    Lead,
    Notice,
    Policy,
    Project,
    Slot,
    Unit,
    Visit,
    VisitEvent,
)
from app.pipeline import PipelineError, lock_buyer, transition, valid_reason
from app.response import utcnow

IST = ZoneInfo("Asia/Kolkata")


def create_slot(db, project_id, starts, ends, capacity=1, clock=utcnow):
    if not db.get(Project, project_id, with_for_update=True):
        raise PipelineError("Unknown project", 404)
    if starts <= clock() or ends <= starts or capacity < 1:
        raise PipelineError("Choose a future time, later end and positive capacity")
    if db.scalar(
        select(Slot.id).where(
            Slot.project_id == project_id, Slot.starts < ends, Slot.ends > starts
        )
    ):
        raise PipelineError("Slot overlaps another project slot", 409)
    slot = Slot(project_id=project_id, starts=starts, ends=ends, capacity=capacity)
    db.add(slot)
    db.flush()
    return slot


def occupied(slot_id):
    return select(func.count(Visit.id)).where(
        Visit.slot_id == slot_id, Visit.state != "cancelled"
    )


def edit_slot(db, slot_id, capacity, enabled):
    slot = db.get(Slot, slot_id, with_for_update=True)
    if not slot or slot.starts <= utcnow():
        raise PipelineError("Only future slots can be edited")
    if capacity < db.scalar(occupied(slot_id)):
        raise PipelineError("Capacity below existing reservations", 409)
    slot.capacity = capacity
    slot.enabled = enabled
    return slot


def log(db, visit, action, reason, at, actor=None):
    db.add(
        VisitEvent(
            visit_id=visit.id, action=action, reason=reason, at=at, actor_id=actor
        )
    )


def notify(db, lead, visit, slot, kind, now):
    start = slot.starts.astimezone(IST).strftime("%d %b %Y %H:%M:%S")
    label = "Visit confirmed" if kind == "confirmation" else "Visit reminder"
    # The shared inbox's legacy manager_id column identifies the recipient.
    db.add(
        Notice(
            lead_id=lead.id,
            manager_id=lead.owner_id,
            rep_id=lead.owner_id,
            kind=f"visit_{kind}:{visit.id}",
            reason=f"{label} · {slot.project_id} · {start} IST · Visit #{visit.id}",
            elapsed=int((now - visit.reserved).total_seconds()),
            sent=now,
        )
    )


def remind(db, visit, slot, lead, now):
    if (
        visit.state != "confirmed"
        or visit.reminder_state != "pending"
        or now < visit.reminder_due
    ):
        return
    if now >= slot.starts:
        visit.reminder_state = "missed"
        log(db, visit, "missed", "Reminder window expired", now)
    else:
        notify(db, lead, visit, slot, "reminder", now)
        visit.reminder_state = "sent"
        log(db, visit, "reminded", "In-app reminder", now)


def sweep_visits(engine, clock=utcnow):
    for _ in range(100):
        with Session(engine) as db, db.begin():
            now = clock()
            row = db.execute(
                select(Visit, Slot, Lead)
                .join_from(Visit, Slot)
                .join_from(Visit, Lead)
                .where(
                    Visit.state == "confirmed",
                    Visit.reminder_state == "pending",
                    Visit.reminder_due <= now,
                )
                .order_by(Visit.reminder_due)
                .limit(1)
                .with_for_update(of=(Visit, Lead), skip_locked=True)
            ).first()
            if not row:
                break
            remind(db, *row, now)


def close(db, visit, lead, state, reason, now):
    visit.state = state
    if visit.reminder_state == "pending":
        visit.reminder_state = "cancelled"
    log(db, visit, state, reason, now, db.info.get("actor") or lead.owner_id)
    db.flush()


def book(db, lead_id, slot_id, reason, notes="", prior_id=None, clock=utcnow):
    lead = lock_buyer(db, lead_id)
    reason = valid_reason(reason)
    prior = None
    if prior_id is not None:
        prior = db.get(Visit, prior_id, with_for_update=True)
        if (
            not prior
            or prior.lead_id != lead_id
            or prior.slot_id == slot_id
            or prior.state not in ("confirmed", "no_show", "cancelled")
            or db.scalar(select(Visit.id).filter_by(prior_id=prior_id))
        ):
            raise PipelineError("Reservation cannot be rescheduled", 409)
    replacing = prior is not None and prior.state == "confirmed"
    if replacing:
        if lead.stage != "visit_booked":
            raise PipelineError("Visit changed", 409)
    elif lead.stage not in ("qualified", "visit_done"):
        raise PipelineError(
            "A qualified buyer without an active reservation is required", 409
        )
    slot = db.get(Slot, slot_id, with_for_update=True, populate_existing=True)
    now = clock()
    if (
        not slot
        or slot.project_id != lead.project_id
        or not slot.enabled
        or slot.starts <= now
    ):
        raise PipelineError("Select an available future slot for this project")
    if db.scalar(occupied(slot.id)) >= slot.capacity:
        raise PipelineError("Slot full. Choose a different time.", 409)
    if replacing:
        close(db, prior, lead, "cancelled", "Rescheduled: " + reason, now)
    if "\0" in notes:
        raise PipelineError("Invalid visit notes")
    seconds = db.get(Policy, 1).reminder_seconds
    visit = Visit(
        slot_id=slot_id,
        lead_id=lead_id,
        rep_id=lead.owner_id,
        prior_id=prior_id,
        reserved=now,
        notes=notes,
        state="confirmed",
        reminder_state="pending",
        reminder_due=max(now, slot.starts - timedelta(seconds=seconds)),
    )
    db.add(visit)
    db.flush()
    log(db, visit, "confirmed", reason, now, db.info.get("actor") or lead.owner_id)
    if not replacing:
        transition(
            db, lead, "visit_booked", reason, lead.stage_version, now, domain="visit"
        )
    notify(db, lead, visit, slot, "confirmation", now)
    remind(db, visit, slot, lead, now)
    emit(
        db,
        "visit.booked",
        visit.id,
        now,
        lead,
        visit_id=visit.id,
        slot_id=slot.id,
        start=slot.starts.isoformat(),
    )
    return visit


def outcome(db, visit_id, state, reason, clock=utcnow):
    lead_id = db.scalar(select(Visit.lead_id).where(Visit.id == visit_id))
    if not lead_id:
        raise PipelineError("Visit not found", 404)
    lead = lock_buyer(db, lead_id)
    visit = db.get(Visit, visit_id, with_for_update=True)
    if visit.state != "confirmed" or lead.stage != "visit_booked":
        raise PipelineError("Visit already closed", 409)
    slot = db.get(Slot, visit.slot_id)
    now = clock()
    if (
        state == "completed"
        and now < slot.starts
        or state == "no_show"
        and now < slot.ends
    ):
        raise PipelineError("Too early to record this outcome")
    if state not in ("completed", "no_show", "cancelled"):
        raise PipelineError("Unknown outcome")
    reason = valid_reason(reason)
    if now >= slot.starts:
        remind(db, visit, slot, lead, now)
    close(db, visit, lead, state, reason, now)
    stage = "visit_done" if state == "completed" else "qualified"
    transition(db, lead, stage, reason, lead.stage_version, now, domain="visit")
    return visit


def allocate(db, lead_id, code, reason, stage_version):
    lead = lock_buyer(db, lead_id)
    if lead.stage != "visit_done" or not db.scalar(
        select(Visit.id).filter_by(lead_id=lead_id, state="completed")
    ):
        raise PipelineError("Complete a site visit first")
    unit = db.scalar(
        select(Unit).filter_by(project_id=lead.project_id, code=code).with_for_update()
    )
    if not unit or unit.lead_id is not None:
        raise PipelineError("Unit unavailable for this project", 409)
    now = utcnow()
    unit.lead_id = lead.id
    unit.allocated_at = now
    event = transition(db, lead, "booked", reason, stage_version, now, domain="sale")
    phone = db.scalar(
        select(Contact.value)
        .filter_by(lead_id=lead.id, kind="phone")
        .order_by(Contact.id)
    )
    emit(
        db,
        "lead.booked",
        event.id,
        now,
        lead,
        transition_id=event.id,
        unit_code=unit.code,
        phone=phone,
    )
    return unit
