"""AuthService against in-memory repositories: the session rules, without a database."""

from datetime import timedelta
from typing import Any

import pytest
from bson import ObjectId
from pymongo.errors import DuplicateKeyError

from app.common.utils import utcnow
from app.core.config import Settings
from app.core.exceptions import BadRequestError, ConflictError, ForbiddenError, UnauthorizedError
from app.core.security import decode_access_token, hash_token
from app.modules.auth import service as service_module
from app.modules.auth.schemas import ChangePasswordIn, LoginIn, RegisterIn
from app.modules.auth.service import AuthService, ClientInfo
from app.modules.users.models import User

CLIENT = ClientInfo(user_agent="pytest", ip="127.0.0.1")
PASSWORD = "s3cret-password"


class FakeUsers:
    def __init__(self) -> None:
        self.docs: dict[ObjectId, dict[str, Any]] = {}

    async def create(self, data: dict[str, Any]) -> User:
        for field in ("email", "username"):
            if any(d[field] == data[field] for d in self.docs.values()):
                raise DuplicateKeyError("dup", 11000, {"keyPattern": {field: 1}})
        doc = {**data, "_id": ObjectId(), "created_at": utcnow(), "updated_at": utcnow()}
        self.docs[doc["_id"]] = doc
        return User.model_validate(doc)

    async def get_by_id(self, user_id: Any) -> User | None:
        doc = self.docs.get(ObjectId(user_id))
        return User.model_validate(doc) if doc else None

    async def get_by_email(self, email: str) -> User | None:
        doc = next((d for d in self.docs.values() if d["email"] == email.lower()), None)
        return User.model_validate(doc) if doc else None

    async def record_login(self, user_id: ObjectId, *, new_password_hash: str | None) -> None:
        self.docs[user_id]["last_login_at"] = utcnow()

    async def bump_session_version(self, user_id: ObjectId, fields: dict | None = None) -> User:
        doc = self.docs[user_id]
        doc.update(fields or {})
        doc["session_version"] = doc.get("session_version", 0) + 1
        return User.model_validate(doc)


class FakeTokens:
    def __init__(self) -> None:
        self.docs: dict[str, dict[str, Any]] = {}

    async def create(self, **doc: Any) -> None:
        self.docs[doc["token_hash"]] = {**doc, "revoked_at": None, "replaced_by": None}

    async def rotate(self, token_hash: str, new_token_hash: str) -> dict[str, Any] | None:
        doc = self.docs.get(token_hash)
        if doc is None or doc["revoked_at"] is not None:
            return None
        before = dict(doc)
        doc.update(revoked_at=utcnow(), replaced_by=new_token_hash)
        return before

    async def get(self, token_hash: str) -> dict[str, Any] | None:
        return self.docs.get(token_hash)

    async def revoke_family(self, family_id: str) -> int:
        count = 0
        for doc in self.docs.values():
            if doc["family_id"] == family_id and doc["revoked_at"] is None:
                doc["revoked_at"] = utcnow()
                count += 1
        return count

    async def revoke_all_for_user(self, user_id: ObjectId) -> int:
        count = 0
        for doc in self.docs.values():
            if doc["user_id"] == user_id and doc["revoked_at"] is None:
                doc["revoked_at"] = utcnow()
                count += 1
        return count

    def active(self) -> list[dict[str, Any]]:
        return [d for d in self.docs.values() if d["revoked_at"] is None]


@pytest.fixture
def users() -> FakeUsers:
    return FakeUsers()


@pytest.fixture
def tokens() -> FakeTokens:
    return FakeTokens()


@pytest.fixture
def service(users: FakeUsers, tokens: FakeTokens, settings: Settings) -> AuthService:
    return AuthService(users, tokens, settings)  # type: ignore[arg-type]


async def register(service: AuthService, email: str = "Neo@Example.com", username: str = "neo"):
    return await service.register(
        RegisterIn(email=email, username=username, password=PASSWORD), CLIENT
    )


