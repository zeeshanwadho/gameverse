"""Player settings (audio, theme, profile preferences)."""
from __future__ import annotations

from flask import Blueprint, g, jsonify, request
from werkzeug.security import check_password_hash, generate_password_hash

from . import database as db
from .auth import login_required

settings_bp = Blueprint("settings", __name__, url_prefix="/api")

DEFAULTS = {
    "music_enabled": True, "sfx_enabled": True,
    "master_volume": 0.80, "music_volume": 0.45, "sfx_volume": 0.90,
    "theme": "neon", "reduced_motion": False,
}
THEMES = {"neon", "violet", "crimson", "emerald"}
AVATARS = {"nova", "pixel", "vortex", "blaze", "echo", "zenith"}


def _load(user_id: int) -> dict:
    row = db.query_one("SELECT * FROM player_settings WHERE user_id = %s", (user_id,))
    if not row:
        db.execute("INSERT INTO player_settings (user_id) VALUES (%s)", (user_id,))
        row = db.query_one("SELECT * FROM player_settings WHERE user_id = %s", (user_id,)) or {}
    return {
        "music_enabled": bool(row.get("music_enabled", 1)),
        "sfx_enabled": bool(row.get("sfx_enabled", 1)),
        "master_volume": float(row.get("master_volume", 0.8)),
        "music_volume": float(row.get("music_volume", 0.45)),
        "sfx_volume": float(row.get("sfx_volume", 0.9)),
        "theme": row.get("theme") or "neon",
        "reduced_motion": bool(row.get("reduced_motion", 0)),
    }


def _clamp(value, low=0.0, high=1.0) -> float:
    try:
        return max(low, min(high, float(value)))
    except (TypeError, ValueError):
        return low


@settings_bp.get("/settings")
@login_required
def get_settings():
    return jsonify({"ok": True, "settings": _load(g.user["id"]),
                    "profile": {"username": g.user["username"], "email": g.user["email"],
                                "avatar": g.user["avatar"], "title": g.user["title"]}})


@settings_bp.put("/settings")
@login_required
def update_settings():
    payload = request.get_json(silent=True) or {}
    current = _load(g.user["id"])

    updates = {
        "music_enabled": bool(payload.get("music_enabled", current["music_enabled"])),
        "sfx_enabled": bool(payload.get("sfx_enabled", current["sfx_enabled"])),
        "master_volume": _clamp(payload.get("master_volume", current["master_volume"])),
        "music_volume": _clamp(payload.get("music_volume", current["music_volume"])),
        "sfx_volume": _clamp(payload.get("sfx_volume", current["sfx_volume"])),
        "reduced_motion": bool(payload.get("reduced_motion", current["reduced_motion"])),
        "theme": payload.get("theme", current["theme"]),
    }
    if updates["theme"] not in THEMES:
        return jsonify({"ok": False, "error": "Unknown theme"}), 400

    db.execute(
        "UPDATE player_settings SET music_enabled=%s, sfx_enabled=%s, master_volume=%s,"
        "       music_volume=%s, sfx_volume=%s, theme=%s, reduced_motion=%s WHERE user_id=%s",
        (updates["music_enabled"], updates["sfx_enabled"], updates["master_volume"],
         updates["music_volume"], updates["sfx_volume"], updates["theme"],
         updates["reduced_motion"], g.user["id"]),
    )
    return jsonify({"ok": True, "settings": updates, "message": "Settings saved."})


@settings_bp.put("/profile")
@login_required
def update_profile():
    payload = request.get_json(silent=True) or {}
    username = (payload.get("username") or g.user["username"]).strip()
    avatar = payload.get("avatar") or g.user["avatar"]

    import re
    if not re.match(r"^[A-Za-z0-9_]{3,32}$", username):
        return jsonify({"ok": False, "error": "Username must be 3-32 characters.",
                        "field": "username"}), 400
    if avatar not in AVATARS:
        return jsonify({"ok": False, "error": "Unknown avatar.", "field": "avatar"}), 400

    taken = db.query_one("SELECT id FROM users WHERE username = %s AND id <> %s",
                         (username, g.user["id"]))
    if taken:
        return jsonify({"ok": False, "error": "That username is taken.",
                        "field": "username"}), 409

    db.execute("UPDATE users SET username = %s, avatar = %s WHERE id = %s",
               (username, avatar, g.user["id"]))
    return jsonify({"ok": True, "message": "Profile updated.",
                    "profile": {"username": username, "avatar": avatar}})


@settings_bp.put("/password")
@login_required
def change_password():
    payload = request.get_json(silent=True) or {}
    current = payload.get("current_password") or ""
    new = payload.get("new_password") or ""

    row = db.query_one("SELECT password_hash FROM users WHERE id = %s", (g.user["id"],))
    if not row or not check_password_hash(row["password_hash"], current):
        return jsonify({"ok": False, "error": "Current password is incorrect.",
                        "field": "current_password"}), 400
    import re
    if not re.match(r"^(?=.*[A-Za-z])(?=.*\d).{8,72}$", new):
        return jsonify({"ok": False, "error": "New password must be 8+ characters with letters and numbers.",
                        "field": "new_password"}), 400

    db.execute("UPDATE users SET password_hash = %s WHERE id = %s",
               (generate_password_hash(new, method="pbkdf2:sha256", salt_length=16),
                g.user["id"]))
    return jsonify({"ok": True, "message": "Password changed successfully."})
