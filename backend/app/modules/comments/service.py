"""Comments: everyone reads, signed-in users write, reply and like.

Rules:
- Replies are one level deep; replying to a reply attaches to its root comment.
- Only the author can edit. The author or an admin can delete (soft delete).
- A deleted top-level comment with replies stays as a "[deleted]" placeholder.
- Likes are idempotent: liking twice counts once.
- The person replied to gets a notification.
"""

import logging
from datetime import timedelta
from typing import Any

from bson import ObjectId
from pymongo.errors import PyMongoError

from app.common.pagination import PageParams, paginate
from app.common.schemas import Page
from app.common.types import MediaType
from app.common.utils import utcnow
from app.core.exceptions import BadRequestError, ForbiddenError, NotFoundError
from app.modules.comments.models import Comment
from app.modules.comments.repository import CommentRepository
from app.modules.comments.schemas import (
    AuthorOut,
    CommentCreate,
    CommentOut,
    CommentPage,
    CommentReportIn,
    CommentSort,
    CommentUpdate,
    LikeOut,
    ReportedCommentOut,
    ReportOut,
)
from app.modules.notifications.repository import NotificationRepository
from app.modules.users.models import User, UserRole
from app.modules.users.repository import UserRepository

logger = logging.getLogger(__name__)

UNNAMED_AUTHOR = "New member"

# The "Top" community feed looks at this recent window.
TOP_FEED_WINDOW = timedelta(days=30)


