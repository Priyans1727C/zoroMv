"""Comment schemas, cursors and service rules (in-memory repositories)."""

from datetime import timedelta
from typing import Any

import pytest
from bson import ObjectId
from pydantic import ValidationError

from app.common.types import MediaType
from app.common.utils import utcnow
from app.core.exceptions import BadRequestError, ForbiddenError, NotFoundError
from app.modules.comments.models import Comment
from app.modules.comments.repository import decode_cursor, encode_cursor
from app.modules.comments.schemas import CommentCreate, CommentSort, CommentUpdate
from app.modules.comments.service import CommentService
from app.modules.users.models import User, UserRole


def make_user(name: str, role: UserRole = UserRole.USER) -> User:
    now = utcnow()
    return User.model_validate(
        {
            "_id": ObjectId(),
            "email": f"{name}@example.com",
            "username": name,
            "display_name": name.title(),
            "password_hash": "x",
            "role": role,
            "created_at": now,
            "updated_at": now,
        }
    )


ALICE, BOB, ADMIN = make_user("alice"), make_user("bob"), make_user("root", UserRole.ADMIN)


class FakeComments:
    def __init__(self) -> None:
        self.rows: dict[ObjectId, dict[str, Any]] = {}
        self.likes: set[tuple[ObjectId, ObjectId]] = set()

    async def get(self, comment_id):
        row = self.rows.get(comment_id)
        return Comment.model_validate(row) if row else None

    async def create(self, fields):
        now = utcnow()
        row = {
            "_id": ObjectId(),
            **fields,
            "like_count": 0,
            "reply_count": 0,
            "created_at": now,
            "updated_at": now,
        }
        self.rows[row["_id"]] = row
        return Comment.model_validate(row)

    async def change_reply_count(self, parent_id, delta):
        self.rows[parent_id]["reply_count"] += delta

    async def update(self, comment_id, fields):
        row = self.rows.get(comment_id)
        if not row or row.get("deleted_at"):
            return None
        row.update(fields)
        return Comment.model_validate(row)

    async def soft_delete(self, comment_id):
        row = self.rows[comment_id]
        if row.get("deleted_at"):
            return False
        row.update(text="", deleted_at=utcnow())
        return True

    async def add_like(self, comment_id, user_id):
        if (comment_id, user_id) not in self.likes:
            self.likes.add((comment_id, user_id))
            self.rows[comment_id]["like_count"] += 1
        return self.rows[comment_id]["like_count"]

    async def remove_like(self, comment_id, user_id):
        if (comment_id, user_id) in self.likes:
            self.likes.discard((comment_id, user_id))
            self.rows[comment_id]["like_count"] -= 1
        return self.rows[comment_id]["like_count"]

    async def liked_ids(self, user_id, comment_ids):
        return {cid for cid in comment_ids if (cid, user_id) in self.likes}


class FakeUsers:
    async def get_public_profiles(self, ids):
        users = {u.id: u for u in (ALICE, BOB, ADMIN)}
        return {
            i: {"_id": i, "username": users[i].username, "display_name": users[i].display_name}
            for i in ids
            if i in users
        }


@pytest.fixture
def repo() -> FakeComments:
    return FakeComments()


@pytest.fixture
def service(repo: FakeComments) -> CommentService:
    return CommentService(repo, FakeUsers())  # type: ignore[arg-type]


def body(text: str = "Great film", **fields: Any) -> CommentCreate:
    return CommentCreate(media_type=MediaType.MOVIE, tmdb_id=550, text=text, **fields)


# ------------------------------------------------------------------ schemas


def test_text_is_normalised() -> None:
    created = body("  line one\r\n\n\n\n\nline two\x07  ")
    assert created.text == "line one\n\nline two"


@pytest.mark.parametrize(
    "text",
    ["   ", "\n\n", "x" * 2001, "http://a.io http://b.io http://c.io www.d.io"],
)
def test_bad_text_is_rejected(text: str) -> None:
    with pytest.raises(ValidationError):
        body(text)


@pytest.mark.parametrize(
    ("media_type", "season", "episode", "ok"),
    [
        (MediaType.TV, 1, 2, True),
        (MediaType.TV, None, None, True),
        (MediaType.TV, 1, None, False),
        (MediaType.MOVIE, 1, 1, False),
    ],
)
def test_episode_scope(media_type, season, episode, ok) -> None:
    fields = {"media_type": media_type, "tmdb_id": 1, "text": "hi"}
    if ok:
        CommentCreate(**fields, season=season, episode=episode)
    else:
        with pytest.raises(ValidationError):
            CommentCreate(**fields, season=season, episode=episode)


def test_update_needs_a_field() -> None:
    with pytest.raises(ValidationError):
        CommentUpdate()


