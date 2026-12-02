"""Game catalogue + verified score submission.

Anti-cheat flow:
  1. Client calls POST /api/games/<id>/start   -> server mints a session token
  2. Client plays the game in the browser
  3. Client calls POST /api/games/<id>/score   -> server validates that a live
     session exists, that enough real time elapsed, and that the score is
     inside the game's configured ceiling before anything is written.
"""
from __future__ import annotations

import uuid

from flask import Blueprint, current_app, g, jsonify, request

from . import database as db
from .auth import login_required
from .gamification import record_score

games_bp = Blueprint("games", __name__, url_prefix="/api")

DEFAULT_LIMITS = {
    # slug: (max plausible score, minimum seconds of play)
    "snake": (100000, 15),
    "tictactoe": (300, 10),
    "memory": (5000, 10),
    "shooter": (100000, 15),
    "rps": (1000, 10),
    "brickbreaker": (100000, 15),
}


def _game_row(row: dict) -> dict:
    return {
        "id": int(row["id"]),
        "code": row["code"],
        "title": row["title"],
        "slug": row["slug"],
        "description": row["description"],
        "category": row["category"],
        "difficulty": row["difficulty"],
        "thumbnail": row["thumbnail"],
        "controls": row["controls"],
        "max_score": int(row["max_score"]),
        "min_duration": int(row["min_duration"]),
        "plays_count": int(row["plays_count"]),
    }


@games_bp.get("/games")
def list_games():
    rows = db.query(
        "SELECT * FROM games WHERE is_active = 1 ORDER BY plays_count DESC, id ASC")
    return jsonify({"ok": True, "games": [_game_row(r) for r in rows]})


@games_bp.get("/games/<int:game_id>")
def get_game(game_id: int):
    row = db.query_one("SELECT * FROM games WHERE id = %s AND is_active = 1", (game_id,))
    if not row:
        return jsonify({"ok": False, "error": "Game not found"}), 404
    payload = _game_row(row)
    payload["top"] = db.query(
        "SELECT u.username, u.avatar, MAX(s.score) AS best_score"
        "  FROM scores s JOIN users u ON u.id = s.user_id"
        " WHERE s.game_id = %s AND s.is_verified = 1"
        " GROUP BY u.id, u.username, u.avatar"
        " ORDER BY best_score DESC LIMIT 5",
        (game_id,),
    )
    return jsonify({"ok": True, "game": payload})


@games_bp.post("/games/<int:game_id>/start")
@login_required
def start_session(game_id: int):
    game = db.query_one("SELECT id, min_duration FROM games WHERE id = %s AND is_active = 1",
                        (game_id,))
    if not game:
        return jsonify({"ok": False, "error": "Game not found"}), 404

    token = str(uuid.uuid4())
    db.execute(
        "INSERT INTO game_sessions (user_id, game_id, token, ip_hash) VALUES (%s, %s, %s, %s)",
        (g.user["id"], game_id, token, db.hash_ip(request.remote_addr)),
    )
    # expire stale sessions so a player cannot keep one open forever
    db.execute(
        "UPDATE game_sessions SET status = 'expired'"
        " WHERE user_id = %s AND status = 'active' AND started_at < NOW() - INTERVAL 30 MINUTE",
        (g.user["id"],),
    )
    return jsonify({
        "ok": True,
        "token": token,
        "min_duration": int(game["min_duration"]),
        "started_at": db.query_one("SELECT NOW() AS n")["n"].isoformat(),
    }), 201


@games_bp.post("/games/<int:game_id>/score")
@login_required
def submit_score(game_id: int):
    payload = request.get_json(silent=True) or {}
    token = payload.get("token") or ""
    result = (payload.get("result") or "complete").lower()
    try:
        score = int(payload.get("score", -1))
    except (TypeError, ValueError):
        return jsonify({"ok": False, "error": "Score must be an integer"}), 400

    game = db.query_one(
        "SELECT id, slug, max_score, min_duration FROM games WHERE id = %s AND is_active = 1",
        (game_id,))
    if not game:
        return jsonify({"ok": False, "error": "Game not found"}), 404
    if score < 0:
        return jsonify({"ok": False, "error": "Score cannot be negative"}), 400
    if result not in {"win", "loss", "draw", "complete"}:
        result = "complete"

    session_row = db.query_one(
        "SELECT id, status, started_at, TIMESTAMPDIFF(SECOND, started_at, NOW()) AS elapsed"
        "  FROM game_sessions WHERE token = %s AND user_id = %s AND game_id = %s",
        (token, g.user["id"], game_id),
    )
    if not session_row:
        return jsonify({"ok": False, "error": "Invalid or unknown game session"}), 404
    if session_row["status"] != "active":
        return jsonify({"ok": False, "error": "This session has already been submitted"}), 409

    min_seconds = max(int(game["min_duration"]) * 0.3,
                      int(current_app.config["MIN_SESSION_SECONDS"]))
    if int(session_row["elapsed"]) < min_seconds:
        db.execute("UPDATE game_sessions SET status = 'rejected' WHERE id = %s",
                   (session_row["id"],))
        return jsonify({
            "ok": False,
            "error": "Session too short - score rejected by server validation.",
        }), 422

    # ceiling = the tighter of the DB-declared maximum and the per-game JS limit
    ceiling = min(int(game["max_score"]),
                  DEFAULT_LIMITS.get(game["slug"], (int(game["max_score"]), 0))[0])
    if score > ceiling:
        db.execute("UPDATE game_sessions SET status = 'rejected' WHERE id = %s",
                   (session_row["id"],))
        return jsonify({
            "ok": False,
            "error": f"Score exceeds the plausible maximum ({ceiling}) and was rejected.",
        }), 422

    summary = record_score(g.user["id"], game_id, score, int(session_row["id"]), result)
    return jsonify({"ok": True, "score": score, **summary}), 201


@games_bp.get("/games/<int:game_id>/best")
@login_required
def best_score(game_id: int):
    row = db.query_one(
        "SELECT COALESCE(best_score,0) AS best, games_played FROM player_statistics"
        " WHERE user_id = %s AND game_id = %s",
        (g.user["id"], game_id),
    )
    return jsonify({"ok": True, "best": int(row["best"]) if row else 0,
                    "played": int(row["games_played"]) if row else 0})
