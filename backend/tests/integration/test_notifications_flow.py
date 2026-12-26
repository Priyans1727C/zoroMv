"""Announcements and reply notifications over HTTP against MongoDB (`<db>_test`)."""

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from tests.fakes import sign_up
from tests.integration.test_account_admin_flow import make_admin

pytestmark = pytest.mark.integration

BELL = "/api/v1/notifications"
READ = "/api/v1/me/notifications/read"
ADMIN = "/api/v1/admin/notifications"


def unread(client: TestClient, headers: dict[str, str]) -> list[str]:
    data = client.get(BELL, headers=headers).json()
    return [n["title"] for n in data["items"] if n["created_at"] > data["read_at"]]


def test_announcements(live_client: TestClient, settings: Settings) -> None:
    viewer = sign_up(live_client, "viewer")
    admin = sign_up(live_client, "host")
    make_admin(settings, "host")
    news = {"title": " Dune is here ", "message": "Watch it", "link": "/find/movie/438631"}

    assert live_client.post(ADMIN, json=news).status_code == 401
    assert live_client.post(ADMIN, headers=viewer, json=news).status_code == 403
    for link in ("https://evil.test", "//evil.test", "/\\evil.test", "javascript:alert(1)"):
        bad = live_client.post(ADMIN, headers=admin, json={**news, "link": link})
        assert bad.status_code == 422, link
    for change in ({"title": " "}, {"kind": "reply"}):
        assert live_client.post(ADMIN, headers=admin, json={**news, **change}).status_code == 422

    created = live_client.post(ADMIN, headers=admin, json=news)
    assert created.status_code == 201, created.text
    path = f"{ADMIN}/{created.json()['id']}"

    guest = live_client.get(BELL).json()
    assert guest["read_at"] is None and [n["title"] for n in guest["items"]] == ["Dune is here"]
    assert unread(live_client, viewer) == ["Dune is here"]
    latecomer = sign_up(live_client, "latecomer")  # sees it, but it isn't new to them
    assert unread(live_client, latecomer) == []
    assert len(live_client.get(BELL, headers=latecomer).json()["items"]) == 1

    seen = {"up_to": guest["items"][0]["created_at"]}
    assert live_client.put(READ, json=seen).status_code == 401
    assert live_client.put(READ, headers=viewer, json=seen).status_code == 204
    assert unread(live_client, viewer) == []

    # A correction doesn't make it new again; a second announcement is new.
    fixed = live_client.put(path, headers=admin, json={"title": "Dune: Part Two"})
    assert fixed.json()["title"] == "Dune: Part Two" and fixed.json()["link"] is None
    assert unread(live_client, viewer) == []
    live_client.post(ADMIN, headers=admin, json={"title": "Second", "kind": "release"})
    assert unread(live_client, viewer) == ["Second"]
    live_client.put(
        READ, headers=viewer, json={"up_to": "2020-01-01T00:00:00Z"}
    )  # never moves back
    assert unread(live_client, viewer) == ["Second"]
    live_client.put(READ, headers=viewer, json={"up_to": "2999-01-01T00:00:00Z"})  # nor ahead
    live_client.post(ADMIN, headers=admin, json={"title": "Third"})
    assert unread(live_client, viewer) == ["Third"]

    assert live_client.get(ADMIN, headers=admin).json()["total"] == 3
    assert live_client.delete(path, headers=admin).status_code == 204
    assert live_client.delete(path, headers=admin).status_code == 404
    assert len(live_client.get(BELL).json()["items"]) == 2


def test_replies(live_client: TestClient, settings: Settings) -> None:
    alice, bob = sign_up(live_client, "alice"), sign_up(live_client, "bob")
    admin = sign_up(live_client, "host")
    make_admin(settings, "host")
    title = {"media_type": "movie", "tmdb_id": 603}

    def comment(headers: dict[str, str], text: str, **extra) -> str:
        json = {**title, "text": text, **extra}
        return live_client.post("/api/v1/comments", headers=headers, json=json).json()["id"]

    root = comment(alice, "Red pill")
    comment(alice, "Talking to myself", parent_id=root)
    reply = comment(bob, "Blue pill", parent_id=root)
    comment(bob, "He is the one", parent_id=root, spoiler=True)

    spoiler, plain = live_client.get(BELL, headers=alice).json()["items"]
    assert plain["title"] == "bob replied to you" and plain["message"] == "Blue pill"
    assert plain["kind"] == "reply" and plain["link"] == "/find/movie/603"
    assert "the one" not in spoiler["message"]
    assert len(unread(live_client, alice)) == 2

    # Nobody else sees them, and admins can't touch them as if they were announcements.
    for headers in ({}, bob, admin):
        assert live_client.get(BELL, headers=headers).json()["items"] == []
    assert live_client.get(ADMIN, headers=admin).json()["total"] == 0
    assert live_client.delete(f"{ADMIN}/{plain['id']}", headers=admin).status_code == 404

    live_client.delete(f"/api/v1/comments/{reply}", headers=bob)
    assert len(live_client.get(BELL, headers=alice).json()["items"]) == 1


def test_message_to_one_user(live_client: TestClient, settings: Settings) -> None:
    alice, bob = sign_up(live_client, "alice"), sign_up(live_client, "bob")
    admin = sign_up(live_client, "host")
    make_admin(settings, "host")
    alice_id = live_client.get("/api/v1/users/me", headers=alice).json()["id"]
    message = {"kind": "message", "title": "Your report", "message": "Thanks", "user_id": alice_id}

    assert live_client.post(ADMIN, headers=bob, json=message).status_code == 403
    # Never sent to everyone by accident.
    for change in ({"user_id": None}, {"kind": "news"}):
        assert live_client.post(ADMIN, headers=admin, json={**message, **change}).status_code == 422
    nobody = {**message, "user_id": "0" * 24}
    assert live_client.post(ADMIN, headers=admin, json=nobody).status_code == 404

    sent = live_client.post(ADMIN, headers=admin, json=message)
    assert sent.status_code == 201, sent.text
    assert sent.json()["recipient"]["email"] == "alice@example.com"
    assert unread(live_client, alice) == ["Your report"]
    for headers in ({}, bob, admin):
        assert live_client.get(BELL, headers=headers).json()["items"] == []

    path = f"{ADMIN}/{sent.json()['id']}"
    change = {"kind": "message", "title": "Your report, solved"}
    assert live_client.put(path, headers=admin, json={**change, "kind": "news"}).status_code == 404
    assert live_client.put(path, headers=admin, json=change).status_code == 200
    [listed] = live_client.get(ADMIN, headers=admin).json()["items"]
    assert listed["title"] == "Your report, solved" and listed["user_id"] == alice_id
    [seen] = live_client.get(BELL, headers=alice).json()["items"]
    assert seen["kind"] == "message" and "recipient" not in seen
    assert live_client.delete(path, headers=admin).status_code == 204
    assert live_client.get(BELL, headers=alice).json()["items"] == []
