"""Creates the indexes every collection relies on. Runs once at startup.

create_index is idempotent: if an identical index exists MongoDB does nothing,
so this is safe to run on every boot. Add a collection's indexes here in the
same change that introduces the collection.
"""

import logging

from pymongo import ASCENDING, DESCENDING, IndexModel
from pymongo.asynchronous.database import AsyncDatabase

from app.db import collections
from app.modules.notifications.models import KEEP_FOR

logger = logging.getLogger(__name__)

INDEXES: dict[str, list[IndexModel]] = {
    collections.USERS: [
        IndexModel(
            [("firebase_uid", ASCENDING)],
            unique=True,
            name="uniq_firebase_uid",
            # Accounts from before Firebase have no uid; don't let them clash with each other.
            partialFilterExpression={"firebase_uid": {"$type": "string"}},
        ),
        IndexModel([("email", ASCENDING)], unique=True, name="uniq_email"),
        IndexModel(
            [("username", ASCENDING)],
            unique=True,
            name="uniq_chosen_username",
            # Any number of users may not have chosen a username yet.
            partialFilterExpression={"username": {"$type": "string"}},
        ),
    ],
    collections.WATCH_HISTORY: [
        IndexModel(
            [("user_id", ASCENDING), ("media_type", ASCENDING), ("tmdb_id", ASCENDING)],
            unique=True,
            name="uniq_user_title",
        ),
        # Serves "newest first" listing and trimming to the most recent N.
        IndexModel([("user_id", ASCENDING), ("last_watched_at", DESCENDING)], name="user_recent"),
    ],
    collections.LIBRARY_ITEMS: [
        IndexModel(
            [
                ("user_id", ASCENDING),
                ("list", ASCENDING),
                ("media_type", ASCENDING),
                ("tmdb_id", ASCENDING),
            ],
            unique=True,
            name="uniq_user_list_title",
        ),
        # Serves list pages (newest first) and the per-list count.
        IndexModel(
            [("user_id", ASCENDING), ("list", ASCENDING), ("added_at", DESCENDING)],
            name="user_list_recent",
        ),
        # Serves the status lookup: which lists hold one title.
        IndexModel(
            [("user_id", ASCENDING), ("media_type", ASCENDING), ("tmdb_id", ASCENDING)],
            name="user_title",
        ),
    ],
    collections.COMMENTS: [
        # A title's (or episode's) top-level comments, newest first and top first.
        IndexModel(
            [
                ("media_type", ASCENDING),
                ("tmdb_id", ASCENDING),
                ("season", ASCENDING),
                ("episode", ASCENDING),
                ("parent_id", ASCENDING),
                ("created_at", DESCENDING),
                ("_id", DESCENDING),
            ],
            name="title_newest",
        ),
        IndexModel(
            [
                ("media_type", ASCENDING),
                ("tmdb_id", ASCENDING),
                ("season", ASCENDING),
                ("episode", ASCENDING),
                ("parent_id", ASCENDING),
                ("like_count", DESCENDING),
                ("_id", DESCENDING),
            ],
            name="title_top",
        ),
        IndexModel([("parent_id", ASCENDING), ("created_at", ASCENDING)], name="replies"),
        # Community feed across titles.
        IndexModel([("parent_id", ASCENDING), ("created_at", DESCENDING)], name="recent"),
        IndexModel([("user_id", ASCENDING)], name="author"),
        # Admin moderation queue.
        IndexModel([("report_count", DESCENDING)], name="reported"),
    ],
    collections.COMMENT_REPORTS: [
        IndexModel(
            [("comment_id", ASCENDING), ("user_id", ASCENDING)], unique=True, name="uniq_report"
        ),
        IndexModel([("user_id", ASCENDING), ("comment_id", ASCENDING)], name="user_reports"),
    ],
    collections.COMMENT_LIKES: [
        IndexModel(
            [("comment_id", ASCENDING), ("user_id", ASCENDING)], unique=True, name="uniq_like"
        ),
        # "Which of these comments did I like?"
        IndexModel([("user_id", ASCENDING), ("comment_id", ASCENDING)], name="user_likes"),
    ],
    collections.NOTIFICATIONS: [
        # The bell: announcements (user_id null) and one user's own, newest first.
        IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="user_recent"),
        IndexModel(
            [("created_at", ASCENDING)],
            name="expire",
            expireAfterSeconds=int(KEEP_FOR.total_seconds()),
        ),
    ],
    collections.STREAMING_SERVERS: [
        IndexModel([("key", ASCENDING)], unique=True, name="uniq_key"),
        IndexModel([("enabled", ASCENDING), ("priority", ASCENDING)], name="enabled_priority"),
    ],
}


# Replaced by another index above. They must go, or their old rules still apply.
OBSOLETE_INDEXES = {collections.USERS: ["uniq_username"]}


async def ensure_indexes(db: AsyncDatabase) -> None:
    for collection_name, names in OBSOLETE_INDEXES.items():
        existing = await db[collection_name].index_information()
        for name in set(names) & set(existing):
            await db[collection_name].drop_index(name)
            logger.info("Dropped old index '%s' on '%s'", name, collection_name)

    for collection_name, indexes in INDEXES.items():
        created = await db[collection_name].create_indexes(indexes)
        logger.debug("Indexes ready on '%s': %s", collection_name, created)
    logger.info("Indexes ensured for %d collection(s)", len(INDEXES))
