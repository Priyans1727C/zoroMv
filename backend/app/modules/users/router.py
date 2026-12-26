"""Endpoints under /users: the signed-in user's profile and preferences."""

from typing import Annotated

from fastapi import APIRouter, Depends

from app.common.rate_limit import rate_limit
from app.modules.auth.dependencies import CurrentUserDep, UserRepositoryDep
from app.modules.users.models import UserPreferences
from app.modules.users.schemas import PreferencesUpdate, UserOut, UserUpdate
from app.modules.users.service import UserService

router = APIRouter(prefix="/users", tags=["users"])


def get_user_service(users: UserRepositoryDep) -> UserService:
    return UserService(users)


UserServiceDep = Annotated[UserService, Depends(get_user_service)]


@router.get("/me", response_model=UserOut, summary="The signed-in user")
async def read_me(user: CurrentUserDep) -> UserOut:
    return UserOut.model_validate(user)


@router.patch(
    "/me",
    response_model=UserOut,
    summary="Update username, display name or avatar",
    # A new avatar link makes us open it, so don't let anyone do that endlessly.
    dependencies=[Depends(rate_limit("profile", limit=20, window_seconds=60))],
)
async def update_me(body: UserUpdate, user: CurrentUserDep, service: UserServiceDep) -> UserOut:
    return UserOut.model_validate(await service.update_profile(user, body))


@router.get("/me/preferences", response_model=UserPreferences, summary="Player and UI settings")
async def read_preferences(user: CurrentUserDep) -> UserPreferences:
    return user.preferences


@router.patch(
    "/me/preferences",
    response_model=UserPreferences,
    summary="Update some settings (only the fields sent change)",
)
async def update_preferences(
    body: PreferencesUpdate, user: CurrentUserDep, service: UserServiceDep
) -> UserPreferences:
    return await service.update_preferences(user, body)
