"""Request/response models for auth."""

from typing import Annotated, Literal

from pydantic import ConfigDict, EmailStr, StringConstraints

from app.common.schemas import APIModel
from app.modules.users.schemas import DisplayName, UserOut

Username = Annotated[
    str,
    StringConstraints(strip_whitespace=True, to_lower=True, pattern=r"^[a-zA-Z0-9_]{3,30}$"),
]
# 128 is a ceiling against hash-flooding, not a recommendation.
NewPassword = Annotated[str, StringConstraints(min_length=8, max_length=128)]


class _StrictModel(APIModel):
    model_config = ConfigDict(extra="forbid")


class RegisterIn(_StrictModel):
    email: EmailStr
    username: Username
    password: NewPassword
    display_name: DisplayName | None = None  # defaults to the username


class LoginIn(_StrictModel):
    email: EmailStr
    password: Annotated[str, StringConstraints(min_length=1, max_length=128)]


class ChangePasswordIn(_StrictModel):
    current_password: Annotated[str, StringConstraints(min_length=1, max_length=128)]
    new_password: NewPassword


class TokenOut(APIModel):
    """Returned by register, login and refresh. The refresh token is set as a cookie, not here."""

    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int  # seconds
    user: UserOut
