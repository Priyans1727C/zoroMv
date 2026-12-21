from datetime import timedelta

import jwt
import pytest
from pydantic import SecretStr, ValidationError

from app.common.utils import utcnow
from app.core.config import Settings
from app.core.exceptions import UnauthorizedError
from app.core.security import (
    burn_password_check,
    create_access_token,
    decode_access_token,
    hash_password,
    hash_token,
    new_refresh_token,
    verify_password,
)

# ------------------------------------------------------------------ passwords


async def test_password_round_trip() -> None:
    hashed = await hash_password("correct horse battery")

    assert hashed.startswith("$argon2id$")
    assert await verify_password("correct horse battery", hashed) == (True, None)
    assert (await verify_password("wrong", hashed))[0] is False


async def test_same_password_hashes_differently() -> None:
    assert await hash_password("same-password") != await hash_password("same-password")


async def test_burn_password_check_does_not_raise() -> None:
    await burn_password_check("anything")


# -------------------------------------------------------------- access tokens


def test_access_token_round_trip(settings: Settings) -> None:
    token, expires_in = create_access_token("6763a1f0c2b4e5d6f7a8b9c0", "admin", settings)

    claims = decode_access_token(token, settings)

    assert claims.user_id == "6763a1f0c2b4e5d6f7a8b9c0"
    assert claims.role == "admin"
    assert expires_in == settings.access_token_expire_minutes * 60


def _sign(payload: dict, settings: Settings, **kwargs) -> str:
    return jwt.encode(payload, settings.jwt_secret_key.get_secret_value(), **kwargs)


def _claims(**overrides) -> dict:
    now = utcnow()
    return {
        "sub": "u1",
        "role": "user",
        "type": "access",
        "iss": "zoromv",
        "iat": now,
        "exp": now + timedelta(minutes=5),
        **overrides,
    }


@pytest.mark.parametrize(
    ("make_token", "message"),
    [
        (lambda s: _sign(_claims(exp=utcnow() - timedelta(seconds=1)), s), "expired"),
        (lambda s: _sign(_claims(type="refresh"), s), "Invalid"),
        (lambda s: _sign(_claims(iss="someone-else"), s), "Invalid"),
        (lambda s: _sign({k: v for k, v in _claims().items() if k != "sub"}, s), "Invalid"),
        (lambda s: jwt.encode(_claims(), "a-different-secret-that-is-32-chars!"), "Invalid"),
        (lambda s: jwt.encode(_claims(), None, algorithm="none"), "Invalid"),  # alg=none attack
        (lambda s: create_access_token("u1", "user", s)[0][:-4] + "abcd", "Invalid"),  # tampered
        (lambda s: "not.a.jwt", "Invalid"),
    ],
)
def test_bad_access_tokens_are_rejected(settings: Settings, make_token, message: str) -> None:
    with pytest.raises(UnauthorizedError, match=message):
        decode_access_token(make_token(settings), settings)


# ------------------------------------------------------------- refresh tokens


def test_refresh_tokens_are_random_and_hash_stably() -> None:
    a, b = new_refresh_token(), new_refresh_token()

    assert a != b and len(a) >= 43
    assert hash_token(a) == hash_token(a) != hash_token(b)
    assert a not in hash_token(a)


# --------------------------------------------------------------------- config


@pytest.mark.parametrize(
    ("overrides", "message"),
    [
        ({"jwt_secret_key": "short"}, "at least 32"),
        (
            {"app_env": "production", "jwt_secret_key": "change-me-to-a-long-random-string"},
            "placeholder",
        ),
        (
            {"refresh_cookie_samesite": "none", "refresh_cookie_secure": False},
            "requires REFRESH_COOKIE_SECURE",
        ),
    ],
)
def test_unsafe_auth_settings_are_rejected(
    settings: Settings, overrides: dict, message: str
) -> None:
    data = settings.model_dump()
    data.update({k: SecretStr(v) if k == "jwt_secret_key" else v for k, v in overrides.items()})

    with pytest.raises(ValidationError, match=message):
        Settings(**data)


def test_access_token_carries_session_version(settings) -> None:
    token, _ = create_access_token("u1", "user", settings, session_version=3)
    assert decode_access_token(token, settings).session_version == 3
    legacy, _ = create_access_token("u1", "user", settings)
    assert decode_access_token(legacy, settings).session_version == 0
