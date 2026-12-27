"""From a Firebase sign-in to an account, over HTTP against MongoDB (`<db>_test`)."""

import pytest
from fastapi.testclient import TestClient
from pymongo import MongoClient

from app.core.config import Settings
from app.db.indexes import ensure_indexes
from app.db.mongo import get_database
from tests.fakes import bearer, sign_up

pytestmark = pytest.mark.integration

SESSION = "/api/v1/auth/session"
PICTURE = "https://avatars.githubusercontent.com/u/9919"
ME = "/api/v1/users/me"


def test_first_sign_in_creates_one_account(live_client: TestClient) -> None:
    firebase = live_client.app.state.firebase
    headers = bearer(firebase.token("neo", name="Thomas A."))
    assert live_client.get(ME, headers=headers).status_code == 401  # no account yet

    created = live_client.post(SESSION, headers=headers)
    assert created.status_code == 200, created.text
    user = created.json()
    assert user["email"] == "neo@example.com" and user["display_name"] == "Thomas A."
    assert user["username"] is None  # theirs to choose
    assert "firebase_uid" not in user

    again = live_client.post(SESSION, headers=bearer(firebase.token("neo")))
    assert again.json()["id"] == user["id"]
    assert live_client.get(ME, headers=headers).json()["id"] == user["id"]


def test_guests_bad_tokens_and_unverified_emails_are_refused(live_client: TestClient) -> None:
    unverified = bearer(live_client.app.state.firebase.token("eve", verified=False))
    for method, path in (("POST", SESSION), ("GET", ME)):
        guest = live_client.request(method, path)
        assert guest.status_code == 401 and guest.headers["WWW-Authenticate"] == "Bearer"
        assert live_client.request(method, path, headers=bearer("junk")).status_code == 401
        refused = live_client.request(method, path, headers=unverified)
        assert refused.status_code == 403
        assert refused.json()["error"]["code"] == "email_not_verified"


def test_profile_and_preferences(live_client: TestClient) -> None:
    headers = sign_up(live_client, "neo")

    updated = live_client.patch(
        ME,
        headers=headers,
        json={"display_name": "  Thomas Anderson  ", "avatar_url": PICTURE},
    )
    assert updated.status_code == 200
    assert updated.json()["display_name"] == "Thomas Anderson"
    insecure = live_client.patch(ME, headers=headers, json={"avatar_url": "http://example.com/a"})
    assert insecure.status_code == 422
    page = live_client.patch(ME, headers=headers, json={"avatar_url": "https://example.com/"})
    assert page.status_code == 400 and "isn't a picture" in page.json()["error"]["message"]
    assert live_client.get(ME, headers=headers).json()["avatar_url"] == PICTURE

    # Preferences: defaults, then a partial update that leaves other fields alone.
    defaults = live_client.get(f"{ME}/preferences", headers=headers).json()
    assert defaults["autoplay_next_episode"] is True
    prefs = live_client.patch(
        f"{ME}/preferences",
        headers=headers,
        json={"preferred_audio": "dub", "default_server": "vidfast"},
    ).json()
    assert prefs == {**defaults, "preferred_audio": "dub", "default_server": "vidfast"}
    unknown = live_client.patch(f"{ME}/preferences", headers=headers, json={"theme": "dark"})
    assert unknown.status_code == 422

    # Signing in again keeps what they changed.
    again = live_client.post(SESSION, headers=headers).json()
    assert again["display_name"] == "Thomas Anderson"


def test_choosing_a_username(live_client: TestClient) -> None:
    # Several people without a username is fine.
    neo, trinity = sign_up(live_client, "neo"), sign_up(live_client, "trinity")

    def rename(headers: dict[str, str], username: str | None):
        return live_client.patch(ME, headers=headers, json={"username": username})

    assert rename(neo, " The_One ").json()["username"] == "the_one"
    taken = rename(trinity, "THE_ONE")
    assert taken.status_code == 409
    assert taken.json()["error"]["details"] == {"field": "username"}
    for bad in ("ab", "has space", "x" * 31, "", None):
        assert rename(trinity, bad).status_code == 422
    assert rename(neo, "the_one").status_code == 200  # their own name isn't "taken"
    assert rename(neo, "neo").status_code == 200
    assert rename(trinity, "the_one").status_code == 200  # free again


def test_old_username_index_is_replaced(live_client: TestClient, settings: Settings) -> None:
    with MongoClient(settings.mongodb_uri.get_secret_value()) as mongo:
        users = mongo[settings.mongodb_db_name].users
        users.create_index("username", unique=True, name="uniq_username")
        live_client.portal.call(ensure_indexes, get_database())
        assert "uniq_username" not in users.index_information()
