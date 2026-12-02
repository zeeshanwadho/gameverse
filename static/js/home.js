/* ==========================================================================
   GAMEVERSE · home page data loader
   ========================================================================== */
(function () {
  "use strict";
  const GV = window.GV;
  const $ = GV.$;

  function gameCard(g) {
    const diff = (g.difficulty || "Medium").toLowerCase();
    return `
    <article class="card card-hover game-card reveal in">
      <a class="game-thumb" href="/game/${g.slug}" aria-label="Play ${g.title}">
        <img src="/static/images/${g.thumbnail}" alt="${g.title} artwork" loading="lazy" width="400" height="250">
        <span class="thumb-overlay"><span class="play-orb">
          <svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
        </span></span>
      </a>
      <div class="game-body">
        <div class="game-title-row">
          <h3>${g.title}</h3>
          <span class="chip chip-cat">${g.category}</span>
        </div>
        <div class="game-meta">
          <span class="chip chip-${diff}">${g.difficulty}</span>
          <span class="chip">${GV.fmt.n(g.plays_count)} plays</span>
        </div>
        <p class="game-desc">${g.description}</p>
        <div class="game-footer">
          <span class="plate-stat">Top <strong>${GV.fmt.n(g.max_score)}</strong></span>
          <a class="btn btn-primary btn-sm" href="/game/${g.slug}">Play Now</a>
        </div>
      </div>
    </article>`;
  }

  function challengeRow(c, compact) {
    return `
    <div class="challenge ${c.completed ? "done" : ""}">
      <span class="ico">${c.icon}</span>
      <div class="body">
        <strong>${c.name}</strong>
        <small>${c.description}</small>
        <div class="mini-bar"><i style="width:${c.percent}%"></i></div>
      </div>
      <span class="xp">${c.completed ? "DONE" : "+" + c.xp_reward + " XP"}</span>
    </div>`;
  }

  async function init() {
    const [gamesRes, lbRes, statsRes, achRes] = await Promise.all([
      GV.api.get("/api/games"),
      GV.api.get("/api/leaderboard?limit=5"),
      GV.api.get("/api/leaderboard/stats"),
      GV.api.get(GV.user ? "/api/achievements" : "/api/achievements/public"),
    ]);

    /* ---- games ---- */
    const games = gamesRes.ok ? gamesRes.data.games : [];
    if (games.length) {
      // "featured" is a curated spread across the catalogue, "popular" is the
      // most-played trio - they must not be the same three cards.
      const byPlays = [...games].sort((a, b) => b.plays_count - a.plays_count);
      const featured = [];
      const stride = Math.max(1, Math.ceil(games.length / 3));
      for (let i = 0; i < games.length && featured.length < 3; i += stride) featured.push(games[i]);
      while (featured.length < 3) {
        const next = byPlays.find((g) => !featured.includes(g));
        if (!next) break;
        featured.push(next);
      }
      const popular = byPlays.slice(0, 3);
      $("#featuredGrid").innerHTML = featured.map(gameCard).join("");
      $("#popularGrid").innerHTML = popular.map(gameCard).join("");
    } else {
      $("#featuredGrid").innerHTML = `<div class="empty-state"><div class="big">🎮</div>Unable to load games right now.</div>`;
      $("#popularGrid").innerHTML = "";
    }

    /* ---- leaderboard preview ---- */
    const players = lbRes.ok ? lbRes.data.players : [];
    $("#topPlayers").innerHTML = players.length
      ? players.map((p) => `
        <a class="mini-leader" href="/leaderboard">
          <span class="pos">${p.rank}</span>
          <span class="avatar av-${p.avatar}">${p.username[0].toUpperCase()}</span>
          <span class="body"><strong>${GV.escapeHtml(p.username)}</strong>
            <small>${p.title || "Player"} · ${GV.fmt.n(p.games_played)} games</small></span>
          <span class="pts">${GV.fmt.n(p.total_points)}</span>
        </a>`).join("")
      : `<div class="empty-state" style="padding:1.5rem 0">
           <div class="big">🏆</div>No verified scores yet — be the first on the board.</div>`;

    /* ---- statistics ---- */
    const s = (statsRes.ok && statsRes.data.statistics) || {};
    setNum("#arcPlayers", s.players);
    setNum("#arcScores", s.verified_scores);
    setNum("#arcPoints", s.total_points);
    setNum("#arcAchievements", s.achievements_unlocked);
    setNum("#statPlayers", s.players);
    setNum("#statScores", s.verified_scores);

    const maxPlays = Math.max(1, ...games.map((g) => g.plays_count));
    $("#popularBars").innerHTML = games.slice(0, 5).map((g) => `
      <div class="bar-row">
        <span class="name">${g.title}</span>
        <span class="track"><i style="width:${Math.round((g.plays_count / maxPlays) * 100)}%"></i></span>
        <span class="val">${GV.fmt.n(g.plays_count)}</span>
      </div>`).join("");

    /* ---- achievements preview ---- */
    const achs = achRes.ok ? achRes.data.achievements : [];
    const unlocked = achs.filter((a) => a.unlocked);
    const shown = (unlocked.length ? unlocked : achs).slice(0, 8);
    $("#achPreview").innerHTML = shown.map((a) => `
      <span class="ach-bubble" title="${GV.escapeHtml(a.name)} — ${GV.escapeHtml(a.description)}"
            style="${a.unlocked ? "" : "filter:grayscale(1);opacity:.45"}">${a.icon}</span>`).join("");
    $("#achCaption").textContent = unlocked.length
      ? `${unlocked.length} of ${achs.length} achievements unlocked. Keep playing to earn them all.`
      : `Play your first games to start unlocking the ${achs.length} GameVerse achievements.`;

    /* ---- daily challenges ---- */
    const daily = $("#dailyList");
    $("#dailyDate").textContent = new Date().toLocaleDateString(undefined,
      { weekday: "short", month: "short", day: "numeric" });
    if (GV.user) {
      const chRes = await GV.api.get("/api/challenges");
      const list = chRes.ok ? chRes.data.challenges : [];
      daily.innerHTML = list.length
        ? list.map((c) => challengeRow(c)).join("")
        : `<div class="empty-state" style="padding:1.5rem 0"><div class="big">🎯</div>No challenges available.</div>`;
    } else {
      daily.innerHTML = `
        <div class="empty-state" style="padding:1.6rem .5rem">
          <div class="big">🔒</div>
          <p>Sign in to see today's challenges and track your progress.</p>
          <a class="btn btn-primary btn-sm" href="/register">Create Account</a>
        </div>`;
    }
  }

  function setNum(sel, val) {
    const el = $(sel);
    if (!el) return;
    el.dataset.count = String(val || 0);
    el.textContent = GV.fmt.n(val || 0);
  }

  GV.home = { init };
})();
