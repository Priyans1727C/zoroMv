"""Fixed-window rate limiting, per client IP, for sensitive endpoints (login, register).

Counts live in memory (one limiter per app, on app.state), which is right for a
single process. With several workers each keeps its own counts, so the
effective limit is multiplied; move this to Redis in Phase 7.

Behind a reverse proxy, run uvicorn with --proxy-headers so request.client.host
is the real client IP rather than the proxy's.
"""

import math
import time
from collections.abc import Callable, Coroutine
from typing import Any

from fastapi import Request

from app.common.cache import TTLCache
from app.core.exceptions import RateLimitedError

MAX_TRACKED_KEYS = 50_000


class RateLimiter:
    def __init__(self, max_keys: int = MAX_TRACKED_KEYS) -> None:
        self._counts = TTLCache(max_keys)

    def hit(self, key: str, limit: int, window_seconds: int) -> None:
        """Count one request for `key`; raise RateLimitedError once `limit` is exceeded."""
        now = time.time()
        window = int(now // window_seconds)
        bucket = f"{key}:{window}"

        count = self._counts.get(bucket) or 0
        if count >= limit:
            retry_after = math.ceil((window + 1) * window_seconds - now)
            raise RateLimitedError(headers={"Retry-After": str(max(retry_after, 1))})

        self._counts.set(bucket, count + 1, window_seconds)

    def reset(self) -> None:
        self._counts.clear()


def rate_limit(
    scope: str, *, limit: int, window_seconds: int
) -> Callable[[Request], Coroutine[Any, Any, None]]:
    """Route dependency, e.g.

    @router.post("/login", dependencies=[Depends(rate_limit("login", limit=10, window_seconds=60))])
    """

    async def dependency(request: Request) -> None:
        limiter: RateLimiter = request.app.state.rate_limiter
        client_ip = request.client.host if request.client else "unknown"
        limiter.hit(f"{scope}:{client_ip}", limit, window_seconds)

    return dependency