# ------------------------------------------------------------ register / login


async def test_register_normalises_and_starts_a_session(
    service: AuthService, tokens: FakeTokens, settings: Settings
) -> None:
    session = await register(service, username="Neo_1")

    assert session.user.email == "neo@example.com"
    assert session.user.username == "neo_1"
    assert session.user.display_name == "neo_1"
    assert session.user.password_hash != PASSWORD
    assert decode_access_token(session.access_token, settings).user_id == str(session.user.id)
    assert len(tokens.active()) == 1
    assert session.refresh_token not in tokens.docs  # only the hash is stored


@pytest.mark.parametrize(
    ("email", "username", "field"),
    [("neo@example.com", "other", "email"), ("other@example.com", "neo", "username")],
)
async def test_register_conflicts(service: AuthService, email: str, username: str, field: str):
    await register(service)

    with pytest.raises(ConflictError) as exc_info:
        await register(service, email=email, username=username)
    assert exc_info.value.details == {"field": field}


async def test_login(service: AuthService) -> None:
    await register(service)

    session = await service.login(LoginIn(email="NEO@example.com", password=PASSWORD), CLIENT)

    assert session.user.username == "neo"


async def test_wrong_password_and_unknown_email_look_identical(service: AuthService) -> None:
    await register(service)

    with pytest.raises(UnauthorizedError) as wrong_password:
        await service.login(LoginIn(email="neo@example.com", password="nope"), CLIENT)
    with pytest.raises(UnauthorizedError) as unknown_email:
        await service.login(LoginIn(email="ghost@example.com", password="nope"), CLIENT)

    assert wrong_password.value.message == unknown_email.value.message


async def test_disabled_account_cannot_log_in(service: AuthService, users: FakeUsers) -> None:
    session = await register(service)
    users.docs[session.user.id]["is_active"] = False

    with pytest.raises(ForbiddenError):
        await service.login(LoginIn(email="neo@example.com", password=PASSWORD), CLIENT)


# --------------------------------------------------------------------- refresh


async def test_refresh_rotates_the_token(service: AuthService, tokens: FakeTokens) -> None:
    first = await register(service)

    second = await service.refresh(first.refresh_token, CLIENT)

    assert second.refresh_token != first.refresh_token
    assert [d["token_hash"] for d in tokens.active()] == [hash_token(second.refresh_token)]
    old = tokens.docs[hash_token(first.refresh_token)]
    assert old["replaced_by"] == hash_token(second.refresh_token)


async def test_reuse_right_after_rotation_is_tolerated(
    service: AuthService, tokens: FakeTokens
) -> None:
    """Two tabs refreshing together: the loser gets a 401 but the session survives."""
    first = await register(service)
    second = await service.refresh(first.refresh_token, CLIENT)

    with pytest.raises(UnauthorizedError, match="already used"):
        await service.refresh(first.refresh_token, CLIENT)

    await service.refresh(second.refresh_token, CLIENT)  # still works


