import httpx
from fastapi import FastAPI
from pymongo.errors import ServerSelectionTimeoutError

from app import __version__
from app.db.mongo import get_database


class FakeDatabase:
    def __init__(self, fail: bool = False) -> None:
        self.fail = fail

    async def command(self, name: str) -> dict:
        if self.fail:
            raise ServerSelectionTimeoutError("no servers")
        return {"ok": 1}


async def test_liveness(client: httpx.AsyncClient) -> None:
    response = await client.get("/api/v1/health")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["version"] == __version__


async def test_readiness_ok(app: FastAPI, client: httpx.AsyncClient) -> None:
    app.dependency_overrides[get_database] = lambda: FakeDatabase()

    response = await client.get("/api/v1/health/ready")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "checks": {"mongodb": "ok"}}


async def test_readiness_reports_database_down(app: FastAPI, client: httpx.AsyncClient) -> None:
    app.dependency_overrides[get_database] = lambda: FakeDatabase(fail=True)

    response = await client.get("/api/v1/health/ready")

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "service_unavailable"


async def test_every_response_has_a_request_id(client: httpx.AsyncClient) -> None:
    response = await client.get("/api/v1/health", headers={"X-Request-ID": "trace-123"})

    assert response.headers["X-Request-ID"] == "trace-123"
    assert "X-Process-Time-Ms" in response.headers
