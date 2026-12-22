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
   * 2. COSMETICS PALETTES & PIXEL-ART PRIMITIVES
   * ========================================================================== */
  var TARGET_PIX_H = 270;
  var TARGET_WORLD_H = 410;
  var OUTLINE_COL = '#090b12';

  var METAL_STYLES = {
    steel: { id: 'steel', base: '#cfd7e2', hi: '#f2f6fb', dark: '#5e6b7c', edge: '#ffffff', pattern: 'none' },
    forged_steel: { id: 'steel', base: '#cfd7e2', hi: '#f2f6fb', dark: '#5e6b7c', edge: '#ffffff', pattern: 'none' },
    damascus: { id: 'damascus', base: '#9ea8b8', hi: '#dce4ef', dark: '#465060', edge: '#eef4ff', pattern: 'damascus' },
    ripple_damascus: { id: 'damascus', base: '#9ea8b8', hi: '#dce4ef', dark: '#465060', edge: '#eef4ff', pattern: 'damascus' },
    obsidian: { id: 'obsidian', base: '#24222c', hi: '#4b455b', dark: '#0e0d12', edge: '#ff7838', pattern: 'obsidian' },
    volcanic_obsidian: { id: 'obsidian', base: '#24222c', hi: '#4b455b', dark: '#0e0d12', edge: '#ff7838', pattern: 'obsidian' },
    kintsugi: { id: 'kintsugi', base: '#3d414b', hi: '#6a7080', dark: '#1e2027', edge: '#f6c85f', pattern: 'kintsugi' },
    gilded_kintsugi: { id: 'kintsugi', base: '#3d414b', hi: '#6a7080', dark: '#1e2027', edge: '#f6c85f', pattern: 'kintsugi' },
    silver: { id: 'silver', base: '#dde9f8', hi: '#ffffff', dark: '#7c96b8', edge: '#c6e8ff', pattern: 'silver' },
    moonlit_silver: { id: 'silver', base: '#dde9f8', hi: '#ffffff', dark: '#7c96b8', edge: '#c6e8ff', pattern: 'silver' },
    ruin_iron: { id: 'ruin_iron', base: '#6f6762', hi: '#9e9289', dark: '#38322f', edge: '#c5996c', pattern: 'ruin' },
    weathered_ruin: { id: 'ruin_iron', base: '#6f6762', hi: '#9e9289', dark: '#38322f', edge: '#c5996c', pattern: 'ruin' }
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
    steel: { inner: '#ffffff', mid: '#c6d8ee', outer: '#7c9ec4' },
    ember: { inner: '#fff3c4', mid: '#ff7b29', outer: '#dc3e14' },
    cobalt: { inner: '#e8fcff', mid: '#48b8ff', outer: '#2a66ff' },
    frost: { inner: '#f4ffff', mid: '#8ceaff', outer: '#4eb8dc' },
    ink_gold: { inner: '#ffe082', mid: '#d49a2a', outer: '#3b2e1e' }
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
        id: id,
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

  function metalToAtlasParam(metal) {
    if (!metal) return 'steel';
    if (typeof metal === 'string') return metal;
    return {
      id: metal.id || 'steel',
      base: metal.base || '#cfd7e2',
      light: metal.hi || '#f2f6fb',
      dark: metal.dark || '#5e6b7c',
      vein: metal.edge || '#ffffff'
    };
  }

  /* --------------------------------------------------------------------------
   * Integer Pixel-Art Drawing Primitives (ZERO smooth ctx.arc / sub-pixel blur)
   * -------------------------------------------------------------------------- */
  function pixLine(ctx, x0, y0, x1, y1, color, size) {
    var ix0 = Math.round(x0);
    var iy0 = Math.round(y0);
    var ix1 = Math.round(x1);
    var iy1 = Math.round(y1);
    var sz = Math.max(1, Math.round(size || 1));
    var off = sz > 1 ? Math.floor(sz * 0.5) : 0;
    var dx = Math.abs(ix1 - ix0);
    var dy = -Math.abs(iy1 - iy0);
    var sx = ix0 < ix1 ? 1 : -1;
    var sy = iy0 < iy1 ? 1 : -1;
    var err = dx + dy;
    var guard = 0;
    ctx.fillStyle = color;
    while (guard++ < 1200) {
      ctx.fillRect(ix0 - off, iy0 - off, sz, sz);
      if (ix0 === ix1 && iy0 === iy1) break;
      var e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        ix0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        iy0 += sy;
      }
    }
  }

  function pixFilledCircle(ctx, cx, cy, r, color) {
    var icx = Math.round(cx);
    var icy = Math.round(cy);
    var ir = Math.max(1, Math.round(r));
    ctx.fillStyle = color;
    for (var dy = -ir; dy <= ir; dy++) {
      var span = Math.floor(Math.sqrt(ir * ir - dy * dy));
      ctx.fillRect(icx - span, icy + dy, span * 2 + 1, 1);
    }
  }

  function pixCircleRing(ctx, cx, cy, r, color, thickness) {
    var icx = Math.round(cx);
    var icy = Math.round(cy);
    var ir = Math.max(1, Math.round(r));
    var th = Math.max(1, Math.round(thickness || 1));
    var steps = Math.max(12, Math.round(ir * 5.2));
    var off = Math.floor(th * 0.5);
    ctx.fillStyle = color;
    var prevX = 1e9;
    var prevY = 1e9;
    for (var i = 0; i < steps; i++) {
      var a = (i / steps) * Math.PI * 2;
      var px = icx + Math.round(Math.cos(a) * ir);
      var py = icy + Math.round(Math.sin(a) * ir);
      if (px !== prevX || py !== prevY) {
        ctx.fillRect(px - off, py - off, th, th);
        prevX = px;
        prevY = py;
      }
    }
  }

  function pixArc(ctx, cx, cy, r, startAng, endAng, color, thickness, flipX) {
    var icx = Math.round(cx);
    var icy = Math.round(cy);
    var ir = Math.max(2, Math.round(r));
    var th = Math.max(1, Math.round(thickness || 1));
    var span = endAng - startAng;
    var steps = Math.max(10, Math.round(Math.abs(span) * ir * 1.45));
    var off = Math.floor(th * 0.5);
    var dir = flipX ? -1 : 1;
    ctx.fillStyle = color;
    var prevX = 1e9;
    var prevY = 1e9;
    for (var i = 0; i <= steps; i++) {
      var f = i / steps;
      var a = startAng + span * f;
      // Taper thickness at arc ends for razor-sharp Dead Cells crescent tips
      var taper = Math.sin(f * Math.PI);
      var curTh = Math.max(1, Math.round(th * (0.25 + 0.75 * taper)));
      var curOff = Math.floor(curTh * 0.5);
      var px = icx + Math.round(Math.cos(a) * ir) * dir;
      var py = icy + Math.round(Math.sin(a) * ir);
      if (px !== prevX || py !== prevY || curTh > 1) {
        ctx.fillRect(px - curOff, py - curOff, curTh, curTh);
        prevX = px;
        prevY = py;
      }
    }
  }

  function pixSteppedLight(ctx, cx, cy, r, color, alpha) {
    var icx = Math.round(cx);
    var icy = Math.round(cy);
    var ir = Math.max(8, Math.round((r || 60) * 0.78));
    // Gentle atmospheric Dead Cells glow — never blows out foreground pixel art
    var a = clamp((alpha || 0.18) * 0.36, 0.02, 0.15);
    if (typeof ctx.createRadialGradient === 'function') {
      var g = ctx.createRadialGradient(icx, icy, 1, icx, icy, ir);
      g.addColorStop(0, hexToRgba(color, a));
      g.addColorStop(0.45, hexToRgba(color, a * 0.48));
      g.addColorStop(1, hexToRgba(color, 0));
      ctx.fillStyle = g;
      ctx.fillRect(icx - ir, icy - ir, ir * 2, ir * 2);
    } else {
      ctx.fillStyle = hexToRgba(color, a * 0.5);
      ctx.fillRect(icx - Math.round(ir * 0.5), icy - Math.round(ir * 0.5), ir, ir);
    }
  }

  function drawPixelTextSafe(ctx, text, x, y, color, outlineColor, scale, align) {
    var atlas = REV.PixelAtlas;
    if (atlas && typeof atlas.drawPixelText === 'function') {
      atlas.drawPixelText(ctx, text, Math.round(x), Math.round(y), color, outlineColor, scale || 1, align || 'center');
      return;
    }
    ctx.save();
    ctx.font = 'bold ' + Math.max(8, Math.round(8 * (scale || 1))) + 'px monospace';
    ctx.textAlign = align || 'center';
    if (outlineColor) {
      ctx.fillStyle = outlineColor;
      ctx.fillText(String(text), Math.round(x) + 1, Math.round(y) + 1);
    }
    ctx.fillStyle = color || '#ffffff';
    ctx.fillText(String(text), Math.round(x), Math.round(y));
    ctx.restore();
  }

  function measurePixelTextSafe(text, scale) {
    var atlas = REV.PixelAtlas;
    if (atlas && typeof atlas.measurePixelText === 'function') {
      return atlas.measurePixelText(text, scale || 1);
    }
    var s = String(text == null ? '' : text);
    var sc = Math.max(1, Math.round(scale || 1));
    return { width: Math.max(0, (s.length * 6 - 1) * sc), height: 7 * sc };
  }

  /* ==========================================================================
   * 3. RENDERER — True 270p Pixel-Art Framebuffer + PixelAtlas Sprite Engine
   * ========================================================================== */
  function Renderer(canvas) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d', { alpha: false }) : null;
    this.dpr = 1;
    this.w = 960;
    this.h = 540;
    this.time = 0;

    // Low-resolution 270p internal pixel-art framebuffer
    this.pixH = TARGET_PIX_H;
    this.pixW = 480;
    this.pixCanvas = null;
    this.pixCtx = null;
    this.worldToPix = TARGET_PIX_H / TARGET_WORLD_H;
    this.worldViewW = this.pixW / this.worldToPix;
    this.worldViewH = TARGET_WORLD_H;
    this.viewScale = 1;

    // Active frame projection parameters
    this._camX = 0;
    this._camY = 0;
    this._scale = this.worldToPix;
    this._zoom = 1;
    this._rw = this.pixW;
    this._rh = this.pixH;

    // 6-segment Verlet cloth chain for player pommel ribbon (world coordinates)
    this.ribbonNodes = this._createRibbonChain(0, 0, 6);
    this.ribbonInit = false;

    // Dynamic blade slash trail history & dash afterimages
    this.trailHistory = [];
    this.afterimages = [];

    // Pre-seeded ambient weather motes
    this.ambientMotes = [];
    for (var i = 0; i < 72; i++) {
      this.ambientMotes.push({
        x: Math.random(),
        y: Math.random(),
        z: 0.35 + Math.random() * 0.65,
        s: Math.random() < 0.72 ? 1 : 2,
        ph: Math.random() * Math.PI * 2
      });
    }

    if (canvas) this.resize();
    else this._ensurePixelBuffer();
  }

  Renderer.prototype._createRibbonChain = function (x, y, count) {
    var arr = [];
    for (var i = 0; i < count; i++) {
      arr.push({ x: x - i * 5, y: y + i * 2, ox: x - i * 5, oy: y + i * 2 });
    }
    return arr;
  };

  Renderer.prototype._ensurePixelBuffer = function () {
    var aspect = this.w / Math.max(1, this.h);
    this.pixH = TARGET_PIX_H;
    this.pixW = Math.max(320, Math.round(TARGET_PIX_H * aspect));
    this.worldToPix = TARGET_PIX_H / TARGET_WORLD_H;
    this.worldViewW = this.pixW / this.worldToPix;
    this.worldViewH = TARGET_WORLD_H;
    this.viewScale = this.h / TARGET_WORLD_H;

    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      if (!this.pixCanvas) {
        this.pixCanvas = document.createElement('canvas');
        this.pixCtx = this.pixCanvas && typeof this.pixCanvas.getContext === 'function'
          ? this.pixCanvas.getContext('2d', { alpha: false })
          : null;
      }
      if (this.pixCanvas) {
        if (this.pixCanvas.width !== this.pixW || this.pixCanvas.height !== this.pixH) {
          this.pixCanvas.width = this.pixW;
          this.pixCanvas.height = this.pixH;
        }
      }
      if (this.pixCtx) {
        this.pixCtx.imageSmoothingEnabled = false;
      }
    }
  };

  Renderer.prototype.resize = function () {
    if (!this.canvas) {
      this._ensurePixelBuffer();
      return;
    }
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
    this._ensurePixelBuffer();
  };

  Renderer.prototype._wx = function (wx) {
    return Math.round((wx - this._camX) * this._scale);
  };

  Renderer.prototype._wy = function (wy) {
    return Math.round((wy - this._camY) * this._scale);
  };

  /* --------------------------------------------------------------------------
   * Main Render Entry Point (270p Pixel Framebuffer -> Nearest-Neighbor Blit)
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
    this._ensurePixelBuffer();

    var usePix = !!(this.pixCanvas && this.pixCtx);
    var ctx = usePix ? this.pixCtx : this.ctx;
    var rw = usePix ? this.pixW : this.w;
    var rh = usePix ? this.pixH : this.h;

    if (usePix) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    } else {
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }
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
    var zoom = cam.zoom || 1;
    var baseScale = usePix ? (TARGET_PIX_H / TARGET_WORLD_H) : clamp(this.h / TARGET_WORLD_H, 0.62, 1.45);
    var scale = baseScale * zoom;

    this.worldToPix = baseScale;
    this.viewScale = this.h / TARGET_WORLD_H;
    this.worldViewW = rw / scale;
    this.worldViewH = rh / scale;

    var shake = state.screenShake || 0;
    var shakeX = shake > 0.1 ? (Math.random() * 2 - 1) * shake : 0;
    var shakeY = shake > 0.1 ? (Math.random() * 2 - 1) * shake : 0;

    var camX = (cam.x || 0) + shakeX;
    var camY = (cam.y || 0) + shakeY;

    this._camX = camX;
    this._camY = camY;
    this._scale = scale;
    this._zoom = zoom;
    this._rw = rw;
    this._rh = rh;

    var atlas = REV.PixelAtlas || null;
    var biomeId = biome.id || 'bastion_rain';
    var tileSet = atlas && typeof atlas.getBiomeTiles === 'function' ? atlas.getBiomeTiles(biomeId, pal) : null;

    // 1. Pixel-Art Parallax Biome Background
    this._drawParallaxBackground(ctx, biome, pal, camX, camY, stepDt, tileSet);

    var lightSources = [];

    // 2. World Tiles & Environmental Hazards (PixelAtlas 16x16 tiles + wall braziers)
    if (state.world) {
      this._drawWorld(ctx, state.world, biomeId, pal, camX, camY, lightSources, tileSet);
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

    // 5. Pickups (Ember Shards, Gold, Flasks)
    if (state.pickups && state.pickups.length) {
      for (var pi = 0; pi < state.pickups.length; pi++) {
        this._drawPickup(ctx, state.pickups[pi], lightSources);
      }
    }

    // 6. Enemies (8 Non-Living Archetypes via PixelAtlas)
    if (state.enemies && state.enemies.length) {
      for (var ei = 0; ei < state.enemies.length; ei++) {
        var en = state.enemies[ei];
        if (!en || en.dead || en.hp <= 0) continue;
        this._drawEnemy(ctx, en, lightSources);
      }
    }

    // 7. Boss (5 Architectural / Relic Titans via PixelAtlas)
    if (state.boss && !state.boss.dead && (state.boss.hp === undefined || state.boss.hp > 0)) {
      this._drawBoss(ctx, state.boss, lightSources);
    }

    // 8. Player (5-Layer Modular Pixel Sword + Verlet Pixel Ribbon + Orbiting Relics)
    if (state.player) {
      this._drawPlayer(ctx, state.player, stepDt, lightSources);
    }

    // 9. Pixel-Stepped Slash Arcs
    if (state.slashArcs && state.slashArcs.length) {
      for (var si = 0; si < state.slashArcs.length; si++) {
        this._drawSlashArc(ctx, state.slashArcs[si], state.player && state.player.cosmetics);
      }
    }

    // 10. Pixel Projectiles
    if (state.projectiles && state.projectiles.length) {
      for (var pri = 0; pri < state.projectiles.length; pri++) {
        this._drawProjectile(ctx, state.projectiles[pri], lightSources);
      }
    }

    // 11. Square Pixel Particles (1px-3px)
    if (state.particles && state.particles.length) {
      this._drawParticles(ctx, state.particles);
    }

    // 12. Stepped Pixel Additive Lighting Pools
    this._drawDynamicLights(ctx, lightSources);

    // 13. 5x7 Pixel Bitmap Floating Combat Texts
    if (state.floatingTexts && state.floatingTexts.length) {
      this._drawFloatingTexts(ctx, state.floatingTexts);
    }

    // 14. Pixel-Stepped Gothic Vignette & Hit Flash
    this._drawForegroundAtmosphere(ctx, biome, pal, state.hitFlash);

    // 14b. Dead Cells High-Contrast Impact Frame (Crits / Parries / Shatters / Boss Breaks)
    if (state.impactFrameTimer && state.impactFrameTimer > 0) {
      ctx.save();
      var imp = clamp(state.impactFrameTimer / 0.04, 0, 1);
      ctx.fillStyle = imp > 0.5 ? 'rgba(255,255,255,0.22)' : 'rgba(6,8,14,0.28)';
      ctx.fillRect(0, 0, this._rw, this._rh);
      if (state.player) {
        var ipx = this._wx(state.player.x + (state.player.w || 22) * 0.5);
        var ipy = this._wy(state.player.y + (state.player.h || 42) * 0.5);
        ctx.fillStyle = '#ffffff';
        for (var ir = 0; ir < 8; ir++) {
          var ang = (ir / 8) * Math.PI * 2 + (state.time || 0) * 3;
          pixLine(ctx,
            ipx + Math.cos(ang) * 16, ipy + Math.sin(ang) * 16,
            ipx + Math.cos(ang) * 58, ipy + Math.sin(ang) * 58,
            ir % 2 === 0 ? '#ffffff' : '#ffea80', 1);
        }
      }
      ctx.restore();
    }

    // 15. Razor-Sharp Nearest-Neighbor Blit from 270p Pixel Buffer to Display Canvas
    if (usePix) {
      var mainCtx = this.ctx;
      mainCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      mainCtx.imageSmoothingEnabled = false;
      mainCtx.drawImage(this.pixCanvas, 0, 0, this.w, this.h);
    }
  };

  /* --------------------------------------------------------------------------
   * 1. Pixel-Art Parallax Biome Backgrounds (270p Integer Buffer)
   * -------------------------------------------------------------------------- */
  Renderer.prototype._drawParallaxBackground = function (ctx, biome, pal, camX, camY, dt, tileSet) {
    var w = this._rw;
    var h = this._rh;
    var t = this.time;

    // Nano Banana Poster-Consistent Gothic Pixel-Art Dungeon Backdrop (tiled parallax)
    var atlas = REV.PixelAtlas;
    var bgImg = atlas && typeof atlas.getDungeonBg === 'function' ? atlas.getDungeonBg() : null;
    if (bgImg) {
      var bgScale = h / Math.max(1, bgImg.naturalHeight);
      var bgW = Math.max(1, Math.round(bgImg.naturalWidth * bgScale));
      var offX = -Math.round((camX * 0.14) % bgW);
      if (offX > 0) offX -= bgW;
      for (var bx = offX; bx < w; bx += bgW) {
        ctx.drawImage(bgImg, bx, 0, bgW, h);
      }
      // Subtle per-biome color mood wash so every biome feels distinct while staying crisp
      ctx.fillStyle = hexToRgba(pal.skyTop || '#0d1220', 0.36);
      ctx.fillRect(0, 0, w, h);
      return;
    }

    // Procedural Pixel Fallback while image loads
    var skyTop = pal.skyTop || '#0d1220';
    var skyBot = pal.skyBot || '#1c2538';
    var fogCol = pal.fog || '#273348';
    var band1 = Math.round(h * 0.44);
    var band2 = Math.round(h * 0.78);

    ctx.fillStyle = skyTop;
    ctx.fillRect(0, 0, w, band1);
    ctx.fillStyle = skyBot;
    ctx.fillRect(0, band1, w, band2 - band1);
    ctx.fillStyle = fogCol;
    ctx.fillRect(0, band2, w, h - band2);

    ctx.fillStyle = skyBot;
    for (var dx = 0; dx < w; dx += 4) {
      ctx.fillRect(dx, band1 - 4, 2, 2);
      ctx.fillRect(dx + 2, band1 - 2, 2, 2);
    }
    ctx.fillStyle = fogCol;
    for (var dx2 = 0; dx2 < w; dx2 += 4) {
      ctx.fillRect(dx2, band2 - 4, 2, 2);
      ctx.fillRect(dx2 + 2, band2 - 2, 2, 2);
    }

    ctx.fillStyle = hexToRgba(pal.stoneHi || '#c6d8f0', 0.45);
    for (var st = 0; st < 28; st++) {
      var sx = Math.round((tileHash(st, 3) * w - camX * 0.015) % w);
      if (sx < 0) sx += w;
      var sy = Math.round(tileHash(st, 7) * (h * 0.42));
      var tw = (Math.floor(t * 2 + st) % 5 === 0) ? 2 : 1;
      ctx.fillRect(sx, sy, tw, 1);
    }

    // Pixel-art geometric moon & stepped halo (strictly geometric, zero features)
    var moonX = Math.round(w * 0.74 - ((camX * 0.025) % 80));
    var moonY = Math.round(h * 0.22);
    pixFilledCircle(ctx, moonX, moonY, 26, hexToRgba(pal.accent || '#d9a45b', 0.12));
    pixFilledCircle(ctx, moonX, moonY, 17, hexToRgba(pal.accent || '#d9a45b', 0.22));
    pixFilledCircle(ctx, moonX, moonY, 10, hexToRgba('#f2e8d4', 0.72));
    pixFilledCircle(ctx, moonX - 2, moonY - 2, 8, hexToRgba('#fffcf2', 0.55));

    // Distant pixel clouds drifting past moon
    ctx.fillStyle = hexToRgba(skyBot, 0.72);
    for (var cl = 0; cl < 4; cl++) {
      var cxCloud = Math.round(((cl * 145 + t * (4 + cl)) - camX * 0.04) % (w + 100)) - 50;
      var cyCloud = Math.round(h * (0.15 + (cl % 3) * 0.09));
      ctx.fillRect(cxCloud, cyCloud, 38 + cl * 6, 4);
      ctx.fillRect(cxCloud + 6, cyCloud - 3, 24 + cl * 4, 3);
      ctx.fillRect(cxCloud + 10, cyCloud + 4, 22, 2);
    }

    // Concentric pixel astrolabe rings in astral / belfry
    if (biome.ambientType === 'astral' || biome.ambientType === 'belfry') {
      pixCircleRing(ctx, moonX, moonY, 32, hexToRgba(pal.accent || '#e0b868', 0.3), 1);
      pixArc(ctx, moonX, moonY, 44, t * 0.2, t * 0.2 + Math.PI * 1.25, hexToRgba(pal.accent || '#e0b868', 0.26), 1, false);
    }

    // Far Parallax Layer (0.12x): Crisp Pixel-Art Silhouetted Citadel Spires
    var farSpan = 112;
    var farScroll = camX * 0.08;
    var farStartIdx = Math.floor(farScroll / farSpan) - 1;
    var farCount = Math.ceil(w / farSpan) + 3;
    var spireCol = hexToRgba(pal.stone || '#1d2230', 0.72);
    var spireWin = hexToRgba(pal.accent || '#d9534f', 0.42);
    for (var fi = 0; fi < farCount; fi++) {
      var idx = farStartIdx + fi;
      var fx = Math.round(idx * farSpan - farScroll);
      var towerH = Math.round(78 + Math.abs(Math.sin(idx * 2.13)) * 68);
      var tw = 28 + (Math.abs(idx) % 3) * 8;
      var topY = h - towerH;

      ctx.fillStyle = spireCol;
      ctx.fillRect(fx, topY, tw, towerH);
      // Pixel battlements
      ctx.fillRect(fx - 2, topY - 4, tw + 4, 4);
      // Stepped pixel pointed spire roof
      var spireH = 26 + (Math.abs(idx) % 2) * 8;
      for (var sy2 = 0; sy2 < spireH; sy2 += 2) {
        var frac = 1 - sy2 / spireH;
        var sw = Math.max(2, Math.round((tw + 4) * frac));
        ctx.fillRect(fx + Math.round((tw - sw) * 0.5), topY - 4 - sy2, sw, 2);
      }
      // 1px spire finial
      ctx.fillRect(fx + Math.round(tw * 0.5), topY - spireH - 10, 1, 6);

      // Narrow pixel arrow-slit window glow
      ctx.fillStyle = spireWin;
      ctx.fillRect(fx + Math.round(tw * 0.5) - 1, topY + 12, 2, 12);
      ctx.fillRect(fx + Math.round(tw * 0.5) - 1, topY + 30, 2, 8);
    }

    // Mid Parallax Layer (0.28x): Crisp Pixel-Art Gothic Cathedral Arches, Chains & Banners
    var archSpan = 96;
    var archScroll = camX * 0.18;
    var archStart = Math.floor(archScroll / archSpan) - 1;
    var archCount = Math.ceil(w / archSpan) + 3;
    var archY = Math.round(h * 0.32 - ((camY * 0.05) % 36));
    var archCol = hexToRgba(pal.stone || '#252c3b', 0.9);
    var archHi = hexToRgba(pal.stoneHi || '#49536b', 0.35);

    for (var ai = 0; ai < archCount; ai++) {
      var aIdx = archStart + ai;
      var ax = Math.round(aIdx * archSpan - archScroll);

      // Stone pillar + capital
      ctx.fillStyle = archCol;
      ctx.fillRect(ax, archY, 14, h - archY + 24);
      ctx.fillRect(ax - 2, archY + 20, 18, 4);
      ctx.fillStyle = archHi;
      ctx.fillRect(ax, archY, 2, h - archY + 24);

      // Stepped pixel pointed gothic arch lintel
      ctx.fillStyle = archCol;
      ctx.fillRect(ax + 14, archY - 12, archSpan - 14, 14);
      var innerW = archSpan - 14;
      var halfW = Math.floor(innerW * 0.5);
      for (var row = 0; row < 24; row += 2) {
        var inset = Math.round(Math.pow(row / 24, 0.7) * (halfW - 4));
        var spanW = halfW - inset;
        if (spanW > 0) {
          ctx.fillRect(ax + 14, archY + 2 + row, spanW, 2);
          ctx.fillRect(ax + 14 + innerW - spanW, archY + 2 + row, spanW, 2);
        }
      }

      // Hanging pixel iron chain or tattered crimson banner
      if (Math.abs(aIdx) % 2 === 0) {
        var bx = ax + 14 + halfW;
        var by = archY + 6;
        var sway = Math.round(Math.sin(t * 2.1 + aIdx) * 3);
        ctx.fillStyle = hexToRgba(pal.accent || '#9c2632', 0.62);
        for (var bh = 0; bh < 38; bh += 2) {
          var bOff = Math.round((bh / 38) * sway);
          var bw = bh > 28 ? (bh % 4 === 0 ? 4 : 8) : 12;
          ctx.fillRect(bx - Math.floor(bw * 0.5) + bOff, by + bh, bw, 2);
        }
      } else {
        var chX = ax + 14 + halfW;
        if (tileSet && tileSet.chain) {
          for (var chY = archY + 4; chY < archY + 52; chY += 16) {
            ctx.drawImage(tileSet.chain, chX - 4, chY);
          }
        } else {
          ctx.fillStyle = '#3c4558';
          for (var cy2 = archY + 4; cy2 < archY + 52; cy2 += 4) {
            ctx.fillRect(chX - 1, cy2, 2, 3);
          }
        }
      }
    }

    // Pixel-dithered bottom atmospheric mist
    var mistY = Math.round(h * 0.72);
    ctx.fillStyle = hexToRgba(fogCol, 0.25);
    ctx.fillRect(0, mistY, w, h - mistY);
    ctx.fillStyle = hexToRgba(fogCol, 0.35);
    ctx.fillRect(0, Math.round(h * 0.85), w, h - Math.round(h * 0.85));

    // Ambient pixel weather (1px-2px rain streaks, rising foundry embers, astral motes)
    var amb = biome.ambientType || 'wind';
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

      var mx = Math.round(m.x * w);
      var my = Math.round(m.y * h);
      if (amb === 'rain') {
        var rLen = Math.max(4, Math.round(7 * m.z));
        pixLine(ctx, mx, my, mx - 2, my + rLen, hexToRgba(pal.stoneHi || '#9cb4d6', 0.32 * m.z), 1);
      } else if (amb === 'foundry') {
        ctx.fillStyle = (Math.floor(t * 5 + i) % 2 === 0) ? '#ff8833' : '#ffd257';
        ctx.fillRect(mx, my, m.s, m.s);
      } else if (amb === 'astral') {
        ctx.fillStyle = hexToRgba('#cce8ff', 0.4 + 0.4 * Math.sin(t * 3 + m.ph));
        ctx.fillRect(mx, my, m.s, m.s);
      } else {
        ctx.fillStyle = hexToRgba(pal.stoneHi || '#aab4c6', 0.28 * m.z);
        ctx.fillRect(mx, my, m.s, m.s);
      }
    }
  };

  /* --------------------------------------------------------------------------
   * 2. World Tiles, PixelAtlas Masonry, Water, Spikes & Flickering Wall Braziers
   * -------------------------------------------------------------------------- */
  Renderer.prototype._drawWorld = function (ctx, world, biomeId, pal, camX, camY, lights, tileSet) {
    var ts = world.tileSize || 32;
    var tiles = world.tiles;
    var cols = world.cols || (tiles && tiles[0] ? tiles[0].length : 0);
    var rows = world.rows || (tiles ? tiles.length : 0);
    var is2D = tiles && Array.isArray(tiles[0]);

    var viewW = this.worldViewW || 640;
    var viewH = this.worldViewH || 410;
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
    var s = this._scale;
    var waterFrame = Math.floor(t * 5) % 3;
    var brazierFrame = Math.floor(t * 9) % 3;

    if (tiles && cols > 0 && rows > 0) {
      for (var ty = startY; ty <= endY; ty++) {
        var py0 = Math.round((ty * ts - camY) * s);
        var py1 = Math.round(((ty + 1) * ts - camY) * s);
        var ph = Math.max(1, py1 - py0);

        for (var tx = startX; tx <= endX; tx++) {
          var id = getTile(tx, ty);
          if (!id) continue;

          var px0 = Math.round((tx * ts - camX) * s);
          var px1 = Math.round(((tx + 1) * ts - camX) * s);
          var pw = Math.max(1, px1 - px0);

          if (id === 1) {
            var hsh = tileHash(tx, ty);
            var variant = Math.floor(hsh * 4) % 4;
            var airUp = getTile(tx, ty - 1) !== 1;
            var airDown = getTile(tx, ty + 1) !== 1;
            var airL = getTile(tx - 1, ty) !== 1;
            var airR = getTile(tx + 1, ty) !== 1;

            if (tileSet && tileSet.bricks && tileSet.bricks[variant]) {
              ctx.drawImage(tileSet.bricks[variant], px0, py0, pw, ph);
            } else {
              ctx.fillStyle = stone;
              ctx.fillRect(px0, py0, pw, ph);
              ctx.fillStyle = 'rgba(0,0,0,0.36)';
              ctx.fillRect(px0, py0 + Math.floor(ph * 0.5), pw, 1);
            }

            // Deep buried stone darkening for Dead Cells foreground contrast
            if (!airUp && !airDown && !airL && !airR) {
              ctx.fillStyle = 'rgba(5,7,14,0.44)';
              ctx.fillRect(px0, py0, pw, ph);
            } else {
              // Crisp 1px-2px exposed edge bevel highlights & shadows
              if (airUp) {
                ctx.fillStyle = stoneHi;
                ctx.fillRect(px0, py0, pw, 2);
                ctx.fillStyle = 'rgba(230,242,255,0.22)';
                ctx.fillRect(px0, py0, pw, 1);
                ctx.fillStyle = OUTLINE_COL;
                ctx.fillRect(px0, py0 - 1, pw, 1);
              }
              if (airL) {
                ctx.fillStyle = 'rgba(200,220,255,0.14)';
                ctx.fillRect(px0, py0, 1, ph);
              }
              if (airR) {
                ctx.fillStyle = 'rgba(0,0,0,0.45)';
                ctx.fillRect(px0 + pw - 1, py0, 1, ph);
              }
              if (airDown) {
                ctx.fillStyle = 'rgba(0,0,0,0.55)';
                ctx.fillRect(px0, py0 + ph - 2, pw, 2);
                // Occasional hanging pixel chain from exposed ceilings
                if (tileSet && tileSet.chain && hsh > 0.91 && getTile(tx, ty + 1) === 0 && getTile(tx, ty + 2) === 0) {
                  ctx.drawImage(tileSet.chain, px0 + Math.floor((pw - 8) * 0.5), py0 + ph);
                }
              }
            }
          } else if (id === 2) {
            // One-way iron-bracketed platform
            if (tileSet && tileSet.platform) {
              ctx.drawImage(tileSet.platform, px0, py0, pw, ph);
            } else {
              ctx.fillStyle = stoneHi;
              ctx.fillRect(px0, py0, pw, 5);
              ctx.fillStyle = OUTLINE_COL;
              ctx.fillRect(px0, py0 + 5, pw, 1);
            }
          } else if (id === 3) {
            // Breakable Plunge-Strike Floor (glowing fracture pixels)
            if (tileSet && tileSet.breakable) {
              ctx.drawImage(tileSet.breakable, px0, py0, pw, ph);
            } else {
              ctx.fillStyle = stone;
              ctx.fillRect(px0, py0, pw, ph);
            }
            var pulse = 0.45 + 0.4 * Math.sin(t * 5 + tx);
            pixLine(ctx, px0 + 3, py0 + 2, px0 + Math.floor(pw * 0.5), py0 + Math.floor(ph * 0.6), hexToRgba('#ffc254', pulse), 1);
            pixLine(ctx, px0 + pw - 3, py0 + 2, px0 + Math.floor(pw * 0.5), py0 + Math.floor(ph * 0.6), hexToRgba('#ffc254', pulse), 1);
            if (tx % 2 === 0) {
              lights.push({ x: (tx + 0.5) * ts, y: (ty + 0.5) * ts, r: 44, color: '#ff9d3b', alpha: 0.18 });
            }
          } else if (id === 4) {
            // Razor-sharp pixel iron spikes
            if (tileSet && tileSet.spikes) {
              ctx.drawImage(tileSet.spikes, px0, py0, pw, ph);
            } else {
              ctx.fillStyle = '#c8d6e8';
              for (var sp = 0; sp < 3; sp++) {
                var spx = px0 + Math.round((sp + 0.5) * (pw / 3));
                pixLine(ctx, spx - 2, py0 + ph - 1, spx, py0 + 3, '#c8d6e8', 1);
                pixLine(ctx, spx + 2, py0 + ph - 1, spx, py0 + 3, '#7b889c', 1);
              }
            }
          } else if (id === 5) {
            // 3-frame animated pixel water / molten pool
            if (tileSet && tileSet.water && tileSet.water[waterFrame]) {
              ctx.drawImage(tileSet.water[waterFrame], px0, py0, pw, ph);
            } else {
              ctx.fillStyle = hexToRgba(waterCol, 0.78);
              ctx.fillRect(px0, py0 + 3, pw, ph - 3);
              if (getTile(tx, ty - 1) !== 5) {
                ctx.fillStyle = '#cceeff';
                ctx.fillRect(px0, py0 + 3, pw, 1);
              }
            }
          }
        }
      }
    }

    // Flickering Pixel-Art Wall-Sconce Braziers + Warm Stepped Radial Light Pools
    var torches = world.torches || world.braziers || world.lights;
    if (torches && torches.length) {
      var brazierSpr = tileSet && tileSet.brazier ? tileSet.brazier[brazierFrame] : null;
      for (var ti = 0; ti < torches.length; ti++) {
        var tr = torches[ti];
        if (tr.x < camX - 120 || tr.x > camX + viewW + 120) continue;
        var bpx = this._wx(tr.x);
        var bpy = this._wy(tr.y);
        if (brazierSpr) {
          var bw = brazierSpr.width;
          var bh = brazierSpr.height;
          ctx.drawImage(brazierSpr, Math.round(bpx - bw * 0.5), Math.round(bpy - bh * 0.65));
        } else {
          ctx.fillStyle = '#252b38';
          ctx.fillRect(bpx - 3, bpy - 1, 6, 7);
          ctx.fillStyle = tr.color || '#ff8c38';
          ctx.fillRect(bpx - 2, bpy - 6 - (brazierFrame % 2), 4, 5);
          ctx.fillStyle = '#fff3b8';
          ctx.fillRect(bpx - 1, bpy - 4, 2, 2);
        }
        var flk = Math.sin(t * 11 + ti * 3.1) * 6;
        lights.push({
          x: tr.x,
          y: tr.y - 8,
          r: (tr.radius || 112) + flk,
          color: tr.color || accent || '#ff8833',
          alpha: 0.28
        });
      }
    }
  };

  /* --------------------------------------------------------------------------
   * 3. Interactables (PixelAtlas Props + Pixel Prompt Labels)
   * -------------------------------------------------------------------------- */
  Renderer.prototype._drawInteractable = function (ctx, it, pal, lights) {
    if (!it) return;
    var px = this._wx(it.x);
    var py = this._wy(it.y);
    var t = this.time;
    var kind = (it.type || it.kind || 'oath_shrine').toLowerCase();
    var frame = Math.floor(t * 4 + it.x * 0.02) % 2;
    var bob = Math.round(Math.sin(t * 3 + it.x * 0.05) * 2);
    var atlas = REV.PixelAtlas;

    var propKey = 'oath_shrine';
    var lightCol = '#78d4ff';
    var lightR = 85;
    var lightYOff = -28;

    if (kind === 'virtue' || kind === 'virtue_pedestal' || kind === 'scroll') {
      propKey = 'virtue_pedestal';
      lightCol = it.virtue === 'temper' ? '#e84545' : it.virtue === 'acuity' ? '#a65cff' : it.virtue === 'bastion' ? '#3ccf7e' : '#f2c14e';
      lightR = 96;
      lightYOff = -44;
      // Crisp vertical pixel beacon beam
      if (!it.used) {
        ctx.fillStyle = hexToRgba(lightCol, 0.14);
        ctx.fillRect(px - 7, py - 72, 14, 72);
        ctx.fillStyle = hexToRgba(lightCol, 0.28);
        ctx.fillRect(px - 3, py - 68, 6, 68);
      }
    } else if (kind === 'oath_shrine' || kind === 'shrine' || kind === 'weapon_rack' || kind === 'relic') {
      propKey = 'oath_shrine';
      lightCol = it.color || '#78d4ff';
      lightR = 90;
      lightYOff = -36;
    } else if (kind === 'lore_tablet' || kind === 'tablet' || kind === 'lore') {
      propKey = 'lore_tablet';
      lightCol = '#6ac4ff';
      lightR = 68;
      lightYOff = -24;
    } else if (kind === 'reforge_anvil' || kind === 'anvil') {
      propKey = 'reforge_anvil';
      lightCol = '#ff8828';
      lightR = 85;
      lightYOff = -22;
    } else if (kind === 'grand_forge' || kind === 'forge' || kind === 'sword_forge' || kind === 'cosmetic_forge') {
      propKey = 'grand_forge';
      lightCol = '#ff7a28';
      lightR = 148;
      lightYOff = -30;
    } else if (kind === 'biome_exit' || kind === 'exit_gate' || kind === 'gate' || kind === 'door' || kind === 'portal') {
      propKey = 'biome_exit';
      lightCol = it.locked ? '#5c6678' : (pal.accent || '#6cc4ff');
      lightR = it.locked ? 40 : 124;
      lightYOff = -38;
    } else if (kind === 'cursed_chest' || kind === 'chest') {
      propKey = 'cursed_chest';
      lightCol = '#b86bff';
      lightR = 82;
      lightYOff = -18;
    } else if (kind === 'monument' || kind === 'gravestone') {
      propKey = 'monument';
      lightCol = '#e6c88a';
      lightR = 95;
      lightYOff = -36;
    }

    var nanoSpr = atlas && typeof atlas.getNanoSprite === 'function' ? atlas.getNanoSprite(propKey) : null;
    var spr = nanoSpr || (atlas && typeof atlas.getPropSprite === 'function' ? atlas.getPropSprite(propKey, frame) : null);
    var sprH = 34;
    if (spr) {
      var targetH = nanoSpr ? (propKey === 'biome_exit' ? 56 : propKey === 'monument' ? 48 : 38) : spr.height;
      var sc = nanoSpr ? (targetH / Math.max(1, spr.naturalHeight || spr.height)) : 1;
      var sw = Math.round((spr.naturalWidth || spr.width) * sc * this._zoom);
      var sh = Math.round((spr.naturalHeight || spr.height) * sc * this._zoom);
      sprH = sh;
      ctx.drawImage(spr, Math.round(px - sw * 0.5), Math.round(py - sh), sw, sh);
    } else {
      ctx.fillStyle = '#363d4f';
      ctx.fillRect(px - 10, py - 26, 20, 26);
      ctx.fillStyle = lightCol;
      ctx.fillRect(px - 3, py - 20 + bob, 6, 6);
    }

    // Floating virtue crystal glint above unused virtue pedestal
    if (propKey === 'virtue_pedestal' && !it.used) {
      var dy = py - sprH - 8 + bob;
      ctx.fillStyle = OUTLINE_COL;
      ctx.fillRect(px - 4, dy - 4, 8, 8);
      ctx.fillStyle = lightCol;
      ctx.fillRect(px - 3, dy - 3, 6, 6);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(px - 1, dy - 2, 2, 2);
    }

    if (!it.used || propKey === 'monument' || propKey === 'grand_forge' || propKey === 'reforge_anvil' || propKey === 'biome_exit') {
      lights.push({ x: it.x, y: it.y + lightYOff, r: lightR, color: lightCol, alpha: it.locked ? 0.12 : 0.28 });
    }

    // Crisp Pixel-Art Prompt Label when in range
    if (it.inRange || it.highlighted || it.showPrompt) {
      var label = String(it.label || it.name || 'INTERACT').toUpperCase();
      var m = measurePixelTextSafe(label, 1);
      var boxW = m.width + 8;
      var boxH = m.height + 6;
      var boxX = Math.round(px - boxW * 0.5);
      var boxY = Math.round(py - sprH - 18 + bob);
      ctx.fillStyle = 'rgba(9,11,18,0.92)';
      ctx.fillRect(boxX, boxY, boxW, boxH);
      ctx.fillStyle = '#f2c14e';
      ctx.fillRect(boxX, boxY, boxW, 1);
      ctx.fillRect(boxX, boxY + boxH - 1, boxW, 1);
      ctx.fillRect(boxX, boxY, 1, boxH);
      ctx.fillRect(boxX + boxW - 1, boxY, 1, boxH);
      drawPixelTextSafe(ctx, label, px, boxY + 3, '#fff4d4', OUTLINE_COL, 1, 'center');
    }
  };

  /* --------------------------------------------------------------------------
   * 4. Deployables & Pickups (PixelAtlas Props + Stepped Pixel Auras)
   * -------------------------------------------------------------------------- */
  Renderer.prototype._drawDeployable = function (ctx, d, lights) {
    if (!d) return;
    var px = this._wx(d.x);
    var py = this._wy(d.y);
    var t = this.time;
    var kind = (d.type || d.id || 'brazier').toLowerCase();
    var frame = Math.floor(t * 7) % 2;
    var atlas = REV.PixelAtlas;

    if (kind.indexOf('brazier') !== -1) {
      var bSpr = atlas && atlas.getPropSprite ? atlas.getPropSprite('brazier_deploy', frame) : null;
      if (bSpr) {
        ctx.drawImage(bSpr, Math.round(px - bSpr.width * 0.5), Math.round(py - bSpr.height));
      } else {
        ctx.fillStyle = '#2d313d';
        ctx.fillRect(px - 6, py - 6, 12, 6);
        ctx.fillStyle = '#ff7b24';
        ctx.fillRect(px - 4, py - 11, 8, 5);
      }
      if (d.radius) {
        pixCircleRing(ctx, px, py - 5, Math.round(d.radius * this._scale), 'rgba(255,128,44,0.28)', 1);
      }
      lights.push({ x: d.x, y: d.y - 14, r: 95, color: '#ff7824', alpha: 0.32 });
    } else if (kind.indexOf('voltaic') !== -1 || kind.indexOf('spire') !== -1) {
      var sSpr = atlas && atlas.getPropSprite ? atlas.getPropSprite('spire_deploy', frame) : null;
      if (sSpr) {
        ctx.drawImage(sSpr, Math.round(px - sSpr.width * 0.5), Math.round(py - sSpr.height));
      } else {
        ctx.fillStyle = '#b87344';
        ctx.fillRect(px - 2, py - 22, 4, 22);
        ctx.fillStyle = '#62d4ff';
        ctx.fillRect(px - 3, py - 25, 6, 4);
      }
      lights.push({ x: d.x, y: d.y - 34, r: 90, color: '#4cb8ff', alpha: 0.34 });
    } else if (kind.indexOf('ward') !== -1 || kind.indexOf('phalanx') !== -1) {
      var r = Math.round((d.radius || 46) * this._scale);
      pixFilledCircle(ctx, px, py - 10, r, 'rgba(54,196,128,0.14)');
      pixCircleRing(ctx, px, py - 10, r, '#48e09a', 1);
      lights.push({ x: d.x, y: d.y - 16, r: (d.radius || 46) * 1.4, color: '#3ee090', alpha: 0.24 });
    } else if (kind.indexOf('pitch') !== -1) {
      var pr = Math.round((d.radius || 32) * this._scale);
      ctx.fillStyle = '#14111c';
      ctx.fillRect(px - pr, py - 3, pr * 2, 4);
      ctx.fillStyle = '#4c4266';
      ctx.fillRect(px - pr + 2, py - 3, pr * 2 - 4, 1);
    } else if (kind.indexOf('caltrop') !== -1) {
      ctx.fillStyle = '#c8d2e0';
      for (var c = -12; c <= 12; c += 6) {
        ctx.fillRect(px + c - 1, py - 2, 3, 2);
        ctx.fillRect(px + c, py - 4, 1, 2);
      }
    } else if (kind.indexOf('bell') !== -1) {
      var br = Math.round((d.radius || 55) * this._scale);
      pixCircleRing(ctx, px, py, br, '#f5cc68', 2);
    } else {
      ctx.fillStyle = '#d4a650';
      ctx.fillRect(px - 4, py - 10, 8, 10);
    }
  };

  Renderer.prototype._drawPickup = function (ctx, p, lights) {
    if (!p) return;
    var bob = Math.round(Math.sin(this.time * 5 + p.x * 0.1) * 2);
    var px = this._wx(p.x);
    var py = this._wy(p.y) + bob;
    var kind = (p.type || 'shard').toLowerCase();
    var frame = Math.floor(this.time * 6) % 2;
    var atlas = REV.PixelAtlas;

    var propKey = 'shard';
    var lCol = '#ff8c2e';
    if (kind === 'gold' || kind === 'mark') {
      propKey = 'gold';
      lCol = '#f5c542';
    } else if (kind === 'flask' || kind === 'heal') {
      propKey = 'flask_pickup';
      lCol = '#4de09a';
    }

    var spr = atlas && atlas.getPropSprite ? atlas.getPropSprite(propKey, frame) : null;
    if (spr) {
      ctx.drawImage(spr, Math.round(px - spr.width * 0.5), Math.round(py - spr.height * 0.5));
    } else {
      ctx.fillStyle = OUTLINE_COL;
      ctx.fillRect(px - 4, py - 4, 8, 8);
      ctx.fillStyle = lCol;
      ctx.fillRect(px - 3, py - 3, 6, 6);
    }
    lights.push({ x: p.x, y: p.y, r: 38, color: lCol, alpha: 0.22 });
  };

  /* --------------------------------------------------------------------------
   * 5. Pixel Status Overlays, Gold `!` Telegraph Glint & Pixel Health Bars
   * -------------------------------------------------------------------------- */
  Renderer.prototype._drawStatusOverlays = function (ctx, ent, px, py, pixRad) {
    var st = ent.statuses || ent.status;
    if (!st) return;
    var t = this.time;
    var rad = Math.max(8, Math.round(pixRad));

    // Fracture: crisp 1px amber-white pixel cracks
    if (st.fracture && st.fracture > 0) {
      var stacks = Math.min(5, st.fracture);
      var fCol = stacks >= 4 ? '#fff4c2' : '#ffb84d';
      for (var f = 0; f < stacks; f++) {
        var ang = f * 1.25 + 0.4;
        var x1 = px + Math.round(Math.cos(ang) * rad * 0.2);
        var y1 = py + Math.round(Math.sin(ang) * rad * 0.2);
        var x2 = px + Math.round(Math.cos(ang + 0.22) * rad * 0.65);
        var y2 = py + Math.round(Math.sin(ang + 0.22) * rad * 0.65);
        var x3 = px + Math.round(Math.cos(ang - 0.1) * rad * 0.95);
        var y3 = py + Math.round(Math.sin(ang - 0.1) * rad * 0.95);
        pixLine(ctx, x1, y1, x2, y2, fCol, 1);
        pixLine(ctx, x2, y2, x3, y3, fCol, 1);
      }
    }

    // Cinder: rising 2px ember fire pixels
    if (st.cinder && st.cinder > 0) {
      for (var c = 0; c < 4; c++) {
        var ox = Math.round(Math.sin(t * 7 + c * 1.9) * rad * 0.6);
        var oy = -Math.round((t * 24 + c * 9) % (rad * 1.5)) + Math.round(rad * 0.45);
        ctx.fillStyle = c % 2 === 0 ? '#ff6a1a' : '#ffd257';
        ctx.fillRect(px + ox - 1, py + oy - 1, 2, 2);
      }
    }

    // Quench: crisp pixel frost diamond crystals
    if (st.quench && st.quench > 0) {
      var qr = Math.round(rad * 0.85);
      pixLine(ctx, px, py - qr, px + qr, py, '#c8f8ff', 1);
      pixLine(ctx, px + qr, py, px, py + qr, '#82e8ff', 1);
      pixLine(ctx, px, py + qr, px - qr, py, '#82e8ff', 1);
      pixLine(ctx, px - qr, py, px, py - qr, '#c8f8ff', 1);
      ctx.fillStyle = 'rgba(130,232,255,0.22)';
      ctx.fillRect(px - Math.round(qr * 0.5), py - Math.round(qr * 0.5), qr, qr);
    }

    // Voltaic: jagged 1px cobalt lightning bolts
    if (st.voltaic && st.voltaic > 0) {
      var va = (t * 18) % (Math.PI * 2);
      var vx1 = px + Math.round(Math.cos(va) * rad);
      var vy1 = py + Math.round(Math.sin(va) * rad);
      var vmx = px + Math.round((Math.random() - 0.5) * rad * 0.8);
      var vmy = py + Math.round((Math.random() - 0.5) * rad * 0.8);
      var vx2 = px - Math.round(Math.cos(va) * rad);
      var vy2 = py - Math.round(Math.sin(va) * rad);
      pixLine(ctx, vx1, vy1, vmx, vmy, '#6be2ff', 1);
      pixLine(ctx, vmx, vmy, vx2, vy2, '#ffffff', 1);
    }

    // Corrode: 2px alchemical rust pixels
    if (st.corrode && st.corrode > 0) {
      ctx.fillStyle = '#74b85c';
      for (var r = 0; r < 5; r++) {
        var rx = px + Math.round(Math.sin(r * 2.4 + t * 2) * rad * 0.68);
        var ry = py + Math.round(Math.cos(r * 1.9 + t * 3) * rad * 0.58);
        ctx.fillRect(rx - 1, ry - 1, 2, 2);
      }
    }

    // Pitch: dark 2px oil droplets
    if (st.pitch && st.pitch > 0) {
      ctx.fillStyle = '#14111c';
      for (var p = 0; p < 3; p++) {
        var ppx = px + Math.round((p - 1) * rad * 0.45);
        var ppy = py + Math.round((t * 18 + p * 7) % (rad * 1.1));
        ctx.fillRect(ppx - 1, ppy - 1, 2, 3);
      }
    }
  };

  Renderer.prototype._drawTelegraphGlint = function (ctx, px, py) {
    var s = Math.round(5 + Math.sin(this.time * 32) * 2);
    // Crisp 4-point golden pixel star glint
    ctx.fillStyle = '#ffe26a';
    ctx.fillRect(px - s, py, s * 2 + 1, 1);
    ctx.fillRect(px, py - s, 1, s * 2 + 1);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(px - 1, py - 1, 3, 3);
    // Bright gold pixel `!` bitmap glyph
    drawPixelTextSafe(ctx, '!', px, py - s - 9, '#ffe26a', OUTLINE_COL, 1, 'center');
  };

  Renderer.prototype._drawHealthBar = function (ctx, px, py, w, hp, maxHp, stagger, maxStagger) {
    if (!maxHp || maxHp <= 0) return;
    var bw = Math.max(12, Math.round(w));
    var bx = Math.round(px - bw * 0.5);
    var by = Math.round(py);
    var pct = clamp(hp / maxHp, 0, 1);
    var fillW = Math.round(bw * pct);

    // 1px dark frame + obsidian track + crimson fill
    ctx.fillStyle = OUTLINE_COL;
    ctx.fillRect(bx - 1, by - 1, bw + 2, 5);
    ctx.fillStyle = '#20151c';
    ctx.fillRect(bx, by, bw, 3);
    if (fillW > 0) {
      ctx.fillStyle = '#d93848';
      ctx.fillRect(bx, by, fillW, 3);
      ctx.fillStyle = '#ff7280';
      ctx.fillRect(bx, by, fillW, 1);
    }
    if (stagger && maxStagger) {
      var sw = Math.round(bw * clamp(stagger / maxStagger, 0, 1));
      ctx.fillStyle = OUTLINE_COL;
      ctx.fillRect(bx - 1, by + 4, bw + 2, 3);
      ctx.fillStyle = '#f2c14e';
      ctx.fillRect(bx, by + 5, sw, 1);
    }
  };

  /* --------------------------------------------------------------------------
   * 6. Enemies — All 8 Non-Living Archetypes via PixelAtlas
   * -------------------------------------------------------------------------- */
  Renderer.prototype._drawEnemy = function (ctx, e, lights) {
    var w = e.w || e.size || 28;
    var h = e.h || e.size || 36;
    var cx = e.w === undefined && e.h === undefined ? e.x : e.x + w * 0.5;
    var cy = e.w === undefined && e.h === undefined ? e.y : e.y + h * 0.5;
    var px = this._wx(cx);
    var py = this._wy(cy);
    var dir = e.facing === -1 || e.dir === -1 ? -1 : 1;
    var kind = (e.type || e.id || 'errant_halberd').toLowerCase();
    var t = this.time;
    var flash = e.hitFlash > 0;
    var telegraph = e.telegraph > 0 || e.state === 'telegraph' || e.state === 'windup';
    var frame = Math.floor(t * (telegraph ? 10 : 5) + cx * 0.03) % 2;
    var atlas = REV.PixelAtlas;

    // Pendulum turret pixel sightline telegraph
    if (kind === 'pendulum_turret' && telegraph) {
      var aim = e.aimAngle !== undefined ? e.aimAngle : (dir > 0 ? 0.25 : Math.PI - 0.25);
      var lx = px + Math.round(Math.cos(aim) * 140);
      var ly = py + Math.round(Math.sin(aim) * 140);
      pixLine(ctx, px, py, lx, ly, 'rgba(255, 84, 72, 0.78)', 1);
    }

    // Chained censer suspension pixel chain
    if (kind === 'chained_censer') {
      pixLine(ctx, px, py - 10, px, py - 34, '#6c778e', 1);
    }

    var nanoSpr = atlas && typeof atlas.getNanoSprite === 'function' ? atlas.getNanoSprite(kind) : null;
    var spr = nanoSpr || (atlas && typeof atlas.getEnemySprite === 'function' ? atlas.getEnemySprite(kind, frame) : null);
    var sprH = Math.round(h * this._scale);

    // Elite Construct aura ring
    if (e.isElite) {
      pixCircleRing(ctx, px, py, Math.round(sprH * 0.58 + Math.sin(t * 7) * 2), '#ff4058', 1);
      pixCircleRing(ctx, px, py, Math.round(sprH * 0.48), '#ffd05c', 1);
    }

    ctx.save();
    var offY = 0;
    var rot = 0;
    if (kind === 'errant_halberd') {
      offY = Math.round(Math.sin(t * 4.5 + cx * 0.05) * 2);
      rot = telegraph ? -0.35 * dir : 0.1 * dir;
    } else if (kind === 'monolith_obelisk') {
      offY = Math.round(Math.sin(t * 2.4 + cx * 0.03) * 3);
    } else if (kind === 'chained_censer') {
      rot = Math.sin(t * 3.2 + cx * 0.04) * 0.25;
    } else if (kind === 'siege_wheel') {
      rot = t * (telegraph ? 10 : 4.5) * dir;
    } else if (kind === 'thrusting_lance') {
      px += (telegraph ? -5 : Math.round(Math.sin(t * 5))) * dir;
    }

    ctx.translate(px, py + offY);
    if (rot !== 0) ctx.rotate(rot);
    if (dir < 0 && kind !== 'siege_wheel' && kind !== 'monolith_obelisk') {
      ctx.scale(-1, 1);
    }

    if (spr) {
      var targetH = nanoSpr ? (e.isElite ? 40 : 34) : spr.height;
      var sc = nanoSpr ? (targetH / Math.max(1, spr.naturalHeight || spr.height)) : 1;
      var sw = Math.round((spr.naturalWidth || spr.width) * sc * this._zoom);
      var sh = Math.round((spr.naturalHeight || spr.height) * sc * this._zoom);
      sprH = sh;
      ctx.drawImage(spr, -Math.round(sw * 0.5), -Math.round(sh * 0.5), sw, sh);
      if (flash) {
        ctx.fillStyle = 'rgba(255,255,255,0.72)';
        ctx.fillRect(-Math.round(sw * 0.35), -Math.round(sh * 0.38), Math.round(sw * 0.7), Math.round(sh * 0.76));
      }
    } else {
      ctx.fillStyle = flash ? '#ffffff' : (e.color || '#7c889e');
      ctx.fillRect(-8, -12, 16, 24);
    }
    ctx.restore();

    // Emissive lights for furnace/censer/obelisk enemies
    if (kind === 'shield_warden') {
      lights.push({ x: cx, y: cy, r: 65, color: '#ff7b24', alpha: 0.25 });
    } else if (kind === 'chained_censer') {
      lights.push({ x: cx, y: cy - 6, r: 75, color: '#ff6e20', alpha: 0.25 });
    } else if (kind === 'monolith_obelisk') {
      lights.push({ x: cx, y: cy, r: 85, color: '#5ec8ff', alpha: 0.26 });
    }

    this._drawStatusOverlays(ctx, e, px, py + offY, Math.max(10, sprH * 0.45));

    if (telegraph) {
      this._drawTelegraphGlint(ctx, px, py - Math.round(sprH * 0.55) - 6);
    }

    if (e.maxHp && e.hp < e.maxHp) {
      this._drawHealthBar(ctx, px, py - Math.round(sprH * 0.55) - 7, 24, e.hp, e.maxHp, e.stagger, e.maxStagger);
    }
  };

  /* --------------------------------------------------------------------------
   * 7. Bosses — All 5 Architectural / Relic Titans via PixelAtlas
   * -------------------------------------------------------------------------- */
  Renderer.prototype._drawBoss = function (ctx, b, lights) {
    var cx = b.w === undefined && b.h === undefined ? b.x : b.x + b.w * 0.5;
    var cy = b.w === undefined && b.h === undefined ? b.y : b.y + b.h * 0.5;
    var px = this._wx(cx);
    var py = this._wy(cy);
    var kind = (b.id || b.type || 'tolling_belfry').toLowerCase();
    var t = this.time;
    var flash = b.hitFlash > 0;
    var telegraph = b.telegraph > 0 || b.state === 'telegraph' || b.state === 'windup';
    var phase = b.phase || 1;
    var frame = Math.floor(t * (telegraph ? 8 : 4)) % 2;
    var atlas = REV.PixelAtlas;

    // Suspension pixel chains for Tolling Belfry
    if (kind === 'tolling_belfry') {
      pixLine(ctx, px - 10, py - 34, px - 10, py - 150, '#535d70', 2);
      pixLine(ctx, px + 10, py - 34, px + 10, py - 150, '#535d70', 2);
    }

    var nanoSpr = atlas && typeof atlas.getNanoSprite === 'function' ? atlas.getNanoSprite(kind) : null;
    var spr = nanoSpr || (atlas && typeof atlas.getBossSprite === 'function' ? atlas.getBossSprite(kind, phase, frame) : null);
    var sprH = 88;

    ctx.save();
    ctx.translate(px, py);
    if (kind === 'tolling_belfry') {
      var swing = b.angle !== undefined ? b.angle : Math.sin(t * 2.2) * 0.12;
      ctx.rotate(swing);
    } else if (kind === 'edict_champion' && phase === 1) {
      var tilt = b.angle !== undefined ? b.angle : Math.sin(t * 2.8) * 0.1;
      ctx.rotate(tilt);
    }

    if (spr) {
      var targetH = nanoSpr ? 92 : spr.height;
      var sc = nanoSpr ? (targetH / Math.max(1, spr.naturalHeight || spr.height)) : 1;
      var sw = Math.round((spr.naturalWidth || spr.width) * sc * this._zoom);
      var sh = Math.round((spr.naturalHeight || spr.height) * sc * this._zoom);
      sprH = sh;
      ctx.drawImage(spr, -Math.round(sw * 0.5), -Math.round(sh * 0.5), sw, sh);
      if (flash) {
        ctx.fillStyle = 'rgba(255,255,255,0.62)';
        ctx.fillRect(-Math.round(sw * 0.35), -Math.round(sh * 0.35), Math.round(sw * 0.7), Math.round(sh * 0.7));
      }
    } else {
      ctx.fillStyle = flash ? '#ffffff' : '#6c758a';
      ctx.fillRect(-32, -32, 64, 64);
    }
    ctx.restore();

    // Boss stepped lighting
    var bCol = kind === 'crucible_maw' ? '#ff6a1a' :
      kind === 'astrolabe_sovereign' ? '#70c8ff' :
      kind === 'edict_champion' ? '#ff5464' :
      kind === 'astral_bell_heart' ? '#8ad8ff' : '#e6b450';
    lights.push({ x: cx, y: cy, r: 195, color: bCol, alpha: 0.34 });

    this._drawStatusOverlays(ctx, b, px, py, Math.round(sprH * 0.42));

    if (telegraph) {
      this._drawTelegraphGlint(ctx, px, py - Math.round(sprH * 0.54) - 8);
    }
  };

  /* --------------------------------------------------------------------------
   * 8. Pixel-Stepped Verlet Pommel Ribbon Helper
   * -------------------------------------------------------------------------- */
  function drawPixelRibbonChain(ctx, pts, ribStyle) {
    if (!pts || pts.length < 2) return;
    var drawStrand = function (offsetY) {
      // 1px dark outline pass for crisp pixel-art readability
      for (var o = 0; o < pts.length - 1; o++) {
        var oa = pts[o];
        var ob = pts[o + 1];
        var ofrac = o / (pts.length - 1);
        var oTh = o < 2 ? 4 : 3;
        pixLine(ctx, oa.x, oa.y + offsetY * ofrac, ob.x, ob.y + offsetY * (ofrac + 0.15), OUTLINE_COL, oTh);
      }
      // Vivid pixel cloth fill pass
      for (var i = 0; i < pts.length - 1; i++) {
        var a = pts[i];
        var b = pts[i + 1];
        var frac = i / (pts.length - 1);
        var col = (i === pts.length - 2 && ribStyle.glowTip)
          ? ribStyle.glowTip
          : (i % 2 === 0 ? ribStyle.main : ribStyle.hi);
        var th = i < 2 ? 2 : 1;
        pixLine(ctx, a.x, a.y + offsetY * frac, b.x, b.y + offsetY * (frac + 0.15), col, th);
      }
    };

    if (ribStyle.twin) {
      drawStrand(-3);
      drawStrand(3);
    } else {
      drawStrand(0);
    }
  }

  /* --------------------------------------------------------------------------
   * 9. Player Renderer (5-Layer Modular Pixel Sword + Verlet Ribbon + Relics)
   * -------------------------------------------------------------------------- */
  Renderer.prototype._drawPlayer = function (ctx, p, dt, lights) {
    var cx = p.w === undefined && p.h === undefined ? p.x : p.x + p.w * 0.5;
    var cy = p.w === undefined && p.h === undefined ? p.y : p.y + p.h * 0.5;
    var dir = p.facing === -1 || p.dir === -1 ? -1 : 1;
    var cos = p.cosmetics || {};
    var bladeId = resolveCosmeticId(cos.blade, 'longsword');
    var guardId = resolveCosmeticId(cos.guard, 'cruciform');
    var metal = resolveMetal(cos);
    var ribbon = resolveRibbon(cos);
    var trail = resolveTrail(cos);
    var t = this.time;

    var vx = p.vx || 0;
    var vy = p.vy || 0;
    var dashing = !!p.isDashing || p.dashTimer > 0;
    var wallSlide = !!p.wallSlide || !!p.onWall;
    var plunging = !!p.isPlunging || !!p.plunging || p.state === 'PLUNGE_SLAM';
    var bob = (dashing || plunging) ? 0 : Math.sin(t * 5.2) * 2.2;

    var baseAng = p.bladeAngle !== undefined ? p.bladeAngle : (p.angle !== undefined ? p.angle : clamp(vx * 0.0018, -0.45, 0.45));
    var angle = baseAng;
    if (plunging) angle = Math.PI;
    else if (dashing) angle = dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    else if (wallSlide) angle = dir > 0 ? Math.PI * 0.42 : -Math.PI * 0.42;
    else if (p.attackAngle !== undefined && p.attackTimer > 0) angle = p.attackAngle;
    else if (p.spinAngle) angle = p.spinAngle;

    var px = this._wx(cx);
    var py = this._wy(cy + bob);

    // Dead Cells Ground-Smash pixel-stepped vertical plunge lance beam
    if (plunging && !(p.plungeWindup > 0)) {
      ctx.fillStyle = 'rgba(130,220,255,0.42)';
      ctx.fillRect(px - 6, py - 48, 12, 66);
      ctx.fillStyle = 'rgba(200,242,255,0.78)';
      ctx.fillRect(px - 3, py - 38, 6, 62);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(px - 1, py - 24, 2, 54);
      if (lights) lights.push({ x: cx, y: cy + 24, r: 90, color: '#9ee8ff', alpha: 0.45 });
    } else if (plunging && p.plungeWindup > 0) {
      var apexR = Math.round(12 + (0.065 - p.plungeWindup) * 160);
      pixCircleRing(ctx, px, py, apexR, '#e8f8ff', 2);
    }

    // Fetch 28x52 crisp pixel-art sword sprite from PixelAtlas
    var atlas = REV.PixelAtlas;
    var swordSpr = atlas && typeof atlas.getSwordSprite === 'function'
      ? atlas.getSwordSprite(bladeId, guardId, metalToAtlasParam(metal))
      : null;
    var pivot = (atlas && atlas.SWORD_PIVOT) ? atlas.SWORD_PIVOT : { x: 14, y: 28, w: 28, h: 52 };

    // Record Phase-Dash pixel afterimages
    if (dashing) {
      this.afterimages.push({ x: cx, y: cy + bob, angle: angle, alpha: 0.68, color: trail.mid });
    }
    for (var ai = this.afterimages.length - 1; ai >= 0; ai--) {
      this.afterimages[ai].alpha -= dt * 3.8;
      if (this.afterimages[ai].alpha <= 0) this.afterimages.splice(ai, 1);
    }

    // Update Blade Tip/Hilt history for Layer 0 Pixel Slash Trail
    var tipX = cx + Math.sin(angle) * 34;
    var tipY = cy + bob - Math.cos(angle) * 34;
    var hiltX = cx - Math.sin(angle) * 10;
    var hiltY = cy + bob + Math.cos(angle) * 10;
    if (dashing || p.attackTimer > 0 || plunging || Math.hypot(vx, vy) > 160) {
      this.trailHistory.unshift({ tx: tipX, ty: tipY, hx: hiltX, hy: hiltY, life: 1 });
      if (this.trailHistory.length > 8) this.trailHistory.pop();
    }
    for (var ti = this.trailHistory.length - 1; ti >= 0; ti--) {
      this.trailHistory[ti].life -= dt * 7.8;
      if (this.trailHistory[ti].life <= 0) this.trailHistory.splice(ti, 1);
    }

    // LAYER 0: Pixel-Stepped Blade Trail Streaks
    if (this.trailHistory.length >= 2) {
      for (var k = 0; k < this.trailHistory.length - 1; k++) {
        var a = this.trailHistory[k];
        var b = this.trailHistory[k + 1];
        pixLine(ctx, this._wx(a.tx), this._wy(a.ty), this._wx(b.tx), this._wy(b.ty), hexToRgba(trail.inner, a.life * 0.72), 2);
        pixLine(ctx, this._wx((a.tx + a.hx) * 0.5), this._wy((a.ty + a.hy) * 0.5), this._wx((b.tx + b.hx) * 0.5), this._wy((b.ty + b.hy) * 0.5), hexToRgba(trail.mid, a.life * 0.45), 2);
      }
    }

    // LAYER 4 (behind): Phase-Dash Pixel Afterimages
    for (var fi = 0; fi < this.afterimages.length; fi++) {
      var img = this.afterimages[fi];
      ctx.save();
      ctx.globalAlpha = img.alpha * 0.52;
      ctx.translate(this._wx(img.x), this._wy(img.y));
      ctx.rotate(img.angle);
      if (swordSpr) {
        ctx.drawImage(swordSpr, -pivot.x, -pivot.y);
      } else {
        ctx.fillStyle = img.color;
        ctx.fillRect(-2, -24, 4, 34);
        ctx.fillRect(-7, 3, 14, 2);
      }
      ctx.restore();
    }

    // LAYER 1: 6-Segment Verlet Cloth Pommel Ribbon (pixel-stepped)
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
    var pixRibbonPts = [];
    for (var rp = 0; rp < this.ribbonNodes.length; rp++) {
      pixRibbonPts.push({ x: this._wx(this.ribbonNodes[rp].x), y: this._wy(this.ribbonNodes[rp].y) });
    }
    drawPixelRibbonChain(ctx, pixRibbonPts, ribbon);

    // Dead Cells Speed Boost cyan horizontal speed-lines
    if (p.speedBoostTimer && p.speedBoostTimer > 0) {
      ctx.save();
      for (var sl = 0; sl < 5; sl++) {
        var sy = py - 18 + sl * 9 + Math.round(Math.sin(t * 22 + sl * 2.1) * 2);
        var slen = 12 + ((Math.floor(t * 30) + sl * 7) % 16);
        var sx = px - dir * (10 + sl * 4);
        pixLine(ctx, sx, sy, sx - dir * slen, sy, sl % 2 === 0 ? '#5cecff' : '#ffffff', 1);
      }
      ctx.restore();
    }

    // LAYER 2 & 3: Poster-Quality Nano Banana Hero Sword (or Modular Forge Blade)
    var nanoHero = (atlas && typeof atlas.getHeroSwordCanvas === 'function' && (!bladeId || bladeId === 'longsword'))
      ? atlas.getHeroSwordCanvas(metal) : null;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle);
    if (p.invulnTimer > 0 && Math.floor(t * 24) % 2 === 0 && !dashing) {
      ctx.globalAlpha = 0.45;
    }
    if (nanoHero) {
      var nh = Math.round(46 * this._zoom);
      var nw = Math.max(8, Math.round((nanoHero.naturalWidth || nanoHero.width) * (nh / Math.max(1, nanoHero.naturalHeight || nanoHero.height))));
      ctx.drawImage(nanoHero, -Math.round(nw * 0.5), -Math.round(nh * 0.56), nw, nh);
    } else if (swordSpr) {
      var sw = Math.round(swordSpr.width * this._zoom);
      var sh = Math.round(swordSpr.height * this._zoom);
      ctx.drawImage(swordSpr, -Math.round(pivot.x * this._zoom), -Math.round(pivot.y * this._zoom), sw, sh);
    } else {
      ctx.fillStyle = metal.base;
      ctx.fillRect(-3, -24, 6, 30);
      ctx.fillStyle = '#c8a85c';
      ctx.fillRect(-8, 4, 16, 3);
      ctx.fillStyle = '#3a2a24';
      ctx.fillRect(-2, 7, 4, 9);
    }
    ctx.restore();

    // LAYER 4 (front): Perfect-Phase Pixel Ring, Parry Crescent & Orbiting Relics
    if (p.perfectPhaseTimer > 0) {
      var pr = Math.round(14 + (1 - clamp(p.perfectPhaseTimer, 0, 1)) * 18);
      pixCircleRing(ctx, px, py, pr, '#ffe585', 2);
    }

    if (p.parryTimer > 0 || p.blocking) {
      pixArc(ctx, px + dir * 10, py, 14, -Math.PI * 0.45, Math.PI * 0.45, '#78e6ff', 3, dir < 0);
      pixArc(ctx, px + dir * 11, py, 14, -Math.PI * 0.38, Math.PI * 0.38, '#ffffff', 1, dir < 0);
    }

    // Orbiting Recruited Secondary Relic (crisp pixel-art icon behind pommel)
    if (p.secondary || p.secondaryRelic) {
      var sec = p.secondary || p.secondaryRelic;
      var sx = px - dir * 16 + Math.round(Math.cos(t * 3) * 2);
      var sy = py - 7 + Math.round(Math.sin(t * 3.8) * 3);
      var skind = (sec.kind || sec.id || 'shield').toLowerCase();
      ctx.fillStyle = OUTLINE_COL;
      ctx.fillRect(sx - 4, sy - 5, 9, 10);
      if (skind.indexOf('shield') !== -1 || skind.indexOf('buckler') !== -1) {
        ctx.fillStyle = '#5ab8eb';
        ctx.fillRect(sx - 3, sy - 4, 7, 6);
        ctx.fillRect(sx - 2, sy + 2, 5, 2);
        ctx.fillRect(sx - 1, sy + 4, 3, 1);
        ctx.fillStyle = '#e8faff';
        ctx.fillRect(sx - 2, sy - 3, 2, 3);
      } else if (skind.indexOf('hammer') !== -1 || skind === 'heavy') {
        ctx.fillStyle = '#9aa8bd';
        ctx.fillRect(sx - 4, sy - 4, 9, 4);
        ctx.fillStyle = '#70543c';
        ctx.fillRect(sx - 1, sy, 3, 5);
      } else {
        ctx.fillStyle = '#8ad4ff';
        ctx.fillRect(sx - 1, sy - 4, 3, 9);
        ctx.fillRect(sx - 3, sy - 1, 7, 3);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(sx, sy - 1, 1, 3);
      }
    }

    // Orbiting Skill Sigil Pixel Pips
    var skills = p.skills;
    if (skills && skills.length) {
      for (var sk = 0; sk < Math.min(2, skills.length); sk++) {
        if (!skills[sk]) continue;
        var sang = t * 2.2 + sk * Math.PI;
        var kx = px - dir * 11 + Math.round(Math.cos(sang) * 7);
        var ky = py + 8 + Math.round(Math.sin(sang) * 3);
        ctx.fillStyle = OUTLINE_COL;
        ctx.fillRect(kx - 2, ky - 2, 5, 5);
        ctx.fillStyle = sk === 0 ? '#ffb84d' : '#a878ff';
        ctx.fillRect(kx - 1, ky - 1, 3, 3);
      }
    }

    lights.push({ x: cx, y: cy, r: 120, color: trail.mid || '#c6d8ee', alpha: 0.24 });
  };

  /* --------------------------------------------------------------------------
   * 10. Public Sword Forge Preview Renderer (Crisp Pixel-Art Forge Preview)
   * -------------------------------------------------------------------------- */
  Renderer.prototype.renderSwordPreview = function (ctx, x, y, scale, cosmetics, time) {
    if (!ctx) return;
    var t = time !== undefined ? time : this.time;
    var sc = Math.max(1, Math.round(scale || 2.4));
    var cos = cosmetics || {};
    var bladeId = resolveCosmeticId(cos.blade, 'longsword');
    var guardId = resolveCosmeticId(cos.guard, 'cruciform');
    var metal = resolveMetal(cos);
    var ribbon = resolveRibbon(cos);
    var trail = resolveTrail(cos);
    var atlas = REV.PixelAtlas;
    var swordSpr = atlas && typeof atlas.getSwordSprite === 'function'
      ? atlas.getSwordSprite(bladeId, guardId, metalToAtlasParam(metal))
      : null;
    var pivot = (atlas && atlas.SWORD_PIVOT) ? atlas.SWORD_PIVOT : { x: 14, y: 28, w: 28, h: 52 };

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    var cx = Math.round(x);
    var cy = Math.round(y);

    // Stepped pixel radial pedestal glow
    pixSteppedLight(ctx, cx, cy, 42 * sc, trail.mid, 0.34);

    // Layer 0: Orbiting pixel shimmer arc
    pixArc(ctx, cx, cy, 26 * sc, t * 1.4, t * 1.4 + Math.PI * 0.9, hexToRgba(trail.mid, 0.55), sc, false);

    var bob = Math.round(Math.sin(t * 2.6) * 3) * sc;
    var tilt = Math.sin(t * 1.7) * 0.1 + 0.22;

    // Layer 1: Fluttering 6-segment pixel pommel ribbon
    var pomX = cx - Math.sin(tilt) * 18 * sc;
    var pomY = cy + bob + Math.cos(tilt) * 18 * sc;
    var previewPts = [];
    for (var i = 0; i < 6; i++) {
      previewPts.push({
        x: Math.round(pomX - (i * 4.5 + Math.sin(t * 4.2 - i * 0.65) * (i * 0.9)) * sc),
        y: Math.round(pomY + (i * 1.8 + Math.cos(t * 3.4 - i * 0.5) * (i * 0.7)) * sc)
      });
    }
    for (var ri = 0; ri < previewPts.length - 1; ri++) {
      var ra = previewPts[ri];
      var rb = previewPts[ri + 1];
      var rCol = (ri === previewPts.length - 2 && ribbon.glowTip)
        ? ribbon.glowTip
        : (ri % 2 === 0 ? ribbon.main : ribbon.hi);
      pixLine(ctx, ra.x, ra.y, rb.x, rb.y, OUTLINE_COL, Math.max(2, (3 - Math.floor(ri * 0.4)) * sc));
      pixLine(ctx, ra.x, ra.y, rb.x, rb.y, rCol, Math.max(1, (2 - Math.floor(ri * 0.3)) * sc));
    }

    // Layer 2 & 3: Crisp Nearest-Neighbor PixelAtlas Sword Sprite
    ctx.save();
    ctx.translate(cx, cy + bob);
    ctx.rotate(tilt);
    ctx.imageSmoothingEnabled = false;
    if (swordSpr) {
      ctx.drawImage(swordSpr, -pivot.x * sc, -pivot.y * sc, swordSpr.width * sc, swordSpr.height * sc);
    } else {
      ctx.fillStyle = metal.base;
      ctx.fillRect(-3 * sc, -24 * sc, 6 * sc, 30 * sc);
      ctx.fillStyle = '#c8a85c';
      ctx.fillRect(-8 * sc, 4 * sc, 16 * sc, 3 * sc);
    }
    ctx.restore();

    // Layer 4: Orbiting square pixel rune motes
    for (var m = 0; m < 4; m++) {
      var ma = t * 1.8 + m * 1.57;
      ctx.fillStyle = m % 2 === 0 ? trail.inner : trail.mid;
      ctx.fillRect(
        Math.round(cx + Math.cos(ma) * 16 * sc),
        Math.round(cy + bob + Math.sin(ma) * 22 * sc - 8 * sc),
        sc,
        sc
      );
    }

    ctx.restore();
  };

  Renderer.renderSwordPreview = Renderer.prototype.renderSwordPreview;

  /* --------------------------------------------------------------------------
   * 11. Pixel-Stepped Slash Arcs, Projectiles, Particles, Lights & Bitmap Text
   * -------------------------------------------------------------------------- */
  Renderer.prototype._drawSlashArc = function (ctx, arc, cosmetics) {
    if (!arc) return;
    var trail = resolveTrail(cosmetics);
    var maxL = arc.maxLife || 0.2;
    var lifeNorm = clamp((arc.life !== undefined ? arc.life : 1) / Math.max(0.001, maxL), 0, 1);
    var px = this._wx(arc.x);
    var py = this._wy(arc.y);
    var r = Math.max(10, Math.round((arc.radius || arc.reach || 48) * this._scale));
    var start = arc.startAngle !== undefined ? arc.startAngle : -0.95;
    var end = arc.endAngle !== undefined ? arc.endAngle : 0.95;
    var col = arc.crit ? '#ffe066' : (arc.color || trail.mid);
    var flipX = arc.facing === -1 || arc.dir === -1;

    // 1. Outer pixel bloom crescent
    pixArc(ctx, px, py, r, start, end, hexToRgba(col, lifeNorm * 0.38), Math.max(2, Math.round((arc.crit ? 12 : 9) * lifeNorm)), flipX);
    // 2. Saturated Dead Cells pixel sweep body
    pixArc(ctx, px, py, r, start + 0.04, end - 0.04, hexToRgba(col, lifeNorm * 0.94), Math.max(2, Math.round((arc.crit ? 7 : 5) * lifeNorm)), flipX);
    // 3. Razor-sharp pure-white pixel core edge
    pixArc(ctx, px, py, r + 2, start + 0.14, end - 0.14, hexToRgba('#ffffff', lifeNorm * 0.98), Math.max(1, Math.round((arc.crit ? 3 : 2) * lifeNorm)), flipX);

    // Trailing 2px pixel spark ticks
    var mid = (start + end) * 0.5;
    var dir = flipX ? -1 : 1;
    ctx.fillStyle = hexToRgba('#ffffff', lifeNorm * 0.9);
    for (var s = -1; s <= 1; s += 2) {
      var ta = mid + s * (end - start) * 0.38;
      var sr = r + 4 + Math.round((1 - lifeNorm) * 6);
      ctx.fillRect(px + Math.round(Math.cos(ta) * sr) * dir - 1, py + Math.round(Math.sin(ta) * sr) - 1, 2, 2);
    }
  };

  Renderer.prototype._drawProjectile = function (ctx, pr, lights) {
    if (!pr) return;
    var px = this._wx(pr.x);
    var py = this._wy(pr.y);
    var ang = pr.angle !== undefined ? pr.angle : Math.atan2(pr.vy || 0, pr.vx || 1);
    var col = pr.color || (pr.fromPlayer ? '#9ee4ff' : '#ff6b54');

    if (pr.kind === 'ring' || pr.type === 'sonic_ring') {
      pixCircleRing(ctx, px, py, Math.round((pr.radius || 18) * this._scale), col, 2);
    } else if (pr.kind === 'boulder' || pr.type === 'coal') {
      var br = Math.max(4, Math.round((pr.radius || 10) * this._scale));
      pixFilledCircle(ctx, px, py, br + 1, OUTLINE_COL);
      pixFilledCircle(ctx, px, py, br, '#3b241d');
      pixCircleRing(ctx, px, py, br - 1, '#ff7b24', 1);
    } else {
      var tx = px + Math.round(Math.cos(ang) * 6);
      var ty = py + Math.round(Math.sin(ang) * 6);
      var bx = px - Math.round(Math.cos(ang) * 5);
      var by = py - Math.round(Math.sin(ang) * 5);
      pixLine(ctx, bx, by, tx, ty, OUTLINE_COL, 4);
      pixLine(ctx, bx, by, tx, ty, col, 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(px, py, 2, 2);
    }

    lights.push({ x: pr.x, y: pr.y, r: 42, color: col, alpha: 0.24 });
  };

  Renderer.prototype._drawParticles = function (ctx, particles) {
    ctx.save();
    for (var i = 0; i < particles.length; i++) {
      var pt = particles[i];
      var a = clamp(pt.alpha !== undefined ? pt.alpha : (pt.life !== undefined ? pt.life : 1), 0, 1);
      if (a <= 0.01) continue;
      var px = this._wx(pt.x);
      var py = this._wy(pt.y);
      ctx.globalAlpha = a;
      if (pt.kind === 'ring') {
        pixCircleRing(ctx, px, py, Math.max(3, Math.round((pt.size || pt.r || 12) * this._scale)), pt.color || '#ffe499', 1);
      } else if (pt.kind === 'spark' && (pt.vx || pt.vy)) {
        var tx = px - Math.round((pt.vx || 0) * 0.025 * this._scale);
        var ty = py - Math.round((pt.vy || 0) * 0.025 * this._scale);
        pixLine(ctx, px, py, tx, ty, pt.color || '#ffe699', 1);
      } else {
        var sz = clamp(Math.round((pt.size || 3) * this._scale), 1, 3);
        ctx.fillStyle = pt.color || '#ffd278';
        ctx.fillRect(px - Math.floor(sz * 0.5), py - Math.floor(sz * 0.5), sz, sz);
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
      var lx = this._wx(l.x);
      var ly = this._wy(l.y);
      var lr = Math.round((l.r || 80) * this._scale);
      if (lx + lr < 0 || lx - lr > this._rw || ly + lr < 0 || ly - lr > this._rh) continue;
      pixSteppedLight(ctx, lx, ly, lr, l.color, l.alpha || 0.24);
    }
    ctx.restore();
  };

  Renderer.prototype._drawFloatingTexts = function (ctx, texts) {
    ctx.save();
    for (var i = 0; i < texts.length; i++) {
      var ft = texts[i];
      var a = clamp(ft.alpha !== undefined ? ft.alpha : (ft.life !== undefined ? ft.life : 1), 0, 1);
      if (a <= 0.02) continue;
      ctx.globalAlpha = a;
      var txt = String(ft.text !== undefined ? ft.text : '');
      var sc = ft.crit || (ft.size && ft.size >= 16) ? 2 : 1;
      var col = ft.color || (ft.crit ? '#ffe169' : '#f2f5fa');
      drawPixelTextSafe(ctx, txt, this._wx(ft.x), this._wy(ft.y) - 4 * sc, col, OUTLINE_COL, sc, 'center');
    }
    ctx.restore();
  };

  Renderer.prototype._drawForegroundAtmosphere = function (ctx, biome, pal, hitFlash) {
    var w = this._rw;
    var h = this._rh;

    // Crisp stepped pixel gothic edge vignette (top, bottom, sides)
    ctx.fillStyle = 'rgba(5,7,12,0.22)';
    ctx.fillRect(0, 0, w, 12);
    ctx.fillRect(0, h - 14, w, 14);
    ctx.fillRect(0, 0, 14, h);
    ctx.fillRect(w - 14, 0, 14, h);
    ctx.fillStyle = 'rgba(5,7,12,0.34)';
    ctx.fillRect(0, 0, w, 5);
    ctx.fillRect(0, h - 6, w, 6);
    ctx.fillRect(0, 0, 6, h);
    ctx.fillRect(w - 6, 0, 6, h);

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
