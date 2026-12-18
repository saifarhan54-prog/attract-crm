from uuid import uuid4

import pytest
from sqlalchemy import create_engine, func, select
from sqlalchemy.schema import CreateSchema, DropSchema
from sqlalchemy.orm import Session

from app.database import Base, engine
from app.models import Interaction, Lead, Spend, Submission, Unit, Visit
from app.seed import catalogue
from app.simulation import generate, stage_counts


@pytest.fixture()
def store():
    schema = "simulation_test_" + uuid4().hex
    with engine.begin() as conn:
        conn.execute(CreateSchema(schema))
    isolated = create_engine(engine.url, connect_args={"options": f"-csearch_path={schema}"})
    try:
        Base.metadata.create_all(isolated)
        with Session(isolated) as db, db.begin():
            catalogue(db)
        yield isolated
    finally:
        isolated.dispose()
        with engine.begin() as conn:
            conn.execute(DropSchema(schema, cascade=True))


def test_simulation_generates_reproducible_fictional_records(store):
    with Session(store) as db:
        result = generate(db, seed=77, total=40)
        assert db.scalar(select(func.count()).select_from(Unit)) == 216
        notes = db.scalars(select(Interaction.note).where(Interaction.kind == "Design consultation")).all()
        assert len(set(notes)) >= 8
        assert all("lakh" in note and "months" in note for note in notes)
        assert result["fictional"] is True
        assert result["buyers"] == 40
        assert result["submissions"] == 145
        assert result["returning_submissions"] == 100
        assert result["merged_duplicate_submissions"] == 100
        assert result["cross_source_duplicate_submissions"] == 89
        assert result["same_source_duplicate_submissions"] == 11
        assert result["conflicting_identity_submissions"] == 5
        assert result["unresolved_identity_conflicts"] == 5
        assert result["buyers_with_three_or_more_sources"] >= 1
        assert result["current_stages"] == stage_counts(40)
        assert sum(result["buyers_by_first_source"].values()) == 40
        assert sum(result["enquiries_by_submission_source"].values()) == 145
        assert result["spend_days"] == 150
        assert result["unique_unit_allocations"] == result["current_stages"]["booked"]
        assert result["response_deadline_notifications"] <= result["late_first_responses"]
        assert isinstance(result["funnel_reached"]["new"], int)

        snapshot = (
            db.scalar(select(func.count()).select_from(Lead)),
            db.scalar(select(func.count()).select_from(Submission)),
            db.scalar(select(func.count()).select_from(Spend)),
            db.scalar(select(func.count()).select_from(Visit)),
            db.scalar(select(func.count()).select_from(Unit).where(Unit.lead_id.is_not(None))),
        )
        repeated = generate(db, seed=77, total=40)
        assert repeated["buyers"] == 40
        assert repeated["submissions"] == 145
        assert snapshot == (
            db.scalar(select(func.count()).select_from(Lead)),
            db.scalar(select(func.count()).select_from(Submission)),
            db.scalar(select(func.count()).select_from(Spend)),
            db.scalar(select(func.count()).select_from(Visit)),
            db.scalar(select(func.count()).select_from(Unit).where(Unit.lead_id.is_not(None))),
        )


def test_simulation_refuses_to_seed_non_simulation_buyer_records(store):
    with Session(store) as db:
        generate(db, seed=78, total=20)
    with Session(store) as db:
        try:
            generate(db, seed=79, total=20)
        except ValueError as error:
            assert "already contains unrelated or partial buyer records" in str(error)
        else:
            raise AssertionError("simulation should refuse unrelated persisted buyers")
