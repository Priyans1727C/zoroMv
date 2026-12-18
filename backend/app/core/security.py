"""Password hashing and access/refresh token helpers.

- Passwords: argon2id via pwdlib. Hashing is deliberately slow (~50-100 ms of CPU),
  so it runs in a worker thread instead of blocking the event loop.
- Access tokens: short-lived signed JWTs, sent as `Authorization: Bearer <token>`.
- Refresh tokens: random opaque strings. Only their SHA-256 hash is stored, so a
  database leak doesn't hand out working sessions.
"""

import hashlib
import secrets
from dataclasses import dataclass
from datetime import timedelta
from functools import cache

import jwt
from pwdlib import PasswordHash
from starlette.concurrency import run_in_threadpool

from app.common.utils import utcnow
from app.core.config import Settings
from app.core.exceptions import UnauthorizedError

_hasher = PasswordHash.recommended()

ACCESS_TOKEN_TYPE = "access"
TOKEN_ISSUER = "zoromv"


# ------------------------------------------------------------------ passwords


async def hash_password(password: str) -> str:
    return await run_in_threadpool(_hasher.hash, password)


async def verify_password(password: str, password_hash: str) -> tuple[bool, str | None]:
    """Returns (is_valid, new_hash). new_hash is set when the stored hash uses outdated
    parameters and should be replaced, so users are upgraded silently as they log in."""
    return await run_in_threadpool(_hasher.verify_and_update, password, password_hash)


@cache
def _dummy_hash() -> str:
    return _hasher.hash("timing-equaliser")


async def burn_password_check(password: str) -> None:
    """Spend the same time as a real check, so "unknown email" and "wrong password"
    can't be told apart by how long login takes."""
    await run_in_threadpool(_hasher.verify, password, _dummy_hash())


# -------------------------------------------------------------- access tokens


@dataclass(frozen=True, slots=True)
class AccessTokenClaims:
    user_id: str
    role: str
    # Must match the user's current session_version; bumping it (password change,
    # "log out everywhere") invalidates every access token issued before.
    session_version: int = 0


def create_access_token(
    user_id: str, role: str, settings: Settings, session_version: int = 0
) -> tuple[str, int]:
    """Returns (token, lifetime in seconds)."""
    lifetime = timedelta(minutes=settings.access_token_expire_minutes)
    now = utcnow()
    payload = {
        "sub": user_id,
        "role": role,
        "sv": session_version,
        "type": ACCESS_TOKEN_TYPE,
        "iss": TOKEN_ISSUER,
        "iat": now,
        "exp": now + lifetime,
    }
    token = jwt.encode(
        payload, settings.jwt_secret_key.get_secret_value(), algorithm=settings.jwt_algorithm
    )
    return token, int(lifetime.total_seconds())


def decode_access_token(token: str, settings: Settings) -> AccessTokenClaims:
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret_key.get_secret_value(),
            algorithms=[settings.jwt_algorithm],  # pinned: never trust the token's own "alg"
            issuer=TOKEN_ISSUER,
            options={"require": ["sub", "exp", "iat", "iss", "type"]},
        )
    except jwt.ExpiredSignatureError:
        raise UnauthorizedError("Access token expired") from None
    except jwt.InvalidTokenError:
        raise UnauthorizedError("Invalid access token") from None

    if payload.get("type") != ACCESS_TOKEN_TYPE:
        raise UnauthorizedError("Invalid access token")
    try:
        session_version = int(payload.get("sv", 0))
    except (TypeError, ValueError):
        raise UnauthorizedError("Invalid access token") from None
    return AccessTokenClaims(
        user_id=payload["sub"], role=payload.get("role", "user"), session_version=session_version
    )


# ------------------------------------------------------------- refresh tokens


def new_refresh_token() -> str:
    return secrets.token_urlsafe(32)  # 256 bits of randomness


def hash_token(token: str) -> str:
    # A fast hash is fine here: the token is random, so there is nothing to brute-force.
    return hashlib.sha256(token.encode()).hexdigest()
