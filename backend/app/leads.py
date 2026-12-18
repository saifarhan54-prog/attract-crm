from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response
from fastapi.responses import JSONResponse
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.catalog import CHANNELS, PROJECT
from app.database import engine
from app.intake import intake, invalid
from app.lead_csv import COLUMNS, MAX_BYTES, import_rows, render_csv
from app.models import Unit
from app.models import Channel, Contact, Lead, Project, Submission, User


from app.auth import database, local_workspace, scope

internal = APIRouter(prefix="/api/v1", dependencies=[Depends(local_workspace)])
public = APIRouter(prefix="/api/v1/public")


@public.post("/enquiries")
def enquire(payload: dict, db: Session = Depends(database)):
    campaign, source, sub = CHANNELS[0]
    fields = {
        "campaign": campaign,
        "source": source,
        "sub_source": sub,
        **payload,
        "project_id": PROJECT,
    }
    with db.begin():
        result = intake(db, fields, "web")
    if result["result"] == "invalid":
        return JSONResponse(result, 422)
    return {"result": "received"}


@internal.get("/projects")
def projects(db: Session = Depends(database)):
    return db.scalars(select(Project).order_by(Project.name)).all()


@internal.get("/channels")
def channels(db: Session = Depends(database)):
    return db.scalars(select(Channel).order_by(Channel.id)).all()


@internal.post(
    "/leads",
    status_code=201,
    responses={
        200: {"description": "Merged with an existing buyer"},
        409: {"description": "Conflicting buyer identities"},
    },
)
def create(
    payload: dict,
    idempotency_key: UUID | None = Header(None),
    db: Session = Depends(database),
):
    with db.begin():
        result = intake(
            db, payload, "manual", str(idempotency_key) if idempotency_key else None
        )
    return JSONResponse(
        result,
        {"new": 201, "merged": 200, "invalid": 422, "conflict": 409}[result["result"]],
    )


def visible_leads(
    q: str = Query("", max_length=160),
    project_id: str = "",
    campaign: str = "",
    source: str = "",
    stage: str = "",
    owner_id: str = "",
    response: str = "",
    db: Session = Depends(database),
):
    stmt = select(Lead).join(Channel).outerjoin(User, User.id == Lead.owner_id)
    stmt = scope(db, stmt)
    if response == "no_first_response":
        stmt = stmt.where(Lead.first_contact.is_(None))
    elif response == "awaiting":
        stmt = stmt.where(
            Lead.first_contact.is_(None),
            Lead.alert_due.is_not(None),
            Lead.alert_due > func.now(),
            Lead.stage.not_in(["booked", "lost"]),
        )
    elif response == "contacted":
        stmt = stmt.where(Lead.first_contact.is_not(None))
    elif response in ("unanswered", "overdue", "blocked"):
        stmt = stmt.where(
            Lead.first_contact.is_(None),
            Lead.alert_due.is_not(None),
            Lead.stage.not_in(["booked", "lost"]),
        )
        if response == "overdue":
            stmt = stmt.where(Lead.alert_due <= func.now())
        if response == "blocked":
            stmt = stmt.where(Lead.escalation == "blocked")
    elif response == "legacy":
        stmt = stmt.where(Lead.alert_due.is_(None))
    if owner_id == "unassigned":
        stmt = stmt.where(Lead.owner_id.is_(None))
    elif owner_id == "review":
        stmt = stmt.where(or_(Lead.owner_id.is_(None), User.active.is_(False)))
    elif owner_id:
        if not owner_id.isascii() or not owner_id.isdigit() or len(owner_id) > 9:
            raise HTTPException(422, "Invalid representative filter")
        stmt = stmt.where(Lead.owner_id == int(owner_id))
    for column, value in [
        (Lead.project_id, project_id),
        (Lead.stage, stage),
        (Channel.campaign, campaign),
        (Channel.source, source),
    ]:
        if value:
            stmt = stmt.where(column == value)
    if term := q.strip():
        stmt = stmt.where(
            or_(
                Lead.name.icontains(term, autoescape=True),
                Lead.id.in_(
                    select(Contact.lead_id).where(
                        Contact.value.icontains(term, autoescape=True)
                    )
                ),
            )
        )
    return stmt


