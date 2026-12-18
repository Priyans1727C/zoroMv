"""HistoryService rules against an in-memory repository."""

from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from bson import ObjectId

from app.common.types import MediaType
from app.common.utils import utcnow
from app.core.exceptions import BadRequestError
from app.modules.history.models import MAX_HISTORY_ITEMS, HistoryEntry
from app.modules.history.schemas import HistoryImportItem, HistoryProgress
from app.modules.history.service import HistoryService

USER = ObjectId()
MOVIE, TV = MediaType.MOVIE, MediaType.TV


class FakeHistory:
    def __init__(self) -> None:
        self.rows: dict[tuple, dict[str, Any]] = {}

    def _store(self, user_id, key, fields, watched_at) -> dict[str, Any]:
        row_key = (user_id, *key)
        now = utcnow()
        row = self.rows.get(row_key) or {
            "_id": ObjectId(),
            "user_id": user_id,
            "media_type": key[0],
            "tmdb_id": key[1],
            "created_at": now,
        }
        row.update(fields, last_watched_at=watched_at, updated_at=now)
        self.rows[row_key] = row
        return row

    async def list_recent(self, user_id, limit):
        rows = [r for (uid, *_), r in self.rows.items() if uid == user_id]
        rows.sort(key=lambda r: r["last_watched_at"], reverse=True)
        return [HistoryEntry.model_validate(r) for r in rows[:limit]]

    async def upsert(self, user_id, key, fields, watched_at):
        return HistoryEntry.model_validate(self._store(user_id, key, fields, watched_at))

    async def last_watched(self, user_id, keys):
        return {
            k: self.rows[(user_id, *k)]["last_watched_at"]
            for k in keys
            if (user_id, *k) in self.rows
        }

    async def bulk_upsert(self, user_id, entries):
        for key, fields, watched_at in entries:
            self._store(user_id, key, fields, watched_at)
        return len(entries)

    async def delete(self, user_id, key):
        self.rows.pop((user_id, *key), None)

    async def delete_all(self, user_id):
        for row_key in [k for k in self.rows if k[0] == user_id]:
            del self.rows[row_key]

    async def trim(self, user_id, keep):
        recent = await self.list_recent(user_id, len(self.rows))
        for entry in recent[keep:]:
            del self.rows[(user_id, entry.media_type, entry.tmdb_id)]


@pytest.fixture
def repo() -> FakeHistory:
    return FakeHistory()


@pytest.fixture
def service(repo: FakeHistory) -> HistoryService:
    return HistoryService(repo)  # type: ignore[arg-type]


def progress(**extra: Any) -> HistoryProgress:
    return HistoryProgress(title="Arcane", **extra)


def item(tmdb_id: int, watched: datetime | int, media_type: str = "movie", **extra: Any) -> dict:
    return {
        "media_type": media_type,
        "tmdb_id": tmdb_id,
        "title": f"Title {tmdb_id}",
        "last_watched_at": watched,
        **extra,
    }


# ------------------------------------------------------------------ record


async def test_record_moves_the_title_to_the_top(service: HistoryService) -> None:
    await service.record(USER, MOVIE, 550, HistoryProgress(title="Fight Club"))
    await service.record(USER, TV, 94605, progress(season=1, episode=3))

    entries = await service.list_recent(USER, 50)

    assert [e.tmdb_id for e in entries] == [94605, 550]
    assert (entries[0].season, entries[0].episode) == (1, 3)


async def test_watching_another_episode_updates_the_same_entry(service: HistoryService) -> None:
    await service.record(USER, TV, 94605, progress(season=1, episode=3))
    await service.record(USER, TV, 94605, progress(season=1, episode=4))

    entries = await service.list_recent(USER, 50)

    assert len(entries) == 1
    assert entries[0].episode == 4


