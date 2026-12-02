"""Authentication tests: registration, login, sessions and password safety."""
from __future__ import annotations

import re
import uuid

from werkzeug.security import check_password_hash

from backend import database as db
from conftest import *  # noqa: F401,F403  (fixtures)


# --------------------------------------------------------------------- register
def test_register_success(client):
    suffix = uuid.uuid4().hex[:10]
    res = client.post("/api/register", json={
        "username": "reg_" + suffix[:8],
        "email": f"reg_{suffix}@gameverse.test",
        "password": "arcade123",
        "confirm_password": "arcade123",
    })
    assert res.status_code == 201
    body = res.get_json()
    assert body["ok"] is True
    assert body["user"]["username"].startswith("reg_")
    assert "password" not in str(body).lower().replace("password_hash", "")

    row = db.query_one("SELECT password_hash FROM users WHERE email = %s",
                       (f"reg_{suffix}@gameverse.test",))
    assert row and row["password_hash"] != "arcade123"
    assert re.match(r"pbkdf2:sha256:", row["password_hash"])
    assert check_password_hash(row["password_hash"], "arcade123")
    db.execute("DELETE FROM users WHERE email = %s", (f"reg_{suffix}@gameverse.test",))


def test_register_rejects_duplicate_email(client, user):
    res = client.post("/api/register", json={
        "username": "someone_else",
        "email": user["creds"]["email"],
        "password": "arcade123",
        "confirm_password": "arcade123",
    })
    assert res.status_code == 409


def test_register_rejects_duplicate_username(client, user):
    res = client.post("/api/register", json={
        "username": user["creds"]["username"],
        "email": "unique_" + uuid.uuid4().hex[:8] + "@gameverse.test",
        "password": "arcade123",
        "confirm_password": "arcade123",
    })
    assert res.status_code == 409


def test_register_validates_fields(client):
    cases = [
        ({'username': 'ab', 'email': 'a@b.co', 'password': 'arcade123',
          'confirm_password': 'arcade123'}, 'username'),
        ({'username': 'valid_name', 'email': 'not-an-email', 'password': 'arcade123',
          'confirm_password': 'arcade123'}, 'email'),
        ({'username': 'valid_name', 'email': 'a@b.co', 'password': 'short',
          'confirm_password': 'short'}, 'password'),
        ({'username': 'valid_name', 'email': 'a@b.co', 'password': 'arcade123',
          'confirm_password': 'different'}, 'confirm_password'),
    ]
    for payload, field in cases:
        res = client.post("/api/register", json=payload)
        assert res.status_code == 400, payload
        assert res.get_json()["field"] == field


# ----------------------------------------------------------------------- login
def test_login_and_me(user):
    c = user["client"]
    res = c.get("/api/me").get_json()
    assert res["user"] is not None
    assert res["user"]["email"] == user["creds"]["email"]
    assert res["user"]["level"]["level"] >= 1


def test_login_wrong_password(user):
    c = user["client"]
    res = c.post("/api/login", json={"email": user["creds"]["email"],
                                     "password": "wrongpass1"})
    assert res.status_code == 401


def test_login_unknown_email(client):
    res = client.post("/api/login", json={"email": "nobody@gameverse.test",
                                          "password": "arcade123"})
    assert res.status_code == 401
    # must not reveal whether the address exists
    assert "no account" not in res.get_json()["error"].lower()


def test_logout_clears_session(user):
    c = user["client"]
    assert c.get("/api/me").get_json()["user"] is not None
    assert c.post("/api/logout").status_code == 200
    assert c.get("/api/me").get_json()["user"] is None
    assert c.get("/api/profile").status_code == 401


def test_protected_routes_require_auth(client):
    for path in ("/api/profile", "/api/settings", "/api/challenges",
                 "/api/achievements", "/api/profile/statistics"):
        assert client.get(path).status_code == 401, path


def test_password_hash_never_leaked(user):
    body = user["client"].get("/api/me").get_json()
    assert "pbkdf2" not in str(body)
    assert "password" not in str(body["user"]).lower()
