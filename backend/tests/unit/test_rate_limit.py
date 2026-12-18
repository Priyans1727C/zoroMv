import pytest

from app.common import rate_limit as rate_limit_module
from app.common.rate_limit import RateLimiter
from app.core.exceptions import RateLimitedError


@pytest.fixture
def clock(monkeypatch: pytest.MonkeyPatch) -> list[float]:
    """A controllable time.time(): set now[0] to move the clock."""
    now = [1_000_000.0]
    monkeypatch.setattr(rate_limit_module.time, "time", lambda: now[0])
    return now


def test_allows_up_to_the_limit(clock: list[float]) -> None:
    limiter = RateLimiter()
    for _ in range(3):
        limiter.hit("login:1.2.3.4", limit=3, window_seconds=60)

    with pytest.raises(RateLimitedError) as exc_info:
        limiter.hit("login:1.2.3.4", limit=3, window_seconds=60)

    assert exc_info.value.status_code == 429
    assert exc_info.value.headers["Retry-After"] == "20"  # 40 s into a 60 s window


def test_keys_are_counted_separately(clock: list[float]) -> None:
    limiter = RateLimiter()
    limiter.hit("login:1.1.1.1", limit=1, window_seconds=60)

    limiter.hit("login:2.2.2.2", limit=1, window_seconds=60)  # different IP: allowed
    limiter.hit("register:1.1.1.1", limit=1, window_seconds=60)  # different scope: allowed


def test_next_window_starts_fresh(clock: list[float]) -> None:
    limiter = RateLimiter()
    limiter.hit("k", limit=1, window_seconds=60)

    clock[0] += 60

    limiter.hit("k", limit=1, window_seconds=60)
