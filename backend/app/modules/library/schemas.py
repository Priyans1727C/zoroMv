"""Library request/response models."""

from datetime import datetime
from typing import Annotated

from pydantic import ConfigDict, Field

from app.common.schemas import APIModel
from app.common.types import MediaType
from app.modules.history.models import Genre, PosterPath, Title, TmdbId
from app.modules.library.models import LibraryList


class LibrarySnapshot(APIModel):
    """Title details sent when saving (the list and title themselves are in the URL)."""

    model_config = ConfigDict(extra="forbid")

    title: Title
    poster_path: PosterPath | None = None
    year: Annotated[int, Field(ge=1870, le=2100)] | None = None
    genres: Annotated[list[Genre], Field(max_length=10)] = []
    rating: Annotated[float, Field(ge=0, le=10)] | None = None


class LibraryItemOut(APIModel):
    list: LibraryList
    media_type: MediaType
    tmdb_id: int
    title: str
    poster_path: str | None
    year: int | None
    genres: list[str]
    rating: float | None
    added_at: datetime


class LibraryStatusOut(APIModel):
    """Which lists one title is in, for the Add/Favourite buttons."""

    watchlist: bool
    favourites: bool


class TitleRef(APIModel):
    media_type: MediaType
    tmdb_id: TmdbId


class LibraryStatusBatchIn(APIModel):
    model_config = ConfigDict(extra="forbid")

    items: Annotated[list[TitleRef], Field(min_length=1, max_length=100)]


class LibraryStatusItem(LibraryStatusOut):
    media_type: MediaType
    tmdb_id: int
