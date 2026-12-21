"""Streaming endpoints through FastAPI, with the repository replaced by an in-memory fake."""

from collections.abc import Iterator
from typing import Any

import httpx
import pytest
from bson import ObjectId
from fastapi import FastAPI

from app.core.config import Settings
from app.core.security import create_access_token
from app.modules.auth.dependencies import get_user_repository
from app.modules.streaming.models import ServerCategory, StreamingServer
from app.modules.streaming.router import get_streaming_repository
from app.modules.streaming.service import ensure_default_servers, invalidate_server_cache
from app.modules.users.models import User


def server(key: str, priority: int, **extra: Any) -> dict[str, Any]:
    return StreamingServer(
        key=key,
        name=key.title(),
        priority=priority,
        movie_url_template=f"https://{key}.example/movie/{{id}}",
        tv_url_template=f"https://{key}.example/tv/{{id}}/{{season}}/{{episode}}",
        **extra,
    ).model_dump()


class FakeRepository:
    def __init__(self, docs: list[dict[str, Any]]) -> None:
        self.docs = docs
        self.list_calls = 0

    async def list_enabled(self) -> list[dict[str, Any]]:
        self.list_calls += 1
        enabled = [d for d in self.docs if d.get("enabled", True)]
        return sorted(enabled, key=lambda d: (d["priority"], d["name"]))

    async def count(self) -> int:
        return len(self.docs)

    async def insert_many(self, servers: list[StreamingServer]) -> int:
        self.docs.extend(s.model_dump() for s in servers)
        return len(servers)


@pytest.fixture(autouse=True)
def fresh_cache() -> Iterator[None]:
    invalidate_server_cache()
    yield
    invalidate_server_cache()


@pytest.fixture
def repository() -> FakeRepository:
    return FakeRepository(
        [
            server("beta", 20),
            server("alpha", 10, category=ServerCategory.ALL, latency_ms=30),
            server("hidden", 5, enabled=False),
        ]
    )


class FakeUsers:
    """Just enough of UserRepository for the optional-user dependency."""

    def __init__(self) -> None:
        self.users: dict[str, User] = {}

    def add(self, default_server: str | None) -> User:
        user = User.model_validate(
            {
                "_id": ObjectId(),
                "email": "viewer@example.com",
                "username": "viewer",
                "display_name": "viewer",
                "password_hash": "x",
                "preferences": {"default_server": default_server},
            }
        )
        self.users[str(user.id)] = user
        return user

    async def get_by_id(self, user_id: str) -> User | None:
        return self.users.get(str(user_id))


@pytest.fixture
def users() -> FakeUsers:
    return FakeUsers()


@pytest.fixture
def app(app: FastAPI, repository: FakeRepository, users: FakeUsers) -> FastAPI:
    app.dependency_overrides[get_streaming_repository] = lambda: repository
    app.dependency_overrides[get_user_repository] = lambda: users
    return app


def auth_header(user: User, settings: Settings) -> dict[str, str]:
    token, _ = create_access_token(str(user.id), "user", settings)
    return {"Authorization": f"Bearer {token}"}


# ------------------------------------------------------------------- /servers


async def test_lists_enabled_servers_in_priority_order(client: httpx.AsyncClient) -> None:
    response = await client.get("/api/v1/streaming/servers")

    assert response.status_code == 200
    assert response.json() == [
        {"key": "alpha", "name": "Alpha", "category": "all", "latency_ms": 30},
        {"key": "beta", "name": "Beta", "category": "sub", "latency_ms": None},
    ]


async def test_templates_are_not_exposed(client: httpx.AsyncClient) -> None:
    response = await client.get("/api/v1/streaming/servers")

    assert "template" not in response.text


async def test_server_list_is_cached(client: httpx.AsyncClient, repository: FakeRepository) -> None:
    await client.get("/api/v1/streaming/servers")
    await client.get("/api/v1/streaming/sources/movie/550")

    assert repository.list_calls == 1


async def test_invalid_database_entries_are_skipped(
    client: httpx.AsyncClient, repository: FakeRepository
) -> None:
    repository.docs.append({**server("broken", 1), "movie_url_template": "http://insecure/{id}"})

    response = await client.get("/api/v1/streaming/servers")

    assert [s["key"] for s in response.json()] == ["alpha", "beta"]


