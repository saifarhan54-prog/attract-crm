from argparse import ArgumentTypeError
from datetime import timedelta
from types import SimpleNamespace

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import database
from app.models import Assignment, Lead, Slot, Submission, Transition, Unit, Visit, VisitEvent
from app.simulation import IST, _reference_time, generate, main
from test_simulation import store, store as second_store


def test_simulation_cli_refuses_non_simulation_database(monkeypatch, capsys):
    monkeypatch.setattr("sys.argv", ["simulation"])
    # This fake engine cannot even connect: the CLI must stop at the name check.
    monkeypatch.setattr(database, "engine", SimpleNamespace(url=SimpleNamespace(database="attract_verify")))
    with pytest.raises(SystemExit, match="2"):
        main()
    assert "requires the isolated attract_simulation database" in capsys.readouterr().err


@pytest.mark.parametrize("hour", ["03:23", "17:30", "00:01", "12:00", "23:59"])
def test_full_simulation_clock(store, hour):
    reference = _reference_time(f"2026-12-18T{hour}:00+05:30")
    with Session(store) as db:
        summary = generate(db, seed=20261218, total=520, now=reference)
        assert summary["buyers"] == 520
        assert summary["submissions"] == 625
        assert summary["merged_duplicate_submissions"] == 100
        assert summary["unresolved_identity_conflicts"] == 5
        assert summary["cross_source_duplicate_submissions"] == 89
        assert summary["visits_by_state"] == {
            "completed": 96, "no_show": 16, "cancelled": 22, "confirmed": 75,
        }
        assert db.scalar(select(func.count()).select_from(Assignment)) == 520 + summary["reassignment_events"]
        histories = db.execute(
            select(Lead.id, Lead.created, Lead.latest, func.min(Submission.received), func.max(Submission.received))
            .join(Submission, Submission.lead_id == Lead.id).group_by(Lead.id)
        ).all()
        assert len(histories) == 520
        assert all(created == first <= last == latest <= reference for _, created, latest, first, last in histories)
        assert sum(latest > created for _, created, latest, _, _ in histories) == 97
        repeats = list(db.scalars(select(Submission.received).where(Submission.result == "merged")))
        assert len({stamp.astimezone(IST).date() for stamp in repeats}) >= 10
        assert db.scalar(select(func.max(Submission.received))) <= reference

        qualified = dict(db.execute(
            select(Transition.lead_id, func.min(Transition.at))
            .where(Transition.stage == "qualified").group_by(Transition.lead_id)
        ).all())
        booked = dict(db.execute(select(Unit.lead_id, Unit.allocated_at).where(Unit.lead_id.is_not(None))).all())
        assert len(booked) == 6
        visits = db.execute(select(Visit, Slot).join(Slot).order_by(Slot.starts)).all()
        assert len(visits) == 209
        assert all(left.ends <= right.starts for (_, left), (_, right) in zip(visits, visits[1:]))
        results = dict(db.execute(
            select(VisitEvent.visit_id, VisitEvent.at).where(VisitEvent.action.in_(("completed", "no_show")))
        ).all())
        for visit, slot in visits:
            assert slot.capacity == 1 and slot.ends - slot.starts == timedelta(minutes=45)
            assert qualified[visit.lead_id] < visit.reserved < slot.starts
            if visit.state in ("completed", "no_show"):
                assert slot.ends <= results[visit.id] < reference
                if visit.lead_id in booked:
                    assert results[visit.id] < booked[visit.lead_id] <= reference
            elif visit.state == "confirmed":
                assert visit.reserved < reference < slot.starts


def test_reference_time_requires_an_explicit_offset():
    assert _reference_time("2026-12-18T17:30:00+05:30") == _reference_time("2026-12-18T12:00:00Z")
    for bad in ("2026-12-18", "2026-12-18T03:23", "2026-02-30T12:00Z", "now"):
        with pytest.raises(ArgumentTypeError):
            _reference_time(bad)


def test_historical_replay_is_independent_of_wall_clock(store, second_store):
    reference = _reference_time("2025-03-02T17:30:00+05:30")

    def replay(engine):
        with Session(engine) as db:
            generate(db, seed=77, total=40, now=reference)
            repeated = generate(db, seed=77, total=40, now=reference.astimezone(IST))
            assert repeated["submissions"] == 145
            with pytest.raises(ValueError, match="seeding refused"):
                generate(db, seed=77, total=40, now=reference + timedelta(minutes=1))
            return (
                db.execute(select(Lead.created, Lead.latest).order_by(Lead.id)).all(),
                db.execute(select(Submission.lead_id, Submission.received).order_by(Submission.id)).all(),
                db.execute(select(Visit.lead_id, Visit.reserved, Slot.starts).join(Slot).order_by(Visit.id)).all(),
            )

    assert store is not second_store
    assert replay(store) == replay(second_store)
