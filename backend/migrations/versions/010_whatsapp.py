"""Optional text booking conversation and deduplicated event state."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "010_whatsapp"
down_revision = "009_broker"

def upgrade():
    op.create_table("whatsapp_threads",
        sa.Column("sender", sa.String(), primary_key=True),
        sa.Column("state", JSONB(), nullable=False))
    op.create_table("whatsapp_messages",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("reply", sa.String(), nullable=False),
        sa.Column("sent", sa.Boolean(), nullable=False))

def downgrade():
    op.drop_table("whatsapp_messages")
    op.drop_table("whatsapp_threads")
