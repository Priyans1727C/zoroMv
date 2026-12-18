"""Builds playback source URLs for a title/episode across the enabled servers.

The enabled-server list is read from MongoDB and kept in memory for
CACHE_TTL_SECONDS, so the player doesn't cost a database query per episode
switch. An edit made in the database shows up within that window.
"""

import logging

from pydantic import ValidationError

from app.common.cache import TTLCache
from app.common.types import MediaType, episode_fields_error
from app.core.exceptions import BadRequestError, NotFoundError
from app.modules.streaming.models import StreamingServer
from app.modules.streaming.providers import DEFAULT_SERVERS
from app.modules.streaming.repository import StreamingServerRepository
from app.modules.streaming.schemas import SourceOut, SourcesOut

logger = logging.getLogger(__name__)

CACHE_TTL_SECONDS = 60
_CACHE_KEY = "enabled_servers"
_cache = TTLCache(max_entries=1)


def invalidate_server_cache() -> None:
    _cache.clear()


class StreamingService:
    def __init__(self, repository: StreamingServerRepository) -> None:
        self.repository = repository

    async def list_servers(self, preferred: str | None = None) -> list[StreamingServer]:
        """Enabled servers in priority order; a signed-in user's `preferred` server goes first."""
        return _preferred_first(await self._enabled_servers(), preferred)

    async def _enabled_servers(self) -> list[StreamingServer]:
        cached = _cache.get(_CACHE_KEY)
        if cached is not None:
            return cached

        servers = []
        for doc in await self.repository.list_enabled():
            try:
                servers.append(StreamingServer.model_validate(doc))
            except ValidationError as exc:
                # A bad manual edit in the database must not take the player down.
                logger.warning("Skipping invalid streaming server %r: %s", doc.get("key"), exc)

        _cache.set(_CACHE_KEY, servers, CACHE_TTL_SECONDS)
        return servers

    async def get_sources(
        self,
        media_type: MediaType,
        tmdb_id: int,
        *,
        season: int | None = None,
        episode: int | None = None,
        server_key: str | None = None,
        preferred: str | None = None,
    ) -> SourcesOut:
        self._check_episode_params(media_type, season, episode)

        servers = await self.list_servers(preferred)
        if server_key is not None:
            servers = [s for s in servers if s.key == server_key]
            if not servers:
                raise NotFoundError(f"Streaming server '{server_key}' not found")

        sources = [
            SourceOut(
                server=s.key,
                name=s.name,
                category=s.category,
                url=s.build_url(tmdb_id, season, episode),
            )
            for s in servers
        ]
        return SourcesOut(
            media_type=media_type,
            tmdb_id=tmdb_id,
            season=season,
            episode=episode,
            sources=sources,
        )

    @staticmethod
    def _check_episode_params(
        media_type: MediaType, season: int | None, episode: int | None
    ) -> None:
        if error := episode_fields_error(media_type, season, episode):
            raise BadRequestError(error)


def _preferred_first(
    servers: list[StreamingServer], preferred: str | None
) -> list[StreamingServer]:
    if not preferred:
        return servers
    # sorted() is stable, so everything else keeps its priority order.
    return sorted(servers, key=lambda s: s.key != preferred)


async def ensure_default_servers(repository: StreamingServerRepository) -> int:
    """On an empty collection, insert the built-in servers. Returns how many were added.

    Only runs when the collection is empty, so servers you deleted or disabled on
    purpose are never brought back by a restart.
    """
    if await repository.count() > 0:
        return 0

    inserted = await repository.insert_many(list(DEFAULT_SERVERS))
    logger.info("Seeded %d default streaming servers", inserted)
    return inserted
