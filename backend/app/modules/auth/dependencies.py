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

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.api.deps import DbDep
from app.core.exceptions import EmailNotVerifiedError, ForbiddenError, UnauthorizedError
from app.integrations.firebase import FirebaseAuth, FirebaseIdentity
from app.modules.users.models import User, UserRole
from app.modules.users.repository import UserRepository

# auto_error=False: we raise our own 401 so it uses the standard error format.
_bearer = HTTPBearer(auto_error=False, description="Firebase ID token")

BearerCredentials = Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)]


def get_user_repository(db: DbDep) -> UserRepository:
    return UserRepository(db)


def get_firebase(request: Request) -> FirebaseAuth:
    """The single Firebase client created in the app lifespan."""
    return request.app.state.firebase


UserRepositoryDep = Annotated[UserRepository, Depends(get_user_repository)]
FirebaseDep = Annotated[FirebaseAuth, Depends(get_firebase)]


async def _verified_identity(token: str, firebase: FirebaseAuth) -> FirebaseIdentity:
    identity = await firebase.verify(token)
    if not identity.email_verified:
        raise EmailNotVerifiedError()
    return identity


async def get_identity(firebase: FirebaseDep, credentials: BearerCredentials) -> FirebaseIdentity:
    """Who Firebase says is calling. They may not have a zoroMv account yet."""
    if credentials is None:
        raise UnauthorizedError("Sign in to use this feature")
    return await _verified_identity(credentials.credentials, firebase)


IdentityDep = Annotated[FirebaseIdentity, Depends(get_identity)]


async def _user_from_token(token: str, firebase: FirebaseAuth, users: UserRepository) -> User:
    identity = await _verified_identity(token, firebase)

    # Look the user up on every request, so a disabled or deleted account loses
    # access immediately instead of when its token expires.
    user = await users.get_by_firebase_uid(identity.uid)
    if user is None or not user.is_active:
        raise UnauthorizedError("Account no longer available")
    if identity.auth_time < user.sessions_valid_from:
        raise UnauthorizedError("Session ended, please sign in again")
    return user


async def get_current_user(
    firebase: FirebaseDep, users: UserRepositoryDep, credentials: BearerCredentials
) -> User:
    if credentials is None:
        raise UnauthorizedError("Sign in to use this feature")
    return await _user_from_token(credentials.credentials, firebase, users)


async def get_optional_user(
    firebase: FirebaseDep, users: UserRepositoryDep, credentials: BearerCredentials
) -> User | None:
    """The signed-in user, or None for a guest.

    A token that is *present but invalid or expired* is still a 401, not a silent
    downgrade to guest: the frontend should refresh it and retry, otherwise a
    signed-in user would suddenly see guest results.
    """
    if credentials is None:
        return None
    return await _user_from_token(credentials.credentials, firebase, users)


CurrentUserDep = Annotated[User, Depends(get_current_user)]
OptionalUserDep = Annotated[User | None, Depends(get_optional_user)]


async def require_admin(user: CurrentUserDep) -> User:
    if user.role != UserRole.ADMIN:
        raise ForbiddenError("Admin access required")
    return user


AdminOnly = Depends(require_admin)
