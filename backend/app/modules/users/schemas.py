"""Public user models (UserOut, UserUpdate, PreferencesUpdate)."""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, ConfigDict, HttpUrl, StringConstraints

from app.common.schemas import APIModel
from app.common.types import PyObjectId
from app.modules.users.models import LanguageCode, ServerKey, UserRole

DisplayName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]


def _https_only(url: HttpUrl) -> HttpUrl:
    if url.scheme != "https":
        raise ValueError("must be an https:// URL")
    return url


AvatarUrl = Annotated[HttpUrl, AfterValidator(_https_only)]


class UserOut(APIModel):
    id: PyObjectId
    email: str
    username: str
    display_name: str
    avatar_url: str | None = None
    role: UserRole
    created_at: datetime


class _PatchModel(APIModel):
    """PATCH bodies: unknown fields are an error, so typos don't silently do nothing."""

    model_config = ConfigDict(extra="forbid")


class UserUpdate(_PatchModel):
    display_name: DisplayName | None = None
    avatar_url: AvatarUrl | None = None  # send null to remove the avatar


class PreferencesUpdate(_PatchModel):
    language: LanguageCode | None = None
    autoplay_next_episode: bool | None = None
    preferred_audio: Literal["sub", "dub"] | None = None
    default_server: ServerKey | None = None
