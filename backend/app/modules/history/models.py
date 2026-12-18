"""MongoDB document shape for watch_history, plus the field rules shared with the API.

One document per (user, title): watching another episode of a show updates the
same entry. Title details are a *snapshot* taken when it was watched, so the
Continue Watching rail renders without a TMDB call per item.
"""

from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.common.types import MediaType, PyObjectId

# Signed-in users keep the same number of titles the frontend keeps in localStorage.
MAX_HISTORY_ITEMS = 50

TmdbId = Annotated[int, Field(ge=1, le=100_000_000)]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]
# A TMDB image file path ("/abc123.jpg"), not a URL: the client builds the URL with
# /api/v1/images/{size}{poster_path}, and nobody can store an arbitrary link.
PosterPath = Annotated[
    str, StringConstraints(pattern=r"^/[A-Za-z0-9_-]{1,100}\.(?:jpg|jpeg|png|webp)$")
]
Genre = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]
ServerKey = Annotated[str, StringConstraints(pattern=r"^[a-z0-9][a-z0-9-]{1,39}$")]


class HistoryEntry(BaseModel):
    """A stored watch_history document."""

    model_config = ConfigDict(populate_by_name=True)

    id: PyObjectId = Field(alias="_id")
    user_id: PyObjectId
    media_type: MediaType
    tmdb_id: int
    title: str
    poster_path: str | None = None
    year: int | None = None
    genres: list[str] = Field(default_factory=list)
    season: int | None = None
    episode: int | None = None
    server: str | None = None
    position_seconds: int | None = None
    duration_seconds: int | None = None
    last_watched_at: datetime
    created_at: datetime
    updated_at: datetime
