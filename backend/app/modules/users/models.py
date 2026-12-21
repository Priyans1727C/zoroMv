"""MongoDB document shape for the users collection."""

from datetime import datetime
from enum import StrEnum
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.common.types import PyObjectId
from app.common.utils import utcnow


class UserRole(StrEnum):
    USER = "user"
    ADMIN = "admin"


LanguageCode = Annotated[str, StringConstraints(pattern=r"^[a-z]{2}(-[A-Z]{2})?$")]
ServerKey = Annotated[str, StringConstraints(pattern=r"^[a-z0-9][a-z0-9-]{1,39}$")]


class UserPreferences(BaseModel):
    """Per-user player and UI settings (backs the Settings page)."""

    language: LanguageCode = "en-US"
    autoplay_next_episode: bool = True
    preferred_audio: Literal["sub", "dub"] = "sub"
    default_server: ServerKey | None = None  # a streaming server `key`; None = first available


class User(BaseModel):
    """A stored user. `password_hash` never leaves the backend: API responses use UserOut."""

    model_config = ConfigDict(populate_by_name=True)

    id: PyObjectId = Field(alias="_id")
    email: str  # stored lowercased
    username: str  # stored lowercased; unique handle
    display_name: str
    password_hash: str
    role: UserRole = UserRole.USER
    is_active: bool = True
    avatar_url: str | None = None
    preferences: UserPreferences = Field(default_factory=UserPreferences)
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)
    last_login_at: datetime | None = None
    # Bumped to sign out every device at once (see core.security.AccessTokenClaims).
    session_version: int = 0
