"""LibraryService rules against an in-memory repository, plus the request schema."""

from typing import Any

import pytest
from bson import ObjectId
from pydantic import ValidationError

from app.common.pagination import PageParams
from app.common.types import MediaType
from app.common.utils import utcnow
from app.core.exceptions import ConflictError
from app.modules.library import service as library_service
from app.modules.library.models import LibraryItem, LibraryList
from app.modules.library.schemas import LibrarySnapshot, TitleRef
from app.modules.library.service import LibraryService

USER, OTHER = ObjectId(), ObjectId()
MOVIE, TV = MediaType.MOVIE, MediaType.TV
WATCHLIST, FAVOURITES = LibraryList.WATCHLIST, LibraryList.FAVOURITES


class FakeLibrary:
    def __init__(self) -> None:
        self.rows: dict[tuple, dict[str, Any]] = {}
        self._tick = 0

    def _mine(self, user_id, library_list, media_type=None):
        return [
            r
            for (uid, lst, mt, _), r in self.rows.items()
            if uid == user_id and lst == library_list and (media_type is None or mt == media_type)
        ]

    async def list_page(self, user_id, library_list, *, media_type, skip, limit):
        rows = sorted(
            self._mine(user_id, library_list, media_type), key=lambda r: r["_seq"], reverse=True
        )
        return [LibraryItem.model_validate(r) for r in rows[skip : skip + limit]], len(rows)

    async def count(self, user_id, library_list):
        return len(self._mine(user_id, library_list))

    async def exists(self, user_id, library_list, media_type, tmdb_id):
        return (user_id, library_list, media_type, tmdb_id) in self.rows

    async def upsert(self, user_id, library_list, media_type, tmdb_id, snapshot):
        key = (user_id, library_list, media_type, tmdb_id)
        now = utcnow()
        if key not in self.rows:
            self._tick += 1
            self.rows[key] = {
                "_id": ObjectId(),
                "user_id": user_id,
                "list": library_list,
                "media_type": media_type,
                "tmdb_id": tmdb_id,
                "added_at": now,
                "_seq": self._tick,
            }
        self.rows[key].update(snapshot, updated_at=now)
        return LibraryItem.model_validate(self.rows[key])

    async def delete(self, user_id, library_list, media_type, tmdb_id):
        self.rows.pop((user_id, library_list, media_type, tmdb_id), None)

    async def lists_containing_many(self, user_id, titles):
        found: dict = {}
        for uid, lst, mt, tid in self.rows:
            if uid == user_id and (mt, tid) in titles:
                found.setdefault((mt, tid), set()).add(lst)
        return found

    async def lists_containing(self, user_id, media_type, tmdb_id):
        return {
            lst
            for (uid, lst, mt, tid) in self.rows
            if uid == user_id and mt == media_type and tid == tmdb_id
        }


@pytest.fixture
def repo() -> FakeLibrary:
    return FakeLibrary()


@pytest.fixture
def service(repo: FakeLibrary) -> LibraryService:
    return LibraryService(repo)  # type: ignore[arg-type]


def snap(title: str = "Fight Club", **fields: Any) -> LibrarySnapshot:
    return LibrarySnapshot(title=title, **fields)


async def test_add_is_idempotent_and_keeps_added_at(service: LibraryService) -> None:
    first = await service.add(USER, WATCHLIST, MOVIE, 550, snap(year=1999))
    again = await service.add(USER, WATCHLIST, MOVIE, 550, snap(year=1999, rating=8.4))

    assert again.added_at == first.added_at
    assert again.rating == 8.4
    page = await service.list_items(USER, WATCHLIST, PageParams())
    assert page.total == 1


