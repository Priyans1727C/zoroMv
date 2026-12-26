"""Fixtures for tests that boot the real app (MongoDB + TMDB over the network)."""

from collections.abc import Iterator

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pymongo import MongoClient

from app.core.config import Settings
from tests.fakes import FakeFirebase


@pytest.fixture
def live_client(
    app: FastAPI, settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> Iterator[TestClient]:
    monkeypatch.setattr("app.main.FirebaseAuth", lambda _settings: FakeFirebase())
    with TestClient(app) as client:  # entering the context runs the lifespan
        yield client

    # Drop the throwaway test database so runs don't leave data behind.
    with MongoClient(settings.mongodb_uri.get_secret_value()) as mongo:
        mongo.drop_database(settings.mongodb_db_name)
