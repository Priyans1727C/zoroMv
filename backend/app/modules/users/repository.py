"""Data access for the users collection."""

from typing import Any

from bson import ObjectId
from pymongo import ReturnDocument
from pymongo.asynchronous.database import AsyncDatabase

from app.common.utils import utcnow
from app.db import collections
from app.modules.users.models import User


class UserRepository:
    def __init__(self, db: AsyncDatabase) -> None:
        self.collection = db[collections.USERS]

    async def create(self, data: dict[str, Any]) -> User:
        """Insert a new user. Raises pymongo DuplicateKeyError on a taken email/username."""
        now = utcnow()
        doc = {**data, "created_at": now, "updated_at": now}
        result = await self.collection.insert_one(doc)
        return User.model_validate({**doc, "_id": result.inserted_id})

    async def get_by_id(self, user_id: str | ObjectId) -> User | None:
        if not ObjectId.is_valid(user_id):
            return None
        doc = await self.collection.find_one({"_id": ObjectId(user_id)})
        return User.model_validate(doc) if doc else None

    async def get_public_profiles(self, user_ids: set[ObjectId]) -> dict[ObjectId, dict[str, Any]]:
        """Public fields (username, display name, avatar) for many users, keyed by id."""
        if not user_ids:
            return {}
        cursor = self.collection.find(
            {"_id": {"$in": list(user_ids)}},
            {"username": 1, "display_name": 1, "avatar_url": 1},
        )
        return {doc["_id"]: doc for doc in await cursor.to_list()}

    async def get_by_email(self, email: str) -> User | None:
        doc = await self.collection.find_one({"email": email.lower()})
        return User.model_validate(doc) if doc else None

    async def update(self, user_id: ObjectId, fields: dict[str, Any]) -> User | None:
        """$set the given fields (dotted paths allowed) and return the updated user."""
        doc = await self.collection.find_one_and_update(
            {"_id": user_id},
            {"$set": {**fields, "updated_at": utcnow()}},
            return_document=ReturnDocument.AFTER,
        )
        return User.model_validate(doc) if doc else None

    async def bump_session_version(
        self, user_id: ObjectId, fields: dict[str, Any] | None = None
    ) -> User | None:
        """Invalidate all access tokens (optionally $set other fields in the same write)."""
        doc = await self.collection.find_one_and_update(
            {"_id": user_id},
            {"$inc": {"session_version": 1}, "$set": {**(fields or {}), "updated_at": utcnow()}},
            return_document=ReturnDocument.AFTER,
        )
        return User.model_validate(doc) if doc else None

    async def record_login(self, user_id: ObjectId, *, new_password_hash: str | None) -> None:
        fields: dict[str, Any] = {"last_login_at": utcnow()}
        if new_password_hash:
            fields["password_hash"] = new_password_hash
        await self.collection.update_one({"_id": user_id}, {"$set": fields})
