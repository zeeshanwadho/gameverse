/* ==========================================================================
   GAMEVERSE · BRICK BREAKER
   Canvas: paddle, ball physics, brick grid, multiple levels, lives, bonus.
   ========================================================================== */
(function () {
  "use strict";
  const GV = window.GV;
  GV.games = GV.games || {};

  const W = 640, H = 440;
  const COLS = 10, ROWS = 6;
  const PAD_W = 104, PAD_H = 14, BALL_R = 8;
  const BRICK_W = (W - 40) / COLS, BRICK_H = 22, TOP = 54, LEFT = 20;

  const PALETTES = [
    ["#EC4899", "#F472B6", "#FBBF24", "#00D9FF", "#8B5CF6", "#34D399"],
    ["#00D9FF", "#38BDF8", "#A78BFA", "#EC4899", "#F472B6", "#FBBF24"],
    ["#34D399", "#00D9FF", "#8B5CF6", "#FBBF24", "#F87171", "#EC4899"],
  ];

  let canvas, ctx, shell;
  let paddle, ball, bricks, score, lives, level, running, raf, launched;
  const keys = {};

  function buildLevel(lv) {
    bricks = [];
    const palette = PALETTES[(lv - 1) % PALETTES.length];
    const toughRows = Math.min(ROWS, 3 + Math.floor(lv / 2));
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        // higher levels punch holes in the grid for variety
        if (lv >= 3 && (r + c) % 7 === 0 && r > 1) continue;
        bricks.push({
          x: LEFT + c * BRICK_W, y: TOP + r * BRICK_H,
          w: BRICK_W - 4, h: BRICK_H - 4,
          hp: r < toughRows ? (r === 0 && lv > 1 ? 2 : 1) : 1,
          color: palette[r % palette.length],
          alive: true,
        });
      }
    }
  }

  function resetBall() {
    ball = { x: paddle.x + PAD_W / 2, y: paddle.y - BALL_R - 2, vx: 0, vy: 0, r: BALL_R, stuck: true };
    launched = false;
  }

  function reset(full) {
    paddle = { x: W / 2 - PAD_W / 2, y: H - 34, w: PAD_W, h: PAD_H };
    if (full) { score = 0; lives = 3; level = 1; }
    buildLevel(level);
    resetBall();
    if (shell) {
      shell.setScore(score);
      shell.setExtra("Lives", "●".repeat(Math.max(0, lives)) || "—");
    }
  }

  function launch() {
    if (!launched) {
      launched = true;
      const angle = (-Math.PI / 4) * (Math.random() < 0.5 ? 1 : 0.75) - Math.PI / 4;
      const speed = 5.4 + level * 0.35;
      ball.vx = Math.cos(angle) * speed * (Math.random() < 0.5 ? 1 : -1);
      ball.vy = -Math.abs(Math.sin(angle) * speed);
      GV.audio.play("powerup");
    }
  }

  function step() {
    // paddle
    const ps = 8.5;
    if (keys.ArrowLeft || keys.a) paddle.x -= ps;
    if (keys.ArrowRight || keys.d) paddle.x += ps;
    paddle.x = Math.max(0, Math.min(W - paddle.w, paddle.x));

    if (ball.stuck) {
      ball.x = paddle.x + paddle.w / 2;
      ball.y = paddle.y - BALL_R - 2;
      if (keys[" "] || keys.ArrowUp || keys.w) launch();
      return;
    }

    ball.x += ball.vx;
    ball.y += ball.vy;

    // walls
    if (ball.x - ball.r < 0) { ball.x = ball.r; ball.vx = Math.abs(ball.vx); GV.audio.play("hit"); }
    if (ball.x + ball.r > W) { ball.x = W - ball.r; ball.vx = -Math.abs(ball.vx); GV.audio.play("hit"); }
    if (ball.y - ball.r < 0) { ball.y = ball.r; ball.vy = Math.abs(ball.vy); GV.audio.play("hit"); }

    // paddle bounce with angle control
    if (ball.vy > 0 &&
        ball.y + ball.r >= paddle.y && ball.y - ball.r <= paddle.y + paddle.h &&
        ball.x >= paddle.x - 4 && ball.x <= paddle.x + paddle.w + 4) {
      const rel = (ball.x - (paddle.x + paddle.w / 2)) / (paddle.w / 2);
      const speed = Math.min(11, Math.hypot(ball.vx, ball.vy) * 1.02);
      const angle = rel * (Math.PI / 3);      // up to 60°
      ball.vx = Math.sin(angle) * speed;
      ball.vy = -Math.abs(Math.cos(angle) * speed);
      ball.y = paddle.y - ball.r - 1;
      GV.audio.play("hit");
    }

    // bricks
    for (const b of bricks) {
      if (!b.alive) continue;
      if (ball.x + ball.r > b.x && ball.x - ball.r < b.x + b.w &&
          ball.y + ball.r > b.y && ball.y - ball.r < b.y + b.h) {
        const overlapL = ball.x + ball.r - b.x;
        const overlapR = b.x + b.w - (ball.x - ball.r);
        const overlapT = ball.y + ball.r - b.y;
        const overlapB = b.y + b.h - (ball.y - ball.r);
        const min = Math.min(overlapL, overlapR, overlapT, overlapB);
        if (min === overlapL || min === overlapR) ball.vx *= -1; else ball.vy *= -1;

        b.hp--;
        if (b.hp <= 0) {
          b.alive = false;
          score += 10 * level;
          GV.audio.play("coin");
        } else {
          score += 5 * level;
          GV.audio.play("hit");
        }
        shell.setScore(score);
        break;
      }
    }

    // level cleared
    if (bricks.every((b) => !b.alive)) {
      level++;
      score += 200;
      shell.setScore(score);
      GV.audio.play("levelup");
      buildLevel(level);
      resetBall();
      running = false;
      setTimeout(() => { if (shell.phase === "playing") { running = true; loop(); } }, 1400);
      return;
    }

    // fell off the bottom
    if (ball.y - ball.r > H) {
      lives--;
      shell.setExtra("Lives", "●".repeat(Math.max(0, lives)) || "—");
      GV.audio.play("crash");
      if (lives <= 0) {
        running = false;
        cancelAnimationFrame(raf);
        shell.finish(score, "loss");
        return;
      }
      resetBall();
    }
  }

  function draw() {
    ctx.fillStyle = "#05070E";
    ctx.fillRect(0, 0, W, H);

    // subtle grid
    ctx.strokeStyle = "rgba(255,255,255,.035)";
    for (let x = 0; x < W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }

    // bricks
    bricks.forEach((b) => {
      if (!b.alive) return;
      ctx.save();
      ctx.shadowColor = b.color; ctx.shadowBlur = 10;
      ctx.fillStyle = b.color;
      roundRect(ctx, b.x, b.y, b.w, b.h, 5);
      ctx.fill();
      if (b.hp > 1) {
        ctx.strokeStyle = "rgba(255,255,255,.8)"; ctx.lineWidth = 2;
        roundRect(ctx, b.x + 2, b.y + 2, b.w - 4, b.h - 4, 4); ctx.stroke();
      }
      ctx.restore();
    });

    // paddle
    ctx.save();
    ctx.shadowColor = "#00D9FF"; ctx.shadowBlur = 18;
    const grad = ctx.createLinearGradient(paddle.x, 0, paddle.x + paddle.w, 0);
    grad.addColorStop(0, "#00D9FF"); grad.addColorStop(1, "#8B5CF6");
    ctx.fillStyle = grad;
    roundRect(ctx, paddle.x, paddle.y, paddle.w, paddle.h, 7);
    ctx.fill();
    ctx.restore();

    // ball
    ctx.save();
    ctx.shadowColor = "#FBBF24"; ctx.shadowBlur = 18;
    ctx.fillStyle = "#FBBF24";
    ctx.beginPath(); ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    if (!launched) {
      ctx.fillStyle = "rgba(255,255,255,.6)";
      ctx.font = "600 14px Orbitron, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("PRESS SPACE TO LAUNCH", W / 2, H / 2 + 60);
      ctx.textAlign = "left";
    }

    // level banner
    ctx.fillStyle = "rgba(255,255,255,.45)";
    ctx.font = "700 13px Orbitron, sans-serif";
    ctx.fillText("LEVEL " + level, 16, 30);
    ctx.textAlign = "right";
    ctx.fillText("SCORE " + score, W - 16, 30);
    ctx.textAlign = "left";
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function frame() {
    if (!running) return;
    step();
    draw();
    raf = requestAnimationFrame(frame);
  }
  function loop() { cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); }

  function onKey(e, down) {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    keys[k] = down;
    if (down && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key)) e.preventDefault();
    if (down && (e.key === " " || e.key === "ArrowUp")) launch();
  }
  const kd = (e) => onKey(e, true);
  const ku = (e) => onKey(e, false);

  function pointerMove(e) {
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const scale = W / rect.width;
    paddle.x = Math.max(0, Math.min(W - paddle.w, (clientX - rect.left) * scale - paddle.w / 2));
  }

  GV.games.brickbreaker = {
    mount(container) {
      container.innerHTML = "";
      canvas = document.createElement("canvas");
      canvas.className = "game-canvas";
      canvas.width = W; canvas.height = H;
      canvas.setAttribute("aria-label", "Brick Breaker play field");
      container.appendChild(canvas);
      ctx = canvas.getContext("2d");
      window.addEventListener("keydown", kd);
      window.addEventListener("keyup", ku);
      canvas.addEventListener("mousemove", pointerMove);
      canvas.addEventListener("touchmove", pointerMove, { passive: true });
      canvas.addEventListener("click", launch);
      reset(true);
      draw();
    },
    init(s) { shell = s; s.setTimeLimit(0); reset(true); draw(); },
    start() { reset(true); running = true; loop(); },
    pause() { running = false; cancelAnimationFrame(raf); },
    resume() { running = true; loop(); },
    restart() { cancelAnimationFrame(raf); reset(true); draw(); },
    stop() { running = false; cancelAnimationFrame(raf); },
    getScore() { return score; },
    resize() {},
    destroy() {
      running = false;
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
    },
  };
})();
