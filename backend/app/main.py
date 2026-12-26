"""Application factory: builds the app and wires middleware, routers, error handlers, lifespan.

Run locally with:
    uvicorn app.main:app --reload
"""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app import __version__
from app.api.router import api_router
from app.common.rate_limit import RateLimiter
from app.common.schemas import ErrorResponse
from app.core.config import Settings, get_settings
from app.core.exceptions import register_exception_handlers
from app.core.logging import setup_logging
from app.core.middleware import register_middleware
from app.db import mongo
from app.db.indexes import ensure_indexes
from app.integrations.firebase import FirebaseAuth
from app.integrations.tmdb.client import TMDBClient
from app.modules.streaming.repository import StreamingServerRepository
from app.modules.streaming.service import ensure_default_servers

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings: Settings = app.state.settings
    app.state.firebase = FirebaseAuth(settings)  # first: a missing key stops startup at once
    db = await mongo.connect(settings)
    await ensure_indexes(db)
    await ensure_default_servers(StreamingServerRepository(db))
    app.state.tmdb = TMDBClient(settings)
    logger.info("%s v%s started (%s)", settings.app_name, __version__, settings.app_env)

    yield

    await app.state.tmdb.aclose()
    await mongo.close()
    app.state.firebase.close()
    logger.info("%s stopped", settings.app_name)


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    setup_logging(settings)

    # Interactive docs are handy in development but are not exposed in production.
    docs_enabled = not settings.is_production

    app = FastAPI(
        title=f"{settings.app_name} API",
        version=__version__,
        lifespan=lifespan,
        debug=settings.debug and not settings.is_production,
        docs_url="/docs" if docs_enabled else None,
        redoc_url="/redoc" if docs_enabled else None,
        openapi_url=f"{settings.api_v1_prefix}/openapi.json" if docs_enabled else None,
        responses={"default": {"model": ErrorResponse, "description": "Error"}},
    )
    app.state.settings = settings
    app.state.rate_limiter = RateLimiter()

    register_middleware(app, settings)
    register_exception_handlers(app)
    app.include_router(api_router, prefix=settings.api_v1_prefix)

    return app


app = create_app()
