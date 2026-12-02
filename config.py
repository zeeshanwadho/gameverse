"""GameVerse application configuration.

All secrets come from environment variables (loaded from `.env`) so nothing
sensitive is ever committed to source control.
"""
from __future__ import annotations

import os
from datetime import timedelta

from dotenv import load_dotenv

load_dotenv()


def _bool(name: str, default: bool) -> bool:
    raw = os.environ.get(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _int(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, default))
    except (TypeError, ValueError):
        return default


class Config:
    """Base configuration loaded from the environment."""

    # --- Flask ------------------------------------------------------------
    SECRET_KEY = os.environ.get("SECRET_KEY") or "dev-only-secret-change-me"
    ENV = os.environ.get("FLASK_ENV", "development")
    DEBUG = _bool("FLASK_DEBUG", False)

    # --- Database ---------------------------------------------------------
    DB_HOST = os.environ.get("DB_HOST", "127.0.0.1")
    DB_PORT = _int("DB_PORT", 3306)
    DB_NAME = os.environ.get("DB_NAME", "gameverse_db")
    DB_USER = os.environ.get("DB_USER", "root")
    DB_PASSWORD = os.environ.get("DB_PASSWORD", "")
    DB_POOL_SIZE = _int("DB_POOL_SIZE", 10)

    # --- Sessions ---------------------------------------------------------
    PERMANENT_SESSION_LIFETIME = timedelta(minutes=_int("SESSION_TIMEOUT_MINUTES", 720))
    SESSION_COOKIE_HTTPONLY = _bool("SESSION_COOKIE_HTTPONLY", True)
    SESSION_COOKIE_SECURE = _bool("SESSION_COOKIE_SECURE", False)
    SESSION_COOKIE_SAMESITE = os.environ.get("SESSION_COOKIE_SAMESITE", "Lax")

    # --- Security ---------------------------------------------------------
    RATE_LIMIT_REGISTER = os.environ.get("RATE_LIMIT_REGISTER", "10 per minute")
    RATE_LIMIT_LOGIN = os.environ.get("RATE_LIMIT_LOGIN", "20 per minute")
    RATE_LIMIT_SCORE = os.environ.get("RATE_LIMIT_SCORE", "60 per minute")
    MIN_SESSION_SECONDS = _int("MIN_SESSION_SECONDS", 5)

    # --- Gameplay tuning --------------------------------------------------
    LEVELS = [
        (1, "Beginner", 0),
        (2, "Rookie", 100),
        (3, "Skilled", 300),
        (4, "Pro", 600),
        (5, "Expert", 1000),
        (6, "Master", 1500),
    ]
    XP_PER_LEVEL_ABOVE_6 = 500

    @classmethod
    def level_for_xp(cls, xp: int) -> dict:
        """Resolve a player's level + progress from a total XP value."""
        xp = max(0, int(xp or 0))
        level, name, threshold = cls.LEVELS[0]
        for candidate_level, candidate_name, candidate_threshold in cls.LEVELS:
            if xp >= candidate_threshold:
                level, name, threshold = candidate_level, candidate_name, candidate_threshold
        # extrapolate beyond the curated table
        while xp >= threshold + cls.XP_PER_LEVEL_ABOVE_6:
            threshold += cls.XP_PER_LEVEL_ABOVE_6
            level += 1
            name = f"Level {level}"
        next_threshold = threshold + cls.XP_PER_LEVEL_ABOVE_6
        span = next_threshold - threshold
        progress = 0 if span <= 0 else min(100, int(round((xp - threshold) * 100 / span)))
        return {
            "level": level,
            "rank": name,
            "current": xp - threshold,
            "needed": span,
            "progress": progress,
            "next_threshold": next_threshold,
        }
