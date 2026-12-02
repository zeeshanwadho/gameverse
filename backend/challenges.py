"""Daily challenge endpoints."""
from __future__ import annotations

from datetime import date

from flask import Blueprint, g, jsonify

from . import database as db
from .auth import login_required
from .gamification import challenge_payload, _ensure_today

challenges_bp = Blueprint("challenges", __name__, url_prefix="/api")


@challenges_bp.get("/challenges")
@login_required
def list_challenges():
    _ensure_today(g.user["id"])
    payload = challenge_payload(g.user["id"])
    return jsonify({
        "ok": True,
        "date": date.today().isoformat(),
        "challenges": payload,
        "completed": sum(1 for c in payload if c["completed"]),
        "total": len(payload),
    })


@challenges_bp.post("/challenges/<int:challenge_id>/complete")
@login_required
def complete_challenge(challenge_id: int):
    """Manual completion hook (used by flow-based challenges such as
    "win two matches" when the client observes the outcome)."""
    today = date.today().isoformat()
    row = db.query_one(
        """
        SELECT uc.id, uc.progress, uc.target_value, uc.completed, dc.xp_reward, dc.name
          FROM user_challenges uc
          JOIN daily_challenges dc ON dc.id = uc.challenge_id
         WHERE uc.user_id = %s AND uc.challenge_id = %s AND uc.challenge_date = %s
        """,
        (g.user["id"], challenge_id, today),
    )
    if not row:
        return jsonify({"ok": False, "error": "Challenge not available today"}), 404
    if row["completed"]:
        return jsonify({"ok": False, "error": "Challenge already completed"}), 409

    new_progress = min(int(row["target_value"]), int(row["progress"]) + 1)
    done = new_progress >= int(row["target_value"])
    if done:
        db.execute(
            "UPDATE user_challenges SET progress = %s, completed = 1, completed_at = NOW(),"
            "       xp_awarded = %s WHERE id = %s",
            (new_progress, int(row["xp_reward"]), row["id"]),
        )
        db.execute(
            "UPDATE users SET total_xp = total_xp + %s, challenges_done = challenges_done + 1"
            " WHERE id = %s",
            (int(row["xp_reward"]), g.user["id"]),
        )
    else:
        db.execute("UPDATE user_challenges SET progress = %s WHERE id = %s",
                   (new_progress, row["id"]))

    return jsonify({
        "ok": True, "completed": done, "progress": new_progress,
        "target": int(row["target_value"]),
        "xp_awarded": int(row["xp_reward"]) if done else 0,
        "message": f"{row['name']} complete! +{row['xp_reward']} XP" if done
                   else f"{row['name']}: {new_progress}/{row['target_value']}",
    }), 201
