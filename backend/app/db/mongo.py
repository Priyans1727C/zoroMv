"""MongoDB client lifecycle (connect on startup, close on shutdown) and database accessor.

One client is shared by the whole process: PyMongo pools connections internally,
so creating a client per request would be slow and wasteful.
"""

import logging

from pymongo import AsyncMongoClient
from pymongo.asynchronous.database import AsyncDatabase

from app import __version__
from app.core.config import Settings

logger = logging.getLogger(__name__)

_client: AsyncMongoClient | None = None
_database: AsyncDatabase | None = None


async def connect(settings: Settings) -> AsyncDatabase:
    """Open the client and verify the cluster is reachable. Fails fast if it is not."""
    global _client, _database

    _client = AsyncMongoClient(
        settings.mongodb_uri.get_secret_value(),
        appname=f"{settings.app_name}-api/{__version__}",
        serverSelectionTimeoutMS=10_000,
        tz_aware=True,  # datetimes come back as aware UTC, not naive
    )
    await _client.admin.command("ping")
    _database = _client[settings.mongodb_db_name]

    logger.info("Connected to MongoDB database '%s'", settings.mongodb_db_name)
    return _database


async def close() -> None:
    global _client, _database

    if _client is not None:
        await _client.close()
        logger.info("MongoDB connection closed")
    _client = None
    _database = None


def get_database() -> AsyncDatabase:
    if _database is None:
        raise RuntimeError("MongoDB is not connected. Was the app lifespan started?")
    return _database
