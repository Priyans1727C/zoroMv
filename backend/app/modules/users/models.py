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
    """A stored user. Passwords live in Firebase, never here. API responses use UserOut."""

    model_config = ConfigDict(populate_by_name=True)

    id: PyObjectId = Field(alias="_id")
    firebase_uid: str
    email: str  # verified by Firebase; stored lowercased
    # Both stay empty until the user sets up their profile (Google sign-ins bring a name).
    username: str | None = None  # stored lowercased; unique handle
    display_name: str | None = None
    role: UserRole = UserRole.USER
    is_active: bool = True
    avatar_url: str | None = None
    preferences: UserPreferences = Field(default_factory=UserPreferences)
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)
    last_login_at: datetime | None = None
    # Notifications up to this time have been seen. None: everything since they joined is new.
    notifications_read_at: datetime | None = None
    # Sign-ins before this Unix time are refused ("log out everywhere" sets it to now).
    sessions_valid_from: int = 0
