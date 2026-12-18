"""Calls the real TMDB through the running app. Needs network access and a valid TMDB_API_KEY."""

import pytest
from fastapi.testclient import TestClient

pytestmark = pytest.mark.integration


def test_proxy_returns_real_tmdb_data(live_client: TestClient) -> None:
    response = live_client.get("/api/v1/tmdb/movie/popular", params={"page": 1})

    assert response.status_code == 200
    assert response.json()["results"], "TMDB returned no popular movies"


def test_image_proxy_serves_a_real_poster(live_client: TestClient) -> None:
    movies = live_client.get("/api/v1/tmdb/movie/popular").json()["results"]
    poster_path = next(m["poster_path"] for m in movies if m.get("poster_path"))

    response = live_client.get(f"/api/v1/images/w342{poster_path}")

    assert response.status_code == 200
    assert response.headers["Content-Type"].startswith("image/")
    assert len(response.content) > 1000
