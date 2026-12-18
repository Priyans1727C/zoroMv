"""Account security, moderation and admin tools over HTTP against MongoDB (`<db>_test`)."""

import pytest
from fastapi.testclient import TestClient
from pymongo import MongoClient

from app.common.rate_limit import RateLimiter
from app.core.config import Settings
from app.modules.auth.router import REFRESH_COOKIE

pytestmark = pytest.mark.integration

AUTH = "/api/v1/auth"
PASSWORD = "a-long-password"


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def register(client: TestClient, name: str) -> tuple[dict[str, str], str]:
    # These tests need more accounts than one IP may create per hour.
    client.app.state.rate_limiter = RateLimiter()
    response = client.post(
        f"{AUTH}/register",
        json={"email": f"{name}@example.com", "username": name, "password": PASSWORD},
    )
    assert response.status_code == 201, response.text
    return bearer(response.json()["access_token"]), response.cookies[REFRESH_COOKIE]


def login(client: TestClient, name: str, password: str = PASSWORD):
    return client.post(f"{AUTH}/login", json={"email": f"{name}@example.com", "password": password})


def refresh_with(client: TestClient, cookie: str):
    client.cookies.clear()
    return client.post(f"{AUTH}/refresh", headers={"Cookie": f"{REFRESH_COOKIE}={cookie}"})


def make_admin(settings: Settings, name: str) -> None:
    with MongoClient(settings.mongodb_uri.get_secret_value()) as mongo:
        mongo[settings.mongodb_db_name].users.update_one(
            {"username": name}, {"$set": {"role": "admin"}}
        )


def test_change_password_ends_every_other_session(live_client: TestClient) -> None:
    headers, device_a = register(live_client, "trinity")
    device_b = login(live_client, "trinity").cookies[REFRESH_COOKIE]
    live_client.cookies.clear()

    wrong = live_client.post(
        f"{AUTH}/password",
        headers=headers,
        json={"current_password": "nope-nope-nope", "new_password": "an-even-longer-password"},
    )
    assert wrong.status_code == 400

    changed = live_client.post(
        f"{AUTH}/password",
        headers=headers,
        json={"current_password": PASSWORD, "new_password": "an-even-longer-password"},
    )
    assert changed.status_code == 200, changed.text
    fresh = bearer(changed.json()["access_token"])
    fresh_cookie = changed.cookies[REFRESH_COOKIE]

    # The old access token is dead at once (session version), and so are old refresh tokens.
    assert live_client.get("/api/v1/users/me", headers=headers).status_code == 401
    assert live_client.get("/api/v1/users/me", headers=fresh).status_code == 200
    assert refresh_with(live_client, device_a).status_code == 401
    assert refresh_with(live_client, device_b).status_code == 401
    assert refresh_with(live_client, fresh_cookie).status_code == 200

    assert login(live_client, "trinity").status_code == 401
    assert login(live_client, "trinity", "an-even-longer-password").status_code == 200


def test_logout_everywhere(live_client: TestClient) -> None:
    headers, device_a = register(live_client, "morpheus")
    device_b = login(live_client, "morpheus").cookies[REFRESH_COOKIE]
    live_client.cookies.clear()

    assert live_client.post(f"{AUTH}/logout-all").status_code == 401
    response = live_client.post(f"{AUTH}/logout-all", headers=headers)
    assert response.status_code == 204

    assert live_client.get("/api/v1/users/me", headers=headers).status_code == 401
    for cookie in (device_a, device_b):
        assert refresh_with(live_client, cookie).status_code == 401