def summaries(db, stmt):
    # One contact per kind for display. All additional identifiers are in detail.
    def primary(kind):
        return (
            select(Contact.value)
            .where(Contact.lead_id == Lead.id, Contact.kind == kind)
            .order_by(Contact.id)
            .limit(1)
            .scalar_subquery()
            .label(kind)
        )

    count = (
        select(func.count(Submission.id))
        .where(Submission.lead_id == Lead.id)
        .scalar_subquery()
    )
    latest = (
        select(Submission.fields)
        .where(Submission.lead_id == Lead.id)
        .order_by(Submission.id.desc())
        .limit(1)
        .scalar_subquery()
    )
    query = stmt.with_only_columns(
        Lead.id,
        Lead.name,
        Lead.project_id,
        Lead.created,
        Lead.latest,
        Lead.stage,
        Lead.stage_version,
        select(Unit.code)
        .where(Unit.lead_id == Lead.id)
        .scalar_subquery()
        .label("unit_code"),
        Lead.owner_id,
        Lead.version,
        Lead.first_contact,
        Lead.response_seconds,
        Lead.alert_due,
        Lead.replace_due,
        Lead.alerted_at,
        Lead.escalation,
        Lead.contact_channel,
        Lead.contact_note,
        User.name.label("owner"),
        User.active.label("owner_active"),
        Channel.campaign,
        Channel.source,
        Channel.sub_source,
        primary("phone"),
        primary("email"),
        (count - 1).label("duplicates"),
        latest.label("qualification"),
    ).order_by(Lead.latest.desc(), Lead.id.desc())
    for row in db.execute(query).mappings():
        data = dict(row)
        fields = data.pop("qualification")
        for key in ("budget", "configuration", "timeline", "notes"):
            data[key] = fields[key]
        yield data


@internal.get("/leads")
def listing(
    page: int = Query(1, ge=1, le=1000000),
    limit: int = Query(20, ge=1, le=100),
    stmt=Depends(visible_leads),
    db: Session = Depends(database),
):
    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    return {
        "total": total,
        "items": list(summaries(db, stmt.offset((page - 1) * limit).limit(limit))),
    }


def scoped_lead(db, lead_id, stmt):
    filtered = stmt.where(Lead.id == lead_id)
    if not db.scalar(filtered):
        raise HTTPException(404, "Lead not found")
    return filtered


@internal.get("/leads/{lead_id}")
def detail(lead_id: int, stmt=Depends(visible_leads), db: Session = Depends(database)):
    row = next(summaries(db, scoped_lead(db, lead_id, stmt)))
    contacts = db.scalars(
        select(Contact).filter_by(lead_id=lead_id).order_by(Contact.id)
    )
    return {**row, "contacts": [{"kind": c.kind, "value": c.value} for c in contacts]}


@internal.get("/leads/{lead_id}/events")
def events(lead_id: int, stmt=Depends(visible_leads), db: Session = Depends(database)):
    scoped_lead(db, lead_id, stmt)
    return (
        db.execute(
            select(
                Submission.id,
                Submission.received,
                Submission.origin,
                Submission.result,
                Submission.fields,
            )
            .filter_by(lead_id=lead_id)
            .order_by(Submission.id)
        )
        .mappings()
        .all()
    )


@internal.get("/conflicts")
def conflicts(db: Session = Depends(database)):
    rows = db.scalars(
        select(Submission)
        .filter_by(result="conflict", reviewed=None)
        .order_by(Submission.id)
        .limit(100)
    )
    return [
        dict(
            id=r.id,
            received=r.received,
            fields=r.fields,
            phone_match=r.phone_match,
            email_match=r.email_match,
        )
        for r in rows
    ]


@internal.post("/conflicts/{record_id}/review")
def review(record_id: int, payload: dict, db: Session = Depends(database)):
    note = payload.get("note")
    if not isinstance(note, str) or not 1 <= len(note.strip()) <= 500 or "\0" in note:
        raise HTTPException(422, "Enter a review note (1-500 characters)")
    with db.begin():
        row = db.get(Submission, record_id, with_for_update=True)
        if not row or row.result != "conflict" or row.reviewed:
            raise HTTPException(404, "Open conflict not found")
        row.review_note = note.strip()
        row.reviewed = datetime.now(timezone.utc)
    return {"result": "reviewed"}


def download(name, body):
    return Response(
        body,
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{name}.csv"'},
    )


@internal.get("/exports/leads")
def export(stmt=Depends(visible_leads), db: Session = Depends(database)):
    columns = COLUMNS + ["id", "stage", "created", "latest", "duplicates", "unit_code"]
    return download("leads", render_csv(columns, summaries(db, stmt)))


@internal.get("/imports/leads/template")
def template():
    return download("enquiries", render_csv(COLUMNS, []))


@internal.post("/imports/leads")
async def upload(request: Request, batch_id: UUID, db: Session = Depends(database)):
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > MAX_BYTES:
            raise HTTPException(413, "Maximum file size is 2 MiB")
        data.extend(chunk)
    try:
        return await run_in_threadpool(import_rows, db, data, str(batch_id))
    except ValueError as exc:
        return JSONResponse(invalid(str(exc)), 422)