# ------------------------------------------------------------------- /sources


async def test_movie_sources(client: httpx.AsyncClient) -> None:
    response = await client.get("/api/v1/streaming/sources/movie/550")

    assert response.status_code == 200
    body = response.json()
    assert body["media_type"] == "movie"
    assert body["season"] is None
    assert [s["url"] for s in body["sources"]] == [
        "https://alpha.example/movie/550",
        "https://beta.example/movie/550",
    ]


async def test_episode_sources(client: httpx.AsyncClient) -> None:
    response = await client.get(
        "/api/v1/streaming/sources/tv/1399", params={"season": 2, "episode": 7}
    )

    assert response.status_code == 200
    assert response.json()["sources"][0]["url"] == "https://alpha.example/tv/1399/2/7"


async def test_single_server(client: httpx.AsyncClient) -> None:
    response = await client.get("/api/v1/streaming/sources/movie/550", params={"server": "beta"})

    assert [s["server"] for s in response.json()["sources"]] == ["beta"]


async def test_disabled_or_unknown_server_is_404(client: httpx.AsyncClient) -> None:
    for key in ("hidden", "nope"):
        response = await client.get("/api/v1/streaming/sources/movie/550", params={"server": key})
        assert response.status_code == 404


@pytest.mark.parametrize(
    ("url", "params"),
    [
        ("/api/v1/streaming/sources/tv/1399", {}),
        ("/api/v1/streaming/sources/tv/1399", {"season": 1}),
        ("/api/v1/streaming/sources/movie/550", {"season": 1, "episode": 1}),
    ],
)
async def test_episode_params_must_match_media_type(
    client: httpx.AsyncClient, url: str, params: dict
) -> None:
    response = await client.get(url, params=params)

    assert response.status_code == 400
    assert response.json()["error"]["code"] == "bad_request"


@pytest.mark.parametrize(
    "url",
    [
        "/api/v1/streaming/sources/anime/1",
        "/api/v1/streaming/sources/movie/0",
        "/api/v1/streaming/sources/movie/abc",
        "/api/v1/streaming/sources/tv/1?season=1&episode=0",
        "/api/v1/streaming/sources/movie/1?server=Bad%20Key",
    ],
)
async def test_invalid_input_is_422(client: httpx.AsyncClient, url: str) -> None:
    response = await client.get(url)

    assert response.status_code == 422


# -------------------------------------------------------------------- seeding


async def test_defaults_seeded_only_into_an_empty_collection() -> None:
    empty = FakeRepository([])
    assert await ensure_default_servers(empty) == 7
    assert await ensure_default_servers(empty) == 0  # second boot: nothing re-added


# ------------------------------------------------------- guests vs. signed in


async def test_guests_get_the_default_order(client: httpx.AsyncClient) -> None:
    response = await client.get("/api/v1/streaming/sources/movie/550")

    assert [x["server"] for x in response.json()["sources"]] == ["alpha", "beta"]


async def test_signed_in_users_get_their_preferred_server_first(
    client: httpx.AsyncClient, users: FakeUsers, settings: Settings
) -> None:
    headers = auth_header(users.add(default_server="beta"), settings)

    servers = await client.get("/api/v1/streaming/servers", headers=headers)
    sources = await client.get("/api/v1/streaming/sources/movie/550", headers=headers)

    assert [x["key"] for x in servers.json()] == ["beta", "alpha"]
    assert [x["server"] for x in sources.json()["sources"]] == ["beta", "alpha"]


async def test_preferred_server_that_is_disabled_is_ignored(
    client: httpx.AsyncClient, users: FakeUsers, settings: Settings
) -> None:
    headers = auth_header(users.add(default_server="hidden"), settings)

    response = await client.get("/api/v1/streaming/servers", headers=headers)

    assert [x["key"] for x in response.json()] == ["alpha", "beta"]


async def test_bad_token_is_401_not_a_silent_guest(client: httpx.AsyncClient) -> None:
    response = await client.get(
        "/api/v1/streaming/servers", headers={"Authorization": "Bearer expired-or-forged"}
    )

    assert response.status_code == 401