@pytest.mark.parametrize(
    ("media_type", "fields"),
    [(TV, {}), (TV, {"season": 1}), (MOVIE, {"season": 1, "episode": 1})],
)
async def test_episode_fields_must_match_media_type(
    service: HistoryService, media_type: MediaType, fields: dict
) -> None:
    with pytest.raises(BadRequestError):
        await service.record(USER, media_type, 1, progress(**fields))


async def test_history_is_capped(service: HistoryService) -> None:
    for tmdb_id in range(1, MAX_HISTORY_ITEMS + 6):
        await service.record(USER, MOVIE, tmdb_id, progress())

    entries = await service.list_recent(USER, 100)

    assert len(entries) == MAX_HISTORY_ITEMS
    assert entries[-1].tmdb_id == 6  # the five oldest were dropped


async def test_users_are_isolated(service: HistoryService) -> None:
    other = ObjectId()
    await service.record(USER, MOVIE, 550, progress())

    assert await service.list_recent(other, 50) == []
    await service.clear(other)
    assert len(await service.list_recent(USER, 50)) == 1


# ------------------------------------------------------------------ import


async def test_import_into_an_empty_account(service: HistoryService) -> None:
    now = utcnow()
    result = await service.import_items(
        USER,
        [
            item(550, now - timedelta(hours=2)),
            item(94605, now - timedelta(hours=1), media_type="tv", season=2, episode=1),
        ],
    )

    assert (result.imported, result.skipped_older, result.invalid) == (2, 0, [])
    assert [e.tmdb_id for e in await service.list_recent(USER, 50)] == [94605, 550]


async def test_import_keeps_whichever_watch_is_newer(service: HistoryService) -> None:
    await service.record(USER, TV, 94605, progress(season=2, episode=5))  # watched just now
    old = utcnow() - timedelta(days=3)

    result = await service.import_items(
        USER,
        [
            item(94605, old, media_type="tv", season=1, episode=1),  # older: ignored
            item(550, old),  # new title: imported
        ],
    )

    assert (result.imported, result.skipped_older) == (1, 1)
    arcane = (await service.list_recent(USER, 50))[0]
    assert (arcane.tmdb_id, arcane.season, arcane.episode) == (94605, 2, 5)


async def test_import_deduplicates_titles(service: HistoryService) -> None:
    now = utcnow()
    result = await service.import_items(
        USER,
        [
            item(1, now - timedelta(hours=5), media_type="tv", season=1, episode=1),
            item(1, now - timedelta(hours=1), media_type="tv", season=1, episode=9),
        ],
    )

    entries = await service.list_recent(USER, 50)
    assert result.imported == 1
    assert len(entries) == 1 and entries[0].episode == 9


async def test_invalid_items_are_skipped_and_reported(service: HistoryService) -> None:
    now = utcnow()
    result = await service.import_items(
        USER,
        [
            item(550, now),
            item(1, now, media_type="tv"),  # no season/episode
            {"tmdb_id": "abc"},  # garbage
            item(2, now, poster_path="https://evil.example/x.jpg"),  # URL instead of TMDB path
        ],
    )

    assert result.imported == 1
    assert [i.index for i in result.invalid] == [1, 2, 3]
    assert any("season" in e for e in result.invalid[0].errors)


async def test_future_timestamps_are_clamped(service: HistoryService) -> None:
    await service.import_items(USER, [item(550, utcnow() + timedelta(days=365))])

    entry = (await service.list_recent(USER, 50))[0]
    assert entry.last_watched_at <= utcnow()


def test_import_accepts_javascript_timestamps() -> None:
    parsed = HistoryImportItem.model_validate(item(550, 1_766_000_000_000))  # Date.now() in ms

    assert parsed.last_watched_at == datetime.fromtimestamp(1_766_000_000, UTC)


def test_naive_iso_timestamps_are_treated_as_utc() -> None:
    parsed = HistoryImportItem.model_validate(item(550, "2026-12-18T10:00:00"))

    assert parsed.last_watched_at.tzinfo is not None
