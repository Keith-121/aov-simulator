/* Lightweight Web Audio API sound effects (no external audio files needed) */
(function () {
  const STORAGE_KEY = "aov_sim_sfx_muted";
  let ctx = null;
  let muted = false;

  try {
    muted = localStorage.getItem(STORAGE_KEY) === "1";
  } catch (e) {
    muted = false;
  }

  function ensureContext() {
    if (muted) return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) {
      ctx = new AudioCtx();
    }
    if (ctx.state === "suspended") {
      ctx.resume().catch(function () {});
    }
    return ctx;
  }

  function tone(freq, duration, opts) {
    const ac = ensureContext();
    if (!ac) return;
    opts = opts || {};
    const now = ac.currentTime + (opts.delay || 0);
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = opts.type || "triangle";
    osc.frequency.setValueAtTime(freq, now);
    if (opts.endFreq) {
      osc.frequency.exponentialRampToValueAtTime(opts.endFreq, now + duration);
    }
    const peak = opts.gain || 0.11;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  window.AOV_SFX = {
    isMuted: function () {
      return muted;
    },
    setMuted: function (next) {
      muted = Boolean(next);
      try {
        localStorage.setItem(STORAGE_KEY, muted ? "1" : "0");
      } catch (e) {}
      return muted;
    },
    toggleMute: function () {
      return this.setMuted(!muted);
    },
    playClick: function () {
      tone(680, 0.06, { type: "triangle", endFreq: 420, gain: 0.06 });
    },
    playCorrect: function () {
      tone(523.25, 0.14, { type: "triangle", gain: 0.11 });
      tone(659.25, 0.16, { type: "triangle", delay: 0.09, gain: 0.12 });
      tone(783.99, 0.28, { type: "sine", delay: 0.18, gain: 0.11 });
    },
    playWrong: function () {
      tone(240, 0.16, { type: "sawtooth", endFreq: 185, gain: 0.07 });
      tone(190, 0.26, { type: "sawtooth", endFreq: 130, delay: 0.12, gain: 0.07 });
    },
    playBan: function () {
      tone(160, 0.22, { type: "sawtooth", endFreq: 68, gain: 0.1 });
      tone(110, 0.26, { type: "square", endFreq: 55, delay: 0.04, gain: 0.045 });
    },
    playPick: function () {
      tone(330, 0.14, { type: "triangle", gain: 0.09 });
      tone(493.88, 0.22, { type: "triangle", delay: 0.06, gain: 0.11 });
      tone(659.25, 0.34, { type: "sine", delay: 0.12, gain: 0.09 });
    },
    playFanfare: function () {
      tone(392.0, 0.18, { type: "triangle", gain: 0.1 });
      tone(523.25, 0.2, { type: "triangle", delay: 0.11, gain: 0.11 });
      tone(659.25, 0.22, { type: "triangle", delay: 0.22, gain: 0.11 });
      tone(783.99, 0.48, { type: "sine", delay: 0.33, gain: 0.12 });
    },
  };
})();
