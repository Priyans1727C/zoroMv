"""The proxy endpoints, end to end through FastAPI, with TMDB replaced by a mock transport."""

import httpx
import pytest
from fastapi import FastAPI
from pydantic import SecretStr

from app.api.deps import get_tmdb_client
from app.core.config import Settings
from app.integrations.tmdb.client import TMDBClient

JPEG_BYTES = b"\xff\xd8\xff\xe0fake-jpeg"


class FakeTMDB:
    """Answers like TMDB's API and image CDN, and remembers what it was asked."""

    def __init__(self) -> None:
        self.requests: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        path = request.url.path

        if request.url.host == "image.tmdb.org":
            if path.endswith("/missing.jpg"):
                return httpx.Response(404)
            return httpx.Response(200, content=JPEG_BYTES, headers={"Content-Type": "image/jpeg"})

        if path == "/3/movie/0":
            return httpx.Response(404, json={"success": False, "status_code": 34})
        return httpx.Response(200, json={"path": path, "results": []})


@pytest.fixture
def tmdb() -> FakeTMDB:
    return FakeTMDB()


@pytest.fixture
def app(app: FastAPI, settings: Settings, tmdb: FakeTMDB) -> FastAPI:
    test_settings = settings.model_copy(update={"tmdb_api_key": SecretStr("server-key")})
    client = TMDBClient(test_settings, transport=httpx.MockTransport(tmdb))
    app.dependency_overrides[get_tmdb_client] = lambda: client
    return app


# ------------------------------------------------------------------- API proxy


async def test_returns_tmdb_json_unchanged(client: httpx.AsyncClient, tmdb: FakeTMDB) -> None:
    response = await client.get("/api/v1/tmdb/movie/popular", params={"page": 2})

    assert response.status_code == 200
    assert response.json() == {"path": "/3/movie/popular", "results": []}
    assert tmdb.requests[0].url.params["page"] == "2"


async def test_client_cannot_supply_its_own_credentials(
    client: httpx.AsyncClient, tmdb: FakeTMDB
) -> None:
    await client.get(
        "/api/v1/tmdb/movie/550", params={"api_key": "attacker", "session_id": "stolen"}
    )

    sent = tmdb.requests[0].url.params
    assert sent.get_list("api_key") == ["server-key"]
    assert "session_id" not in sent


async def test_second_request_is_served_from_cache(
    client: httpx.AsyncClient, tmdb: FakeTMDB
) -> None:
    first = await client.get("/api/v1/tmdb/movie/550")
    second = await client.get("/api/v1/tmdb/movie/550")

    assert (first.headers["X-Cache"], second.headers["X-Cache"]) == ("MISS", "HIT")
    assert first.headers["Cache-Control"] == "public, max-age=3600"
    assert len(tmdb.requests) == 1


async def test_search_uses_a_shorter_cache(client: httpx.AsyncClient) -> None:
    response = await client.get("/api/v1/tmdb/search/multi", params={"query": "dune"})

    assert response.headers["Cache-Control"] == "public, max-age=300"


async def test_tmdb_errors_pass_through_and_are_not_cached(client: httpx.AsyncClient) -> None:
    response = await client.get("/api/v1/tmdb/movie/0")

    assert response.status_code == 404
    assert response.json()["status_code"] == 34
    assert response.headers["Cache-Control"] == "no-store"


@pytest.mark.parametrize(
    "endpoint",
    ["account/123", "authentication/token/new", "list/1", "guest_session/abc/rated/movies"],
)
async def test_user_account_endpoints_are_blocked(
    client: httpx.AsyncClient, tmdb: FakeTMDB, endpoint: str
) -> None:
    response = await client.get(f"/api/v1/tmdb/{endpoint}")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"
    assert tmdb.requests == []


@pytest.mark.parametrize("endpoint", ["", "movie/%2e%2e/account", "movie/550.json", "MOVIE/550"])
async def test_malformed_endpoints_are_rejected(
    client: httpx.AsyncClient, tmdb: FakeTMDB, endpoint: str
) -> None:
    response = await client.get(f"/api/v1/tmdb/{endpoint}")

    assert response.status_code == 400
    assert tmdb.requests == []


async def test_too_many_params_rejected(client: httpx.AsyncClient) -> None:
    response = await client.get(
        "/api/v1/tmdb/discover/movie", params={f"p{i}": i for i in range(30)}
    )

    assert response.status_code == 400


# ---------------------------------------------------------------- image proxy


async def test_image_is_streamed_with_long_cache(client: httpx.AsyncClient, tmdb: FakeTMDB) -> None:
    response = await client.get("/api/v1/images/w500/abc123.jpg")

    assert response.status_code == 200
    assert response.content == JPEG_BYTES
    assert response.headers["Content-Type"] == "image/jpeg"
    assert "immutable" in response.headers["Cache-Control"]
    assert tmdb.requests[0].url.path == "/t/p/w500/abc123.jpg"


@pytest.mark.parametrize("size", ["w500", "original", "h632", "w227_and_h127_face", "w1920"])
async def test_valid_image_sizes(client: httpx.AsyncClient, size: str) -> None:
    response = await client.get(f"/api/v1/images/{size}/abc.jpg")

    assert response.status_code == 200


@pytest.mark.parametrize(
    "url",
    [
        "/api/v1/images/huge/abc.jpg",
        "/api/v1/images/w500/abc.exe",
        "/api/v1/images/w500/a%2e%2e.jpg",
    ],
)
async def test_invalid_image_requests_rejected(
    client: httpx.AsyncClient, tmdb: FakeTMDB, url: str
) -> None:
    response = await client.get(url)

    assert response.status_code == 400
    assert tmdb.requests == []


async def test_missing_image_returns_404(client: httpx.AsyncClient) -> None:
    response = await client.get("/api/v1/images/w500/missing.jpg")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"
