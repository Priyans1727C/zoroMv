"""Comments over HTTP against MongoDB (`<db>_test`)."""

import pytest
from fastapi.testclient import TestClient

pytestmark = pytest.mark.integration

BASE = "/api/v1/comments"
TITLE = {"media_type": "movie", "tmdb_id": 550}


def sign_up(client: TestClient, name: str) -> dict[str, str]:
    response = client.post(
        "/api/v1/auth/register",
        json={"email": f"{name}@example.com", "username": name, "password": "a-long-password"},
    )
    assert response.status_code == 201
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def post(client, headers, text, **extra):
    response = client.post(BASE, headers=headers, json={**TITLE, "text": text, **extra})
    assert response.status_code == 201, response.text
    return response.json()


def test_guests_read_but_cannot_write(live_client: TestClient) -> None:
    assert live_client.get(BASE, params=TITLE).json() == {"items": [], "next_cursor": None}
    assert live_client.get(f"{BASE}/recent").status_code == 200
    assert live_client.post(BASE, json={**TITLE, "text": "hi"}).status_code == 401
    assert live_client.post(f"{BASE}/000000000000000000000000/like").status_code == 401


def test_thread_likes_sorting_paging_and_delete(live_client: TestClient) -> None:
    alice, bob = sign_up(live_client, "alice"), sign_up(live_client, "bob")

    first = post(live_client, alice, "First!", title="Fight Club")
    second = post(live_client, bob, "Second", spoiler=True)
    third = post(live_client, alice, "Third")

    # Newest first, paged by cursor.
    page1 = live_client.get(BASE, params={**TITLE, "limit": 2}).json()
    assert [c["text"] for c in page1["items"]] == ["Third", "Second"]
    page2 = live_client.get(
        BASE, params={**TITLE, "limit": 2, "cursor": page1["next_cursor"]}
    ).json()
    assert [c["text"] for c in page2["items"]] == ["First!"] and page2["next_cursor"] is None
    assert live_client.get(BASE, params={**TITLE, "cursor": "junk"}).status_code == 400

    # Likes: idempotent, reported per viewer, drive "top" order.
    for headers in (alice, bob, bob):
        live_client.post(f"{BASE}/{first['id']}/like", headers=headers)
    top = live_client.get(BASE, params={**TITLE, "sort": "top"}, headers=bob).json()["items"]
    assert top[0]["id"] == first["id"] and top[0]["like_count"] == 2
    assert top[0]["liked_by_me"] is True and top[0]["is_mine"] is False
    guest_view = live_client.get(BASE, params={**TITLE, "sort": "top"}).json()["items"]
    assert guest_view[0]["liked_by_me"] is False

    # Replies: one level deep, oldest first.
    reply = post(live_client, bob, "Agreed", parent_id=first["id"])
    nested = post(live_client, alice, "@bob thanks", parent_id=reply["id"])
    assert nested["parent_id"] == first["id"]
    replies = live_client.get(f"{BASE}/{first['id']}/replies").json()["items"]
    assert [r["text"] for r in replies] == ["Agreed", "@bob thanks"]
    listed_first = next(
        c for c in live_client.get(BASE, params=TITLE).json()["items"] if c["id"] == first["id"]
    )
    assert listed_first["reply_count"] == 2

    # Edit: author only.
    assert (
        live_client.patch(f"{BASE}/{third['id']}", headers=bob, json={"text": "x"}).status_code
        == 403
    )
    edited = live_client.patch(f"{BASE}/{third['id']}", headers=alice, json={"text": "Third (ed)"})
    assert edited.json()["edited_at"] is not None

    # Delete: a thread root with replies stays as a placeholder; others disappear.
    assert live_client.delete(f"{BASE}/{first['id']}", headers=bob).status_code == 403
    assert live_client.delete(f"{BASE}/{first['id']}", headers=alice).status_code == 204
    assert live_client.delete(f"{BASE}/{second['id']}", headers=bob).status_code == 204
    items = live_client.get(BASE, params=TITLE).json()["items"]
    by_id = {c["id"]: c for c in items}
    assert second["id"] not in by_id
    assert by_id[first["id"]]["is_deleted"] and by_id[first["id"]]["author"] is None
    assert live_client.post(f"{BASE}/{first['id']}/like", headers=bob).status_code == 404

    # Community feed: no spoilers, no deleted, carries the title snapshot.
    feed = live_client.get(f"{BASE}/recent").json()
    assert [c["text"] for c in feed] == ["Third (ed)"]


def test_episode_scope_is_separate(live_client: TestClient) -> None:
    carol = sign_up(live_client, "carol")
    tv = {"media_type": "tv", "tmdb_id": 94605}
    live_client.post(BASE, headers=carol, json={**tv, "text": "Show-level"})
    live_client.post(BASE, headers=carol, json={**tv, "season": 1, "episode": 3, "text": "E3"})

    show = live_client.get(BASE, params=tv).json()["items"]
    ep = live_client.get(BASE, params={**tv, "season": 1, "episode": 3}).json()["items"]
    assert [c["text"] for c in show] == ["Show-level"]
    assert [c["text"] for c in ep] == ["E3"]
