/* ==========================================================================
   GAMEVERSE · audio engine (Web Audio API)
   Everything is synthesised at runtime - no external audio files, no licensing
   issues, and nothing autoplays before the first user gesture.
   ========================================================================== */
(function () {
  "use strict";

  const GV = (window.GV = window.GV || {});

  const prefs = {
    masterEnabled: true,
    musicEnabled: true,
    sfxEnabled: true,
    master: 0.8,
    music: 0.45,
    sfx: 0.9,
  };

  let ctx = null;
  let masterGain = null;
  let musicGain = null;
  let sfxGain = null;
  let musicTimer = null;
  let musicStep = 0;
  let started = false;

  function ensureContext() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    masterGain = ctx.createGain();
    musicGain = ctx.createGain();
    sfxGain = ctx.createGain();
    musicGain.connect(masterGain);
    sfxGain.connect(masterGain);
    masterGain.connect(ctx.destination);
    applyGains();
    return ctx;
  }

  function applyGains() {
    if (!ctx) return;
    const m = prefs.masterEnabled ? prefs.master : 0;
    masterGain.gain.setTargetAtTime(m, ctx.currentTime, 0.02);
    musicGain.gain.setTargetAtTime(prefs.musicEnabled ? prefs.music : 0, ctx.currentTime, 0.02);
    sfxGain.gain.setTargetAtTime(prefs.sfxEnabled ? prefs.sfx : 0, ctx.currentTime, 0.02);
  }

  /** Must be called from a user gesture (click / keydown) once per session. */
  function unlock() {
    const c = ensureContext();
    if (!c) return;
    if (c.state === "suspended") c.resume();
    if (!started) { started = true; }
  }

  // ---------------------------------------------------------------- voices
  function tone({ freq = 440, end = null, dur = 0.15, type = "sine",
                  gain = 0.3, when = 0, dest = null, slide = false }) {
    if (!ctx) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (end && slide) osc.frequency.exponentialRampToValueAtTime(Math.max(1, end), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(dest || sfxGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noise({ dur = 0.2, gain = 0.25, when = 0, filterFreq = 1200, type = "lowpass", dest = null }) {
    if (!ctx) return;
    const t0 = ctx.currentTime + when;
    const frames = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filt = ctx.createBiquadFilter();
    filt.type = type;
    filt.frequency.value = filterFreq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filt); filt.connect(g); g.connect(dest || sfxGain);
    src.start(t0);
  }

  // --------------------------------------------------------------- effects
  const SFX = {
    click()    { tone({ freq: 660, dur: 0.06, type: "square", gain: 0.14 }); },
    hover()    { tone({ freq: 980, dur: 0.04, type: "sine", gain: 0.07 }); },
    start()    { [392, 523, 659, 784].forEach((f, i) =>
                   tone({ freq: f, dur: 0.16, type: "triangle", gain: 0.22, when: i * 0.075 })); },
    coin()     { tone({ freq: 988, dur: 0.09, type: "square", gain: 0.16 });
                 tone({ freq: 1319, dur: 0.2, type: "square", gain: 0.16, when: 0.07 }); },
    points()   { tone({ freq: 740, dur: 0.07, type: "triangle", gain: 0.16 });
                 tone({ freq: 1108, dur: 0.12, type: "triangle", gain: 0.14, when: 0.06 }); },
    eat()      { tone({ freq: 520, end: 880, dur: 0.1, type: "sawtooth", gain: 0.16, slide: true }); },
    hit()      { noise({ dur: 0.18, gain: 0.3, filterFreq: 900 });
                 tone({ freq: 180, end: 60, dur: 0.2, type: "square", gain: 0.2, slide: true }); },
    crash()    { noise({ dur: 0.5, gain: 0.35, filterFreq: 600 });
                 tone({ freq: 220, end: 40, dur: 0.55, type: "sawtooth", gain: 0.28, slide: true }); },
    shoot()    { tone({ freq: 880, end: 220, dur: 0.12, type: "sawtooth", gain: 0.14, slide: true }); },
    explode()  { noise({ dur: 0.35, gain: 0.3, filterFreq: 1500, type: "highpass" });
                 tone({ freq: 140, end: 50, dur: 0.3, type: "square", gain: 0.16, slide: true }); },
    flip()     { noise({ dur: 0.09, gain: 0.16, filterFreq: 2600, type: "bandpass" }); },
    match()    { tone({ freq: 660, dur: 0.1, type: "sine", gain: 0.2 });
                 tone({ freq: 880, dur: 0.16, type: "sine", gain: 0.18, when: 0.08 }); },
    wrong()    { tone({ freq: 240, dur: 0.16, type: "square", gain: 0.16 });
                 tone({ freq: 190, dur: 0.2, type: "square", gain: 0.14, when: 0.1 }); },
    win()      { [523, 659, 784, 1047, 1319].forEach((f, i) =>
                   tone({ freq: f, dur: 0.3, type: "triangle", gain: 0.24, when: i * 0.11 })); },
    lose()     { [440, 349, 262, 196].forEach((f, i) =>
                   tone({ freq: f, dur: 0.3, type: "sawtooth", gain: 0.18, when: i * 0.13 })); },
    draw()     { [392, 392].forEach((f, i) => tone({ freq: f, dur: 0.22, type: "triangle", gain: 0.18, when: i * 0.18 })); },
    powerup()  { [660, 880, 1100, 1320].forEach((f, i) =>
                   tone({ freq: f, dur: 0.1, type: "square", gain: 0.15, when: i * 0.05 })); },
    unlock()   { [784, 988, 1175, 1568].forEach((f, i) =>
                   tone({ freq: f, dur: 0.34, type: "sine", gain: 0.26, when: i * 0.1 })); },
    pause()    { tone({ freq: 440, end: 300, dur: 0.14, type: "sine", gain: 0.16, slide: true }); },
    levelup()  { [523, 659, 784, 1047].forEach((f, i) =>
                   tone({ freq: f, dur: 0.26, type: "triangle", gain: 0.24, when: i * 0.09 })); },
  };

  function play(name) {
    if (!prefs.masterEnabled || !prefs.sfxEnabled) return;
    unlock();
    const fn = SFX[name];
    if (fn) { try { fn(); } catch (e) { /* audio blocked */ } }
  }

  // ------------------------------------------------------- background music
  // A tiny 8-bit chord loop, scheduled with lookahead.
  const SCALE = [0, 3, 5, 7, 10, 12, 15];          // minor pentatonic
  const ROOT = 110;                                 // A2
  const BPM = 104;
  const STEP = 60 / BPM / 2;                        // eighth notes
  const PROGRESSION = [0, -4, -5, -2];              // i, VI, VII, IV in semitones

  function noteFreq(semi) { return ROOT * Math.pow(2, semi / 12); }

  function scheduleMusic() {
    if (!ctx || !prefs.musicEnabled || !prefs.masterEnabled) return;
    const t0 = ctx.currentTime + 0.06;
    const bar = Math.floor(musicStep / 8) % PROGRESSION.length;
    const root = PROGRESSION[bar];
    const stepInBar = musicStep % 8;

    // bass on every beat
    if (stepInBar % 2 === 0) {
      tone({ freq: noteFreq(root - 12), dur: STEP * 1.6, type: "triangle",
             gain: 0.4, when: 0, dest: musicGain });
    }
    // arpeggio
    const arpIndex = [0, 2, 4, 3, 2, 4, 5, 1][stepInBar];
    tone({ freq: noteFreq(root + SCALE[arpIndex % SCALE.length] + 12),
           dur: STEP * 0.9, type: "square", gain: 0.10, when: 0, dest: musicGain });
    // soft pad every bar
    if (stepInBar === 0) {
      [0, 7].forEach((iv) => tone({ freq: noteFreq(root + iv), dur: STEP * 7.5,
                                    type: "sine", gain: 0.09, when: 0, dest: musicGain }));
    }
    musicStep++;
  }

  function startMusic() {
    if (musicTimer || !prefs.musicEnabled) return;
    unlock();
    if (!ctx) return;
    musicTimer = setInterval(scheduleMusic, STEP * 1000);
    scheduleMusic();
  }

  function stopMusic() {
    if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
  }

  // ------------------------------------------------------------- public API
  GV.audio = {
    prefs,
    unlock,
    play,
    startMusic,
    stopMusic,
    get context() { return ctx; },

    setMaster(v) { prefs.master = clamp01(v); applyGains(); persist(); },
    setMusic(v)  { prefs.music = clamp01(v); applyGains(); persist();
                   if (prefs.musicEnabled && prefs.music > 0) startMusic(); else stopMusic(); },
    setSfx(v)    { prefs.sfx = clamp01(v); applyGains(); persist(); },

    toggleMaster() { prefs.masterEnabled = !prefs.masterEnabled; applyGains(); persist();
                     if (prefs.masterEnabled && prefs.musicEnabled) startMusic(); else stopMusic();
                     return prefs.masterEnabled; },
    toggleMusic() { prefs.musicEnabled = !prefs.musicEnabled; applyGains(); persist();
                    if (prefs.musicEnabled) startMusic(); else stopMusic();
                    return prefs.musicEnabled; },
    toggleSfx()   { prefs.sfxEnabled = !prefs.sfxEnabled; applyGains(); persist();
                    return prefs.sfxEnabled; },

    /** Merge settings coming from the server (or localStorage for guests). */
    hydrate(settings) {
      if (!settings) return;
      prefs.masterEnabled = settings.master_enabled !== false;
      prefs.musicEnabled = settings.music_enabled !== false;
      prefs.sfxEnabled = settings.sfx_enabled !== false;
      prefs.master = num(settings.master_volume, prefs.master);
      prefs.music = num(settings.music_volume, prefs.music);
      prefs.sfx = num(settings.sfx_volume, prefs.sfx);
      applyGains();
      if (prefs.musicEnabled && started) startMusic();
    },
    startMusicIfAllowed() { if (prefs.musicEnabled && prefs.master) startMusic(); },
  };

  function clamp01(v) { const n = parseFloat(v); return isNaN(n) ? 0 : Math.max(0, Math.min(1, n)); }
  function num(v, d) { const n = parseFloat(v); return isNaN(n) ? d : n; }

  function persist() {
    try { localStorage.setItem("gv_audio", JSON.stringify(prefs)); } catch (e) {}
  }

  // restore guest preferences immediately (localStorage only, no sensitive data)
  try {
    const saved = JSON.parse(localStorage.getItem("gv_audio") || "null");
    if (saved) Object.assign(prefs, saved);
  } catch (e) {}

  // unlock audio on the very first interaction anywhere on the page
  ["pointerdown", "keydown", "touchstart"].forEach((evt) => {
    window.addEventListener(evt, function once() {
      unlock();
      if (prefs.musicEnabled) startMusic();
      window.removeEventListener(evt, once);
    }, { once: true, passive: true });
  });
})();
