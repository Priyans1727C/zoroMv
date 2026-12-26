"""Admin endpoints under /admin/notifications: tell everyone something, or one user."""

import logging
from typing import Annotated

from fastapi import APIRouter, Depends, Response, status

from app.api.deps import DbDep
from app.common.pagination import PageDep, paginate
from app.common.schemas import Page
from app.common.types import PyObjectId
from app.core.exceptions import NotFoundError
from app.modules.auth.dependencies import CurrentUserDep, UserRepositoryDep, require_admin
from app.modules.notifications.models import Notification
from app.modules.notifications.repository import NotificationRepository
from app.modules.notifications.schemas import (
    NotificationCreate,
    NotificationUpdate,
    RecipientOut,
    SentNotificationOut,
)
from app.modules.users.repository import UserRepository

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/admin/notifications", tags=["admin"], dependencies=[Depends(require_admin)]
)


def get_repository(db: DbDep) -> NotificationRepository:
    return NotificationRepository(db)


RepositoryDep = Annotated[NotificationRepository, Depends(get_repository)]


async def _present(sent: list[Notification], users: UserRepository) -> list[SentNotificationOut]:
    people = await users.get_many({n.user_id for n in sent} - {None})
    items = [SentNotificationOut.model_validate(n) for n in sent]
    for item in items:
        if user := people.get(item.user_id):
            item.recipient = RecipientOut.model_validate(user)
    return items


@router.get("", response_model=Page[SentNotificationOut], summary="What was sent, newest first")
async def list_sent(
    repository: RepositoryDep, users: UserRepositoryDep, params: PageDep
) -> Page[SentNotificationOut]:
    items, total = await repository.list_sent(skip=params.skip, limit=params.limit)
    return paginate(await _present(items, users), total, params)


@router.post(
    "",
    response_model=SentNotificationOut,
    status_code=status.HTTP_201_CREATED,
    summary="Send an announcement to everyone, or a message to one user",
)
async def send(
    body: NotificationCreate,
    admin: CurrentUserDep,
    repository: RepositoryDep,
    users: UserRepositoryDep,
) -> SentNotificationOut:
    if body.user_id and not await users.get_many({body.user_id}):
        raise NotFoundError("User not found")
    fields = body.model_dump(mode="json", exclude={"user_id"})
    sent = await repository.send({**fields, "user_id": body.user_id})
    logger.info("Admin %s sent %s %s", admin.id, sent.kind, sent.id)
    return (await _present([sent], users))[0]


@router.put(
    "/{notification_id}",
    response_model=SentNotificationOut,
    summary="Correct something sent (it doesn't become unread again)",
)
async def update_sent(
    notification_id: PyObjectId,
    body: NotificationUpdate,
    repository: RepositoryDep,
    users: UserRepositoryDep,
) -> SentNotificationOut:
    updated = await repository.update_sent(notification_id, body.model_dump(mode="json"))
    if updated is None:
        raise NotFoundError("Notification not found")
    return (await _present([updated], users))[0]


@router.delete(
    "/{notification_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Take something sent back",
)
async def delete_sent(
    notification_id: PyObjectId, admin: CurrentUserDep, repository: RepositoryDep
) -> Response:
    if not await repository.delete_sent(notification_id):
        raise NotFoundError("Notification not found")
    logger.info("Admin %s deleted notification %s", admin.id, notification_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
