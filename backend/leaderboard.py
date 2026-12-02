"""Leaderboard endpoints - rankings are computed from verified scores only."""
from __future__ import annotations

from flask import Blueprint, jsonify, request

from . import database as db

leaderboard_bp = Blueprint("leaderboard", __name__, url_prefix="/api")

PODIUM_TITLES = {1: "Champion", 2: "Runner-up", 3: "Contender"}


def _limit(default: int = 50, maximum: int = 200) -> int:
    try:
        value = int(request.args.get("limit", default))
    except (TypeError, ValueError):
        value = default
    return max(1, min(maximum, value))


@leaderboard_bp.get("/leaderboard")
def global_leaderboard():
    """All-time global leaderboard backed by the v_leaderboard_overall view."""
    rows = db.query(
        """
        SELECT ranking, user_id, username, avatar, title, total_xp, total_points,
               games_played, wins, verified_games, best_score
          FROM v_leaderboard_overall
         ORDER BY ranking
         LIMIT %s
        """,
        (_limit(),),
    )
    players = [{
        "rank": int(r["ranking"]),
        "user_id": int(r["user_id"]),
        "username": r["username"],
        "avatar": r["avatar"],
        "title": r["title"],
        "total_xp": int(r["total_xp"]),
        "total_points": int(r["total_points"]),
        "games_played": int(r["games_played"]),
        "wins": int(r["wins"]),
        "verified_games": int(r["verified_games"]),
        "best_score": int(r["best_score"]),
        "badge": PODIUM_TITLES.get(int(r["ranking"]), ""),
    } for r in rows]
    return jsonify({"ok": True, "scope": "all-time", "players": players})


@leaderboard_bp.get("/leaderboard/weekly")
def weekly_leaderboard():
    """Points earned in the last 7 days from verified scores."""
    rows = db.query(
        """
        SELECT u.id AS user_id, u.username, u.avatar, u.title,
               SUM(s.score)      AS weekly_points,
               COUNT(*)          AS verified_games,
               MAX(s.score)      AS weekly_best,
               RANK() OVER (ORDER BY SUM(s.score) DESC, u.username) AS ranking
          FROM scores s
          JOIN users u ON u.id = s.user_id
         WHERE s.is_verified = 1 AND u.is_active = 1
           AND s.created_at >= NOW() - INTERVAL 7 DAY
         GROUP BY u.id, u.username, u.avatar, u.title
         ORDER BY ranking
         LIMIT %s
        """,
        (_limit(),),
    )
    players = [{
        "rank": int(r["ranking"]), "user_id": int(r["user_id"]),
        "username": r["username"], "avatar": r["avatar"], "title": r["title"],
        "total_points": int(r["weekly_points"]), "total_xp": 0,
        "games_played": int(r["verified_games"]), "wins": 0,
        "verified_games": int(r["verified_games"]),
        "best_score": int(r["weekly_best"]),
        "badge": PODIUM_TITLES.get(int(r["ranking"]), ""),
    } for r in rows]
    return jsonify({"ok": True, "scope": "weekly", "players": players})


@leaderboard_bp.get("/leaderboard/<int:game_id>")
def game_leaderboard(game_id: int):
    game = db.query_one("SELECT id, title, slug FROM games WHERE id = %s", (game_id,))
    if not game:
        return jsonify({"ok": False, "error": "Game not found"}), 404
    rows = db.query(
        """
        SELECT ranking, user_id, username, avatar, best_score, runs
          FROM v_leaderboard_game
         WHERE game_id = %s
         ORDER BY ranking
         LIMIT %s
        """,
        (game_id, _limit()),
    )
    players = [{
        "rank": int(r["ranking"]), "user_id": int(r["user_id"]),
        "username": r["username"], "avatar": r["avatar"],
        "best_score": int(r["best_score"]), "games_played": int(r["runs"]),
        "badge": PODIUM_TITLES.get(int(r["ranking"]), ""),
    } for r in rows]
    return jsonify({"ok": True, "scope": "game", "game": _game(game), "players": players})


@leaderboard_bp.get("/leaderboard/search")
def search_players():
    term = (request.args.get("q") or "").strip()
    if len(term) < 2:
        return jsonify({"ok": True, "players": []})
    # strip LIKE wildcards so the pattern cannot be hijacked
    term = term.replace("%", "").replace("_", "").replace("\\", "")[:40]
    if len(term) < 2:
        return jsonify({"ok": True, "players": []})
    like = "%" + term + "%"
    rows = db.query(
        """
        SELECT ranking, user_id, username, avatar, title, total_xp, total_points,
               games_played, wins, verified_games, best_score
          FROM v_leaderboard_overall
         WHERE username LIKE %s
         ORDER BY ranking LIMIT 20
        """,
        (like,),
    )
    return jsonify({"ok": True, "players": [{
        "rank": int(r["ranking"]), "user_id": int(r["user_id"]), "username": r["username"],
        "avatar": r["avatar"], "title": r["title"], "total_xp": int(r["total_xp"]),
        "total_points": int(r["total_points"]), "games_played": int(r["games_played"]),
        "wins": int(r["wins"]), "verified_games": int(r["verified_games"]),
        "best_score": int(r["best_score"]), "badge": PODIUM_TITLES.get(int(r["ranking"]), ""),
    } for r in rows]})


@leaderboard_bp.get("/leaderboard/stats")
def arcade_stats():
    stats = db.query_one(
        """
        SELECT (SELECT COUNT(*) FROM users)                          AS players,
               (SELECT COUNT(*) FROM scores WHERE is_verified = 1)   AS verified_scores,
               (SELECT COALESCE(SUM(score),0) FROM scores)           AS total_points,
               (SELECT COUNT(*) FROM game_sessions)                  AS sessions,
               (SELECT COUNT(*) FROM user_achievements)              AS achievements_unlocked
        """
    ) or {}
    return jsonify({"ok": True, "statistics": {
        "players": int(stats.get("players") or 0),
        "verified_scores": int(stats.get("verified_scores") or 0),
        "total_points": int(stats.get("total_points") or 0),
        "sessions": int(stats.get("sessions") or 0),
        "achievements_unlocked": int(stats.get("achievements_unlocked") or 0),
    }})


def _game(row: dict) -> dict:
    return {"id": int(row["id"]), "title": row["title"], "slug": row["slug"]}
