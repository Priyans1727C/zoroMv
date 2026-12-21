"""Auth business logic: register, log in, rotate refresh tokens, log out.

Refresh token rotation, in short:
  * every refresh marks the presented token as used and issues a new one;
  * presenting a used token again means it was probably stolen, so every token
    in that family is revoked and the device has to log in again;
  * except within REUSE_GRACE_SECONDS of the rotation: two browser tabs that
    refresh at the same moment would otherwise log the user out.
"""

import logging
import uuid
from dataclasses import dataclass
from datetime import timedelta
from typing import NoReturn

from bson import ObjectId
from pymongo.errors import DuplicateKeyError

from app.common.utils import utcnow
from app.core.config import Settings
from app.core.exceptions import BadRequestError, ConflictError, ForbiddenError, UnauthorizedError
from app.core.security import (
    burn_password_check,
    create_access_token,
    hash_password,
    hash_token,
    new_refresh_token,
    verify_password,
)
from app.modules.auth.repository import RefreshTokenRepository
from app.modules.auth.schemas import ChangePasswordIn, LoginIn, RegisterIn
from app.modules.users.models import User, UserRole
from app.modules.users.repository import UserRepository

logger = logging.getLogger(__name__)

REUSE_GRACE_SECONDS = 10
INVALID_CREDENTIALS = "Invalid email or password"


@dataclass(frozen=True, slots=True)
class ClientInfo:
    user_agent: str | None = None
    ip: str | None = None


@dataclass(frozen=True, slots=True)
class Session:
    user: User
    access_token: str
    expires_in: int
    refresh_token: str


class AuthService:
    def __init__(
        self,
        users: UserRepository,
        tokens: RefreshTokenRepository,
        settings: Settings,
    ) -> None:
        self.users = users
        self.tokens = tokens
        self.settings = settings

    async def register(self, data: RegisterIn, client: ClientInfo) -> Session:
        try:
            user = await self.users.create(
                {
                    "email": data.email.lower(),
                    "username": data.username,
                    "display_name": data.display_name or data.username,
                    "password_hash": await hash_password(data.password),
                    "role": UserRole.USER.value,
                    "is_active": True,
                    "avatar_url": None,
                    "preferences": {},
                    "last_login_at": utcnow(),
                }
            )
        except DuplicateKeyError as exc:
            field = next(iter((exc.details or {}).get("keyPattern", {})), "account")
            raise ConflictError(
                f"That {field} is already registered", details={"field": field}
            ) from None

        logger.info("New user registered: %s", user.id)
        return await self._start_session(user, client)

    async def login(self, data: LoginIn, client: ClientInfo) -> Session:
        user = await self.users.get_by_email(data.email)
        if user is None:
            await burn_password_check(data.password)
            raise UnauthorizedError(INVALID_CREDENTIALS)

        is_valid, upgraded_hash = await verify_password(data.password, user.password_hash)
        if not is_valid:
            raise UnauthorizedError(INVALID_CREDENTIALS)
        # Checked only after the password, so this can't be used to probe for accounts.
        if not user.is_active:
            raise ForbiddenError("This account has been disabled")

        await self.users.record_login(user.id, new_password_hash=upgraded_hash)
        return await self._start_session(user, client)

    async def refresh(self, raw_token: str | None, client: ClientInfo) -> Session:
        if not raw_token:
            raise UnauthorizedError("Missing refresh token")

        token_hash = hash_token(raw_token)
        next_token = new_refresh_token()
        record = await self.tokens.rotate(token_hash, hash_token(next_token))

        if record is None:
            await self._handle_unusable_token(token_hash)

        if record["expires_at"] <= utcnow():
            raise UnauthorizedError("Refresh token expired")

        user = await self.users.get_by_id(record["user_id"])
        if user is None or not user.is_active:
            await self.tokens.revoke_family(record["family_id"])
            raise UnauthorizedError("Account no longer available")

        await self._store_refresh_token(user.id, record["family_id"], next_token, client)
        access_token, expires_in = create_access_token(
            str(user.id), user.role, self.settings, user.session_version
        )
        return Session(user, access_token, expires_in, next_token)

    async def logout(self, raw_token: str | None) -> None:
        """Revoke this device's session. Safe to call with a missing or unknown token."""
        if not raw_token:
            return
        record = await self.tokens.get(hash_token(raw_token))
        if record is not None:
            await self.tokens.revoke_family(record["family_id"])

    async def change_password(
        self, user: User, data: ChangePasswordIn, client: ClientInfo
    ) -> Session:
        """Set a new password, sign out every other device, and start a fresh session here."""
        is_valid, _ = await verify_password(data.current_password, user.password_hash)
        if not is_valid:
            raise BadRequestError(
                "Current password is incorrect", details={"field": "current_password"}
            )
        if data.new_password == data.current_password:
            raise BadRequestError(
                "The new password must be different", details={"field": "new_password"}
            )

        updated = await self.users.bump_session_version(
            user.id, {"password_hash": await hash_password(data.new_password)}
        )
        if updated is None:
            raise UnauthorizedError("Account no longer available")
        revoked = await self.tokens.revoke_all_for_user(user.id)
        logger.info("Password changed for user %s; %d session(s) revoked", user.id, revoked)
        return await self._start_session(updated, client)

    async def logout_everywhere(self, user: User) -> None:
        """Sign out every device, including this one."""
        await self.users.bump_session_version(user.id)
        revoked = await self.tokens.revoke_all_for_user(user.id)
        logger.info("User %s logged out everywhere; %d session(s) revoked", user.id, revoked)

    # -------------------------------------------------------------- helpers

    async def _start_session(self, user: User, client: ClientInfo) -> Session:
        refresh_token = new_refresh_token()
        await self._store_refresh_token(user.id, uuid.uuid4().hex, refresh_token, client)
        access_token, expires_in = create_access_token(
            str(user.id), user.role, self.settings, user.session_version
        )
        return Session(user, access_token, expires_in, refresh_token)

    async def _store_refresh_token(
        self, user_id: ObjectId, family_id: str, raw_token: str, client: ClientInfo
    ) -> None:
        await self.tokens.create(
            user_id=user_id,
            family_id=family_id,
            token_hash=hash_token(raw_token),
            expires_at=utcnow() + timedelta(days=self.settings.refresh_token_expire_days),
            user_agent=(client.user_agent or "")[:200] or None,
            ip=client.ip,
        )

    async def _handle_unusable_token(self, token_hash: str) -> NoReturn:
        """The token is unknown, logged out, or already used. Always raises."""
        existing = await self.tokens.get(token_hash)
        if existing is None:
            raise UnauthorizedError("Invalid refresh token")

        if existing.get("replaced_by") is None:
            # Revoked without being rotated: logged out, or its family was revoked earlier.
            raise UnauthorizedError("Session ended, please log in again")

        if utcnow() - existing["revoked_at"] < timedelta(seconds=REUSE_GRACE_SECONDS):
            # Most likely a parallel refresh from another tab: it already got the new cookie.
            raise UnauthorizedError("Refresh token already used")

        revoked = await self.tokens.revoke_family(existing["family_id"])
        logger.warning(
            "Refresh token reuse for user %s: revoked %d token(s) in family %s",
            existing["user_id"],
            revoked,
            existing["family_id"],
        )
        raise UnauthorizedError("Session expired, please log in again")
