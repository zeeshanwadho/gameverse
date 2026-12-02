/* ==========================================================================
   GAMEVERSE · ROCK PAPER SCISSORS
   Best-of-10 duel vs an adaptive computer opponent, with animated results
   and a full match history.
   ========================================================================== */
(function () {
  "use strict";
  const GV = window.GV;
  GV.games = GV.games || {};

  const MOVES = ["rock", "paper", "scissors"];
  const EMOJI = { rock: "✊", paper: "✋", scissors: "✌️" };
  const LABEL = { rock: "Rock", paper: "Paper", scissors: "Scissors" };
  const BEATS = { rock: "scissors", paper: "rock", scissors: "paper" };
  const ROUNDS = 10;

  let root, shell;
  let round = 0, wins = 0, losses = 0, draws = 0;
  let history = [], freq = { rock: 0, paper: 0, scissors: 0 };
  let locked = false, running = false;

  const $ = (s, r) => (r || root).querySelector(s);

  function build(container) {
    container.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:.4rem;align-items:center;padding:.6rem 0;width:100%">
        <div class="muted" id="rpsRound" style="font-family:Orbitron,sans-serif;letter-spacing:.14em;font-size:.78rem">ROUND 0 / ${ROUNDS}</div>
        <div class="rps-arena">
          <div class="rps-side"><h4>You</h4><div class="rps-hand" id="rpsYou">❔</div></div>
          <div class="rps-vs">VS</div>
          <div class="rps-side"><h4>Computer</h4><div class="rps-hand" id="rpsCpu">❔</div></div>
        </div>
        <div class="rps-result" id="rpsResult">Choose your move</div>
        <div class="rps-picks" id="rpsPicks">
          <button class="rps-btn" data-move="rock" aria-label="Rock">✊</button>
          <button class="rps-btn" data-move="paper" aria-label="Paper">✋</button>
          <button class="rps-btn" data-move="scissors" aria-label="Scissors">✌️</button>
        </div>
        <div class="rps-scoreboard" style="width:min(420px,100%)">
          <div class="hud-cell"><span class="label">Wins</span><span class="value" id="rpsW">0</span></div>
          <div class="hud-cell"><span class="label">Draws</span><span class="value" id="rpsD">0</span></div>
          <div class="hud-cell"><span class="label">Losses</span><span class="value" id="rpsL">0</span></div>
        </div>
        <div class="rps-history" id="rpsHistory"></div>
      </div>`;
    root = container;
    container.querySelector("#rpsPicks").addEventListener("click", (e) => {
      const b = e.target.closest("[data-move]");
      if (b) choose(b.dataset.move);
    });
  }

  function updateHud() {
    $("#rpsW", root).textContent = wins;
    $("#rpsD", root).textContent = draws;
    $("#rpsL", root).textContent = losses;
    $("#rpsRound", root).textContent = `ROUND ${round} / ${ROUNDS}`;
    $("#rpsHistory", root).innerHTML = history.map((h) =>
      `<span class="${h.r}" title="${h.txt}">${h.m}</span>`).join("");
    if (shell) shell.setScore(wins * 100);
  }

  /** Weighted pick that leans away from what the player has been throwing. */
  function cpuPick() {
    const total = freq.rock + freq.paper + freq.scissors;
    if (total < 3 || Math.random() < 0.3) return MOVES[Math.floor(Math.random() * 3)];
    // pick the move that beats the player's most frequent throw
    let worst = "rock";
    if (freq.paper >= freq[worst]) worst = "paper";
    if (freq.scissors >= freq[worst]) worst = "scissors";
    return counter(worst);
  }

  function counter(move) {
    // return a move that beats `move`
    return MOVES.find((m) => BEATS[m] === move);
  }

  function choose(move) {
    if (locked || !running || round >= ROUNDS) return;
    locked = true;
    freq[move]++;

    const cpuBase = cpuPick();
    const cpu = Math.random() < 0.75 ? cpuBase : MOVES[Math.floor(Math.random() * 3)];

    const youEl = $("#rpsYou", root), cpuEl = $("#rpsCpu", root), resEl = $("#rpsResult", root);
    youEl.classList.remove("shake"); cpuEl.classList.remove("shake");
    youEl.textContent = "❔"; cpuEl.textContent = "❔";
    resEl.className = "rps-result";
    resEl.textContent = "Rock… paper… scissors…";
    GV.audio.play("click");

    let ticks = 0;
    const shuff = setInterval(() => {
      youEl.textContent = EMOJI[MOVES[ticks % 3]];
      cpuEl.textContent = EMOJI[MOVES[(ticks + 1) % 3]];
      ticks++;
      if (ticks >= 6) {
        clearInterval(shuff);
        youEl.textContent = EMOJI[move];
        cpuEl.textContent = EMOJI[cpu];
        youEl.classList.add("shake"); cpuEl.classList.add("shake");
        resolve(move, cpu);
      }
    }, 90);
  }

  function resolve(you, cpu) {
    round++;
    let outcome;
    if (you === cpu) { outcome = "draw"; draws++; res("Draw!", "draw"); GV.audio.play("draw"); }
    else if (BEATS[you] === cpu) { outcome = "win"; wins++; res("You win this round!", "win"); GV.audio.play("coin"); }
    else { outcome = "lose"; losses++; res("Computer takes it!", "lose"); GV.audio.play("wrong"); }

    history.push({
      r: outcome === "win" ? "w" : outcome === "lose" ? "l" : "",
      m: EMOJI[you],
      txt: `${LABEL[you]} vs ${LABEL[cpu]} — ${outcome}`,
    });
    updateHud();

    if (round >= ROUNDS) {
      running = false;
      setTimeout(() => {
        const finalScore = wins * 100;
        const result = wins > losses ? "win" : wins < losses ? "loss" : "draw";
        resEl.className = "rps-result " + (result === "win" ? "win" : result === "loss" ? "lose" : "draw");
        resEl.textContent = result === "win" ? "🏆 MATCH WON!"
          : result === "loss" ? "Match lost" : "Match drawn";
        shell.finish(finalScore, result);
      }, 900);
    } else {
      setTimeout(() => { locked = false; resEl.textContent = "Choose your move"; }, 850);
    }
  }

  function res(txt, cls) {
    const el = $("#rpsResult", root);
    el.className = "rps-result " + cls;
    el.textContent = txt;
  }

  GV.games.rps = {
    mount(container) { build(container); },
    init(s) { shell = s; s.setTimeLimit(0); s.setExtra("Round", "0 / 10"); reset(); },
    start() { reset(); running = true; },
    pause() { running = false; },
    resume() { running = true; },
    restart() { reset(); },
    stop() { running = false; },
    getScore() { return wins * 100; },
    onTick(sec) { if (shell) shell.setExtra("Round", round + " / " + ROUNDS); },
    resize() {},
    destroy() {},
  };

  function reset() {
    round = 0; wins = 0; losses = 0; draws = 0;
    history = []; freq = { rock: 0, paper: 0, scissors: 0 };
    locked = false; running = false;
    if (!root) return;
    $("#rpsYou", root).textContent = "❔";
    $("#rpsCpu", root).textContent = "❔";
    res("Choose your move", "");
    updateHud();
    if (shell) { shell.setScore(0); shell.setExtra("Round", "0 / " + ROUNDS); }
  }
})();
