"""GAMEVERSE - Flask application entry point.

Run locally:
    python app.py
or with the Flask CLI:
    flask --app app run --debug
"""
from __future__ import annotations

import os
import time
from datetime import timedelta

from flask import Flask, jsonify, render_template, request, session
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address

from config import Config
from backend import database as db
from backend.auth import auth_bp, current_user
from backend.games import games_bp
from backend.leaderboard import leaderboard_bp
from backend.profile import profile_bp
from backend.achievements import achievements_bp
from backend.challenges import challenges_bp
from backend.settings import settings_bp

# ---------------------------------------------------------------------------
# Rate limiter (in-memory by default; swap to a Redis store in production)
# ---------------------------------------------------------------------------
limiter = Limiter(
    key_func=get_remote_address,
    default_limits=["300 per minute"],
    storage_uri="memory://",
)


def create_app(config_object: type = Config) -> Flask:
    app = Flask(
        __name__,
        template_folder="templates",
        static_folder="static",
        static_url_path="/static",
    )
    app.config.from_object(config_object)
    app.config["MAX_CONTENT_LENGTH"] = 256 * 1024

    limiter.init_app(app)

    for blueprint in (auth_bp, games_bp, leaderboard_bp, profile_bp,
                      achievements_bp, challenges_bp, settings_bp):
        app.register_blueprint(blueprint)

    # expose the level calculator to templates and to the API layer
    app.config["level_for_xp"] = config_object.level_for_xp
    app.jinja_env.globals["level_for_xp"] = config_object.level_for_xp

    _register_page_routes(app)
    _register_security(app)
    _register_error_handlers(app)
    return app


# ---------------------------------------------------------------------------
# Pages
# ---------------------------------------------------------------------------
def _register_page_routes(app: Flask) -> None:
    def ctx() -> dict:
        from datetime import datetime
        return {"current_user": current_user(), "now": int(time.time()),
                "year": datetime.now().year}

    @app.route("/")
    def index():
        return render_template("index.html", **ctx())

    @app.route("/games")
    def games_page():
        return render_template("games.html", **ctx())

    @app.route("/game/<slug>")
    def game_page(slug: str):
        game = db.query_one(
            "SELECT * FROM games WHERE slug = %s AND is_active = 1", (slug,))
        if not game:
            return render_template("404.html", **ctx()), 404
        return render_template("game.html", game=game, **ctx())

    @app.route("/leaderboard")
    def leaderboard_page():
        return render_template("leaderboard.html", **ctx())

    @app.route("/profile")
    def profile_page():
        if not current_user():
            return render_template("login.html", next="/profile", **ctx())
        return render_template("profile.html", **ctx())

    @app.route("/login")
    def login_page():
        if current_user():
            return render_template("profile.html", **ctx())
        return render_template("login.html", **ctx())

    @app.route("/register")
    def register_page():
        if current_user():
            return render_template("profile.html", **ctx())
        return render_template("register.html", **ctx())

    @app.route("/settings")
    def settings_page():
        if not current_user():
            return render_template("login.html", next="/settings", **ctx())
        return render_template("settings.html", **ctx())

    @app.route("/healthz")
    def healthz():
        return jsonify({"ok": True, "database": db.ping()})


# ---------------------------------------------------------------------------
# Security: CSRF, security headers, session idle timeout
# ---------------------------------------------------------------------------
def _register_security(app: Flask) -> None:
    mutating = {"POST", "PUT", "PATCH", "DELETE"}

    @app.before_request
    def _guard():
        # idle timeout
        last = session.get("last_seen")
        now = time.time()
        if last and (now - float(last)) > app.config["PERMANENT_SESSION_LIFETIME"].total_seconds():
            session.clear()
            return jsonify({"ok": False, "error": "Session expired, please sign in again"}), 401
        if "uid" in session:
            session["last_seen"] = now

        if request.method in mutating and request.path.startswith("/api/"):
            # login/register/logout mint or clear the session, so they are exempt
            if request.path in ("/api/login", "/api/register", "/api/logout"):
                return None
            # only enforce when this client has actually been issued a token
            expected = session.get("csrf")
            if expected:
                supplied = (request.headers.get("X-CSRF-Token")
                            or (request.get_json(silent=True) or {}).get("csrf_token"))
                if not supplied or not secrets_compare(expected, supplied):
                    return jsonify({"ok": False, "error": "CSRF token missing or invalid"}), 403
        return None

    @app.after_request
    def _headers(response):
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault(
            "Content-Security-Policy",
            "default-src 'self'; img-src 'self' data:; "
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
            "font-src 'self' https://fonts.gstatic.com; "
            "script-src 'self' 'unsafe-inline'; connect-src 'self'",
        )
        if app.config.get("SESSION_COOKIE_SECURE"):
            response.headers.setdefault("Strict-Transport-Security",
                                        "max-age=31536000; includeSubDomains")
        return response


def secrets_compare(a: str, b: str) -> bool:
    import hmac
    return hmac.compare_digest(str(a), str(b))


# ---------------------------------------------------------------------------
# Error handling
# ---------------------------------------------------------------------------
def _register_error_handlers(app: Flask) -> None:
    @app.errorhandler(400)
    def bad_request(e):
        if request.path.startswith("/api/"):
            return jsonify({"ok": False, "error": "Bad request"}), 400
        return render_template("404.html", code=400, message="Bad request"), 400

    @app.errorhandler(404)
    def not_found(e):
        if request.path.startswith("/api/"):
            return jsonify({"ok": False, "error": "Not found"}), 404
        return render_template("404.html", code=404, message="Page not found"), 404

    @app.errorhandler(405)
    def method_not_allowed(e):
        if request.path.startswith("/api/"):
            return jsonify({"ok": False, "error": "Method not allowed"}), 405
        return render_template("404.html", code=405, message="Method not allowed"), 405

    @app.errorhandler(429)
    def rate_limited(e):
        return jsonify({"ok": False, "error": "Too many requests - slow down."}), 429

    @app.errorhandler(500)
    def server_error(e):
        app.logger.exception("Unhandled error")
        if request.path.startswith("/api/"):
            return jsonify({"ok": False, "error": "Internal server error"}), 500
        return render_template("404.html", code=500, message="Something went wrong"), 500


app = create_app()

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=app.config["DEBUG"])
