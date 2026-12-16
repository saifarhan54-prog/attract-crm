"""Daily source expenditure."""

from alembic import op
import sqlalchemy as sa

revision = "006"
down_revision = "005"


def upgrade():
    op.create_table(
        "spend",
        sa.Column(
            "source", sa.String(), sa.ForeignKey("sources.name"), primary_key=True
        ),
        sa.Column("day", sa.Date(), primary_key=True),
        sa.Column("amount", sa.Numeric(14, 2), nullable=False),
        sa.CheckConstraint("amount >= 0"),
    )


def downgrade():
    op.drop_table("spend")
