/* ==========================================================================
   GAMEVERSE · NEON SNAKE
   Canvas arcade: grid movement, growth, wall/self collision, ramping speed.
   ========================================================================== */
(function () {
  "use strict";
  const GV = window.GV;
  GV.games = GV.games || {};

  const COLS = 24, ROWS = 24, CELL = 20;
  const W = COLS * CELL, H = ROWS * CELL;
  const BASE_TICK = 150, MIN_TICK = 70;

  let canvas, ctx, shell;
  let snake, dir, nextDir, food, score, alive, tickMs, loopId, grow, frame;

  function reset() {
    snake = [{ x: 8, y: 12 }, { x: 7, y: 12 }, { x: 6, y: 12 }];
    dir = { x: 1, y: 0 };
    nextDir = { x: 1, y: 0 };
    score = 0;
    grow = 0;
    alive = true;
    tickMs = BASE_TICK;
    frame = 0;
    placeFood();
    if (shell) { shell.setScore(0); shell.setExtra("Speed", "1x"); }
  }

  function placeFood() {
    let ok = false;
    while (!ok) {
      food = { x: Math.floor(Math.random() * COLS), y: Math.floor(Math.random() * ROWS) };
      ok = !snake.some((s) => s.x === food.x && s.y === food.y);
    }
  }

  function draw() {
    frame++;
    ctx.fillStyle = "#05070E";
    ctx.fillRect(0, 0, W, H);

    // grid
    ctx.strokeStyle = "rgba(255,255,255,.045)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= COLS; x++) { ctx.beginPath(); ctx.moveTo(x * CELL, 0); ctx.lineTo(x * CELL, H); ctx.stroke(); }
    for (let y = 0; y <= ROWS; y++) { ctx.beginPath(); ctx.moveTo(0, y * CELL); ctx.lineTo(W, y * CELL); ctx.stroke(); }

    // food (pulsing)
    const pulse = 1 + Math.sin(frame / 8) * 0.14;
    const fx = food.x * CELL + CELL / 2, fy = food.y * CELL + CELL / 2;
    ctx.save();
    ctx.shadowColor = "#EC4899"; ctx.shadowBlur = 18;
    ctx.fillStyle = "#EC4899";
    ctx.beginPath(); ctx.arc(fx, fy, (CELL / 2 - 3) * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // snake
    snake.forEach((seg, i) => {
      const t = 1 - i / Math.max(6, snake.length);
      ctx.save();
      ctx.shadowColor = i === 0 ? "#00D9FF" : "#8B5CF6";
      ctx.shadowBlur = i === 0 ? 16 : 8;
      ctx.fillStyle = i === 0 ? "#00D9FF" : `rgba(139,92,246,${0.45 + t * 0.55})`;
      const pad = i === 0 ? 1 : 2;
      roundRect(ctx, seg.x * CELL + pad, seg.y * CELL + pad, CELL - pad * 2, CELL - pad * 2, 6);
      ctx.fill();
      ctx.restore();
    });

    // eyes on the head
    const head = snake[0];
    ctx.fillStyle = "#04121a";
    const cx = head.x * CELL + CELL / 2, cy = head.y * CELL + CELL / 2;
    const off = 4;
    const ex = dir.x * 3, ey = dir.y * 3;
    ctx.beginPath(); ctx.arc(cx - off * Math.abs(dir.y || 1) + ex, cy - off * Math.abs(dir.x || 1) + ey, 2.2, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + off * Math.abs(dir.y || 1) + ex, cy + off * Math.abs(dir.x || 1) + ey, 2.2, 0, 7); ctx.fill();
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

  function step() {
    if (!alive) return;
    dir = nextDir;
    const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };

    // wrap? no - walls are lethal (classic rules)
    if (head.x < 0 || head.y < 0 || head.x >= COLS || head.y >= ROWS) return die();
    if (snake.some((s, i) => i < snake.length - 1 && s.x === head.x && s.y === head.y)) return die();

    snake.unshift(head);

    if (head.x === food.x && head.y === food.y) {
      score += 10;
      grow += 2;
      shell.setScore(score);
      GV.audio.play("eat");
      placeFood();
      // ramp difficulty
      tickMs = Math.max(MIN_TICK, BASE_TICK - Math.floor(score / 50) * 8);
      shell.setExtra("Speed", (BASE_TICK / tickMs).toFixed(1) + "x");
    }
    if (grow > 0) grow--; else snake.pop();
    draw();
  }

  function die() {
    alive = false;
    stop();
    GV.audio.play("crash");
    draw();
    shell.finish(score, "complete");
  }

  function loop() { step(); loopId = setTimeout(loop, tickMs); }
  function stop() { if (loopId) { clearTimeout(loopId); loopId = null; } }

  function onKey(e) {
    const k = (e.key || "").toLowerCase();
    const map = {
      arrowup: { x: 0, y: -1 }, w: { x: 0, y: -1 },
      arrowdown: { x: 0, y: 1 }, s: { x: 0, y: 1 },
      arrowleft: { x: -1, y: 0 }, a: { x: -1, y: 0 },
      arrowright: { x: 1, y: 0 }, d: { x: 1, y: 0 },
    };
    const nd = map[k];
    if (!nd) return;
    if (k.startsWith("arrow") || "wasd".includes(k)) e.preventDefault();
    // no 180° reversals
    if (nd.x === -dir.x && nd.y === -dir.y) return;
    nextDir = nd;
  }

  // touch swipe
  let touchStart = null;
  function onTouchStart(e) { touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }
  function onTouchEnd(e) {
    if (!touchStart) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStart.x, dy = t.clientY - touchStart.y;
    if (Math.abs(dx) < 24 && Math.abs(dy) < 24) return;
    const nd = Math.abs(dx) > Math.abs(dy)
      ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) };
    if (!(nd.x === -dir.x && nd.y === -dir.y)) nextDir = nd;
    touchStart = null;
  }

  GV.games.snake = {
    mount(container) {
      container.innerHTML = "";
      canvas = document.createElement("canvas");
      canvas.className = "game-canvas";
      canvas.width = W; canvas.height = H;
      canvas.setAttribute("aria-label", "Neon Snake play field");
      container.appendChild(canvas);
      ctx = canvas.getContext("2d");
      window.addEventListener("keydown", onKey);
      canvas.addEventListener("touchstart", onTouchStart, { passive: true });
      canvas.addEventListener("touchend", onTouchEnd, { passive: true });
      reset();
      draw();
    },
    init(s) { shell = s; reset(); draw(); },
    start() { reset(); draw(); stop(); loop(); },
    pause() { stop(); },
    resume() { if (alive) { stop(); loop(); } },
    restart() { stop(); reset(); draw(); },
    stop() { stop(); },
    getScore() { return score; },
    resize() { /* canvas scales via CSS */ },
    destroy() {
      stop();
      window.removeEventListener("keydown", onKey);
    },
  };
})();
