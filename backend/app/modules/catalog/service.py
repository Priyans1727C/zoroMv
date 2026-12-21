"""Rules for what the TMDB proxy will forward, and how long results are cached.

The proxy spends *our* api key on the caller's behalf, so it must not be an
open relay: only read-only, public catalog endpoints are allowed, paths are
strictly validated, and credentials sent by the client are dropped.
"""

import re
from dataclasses import dataclass

import httpx

from app.core.config import Settings
from app.core.exceptions import BadRequestError, NotFoundError, UpstreamError
from app.integrations.tmdb.client import QueryParams, TMDBClient, TMDBResponse

# First path segment of every TMDB v3 endpoint we allow. Account, auth, lists and
# rating endpoints (which act on a TMDB user) are deliberately not here.
ALLOWED_ROOTS = frozenset(
    {
        "certification",
        "collection",
        "company",
        "configuration",
        "discover",
        "find",
        "genre",
        "keyword",
        "movie",
        "network",
        "person",
        "review",
        "search",
        "trending",
        "tv",
        "watch",
    }
)

# e.g. "movie/550", "tv/1399/season/1/episode/2", "find/tt0111161".
# Letters, digits, "_" and "-" only, so "..", "%2e" or "//" can never reach TMDB.
PATH_PATTERN = re.compile(r"^[a-z_]+(?:/[A-Za-z0-9_-]+){0,6}$")
MAX_PATH_LENGTH = 200

# Never forward credentials, whatever the client sends.
BLOCKED_PARAMS = frozenset({"api_key", "session_id", "guest_session_id"})
MAX_PARAMS = 20
MAX_PARAM_VALUE_LENGTH = 500

# Fresher data where it changes fastest; everything else uses the settings default.
TTL_OVERRIDES_SECONDS = {"search": 300, "trending": 900}

# TMDB image sizes look like "w500", "h632", "original" or "w227_and_h127_face".
IMAGE_SIZE_PATTERN = re.compile(r"^(?:original|[wh]\d{2,4}(?:_and_h\d{2,4}_[a-z_]+)?)$")
IMAGE_FILE_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,100}\.(?:jpg|jpeg|png|webp|svg)$")


@dataclass(frozen=True, slots=True)
class ProxiedResponse:
    response: TMDBResponse
    cache_ttl: int


class CatalogService:
    def __init__(self, tmdb: TMDBClient, settings: Settings) -> None:
        self.tmdb = tmdb
        self.default_ttl = settings.catalog_cache_ttl_seconds

    async def proxy(self, endpoint: str, params: QueryParams) -> ProxiedResponse:
        path = self._validate_path(endpoint)
        clean_params = self._clean_params(params)
        ttl = TTL_OVERRIDES_SECONDS.get(path.split("/", 1)[0], self.default_ttl)

        response = await self.tmdb.get(path, clean_params, cache_ttl=ttl)
        return ProxiedResponse(response=response, cache_ttl=ttl)

    async def open_image(self, size: str, file_name: str) -> httpx.Response:
        if not IMAGE_SIZE_PATTERN.fullmatch(size):
            raise BadRequestError(f"Invalid image size '{size}'")
        if not IMAGE_FILE_PATTERN.fullmatch(file_name):
            raise BadRequestError("Invalid image file name")

        upstream = await self.tmdb.open_image(size, file_name)
        if upstream.status_code == 200:
            return upstream

        await upstream.aclose()
        if upstream.status_code == 404:
            raise NotFoundError("Image not found")
        raise UpstreamError("Image server request failed")

    @staticmethod
    def _validate_path(endpoint: str) -> str:
        path = endpoint.strip("/")
        if not path:
            raise BadRequestError("Missing TMDB endpoint, e.g. /tmdb/movie/popular")
        if len(path) > MAX_PATH_LENGTH or not PATH_PATTERN.fullmatch(path):
            raise BadRequestError("Invalid TMDB endpoint")
        if path.split("/", 1)[0] not in ALLOWED_ROOTS:
            raise NotFoundError(f"TMDB endpoint '{path}' is not available")
        return path

    @staticmethod
    def _clean_params(params: QueryParams) -> QueryParams:
        clean = [(key, value) for key, value in params if key.lower() not in BLOCKED_PARAMS]
        if len(clean) > MAX_PARAMS:
            raise BadRequestError(f"Too many query parameters (max {MAX_PARAMS})")
        if any(len(value) > MAX_PARAM_VALUE_LENGTH for _, value in clean):
            raise BadRequestError("Query parameter value too long")
        return clean
