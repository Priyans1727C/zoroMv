"""Data access for the notifications collection."""

from typing import Any

from bson import ObjectId
from pymongo import DESCENDING, ReturnDocument
from pymongo.asynchronous.database import AsyncDatabase

from app.common.utils import utcnow
from app.db import collections
from app.modules.notifications.models import Notification, NotificationKind

SENT_BY_ADMINS = {"kind": {"$ne": NotificationKind.REPLY.value}}
NEWEST = [("created_at", DESCENDING), ("_id", DESCENDING)]


class NotificationRepository:
    def __init__(self, db: AsyncDatabase) -> None:
        self.collection = db[collections.NOTIFICATIONS]

    async def list_for(self, user_id: ObjectId | None, limit: int) -> list[Notification]:
        """Announcements, plus this user's own notifications. Newest first."""
        audience = [None, user_id] if user_id else [None]
        cursor = self.collection.find({"user_id": {"$in": audience}}).sort(NEWEST).limit(limit)
        return [Notification.model_validate(doc) for doc in await cursor.to_list()]

    async def add_reply(self, user_id: ObjectId, comment_id: ObjectId) -> None:
        """Tell `user_id` that `comment_id` answers their comment."""
        await self.collection.insert_one(
            {
                "kind": NotificationKind.REPLY.value,
                "user_id": user_id,
                "comment_id": comment_id,
                "created_at": utcnow(),
            }
        )

    # ------------------------------------------------------------- sent by admins

    async def list_sent(self, *, skip: int, limit: int) -> tuple[list[Notification], int]:
        cursor = self.collection.find(SENT_BY_ADMINS).sort(NEWEST).skip(skip).limit(limit)
        items = [Notification.model_validate(doc) for doc in await cursor.to_list()]
        return items, await self.collection.count_documents(SENT_BY_ADMINS)

    async def send(self, fields: dict[str, Any]) -> Notification:
        """`user_id` in `fields` is the recipient, None for everyone."""
        doc = {**fields, "created_at": utcnow()}
        result = await self.collection.insert_one(doc)
        return Notification.model_validate({**doc, "_id": result.inserted_id})

    async def update_sent(
        self, notification_id: ObjectId, fields: dict[str, Any]
    ) -> Notification | None:
        """None if it doesn't exist, or if this would turn a message into an announcement."""
        is_message = fields["kind"] == NotificationKind.MESSAGE
        audience = {"$ne": None} if is_message else None
        doc = await self.collection.find_one_and_update(
            {"_id": notification_id, **SENT_BY_ADMINS, "user_id": audience},
            {"$set": fields},
            return_document=ReturnDocument.AFTER,
        )
        return Notification.model_validate(doc) if doc else None

    async def delete_sent(self, notification_id: ObjectId) -> bool:
        result = await self.collection.delete_one({"_id": notification_id, **SENT_BY_ADMINS})
        return result.deleted_count == 1
