"""Fixed-window rate limiting, per client IP, for sensitive endpoints (login, register).

Counts live in memory (one limiter per app, on app.state), which is right for a
single process. With several workers each keeps its own counts, so the
effective limit is multiplied; move this to Redis in Phase 7.

Behind a proxy every request comes from the proxy's address, so the visitor's is read from
the header in settings.trusted_ip_header (automatic on Render, else CLIENT_IP_HEADER).
X-Forwarded-For is not used: visitors can put any address in it.
"""

import math
import time
from collections.abc import Callable, Coroutine
from ipaddress import IPv6Address, IPv6Network, ip_address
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


def client_address(request: Request) -> str:
    """Who to count a request against."""
    header = request.app.state.settings.trusted_ip_header
    value = request.headers.get(header) if header else None
    value = value or (request.client.host if request.client else "unknown")
    try:
        address = ip_address(value)
    except ValueError:
        return value[:64]
    if isinstance(address, IPv6Address):
        # One home connection has a whole /64 and could change address for every request.
        return str(IPv6Network((address, 64), strict=False))
    return str(address)


def rate_limit(
    scope: str, *, limit: int, window_seconds: int
) -> Callable[[Request], Coroutine[Any, Any, None]]:
    """Route dependency, e.g.

    @router.post("/login", dependencies=[Depends(rate_limit("login", limit=10, window_seconds=60))])
    """

    async def dependency(request: Request) -> None:
        limiter: RateLimiter = request.app.state.rate_limiter
        limiter.hit(f"{scope}:{client_address(request)}", limit, window_seconds)

    return dependency
