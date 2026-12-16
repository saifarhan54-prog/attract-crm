"""Seed the fictional team once, preserving subsequent administrator edits."""

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from app.catalog import PROJECT
from app.models import Member, Policy, Pool, User

STAFF = [
    ("Rajiv Khanna", "admin"),
    ("Nandita Sharma", "manager"),
    ("Vikram Malhotra", "rep"),
    ("Ishita Sen", "rep"),
    ("Aditya Bora", "rep"),
    ("Meera Kapoor", "rep"),
]


def seed_team(db):
    db.execute(insert(Policy).values(id=1, mode="round_robin").on_conflict_do_nothing())
    db.scalar(select(Policy).with_for_update())
    for name, role in STAFF:
        email = name.lower().replace(" ", ".") + ".staff@example.com"
        if not db.scalar(select(User.id).filter_by(email=email)):
            db.add(User(name=name, role=role, email=email))
    reps = db.scalars(select(User.id).filter_by(role="rep").order_by(User.id)).all()
    for project_id in (None, PROJECT):
        if not db.scalar(select(Pool.id).filter_by(project_id=project_id)):
            pool = Pool(project_id=project_id)
            db.add(pool)
            db.flush()
            db.add_all(Member(pool_id=pool.id, rep_id=rep) for rep in reps)
