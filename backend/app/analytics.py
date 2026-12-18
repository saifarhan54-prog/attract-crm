import csv
import io
import re
from datetime import date, datetime, time, timedelta
from decimal import Decimal, ROUND_HALF_UP

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import select, func
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.leads import database, local_workspace, download, MAX_BYTES
from app.pipeline import STAGES
from app.models import Transition, User, Channel, Lead, Source, Spend, Submission, Unit, Visit
from app.visits import IST

router = APIRouter(prefix="/api/v1", dependencies=[Depends(local_workspace)])
HEADER = "source,date,amount"


@router.get("/templates/spend")
def template():
    return download("spend", HEADER + "\r\n")


def ingest(db, raw):
    try:
        reader = csv.reader(
            io.StringIO(raw.decode("utf-8-sig"), newline=""), strict=True
        )
        if next(reader, None) != HEADER.split(","):
            raise HTTPException(422, "Expected source,date,amount")
        rows = list(reader)
    except (UnicodeError, csv.Error):
        raise HTTPException(422, "Invalid UTF-8 CSV")
    if not rows or len(rows) > 10000:
        raise HTTPException(422, "Provide 1 to 10,000 daily totals")
    errors = []
    inserted = unchanged = 0
    with db.begin():
        sources = set(db.scalars(select(Source.name)))
        valid = []
        for i, row in enumerate(rows, 2):
            try:
                if len(row) != 3:
                    raise ValueError("Expected three fields")
                source, day, amount = map(str.strip, row)
                if source not in sources:
                    raise ValueError("Unknown source")
                if not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", day):
                    raise ValueError("Expected YYYY-MM-DD")
                if not re.fullmatch(r"[0-9]{1,12}(\.[0-9]{1,2})?", amount):
                    raise ValueError("Invalid INR amount")
                valid.append((source, date.fromisoformat(day), i, Decimal(amount)))
            except ValueError as exc:
                errors.append(dict(row=i, message=str(exc)))
        # Acquire unique keys in consistent order even for competing uploads.
        for source, day, i, amount in sorted(valid):
            stmt = (
                insert(Spend)
                .values(source=source, day=day, amount=amount)
                .on_conflict_do_nothing()
            )
            if db.scalar(stmt.returning(Spend.source)):
                inserted += 1
            elif db.get(Spend, (source, day)).amount == amount:
                unchanged += 1
            else:
                errors.append(dict(row=i, message="Conflicting daily total"))
    return dict(
        inserted=inserted, unchanged=unchanged, rejected=len(errors), errors=errors
    )


@router.post("/imports/spend")
async def upload(request: Request, db: Session = Depends(database)):
    raw = bytearray()
    async for chunk in request.stream():
        if len(raw) + len(chunk) > MAX_BYTES:
            raise HTTPException(413, "Maximum 2 MiB")
        raw.extend(chunk)
    return await run_in_threadpool(ingest, db, raw)


def snapshot(db: Session = Depends(database)):
    db.connection(execution_options={"isolation_level": "REPEATABLE READ"})
    return db, db.scalar(select(func.now()))


def cohort(
    start: date = Query(alias="from"),
    end: date = Query(alias="to"),
    source: str = "",
    snap=Depends(snapshot),
):
    db, now = snap
    if start > end or end == date.max:
        raise HTTPException(422, "Choose a valid date range")
    sources = list(db.scalars(select(Source.name).order_by(Source.name)))
    if source and source not in sources:
        raise HTTPException(422, "Unknown source")
    lower = datetime.combine(start, time.min, IST)
    upper = datetime.combine(end + timedelta(days=1), time.min, IST)
    stmt = (
        select(Lead, Channel.source)
        .join(Channel)
        .where(Lead.created >= lower, Lead.created < upper, Lead.created <= now)
    )
    if source:
        stmt = stmt.where(Channel.source == source)
    return db, now, sources, stmt