class CommentService:
    def __init__(
        self,
        comments: CommentRepository,
        users: UserRepository,
        notifications: NotificationRepository,
    ) -> None:
        self.comments = comments
        self.users = users
        self.notifications = notifications

    # ------------------------------------------------------------- reading

    async def list_for_title(
        self,
        media_type: MediaType,
        tmdb_id: int,
        season: int | None,
        episode: int | None,
        *,
        sort: CommentSort,
        cursor: str | None,
        limit: int,
        viewer: User | None,
    ) -> CommentPage:
        items, next_cursor = await self.comments.list_top_level(
            media_type, tmdb_id, season, episode, sort=sort, cursor=cursor, limit=limit
        )
        return CommentPage(items=await self._present(items, viewer), next_cursor=next_cursor)

    async def list_replies(
        self, comment_id: ObjectId, *, cursor: str | None, limit: int, viewer: User | None
    ) -> CommentPage:
        parent = await self.comments.get(comment_id)
        if not parent or parent.parent_id is not None:
            raise NotFoundError("Comment not found")
        items, next_cursor = await self.comments.list_replies(
            comment_id, cursor=cursor, limit=limit
        )
        return CommentPage(items=await self._present(items, viewer), next_cursor=next_cursor)

    async def recent(
        self, *, sort: CommentSort, limit: int, viewer: User | None
    ) -> list[CommentOut]:
        since = utcnow() - TOP_FEED_WINDOW if sort is CommentSort.TOP else None
        items = await self.comments.list_recent(sort=sort, since=since, limit=limit)
        return await self._present(items, viewer)

    # ------------------------------------------------------------- writing

    async def create(self, author: User, data: CommentCreate) -> CommentOut:
        fields: dict[str, Any] = data.model_dump(exclude={"parent_id"})
        fields["user_id"] = author.id
        fields["parent_id"] = None
        replied_to: ObjectId | None = None

        if data.parent_id is not None:
            parent = await self.comments.get(data.parent_id)
            if not parent or parent.is_deleted:
                raise NotFoundError("The comment you're replying to no longer exists")
            if (parent.media_type, parent.tmdb_id, parent.season, parent.episode) != (
                data.media_type,
                data.tmdb_id,
                data.season,
                data.episode,
            ):
                raise BadRequestError("A reply must be on the same title as its comment")
            root_id = parent.parent_id or parent.id
            fields["parent_id"] = root_id
            replied_to = parent.user_id
            fields["title"] = data.title or parent.title

        comment = await self.comments.create(fields)
        if comment.parent_id is not None:
            await self.comments.change_reply_count(comment.parent_id, 1)
        if replied_to and replied_to != author.id:
            try:
                await self.notifications.add_reply(replied_to, comment.id)
            except PyMongoError:  # the reply itself is posted, so don't fail it
                logger.exception("Couldn't notify about comment %s", comment.id)
        return (await self._present([comment], author))[0]

    async def edit(self, user: User, comment_id: ObjectId, data: CommentUpdate) -> CommentOut:
        comment = await self._get_live(comment_id)
        if comment.user_id != user.id:
            raise ForbiddenError("You can only edit your own comments")

        fields: dict[str, Any] = data.model_dump(exclude_none=True)
        if "text" in fields and fields["text"] != comment.text:
            fields["edited_at"] = utcnow()
        updated = await self.comments.update(comment_id, fields)
        if not updated:
            raise NotFoundError("Comment not found")
        return (await self._present([updated], user))[0]

    async def delete(self, user: User, comment_id: ObjectId) -> None:
        comment = await self.comments.get(comment_id)
        if not comment or comment.is_deleted:
            return  # already gone: deleting is idempotent
        is_author = comment.user_id == user.id
        if not is_author and user.role is not UserRole.ADMIN:
            raise ForbiddenError("You can only delete your own comments")

        if await self.comments.soft_delete(comment_id) and comment.parent_id is not None:
            await self.comments.change_reply_count(comment.parent_id, -1)
        if not is_author:
            logger.info("Admin %s deleted comment %s", user.id, comment_id)

    async def like(self, user: User, comment_id: ObjectId) -> LikeOut:
        await self._get_live(comment_id)
        return LikeOut(liked=True, like_count=await self.comments.add_like(comment_id, user.id))

    async def unlike(self, user: User, comment_id: ObjectId) -> LikeOut:
        await self._get_live(comment_id)
        return LikeOut(liked=False, like_count=await self.comments.remove_like(comment_id, user.id))

    # ------------------------------------------------------------- moderation

    async def report(self, user: User, comment_id: ObjectId, data: CommentReportIn) -> ReportOut:
        comment = await self._get_live(comment_id)
        if comment.user_id == user.id:
            raise BadRequestError("You can't report your own comment")
        if await self.comments.add_report(comment_id, user.id, data.reason.value, data.note):
            logger.info("Comment %s reported by %s (%s)", comment_id, user.id, data.reason)
        return ReportOut(reported=True)

    async def reported_queue(self, admin: User, limit: int) -> list[ReportedCommentOut]:
        return await self._for_admin(await self.comments.list_reported(limit), admin)

    async def search(
        self, admin: User, text: str, user_id: ObjectId | None, params: PageParams
    ) -> Page[ReportedCommentOut]:
        comments, total = await self.comments.search(
            text, user_id, skip=params.skip, limit=params.limit
        )
        return paginate(await self._for_admin(comments, admin), total, params)

    async def _for_admin(self, comments: list[Comment], admin: User) -> list[ReportedCommentOut]:
        reasons = await self.comments.report_reasons([c.id for c in comments])
        presented = await self._present(comments, admin)
        return [
            ReportedCommentOut(
                **out.model_dump(),
                report_count=c.report_count,
                hidden=c.hidden,
                reasons=reasons.get(c.id, {}),
                author_id=str(c.user_id),
            )
            for c, out in zip(comments, presented, strict=True)
        ]

    async def dismiss_reports(self, admin: User, comment_id: ObjectId) -> None:
        if not await self.comments.clear_reports(comment_id):
            raise NotFoundError("Comment not found")
        logger.info("Admin %s dismissed reports on comment %s", admin.id, comment_id)

    # ------------------------------------------------------------- helpers

    async def _get_live(self, comment_id: ObjectId) -> Comment:
        comment = await self.comments.get(comment_id)
        if not comment or comment.is_deleted:
            raise NotFoundError("Comment not found")
        return comment

    async def _present(self, comments: list[Comment], viewer: User | None) -> list[CommentOut]:
        """Attach authors and the viewer's flags (liked_by_me, is_mine)."""
        authors = await self.users.get_public_profiles(
            {c.user_id for c in comments if not c.is_deleted}
        )
        ids = [c.id for c in comments]
        liked = await self.comments.liked_ids(viewer.id, ids) if viewer else set()
        reported = await self.comments.reported_ids(viewer.id, ids) if viewer else set()
        return [
            self._to_out(c, authors.get(c.user_id), c.id in liked, viewer, c.id in reported)
            for c in comments
        ]

    @staticmethod
    def _to_out(
        comment: Comment,
        author: dict[str, Any] | None,
        liked: bool,
        viewer: User | None,
        reported: bool = False,
    ) -> CommentOut:
        show_author = author is not None and not comment.is_deleted
        return CommentOut(
            id=str(comment.id),
            media_type=comment.media_type,
            tmdb_id=comment.tmdb_id,
            season=comment.season,
            episode=comment.episode,
            parent_id=str(comment.parent_id) if comment.parent_id else None,
            title=comment.title,
            text="" if comment.is_deleted else comment.text,
            spoiler=comment.spoiler,
            like_count=max(comment.like_count, 0),
            reply_count=max(comment.reply_count, 0),
            created_at=comment.created_at,
            edited_at=comment.edited_at,
            is_deleted=comment.is_deleted,
            author=AuthorOut(
                id=str(author["_id"]),
                username=author.get("username"),
                display_name=author.get("display_name") or author.get("username") or UNNAMED_AUTHOR,
                avatar_url=author.get("avatar_url"),
            )
            if show_author
            else None,
            liked_by_me=liked,
            reported_by_me=reported,
            is_mine=viewer is not None and comment.user_id == viewer.id and not comment.is_deleted,
        )
