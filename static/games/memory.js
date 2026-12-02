/* ==========================================================================
   GAMEVERSE · MEMORY MATCH
   Three difficulty levels, flip animation, move counter, countdown timer and
   a score derived from speed + efficiency.
   ========================================================================== */
(function () {
  "use strict";
  const GV = window.GV;
  GV.games = GV.games || {};

  const LEVELS = {
    Easy:   { cols: 4, rows: 3, seconds: 60,  base: 1200 },
    Medium: { cols: 4, rows: 4, seconds: 90,  base: 2200 },
    Hard:   { cols: 6, rows: 4, seconds: 120, base: 3400 },
  };
  const SYMBOLS = ["🚀","🐍","🧠","🎮","💎","⚡","🔥","🌙","🌈","🐙","🎲","🏆","🎯","🧱","⭐","🛸","🕹️","🔮"];

  let root, shell, level = "Medium";
  let deck = [], first = null, lock = false, moves = 0, matched = 0, running = false;
  let remaining = 0, tickId = null;

  const $ = (s, r) => (r || root).querySelector(s);

  function build(container) {
    container.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:1rem;align-items:center;padding:.6rem 0;width:100%">
        <div class="ttt-modes" id="memLevels">
          <button class="filter-btn" data-level="Easy">Easy · 12</button>
          <button class="filter-btn active" data-level="Medium">Medium · 16</button>
          <button class="filter-btn" data-level="Hard">Hard · 24</button>
        </div>
        <div class="memory-grid" id="memGrid"></div>
        <div class="muted" style="font-size:.9rem;display:flex;gap:1rem;align-items:center;flex-wrap:wrap;justify-content:center">
          <span id="memClock" style="color:var(--neon);font-weight:700">0:00</span>
          <span id="memHint">Find all pairs before the clock runs out.</span>
        </div>
      </div>`;
    root = container;
    container.querySelector("#memLevels").addEventListener("click", (e) => {
      const b = e.target.closest("[data-level]");
      if (!b) return;
      GV.audio.play("click");
      container.querySelectorAll("#memLevels .filter-btn").forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      level = b.dataset.level;
      deal();
      if (shell) shell.setScore(0);
    });
    deal();
  }

  function deal() {
    const cfg = LEVELS[level];
    const pairs = (cfg.cols * cfg.rows) / 2;
    const picks = SYMBOLS.slice(0, pairs);
    deck = shuffle(picks.concat(picks)).map((sym, i) => ({ id: i, sym, done: false }));
    first = null; lock = false; moves = 0; matched = 0; running = false;
    stopTick();
    remaining = cfg.seconds;

    const grid = $("#memGrid", root);
    grid.style.gridTemplateColumns = `repeat(${cfg.cols}, 1fr)`;
    grid.innerHTML = deck.map((c, i) => `
      <button class="mem-card" data-i="${i}" aria-label="Card ${i + 1}">
        <span class="mem-inner">
          <span class="mem-face mem-front">GV</span>
          <span class="mem-face mem-back">${c.sym}</span>
        </span>
      </button>`).join("");

    if (grid.onclick) grid.onclick = null;
    grid.onclick = (e) => {
      const card = e.target.closest(".mem-card");
      if (card) flip(parseInt(card.dataset.i, 10));
    };

    if (shell) {
      shell.setScore(0);
      shell.setTimeLimit(0);
      shell.setExtra("Moves", "0");
    }
    updateClock();
    $("#memHint", root).textContent = `Match all ${pairs} pairs · ${level} · ${cfg.seconds}s`;
  }

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function flip(i) {
    if (lock || !running || deck[i].done) return;
    const cardEl = root.querySelector(`.mem-card[data-i="${i}"]`);
    if (!cardEl || cardEl.classList.contains("flipped")) return;

    cardEl.classList.add("flipped");
    GV.audio.play("flip");

    if (first === null) { first = i; return; }

    moves++;
    shell.setExtra("Moves", String(moves));
    const a = deck[first], b = deck[i];
    const firstEl = root.querySelector(`.mem-card[data-i="${first}"]`);
    first = null;

    if (a.sym === b.sym) {
      a.done = b.done = true;
      matched += 2;
      updateLiveScore();
      setTimeout(() => {
        firstEl.classList.add("matched");
        cardEl.classList.add("matched");
        GV.audio.play("match");
      }, 260);
      if (matched === deck.length) setTimeout(complete, 620);
    } else {
      lock = true;
      setTimeout(() => {
        firstEl.classList.remove("flipped");
        cardEl.classList.remove("flipped");
        firstEl.classList.add("wrong"); cardEl.classList.add("wrong");
        GV.audio.play("wrong");
        setTimeout(() => {
          firstEl.classList.remove("wrong"); cardEl.classList.remove("wrong");
          lock = false;
        }, 380);
      }, 720);
    }
  }

  function startClock() {
    stopTick();
    tickId = setInterval(() => {
      if (!running) return;
      remaining--;
      updateClock();
      if (remaining <= 0) { running = false; stopTick(); timeUp(); }
    }, 1000);
  }
  function stopTick() { if (tickId) { clearInterval(tickId); tickId = null; } }

  function updateClock() {
    const m = Math.floor(Math.max(0, remaining) / 60);
    const s = Math.max(0, remaining) % 60;
    const el = root && root.querySelector("#memClock");
    if (el) el.textContent = m + ":" + String(s).padStart(2, "0");
  }

  // running projection so the HUD is never a dead 0 while playing
  function updateLiveScore() {
    if (!shell || !deck.length) return;
    const cfg = LEVELS[level];
    const pairs = deck.length / 2;
    const partial = Math.round(cfg.base * 0.5 * (matched / Math.max(1, deck.length)));
    shell.setScore(partial);
  }

  function calcScore() {
    const cfg = LEVELS[level];
    const used = cfg.seconds - Math.max(0, remaining);
    const pairs = deck.length / 2;
    const efficiency = pairs / Math.max(pairs, moves);       // 0..1
    const speed = 1 - Math.min(1, used / cfg.seconds);       // 0..1
    return Math.max(50, Math.round(cfg.base * (0.45 * efficiency + 0.55 * speed)));
  }

  function complete() {
    running = false;
    stopTick();
    const score = calcScore();
    shell.setScore(score);
    $("#memHint", root).textContent = `Solved in ${moves} moves with ${remaining}s left!`;
    shell.finish(score, "complete");
  }

  function timeUp() {
    running = false;
    const score = Math.round(LEVELS[level].base * (matched / Math.max(2, deck.length)) * 0.5);
    shell.setScore(score);
    $("#memHint", root).textContent = "Time's up!";
    shell.finish(score, "loss");
  }

  GV.games.memory = {
    mount(container) { build(container); },
    init(s) { shell = s; s.setExtra("Moves", "0"); deal(); },
    start() {
      if (!deck.length) deal();
      running = true;
      startClock();
      if (shell) shell.setExtra("Moves", "0");
    },
    pause() { running = false; stopTick(); },
    resume() { running = true; startClock(); },
    restart() { deal(); },
    stop() { running = false; stopTick(); },
    getScore() {
      const cfg = LEVELS[level];
      const used = cfg.seconds - Math.max(0, remaining);
      return Math.max(50, Math.round(cfg.base * (1 - Math.min(1, used / cfg.seconds)) *
        (deck.length / 2) / Math.max(deck.length / 2, moves)));
    },
    resize() {},
    destroy() { stopTick(); },
  };
})();
