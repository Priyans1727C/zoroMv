"""Auth endpoints under /auth.

Signing up, signing in, passwords and emails all happen between the browser and
Firebase. The browser then sends its Firebase ID token as `Authorization: Bearer ...`:
once to POST /auth/session, which creates the account on first use, and with every
request that needs an account.
"""

from typing import Annotated

from fastapi import APIRouter, Depends, Response, status

from app.common.rate_limit import rate_limit
from app.modules.auth.dependencies import (
    CurrentUserDep,
    FirebaseDep,
    IdentityDep,
    UserRepositoryDep,
)
from app.modules.auth.service import AuthService
from app.modules.users.schemas import UserOut

router = APIRouter(prefix="/auth", tags=["auth"])


def get_auth_service(users: UserRepositoryDep, firebase: FirebaseDep) -> AuthService:
    return AuthService(users, firebase)


AuthServiceDep = Annotated[AuthService, Depends(get_auth_service)]


@router.post(
    "/session",
    response_model=UserOut,
    summary="The account for a Firebase sign-in, created on first use",
    dependencies=[Depends(rate_limit("session", limit=30, window_seconds=60))],
)
async def open_session(identity: IdentityDep, service: AuthServiceDep) -> UserOut:
    return UserOut.model_validate(await service.sign_in(identity))


@router.post(
    "/logout-all",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Sign out every device, including this one",
)
async def logout_all(user: CurrentUserDep, service: AuthServiceDep) -> Response:
    await service.logout_everywhere(user)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
