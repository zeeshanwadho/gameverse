"""Shared pytest fixtures for the GameVerse test suite.

The tests run against a real MySQL instance (configured through `.env`).
Run with:  python -m pytest -q
"""
from __future__ import annotations

import sys
import uuid
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app import create_app  # noqa: E402
from backend import database as db  # noqa: E402


@pytest.fixture(scope="session")
def app():
    application = create_app()
    application.config.update(TESTING=True)
    # make sure the database is reachable before running anything
    assert db.ping(), "MySQL is not reachable - check the .env configuration"
    return application


@pytest.fixture()
def client(app):
    return app.test_client()


@pytest.fixture()
def csrf(client):
    return client.get("/api/csrf").get_json()["csrf_token"]


@pytest.fixture()
def user(app, client):
    """Register a brand-new unique user on the shared client."""
    suffix = uuid.uuid4().hex[:10]
    creds = {
        "username": "tester_" + suffix[:8],
        "email": f"tester_{suffix}@gameverse.test",
        "password": "arcade123",
        "confirm_password": "arcade123",
    }
    res = client.post("/api/register", json=creds)
    assert res.status_code == 201, res.get_json()
    yield {"client": client, "creds": creds, "user": res.get_json()["user"]}
    # clean up so the dev database stays tidy
    db.execute("DELETE FROM users WHERE email = %s", (creds["email"],))


def start_session(client, csrf, game_id: int) -> str:
    res = client.post(f"/api/games/{game_id}/start", headers={"X-CSRF-Token": csrf})
    assert res.status_code == 201, res.get_json()
    return res.get_json()["token"]


def submit(client, csrf, game_id: int, token: str, score: int, result: str = "complete"):
    return client.post(
        f"/api/games/{game_id}/score",
        headers={"X-CSRF-Token": csrf},
        json={"token": token, "score": score, "result": result},
    )


@pytest.fixture()
def fast_sessions(app):
    """Shorten the anti-speedup window so tests do not have to sleep for long."""
    original = app.config["MIN_SESSION_SECONDS"]
    rows = db.query("SELECT id, min_duration FROM games")
    app.config["MIN_SESSION_SECONDS"] = 0
    for r in rows:
        db.execute("UPDATE games SET min_duration = 1 WHERE id = %s", (r["id"],))
    yield
    app.config["MIN_SESSION_SECONDS"] = original
    for r in rows:
        db.execute("UPDATE games SET min_duration = %s WHERE id = %s",
                   (r["min_duration"], r["id"]))
