"""Player profile + statistics endpoints."""
from __future__ import annotations

from flask import Blueprint, g, jsonify

from . import database as db
from .auth import login_required, public_user

profile_bp = Blueprint("profile", __name__, url_prefix="/api")


@profile_bp.get("/profile")
@login_required
def get_profile():
    user = g.user
    recent = db.query(
        """
        SELECT g.id, g.title, g.slug, g.thumbnail, sc.score, sc.created_at
          FROM scores sc JOIN games g ON g.id = sc.game_id
         WHERE sc.user_id = %s
         ORDER BY sc.created_at DESC LIMIT 8
        """,
        (user["id"],),
    )
    stats = db.query(
        """
        SELECT g.id, g.title, g.slug, g.thumbnail, ps.games_played, ps.best_score,
               ps.total_score, ps.wins, ps.losses, ps.draws, ps.last_played
          FROM player_statistics ps JOIN games g ON g.id = ps.game_id
         WHERE ps.user_id = %s
         ORDER BY ps.best_score DESC
        """,
        (user["id"],),
    )
    level = public_user(user)["level"]
    return jsonify({
        "ok": True,
        "user": public_user(user),
        "recent_games": [{
            "id": int(r["id"]), "title": r["title"], "slug": r["slug"],
            "thumbnail": r["thumbnail"], "score": int(r["score"]),
            "played_at": r["created_at"].isoformat(),
        } for r in recent],
        "game_statistics": [{
            "id": int(r["id"]), "title": r["title"], "slug": r["slug"],
            "thumbnail": r["thumbnail"], "games_played": int(r["games_played"]),
            "best_score": int(r["best_score"]), "total_score": int(r["total_score"]),
            "wins": int(r["wins"]), "losses": int(r["losses"]), "draws": int(r["draws"]),
            "last_played": r["last_played"].isoformat() if r["last_played"] else None,
        } for r in stats],
        "level": level,
    })


@profile_bp.get("/profile/statistics")
@login_required
def get_statistics():
    user = g.user
    totals = db.query_one(
        """
        SELECT COUNT(*)                                        AS total_runs,
               COALESCE(SUM(score),0)                           AS lifetime_points,
               COALESCE(MAX(score),0)                           AS best_single_run,
               COUNT(DISTINCT game_id)                          AS distinct_games,
               COUNT(DISTINCT DATE(created_at))                 AS active_days
          FROM scores WHERE user_id = %s AND is_verified = 1
        """,
        (user["id"],),
    ) or {}
    by_game = db.query(
        """
        SELECT g.title, g.slug, COUNT(*) AS runs, ROUND(AVG(s.score)) AS avg_score,
               MAX(s.score) AS best
          FROM scores s JOIN games g ON g.id = s.game_id
         WHERE s.user_id = %s
         GROUP BY g.title, g.slug
         ORDER BY best DESC
        """,
        (user["id"],),
    )
    streak = db.query_one(
        """
        SELECT COUNT(DISTINCT day_key) AS days
          FROM (SELECT DISTINCT day_key FROM scores
                 WHERE user_id = %s AND created_at >= NOW() - INTERVAL 30 DAY) d
        """,
        (user["id"],),
    ) or {}
    return jsonify({
        "ok": True,
        "totals": {
            "total_runs": int(totals.get("total_runs") or 0),
            "lifetime_points": int(totals.get("lifetime_points") or 0),
            "best_single_run": int(totals.get("best_single_run") or 0),
            "distinct_games": int(totals.get("distinct_games") or 0),
            "active_days": int(totals.get("active_days") or 0),
            "days_last_30": int(streak.get("days") or 0),
        },
        "by_game": [{
            "title": r["title"], "slug": r["slug"], "runs": int(r["runs"]),
            "avg_score": int(r["avg_score"] or 0), "best": int(r["best"]),
        } for r in by_game],
    })
