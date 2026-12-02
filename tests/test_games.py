"""Game catalogue, session handshake and score-validation tests."""
from __future__ import annotations

import time

from backend import database as db
from conftest import csrf, fast_sessions, start_session, submit, user  # noqa: F401


# ------------------------------------------------------------------ catalogue
def test_game_catalogue_has_six_games(client):
    res = client.get("/api/games")
    assert res.status_code == 200
    games = res.get_json()["games"]
    assert len(games) == 6
    codes = {g["code"] for g in games}
    assert codes == {"snake", "tictactoe", "memory", "shooter", "rps", "brickbreaker"}
    for g in games:
        assert g["title"] and g["description"] and g["thumbnail"]
        assert g["max_score"] > 0


def test_single_game_endpoint(client):
    res = client.get("/api/games/1")
    assert res.status_code == 200
    assert res.get_json()["game"]["code"] == "snake"
    assert client.get("/api/games/999").status_code == 404


# ------------------------------------------------------------------ sessions
def test_start_session_requires_login(client, csrf):
    assert client.post("/api/games/1/start",
                       headers={"X-CSRF-Token": csrf}).status_code == 401


def test_start_session_returns_token(user, csrf, fast_sessions):
    res = user["client"].post("/api/games/1/start", headers={"X-CSRF-Token": csrf})
    assert res.status_code == 201
    body = res.get_json()
    assert len(body["token"]) >= 32
    assert body["min_duration"] >= 1


def test_start_session_requires_csrf(user, fast_sessions):
    res = user["client"].post("/api/games/1/start")
    assert res.status_code == 403


# --------------------------------------------------------------------- scores
def test_score_rejected_without_session(user, csrf, fast_sessions):
    res = submit(user["client"], csrf, 1, "not-a-real-token", 100)
    assert res.status_code == 404


def test_score_rejected_when_session_too_short(user, csrf, fast_sessions, app):
    app.config["MIN_SESSION_SECONDS"] = 30      # force an instant-reject window
    token = start_session(user["client"], csrf, 1)
    res = submit(user["client"], csrf, 1, token, 500)
    assert res.status_code == 422
    app.config["MIN_SESSION_SECONDS"] = 0


def test_score_rejected_above_ceiling(user, csrf, fast_sessions):
    token = start_session(user["client"], csrf, 1)
    time.sleep(1.2)
    res = submit(user["client"], csrf, 1, token, 10_000_000)
    assert res.status_code == 422
    assert "exceeds" in res.get_json()["error"]


def test_score_rejected_negative(user, csrf, fast_sessions):
    token = start_session(user["client"], csrf, 1)
    time.sleep(1.2)
    res = submit(user["client"], csrf, 1, token, -50)
    assert res.status_code == 400


def test_session_cannot_be_reused(user, csrf, fast_sessions):
    token = start_session(user["client"], csrf, 1)
    time.sleep(1.2)
    first = submit(user["client"], csrf, 1, token, 400)
    assert first.status_code == 201
    second = submit(user["client"], csrf, 1, token, 900)
    assert second.status_code == 409


def test_session_belongs_to_the_right_game(user, csrf, fast_sessions):
    token = start_session(user["client"], csrf, 1)      # snake session
    time.sleep(1.2)
    res = submit(user["client"], csrf, 2, token, 100)   # submitted as tic-tac-toe
    assert res.status_code == 404


def test_valid_score_persists_and_awards_xp(user, csrf, fast_sessions):
    token = start_session(user["client"], csrf, 1)
    time.sleep(1.2)
    res = submit(user["client"], csrf, 1, token, 1500, "complete")
    assert res.status_code == 201, res.get_json()
    body = res.get_json()
    assert body["ok"] is True
    assert body["xp_earned"] > 0
    assert body["is_new_best"] is True
    assert any(a["code"] == "first_game" for a in body["achievements"])

    uid = body["totals"]
    assert int(uid["total_points"]) >= 1500
    assert int(uid["games_played"]) >= 1

    row = db.query_one(
        "SELECT score FROM scores WHERE user_id = %s AND game_id = 1 ORDER BY id DESC LIMIT 1",
        (body["user_id"] if "user_id" in body else user["user"]["id"],))
    assert row and int(row["score"]) == 1500

    best = user["client"].get("/api/games/1/best").get_json()
    assert best["best"] >= 1500


def test_scores_are_immutable(user, csrf, fast_sessions):
    import pytest
    token = start_session(user["client"], csrf, 1)
    time.sleep(1.2)
    submit(user["client"], csrf, 1, token, 700, "complete")
    row = db.query_one(
        "SELECT id FROM scores WHERE user_id = %s ORDER BY id DESC LIMIT 1",
        (user["user"]["id"],))
    with pytest.raises(Exception):
        db.execute("UPDATE scores SET score = 999999 WHERE id = %s", (row["id"],))


def test_daily_challenge_progresses(user, csrf, fast_sessions):
    for i in range(3):
        token = start_session(user["client"], csrf, 1)
        time.sleep(1.2)
        submit(user["client"], csrf, 1, token, 300 + i * 100, "complete")
    res = user["client"].get("/api/challenges")
    assert res.status_code == 200
    challenges = res.get_json()["challenges"]
    play_three = next(c for c in challenges if c["code"] == "play_three")
    assert play_three["progress"] >= 3
    assert play_three["completed"] is True
