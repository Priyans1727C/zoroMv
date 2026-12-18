"""Shared FastAPI dependencies: settings, db handle, TMDB client, pagination.

Route signatures use the *Dep aliases, e.g. `async def handler(db: DbDep)`,
which keeps them short and makes the dependency easy to override in tests.
The current-user dependency is added with the auth module (Phase 3).
"""

from typing import Annotated

from fastapi import Depends, Request
from pymongo.asynchronous.database import AsyncDatabase

from app.common.pagination import PageDep
from app.core.config import Settings, get_settings
from app.db.mongo import get_database
from app.integrations.tmdb.client import TMDBClient


def get_tmdb_client(request: Request) -> TMDBClient:
    """The single TMDB client created in the app lifespan (shares one connection pool)."""
    return request.app.state.tmdb


SettingsDep = Annotated[Settings, Depends(get_settings)]
DbDep = Annotated[AsyncDatabase, Depends(get_database)]
TMDBDep = Annotated[TMDBClient, Depends(get_tmdb_client)]

__all__ = ["DbDep", "PageDep", "SettingsDep", "TMDBDep"]
