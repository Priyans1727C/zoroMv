"""Public user models (UserOut, UserUpdate, PreferencesUpdate)."""

from datetime import datetime
from enum import StrEnum
from typing import Annotated, Literal, Self

from pydantic import (
    AfterValidator,
    ConfigDict,
    HttpUrl,
    StringConstraints,
    field_validator,
    model_validator,
)

from app.common.schemas import APIModel
from app.common.types import PyObjectId
from app.modules.users.models import LanguageCode, ServerKey, UserRole

Username = Annotated[
    str,
    StringConstraints(strip_whitespace=True, to_lower=True, pattern=r"^[a-zA-Z0-9_]{3,30}$"),
]
DisplayName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]


def _https_only(url: HttpUrl) -> HttpUrl:
    if url.scheme != "https":
        raise ValueError("must be an https:// URL")
    return url


AvatarUrl = Annotated[HttpUrl, AfterValidator(_https_only)]


class UserOut(APIModel):
    id: PyObjectId
    email: str
    username: str | None  # None until they choose one
    display_name: str | None
    avatar_url: str | None = None
    role: UserRole
    created_at: datetime


class _PatchModel(APIModel):
    """PATCH bodies: unknown fields are an error, so typos don't silently do nothing."""

    model_config = ConfigDict(extra="forbid")


class UserUpdate(_PatchModel):
    username: Username | None = None  # can be changed, not removed
    display_name: DisplayName | None = None  # send null to go by the username
    avatar_url: AvatarUrl | None = None  # send null to remove the avatar

    @field_validator("username")
    @classmethod
    def _keep_username(cls, username: str | None) -> str:
        if username is None:
            raise ValueError("can't be removed")
        return username


class PreferencesUpdate(_PatchModel):
    language: LanguageCode | None = None
    autoplay_next_episode: bool | None = None
    preferred_audio: Literal["sub", "dub"] | None = None
    default_server: ServerKey | None = None


# ---------------------------------------------------------------- admin


class AdminUserFilter(StrEnum):
    ALL = "all"
    ADMINS = "admins"
    BLOCKED = "blocked"


class AdminUserOut(UserOut):
    is_active: bool
    last_login_at: datetime | None


class AdminUserUpdate(_PatchModel):
    role: UserRole | None = None
    is_active: bool | None = None

    @model_validator(mode="after")
    def _not_empty(self) -> Self:
        if self.role is None and self.is_active is None:
            raise ValueError("send role and/or is_active")
        return self