async def test_lists_are_independent_and_status_reports_both(service: LibraryService) -> None:
    await service.add(USER, WATCHLIST, TV, 94605, snap("Arcane"))
    assert (await service.status(USER, TV, 94605)).model_dump() == {
        "watchlist": True,
        "favourites": False,
    }

    await service.add(USER, FAVOURITES, TV, 94605, snap("Arcane"))
    assert (await service.status(USER, TV, 94605)).model_dump() == {
        "watchlist": True,
        "favourites": True,
    }

    await service.remove(USER, WATCHLIST, TV, 94605)
    assert (await service.status(USER, TV, 94605)).watchlist is False
    assert (await service.status(USER, TV, 94605)).favourites is True


async def test_same_id_different_media_type_are_different_titles(service: LibraryService) -> None:
    await service.add(USER, FAVOURITES, MOVIE, 100, snap("A movie"))
    assert (await service.status(USER, TV, 100)).favourites is False


async def test_remove_missing_is_not_an_error(service: LibraryService) -> None:
    await service.remove(USER, WATCHLIST, MOVIE, 1)


async def test_users_are_isolated(service: LibraryService) -> None:
    await service.add(USER, WATCHLIST, MOVIE, 550, snap())
    assert (await service.list_items(OTHER, WATCHLIST, PageParams())).total == 0
    assert (await service.status(OTHER, MOVIE, 550)).watchlist is False


async def test_list_is_newest_first_paginated_and_filterable(service: LibraryService) -> None:
    for i in range(1, 6):
        await service.add(USER, WATCHLIST, MOVIE if i % 2 else TV, i, snap(f"Title {i}"))

    page1 = await service.list_items(USER, WATCHLIST, PageParams(page=1, limit=2))
    page3 = await service.list_items(USER, WATCHLIST, PageParams(page=3, limit=2))
    assert [i.tmdb_id for i in page1.items] == [5, 4]
    assert [i.tmdb_id for i in page3.items] == [1]
    assert (page1.total, page1.total_pages) == (5, 3)

    movies = await service.list_items(USER, WATCHLIST, PageParams(), media_type=MOVIE)
    assert [i.tmdb_id for i in movies.items] == [5, 3, 1]


async def test_full_list_rejects_new_titles_but_allows_updates(
    service: LibraryService, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(library_service, "MAX_ITEMS_PER_LIST", 2)
    await service.add(USER, WATCHLIST, MOVIE, 1, snap("One"))
    await service.add(USER, WATCHLIST, MOVIE, 2, snap("Two"))

    with pytest.raises(ConflictError) as exc:
        await service.add(USER, WATCHLIST, MOVIE, 3, snap("Three"))
    assert exc.value.details == {"list": "watchlist", "limit": 2}

    await service.add(USER, WATCHLIST, MOVIE, 2, snap("Two, renamed"))  # already saved: fine
    await service.add(USER, FAVOURITES, MOVIE, 3, snap("Three"))  # other list: own limit


@pytest.mark.parametrize(
    "fields",
    [
        {"title": ""},
        {"title": "x", "poster_path": "https://evil.example/a.jpg"},
        {"title": "x", "rating": 11},
        {"title": "x", "year": 1500},
        {"title": "x", "genres": ["g"] * 11},
        {"title": "x", "unknown": 1},
    ],
)
def test_snapshot_rejects_bad_input(fields: dict[str, Any]) -> None:
    with pytest.raises(ValidationError):
        LibrarySnapshot(**fields)


async def test_status_many_keeps_order_and_collapses_duplicates(service: LibraryService) -> None:
    await service.add(USER, WATCHLIST, MOVIE, 550, snap())
    await service.add(USER, FAVOURITES, TV, 94605, snap("Arcane"))
    refs = [
        TitleRef(media_type=TV, tmdb_id=94605),
        TitleRef(media_type=MOVIE, tmdb_id=550),
        TitleRef(media_type=MOVIE, tmdb_id=1),
        TitleRef(media_type=MOVIE, tmdb_id=550),
    ]
    result = await service.status_many(USER, refs)
    assert [(r.tmdb_id, r.watchlist, r.favourites) for r in result] == [
        (94605, False, True),
        (550, True, False),
        (1, False, False),
    ]
    assert all(not r.watchlist for r in await service.status_many(OTHER, refs))
