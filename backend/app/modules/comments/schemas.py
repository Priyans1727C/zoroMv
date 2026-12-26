"""Comment request/response models."""

import re
from datetime import datetime
from enum import StrEnum
from typing import Annotated, Self

from pydantic import AfterValidator, ConfigDict, Field, model_validator

from app.common.schemas import APIModel
from app.common.types import MediaType, PyObjectId, episode_fields_error
from app.modules.comments.models import MAX_LINKS, MAX_TEXT_LENGTH
from app.modules.comments.moderation import mask_profanity
from app.modules.history.models import Title, TmdbId

_CONTROL_CHARS = re.compile(r"[\x00-\x08\x0b-\x1f\x7f]")
_EXTRA_BLANK_LINES = re.compile(r"\n{3,}")
_LINK = re.compile(r"https?://|www\.", re.IGNORECASE)


def _clean_text(value: str) -> str:
    """Normalise whitespace, then enforce length and a small anti-spam rule."""
    text = value.replace("\r\n", "\n").replace("\r", "\n")
    text = _CONTROL_CHARS.sub("", text)
    text = _EXTRA_BLANK_LINES.sub("\n\n", text).strip()
    if not text:
        raise ValueError("comment can't be empty")
    if len(text) > MAX_TEXT_LENGTH:
        raise ValueError(f"comment can't be longer than {MAX_TEXT_LENGTH} characters")
    if len(_LINK.findall(text)) > MAX_LINKS:
        raise ValueError(f"comment can't contain more than {MAX_LINKS} links")
    return mask_profanity(text)


CommentText = Annotated[str, Field(max_length=MAX_TEXT_LENGTH * 2), AfterValidator(_clean_text)]


class CommentSort(StrEnum):
    NEWEST = "newest"
    TOP = "top"


class CommentCreate(APIModel):
    model_config = ConfigDict(extra="forbid")

    media_type: MediaType
    tmdb_id: TmdbId
    season: Annotated[int, Field(ge=0, le=1000)] | None = None
    episode: Annotated[int, Field(ge=1, le=10_000)] | None = None
    parent_id: PyObjectId | None = None
    text: CommentText
    spoiler: bool = False
    title: Title | None = None

    @model_validator(mode="after")
    def _scope(self) -> Self:
        # Episode scope is optional, but season and episode go together, and only on TV.
        if self.season is None and self.episode is None:
            return self
        if error := episode_fields_error(self.media_type, self.season, self.episode):
            raise ValueError(error)
        return self


class CommentUpdate(APIModel):
    model_config = ConfigDict(extra="forbid")

    text: CommentText | None = None
    spoiler: bool | None = None

    @model_validator(mode="after")
    def _not_empty(self) -> Self:
        if self.text is None and self.spoiler is None:
            raise ValueError("send text and/or spoiler")
        return self


class AuthorOut(APIModel):
    id: str
    username: str | None  # None until they choose one
    display_name: str
    avatar_url: str | None = None


class CommentOut(APIModel):
    id: str
    media_type: MediaType
    tmdb_id: int
    season: int | None
    episode: int | None
    parent_id: str | None
    title: str | None
    text: str  # empty when deleted
    spoiler: bool
    like_count: int
    reply_count: int
    created_at: datetime
    edited_at: datetime | None
    is_deleted: bool
    author: AuthorOut | None  # None when deleted
    liked_by_me: bool = False
    reported_by_me: bool = False
    is_mine: bool = False


class CommentPage(APIModel):
    items: list[CommentOut]
    # Pass back as `cursor` for the next page; null when there are no more.
    next_cursor: str | None


class LikeOut(APIModel):
    liked: bool
    like_count: int


class ReportReason(StrEnum):
    SPAM = "spam"
    HARASSMENT = "harassment"
    HATE = "hate"
    SPOILER = "spoiler"  # an unmarked spoiler
    OTHER = "other"


class CommentReportIn(APIModel):
    model_config = ConfigDict(extra="forbid")

    reason: ReportReason
    note: Annotated[str, Field(max_length=300)] | None = None


class ReportOut(APIModel):
    reported: bool


class ReportedCommentOut(CommentOut):
    """A comment as admins see it, with its reports."""

    report_count: int
    hidden: bool
    reasons: dict[str, int]  # reason -> how many reports gave it
    author_id: str | None
