"""Endpoints under /streaming: server list and resolved playback sources.

Open to guests. A signed-in user's preferred server (preferences.default_server)
is listed first; guests get the normal priority order.
"""

from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query

from app.api.deps import DbDep
from app.common.types import MediaType
from app.modules.auth.dependencies import OptionalUserDep
from app.modules.streaming.repository import StreamingServerRepository
from app.modules.streaming.schemas import ServerOut, SourcesOut
from app.modules.streaming.service import StreamingService
from app.modules.users.models import User

router = APIRouter(prefix="/streaming", tags=["streaming"])


def get_streaming_repository(db: DbDep) -> StreamingServerRepository:
    return StreamingServerRepository(db)


def get_streaming_service(
    repository: Annotated[StreamingServerRepository, Depends(get_streaming_repository)],
) -> StreamingService:
    return StreamingService(repository)


StreamingServiceDep = Annotated[StreamingService, Depends(get_streaming_service)]


@router.get(
    "/servers",
    response_model=list[ServerOut],
    summary="List enabled streaming servers",
    description="Enabled embed providers in display order (for the player's server picker).",
)
async def list_servers(service: StreamingServiceDep, user: OptionalUserDep) -> list[ServerOut]:
    servers = await service.list_servers(preferred=_preferred_server(user))
    return [ServerOut.model_validate(s) for s in servers]


@router.get(
    "/sources/{media_type}/{tmdb_id}",
    response_model=SourcesOut,
    summary="Playback URLs for a movie or episode",
    description="Embed URLs from every enabled server, or from one with `server`. "
    "TV requires `season` and `episode`; movies must not send them.",
)
async def get_sources(
    service: StreamingServiceDep,
    user: OptionalUserDep,
    media_type: MediaType,
    tmdb_id: Annotated[int, Path(ge=1, le=100_000_000, description="TMDB id")],
    season: Annotated[int | None, Query(ge=0, le=1000)] = None,
    episode: Annotated[int | None, Query(ge=1, le=10_000)] = None,
    server: Annotated[str | None, Query(pattern=r"^[a-z0-9-]{2,40}$")] = None,
) -> SourcesOut:
    return await service.get_sources(
        media_type,
        tmdb_id,
        season=season,
        episode=episode,
        server_key=server,
        preferred=_preferred_server(user),
    )


def _preferred_server(user: User | None) -> str | None:
    return user.preferences.default_server if user else None
