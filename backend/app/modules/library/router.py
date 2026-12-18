"""Endpoints under /me/library: My List (`watchlist`) and Favourites (`favourites`).

Account routes. Guests get 401 and the frontend shows a "Sign in to save" prompt.
"""

from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query, Response, status

from app.api.deps import DbDep, PageDep
from app.common.schemas import Page
from app.common.types import MediaType
from app.modules.auth.dependencies import CurrentUserDep
from app.modules.library.models import LibraryList
from app.modules.library.repository import LibraryRepository
from app.modules.library.schemas import (
    LibraryItemOut,
    LibrarySnapshot,
    LibraryStatusBatchIn,
    LibraryStatusItem,
    LibraryStatusOut,
)
from app.modules.library.service import LibraryService

router = APIRouter(prefix="/me/library", tags=["library"])


def get_library_service(db: DbDep) -> LibraryService:
    return LibraryService(LibraryRepository(db))


LibraryServiceDep = Annotated[LibraryService, Depends(get_library_service)]
TmdbIdPath = Annotated[int, Path(ge=1, le=100_000_000, description="TMDB id")]


# Declared before /{list} routes so "status" is never read as a list name.
@router.get(
    "/status/{media_type}/{tmdb_id}",
    response_model=LibraryStatusOut,
    summary="Which lists a title is in",
)
async def title_status(
    media_type: MediaType, tmdb_id: TmdbIdPath, user: CurrentUserDep, service: LibraryServiceDep
) -> LibraryStatusOut:
    return await service.status(user.id, media_type, tmdb_id)


@router.post(
    "/status",
    response_model=list[LibraryStatusItem],
    summary="Which lists each of up to 100 titles is in",
    description="For poster grids: one request instead of one per card. Duplicates are "
    "collapsed; results keep the order asked.",
)
async def titles_status(
    body: LibraryStatusBatchIn, user: CurrentUserDep, service: LibraryServiceDep
) -> list[LibraryStatusItem]:
    return await service.status_many(user.id, body.items)


@router.get(
    "/{list}",
    response_model=Page[LibraryItemOut],
    summary="Titles in My List or Favourites, most recently added first",
)
async def list_items(
    list: LibraryList,  # noqa: A002 - the path segment's public name
    user: CurrentUserDep,
    service: LibraryServiceDep,
    page: PageDep,
    media_type: Annotated[MediaType | None, Query(description="Only movies or only tv")] = None,
) -> Page[LibraryItemOut]:
    return await service.list_items(user.id, list, page, media_type)


@router.put(
    "/{list}/{media_type}/{tmdb_id}",
    response_model=LibraryItemOut,
    summary="Add a title (idempotent)",
    description="Saves the title with a snapshot of its details. Adding it again updates the "
    "snapshot and keeps its place in the list. 409 when the list is full.",
)
async def add_item(
    list: LibraryList,  # noqa: A002
    media_type: MediaType,
    tmdb_id: TmdbIdPath,
    body: LibrarySnapshot,
    user: CurrentUserDep,
    service: LibraryServiceDep,
) -> LibraryItemOut:
    item = await service.add(user.id, list, media_type, tmdb_id, body)
    return LibraryItemOut.model_validate(item)


@router.delete(
    "/{list}/{media_type}/{tmdb_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove a title (no error if it isn't there)",
)
async def remove_item(
    list: LibraryList,  # noqa: A002
    media_type: MediaType,
    tmdb_id: TmdbIdPath,
    user: CurrentUserDep,
    service: LibraryServiceDep,
) -> Response:
    await service.remove(user.id, list, media_type, tmdb_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
