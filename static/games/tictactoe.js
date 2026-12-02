/* ==========================================================================
   GAMEVERSE · TIC TAC TOE
   Two-player (hot seat) and vs-computer modes with an unbeatable minimax AI.
   Score: 100 points per match won (max 300 in a best-of-three session).
   ========================================================================== */
(function () {
  "use strict";
  const GV = window.GV;
  GV.games = GV.games || {};

  let root, shell;
  let board, current, over, mode = "cpu", wins, round, busy;
  const LINES = [
    [0,1,2],[3,4,5],[6,7,8],
    [0,3,6],[1,4,7],[2,5,8],
    [0,4,8],[2,4,6],
  ];

  const $ = (s, r) => (r || root).querySelector(s);

  function build(container) {
    container.innerHTML = `
      <div class="ttt-wrap" style="display:flex;flex-direction:column;gap:1rem;align-items:center;padding:1rem 0">
        <div class="ttt-modes">
          <button class="filter-btn active" data-mode="cpu">Vs Computer</button>
          <button class="filter-btn" data-mode="pvp">Two Players</button>
        </div>
        <div class="ttt-status" id="tttStatus">Your turn — X</div>
        <div class="ttt-board" id="tttBoard"></div>
        <div class="rps-scoreboard" style="width:min(360px,92%)">
          <div class="hud-cell"><span class="label">You / X</span><span class="value" id="tttX">0</span></div>
          <div class="hud-cell"><span class="label">Draws</span><span class="value" id="tttD">0</span></div>
          <div class="hud-cell"><span class="label">${'Opp / O'}</span><span class="value" id="tttO">0</span></div>
        </div>
      </div>`;
    root = container;
    const boardEl = $("#tttBoard", container);
    boardEl.innerHTML = Array.from({ length: 9 },
      (_, i) => `<button class="ttt-cell" data-i="${i}" aria-label="Cell ${i + 1}"></button>`).join("");
    boardEl.addEventListener("click", (e) => {
      const cell = e.target.closest(".ttt-cell");
      if (!cell) return;
      play(parseInt(cell.dataset.i, 10));
    });
    container.querySelector(".ttt-modes").addEventListener("click", (e) => {
      const b = e.target.closest("[data-mode]");
      if (!b) return;
      GV.audio.play("click");
      container.querySelectorAll(".ttt-modes .filter-btn").forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      mode = b.dataset.mode;
      newMatch();
    });
  }

  function newMatch() {
    board = Array(9).fill("");
    current = "X";
    over = false;
    busy = false;
    wins = { X: 0, O: 0, D: 0 };
    round = 0;
    render();
    updateScoreboard();
    if (shell) shell.setScore(0);
    status(mode === "cpu" ? "Your turn — X" : "Player X's turn");
  }

  function status(msg) { const s = $("#tttStatus", root); if (s) s.textContent = msg; }

  function render(winLine) {
    const cells = root.querySelectorAll(".ttt-cell");
    cells.forEach((c, i) => {
      c.textContent = board[i];
      c.className = "ttt-cell" + (board[i] === "X" ? " x" : board[i] === "O" ? " o" : "");
      c.disabled = !!board[i] || over;
      if (winLine && winLine.includes(i)) c.classList.add("win");
    });
  }

  function updateScoreboard() {
    $("#tttX", root).textContent = wins.X;
    $("#tttO", root).textContent = wins.O;
    $("#tttD", root).textContent = wins.D;
  }

  function winner(b) {
    for (const line of LINES) {
      const [a, c, d] = line;
      if (b[a] && b[a] === b[c] && b[a] === b[d]) return { player: b[a], line };
    }
    return b.every(Boolean) ? { player: null, line: null } : null;
  }

  function scoreValue() { return wins.X * 100; }  // player side = X

  function play(i) {
    if (over || busy || board[i]) return;
    board[i] = current;
    GV.audio.play("click");
    const w = winner(board);
    if (w) return endRound(w);
    if (board.every(Boolean)) return endRound({ player: null, line: null });

    current = current === "X" ? "O" : "X";
    render();
    status(mode === "cpu"
      ? (current === "X" ? "Your turn — X" : "Computer thinking…")
      : `Player ${current}'s turn`);

    if (mode === "cpu" && current === "O" && !over) {
      busy = true;
      setTimeout(() => {
        const move = bestMove(board.slice(), "O");
        busy = false;
        if (move >= 0) play(move);
      }, 420);
    }
  }

  function endRound(w) {
    over = true;
    round++;
    if (w.player === "X") { wins.X++; GV.audio.play("win"); }
    else if (w.player === "O") { wins.O++; GV.audio.play("lose"); }
    else { wins.D++; GV.audio.play("draw"); }
    render(w.line);
    updateScoreboard();
    if (shell) shell.setScore(scoreValue());

    status(w.player ? `${w.player} wins the round!` : "Draw!");
    if (round >= 3) {
      const finalScore = scoreValue();
      const result = wins.X > wins.O ? "win" : wins.X < wins.O ? "loss" : "draw";
      setTimeout(() => shell.finish(finalScore, result), 900);
    } else {
      setTimeout(() => {
        board = Array(9).fill("");
        current = round % 2 === 1 ? "O" : "X";
        over = false;
        render();
        status(mode === "cpu"
          ? (current === "X" ? "Your turn — X" : "Computer thinking…")
          : `Player ${current}'s turn`);
        if (mode === "cpu" && current === "O") {
          busy = true;
          setTimeout(() => { busy = false; const m = bestMove(board.slice(), "O"); if (m >= 0) play(m); }, 420);
        }
      }, 1100);
    }
  }

  /* -------------------------------------------------------- minimax AI */
  function bestMove(b, me) {
    const empty = b.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
    if (!empty.length) return -1;
    // win immediately
    for (const i of empty) { b[i] = me; if (winner(b)) { b[i] = ""; return i; } b[i] = ""; }
    const other = me === "X" ? "O" : "X";
    for (const i of empty) { b[i] = other; if (winner(b)) { b[i] = ""; return i; } b[i] = ""; }
    let best = -Infinity, pick = empty[0];
    for (const i of empty) {
      b[i] = me;
      const sc = minimax(b, false, me, 0);
      b[i] = "";
      if (sc > best) { best = sc; pick = i; }
    }
    return pick;
  }

  function minimax(b, maximizing, me, depth) {
    const w = winner(b);
    if (w) {
      if (w.player === me) return 10 - depth;
      if (w.player) return depth - 10;
      return 0;
    }
    const other = me === "X" ? "O" : "X";
    const turn = maximizing ? me : other;
    let best = maximizing ? -Infinity : Infinity;
    for (let i = 0; i < 9; i++) {
      if (b[i]) continue;
      b[i] = turn;
      const sc = minimax(b, !maximizing, me, depth + 1);
      b[i] = "";
      best = maximizing ? Math.max(best, sc) : Math.min(best, sc);
    }
    return best;
  }

  GV.games.tictactoe = {
    mount(container) { build(container); },
    init(s) { shell = s; s.setTimeLimit(0); s.hideExtra(); newMatch(); },
    start() { if (!board) newMatch(); },
    pause() {}, resume() {},
    restart() { newMatch(); },
    stop() {},
    getScore() { return scoreValue(); },
    resize() {},
    destroy() {},
  };
})();
