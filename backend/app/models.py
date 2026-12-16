from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class Project(Base):
    __tablename__ = "projects"
    id: Mapped[str] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(unique=True)


class Campaign(Base):
    __tablename__ = "campaigns"
    name: Mapped[str] = mapped_column(primary_key=True)


class Source(Base):
    __tablename__ = "sources"
    name: Mapped[str] = mapped_column(primary_key=True)


class Channel(Base):
    __tablename__ = "channels"
    __table_args__ = (UniqueConstraint("campaign", "source", "sub_source"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    campaign: Mapped[str] = mapped_column(ForeignKey("campaigns.name"))
    source: Mapped[str] = mapped_column(ForeignKey("sources.name"), index=True)
    sub_source: Mapped[str]


class Lead(Base):
    __tablename__ = "leads"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id"), index=True)
    channel_id: Mapped[int] = mapped_column(ForeignKey("channels.id"), index=True)
    stage: Mapped[str] = mapped_column(default="new")
    created: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    latest: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


class Contact(Base):
    __tablename__ = "contacts"
    __table_args__ = (
        CheckConstraint("kind in ('phone','email')"),
        UniqueConstraint("kind", "value"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    lead_id: Mapped[int] = mapped_column(ForeignKey("leads.id"), index=True)
    kind: Mapped[str]
    value: Mapped[str]


class Submission(Base):
    """Immutable enquiry details double as the intake activity log."""

    __tablename__ = "submissions"
    __table_args__ = (
        CheckConstraint("result in ('new','merged','conflict')"),
        CheckConstraint("(lead_id IS NULL) = (result = 'conflict')"),
        Index("submission_history", "lead_id", "id"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    lead_id: Mapped[int | None] = mapped_column(ForeignKey("leads.id"))
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id"))
    channel_id: Mapped[int] = mapped_column(ForeignKey("channels.id"))
    request_key: Mapped[str] = mapped_column(unique=True)
    origin: Mapped[str]
    result: Mapped[str]
    fields: Mapped[dict] = mapped_column(JSONB)
    received: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    phone_match: Mapped[int | None] = mapped_column(ForeignKey("leads.id"))
    email_match: Mapped[int | None] = mapped_column(ForeignKey("leads.id"))
    review_note: Mapped[str | None]
    reviewed: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
