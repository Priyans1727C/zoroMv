"""Body size limit, security headers, request ids and who a rate limit counts."""

import httpx
import pytest
from fastapi import FastAPI

from app.core.config import Settings
from app.core.middleware import MAX_BODY_BYTES
from app.main import create_app

HEALTH = "/api/v1/health"


def client_for(app: FastAPI) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")


@pytest.fixture
def live(settings: Settings) -> FastAPI:
    """As on Render, with the development settings left in by mistake."""
    changes = {"render": True, "app_env": "development", "debug": True}
    app = create_app(settings.model_copy(update=changes))

    @app.post("/echo")
    async def echo(body: dict) -> dict:
        return body

    return app


async def test_large_bodies_are_refused(live: FastAPI) -> None:
    async def chunks():  # no Content-Length
        for _ in range(MAX_BODY_BYTES // 1024 + 2):
            yield b" " * 1024

    async with client_for(live) as client:
        assert (await client.post("/echo", json={"a": 1})).json() == {"a": 1}
        for content in (b" " * (MAX_BODY_BYTES + 1), chunks()):
            refused = await client.post("/echo", content=content)
            assert refused.status_code == 413
            assert refused.json()["error"]["code"] == "body_too_large"


async def test_live_site_is_closed_down(live: FastAPI) -> None:
    async with client_for(live) as client:
        for path in ("/docs", "/redoc", "/api/v1/openapi.json"):
            assert (await client.get(path)).status_code == 404
        response = await client.get(HEALTH, headers={"Origin": "https://evil.test"})
    assert response.headers["x-content-type-options"] == "nosniff"
    assert "sandbox" in response.headers["content-security-policy"]
    assert "access-control-allow-credentials" not in response.headers
    assert live.debug is False


async def test_odd_request_ids_are_replaced(live: FastAPI) -> None:
    async with client_for(live) as client:
        kept = await client.get(HEALTH, headers={"X-Request-ID": "abc-123"})
        odd = await client.get(HEALTH, headers={"X-Request-ID": "x y\x1b[31m" + "z" * 500})
    assert kept.headers["x-request-id"] == "abc-123"
    assert len(odd.headers["x-request-id"]) == 16


async def test_limits_count_visitors_not_the_proxy(live: FastAPI) -> None:
    async def status(client: httpx.AsyncClient, address: str, **extra: str) -> int:
        headers = {"CF-Connecting-IP": address, **extra}
        return (await client.post("/api/v1/auth/session", headers=headers)).status_code

    live.state.firebase = None  # guests are refused before it is used
    async with client_for(live) as client:
        for i in range(30):
            assert await status(client, "203.0.113.7", **{"X-Forwarded-For": f"9.9.9.{i}"}) == 401
        assert await status(client, "203.0.113.7") == 429
        assert await status(client, "203.0.113.8") == 401
        for i in range(30):
            await status(client, f"2001:db8:1:2::{i + 1:x}")
        assert await status(client, "2001:db8:1:2:ffff::1") == 429
        assert await status(client, "2001:db8:1:3::1") == 401
