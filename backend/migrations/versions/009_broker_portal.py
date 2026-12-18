"""Optional Broker workspace and a durable referral attribution history."""
import sqlalchemy as sa
from alembic import op

revision = "009_broker"
down_revision = "5a13b0e7c412"


def upgrade():
    op.drop_constraint("users_role_check", "users", type_="check")
    op.create_check_constraint("users_role_check", "users", "role in ('admin','manager','rep','broker')")
    op.create_table(
        "broker_referrals",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("lead_id", sa.Integer(), sa.ForeignKey("leads.id"), nullable=False, index=True),
        sa.Column("broker_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False, index=True),
        sa.Column("submitted_name", sa.String(), nullable=False),
        sa.Column("tagged_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("commission_inr", sa.Integer(), nullable=False),
        sa.CheckConstraint("expires_at > tagged_at AND commission_inr >= 0"),
    )


def downgrade():
    # Destructive broker history removal requires a deliberate migration; never erase accounts.
    op.execute("""DO $$ BEGIN IF EXISTS (SELECT 1 FROM users WHERE role = 'broker')
        THEN RAISE EXCEPTION 'Broker accounts exist; archive broker data before downgrading';
        END IF; END $$""")
    op.drop_table("broker_referrals")
    op.drop_constraint("users_role_check", "users", type_="check")
    op.create_check_constraint("users_role_check", "users", "role in ('admin','manager','rep')")
