"""Stage changes and task writes always lock the buyer before any task."""

from datetime import datetime, timezone

from sqlalchemy import select
from app.auth import check_owner
from app.models import Lead, Task, TaskEvent, Transition

STAGES = (
    "new",
    "contacted",
    "qualified",
    "visit_booked",
    "visit_done",
    "booked",
    "lost",
)
TERMINAL = ("booked", "lost")


class PipelineError(ValueError):
    def __init__(self, message, status=422):
        self.status = status
        super().__init__(message)


def lock_buyer(db, lead_id):
    lead = db.get(Lead, lead_id, with_for_update=True, populate_existing=True)
    check_owner(db, lead)
    if not lead:
        raise PipelineError("Buyer not found", 404)
    if lead.stage in TERMINAL:
        raise PipelineError("This opportunity is closed")
    if not lead.owner_id:
        raise PipelineError("Assign a representative first")
    return lead


def valid_reason(reason):
    clean = " ".join(reason.split())
    letters = [c.lower() for c in clean if c.isalpha()]
    if (
        not 5 <= len(clean) <= 500
        or len(letters) < 4
        or len(set(letters)) < 3
        or clean.lower() in ("other", "no reason", "unknown", "test", "other reason")
        or "\0" in clean
    ):
        raise PipelineError("Give a specific reason (5 to 500 characters)")
    return clean


def transition(db, lead, stage, reason, version, now, *, domain=None):
    """Caller holds the buyer lock. Only internal domain services supply the visit or sale context."""
    if lead.stage_version != version:
        raise PipelineError("Stage changed. Refresh before trying again.", 409)
    if not lead.owner_id or lead.stage in TERMINAL:
        raise PipelineError("An assigned open opportunity is required")
    reason = valid_reason(reason)
    allowed = {"lost"}
    if lead.first_contact:
        if lead.stage == "new":
            allowed.add("contacted")
        elif lead.stage == "contacted":
            allowed.add("qualified")
    if domain == "visit":
        if lead.stage in ("qualified", "visit_done"):
            allowed.add("visit_booked")
        elif lead.stage == "visit_booked":
            allowed.update(["qualified", "visit_done"])
    if domain == "sale" and lead.stage == "visit_done":
        allowed.add("booked")
    if stage == "lost" and lead.stage == "visit_booked":
        from app.models import Visit
        from app.visits import close

        visit = db.scalar(
            select(Visit)
            .filter_by(lead_id=lead.id, state="confirmed")
            .with_for_update()
        )
        if visit:
            close(db, visit, lead, "cancelled", reason, now)
    if stage not in allowed:
        raise PipelineError(
            "Stage unavailable. Record contact first. Visits and sales require verified records."
        )
    lead.stage_version += 1
    change = Transition(
        lead_id=lead.id,
        previous=lead.stage,
        stage=stage,
        reason=reason,
        at=now,
        actor_id=db.info.get("actor") or lead.owner_id,
        version=lead.stage_version,
    )
    lead.stage = stage
    db.add(change)
    if stage in TERMINAL:
        pending = db.scalars(
            select(Task).filter_by(lead_id=lead.id, state="pending").with_for_update()
        )
        for task in pending:
            apply_task(db, lead, task, "cancelled", now)
    db.flush()
    from app.webhooks import emit

    emit(
        db,
        "lead.stage_changed",
        change.id,
        now,
        lead,
        transition_id=change.id,
        previous=change.previous,
        stage=stage,
    )
    return change


def apply_task(db, lead, task, action, now, due=None):
    if task.state != "pending":
        raise PipelineError("Task already closed", 409)
    if action in ("created", "rescheduled"):
        if not due or due.utcoffset() is None or due <= now:
            raise PipelineError("Choose a future date and time with a timezone")
        if action == "rescheduled" and task.due == due:
            raise PipelineError("Choose a different due time")
        task.due = due.astimezone(timezone.utc)
    elif action in ("completed", "cancelled"):
        task.state = action
        task.closed_at = now
        task.closed_owner_id = lead.owner_id
    else:
        raise PipelineError("Invalid task action")
    task.version += 1
    db.add(task)
    db.flush()
    db.add(
        TaskEvent(
            task_id=task.id,
            version=task.version,
            action=action,
            due=task.due,
            at=now,
            owner_id=lead.owner_id,
            actor_id=db.info.get("actor"),
        )
    )
    return task


def create_task(db, lead_id, title, description, due):
    lead = lock_buyer(db, lead_id)
    if not title.strip() or not description.strip() or "\0" in title + description:
        raise PipelineError("Title and description are required")
    task = Task(
        lead_id=lead_id,
        title=title.strip(),
        description=description.strip(),
        state="pending",
        version=0,
    )
    return apply_task(db, lead, task, "created", datetime.now(timezone.utc), due)


def update_task(db, task_id, action, version, due=None):
    lead_id = db.scalar(select(Task.lead_id).where(Task.id == task_id))
    if not lead_id:
        raise PipelineError("Task not found", 404)
    lead = lock_buyer(db, lead_id)
    task = db.get(Task, task_id, with_for_update=True, populate_existing=True)
    if task.version != version:
        raise PipelineError("Task changed. Refresh before trying again.", 409)
    return apply_task(db, lead, task, action, datetime.now(timezone.utc), due)
