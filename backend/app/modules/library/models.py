"""MongoDB document shape for library_items.

One document per (user, list, title). Like watch history, each item keeps a
small *snapshot* of the title (name, poster, year, genres, rating) taken when it
was saved, so the My List and Favourites pages render without a TMDB call per item.
"""

from datetime import datetime
from enum import StrEnum

from pydantic import BaseModel, ConfigDict, Field

from app.common.types import MediaType, PyObjectId

# Generous, but stops one account from growing without bound.
MAX_ITEMS_PER_LIST = 1000


class LibraryList(StrEnum):
    WATCHLIST = "watchlist"  # "My List" in the UI
    FAVOURITES = "favourites"


class LibraryItem(BaseModel):
    """A stored library_items document."""

    model_config = ConfigDict(populate_by_name=True)

    id: PyObjectId = Field(alias="_id")
    user_id: PyObjectId
    list: LibraryList
    media_type: MediaType
    tmdb_id: int
    title: str
    poster_path: str | None = None
    year: int | None = None
    genres: list[str] = Field(default_factory=list)
    rating: float | None = None
    added_at: datetime
    updated_at: datetime
