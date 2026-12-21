"""Admin endpoints under /admin/streaming: manage embed servers without editing the database.

Every write clears the player's server cache, so changes show up on the next request.
"""

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Path, Response, status
from pydantic import ValidationError
from pymongo.errors import DuplicateKeyError

from app.api.deps import DbDep
from app.core.exceptions import BadRequestError, ConflictError, NotFoundError
from app.modules.auth.dependencies import AdminOnly
from app.modules.streaming.models import StreamingServer
from app.modules.streaming.repository import StreamingServerRepository
from app.modules.streaming.schemas import AdminServerCreate, AdminServerOut, AdminServerUpdate
from app.modules.streaming.service import invalidate_server_cache

router = APIRouter(prefix="/admin/streaming", tags=["admin"], dependencies=[AdminOnly])

KeyPath = Annotated[str, Path(pattern=r"^[a-z0-9][a-z0-9-]{1,39}$")]


def get_repository(db: DbDep) -> StreamingServerRepository:
    return StreamingServerRepository(db)


RepositoryDep = Annotated[StreamingServerRepository, Depends(get_repository)]


def _validated(data: dict[str, Any]) -> StreamingServer:
    """Build a StreamingServer, turning template errors into a 400 with field details."""
    try:
        return StreamingServer.model_validate(data)
    except ValidationError as exc:
        details = [
            {"field": ".".join(str(p) for p in err["loc"]), "message": err["msg"]}
            for err in exc.errors()
        ]
        raise BadRequestError("Invalid streaming server", details=details) from None


@router.get("/servers", response_model=list[AdminServerOut], summary="All servers, disabled too")
async def list_servers(repository: RepositoryDep) -> list[AdminServerOut]:
    return [AdminServerOut.model_validate(doc) for doc in await repository.list_all()]


@router.post(
    "/servers",
    response_model=AdminServerOut,
    status_code=status.HTTP_201_CREATED,
    summary="Add a server",
)
async def create_server(body: AdminServerCreate, repository: RepositoryDep) -> AdminServerOut:
    server = _validated(body.model_dump())
    try:
        await repository.insert(server)
    except DuplicateKeyError:
        raise ConflictError(f"A server with key '{server.key}' already exists") from None
    invalidate_server_cache()
    return AdminServerOut.model_validate(await repository.get(server.key))


@router.patch("/servers/{key}", response_model=AdminServerOut, summary="Change a server")
async def update_server(
    key: KeyPath, body: AdminServerUpdate, repository: RepositoryDep
) -> AdminServerOut:
    current = await repository.get(key)
    if current is None:
        raise NotFoundError(f"Streaming server '{key}' not found")
    server = _validated({**current, **body.model_dump(exclude_unset=True)})
    await repository.replace(server)
    invalidate_server_cache()
    return AdminServerOut.model_validate(await repository.get(key))


@router.delete("/servers/{key}", status_code=status.HTTP_204_NO_CONTENT, summary="Remove a server")
async def delete_server(key: KeyPath, repository: RepositoryDep) -> Response:
    if not await repository.delete(key):
        raise NotFoundError(f"Streaming server '{key}' not found")
    invalidate_server_cache()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
