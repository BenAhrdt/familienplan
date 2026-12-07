"""Add deferred calendar event notifications."""

from alembic import op
import sqlalchemy as sa


revision = "0039"
down_revision = "0038"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("notifications", sa.Column("action_url", sa.String(length=1000), nullable=True))
    op.create_table(
        "calendar_event_notification_drafts",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("event_id", sa.Integer(), nullable=False),
        sa.Column("requested_by_id", sa.Integer(), nullable=False),
        sa.Column("recipient_user_id", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="DRAFT"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["event_id"], ["calendar_events.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["requested_by_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["recipient_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_calendar_event_notification_drafts_event_id", "calendar_event_notification_drafts", ["event_id"])
    op.create_index("ix_calendar_event_notification_drafts_requested_by_id", "calendar_event_notification_drafts", ["requested_by_id"])
    op.create_index("ix_calendar_event_notification_drafts_recipient_user_id", "calendar_event_notification_drafts", ["recipient_user_id"])
    op.create_index("ix_calendar_event_notification_drafts_status", "calendar_event_notification_drafts", ["status"])


def downgrade() -> None:
    op.drop_index("ix_calendar_event_notification_drafts_status", table_name="calendar_event_notification_drafts")
    op.drop_index("ix_calendar_event_notification_drafts_recipient_user_id", table_name="calendar_event_notification_drafts")
    op.drop_index("ix_calendar_event_notification_drafts_requested_by_id", table_name="calendar_event_notification_drafts")
    op.drop_index("ix_calendar_event_notification_drafts_event_id", table_name="calendar_event_notification_drafts")
    op.drop_table("calendar_event_notification_drafts")
    op.drop_column("notifications", "action_url")
