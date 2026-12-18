"""Auth endpoints under /auth.

The access token is returned in the JSON body (keep it in memory, send it as
`Authorization: Bearer ...`). The refresh token is set as an httpOnly cookie
scoped to /api/v1/auth, so page JavaScript can never read it and it is only
sent to these endpoints.

Frontend requests to /auth/* must use `credentials: "include"` (axios:
`withCredentials: true`) so the cookie travels.
"""

from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, Request, Response, status

from app.api.deps import DbDep, SettingsDep
from app.common.rate_limit import rate_limit
from app.core.config import Settings
from app.modules.auth.dependencies import CurrentUserDep, UserRepositoryDep
from app.modules.auth.repository import RefreshTokenRepository
from app.modules.auth.schemas import ChangePasswordIn, LoginIn, RegisterIn, TokenOut
from app.modules.auth.service import AuthService, ClientInfo, Session
from app.modules.users.schemas import UserOut

router = APIRouter(prefix="/auth", tags=["auth"])

REFRESH_COOKIE = "zoromv_refresh"


def get_auth_service(db: DbDep, users: UserRepositoryDep, settings: SettingsDep) -> AuthService:
    return AuthService(users, RefreshTokenRepository(db), settings)


AuthServiceDep = Annotated[AuthService, Depends(get_auth_service)]
RefreshCookie = Annotated[str | None, Cookie(alias=REFRESH_COOKIE, include_in_schema=False)]


def _client_info(request: Request) -> ClientInfo:
    return ClientInfo(
        user_agent=request.headers.get("user-agent"),
        ip=request.client.host if request.client else None,
    )


def _cookie_path(settings: Settings) -> str:
    return f"{settings.api_v1_prefix}/auth"


def _respond_with_session(response: Response, session: Session, settings: Settings) -> TokenOut:
    response.set_cookie(
        REFRESH_COOKIE,
        session.refresh_token,
        max_age=settings.refresh_token_expire_days * 24 * 3600,
        path=_cookie_path(settings),
        httponly=True,
        secure=settings.refresh_cookie_secure,
        samesite=settings.refresh_cookie_samesite,
    )
    response.headers["Cache-Control"] = "no-store"  # never cache anything carrying tokens
    return TokenOut(
        access_token=session.access_token,
        expires_in=session.expires_in,
        user=UserOut.model_validate(session.user),
    )


@router.post(
    "/register",
    response_model=TokenOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create an account and sign in",
    dependencies=[Depends(rate_limit("register", limit=5, window_seconds=3600))],
)
async def register(
    body: RegisterIn,
    request: Request,
    response: Response,
    service: AuthServiceDep,
    settings: SettingsDep,
) -> TokenOut:
    session = await service.register(body, _client_info(request))
    return _respond_with_session(response, session, settings)


@router.post(
    "/login",
    response_model=TokenOut,
    summary="Sign in with email and password",
    dependencies=[Depends(rate_limit("login", limit=10, window_seconds=60))],
)
async def login(
    body: LoginIn,
    request: Request,
    response: Response,
    service: AuthServiceDep,
    settings: SettingsDep,
) -> TokenOut:
    session = await service.login(body, _client_info(request))
    return _respond_with_session(response, session, settings)


@router.post(
    "/refresh",
    response_model=TokenOut,
    summary="Get a new access token using the refresh cookie",
    dependencies=[Depends(rate_limit("refresh", limit=30, window_seconds=60))],
)
async def refresh(
    request: Request,
    response: Response,
    service: AuthServiceDep,
    settings: SettingsDep,
    refresh_token: RefreshCookie = None,
) -> TokenOut:
    session = await service.refresh(refresh_token, _client_info(request))
    return _respond_with_session(response, session, settings)


@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Sign out this device",
)
async def logout(
    service: AuthServiceDep,
    settings: SettingsDep,
    refresh_token: RefreshCookie = None,
) -> Response:
    await service.logout(refresh_token)
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    response.delete_cookie(
        REFRESH_COOKIE,
        path=_cookie_path(settings),
        httponly=True,
        secure=settings.refresh_cookie_secure,
        samesite=settings.refresh_cookie_samesite,
    )
    return response


def _clear_refresh_cookie(response: Response, settings: Settings) -> None:
    response.delete_cookie(
        REFRESH_COOKIE,
        path=_cookie_path(settings),
        httponly=True,
        secure=settings.refresh_cookie_secure,
        samesite=settings.refresh_cookie_samesite,
    )


@router.post(
    "/password",
    response_model=TokenOut,
    summary="Change password and sign out other devices",
    description="Every other device is signed out at once. This device gets a new session "
    "(new access token in the body, new refresh cookie).",
    dependencies=[Depends(rate_limit("change-password", limit=5, window_seconds=900))],
)
async def change_password(
    body: ChangePasswordIn,
    request: Request,
    response: Response,
    user: CurrentUserDep,
    service: AuthServiceDep,
    settings: SettingsDep,
) -> TokenOut:
    session = await service.change_password(user, body, _client_info(request))
    return _respond_with_session(response, session, settings)


@router.post(
    "/logout-all",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Sign out every device, including this one",
)
async def logout_all(
    user: CurrentUserDep, service: AuthServiceDep, settings: SettingsDep
) -> Response:
    await service.logout_everywhere(user)
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    _clear_refresh_cookie(response, settings)
    return response
