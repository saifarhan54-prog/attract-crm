"""Provision only the six fictional accounts from private local input."""

import json
import sys
from sqlalchemy import select, delete
from sqlalchemy.orm import Session
from app.auth import verifier
from app.database import engine
from app.models import User, Credential, LoginSession
from app.team import STAFF


def provision(db, values):
    for name, role in STAFF:
        email = name.lower().replace(" ", ".") + ".staff@example.com"
        user = db.scalars(
            select(User).filter_by(email=email, role=role).with_for_update()
        ).one()
        secret = values[email]
        if len(secret) < 20:
            raise ValueError("Generate new local credentials")
        cred = db.get(Credential, user.id)
        if cred and verifier(secret, cred.verifier.split(":")[0]) == cred.verifier:
            continue
        db.merge(
            Credential(
                user_id=user.id,
                verifier=verifier(secret),
                failures=0,
                blocked_until=None,
            )
        )
        db.execute(delete(LoginSession).where(LoginSession.user_id == user.id))


if __name__ == "__main__":
    with Session(engine) as db, db.begin():
        provision(db, json.load(sys.stdin))
