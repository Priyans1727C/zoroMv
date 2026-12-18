"""Refresh token persistence (the refresh_tokens collection).

Each login starts a *family*: the chain of tokens one device gets by refreshing.
Documents hold only a SHA-256 hash of the token. A TTL index on `expires_at`
lets MongoDB delete expired tokens on its own.
"""

from datetime import datetime
from typing import Any

from bson import ObjectId
from pymongo import ReturnDocument
from pymongo.asynchronous.database import AsyncDatabase

from app.common.utils import utcnow
from app.db import collections


class RefreshTokenRepository:
    def __init__(self, db: AsyncDatabase) -> None:
        self.collection = db[collections.REFRESH_TOKENS]

    async def create(
        self,
        *,
        user_id: ObjectId,
        family_id: str,
        token_hash: str,
        expires_at: datetime,
        user_agent: str | None,
        ip: str | None,
    ) -> None:
        await self.collection.insert_one(
            {
                "user_id": user_id,
                "family_id": family_id,
                "token_hash": token_hash,
                "expires_at": expires_at,
                "created_at": utcnow(),
                "revoked_at": None,
                "replaced_by": None,
                "user_agent": user_agent,
                "ip": ip,
            }
        )

    async def rotate(self, token_hash: str, new_token_hash: str) -> dict[str, Any] | None:
        """Atomically mark an unrevoked token as used and return it (as it was before).

        Returns None if the token doesn't exist or was already revoked. Because this is
        a single find-and-update, two concurrent refreshes can't both succeed.
        """
        return await self.collection.find_one_and_update(
            {"token_hash": token_hash, "revoked_at": None},
            {"$set": {"revoked_at": utcnow(), "replaced_by": new_token_hash}},
            return_document=ReturnDocument.BEFORE,
        )

    async def get(self, token_hash: str) -> dict[str, Any] | None:
        return await self.collection.find_one({"token_hash": token_hash})

    async def revoke_all_for_user(self, user_id: ObjectId) -> int:
        result = await self.collection.update_many(
            {"user_id": user_id, "revoked_at": None}, {"$set": {"revoked_at": utcnow()}}
        )
        return result.modified_count

    async def revoke_family(self, family_id: str) -> int:
        result = await self.collection.update_many(
            {"family_id": family_id, "revoked_at": None}, {"$set": {"revoked_at": utcnow()}}
        )
        return result.modified_count
