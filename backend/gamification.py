"""Gamification: XP, levels, achievements and daily challenges.

Everything here runs **server-side** - the browser only ever reports "I finished
this session with score X", and the server decides how much XP that is worth.
"""
from __future__ import annotations

from datetime import UTC, date, datetime

from flask import current_app

from . import database as db

# ---------------------------------------------------------------------------
# Achievement evaluation
# ---------------------------------------------------------------------------
def _facts(user_id: int) -> dict:
    user = db.query_one(
        "SELECT total_xp, total_points, games_played, wins, challenges_done FROM users WHERE id = %s",
        (user_id,),
    ) or {}
    distinct = db.query_one(
        "SELECT COUNT(DISTINCT game_id) AS n FROM player_statistics WHERE user_id = %s",
        (user_id,),
    ) or {"n": 0}
    best = db.query_one(
        "SELECT COALESCE(MAX(best_score),0) AS n FROM player_statistics WHERE user_id = %s",
        (user_id,),
    ) or {"n": 0}
    return {
        "games_played": int(user.get("games_played") or 0),
        "wins": int(user.get("wins") or 0),
        "challenges": int(user.get("challenges_done") or 0),
        "best_score": int(best["n"]),
        "distinct_games": int(distinct["n"]),
        "level": current_app.config["level_for_xp"](user.get("total_xp") or 0)["level"],
    }


def evaluate_achievements(user_id: int) -> list[dict]:
    """Check every achievement condition and unlock any that are now met."""
    candidates = db.query(
        "SELECT a.id, a.code, a.name, a.description, a.icon, a.tier, a.condition_type,"
        "       a.condition_value, a.condition_game, a.xp_reward"
        "  FROM achievements a"
        "  LEFT JOIN user_achievements ua"
        "         ON ua.achievement_id = a.id AND ua.user_id = %s"
        " WHERE ua.id IS NULL",
        (user_id,),
    )
    if not candidates:
        return []

    f = _facts(user_id)
    unlocked: list[dict] = []
    for ach in candidates:
        ctype = ach["condition_type"]
        target = int(ach["condition_value"])
        met = False
        if ctype == "games_played":
            met = f["games_played"] >= target
        elif ctype == "wins":
            met = f["wins"] >= target
        elif ctype == "best_score":
            met = f["best_score"] >= target
        elif ctype == "distinct_games":
            met = f["distinct_games"] >= target
        elif ctype == "challenges":
            met = f["challenges"] >= target
        elif ctype == "level":
            met = f["level"] >= target
        elif ctype == "game_best":
            row = db.query_one(
                "SELECT best_score FROM player_statistics WHERE user_id = %s AND game_id = %s",
                (user_id, ach["condition_game"]),
            )
            met = bool(row and int(row["best_score"]) >= target)
        if not met:
            continue
        try:
            db.callproc("sp_unlock_achievement", (user_id, ach["id"]))
        except Exception:
            # race with a concurrent unlock - the unique key already protects us
            db.execute(
                "INSERT IGNORE INTO user_achievements (user_id, achievement_id) VALUES (%s, %s)",
                (user_id, ach["id"]),
            )
        unlocked.append({
            "code": ach["code"], "name": ach["name"], "description": ach["description"],
            "icon": ach["icon"], "tier": ach["tier"], "xp_reward": int(ach["xp_reward"]),
        })
    return unlocked


# ---------------------------------------------------------------------------
# Daily challenges
# ---------------------------------------------------------------------------
def _ensure_today(user_id: int) -> None:
    """Materialise every active challenge for today's date (idempotent)."""
    today = date.today().isoformat()
    db.execute(
        """
        INSERT INTO user_challenges (user_id, challenge_id, challenge_date, target_value)
        SELECT %s, dc.id, %s, dc.target_value
          FROM daily_challenges dc
         WHERE dc.is_active = 1
           AND NOT EXISTS (SELECT 1 FROM user_challenges uc
                            WHERE uc.user_id = %s AND uc.challenge_id = dc.id
                              AND uc.challenge_date = %s)
        """,
        (user_id, today, user_id, today),
    )


