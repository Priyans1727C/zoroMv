"""Data access for the users collection."""

import re
from datetime import datetime
from typing import Any

from bson import ObjectId
from pymongo import DESCENDING, ReturnDocument
from pymongo.asynchronous.database import AsyncDatabase

from app.common.utils import utcnow
from app.db import collections
from app.modules.users.models import User, UserRole
from app.modules.users.schemas import AdminUserFilter


class UserRepository:
    def __init__(self, db: AsyncDatabase) -> None:
        self.collection = db[collections.USERS]

    async def create(self, data: dict[str, Any]) -> User:
        """Insert a new user. Raises pymongo DuplicateKeyError on a taken uid, email or username."""
        now = utcnow()
        doc = {**data, "created_at": now, "updated_at": now}
        result = await self.collection.insert_one(doc)
        return User.model_validate({**doc, "_id": result.inserted_id})

    async def get_public_profiles(self, user_ids: set[ObjectId]) -> dict[ObjectId, dict[str, Any]]:
        """Public fields (username, display name, avatar) for many users, keyed by id."""
        if not user_ids:
            return {}
        cursor = self.collection.find(
            {"_id": {"$in": list(user_ids)}},
            {"username": 1, "display_name": 1, "avatar_url": 1},
        )
        return {doc["_id"]: doc for doc in await cursor.to_list()}

    async def get_many(self, user_ids: set[ObjectId]) -> dict[ObjectId, User]:
        if not user_ids:
            return {}
        cursor = self.collection.find({"_id": {"$in": list(user_ids)}})
        return {doc["_id"]: User.model_validate(doc) for doc in await cursor.to_list()}

    async def get_by_firebase_uid(self, uid: str) -> User | None:
        doc = await self.collection.find_one({"firebase_uid": uid})
        return User.model_validate(doc) if doc else None

    async def get_by_email(self, email: str) -> User | None:
        doc = await self.collection.find_one({"email": email.lower()})
        return User.model_validate(doc) if doc else None

    async def search(
        self, text: str, show: AdminUserFilter, *, skip: int, limit: int
    ) -> tuple[list[User], int]:
        """One page of accounts, newest first, plus the total count."""
        query: dict[str, Any] = {}
        if text:
            contains = {"$regex": re.escape(text), "$options": "i"}
            query["$or"] = [{f: contains} for f in ("email", "username", "display_name")]
        if show is AdminUserFilter.ADMINS:
            query["role"] = UserRole.ADMIN.value
        elif show is AdminUserFilter.BLOCKED:
            query["is_active"] = False
        cursor = (
            self.collection.find(query)
            .sort([("created_at", DESCENDING), ("_id", DESCENDING)])
            .skip(skip)
            .limit(limit)
        )
        users = [User.model_validate(doc) for doc in await cursor.to_list()]
        return users, await self.collection.count_documents(query)

    async def mark_notifications_read(self, user_id: ObjectId, up_to: datetime) -> None:
        """Never moves back, so an old tab can't make read notifications unread."""
        await self.collection.update_one(
            {"_id": user_id}, {"$max": {"notifications_read_at": up_to}}
        )

    async def update(self, user_id: ObjectId, fields: dict[str, Any]) -> User | None:
        """$set the given fields (dotted paths allowed) and return the updated user."""
        doc = await self.collection.find_one_and_update(
            {"_id": user_id},
            {"$set": {**fields, "updated_at": utcnow()}},
            return_document=ReturnDocument.AFTER,
        )
        return User.model_validate(doc) if doc else None
