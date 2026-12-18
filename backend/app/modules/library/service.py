"""My List and Favourites for signed-in users.

Guests have no library: the frontend shows the buttons and asks them to sign in.
Adding is idempotent (adding twice keeps one entry and its original added_at),
and removing something that isn't there is not an error.
"""

import logging

from bson import ObjectId

from app.common.pagination import PageParams, paginate
from app.common.schemas import Page
from app.common.types import MediaType
from app.core.exceptions import ConflictError
from app.modules.library.models import MAX_ITEMS_PER_LIST, LibraryItem, LibraryList
from app.modules.library.repository import LibraryRepository
from app.modules.library.schemas import (
    LibraryItemOut,
    LibrarySnapshot,
    LibraryStatusItem,
    LibraryStatusOut,
    TitleRef,
)

logger = logging.getLogger(__name__)

_LIST_LABELS = {LibraryList.WATCHLIST: "My List", LibraryList.FAVOURITES: "Favourites"}


class LibraryService:
    def __init__(self, repository: LibraryRepository) -> None:
        self.repository = repository

    async def list_items(
        self,
        user_id: ObjectId,
        library_list: LibraryList,
        params: PageParams,
        media_type: MediaType | None = None,
    ) -> Page[LibraryItemOut]:
        items, total = await self.repository.list_page(
            user_id, library_list, media_type=media_type, skip=params.skip, limit=params.limit
        )
        return paginate([LibraryItemOut.model_validate(i) for i in items], total, params)

    async def add(
        self,
        user_id: ObjectId,
        library_list: LibraryList,
        media_type: MediaType,
        tmdb_id: int,
        snapshot: LibrarySnapshot,
    ) -> LibraryItem:
        already_saved = await self.repository.exists(user_id, library_list, media_type, tmdb_id)
        if not already_saved and (
            await self.repository.count(user_id, library_list) >= MAX_ITEMS_PER_LIST
        ):
            raise ConflictError(
                f"{_LIST_LABELS[library_list]} is full ({MAX_ITEMS_PER_LIST} titles). "
                "Remove something to make room.",
                details={"list": library_list.value, "limit": MAX_ITEMS_PER_LIST},
            )
        return await self.repository.upsert(
            user_id, library_list, media_type, tmdb_id, snapshot.model_dump()
        )

    async def remove(
        self, user_id: ObjectId, library_list: LibraryList, media_type: MediaType, tmdb_id: int
    ) -> None:
        await self.repository.delete(user_id, library_list, media_type, tmdb_id)

    async def status(
        self, user_id: ObjectId, media_type: MediaType, tmdb_id: int
    ) -> LibraryStatusOut:
        lists = await self.repository.lists_containing(user_id, media_type, tmdb_id)
        return LibraryStatusOut(
            watchlist=LibraryList.WATCHLIST in lists,
            favourites=LibraryList.FAVOURITES in lists,
        )

    async def status_many(
        self, user_id: ObjectId, titles: list[TitleRef]
    ) -> list[LibraryStatusItem]:
        """Status for up to 100 titles in one query (poster grids), in the order asked."""
        keys = list(dict.fromkeys((t.media_type, t.tmdb_id) for t in titles))
        found = await self.repository.lists_containing_many(user_id, keys)
        return [
            LibraryStatusItem(
                media_type=media_type,
                tmdb_id=tmdb_id,
                watchlist=LibraryList.WATCHLIST in found.get((media_type, tmdb_id), set()),
                favourites=LibraryList.FAVOURITES in found.get((media_type, tmdb_id), set()),
            )
            for media_type, tmdb_id in keys
        ]
