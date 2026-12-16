"""Pulse interaction and resolution audit history"""
from alembic import op
import sqlalchemy as sa

revision = "a947313e2a06"
down_revision = "c34cafaaaa37"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "interactions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("lead_id", sa.Integer(), sa.ForeignKey("leads.id"), nullable=False),
        sa.Column("kind", sa.String(), nullable=False),
        sa.Column("note", sa.String(), nullable=False),
        sa.Column("actor_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_interactions_lead_id", "interactions", ["lead_id"])
    op.create_table(
        "objection_events",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("objection_id", sa.Integer(), sa.ForeignKey("objections.id"), nullable=False),
        sa.Column("action", sa.String(), nullable=False),
        sa.Column("note", sa.String(), nullable=False),
        sa.Column("actor_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_objection_events_objection_id", "objection_events", ["objection_id"])
    op.create_table(
        "pulse_resolution_events",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("key", sa.String(), sa.ForeignKey("pulse_resolutions.key"), nullable=False),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("note", sa.String(), nullable=False),
        sa.Column("actor_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_pulse_resolution_events_key", "pulse_resolution_events", ["key"])


def downgrade():
    op.drop_index("ix_pulse_resolution_events_key", table_name="pulse_resolution_events")
    op.drop_table("pulse_resolution_events")
    op.drop_index("ix_objection_events_objection_id", table_name="objection_events")
    op.drop_table("objection_events")
    op.drop_index("ix_interactions_lead_id", table_name="interactions")
    op.drop_table("interactions")
