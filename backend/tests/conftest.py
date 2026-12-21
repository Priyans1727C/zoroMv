"""Shared fixtures: settings, app instance and HTTP client.

Unit tests get an app *without* its lifespan (no MongoDB connection) and
override dependencies with fakes. Integration tests run the real lifespan
against a separate `<db>_test` database so they never touch real data.
"""

from collections.abc import AsyncIterator

import httpx
import pytest
from fastapi import FastAPI

from app.core.config import Settings, get_settings
from app.main import create_app


@pytest.fixture
def settings() -> Settings:
    base = get_settings()
    return base.model_copy(
        update={
            "mongodb_db_name": f"{base.mongodb_db_name}_test",
            # Test clients talk plain http, where a Secure cookie would never be sent back.
            "refresh_cookie_secure": False,
        }
    )


@pytest.fixture
def app(settings: Settings) -> FastAPI:
    return create_app(settings)


@pytest.fixture
async def client(app: FastAPI) -> AsyncIterator[httpx.AsyncClient]:
    # ASGITransport does not run the lifespan, so no database connection is made.
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as c:
        yield c
