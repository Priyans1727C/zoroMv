"""Server and playback source models returned by the API.

URL templates are an internal detail: clients get finished URLs from /sources.
"""

from datetime import datetime
from typing import Annotated

from pydantic import ConfigDict, Field, StringConstraints

from app.common.schemas import APIModel
from app.common.types import MediaType
from app.modules.streaming.models import ServerCategory, ServerKey


class ServerOut(APIModel):
    key: str
    name: str
    category: ServerCategory
    latency_ms: int | None = None


class SourceOut(APIModel):
    server: str
    name: str
    category: ServerCategory
    url: str


class SourcesOut(APIModel):
    media_type: MediaType
    tmdb_id: int
    season: int | None = None
    episode: int | None = None
    sources: list[SourceOut]


# ---------------------------------------------------------------- admin

ServerName = Annotated[str, StringConstraints(min_length=1, max_length=40, strip_whitespace=True)]


class AdminServerOut(APIModel):
    """Everything about a server, templates included (admins only)."""

    key: str
    name: str
    category: ServerCategory
    movie_url_template: str
    tv_url_template: str
    enabled: bool
    priority: int
    latency_ms: int | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None


class AdminServerCreate(APIModel):
    model_config = ConfigDict(extra="forbid")

    key: ServerKey
    name: ServerName
    category: ServerCategory = ServerCategory.SUB
    movie_url_template: str = Field(description="https URL with {id}")
    tv_url_template: str = Field(description="https URL with {id}, {season}, {episode}")
    enabled: bool = True
    priority: Annotated[int, Field(ge=0, le=10_000)] = 100
    latency_ms: Annotated[int, Field(ge=0, le=60_000)] | None = None


class AdminServerUpdate(APIModel):
    """Only the fields sent change. Templates are re-validated with the rest of the server."""

    model_config = ConfigDict(extra="forbid")

    name: ServerName | None = None
    category: ServerCategory | None = None
    movie_url_template: str | None = None
    tv_url_template: str | None = None
    enabled: bool | None = None
    priority: Annotated[int, Field(ge=0, le=10_000)] | None = None
    latency_ms: Annotated[int, Field(ge=0, le=60_000)] | None = None
