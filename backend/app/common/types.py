"""Custom pydantic types, e.g. PyObjectId and MediaType."""

from enum import StrEnum
from typing import Annotated, Any

from bson import ObjectId
from pydantic import PlainSerializer, PlainValidator, WithJsonSchema


def _to_object_id(value: Any) -> ObjectId:
    if isinstance(value, ObjectId):
        return value
    if isinstance(value, str) and ObjectId.is_valid(value):
        return ObjectId(value)
    raise ValueError("must be a 24-character hex ObjectId")


# ObjectId inside the app and in MongoDB, a plain string in JSON.
PyObjectId = Annotated[
    ObjectId,
    PlainValidator(_to_object_id),
    PlainSerializer(str, return_type=str, when_used="json"),
    WithJsonSchema(
        {"type": "string", "pattern": "^[0-9a-f]{24}$", "example": "6763a1f0c2b4e5d6f7a8b9c0"}
    ),
]


class MediaType(StrEnum):
    """Matches TMDB's naming, so values pass straight through to TMDB URLs."""

    MOVIE = "movie"
    TV = "tv"


def episode_fields_error(
    media_type: MediaType, season: int | None, episode: int | None
) -> str | None:
    """The one rule for season/episode, shared by streaming and history.

    TV needs both; movies must have neither. Returns an error message, or None if valid,
    so callers can raise whatever error type fits (400 in services, ValueError in models).
    """
    if media_type is MediaType.TV and (season is None or episode is None):
        return "TV shows need both 'season' and 'episode'"
    if media_type is MediaType.MOVIE and (season is not None or episode is not None):
        return "'season' and 'episode' only apply to TV shows"
    return None
