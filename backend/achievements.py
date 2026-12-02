"""Achievement catalogue + the caller's unlocks."""
from __future__ import annotations

from flask import Blueprint, g, jsonify

from . import database as db
from .auth import login_required
from .gamification import evaluate_achievements

achievements_bp = Blueprint("achievements", __name__, url_prefix="/api")


def _catalogue() -> list[dict]:
    rows = db.query(
        "SELECT id, code, name, description, icon, tier, condition_type, condition_value,"
        "       condition_game, xp_reward, sort_order"
        "  FROM achievements ORDER BY sort_order, id"
    )
    return [{
        "id": int(r["id"]), "code": r["code"], "name": r["name"],
        "description": r["description"], "icon": r["icon"], "tier": r["tier"],
        "condition_type": r["condition_type"], "condition_value": int(r["condition_value"]),
        "condition_game": int(r["condition_game"]) if r["condition_game"] else None,
        "xp_reward": int(r["xp_reward"]),
    } for r in rows]


@achievements_bp.get("/achievements")
@login_required
def list_achievements():
    unlocked_rows = db.query(
        "SELECT achievement_id, unlocked_at FROM user_achievements WHERE user_id = %s",
        (g.user["id"],),
    )
    unlocked = {int(r["achievement_id"]): r["unlocked_at"] for r in unlocked_rows}
    payload = []
    for ach in _catalogue():
        at = unlocked.get(ach["id"])
        payload.append({**ach, "unlocked": at is not None,
                        "unlocked_at": at.isoformat() if at else None})
    return jsonify({"ok": True, "achievements": payload,
                    "unlocked_count": len(unlocked), "total": len(payload)})


@achievements_bp.get("/achievements/public")
def public_achievements():
    """Read-only catalogue for signed-out visitors (home page preview)."""
    payload = [{**ach, "unlocked": False, "unlocked_at": None} for ach in _catalogue()]
    return jsonify({"ok": True, "achievements": payload,
                    "unlocked_count": 0, "total": len(payload)})


@achievements_bp.get("/profile/achievements")
@login_required
def my_achievements():
    # re-evaluate first so progression that happened mid-session is reflected
    newly = evaluate_achievements(g.user["id"])
    rows = db.query(
        """
        SELECT a.id, a.code, a.name, a.description, a.icon, a.tier, a.xp_reward,
               ua.unlocked_at
          FROM user_achievements ua
          JOIN achievements a ON a.id = ua.achievement_id
         WHERE ua.user_id = %s
         ORDER BY ua.unlocked_at DESC
        """,
        (g.user["id"],),
    )
    return jsonify({
        "ok": True,
        "unlocked": [{
            "id": int(r["id"]), "code": r["code"], "name": r["name"],
            "description": r["description"], "icon": r["icon"], "tier": r["tier"],
            "xp_reward": int(r["xp_reward"]),
            "unlocked_at": r["unlocked_at"].isoformat(),
        } for r in rows],
        "just_unlocked": newly,
        "total": len(_catalogue()),
    })