def test_cursor_round_trip_and_garbage() -> None:
    oid, when = ObjectId(), utcnow()
    assert decode_cursor(encode_cursor(when.isoformat(), oid), CommentSort.NEWEST) == (when, oid)
    assert decode_cursor(encode_cursor(7, oid), CommentSort.TOP) == (7, oid)
    for bad in ["nope", encode_cursor("x", oid)]:
        with pytest.raises(BadRequestError):
            decode_cursor(bad, CommentSort.TOP)


# ------------------------------------------------------------------ service


async def test_create_sets_author_and_flags(service: CommentService) -> None:
    out = await service.create(ALICE, body(title="Fight Club"))
    assert out.author and out.author.username == "alice"
    assert out.is_mine and not out.liked_by_me and out.parent_id is None


async def test_reply_to_a_reply_attaches_to_the_root(
    service: CommentService, repo: FakeComments
) -> None:
    root = await service.create(ALICE, body(title="Fight Club"))
    reply = await service.create(BOB, body("agreed", parent_id=root.id))
    nested = await service.create(ALICE, body("@bob thanks", parent_id=reply.id))

    assert nested.parent_id == root.id
    assert nested.title == "Fight Club"  # inherited from the thread
    assert repo.rows[ObjectId(root.id)]["reply_count"] == 2


async def test_reply_must_match_the_title(service: CommentService) -> None:
    root = await service.create(ALICE, body())
    with pytest.raises(BadRequestError):
        await service.create(
            BOB, CommentCreate(media_type=MediaType.TV, tmdb_id=550, text="x", parent_id=root.id)
        )
    with pytest.raises(NotFoundError):
        await service.create(BOB, body(parent_id=ObjectId()))


async def test_only_the_author_edits(service: CommentService) -> None:
    out = await service.create(ALICE, body())
    with pytest.raises(ForbiddenError):
        await service.edit(BOB, ObjectId(out.id), CommentUpdate(text="hacked"))

    edited = await service.edit(ALICE, ObjectId(out.id), CommentUpdate(text="Even better"))
    assert edited.text == "Even better" and edited.edited_at is not None
    flagged = await service.edit(ALICE, ObjectId(out.id), CommentUpdate(spoiler=True))
    assert flagged.spoiler and flagged.edited_at == edited.edited_at  # flag alone isn't an edit


async def test_delete_rules(service: CommentService, repo: FakeComments) -> None:
    root = await service.create(ALICE, body())
    reply = await service.create(BOB, body("reply", parent_id=root.id))

    with pytest.raises(ForbiddenError):
        await service.delete(BOB, ObjectId(root.id))

    await service.delete(BOB, ObjectId(reply.id))
    await service.delete(BOB, ObjectId(reply.id))  # idempotent, count not decremented twice
    assert repo.rows[ObjectId(root.id)]["reply_count"] == 0

    await service.delete(ADMIN, ObjectId(root.id))  # admins can moderate
    assert repo.rows[ObjectId(root.id)]["deleted_at"] is not None


async def test_deleted_comment_hides_author_and_text(service: CommentService) -> None:
    root = await service.create(ALICE, body("secret"))
    await service.delete(ALICE, ObjectId(root.id))
    [out] = await service._present([await service.comments.get(ObjectId(root.id))], ALICE)
    assert out.is_deleted and out.text == "" and out.author is None and not out.is_mine


async def test_likes_are_idempotent_and_reported(service: CommentService) -> None:
    out = await service.create(ALICE, body())
    cid = ObjectId(out.id)
    assert (await service.like(BOB, cid)).like_count == 1
    assert (await service.like(BOB, cid)).like_count == 1
    assert (await service.like(ALICE, cid)).like_count == 2

    [seen] = await service._present([await service.comments.get(cid)], BOB)
    assert seen.liked_by_me and not seen.is_mine

    assert (await service.unlike(BOB, cid)).model_dump() == {"liked": False, "like_count": 1}
    assert (await service.unlike(BOB, cid)).like_count == 1


async def test_cannot_like_deleted(service: CommentService) -> None:
    out = await service.create(ALICE, body())
    await service.delete(ALICE, ObjectId(out.id))
    with pytest.raises(NotFoundError):
        await service.like(BOB, ObjectId(out.id))


async def test_replies_of_a_reply_are_not_listed(service: CommentService) -> None:
    root = await service.create(ALICE, body())
    reply = await service.create(BOB, body("r", parent_id=root.id))
    with pytest.raises(NotFoundError):
        await service.list_replies(ObjectId(reply.id), cursor=None, limit=5, viewer=None)


def test_feed_window_is_30_days() -> None:
    from app.modules.comments import service as module

    assert timedelta(days=30) == module.TOP_FEED_WINDOW
