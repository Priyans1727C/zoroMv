"""My List and Favourites over HTTP against MongoDB (`<db>_test`)."""

import pytest
from fastapi.testclient import TestClient

pytestmark = pytest.mark.integration

BASE = "/api/v1/me/library"


def sign_up(client: TestClient, name: str) -> dict[str, str]:
    response = client.post(
        "/api/v1/auth/register",
        json={"email": f"{name}@example.com", "username": name, "password": "a-long-password"},
    )
    assert response.status_code == 201
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def test_guests_get_401(live_client: TestClient) -> None:
    assert live_client.get(f"{BASE}/watchlist").status_code == 401
    assert live_client.put(f"{BASE}/favourites/movie/550", json={"title": "x"}).status_code == 401
    assert live_client.get(f"{BASE}/status/movie/550").status_code == 401


def test_add_list_status_and_remove(live_client: TestClient) -> None:
    alice = sign_up(live_client, "alice")

    added = live_client.put(
        f"{BASE}/watchlist/movie/550",
        headers=alice,
        json={
            "title": "Fight Club",
            "poster_path": "/pB8BM7pdSp6B6Ih7QZ4DrQ3PmJK.jpg",
            "year": 1999,
            "genres": ["Drama"],
            "rating": 8.4,
        },
    )
    assert added.status_code == 200
    assert added.json()["list"] == "watchlist"
    # Adding again keeps one entry with the same added_at.
    again = live_client.put(f"{BASE}/watchlist/movie/550", headers=alice, json={"title": "FC"})
    assert again.json()["added_at"] == added.json()["added_at"]

    live_client.put(f"{BASE}/watchlist/tv/94605", headers=alice, json={"title": "Arcane"})
    live_client.put(f"{BASE}/favourites/tv/94605", headers=alice, json={"title": "Arcane"})

    page = live_client.get(f"{BASE}/watchlist", headers=alice, params={"limit": 1}).json()
    assert (page["total"], page["total_pages"]) == (2, 2)
    assert page["items"][0]["tmdb_id"] == 94605  # most recently added first
    movies = live_client.get(f"{BASE}/watchlist", headers=alice, params={"media_type": "movie"})
    assert [i["tmdb_id"] for i in movies.json()["items"]] == [550]

    status = live_client.get(f"{BASE}/status/tv/94605", headers=alice).json()
    assert status == {"watchlist": True, "favourites": True}

    # Bob sees nothing of Alice's library and can't remove it.
    bob = sign_up(live_client, "bob")
    assert live_client.get(f"{BASE}/favourites", headers=bob).json()["total"] == 0
    assert live_client.delete(f"{BASE}/favourites/tv/94605", headers=bob).status_code == 204
    assert live_client.get(f"{BASE}/status/tv/94605", headers=alice).json()["favourites"] is True

    # Remove (twice: still 204).
    for _ in range(2):
        assert live_client.delete(f"{BASE}/favourites/tv/94605", headers=alice).status_code == 204
    assert live_client.get(f"{BASE}/status/tv/94605", headers=alice).json() == {
        "watchlist": True,
        "favourites": False,
    }


def test_rejects_unknown_list_and_bad_snapshot(live_client: TestClient) -> None:
    carol = sign_up(live_client, "carol")
    assert live_client.get(f"{BASE}/wishlist", headers=carol).status_code == 422
    bad = live_client.put(
        f"{BASE}/watchlist/movie/550",
        headers=carol,
        json={"title": "x", "poster_path": "https://evil.example/x.jpg"},
    )
    assert bad.status_code == 422
