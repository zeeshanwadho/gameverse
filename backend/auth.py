"""Authentication: register / login / logout / current user.

- Passwords hashed with Werkzeug's PBKDF2-SHA256 (never stored in plain text)
- All SQL is parameterised
- Session cookie is HttpOnly + SameSite and carries only the user id
"""
from __future__ import annotations

import re
import secrets
from datetime import UTC, datetime
from functools import wraps

from flask import Blueprint, current_app, g, jsonify, request, session
from werkzeug.security import check_password_hash, generate_password_hash

from . import database as db

auth_bp = Blueprint("auth", __name__, url_prefix="/api")

EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")
USERNAME_RE = re.compile(r"^[A-Za-z0-9_]{3,32}$")
PASSWORD_RE = re.compile(r"^(?=.*[A-Za-z])(?=.*\d).{8,72}$")

AVATARS = {"nova", "pixel", "vortex", "blaze", "echo", "zenith"}


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
class ValidationError(Exception):
    def __init__(self, message: str, field: str | None = None, status: int = 400):
        super().__init__(message)
        self.message = message
        self.field = field
        self.status = status


def _json_error(message: str, status: int = 400, field: str | None = None):
    payload = {"ok": False, "error": message}
    if field:
        payload["field"] = field
    return jsonify(payload), status


def public_user(row: dict) -> dict:
    """Shape a user row for the client - never leaks the password hash."""
    level = current_app.config["level_for_xp"](row.get("total_xp", 0))
    return {
        "id": row["id"],
        "username": row["username"],
        "email": row["email"],
        "avatar": row.get("avatar") or "nova",
        "title": row.get("title") or level["rank"],
        "total_xp": int(row.get("total_xp") or 0),
        "total_points": int(row.get("total_points") or 0),
        "games_played": int(row.get("games_played") or 0),
        "wins": int(row.get("wins") or 0),
        "registered_at": row["created_at"].isoformat() if row.get("created_at") else None,
        "level": level,
    }


def load_user_row(user_id: int) -> dict | None:
    return db.query_one(
        "SELECT id, username, email, avatar, title, total_xp, total_points,"
        "       games_played, wins, challenges_done, created_at, last_login"
        "  FROM users WHERE id = %s AND is_active = 1",
        (user_id,),
    )


def current_user() -> dict | None:
    """Return the authenticated user dict for this request (memoised on `g`)."""
    if hasattr(g, "_gv_user"):
        return g._gv_user
    user_id = session.get("uid")
    row = load_user_row(user_id) if user_id else None
    g._gv_user = row
    return row


def login_required(view):
    @wraps(view)
    def wrapper(*args, **kwargs):
        user = current_user()
        if not user:
            if request.path.startswith("/api/"):
                return _json_error("Authentication required", 401)
            return jsonify({"ok": False, "error": "Authentication required"}), 401
        g.user = user
        return view(*args, **kwargs)

    return wrapper


def _start_session(user_id: int) -> None:
    session.clear()
    session["uid"] = user_id
    session["csrf"] = secrets.token_urlsafe(32)
    session.permanent = True


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------
@auth_bp.post("/register")
def api_register():
    payload = request.get_json(silent=True) or {}
    username = (payload.get("username") or "").strip()
    email = (payload.get("email") or "").strip().lower()
    password = payload.get("password") or ""
    confirm = payload.get("confirm_password") or payload.get("confirm") or ""

    if not USERNAME_RE.match(username):
        return _json_error(
            "Username must be 3-32 characters (letters, numbers, underscore).",
            400, "username")
    if not EMAIL_RE.match(email) or len(email) > 120:
        return _json_error("Please enter a valid email address.", 400, "email")
    if not PASSWORD_RE.match(password):
        return _json_error(
            "Password must be at least 8 characters and contain both letters and numbers.",
            400, "password")
    if password != confirm:
        return _json_error("Passwords do not match.", 400, "confirm_password")

    if db.query_one("SELECT id FROM users WHERE email = %s", (email,)):
        return _json_error("An account with that email already exists.", 409, "email")
    if db.query_one("SELECT id FROM users WHERE username = %s", (username,)):
        return _json_error("That username is already taken.", 409, "username")

    password_hash = generate_password_hash(password, method="pbkdf2:sha256", salt_length=16)
    avatar = secrets.choice(sorted(AVATARS))

    try:
        new_id = db.insert(
            "INSERT INTO users (username, email, password_hash, avatar, title)"
            " VALUES (%s, %s, %s, %s, %s)",
            (username, email, password_hash, avatar, "Beginner"),
        )
    except db.MySQLError:
        return _json_error("Could not create the account. Please try again.", 500)

    # default settings row
    db.execute("INSERT INTO player_settings (user_id) VALUES (%s)", (new_id,))
    _start_session(new_id)
    db.execute("UPDATE users SET last_login = %s WHERE id = %s",
               (datetime.now(UTC).replace(tzinfo=None), new_id))

    row = load_user_row(new_id)
    return jsonify({"ok": True, "message": "Welcome to GameVerse!", "user": public_user(row)}), 201


@auth_bp.post("/login")
def api_login():
    payload = request.get_json(silent=True) or {}
    email = (payload.get("email") or "").strip().lower()
    password = payload.get("password") or ""

    if not email or not password:
        return _json_error("Email and password are required.", 400)

    row = db.query_one(
        "SELECT id, password_hash, is_active FROM users WHERE email = %s", (email,))
    if not row or not check_password_hash(row["password_hash"], password):
        # constant-ish response for both failure modes
        return _json_error("Incorrect email or password.", 401)
    if not row["is_active"]:
        return _json_error("This account has been disabled.", 403)

    _start_session(int(row["id"]))
    db.execute("UPDATE users SET last_login = %s WHERE id = %s",
               (datetime.now(UTC).replace(tzinfo=None), int(row["id"])))
    user = load_user_row(int(row["id"]))
    return jsonify({"ok": True, "message": f"Welcome back, {user['username']}!", "user": public_user(user)})


@auth_bp.post("/logout")
def api_logout():
    session.clear()
    return jsonify({"ok": True, "message": "Signed out."})


@auth_bp.get("/me")
def api_me():
    user = current_user()
    if not user:
        return jsonify({"ok": True, "user": None, "csrf_token": session.get("csrf")})
    return jsonify({"ok": True, "user": public_user(user), "csrf_token": session.get("csrf")})


@auth_bp.get("/csrf")
def api_csrf():
    """Mint / expose the CSRF token for state-changing requests."""
    if "csrf" not in session:
        session["csrf"] = secrets.token_urlsafe(32)
    return jsonify({"ok": True, "csrf_token": session["csrf"]})


@auth_bp.get("/user/stats")
@login_required
def api_user_stats():
    user = g.user
    stats = db.query(
        "SELECT g.id, g.title, g.slug, ps.games_played, ps.best_score, ps.total_score,"
        "       ps.wins, ps.losses, ps.draws, ps.last_played"
        "  FROM player_statistics ps JOIN games g ON g.id = ps.game_id"
        " WHERE ps.user_id = %s ORDER BY ps.last_played DESC",
        (user["id"],),
    )
    return jsonify({"ok": True, "statistics": stats})
