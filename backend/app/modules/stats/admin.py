"""GET /admin/stats: the numbers on the admin page's overview."""

from datetime import datetime, timedelta

from fastapi import APIRouter
from pymongo.asynchronous.database import AsyncDatabase

from app.api.deps import DbDep
from app.common.schemas import APIModel
from app.common.types import MediaType
from app.common.utils import utcnow
from app.db import collections
from app.modules.auth.dependencies import AdminOnly

router = APIRouter(prefix="/admin/stats", tags=["admin"], dependencies=[AdminOnly])

RECENT = timedelta(days=7)
TOP_TITLES_WINDOW = timedelta(days=30)
TOP_TITLES = 8


class WatchedTitle(APIModel):
    media_type: MediaType
    tmdb_id: int
    title: str
    poster_path: str | None
    viewers: int


class StatsOut(APIModel):
    users: int
    new_users: int  # in the last 7 days
    blocked_users: int
    comments: int
    new_comments: int  # in the last 7 days
    reported_comments: int
    servers: int
    enabled_servers: int
    # Signed-in viewers in the last 30 days; guests' history stays in their browser.
    most_watched: list[WatchedTitle]


async def _most_watched(db: AsyncDatabase, since: datetime) -> list[WatchedTitle]:
    # watch_history holds one document per user and title, so documents = viewers.
    pipeline = [
        {"$match": {"last_watched_at": {"$gte": since}}},
        {
            "$group": {
                "_id": {"media_type": "$media_type", "tmdb_id": "$tmdb_id"},
                "title": {"$first": "$title"},
                "poster_path": {"$first": "$poster_path"},
                "viewers": {"$sum": 1},
                "last": {"$max": "$last_watched_at"},
            }
        },
        {"$sort": {"viewers": -1, "last": -1}},
        {"$limit": TOP_TITLES},
    ]
    cursor = await db[collections.WATCH_HISTORY].aggregate(pipeline)
    return [WatchedTitle(**row["_id"], **row) for row in await cursor.to_list()]


@router.get("", response_model=StatsOut, summary="Counts and the most watched titles")
async def read_stats(db: DbDep) -> StatsOut:
    now = utcnow()
    recent = {"created_at": {"$gte": now - RECENT}}
    live = {"deleted_at": None}
    users = db[collections.USERS]
    comments = db[collections.COMMENTS]
    servers = db[collections.STREAMING_SERVERS]
    return StatsOut(
        users=await users.count_documents({}),
        new_users=await users.count_documents(recent),
        blocked_users=await users.count_documents({"is_active": False}),
        comments=await comments.count_documents(live),
        new_comments=await comments.count_documents({**live, **recent}),
        reported_comments=await comments.count_documents({**live, "report_count": {"$gt": 0}}),
        servers=await servers.count_documents({}),
        enabled_servers=await servers.count_documents({"enabled": True}),
        most_watched=await _most_watched(db, now - TOP_TITLES_WINDOW),
    )
