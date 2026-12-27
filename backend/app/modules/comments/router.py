"""Endpoints under /comments.

Reading is open to guests (signed-in users also get liked_by_me / is_mine).
Posting, editing, deleting and liking need an account.
"""

from typing import Annotated

from bson import ObjectId
from fastapi import APIRouter, Depends, Path, Query, Request, Response, status

from app.api.deps import DbDep
from app.common.rate_limit import RateLimiter
from app.common.types import MediaType
from app.core.exceptions import NotFoundError
from app.modules.auth.dependencies import CurrentUserDep, OptionalUserDep
from app.modules.comments.repository import CommentRepository
from app.modules.comments.schemas import (
    CommentCreate,
    CommentOut,
    CommentPage,
    CommentReportIn,
    CommentSort,
    CommentUpdate,
    LikeOut,
    ReportOut,
)
from app.modules.comments.service import CommentService
from app.modules.notifications.repository import NotificationRepository
from app.modules.users.repository import UserRepository

router = APIRouter(prefix="/comments", tags=["comments"])

# Per account, so one person can't flood a thread from many IPs (or block an IP shared by many).
POST_LIMIT, POST_WINDOW_SECONDS = 10, 60
LIKE_LIMIT, LIKE_WINDOW_SECONDS = 120, 60
REPORT_LIMIT, REPORT_WINDOW_SECONDS = 20, 3600


def get_comment_service(db: DbDep) -> CommentService:
    return CommentService(CommentRepository(db), UserRepository(db), NotificationRepository(db))


CommentServiceDep = Annotated[CommentService, Depends(get_comment_service)]


def _comment_id(comment_id: Annotated[str, Path(description="Comment id")]) -> ObjectId:
    if not ObjectId.is_valid(comment_id):
        raise NotFoundError("Comment not found")
    return ObjectId(comment_id)


CommentIdDep = Annotated[ObjectId, Depends(_comment_id)]


def _limit_user(request: Request, user_id: ObjectId, scope: str, limit: int, window: int) -> None:
    limiter: RateLimiter = request.app.state.rate_limiter
    limiter.hit(f"{scope}:{user_id}", limit, window)


@router.get(
    "",
    response_model=CommentPage,
    summary="Comments on a title (or one episode)",
    description="Top-level comments with their reply counts; load replies with "
    "/comments/{id}/replies. Leave out season/episode for comments about the whole title.",
)
async def list_comments(
    service: CommentServiceDep,
    viewer: OptionalUserDep,
    media_type: MediaType,
    tmdb_id: Annotated[int, Query(ge=1, le=100_000_000)],
    season: Annotated[int | None, Query(ge=0, le=1000)] = None,
    episode: Annotated[int | None, Query(ge=1, le=10_000)] = None,
    sort: CommentSort = CommentSort.NEWEST,
    cursor: Annotated[str | None, Query(max_length=200)] = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
) -> CommentPage:
    return await service.list_for_title(
        media_type, tmdb_id, season, episode, sort=sort, cursor=cursor, limit=limit, viewer=viewer
    )


@router.get(
    "/recent",
    response_model=list[CommentOut],
    summary="Community feed: recent comments across all titles",
    description="Top-level, non-spoiler comments. `top` ranks the last 30 days by likes.",
)
async def recent_comments(
    service: CommentServiceDep,
    viewer: OptionalUserDep,
    sort: CommentSort = CommentSort.NEWEST,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
) -> list[CommentOut]:
    return await service.recent(sort=sort, limit=limit, viewer=viewer)


@router.get(
    "/{comment_id}/replies",
    response_model=CommentPage,
    summary="Replies to a comment, oldest first",
)
async def list_replies(
    comment_id: CommentIdDep,
    service: CommentServiceDep,
    viewer: OptionalUserDep,
    cursor: Annotated[str | None, Query(max_length=200)] = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
) -> CommentPage:
    return await service.list_replies(comment_id, cursor=cursor, limit=limit, viewer=viewer)


@router.post(
    "",
    response_model=CommentOut,
    status_code=status.HTTP_201_CREATED,
    summary="Post a comment or a reply",
    description="Set `parent_id` to reply. Replying to a reply attaches to the same thread.",
)
async def create_comment(
    body: CommentCreate, request: Request, user: CurrentUserDep, service: CommentServiceDep
) -> CommentOut:
    _limit_user(request, user.id, "comment", POST_LIMIT, POST_WINDOW_SECONDS)
    return await service.create(user, body)


@router.patch("/{comment_id}", response_model=CommentOut, summary="Edit your comment")
async def edit_comment(
    comment_id: CommentIdDep,
    body: CommentUpdate,
    request: Request,
    user: CurrentUserDep,
    service: CommentServiceDep,
) -> CommentOut:
    _limit_user(request, user.id, "comment", POST_LIMIT, POST_WINDOW_SECONDS)
    return await service.edit(user, comment_id, body)


@router.delete(
    "/{comment_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete your comment (admins: any comment)",
)
async def delete_comment(
    comment_id: CommentIdDep, user: CurrentUserDep, service: CommentServiceDep
) -> Response:
    await service.delete(user, comment_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{comment_id}/like", response_model=LikeOut, summary="Like (idempotent)")
async def like_comment(
    comment_id: CommentIdDep, request: Request, user: CurrentUserDep, service: CommentServiceDep
) -> LikeOut:
    _limit_user(request, user.id, "comment-like", LIKE_LIMIT, LIKE_WINDOW_SECONDS)
    return await service.like(user, comment_id)


@router.delete("/{comment_id}/like", response_model=LikeOut, summary="Remove your like")
async def unlike_comment(
    comment_id: CommentIdDep, request: Request, user: CurrentUserDep, service: CommentServiceDep
) -> LikeOut:
    _limit_user(request, user.id, "comment-like", LIKE_LIMIT, LIKE_WINDOW_SECONDS)
    return await service.unlike(user, comment_id)


@router.post(
    "/{comment_id}/report",
    response_model=ReportOut,
    summary="Report a comment to the moderators",
    description="Once per user per comment (repeats are ignored). A comment reported by "
    "several users is hidden until an admin reviews it.",
)
async def report_comment(
    comment_id: CommentIdDep,
    body: CommentReportIn,
    request: Request,
    user: CurrentUserDep,
    service: CommentServiceDep,
) -> ReportOut:
    _limit_user(request, user.id, "comment-report", REPORT_LIMIT, REPORT_WINDOW_SECONDS)
    return await service.report(user, comment_id, body)
