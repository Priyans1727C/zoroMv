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


def test_admin_manages_users(live_client: TestClient, settings: Settings) -> None:
    trinity = sign_up(live_client, "trinity")
    sign_up(live_client, "cypher")
    admin = sign_up(live_client, "oracle")
    make_admin(settings, "oracle")
    base = "/api/v1/admin/users"

    assert live_client.get(base).status_code == 401
    assert live_client.get(base, headers=trinity).status_code == 403

    page = live_client.get(base, headers=admin, params={"limit": 2}).json()
    assert (page["total"], page["total_pages"], len(page["items"])) == (3, 2, 2)
    [found] = live_client.get(base, headers=admin, params={"q": "TRIN"}).json()["items"]
    assert found["email"] == "trinity@example.com" and "firebase_uid" not in found
    assert live_client.get(base, headers=admin, params={"q": ".*"}).json()["total"] == 0
    [me] = live_client.get(base, headers=admin, params={"show": "admins"}).json()["items"]

    # Admins can't lock themselves out.
    for change in ({"role": "user"}, {"is_active": False}):
        assert (
            live_client.patch(f"{base}/{me['id']}", headers=admin, json=change).status_code == 400
        )

    path = f"{base}/{found['id']}"
    assert live_client.patch(path, headers=trinity, json={"role": "admin"}).status_code == 403
    assert live_client.patch(path, headers=admin, json={}).status_code == 422
    assert live_client.patch(path, headers=admin, json={"email": "x@y.z"}).status_code == 422
    missing = live_client.patch(f"{base}/{'0' * 24}", headers=admin, json={"role": "user"})
    assert missing.status_code == 404

    # Blocking works on the token they already hold, and stops new sign-ins.
    assert live_client.patch(path, headers=admin, json={"is_active": False}).status_code == 200
    assert live_client.get("/api/v1/users/me", headers=trinity).status_code == 401
    assert live_client.post("/api/v1/auth/session", headers=trinity).status_code == 403
    blocked = live_client.get(base, headers=admin, params={"show": "blocked"}).json()
    assert [u["id"] for u in blocked["items"]] == [found["id"]]
    live_client.patch(path, headers=admin, json={"is_active": True, "role": "admin"})
    assert live_client.get(base, headers=trinity).status_code == 200


def test_admin_browses_comments_and_stats(live_client: TestClient, settings: Settings) -> None:
    writer = sign_up(live_client, "writer")
    admin = sign_up(live_client, "editor")
    make_admin(settings, "editor")
    title = {"media_type": "movie", "tmdb_id": 603, "title": "The Matrix"}
    post = {**title, "text": "Red pill"}
    first = live_client.post("/api/v1/comments", headers=writer, json=post).json()
    reply = {**title, "text": "Blue pill", "parent_id": first["id"]}
    live_client.post("/api/v1/comments", headers=admin, json=reply)
    for headers in (writer, admin):
        live_client.put("/api/v1/me/history/movie/603", headers=headers, json={"title": "Matrix"})

    base = "/api/v1/admin/comments"
    assert live_client.get(base, headers=writer).status_code == 403
    page = live_client.get(base, headers=admin).json()
    assert [c["text"] for c in page["items"]] == ["Blue pill", "Red pill"]
    by_writer = {"user_id": page["items"][1]["author_id"]}
    assert live_client.get(base, headers=admin, params=by_writer).json()["total"] == 1
    assert live_client.get(base, headers=admin, params={"q": "red"}).json()["total"] == 1

    assert live_client.get("/api/v1/admin/stats", headers=writer).status_code == 403
    stats = live_client.get("/api/v1/admin/stats", headers=admin).json()
    assert (stats["users"], stats["new_users"], stats["blocked_users"]) == (2, 2, 0)
    assert (stats["comments"], stats["reported_comments"]) == (2, 0)
    assert stats["servers"] >= stats["enabled_servers"] > 0
    [watched] = stats["most_watched"]
    assert watched["tmdb_id"] == 603 and watched["viewers"] == 2

    live_client.delete(f"/api/v1/comments/{first['id']}", headers=admin)
    assert live_client.get(base, headers=admin).json()["total"] == 1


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