@router.get("/reports/spend")
def spend(
    start: date = Query(alias="from"),
    end: date = Query(alias="to"),
    source: str = "",
    scope=Depends(cohort),
):
    db, now, sources, stmt = scope
    names = [source] if source else sources
    history = list(
        db.scalars(
            select(Spend)
            .where(Spend.source.in_(names), Spend.day.between(start, end))
            .order_by(Spend.day.desc(), Spend.source)
        )
    )
    completed = (
        select(Visit.id)
        .where(Visit.lead_id == Lead.id, Visit.state == "completed")
        .exists()
    )
    booked = select(Unit.id).where(Unit.lead_id == Lead.id).exists()
    buyers = db.execute(
        stmt.with_only_columns(Lead.id, Channel.source, completed, booked)
    ).all()
    lower = datetime.combine(start, time.min, IST)
    upper = datetime.combine(end + timedelta(days=1), time.min, IST)
    enquiry_stmt = (
        select(Channel.source, func.count(Submission.id))
        .join(Submission, Submission.channel_id == Channel.id)
        .where(Submission.received >= lower, Submission.received < upper, Submission.received <= now)
        .group_by(Channel.source)
    )
    if source:
        enquiry_stmt = enquiry_stmt.where(Channel.source == source)
    enquiries = dict(db.execute(enquiry_stmt).all())

    def metrics(group):
        costs = [s.amount for s in history if s.source in group]
        amount = sum(costs) if costs else None
        people = [b for b in buyers if b[1] in group]
        enquiry_count = sum(enquiries.get(name, 0) for name in group)
        visits = sum(b[2] for b in people)
        bookings = sum(b[3] for b in people)

        def rate(n):
            return (
                (amount / n).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
                if n and costs
                else None
            )

        return dict(
            amount=amount,
            leads=len(people),
            enquiries=enquiry_count,
            visits=visits,
            bookings=bookings,
            cpl=rate(len(people)),
            cpv=rate(visits),
            cpb=rate(bookings),
            coverage=len(costs),
            expected=len(group) * ((end - start).days + 1),
        )

    return dict(
        as_of=now,
        sources=sources,
        total=metrics(names),
        rows=[dict(source=n, **metrics([n])) for n in names],
        history=history,
    )


def funnel_group(buyers):
    reached = {s: [] for s in STAGES}
    current = {s: [] for s in STAGES}
    times = []
    for b in buyers:
        for stage in b["reached"]:
            reached[stage].append(b["id"])
        current[b["stage"]].append(b["id"])
        if b["seconds"] is not None:
            times.append(b["seconds"])
    counts = {s: len(ids) for s, ids in reached.items()}
    conversion = {}
    for i, s in enumerate(STAGES):
        base = len(buyers) if s in ("new", "lost") else counts[STAGES[i - 1]]
        conversion[s] = counts[s] / base if base else None
    return dict(
        reached=reached,
        current=current,
        conversion=conversion,
        avg_seconds=sum(times) / len(times) if times else None,
        responded=len(times),
        unanswered=len(buyers) - len(times),
    )


@router.get("/reports/funnel")
def funnel(owner_id: int | None = None, scope=Depends(cohort)):
    db, now, sources, stmt = scope
    owners = {
        u.id: u.name
        for u in db.scalars(select(User).where(User.role == "rep").order_by(User.name))
    }
    owners[0] = "Unassigned"
    if rep := db.info["rep"]:
        owners = {rep: owners[rep]}
        stmt = stmt.where(Lead.owner_id == rep)
    if owner_id is not None:
        if owner_id not in owners:
            raise HTTPException(422, "Unknown representative")
        stmt = stmt.where(Lead.owner_id == (owner_id or None))
    buyers = {}
    for lead, source in db.execute(stmt.order_by(Lead.name, Lead.id)):
        buyers[lead.id] = dict(
            id=lead.id,
            name=lead.name,
            source=source,
            owner_id=lead.owner_id or 0,
            stage=lead.stage,
            reached={"new", lead.stage},
            seconds=lead.response_seconds if lead.first_contact else None,
        )
    for lead_id, stage in db.execute(
        select(Transition.lead_id, Transition.stage).where(
            Transition.lead_id.in_(buyers.keys())
        )
    ):
        buyers[lead_id]["reached"].add(stage)
    people = list(buyers.values())

    local_day = func.date(func.timezone("Asia/Kolkata", Lead.created))
    daily_acquisitions = [
        dict(day=day.isoformat(), count=count)
        for day, count in db.execute(
            stmt.with_only_columns(local_day, func.count(Lead.id))
            .group_by(local_day)
            .order_by(local_day)
        )
    ]

    def groups(field, labels):
        return [
            dict(label=label, key=k, **funnel_group(group))
            for k, label in labels.items()
            if (group := [b for b in people if b[field] == k])
        ]

    return dict(
        as_of=now,
        sources=sources,
        owners=[dict(id=str(k), name=v) for k, v in owners.items()],
        buyers={k: v["name"] for k, v in buyers.items()},
        daily_acquisitions=daily_acquisitions,
        total=funnel_group(people),
        by_source=groups("source", {s: s for s in sources}),
        by_rep=groups("owner_id", owners),
    )
