"""MongoDB document shape for the notifications collection.

Three sorts share it: announcements (`user_id` None, everyone sees them, guests too),
messages from an admin to one user, and replies to a user's comment. A reply only stores
which comment it is about; the text is read when listing, so an edited, deleted or hidden
comment is never shown from an old copy.

What someone has read is one time on their account (`notifications_read_at`), not a flag
on every notification.
"""

from datetime import datetime, timedelta
from enum import StrEnum

from pydantic import BaseModel, ConfigDict, Field

from app.common.types import PyObjectId

# A TTL index deletes older ones.
KEEP_FOR = timedelta(days=90)
# How many the bell shows.
LIST_LIMIT = 30


class NotificationKind(StrEnum):
    NEWS = "news"
    RELEASE = "release"
    MESSAGE = "message"  # from an admin to one user
    REPLY = "reply"


class Notification(BaseModel):
    """A stored notifications document."""

    model_config = ConfigDict(populate_by_name=True)

    id: PyObjectId = Field(alias="_id")
    kind: NotificationKind
    created_at: datetime
    user_id: PyObjectId | None = None
    comment_id: PyObjectId | None = None  # replies only
    # Announcements and messages
    title: str = ""
    message: str = ""
    link: str | None = None
