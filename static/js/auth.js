/* ==========================================================================
   GAMEVERSE · auth forms (login + register)
   ========================================================================== */
(function () {
  "use strict";
  const GV = window.GV;
  const $ = (s, r) => (r || document).querySelector(s);

  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/;
  const USER_RE = /^[A-Za-z0-9_]{3,32}$/;
  const PASS_RE = /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/;

  function show(kind, msg) {
    const box = $("#alertBox");
    if (!box) return;
    box.hidden = !msg;
    box.textContent = msg || "";
    box.classList.toggle("ok", kind === "ok");
  }

  function fieldError(id, msg) {
    const input = $("#" + id);
    const err = $("#" + id + "Error");
    if (err) err.textContent = msg || "";
    if (input) input.classList.toggle("input-invalid", !!msg);
    return !msg;
  }

  function clearErrors() {
    ["username", "email", "password", "confirm", "confirmError"].forEach((id) => fieldError(id, ""));
    show(null, null);
  }

  function busy(on, label) {
    const btn = $("#submitBtn");
    if (!btn) return;
    btn.disabled = on;
    btn.innerHTML = on ? '<span class="spinner"></span> ' + (label || "Working…") : (btn.dataset.label || "Submit");
  }

  function redirectTo() {
    const params = new URLSearchParams(window.location.search);
    const next = params.get("next");
    if (next && next.startsWith("/") && !next.startsWith("//")) return next;
    return "/profile";
  }

  /* ------------------------------------------------------------ login */
  const loginForm = $("#loginForm");
  if (loginForm) {
    const btn = $("#submitBtn");
    if (btn) btn.dataset.label = btn.textContent;

    loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      clearErrors();
      const email = $("#email").value.trim();
      const password = $("#password").value;

      let ok = true;
      if (!EMAIL_RE.test(email)) ok = fieldError("email", "Enter a valid email address.") && ok;
      if (!password) ok = fieldError("password", "Password is required.") && ok;
      if (!ok) { GV.audio.play("wrong"); return; }

      busy(true, "Signing in…");
      const res = await GV.api.post("/api/login", { email, password });
      busy(false);

      if (res.ok) {
        GV.audio.play("win");
        GV.user = res.data.user;
        show("ok", res.data.message || "Signed in!");
        GV.toast("Welcome back", res.data.message || "Signed in successfully.", "success");
        setTimeout(() => (window.location.href = redirectTo()), 450);
      } else {
        GV.audio.play("wrong");
        const msg = (res.data && res.data.error) || "Sign in failed.";
        const field = res.data && res.data.field;
        if (field) fieldError(field, msg);
        show(null, msg);
      }
    });
  }

  /* --------------------------------------------------------- register */
  const regForm = $("#registerForm");
  if (regForm) {
    const btn = $("#submitBtn");
    if (btn) btn.dataset.label = btn.textContent;

    regForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      clearErrors();
      const username = $("#username").value.trim();
      const email = $("#email").value.trim();
      const password = $("#password").value;
      const confirm = $("#confirm").value;

      let ok = true;
      if (!USER_RE.test(username)) ok = fieldError("username", "3–32 characters (letters, numbers, _).") && ok;
      if (!EMAIL_RE.test(email)) ok = fieldError("email", "Enter a valid email address.") && ok;
      if (!PASS_RE.test(password)) ok = fieldError("password", "8+ characters with at least one letter and one number.") && ok;
      if (password !== confirm) ok = fieldError("confirm", "Passwords do not match.") && ok;
      if (!ok) { GV.audio.play("wrong"); return; }

      busy(true, "Creating account…");
      const res = await GV.api.post("/api/register", {
        username, email, password, confirm_password: confirm,
      });
      busy(false);

      if (res.ok) {
        GV.audio.play("unlock");
        GV.user = res.data.user;
        show("ok", res.data.message || "Account created!");
        GV.toast("Welcome to GameVerse!", res.data.message || "Account created.", "success", 5000);
        setTimeout(() => (window.location.href = redirectTo()), 700);
      } else {
        GV.audio.play("wrong");
        const msg = (res.data && res.data.error) || "Registration failed.";
        const field = res.data && res.data.field;
        if (field) fieldError(field, msg);
        show(null, msg);
      }
    });
  }
})();
