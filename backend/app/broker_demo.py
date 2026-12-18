"""Provision only the fictional broker accounts in the dedicated demo database."""
import json
import sys

from sqlalchemy import delete, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.auth import verifier
from app.broker import CHANNEL
from app.database import engine
from app.models import Channel, Credential, LoginSession, User

BROKERS = {
    "ishaan.deka.broker@example.com": "Ishaan Deka",
    "meera.borah.broker@example.com": "Meera Borah",
}


def provision(db, values):
    if set(values) != set(BROKERS) or any(
        not isinstance(secret, str) or not 24 <= len(secret) <= 256 for secret in values.values()
    ):
        raise ValueError("Provide generated private credentials for both demo brokers")
    db.execute(insert(Channel).values(**CHANNEL).on_conflict_do_nothing())
    for email, name in BROKERS.items():
        db.execute(
            insert(User).values(name=name, email=email, role="broker", active=True)
            .on_conflict_do_nothing(index_elements=[User.email])
        )
        user = db.scalar(select(User).filter_by(email=email, role="broker").with_for_update())
        if not user:
            raise ValueError("A staff account is already using the broker email")
        credential = db.get(Credential, user.id)
        secret = values[email]
        if credential and verifier(secret, credential.verifier.split(":")[0]) == credential.verifier:
            continue
        db.merge(Credential(user_id=user.id, verifier=verifier(secret), failures=0, blocked_until=None))
        db.execute(delete(LoginSession).where(LoginSession.user_id == user.id))


if __name__ == "__main__":
    with Session(engine) as db, db.begin():
        if db.scalar(text("SELECT current_database()")) not in {"attract", "attract_simulation"}:
            raise RuntimeError("Broker provisioning requires the local CRM or simulation database")
        provision(db, json.load(sys.stdin))
