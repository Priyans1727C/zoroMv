"""Data access for the streaming_servers collection."""

from typing import Any

from pymongo.asynchronous.database import AsyncDatabase

from app.common.utils import utcnow
from app.db import collections
from app.modules.streaming.models import StreamingServer

# Never returned to callers; `key` is the public identifier.
_PROJECTION = {"_id": 0}


class StreamingServerRepository:
    def __init__(self, db: AsyncDatabase) -> None:
        self.collection = db[collections.STREAMING_SERVERS]

    async def list_enabled(self) -> list[dict[str, Any]]:
        cursor = self.collection.find({"enabled": True}, _PROJECTION).sort(
            [("priority", 1), ("name", 1)]
        )
        return await cursor.to_list()

    async def list_all(self) -> list[dict[str, Any]]:
        cursor = self.collection.find({}, _PROJECTION).sort([("priority", 1), ("name", 1)])
        return await cursor.to_list()

    async def get(self, key: str) -> dict[str, Any] | None:
        return await self.collection.find_one({"key": key}, _PROJECTION)

    async def insert(self, server: StreamingServer) -> None:
        """Raises pymongo DuplicateKeyError if the key exists."""
        now = utcnow()
        await self.collection.insert_one(
            {**server.model_dump(), "created_at": now, "updated_at": now}
        )

    async def replace(self, server: StreamingServer) -> None:
        doc = server.model_dump(exclude={"created_at"})
        await self.collection.update_one(
            {"key": server.key}, {"$set": {**doc, "updated_at": utcnow()}}
        )

    async def delete(self, key: str) -> bool:
        result = await self.collection.delete_one({"key": key})
        return result.deleted_count == 1

    async def count(self) -> int:
        return await self.collection.count_documents({})

    async def insert_many(self, servers: list[StreamingServer]) -> int:
        now = utcnow()  # stamp at write time, not when the model objects were built
        docs = [{**s.model_dump(), "created_at": now, "updated_at": now} for s in servers]
        result = await self.collection.insert_many(docs)
        return len(result.inserted_ids)

    async def upsert(self, server: StreamingServer, *, overwrite: bool) -> str:
        """Insert `server` if its key is new. With overwrite, also replace an existing one.

        Returns "inserted", "updated" or "unchanged". `created_at` is never overwritten.
        """
        now = utcnow()
        doc = {**server.model_dump(exclude={"created_at"}), "updated_at": now}

        if overwrite:
            update = {"$set": doc, "$setOnInsert": {"created_at": now}}
        else:
            update = {"$setOnInsert": {**doc, "created_at": now}}

        result = await self.collection.update_one({"key": server.key}, update, upsert=True)
        if result.upserted_id is not None:
            return "inserted"
        return "updated" if result.modified_count else "unchanged"
