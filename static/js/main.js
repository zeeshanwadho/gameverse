/* ==========================================================================
   GAMEVERSE · global UI  (nav, toasts, modals, particles, home data)
   ========================================================================== */
(function () {
  "use strict";

  const GV = (window.GV = window.GV || {});
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  GV.$ = $; GV.$$ = $$;
  GV.escapeHtml = function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  };
  GV.fmt = {
    n(v) { return Number(v || 0).toLocaleString(); },
    time(iso) {
      if (!iso) return "—";
      const d = new Date(iso);
      return isNaN(d) ? "—" : d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
    },
    ago(iso) {
      if (!iso) return "";
      const s = (Date.now() - new Date(iso).getTime()) / 1000;
      if (s < 60) return "just now";
      if (s < 3600) return Math.floor(s / 60) + "m ago";
      if (s < 86400) return Math.floor(s / 3600) + "h ago";
      if (s < 604800) return Math.floor(s / 86400) + "d ago";
      return GV.fmt.time(iso);
    },
  };

  /* ---------------------------------------------------------------- toasts */
  const ICONS = { success: "✓", error: "!", info: "i" };
  function toast(title, message, type = "info", ms = 3800) {
    const stack = $("#toastStack");
    if (!stack) return;
    const el = document.createElement("div");
    el.className = "toast " + type;
    el.innerHTML =
      '<span style="font-size:1.1rem;line-height:1.3">' + (ICONS[type] || "i") + "</span>" +
      '<div class="t-body"><strong></strong><span></span></div>' +
      '<button class="t-close" aria-label="Dismiss">×</button>';
    el.querySelector("strong").textContent = title;
    el.querySelector(".t-body span").textContent = message || "";
    const close = () => { el.classList.add("out"); setTimeout(() => el.remove(), 260); };
    el.querySelector(".t-close").addEventListener("click", close);
    stack.appendChild(el);
    setTimeout(close, ms);
    return el;
  }
  GV.toast = toast;

  /* ---------------------------------------------------------------- modals */
  function modal({ title, body, actions }) {
    const root = $("#modalRoot");
    if (!root) return Promise.resolve(null);
    $("#modalTitle").textContent = title || "";
    $("#modalBody").innerHTML = body || "";
    const act = $("#modalActions");
    act.innerHTML = "";
    return new Promise((resolve) => {
      const done = (val) => { root.hidden = true; resolve(val); };
      (actions || [{ label: "OK", style: "btn-primary" }]).forEach((a) => {
        const b = document.createElement("button");
        b.className = "btn " + (a.style || "btn-ghost");
        b.textContent = a.label;
        b.addEventListener("click", () => done(a.value === undefined ? true : a.value));
        act.appendChild(b);
      });
      root.hidden = false;
      root.querySelectorAll("[data-close]").forEach((el) =>
        el.addEventListener("click", () => done(null), { once: true }));
    });
  }
  GV.modal = modal;

  /* ------------------------------------------------------------ particles */
  function initParticles() {
    const canvas = $("#particle-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    let w, h, dots = [], raf = null;
    const reduced = document.body.classList.contains("reduced-motion") ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function resize() {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
      const count = Math.min(90, Math.floor((w * h) / 22000));
      dots = Array.from({ length: count }, () => ({
        x: Math.random() * w, y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.35, vy: (Math.random() - 0.5) * 0.35,
        r: Math.random() * 1.7 + 0.5,
        c: Math.random() > 0.55 ? "0,217,255" : "139,92,246",
        a: Math.random() * 0.5 + 0.2,
      }));
    }

    function frame() {
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        d.x += d.vx; d.y += d.vy;
        if (d.x < 0) d.x = w; if (d.x > w) d.x = 0;
        if (d.y < 0) d.y = h; if (d.y > h) d.y = 0;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(" + d.c + "," + d.a + ")";
        ctx.fill();
        for (let j = i + 1; j < dots.length; j++) {
          const e = dots[j], dx = d.x - e.x, dy = d.y - e.y;
          const dist = dx * dx + dy * dy;
          if (dist < 15000) {
            ctx.beginPath();
            ctx.moveTo(d.x, d.y); ctx.lineTo(e.x, e.y);
            ctx.strokeStyle = "rgba(139,92,246," + (0.13 * (1 - dist / 15000)) + ")";
            ctx.lineWidth = 0.7;
            ctx.stroke();
          }
        }
      }
      raf = requestAnimationFrame(frame);
    }

    resize();
    window.addEventListener("resize", resize);
    if (!reduced) frame();
    else { ctx.clearRect(0, 0, w, h); }

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) { if (raf) cancelAnimationFrame(raf); raf = null; }
      else if (!raf && !reduced) frame();
    });
  }

  /* ------------------------------------------------------------ reveal fx */
  function initReveal() {
    const els = $$(".reveal");
    if (!els.length) return;
    // never leave content permanently invisible (print, capture, no IO support)
    const revealAll = () => els.forEach((e) => e.classList.add("in"));
    if (!("IntersectionObserver" in window)) { revealAll(); return; }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); } });
    }, { threshold: 0.12 });
    els.forEach((e) => io.observe(e));
    setTimeout(revealAll, 2500);
    window.addEventListener("beforeprint", revealAll);
  }

  /* ------------------------------------------------------------------ nav */
  function initNav() {
    const bar = $("#navbar");
    const burger = $("#hamburger");
    const menu = $("#mobileMenu");

    const onScroll = () => bar && bar.classList.toggle("scrolled", window.scrollY > 20);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    if (burger && menu) {
      burger.addEventListener("click", () => {
        const open = menu.hidden;
        menu.hidden = !open;
        burger.setAttribute("aria-expanded", String(open));
        GV.audio.play("click");
      });
      menu.addEventListener("click", (e) => {
        if (e.target.tagName === "A") { menu.hidden = true; burger.setAttribute("aria-expanded", "false"); }
      });
    }

    $$("a.btn, button.btn, .filter-btn, .tab, .nav-link").forEach((el) => {
      el.addEventListener("mouseenter", () => GV.audio.play("hover"));
    });

    // logout
    const doLogout = async () => {
      const res = await GV.api.post("/api/logout");
      if (res.ok) {
        GV.user = null;
        toast("Signed out", "See you next time!", "success");
        setTimeout(() => (window.location.href = "/"), 500);
      }
    };
    ["#logoutBtn", "#logoutBtnMobile"].forEach((sel) => {
      const b = $(sel); if (b) b.addEventListener("click", doLogout);
    });

    // sound toggle button in the navbar
    const soundBtn = $("#soundToggle");
    if (soundBtn) {
      const sync = () => soundBtn.classList.toggle("muted-state", !GV.audio.prefs.masterEnabled);
      soundBtn.addEventListener("click", () => {
        const on = GV.audio.toggleMaster();
        sync();
        toast(on ? "Sound on" : "Sound muted", on ? "Audio enabled." : "Audio disabled.", "info", 1800);
      });
      sync();
    }
  }

  /* -------------------------------------------------- settings hydration */
  async function hydrateSettings() {
    if (!GV.user) return;
    const res = await GV.api.get("/api/settings");
    if (!res.ok) return;
    const s = res.data.settings || {};
    GV.audio.hydrate({
      master_enabled: s.master_volume > 0 && s.music_enabled !== undefined,
      music_enabled: s.music_enabled, sfx_enabled: s.sfx_enabled,
      master_volume: s.master_volume, music_volume: s.music_volume, sfx_volume: s.sfx_volume,
    });
    document.documentElement.dataset.theme = s.theme || "neon";
    if (s.reduced_motion) document.body.classList.add("reduced-motion");
    GV.settings = s;
  }

  /* ------------------------------------------------------------- counters */
  function animateCounters() {
    $$("[data-count]").forEach((el) => {
      const target = Number(el.dataset.count) || 0;
      const suffix = el.dataset.suffix || "";
      let cur = 0;
      const step = Math.max(1, Math.ceil(target / 60));
      const tick = () => {
        cur = Math.min(target, cur + step);
        el.textContent = GV.fmt.n(cur) + suffix;
        if (cur < target) requestAnimationFrame(tick);
      };
      tick();
    });
  }

  /* --------------------------------------------------------- boot sequence */
  function boot() {
    initParticles();
    initNav();
    initReveal();
    hydrateSettings().then(() => {
      const page = document.body.dataset.page;
      if (page === "home" && GV.home) GV.home.init();
      if (page === "games" && GV.library) GV.library.init();
      if (page === "leaderboard" && GV.leaderboard) GV.leaderboard.init();
      if (page === "profile" && GV.profile) GV.profile.init();
      if (page === "settings" && GV.settingsPage) GV.settingsPage.init();
      animateCounters();
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
