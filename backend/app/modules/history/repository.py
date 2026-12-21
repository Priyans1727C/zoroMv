"""Data access for the watch_history collection.

Every query is scoped by user_id: there is no way to read or change another
user's history through this class.
"""

from datetime import datetime
from typing import Any

from bson import ObjectId
from pymongo import DESCENDING, ReturnDocument, UpdateOne
from pymongo.asynchronous.database import AsyncDatabase

from app.common.types import MediaType
from app.common.utils import utcnow
from app.db import collections
from app.modules.history.models import HistoryEntry

TitleKey = tuple[MediaType, int]


class HistoryRepository:
    def __init__(self, db: AsyncDatabase) -> None:
        self.collection = db[collections.WATCH_HISTORY]

    async def list_recent(self, user_id: ObjectId, limit: int) -> list[HistoryEntry]:
        cursor = (
            self.collection.find({"user_id": user_id})
            .sort("last_watched_at", DESCENDING)
            .limit(limit)
        )
        return [HistoryEntry.model_validate(doc) for doc in await cursor.to_list()]

    async def upsert(
        self, user_id: ObjectId, key: TitleKey, fields: dict[str, Any], watched_at: datetime
    ) -> HistoryEntry:
        """Create or update the entry for one title and return it."""
        doc = await self.collection.find_one_and_update(
            self._key_filter(user_id, key),
            self._upsert_update(fields, watched_at),
            upsert=True,
            return_document=ReturnDocument.AFTER,
        )
        return HistoryEntry.model_validate(doc)

    async def last_watched(
        self, user_id: ObjectId, keys: list[TitleKey]
    ) -> dict[TitleKey, datetime]:
        """When each of these titles was last watched, for titles the user already has."""
        if not keys:
            return {}
        cursor = self.collection.find(
            {
                "user_id": user_id,
                "$or": [{"media_type": mt.value, "tmdb_id": tid} for mt, tid in keys],
            },
            {"media_type": 1, "tmdb_id": 1, "last_watched_at": 1},
        )
        return {
            (MediaType(doc["media_type"]), doc["tmdb_id"]): doc["last_watched_at"]
            for doc in await cursor.to_list()
        }

    async def bulk_upsert(
        self, user_id: ObjectId, entries: list[tuple[TitleKey, dict[str, Any], datetime]]
    ) -> int:
        """Upsert many titles in one round trip. Returns how many were written."""
        if not entries:
            return 0
        operations = [
            UpdateOne(
                self._key_filter(user_id, key),
                self._upsert_update(fields, watched_at),
                upsert=True,
            )
            for key, fields, watched_at in entries
        ]
        result = await self.collection.bulk_write(operations, ordered=False)
        return result.upserted_count + result.modified_count

    async def delete(self, user_id: ObjectId, key: TitleKey) -> None:
        await self.collection.delete_one(self._key_filter(user_id, key))

    async def delete_all(self, user_id: ObjectId) -> int:
        result = await self.collection.delete_many({"user_id": user_id})
        return result.deleted_count

    async def trim(self, user_id: ObjectId, keep: int) -> int:
        """Delete everything older than the `keep` most recently watched titles."""
        cursor = (
            self.collection.find({"user_id": user_id}, {"_id": 1})
            .sort("last_watched_at", DESCENDING)
            .skip(keep)
        )
        stale = [doc["_id"] for doc in await cursor.to_list()]
        if not stale:
            return 0
        result = await self.collection.delete_many({"_id": {"$in": stale}})
        return result.deleted_count

    # ---------------------------------------------------------------- helpers

    @staticmethod
    def _key_filter(user_id: ObjectId, key: TitleKey) -> dict[str, Any]:
        media_type, tmdb_id = key
        return {"user_id": user_id, "media_type": media_type.value, "tmdb_id": tmdb_id}

    @staticmethod
    def _upsert_update(fields: dict[str, Any], watched_at: datetime) -> dict[str, Any]:
        now = utcnow()
        return {
            "$set": {**fields, "last_watched_at": watched_at, "updated_at": now},
            "$setOnInsert": {"created_at": now},
        }
