"""Continue watching over HTTP against MongoDB (`<db>_test`)."""

from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from app.common.utils import utcnow

pytestmark = pytest.mark.integration

BASE = "/api/v1/me/history"


def sign_up(client: TestClient, name: str) -> dict[str, str]:
    response = client.post(
        "/api/v1/auth/register",
        json={"email": f"{name}@example.com", "username": name, "password": "a-long-password"},
    )
    assert response.status_code == 201
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def test_guests_get_401(live_client: TestClient) -> None:
    assert live_client.get(BASE).status_code == 401
    assert live_client.post(f"{BASE}/import", json={"items": []}).status_code == 401


def test_record_list_import_and_delete(live_client: TestClient) -> None:
    alice = sign_up(live_client, "alice")

    # Record a movie, then an episode: newest first.
    movie = live_client.put(
        f"{BASE}/movie/550",
        headers=alice,
        json={
            "title": "Fight Club",
            "poster_path": "/pB8BM7pdSp6B6Ih7QZ4DrQ3PmJK.jpg",
            "year": 1999,
        },
    )
    assert movie.status_code == 200
    episode = live_client.put(
        f"{BASE}/tv/94605", headers=alice, json={"title": "Arcane", "season": 1, "episode": 3}
    )
    assert episode.json()["episode"] == 3
    assert (
        live_client.put(f"{BASE}/tv/94605", headers=alice, json={"title": "Arcane"}).status_code
        == 400
    )

    listed = live_client.get(BASE, headers=alice).json()
    assert [(i["media_type"], i["tmdb_id"]) for i in listed] == [("tv", 94605), ("movie", 550)]

    # Import guest history: one older duplicate, one new title, one broken item.
    old = (utcnow() - timedelta(days=2)).isoformat()
    result = live_client.post(
        f"{BASE}/import",
        headers=alice,
        json={
            "items": [
                {
                    "media_type": "tv",
                    "tmdb_id": 94605,
                    "title": "Arcane",
                    "season": 1,
                    "episode": 1,
                    "last_watched_at": old,
                },
                {
                    "media_type": "movie",
                    "tmdb_id": 27205,
                    "title": "Inception",
                    "last_watched_at": int(utcnow().timestamp() * 1000) - 60_000,
                },
                {"media_type": "movie"},
            ]
        },
    ).json()
    assert result["imported"] == 1
    assert result["skipped_older"] == 1
    assert [i["index"] for i in result["invalid"]] == [2]

    listed = live_client.get(BASE, headers=alice).json()
    assert len(listed) == 3
    assert next(i for i in listed if i["tmdb_id"] == 94605)["episode"] == 3  # kept the newer one

    # Another user sees nothing of Alice's history.
    bob = sign_up(live_client, "bob")
    assert live_client.get(BASE, headers=bob).json() == []
    assert live_client.delete(BASE, headers=bob).status_code == 204
    assert len(live_client.get(BASE, headers=alice).json()) == 3

    # Delete one title (twice: still 204), then clear.
    assert live_client.delete(f"{BASE}/movie/550", headers=alice).status_code == 204
    assert live_client.delete(f"{BASE}/movie/550", headers=alice).status_code == 204
    assert len(live_client.get(BASE, headers=alice).json()) == 2
    assert live_client.delete(BASE, headers=alice).status_code == 204
    assert live_client.get(BASE, headers=alice).json() == []


def test_history_is_capped_at_50(live_client: TestClient) -> None:
    carol = sign_up(live_client, "carol")
    now = utcnow()
    items = [
        {
            "media_type": "movie",
            "tmdb_id": i,
            "title": f"Movie {i}",
            "last_watched_at": (now - timedelta(minutes=100 - i)).isoformat(),
        }
        for i in range(1, 51)
    ]
    live_client.post(f"{BASE}/import", headers=carol, json={"items": items})

    live_client.put(f"{BASE}/movie/999", headers=carol, json={"title": "The 51st"})

    listed = live_client.get(BASE, headers=carol).json()
    assert len(listed) == 50
    assert listed[0]["tmdb_id"] == 999
    assert 1 not in {i["tmdb_id"] for i in listed}  # the oldest was dropped
