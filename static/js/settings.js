/* ==========================================================================
   GAMEVERSE · settings page (audio, theme, profile, security)
   ========================================================================== */
(function () {
  "use strict";
  const GV = window.GV;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  let state = { theme: "neon", avatar: null };
  let saveTimer = null;

  function pct(v) { return Math.round((v || 0) * 100) + "%"; }

  function bindRange(id, labelId, setter) {
    const input = $("#" + id);
    input.addEventListener("input", () => {
      const v = input.value / 100;
      $("#" + labelId).textContent = input.value + "%";
      setter(v);
      clearTimeout(saveTimer);
      saveTimer = setTimeout(save, 500);
    });
  }

  function bindToggle(id, setter) {
    $("#" + id).addEventListener("change", (e) => {
      setter(e.target.checked);
      GV.audio.play("click");
      clearTimeout(saveTimer);
      saveTimer = setTimeout(save, 400);
    });
  }

  async function load() {
    const res = await GV.api.get("/api/settings");
    if (!res.ok) {
      GV.toast("Settings", "Could not load your settings.", "error");
      return;
    }
    const s = res.data.settings;
    state.theme = s.theme;

    $("#setMusic").checked = s.music_enabled;
    $("#setSfx").checked = s.sfx_enabled;
    $("#volMaster").value = Math.round(s.master_volume * 100);
    $("#volMusic").value = Math.round(s.music_volume * 100);
    $("#volSfx").value = Math.round(s.sfx_volume * 100);
    $("#volMasterVal").textContent = pct(s.master_volume);
    $("#volMusicVal").textContent = pct(s.music_volume);
    $("#volSfxVal").textContent = pct(s.sfx_volume);
    $("#setMotion").checked = !!s.reduced_motion;

    GV.audio.hydrate({
      master_enabled: true,
      music_enabled: s.music_enabled, sfx_enabled: s.sfx_enabled,
      master_volume: s.master_volume, music_volume: s.music_volume, sfx_volume: s.sfx_volume,
    });

    document.documentElement.dataset.theme = s.theme;
    document.body.classList.toggle("reduced_motion", !!s.reduced_motion);
    $$("#themeSwatches .swatch").forEach((b) =>
      b.classList.toggle("active", b.dataset.theme === s.theme));

    if (res.data.profile) {
      $("#setUsername").value = res.data.profile.username;
      state.avatar = res.data.profile.avatar;
      $$("#avatarPicker .avatar-opt").forEach((b) =>
        b.classList.toggle("active", b.dataset.avatar === state.avatar));
    }
  }

  async function save() {
    const payload = {
      music_enabled: $("#setMusic").checked,
      sfx_enabled: $("#setSfx").checked,
      master_volume: $("#volMaster").value / 100,
      music_volume: $("#volMusic").value / 100,
      sfx_volume: $("#volSfx").value / 100,
      theme: state.theme,
      reduced_motion: $("#setMotion").checked,
    };
    const res = await GV.api.put("/api/settings", payload);
    if (res.ok) GV.toast("Saved", "Your preferences were updated.", "success", 2200);
    else GV.toast("Not saved", (res.data && res.data.error) || "Something went wrong.", "error");
  }

  function init() {
    /* ---------------------------------------------------------- audio */
    bindRange("volMaster", "volMasterVal", (v) => GV.audio.setMaster(v));
    bindRange("volMusic", "volMusicVal", (v) => GV.audio.setMusic(v));
    bindRange("volSfx", "volSfxVal", (v) => GV.audio.setSfx(v));
    bindToggle("setMusic", (on) => { on ? GV.audio.startMusic() : GV.audio.stopMusic(); });
    bindToggle("setSfx", () => {});

    $("#testSound").addEventListener("click", () => { GV.audio.play("coin"); GV.audio.play("win"); });
    $("#testMusic").addEventListener("click", () => {
      const on = GV.audio.prefs.musicEnabled ? GV.audio.toggleMusic() : GV.audio.toggleMusic();
      GV.toast("Music", on ? "Background music on" : "Background music off", "info", 1800);
    });

    /* ---------------------------------------------------------- theme */
    $("#themeSwatches").addEventListener("click", (e) => {
      const sw = e.target.closest(".swatch");
      if (!sw) return;
      GV.audio.play("click");
      state.theme = sw.dataset.theme;
      document.documentElement.dataset.theme = state.theme;
      $$("#themeSwatches .swatch").forEach((b) => b.classList.toggle("active", b === sw));
      clearTimeout(saveTimer);
      saveTimer = setTimeout(save, 300);
    });

    $("#setMotion").addEventListener("change", (e) => {
      document.body.classList.toggle("reduced_motion", e.target.checked);
      clearTimeout(saveTimer);
      saveTimer = setTimeout(save, 400);
    });

    /* --------------------------------------------------------- avatar */
    $("#avatarPicker").addEventListener("click", (e) => {
      const opt = e.target.closest(".avatar-opt");
      if (!opt) return;
      GV.audio.play("click");
      state.avatar = opt.dataset.avatar;
      $$("#avatarPicker .avatar-opt").forEach((b) => b.classList.toggle("active", b === opt));
    });

    /* -------------------------------------------------------- profile */
    $("#profileForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      $("#setUsernameError").textContent = "";
      const res = await GV.api.put("/api/profile", {
        username: $("#setUsername").value.trim(),
        avatar: state.avatar,
      });
      if (res.ok) {
        GV.audio.play("win");
        GV.toast("Profile updated", res.data.message, "success");
      } else {
        GV.audio.play("wrong");
        const f = res.data.field;
        if (f === "username") $("#setUsernameError").textContent = res.data.error;
        GV.toast("Not saved", res.data.error, "error");
      }
    });

    /* ------------------------------------------------------- password */
    $("#passwordForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      $("#curPassError").textContent = "";
      $("#newPassError").textContent = "";
      const res = await GV.api.put("/api/password", {
        current_password: $("#curPass").value,
        new_password: $("#newPass").value,
      });
      if (res.ok) {
        GV.audio.play("unlock");
        GV.toast("Password changed", res.data.message, "success");
        $("#curPass").value = ""; $("#newPass").value = "";
      } else {
        GV.audio.play("wrong");
        if (res.data.field === "current_password") $("#curPassError").textContent = res.data.error;
        else $("#newPassError").textContent = res.data.error;
      }
    });

    /* --------------------------------------------------------- logout */
    $("#setLogout").addEventListener("click", async () => {
      const res = await GV.api.post("/api/logout");
      if (res.ok) { GV.toast("Signed out", "See you soon!", "success"); setTimeout(() => (window.location.href = "/"), 450); }
    });

    load();
  }

  GV.settingsPage = { init };
})();
