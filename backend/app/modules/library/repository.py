"""Data access for the library_items collection.

Every query is scoped by user_id: there is no way to read or change another
user's library through this class.
"""

from typing import Any

from bson import ObjectId
from pymongo import DESCENDING, ReturnDocument
from pymongo.asynchronous.database import AsyncDatabase

from app.common.types import MediaType
from app.common.utils import utcnow
from app.db import collections
from app.modules.library.models import LibraryItem, LibraryList


class LibraryRepository:
    def __init__(self, db: AsyncDatabase) -> None:
        self.collection = db[collections.LIBRARY_ITEMS]

    async def list_page(
        self,
        user_id: ObjectId,
        library_list: LibraryList,
        *,
        media_type: MediaType | None,
        skip: int,
        limit: int,
    ) -> tuple[list[LibraryItem], int]:
        """One page, most recently added first, plus the total count."""
        query: dict[str, Any] = {"user_id": user_id, "list": library_list.value}
        if media_type:
            query["media_type"] = media_type.value
        cursor = (
            self.collection.find(query)
            .sort([("added_at", DESCENDING), ("_id", DESCENDING)])
            .skip(skip)
            .limit(limit)
        )
        items = [LibraryItem.model_validate(doc) for doc in await cursor.to_list()]
        total = await self.collection.count_documents(query)
        return items, total

    async def count(self, user_id: ObjectId, library_list: LibraryList) -> int:
        return await self.collection.count_documents(
            {"user_id": user_id, "list": library_list.value}
        )

    async def exists(
        self, user_id: ObjectId, library_list: LibraryList, media_type: MediaType, tmdb_id: int
    ) -> bool:
        doc = await self.collection.find_one(
            self._key(user_id, library_list, media_type, tmdb_id), {"_id": 1}
        )
        return doc is not None

    async def upsert(
        self,
        user_id: ObjectId,
        library_list: LibraryList,
        media_type: MediaType,
        tmdb_id: int,
        snapshot: dict[str, Any],
    ) -> LibraryItem:
        """Add the title, or refresh its snapshot if it's already there (added_at is kept)."""
        now = utcnow()
        doc = await self.collection.find_one_and_update(
            self._key(user_id, library_list, media_type, tmdb_id),
            {"$set": {**snapshot, "updated_at": now}, "$setOnInsert": {"added_at": now}},
            upsert=True,
            return_document=ReturnDocument.AFTER,
        )
        return LibraryItem.model_validate(doc)

    async def delete(
        self, user_id: ObjectId, library_list: LibraryList, media_type: MediaType, tmdb_id: int
    ) -> None:
        await self.collection.delete_one(self._key(user_id, library_list, media_type, tmdb_id))

    async def lists_containing(
        self, user_id: ObjectId, media_type: MediaType, tmdb_id: int
    ) -> set[LibraryList]:
        cursor = self.collection.find(
            {"user_id": user_id, "media_type": media_type.value, "tmdb_id": tmdb_id},
            {"list": 1},
        )
        return {LibraryList(doc["list"]) for doc in await cursor.to_list()}

    async def lists_containing_many(
        self, user_id: ObjectId, titles: list[tuple[MediaType, int]]
    ) -> dict[tuple[MediaType, int], set[LibraryList]]:
        if not titles:
            return {}
        cursor = self.collection.find(
            {
                "user_id": user_id,
                "$or": [{"media_type": mt.value, "tmdb_id": tid} for mt, tid in titles],
            },
            {"media_type": 1, "tmdb_id": 1, "list": 1},
        )
        found: dict[tuple[MediaType, int], set[LibraryList]] = {}
        for doc in await cursor.to_list():
            key = (MediaType(doc["media_type"]), doc["tmdb_id"])
            found.setdefault(key, set()).add(LibraryList(doc["list"]))
        return found

    @staticmethod
    def _key(
        user_id: ObjectId, library_list: LibraryList, media_type: MediaType, tmdb_id: int
    ) -> dict[str, Any]:
        return {
            "user_id": user_id,
            "list": library_list.value,
            "media_type": media_type.value,
            "tmdb_id": tmdb_id,
        }
