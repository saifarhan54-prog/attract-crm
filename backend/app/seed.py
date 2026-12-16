"""Load catalogue and optionally pipe in the reproducible seed CSV."""

import sys

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.catalog import CHANNELS, NAME, PROJECT
from app.database import engine
from app.lead_csv import import_rows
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


if __name__ == "__main__":
    with Session(engine) as db:
        with db.begin():
            catalogue(db)
        if "--leads" in sys.argv:
            print(import_rows(db, sys.stdin.buffer.read(), "seed-v1"))
