import pytest
from bson import ObjectId
from pydantic import BaseModel, ValidationError

from app.common.pagination import PageParams, paginate
from app.common.types import PyObjectId
from app.common.utils import slugify


class Doc(BaseModel):
    id: PyObjectId


def test_object_id_accepts_string_and_serializes_back() -> None:
    raw = "6763a1f0c2b4e5d6f7a8b9c0"

    doc = Doc(id=raw)

    assert isinstance(doc.id, ObjectId)
    assert doc.model_dump(mode="json") == {"id": raw}
    assert doc.model_dump()["id"] == ObjectId(raw)  # stays an ObjectId for MongoDB


def test_object_id_rejects_garbage() -> None:
    with pytest.raises(ValidationError):
        Doc(id="not-an-id")


@pytest.mark.parametrize(
    ("page", "limit", "skip"),
    [(1, 20, 0), (2, 20, 20), (3, 10, 20)],
)
def test_page_params_skip(page: int, limit: int, skip: int) -> None:
    assert PageParams(page=page, limit=limit).skip == skip


def test_paginate_counts_pages() -> None:
    result = paginate(["a", "b"], total=45, params=PageParams(page=1, limit=20))

    assert result.total_pages == 3
    assert result.items == ["a", "b"]


def test_paginate_empty() -> None:
    assert paginate([], total=0, params=PageParams()).total_pages == 0


@pytest.mark.parametrize(
    ("text", "slug"),
    [
        ("Avengers: Endgame", "avengers-endgame"),
        ("  Spider-Man: No Way Home!  ", "spider-man-no-way-home"),
        ("Amélie", "amelie"),
    ],
)
def test_slugify(text: str, slug: str) -> None:
    assert slugify(text) == slug
