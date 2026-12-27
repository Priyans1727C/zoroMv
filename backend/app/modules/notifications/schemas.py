"""Request/response models for notifications."""

import re
from datetime import datetime
from typing import Annotated, Literal, Self

from pydantic import AfterValidator, AwareDatetime, ConfigDict, StringConstraints, model_validator

from app.common.schemas import APIModel
from app.common.types import PyObjectId
from app.modules.notifications.models import NotificationKind

_SITE_PATH = re.compile(r"/([^/\\\s][^\\\s]*)?")


def _site_path(link: str) -> str:
    """A page of this site, so an announcement can't send people elsewhere."""
    if not _SITE_PATH.fullmatch(link):
        raise ValueError("must be a page on this site, like /find/movie/603")
    return link


SitePath = Annotated[
    str,
    StringConstraints(strip_whitespace=True, max_length=300),
    AfterValidator(_site_path),
]


class NotificationOut(APIModel):
    id: PyObjectId
    kind: NotificationKind
    title: str
    message: str
    link: str | None
    created_at: datetime


class NotificationsOut(APIModel):
    items: list[NotificationOut]  # newest first
    # Newer items are unread. Null for guests: their browser remembers it.
    read_at: datetime | None


class ReadIn(APIModel):
    model_config = ConfigDict(extra="forbid")

    # `created_at` of the newest one shown, so one that arrives meanwhile stays unread.
    up_to: AwareDatetime


class RecipientOut(APIModel):
    id: PyObjectId
    email: str
    username: str | None
    display_name: str | None


class SentNotificationOut(NotificationOut):
    """What admins see: also who it went to."""

    user_id: PyObjectId | None  # None: everyone
    recipient: RecipientOut | None = None  # None: everyone, or the account is gone


class NotificationUpdate(APIModel):
    model_config = ConfigDict(extra="forbid")

    kind: Literal[NotificationKind.NEWS, NotificationKind.RELEASE, NotificationKind.MESSAGE] = (
        NotificationKind.NEWS
    )
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
    message: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] = ""
    link: SitePath | None = None


class NotificationCreate(NotificationUpdate):
    user_id: PyObjectId | None = None  # who gets a "message"; the other kinds go to everyone

    @model_validator(mode="after")
    def _messages_have_a_recipient(self) -> Self:
        if (self.kind is NotificationKind.MESSAGE) != (self.user_id is not None):
            raise ValueError("a message needs a user_id, and only a message can have one")
        return self
