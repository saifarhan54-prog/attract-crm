"""Staff credentials, revocable sessions and task attribution."""

from alembic import op
import sqlalchemy as sa

revision = "007"
down_revision = "006"


def upgrade():
    op.create_table(
        "credentials",
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), primary_key=True),
        sa.Column("verifier", sa.String(), nullable=False),
        sa.Column("failures", sa.Integer(), nullable=False),
        sa.Column("blocked_until", sa.DateTime(timezone=True)),
    )
    op.create_table(
        "login_sessions",
        sa.Column("digest", sa.String(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.id"),
            nullable=False,
            index=True,
        ),
        sa.Column("expires", sa.DateTime(timezone=True), nullable=False, index=True),
    )
    op.add_column(
        "task_events", sa.Column("actor_id", sa.Integer(), sa.ForeignKey("users.id"))
    )


def downgrade():
    op.drop_column("task_events", "actor_id")
    op.drop_table("login_sessions")
    op.drop_table("credentials")
