from datetime import datetime, timedelta, timezone

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from starlette.requests import Request

from app.api.v1.router import (
    prepare_calendar_event_notification_drafts,
    require_event_view,
    send_calendar_event_notification_batch,
)
from app.core.database import Base
from app.models.entities import (
    ApplicationSetting,
    CalendarEvent,
    CalendarEventNotificationDraft,
    Notification,
    OutboxMessage,
    Role,
    User,
)
from app.schemas.core import CalendarEventNotificationBatch


def request() -> Request:
    return Request({
        "type": "http",
        "method": "POST",
        "path": "/api/v1/calendar",
        "headers": [],
        "client": ("test", 1),
    })


def test_calendar_event_notification_can_be_prepared_and_sent():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    start = datetime(2027, 1, 5, 14, tzinfo=timezone.utc)
    with Session(engine, expire_on_commit=False) as db:
        admin = User(
            username="admin",
            display_name="Ben",
            email="admin@example.test",
            password_hash="test",
            role=Role.ADMIN,
            allowed_event_types=["GENERAL"],
        )
        friederike = User(
            username="friederike",
            display_name="Friederike",
            email="friederike@example.test",
            password_hash="test",
            role=Role.EDITOR,
            allowed_event_types=[],
        )
        db.add_all([
            admin,
            friederike,
            ApplicationSetting(key="mail", value={"enabled": True, "host": "smtp.example.test", "app_url": "https://familienplan.example.test"}),
        ])
        db.flush()
        event = CalendarEvent(
            title="Dr. Storch",
            starts_at=start,
            ends_at=start + timedelta(hours=2),
            event_type="GENERAL",
            category="FAMILY",
            created_by_id=admin.id,
            participant_user_ids=[friederike.id],
        )
        db.add(event)
        db.flush()

        prepare_calendar_event_notification_drafts(db, event, [friederike.id], request(), admin)
        db.commit()

        draft = db.scalar(select(CalendarEventNotificationDraft))
        assert draft is not None
        assert draft.status == "DRAFT"
        assert not db.scalars(select(Notification)).first()

        require_event_view(db, friederike, event.id)
        result = send_calendar_event_notification_batch(
            CalendarEventNotificationBatch(notification_ids=[draft.id]),
            request(),
            db,
            admin,
        )
        assert result == {"sent": 1}

        notification = db.scalar(select(Notification).where(Notification.user_id == friederike.id))
        assert notification is not None
        assert notification.kind == "CALENDAR_EVENT_PARTICIPANT"
        assert "focus_event=" in (notification.action_url or "")
        emails = list(db.scalars(select(OutboxMessage).where(OutboxMessage.channel == "email")))
        assert len(emails) == 2
        copy_mail = next(mail for mail in emails if mail.recipient_key == admin.email)
        assert copy_mail.event_type == "notification.resend"
        assert copy_mail.payload["subject"] == "Kopie: Termin-Information: Dr. Storch"
        assert "Kopie ohne aktive Entscheidungslinks" in copy_mail.payload["body"]
