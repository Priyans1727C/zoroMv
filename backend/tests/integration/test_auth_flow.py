"""The full sign-in lifecycle over HTTP against MongoDB (`<db>_test`)."""

import pytest
from fastapi.testclient import TestClient

from app.modules.auth import service as service_module
from app.modules.auth.router import REFRESH_COOKIE

pytestmark = pytest.mark.integration

NEO = {"email": "neo@example.com", "username": "neo", "password": "follow-the-white-rabbit"}


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def refresh_with(client: TestClient, cookie: str):
    """Send one specific refresh cookie, ignoring the client's cookie jar."""
    client.cookies.clear()
    return client.post("/api/v1/auth/refresh", headers={"Cookie": f"{REFRESH_COOKIE}={cookie}"})


def test_register_login_profile_and_preferences(live_client: TestClient) -> None:
    # Register: tokens in the body, refresh token only in an httpOnly cookie.
    response = live_client.post("/api/v1/auth/register", json=NEO)
    assert response.status_code == 201
    body = response.json()
    assert body["token_type"] == "bearer"
    assert body["user"]["username"] == "neo"
    assert "password_hash" not in response.text
    cookie_header = response.headers["set-cookie"]
    assert "HttpOnly" in cookie_header and "Path=/api/v1/auth" in cookie_header
    assert response.headers["Cache-Control"] == "no-store"

    # Duplicates are rejected with the offending field.
    duplicate = live_client.post("/api/v1/auth/register", json={**NEO, "username": "neo2"})
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["details"] == {"field": "email"}

    # Login with a differently-cased email.
    login = live_client.post(
        "/api/v1/auth/login", json={"email": "NEO@example.com", "password": NEO["password"]}
    )
    assert login.status_code == 200
    token = login.json()["access_token"]

    wrong = live_client.post(
        "/api/v1/auth/login", json={"email": NEO["email"], "password": "wrong-password"}
    )
    assert wrong.status_code == 401

    # Protected routes.
    unauthenticated = live_client.get("/api/v1/users/me")
    assert unauthenticated.status_code == 401
    assert unauthenticated.headers["WWW-Authenticate"] == "Bearer"
    assert (
        live_client.get("/api/v1/users/me", headers=bearer(token)).json()["email"] == NEO["email"]
    )

    # Profile update.
    updated = live_client.patch(
        "/api/v1/users/me",
        headers=bearer(token),
        json={"display_name": "  Thomas Anderson  ", "avatar_url": "https://example.com/neo.png"},
    )
    assert updated.status_code == 200
    assert updated.json()["display_name"] == "Thomas Anderson"
    insecure = live_client.patch(
        "/api/v1/users/me", headers=bearer(token), json={"avatar_url": "http://example.com/a.png"}
    )
    assert insecure.status_code == 422

    # Preferences: defaults, then a partial update that leaves other fields alone.
    defaults = live_client.get("/api/v1/users/me/preferences", headers=bearer(token)).json()
    assert defaults["autoplay_next_episode"] is True
    prefs = live_client.patch(
        "/api/v1/users/me/preferences",
        headers=bearer(token),
        json={"preferred_audio": "dub", "default_server": "vidfast"},
    ).json()
    assert prefs == {**defaults, "preferred_audio": "dub", "default_server": "vidfast"}
    unknown_field = live_client.patch(
        "/api/v1/users/me/preferences", headers=bearer(token), json={"theme": "dark"}
    )
    assert unknown_field.status_code == 422


def test_refresh_rotation_reuse_and_logout(
    live_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(service_module, "REUSE_GRACE_SECONDS", 0)
    first = live_client.post("/api/v1/auth/register", json=NEO).cookies[REFRESH_COOKIE]

    # Rotation: a new cookie and a working access token.
    rotated = refresh_with(live_client, first)
    assert rotated.status_code == 200
    second = rotated.cookies[REFRESH_COOKIE]
    assert second != first
    me = live_client.get("/api/v1/users/me", headers=bearer(rotated.json()["access_token"]))
    assert me.status_code == 200

    # Replaying the old token revokes the family, so the new one dies too.
    assert refresh_with(live_client, first).status_code == 401
    assert refresh_with(live_client, second).status_code == 401

    # A fresh login works; logout ends it and clears the cookie.
    third = live_client.post(
        "/api/v1/auth/login", json={"email": NEO["email"], "password": NEO["password"]}
    ).cookies[REFRESH_COOKIE]
    live_client.cookies.clear()
    logout = live_client.post(
        "/api/v1/auth/logout", headers={"Cookie": f"{REFRESH_COOKIE}={third}"}
    )
    assert logout.status_code == 204
    assert 'zoromv_refresh=""' in logout.headers["set-cookie"]
    assert refresh_with(live_client, third).status_code == 401


def test_login_is_rate_limited(live_client: TestClient) -> None:
    attempts = [
        live_client.post("/api/v1/auth/login", json={"email": NEO["email"], "password": "guess"})
        for _ in range(11)
    ]

    assert [r.status_code for r in attempts[:10]] == [401] * 10
    assert attempts[10].status_code == 429
    assert int(attempts[10].headers["Retry-After"]) >= 1
