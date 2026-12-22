/* ============================================================================
 * REVERENCE — Audio & Visual Rendering Engine (audio_render.js)
 * Strictly inanimate sprites (ZERO humans/animals/faces/eyes/skulls/humanoids).
 * Strictly instrument-free Web Audio API synthesis (environmental + percussive).
 * Attaches to window.REV.SoundEngine and window.REV.Renderer.
 * ============================================================================ */
(function (global) {
  'use strict';

  var REV = (global.REV = global.REV || {});

  /* --------------------------------------------------------------------------
   * Shared Utilities
   * -------------------------------------------------------------------------- */
  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function tileHash(x, y) {
    var h = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }

  function hexToRgba(hex, alpha) {
    if (!hex || typeof hex !== 'string') return 'rgba(200,200,210,' + alpha + ')';
    if (hex.indexOf('rgb') === 0) return hex;
    var c = hex.replace('#', '');
    if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
    var n = parseInt(c, 16);
    if (isNaN(n)) return 'rgba(200,200,210,' + alpha + ')';
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + alpha + ')';
  }

  /* ==========================================================================
   * 1. SOUND ENGINE — 100% Instrument-Free Web Audio API Synthesis
   * ========================================================================== */
  function SoundEngine() {
    this.ctx = null;
    this.master = null;
    this.compressor = null;
    this.sfxBus = null;
    this.ambBus = null;
    this.noiseBuffer = null;
    this.muted = false;
    this.hapticsEnabled = true;
    this.ambType = null;
    this.ambIntensity = 0;
    this.ambNodes = null;
    this.pulseTimer = 0;
    this.pulseStep = 0;
    this.creakTimer = 0;
  }

  SoundEngine.prototype.init = function () {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        try {
          this.ctx.resume();
        } catch (_) {}
      }
      return true;
    }
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return false;
    try {
      this.ctx = new AC();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.003;
      this.compressor.release.value = 0.16;

      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.85;

      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = 0.9;

      this.ambBus = this.ctx.createGain();
      this.ambBus.gain.value = 0.42;

      this.sfxBus.connect(this.compressor);
      this.ambBus.connect(this.compressor);
      this.compressor.connect(this.master);
      this.master.connect(this.ctx.destination);

      this._createNoiseBuffer();
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(function () {});
      }
      if (this.ambType) {
        var t = this.ambType;
        var inten = this.ambIntensity;
        this.ambType = null;
        this.setAmbient(t, inten);
      }
      return true;
    } catch (_) {
      return false;
    }
  };

  SoundEngine.prototype._createNoiseBuffer = function () {
    if (!this.ctx) return;
    var sr = this.ctx.sampleRate;
    var len = sr * 2;
    var buf = this.ctx.createBuffer(1, len, sr);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  };

  SoundEngine.prototype.setMuted = function (bool) {
    this.muted = !!bool;
    if (this.master && this.ctx) {
      var now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.85, now, 0.03);
    }
  };

  SoundEngine.prototype.setHaptics = function (bool) {
    this.hapticsEnabled = !!bool;
  };

  SoundEngine.prototype._vibrate = function (pattern) {
    if (!this.hapticsEnabled || this.muted) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch (_) {}
    }
  };

  SoundEngine.prototype._stopAmbient = function () {
    if (!this.ambNodes) return;
    var nodes = this.ambNodes;
    this.ambNodes = null;
    try {
      if (nodes.gain && this.ctx) {
        var now = this.ctx.currentTime;
        nodes.gain.gain.cancelScheduledValues(now);
        nodes.gain.gain.setTargetAtTime(0.0001, now, 0.08);
      }
      setTimeout(function () {
        for (var i = 0; i < nodes.sources.length; i++) {
          try {
            nodes.sources[i].stop();
            nodes.sources[i].disconnect();
          } catch (_) {}
        }
        if (nodes.gain) {
          try {
            nodes.gain.disconnect();
          } catch (_) {}
        }
      }, 320);
    } catch (_) {}
  };

  SoundEngine.prototype.setAmbient = function (type, intensity) {
    var inten = intensity === undefined ? 0.55 : clamp(intensity, 0, 1);
    if (this.ambType === type && this.ambNodes && this.ctx) {
      this.ambIntensity = inten;
      this.ambNodes.gain.gain.setTargetAtTime(inten * 0.45, this.ctx.currentTime, 0.2);
      return;
    }
    this.ambType = type || null;
    this.ambIntensity = inten;
    this._stopAmbient();
    if (!type || !this.ctx || !this.noiseBuffer) return;

    var ctx = this.ctx;
    var now = ctx.currentTime;
    var groupGain = ctx.createGain();
    groupGain.gain.setValueAtTime(0.0001, now);
    groupGain.gain.linearRampToValueAtTime(Math.max(0.001, inten * 0.45), now + 0.6);
    groupGain.connect(this.ambBus);

    var sources = [];
    var makeNoiseLayer = function (filterType, freq, Q, vol, lfoRate, lfoDepth, lfoTarget) {
      var src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      var flt = ctx.createBiquadFilter();
      flt.type = filterType;
      flt.frequency.value = freq;
      flt.Q.value = Q;
      var g = ctx.createGain();
      g.gain.value = vol;
      src.connect(flt);
      flt.connect(g);
      g.connect(groupGain);
      src.start(now + Math.random() * 0.2);
      sources.push(src);

      if (lfoRate && lfoDepth) {
        var lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = lfoRate;
        var lfoGain = ctx.createGain();
        lfoGain.gain.value = lfoDepth;
        lfo.connect(lfoGain);
        if (lfoTarget === 'gain') {
          lfoGain.connect(g.gain);
        } else {
          lfoGain.connect(flt.frequency);
        }
        lfo.start(now);
        sources.push(lfo);
      }
    }.bind(this);

    if (type === 'rain') {
      // Rain hammering iron roofs + distant low atmospheric draft
      makeNoiseLayer('bandpass', 2700, 0.7, 0.36, 0.17, 380, 'freq');
      makeNoiseLayer('highpass', 4800, 0.5, 0.16, 0.29, 0.04, 'gain');
      makeNoiseLayer('lowpass', 150, 0.8, 0.38, 0.08, 35, 'freq');
    } else if (type === 'wind') {
      // Howling stone-arch drafts
      makeNoiseLayer('bandpass', 340, 4.2, 0.34, 0.13, 140, 'freq');
      makeNoiseLayer('bandpass', 760, 5.0, 0.18, 0.19, 240, 'freq');
      makeNoiseLayer('lowpass', 130, 0.7, 0.28, 0.07, 0.08, 'gain');
    } else if (type === 'foundry') {
      // Roaring furnace draft + forge fire crackle
      makeNoiseLayer('lowpass', 170, 1.1, 0.55, 0.22, 45, 'freq');
      makeNoiseLayer('bandpass', 1450, 2.2, 0.22, 3.8, 0.09, 'gain');
      makeNoiseLayer('highpass', 3600, 0.8, 0.11, 6.2, 0.05, 'gain');
    } else if (type === 'belfry') {
      // High tower wind + hollow bronze air resonance
      makeNoiseLayer('bandpass', 520, 4.6, 0.28, 0.15, 160, 'freq');
      makeNoiseLayer('bandpass', 1180, 6.5, 0.12, 0.24, 210, 'freq');
      makeNoiseLayer('lowpass', 120, 0.9, 0.25, 0.09, 25, 'freq');
    } else if (type === 'sanctum') {
      // Cavernous echoing stone draft
      makeNoiseLayer('bandpass', 210, 5.2, 0.38, 0.09, 55, 'freq');
      makeNoiseLayer('bandpass', 430, 6.0, 0.18, 0.14, 90, 'freq');
      makeNoiseLayer('lowpass', 95, 0.8, 0.34, 0.06, 0.07, 'gain');
    } else if (type === 'astral') {
      // High ethereal void-wind shimmer (pure filtered air)
      makeNoiseLayer('bandpass', 1380, 7.5, 0.16, 0.11, 280, 'freq');
      makeNoiseLayer('bandpass', 2640, 8.0, 0.09, 0.17, 360, 'freq');
      makeNoiseLayer('lowpass', 140, 0.8, 0.26, 0.05, 30, 'freq');
    } else {
      makeNoiseLayer('bandpass', 400, 3.0, 0.22, 0.12, 100, 'freq');
    }

    this.ambNodes = { gain: groupGain, sources: sources };
  };

  SoundEngine.prototype._noiseBurst = function (dur, filterType, fStart, fEnd, Q, vol, delay) {
    if (!this.ctx || !this.noiseBuffer) return;
    var ctx = this.ctx;
    var t0 = ctx.currentTime + (delay || 0);
    var src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    var flt = ctx.createBiquadFilter();
    flt.type = filterType || 'bandpass';
    flt.frequency.setValueAtTime(Math.max(20, fStart), t0);
    if (fEnd && fEnd !== fStart) {
      flt.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), t0 + dur);
    }
    flt.Q.value = Q || 1.2;

    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + Math.min(0.012, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(flt);
    flt.connect(g);
    g.connect(this.sfxBus);
    src.start(t0, Math.random() * 1.4, dur + 0.03);
  };

  SoundEngine.prototype._metallicClang = function (baseFreq, dur, vol, ratios, delay) {
    if (!this.ctx) return;
    var ctx = this.ctx;
    var t0 = ctx.currentTime + (delay || 0);
    // Inharmonic metallic modal ratios (non-musical steel/bronze/anvil partials)
    var r = ratios || [1.0, 1.47, 2.09, 2.76, 3.63];
    for (var i = 0; i < r.length; i++) {
      var osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      var freq = baseFreq * r[i];
      if (freq > 14000) continue;
      osc.frequency.setValueAtTime(freq, t0);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.992, t0 + dur);

      var g = ctx.createGain();
      var partVol = (vol / (i * 0.75 + 1)) * 0.45;
      var partDur = dur / (1 + i * 0.28);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(partVol, t0 + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + partDur);

      osc.connect(g);
      g.connect(this.sfxBus);
      osc.start(t0);
      osc.stop(t0 + partDur + 0.02);
    }
  };

  SoundEngine.prototype._impactThud = function (startHz, endHz, dur, vol, delay) {
    if (!this.ctx) return;
    var ctx = this.ctx;
    var t0 = ctx.currentTime + (delay || 0);
    var osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(18, endHz), t0 + dur);

    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  };

  SoundEngine.prototype.updateCombatPulse = function (inCombat, bossActive, dt) {
    if (!this.ctx || this.muted) return;
    var stepDt = clamp(dt || 0.016, 0, 0.1);

    // Subtle mechanical creak in belfry ambient
    if (this.ambType === 'belfry') {
      this.creakTimer -= stepDt;
      if (this.creakTimer <= 0) {
        this.creakTimer = 2.4 + Math.random() * 2.8;
        this._noiseBurst(0.09, 'bandpass', 920, 640, 8.0, 0.045);
      }
    }

    if (!inCombat && !bossActive) {
      this.pulseTimer = Math.max(0, this.pulseTimer - stepDt * 0.5);
      return;
    }

    var beatDur = bossActive ? 0.46 : 0.56;
    this.pulseTimer -= stepDt;
    if (this.pulseTimer > 0) return;
    this.pulseTimer += beatDur;

    var step = this.pulseStep % 4;
    this.pulseStep++;

    // Strictly percussive distant frame-drum + forge-anvil pulse (zero melody)
    if (step === 0) {
      this._impactThud(bossActive ? 88 : 74, 34, 0.24, bossActive ? 0.24 : 0.14);
      this._noiseBurst(0.09, 'lowpass', 240, 90, 0.9, bossActive ? 0.12 : 0.07);
      if (bossActive) {
        // Distant muffled forge anvil strike
        this._metallicClang(390, 0.36, 0.12, [1.0, 1.53, 2.27]);
      }
    } else if (step === 2) {
      this._impactThud(bossActive ? 78 : 66, 36, 0.18, bossActive ? 0.18 : 0.1);
      this._noiseBurst(0.06, 'bandpass', 1800, 1100, 2.0, bossActive ? 0.06 : 0.035);
    } else if (bossActive && step === 3) {
      // Subtle iron chain rattle anticipation
      this._noiseBurst(0.07, 'highpass', 3200, 4600, 1.5, 0.055);
      this._metallicClang(1150, 0.09, 0.04, [1.0, 1.71]);
    }
  };

  SoundEngine.prototype.play = function (sfxName, opts) {
    if (this.muted) return;
    if (!this.ctx) {
      if (!this.init()) return;
    }
    if (!this.ctx || this.ctx.state === 'suspended') {
      try {
        this.ctx && this.ctx.resume();
      } catch (_) {}
    }
    var o = opts || {};
    var pitch = o.pitch || (0.94 + Math.random() * 0.12);
    var vol = o.volume !== undefined ? o.volume : 1.0;

    switch (sfxName) {
      case 'slash':
        this._noiseBurst(0.11, 'bandpass', 2200 * pitch, 520 * pitch, 1.6, 0.28 * vol);
        this._metallicClang(1480 * pitch, 0.09, 0.12 * vol, [1.0, 1.61, 2.38]);
        break;

      case 'heavy_slash':
        this._noiseBurst(0.22, 'bandpass', 1100 * pitch, 210 * pitch, 1.1, 0.38 * vol);
        this._impactThud(140, 48, 0.14, 0.22 * vol);
        this._metallicClang(640 * pitch, 0.22, 0.2 * vol, [1.0, 1.44, 2.13]);
        this._vibrate(14);
        break;

      case 'crit':
        this._metallicClang(1650 * pitch, 0.26, 0.34 * vol, [1.0, 1.41, 2.18, 3.07]);
        this._noiseBurst(0.08, 'highpass', 3800, 1900, 1.2, 0.22 * vol);
        this._impactThud(190, 55, 0.1, 0.2 * vol);
        this._vibrate([14, 18, 22]);
        break;

      case 'parry':
        var comboBoost = 1 + clamp((o.combo || 0) * 0.06, 0, 0.42);
        this._metallicClang(1280 * comboBoost, 0.48, 0.42 * vol, [1.0, 1.47, 2.09, 2.86, 3.74]);
        this._noiseBurst(0.12, 'bandpass', 4200, 1800, 1.4, 0.22 * vol);
        this._impactThud(220, 70, 0.08, 0.24 * vol);
        this._vibrate([18, 14, 30]);
        break;

      case 'dash':
        this._noiseBurst(0.16, 'bandpass', 950, 2400, 1.3, 0.26 * vol);
        this._noiseBurst(0.18, 'highpass', 2600, 1200, 0.8, 0.14 * vol, 0.02);
        break;

      case 'perfect_dash':
        this._noiseBurst(0.18, 'bandpass', 1200, 3200, 1.5, 0.24 * vol);
        this._metallicClang(1840, 0.34, 0.26 * vol, [1.0, 1.58, 2.41]);
        this._vibrate([10, 16, 12]);
        break;

      case 'jump':
        this._noiseBurst(0.1, 'bandpass', 620 * pitch, 1450 * pitch, 1.4, 0.18 * vol);
        this._metallicClang(1320 * pitch, 0.06, 0.06 * vol, [1.0, 1.72]);
        break;

      case 'wall_impale':
        this._impactThud(160, 52, 0.09, 0.22 * vol);
        this._noiseBurst(0.1, 'bandpass', 2600, 900, 2.2, 0.22 * vol);
        this._metallicClang(1080 * pitch, 0.16, 0.18 * vol, [1.0, 1.52, 2.34]);
        this._vibrate(10);
        break;

      case 'plunge':
        this._impactThud(170, 28, 0.32, 0.48 * vol);
        this._noiseBurst(0.28, 'lowpass', 900, 140, 0.9, 0.38 * vol);
        this._metallicClang(440, 0.32, 0.26 * vol, [1.0, 1.39, 2.04, 2.91]);
        this._vibrate(32);
        break;

      case 'hit_metal':
        this._metallicClang(920 * pitch, 0.16, 0.26 * vol, [1.0, 1.49, 2.21, 3.12]);
        this._noiseBurst(0.05, 'bandpass', 2800, 1200, 1.5, 0.16 * vol);
        this._vibrate(8);
        break;

      case 'shatter':
        this._impactThud(150, 34, 0.24, 0.36 * vol);
        this._noiseBurst(0.26, 'highpass', 2400, 6200, 0.8, 0.34 * vol);
        this._metallicClang(2100 * pitch, 0.24, 0.28 * vol, [1.0, 1.33, 1.87, 2.61]);
        this._metallicClang(1420 * pitch, 0.19, 0.2 * vol, [1.0, 1.67, 2.49], 0.04);
        this._vibrate([22, 14, 28]);
        break;

      case 'cinder':
        this._noiseBurst(0.26, 'bandpass', 680, 1900, 1.1, 0.28 * vol);
        this._noiseBurst(0.22, 'highpass', 3400, 5200, 1.5, 0.16 * vol, 0.03);
        break;

      case 'quench':
        this._noiseBurst(0.24, 'highpass', 4200, 1600, 1.2, 0.26 * vol);
        this._metallicClang(2450 * pitch, 0.22, 0.22 * vol, [1.0, 1.29, 1.94]);
        break;

      case 'voltaic':
        this._noiseBurst(0.12, 'bandpass', 4800, 1400, 3.0, 0.3 * vol);
        this._noiseBurst(0.09, 'highpass', 5600, 2200, 2.0, 0.22 * vol, 0.05);
        this._metallicClang(1920 * pitch, 0.11, 0.16 * vol, [1.0, 1.83, 2.97]);
        break;

      case 'corrode':
        this._noiseBurst(0.28, 'bandpass', 3100, 1800, 2.4, 0.22 * vol);
        this._noiseBurst(0.18, 'highpass', 4400, 2800, 1.8, 0.14 * vol, 0.06);
        break;

      case 'recruit':
        this._metallicClang(520, 0.85, 0.32 * vol, [1.0, 1.48, 2.11, 2.89]);
        this._metallicClang(1040, 0.42, 0.18 * vol, [1.0, 1.62], 0.06);
        this._vibrate([15, 25, 18]);
        break;

      case 'virtue':
        this._impactThud(110, 44, 0.28, 0.26 * vol);
        this._metallicClang(660, 0.72, 0.3 * vol, [1.0, 1.43, 2.07, 2.96]);
        this._noiseBurst(0.24, 'bandpass', 1800, 3600, 2.2, 0.14 * vol);
        this._vibrate([12, 20, 24]);
        break;

      case 'boss_bell':
        // Colossal cathedral bronze bell toll + iron chain rattle
        this._metallicClang(118, 2.2, 0.55 * vol, [1.0, 1.46, 2.04, 2.79, 3.68, 4.92]);
        this._impactThud(96, 32, 0.45, 0.34 * vol);
        this._noiseBurst(0.28, 'bandpass', 2400, 1200, 1.6, 0.18 * vol, 0.04);
        this._vibrate([35, 30, 45]);
        break;

      case 'hurt':
        this._impactThud(145, 36, 0.22, 0.42 * vol);
        this._metallicClang(480 * pitch, 0.18, 0.26 * vol, [1.0, 1.37, 2.19]);
        this._noiseBurst(0.14, 'lowpass', 1200, 280, 1.0, 0.26 * vol);
        this._vibrate(38);
        break;

      case 'death':
        this._impactThud(115, 24, 0.55, 0.46 * vol);
        this._metallicClang(310, 1.1, 0.34 * vol, [1.0, 1.41, 2.03, 2.74]);
        this._noiseBurst(0.45, 'highpass', 1800, 520, 1.1, 0.28 * vol, 0.06);
        this._vibrate([50, 35, 70]);
        break;

      case 'ui_tap':
        this._noiseBurst(0.032, 'bandpass', 1650 * pitch, 980 * pitch, 2.8, 0.18 * vol);
        this._impactThud(280, 110, 0.025, 0.1 * vol);
        break;

      case 'flask':
        this._noiseBurst(0.18, 'bandpass', 1100, 2600, 1.8, 0.22 * vol);
        this._metallicClang(960, 0.32, 0.2 * vol, [1.0, 1.54, 2.31], 0.05);
        this._vibrate([12, 16, 12]);
        break;

      default:
        this._noiseBurst(0.05, 'bandpass', 1200, 800, 1.8, 0.12 * vol);
        break;
    }
  };

  /* ==========================================================================
   * 2. COSMETICS PALETTES & MODULAR SWORD DEFINITIONS
   * ========================================================================== */
  var METAL_STYLES = {
    steel: { base: '#cfd7e2', hi: '#f2f6fb', dark: '#5e6b7c', edge: '#ffffff', pattern: 'none' },
    forged_steel: { base: '#cfd7e2', hi: '#f2f6fb', dark: '#5e6b7c', edge: '#ffffff', pattern: 'none' },
    damascus: { base: '#9ea8b8', hi: '#dce4ef', dark: '#465060', edge: '#eef4ff', pattern: 'damascus' },
    ripple_damascus: { base: '#9ea8b8', hi: '#dce4ef', dark: '#465060', edge: '#eef4ff', pattern: 'damascus' },
    obsidian: { base: '#24222c', hi: '#4b455b', dark: '#0e0d12', edge: '#ff7838', pattern: 'obsidian' },
    volcanic_obsidian: { base: '#24222c', hi: '#4b455b', dark: '#0e0d12', edge: '#ff7838', pattern: 'obsidian' },
    kintsugi: { base: '#3d414b', hi: '#6a7080', dark: '#1e2027', edge: '#f6c85f', pattern: 'kintsugi' },
    gilded_kintsugi: { base: '#3d414b', hi: '#6a7080', dark: '#1e2027', edge: '#f6c85f', pattern: 'kintsugi' },
    silver: { base: '#dde9f8', hi: '#ffffff', dark: '#7c96b8', edge: '#c6e8ff', pattern: 'silver' },
    moonlit_silver: { base: '#dde9f8', hi: '#ffffff', dark: '#7c96b8', edge: '#c6e8ff', pattern: 'silver' },
    ruin_iron: { base: '#6f6762', hi: '#9e9289', dark: '#38322f', edge: '#c5996c', pattern: 'ruin' },
    weathered_ruin: { base: '#6f6762', hi: '#9e9289', dark: '#38322f', edge: '#c5996c', pattern: 'ruin' }
  };

  var RIBBON_STYLES = {
    crimson: { main: '#b82534', hi: '#e34857', dark: '#6d121c', twin: false },
    tattered_crimson: { main: '#b82534', hi: '#e34857', dark: '#6d121c', twin: false },
    ivory: { main: '#e6dfd0', hi: '#fffcf5', dark: '#9c927d', twin: false },
    ivory_silk: { main: '#e6dfd0', hi: '#fffcf5', dark: '#9c927d', twin: false },
    gold: { main: '#d9a43b', hi: '#ffe082', dark: '#7d5614', twin: false },
    burnished_gold: { main: '#d9a43b', hi: '#ffe082', dark: '#7d5614', twin: false },
    indigo: { main: '#3c488f', hi: '#6e7ee0', dark: '#1c214a', twin: false },
    midnight_indigo: { main: '#3c488f', hi: '#6e7ee0', dark: '#1c214a', twin: false },
    ember: { main: '#3c2e2b', hi: '#ff7a2e', dark: '#1d1514', twin: false, glowTip: '#ff9442' },
    ember_cloth: { main: '#3c2e2b', hi: '#ff7a2e', dark: '#1d1514', twin: false, glowTip: '#ff9442' },
    twin: { main: '#a82b3a', hi: '#f0b85c', dark: '#5e141f', twin: true },
    twin_pennant: { main: '#a82b3a', hi: '#f0b85c', dark: '#5e141f', twin: true }
  };

  var TRAIL_STYLES = {
    steel: { inner: '#ffffff', mid: '#c6d8ee', outer: 'rgba(140,175,215,0.22)' },
    ember: { inner: '#fff3c4', mid: '#ff7b29', outer: 'rgba(220,62,20,0.28)' },
    cobalt: { inner: '#e8fcff', mid: '#48b8ff', outer: 'rgba(42,102,255,0.28)' },
    frost: { inner: '#f4ffff', mid: '#8ceaff', outer: 'rgba(92,200,235,0.26)' },
    ink_gold: { inner: '#ffe082', mid: '#d49a2a', outer: 'rgba(20,18,26,0.55)' }
  };

  function resolveCosmeticId(val, fallback) {
    if (!val) return fallback;
    if (typeof val === 'string') return val.toLowerCase();
    if (typeof val === 'object' && val.id) return String(val.id).toLowerCase();
    return fallback;
  }

  function resolveMetal(cos) {
    var id = resolveCosmeticId(cos && cos.metal, 'steel');
    if (METAL_STYLES[id]) return METAL_STYLES[id];
    if (cos && cos.metal && cos.metal.colors) {
      return {
        base: cos.metal.colors[0] || '#cfd7e2',
        hi: cos.metal.colors[1] || '#f2f6fb',
        dark: cos.metal.colors[2] || '#5e6b7c',
        edge: cos.metal.colors[1] || '#ffffff',
        pattern: 'none'
      };
    }
    return METAL_STYLES.steel;
  }

  function resolveRibbon(cos) {
    var id = resolveCosmeticId(cos && cos.ribbon, 'crimson');
    if (RIBBON_STYLES[id]) return RIBBON_STYLES[id];
    return RIBBON_STYLES.crimson;
  }

  function resolveTrail(cos) {
    var id = resolveCosmeticId(cos && cos.trail, 'steel');
    if (TRAIL_STYLES[id]) return TRAIL_STYLES[id];
    return TRAIL_STYLES.steel;
  }

  /* ==========================================================================
   * 3. RENDERER — Pixel-Craft 2D + Dynamic Lighting + 5-Layer Modular Sword
   * ========================================================================== */
  function Renderer(canvas) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d', { alpha: false }) : null;
    this.dpr = 1;
    this.w = 960;
    this.h = 540;
    this.time = 0;

    // 6-segment Verlet cloth chain for player pommel ribbon
    this.ribbonNodes = this._createRibbonChain(0, 0, 6);
    this.ribbonInit = false;

    // Dynamic blade slash trail history (Layer 0)
    this.trailHistory = [];
    this.afterimages = [];

    // Pre-seeded ambient weather particles
    this.ambientMotes = [];
    for (var i = 0; i < 85; i++) {
      this.ambientMotes.push({
        x: Math.random(),
        y: Math.random(),
        z: 0.35 + Math.random() * 0.65,
        s: 1 + Math.random() * 2.2,
        ph: Math.random() * Math.PI * 2
      });
    }

    if (canvas) this.resize();
  }

  Renderer.prototype._createRibbonChain = function (x, y, count) {
    var arr = [];
    for (var i = 0; i < count; i++) {
      arr.push({ x: x - i * 5, y: y + i * 2, ox: x - i * 5, oy: y + i * 2 });
    }
    return arr;
  };

  Renderer.prototype.resize = function () {
    if (!this.canvas) return;
    var rect = this.canvas.getBoundingClientRect ? this.canvas.getBoundingClientRect() : null;
    var cssW = (rect && rect.width > 10 ? rect.width : global.innerWidth) || 960;
    var cssH = (rect && rect.height > 10 ? rect.height : global.innerHeight) || 540;
    this.dpr = Math.min(global.devicePixelRatio || 1, 2);
    var pw = Math.max(1, Math.floor(cssW * this.dpr));
    var ph = Math.max(1, Math.floor(cssH * this.dpr));
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
    this.w = cssW;
    this.h = cssH;
    if (this.ctx) {
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.ctx.imageSmoothingEnabled = false;
    }
  };

  /* --------------------------------------------------------------------------
   * Main Render Entry Point
   * -------------------------------------------------------------------------- */
  Renderer.prototype.render = function (state, dt) {
    if (!this.ctx || !state) return;
    var stepDt = clamp(dt || 0.016, 0.001, 0.05);
    this.time = state.time !== undefined ? state.time : this.time + stepDt;

    // Auto-sync canvas size if viewport changed
    if (this.canvas && this.canvas.clientWidth > 10) {
      if (Math.abs(this.canvas.clientWidth - this.w) > 2 || Math.abs(this.canvas.clientHeight - this.h) > 2) {
        this.resize();
      }
    }

    var ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;

    var biome = state.biome || {};
    var pal = biome.palette || {
      skyTop: '#0e1320',
      skyBot: '#1d2638',
      stone: '#2b3140',
      stoneHi: '#48536a',
      accent: '#d9534f',
      fog: '#263147',
      water: '#1c425c'
    };

    var cam = state.camera || { x: 0, y: 0, zoom: 1 };
    var targetWorldH = 410;
    var viewScale = clamp(this.h / targetWorldH, 0.62, 1.45);
    var totalScale = viewScale * (cam.zoom || 1);
    this.viewScale = viewScale;
    this.worldViewW = this.w / totalScale;
    this.worldViewH = this.h / totalScale;

    var shake = state.screenShake || 0;
    var shakeX = shake > 0.1 ? (Math.random() * 2 - 1) * shake : 0;
    var shakeY = shake > 0.1 ? (Math.random() * 2 - 1) * shake : 0;

    var camX = (cam.x || 0) + shakeX;
    var camY = (cam.y || 0) + shakeY;

    // 1. Parallax Biome Background
    this._drawParallaxBackground(ctx, biome, pal, camX, camY, stepDt);

    // World Space Transform (adaptive Dead Cells camera scaling)
    ctx.save();
    ctx.scale(totalScale, totalScale);
    ctx.translate(-Math.round(camX), -Math.round(camY));

    var lightSources = [];

    // 2. World Tiles & Environmental Hazards
    if (state.world) {
      this._drawWorld(ctx, state.world, pal, camX, camY, lightSources);
    }

    // 3. Interactables (Shrines, Pedestals, Anvils, Gates, Monument)
    if (state.interactables && state.interactables.length) {
      for (var ii = 0; ii < state.interactables.length; ii++) {
        this._drawInteractable(ctx, state.interactables[ii], pal, lightSources);
      }
    }

    // 4. Deployables (Braziers, Voltaic Spires, Wards, Caltrops, Pitch Pools)
    if (state.deployables && state.deployables.length) {
      for (var di = 0; di < state.deployables.length; di++) {
        this._drawDeployable(ctx, state.deployables[di], lightSources);
      }
    }

    // 5. Pickups (Ember Shards, Gold, Flasks, Blueprints)
    if (state.pickups && state.pickups.length) {
      for (var pi = 0; pi < state.pickups.length; pi++) {
        this._drawPickup(ctx, state.pickups[pi], lightSources);
      }
    }

    // 6. Enemies (8 Non-Living Archetypes)
    if (state.enemies && state.enemies.length) {
      for (var ei = 0; ei < state.enemies.length; ei++) {
        var en = state.enemies[ei];
        if (!en || en.dead || en.hp <= 0) continue;
        this._drawEnemy(ctx, en, lightSources);
      }
    }

    // 7. Boss (5 Architectural / Relic Titans)
    if (state.boss && !state.boss.dead && (state.boss.hp === undefined || state.boss.hp > 0)) {
      this._drawBoss(ctx, state.boss, lightSources);
    }

    // 8. Player (5-Layer Modular Sword + Verlet Ribbon + Orbiting Relics)
    if (state.player) {
      this._drawPlayer(ctx, state.player, stepDt, lightSources);
    }

    // 9. Slash Arcs
    if (state.slashArcs && state.slashArcs.length) {
      for (var si = 0; si < state.slashArcs.length; si++) {
        this._drawSlashArc(ctx, state.slashArcs[si], state.player && state.player.cosmetics);
      }
    }

    // 10. Projectiles
    if (state.projectiles && state.projectiles.length) {
      for (var pri = 0; pri < state.projectiles.length; pri++) {
        this._drawProjectile(ctx, state.projectiles[pri], lightSources);
      }
    }

    // 11. Particles
    if (state.particles && state.particles.length) {
      this._drawParticles(ctx, state.particles);
    }

    // 12. Dynamic 2D Additive Lighting Blooms
    this._drawDynamicLights(ctx, lightSources);

    // 13. Floating Combat Texts
    if (state.floatingTexts && state.floatingTexts.length) {
      this._drawFloatingTexts(ctx, state.floatingTexts);
    }

    ctx.restore();

    // 14. Foreground Weather Streaks, Gothic Vignette & Hit Flash
    this._drawForegroundAtmosphere(ctx, biome, pal, state.hitFlash);
  };

  /* --------------------------------------------------------------------------
   * Parallax Biome Backgrounds (Strictly Architectural & Atmospheric)
   * -------------------------------------------------------------------------- */
  Renderer.prototype._drawParallaxBackground = function (ctx, biome, pal, camX, camY, dt) {
    var w = this.w;
    var h = this.h;
    var t = this.time;

    // Sky gradient
    var sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, pal.skyTop || '#0d1220');
    sky.addColorStop(0.7, pal.skyBot || '#1c2538');
    sky.addColorStop(1, pal.fog || '#273348');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Celestial geometric moon / astrolabe halo (no face)
    var moonX = w * 0.74 - (camX * 0.03) % 120;
    var moonY = h * 0.22;
    var moonGlow = ctx.createRadialGradient(moonX, moonY, 6, moonX, moonY, 130);
    moonGlow.addColorStop(0, hexToRgba(pal.accent || '#d9a45b', 0.34));
    moonGlow.addColorStop(0.5, hexToRgba(pal.stoneHi || '#50607a', 0.12));
    moonGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = moonGlow;
    ctx.fillRect(moonX - 130, moonY - 130, 260, 260);

    // Distant concentric architectural ring in astral/belfry/sanctum
    if (biome.ambientType === 'astral' || biome.ambientType === 'belfry') {
      ctx.save();
      ctx.strokeStyle = hexToRgba(pal.accent || '#e0b868', 0.22);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(moonX, moonY, 54, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(moonX, moonY, 72, t * 0.15, t * 0.15 + Math.PI * 1.3);
      ctx.stroke();
      ctx.restore();
    }

    // Far Parallax Layer (0.12x): Distant Gothic Towers & Spires
    var farSpan = 220;
    var farOffset = -((camX * 0.12) % farSpan);
    ctx.fillStyle = hexToRgba(pal.stone || '#1d2230', 0.65);
    for (var fx = farOffset - farSpan; fx < w + farSpan; fx += farSpan) {
      var idx = Math.floor((fx - farOffset + camX * 0.12) / farSpan);
      var towerH = 150 + Math.abs(Math.sin(idx * 2.13)) * 130;
      var tw = 56 + (Math.abs(idx) % 3) * 18;
      // Tower body
      ctx.fillRect(fx, h - towerH, tw, towerH);
      // Pointed spire roof
      ctx.beginPath();
      ctx.moveTo(fx - 6, h - towerH);
      ctx.lineTo(fx + tw * 0.5, h - towerH - 52);
      ctx.lineTo(fx + tw + 6, h - towerH);
      ctx.closePath();
      ctx.fill();
      // Narrow arrow-slit window glow
      ctx.fillStyle = hexToRgba(pal.accent || '#d9534f', 0.25);
      ctx.fillRect(fx + tw * 0.5 - 2, h - towerH + 22, 4, 24);
      ctx.fillStyle = hexToRgba(pal.stone || '#1d2230', 0.65);
    }

    // Mid Parallax Layer (0.28x): Gothic Pointed Stone Arches & Hanging Tattered Banners
    var archSpan = 180;
    var archOff = -((camX * 0.28) % archSpan);
    var archY = h * 0.34 - (camY * 0.08) % 60;
    ctx.fillStyle = hexToRgba(pal.stone || '#252c3b', 0.86);
    for (var ax = archOff - archSpan; ax < w + archSpan; ax += archSpan) {
      // Pillar
      ctx.fillRect(ax, archY, 26, h - archY + 40);
      // Pillar capital
      ctx.fillRect(ax - 4, archY + 40, 34, 8);
      // Pointed Gothic Arch connecting to next pillar
      ctx.beginPath();
      ctx.moveTo(ax + 26, archY + 64);
      ctx.quadraticCurveTo(ax + 26, archY + 6, ax + archSpan * 0.5, archY);
      ctx.quadraticCurveTo(ax + archSpan, archY + 6, ax + archSpan, archY + 64);
      ctx.lineTo(ax + archSpan, archY - 24);
      ctx.lineTo(ax + 26, archY - 24);
      ctx.closePath();
      ctx.fill();

      // Hanging tattered banner inside every other arch
      var bIdx = Math.round((ax - archOff + camX * 0.28) / archSpan);
      if (Math.abs(bIdx) % 2 === 0) {
        var bx = ax + archSpan * 0.5;
        var by = archY + 14;
        var sway = Math.sin(t * 2.1 + bIdx) * 7;
        ctx.fillStyle = hexToRgba(pal.accent || '#9c2632', 0.55);
        ctx.beginPath();
        ctx.moveTo(bx - 12, by);
        ctx.lineTo(bx + 12, by);
        ctx.lineTo(bx + 11 + sway, by + 68);
        ctx.lineTo(bx + 2 + sway * 1.2, by + 54);
        ctx.lineTo(bx - 4 + sway * 0.9, by + 76);
        ctx.lineTo(bx - 12 + sway * 0.8, by + 58);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = hexToRgba(pal.stone || '#252c3b', 0.86);
      }
    }

    // Glowing bottom atmospheric fog
    var fog = ctx.createLinearGradient(0, h * 0.58, 0, h);
    fog.addColorStop(0, 'rgba(0,0,0,0)');
    fog.addColorStop(1, hexToRgba(pal.fog || '#273348', 0.55));
    ctx.fillStyle = fog;
    ctx.fillRect(0, h * 0.58, w, h * 0.42);

    // Update & render background ambient weather motes
    var amb = biome.ambientType || 'wind';
    ctx.save();
    for (var i = 0; i < this.ambientMotes.length; i++) {
      var m = this.ambientMotes[i];
      if (amb === 'rain') {
        m.x -= dt * 0.14 * m.z;
        m.y += dt * 0.85 * m.z;
      } else if (amb === 'foundry') {
        m.x += Math.sin(t * 2 + m.ph) * dt * 0.04;
        m.y -= dt * 0.16 * m.z;
      } else if (amb === 'astral') {
        m.x += Math.cos(t * 0.7 + m.ph) * dt * 0.02;
        m.y -= dt * 0.04 * m.z;
      } else {
        m.x -= dt * 0.09 * m.z;
        m.y += dt * 0.07 * m.z;
      }
      if (m.x < -0.05) m.x += 1.1;
      if (m.x > 1.05) m.x -= 1.1;
      if (m.y < -0.05) m.y += 1.1;
      if (m.y > 1.05) m.y -= 1.1;

      var mx = m.x * w;
      var my = m.y * h;
      if (amb === 'rain') {
        ctx.strokeStyle = hexToRgba(pal.stoneHi || '#8ea6c8', 0.28 * m.z);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(mx, my);
        ctx.lineTo(mx - 4, my + 14 * m.z);
        ctx.stroke();
      } else if (amb === 'foundry') {
        ctx.fillStyle = hexToRgba('#ff8833', 0.45 + 0.4 * Math.sin(t * 5 + m.ph));
        ctx.fillRect(mx, my, m.s, m.s);
      } else if (amb === 'astral') {
        ctx.fillStyle = hexToRgba('#cce8ff', 0.35 + 0.4 * Math.sin(t * 3 + m.ph));
        ctx.fillRect(mx, my, m.s, m.s);
      } else {
        ctx.fillStyle = hexToRgba(pal.stoneHi || '#aab4c6', 0.24 * m.z);
        ctx.fillRect(mx, my, m.s, m.s);
      }
    }
    ctx.restore();
  };

  /* --------------------------------------------------------------------------
   * World Tiles, Water Pools, Breakable Plunge Floors, Spikes & Braziers
   * -------------------------------------------------------------------------- */
  Renderer.prototype._drawWorld = function (ctx, world, pal, camX, camY, lights) {
    var ts = world.tileSize || 32;
    var tiles = world.tiles;
    var cols = world.cols || (tiles && tiles[0] ? tiles[0].length : 0);
    var rows = world.rows || (tiles ? tiles.length : 0);
    var is2D = tiles && Array.isArray(tiles[0]);

    var viewW = this.worldViewW || this.w;
    var viewH = this.worldViewH || this.h;
    var startX = Math.max(0, Math.floor(camX / ts) - 2);
    var endX = Math.min(cols - 1, Math.ceil((camX + viewW) / ts) + 2);
    var startY = Math.max(0, Math.floor(camY / ts) - 2);
    var endY = Math.min(rows - 1, Math.ceil((camY + viewH) / ts) + 2);

    var getTile = function (tx, ty) {
      if (tx < 0 || ty < 0 || tx >= cols || ty >= rows) return 1;
      return is2D ? tiles[ty][tx] : tiles[ty * cols + tx];
    };

    var stone = pal.stone || '#2a303f';
    var stoneHi = pal.stoneHi || '#49536b';
    var accent = pal.accent || '#d9534f';
    var waterCol = pal.water || '#1f4d6b';
    var t = this.time;

    if (tiles && cols > 0 && rows > 0) {
      for (var ty = startY; ty <= endY; ty++) {
        for (var tx = startX; tx <= endX; tx++) {
          var id = getTile(tx, ty);
          if (!id) continue;
          var px = tx * ts;
          var py = ty * ts;

          if (id === 1) {
            // Textured Gothic Stone Brick (Dead Cells-style depth & contrast)
            var hsh = tileHash(tx, ty);
            ctx.fillStyle = stone;
            ctx.fillRect(px, py, ts, ts);

            // Subtle per-tile shade variation so masonry never looks flat
            if (hsh < 0.35) {
              ctx.fillStyle = 'rgba(0,0,0,0.16)';
              ctx.fillRect(px, py, ts, ts);
            } else if (hsh > 0.7) {
              ctx.fillStyle = 'rgba(255,255,255,0.04)';
              ctx.fillRect(px, py, ts, ts);
            }

            // Inner recessed shading when surrounded by solid rock
            var airUp = getTile(tx, ty - 1) !== 1;
            var airDown = getTile(tx, ty + 1) !== 1;
            var airL = getTile(tx - 1, ty) !== 1;
            var airR = getTile(tx + 1, ty) !== 1;
            if (!airUp && !airDown && !airL && !airR) {
              ctx.fillStyle = 'rgba(4,6,14,0.34)';
              ctx.fillRect(px, py, ts, ts);
            }

            // Brick mortar courses & subtle block bevels
            ctx.fillStyle = 'rgba(0,0,0,0.38)';
            ctx.fillRect(px, py + ts * 0.5, ts, 1.5);
            var midX = Math.floor((ty % 2 === 0 ? 0.5 : 0.25) * ts);
            ctx.fillRect(px + midX, py, 1.5, ts * 0.5);
            ctx.fillRect(px + ((midX + Math.floor(ts * 0.5)) % ts), py + ts * 0.5, 1.5, ts * 0.5);
            ctx.fillStyle = 'rgba(255,255,255,0.05)';
            ctx.fillRect(px + midX + 2, py + 1, 6, 1);

            // Exposed top edge bevel highlight + subtle teal-moss tufts
            if (airUp) {
              ctx.fillStyle = stoneHi;
              ctx.fillRect(px, py, ts, 5);
              ctx.fillStyle = 'rgba(220,235,255,0.18)';
              ctx.fillRect(px, py, ts, 1.5);
              ctx.fillStyle = 'rgba(0,0,0,0.35)';
              ctx.fillRect(px, py + 5, ts, 2);
              if (hsh > 0.62) {
                ctx.fillStyle = '#2d5a4f';
                ctx.fillRect(px + 4, py, 7, 3);
                ctx.fillRect(px + 18, py, 5, 2);
              }
            }
            // Exposed side edge bevels
            if (airL) {
              ctx.fillStyle = 'rgba(200,220,255,0.12)';
              ctx.fillRect(px, py, 2, ts);
            }
            if (airR) {
              ctx.fillStyle = 'rgba(0,0,0,0.38)';
              ctx.fillRect(px + ts - 2, py, 2, ts);
            }
            // Exposed bottom shadow
            if (airDown) {
              ctx.fillStyle = 'rgba(0,0,0,0.52)';
              ctx.fillRect(px, py + ts - 4, ts, 4);
            }
            // Subtle cracks on select stones
            if (hsh > 0.78) {
              ctx.strokeStyle = 'rgba(0,0,0,0.48)';
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(px + 6, py + 6);
              ctx.lineTo(px + 14, py + 15);
              ctx.lineTo(px + 10, py + 24);
              ctx.stroke();
            }
          } else if (id === 2) {
            // One-way Iron-Bracketed Platform
            ctx.fillStyle = stoneHi;
            ctx.fillRect(px, py, ts, 7);
            ctx.fillStyle = 'rgba(0,0,0,0.45)';
            ctx.fillRect(px, py + 7, ts, 3);
            ctx.fillStyle = '#181c26';
            ctx.fillRect(px + 4, py + 10, 3, 5);
            ctx.fillRect(px + ts - 7, py + 10, 3, 5);
          } else if (id === 3) {
            // Breakable Plunge-Strike Floor (glowing amber cracks)
            ctx.fillStyle = stone;
            ctx.fillRect(px, py, ts, ts);
            var pulse = 0.55 + 0.35 * Math.sin(t * 4 + tx);
            ctx.strokeStyle = hexToRgba('#ffb347', pulse);
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(px + 4, py + 3);
            ctx.lineTo(px + ts * 0.5, py + ts * 0.55);
            ctx.lineTo(px + ts - 4, py + 3);
            ctx.moveTo(px + ts * 0.5, py + ts * 0.55);
            ctx.lineTo(px + ts * 0.5, py + ts - 3);
            ctx.stroke();
            if (tx % 2 === 0) {
              lights.push({ x: px + ts * 0.5, y: py + ts * 0.5, r: 44, color: '#ff9d3b', alpha: 0.16 });
            }
          } else if (id === 4) {
            // Forged Iron Spikes
            ctx.fillStyle = '#8b96a8';
            var spCount = 3;
            var spW = ts / spCount;
            for (var s = 0; s < spCount; s++) {
              var sx = px + s * spW;
              ctx.beginPath();
              ctx.moveTo(sx + 1, py + ts);
              ctx.lineTo(sx + spW * 0.5, py + 6);
              ctx.lineTo(sx + spW - 1, py + ts);
              ctx.closePath();
              ctx.fill();
              ctx.fillStyle = '#e5eef8';
              ctx.beginPath();
              ctx.moveTo(sx + spW * 0.5, py + 6);
              ctx.lineTo(sx + spW * 0.5 + 2, py + ts);
              ctx.lineTo(sx + spW * 0.5 - 1, py + ts);
              ctx.closePath();
              ctx.fill();
              ctx.fillStyle = '#8b96a8';
            }
          } else if (id === 5) {
            // Animated Water / Molten Pool
            var wave = Math.sin(t * 3.5 + tx * 0.9) * 2;
            ctx.fillStyle = hexToRgba(waterCol, 0.72);
            ctx.fillRect(px, py + 4 + wave, ts, ts - 4 - wave);
            if (getTile(tx, ty - 1) !== 5) {
              ctx.fillStyle = hexToRgba('#cceeff', 0.45);
              ctx.fillRect(px, py + 4 + wave, ts, 2);
            }
          }
        }
      }
    }

    // Optional explicit world torches / braziers array
    var torches = world.torches || world.braziers || world.lights;
    if (torches && torches.length) {
      for (var ti = 0; ti < torches.length; ti++) {
        var tr = torches[ti];
        if (tr.x < camX - 120 || tr.x > camX + this.w + 120) continue;
        // Iron wall sconce brazier
        ctx.fillStyle = '#1b1f29';
        ctx.fillRect(tr.x - 5, tr.y, 10, 12);
        ctx.fillStyle = '#384052';
        ctx.fillRect(tr.x - 7, tr.y - 2, 14, 4);
        var flk = Math.sin(t * 11 + ti * 3.1) * 2;
        ctx.fillStyle = tr.color || '#ff8c38';
        ctx.beginPath();
        ctx.moveTo(tr.x - 5, tr.y - 2);
        ctx.lineTo(tr.x + flk * 0.5, tr.y - 14 - Math.abs(flk));
        ctx.lineTo(tr.x + 5, tr.y - 2);
        ctx.closePath();
        ctx.fill();
        lights.push({
          x: tr.x,
          y: tr.y - 8,
          r: (tr.radius || 115) + flk * 4,
          color: tr.color || accent || '#ff8833',
          alpha: 0.24
        });
      }
    }
  };

  /* --------------------------------------------------------------------------
   * Interactables (Shrines, Pedestals, Lore Tablets, Anvils, Gates, Monument)
   * -------------------------------------------------------------------------- */
  Renderer.prototype._drawInteractable = function (ctx, it, pal, lights) {
    if (!it) return;
    var x = it.x;
    var y = it.y;
    var t = this.time;
    var kind = (it.type || it.kind || 'shrine').toLowerCase();
    var bob = Math.sin(t * 3 + x * 0.05) * 4;

    ctx.save();
    if (kind === 'virtue' || kind === 'virtue_pedestal' || kind === 'scroll') {
      var vCol = it.virtue === 'temper' ? '#e84545' : it.virtue === 'acuity' ? '#a65cff' : it.virtue === 'bastion' ? '#3ccf7e' : '#f2c14e';
      // Beacon beam
      if (!it.used) {
        var bGrad = ctx.createLinearGradient(x, y - 110, x, y);
        bGrad.addColorStop(0, 'rgba(0,0,0,0)');
        bGrad.addColorStop(1, hexToRgba(vCol, 0.34));
        ctx.fillStyle = bGrad;
        ctx.fillRect(x - 16, y - 110, 32, 110);
      }
      // Stone pedestal
      ctx.fillStyle = '#363d4f';
      ctx.fillRect(x - 16, y - 10, 32, 10);
      ctx.fillRect(x - 11, y - 34, 22, 24);
      ctx.fillStyle = '#535e78';
      ctx.fillRect(x - 14, y - 38, 28, 5);
      // Floating geometric virtue diamond
      if (!it.used) {
        ctx.fillStyle = vCol;
        ctx.beginPath();
        ctx.moveTo(x, y - 68 + bob);
        ctx.lineTo(x + 11, y - 54 + bob);
        ctx.lineTo(x, y - 40 + bob);
        ctx.lineTo(x - 11, y - 54 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x - 2, y - 56 + bob, 4, 4);
        lights.push({ x: x, y: y - 54, r: 95, color: vCol, alpha: 0.32 });
      }
    } else if (kind === 'oath_shrine' || kind === 'shrine' || kind === 'weapon_rack' || kind === 'relic') {
      // Gothic Oath Shrine altar
      ctx.fillStyle = '#2d3445';
      ctx.fillRect(x - 22, y - 12, 44, 12);
      ctx.fillStyle = '#434d66';
      ctx.fillRect(x - 16, y - 24, 32, 12);
      // Floating miniature weapon preview silhouette
      if (!it.used) {
        var rCol = it.color || '#78d4ff';
        ctx.strokeStyle = rCol;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y - 48 + bob, 16, 0, Math.PI * 2);
        ctx.stroke();
        // Crossed blade/relic silhouette inside ring
        ctx.fillStyle = '#eef4ff';
        ctx.fillRect(x - 2, y - 60 + bob, 4, 22);
        ctx.fillRect(x - 7, y - 44 + bob, 14, 3);
        lights.push({ x: x, y: y - 48, r: 90, color: rCol, alpha: 0.28 });
      }
    } else if (kind === 'lore_tablet' || kind === 'tablet' || kind === 'lore') {
      // Etched monolithic stone slab
      ctx.fillStyle = '#303747';
      ctx.beginPath();
      ctx.moveTo(x - 14, y);
      ctx.lineTo(x - 12, y - 44);
      ctx.lineTo(x, y - 52);
      ctx.lineTo(x + 12, y - 44);
      ctx.lineTo(x + 14, y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#606d88';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // Pulsing geometric inscription lines
      var glowA = 0.45 + 0.35 * Math.sin(t * 2.6 + x);
      ctx.fillStyle = hexToRgba('#8cd6ff', glowA);
      ctx.fillRect(x - 6, y - 36, 12, 2);
      ctx.fillRect(x - 8, y - 29, 16, 2);
      ctx.fillRect(x - 5, y - 22, 10, 2);
      ctx.fillRect(x - 7, y - 15, 14, 2);
      lights.push({ x: x, y: y - 28, r: 65, color: '#6ac4ff', alpha: 0.22 });
    } else if (kind === 'reforge_anvil' || kind === 'anvil') {
      // Heavy Iron Anvil
      ctx.fillStyle = '#252934';
      ctx.fillRect(x - 14, y - 8, 28, 8);
      ctx.fillRect(x - 8, y - 18, 16, 10);
      ctx.fillStyle = '#4e5668';
      ctx.beginPath();
      ctx.moveTo(x - 24, y - 20);
      ctx.lineTo(x - 14, y - 28);
      ctx.lineTo(x + 16, y - 28);
      ctx.lineTo(x + 22, y - 22);
      ctx.lineTo(x + 12, y - 18);
      ctx.lineTo(x - 14, y - 18);
      ctx.closePath();
      ctx.fill();
      // Glowing heated steel bar on anvil
      ctx.fillStyle = '#ff9838';
      ctx.fillRect(x - 8, y - 30, 16, 3);
      lights.push({ x: x, y: y - 28, r: 85, color: '#ff8828', alpha: 0.26 });
    } else if (kind === 'grand_forge' || kind === 'forge' || kind === 'sword_forge' || kind === 'cosmetic_forge') {
      // Monumental Grand Forge Furnace Arch
      ctx.fillStyle = '#232834';
      ctx.fillRect(x - 36, y - 76, 72, 76);
      ctx.fillStyle = '#3d4558';
      ctx.fillRect(x - 40, y - 82, 80, 8);
      // Glowing molten furnace hearth
      var fPulse = 0.7 + 0.25 * Math.sin(t * 5);
      ctx.fillStyle = hexToRgba('#ff7622', fPulse);
      ctx.beginPath();
      ctx.arc(x, y - 28, 18, Math.PI, 0);
      ctx.lineTo(x + 18, y - 8);
      ctx.lineTo(x - 18, y - 8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffe599';
      ctx.fillRect(x - 9, y - 22, 18, 12);
      lights.push({ x: x, y: y - 30, r: 150, color: '#ff7a28', alpha: 0.34 });
    } else if (kind === 'exit_gate' || kind === 'gate' || kind === 'door' || kind === 'portal') {
      var open = !it.locked;
      // Gothic Iron Portcullis Arch
      ctx.fillStyle = '#252b38';
      ctx.fillRect(x - 30, y - 84, 60, 84);
      ctx.fillStyle = open ? hexToRgba(pal.accent || '#7cd4ff', 0.25) : '#0e1118';
      ctx.beginPath();
      ctx.arc(x, y - 54, 22, Math.PI, 0);
      ctx.lineTo(x + 22, y);
      ctx.lineTo(x - 22, y);
      ctx.closePath();
      ctx.fill();
      // Portcullis bars
      ctx.strokeStyle = open ? '#88c8ff' : '#4a5468';
      ctx.lineWidth = 2;
      for (var gx = -14; gx <= 14; gx += 7) {
        ctx.beginPath();
        ctx.moveTo(x + gx, y - 74);
        ctx.lineTo(x + gx, open ? y - 56 : y);
        ctx.stroke();
      }
      if (open) {
        lights.push({ x: x, y: y - 42, r: 120, color: pal.accent || '#6cc4ff', alpha: 0.28 });
      }
    } else if (kind === 'monument' || kind === 'gravestone') {
      // Fallen Knight's Cracked Monument & Tattered Banner (ZERO living beings/skulls)
      ctx.fillStyle = '#333b4d';
      ctx.fillRect(x - 26, y - 10, 52, 10);
      ctx.beginPath();
      ctx.moveTo(x - 16, y - 10);
      ctx.lineTo(x - 14, y - 62);
      ctx.lineTo(x, y - 74);
      ctx.lineTo(x + 14, y - 62);
      ctx.lineTo(x + 16, y - 10);
      ctx.closePath();
      ctx.fill();
      // Diagonal fracture line on stone
      ctx.strokeStyle = '#181c26';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - 12, y - 46);
      ctx.lineTo(x + 4, y - 34);
      ctx.lineTo(x + 12, y - 22);
      ctx.stroke();
      // Tattered crimson banner pole beside monument
      ctx.fillStyle = '#5c667a';
      ctx.fillRect(x + 20, y - 82, 3, 82);
      var sway = Math.sin(t * 2.5) * 6;
      ctx.fillStyle = '#b82534';
      ctx.beginPath();
      ctx.moveTo(x + 23, y - 78);
      ctx.lineTo(x + 48 + sway, y - 72);
      ctx.lineTo(x + 42 + sway * 1.2, y - 58);
      ctx.lineTo(x + 50 + sway * 0.9, y - 48);
      ctx.lineTo(x + 23, y - 52);
      ctx.closePath();
      ctx.fill();
      lights.push({ x: x, y: y - 44, r: 95, color: '#e6c88a', alpha: 0.2 });
    } else {
      // Oath Stone / Perk Pedestal / Generic Rune Monolith
      ctx.fillStyle = '#343c50';
      ctx.fillRect(x - 14, y - 44, 28, 44);
      ctx.strokeStyle = '#a07aff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y - 26, 9, 0, Math.PI * 2);
      ctx.stroke();
      lights.push({ x: x, y: y - 26, r: 75, color: '#9e75ff', alpha: 0.22 });
    }

    // Prompt Label when in range
    if (it.inRange || it.highlighted || it.showPrompt) {
      var label = it.label || it.name || 'INTERACT';
      ctx.font = 'bold 11px monospace';
      var tw = ctx.measureText(label).width + 16;
      var py = y - 86 + bob * 0.5;
      ctx.fillStyle = 'rgba(10,13,20,0.86)';
      ctx.fillRect(x - tw * 0.5, py - 14, tw, 20);
      ctx.strokeStyle = '#f2c14e';
      ctx.lineWidth = 1;
      ctx.strokeRect(x - tw * 0.5, py - 14, tw, 20);
      ctx.fillStyle = '#fff4d4';
      ctx.textAlign = 'center';
      ctx.fillText(label, x, py);
    }
    ctx.restore();
  };

  /* --------------------------------------------------------------------------
   * Deployables & Pickups
   * -------------------------------------------------------------------------- */
  Renderer.prototype._drawDeployable = function (ctx, d, lights) {
    if (!d) return;
    var x = d.x;
    var y = d.y;
    var t = this.time;
    var kind = (d.type || d.id || 'brazier').toLowerCase();

    ctx.save();
    if (kind.indexOf('brazier') !== -1) {
      ctx.fillStyle = '#2d313d';
      ctx.fillRect(x - 10, y - 10, 20, 10);
      ctx.fillStyle = '#ff7b24';
      ctx.beginPath();
      ctx.arc(x, y - 14, 7 + Math.sin(t * 14) * 1.5, 0, Math.PI * 2);
      ctx.fill();
      if (d.radius) {
        ctx.strokeStyle = 'rgba(255,120,40,0.22)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x, y - 8, d.radius, 0, Math.PI * 2);
        ctx.stroke();
      }
      lights.push({ x: x, y: y - 14, r: 95, color: '#ff7824', alpha: 0.32 });
    } else if (kind.indexOf('voltaic') !== -1 || kind.indexOf('spire') !== -1) {
      ctx.fillStyle = '#b87344';
      ctx.fillRect(x - 3, y - 34, 6, 34);
      ctx.fillStyle = '#62d4ff';
      ctx.beginPath();
      ctx.arc(x, y - 36, 5 + Math.sin(t * 20) * 1.5, 0, Math.PI * 2);
      ctx.fill();
      lights.push({ x: x, y: y - 34, r: 90, color: '#4cb8ff', alpha: 0.34 });
    } else if (kind.indexOf('ward') !== -1 || kind.indexOf('phalanx') !== -1) {
      var r = d.radius || 46;
      ctx.strokeStyle = 'rgba(72,224,154,0.65)';
      ctx.fillStyle = 'rgba(54,196,128,0.14)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y - 16, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      lights.push({ x: x, y: y - 16, r: r * 1.5, color: '#3ee090', alpha: 0.24 });
    } else if (kind.indexOf('pitch') !== -1) {
      ctx.fillStyle = 'rgba(18,16,24,0.85)';
      ctx.beginPath();
      ctx.ellipse(x, y - 2, d.radius || 32, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(92,80,120,0.5)';
      ctx.stroke();
    } else if (kind.indexOf('caltrop') !== -1) {
      ctx.fillStyle = '#c8d2e0';
      for (var c = -16; c <= 16; c += 8) {
        ctx.beginPath();
        ctx.moveTo(x + c - 3, y);
        ctx.lineTo(x + c, y - 7);
        ctx.lineTo(x + c + 3, y);
        ctx.closePath();
        ctx.fill();
      }
    } else if (kind.indexOf('bell') !== -1) {
      var br = d.radius || 55;
      ctx.strokeStyle = 'rgba(245,204,104,0.6)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, br, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#d4a650';
      ctx.fillRect(x - 6, y - 14, 12, 14);
    }
    ctx.restore();
  };

  Renderer.prototype._drawPickup = function (ctx, p, lights) {
    if (!p) return;
    var bob = Math.sin(this.time * 5 + p.x * 0.1) * 3;
    var x = p.x;
    var y = p.y + bob;
    var kind = (p.type || 'shard').toLowerCase();

    ctx.save();
    if (kind === 'gold' || kind === 'mark') {
      ctx.fillStyle = '#f5c542';
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff5b8';
      ctx.fillRect(x - 1, y - 3, 2, 4);
    } else if (kind === 'flask' || kind === 'heal') {
      ctx.fillStyle = '#4de09a';
      ctx.fillRect(x - 4, y - 6, 8, 10);
      ctx.fillStyle = '#d9e4f0';
      ctx.fillRect(x - 2, y - 9, 4, 3);
      lights.push({ x: x, y: y, r: 42, color: '#4de09a', alpha: 0.25 });
    } else {
      // Ember Shard (glowing amber crystal)
      ctx.fillStyle = '#ff8c2e';
      ctx.beginPath();
      ctx.moveTo(x, y - 7);
      ctx.lineTo(x + 5, y);
      ctx.lineTo(x, y + 7);
      ctx.lineTo(x - 5, y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fff0b8';
      ctx.fillRect(x - 1, y - 2, 2, 4);
      lights.push({ x: x, y: y, r: 38, color: '#ff8c2e', alpha: 0.22 });
    }
    ctx.restore();
  };

  /* --------------------------------------------------------------------------
   * Status Overlays & Telegraph Glint (Shared by Enemies & Bosses)
   * -------------------------------------------------------------------------- */
  Renderer.prototype._drawStatusOverlays = function (ctx, ent, cx, cy, rad) {
    var st = ent.statuses || ent.status;
    if (!st) return;
    var t = this.time;

    // Fracture: glowing amber-white cracks
    if (st.fracture && st.fracture > 0) {
      var stacks = Math.min(5, st.fracture);
      ctx.strokeStyle = stacks >= 4 ? '#fff4c2' : '#ffb84d';
      ctx.lineWidth = 1.5;
      for (var f = 0; f < stacks; f++) {
        var ang = (f * 1.25) + 0.4;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * rad * 0.2, cy + Math.sin(ang) * rad * 0.2);
        ctx.lineTo(cx + Math.cos(ang + 0.2) * rad * 0.65, cy + Math.sin(ang + 0.2) * rad * 0.65);
        ctx.lineTo(cx + Math.cos(ang - 0.1) * rad * 0.95, cy + Math.sin(ang - 0.1) * rad * 0.95);
        ctx.stroke();
      }
    }
    // Cinder: rising ember flames
    if (st.cinder && st.cinder > 0) {
      for (var c = 0; c < 4; c++) {
        var ox = Math.sin(t * 7 + c * 1.9) * rad * 0.65;
        var oy = -((t * 36 + c * 14) % (rad * 1.6)) + rad * 0.5;
        ctx.fillStyle = c % 2 === 0 ? '#ff6a1a' : '#ffd257';
        ctx.fillRect(cx + ox - 2, cy + oy - 2, 4, 4);
      }
    }
    // Quench: translucent cyan ice crystals
    if (st.quench && st.quench > 0) {
      ctx.fillStyle = 'rgba(130, 232, 255, 0.32)';
      ctx.strokeStyle = '#c8f8ff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx, cy - rad * 1.05);
      ctx.lineTo(cx + rad * 0.85, cy);
      ctx.lineTo(cx, cy + rad * 0.95);
      ctx.lineTo(cx - rad * 0.85, cy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    // Voltaic: snapping cobalt electric arcs
    if (st.voltaic && st.voltaic > 0) {
      ctx.strokeStyle = '#6be2ff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      var va = (t * 18) % (Math.PI * 2);
      ctx.moveTo(cx + Math.cos(va) * rad, cy + Math.sin(va) * rad);
      ctx.lineTo(cx + (Math.random() - 0.5) * rad * 0.8, cy + (Math.random() - 0.5) * rad * 0.8);
      ctx.lineTo(cx - Math.cos(va) * rad, cy - Math.sin(va) * rad);
      ctx.stroke();
    }
    // Corrode: alchemical rust flecks
    if (st.corrode && st.corrode > 0) {
      ctx.fillStyle = '#74b85c';
      for (var r = 0; r < 5; r++) {
        var rx = cx + Math.sin(r * 2.4 + t * 2) * rad * 0.7;
        var ry = cy + Math.cos(r * 1.9 + t * 3) * rad * 0.6;
        ctx.fillRect(rx - 2, ry - 2, 3, 3);
      }
    }
    // Pitch: dark lamp-oil drips
    if (st.pitch && st.pitch > 0) {
      ctx.fillStyle = '#14111c';
      for (var p = 0; p < 3; p++) {
        var px = cx + (p - 1) * rad * 0.45;
        var py = cy + ((t * 28 + p * 11) % (rad * 1.1));
        ctx.beginPath();
        ctx.arc(px, py, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };

  Renderer.prototype._drawTelegraphGlint = function (ctx, x, y, progress) {
    var s = 10 + Math.sin(this.time * 32) * 3;
    ctx.save();
    ctx.translate(x, y);
    // Golden 4-point star flare
    ctx.fillStyle = '#ffe26a';
    ctx.beginPath();
    ctx.moveTo(0, -s * 1.5);
    ctx.lineTo(3, -3);
    ctx.lineTo(s * 1.5, 0);
    ctx.lineTo(3, 3);
    ctx.lineTo(0, s * 1.5);
    ctx.lineTo(-3, 3);
    ctx.lineTo(-s * 1.5, 0);
    ctx.lineTo(-3, -3);
    ctx.closePath();
    ctx.fill();

    // Crisp golden `!` symbol
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 16px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('!', 0, -s * 1.3);
    ctx.restore();
  };

  Renderer.prototype._drawHealthBar = function (ctx, x, y, w, hp, maxHp, stagger, maxStagger) {
    if (!maxHp || maxHp <= 0) return;
    var pct = clamp(hp / maxHp, 0, 1);
    ctx.fillStyle = 'rgba(8,10,16,0.82)';
    ctx.fillRect(x - w * 0.5 - 1, y - 1, w + 2, 6);
    ctx.fillStyle = '#d93848';
    ctx.fillRect(x - w * 0.5, y, w * pct, 4);
    if (stagger && maxStagger) {
      var sp = clamp(stagger / maxStagger, 0, 1);
      ctx.fillStyle = '#f2c14e';
      ctx.fillRect(x - w * 0.5, y + 5, w * sp, 2);
    }
  };

  /* --------------------------------------------------------------------------
   * Enemies — All 8 Strictly Inanimate Archetypes
   * -------------------------------------------------------------------------- */
  Renderer.prototype._drawEnemy = function (ctx, e, lights) {
    var x = e.x;
    var y = e.y;
    var w = e.w || e.size || 28;
    var h = e.h || e.size || 36;
    var cx = x + (e.w ? e.w * 0.5 : 0);
    var cy = y + (e.h ? e.h * 0.5 : 0);
    // Support both center-origin and top-left-origin entity coordinates
    if (e.w === undefined && e.h === undefined) {
      cx = x;
      cy = y;
    }
    var dir = e.facing === -1 || e.dir === -1 ? -1 : 1;
    var kind = (e.type || e.id || 'errant_halberd').toLowerCase();
    var t = this.time;
    var flash = e.hitFlash > 0;
    var telegraph = e.telegraph > 0 || e.state === 'telegraph' || e.state === 'windup';

    ctx.save();
    ctx.translate(cx, cy);

    if (kind === 'errant_halberd') {
      var hover = Math.sin(t * 4.5 + cx * 0.05) * 4;
      ctx.translate(0, hover);
      ctx.scale(dir, 1);
      ctx.rotate(telegraph ? -0.55 : 0.18);
      // Polearm shaft
      ctx.fillStyle = flash ? '#ffffff' : '#5e4b3c';
      ctx.fillRect(-2, -26, 4, 52);
      // Crescent axe blade + spear tip
      ctx.fillStyle = flash ? '#ffffff' : '#c6d2e2';
      ctx.beginPath();
      ctx.moveTo(0, -34);
      ctx.lineTo(5, -22);
      ctx.lineTo(17, -14);
      ctx.quadraticCurveTo(14, -4, 4, -2);
      ctx.lineTo(-4, -10);
      ctx.lineTo(-4, -22);
      ctx.closePath();
      ctx.fill();
      // Tattered crimson pennant on shaft
      ctx.fillStyle = '#a82230';
      ctx.beginPath();
      ctx.moveTo(-2, -16);
      ctx.lineTo(-14, -12 + Math.sin(t * 7) * 3);
      ctx.lineTo(-10, -4);
      ctx.lineTo(-2, -8);
      ctx.closePath();
      ctx.fill();
    } else if (kind === 'twin_sabers') {
      var spin = telegraph ? t * 14 : t * 4.2;
      // Faint cursed sigil ring binding the two sabers
      ctx.strokeStyle = 'rgba(220,74,90,0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.stroke();
      for (var s = 0; s < 2; s++) {
        ctx.save();
        ctx.rotate(spin + s * Math.PI);
        ctx.fillStyle = flash ? '#ffffff' : '#d5e0ee';
        ctx.beginPath();
        ctx.moveTo(4, -18);
        ctx.quadraticCurveTo(16, -4, 8, 14);
        ctx.lineTo(3, 12);
        ctx.quadraticCurveTo(9, -3, 2, -14);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#805230';
        ctx.fillRect(2, 12, 6, 4);
        ctx.restore();
      }
    } else if (kind === 'thrusting_lance') {
      ctx.scale(dir, 1);
      var pull = telegraph ? -8 : Math.sin(t * 5) * 2;
      ctx.translate(pull, 0);
      // Long fluted steel lance
      ctx.fillStyle = flash ? '#ffffff' : '#cfd9e6';
      ctx.beginPath();
      ctx.moveTo(-24, -4);
      ctx.lineTo(28, 0);
      ctx.lineTo(-24, 4);
      ctx.closePath();
      ctx.fill();
      // Conical vamplate handguard
      ctx.fillStyle = flash ? '#ffffff' : '#738096';
      ctx.beginPath();
      ctx.moveTo(-10, -10);
      ctx.lineTo(2, 0);
      ctx.lineTo(-10, 10);
      ctx.closePath();
      ctx.fill();
    } else if (kind === 'shield_warden') {
      ctx.scale(dir, 1);
      // Central glowing furnace core (no face/eyes — purely industrial lattice)
      ctx.fillStyle = '#ff8c2e';
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      lights.push({ x: cx, y: cy, r: 65, color: '#ff7b24', alpha: 0.25 });
      // Front heavy interlocking tower shield
      ctx.fillStyle = flash ? '#ffffff' : '#4a556b';
      ctx.fillRect(6, -22, 10, 44);
      ctx.fillStyle = '#8fa0ba';
      ctx.fillRect(14, -20, 3, 40);
      // Rear smaller stabilizer shield
      ctx.fillStyle = flash ? '#ffffff' : '#353e50';
      ctx.fillRect(-15, -16, 7, 32);
    } else if (kind === 'pendulum_turret') {
      // Brass clockwork housing
      ctx.fillStyle = flash ? '#ffffff' : '#8f6c38';
      ctx.fillRect(-14, -14, 28, 20);
      ctx.strokeStyle = '#d9b25f';
      ctx.lineWidth = 2;
      ctx.strokeRect(-14, -14, 28, 20);
      // Rotating brass gear
      ctx.save();
      ctx.rotate(t * 2.5);
      ctx.fillStyle = '#c49849';
      ctx.fillRect(-7, -7, 14, 14);
      ctx.restore();
      // Aiming laser-thin light sightline & pendulum arm
      var aim = e.aimAngle !== undefined ? e.aimAngle : dir > 0 ? 0.25 : Math.PI - 0.25;
      if (telegraph) {
        ctx.strokeStyle = 'rgba(255, 84, 72, 0.72)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(aim) * 220, Math.sin(aim) * 220);
        ctx.stroke();
      }
      ctx.rotate(aim);
      ctx.fillStyle = '#475061';
      ctx.fillRect(0, -3, 20, 6);
    } else if (kind === 'siege_wheel') {
      // Rolling Spiked Iron Chariot Wheel
      ctx.rotate(t * (telegraph ? 12 : 5.5) * dir);
      ctx.strokeStyle = flash ? '#ffffff' : '#5c6678';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, 16, 0, Math.PI * 2);
      ctx.stroke();
      // Clockwork spokes
      ctx.strokeStyle = '#b88b44';
      ctx.lineWidth = 2;
      for (var k = 0; k < 6; k++) {
        var ka = (k * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(ka) * 16, Math.sin(ka) * 16);
        ctx.stroke();
        // Outer iron spike
        ctx.fillStyle = flash ? '#ffffff' : '#d8e2f0';
        ctx.beginPath();
        ctx.moveTo(Math.cos(ka - 0.14) * 18, Math.sin(ka - 0.14) * 18);
        ctx.lineTo(Math.cos(ka) * 26, Math.sin(ka) * 26);
        ctx.lineTo(Math.cos(ka + 0.14) * 18, Math.sin(ka + 0.14) * 18);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#ff842e';
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'chained_censer') {
      var swing = Math.sin(t * 3.2 + cx * 0.04) * 0.3;
      ctx.rotate(swing);
      // Spectral chain upward
      ctx.strokeStyle = '#6c778e';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(0, -48);
      ctx.stroke();
      ctx.setLineDash([]);
      // Ornate iron incense brazier
      ctx.fillStyle = flash ? '#ffffff' : '#3d4354';
      ctx.beginPath();
      ctx.moveTo(-14, -6);
      ctx.lineTo(14, -6);
      ctx.lineTo(9, 12);
      ctx.lineTo(-9, 12);
      ctx.closePath();
      ctx.fill();
      // Glowing ember coals inside
      ctx.fillStyle = '#ff7224';
      ctx.fillRect(-10, -10, 20, 5);
      lights.push({ x: cx, y: cy - 6, r: 75, color: '#ff6e20', alpha: 0.25 });
    } else if (kind === 'monolith_obelisk') {
      var bob = Math.sin(t * 2.4 + cx * 0.03) * 5;
      ctx.translate(0, bob);
      // Floating carved basalt pillar
      ctx.fillStyle = flash ? '#ffffff' : '#2a3040';
      ctx.beginPath();
      ctx.moveTo(0, -28);
      ctx.lineTo(12, -16);
      ctx.lineTo(10, 22);
      ctx.lineTo(0, 28);
      ctx.lineTo(-10, 22);
      ctx.lineTo(-12, -16);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#7c8eb2';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // Geometric ward sigil
      ctx.strokeStyle = '#68d4ff';
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.lineTo(6, 0);
      ctx.lineTo(0, 12);
      ctx.lineTo(-6, 0);
      ctx.closePath();
      ctx.stroke();
      lights.push({ x: cx, y: cy, r: 85, color: '#5ec8ff', alpha: 0.26 });
    } else {
      // Fallback inanimate construct diamond
      ctx.fillStyle = flash ? '#ffffff' : e.color || '#7c889e';
      ctx.fillRect(-12, -16, 24, 32);
    }

    ctx.restore();

    // Status overlays
    this._drawStatusOverlays(ctx, e, cx, cy, Math.max(w, h) * 0.55);

    // Golden `!` Telegraph Glint
    if (telegraph) {
      this._drawTelegraphGlint(ctx, cx, cy - h * 0.72, 1);
    }

    // Health & Stagger bar
    if (e.maxHp && e.hp < e.maxHp) {
      this._drawHealthBar(ctx, cx, cy - h * 0.65 - 10, 34, e.hp, e.maxHp, e.stagger, e.maxStagger);
    }
  };

  /* --------------------------------------------------------------------------
   * Bosses — All 5 Massive Architectural & Relic Titans (ZERO Living Beings)
   * -------------------------------------------------------------------------- */
  Renderer.prototype._drawBoss = function (ctx, b, lights) {
    var cx = b.x + (b.w ? b.w * 0.5 : 0);
    var cy = b.y + (b.h ? b.h * 0.5 : 0);
    if (b.w === undefined && b.h === undefined) {
      cx = b.x;
      cy = b.y;
    }
    var kind = (b.id || b.type || 'tolling_belfry').toLowerCase();
    var t = this.time;
    var flash = b.hitFlash > 0;
    var telegraph = b.telegraph > 0 || b.state === 'telegraph' || b.state === 'windup';
    var phase = b.phase || 1;

    ctx.save();
    ctx.translate(cx, cy);

    if (kind === 'tolling_belfry') {
      var swing = b.angle !== undefined ? b.angle : Math.sin(t * 2.2) * 0.14;
      // Heavy iron suspension chains
      ctx.strokeStyle = '#535d70';
      ctx.lineWidth = 5;
      ctx.setLineDash([8, 4]);
      ctx.beginPath();
      ctx.moveTo(-14, -54);
      ctx.lineTo(-14, -220);
      ctx.moveTo(14, -54);
      ctx.lineTo(14, -220);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.rotate(swing);
      // Colossal cracked bronze cathedral bell silhouette
      ctx.fillStyle = flash ? '#ffffff' : '#7b633c';
      ctx.beginPath();
      ctx.moveTo(-24, -52);
      ctx.quadraticCurveTo(0, -64, 24, -52);
      ctx.lineTo(36, 18);
      ctx.lineTo(54, 42);
      ctx.lineTo(-54, 42);
      ctx.lineTo(-36, 18);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#cfa95c';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      // Decorative gothic relief bands
      ctx.fillStyle = '#4f3d23';
      ctx.fillRect(-35, 6, 70, 6);
      ctx.fillRect(-46, 28, 92, 5);
      // Glowing structural crack
      ctx.strokeStyle = phase > 1 ? '#ff9d3b' : '#241c12';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-12, -24);
      ctx.lineTo(4, -4);
      ctx.lineTo(-6, 18);
      ctx.lineTo(8, 38);
      ctx.stroke();
      // Heavy bronze clapper
      ctx.fillStyle = '#d9b562';
      ctx.beginPath();
      ctx.arc(Math.sin(t * 4) * 8, 48, 12, 0, Math.PI * 2);
      ctx.fill();
      lights.push({ x: cx, y: cy, r: 170, color: '#e6b450', alpha: 0.28 });
    } else if (kind === 'crucible_maw') {
      // Towering Mechanical Blast-Furnace on Iron Rails
      // Twin smokestacks
      ctx.fillStyle = flash ? '#ffffff' : '#2b2f3a';
      ctx.fillRect(-44, -84, 18, 42);
      ctx.fillRect(26, -84, 18, 42);
      // Main riveted iron furnace body
      ctx.fillStyle = flash ? '#ffffff' : '#383d4a';
      ctx.fillRect(-56, -48, 112, 88);
      ctx.strokeStyle = '#6c758a';
      ctx.lineWidth = 3;
      ctx.strokeRect(-56, -48, 112, 88);
      // Grated molten furnace chamber
      var glow = 0.75 + 0.25 * Math.sin(t * 7);
      ctx.fillStyle = hexToRgba('#ff6a18', glow);
      ctx.fillRect(-36, -24, 72, 44);
      ctx.fillStyle = '#ffe285';
      ctx.fillRect(-24, -14, 48, 24);
      // Vertical iron grate bars
      ctx.fillStyle = '#1e2129';
      for (var gx = -28; gx <= 28; gx += 14) {
        ctx.fillRect(gx - 2, -24, 4, 44);
      }
      // Side pistons
      var pist = Math.sin(t * 5) * 8;
      ctx.fillStyle = '#7e889e';
      ctx.fillRect(-66, -12 + pist, 10, 34);
      ctx.fillRect(56, -12 - pist, 10, 34);
      // Iron rail wheels
      ctx.fillStyle = '#242830';
      ctx.beginPath();
      ctx.arc(-34, 44, 14, 0, Math.PI * 2);
      ctx.arc(34, 44, 14, 0, Math.PI * 2);
      ctx.fill();
      lights.push({ x: cx, y: cy, r: 190, color: '#ff6a1a', alpha: 0.36 });
    } else if (kind === 'astrolabe_sovereign') {
      // Concentric Rotating Brass Astronomical Rings + Obsidian Monolith
      var ringRadii = [68, 50, 34];
      for (var ri = 0; ri < ringRadii.length; ri++) {
        ctx.save();
        ctx.rotate(t * (ri % 2 === 0 ? 0.7 : -1.1) + ri);
        ctx.strokeStyle = flash ? '#ffffff' : ri === 0 ? '#d8ad54' : '#a8843e';
        ctx.lineWidth = 4 - ri * 0.6;
        ctx.beginPath();
        ctx.ellipse(0, 0, ringRadii[ri], ringRadii[ri] * (0.55 + ri * 0.18), 0, 0, Math.PI * 2);
        ctx.stroke();
        // Degree nodes on ring
        ctx.fillStyle = '#fff0b8';
        ctx.fillRect(ringRadii[ri] - 3, -3, 6, 6);
        ctx.fillRect(-ringRadii[ri] - 3, -3, 6, 6);
        ctx.restore();
      }
      // Central floating faceted obsidian monolith
      ctx.fillStyle = flash ? '#ffffff' : '#1b1924';
      ctx.beginPath();
      ctx.moveTo(0, -32);
      ctx.lineTo(16, 0);
      ctx.lineTo(0, 32);
      ctx.lineTo(-16, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#78d8ff';
      ctx.lineWidth = 2;
      ctx.stroke();
      lights.push({ x: cx, y: cy, r: 195, color: '#70c8ff', alpha: 0.34 });
    } else if (kind === 'edict_champion') {
      if (phase === 1) {
        // Phase 1: Massive Mirror-Rival Greatsword ("The Edict's Greatsword")
        var tilt = b.angle !== undefined ? b.angle : Math.sin(t * 2.8) * 0.12;
        ctx.rotate(tilt);
        // Regal crimson-gold aura
        ctx.strokeStyle = 'rgba(224,72,88,0.5)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 56, 0, Math.PI * 2);
        ctx.stroke();
        // Massive Greatsword Blade
        ctx.fillStyle = flash ? '#ffffff' : '#2a2d3a';
        ctx.beginPath();
        ctx.moveTo(0, -76);
        ctx.lineTo(14, -52);
        ctx.lineTo(12, 24);
        ctx.lineTo(-12, 24);
        ctx.lineTo(-14, -52);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#e8b954';
        ctx.fillRect(-2, -64, 4, 84);
        // Crowned Crossguard
        ctx.fillStyle = '#c4963c';
        ctx.fillRect(-30, 22, 60, 10);
        ctx.fillRect(-6, 32, 12, 22);
        lights.push({ x: cx, y: cy, r: 170, color: '#e6495a', alpha: 0.32 });
      } else {
        // Phase 2: The Iron Edict Core (Fortress-Monolith of Chains & Seals)
        ctx.fillStyle = flash ? '#ffffff' : '#262b38';
        ctx.beginPath();
        for (var hx = 0; hx < 6; hx++) {
          var ha = (hx * Math.PI) / 3 + t * 0.25;
          var px = Math.cos(ha) * 58;
          var py = Math.sin(ha) * 58;
          if (hx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#f2c14e';
        ctx.lineWidth = 3;
        ctx.stroke();
        // Glowing Sovereign Seal geometry
        ctx.strokeStyle = '#ff5464';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 28, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#ff7254';
        ctx.beginPath();
        ctx.arc(0, 0, 12 + Math.sin(t * 8) * 2, 0, Math.PI * 2);
        ctx.fill();
        lights.push({ x: cx, y: cy, r: 210, color: '#ff5864', alpha: 0.38 });
      }
    } else {
      // True Final Boss: The Astral Bell-Heart
      // Celestial clockwork rings
      ctx.save();
      ctx.rotate(t * 0.5);
      ctx.strokeStyle = '#c2e4ff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 74, 0, Math.PI * 2);
      ctx.stroke();
      for (var ar = 0; ar < 8; ar++) {
        var ang = (ar * Math.PI) / 4;
        ctx.fillStyle = '#ffe599';
        ctx.fillRect(Math.cos(ang) * 74 - 3, Math.sin(ang) * 74 - 3, 6, 6);
      }
      ctx.restore();

      // Fractured starlight bell-core
      ctx.fillStyle = flash ? '#ffffff' : '#394664';
      ctx.beginPath();
      ctx.moveTo(-26, -48);
      ctx.quadraticCurveTo(0, -64, 26, -48);
      ctx.lineTo(44, 34);
      ctx.lineTo(-44, 34);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#9ee4ff';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      // Luminous core fissure
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(0, -34);
      ctx.lineTo(12, 4);
      ctx.lineTo(0, 26);
      ctx.lineTo(-12, 4);
      ctx.closePath();
      ctx.fill();
      lights.push({ x: cx, y: cy, r: 230, color: '#8ad8ff', alpha: 0.42 });
    }

    ctx.restore();

    this._drawStatusOverlays(ctx, b, cx, cy, 56);
    if (telegraph) {
      this._drawTelegraphGlint(ctx, cx, cy - 78, 1);
    }
  };

  /* --------------------------------------------------------------------------
   * 5-Layer Modular Sword Drawing (Shared by Player & Forge Preview)
   * -------------------------------------------------------------------------- */
  function drawBladeProfile(ctx, bladeId, metal, time) {
    ctx.save();
    ctx.beginPath();
    if (bladeId === 'scimitar') {
      ctx.moveTo(-3, 6);
      ctx.quadraticCurveTo(-8, -14, 4, -36);
      ctx.quadraticCurveTo(9, -16, 4, 6);
    } else if (bladeId === 'flamberge') {
      ctx.moveTo(-4, 6);
      for (var fy = 2; fy >= -30; fy -= 6) {
        var wv = Math.sin(fy * 0.55) * 2.2;
        ctx.lineTo(-3.5 + wv, fy);
      }
      ctx.lineTo(0, -38);
      for (var fy2 = -30; fy2 <= 2; fy2 += 6) {
        var wv2 = Math.sin(fy2 * 0.55) * 2.2;
        ctx.lineTo(3.5 + wv2, fy2);
      }
    } else if (bladeId === 'claymore') {
      ctx.moveTo(-6, 6);
      ctx.lineTo(-6.5, -28);
      ctx.lineTo(0, -40);
      ctx.lineTo(6.5, -28);
      ctx.lineTo(6, 6);
    } else if (bladeId === 'rapier') {
      ctx.moveTo(-2.5, 6);
      ctx.lineTo(-1.4, -30);
      ctx.lineTo(0, -42);
      ctx.lineTo(1.4, -30);
      ctx.lineTo(2.5, 6);
    } else if (bladeId === 'katana') {
      ctx.moveTo(-2.5, 6);
      ctx.quadraticCurveTo(-4.5, -16, 2.5, -39);
      ctx.lineTo(4.2, -33);
      ctx.quadraticCurveTo(-0.5, -14, 2.2, 6);
    } else {
      // Classic Knight's Longsword
      ctx.moveTo(-4, 6);
      ctx.lineTo(-3.6, -28);
      ctx.lineTo(0, -38);
      ctx.lineTo(3.6, -28);
      ctx.lineTo(4, 6);
    }
    ctx.closePath();

    // Base metal gradient
    var grad = ctx.createLinearGradient(-6, 0, 6, 0);
    grad.addColorStop(0, metal.dark);
    grad.addColorStop(0.45, metal.hi);
    grad.addColorStop(1, metal.base);
    ctx.fillStyle = grad;
    ctx.fill();

    // Metal pattern accents clipped inside blade
    ctx.save();
    ctx.clip();
    if (metal.pattern === 'damascus') {
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1;
      for (var dy = -38; dy < 8; dy += 5) {
        ctx.beginPath();
        ctx.moveTo(-8, dy);
        ctx.quadraticCurveTo(0, dy + 3, 8, dy - 1);
        ctx.stroke();
      }
    } else if (metal.pattern === 'kintsugi') {
      ctx.strokeStyle = '#f6c85f';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-5, -22);
      ctx.lineTo(1, -15);
      ctx.lineTo(-2, -6);
      ctx.lineTo(5, 0);
      ctx.stroke();
    } else if (metal.pattern === 'obsidian') {
      ctx.strokeStyle = 'rgba(255,120,56,0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -34);
      ctx.lineTo(0, 4);
      ctx.stroke();
    } else if (metal.pattern === 'ruin') {
      ctx.fillStyle = 'rgba(180,128,76,0.3)';
      ctx.fillRect(-4, -18, 5, 6);
      ctx.fillRect(0, -8, 4, 5);
    }
    // Animated metallic sheen sweep
    var sheenY = ((time * 28) % 68) - 46;
    ctx.fillStyle = 'rgba(255,255,255,0.32)';
    ctx.beginPath();
    ctx.moveTo(-10, sheenY);
    ctx.lineTo(10, sheenY - 6);
    ctx.lineTo(10, sheenY - 2);
    ctx.lineTo(-10, sheenY + 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Central fuller & crisp edge highlight
    ctx.strokeStyle = metal.edge;
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(-0.6, -24, 1.2, 26);
    ctx.restore();
  }

  function drawCrossguardAndHilt(ctx, guardId, metal) {
    ctx.save();
    // Leather-wrapped grip
    ctx.fillStyle = '#3a2a24';
    ctx.fillRect(-2, 7, 4, 11);
    ctx.fillStyle = '#5c4438';
    ctx.fillRect(-2, 9, 4, 2);
    ctx.fillRect(-2, 13, 4, 2);

    // Crossguard silhouette
    if (guardId === 'winged') {
      ctx.fillStyle = '#d4af5a';
      ctx.beginPath();
      ctx.moveTo(-13, 2);
      ctx.lineTo(-5, 9);
      ctx.lineTo(5, 9);
      ctx.lineTo(13, 2);
      ctx.lineTo(9, 10);
      ctx.lineTo(-9, 10);
      ctx.closePath();
      ctx.fill();
    } else if (guardId === 'ringed') {
      ctx.strokeStyle = '#9aa6ba';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 12, 7, -Math.PI * 0.25, Math.PI * 1.25);
      ctx.stroke();
      ctx.fillStyle = '#b4c0d4';
      ctx.fillRect(-9, 5, 18, 3);
    } else if (guardId === 'obsidian') {
      ctx.fillStyle = '#252130';
      ctx.beginPath();
      ctx.moveTo(-12, 4);
      ctx.lineTo(-4, 9);
      ctx.lineTo(4, 9);
      ctx.lineTo(12, 4);
      ctx.lineTo(6, 11);
      ctx.lineTo(-6, 11);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ff7a38';
      ctx.fillRect(-3, 6, 6, 2);
    } else if (guardId === 'crowned') {
      ctx.fillStyle = '#e0b44c';
      ctx.fillRect(-10, 5, 20, 4);
      ctx.beginPath();
      ctx.moveTo(-8, 5);
      ctx.lineTo(-6, 1);
      ctx.lineTo(-2, 5);
      ctx.lineTo(0, 0);
      ctx.lineTo(2, 5);
      ctx.lineTo(6, 1);
      ctx.lineTo(8, 5);
      ctx.closePath();
      ctx.fill();
    } else if (guardId === 'iron_bar') {
      ctx.fillStyle = '#6c7585';
      ctx.fillRect(-9, 5, 18, 3.5);
    } else {
      // Classic Cruciform
      ctx.fillStyle = '#c8a85c';
      ctx.fillRect(-11, 5, 22, 4);
      ctx.fillStyle = '#f0d88c';
      ctx.fillRect(-11, 5, 22, 1.5);
    }

    // Faceted Pommel
    ctx.fillStyle = guardId === 'obsidian' ? '#2c2638' : '#d4b262';
    ctx.beginPath();
    ctx.moveTo(0, 17);
    ctx.lineTo(4, 20.5);
    ctx.lineTo(0, 24);
    ctx.lineTo(-4, 20.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawRibbonChain(ctx, nodes, ribStyle) {
    if (!nodes || nodes.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    var drawStrand = function (offsetY, scaleW) {
      for (var i = 0; i < nodes.length - 1; i++) {
        var a = nodes[i];
        var b = nodes[i + 1];
        var frac = i / (nodes.length - 1);
        ctx.strokeStyle = i === nodes.length - 2 && ribStyle.glowTip ? ribStyle.glowTip : i % 2 === 0 ? ribStyle.main : ribStyle.hi;
        ctx.lineWidth = Math.max(1.2, (4.2 - frac * 2.6) * scaleW);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y + offsetY * frac);
        ctx.lineTo(b.x, b.y + offsetY * (frac + 0.15));
        ctx.stroke();
      }
    };

    if (ribStyle.twin) {
      drawStrand(-5, 0.85);
      drawStrand(5, 0.85);
    } else {
      drawStrand(0, 1.0);
    }
    ctx.restore();
  }

  /* --------------------------------------------------------------------------
   * Player Renderer (All 5 Modular Layers + Orbiting Relics)
   * -------------------------------------------------------------------------- */
  Renderer.prototype._drawPlayer = function (ctx, p, dt, lights) {
    var cx = p.x + (p.w ? p.w * 0.5 : 0);
    var cy = p.y + (p.h ? p.h * 0.5 : 0);
    if (p.w === undefined && p.h === undefined) {
      cx = p.x;
      cy = p.y;
    }
    var dir = p.facing === -1 || p.dir === -1 ? -1 : 1;
    var cos = p.cosmetics || {};
    var bladeId = resolveCosmeticId(cos.blade, 'longsword');
    var guardId = resolveCosmeticId(cos.guard, 'cruciform');
    var metal = resolveMetal(cos);
    var ribbon = resolveRibbon(cos);
    var trail = resolveTrail(cos);
    var t = this.time;

    // Compute sword hover & momentum tilt
    var vx = p.vx || 0;
    var vy = p.vy || 0;
    var dashing = !!p.isDashing || p.dashTimer > 0;
    var wallSlide = !!p.wallSlide || !!p.onWall;
    var plunging = !!p.isPlunging || !!p.plunging || p.state === 'PLUNGE_SLAM';
    var bob = (dashing || plunging) ? 0 : Math.sin(t * 5.2) * 2.5;

    var baseAng = p.bladeAngle !== undefined ? p.bladeAngle : (p.angle !== undefined ? p.angle : clamp(vx * 0.0018, -0.45, 0.45));
    var angle = baseAng;
    if (plunging) angle = Math.PI;
    else if (dashing) angle = dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    else if (wallSlide) angle = dir > 0 ? Math.PI * 0.42 : -Math.PI * 0.42;
    else if (p.attackAngle !== undefined && p.attackTimer > 0) angle = p.attackAngle;
    else if (p.spinAngle) angle = p.spinAngle;

    // Dead Cells Ground-Smash vertical lance streak
    if (plunging && !(p.plungeWindup > 0)) {
      ctx.save();
      var gradP = ctx.createLinearGradient(cx, cy - 78, cx, cy + 28);
      gradP.addColorStop(0, 'rgba(200, 240, 255, 0)');
      gradP.addColorStop(0.55, 'rgba(130, 220, 255, 0.48)');
      gradP.addColorStop(1, 'rgba(255, 255, 255, 0.92)');
      ctx.fillStyle = gradP;
      ctx.beginPath();
      ctx.moveTo(cx - 10, cy - 72);
      ctx.lineTo(cx + 10, cy - 72);
      ctx.lineTo(cx + 3, cy + 32);
      ctx.lineTo(cx, cy + 44);
      ctx.lineTo(cx - 3, cy + 32);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      if (lights) lights.push({ x: cx, y: cy + 24, r: 90, color: '#9ee8ff', alpha: 0.45 });
    } else if (plunging && p.plungeWindup > 0) {
      // Apex freeze glint ring before rocket descent
      ctx.save();
      ctx.strokeStyle = 'rgba(232, 248, 255, 0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 18 + (0.065 - p.plungeWindup) * 240, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Record Phase-Dash spectral afterimages (Layer 4)
    if (dashing) {
      this.afterimages.push({ x: cx, y: cy + bob, angle: angle, alpha: 0.65, color: trail.mid });
    }
    for (var ai = this.afterimages.length - 1; ai >= 0; ai--) {
      this.afterimages[ai].alpha -= dt * 3.8;
      if (this.afterimages[ai].alpha <= 0) this.afterimages.splice(ai, 1);
    }

    // Update Blade Tip/Hilt history for Layer 0 Tapered Slash Trail
    var tipX = cx + Math.sin(angle) * 38;
    var tipY = cy + bob - Math.cos(angle) * 38;
    var hiltX = cx - Math.sin(angle) * 10;
    var hiltY = cy + bob + Math.cos(angle) * 10;
    if (dashing || p.attackTimer > 0 || plunging || Math.hypot(vx, vy) > 160) {
      this.trailHistory.unshift({ tx: tipX, ty: tipY, hx: hiltX, hy: hiltY, life: 1 });
      if (this.trailHistory.length > 9) this.trailHistory.pop();
    }
    for (var ti = this.trailHistory.length - 1; ti >= 0; ti--) {
      this.trailHistory[ti].life -= dt * 7.5;
      if (this.trailHistory[ti].life <= 0) this.trailHistory.splice(ti, 1);
    }

    // LAYER 0: Dynamic Tapered Slash Trail Polygon & Aura
    if (this.trailHistory.length >= 2) {
      ctx.save();
      for (var k = 0; k < this.trailHistory.length - 1; k++) {
        var a = this.trailHistory[k];
        var b = this.trailHistory[k + 1];
        ctx.fillStyle = hexToRgba(trail.mid, a.life * 0.32);
        ctx.beginPath();
        ctx.moveTo(a.tx, a.ty);
        ctx.lineTo(b.tx, b.ty);
        ctx.lineTo(b.hx, b.hy);
        ctx.lineTo(a.hx, a.hy);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // LAYER 4 (behind): Phase-Dash Spectral Afterimages
    for (var fi = 0; fi < this.afterimages.length; fi++) {
      var img = this.afterimages[fi];
      ctx.save();
      ctx.globalAlpha = img.alpha * 0.55;
      ctx.translate(img.x, img.y);
      ctx.rotate(img.angle);
      ctx.fillStyle = img.color;
      ctx.fillRect(-3, -34, 6, 48);
      ctx.fillRect(-10, 5, 20, 3);
      ctx.restore();
    }

    // LAYER 1: 6-Segment Verlet Cloth Pommel Ribbon
    var pomX = cx - Math.sin(angle) * 23;
    var pomY = cy + bob + Math.cos(angle) * 23;
    if (!this.ribbonInit || Math.hypot(pomX - this.ribbonNodes[0].x, pomY - this.ribbonNodes[0].y) > 180) {
      this.ribbonNodes = this._createRibbonChain(pomX, pomY, 6);
      this.ribbonInit = true;
    }
    this.ribbonNodes[0].x = pomX;
    this.ribbonNodes[0].y = pomY;
    var windX = -dir * 26 + Math.sin(t * 4.5) * 14 - vx * 0.08;
    var gravY = 38;
    for (var rn = 1; rn < this.ribbonNodes.length; rn++) {
      var nd = this.ribbonNodes[rn];
      var nvx = (nd.x - nd.ox) * 0.86;
      var nvy = (nd.y - nd.oy) * 0.86;
      nd.ox = nd.x;
      nd.oy = nd.y;
      nd.x += nvx + windX * dt * dt * 22;
      nd.y += nvy + gravY * dt * dt * 22;
    }
    var segLen = 5.5;
    for (var iter = 0; iter < 4; iter++) {
      this.ribbonNodes[0].x = pomX;
      this.ribbonNodes[0].y = pomY;
      for (var c = 0; c < this.ribbonNodes.length - 1; c++) {
        var n1 = this.ribbonNodes[c];
        var n2 = this.ribbonNodes[c + 1];
        var dx = n2.x - n1.x;
        var dy = n2.y - n1.y;
        var dist = Math.hypot(dx, dy) || 0.001;
        var diff = (dist - segLen) / dist;
        if (c === 0) {
          n2.x -= dx * diff;
          n2.y -= dy * diff;
        } else {
          n1.x += dx * diff * 0.5;
          n1.y += dy * diff * 0.5;
          n2.x -= dx * diff * 0.5;
          n2.y -= dy * diff * 0.5;
        }
      }
    }
    drawRibbonChain(ctx, this.ribbonNodes, ribbon);

    // LAYER 2 & 3: Modular Blade Profile + Crossguard & Hilt
    ctx.save();
    ctx.translate(cx, cy + bob);
    ctx.rotate(angle);
    if (p.invulnTimer > 0 && Math.floor(t * 24) % 2 === 0 && !dashing) {
      ctx.globalAlpha = 0.45;
    }
    drawBladeProfile(ctx, bladeId, metal, t);
    drawCrossguardAndHilt(ctx, guardId, metal);
    ctx.restore();

    // LAYER 4 (front): Perfect-Phase Ring, Parry Shield & Orbiting Recruited Relics
    if (p.perfectPhaseTimer > 0) {
      var pr = 22 + (1 - clamp(p.perfectPhaseTimer, 0, 1)) * 28;
      ctx.save();
      ctx.strokeStyle = '#ffe585';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, pr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (p.parryTimer > 0 || p.blocking) {
      ctx.save();
      ctx.strokeStyle = '#78e6ff';
      ctx.fillStyle = 'rgba(110,220,255,0.22)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx + dir * 16, cy, 20, -Math.PI * 0.45, Math.PI * 0.45, dir < 0);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Orbiting Recruited Secondary Relic spectral icon behind pommel
    if (p.secondary || p.secondaryRelic) {
      var sec = p.secondary || p.secondaryRelic;
      var sx = cx - dir * 24 + Math.cos(t * 3) * 3;
      var sy = cy - 10 + Math.sin(t * 3.8) * 4;
      ctx.save();
      ctx.globalAlpha = 0.72;
      ctx.translate(sx, sy);
      ctx.strokeStyle = '#8ad4ff';
      ctx.fillStyle = 'rgba(138,212,255,0.28)';
      ctx.lineWidth = 1.5;
      var skind = (sec.kind || sec.id || 'shield').toLowerCase();
      if (skind.indexOf('shield') !== -1 || skind.indexOf('buckler') !== -1) {
        ctx.beginPath();
        ctx.moveTo(-6, -7);
        ctx.lineTo(6, -7);
        ctx.lineTo(5, 3);
        ctx.lineTo(0, 8);
        ctx.lineTo(-5, 3);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (skind.indexOf('hammer') !== -1 || skind === 'heavy') {
        ctx.fillRect(-7, -7, 14, 6);
        ctx.fillRect(-1.5, -1, 3, 10);
      } else {
        // Spectral bow/knives/pike sigil
        ctx.beginPath();
        ctx.moveTo(0, -8);
        ctx.lineTo(6, 0);
        ctx.lineTo(0, 8);
        ctx.lineTo(-6, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Orbiting Skill Sigil Pips
    var skills = p.skills;
    if (skills && skills.length) {
      for (var sk = 0; sk < Math.min(2, skills.length); sk++) {
        if (!skills[sk]) continue;
        var sang = t * 2.2 + sk * Math.PI;
        var kx = cx - dir * 16 + Math.cos(sang) * 10;
        var ky = cy + 12 + Math.sin(sang) * 5;
        ctx.fillStyle = sk === 0 ? '#ffb84d' : '#a878ff';
        ctx.fillRect(kx - 2.5, ky - 2.5, 5, 5);
      }
    }

    // Player light halo
    lights.push({ x: cx, y: cy, r: 120, color: trail.mid || '#c6d8ee', alpha: 0.24 });
  };

  /* --------------------------------------------------------------------------
   * Public Sword Forge Preview Renderer (Live Animated 5-Layer Preview)
   * -------------------------------------------------------------------------- */
  Renderer.prototype.renderSwordPreview = function (ctx, x, y, scale, cosmetics, time) {
    if (!ctx) return;
    var t = time !== undefined ? time : this.time;
    var sc = scale || 2.4;
    var cos = cosmetics || {};
    var bladeId = resolveCosmeticId(cos.blade, 'longsword');
    var guardId = resolveCosmeticId(cos.guard, 'cruciform');
    var metal = resolveMetal(cos);
    var ribbon = resolveRibbon(cos);
    var trail = resolveTrail(cos);

    ctx.save();
    ctx.translate(x, y);

    // Subtle forge pedestal radial glow
    var glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 56 * sc);
    glow.addColorStop(0, hexToRgba(trail.mid, 0.28));
    glow.addColorStop(0.6, hexToRgba(trail.mid, 0.08));
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-60 * sc, -60 * sc, 120 * sc, 120 * sc);

    // Layer 0: Orbiting trail shimmer arc
    ctx.strokeStyle = hexToRgba(trail.mid, 0.42);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 32 * sc, t * 1.4, t * 1.4 + Math.PI * 0.9);
    ctx.stroke();

    var bob = Math.sin(t * 2.6) * 4 * sc;
    var tilt = Math.sin(t * 1.7) * 0.1 + 0.22;

    ctx.save();
    ctx.translate(0, bob);
    ctx.scale(sc, sc);

    // Layer 1: Animated 6-segment fluttering pommel ribbon
    var pomX = -Math.sin(tilt) * 23;
    var pomY = Math.cos(tilt) * 23;
    var previewNodes = [];
    for (var i = 0; i < 6; i++) {
      previewNodes.push({
        x: pomX - i * 5.2 - Math.sin(t * 4.2 - i * 0.65) * (i * 1.1),
        y: pomY + i * 2.2 + Math.cos(t * 3.4 - i * 0.5) * (i * 0.9)
      });
    }
    drawRibbonChain(ctx, previewNodes, ribbon);

    // Layer 2 & 3: Blade + Crossguard/Hilt
    ctx.rotate(tilt);
    drawBladeProfile(ctx, bladeId, metal, t);
    drawCrossguardAndHilt(ctx, guardId, metal);

    // Layer 4: Subtle floating rune spark motes
    for (var m = 0; m < 4; m++) {
      var ma = t * 1.8 + m * 1.57;
      ctx.fillStyle = m % 2 === 0 ? trail.inner : trail.mid;
      ctx.fillRect(Math.cos(ma) * 18 - 1, Math.sin(ma) * 26 - 10, 2, 2);
    }

    ctx.restore();
    ctx.restore();
  };

  Renderer.renderSwordPreview = Renderer.prototype.renderSwordPreview;

  /* --------------------------------------------------------------------------
   * Slash Arcs, Projectiles, Particles, Dynamic Lights, Floating Texts
   * -------------------------------------------------------------------------- */
  Renderer.prototype._drawSlashArc = function (ctx, arc, cosmetics) {
    if (!arc) return;
    var trail = resolveTrail(cosmetics);
    var maxL = arc.maxLife || 0.2;
    var lifeNorm = clamp((arc.life !== undefined ? arc.life : 1) / Math.max(0.001, maxL), 0, 1);
    var r = arc.radius || arc.reach || 48;
    var start = arc.startAngle !== undefined ? arc.startAngle : -0.95;
    var end = arc.endAngle !== undefined ? arc.endAngle : 0.95;
    var col = arc.crit ? '#ffe066' : arc.color || trail.mid;

    ctx.save();
    ctx.translate(arc.x, arc.y);
    if (arc.facing === -1 || arc.dir === -1) ctx.scale(-1, 1);
    ctx.lineCap = 'round';

    // Outer bloom crescent
    ctx.strokeStyle = hexToRgba(col, lifeNorm * 0.34);
    ctx.lineWidth = (arc.crit ? 26 : 19) * (0.45 + 0.55 * lifeNorm);
    ctx.beginPath();
    ctx.arc(0, 0, r * (1.03 - 0.05 * lifeNorm), start, end);
    ctx.stroke();

    // Saturated Dead Cells sweep body
    ctx.strokeStyle = hexToRgba(col, lifeNorm * 0.92);
    ctx.lineWidth = (arc.crit ? 14 : 10) * (0.35 + 0.65 * lifeNorm);
    ctx.beginPath();
    ctx.arc(0, 0, r, start + 0.04, end - 0.04);
    ctx.stroke();

    // Razor-sharp pure-white core edge
    ctx.strokeStyle = hexToRgba('#ffffff', lifeNorm * 0.98);
    ctx.lineWidth = (arc.crit ? 5.5 : 3.5) * lifeNorm;
    ctx.beginPath();
    ctx.arc(0, 0, r + 2.5, start + 0.14, end - 0.14);
    ctx.stroke();

    // Crisp trailing spark ticks
    var mid = (start + end) * 0.5;
    ctx.fillStyle = hexToRgba('#ffffff', lifeNorm * 0.85);
    for (var s = -1; s <= 1; s += 2) {
      var ta = mid + s * (end - start) * 0.38;
      var sr = r + 6 + (1 - lifeNorm) * 10;
      ctx.fillRect(Math.cos(ta) * sr - 1.5, Math.sin(ta) * sr - 1.5, 3, 3);
    }
    ctx.restore();
  };

  Renderer.prototype._drawProjectile = function (ctx, pr, lights) {
    if (!pr) return;
    var x = pr.x;
    var y = pr.y;
    var ang = pr.angle !== undefined ? pr.angle : Math.atan2(pr.vy || 0, pr.vx || 1);
    var col = pr.color || (pr.fromPlayer ? '#9ee4ff' : '#ff6b54');

    ctx.save();
    ctx.translate(x, y);
    if (pr.kind === 'ring' || pr.type === 'sonic_ring') {
      ctx.strokeStyle = col;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius || 18, 0, Math.PI * 2);
      ctx.stroke();
    } else if (pr.kind === 'boulder' || pr.type === 'coal') {
      ctx.fillStyle = '#3b241d';
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius || 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ff7b24';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      ctx.rotate(ang);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(-8, -3.5);
      ctx.lineTo(-5, 0);
      ctx.lineTo(-8, 3.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-2, -1, 8, 2);
    }
    ctx.restore();

    lights.push({ x: x, y: y, r: 42, color: col, alpha: 0.24 });
  };

  Renderer.prototype._drawParticles = function (ctx, particles) {
    ctx.save();
    for (var i = 0; i < particles.length; i++) {
      var pt = particles[i];
      var a = clamp(pt.alpha !== undefined ? pt.alpha : pt.life !== undefined ? pt.life : 1, 0, 1);
      if (a <= 0.01) continue;
      ctx.globalAlpha = a;
      ctx.fillStyle = pt.color || '#ffd278';
      if (pt.kind === 'ring') {
        ctx.strokeStyle = pt.color || '#ffe499';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size || pt.r || 12, 0, Math.PI * 2);
        ctx.stroke();
      } else if (pt.kind === 'spark' && (pt.vx || pt.vy)) {
        ctx.strokeStyle = pt.color || '#ffe699';
        ctx.lineWidth = Math.max(1.2, pt.size || 2);
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        ctx.lineTo(pt.x - (pt.vx || 0) * 0.035, pt.y - (pt.vy || 0) * 0.035);
        ctx.stroke();
      } else {
        var sz = pt.size || 3;
        ctx.fillRect(pt.x - sz * 0.5, pt.y - sz * 0.5, sz, sz);
      }
    }
    ctx.restore();
  };

  Renderer.prototype._drawDynamicLights = function (ctx, lights) {
    if (!lights || !lights.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < lights.length; i++) {
      var l = lights[i];
      var r = l.r || 80;
      var g = ctx.createRadialGradient(l.x, l.y, 2, l.x, l.y, r);
      g.addColorStop(0, hexToRgba(l.color, l.alpha || 0.24));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(l.x - r, l.y - r, r * 2, r * 2);
    }
    ctx.restore();
  };

  Renderer.prototype._drawFloatingTexts = function (ctx, texts) {
    ctx.save();
    ctx.textAlign = 'center';
    for (var i = 0; i < texts.length; i++) {
      var ft = texts[i];
      var a = clamp(ft.alpha !== undefined ? ft.alpha : ft.life !== undefined ? ft.life : 1, 0, 1);
      ctx.globalAlpha = a;
      var size = ft.crit ? 17 : ft.size || 13;
      ctx.font = 'bold ' + size + 'px monospace';
      var txt = String(ft.text !== undefined ? ft.text : '');
      ctx.fillStyle = '#090b10';
      ctx.fillText(txt, ft.x + 1.5, ft.y + 1.5);
      ctx.fillStyle = ft.color || (ft.crit ? '#ffe169' : '#f2f5fa');
      ctx.fillText(txt, ft.x, ft.y);
    }
    ctx.restore();
  };

  Renderer.prototype._drawForegroundAtmosphere = function (ctx, biome, pal, hitFlash) {
    var w = this.w;
    var h = this.h;

    // Subtle gothic edge vignette
    var vig = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.34, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(5,7,12,0.52)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    // Hit / Parry / Damage screen flash
    if (hitFlash && hitFlash.alpha > 0.01) {
      ctx.fillStyle = hexToRgba(hitFlash.color || '#ffffff', clamp(hitFlash.alpha, 0, 0.55));
      ctx.fillRect(0, 0, w, h);
    } else if (typeof hitFlash === 'number' && hitFlash > 0.01) {
      ctx.fillStyle = 'rgba(255,255,255,' + clamp(hitFlash, 0, 0.45) + ')';
      ctx.fillRect(0, 0, w, h);
    }
  };

  REV.SoundEngine = SoundEngine;
  REV.Renderer = Renderer;
})(typeof window !== 'undefined' ? window : globalThis);
