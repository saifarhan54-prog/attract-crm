"""Load catalogue and optionally pipe in the reproducible seed CSV."""

import sys

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.team import seed_team
from app.routing import backfill
from app.catalog import CHANNELS, NAME, PROJECT
from app.database import engine
from app.lead_csv import import_rows
from app.models import Unit
from app.models import Campaign, Channel, Project, Source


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


if __name__ == "__main__":
    with Session(engine) as db:
        with db.begin():
            catalogue(db)
        if "--backfill" in sys.argv:
            with db.begin():
                print(backfill(db))
        if "--leads" in sys.argv:
            print(import_rows(db, sys.stdin.buffer.read(), "seed-v1"))
