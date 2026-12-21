"""MongoDB document shapes for comments and comment_likes.

Threads are one level deep: a comment is either top-level (parent_id None) or a
reply to a top-level comment. Replying to a reply attaches to the same root, as
in most video sites, so threads never nest out of view.

Deleting is soft: the text is cleared and deleted_at set. A deleted top-level
comment that still has replies is shown as "[deleted]" so the thread survives;
everything else that's deleted is hidden.
"""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.common.types import MediaType, PyObjectId

MAX_TEXT_LENGTH = 2000
MAX_LINKS = 3
# A comment reported by this many different users is hidden until an admin reviews it.
AUTO_HIDE_REPORTS = 5


class Comment(BaseModel):
    """A stored comments document."""

    model_config = ConfigDict(populate_by_name=True)

    id: PyObjectId = Field(alias="_id")
    media_type: MediaType
    tmdb_id: int
    # None = about the whole title; set for one TV episode.
    season: int | None = None
    episode: int | None = None
    parent_id: PyObjectId | None = None
    user_id: PyObjectId
    # Snapshot of the title's name, for the community feed across titles.
    title: str | None = None
    text: str
    spoiler: bool = False
    like_count: int = 0
    reply_count: int = 0
    created_at: datetime
    updated_at: datetime
    edited_at: datetime | None = None
    deleted_at: datetime | None = None
    report_count: int = 0
    hidden: bool = False  # hidden by reports, pending admin review

    @property
    def is_deleted(self) -> bool:
        return self.deleted_at is not None
