"""The bell: GET /notifications for everyone, PUT /me/notifications/read for accounts."""

from fastapi import APIRouter, Response, status

from app.api.deps import DbDep
from app.common.utils import utcnow
from app.modules.auth.dependencies import CurrentUserDep, OptionalUserDep, UserRepositoryDep
from app.modules.comments.models import Comment
from app.modules.comments.repository import CommentRepository
from app.modules.comments.service import UNNAMED_AUTHOR
from app.modules.notifications.models import LIST_LIMIT, Notification
from app.modules.notifications.repository import NotificationRepository
from app.modules.notifications.schemas import NotificationOut, NotificationsOut, ReadIn

router = APIRouter(tags=["notifications"])


def _reply_out(notification: Notification, comment: Comment, author: dict) -> NotificationOut:
    name = author.get("display_name") or author.get("username") or UNNAMED_AUTHOR
    return NotificationOut(
        id=notification.id,
        kind=notification.kind,
        title=f"{name} replied to you",
        message="This reply contains a spoiler." if comment.spoiler else comment.text[:200],
        link=f"/find/{comment.media_type.value}/{comment.tmdb_id}",
        created_at=notification.created_at,
    )


@router.get(
    "/notifications",
    response_model=NotificationsOut,
    summary="Announcements, and replies to the signed-in user's comments",
)
async def list_notifications(
    db: DbDep, users: UserRepositoryDep, user: OptionalUserDep
) -> NotificationsOut:
    found = await NotificationRepository(db).list_for(user.id if user else None, LIST_LIMIT)
    comments = await CommentRepository(db).get_visible({n.comment_id for n in found} - {None})
    authors = await users.get_public_profiles({c.user_id for c in comments.values()})

    items = []
    for notification in found:
        if notification.comment_id is None:
            items.append(NotificationOut.model_validate(notification))
        elif comment := comments.get(notification.comment_id):
            author = authors.get(comment.user_id, {})
            items.append(_reply_out(notification, comment, author))
    # What was announced before someone joined isn't new to them.
    read_at = (user.notifications_read_at or user.created_at) if user else None
    return NotificationsOut(items=items, read_at=read_at)


@router.put(
    "/me/notifications/read",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Mark everything up to a time as read",
)
async def mark_read(body: ReadIn, user: CurrentUserDep, users: UserRepositoryDep) -> Response:
    await users.mark_notifications_read(user.id, min(body.up_to, utcnow()))
    return Response(status_code=status.HTTP_204_NO_CONTENT)
