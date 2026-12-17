"""Seed the catalogue, import fixtures, or load the complete demo dataset."""

import json
import os
import sys
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.analytics import ingest as import_spend
from app.models import Lead, Policy, Spend, Submission, Unit, User, Source
from app.team import seed_team
from app.routing import backfill
from app.catalog import CHANNELS, NAME, PROJECT
from app.database import engine
from app.lead_csv import import_rows, read_rows
from app.models import Campaign, Channel, Project

FIXTURE_ROOT = Path(
    os.getenv("ATTRACT_SEED_DATA_DIR", Path(__file__).resolve().parents[2] / "seed_data")
)
FIXTURE_BATCHES = {
    "leads.csv": "seed-v1",
    "pipeline.csv": "pipeline-v1",
    "demo.csv": "demo-v1",
}


def catalogue(db):
    db.execute(insert(Project).values(id=PROJECT, name=NAME).on_conflict_do_nothing())
    for campaign, source, sub_source in CHANNELS:
        db.execute(insert(Campaign).values(name=campaign).on_conflict_do_nothing())
        db.execute(insert(Source).values(name=source).on_conflict_do_nothing())
        db.execute(
            insert(Channel)
            .values(campaign=campaign, source=source, sub_source=sub_source)
            .on_conflict_do_nothing()
        )
    seed_team(db)
    for tower, name in enumerate(["Windsor", "Sovereign", "Regent"], 1):
        for suffix, config in [
            ("0504", "3 BHK"),
            ("0902", "4 BHK"),
            ("1801", "Penthouse"),
        ]:
            db.execute(
                insert(Unit)
                .values(
                    project_id=PROJECT,
                    code=f"T{tower}-{suffix}",
                    tower=name,
                    configuration=config,
                )
                .on_conflict_do_nothing()
            )


def load_demo(db: Session, fixture_root: Path = FIXTURE_ROOT):
    """Load only the known fictional fixture into an empty or already-seeded DB.

    Stable intake keys and the existing spend importer make replays idempotent.
    Existing non-fixture enquiries are rejected before any writes.
    """
    allowed = tuple(f"csv:{batch}:%" for batch in FIXTURE_BATCHES.values())
    unexpected = db.scalar(
        select(Submission.request_key)
        .where(~Submission.request_key.like(allowed[0]),
               *[~Submission.request_key.like(key) for key in allowed[1:]])
        .limit(1)
    )
    orphan = db.scalar(
        select(Lead.id)
        .where(~select(Submission.id).where(Submission.lead_id == Lead.id).exists())
        .limit(1)
    )
    if unexpected or orphan:
        raise ValueError(
            "Demo seed only accepts an empty database or records created by this fixture. "
            "Use a disposable database; no existing records were changed."
        )
    db.rollback()  # end the read-only preflight transaction before writing

    fixtures = {
        filename: (fixture_root / filename).read_bytes()
        for filename in (*FIXTURE_BATCHES, "spend.csv")
    }
    # Fail before writing if a checked-in lead fixture is malformed.
    for filename in FIXTURE_BATCHES:
        read_rows(fixtures[filename])

    with db.begin():
        catalogue(db)
        policy = db.get(Policy, 1, with_for_update=True)
        original_timers = (policy.alert_seconds, policy.replace_seconds)
        # Fixture leads are baseline demo records, not live response-time trials.
        # Snapshot one-hour/two-hour policy on them to avoid a mass alert when
        # the seeded workspace is left open; restore current policy afterwards.
        policy.alert_seconds, policy.replace_seconds = 3600, 7200

    reports = {}
    try:
        for filename, batch in FIXTURE_BATCHES.items():
            reports[filename] = import_rows(db, fixtures[filename], batch)
        reports["spend.csv"] = import_spend(db, fixtures["spend.csv"])
    finally:
        with db.begin():
            policy = db.get(Policy, 1, with_for_update=True)
            policy.alert_seconds, policy.replace_seconds = original_timers

    if reports["spend.csv"]["rejected"]:
        raise ValueError("Spend fixture has rejected rows; review the seed report")
    with db.begin():
        backfill_result = backfill(db)

    summary = {
        "project": db.scalar(select(func.count()).select_from(Project)),
        "sources": db.scalar(select(func.count()).select_from(Source)),
        "staff": db.scalar(select(func.count()).select_from(User)),
        "units": db.scalar(select(func.count()).select_from(Unit)),
        "buyers": db.scalar(select(func.count()).select_from(Lead)),
        "enquiries": db.scalar(select(func.count()).select_from(Submission)),
        "spend_days": db.scalar(select(func.count()).select_from(Spend)),
        "backfill": backfill_result,
        "fixture_outcomes": reports,
        "timer_policy_restored": list(original_timers),
    }
    return summary


def main():
    if "--demo" in sys.argv:
        with Session(engine) as db:
            print(json.dumps(load_demo(db), ensure_ascii=False, default=str))
        return
    with Session(engine) as db:
        with db.begin():
            catalogue(db)
        if "--backfill" in sys.argv:
            with db.begin():
                print(backfill(db))
        if "--leads" in sys.argv:
            print(import_rows(db, sys.stdin.buffer.read(), "seed-v1"))


if __name__ == "__main__":
    main()
