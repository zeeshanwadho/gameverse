/* ==========================================================================
   GAMEVERSE · profile page
   ========================================================================== */
(function () {
  "use strict";
  const GV = window.GV;
  const $ = GV.$;
  const E = GV.escapeHtml;

  const TIER_CLASS = { Bronze: "tier-Bronze", Silver: "tier-Silver", Gold: "tier-Gold", Legendary: "tier-Legendary" };

  function setNum(id, v) { const el = $("#" + id); if (el) el.textContent = GV.fmt.n(v); }

  async function init() {
    const [pRes, sRes, aRes, cRes] = await Promise.all([
      GV.api.get("/api/profile"),
      GV.api.get("/api/profile/statistics"),
      GV.api.get("/api/achievements"),
      GV.api.get("/api/challenges"),
    ]);

    /* ---------------------------------------------------------- hero */
    if (pRes.ok) {
      const d = pRes.data;
      const u = d.user;
      $("#pfName").textContent = u.username;
      $("#pfRank").textContent = `Level ${d.level.level} · ${d.level.rank}`;
      $("#pfXp").textContent = GV.fmt.n(u.total_xp) + " XP";
      $("#pfMember").textContent = "Member since " + GV.fmt.time(u.registered_at);
      $("#levelFill").style.width = d.level.progress + "%";
      $("#levelNow").textContent = GV.fmt.n(d.level.current) + " / " + GV.fmt.n(d.level.needed) + " XP";
      $("#levelNext").textContent = `Next level at ${GV.fmt.n(d.level.next_threshold)} XP`;

      setNum("stPoints", u.total_points);
      setNum("stXp", u.total_xp);
      setNum("stGames", u.games_played);
      setNum("stWins", u.wins);
      const best = d.game_statistics.reduce((m, g) => Math.max(m, g.best_score), 0);
      setNum("stBest", best);

      /* per-game stats */
      const gs = d.game_statistics;
      const max = Math.max(1, ...gs.map((g) => g.best_score));
      $("#gameStats").innerHTML = gs.length ? gs.map((g) => `
        <div class="bar-row">
          <span class="name">${E(g.title)}</span>
          <span class="track"><i style="width:${Math.round((g.best_score / max) * 100)}%"></i></span>
          <span class="val">${GV.fmt.n(g.best_score)}</span>
        </div>
        <div class="muted" style="font-size:.78rem;margin:-.4rem 0 .8rem">
          ${g.games_played} runs · ${g.wins}W ${g.losses}L ${g.draws || 0}D
          · avg ${GV.fmt.n(Math.round(g.total_score / Math.max(1, g.games_played)))}
        </div>`).join("")
        : `<div class="empty-state" style="padding:1.4rem 0"><div class="big">📊</div>
             No games played yet — <a href="/games" style="color:var(--neon)">start your first run</a>.</div>`;

      /* recent */
      $("#recentList").innerHTML = d.recent_games.length ? d.recent_games.map((r) => `
        <a class="recent-row" href="/game/${r.slug}">
          <img src="/static/images/${r.thumbnail}" alt="" loading="lazy">
          <span class="body"><strong>${E(r.title)}</strong><small>${GV.fmt.ago(r.played_at)}</small></span>
          <span class="score">${GV.fmt.n(r.score)}</span>
        </a>`).join("")
        : `<div class="empty-state" style="padding:1.4rem 0"><div class="big">🕹️</div>No runs yet.</div>`;

      /* career bars from statistics endpoint */
      if (sRes.ok) {
        setNum("stRuns", sRes.data.totals.total_runs);
        const by = sRes.data.by_game;
        const maxRuns = Math.max(1, ...by.map((g) => g.runs));
        $("#careerBars").innerHTML = by.length ? by.map((g) => `
          <div class="bar-row">
            <span class="name">${E(g.title)}</span>
            <span class="track"><i style="width:${Math.round((g.runs / maxRuns) * 100)}%"></i></span>
            <span class="val">${g.runs} runs</span>
          </div>`).join("") +
          `<p class="muted" style="font-size:.84rem;margin-top:.6rem">
             ${GV.fmt.n(sRes.data.totals.lifetime_points)} lifetime points across
             ${sRes.data.totals.active_days} active day(s) · best single run
             ${GV.fmt.n(sRes.data.totals.best_single_run)}</p>`
          : `<div class="empty-state" style="padding:1.4rem 0">No verified runs yet.</div>`;
      }
    }

    /* ------------------------------------------------- achievements */
    if (aRes.ok) {
      const d = aRes.data;
      $("#achCount").textContent = `${d.unlocked_count} / ${d.total}`;
      $("#achGrid").innerHTML = d.achievements.map((a) => `
        <div class="ach-card ${a.unlocked ? "unlocked" : "locked"}">
          <span class="ico">${a.icon}</span>
          <div>
            <h4>${E(a.name)}</h4>
            <p>${E(a.description)}</p>
            ${a.unlocked
              ? `<span class="when">Unlocked ${GV.fmt.time(a.unlocked_at)} · +${a.xp_reward} XP</span>`
              : `<span class="when tier ${TIER_CLASS[a.tier] || ""}">${a.tier} · +${a.xp_reward} XP</span>`}
          </div>
        </div>`).join("");
    }

    /* ---------------------------------------------------- challenges */
    $("#chalDate").textContent = new Date().toLocaleDateString(undefined,
      { weekday: "long", month: "short", day: "numeric" });
    if (cRes.ok) {
      const list = cRes.data.challenges;
      $("#chalList").innerHTML = list.length ? list.map((c) => `
        <div class="challenge ${c.completed ? "done" : ""}">
          <span class="ico">${c.icon}</span>
          <div class="body">
            <strong>${E(c.name)}</strong>
            <small>${E(c.description)} · ${c.progress}/${c.target}</small>
            <div class="mini-bar"><i style="width:${c.percent}%"></i></div>
          </div>
          <span class="xp">${c.completed ? "✓ Done" : "+" + c.xp_reward + " XP"}</span>
        </div>`).join("")
        : `<div class="empty-state" style="padding:1.4rem 0">No challenges today.</div>`;
    }

    /* -------------------------------------------------------- logout */
    const out = $("#pfLogout");
    if (out) out.addEventListener("click", async () => {
      const res = await GV.api.post("/api/logout");
      if (res.ok) { GV.toast("Signed out", "See you soon!", "success"); setTimeout(() => (window.location.href = "/"), 450); }
    });
  }

  GV.profile = { init };
})();
