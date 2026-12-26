"""AuthService and the Firebase client, without a database or the network."""

from typing import Any

import pytest
from bson import ObjectId
from firebase_admin import auth
from pymongo.errors import DuplicateKeyError

from app.core.config import Settings
from app.core.exceptions import ForbiddenError, ServiceUnavailableError, UnauthorizedError
from app.integrations.firebase import FirebaseAuth, FirebaseIdentity
from app.modules.auth.service import AuthService
from app.modules.users.models import User
from tests.fakes import FakeFirebase


class FakeUsers:
    def __init__(self) -> None:
        self.docs: list[dict[str, Any]] = []

    def _find(self, field: str, value: Any) -> User | None:
        doc = next((d for d in self.docs if d[field] == value), None)
        return User.model_validate(doc) if doc else None

    async def create(self, data: dict[str, Any]) -> User:
        for field in ("firebase_uid", "email"):
            if self._find(field, data[field]):
                raise DuplicateKeyError("dup", 11000, {"keyPattern": {field: 1}})
        self.docs.append({**data, "_id": ObjectId()})
        return User.model_validate(self.docs[-1])

    async def get_by_firebase_uid(self, uid: str) -> User | None:
        return self._find("firebase_uid", uid)

    async def get_by_email(self, email: str) -> User | None:
        return self._find("email", email)

    async def update(self, user_id: ObjectId, fields: dict[str, Any]) -> User:
        doc = next(d for d in self.docs if d["_id"] == user_id)
        doc.update(fields)
        return User.model_validate(doc)


def identity(uid: str = "u1", email: str = "neo@example.com", **extra: Any) -> FirebaseIdentity:
    return FirebaseIdentity(uid=uid, email=email, email_verified=True, auth_time=100, **extra)


@pytest.fixture
def users() -> FakeUsers:
    return FakeUsers()


@pytest.fixture
def service(users: FakeUsers) -> AuthService:
    return AuthService(users, FakeFirebase())  # type: ignore[arg-type]


async def test_email_sign_up_leaves_the_names_to_the_user(service: AuthService) -> None:
    user = await service.sign_in(identity())

    assert user.username is None and user.display_name is None


async def test_google_name_and_picture_are_used(service: AuthService) -> None:
    picture = "https://lh3.googleusercontent.com/a/z=s96-c"
    user = await service.sign_in(identity(name="Zoë Bell", picture=picture))

    assert user.display_name == "Zoë Bell" and user.avatar_url == picture


@pytest.mark.parametrize(
    "picture",
    [
        "https://x.test/z.png",
        "http://lh3.googleusercontent.com/a",
        "https://x.test/.googleusercontent.com",
    ],
)
async def test_other_pictures_are_dropped(service: AuthService, picture: str) -> None:
    user = await service.sign_in(identity(picture=picture))

    assert user.avatar_url is None


async def test_same_email_with_a_new_uid_keeps_the_account(
    service: AuthService, users: FakeUsers
) -> None:
    first = await service.sign_in(identity("old"))
    second = await service.sign_in(identity("new"))

    assert second.id == first.id and second.firebase_uid == "new" and len(users.docs) == 1


async def test_parallel_first_sign_ins_share_one_account(
    service: AuthService, users: FakeUsers, monkeypatch: pytest.MonkeyPatch
) -> None:
    winner = await service.sign_in(identity())
    assert (await service._create(identity())).id == winner.id


async def test_disabled_account_is_refused(service: AuthService, users: FakeUsers) -> None:
    await service.sign_in(identity())
    users.docs[0]["is_active"] = False

    with pytest.raises(ForbiddenError):
        await service.sign_in(identity())


# ------------------------------------------------------------- Firebase client


@pytest.fixture
def firebase() -> FirebaseAuth:
    client = FirebaseAuth.__new__(FirebaseAuth)  # skip loading a real key
    client._app = None
    return client


@pytest.mark.parametrize(
    ("error", "expected"),
    [
        (auth.ExpiredIdTokenError("x", None), UnauthorizedError),
        (auth.InvalidIdTokenError("x"), UnauthorizedError),
        (ValueError("empty"), UnauthorizedError),
        (auth.CertificateFetchError("x", None), ServiceUnavailableError),
    ],
)
async def test_firebase_errors_are_translated(
    firebase: FirebaseAuth, monkeypatch: pytest.MonkeyPatch, error: Exception, expected: type
) -> None:
    def fail(*_args: Any, **_kwargs: Any) -> None:
        raise error

    monkeypatch.setattr(auth, "verify_id_token", fail)
    with pytest.raises(expected):
        await firebase.verify("t")


async def test_claims_are_read_strictly(
    firebase: FirebaseAuth, monkeypatch: pytest.MonkeyPatch
) -> None:
    claims = {"uid": "u", "email": "Neo@Example.com", "auth_time": 5}
    monkeypatch.setattr(auth, "verify_id_token", lambda *_a, **_k: claims)
    result = await firebase.verify("t")
    assert result.email == "neo@example.com" and result.email_verified is False

    claims.pop("email")
    with pytest.raises(UnauthorizedError):
        await firebase.verify("t")


def test_missing_key_stops_startup(settings: Settings, tmp_path) -> None:
    missing = settings.model_copy(update={"firebase_credentials_file": tmp_path / "no.json"})
    with pytest.raises(RuntimeError, match="FIREBASE_CREDENTIALS_FILE"):
        FirebaseAuth(missing)
