# 🎮 GAMEVERSE

**Your Ultimate Online Gaming Universe** — a full-stack arcade platform with six
playable HTML5 games, accounts, global leaderboards, achievements and daily
challenges.

Built with **Flask + MySQL + vanilla HTML5/CSS3/JS (ES6+, Canvas, Web Audio API)**.
No front-end framework, no build step, no audio files — everything is generated
at runtime.

---

## ✨ Features

| Area | What you get |
| --- | --- |
| **6 playable games** | Neon Snake, Tic Tac Toe (minimax AI, best-of-3), Memory Match (3 difficulties), Space Shooter, Rock Paper Scissors (adaptive CPU, best-of-10), Brick Breaker (multi-level) |
| **Accounts** | Register / login / logout, PBKDF2-SHA256 password hashing, server-side sessions with idle timeout |
| **Leaderboards** | All-time, weekly, per-game and fuzzy player search — ranked from **verified** scores only |
| **Profiles** | Career stats, per-game breakdowns, recent runs, level/XP bar, avatar & title |
| **11 achievements** | Bronze → Legendary tiers, granted by server-side evaluation with XP rewards |
| **5 daily challenges** | Progress tracked automatically as you play, XP awarded on completion |
| **Sound** | Full Web Audio synth: SFX + generative background music, per-channel volume, no audio files |
| **Anti-cheat** | Session handshake, minimum play time, per-game score ceiling, one-shot session tokens, immutable score rows |
| **Security** | CSRF tokens on every mutation, parameterized SQL everywhere, rate limiting, security headers, no plain-text secrets |
| **Responsive** | Dark-neon UI that works on desktop, tablet and mobile (touch controls + on-screen D-pad) |

---

## 🚀 Quick Start

### 1. Prerequisites

* **Python 3.11+** (tested on 3.15)
* **MySQL 8.0+** running locally (or a remote server)
* A modern browser

### 2. Install dependencies

```bash
cd GameVerse
python -m pip install -r requirements.txt
```

### 3. Configure the environment

```bash
copy .env.example .env        # Windows
# cp .env.example .env        # macOS / Linux
```

Edit `.env` and set at minimum:

```ini
SECRET_KEY=<long random string>
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=gameverse_db
DB_USER=root
DB_PASSWORD=<your mysql password>
```

> ⚠️ **Never commit `.env`.** It is already listed in `.gitignore`.
> Generate a strong key with `python -c "import secrets; print(secrets.token_hex(32))"`.

### 4. Create and seed the database

```bash
mysql -u root -p --default-character-set=utf8mb4 < database.sql
```

This creates `gameverse_db` with 10 tables, 3 views, 4 stored procedures,
4 triggers, plus seed rows for games, achievements and daily challenges.

### 5. (Optional) load demo players

```bash
python tools/seed_demo.py            # adds 12 demo players + 195 score rows
python tools/seed_demo.py --wipe     # remove them again
```

Demo login: `<any address listed by the script>` / `arcade123`

### 6. Run

```bash
python app.py
```

Open **http://localhost:5000** 🎉

---

## 🧪 Tests

```bash
python -m pytest -q
```

**37 tests** covering registration/login/logout, password hashing, CSRF
enforcement, the score-session anti-cheat (too-early, over-ceiling, replayed
and cross-game submissions), score immutability, leaderboard ordering,
profile/statistics, achievements, challenges and settings round-trips.

The suite runs against the real MySQL database from `.env` and cleans up the
users it creates.

---

## 🗄️ Database

```
users                player accounts + rollup counters (XP, points, games, wins)
player_settings      per-user audio/theme/motion preferences
games                the 6-game catalogue with score ceilings
scores               append-only verified score log (UPDATE/DELETE blocked)
game_statistics      per-user × per-game rollups
achievements         11 achievement definitions
user_achievements    unlocked achievements
daily_challenges     5 rotating challenge definitions
user_challenges      per-user daily challenge progress
game_sessions        anti-cheat session tokens (start → score, single use)

v_leaderboard_overall / v_leaderboard_weekly / v_game_leaderboards   views
sp_record_score / sp_get_leaderboard / sp_seed_score / ...          procedures
trg_scores_after_insert / trg_user_achievements_after_insert / ...  triggers
```

**Integrity design**

* `scores` is an audit log — `BEFORE UPDATE` / `BEFORE DELETE` triggers reject
  any change (a guarded session variable lets `sp_seed_score` backdate demo data).
* `sp_record_score` is the only write path used by the API: it records the score,
  updates rollups and XP, and fires achievement/challenge evaluation atomically.
* Achievement XP is granted by a trigger on `user_achievements`, so rewards can
  never be applied twice.

**Reset everything:** `mysql -u root -p < database.sql`

---

## 🔌 API Reference

All endpoints are JSON under `/api`. Mutating calls need the CSRF token from
`GET /api/csrf` sent as `X-CSRF-Token` (the JS client does this automatically).

### Pages

| Route | Page |
| --- | --- |
| `/` | Home |
| `/games` | Game library |
| `/game/<slug>` | Play a game (`snake`, `tictactoe`, `memory`, `shooter`, `rps`, `brickbreaker`) |
| `/leaderboard` | Global rankings |
| `/profile` | Your career (auth required) |
| `/settings` | Preferences (auth required) |
| `/login` · `/register` | Auth forms |
| `/healthz` | Health probe |

