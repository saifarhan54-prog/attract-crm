"""Create only fictional demo availability in the independently named bonus stack."""
from datetime import timedelta

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.catalog import PROJECT
from app.database import engine
from app.models import Slot
from app.response import utcnow
from app.visits import create_slot

if __name__ == "__main__":
    with Session(engine) as db, db.begin():
        if db.scalar(text("SELECT current_database()")) != "attract_whatsapp_demo":
            raise RuntimeError("Wrong demo database")
        if not db.scalar(select(Slot.id).where(Slot.project_id == PROJECT).limit(1)):
            for day in (1, 2, 3):
                start = (utcnow() + timedelta(days=day)).replace(second=0, microsecond=0)
                create_slot(db, PROJECT, start, start + timedelta(hours=1), 3)
