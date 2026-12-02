/* ==========================================================================
   GAMEVERSE · game shell
   Owns the HUD, overlays, timer, pause/resume, fullscreen, sound, the
   server session handshake (start -> score) and touch controls.
   Every game module only implements the small `Game` contract below.
   ========================================================================== */
(function () {
  "use strict";

  const GV = window.GV;
  const G = window.GV_GAME;
  const $ = (s, r) => (r || document).querySelector(s);

  const el = {
    stage: $("#stageInner"),
    stageWrap: $("#stageWrap"),
    overlay: $("#gameOverlay"),
    oTitle: $("#overlayTitle"),
    oScore: $("#overlayScore"),
    oText: $("#overlayText"),
    oActions: $("#overlayActions"),
    score: $("#hudScore"),
    best: $("#hudBest"),
    time: $("#hudTime"),
    timeCell: $("#hudTimeCell"),
    extra: $("#hudExtra"),
    extraLabel: $("#hudExtraLabel"),
    extraCell: $("#hudExtraCell"),
    btnPause: $("#btnPause"),
    btnRestart: $("#btnRestart"),
    btnSound: $("#btnSound"),
    btnFull: $("#btnFullscreen"),
    btnSave: $("#btnSave"),
    btnAgain: $("#btnPlayAgain"),
    strip: $("#resultStrip"),
    rTitle: $("#resultTitle"),
    rText: $("#resultText"),
    rXp: $("#resultXp"),
  };

  const shell = {
    G,
    el,
    game: null,
    phase: "ready",           // ready | playing | paused | over
    score: 0,
    best: 0,
    startedAt: 0,
    elapsed: 0,
    sessionToken: null,
    timerId: null,
    submitted: false,
    timeLimit: 0,             // 0 = count up, >0 = count down
  };

  /* ------------------------------------------------------------ HUD */
  shell.setScore = function (n) {
    shell.score = Math.max(0, Math.floor(n));
    el.score.textContent = GV.fmt.n(shell.score);
  };
  shell.addScore = function (n) { shell.setScore(shell.score + n); };

  shell.setBest = function (n) {
    shell.best = Math.max(0, Math.floor(n));
    el.best.textContent = GV.fmt.n(shell.best);
  };

  shell.setExtra = function (label, value) {
    el.extraLabel.textContent = label;
    el.extra.textContent = value;
  };

  shell.hideExtra = function () { el.extraCell.style.visibility = "hidden"; };
  shell.showExtra = function () { el.extraCell.style.visibility = "visible"; };

  shell.setTimeLimit = function (seconds) {
    shell.timeLimit = seconds || 0;
    shell.renderTime();
  };

  shell.renderTime = function () {
    let t = shell.elapsed;
    if (shell.timeLimit > 0) t = Math.max(0, shell.timeLimit - shell.elapsed);
    const m = Math.floor(t / 60), s = t % 60;
    el.time.textContent = m + ":" + String(s).padStart(2, "0");
    el.timeCell.classList.toggle("warn", shell.timeLimit > 0 && t <= 5);
  };

  /* --------------------------------------------------------- overlays */
  function showOverlay(title, text, actions, showScore) {
    el.oTitle.textContent = title;
    el.oText.innerHTML = text || "";
    el.oScore.hidden = !showScore;
    el.oActions.innerHTML = "";
    (actions || []).forEach((a) => {
      const b = document.createElement("button");
      b.className = "btn " + (a.style || "btn-ghost");
      b.innerHTML = a.label;
      b.addEventListener("click", () => { GV.audio.play("click"); a.onClick && a.onClick(); });
      el.oActions.appendChild(b);
    });
    el.overlay.hidden = false;
  }
  shell.showOverlay = showOverlay;
  shell.hideOverlay = function () { el.overlay.hidden = true; };

  /* ----------------------------------------------------------- phases */
  function setPhase(p) {
    shell.phase = p;
    const playing = p === "playing";
    el.btnPause.disabled = (p === "ready" || p === "over");
    el.btnPause.querySelector("span").textContent = p === "paused" ? "Resume" : "Pause";
    el.btnPause.disabled = (p === "ready" || p === "over");
    document.body.dataset.phase = p;
  }
  shell.setPhase = setPhase;

  function tick() {
    shell.elapsed += 1;
    shell.renderTime();
    if (shell.game && shell.game.onTick) shell.game.onTick(shell.elapsed);
    if (shell.timeLimit > 0 && shell.elapsed >= shell.timeLimit) {
      shell.finish(shell.game && shell.game.getScore ? shell.game.getScore() : shell.score, "complete");
    }
  }

  function startTimer() {
    stopTimer();
    shell.timerId = setInterval(tick, 1000);
  }
  function stopTimer() {
    if (shell.timerId) { clearInterval(shell.timerId); shell.timerId = null; }
  }
  shell.startTimer = startTimer;
  shell.stopTimer = stopTimer;

  /* -------------------------------------------------- server handshake */
  async function beginSession() {
    shell.sessionToken = null;
    if (!G.loggedIn) return;
    const res = await GV.api.post("/api/games/" + G.id + "/start");
    if (res.ok) shell.sessionToken = res.data.token;
  }

  /**
   * Called by a game when the run ends.
   * @param {number} finalScore
   * @param {string} result  win | loss | draw | complete
   */
  shell.finish = function (finalScore, result) {
    if (shell.phase === "over") return;
    setPhase("over");
    stopTimer();
    if (shell.game && shell.game.stop) shell.game.stop();
    shell.setScore(finalScore);
    shell.submitted = false;
    el.btnSave.disabled = !G.loggedIn;
    el.btnSave.textContent = G.loggedIn ? "Save Score" : "Sign in to save";
    el.strip.classList.remove("show");

    const isBest = shell.score > shell.best;
    showOverlay(
      isBest ? "New Personal Best!" : "Game Over",
      'Your final score<div class="big-score">' + GV.fmt.n(shell.score) + "</div>" +
        '<p style="margin:.4rem 0 0">Best: ' + GV.fmt.n(Math.max(shell.best, shell.score)) +
        " · Time " + formatTime(shell.elapsed) + "</p>",
      [
        { label: "Play Again", style: "btn-primary", onClick: () => shell.restart() },
        G.loggedIn
          ? { label: "Save Score", style: "btn-neon", onClick: () => submitScore(result || "complete") }
          : { label: "Sign in to save", style: "btn-neon", onClick: () => { window.location.href = "/login"; } },
      ],
      false
    );
    GV.audio.play(shell.score >= shell.best && shell.score > 0 ? "win" : "lose");
  };

  async function submitScore(result) {
    if (shell.submitted) return;
    if (!G.loggedIn) { window.location.href = "/login"; return; }
    if (!shell.sessionToken) await beginSession();
    if (!shell.sessionToken) {
      GV.toast("Session error", "Could not start a game session. Refresh and try again.", "error");
      return;
    }
    el.btnSave.disabled = true;
    el.btnSave.innerHTML = '<span class="spinner"></span> Saving';

    const res = await GV.api.post("/api/games/" + G.id + "/score", {
      token: shell.sessionToken,
      score: shell.score,
      result: result || "complete",
    });

    if (res.ok) {
      shell.submitted = true;
      shell.sessionToken = null;
      const d = res.data;
      if (d.is_new_best) shell.setBest(shell.score);
      el.btnSave.textContent = "Saved ✓";
      showResult(d);
      if (d.achievements && d.achievements.length) {
        d.achievements.forEach((a, i) => setTimeout(() =>
          GV.toast("Achievement unlocked!", a.icon + " " + a.name + " · +" + a.xp_reward + " XP",
                   "success", 5200), 400 + i * 900));
        GV.audio.play("unlock");
      }
      if (d.challenges && d.challenges.length) {
        d.challenges.forEach((c, i) => setTimeout(() =>
          GV.toast("Daily challenge", c.icon + " " + c.name + " · +" + c.xp_reward + " XP",
                   "success", 5000), 800 + i * 900));
      }
      GV.toast("Score saved", "+" + d.xp_earned + " XP added to your profile.", "success");
    } else {
      el.btnSave.disabled = false;
      el.btnSave.textContent = "Save Score";
      GV.toast("Rejected", (res.data && res.data.error) || "Could not save the score.", "error", 5200);
    }
  }

  function showResult(d) {
    el.rTitle.textContent = d.is_new_best ? "🏆 New personal best!" : "Score verified & saved";
    el.rText.textContent =
      GV.fmt.n(d.score) + " points · level " + d.level.level + " " + d.level.rank +
      " · " + GV.fmt.n(d.totals.total_points || 0) + " lifetime points";
    el.rXp.textContent = "+" + d.xp_earned + " XP";
    el.strip.classList.add("show");
    el.btnAgain.focus({ preventScroll: true });
  }

  function formatTime(sec) {
    const m = Math.floor(sec / 60), s = sec % 60;
    return m + ":" + String(s).padStart(2, "0");
  }

  /* --------------------------------------------------------- lifecycle */
  shell.begin = function () {
    if (shell.phase === "playing") return;
    shell.elapsed = 0;
    shell.renderTime();
    shell.hideOverlay();
    setPhase("playing");
    shell.startedAt = Date.now();
    beginSession();
    startTimer();
    GV.audio.play("start");
    if (shell.game && shell.game.start) shell.game.start();
  };

  shell.togglePause = function () {
    if (shell.phase === "playing") {
      setPhase("paused");
      stopTimer();
      if (shell.game && shell.game.pause) shell.game.pause();
      GV.audio.play("pause");
      showOverlay("Paused", "Take a breath. Your run is waiting.", [
        { label: "Resume", style: "btn-primary", onClick: () => shell.togglePause() },
        { label: "Restart", style: "btn-ghost", onClick: () => shell.restart() },
      ]);
    } else if (shell.phase === "paused") {
      shell.hideOverlay();
      setPhase("playing");
      startTimer();
      if (shell.game && shell.game.resume) shell.game.resume();
    }
  };

  shell.restart = function () {
    stopTimer();
    shell.elapsed = 0;
    shell.renderTime();
    shell.submitted = false;
    shell.sessionToken = null;
    el.strip.classList.remove("show");
    el.btnSave.disabled = !G.loggedIn;
    el.btnSave.textContent = "Save Score";
    setPhase("ready");
    showOverlay(G.title, gameIntro(), [
      { label: "▶ Play Now", style: "btn-primary glow", onClick: () => shell.begin() },
    ]);
    if (shell.game && shell.game.restart) shell.game.restart();
  };

  function gameIntro() {
    return '<p style="margin:0">' + G.title + " — press start to launch a verified session.</p>";
  }

  /* ------------------------------------------------------------ sounds */
  el.btnSound.addEventListener("click", () => {
    const on = GV.audio.toggleMaster();
    el.btnSound.setAttribute("aria-pressed", String(!on));
    el.btnSound.querySelector("span").textContent = on ? "Sound" : "Muted";
    GV.toast(on ? "Sound on" : "Sound muted", "", "info", 1600);
  });

  /* ------------------------------------------------------- fullscreen */
  el.btnFull.addEventListener("click", () => {
    const wrap = el.stageWrap;
    const active = wrap.classList.toggle("fullscreen");
    if (active) {
      document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {});
      wrap.style.background = "#05070E";
    } else if (document.fullscreenElement) {
      document.exitFullscreen && document.exitFullscreen().catch(() => {});
    }
    if (shell.game && shell.game.resize) shell.game.resize();
  });
  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement) el.stageWrap.classList.remove("fullscreen");
    if (shell.game && shell.game.resize) shell.game.resize();
  });

  /* ----------------------------------------------------------- buttons */
  el.btnPause.addEventListener("click", () => shell.togglePause());
  el.btnRestart.addEventListener("click", () => { GV.audio.play("click"); shell.restart(); });
  el.btnSave.addEventListener("click", () => submitScore(lastResult));
  el.btnAgain.addEventListener("click", () => shell.restart());

  let lastResult = "complete";
  const _finish = shell.finish;
  shell.finish = function (score, result) {
    lastResult = result || "complete";
    _finish(score, lastResult);
  };

  /* -------------------------------------------------------- keyboard */
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && shell.phase === "playing") { e.preventDefault(); shell.togglePause(); }
    if (e.key === "p" || e.key === "P") {
      if (shell.phase === "playing" || shell.phase === "paused") { e.preventDefault(); shell.togglePause(); }
    }
    if ([" ", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key) &&
        shell.phase !== "playing" && document.activeElement === document.body) {
      // stop the page scrolling behind an idle game
      if (el.stageWrap.contains(document.activeElement) || document.activeElement === document.body) {
        const first = el.oActions.querySelector("button");
        if (first && shell.phase !== "playing") { /* leave default */ }
      }
    }
  });

  // pause automatically when the tab is hidden
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && shell.phase === "playing") shell.togglePause();
  });

  /* ---------------------------------------------------- touch controls */
  function buildTouchPad() {
    const pad = document.createElement("div");
    pad.className = "touch-pad";
    pad.innerHTML = `
      <div class="dpad">
        <span></span>
        <button data-key="ArrowUp" aria-label="Up">▲</button>
        <span></span>
        <button data-key="ArrowLeft" aria-label="Left">◀</button>
        <button data-key="ArrowDown" aria-label="Down">▼</button>
        <button data-key="ArrowRight" aria-label="Right">▶</button>
      </div>
      <button class="fire" data-key=" ">FIRE / ACTION</button>`;
    const press = (btn, down) => {
      const key = btn.dataset.key;
      const ev = new KeyboardEvent(down ? "keydown" : "keyup", {
        key, code: key === " " ? "Space" : key, bubbles: true, cancelable: true,
      });
      window.dispatchEvent(ev);
      btn.classList.toggle("active", down);
    };
    pad.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("pointerdown", (e) => { e.preventDefault(); press(btn, true); });
      ["pointerup", "pointerleave", "pointercancel"].forEach((evt) =>
        btn.addEventListener(evt, () => press(btn, false)));
    });
    el.stageWrap.parentNode.insertBefore(pad, el.strip);
    return pad;
  }

  /* ------------------------------------------------------------- boot */
  async function boot() {
    // restore personal best
    if (G.loggedIn) {
      const res = await GV.api.get("/api/games/" + G.id + "/best");
      if (res.ok) shell.setBest(res.data.best || 0);
    }

    const mod = GV.games && GV.games[G.slug];
    if (!mod) {
      showOverlay("Missing game module", "This game could not be loaded.", []);
      return;
    }
    shell.game = mod;
    if (mod.mount) mod.mount(el.stage);
    buildTouchPad();
    setPhase("ready");
    shell.restart();
    mod.shell = shell;
    if (mod.init) mod.init(shell);
  }

  GV.shell = shell;
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