### JSON API

| Method | Endpoint | Notes |
| --- | --- | --- |
| `POST` | `/api/register` | username, email, password, confirm_password → **201** |
| `POST` | `/api/login` | email, password |
| `POST` | `/api/logout` | |
| `GET` | `/api/me` | current user + level (or `user: null`) |
| `GET` | `/api/csrf` | mint CSRF token |
| `GET` | `/api/user/stats` | per-game statistics |
| `GET` | `/api/games` · `/api/games/<id>` | catalogue / single game + top 5 |
| `POST` | `/api/games/<id>/start` | **mints anti-cheat session token** |
| `POST` | `/api/games/<id>/score` | `{token, score, result}` — server-validated |
| `GET` | `/api/games/<id>/best` | personal best |
| `GET` | `/api/leaderboard` | all-time top (`?limit=&q=`) |
| `GET` | `/api/leaderboard/weekly` | last 7 days |
| `GET` | `/api/leaderboard/<game_id>` | per-game |
| `GET` | `/api/leaderboard/search?q=` | player search (≥2 chars) |
| `GET` | `/api/leaderboard/stats` | arcade-wide counters |
| `GET` | `/api/profile` · `/api/profile/statistics` | career data |
| `GET` | `/api/achievements` · `/api/achievements/public` | catalogue (auth / guest) |
| `GET` | `/api/profile/achievements` | unlocked + just-unlocked |
| `GET` | `/api/challenges` · `POST /api/challenges/<id>/complete` | daily challenges |
| `GET` `PUT` | `/api/settings` | audio / theme / motion prefs |
| `PUT` | `/api/profile` | username, avatar |
| `PUT` | `/api/password` | change password |

**Status codes:** `200` ok · `201` created · `400` validation · `401` not logged in
· `403` CSRF · `404` not found · `409` duplicate/already-used · `422` rejected by
score validation · `429` rate limited.

---

## 🛡️ Score Anti-Cheat

The browser is never trusted:

1. `POST /games/<id>/start` mints a **single-use session token** bound to the
   user, the game and a server timestamp.
2. `POST /games/<id>/score` rejects the submission when:
   * the token is missing, unknown, already used, or belongs to another game/user → `404/409`
   * elapsed play time < `MIN_SESSION_SECONDS` → `422`
   * the score exceeds the game's `max_score` ceiling → `422`
   * the score is negative or not an integer → `400`
3. Accepted scores are written through `sp_record_score`, which also updates
   rollups, XP, achievements and challenge progress in one transaction.
4. Score rows are **immutable** — database triggers block `UPDATE`/`DELETE`.

---

## 🔐 Security Checklist

* [x] Passwords: PBKDF2-SHA256, per-user salt, never stored or logged in plain text
* [x] All SQL parameterized (no string interpolation into queries)
* [x] CSRF token on every mutating `/api/*` call (constant-time comparison)
* [x] Sessions: `HttpOnly`, `SameSite=Lax`, configurable `Secure`, idle timeout
* [x] Rate limiting on register / login / score endpoints (Flask-Limiter)
* [x] Security headers + CSP, `X-Content-Type-Options`, `X-Frame-Options`
* [x] Server-side input validation on every endpoint with proper HTTP codes
* [x] Secrets only in `.env` (git-ignored), never hardcoded
* [x] Login errors never reveal whether an email exists

---

## 🎯 Project Structure

```
GameVerse/
├── app.py                  Flask factory, page routes, security middleware
├── config.py               env-driven configuration + level calculator
├── database.sql            schema, seeds, views, procedures, triggers
├── requirements.txt
├── .env / .env.example     secrets (never commit .env)
├── backend/
│   ├── database.py         pooled parameterized query helpers
│   ├── auth.py             register / login / logout / me / csrf
│   ├── games.py            catalogue + score-session validation
│   ├── gamification.py     XP, achievements, challenge progress
│   ├── leaderboard.py      global / weekly / per-game / search
│   ├── profile.py          career data + statistics
│   ├── achievements.py     achievement catalogue
│   ├── challenges.py       daily challenges
│   └── settings.py         preferences, profile, password
├── templates/              Jinja2 pages (base, home, games, game, …)
├── static/
│   ├── css/                style, games, dashboard, responsive
│   ├── js/                 api, audio, main, play shell, per-page modules
│   ├── games/              the 6 Canvas game modules
│   └── images/             generated SVG thumbnails + favicon
├── tools/
│   ├── gen_thumbnails.py   regenerates the SVG artwork
│   └── seed_demo.py        demo players + score history
└── tests/                  pytest suite (37 tests)
```

### Adding a new game

1. Create `static/games/<slug>.js` registering `GV.games.<slug>` with
   `mount / init / start / pause / resume / restart / stop / getScore / resize / destroy`.
2. Use `GV.shell` for the HUD, timer, overlays, session handshake and touch pad.
3. Add the script tag to `templates/game.html`.
4. Insert a row into `games` (with `max_score` ceiling) in `database.sql`.

---

## 🚢 Deployment

See **[DEPLOYMENT.md](DEPLOYMENT.md)** for production setup with Gunicorn,
Nginx, HTTPS and MySQL hardening.

---

## 📜 License

MIT — built for learning and fun. Play fair: every score on the board is
validated server-side. 🕹️
