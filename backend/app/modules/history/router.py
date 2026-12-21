"""Endpoints under /me/history: continue watching for signed-in users (account routes).

Guests don't call these: their history stays in localStorage until they sign in,
then the frontend sends it once to POST /me/history/import.
"""

from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query, Response, status

from app.api.deps import DbDep
from app.common.types import MediaType
from app.modules.auth.dependencies import CurrentUserDep
from app.modules.history.models import MAX_HISTORY_ITEMS
from app.modules.history.repository import HistoryRepository
from app.modules.history.schemas import (
    HistoryImportIn,
    HistoryImportOut,
    HistoryItemOut,
    HistoryProgress,
)
from app.modules.history.service import HistoryService

router = APIRouter(prefix="/me/history", tags=["history"])


def get_history_service(db: DbDep) -> HistoryService:
    return HistoryService(HistoryRepository(db))


HistoryServiceDep = Annotated[HistoryService, Depends(get_history_service)]
TmdbIdPath = Annotated[int, Path(ge=1, le=100_000_000, description="TMDB id")]


@router.get("", response_model=list[HistoryItemOut], summary="Continue watching, newest first")
async def list_history(
    user: CurrentUserDep,
    service: HistoryServiceDep,
    limit: Annotated[int, Query(ge=1, le=MAX_HISTORY_ITEMS)] = MAX_HISTORY_ITEMS,
) -> list[HistoryItemOut]:
    entries = await service.list_recent(user.id, limit)
    return [HistoryItemOut.model_validate(e) for e in entries]


@router.put(
    "/{media_type}/{tmdb_id}",
    response_model=HistoryItemOut,
    summary="Record that a title (or episode) is being watched",
    description="Creates or updates this title's entry and moves it to the top. "
    "TV requires `season` and `episode`; movies must not send them.",
)
async def record_progress(
    media_type: MediaType,
    tmdb_id: TmdbIdPath,
    body: HistoryProgress,
    user: CurrentUserDep,
    service: HistoryServiceDep,
) -> HistoryItemOut:
    entry = await service.record(user.id, media_type, tmdb_id, body)
    return HistoryItemOut.model_validate(entry)


@router.post(
    "/import",
    response_model=HistoryImportOut,
    summary="Merge a guest's local history into the account",
    description="Send the localStorage list once after sign-up or login. For each title the "
    "more recent watch wins. Invalid items are skipped and listed in `invalid`.",
)
async def import_history(
    body: HistoryImportIn, user: CurrentUserDep, service: HistoryServiceDep
) -> HistoryImportOut:
    return await service.import_items(user.id, body.items)


@router.delete(
    "/{media_type}/{tmdb_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove one title (no error if it isn't there)",
)
async def remove_title(
    media_type: MediaType, tmdb_id: TmdbIdPath, user: CurrentUserDep, service: HistoryServiceDep
) -> Response:
    await service.remove(user.id, media_type, tmdb_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("", status_code=status.HTTP_204_NO_CONTENT, summary="Clear all history")
async def clear_history(user: CurrentUserDep, service: HistoryServiceDep) -> Response:
    await service.clear(user.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
