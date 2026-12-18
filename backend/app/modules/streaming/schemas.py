"""Server and playback source models returned by the API.

URL templates are an internal detail: clients get finished URLs from /sources.
"""

from app.common.schemas import APIModel
from app.common.types import MediaType
from app.modules.streaming.models import ServerCategory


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