def test_report_hides_and_admin_dismisses(live_client: TestClient, settings: Settings) -> None:
    author, _ = register(live_client, "author")
    admin, _ = register(live_client, "boss")
    make_admin(settings, "boss")
    admin = bearer(login(live_client, "boss").json()["access_token"])

    title = {"media_type": "movie", "tmdb_id": 603}
    comment = live_client.post(
        "/api/v1/comments", headers=author, json={**title, "text": "what the fuck"}
    ).json()
    assert comment["text"] == "what the f***"
    path = f"/api/v1/comments/{comment['id']}/report"

    assert live_client.post(path, json={"reason": "spam"}).status_code == 401
    assert live_client.post(path, headers=author, json={"reason": "spam"}).status_code == 400

    reporters = [register(live_client, f"viewer{i}")[0] for i in range(5)]
    first = live_client.post(path, headers=reporters[0], json={"reason": "harassment"})
    assert first.json() == {"reported": True}
    listed = live_client.get("/api/v1/comments", params=title, headers=reporters[0]).json()
    assert listed["items"][0]["reported_by_me"] is True

    # Users can't see the queue; admins can.
    assert live_client.get("/api/v1/admin/comments/reports", headers=author).status_code == 403
    [queued] = live_client.get("/api/v1/admin/comments/reports", headers=admin).json()
    assert queued["report_count"] == 1 and queued["reasons"] == {"harassment": 1}

    # Five reports hide it from everyone until an admin looks.
    for headers in reporters[1:]:
        live_client.post(path, headers=headers, json={"reason": "spam"})
    assert live_client.get("/api/v1/comments", params=title).json()["items"] == []
    [queued] = live_client.get("/api/v1/admin/comments/reports", headers=admin).json()
    assert queued["hidden"] is True and queued["report_count"] == 5

    dismissed = live_client.post(f"/api/v1/admin/comments/{comment['id']}/dismiss", headers=admin)
    assert dismissed.status_code == 204
    assert len(live_client.get("/api/v1/comments", params=title).json()["items"]) == 1
    assert live_client.get("/api/v1/admin/comments/reports", headers=admin).json() == []


def test_admin_manages_streaming_servers(live_client: TestClient, settings: Settings) -> None:
    user, _ = register(live_client, "plain")
    register(live_client, "root")
    make_admin(settings, "root")
    admin = bearer(login(live_client, "root").json()["access_token"])
    base = "/api/v1/admin/streaming/servers"

    assert live_client.get(base).status_code == 401
    assert live_client.get(base, headers=user).status_code == 403

    server = {
        "key": "testsrv",
        "name": "Test Server",
        "movie_url_template": "https://example.com/movie/{id}",
        "tv_url_template": "https://example.com/tv/{id}/{season}/{episode}",
        "priority": 1,
    }
    created = live_client.post(base, headers=admin, json=server)
    assert created.status_code == 201, created.text
    assert live_client.post(base, headers=admin, json=server).status_code == 409
    bad = {**server, "key": "badsrv", "movie_url_template": "http://example.com/{id}"}
    assert live_client.post(base, headers=admin, json=bad).status_code in (400, 422)

    public = live_client.get("/api/v1/streaming/servers").json()
    assert any(s["key"] == "testsrv" for s in public)

    patched = live_client.patch(f"{base}/testsrv", headers=admin, json={"enabled": False})
    assert patched.status_code == 200 and patched.json()["enabled"] is False
    public = live_client.get("/api/v1/streaming/servers").json()
    assert all(s["key"] != "testsrv" for s in public)
    assert any(s["key"] == "testsrv" for s in live_client.get(base, headers=admin).json())

    assert live_client.delete(f"{base}/testsrv", headers=admin).status_code == 204
    assert live_client.delete(f"{base}/testsrv", headers=admin).status_code == 404


def test_batch_library_status(live_client: TestClient) -> None:
    headers, _ = register(live_client, "collector")
    for path, title in (("watchlist/movie/550", "Fight Club"), ("favourites/tv/1399", "GoT")):
        saved = live_client.put(
            f"/api/v1/me/library/{path}", headers=headers, json={"title": title}
        )
        assert saved.status_code in (200, 201), saved.text

    items = [
        {"media_type": "tv", "tmdb_id": 1399},
        {"media_type": "movie", "tmdb_id": 550},
        {"media_type": "movie", "tmdb_id": 13},
    ]
    assert live_client.post("/api/v1/me/library/status", json={"items": items}).status_code == 401
    response = live_client.post("/api/v1/me/library/status", headers=headers, json={"items": items})
    assert response.status_code == 200, response.text
    assert [(r["tmdb_id"], r["watchlist"], r["favourites"]) for r in response.json()] == [
        (1399, False, True),
        (550, True, False),
        (13, False, False),
    ]
