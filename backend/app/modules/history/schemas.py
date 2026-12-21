"""Watch history request/response models."""

from datetime import UTC, datetime
from typing import Annotated, Any, Self

from pydantic import AfterValidator, ConfigDict, Field, model_validator

from app.common.schemas import APIModel
from app.common.types import MediaType, episode_fields_error
from app.modules.history.models import (
    MAX_HISTORY_ITEMS,
    Genre,
    PosterPath,
    ServerKey,
    Title,
    TmdbId,
)


class HistoryProgress(APIModel):
    """What the player sends for the title it is playing (the title itself is in the URL)."""

    model_config = ConfigDict(extra="forbid")

    title: Title
    poster_path: PosterPath | None = None
    year: Annotated[int, Field(ge=1870, le=2100)] | None = None
    genres: Annotated[list[Genre], Field(max_length=10)] = []
    season: Annotated[int, Field(ge=0, le=1000)] | None = None
    episode: Annotated[int, Field(ge=1, le=10_000)] | None = None
    server: ServerKey | None = None
    # Embedded players don't report playback position yet; these are for when they do.
    position_seconds: Annotated[int, Field(ge=0, le=86_400)] | None = None
    duration_seconds: Annotated[int, Field(ge=1, le=86_400)] | None = None

    @model_validator(mode="after")
    def _position_within_duration(self) -> Self:
        if (
            self.position_seconds is not None
            and self.duration_seconds is not None
            and self.position_seconds > self.duration_seconds
        ):
            raise ValueError("position_seconds can't be greater than duration_seconds")
        return self


def _assume_utc(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=UTC)


class HistoryImportItem(HistoryProgress):
    """One title from a guest's localStorage history."""

    # Old localStorage entries may carry extra keys; ignore them rather than reject the item.
    model_config = ConfigDict(extra="ignore")

    media_type: MediaType
    tmdb_id: TmdbId
    # ISO 8601, or epoch seconds/milliseconds such as JavaScript's Date.now(). No timezone = UTC.
    last_watched_at: Annotated[datetime, AfterValidator(_assume_utc)]

    @model_validator(mode="after")
    def _episode_fields_match_media_type(self) -> Self:
        if error := episode_fields_error(self.media_type, self.season, self.episode):
            raise ValueError(error)
        return self


class HistoryImportIn(APIModel):
    # Items are validated one by one in the service, so one malformed entry from
    # old localStorage data is skipped instead of rejecting the whole import.
    items: Annotated[
        list[dict[str, Any]],
        Field(
            max_length=MAX_HISTORY_ITEMS,
            description="Guest history items, each shaped like HistoryImportItem.",
        ),
    ]


class HistoryItemOut(APIModel):
    media_type: MediaType
    tmdb_id: int
    title: str
    poster_path: str | None
    year: int | None
    genres: list[str]
    season: int | None
    episode: int | None
    server: str | None
    position_seconds: int | None
    duration_seconds: int | None
    last_watched_at: datetime


class InvalidImportItem(APIModel):
    index: int
    errors: list[str]


class HistoryImportOut(APIModel):
    imported: int  # new titles, or newer than what the account already had
    skipped_older: int  # the account already had a more recent watch of that title
    invalid: list[InvalidImportItem]