def record_challenge_event(user_id: int, event: dict) -> list[dict]:
    """Advance today's challenges after a verified game session.

    ``event`` = {game_id, score, result, previous_best}
    """
    _ensure_today(user_id)
    today = date.today().isoformat()
    rows = db.query(
        "SELECT uc.id, uc.progress, uc.target_value, uc.completed, dc.challenge_type, dc.xp_reward,"
        "       dc.name, dc.description, dc.icon"
        "  FROM user_challenges uc"
        "  JOIN daily_challenges dc ON dc.id = uc.challenge_id"
        " WHERE uc.user_id = %s AND uc.challenge_date = %s AND uc.completed = 0",
        (user_id, today),
    )
    completed: list[dict] = []
    for row in rows:
        ctype = row["challenge_type"]
        delta = 0
        if ctype == "games_played":
            delta = 1
        elif ctype == "wins" and event.get("result") == "win":
            delta = 1
        elif ctype == "beat_best" and int(event.get("score", 0)) > int(event.get("previous_best", 0)) \
                and int(event.get("previous_best", 0)) > 0:
            delta = 1
        elif ctype == "memory_complete" and int(event.get("game_id", 0)) == 3:
            delta = 1
        elif ctype == "session_score":
            if int(event.get("score", 0)) >= int(row["target_value"]):
                delta = int(row["target_value"])  # jump straight to target
        if delta <= 0:
            continue

        new_progress = min(int(row["target_value"]), int(row["progress"]) + delta)
        done = new_progress >= int(row["target_value"])
        if done:
            db.execute(
                "UPDATE user_challenges SET progress = %s, completed = 1, completed_at = %s,"
                "       xp_awarded = %s WHERE id = %s",
                (new_progress, datetime.now(UTC).replace(tzinfo=None), int(row["xp_reward"]), row["id"]),
            )
            db.execute(
                "UPDATE users SET total_xp = total_xp + %s, challenges_done = challenges_done + 1"
                " WHERE id = %s",
                (int(row["xp_reward"]), user_id),
            )
            completed.append({
                "name": row["name"], "description": row["description"], "icon": row["icon"],
                "xp_reward": int(row["xp_reward"]),
            })
        else:
            db.execute(
                "UPDATE user_challenges SET progress = %s WHERE id = %s",
                (new_progress, row["id"]),
            )
    return completed


def challenge_payload(user_id: int) -> list[dict]:
    _ensure_today(user_id)
    today = date.today().isoformat()
    rows = db.query(
        "SELECT dc.id, dc.code, dc.name, dc.description, dc.icon, dc.xp_reward,"
        "       uc.progress, uc.target_value, uc.completed, uc.completed_at"
        "  FROM daily_challenges dc"
        "  JOIN user_challenges uc ON uc.challenge_id = dc.id AND uc.challenge_date = %s"
        " WHERE uc.user_id = %s AND dc.is_active = 1 ORDER BY uc.completed, dc.id",
        (today, user_id),
    )
    return [{
        "id": int(r["id"]), "code": r["code"], "name": r["name"], "description": r["description"],
        "icon": r["icon"], "xp_reward": int(r["xp_reward"]), "progress": int(r["progress"]),
        "target": int(r["target_value"]), "completed": bool(r["completed"]),
        "completed_at": r["completed_at"].isoformat() if r["completed_at"] else None,
        "percent": min(100, int(round(int(r["progress"]) * 100 / max(1, int(r["target_value"]))))),
    } for r in rows]


# ---------------------------------------------------------------------------
# Score recording (single entry point used by the games API)
# ---------------------------------------------------------------------------
def record_score(user_id: int, game_id: int, score: int, session_id: int | None,
                 result: str = "complete") -> dict:
    """Persist a verified score through the stored procedure, then run the
    achievement + challenge evaluators. Returns XP and unlock notifications."""
    row = db.query_one(
        "SELECT COALESCE(best_score,0) AS prev FROM player_statistics"
        " WHERE user_id = %s AND game_id = %s",
        (user_id, game_id),
    )
    previous_best = int(row["prev"]) if row else 0

    out = db.callproc("sp_record_score", (user_id, game_id, score, session_id, result))
    xp = int(out[0]["xp_earned"]) if out and "xp_earned" in out[0] else 0

    achievements = evaluate_achievements(user_id)
    challenges = record_challenge_event(user_id, {
        "game_id": game_id, "score": score, "result": result, "previous_best": previous_best,
    })

    user = db.query_one(
        "SELECT total_xp, total_points, games_played, wins FROM users WHERE id = %s", (user_id,))
    return {
        "xp_earned": xp,
        "previous_best": previous_best,
        "is_new_best": score > previous_best,
        "achievements": achievements,
        "challenges": challenges,
        "totals": user or {},
        "level": current_app.config["level_for_xp"]((user or {}).get("total_xp") or 0),
    }
