"""Boots the real app against MongoDB (the `<db>_test` database) and checks readiness.

Needs network access and your IP allowed in Atlas. Skip with: pytest -m "not integration"
"""

import pytest
from fastapi.testclient import TestClient
from pymongo import MongoClient

from app.core.config import Settings
from app.db import collections

pytestmark = pytest.mark.integration


def test_app_starts_and_is_ready(live_client: TestClient, settings: Settings) -> None:
    response = live_client.get("/api/v1/health/ready")

    assert response.status_code == 200
    assert response.json()["checks"]["mongodb"] == "ok"


def test_startup_creates_user_indexes(live_client: TestClient, settings: Settings) -> None:
    with MongoClient(settings.mongodb_uri.get_secret_value()) as mongo:
        index_names = mongo[settings.mongodb_db_name][collections.USERS].index_information()

    assert {"uniq_firebase_uid", "uniq_email", "uniq_chosen_username"} <= set(index_names)


def test_startup_seeds_default_streaming_servers(live_client: TestClient) -> None:
    servers = live_client.get("/api/v1/streaming/servers").json()

    assert len(servers) == 7
    assert servers[0]["key"] == "videasy"


def test_episode_sources_from_database(live_client: TestClient) -> None:
    response = live_client.get(
        "/api/v1/streaming/sources/tv/1399", params={"season": 1, "episode": 2, "server": "vidfast"}
    )

    assert response.status_code == 200
    assert response.json()["sources"][0]["url"].startswith("https://vidfast.vc/tv/1399/1/2?")
