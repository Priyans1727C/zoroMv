"""Account security, moderation and admin tools over HTTP against MongoDB (`<db>_test`)."""

import time

import pytest
from fastapi.testclient import TestClient
from pymongo import MongoClient

from app.core.config import Settings
from tests.fakes import bearer, sign_up

pytestmark = pytest.mark.integration


def make_admin(settings: Settings, name: str) -> None:
    with MongoClient(settings.mongodb_uri.get_secret_value()) as mongo:
        mongo[settings.mongodb_db_name].users.update_one(
            {"email": f"{name}@example.com"}, {"$set": {"role": "admin"}}
        )


def test_logout_everywhere(live_client: TestClient) -> None:
    firebase = live_client.app.state.firebase
    laptop = sign_up(live_client, "morpheus")
    phone = bearer(firebase.token("morpheus"))
    assert live_client.get("/api/v1/users/me", headers=phone).status_code == 200

    assert live_client.post("/api/v1/auth/logout-all").status_code == 401
    firebase.revoke_time = int(time.time()) + 1
    assert live_client.post("/api/v1/auth/logout-all", headers=laptop).status_code == 204

    assert firebase.revoked == ["uid-morpheus"]
    for headers in (laptop, phone):
        assert live_client.get("/api/v1/users/me", headers=headers).status_code == 401
    again = bearer(firebase.token("morpheus", auth_time=firebase.revoke_time))
    assert live_client.get("/api/v1/users/me", headers=again).status_code == 200


def test_report_hides_and_admin_dismisses(live_client: TestClient, settings: Settings) -> None:
    author = sign_up(live_client, "author")
    admin = sign_up(live_client, "boss")
    make_admin(settings, "boss")

    title = {"media_type": "movie", "tmdb_id": 603}
    comment = live_client.post(
        "/api/v1/comments", headers=author, json={**title, "text": "what the fuck"}
    ).json()
    assert comment["text"] == "what the f***"
    path = f"/api/v1/comments/{comment['id']}/report"

    assert live_client.post(path, json={"reason": "spam"}).status_code == 401
    assert live_client.post(path, headers=author, json={"reason": "spam"}).status_code == 400

    reporters = [sign_up(live_client, f"viewer{i}") for i in range(5)]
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
    user = sign_up(live_client, "plain")
    admin = sign_up(live_client, "root")
    make_admin(settings, "root")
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
    headers = sign_up(live_client, "collector")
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
