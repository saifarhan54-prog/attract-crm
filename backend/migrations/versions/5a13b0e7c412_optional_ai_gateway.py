"""Add opt-in Attract Pulse AI controls, scoped cache and usage records."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "5a13b0e7c412"
down_revision = "a947313e2a06"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "ai_policy",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("provider", sa.String(), nullable=False, server_default="ollama"),
        sa.Column("base_url", sa.String(), nullable=False, server_default="http://host.docker.internal:11434"),
        sa.Column("model", sa.String(), nullable=False, server_default="qwen3:1.7b"),
        sa.Column("capabilities", postgresql.JSONB(), nullable=False,
                  server_default=sa.text("jsonb_build_object('trace', false, 'guard', false, 'recover', false, 'insight', false, 'audit', false, 'ask', false)")),
        sa.Column("daily_request_limit", sa.Integer(), nullable=False, server_default="100"),
        sa.Column("monthly_cost_limit_inr", sa.Numeric(12, 2), nullable=True),
        sa.Column("changed_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("changed_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.CheckConstraint("id = 1 and daily_request_limit > 0", name="ai_policy_singleton_and_limit"),
    )
    op.create_table(
        "ai_preferences",
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), primary_key=True),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("changed_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_table(
        "ai_usage",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("capability", sa.String(), nullable=False),
        sa.Column("provider", sa.String(), nullable=False),
        sa.Column("model", sa.String(), nullable=False),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("cached", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("latency_ms", sa.Integer(), nullable=False),
        sa.Column("prompt_tokens", sa.Integer(), nullable=True),
        sa.Column("completion_tokens", sa.Integer(), nullable=True),
        sa.Column("estimated_cost_inr", sa.Numeric(12, 4), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_ai_usage_user_id", "ai_usage", ["user_id"])
    op.create_index("ai_usage_created", "ai_usage", ["created_at"])
    op.create_table(
        "ai_cache",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("capability", sa.String(), nullable=False),
        sa.Column("context_hash", sa.String(64), nullable=False),
        sa.Column("result", postgresql.JSONB(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("user_id", "capability", "context_hash", name="uq_ai_cache_scope_version"),
    )
    op.create_index("ix_ai_cache_user_id", "ai_cache", ["user_id"])
    op.create_index("ix_ai_cache_expires_at", "ai_cache", ["expires_at"])


def downgrade():
    op.drop_index("ix_ai_cache_expires_at", table_name="ai_cache")
    op.drop_index("ix_ai_cache_user_id", table_name="ai_cache")
    op.drop_table("ai_cache")
    op.drop_index("ai_usage_created", table_name="ai_usage")
    op.drop_index("ix_ai_usage_user_id", table_name="ai_usage")
    op.drop_table("ai_usage")
    op.drop_table("ai_preferences")
    op.drop_table("ai_policy")
