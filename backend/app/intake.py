"""All intake paths use one transaction per submission."""

import re
from datetime import datetime, timezone
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator
from sqlalchemy import func, select, tuple_
from sqlalchemy.orm import Session

from app.webhooks import emit
from app.routing import rotate
from app.response import schedule
from app.models import Channel, Contact, Lead, Project, Submission


class Enquiry(BaseModel):
    model_config = ConfigDict(
        str_strip_whitespace=True, extra="forbid", str_max_length=160
    )
    name: str = Field(min_length=2)
    phone: str
    email: str = ""
    project_id: str
    campaign: str
    source: str
    sub_source: str
    budget: str = ""
    configuration: str = ""
    timeline: str = ""
    notes: str = Field(default="", max_length=2000)

    @field_validator("*")
    @classmethod
    def safe_text(cls, value):
        if "\0" in value:
            raise ValueError("Remove null characters")
        return value

    @field_validator("phone")
    @classmethod
    def normalize_phone(cls, value):
        value = re.sub(r"[\s()-]", "", value)
        match = re.fullmatch(r"(?:\+?91)?([6-9][0-9]{9})", value)
        if not match:
            raise ValueError(
                "Enter a 10-digit Indian mobile number, optionally prefixed by +91"
            )
        return "+91" + match[1]

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value):
        value = value.lower()
        if not value:
            return ""
        local, _, domain = value.partition("@")
        if (
            not re.fullmatch(r"[a-z0-9_%+'-]+(?:\.[a-z0-9_%+'-]+)*", local)
            or len(local) > 64
            or not re.fullmatch(
                r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}", domain
            )
        ):
            raise ValueError("Enter a valid email address")
        return value


def invalid(message):
    return {"result": "invalid", "message": message}


def outcome(submission):
    return {
        "result": submission.result,
        "id": submission.lead_id,
        "submission_id": submission.id,
    }


def intake(db: Session, payload: dict, origin: str, key: str | None = None):
    """Caller owns the transaction. Acquire all identity locks in a stable order."""
    try:
        data = Enquiry.model_validate(payload)
    except ValidationError as exc:
        return invalid(
            "; ".join(
                f"{e['loc'][0]}: {e['msg'].removeprefix('Value error, ')}"
                for e in exc.errors()[:6]
            )
        )

    channel = db.scalar(
        select(Channel.id).filter_by(
            campaign=data.campaign, source=data.source, sub_source=data.sub_source
        )
    )
    if not channel or not db.get(Project, data.project_id):
        return invalid("Unknown project or campaign / source / sub-source combination")

    key = origin + ":" + (key or uuid4().hex)
    fields = data.model_dump()
    identifiers = [("phone", data.phone)]
    if data.email:
        identifiers.append(("email", data.email))

    # Lock even absent identifiers. Unique constraints are the final safeguard.
    tokens = [kind + ":" + value for kind, value in identifiers] + ["request:" + key]
    for token in sorted(tokens):
        db.execute(select(func.pg_advisory_xact_lock(func.hashtextextended(token, 0))))

    previous = db.scalar(select(Submission).filter_by(request_key=key))
    if previous:
        if previous.fields != fields:
            return invalid("Request key was already used for different data")
        return outcome(previous)

    matches = dict(
        db.execute(
            select(Contact.kind, Contact.lead_id).where(
                tuple_(Contact.kind, Contact.value).in_(identifiers)
            )
        ).all()
    )
    owners = set(matches.values())
    lead = None
    if len(owners) > 1:
        result = "conflict"
    elif owners:
        lead = db.get(Lead, owners.pop(), with_for_update=True)
        result = "merged"
    else:
        result = "new"

    now = datetime.now(timezone.utc)
    if result == "new":
        lead = Lead(
            name=data.name,
            project_id=data.project_id,
            channel_id=channel,
            created=now,
            latest=now,
        )
        schedule(db, lead)
        db.add(lead)
        db.flush()
        emit(db, "lead.created", lead.id, now, lead)
        rotate(db, lead)
    if lead:
        lead.latest = now
        for kind, value in identifiers:
            if kind not in matches:
                db.add(Contact(lead_id=lead.id, kind=kind, value=value))

    record = Submission(
        lead_id=lead.id if lead else None,
        project_id=data.project_id,
        channel_id=channel,
        origin=origin,
        received=now,
        fields=fields,
        result=result,
        request_key=key,
        phone_match=matches.get("phone"),
        email_match=matches.get("email"),
    )
    db.add(record)
    db.flush()
    return outcome(record)
