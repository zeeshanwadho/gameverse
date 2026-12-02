/* ==========================================================================
   GAMEVERSE · leaderboard page
   ========================================================================== */
(function () {
  "use strict";
  const GV = window.GV;
  const $ = GV.$;
  const E = GV.escapeHtml;

  const state = { scope: "all", gameId: null, q: "" };
  let games = [];
  let debounce = null;

  function podium(players) {
    const box = $("#podium");
    const top = players.slice(0, 3);
    const order = [
      { cls: "second", slot: 1, label: "Runner-up" },
      { cls: "first", slot: 0, label: "Champion" },
      { cls: "third", slot: 2, label: "Contender" },
    ];
    const av = ["av-blaze", "av-pixel", "av-zenith"];
    box.innerHTML = order.map((o) => {
      const p = top[o.slot];
      const rank = o.slot + 1;
      if (!p) {
        return `<div class="podium-slot ${o.cls}">
          <div class="podium-avatar"><span class="avatar ${av[o.slot]}">?</span>
            <span class="rank-badge">${rank}</span></div>
          <strong>Open slot</strong><span class="pts">—</span>
          <div class="podium-base">${o.label}</div></div>`;
      }
      return `<div class="podium-slot ${o.cls}">
        <div class="podium-avatar">
          ${rank === 1 ? '<span class="crown">👑</span>' : ""}
          <span class="avatar av-${p.avatar}">${E(p.username[0].toUpperCase())}</span>
          <span class="rank-badge">${rank}</span>
        </div>
        <strong>${E(p.username)}</strong>
        <span class="pts">${GV.fmt.n(p.total_points)} pts</span>
        <div class="podium-base">${o.label}</div>
      </div>`;
    }).join("");
  }

  function rows(players) {
    const me = GV.user ? GV.user.id : null;
    return players.map((p) => {
      const rankCls = p.rank <= 3 ? "top" + p.rank : "";
      const isMe = me && p.user_id === me;
      return `<tr class="${isMe ? "me" : ""}">
        <td class="lb-rank ${rankCls}" data-label="Rank">#${p.rank}</td>
        <td class="lb-player-cell" data-label="Player">
          <span class="lb-player">
            <span class="avatar av-${p.avatar}">${E(p.username[0].toUpperCase())}</span>
            <span class="meta"><strong>${E(p.username)}</strong>
              <small>${E(p.title || "Player")}${p.badge ? " · " + E(p.badge) : ""}</small></span>
          </span>
        </td>
        <td data-label="Points"><span class="lb-num">${GV.fmt.n(p.total_points)}</span></td>
        <td data-label="XP"><span class="lb-num dim">${GV.fmt.n(p.total_xp)}</span></td>
        <td data-label="Games"><span class="lb-num dim">${GV.fmt.n(p.games_played)}</span></td>
        <td data-label="Wins"><span class="lb-num dim">${GV.fmt.n(p.wins)}</span></td>
        <td data-label="Best Score"><span class="lb-num">${GV.fmt.n(p.best_score)}</span></td>
      </tr>`;
    }).join("");
  }

  async function load() {
    const body = $("#lbBody");
    const empty = $("#lbEmpty");

    let url = "/api/leaderboard?limit=100";
    if (state.scope === "weekly") url = "/api/leaderboard/weekly?limit=100";
    if (state.scope === "game") {
      if (!state.gameId) return;
      url = "/api/leaderboard/" + state.gameId + "?limit=100";
    }

    if (state.q.length >= 2) url += "&q=" + encodeURIComponent(state.q);

    // search always uses the dedicated endpoint
    if (state.q.length >= 2) {
      const sres = await GV.api.get("/api/leaderboard/search?q=" + encodeURIComponent(state.q));
      const players = sres.ok ? sres.data.players : [];
      body.innerHTML = rows(players);
      empty.hidden = players.length !== 0;
      body.parentElement.parentElement.hidden = players.length === 0;
      return;
    }

    const res = await GV.api.get(url);
    const players = res.ok ? res.data.players : [];
    body.innerHTML = rows(players);
    empty.hidden = players.length !== 0;
    document.querySelector(".lb-card .scroll").hidden = players.length === 0;

    if (state.scope !== "game") podium(players);
    else podium(players);
  }

  async function init() {
    // games for the "by game" filter
    const gres = await GV.api.get("/api/games");
    games = gres.ok ? gres.data.games : [];
    $("#gameSelect").innerHTML = games.map((g) =>
      `<option value="${g.id}">${E(g.title)}</option>`).join("");
    state.gameId = games.length ? games[0].id : null;

    // stats
    const sres = await GV.api.get("/api/leaderboard/stats");
    if (sres.ok) {
      const s = sres.data.statistics;
      $("#lbPlayers").textContent = GV.fmt.n(s.players);
      $("#lbRuns").textContent = GV.fmt.n(s.verified_scores);
      $("#lbPoints").textContent = GV.fmt.n(s.total_points);
      $("#lbAch").textContent = GV.fmt.n(s.achievements_unlocked);
    }

    document.querySelector(".tabs").addEventListener("click", (e) => {
      const tab = e.target.closest(".tab");
      if (!tab) return;
      GV.audio.play("click");
      document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      state.scope = tab.dataset.scope;
      state.q = "";
      $("#playerSearch").value = "";
      const isGame = state.scope === "game";
      $("#gameSelectWrap").hidden = !isGame;
      $("#scopeChip").textContent = isGame ? "By game"
        : state.scope === "weekly" ? "Last 7 days" : "All-time";
      load();
    });

    $("#gameSelect").addEventListener("change", (e) => {
      state.gameId = parseInt(e.target.value, 10);
      load();
    });

    $("#playerSearch").addEventListener("input", (e) => {
      state.q = e.target.value.trim();
      clearTimeout(debounce);
      debounce = setTimeout(load, 260);
    });

    load();
  }

  GV.leaderboard = { init };
})();
