"""Data access for comments and comment_likes."""

import base64
import json
import re
from datetime import datetime
from typing import Any

from bson import ObjectId
from bson.errors import InvalidId
from pymongo import ASCENDING, DESCENDING, ReturnDocument
from pymongo.asynchronous.database import AsyncDatabase
from pymongo.errors import DuplicateKeyError

from app.common.types import MediaType
from app.common.utils import utcnow
from app.core.exceptions import BadRequestError
from app.db import collections
from app.modules.comments.models import AUTO_HIDE_REPORTS, Comment
from app.modules.comments.schemas import CommentSort


def encode_cursor(value: Any, comment_id: ObjectId) -> str:
    raw = json.dumps([value, str(comment_id)], default=str).encode()
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def decode_cursor(cursor: str, sort: CommentSort | None) -> tuple[Any, ObjectId]:
    try:
        raw = base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4))
        value, comment_id = json.loads(raw)
        value = int(value) if sort is CommentSort.TOP else datetime.fromisoformat(value)
        return value, ObjectId(comment_id)
    except (ValueError, TypeError, InvalidId, json.JSONDecodeError) as exc:
        raise BadRequestError("Invalid cursor") from exc


class CommentRepository:
    def __init__(self, db: AsyncDatabase) -> None:
        self.comments = db[collections.COMMENTS]
        self.likes = db[collections.COMMENT_LIKES]
        self.reports = db[collections.COMMENT_REPORTS]

    # ------------------------------------------------------------- reading

    async def get(self, comment_id: ObjectId) -> Comment | None:
        doc = await self.comments.find_one({"_id": comment_id})
        return Comment.model_validate(doc) if doc else None

    async def get_visible(self, comment_ids: set[ObjectId]) -> dict[ObjectId, Comment]:
        """Those of these comments that viewers can see, keyed by id."""
        if not comment_ids:
            return {}
        cursor = self.comments.find(
            {"_id": {"$in": list(comment_ids)}, "deleted_at": None, "hidden": {"$ne": True}}
        )
        return {doc["_id"]: Comment.model_validate(doc) for doc in await cursor.to_list()}

    async def list_top_level(
        self,
        media_type: MediaType,
        tmdb_id: int,
        season: int | None,
        episode: int | None,
        *,
        sort: CommentSort,
        cursor: str | None,
        limit: int,
    ) -> tuple[list[Comment], str | None]:
        query: dict[str, Any] = {
            "media_type": media_type.value,
            "tmdb_id": tmdb_id,
            "season": season,
            "episode": episode,
            "parent_id": None,
            "hidden": {"$ne": True},
            # Deleted comments stay only as placeholders for threads with replies.
            "$or": [{"deleted_at": None}, {"reply_count": {"$gt": 0}}],
        }
        field = "like_count" if sort is CommentSort.TOP else "created_at"
        return await self._page(query, field, DESCENDING, sort, cursor, limit)

    async def list_replies(
        self, parent_id: ObjectId, *, cursor: str | None, limit: int
    ) -> tuple[list[Comment], str | None]:
        query = {"parent_id": parent_id, "deleted_at": None, "hidden": {"$ne": True}}
        # Replies read as a conversation: oldest first.
        return await self._page(query, "created_at", ASCENDING, None, cursor, limit)

    async def list_recent(
        self, *, sort: CommentSort, since: datetime | None, limit: int
    ) -> list[Comment]:
        """Top-level, non-spoiler comments across all titles (community feed)."""
        query: dict[str, Any] = {
            "parent_id": None,
            "deleted_at": None,
            "spoiler": False,
            "hidden": {"$ne": True},
        }
        if since:
            query["created_at"] = {"$gte": since}
        order = (
            [("like_count", DESCENDING), ("_id", DESCENDING)]
            if sort is CommentSort.TOP
            else [("created_at", DESCENDING), ("_id", DESCENDING)]
        )
        cursor = self.comments.find(query).sort(order).limit(limit)
        return [Comment.model_validate(doc) for doc in await cursor.to_list()]

    async def _page(
        self,
        query: dict[str, Any],
        field: str,
        direction: int,
        sort: CommentSort | None,
        cursor: str | None,
        limit: int,
    ) -> tuple[list[Comment], str | None]:
        if cursor:
            value, last_id = decode_cursor(cursor, sort)
            op = "$lt" if direction == DESCENDING else "$gt"
            after = {"$or": [{field: {op: value}}, {field: value, "_id": {op: last_id}}]}
            query = {"$and": [query, after]}
        docs = (
            await self.comments.find(query)
            .sort([(field, direction), ("_id", direction)])
            .limit(limit + 1)  # one extra tells us whether there's a next page
            .to_list()
        )
        items = [Comment.model_validate(d) for d in docs[:limit]]
        next_cursor = None
        if len(docs) > limit:
            last = items[-1]
            value = last.like_count if field == "like_count" else last.created_at.isoformat()
            next_cursor = encode_cursor(value, last.id)
        return items, next_cursor

    async def liked_ids(self, user_id: ObjectId, comment_ids: list[ObjectId]) -> set[ObjectId]:
        if not comment_ids:
            return set()
        cursor = self.likes.find(
            {"user_id": user_id, "comment_id": {"$in": comment_ids}}, {"comment_id": 1}
        )
        return {doc["comment_id"] for doc in await cursor.to_list()}

    async def reported_ids(self, user_id: ObjectId, comment_ids: list[ObjectId]) -> set[ObjectId]:
        if not comment_ids:
            return set()
        cursor = self.reports.find(
            {"user_id": user_id, "comment_id": {"$in": comment_ids}}, {"comment_id": 1}
        )
        return {doc["comment_id"] for doc in await cursor.to_list()}

    # ------------------------------------------------------------- moderation

    async def add_report(
        self, comment_id: ObjectId, user_id: ObjectId, reason: str, note: str | None
    ) -> bool:
        """Record one user's report (once per user). Hides the comment at the threshold.

        Returns False if this user had already reported it.
        """
        try:
            await self.reports.insert_one(
                {
                    "comment_id": comment_id,
                    "user_id": user_id,
                    "reason": reason,
                    "note": note,
                    "created_at": utcnow(),
                }
            )
        except DuplicateKeyError:
            return False
        doc = await self.comments.find_one_and_update(
            {"_id": comment_id},
            {"$inc": {"report_count": 1}},
            projection={"report_count": 1},
            return_document=ReturnDocument.AFTER,
        )
        if doc and doc["report_count"] >= AUTO_HIDE_REPORTS:
            await self.comments.update_one({"_id": comment_id}, {"$set": {"hidden": True}})
        return True

    async def list_reported(self, limit: int) -> list[Comment]:
        cursor = (
            self.comments.find({"report_count": {"$gt": 0}, "deleted_at": None})
            .sort([("hidden", DESCENDING), ("report_count", DESCENDING), ("_id", DESCENDING)])
            .limit(limit)
        )
        return [Comment.model_validate(doc) for doc in await cursor.to_list()]

    async def search(
        self, text: str, user_id: ObjectId | None, *, skip: int, limit: int
    ) -> tuple[list[Comment], int]:
        """One page of every comment (replies and hidden ones too), newest first, plus the total."""
        query: dict[str, Any] = {"deleted_at": None}
        if text:
            contains = {"$regex": re.escape(text), "$options": "i"}
            query["$or"] = [{"text": contains}, {"title": contains}]
        if user_id:
            query["user_id"] = user_id
        cursor = (
            self.comments.find(query)
            .sort([("created_at", DESCENDING), ("_id", DESCENDING)])
            .skip(skip)
            .limit(limit)
        )
        comments = [Comment.model_validate(doc) for doc in await cursor.to_list()]
        return comments, await self.comments.count_documents(query)

    async def report_reasons(self, comment_ids: list[ObjectId]) -> dict[ObjectId, dict[str, int]]:
        if not comment_ids:
            return {}
        pipeline = [
            {"$match": {"comment_id": {"$in": comment_ids}}},
            {"$group": {"_id": {"c": "$comment_id", "r": "$reason"}, "n": {"$sum": 1}}},
        ]
        result: dict[ObjectId, dict[str, int]] = {}
        async for row in await self.reports.aggregate(pipeline):
            result.setdefault(row["_id"]["c"], {})[row["_id"]["r"]] = row["n"]
        return result

    async def clear_reports(self, comment_id: ObjectId) -> bool:
        """Dismiss all reports: un-hide the comment and reset its count."""
        await self.reports.delete_many({"comment_id": comment_id})
        result = await self.comments.update_one(
            {"_id": comment_id}, {"$set": {"report_count": 0, "hidden": False}}
        )
        return result.matched_count == 1

    # ------------------------------------------------------------- writing

    async def create(self, fields: dict[str, Any]) -> Comment:
        now = utcnow()
        doc = {
            **fields,
            "like_count": 0,
            "reply_count": 0,
            "created_at": now,
            "updated_at": now,
            "edited_at": None,
            "deleted_at": None,
            "report_count": 0,
            "hidden": False,
        }
        result = await self.comments.insert_one(doc)
        return Comment.model_validate({**doc, "_id": result.inserted_id})

    async def change_reply_count(self, parent_id: ObjectId, delta: int) -> None:
        await self.comments.update_one({"_id": parent_id}, {"$inc": {"reply_count": delta}})

    async def update(self, comment_id: ObjectId, fields: dict[str, Any]) -> Comment | None:
        doc = await self.comments.find_one_and_update(
            {"_id": comment_id, "deleted_at": None},
            {"$set": {**fields, "updated_at": utcnow()}},
            return_document=ReturnDocument.AFTER,
        )
        return Comment.model_validate(doc) if doc else None

    async def soft_delete(self, comment_id: ObjectId) -> bool:
        """Clear the text and mark deleted. False if it was already deleted."""
        now = utcnow()
        result = await self.comments.update_one(
            {"_id": comment_id, "deleted_at": None},
            {"$set": {"text": "", "spoiler": False, "deleted_at": now, "updated_at": now}},
        )
        return result.modified_count == 1

    async def add_like(self, comment_id: ObjectId, user_id: ObjectId) -> int:
        """Like once (idempotent). Returns the new like count."""
        try:
            await self.likes.insert_one(
                {"comment_id": comment_id, "user_id": user_id, "created_at": utcnow()}
            )
        except DuplicateKeyError:
            return await self._like_count(comment_id)
        return await self._inc_likes(comment_id, 1)

    async def remove_like(self, comment_id: ObjectId, user_id: ObjectId) -> int:
        result = await self.likes.delete_one({"comment_id": comment_id, "user_id": user_id})
        if result.deleted_count == 0:
            return await self._like_count(comment_id)
        return await self._inc_likes(comment_id, -1)

    async def _inc_likes(self, comment_id: ObjectId, delta: int) -> int:
        doc = await self.comments.find_one_and_update(
            {"_id": comment_id},
            {"$inc": {"like_count": delta}},
            projection={"like_count": 1},
            return_document=ReturnDocument.AFTER,
        )
        return max(doc["like_count"], 0) if doc else 0

    async def _like_count(self, comment_id: ObjectId) -> int:
        doc = await self.comments.find_one({"_id": comment_id}, {"like_count": 1})
        return doc["like_count"] if doc else 0
