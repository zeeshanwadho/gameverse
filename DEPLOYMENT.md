# 🚢 Deploying GameVerse

This guide takes you from a clean Linux server to a production GameVerse
instance behind Nginx with HTTPS.

---

## 1. Server requirements

* Ubuntu 22.04 LTS / Debian 12 (or any modern Linux)
* Python 3.11+
* MySQL 8.0+
* Nginx (or Caddy)
* 1 CPU / 1 GB RAM is plenty for a small community

```bash
sudo apt update && sudo apt install -y python3 python3-venv python3-pip \
    mysql-server nginx certbot python3-certbot-nginx
```

---

## 2. Database

```bash
sudo mysql
```

```sql
CREATE DATABASE gameverse_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'gameverse'@'localhost' IDENTIFIED BY 'use-a-strong-password-here';
GRANT SELECT, INSERT, UPDATE, DELETE, EXECUTE, TRIGGER, CREATE VIEW
      ON gameverse_db.* TO 'gameverse'@'localhost';
FLUSH PRIVILEGES;
EXIT;
```

Load the schema:

```bash
mysql -u gameverse -p --default-character-set=utf8mb4 gameverse_db < database.sql
```

> The app only needs `SELECT/INSERT/UPDATE/DELETE/EXECUTE/TRIGGER` on its own
> database — it never needs full `root` access.

---

## 3. Application

```bash
sudo useradd -r -m -d /var/www/gameverse gameverse
sudo -u gameverse git clone <your-repo-url> /var/www/gameverse
cd /var/www/gameverse
sudo -u gameverse python3 -m venv .venv
sudo -u gameverse .venv/bin/pip install -r requirements.txt
```

Create `.env` (owned by the app user only):

```bash
sudo -u gameverse cp .env.example .env
sudo nano /var/www/gameverse/.env
```

```ini
FLASK_ENV=production
SECRET_KEY=<python -c "import secrets; print(secrets.token_hex(32))">

DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=gameverse_db
DB_USER=gameverse
DB_PASSWORD=<the password you chose above>
DB_POOL_SIZE=10

SESSION_COOKIE_SECURE=true
SESSION_COOKIE_HTTPONLY=true
SESSION_COOKIE_SAMESITE=Lax
SESSION_TIMEOUT_MINUTES=720

MIN_SESSION_SECONDS=5
```

```bash
sudo chown gameverse:gameverse /var/www/gameverse/.env
sudo chmod 600 /var/www/gameverse/.env      # root + owner only
```

> `.env` is in `.gitignore` — secrets never enter source control.

---

## 4. Run with Gunicorn

```bash
sudo -u gameverse /var/www/gameverse/.venv/bin/pip install gunicorn
```

Create `/etc/systemd/system/gameverse.service`:

```ini
[Unit]
Description=Gunicorn - GameVerse
After=network.target mysqld.service

[Service]
User=gameverse
Group=gameverse
WorkingDirectory=/var/www/gameverse
ExecStart=/var/www/gameverse/.venv/bin/gunicorn \
          --workers 3 --threads 4 --timeout 60 \
          --bind 127.0.0.1:8000 app:create_app()
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now gameverse
sudo systemctl status gameverse
```

> `create_app()` returns the application factory Gunicorn expects.
> For a quick single-process run without systemd: `python app.py`.

---

## 5. Nginx + HTTPS

`/etc/nginx/sites-available/gameverse`:

```nginx
server {
    listen 80;
    server_name example.com;

    client_max_body_size 2m;

    location /static/ {
        alias /var/www/gameverse/static/;
        expires 7d;
        add_header Cache-Control "public, immutable";
    }

    location / {
        proxy_pass         http://127.0.0.1:8000;
        proxy_set_header   Host $host;
        proxy_set_header   X-Real-IP $remote_addr;
        proxy_set_header   X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header   X-Forwarded-Proto $scheme;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/gameverse /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d example.com        # free Let's Encrypt certificate
```

With HTTPS live, set `SESSION_COOKIE_SECURE=true` (already in the example
`.env` above) and restart Gunicorn.

---

## 6. Optional: demo data

```bash
sudo -u gameverse .venv/bin/python tools/seed_demo.py
```

Skip this on a real production instance — it creates 12 demo accounts
(password `arcade123`).

---

## 7. Health check & verification

```bash
curl -fsS http://127.0.0.1:8000/healthz     # -> {"ok":true,"database":true}
curl -fsS https://example.com/api/games      # game catalogue JSON
```

Then verify in a browser:

1. Home, Library, Leaderboard, Login, Register all render.
2. Register → Profile loads with Level 1.
3. Play any game → **Save Score** → toast confirms + XP awarded.
4. Leaderboard shows your entry highlighted.

---

## 8. Running the test suite

```bash
cd /var/www/gameverse
.venv/bin/python -m pytest -q
```

Tests use the database from `.env` and clean up after themselves.

---

## 9. Operations cheatsheet

| Task | Command |
| --- | --- |
| View logs | `journalctl -u gameverse -f` |
| Restart app | `sudo systemctl restart gameverse` |
| Reload after update | `cd /var/www/gameverse && sudo -u gameverse git pull && sudo -u gameverse .venv/bin/pip install -r requirements.txt && sudo systemctl restart gameverse` |
| Reset database | `sudo -u gameverse mysql -u gameverse -p gameverse_db < database.sql` |
| Backup database | `mysqldump -u gameverse -p gameverse_db \| gzip > backup-$(date +%F).sql.gz` |
| Rotate `SECRET_KEY` | sessions invalidate — users simply log in again |

---

## 10. Production hardening checklist

* [ ] Dedicated MySQL user (never `root`) with least privilege
* [ ] `.env` is `600`, owned by the app user, not in git
* [ ] `SECRET_KEY` is a 64-char random hex value
* [ ] `SESSION_COOKIE_SECURE=true` behind HTTPS
* [ ] Firewall: only 80/443 open (`ufw allow 'Nginx Full'`)
* [ ] Automatic security updates enabled (`unattended-upgrades`)
* [ ] Nightly `mysqldump` backups off-box
* [ ] `FLASK_ENV=production` (debug off)
* [ ] Rate limits tuned for your audience in `.env`
* [ ] `certbot renew` cron installed (it is, by default)
