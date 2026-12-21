"""Every failure path must produce the same {"error": {...}} body."""

import httpx
import pytest
from fastapi import FastAPI

from app.core.exceptions import NotFoundError


@pytest.fixture
def app(app: FastAPI) -> FastAPI:
    @app.get("/boom/not-found")
    async def not_found() -> None:
        raise NotFoundError("Comment not found")

    @app.get("/boom/crash")
    async def crash() -> None:
        raise RuntimeError("database password is hunter2")

    @app.get("/boom/validate")
    async def validate(page: int) -> int:
        return page

    return app


async def test_app_error_is_mapped(client: httpx.AsyncClient) -> None:
    response = await client.get("/boom/not-found")

    assert response.status_code == 404
    assert response.json() == {
        "error": {"code": "not_found", "message": "Comment not found", "details": None}
    }


async def test_unhandled_error_hides_internals(client: httpx.AsyncClient) -> None:
    response = await client.get("/boom/crash", headers={"Origin": "http://localhost:5173"})

    assert response.status_code == 500
    assert response.json()["error"]["code"] == "internal_error"
    assert "hunter2" not in response.text
    # The browser must be able to read the error, so CORS headers are still present.
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"


async def test_validation_error_lists_fields(client: httpx.AsyncClient) -> None:
    response = await client.get("/boom/validate", params={"page": "abc"})

    assert response.status_code == 422
    error = response.json()["error"]
    assert error["code"] == "validation_error"
    assert error["details"][0]["field"] == "query.page"


async def test_unknown_route(client: httpx.AsyncClient) -> None:
    response = await client.get("/does-not-exist")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"
