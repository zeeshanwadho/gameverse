"""Leaderboard, profile and gamification tests."""
from __future__ import annotations

import time

from conftest import csrf, fast_sessions, start_session, submit, user  # noqa: F401


def _top(client, path="/api/leaderboard?limit=20"):
    res = client.get(path)
    assert res.status_code == 200, res.get_json()
    return res.get_json()["players"]


def test_global_leaderboard_shape(client):
    players = _top(client)
    assert isinstance(players, list)
    if players:
        ranks = [p["rank"] for p in players]
        assert ranks == sorted(ranks)
        for p in players:
            for key in ("username", "total_points", "total_xp", "games_played",
                        "best_score", "avatar"):
                assert key in p


def test_game_specific_leaderboard(client):
    res = client.get("/api/leaderboard/1")
    assert res.status_code == 200
    body = res.get_json()
    assert body["game"]["id"] == 1
    scores = [p["best_score"] for p in body["players"]]
    assert scores == sorted(scores, reverse=True)


def test_weekly_leaderboard(client):
    res = client.get("/api/leaderboard/weekly")
    assert res.status_code == 200
    assert res.get_json()["scope"] == "weekly"


def test_unknown_game_leaderboard(client):
    assert client.get("/api/leaderboard/999").status_code == 404


def test_player_search(client):
    players = _top(client)
    if not players:
        return
    name = players[0]["username"]
    res = client.get("/api/leaderboard/search?q=" + name[:4])
    assert res.status_code == 200
    assert any(p["username"] == name for p in res.get_json()["players"])
    assert client.get("/api/leaderboard/search?q=a").status_code == 200


def test_arcade_statistics(client):
    res = client.get("/api/leaderboard/stats")
    assert res.status_code == 200
    stats = res.get_json()["statistics"]
    assert stats["players"] >= 1
    assert stats["verified_scores"] >= 1


def test_a_submitted_score_moves_the_ranking(user, csrf, fast_sessions):
    before = _top(user["client"])
    my_id = user["user"]["id"]
    before_rank = next((p["rank"] for p in before if p["user_id"] == my_id), None)

    token = start_session(user["client"], csrf, 1)
    time.sleep(1.2)
    submit(user["client"], csrf, 1, token, 9_000, "win")

    after = _top(user["client"])
    mine = next(p for p in after if p["user_id"] == my_id)
    assert mine["total_points"] >= 9000
    assert mine["best_score"] >= 9000
    if before_rank is not None:
        assert mine["rank"] <= before_rank


def test_profile_and_statistics(user, csrf, fast_sessions):
    token = start_session(user["client"], csrf, 4)
    time.sleep(1.2)
    submit(user["client"], csrf, 4, token, 1200, "win")

    profile = user["client"].get("/api/profile").get_json()
    assert profile["user"]["username"] == user["creds"]["username"]
    assert profile["level"]["level"] >= 1
    assert any(g["id"] == 4 for g in profile["game_statistics"])
    assert len(profile["recent_games"]) >= 1

    stats = user["client"].get("/api/profile/statistics").get_json()
    assert stats["totals"]["total_runs"] >= 1
    assert stats["totals"]["lifetime_points"] >= 1200
    assert any(g["slug"] == "shooter" for g in stats["by_game"])


def test_achievements_endpoints(user):
    res = user["client"].get("/api/achievements")
    assert res.status_code == 200
    body = res.get_json()
    assert body["total"] == 11
    assert len(body["achievements"]) == 11
    res2 = user["client"].get("/api/profile/achievements")
    assert res2.status_code == 200
    assert res2.get_json()["total"] == 11


def test_settings_round_trip(user):
    c = user["client"]
    res = c.put("/api/settings", json={
        "music_enabled": False, "sfx_enabled": True,
        "master_volume": 0.4, "music_volume": 0.2, "sfx_volume": 0.9,
        "theme": "violet", "reduced_motion": True,
    }, headers={"X-CSRF-Token": c.get("/api/csrf").get_json()["csrf_token"]})
    assert res.status_code == 200, res.get_json()
    loaded = c.get("/api/settings").get_json()["settings"]
    assert loaded["theme"] == "violet"
    assert loaded["music_enabled"] is False
    assert abs(loaded["master_volume"] - 0.4) < 0.01


def test_settings_reject_unknown_theme(user):
    c = user["client"]
    tok = c.get("/api/csrf").get_json()["csrf_token"]
    res = c.put("/api/settings", json={"theme": "rainbow"},
                headers={"X-CSRF-Token": tok})
    assert res.status_code == 400


def test_profile_update(user):
    c = user["client"]
    tok = c.get("/api/csrf").get_json()["csrf_token"]
    res = c.put("/api/profile", json={"username": "RenamedHero", "avatar": "blaze"},
                headers={"X-CSRF-Token": tok})
    assert res.status_code == 200
    assert c.get("/api/profile").get_json()["user"]["username"] == "RenamedHero"


def test_csrf_required_for_mutations(user):
    c = user["client"]
    res = c.put("/api/settings", json={"theme": "neon"})
    assert res.status_code == 403
