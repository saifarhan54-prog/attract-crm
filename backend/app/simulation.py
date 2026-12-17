"""Deterministic, isolated fictional business data for Attract CRM demonstrations.

This command intentionally refuses databases containing non-simulation buyer
records. It uses the normal intake, routing, response, pipeline, visit, task and
spend services, then backdates only event timestamps to represent a historical
month of activity.
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import random
from collections import Counter, defaultdict
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.analytics import funnel_group, ingest
from app.catalog import CHANNELS, NAME, PROJECT
from app.intake import intake
from app.models import (
    Assignment,
    Campaign,
    Channel,
    Delivery,
    Interaction,
    Lead,
    Notice,
    Objection,
    ObjectionEvent,
    Outbox,
    Project,
    Source,
    Spend,
    Submission,
    Slot,
    Task,
    TaskEvent,
    Transition,
    Unit,
    User,
    Visit,
    VisitEvent,
)
from app.pipeline import create_task, transition, update_task
from app.pulse import audit, recommendations
from app.response import contact, schedule
from app.routing import reassign
from app.seed import catalogue
from app.visits import allocate, book, create_slot, outcome, remind

IST = ZoneInfo("Asia/Kolkata")
UTC = timezone.utc
VERSION = "b3:v1"
DEFAULT_SEED = 20261218
DEFAULT_BUYERS = 520
SOURCES = ("Google Ads", "Meta Ads", "Property Portal", "Referral", "Website")
STAGES = ("new", "contacted", "qualified", "visit_booked", "visit_done", "booked", "lost")
FIRST_NAMES = (
    "Aarav", "Aditi", "Akash", "Amrita", "Ananya", "Arjun", "Avani", "Bhavya",
    "Dev", "Diya", "Esha", "Gaurav", "Ira", "Ishan", "Jaya", "Kabir", "Kavya",
    "Kunal", "Maya", "Meera", "Mihir", "Naina", "Neel", "Niharika", "Pallav",
    "Pari", "Pranav", "Rhea", "Rohan", "Saanvi", "Samar", "Sara", "Shaurya",
    "Tara", "Tavish", "Uma", "Varun", "Vedika", "Vihaan", "Yash", "Zoya",
)
LAST_NAMES = (
    "Agarwal", "Bajaj", "Baruah", "Basu", "Bhatia", "Bora", "Chakraborty", "Das",
    "Dutta", "Ghosh", "Gogoi", "Gupta", "Iyer", "Jain", "Kapur", "Kashyap",
    "Khanna", "Kulkarni", "Lahiri", "Malhotra", "Menon", "Mukherjee", "Nair",
    "Pandey", "Patel", "Rao", "Roy", "Saxena", "Sen", "Shah", "Sharma", "Sinha",
    "Talukdar", "Thakur", "Verma", "Walia",
)
CONFIGURATIONS = (
    ("3 BHK", Decimal("15000000"), Decimal("16000000")),
    ("4 BHK", Decimal("22000000"), Decimal("25000000")),
    ("Penthouse", Decimal("38000000"), Decimal("45000000")),
)
OBJECTIONS = {
    "Pricing": (
        "The all-in price is above the current budget; asked for the full cost sheet.",
        "Comparing the premium with nearby projects before making a decision.",
    ),
    "Financing": (
        "Would like an estimate of the monthly payment at the preferred down payment.",
        "Needs more time to confirm loan eligibility with the preferred bank.",
    ),
    "Location": (
        "Requested more detail about the commute to the central business district.",
        "Asked about school and hospital access from the selected tower.",
    ),
    "Purchase timeline": (
        "Decision depends on aligning possession with the family's relocation date.",
        "Asked for the current construction and expected handover schedule.",
    ),
    "Property configuration": (
        "Would like to compare the 3 BHK and 4 BHK layouts and storage options.",
        "Asked whether the preferred floor plan can accommodate a home office.",
    ),
    "Competitor preference": (
        "Also considering another Guwahati development and requested a feature comparison.",
        "Comparing amenities and maintenance terms with a competing property.",
    ),
}


def stage_counts(total: int) -> dict[str, int]:
    if total < 20:
        raise ValueError("Generate at least 20 buyers to retain useful stage coverage")
    new = min(4, max(1, round(total * 4 / DEFAULT_BUYERS)))
    booked = min(6, max(1, round(total * 6 / DEFAULT_BUYERS)))
    lost = round(total * 50 / DEFAULT_BUYERS)
    visit_done = round(total * 90 / DEFAULT_BUYERS)
    visit_booked = round(total * 75 / DEFAULT_BUYERS)
    qualified = round(total * 140 / DEFAULT_BUYERS)
    counts = {
        "new": new,
        "contacted": 0,
        "qualified": qualified,
        "visit_booked": visit_booked,
        "visit_done": visit_done,
        "booked": booked,
        "lost": lost,
    }
    counts["contacted"] = total - sum(counts.values())
    if counts["contacted"] < 1:
        raise ValueError("Buyer count is too small for the selected stage mix")
    return counts


def _source_assignments(counts: dict[str, int], rng: random.Random, total: int):
    # Exact source/stage quotas for the default assessment-sized dataset create
    # contrasting persisted outcomes while preserving every current-stage total.
    exact = {
        "new": {"Website": 4},
        "contacted": {"Google Ads": 50, "Meta Ads": 50, "Property Portal": 25, "Referral": 10, "Website": 20},
        "qualified": {"Google Ads": 35, "Meta Ads": 25, "Property Portal": 40, "Referral": 20, "Website": 20},
        "visit_booked": {"Google Ads": 12, "Meta Ads": 12, "Property Portal": 25, "Referral": 15, "Website": 11},
        "visit_done": {"Google Ads": 18, "Meta Ads": 18, "Property Portal": 32, "Referral": 17, "Website": 5},
        "booked": {"Property Portal": 1, "Referral": 4, "Website": 1},
        "lost": {"Google Ads": 15, "Meta Ads": 25, "Property Portal": 4, "Website": 6},
    }
    bias = {
        "new": (0, 0, 0, 0, 1),
        "contacted": (35, 30, 15, 8, 12),
        "qualified": (25, 18, 28, 15, 14),
        "visit_booked": (15, 15, 30, 24, 16),
        "visit_done": (15, 16, 34, 27, 8),
        "booked": (4, 5, 15, 60, 16),
        "lost": (30, 48, 8, 2, 12),
    }
    result = []
    for stage in STAGES:
        n = counts[stage]
        if total == DEFAULT_BUYERS:
            distribution = exact[stage]
            if sum(distribution.values()) != n:
                raise AssertionError(f"Invalid source quotas for {stage}")
            result.extend((stage, source) for source, count in distribution.items() for _ in range(count))
        else:
            result.extend((stage, rng.choices(SOURCES, weights=bias[stage], k=1)[0]) for _ in range(n))
    rng.shuffle(result)
    return result


def _spend_csv(seed: int, start: date, days: int) -> bytes:
    rng = random.Random(seed ^ 0x5A17)
    ranges = {
        "Google Ads": (18000, 32000),
        "Meta Ads": (14000, 26000),
        "Property Portal": (8000, 17000),
        "Referral": (700, 2800),
        "Website": (1500, 5000),
    }
    stream = io.StringIO(newline="")
    writer = csv.writer(stream, lineterminator="\n")
    writer.writerow(("source", "date", "amount"))
    for day_offset in range(days):
        day = start + timedelta(days=day_offset)
        for source in SOURCES:
            low, high = ranges[source]
            amount = Decimal(rng.randint(low, high)).quantize(Decimal("0.01"))
            writer.writerow((source, day.isoformat(), f"{amount:.2f}"))
    return stream.getvalue().encode("utf-8")


def _spend_rows(raw: bytes) -> dict[tuple[str, date], Decimal]:
    rows = list(csv.reader(io.StringIO(raw.decode("utf-8"))))[1:]
    return {(source, date.fromisoformat(day)): Decimal(amount) for source, day, amount in rows}


def _event_time(db: Session, key: str, at: datetime):
    event = db.scalar(select(Outbox).where(Outbox.key == key))
    if event:
        event.at = at.astimezone(UTC)
        for delivery in db.scalars(select(Delivery).where(Delivery.event_id == event.id)):
            delivery.due = at.astimezone(UTC)


def _local_time(day: date, hour: int, minute: int = 0) -> datetime:
    return datetime.combine(day, time(hour, minute), IST).astimezone(UTC)


class SlotPlanner:
    """Creates one-capacity, non-overlapping 45-minute appointment slots."""

    times = ((9, 0), (10, 0), (11, 0), (12, 0), (13, 30), (14, 30), (15, 30), (16, 30))

    def __init__(self, db: Session, now: datetime):
        self.db = db
        self.now = now.astimezone(UTC)
        self.used: set[datetime] = set()

    def _create(self, starts: datetime):
        starts = starts.astimezone(UTC)
        if starts in self.used:
            raise ValueError("Simulation attempted to reuse a calendar slot")
        slot = create_slot(
            self.db,
            PROJECT,
            starts,
            starts + timedelta(minutes=45),
            capacity=1,
            clock=lambda: starts - timedelta(hours=1),
        )
        self.used.add(starts)
        return slot

    def past(self, after: datetime, rng: random.Random):
        today = self.now.astimezone(IST).date()
        candidates = []
        first = max(today - timedelta(days=29), after.astimezone(IST).date())
        for day_offset in range(max(0, (today - first).days)):
            day = first + timedelta(days=day_offset)
            for hour, minute in self.times:
                starts = _local_time(day, hour, minute)
                if starts >= after.astimezone(UTC) + timedelta(days=1) and starts + timedelta(minutes=45) < self.now - timedelta(hours=1):
                    candidates.append(starts)
        available = [starts for starts in candidates if starts not in self.used]
        if not available:
            raise ValueError("Not enough historical appointment slots for the requested activity")
        starts = available[rng.randrange(min(len(available), 5))]
        return self._create(starts)

    def future(self, after: datetime, offset: int = 0):
        today = self.now.astimezone(IST).date()
        candidates = []
        for day_offset in range(1, 31):
            day = today + timedelta(days=day_offset)
            for hour, minute in self.times:
                starts = _local_time(day, hour, minute)
                if starts > after.astimezone(UTC) + timedelta(hours=1) and starts not in self.used:
                    candidates.append(starts)
        if not candidates:
            raise ValueError("Not enough upcoming appointment slots")
        starts = candidates[min(offset, len(candidates) - 1)]
        return self._create(starts)


def _reason(stage: str, rng: random.Random) -> str:
    choices = {
        "qualified": ("Confirmed budget and preferred floor plan", "Qualified after reviewing the project requirements", "Buyer asked for a tailored unit shortlist"),
        "lost": ("Selected a different purchase timeline", "Budget and final specification did not align", "Buyer chose another residential option"),
        "visit": ("Buyer requested an in-person review of the shortlisted homes", "Scheduled a project walkthrough at the buyer's preferred time", "Confirmed an on-site tour and amenities discussion"),
        "complete": ("Completed the tower and amenities walkthrough", "Buyer reviewed the shortlisted unit in person", "Site visit completed and next steps discussed"),
        "booked": ("Buyer selected an available unit after the completed visit", "Recorded the buyer's confirmed unit selection", "Reservation completed after the property walkthrough"),
    }
    return rng.choice(choices[stage])


def _transition(db: Session, lead: Lead, stage: str, at: datetime, rng: random.Random):
    return transition(db, lead, stage, _reason(stage, rng), lead.stage_version, at)


def _record_submission_times(db: Session, lead: Lead, submission_id: int, at: datetime):
    stamp = at.astimezone(UTC)
    submission = db.get(Submission, submission_id)
    submission.received = stamp
    if submission.result == "new":
        lead.created = stamp
        lead.latest = stamp
        schedule(db, lead)
        assignment = db.scalar(select(Assignment).where(Assignment.lead_id == lead.id).order_by(Assignment.version))
        if assignment:
            assignment.assigned_at = stamp
            _event_time(db, f"lead.created:{lead.id}", stamp)
            _event_time(db, f"lead.assigned:{assignment.id}", stamp)


def _make_lead(db: Session, index: int, stage: str, source: str, channel_ids: dict, start: date, now: datetime, rng: random.Random, seed: int):
    first = FIRST_NAMES[index % len(FIRST_NAMES)]
    last = LAST_NAMES[index // len(FIRST_NAMES)]
    name = f"{first} {last}"
    phone = f"+9190000{index:05d}"
    email = f"{first.lower()}.{last.lower()}.{index:04d}@example.com"
    configuration, low, high = CONFIGURATIONS[index % len(CONFIGURATIONS)]
    age_floor = {
        "new": 0,
        "contacted": 1,
        "qualified": 3,
        "lost": 3,
        "visit_booked": 4,
        "visit_done": 8,
        "booked": 10,
    }[stage]
    if stage == "new":
        created = now.astimezone(UTC) - timedelta(seconds=rng.randint(20, 45))
    else:
        age_days = rng.uniform(age_floor, 28.8)
        local_day = now.astimezone(IST).date() - timedelta(days=int(age_days))
        created = _local_time(local_day, rng.randint(9, 16), rng.choice((0, 15, 30, 45)))
        if created > now - timedelta(days=age_floor):
            created = now - timedelta(days=age_floor, hours=2)

    campaign, sub_source = channel_ids[source]
    payload = {
        "name": name,
        "phone": phone,
        "email": email,
        "project_id": PROJECT,
        "campaign": campaign,
        "source": source,
        "sub_source": sub_source,
        "configuration": configuration,
        "budget": f"INR {int(low / 100000):,}-{int(high / 100000):,} lakh",
        "timeline": rng.choice(("0-3 months", "3-6 months", "6-12 months")),
        "notes": f"Fictional simulation enquiry for {configuration} at {NAME}; requested a private project overview.",
    }
    result = intake(db, payload, "simulation", f"{VERSION}:{seed}:buyer:{index:04d}")
    if result.get("result") != "new":
        raise ValueError(f"Simulation intake did not create buyer {index}: {result.get('result')}")
    lead = db.get(Lead, result["id"])
    _record_submission_times(db, lead, result["submission_id"], created)
    lead.latest = created
    return lead


def _make_task(db: Session, lead: Lead, title: str, description: str, due: datetime, rng: random.Random, now: datetime, overdue: bool = False):
    db.info.update(actor=lead.owner_id, rep=lead.owner_id)
    # Use the real task service's future-due validation, then represent an
    # overdue historical deadline as if the task later remained open.
    service_due = now + timedelta(days=2, hours=rng.randint(1, 8)) if overdue else due
    task = create_task(db, lead.id, title, description, service_due)
    event = db.scalar(select(TaskEvent).where(TaskEvent.task_id == task.id, TaskEvent.version == task.version))
    if overdue:
        task.due = due.astimezone(UTC)
        event.due = task.due
        event.at = task.due - timedelta(days=rng.randint(2, 8))
    return task


def _insert_pulse_evidence(db: Session, active_leads: list[Lead], now: datetime, rng: random.Random):
    categories = tuple(OBJECTIONS)
    for index, lead in enumerate(active_leads[: min(len(active_leads), 90)]):
        actor = lead.owner_id
        at = max(lead.first_contact + timedelta(hours=1), now - timedelta(days=rng.randint(1, 20)))
        if at >= now:
            at = now - timedelta(minutes=10)
        category = categories[index % len(categories)]
        objection = Objection(
            lead_id=lead.id,
            category=category,
            note=rng.choice(OBJECTIONS[category]),
            status="open",
            actor_id=actor,
            created_at=at,
        )
        db.add(objection)
        db.flush()
        db.add(ObjectionEvent(objection_id=objection.id, action="recorded", note=objection.note, actor_id=actor, at=at))

    for index, lead in enumerate(active_leads[: min(len(active_leads), 280)]):
        actor = lead.owner_id
        at = lead.first_contact + timedelta(minutes=30 + (index % 9) * 45)
        if at >= now:
            at = now - timedelta(minutes=5 + index % 4)
        db.add(Interaction(
            lead_id=lead.id,
            kind=("Call", "Email follow-up", "WhatsApp follow-up", "Project discussion")[index % 4],
            note=(
                "Shared the requested project and tower information; buyer asked for a written summary.",
                "Followed up on the preferred layout and recorded the buyer's questions.",
                "Confirmed the next step and the preferred time for a detailed discussion.",
                "Discussed budget range, possession expectations and unit preferences.",
            )[index % 4],
            actor_id=actor,
            at=at,
        ))


def _validate(db: Session, expected: dict[str, int], total: int, duplicate_count: int):
    stage_result = dict(db.execute(select(Lead.stage, func.count()).group_by(Lead.stage)).all())
    if any(stage_result.get(stage, 0) != count for stage, count in expected.items()):
        raise ValueError(f"Generated current-stage distribution is inconsistent: {stage_result}")
    if db.scalar(select(func.count()).select_from(Lead)) != total:
        raise ValueError("Generated buyer count does not match the requested total")
    if db.scalar(select(func.count()).select_from(Submission)) != total + duplicate_count:
        raise ValueError("Submission and returning-enquiry histories are incomplete")
    if db.scalar(select(func.count()).select_from(Lead).where(Lead.owner_id.is_(None))) != 0:
        raise ValueError("Simulation contains an unassigned buyer")
    non_rep_owners = db.scalar(
        select(func.count())
        .select_from(Lead)
        .join(User, Lead.owner_id == User.id)
        .where(User.role != "rep")
    )
    if non_rep_owners:
        raise ValueError("Every simulation buyer must be assigned to a representative")
    first_submission = (
        select(Submission.lead_id.label("lead_id"), func.min(Submission.id).label("id"))
        .group_by(Submission.lead_id)
        .subquery()
    )
    source_changes = db.scalar(
        select(func.count())
        .select_from(Lead)
        .join(first_submission, first_submission.c.lead_id == Lead.id)
        .join(Submission, Submission.id == first_submission.c.id)
        .where(Lead.channel_id != Submission.channel_id)
    )
    if source_changes:
        raise ValueError("Returning enquiries changed a buyer's first-source attribution")
    latest_assignment = (
        select(Assignment.lead_id.label("lead_id"), func.max(Assignment.version).label("version"))
        .group_by(Assignment.lead_id)
        .subquery()
    )
    assignment_mismatches = db.scalar(
        select(func.count())
        .select_from(Lead)
        .join(latest_assignment, latest_assignment.c.lead_id == Lead.id)
        .join(Assignment, (Assignment.lead_id == latest_assignment.c.lead_id) & (Assignment.version == latest_assignment.c.version))
        .where(Lead.owner_id != Assignment.rep_id)
    )
    if assignment_mismatches:
        raise ValueError("Current buyer ownership does not match its assignment history")
    if db.scalar(select(func.count()).select_from(Lead).where(Lead.stage.in_(("booked",)))) != db.scalar(select(func.count()).select_from(Unit).where(Unit.lead_id.is_not(None))):
        raise ValueError("Booked buyers and unique unit allocations do not match")
    over_capacity = db.execute(
        select(Visit.slot_id)
        .join_from(Visit, Slot)
        .where(Visit.state != "cancelled")
        .group_by(Visit.slot_id, Slot.capacity)
        .having(func.count(Visit.id) > Slot.capacity)
    ).first()
    if over_capacity:
        raise ValueError("Simulation exceeds a site's slot capacity")
    bad_timestamps = db.scalar(select(func.count()).select_from(Lead).where(Lead.first_contact < Lead.created))
    if bad_timestamps:
        raise ValueError("A first response predates its buyer enquiry")
    invalid_visit_times = db.scalar(
        select(func.count()).select_from(Visit).join(Slot).where(Visit.reserved >= Slot.starts)
    )
    if invalid_visit_times:
        raise ValueError("A site visit reservation must precede its appointment")


def _summary(db: Session, seed: int, start: date, end: date):
    users = {user.role: user.id for user in db.scalars(select(User)) if user.role in ("admin", "manager")}
    db.info.update(actor=users["admin"], rep=None)
    stages = dict(db.execute(select(Lead.stage, func.count()).group_by(Lead.stage)).all())
    by_source = dict(db.execute(select(Channel.source, func.count(Lead.id)).join_from(Lead, Channel).group_by(Channel.source)).all())
    visits = dict(db.execute(select(Visit.state, func.count()).group_by(Visit.state)).all())
    response_notices = db.scalar(select(func.count()).select_from(Notice).where(Notice.kind.in_(("alert", "reassigned", "blocked"))))
    visit_notices = db.scalar(select(func.count()).select_from(Notice).where(Notice.kind.like("visit_%")))
    transitions = list(db.execute(select(Transition.lead_id, Transition.stage)))
    lead_rows = list(db.scalars(select(Lead)))
    reached = defaultdict(set)
    for lead in lead_rows:
        reached[lead.id].add("new")
    for lead_id, stage in transitions:
        reached[lead_id].add(stage)
    buyers = [{"id": lead.id, "stage": lead.stage, "reached": reached[lead.id], "seconds": lead.response_seconds if lead.first_contact else None} for lead in lead_rows]
    funnel = funnel_group(buyers)
    spend_total = db.scalar(select(func.sum(Spend.amount))) or Decimal("0")
    response_samples = db.scalar(select(func.count()).select_from(Lead).where(Lead.first_contact.is_not(None)))
    recs = recommendations(db, now=datetime.now(UTC))
    pulse_audit = audit(db)
    return {
        "fictional": True,
        "seed": seed,
        "window_ist": {"from": start.isoformat(), "to": end.isoformat()},
        "buyers": len(lead_rows),
        "submissions": db.scalar(select(func.count()).select_from(Submission)),
        "returning_submissions": db.scalar(select(func.count()).select_from(Submission).where(Submission.result == "merged")),
        "current_stages": {stage: stages.get(stage, 0) for stage in STAGES},
        "buyers_by_first_source": {source: by_source.get(source, 0) for source in SOURCES},
        "assignments": db.scalar(select(func.count()).select_from(Assignment)),
        "first_responses": response_samples,
        "response_deadline_notifications": response_notices,
        "visits_by_state": {state: visits.get(state, 0) for state in ("confirmed", "completed", "no_show", "cancelled")},
        "visit_notifications": visit_notices,
        "follow_ups": db.scalar(select(func.count()).select_from(Task)),
        "pending_overdue_follow_ups": db.scalar(select(func.count()).select_from(Task).where(Task.state == "pending", Task.due < datetime.now(UTC))),
        "unique_unit_allocations": db.scalar(select(func.count()).select_from(Unit).where(Unit.lead_id.is_not(None))),
        "spend_days": db.scalar(select(func.count()).select_from(Spend)),
        "spend_total_inr": str(spend_total.quantize(Decimal("0.01"))),
        "funnel_reached": {stage: len(funnel["reached"][stage]) for stage in STAGES},
        "pulse_priorities": len(recs),
        "pulse_objections": db.scalar(select(func.count()).select_from(Objection)),
        "pulse_interactions": db.scalar(select(func.count()).select_from(Interaction)),
        "pulse_audit_window_days": pulse_audit["window_days"],
        "staff": db.scalar(select(func.count()).select_from(User)),
        "property_units": db.scalar(select(func.count()).select_from(Unit)),
    }


def generate(db: Session, seed: int = DEFAULT_SEED, total: int = DEFAULT_BUYERS, now: datetime | None = None):
    now = (now or datetime.now(UTC)).astimezone(UTC)
    if total < 20 or total > 520:
        raise ValueError("Choose between 20 and 520 fictional buyers")
    seed_key = f"{VERSION}:{seed}:"
    expected_returns = total // 5
    existing_leads = db.scalar(select(func.count()).select_from(Lead))
    existing_submissions = db.scalar(select(func.count()).select_from(Submission))
    if existing_leads or existing_submissions:
        marker = db.scalar(select(func.count()).select_from(Submission).where(Submission.request_key.like(f"simulation:{seed_key}%")))
        if existing_leads == total and existing_submissions == total + expected_returns and marker == existing_submissions:
            today = now.astimezone(IST).date()
            return _summary(db, seed, today - timedelta(days=29), today)
        raise ValueError(f"Simulation seeding refused: this database already contains unrelated or partial buyer records ({existing_leads} buyers, {existing_submissions} submissions, {marker} seed-key submissions). Use only the isolated simulation database; reset it with the documented simulation-only command if needed.")
    db.rollback()

    today = now.astimezone(IST).date()
    start = today - timedelta(days=29)
    spend_raw = _spend_csv(seed, start, 30)
    expected_spend = _spend_rows(spend_raw)
    existing_spend = {(row.source, row.day): row.amount for row in db.scalars(select(Spend))}
    if any(expected_spend.get(key) != value for key, value in existing_spend.items()):
        raise ValueError("Simulation seeding refused: existing marketing expenditure is not from this deterministic simulation")
    db.rollback()

    with db.begin():
        catalogue(db)
    report = ingest(db, spend_raw)
    if report["rejected"]:
        raise ValueError(f"Simulation spend importer rejected {report['rejected']} daily totals")

    rng = random.Random(seed)
    stage_plan = stage_counts(total)
    lead_plan = _source_assignments(stage_plan, rng, total)
    channel_ids = {
        source: (campaign, sub_source)
        for campaign, source, sub_source in CHANNELS
        if source not in {row[1] for row in CHANNELS if row[1] == "Meta Ads"}
    }
    channel_ids["Meta Ads"] = ("Imperial Launch", "Instagram")
    # The matrix is constructed from the catalogue itself, not hand-written IDs.
    valid_channels = set(db.execute(select(Campaign.name, Channel.source, Channel.sub_source).join(Channel, Campaign.name == Channel.campaign)).all())
    for source, (campaign, sub_source) in channel_ids.items():
        if (campaign, source, sub_source) not in valid_channels:
            raise ValueError(f"Missing simulation acquisition channel for {source}")
    db.rollback()  # finish the channel preflight read before beginning the write transaction

    with db.begin():
        team = list(db.scalars(select(User).order_by(User.id)))
        admin = next(user for user in team if user.role == "admin")
        manager = next(user for user in team if user.role == "manager")
        reps = [user for user in team if user.role == "rep"]
        if len(team) != 6 or len(reps) != 4:
            raise ValueError("Simulation requires the existing one-admin, one-manager, four-representative team")
        lead_records: list[tuple[Lead, str]] = []
        db.info.update(actor=admin.id, rep=None)
        for index, (stage, source) in enumerate(lead_plan):
            lead = _make_lead(db, index, stage, source, channel_ids, start, now, rng, seed)
            lead_records.append((lead, stage))

        # A controlled four-buyer live timer cohort remains within its real
        # five-minute deadline. Other historical new enquiries are responded
        # to through the ordinary first-contact service below.
        late_response_ids = set()
        responded = [(lead, stage) for lead, stage in lead_records if stage != "new"]
        rng.shuffle(responded)
        late_response_ids = {lead.id for lead, _ in responded[: min(6, len(responded))]}
        contact_times: dict[int, datetime] = {}
        for index, (lead, stage) in enumerate(lead_records):
            if stage == "new":
                continue
            # The ordinary cohort remains inside the existing five-minute
            # response deadline; only the small controlled sample breaches it.
            response_delay = rng.randint(8, 65) * 60 if lead.id in late_response_ids else rng.randint(20, 280)
            contacted_at = lead.created + timedelta(seconds=response_delay)
            if contacted_at >= now:
                contacted_at = now - timedelta(minutes=5 + index % 10)
            db.info.update(actor=lead.owner_id, rep=lead.owner_id)
            contact(db, lead.id, rng.choice(("Phone", "WhatsApp", "Email")), "Discussed the buyer's requirements and agreed a specific follow-up.", clock=lambda at=contacted_at: at)
            contact_times[lead.id] = contacted_at

        qualified_at: dict[int, datetime] = {}
        for index, (lead, stage) in enumerate(lead_records):
            if stage in ("qualified", "visit_booked", "visit_done", "booked"):
                at = contact_times[lead.id] + timedelta(hours=rng.randint(8, 36))
                if at >= now:
                    at = now - timedelta(days=3, minutes=index % 60)
                db.info.update(actor=lead.owner_id, rep=lead.owner_id)
                _transition(db, lead, "qualified", at, rng)
                qualified_at[lead.id] = at
            elif stage == "lost" and index % 3 == 0:
                at = contact_times[lead.id] + timedelta(hours=rng.randint(8, 36))
                if at >= now:
                    at = now - timedelta(days=3, minutes=index % 60)
                db.info.update(actor=lead.owner_id, rep=lead.owner_id)
                _transition(db, lead, "qualified", at, rng)
                qualified_at[lead.id] = at

        # Reassign a bounded group of contacted opportunities through the
        # normal manager-only service, retaining reasons and assignment events.
        current_contacted = [(lead, stage) for lead, stage in lead_records if stage == "contacted" and lead.created < now - timedelta(days=4)]
        rng.shuffle(current_contacted)
        for index, (lead, _) in enumerate(current_contacted[: min(24, len(current_contacted))]):
            target = reps[(reps.index(next(rep for rep in reps if rep.id == lead.owner_id)) + 1) % len(reps)]
            db.info.update(actor=manager.id, rep=None)
            event = reassign(db, lead.id, target.id, "Workload balancing after the buyer requested a new contact time", manager.id, lead.version)
            at = contact_times[lead.id] + timedelta(hours=2 + index % 8)
            if at >= now:
                at = now - timedelta(hours=1 + index % 4)
            event.assigned_at = at
            _event_time(db, f"lead.assigned:{event.id}", at)

        planner = SlotPlanner(db, now)
        done_leads = [(lead, stage) for lead, stage in lead_records if stage in ("visit_done", "booked")]
        done_leads.sort(key=lambda item: item[0].created)
        completed_visits: dict[int, Visit] = {}
        for index, (lead, stage) in enumerate(done_leads):
            qualified = qualified_at[lead.id]
            slot = planner.past(qualified, rng)
            reserved = slot.starts - timedelta(days=1)
            if reserved <= qualified:
                reserved = qualified + timedelta(hours=2)
            if reserved >= slot.starts:
                raise ValueError("Visit reservation does not precede the appointment")
            db.info.update(actor=lead.owner_id, rep=lead.owner_id)
            visit = book(db, lead.id, slot.id, _reason("visit", rng), "Fictional project walkthrough", clock=lambda at=reserved: at)
            remind(db, visit, slot, lead, slot.starts - timedelta(minutes=5))
            outcome(db, visit.id, "completed", _reason("complete", rng), clock=lambda at=slot.ends + timedelta(minutes=10): at)
            completed_visits[lead.id] = visit

        # Meaningful missed and cancelled visit evidence lives on qualified
        # buyers; the normal outcome service returns them to Qualified.
        qualified_leads = [(lead, stage) for lead, stage in lead_records if stage == "qualified"]
        rng.shuffle(qualified_leads)
        no_show_leads = qualified_leads[: min(max(2, total // 32), len(qualified_leads))]
        cancelled_leads = qualified_leads[len(no_show_leads):len(no_show_leads) + min(max(2, total // 50), max(0, len(qualified_leads) - len(no_show_leads)))]
        for index, (lead, _) in enumerate(no_show_leads + cancelled_leads):
            qualified = qualified_at.get(lead.id, contact_times[lead.id] + timedelta(hours=12))
            slot = planner.past(qualified, rng)
            reserved = slot.starts - timedelta(days=1)
            db.info.update(actor=lead.owner_id, rep=lead.owner_id)
            visit = book(db, lead.id, slot.id, _reason("visit", rng), "Fictional site visit", clock=lambda at=reserved: at)
            if index < len(no_show_leads):
                remind(db, visit, slot, lead, slot.starts - timedelta(minutes=5))
                outcome(db, visit.id, "no_show", "Buyer could not attend the confirmed appointment", clock=lambda at=slot.ends + timedelta(minutes=15): at)
                if index % 2 == 0:
                    due = now + timedelta(days=3 + index % 5)
                    task = _make_task(db, lead, f"Pulse recovery · visit {visit.id}", "Contact the buyer, understand the missed visit and agree a suitable replacement appointment.", due, rng, now)
                    initial = db.scalar(select(TaskEvent).where(TaskEvent.task_id == task.id, TaskEvent.version == task.version))
                    initial.at = slot.ends + timedelta(hours=2)
            else:
                outcome(db, visit.id, "cancelled", "Buyer requested a different appointment date", clock=lambda at=slot.starts - timedelta(minutes=30): at)

        # Current Visit Booked cohort. A bounded subset has a genuine prior
        # reservation and replacement slot in its visit history.
        active_visit_leads = [(lead, stage) for lead, stage in lead_records if stage == "visit_booked"]
        active_visit_leads.sort(key=lambda item: item[0].created)
        reschedule_count = min(12, len(active_visit_leads))
        for index, (lead, _) in enumerate(active_visit_leads):
            qualified = qualified_at[lead.id]
            first_slot = planner.future(now + timedelta(days=1), index)
            reserve_at = max(now - timedelta(hours=12), qualified + timedelta(hours=2))
            db.info.update(actor=lead.owner_id, rep=lead.owner_id)
            original = book(db, lead.id, first_slot.id, _reason("visit", rng), "Fictional upcoming property tour", clock=lambda at=reserve_at: at)
            if index < reschedule_count:
                new_slot = planner.future(first_slot.starts + timedelta(days=1), index)
                replacement_at = reserve_at + timedelta(hours=2)
                replacement = book(db, lead.id, new_slot.id, "Moved the appointment to the buyer's requested time", "Rescheduled fictional property tour", prior_id=original.id, clock=lambda at=replacement_at: at)
                # Deterministic synthetic time retains reminder history while
                # leaving future reminders pending for the actual worker.
                if replacement.reminder_due <= replacement_at:
                    remind(db, replacement, new_slot, lead, replacement_at)

        # 6 confirmed sales use 6 distinct, initially available project units.
        booked_leads = [(lead, stage) for lead, stage in lead_records if stage == "booked"]
        units = list(db.scalars(select(Unit).where(Unit.project_id == PROJECT, Unit.lead_id.is_(None)).order_by(Unit.code)))
        if len(units) < len(booked_leads):
            raise ValueError("The project does not contain enough free units for the planned bookings")
        for lead, _ in booked_leads:
            visit = completed_visits[lead.id]
            db.info.update(actor=lead.owner_id, rep=lead.owner_id)
            unit = allocate(db, lead.id, units.pop(0).code, _reason("booked", rng), lead.stage_version)
            allocated_at = max(visit.reserved + timedelta(days=2), now - timedelta(days=1))
            if allocated_at >= now:
                allocated_at = now - timedelta(minutes=1)
            unit.allocated_at = allocated_at
            transition_event = db.scalar(select(Transition).where(Transition.lead_id == lead.id, Transition.stage == "booked"))
            transition_event.at = allocated_at
            _event_time(db, f"lead.booked:{transition_event.id}", allocated_at)

        # Lost is recorded from an open stage after contact, with explicit
        # reasoned stage history. Pending work is safely cancelled by service.
        lost_leads = [(lead, stage) for lead, stage in lead_records if stage == "lost"]
        for index, (lead, _) in enumerate(lost_leads):
            at = max(contact_times[lead.id] + timedelta(days=1), now - timedelta(days=2, minutes=index))
            if at >= now:
                at = now - timedelta(hours=2, minutes=index)
            db.info.update(actor=lead.owner_id, rep=lead.owner_id)
            _transition(db, lead, "lost", at, rng)

        # Reasoned overdue and upcoming follow-ups exercise Team, Guard and
        # appointment recovery views using durable tasks and event history.
        nonterminal = [(lead, stage) for lead, stage in lead_records if stage not in ("new", "booked", "lost")]
        overdue_candidates = [(lead, stage) for lead, stage in nonterminal if stage in ("contacted", "qualified")]
        rng.shuffle(overdue_candidates)
        for index, (lead, _) in enumerate(overdue_candidates[: min(16, len(overdue_candidates))]):
            due = now - timedelta(days=1 + index % 8, hours=index % 6)
            task = _make_task(db, lead, "Review buyer's next step", "Follow up on the recorded requirements and agree a clear next action.", due, rng, now, overdue=True)
            if task.due >= now:
                raise ValueError("Expected a persisted overdue task")

        future_candidates = list(nonterminal)
        rng.shuffle(future_candidates)
        for index, (lead, _) in enumerate(future_candidates[: min(32, len(future_candidates))]):
            due = now + timedelta(days=1 + index % 12, hours=10 + index % 7)
            _make_task(db, lead, "Share the requested property details", "Send the agreed project information and confirm the buyer's preferred follow-up time.", due, rng, now)

        # Completed historical tasks retain both creation and outcome events.
        completed_candidates = [lead for lead, stage in nonterminal if stage in ("contacted", "qualified", "visit_done")]
        rng.shuffle(completed_candidates)
        for index, lead in enumerate(completed_candidates[: min(40, len(completed_candidates))]):
            task = _make_task(db, lead, "Send requested project summary", "Prepare and share the selected tower, configuration and price information.", now + timedelta(days=2), rng, now)
            event = db.scalar(select(TaskEvent).where(TaskEvent.task_id == task.id, TaskEvent.version == task.version))
            historical_due = min(now - timedelta(days=1 + index % 17), lead.latest + timedelta(days=2))
            if historical_due >= now:
                historical_due = now - timedelta(days=1)
            task.due = historical_due
            event.due = historical_due
            event.at = historical_due - timedelta(days=3)
            db.info.update(actor=lead.owner_id, rep=lead.owner_id)
            update_task(db, task.id, "completed", task.version)

        active_leads = [lead for lead, stage in lead_records if stage not in ("new", "booked", "lost")]
        _insert_pulse_evidence(db, active_leads, now, rng)

        # One enquiry per returning buyer through the same identifier-matching
        # intake path. Its original source, lead ID and owner remain unchanged.
        duplicate_count = total // 5
        returns = list(lead_records[:])
        rng.shuffle(returns)
        duplicate_times: list[tuple[int, datetime]] = []
        for index, (lead, _) in enumerate(returns[:duplicate_count]):
            original = db.scalar(select(Submission).where(Submission.lead_id == lead.id).order_by(Submission.id))
            fields = dict(original.fields)
            first, last = lead.name.split(" ", 1)
            return_source = SOURCES[(SOURCES.index(source_name(fields["source"])) + 1) % len(SOURCES)]
            campaign, sub_source = channel_ids[return_source]
            fields.update({
                "campaign": campaign,
                "source": return_source,
                "sub_source": sub_source,
                "notes": f"Returning fictional buyer asked for an updated {fields['configuration']} availability summary.",
            })
            returned = intake(db, fields, "simulation", f"{VERSION}:{seed}:return:{index:04d}")
            if returned.get("result") != "merged" or returned["id"] != lead.id:
                raise ValueError("Returning enquiry did not preserve the original buyer record")
            prior_at = original.received
            returned_at = min(now - timedelta(hours=2, minutes=index), prior_at + timedelta(days=1 + index % 20))
            db.get(Submission, returned["submission_id"]).received = returned_at
            duplicate_times.append((lead.id, returned_at))

        latest_by_lead: dict[int, datetime] = {}
        for lead_id, returned_at in duplicate_times:
            latest_by_lead[lead_id] = max(latest_by_lead.get(lead_id, returned_at), returned_at)
        for lead_id, latest in latest_by_lead.items():
            db.get(Lead, lead_id).latest = latest

        _validate(db, stage_plan, total, duplicate_count)
        db.info.update(actor=admin.id, rep=None)
        result = _summary(db, seed, start, today)

    result["spend_import"] = report
    result["reassignment_events"] = db.scalar(select(func.count()).select_from(Assignment).where(Assignment.method == "manual"))
    result["late_first_responses"] = len(late_response_ids)
    return result


def source_name(value: str) -> str:
    if value not in SOURCES:
        raise ValueError("Unknown simulation source")
    return value


def main():
    parser = argparse.ArgumentParser(description="Seed an isolated fictional Attract CRM business simulation")
    parser.add_argument("--seed", type=int, default=DEFAULT_SEED)
    parser.add_argument("--buyers", type=int, default=DEFAULT_BUYERS)
    args = parser.parse_args()
    from app.database import engine

    with Session(engine) as db:
        print(json.dumps(generate(db, seed=args.seed, total=args.buyers), indent=2, default=str))


if __name__ == "__main__":
    main()
