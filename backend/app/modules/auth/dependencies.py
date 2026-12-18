"""Auth dependencies for routes: who is calling, and are they allowed.

zoroMv is guest-first: browsing and watching never need an account. An account
only stores the user's own data (history, favourites, comments, preferences).
Pick the dependency that matches the route:

    async def handler(user: CurrentUserDep): ...        # account required (401 for guests)
    async def handler(user: OptionalUserDep): ...       # guests welcome; `user` is None for them
    @router.post(..., dependencies=[AdminOnly])          # admins only

tests/unit/test_access_policy.py lists which routes require an account, so
changing a route's access level is always a deliberate, reviewed change.
"""

from typing import Annotated

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.api.deps import DbDep, SettingsDep
from app.core.config import Settings
from app.core.exceptions import ForbiddenError, UnauthorizedError
from app.core.security import decode_access_token
from app.modules.users.models import User, UserRole
from app.modules.users.repository import UserRepository

# auto_error=False: we raise our own 401 so it uses the standard error format.
_bearer = HTTPBearer(auto_error=False, description="Access token from /auth/login")

BearerCredentials = Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)]


def get_user_repository(db: DbDep) -> UserRepository:
    return UserRepository(db)


UserRepositoryDep = Annotated[UserRepository, Depends(get_user_repository)]


async def _user_from_token(token: str, settings: Settings, users: UserRepository) -> User:
    claims = decode_access_token(token, settings)

    # Look the user up on every request, so a disabled or deleted account loses
    # access immediately instead of when its token expires.
    user = await users.get_by_id(claims.user_id)
    if user is None or not user.is_active:
        raise UnauthorizedError("Account no longer available")
    if claims.session_version != user.session_version:
        raise UnauthorizedError("Session ended, please sign in again")
    return user


async def get_current_user(
    settings: SettingsDep, users: UserRepositoryDep, credentials: BearerCredentials
) -> User:
    if credentials is None:
        raise UnauthorizedError("Sign in to use this feature")
    return await _user_from_token(credentials.credentials, settings, users)


async def get_optional_user(
    settings: SettingsDep, users: UserRepositoryDep, credentials: BearerCredentials
) -> User | None:
    """The signed-in user, or None for a guest.

    A token that is *present but invalid or expired* is still a 401, not a silent
    downgrade to guest: the frontend should refresh it and retry, otherwise a
    signed-in user would suddenly see guest results.
    """
    if credentials is None:
        return None
    return await _user_from_token(credentials.credentials, settings, users)


CurrentUserDep = Annotated[User, Depends(get_current_user)]
OptionalUserDep = Annotated[User | None, Depends(get_optional_user)]


async def require_admin(user: CurrentUserDep) -> User:
    if user.role != UserRole.ADMIN:
        raise ForbiddenError("Admin access required")
    return user


AdminOnly = Depends(require_admin)
