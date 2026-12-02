"""Seed GameVerse with demo players and verified score history.

Usage:
    python tools/seed_demo.py            # add demo data
    python tools/seed_demo.py --wipe     # delete demo players first

Demo accounts all use the password: arcade123
"""
from __future__ import annotations

import random
import sys
from datetime import datetime, timedelta, UTC

sys.path.insert(0, __file__.rsplit("\\", 2)[0] if "\\" in __file__ else __file__.rsplit("/", 2)[0])

from werkzeug.security import generate_password_hash  # noqa: E402

from backend import database as db  # noqa: E402
from backend.gamification import evaluate_achievements  # noqa: E402

DEMO_PASSWORD = "arcade123"

PLAYERS = [
    ("NeonRonin", "ronin@gameverse.dev", "vortex"),
    ("PixelPhantom", "phantom@gameverse.dev", "pixel"),
    ("GlitchQueen", "glitch@gameverse.dev", "zenith"),
    ("TurboTurtle", "turtle@gameverse.dev", "echo"),
    ("VoidWalker", "void@gameverse.dev", "nova"),
    ("CosmicKai", "kai@gameverse.dev", "blaze"),
    ("BitCrusher", "crush@gameverse.dev", "pixel"),
    ("LunaArcade", "luna@gameverse.dev", "zenith"),
    ("SynthRider", "synth@gameverse.dev", "vortex"),
    ("QuantumQuill", "quill@gameverse.dev", "echo"),
    ("AstroNova", "astro@gameverse.dev", "nova"),
    ("RetroRaptor", "raptor@gameverse.dev", "blaze"),
]

# slug -> (typical score range, weight of sessions)
GAMES = {
    "snake":       ((120, 2600), 4),
    "tictactoe":   ((0, 300), 3),
    "memory":      ((350, 2400), 3),
    "shooter":     ((150, 4200), 3),
    "rps":         ((100, 800), 3),
    "brickbreaker": ((100, 3600), 3),
}


def wipe_demo() -> None:
    names = ", ".join(["%s"] * len(PLAYERS))
    emails = ", ".join(["%s"] * len(PLAYERS))
    db.execute(f"DELETE FROM users WHERE email IN ({emails})", tuple(p[1] for p in PLAYERS))
    print(f"Removed {db.query_one('SELECT COUNT(*) AS n FROM users')['n']} remaining user(s).")


def main() -> None:
    if "--wipe" in sys.argv:
        wipe_demo()

    games = db.query("SELECT id, slug FROM games WHERE is_active = 1")
    game_ids = {g["slug"]: int(g["id"]) for g in games}
    now = datetime.now(UTC).replace(tzinfo=None)

    created = 0
    for i, (name, email, avatar) in enumerate(PLAYERS):
        if db.query_one("SELECT id FROM users WHERE email = %s", (email,)):
            print(f"  skip  {name} (already exists)")
            continue
        uid = db.insert(
            "INSERT INTO users (username, email, password_hash, avatar, title, created_at)"
            " VALUES (%s, %s, %s, %s, %s, %s)",
            (name, email, generate_password_hash(DEMO_PASSWORD, method="pbkdf2:sha256",
                                                 salt_length=16), avatar, "Beginner", now),
        )
        db.execute("INSERT INTO player_settings (user_id) VALUES (%s)", (uid,))
        created += 1

        # 8-26 sessions spread over the last 21 days
        for _ in range(random.randint(8, 26)):
            slug = random.choice(list(GAMES.keys()))
            (lo, hi), _w = GAMES[slug]
            score = random.randint(lo, hi)
            # make a couple of players genuinely strong
            if i < 3 and random.random() < 0.35:
                score = int(hi * random.uniform(0.7, 1.0))
            age = timedelta(days=random.randint(0, 21),
                            seconds=random.randint(0, 86_000))
            when = now - age

            result = "complete"
            if slug in ("tictactoe", "rps"):
                result = random.choice(["win", "loss", "draw", "win"])
            elif random.random() < 0.45:
                result = "win"

            # run through the stored procedure so XP / achievements stay consistent
            db.callproc("sp_seed_score", (uid, game_ids[slug], score, result, when))

    # spread daily challenges across a few players so the tables are not empty
    for uid in [r["id"] for r in db.query("SELECT id FROM users LIMIT 8")]:
        db.execute(
            """
            INSERT INTO user_challenges (user_id, challenge_id, challenge_date, progress,
                                         target_value, completed, completed_at, xp_awarded)
            SELECT %s, dc.id, CURDATE(), dc.target_value, dc.target_value, 1, NOW(), dc.xp_reward
              FROM daily_challenges dc
             WHERE dc.is_active = 1
               AND NOT EXISTS (SELECT 1 FROM user_challenges uc
                                WHERE uc.user_id = %s AND uc.challenge_id = dc.id
                                  AND uc.challenge_date = CURDATE())
            """,
            (uid, uid),
        )
        db.execute(
            "UPDATE users SET challenges_done = ("
            "  SELECT COUNT(*) FROM user_challenges WHERE user_id = %s AND completed = 1"
            ") WHERE id = %s",
            (uid, uid),
        )

    # evaluate every achievement condition for every player
    from app import create_app  # imported late: needs the Flask app context
    app = create_app()
    with app.app_context():
        for row in db.query("SELECT id FROM users"):
            evaluate_achievements(int(row["id"]))

    totals = db.query_one(
        "SELECT (SELECT COUNT(*) FROM users) users,"
        "       (SELECT COUNT(*) FROM scores) scores,"
        "       (SELECT COALESCE(SUM(total_points),0) FROM users) points")
    print(f"Created {created} demo player(s).")
    print(f"Totals -> users={totals['users']} scores={totals['scores']} "
          f"points={totals['points']}")
    print(f"\nDemo login: any of the {len(PLAYERS)} addresses above / {DEMO_PASSWORD}")


if __name__ == "__main__":
    main()
