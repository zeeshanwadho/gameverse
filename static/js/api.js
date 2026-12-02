/* ==========================================================================
   GAMEVERSE · API client
   - wraps fetch with JSON handling, CSRF token and error normalisation
   ========================================================================== */
(function () {
  "use strict";

  const GV = (window.GV = window.GV || {});
  let csrfToken = null;

  function readCookie(name) {
    const match = document.cookie.match(new RegExp("(?:^|; )" + name + "=([^;]*)"));
    return match ? decodeURIComponent(match[1]) : null;
  }

  async function ensureCsrf() {
    if (csrfToken) return csrfToken;
    csrfToken = readCookie("csrf") || null;
    if (!csrfToken) {
      try {
        const res = await fetch("/api/csrf", { credentials: "same-origin" });
        const data = await res.json();
        csrfToken = data.csrf_token || null;
      } catch (e) { /* offline / dev */ }
    }
    return csrfToken;
  }

  /**
   * api(method, path, body)
   * returns { ok, status, data } and never throws on HTTP errors
   */
  async function api(method, path, body) {
    const opts = {
      method,
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    };
    if (body !== undefined && body !== null) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    if (method !== "GET" && method !== "HEAD") {
      const token = await ensureCsrf();
      if (token) opts.headers["X-CSRF-Token"] = token;
    }

    let res;
    try {
      res = await fetch(path, opts);
    } catch (err) {
      return { ok: false, status: 0, data: { error: "Network error - are you online?" } };
    }

    let data = {};
    try { data = await res.json(); } catch (e) { data = {}; }

    if (!res.ok && res.status === 403 && data.error && /csrf/i.test(data.error)) {
      csrfToken = null;
      const retryToken = await ensureCsrf();
      if (retryToken) {
        opts.headers["X-CSRF-Token"] = retryToken;
        res = await fetch(path, opts);
        try { data = await res.json(); } catch (e) { data = {}; }
      }
    }

    return { ok: res.ok, status: res.status, data };
  }

  const get = (p) => api("GET", p);
  const post = (p, b) => api("POST", p, b);
  const put = (p, b) => api("PUT", p, b);

  GV.api = { api, get, post, put, ensureCsrf,
    set csrf(token) { csrfToken = token; },
    get csrf() { return csrfToken; } };

  if (window.GV_USER) GV.user = window.GV_USER;
})();
