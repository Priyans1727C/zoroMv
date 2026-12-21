"""Liveness and readiness endpoints (/health, /health/ready).

- /health        : the process is up. Never touches dependencies, so a slow
                   database can't make the orchestrator restart a healthy app.
- /health/ready  : the app can serve traffic (MongoDB answers a ping).
"""

import asyncio
import logging
from typing import Literal

from fastapi import APIRouter
from pymongo.errors import PyMongoError

from app import __version__
from app.api.deps import DbDep, SettingsDep
from app.common.schemas import APIModel
from app.core.exceptions import ServiceUnavailableError

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/health", tags=["health"])

READY_CHECK_TIMEOUT_SECONDS = 3


class HealthOut(APIModel):
    status: Literal["ok"]
    app: str
    version: str
    environment: str


class ReadinessOut(APIModel):
    status: Literal["ok"]
    checks: dict[str, str]


@router.get("", response_model=HealthOut, summary="Liveness check")
async def liveness(settings: SettingsDep) -> HealthOut:
    return HealthOut(
        status="ok", app=settings.app_name, version=__version__, environment=settings.app_env
    )


@router.get("/ready", response_model=ReadinessOut, summary="Readiness check")
async def readiness(db: DbDep) -> ReadinessOut:
    try:
        async with asyncio.timeout(READY_CHECK_TIMEOUT_SECONDS):
            await db.command("ping")
    except (PyMongoError, TimeoutError) as exc:
        logger.warning("Readiness check failed: %s", exc)
        raise ServiceUnavailableError("Database unavailable", details={"mongodb": "down"}) from exc

    return ReadinessOut(status="ok", checks={"mongodb": "ok"})
