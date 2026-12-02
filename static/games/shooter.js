/* ==========================================================================
   GAMEVERSE · SPACE SHOOTER
   Canvas: ship movement, enemy waves, projectiles, lives, ramping difficulty.
   ========================================================================== */
(function () {
  "use strict";
  const GV = window.GV;
  GV.games = GV.games || {};

  const W = 640, H = 420;
  let canvas, ctx, shell;
  let ship, bullets, enemies, enemyBullets, stars, particles;
  let score, lives, running, spawnTimer, wave, raf, fireCooldown, invuln;
  const keys = {};

  function reset() {
    ship = { x: W / 2, y: H - 54, w: 34, h: 30, speed: 5.4, cool: 0 };
    bullets = []; enemies = []; enemyBullets = []; particles = [];
    score = 0; lives = 3; wave = 1; spawnTimer = 0; fireCooldown = 0; invuln = 0;
    running = false;
    stars = Array.from({ length: 70 }, () => ({
      x: Math.random() * W, y: Math.random() * H,
      v: Math.random() * 1.6 + 0.3, r: Math.random() * 1.6 + 0.4,
    }));
    // one extra slot: caption carries the wave, value carries the lives
    if (shell) { shell.setScore(0); hud(); }
  }

  function hud() {
    if (!shell) return;
    shell.setExtra("Wave " + wave, "♥".repeat(Math.max(0, lives)) || "—");
  }

  function drawStars() {
    stars.forEach((s) => {
      s.y += s.v;
      if (s.y > H) { s.y = -2; s.x = Math.random() * W; }
      ctx.fillStyle = "rgba(255,255,255," + (0.25 + s.r / 3) + ")";
      ctx.fillRect(s.x, s.y, s.r, s.r);
    });
  }

  function spawnEnemy() {
    const type = Math.random() < Math.min(0.45, 0.12 + wave * 0.05) ? 1 : 0;
    enemies.push({
      x: 30 + Math.random() * (W - 60), y: -30,
      w: type ? 40 : 30, h: type ? 26 : 22,
      v: (type ? 1.1 : 1.7) + wave * 0.16 + Math.random() * 0.5,
      hp: type ? 2 : 1, type,
      dir: Math.random() < 0.5 ? -1 : 1,
      shootIn: 60 + Math.random() * 140,
    });
  }

  function burst(x, y, color, n) {
    for (let i = 0; i < (n || 14); i++) {
      const a = Math.random() * Math.PI * 2, sp = Math.random() * 4 + 1;
      particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 26, color });
    }
  }

  function step() {
    // starfield
    stars.forEach((s) => { s.y += s.v; if (s.y > H) { s.y = -2; s.x = Math.random() * W; } });

    // ship movement
    if (keys.ArrowLeft || keys.a) ship.x -= ship.speed;
    if (keys.ArrowRight || keys.d) ship.x += ship.speed;
    if (keys.ArrowUp || keys.w) ship.y -= ship.speed;
    if (keys.ArrowDown || keys.s) ship.y += ship.speed;
    ship.x = Math.max(20, Math.min(W - 20, ship.x));
    ship.y = Math.max(H * 0.45, Math.min(H - 26, ship.y));

    // firing
    fireCooldown--;
    if ((keys[" "] || keys.Space) && fireCooldown <= 0) {
      bullets.push({ x: ship.x, y: ship.y - 20, v: -9.5 });
      fireCooldown = 11;
      GV.audio.play("shoot");
    }
    if (invuln > 0) invuln--;

    // bullets
    bullets = bullets.filter((b) => { b.y += b.v; return b.y > -20; });
    enemyBullets = enemyBullets.filter((b) => { b.y += b.v; b.x += (b.vx || 0); return b.y < H + 20; });

    // spawn
    spawnTimer--;
    if (spawnTimer <= 0) {
      spawnEnemy();
      if (wave >= 3 && Math.random() < 0.35) spawnEnemy();
      spawnTimer = Math.max(26, 80 - wave * 6);
    }

    // enemies
    enemies.forEach((e) => {
      e.y += e.v;
      e.x += e.dir * 0.7;
      if (e.x < 16 || e.x > W - 16) e.dir *= -1;
      e.shootIn--;
      if (e.shootIn <= 0 && e.y > 10 && e.y < H * 0.7) {
        enemyBullets.push({ x: e.x, y: e.y + 14, v: 3.4 + wave * 0.15, vx: (ship.x - e.x) * 0.006 });
        e.shootIn = 90 + Math.random() * 130;
      }
    });
    enemies = enemies.filter((e) => {
      if (e.y > H + 30) { damage(); return false; }
      return true;
    });

    // collisions: player bullets vs enemies
    bullets.forEach((b) => {
      enemies.forEach((e) => {
        if (b.hit || e.dead) return;
        if (Math.abs(b.x - e.x) < e.w / 2 + 4 && Math.abs(b.y - e.y) < e.h / 2 + 6) {
          b.hit = true; e.hp--;
          if (e.hp <= 0) {
            e.dead = true;
            const pts = e.type ? 60 : 25;
            score += pts;
            if (shell) shell.setScore(score);
            burst(e.x, e.y, e.type ? "#EC4899" : "#00D9FF", e.type ? 22 : 14);
            GV.audio.play("explode");
            if (score > 0 && score % 500 < pts) { wave++; hud(); }
          } else {
            burst(b.x, b.y, "#FBBF24", 6);
            GV.audio.play("hit");
          }
        }
      });
    });
    bullets = bullets.filter((b) => !b.hit);
    enemies = enemies.filter((e) => !e.dead);

    // enemy bullets / ramming vs player
    if (invuln <= 0) {
      for (const b of enemyBullets) {
        if (Math.abs(b.x - ship.x) < 16 && Math.abs(b.y - ship.y) < 16) { b.dead = true; damage(); break; }
      }
      enemyBullets = enemyBullets.filter((b) => !b.dead);
      for (const e of enemies) {
        if (Math.abs(e.x - ship.x) < e.w / 2 + 14 && Math.abs(e.y - ship.y) < e.h / 2 + 14) {
          e.dead = true; damage(); break;
        }
      }
      enemies = enemies.filter((e) => !e.dead);
    }

    // particles
    particles.forEach((p) => { p.x += p.vx; p.y += p.vy; p.life--; });
    particles = particles.filter((p) => p.life > 0);
  }

  function damage() {
    if (invuln > 0) return;
    lives--;
    invuln = 90;
    burst(ship.x, ship.y, "#FBBF24", 26);
    GV.audio.play("crash");
    if (shell) hud();
    if (lives <= 0) {
      running = false;
      cancelAnimationFrame(raf);
      shell.finish(score, "loss");
    }
  }

  function draw() {
    ctx.fillStyle = "#05070E";
    ctx.fillRect(0, 0, W, H);
    drawStars();

    // particles
    particles.forEach((p) => {
      ctx.globalAlpha = Math.max(0, p.life / 26);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, 3, 3);
    });
    ctx.globalAlpha = 1;

    // ship
    if (invuln <= 0 || Math.floor(Date.now() / 90) % 2 === 0) {
      ctx.save();
      ctx.translate(ship.x, ship.y);
      ctx.shadowColor = "#00D9FF"; ctx.shadowBlur = 18;
      ctx.fillStyle = "#00D9FF";
      ctx.beginPath();
      ctx.moveTo(0, -18); ctx.lineTo(-17, 14); ctx.lineTo(0, 7); ctx.lineTo(17, 14);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#8B5CF6";
      ctx.fillRect(-5, 8, 10, 8 + Math.random() * 7);
      ctx.restore();
    }

    // player bullets
    ctx.save(); ctx.shadowColor = "#FBBF24"; ctx.shadowBlur = 12; ctx.fillStyle = "#FBBF24";
    bullets.forEach((b) => ctx.fillRect(b.x - 2, b.y - 9, 4, 14));
    ctx.restore();

    // enemy bullets
    ctx.save(); ctx.shadowColor = "#EC4899"; ctx.shadowBlur = 10; ctx.fillStyle = "#EC4899";
    enemyBullets.forEach((b) => { ctx.beginPath(); ctx.arc(b.x, b.y, 4, 0, 7); ctx.fill(); });
    ctx.restore();

    // enemies
    enemies.forEach((e) => {
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.shadowColor = e.type ? "#EC4899" : "#8B5CF6";
      ctx.shadowBlur = 14;
      ctx.fillStyle = e.type ? "#EC4899" : "#8B5CF6";
      if (e.type) {
        ctx.fillRect(-e.w / 2, -e.h / 2, e.w, e.h);
        ctx.fillStyle = "#05070E";
        ctx.fillRect(-6, -5, 12, 10);
      } else {
        ctx.beginPath();
        ctx.moveTo(0, e.h / 2); ctx.lineTo(-e.w / 2, -e.h / 2); ctx.lineTo(e.w / 2, -e.h / 2);
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    });
  }

  function frame() {
    if (!running) return;
    step();
    draw();
    raf = requestAnimationFrame(frame);
  }

  function onKeyDown(e) {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    keys[k] = true;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key)) e.preventDefault();
  }
  function onKeyUp(e) {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    keys[k] = false;
  }

  function drawIdle() {
    ctx.fillStyle = "#05070E"; ctx.fillRect(0, 0, W, H);
    drawStars();
    ctx.fillStyle = "rgba(255,255,255,.35)";
    ctx.font = "600 15px Orbitron, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("PRESS START", W / 2, H / 2);
    ctx.textAlign = "left";
  }

  GV.games.shooter = {
    mount(container) {
      container.innerHTML = "";
      canvas = document.createElement("canvas");
      canvas.className = "game-canvas";
      canvas.width = W; canvas.height = H;
      canvas.setAttribute("aria-label", "Space Shooter play field");
      container.appendChild(canvas);
      ctx = canvas.getContext("2d");
      window.addEventListener("keydown", onKeyDown);
      window.addEventListener("keyup", onKeyUp);
      reset();
      drawIdle();
    },
    init(s) { shell = s; s.setTimeLimit(0); reset(); drawIdle(); },
    start() {
      reset();
      running = true;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(frame);
    },
    pause() { running = false; cancelAnimationFrame(raf); },
    resume() { if (lives > 0) { running = true; raf = requestAnimationFrame(frame); } },
    restart() { cancelAnimationFrame(raf); reset(); drawIdle(); },
    stop() { running = false; cancelAnimationFrame(raf); },
    getScore() { return score; },
    resize() {},
    destroy() {
      running = false;
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    },
  };
})();
