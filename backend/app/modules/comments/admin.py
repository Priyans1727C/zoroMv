"""Admin endpoints under /admin/comments: every comment, and the moderation queue.

To remove a comment, admins use the normal DELETE /comments/{id} (allowed for admins).
"""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status

from app.common.pagination import PageDep
from app.common.schemas import Page
from app.common.types import PyObjectId
from app.modules.auth.dependencies import CurrentUserDep, require_admin
from app.modules.comments.router import CommentIdDep, CommentServiceDep
from app.modules.comments.schemas import ReportedCommentOut

router = APIRouter(prefix="/admin/comments", tags=["admin"], dependencies=[Depends(require_admin)])


@router.get("", response_model=Page[ReportedCommentOut], summary="All comments, newest first")
async def list_comments(
    admin: CurrentUserDep,
    service: CommentServiceDep,
    params: PageDep,
    q: Annotated[str, Query(max_length=100, description="Part of the text or title")] = "",
    user_id: PyObjectId | None = None,
) -> Page[ReportedCommentOut]:
    return await service.search(admin, q.strip(), user_id, params)


@router.get(
    "/reports",
    response_model=list[ReportedCommentOut],
    summary="Reported comments, hidden ones first, then most reported",
)
async def reported_comments(
    admin: CurrentUserDep,
    service: CommentServiceDep,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> list[ReportedCommentOut]:
    return await service.reported_queue(admin, limit)


@router.post(
    "/{comment_id}/dismiss",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Dismiss a comment's reports (and un-hide it)",
)
async def dismiss_reports(
    comment_id: CommentIdDep, admin: CurrentUserDep, service: CommentServiceDep
) -> Response:
    await service.dismiss_reports(admin, comment_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
