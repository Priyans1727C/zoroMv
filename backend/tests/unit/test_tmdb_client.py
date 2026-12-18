import asyncio

import httpx
import pytest
from pydantic import SecretStr

from app.core.config import Settings
from app.core.exceptions import UpstreamError
from app.integrations.tmdb import client as client_module
from app.integrations.tmdb.client import TMDBClient


@pytest.fixture(autouse=True)
def no_backoff(monkeypatch: pytest.MonkeyPatch) -> None:
    """Retries would otherwise really sleep."""
    monkeypatch.setattr(client_module, "BACKOFF_SECONDS", 0)
    monkeypatch.setattr(client_module, "MAX_RETRY_AFTER_SECONDS", 0)


@pytest.fixture
def test_settings(settings: Settings) -> Settings:
    return settings.model_copy(update={"tmdb_api_key": SecretStr("test-key")})


def make_client(settings: Settings, responses: list) -> tuple[TMDBClient, list[httpx.Request]]:
    """A client whose transport replays `responses` in order and records each request."""
    seen: list[httpx.Request] = []
    queue = list(responses)

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        item = queue.pop(0) if len(queue) > 1 else queue[0]
        if isinstance(item, Exception):
            raise item
        return item

    return TMDBClient(settings, transport=httpx.MockTransport(handler)), seen


async def test_injects_api_key_and_returns_body_untouched(test_settings: Settings) -> None:
    client, seen = make_client(test_settings, [httpx.Response(200, json={"id": 550})])

    response = await client.get("movie/550", [("language", "en-US")], cache_ttl=60)

    assert response.status_code == 200
    assert response.body == b'{"id":550}'
    assert seen[0].url.path == "/3/movie/550"
    assert seen[0].url.params["api_key"] == "test-key"
    assert seen[0].url.params["language"] == "en-US"


async def test_successful_responses_are_cached(test_settings: Settings) -> None:
    client, seen = make_client(test_settings, [httpx.Response(200, json={})])

    first = await client.get("movie/popular", [("page", "1")], cache_ttl=60)
    second = await client.get("movie/popular", [("page", "1")], cache_ttl=60)

    assert len(seen) == 1
    assert (first.cache_hit, second.cache_hit) == (False, True)


async def test_errors_are_not_cached(test_settings: Settings) -> None:
    client, seen = make_client(test_settings, [httpx.Response(404, json={"status_code": 34})])

    await client.get("movie/0", [], cache_ttl=60)
    response = await client.get("movie/0", [], cache_ttl=60)

    assert len(seen) == 2
    assert response.status_code == 404


async def test_retries_server_errors_then_succeeds(test_settings: Settings) -> None:
    client, seen = make_client(
        test_settings,
        [
            httpx.Response(503),
            httpx.Response(429, headers={"Retry-After": "2"}),
            httpx.Response(200, json={}),
        ],
    )

    response = await client.get("movie/550", [], cache_ttl=60)

    assert response.status_code == 200
    assert len(seen) == 3


async def test_gives_up_after_max_attempts(test_settings: Settings) -> None:
    client, seen = make_client(test_settings, [httpx.Response(500)])

    response = await client.get("movie/550", [], cache_ttl=60)

    assert response.status_code == 500
    assert len(seen) == client_module.MAX_ATTEMPTS


async def test_unreachable_tmdb_raises_upstream_error(test_settings: Settings) -> None:
    client, seen = make_client(test_settings, [httpx.ConnectTimeout("timed out")])

    with pytest.raises(UpstreamError):
        await client.get("movie/550", [], cache_ttl=60)
    assert len(seen) == client_module.MAX_ATTEMPTS


async def test_rejected_api_key_is_not_passed_to_the_caller(test_settings: Settings) -> None:
    client, _ = make_client(
        test_settings, [httpx.Response(401, json={"status_message": "Invalid API key"})]
    )

    with pytest.raises(UpstreamError) as exc_info:
        await client.get("movie/550", [], cache_ttl=60)
    assert "API key" not in exc_info.value.message


async def test_concurrent_identical_requests_share_one_upstream_call(
    test_settings: Settings,
) -> None:
    calls = 0

    async def slow_handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        await asyncio.sleep(0.05)
        return httpx.Response(200, json={"page": 1})

    client = TMDBClient(test_settings, transport=httpx.MockTransport(slow_handler))

    results = await asyncio.gather(
        *(client.get("trending/movie/day", [], cache_ttl=60) for _ in range(5))
    )

    assert calls == 1
    assert all(r.status_code == 200 for r in results)


async def test_image_download_retries_network_errors(test_settings: Settings) -> None:
    client, seen = make_client(
        test_settings,
        [httpx.ConnectTimeout("timed out"), httpx.Response(200, content=b"img")],
    )

    response = await client.open_image("w500", "a.jpg")

    assert response.status_code == 200
    assert len(seen) == 2
    await response.aclose()