async def test_reuse_after_grace_period_revokes_the_whole_family(
    service: AuthService, tokens: FakeTokens, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(service_module, "REUSE_GRACE_SECONDS", 0)
    first = await register(service)
    second = await service.refresh(first.refresh_token, CLIENT)

    with pytest.raises(UnauthorizedError, match="log in again"):
        await service.refresh(first.refresh_token, CLIENT)  # attacker replays the stolen token

    assert tokens.active() == []
    with pytest.raises(UnauthorizedError):
        await service.refresh(second.refresh_token, CLIENT)  # legitimate device is out too


async def test_other_devices_are_unaffected_by_a_revoked_family(
    service: AuthService, tokens: FakeTokens, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(service_module, "REUSE_GRACE_SECONDS", 0)
    laptop = await register(service)
    phone = await service.login(LoginIn(email="neo@example.com", password=PASSWORD), CLIENT)

    await service.refresh(laptop.refresh_token, CLIENT)
    with pytest.raises(UnauthorizedError):
        await service.refresh(laptop.refresh_token, CLIENT)

    await service.refresh(phone.refresh_token, CLIENT)


async def test_expired_refresh_token(service: AuthService, tokens: FakeTokens) -> None:
    session = await register(service)
    tokens.docs[hash_token(session.refresh_token)]["expires_at"] = utcnow() - timedelta(seconds=1)

    with pytest.raises(UnauthorizedError, match="expired"):
        await service.refresh(session.refresh_token, CLIENT)


@pytest.mark.parametrize("token", [None, "", "made-up-token"])
async def test_missing_or_unknown_refresh_token(service: AuthService, token: str | None) -> None:
    with pytest.raises(UnauthorizedError):
        await service.refresh(token, CLIENT)


async def test_refresh_fails_for_disabled_user(service: AuthService, users: FakeUsers) -> None:
    session = await register(service)
    users.docs[session.user.id]["is_active"] = False

    with pytest.raises(UnauthorizedError):
        await service.refresh(session.refresh_token, CLIENT)


# ---------------------------------------------------------------------- logout


async def test_logout_ends_the_session_without_a_reuse_alarm(
    service: AuthService, tokens: FakeTokens, caplog: pytest.LogCaptureFixture
) -> None:
    session = await register(service)

    await service.logout(session.refresh_token)

    assert tokens.active() == []
    with pytest.raises(UnauthorizedError, match="Session ended"):
        await service.refresh(session.refresh_token, CLIENT)
    assert "reuse" not in caplog.text


@pytest.mark.parametrize("token", [None, "unknown"])
async def test_logout_is_idempotent(service: AuthService, token: str | None) -> None:
    await service.logout(token)


# ------------------------------------------------------------ account security


async def _two_devices(service: AuthService):
    first = await service.register(
        RegisterIn(email="sam@example.com", username="sam", password=PASSWORD), CLIENT
    )
    second = await service.login(LoginIn(email="sam@example.com", password=PASSWORD), CLIENT)
    return first, second


async def test_change_password_signs_out_other_devices(
    service: AuthService, tokens: FakeTokens, settings: Settings
) -> None:
    first, _second = await _two_devices(service)
    assert len(tokens.active()) == 2

    session = await service.change_password(
        first.user,
        ChangePasswordIn(current_password=PASSWORD, new_password="brand-new-password"),
        CLIENT,
    )

    assert len(tokens.active()) == 1  # only the fresh session for this device
    assert session.user.session_version == 1
    assert decode_access_token(session.access_token, settings).session_version == 1
    with pytest.raises(UnauthorizedError):
        await service.refresh(first.refresh_token, CLIENT)
    with pytest.raises(UnauthorizedError):
        await service.login(LoginIn(email="sam@example.com", password=PASSWORD), CLIENT)
    await service.login(LoginIn(email="sam@example.com", password="brand-new-password"), CLIENT)


async def test_change_password_checks_current_and_difference(service: AuthService) -> None:
    first, _ = await _two_devices(service)
    with pytest.raises(BadRequestError) as wrong:
        await service.change_password(
            first.user,
            ChangePasswordIn(current_password="nope", new_password="brand-new-password"),
            CLIENT,
        )
    assert wrong.value.details == {"field": "current_password"}
    with pytest.raises(BadRequestError):
        await service.change_password(
            first.user, ChangePasswordIn(current_password=PASSWORD, new_password=PASSWORD), CLIENT
        )


async def test_logout_everywhere_revokes_all(service: AuthService, tokens: FakeTokens) -> None:
    first, second = await _two_devices(service)
    await service.logout_everywhere(first.user)

    assert tokens.active() == []
    for session in (first, second):
        with pytest.raises(UnauthorizedError):
            await service.refresh(session.refresh_token, CLIENT)
