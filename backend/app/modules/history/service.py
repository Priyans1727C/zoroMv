"""Continue watching for signed-in users.

Guests keep their history in localStorage. When they sign up or log in, the
frontend sends it to import_items(), which merges it into the account: for each
title, whichever side watched it more recently wins. Either way the list is
capped at MAX_HISTORY_ITEMS, oldest dropped first.
"""

import logging
from datetime import datetime
from typing import Any

from bson import ObjectId
from pydantic import ValidationError

from app.common.types import MediaType, episode_fields_error
from app.common.utils import utcnow
from app.core.exceptions import BadRequestError
from app.modules.history.models import MAX_HISTORY_ITEMS, HistoryEntry
from app.modules.history.repository import HistoryRepository, TitleKey
from app.modules.history.schemas import (
    HistoryImportItem,
    HistoryImportOut,
    HistoryProgress,
    InvalidImportItem,
)

logger = logging.getLogger(__name__)

# Fields copied from a request into the stored document (the key and times are set separately).
_SNAPSHOT_FIELDS = set(HistoryProgress.model_fields)


class HistoryService:
    def __init__(self, repository: HistoryRepository) -> None:
        self.repository = repository

    async def list_recent(self, user_id: ObjectId, limit: int) -> list[HistoryEntry]:
        return await self.repository.list_recent(user_id, limit)

    async def record(
        self,
        user_id: ObjectId,
        media_type: MediaType,
        tmdb_id: int,
        progress: HistoryProgress,
    ) -> HistoryEntry:
        if error := episode_fields_error(media_type, progress.season, progress.episode):
            raise BadRequestError(error)

        entry = await self.repository.upsert(
            user_id, (media_type, tmdb_id), progress.model_dump(), watched_at=utcnow()
        )
        await self.repository.trim(user_id, keep=MAX_HISTORY_ITEMS)
        return entry

    async def remove(self, user_id: ObjectId, media_type: MediaType, tmdb_id: int) -> None:
        await self.repository.delete(user_id, (media_type, tmdb_id))

    async def clear(self, user_id: ObjectId) -> None:
        await self.repository.delete_all(user_id)

    async def import_items(
        self, user_id: ObjectId, raw_items: list[dict[str, Any]]
    ) -> HistoryImportOut:
        valid, invalid = self._validate(raw_items)
        latest = self._newest_per_title(valid)

        existing = await self.repository.last_watched(user_id, list(latest))
        to_write = [
            (key, item.model_dump(include=_SNAPSHOT_FIELDS), item.last_watched_at)
            for key, item in latest.items()
            if key not in existing or item.last_watched_at > existing[key]
        ]

        await self.repository.bulk_upsert(user_id, to_write)
        await self.repository.trim(user_id, keep=MAX_HISTORY_ITEMS)

        result = HistoryImportOut(
            imported=len(to_write),
            skipped_older=len(latest) - len(to_write),
            invalid=invalid,
        )
        logger.info(
            "History import for %s: %d imported, %d older, %d invalid",
            user_id,
            result.imported,
            result.skipped_older,
            len(invalid),
        )
        return result

    # ---------------------------------------------------------------- helpers

    @staticmethod
    def _validate(
        raw_items: list[dict[str, Any]],
    ) -> tuple[list[HistoryImportItem], list[InvalidImportItem]]:
        valid: list[HistoryImportItem] = []
        invalid: list[InvalidImportItem] = []
        now = utcnow()

        for index, raw in enumerate(raw_items):
            try:
                item = HistoryImportItem.model_validate(raw)
            except ValidationError as exc:
                errors = [
                    f"{'.'.join(map(str, e['loc'])) or 'item'}: {e['msg']}" for e in exc.errors()
                ]
                invalid.append(InvalidImportItem(index=index, errors=errors))
                continue

            # A clock set in the future must not pin an item to the top of the list forever.
            if item.last_watched_at > now:
                item = item.model_copy(update={"last_watched_at": now})
            valid.append(item)

        return valid, invalid

    @staticmethod
    def _newest_per_title(items: list[HistoryImportItem]) -> dict[TitleKey, HistoryImportItem]:
        """The same title may appear more than once; keep its most recent entry."""
        latest: dict[TitleKey, HistoryImportItem] = {}
        for item in items:
            key = (item.media_type, item.tmdb_id)
            current: datetime | None = latest[key].last_watched_at if key in latest else None
            if current is None or item.last_watched_at > current:
                latest[key] = item
        return latest
