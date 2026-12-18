"""Add fictional WhatsApp demo availability to the core CRM database when needed."""
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.catalog import PROJECT
from app.database import engine
from app.models import Slot
from app.response import utcnow
from app.visits import IST, create_slot, occupied

if __name__ == "__main__":
    with Session(engine) as db, db.begin():
        if db.scalar(text("SELECT current_database()")) != "attract":
            raise RuntimeError("WhatsApp availability setup only runs in the core attract database")
        now = utcnow()
        available = db.scalar(select(Slot.id).where(
            Slot.project_id == PROJECT, Slot.enabled, Slot.starts > now,
            occupied(Slot.id).scalar_subquery() < Slot.capacity,
        ).limit(1))
        if not available:
            project_slots = 0
            for day in range(1, 31):
                local_day = (now.astimezone(IST) + timedelta(days=day)).date()
                for hour in (9, 12, 15, 18):
                    start = datetime.combine(local_day, time(hour, 0), IST)
                    end = start + timedelta(hours=1)
                    overlaps = db.scalar(select(Slot.id).where(
                        Slot.project_id == PROJECT, Slot.starts < end, Slot.ends > start,
                    ).limit(1))
                    if overlaps:
                        continue
                    create_slot(db, PROJECT, start, end, 3)
                    project_slots += 1
                    if project_slots == 3:
                        break
                if project_slots == 3:
                    break
            if not project_slots:
                raise RuntimeError("Could not create non-overlapping demo availability")
