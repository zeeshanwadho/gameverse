/* ==========================================================================
   GAMEVERSE · game library (search / filter / sort / recently played)
   ========================================================================== */
(function () {
  "use strict";
  const GV = window.GV;
  const $ = GV.$;
  const RECENT_KEY = "gv_recent_games";

  const state = { games: [], q: "", cat: "all", sort: "popular" };

  const DIFF_ORDER = { Easy: 0, Medium: 1, Hard: 2 };

  function card(g) {
    const diff = (g.difficulty || "Medium").toLowerCase();
    return `
    <article class="card card-hover game-card reveal in" data-id="${g.id}">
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
          <span class="plate-stat">Best possible <strong>${GV.fmt.n(g.max_score)}</strong></span>
          <a class="btn btn-primary btn-sm" href="/game/${g.slug}">Play Now</a>
        </div>
      </div>
    </article>`;
  }

  function visibleGames() {
    let list = state.games.slice();
    if (state.cat !== "all") list = list.filter((g) => g.category === state.cat);
    if (state.q) {
      const q = state.q.toLowerCase();
      list = list.filter((g) =>
        g.title.toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q) ||
        g.category.toLowerCase().includes(q));
    }
    if (state.sort === "popular") list.sort((a, b) => b.plays_count - a.plays_count);
    else if (state.sort === "score") list.sort((a, b) => b.max_score - a.max_score);
    else if (state.sort === "title") list.sort((a, b) => a.title.localeCompare(b.title));
    else if (state.sort === "difficulty")
      list.sort((a, b) => (DIFF_ORDER[a.difficulty] ?? 9) - (DIFF_ORDER[b.difficulty] ?? 9));
    return list;
  }

  function render() {
    const list = visibleGames();
    $("#gamesGrid").innerHTML = list.map(card).join("");
    $("#gamesGrid").hidden = list.length === 0;
    $("#emptyState").hidden = list.length !== 0;
    $("#resultCount").textContent =
      list.length + " of " + state.games.length + " games" +
      (state.cat !== "all" ? " · " + state.cat : "") +
      (state.q ? ' · "' + state.q + '"' : "");
  }

  function renderCategories() {
    const cats = Array.from(new Set(state.games.map((g) => g.category))).sort();
    const box = $("#categoryFilters");
    box.innerHTML = ['<button class="filter-btn active" data-cat="all">All</button>']
      .concat(cats.map((c) => `<button class="filter-btn" data-cat="${c}">${c}</button>`)).join("");
    box.addEventListener("click", (e) => {
      const btn = e.target.closest(".filter-btn");
      if (!btn) return;
      GV.audio.play("click");
      box.querySelectorAll(".filter-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.cat = btn.dataset.cat;
      render();
    });
  }

  function renderRecent() {
    let ids = [];
    try { ids = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"); } catch (e) {}
    if (!ids.length) return;
    const byId = new Map(state.games.map((g) => [g.id, g]));
    const items = ids.map((id) => byId.get(id)).filter(Boolean).slice(0, 8);
    if (!items.length) return;
    $("#recentStrip").innerHTML = items.map((g) => `
      <a class="recent-item" href="/game/${g.slug}">
        <img src="/static/images/${g.thumbnail}" alt="" loading="lazy">
        <span><strong>${g.title}</strong><span>${g.category} · ${g.difficulty}</span></span>
      </a>`).join("");
    $("#recentSection").hidden = false;
  }

  async function init() {
    const res = await GV.api.get("/api/games");
    state.games = res.ok ? res.data.games : [];
    renderCategories();
    render();
    renderRecent();

    $("#searchInput").addEventListener("input", (e) => { state.q = e.target.value.trim(); render(); });
    $("#sortSelect").addEventListener("change", (e) => { state.sort = e.target.value; render(); });
    $("#clearFilters").addEventListener("click", () => {
      state.q = ""; state.cat = "all"; state.sort = "popular";
      $("#searchInput").value = "";
      $("#sortSelect").value = "popular";
      $("#categoryFilters").querySelectorAll(".filter-btn").forEach((b, i) =>
        b.classList.toggle("active", i === 0));
      render();
    });
  }

  GV.library = { init, RECENT_KEY };
})();
