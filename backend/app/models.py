from datetime import datetime, date
from decimal import Decimal
from sqlalchemy import Numeric

from sqlalchemy import (
    CheckConstraint,
    text,
    DateTime,
    ForeignKey,
    Index,
    UniqueConstraint,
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


class Spend(Base):
    __tablename__ = "spend"
    __table_args__ = (CheckConstraint("amount >= 0"),)
    source: Mapped[str] = mapped_column(ForeignKey("sources.name"), primary_key=True)
    day: Mapped[date] = mapped_column(primary_key=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2))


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
    stage_version: Mapped[int] = mapped_column(server_default="0")
    created: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    latest: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    owner_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), index=True)
    version: Mapped[int] = mapped_column(server_default="0")

    alert_due: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), index=True
    )
    replace_due: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), index=True
    )
    alerted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    escalation: Mapped[str | None]
    first_contact: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    response_seconds: Mapped[float | None]
    contact_channel: Mapped[str | None]
    contact_note: Mapped[str | None]
    contact_rep_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))


class Transition(Base):
    __tablename__ = "transitions"
    __table_args__ = (
        UniqueConstraint("lead_id", "version"),
        CheckConstraint("previous <> stage AND length(trim(reason)) >= 5"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    lead_id: Mapped[int] = mapped_column(ForeignKey("leads.id"))
    version: Mapped[int]
    previous: Mapped[str]
    stage: Mapped[str]
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    reason: Mapped[str]
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class Task(Base):
    __tablename__ = "tasks"
    __table_args__ = (
        CheckConstraint("state in ('pending','completed','cancelled')"),
        CheckConstraint("(state='pending') = (closed_at IS NULL)"),
        Index("tasks_state_due", "state", "due"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    lead_id: Mapped[int] = mapped_column(ForeignKey("leads.id"), index=True)
    title: Mapped[str]
    description: Mapped[str]
    due: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    state: Mapped[str]
    version: Mapped[int]
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    closed_owner_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))


class TaskEvent(Base):
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    __tablename__ = "task_events"
    __table_args__ = (UniqueConstraint("task_id", "version"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("tasks.id"))
    version: Mapped[int]
    action: Mapped[str]
    due: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id"))


class Slot(Base):
    __tablename__ = "slots"
    __table_args__ = (
        UniqueConstraint("project_id", "starts"),
        CheckConstraint("ends > starts AND capacity > 0"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id"))
    starts: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ends: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    capacity: Mapped[int] = mapped_column(default=1)
    enabled: Mapped[bool] = mapped_column(default=True)


class Visit(Base):
    __tablename__ = "visits"
    __table_args__ = (
        Index(
            "one_active_visit",
            "lead_id",
            unique=True,
            postgresql_where=text("state = 'confirmed'"),
        ),
        CheckConstraint("state in ('confirmed','completed','no_show','cancelled')"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    slot_id: Mapped[int] = mapped_column(ForeignKey("slots.id"), index=True)
    lead_id: Mapped[int] = mapped_column(ForeignKey("leads.id"), index=True)
    rep_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    prior_id: Mapped[int | None] = mapped_column(ForeignKey("visits.id"), unique=True)
    reserved: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    notes: Mapped[str]
    state: Mapped[str]
    reminder_due: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    reminder_state: Mapped[str]


class VisitEvent(Base):
    __tablename__ = "visit_events"
    __table_args__ = (UniqueConstraint("visit_id", "action"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    visit_id: Mapped[int] = mapped_column(ForeignKey("visits.id"))
    action: Mapped[str]
    reason: Mapped[str]
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class Unit(Base):
    __tablename__ = "units"
    __table_args__ = (
        UniqueConstraint("project_id", "code"),
        CheckConstraint("code ~ '^T[1-9][0-9]*-[0-9]{4}$'"),
        CheckConstraint("(lead_id IS NULL) = (allocated_at IS NULL)"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id"))
    code: Mapped[str]
    tower: Mapped[str]
    configuration: Mapped[str]
    lead_id: Mapped[int | None] = mapped_column(ForeignKey("leads.id"), unique=True)
    allocated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Notice(Base):
    __tablename__ = "notices"
    __table_args__ = (UniqueConstraint("lead_id", "manager_id", "kind"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    lead_id: Mapped[int] = mapped_column(ForeignKey("leads.id"))
    manager_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    rep_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    kind: Mapped[str]
    reason: Mapped[str]
    elapsed: Mapped[int]
    sent: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    seen: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class User(Base):
    __tablename__ = "users"
    __table_args__ = (CheckConstraint("role in ('admin','manager','rep','broker')"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
    email: Mapped[str] = mapped_column(unique=True)
    role: Mapped[str]
    active: Mapped[bool] = mapped_column(default=True)


class Policy(Base):
    __tablename__ = "routing_policy"
    __table_args__ = (
        CheckConstraint("id=1 and mode in ('round_robin','project')"),
        CheckConstraint(
            "0 < alert_seconds AND alert_seconds < replace_seconds", name="timer_order"
        ),
    )
    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    reminder_seconds: Mapped[int] = mapped_column(server_default="900")
    alert_seconds: Mapped[int] = mapped_column(server_default="300")
    replace_seconds: Mapped[int] = mapped_column(server_default="600")
    mode: Mapped[str]
    version: Mapped[int] = mapped_column(default=1)


class Pool(Base):
    __tablename__ = "pools"
    __table_args__ = (
        UniqueConstraint("project_id", postgresql_nulls_not_distinct=True),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[str | None] = mapped_column(ForeignKey("projects.id"))
    cursor: Mapped[int | None] = mapped_column(ForeignKey("users.id"))


class Member(Base):
    __tablename__ = "members"
    pool_id: Mapped[int] = mapped_column(ForeignKey("pools.id"), primary_key=True)
    rep_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)


class Assignment(Base):
    __tablename__ = "assignments"
    __table_args__ = (
        CheckConstraint("method in ('initial','backfill','manual','automatic')"),
        CheckConstraint("previous_id IS DISTINCT FROM rep_id"),
        CheckConstraint("length(trim(reason)) >= 5"),
        CheckConstraint("(method='manual') = (actor_id IS NOT NULL)"),
        UniqueConstraint("lead_id", "version"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    lead_id: Mapped[int] = mapped_column(ForeignKey("leads.id"))
    version: Mapped[int]
    previous_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    rep_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    method: Mapped[str]
    mode: Mapped[str]
    reason: Mapped[str]
    assigned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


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


class Credential(Base):
    __tablename__ = "credentials"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    verifier: Mapped[str]
    failures: Mapped[int] = mapped_column(default=0)
    blocked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class LoginSession(Base):
    __tablename__ = "login_sessions"
    digest: Mapped[str] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    expires: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


class PartnerKey(Base):
    __tablename__ = "partner_keys"
    id: Mapped[int] = mapped_column(primary_key=True)
    label: Mapped[str]
    digest: Mapped[str] = mapped_column(unique=True)
    scopes: Mapped[list] = mapped_column(JSONB)
    issuer: Mapped[int] = mapped_column(ForeignKey("users.id"))
    revoked: Mapped[bool] = mapped_column(default=False)


class Hook(Base):
    __tablename__ = "hooks"
    id: Mapped[int] = mapped_column(primary_key=True)
    url: Mapped[str] = mapped_column(unique=True)
    events: Mapped[list] = mapped_column(JSONB)
    enabled: Mapped[bool]


class Outbox(Base):
    __tablename__ = "outbox"
    id: Mapped[int] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(unique=True)
    kind: Mapped[str]
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    data: Mapped[dict] = mapped_column(JSONB)


class Delivery(Base):
    __tablename__ = "deliveries"
    __table_args__ = (UniqueConstraint("event_id", "hook_id"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    event_id: Mapped[int] = mapped_column(ForeignKey("outbox.id"))
    hook_id: Mapped[int] = mapped_column(ForeignKey("hooks.id"))
    state: Mapped[str] = mapped_column(default="pending")
    due: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    attempts: Mapped[list] = mapped_column(JSONB, default=list)


class Objection(Base):
    __tablename__ = "objections"
    id: Mapped[int] = mapped_column(primary_key=True)
    lead_id: Mapped[int] = mapped_column(ForeignKey("leads.id"), index=True)
    category: Mapped[str]
    note: Mapped[str]
    status: Mapped[str] = mapped_column(default="open")
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    resolved_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    resolution: Mapped[str | None]


class ObjectionEvent(Base):
    __tablename__ = "objection_events"
    id: Mapped[int] = mapped_column(primary_key=True)
    objection_id: Mapped[int] = mapped_column(ForeignKey("objections.id"), index=True)
    action: Mapped[str]
    note: Mapped[str]
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class Interaction(Base):
    __tablename__ = "interactions"
    id: Mapped[int] = mapped_column(primary_key=True)
    lead_id: Mapped[int] = mapped_column(ForeignKey("leads.id"), index=True)
    kind: Mapped[str]
    note: Mapped[str]
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class PulseResolutionEvent(Base):
    __tablename__ = "pulse_resolution_events"
    id: Mapped[int] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(ForeignKey("pulse_resolutions.key"), index=True)
    status: Mapped[str]
    note: Mapped[str]
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class PulsePolicy(Base):
    __tablename__ = "pulse_policy"
    id: Mapped[int] = mapped_column(primary_key=True)
    stalled_days: Mapped[int] = mapped_column(default=7)


class PulseResolution(Base):
    __tablename__ = "pulse_resolutions"
    key: Mapped[str] = mapped_column(primary_key=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    status: Mapped[str]
    note: Mapped[str]
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class AiPolicy(Base):
    __tablename__ = "ai_policy"
    __table_args__ = (CheckConstraint("id = 1 and daily_request_limit > 0", name="ai_policy_singleton_and_limit"),)
    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    enabled: Mapped[bool] = mapped_column(default=False)
    provider: Mapped[str] = mapped_column(default="ollama")
    base_url: Mapped[str] = mapped_column(default="http://host.docker.internal:11434")
    model: Mapped[str] = mapped_column(default="qwen3:1.7b")
    capabilities: Mapped[dict] = mapped_column(JSONB)
    daily_request_limit: Mapped[int] = mapped_column(default=100)
    monthly_cost_limit_inr: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    changed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    changed_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))


class AiPreference(Base):
    __tablename__ = "ai_preferences"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    enabled: Mapped[bool] = mapped_column(default=True)
    changed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class AiUsage(Base):
    __tablename__ = "ai_usage"
    __table_args__ = (Index("ai_usage_created", "created_at"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    capability: Mapped[str]
    provider: Mapped[str]
    model: Mapped[str]
    status: Mapped[str]
    cached: Mapped[bool] = mapped_column(default=False)
    latency_ms: Mapped[int]
    prompt_tokens: Mapped[int | None]
    completion_tokens: Mapped[int | None]
    estimated_cost_inr: Mapped[Decimal | None] = mapped_column(Numeric(12, 4))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class AiCache(Base):
    __tablename__ = "ai_cache"
    __table_args__ = (
        UniqueConstraint("user_id", "capability", "context_hash", name="uq_ai_cache_scope_version"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    capability: Mapped[str]
    context_hash: Mapped[str]
    result: Mapped[dict] = mapped_column(JSONB)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


class BrokerReferral(Base):
    __tablename__ = "broker_referrals"
    __table_args__ = (CheckConstraint("expires_at > tagged_at AND commission_inr >= 0"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    lead_id: Mapped[int] = mapped_column(ForeignKey("leads.id"), index=True)
    broker_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    submitted_name: Mapped[str]
    tagged_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    commission_inr: Mapped[int]


class WhatsAppThread(Base):
    __tablename__ = "whatsapp_threads"
    sender: Mapped[str] = mapped_column(primary_key=True)
    state: Mapped[dict] = mapped_column(JSONB)


class WhatsAppMessage(Base):
    __tablename__ = "whatsapp_messages"
    id: Mapped[str] = mapped_column(primary_key=True)
    reply: Mapped[str]
    sent: Mapped[bool]
