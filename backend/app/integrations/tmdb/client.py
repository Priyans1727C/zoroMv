"""Async client for the TMDB API and image CDN.

It returns TMDB's responses untouched: deciding what may be requested is the
catalog module's job. What lives here is how we talk to TMDB: the api key,
timeouts, retries, caching and request coalescing.

Never log or raise with a full request URL: it contains the api key.
"""

import asyncio
import json
import logging
from dataclasses import dataclass

import httpx

from app.common.cache import TTLCache
from app.core.config import Settings
from app.core.exceptions import UpstreamError

logger = logging.getLogger(__name__)

# 429 = rate limited, 5xx = TMDB having a bad moment. Both are worth retrying.
RETRYABLE_STATUS = frozenset({429, 500, 502, 503, 504})
MAX_ATTEMPTS = 3
BACKOFF_SECONDS = 0.5
MAX_RETRY_AFTER_SECONDS = 5

# ~1000 JSON bodies of 5-50 KB each keeps memory use well under 100 MB.
CACHE_MAX_ENTRIES = 1000

QueryParams = list[tuple[str, str]]


@dataclass(frozen=True, slots=True)
class TMDBResponse:
    status_code: int
    body: bytes
    cache_hit: bool = False

    @property
    def ok(self) -> bool:
        return self.status_code == 200


class TMDBClient:
    def __init__(
        self,
        settings: Settings,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
        cache: TTLCache | None = None,
    ) -> None:
        self.cache = cache if cache is not None else TTLCache(CACHE_MAX_ENTRIES)
        self._inflight: dict[str, asyncio.Task[TMDBResponse]] = {}

        timeout = httpx.Timeout(settings.tmdb_timeout_seconds)
        self._api = httpx.AsyncClient(
            base_url=settings.tmdb_base_url.rstrip("/") + "/",
            timeout=timeout,
            params={"api_key": settings.tmdb_api_key.get_secret_value()},
            headers={"Accept": "application/json"},
            transport=transport,  # tests pass an httpx.MockTransport here
        )
        self._images = httpx.AsyncClient(
            base_url=settings.tmdb_image_base_url.rstrip("/") + "/",
            timeout=timeout,
            transport=transport,
        )

    async def aclose(self) -> None:
        await self._api.aclose()
        await self._images.aclose()

    # ---------------------------------------------------------------- API

    async def get(self, path: str, params: QueryParams, *, cache_ttl: float) -> TMDBResponse:
        """GET `path` (e.g. "movie/550") and return TMDB's response as-is.

        Successful responses are cached for `cache_ttl` seconds. Identical requests
        that arrive while one is already in flight wait for it instead of hitting TMDB again.
        """
        key = self._cache_key(path, params)

        cached = self.cache.get(key)
        if cached is not None:
            return TMDBResponse(cached.status_code, cached.body, cache_hit=True)

        task = self._inflight.get(key)
        if task is None:
            task = asyncio.create_task(self._fetch(path, params))
            self._inflight[key] = task
            task.add_done_callback(lambda _: self._inflight.pop(key, None))

        # shield: if this caller disconnects, the request still finishes for the others.
        response = await asyncio.shield(task)
        if response.ok:
            self.cache.set(key, response, cache_ttl)
        return response

    async def _fetch(self, path: str, params: QueryParams) -> TMDBResponse:
        for attempt in range(1, MAX_ATTEMPTS + 1):
            is_last_attempt = attempt == MAX_ATTEMPTS

            try:
                response = await self._api.get(path, params=params)
            except httpx.TransportError as exc:  # timeout, DNS failure, connection reset
                if is_last_attempt:
                    logger.error("TMDB /%s unreachable: %s", path, type(exc).__name__)
                    raise UpstreamError("Movie database is unreachable") from None
                await asyncio.sleep(BACKOFF_SECONDS * attempt)
                continue

            if response.status_code in RETRYABLE_STATUS and not is_last_attempt:
                delay = self._retry_delay(response, attempt)
                logger.warning(
                    "TMDB /%s returned %d, retry in %.1fs", path, response.status_code, delay
                )
                await asyncio.sleep(delay)
                continue

            if response.status_code == 401:
                # Our api key was rejected. That's our misconfiguration, not the caller's
                # fault, and TMDB's message shouldn't reach the browser.
                logger.critical("TMDB rejected the api key (401). Check TMDB_API_KEY.")
                raise UpstreamError("Movie database request failed")

            return TMDBResponse(response.status_code, response.content)

        raise AssertionError("unreachable")  # the loop always returns or raises

    @staticmethod
    def _cache_key(path: str, params: QueryParams) -> str:
        return f"{path}?{json.dumps(sorted(params))}"

    @staticmethod
    def _retry_delay(response: httpx.Response, attempt: int) -> float:
        retry_after = response.headers.get("Retry-After", "")
        if retry_after.isdigit():
            return min(float(retry_after), MAX_RETRY_AFTER_SECONDS)
        return BACKOFF_SECONDS * attempt

    # ------------------------------------------------------------- images

    async def open_image(self, size: str, file_name: str) -> httpx.Response:
        """Start streaming an image from the CDN. The caller must `await response.aclose()`.

        Network errors are retried like API calls. Error statuses are returned as-is
        for the caller to handle: a missing image won't appear by retrying.
        """
        for attempt in range(1, MAX_ATTEMPTS + 1):
            request = self._images.build_request("GET", f"{size}/{file_name}")
            try:
                return await self._images.send(request, stream=True)
            except httpx.TransportError as exc:
                if attempt == MAX_ATTEMPTS:
                    logger.error(
                        "TMDB image %s/%s unreachable: %s", size, file_name, type(exc).__name__
                    )
                    raise UpstreamError("Image server is unreachable") from None
                await asyncio.sleep(BACKOFF_SECONDS * attempt)

        raise AssertionError("unreachable")
