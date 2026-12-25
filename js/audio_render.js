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
    this.brownNoiseBuffer = null;
    this.muted = false;
    this.hapticsEnabled = true;
    this.ambType = null;
    this.ambIntensity = 0;
    this.ambNodes = null;
    this._ambBaseGain = 0.42;
    this.pulseTimer = 0;
    this.pulseStep = 0;
    this.creakTimer = 2.0;
    this._lastPlayed = {};
    this._shardStreak = 0;
    this._shardStreakUntil = 0;
    this._goldStreak = 0;
    this._goldStreakUntil = 0;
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
      this.ambBus.gain.value = this._ambBaseGain;

      this.sfxBus.connect(this.compressor);
      this.ambBus.connect(this.compressor);
      this.compressor.connect(this.master);
      this.master.connect(this.ctx.destination);

      this._createNoiseBuffer();
      this._createBrownNoiseBuffer();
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

  SoundEngine.prototype._createBrownNoiseBuffer = function () {
    if (!this.ctx) return;
    var sr = this.ctx.sampleRate;
    var len = sr * 2;
    var buf = this.ctx.createBuffer(1, len, sr);
    var data = buf.getChannelData(0);
    var last = 0;
    for (var i = 0; i < len; i++) {
      var white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = clamp(last * 3.5, -1, 1);
    }
    this.brownNoiseBuffer = buf;
  };

  SoundEngine.prototype._duckAmbient = function (depth, dur) {
    if (!this.ctx || !this.ambBus) return;
    try {
      var now = this.ctx.currentTime;
      var d = clamp(depth || 0.5, 0.1, 0.85);
      var hold = clamp(dur || 0.16, 0.06, 0.6);
      var target = Math.max(0.04, this._ambBaseGain * (1 - d));
      this.ambBus.gain.cancelScheduledValues(now);
      this.ambBus.gain.setTargetAtTime(target, now, 0.008);
      this.ambBus.gain.setTargetAtTime(this._ambBaseGain, now + hold * 0.35, hold * 0.65);
    } catch (_) {}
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
    var makeNoiseLayer = function (filterType, freq, Q, vol, lfoRate, lfoDepth, lfoTarget, useBrown) {
      var src = ctx.createBufferSource();
      src.buffer = (useBrown && this.brownNoiseBuffer) ? this.brownNoiseBuffer : this.noiseBuffer;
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
      // Rain hammering iron roofs + warm low atmospheric draft
      makeNoiseLayer('bandpass', 2700, 0.7, 0.34, 0.17, 380, 'freq', false);
      makeNoiseLayer('highpass', 4800, 0.5, 0.14, 0.29, 0.04, 'gain', false);
      makeNoiseLayer('lowpass', 170, 0.8, 0.44, 0.08, 35, 'freq', true);
    } else if (type === 'wind') {
      // Howling stone-arch drafts
      makeNoiseLayer('bandpass', 340, 4.2, 0.34, 0.13, 140, 'freq', true);
      makeNoiseLayer('bandpass', 760, 5.0, 0.16, 0.19, 240, 'freq', false);
      makeNoiseLayer('lowpass', 140, 0.7, 0.34, 0.07, 0.08, 'gain', true);
    } else if (type === 'foundry') {
      // Roaring furnace draft + forge fire crackle
      makeNoiseLayer('lowpass', 180, 1.1, 0.58, 0.22, 45, 'freq', true);
      makeNoiseLayer('bandpass', 1450, 2.2, 0.22, 3.8, 0.09, 'gain', false);
      makeNoiseLayer('highpass', 3600, 0.8, 0.11, 6.2, 0.05, 'gain', false);
    } else if (type === 'belfry') {
      // High tower wind + hollow bronze air resonance
      makeNoiseLayer('bandpass', 520, 4.6, 0.28, 0.15, 160, 'freq', true);
      makeNoiseLayer('bandpass', 1180, 6.5, 0.12, 0.24, 210, 'freq', false);
      makeNoiseLayer('lowpass', 130, 0.9, 0.32, 0.09, 25, 'freq', true);
    } else if (type === 'sanctum') {
      // Cavernous echoing stone draft
      makeNoiseLayer('bandpass', 210, 5.2, 0.40, 0.09, 55, 'freq', true);
      makeNoiseLayer('bandpass', 430, 6.0, 0.18, 0.14, 90, 'freq', false);
      makeNoiseLayer('lowpass', 105, 0.8, 0.38, 0.06, 0.07, 'gain', true);
    } else if (type === 'astral') {
      // High ethereal void-wind shimmer (pure filtered air)
      makeNoiseLayer('bandpass', 1380, 7.5, 0.16, 0.11, 280, 'freq', false);
      makeNoiseLayer('bandpass', 2640, 8.0, 0.09, 0.17, 360, 'freq', false);
      makeNoiseLayer('lowpass', 150, 0.8, 0.32, 0.05, 30, 'freq', true);
    } else if (type === 'passage') {
      // Warm sanctuary hearth draft + gentle Healing Fountain water trickle
      makeNoiseLayer('lowpass', 135, 0.9, 0.34, 0.10, 24, 'freq', true);
      makeNoiseLayer('bandpass', 1600, 2.4, 0.14, 0.42, 260, 'freq', false);
      makeNoiseLayer('bandpass', 920, 1.8, 0.10, 0.28, 0.03, 'gain', true);
    } else {
      makeNoiseLayer('bandpass', 400, 3.0, 0.22, 0.12, 100, 'freq', true);
    }

    this.ambNodes = { gain: groupGain, sources: sources };
  };

  SoundEngine.prototype._noiseBurst = function (dur, filterType, fStart, fEnd, Q, vol, delay, useBrown) {
    var buf = (useBrown && this.brownNoiseBuffer) ? this.brownNoiseBuffer : this.noiseBuffer;
    if (!this.ctx || !buf) return;
    var ctx = this.ctx;
    var t0 = ctx.currentTime + (delay || 0);
    var src = ctx.createBufferSource();
    src.buffer = buf;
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

  SoundEngine.prototype._waterDrop = function (startHz, endHz, dur, vol, delay) {
    if (!this.ctx) return;
    var ctx = this.ctx;
    var t0 = ctx.currentTime + (delay || 0);
    var osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(Math.max(80, startHz), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(80, endHz), t0 + dur);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(t0);
    osc.stop(t0 + dur + 0.015);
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

  SoundEngine.prototype.updateCombatPulse = function (inCombat, bossActive, bossPhase, aggroCount, dt) {
    if (!this.ctx || this.muted) return;
    // Backward-compatible signature: (inCombat, bossActive, dt) OR (inCombat, bossActive, bossPhase, aggroCount, dt)
    var phase = 1;
    var aggro = 1;
    var rawDt = dt;
    if (aggroCount === undefined && dt === undefined) {
      rawDt = bossPhase;
    } else if (dt === undefined) {
      phase = bossPhase || 1;
      rawDt = aggroCount;
    } else {
      phase = bossPhase || 1;
      aggro = aggroCount || 1;
    }
    var stepDt = clamp(rawDt || 0.016, 0, 0.1);

    // Sparse biome environmental foley (100% non-musical physical sounds)
    this.creakTimer -= stepDt;
    if (this.creakTimer <= 0) {
      if (this.ambType === 'passage') {
        this.creakTimer = 3.5 + Math.random() * 2.5;
        this._waterDrop(640 + Math.random() * 140, 1080 + Math.random() * 180, 0.075, 0.075);
      } else if (this.ambType === 'belfry') {
        this.creakTimer = 2.2 + Math.random() * 2.6;
        this._noiseBurst(0.09, 'bandpass', 920, 640, 8.0, 0.045);
      } else if (this.ambType === 'foundry') {
        this.creakTimer = 3.2 + Math.random() * 3.0;
        this._noiseBurst(0.28, 'highpass', 3200, 1600, 1.4, 0.045);
      } else if (this.ambType === 'rain') {
        this.creakTimer = 2.8 + Math.random() * 3.0;
        this._metallicClang(1840 + Math.random() * 400, 0.08, 0.035, [1.0, 1.67]);
      } else if (this.ambType === 'sanctum') {
        this.creakTimer = 3.6 + Math.random() * 3.2;
        this._noiseBurst(0.16, 'bandpass', 2400, 1400, 2.2, 0.04);
      } else {
        this.creakTimer = 4.0;
      }
    }

    if (!inCombat && !bossActive) {
      this.pulseTimer = Math.max(0, this.pulseTimer - stepDt * 0.5);
      return;
    }

    var beatDur;
    if (bossActive) {
      beatDur = phase >= 3 ? 0.32 : (phase === 2 ? 0.39 : 0.48);
    } else {
      beatDur = clamp(0.58 - Math.min(4, Math.max(0, aggro - 1)) * 0.028, 0.47, 0.58);
    }

    this.pulseTimer -= stepDt;
    if (this.pulseTimer > 0) return;
    this.pulseTimer += beatDur;

    var step = this.pulseStep % 4;
    this.pulseStep++;

    // Strictly percussive distant frame-drum + forge-anvil pulse (zero melody)
    if (step === 0) {
      this._impactThud(bossActive ? (86 + phase * 6) : 74, 32, 0.24, bossActive ? 0.24 : 0.14);
      this._noiseBurst(0.09, 'lowpass', 240, 90, 0.9, bossActive ? 0.12 : 0.07, 0, true);
      if (bossActive) {
        this._metallicClang(390 + (phase - 1) * 45, 0.36, 0.12, [1.0, 1.53, 2.27]);
      }
    } else if (step === 1 && bossActive && phase >= 3) {
      // Phase 3 urgent double sub-thump
      this._impactThud(96, 36, 0.14, 0.18);
    } else if (step === 2) {
      this._impactThud(bossActive ? 78 : 66, 36, 0.18, bossActive ? 0.18 : 0.10);
      this._noiseBurst(0.06, 'bandpass', 1800, 1100, 2.0, bossActive ? 0.06 : 0.035);
      if (bossActive && phase >= 2) {
        // Phase 2+ anvil offbeat
        this._metallicClang(520, 0.22, 0.09, [1.0, 1.61, 2.38]);
      }
    } else if (bossActive && step === 3) {
      // Iron chain rattle anticipation
      this._noiseBurst(0.07, 'highpass', 3200, 4600, 1.5, phase >= 3 ? 0.075 : 0.055);
      this._metallicClang(1150, 0.09, 0.045, [1.0, 1.71]);
    }
  };

  var SFX_THROTTLE_MS = {
    hit_metal: 25,
    shard_collect: 35,
    shard_stream: 28,
    gold_collect: 35,
    cinder: 65,
    slash: 40,
    land: 55,
    water_splash: 70,
    wall_crack: 60
  };

  SoundEngine.prototype.play = function (sfxName, opts) {
    if (this.muted) return;
    var minGap = SFX_THROTTLE_MS[sfxName];
    if (minGap) {
      var nowMs = Date.now();
      var prevMs = this._lastPlayed[sfxName] || 0;
      if (nowMs - prevMs < minGap) return;
      this._lastPlayed[sfxName] = nowMs;
    }

    if (!this.ctx) {
      if (!this.init()) return;
    }
    if (!this.ctx || this.ctx.state === 'suspended') {
      try {
        this.ctx && this.ctx.resume();
      } catch (_) {}
    }
    var o = opts || {};
    var comboStep = o.comboStep || 0;
    var isFinisher = !!o.isFinisher;
    var comboMult = 1 + clamp(comboStep * 0.065, 0, 0.35);
    var pitch = (o.pitch || (0.94 + Math.random() * 0.12)) * (comboStep > 0 ? comboMult : 1);
    var vol = o.volume !== undefined ? o.volume : 1.0;

    switch (sfxName) {
      case 'slash':
        this._noiseBurst(isFinisher ? 0.15 : 0.11, 'bandpass', 2200 * pitch, 520 * pitch, 1.6, 0.28 * vol);
        this._metallicClang(1480 * pitch, isFinisher ? 0.14 : 0.09, 0.13 * vol, [1.0, 1.61, 2.38]);
        if (isFinisher) {
          this._impactThud(130, 42, 0.12, 0.22 * vol);
        }
        break;

      case 'heavy_slash':
        this._noiseBurst(0.22, 'bandpass', 1100 * pitch, 210 * pitch, 1.1, 0.38 * vol, 0, true);
        this._impactThud(isFinisher ? 155 : 140, 44, 0.15, (isFinisher ? 0.28 : 0.22) * vol);
        this._metallicClang(640 * pitch, 0.24, 0.22 * vol, [1.0, 1.44, 2.13]);
        this._vibrate(isFinisher ? 18 : 14);
        break;

      case 'crit':
        this._metallicClang(2180 * pitch, 0.30, 0.36 * vol, [1.0, 1.41, 2.18, 3.19]);
        this._noiseBurst(0.06, 'highpass', 3800, 1900, 1.2, 0.24 * vol);
        this._impactThud(195, 52, 0.11, 0.24 * vol);
        this._duckAmbient(0.5, 0.11);
        this._vibrate([16, 14, 24]);
        break;

      case 'parry':
        var comboBoost = 1 + clamp((o.combo || 0) * 0.06, 0, 0.42);
        // Sharp blade-clash transient + huge resonant bronze parry gong
        this._noiseBurst(0.04, 'highpass', 3800, 2100, 1.3, 0.34 * vol);
        this._impactThud(260, 68, 0.09, 0.32 * vol);
        this._metallicClang(1340 * comboBoost, 0.62, 0.52 * vol, [1.0, 1.47, 2.09, 2.86, 3.74]);
        this._metallicClang(445 * comboBoost, 0.55, 0.28 * vol, [1.0, 1.52]);
        this._duckAmbient(0.70, 0.18);
        this._vibrate([20, 12, 34]);
        break;

      case 'door_smash':
        // Dry oak crack + splinter shower + iron band clang
        this._noiseBurst(0.065, 'bandpass', 950, 260, 1.4, 0.48 * vol, 0, true);
        this._impactThud(145, 38, 0.16, 0.42 * vol);
        this._noiseBurst(0.045, 'bandpass', 1900, 900, 1.8, 0.26 * vol, 0.02);
        this._noiseBurst(0.045, 'bandpass', 2800, 1300, 1.8, 0.26 * vol, 0.05);
        this._noiseBurst(0.045, 'bandpass', 1400, 700, 1.6, 0.24 * vol, 0.09);
        this._metallicClang(740 * pitch, 0.24, 0.28 * vol, [1.0, 1.54, 2.37], 0.01);
        this._duckAmbient(0.55, 0.14);
        this._vibrate([18, 12, 26]);
        break;

      case 'shard_collect':
        var nowS = Date.now();
        if (nowS > this._shardStreakUntil) this._shardStreak = 0;
        else this._shardStreak = Math.min(10, this._shardStreak + 1);
        this._shardStreakUntil = nowS + 1150;
        var sp = 1.0 + this._shardStreak * 0.075;
        this._metallicClang(1380 * sp, 0.16, 0.22 * vol, [1.0, 1.53, 2.31]);
        this._noiseBurst(0.03, 'highpass', 4400, 2800, 1.2, 0.08 * vol);
        break;

      case 'shard_stream':
        var streamPitch = o.pitch || (1.1 + clamp((o.count || 0) * 0.04, 0, 0.9));
        this._metallicClang(1420 * streamPitch, 0.09, 0.15 * vol, [1.0, 1.53, 2.31]);
        break;

      case 'gold_collect':
        var nowG = Date.now();
        if (nowG > this._goldStreakUntil) this._goldStreak = 0;
        else this._goldStreak = Math.min(10, this._goldStreak + 1);
        this._goldStreakUntil = nowG + 1150;
        var gp = 1.0 + this._goldStreak * 0.055;
        this._metallicClang(2250 * gp, 0.09, 0.18 * vol, [1.0, 1.43, 2.68]);
        this._metallicClang(2680 * gp, 0.08, 0.15 * vol, [1.0, 1.47], 0.045);
        break;

      case 'speed_boost':
        this._noiseBurst(0.34, 'bandpass', 420, 2950, 1.8, 0.30 * vol, 0, true);
        this._noiseBurst(0.26, 'highpass', 2400, 5200, 1.2, 0.16 * vol, 0.04);
        this._metallicClang(1950, 0.22, 0.14 * vol, [1.0, 1.62]);
        break;

      case 'fountain_heal':
        // Cool water cascade + 4 pure liquid droplet pings + chalice fill shimmer
        this._noiseBurst(0.42, 'bandpass', 700, 1900, 1.6, 0.24 * vol, 0, true);
        this._waterDrop(520, 880, 0.07, 0.16 * vol, 0.04);
        this._waterDrop(680, 1120, 0.07, 0.16 * vol, 0.11);
        this._waterDrop(840, 1360, 0.07, 0.16 * vol, 0.19);
        this._waterDrop(1020, 1620, 0.07, 0.16 * vol, 0.27);
        this._metallicClang(1240, 0.45, 0.20 * vol, [1.0, 1.56, 2.41], 0.22);
        this._vibrate([10, 20, 14]);
        break;

      case 'enemy_shatter':
        var isEl = !!o.elite;
        this._impactThud(isEl ? 135 : 165, 32, 0.22, (isEl ? 0.42 : 0.30) * vol);
        this._noiseBurst(0.18, 'bandpass', 2600, 850, 1.3, 0.30 * vol);
        this._metallicClang(1580 * pitch, 0.17, 0.26 * vol, [1.0, 1.48, 2.29]);
        this._metallicClang(980 * pitch, 0.16, 0.22 * vol, [1.0, 1.57, 2.41], 0.05);
        if (isEl) {
          this._metallicClang(2280 * pitch, 0.28, 0.24 * vol, [1.0, 1.43, 2.19], 0.03);
          this._duckAmbient(0.6, 0.16);
          this._vibrate([20, 14, 24]);
        } else {
          this._vibrate(14);
        }
        break;

      case 'boss_telegraph':
        var tk = o.kind || 'ring';
        if (tk === 'charge') {
          this._noiseBurst(0.24, 'highpass', 2200, 4400, 1.6, 0.24 * vol);
          this._metallicClang(1100, 0.22, 0.18 * vol, [1.0, 1.68]);
        } else if (tk === 'slam') {
          this._noiseBurst(0.26, 'lowpass', 180, 620, 1.4, 0.30 * vol, 0, true);
          this._impactThud(75, 130, 0.22, 0.18 * vol);
        } else if (tk === 'beam') {
          this._metallicClang(1760, 0.26, 0.18 * vol, [1.0, 1.63, 2.49]);
        } else {
          this._metallicClang(620, 0.28, 0.22 * vol, [1.0, 1.48, 2.15]);
        }
        break;

      case 'boss_phase':
        // Monumental double-strike cathedral bell + seismic sub-drop + iron seal shatter
        this._metallicClang(112, 2.6, 0.62 * vol, [1.0, 1.46, 2.04, 2.79, 3.68, 4.92]);
        this._metallicClang(168, 2.2, 0.44 * vol, [1.0, 1.46, 2.04, 2.79, 3.68], 0.18);
        this._impactThud(92, 24, 0.65, 0.45 * vol);
        this._noiseBurst(0.32, 'highpass', 2400, 5600, 0.9, 0.28 * vol, 0.04);
        this._duckAmbient(0.75, 0.28);
        this._vibrate([40, 28, 55]);
        break;

      case 'land':
        var inten = clamp(o.intensity !== undefined ? o.intensity : 0.6, 0.2, 1.0);
        this._noiseBurst(0.055, 'lowpass', 360, 110, 0.9, 0.20 * inten * vol, 0, true);
        this._impactThud(110, 42, 0.06, 0.16 * inten * vol);
        break;

      case 'water_splash':
        this._noiseBurst(0.18, 'bandpass', 900, 2600, 1.3, 0.24 * vol, 0, true);
        this._waterDrop(580, 980, 0.055, 0.13 * vol, 0.03);
        this._waterDrop(760, 1280, 0.05, 0.11 * vol, 0.07);
        break;

      case 'reward_door_open':
        this._metallicClang(520, 0.14, 0.28 * vol, [1.0, 1.52, 2.24]);
        this._noiseBurst(0.38, 'bandpass', 240, 140, 1.2, 0.30 * vol, 0.04, true);
        this._metallicClang(980, 0.45, 0.26 * vol, [1.0, 1.49, 2.17], 0.16);
        this._vibrate([14, 18, 16]);
        break;

      case 'door_locked':
        this._impactThud(95, 38, 0.14, 0.28 * vol);
        this._noiseBurst(0.08, 'bandpass', 1400, 750, 2.5, 0.16 * vol, 0.02);
        this._metallicClang(380, 0.10, 0.14 * vol, [1.0, 1.61], 0.01);
        break;

      case 'wall_crack':
        this._noiseBurst(0.32, 'lowpass', 680, 130, 1.0, 0.38 * vol, 0, true);
        this._impactThud(130, 34, 0.22, 0.34 * vol);
        this._noiseBurst(0.07, 'bandpass', 1350, 620, 1.8, 0.22 * vol, 0.08);
        this._noiseBurst(0.07, 'bandpass', 1050, 480, 1.8, 0.18 * vol, 0.16);
        this._vibrate([16, 12, 20]);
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
        this._noiseBurst(0.28, 'lowpass', 900, 140, 0.9, 0.38 * vol, 0, true);
        this._metallicClang(440, 0.32, 0.26 * vol, [1.0, 1.39, 2.04, 2.91]);
        this._vibrate(32);
        break;

      case 'hit_metal':
        this._metallicClang(920 * pitch, 0.16, 0.26 * vol, [1.0, 1.49, 2.21, 3.12]);
        this._noiseBurst(0.05, 'bandpass', 2800, 1200, 1.5, 0.16 * vol);
        if (isFinisher) {
          this._impactThud(145, 42, 0.12, 0.24 * vol);
        }
        this._vibrate(isFinisher ? 14 : 8);
        break;

      case 'shatter':
        this._impactThud(150, 34, 0.24, 0.36 * vol);
        this._noiseBurst(0.26, 'highpass', 2400, 6200, 0.8, 0.34 * vol);
        this._metallicClang(2100 * pitch, 0.24, 0.28 * vol, [1.0, 1.33, 1.87, 2.61]);
        this._metallicClang(1420 * pitch, 0.19, 0.2 * vol, [1.0, 1.67, 2.49], 0.04);
        this._duckAmbient(0.55, 0.15);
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
        this._noiseBurst(0.14, 'lowpass', 1200, 280, 1.0, 0.26 * vol, 0, true);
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

      case 'prop_smash':
        // Crisp wood crate / ceramic urn splinter burst (zero musical instruments)
        this._impactThud(170 * pitch, 52, 0.08, 0.24 * vol);
        this._noiseBurst(0.11, 'bandpass', 1950 * pitch, 560, 1.35, 0.30 * vol);
        this._noiseBurst(0.07, 'highpass', 3200 * pitch, 1400, 1.1, 0.16 * vol, 0.03);
        this._vibrate(10);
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
    this._biomeId = 'shattered_battlements';
    this._pal = null;
    this._world = null;
    this._activePrompt = null;
    this._enemies = [];

    // 8-segment Verlet cloth chain for player pommel ribbon (world coordinates)
    this.ribbonNodes = this._createRibbonChain(0, 0, 8);
    this.ribbonInit = false;
    this._prevBladeAngle = 0;

    // Dynamic blade slash trail history, dash afterimages, water ripples & entity rigs
    this.trailHistory = [];
    this.afterimages = [];
    this._waterRipples = [];
    this._waterDrops = [];
    this._prevInWater = false;
    this._entityRigs = {};
    this._localShardStreams = [];
    this._deathShards = [];
    this._wasShattered = false;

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
      arr.push({ x: x - i * 4.2, y: y + i * 1.5, ox: x - i * 4.2, oy: y + i * 1.5 });
    }
    return arr;
  };

  Renderer.prototype.spawnShardStream = function (fromX, fromY, toX, toY, count) {
    var n = clamp(count || 10, 1, 28);
    for (var i = 0; i < n; i++) {
      this._localShardStreams.push({
        sx: fromX + (Math.random() - 0.5) * 10,
        sy: fromY + (Math.random() - 0.5) * 10,
        tx: toX,
        ty: toY,
        t: -i * 0.035,
        dur: 0.34 + Math.random() * 0.14,
        arcY: -42 - Math.random() * 44
      });
    }
  };

  Renderer.prototype._emitWaterSplash = function (wx, wy, count) {
    this._waterRipples.push({ x: wx, y: wy, r: 3, maxR: 22 + Math.random() * 10, life: 0.42, maxLife: 0.42 });
    if (this._waterRipples.length > 24) this._waterRipples.shift();
    var n = clamp(count || 6, 2, 12);
    for (var i = 0; i < n; i++) {
      this._waterDrops.push({
        x: wx + (Math.random() - 0.5) * 10,
        y: wy - 2,
        vx: (Math.random() - 0.5) * 110,
        vy: -55 - Math.random() * 95,
        life: 0.35 + Math.random() * 0.18
      });
    }
    if (this._waterDrops.length > 48) this._waterDrops.splice(0, this._waterDrops.length - 48);
  };

  Renderer.prototype._drawContactShadow = function (ctx, px, floorPy, rx) {
    var r = Math.max(4, Math.round(rx));
    var ix = Math.round(px);
    var iy = Math.round(floorPy);
    ctx.fillStyle = 'rgba(5,7,14,0.48)';
    ctx.fillRect(ix - r, iy - 1, r * 2, 3);
    ctx.fillStyle = 'rgba(5,7,14,0.72)';
    var inner = Math.max(2, Math.round(r * 0.65));
    ctx.fillRect(ix - inner, iy, inner * 2, 1);
  };

  Renderer.prototype._findFloorY = function (world, wx, wy) {
    if (!world || !world.tiles) return null;
    var ts = world.tileSize || 32;
    var tiles = world.tiles;
    var cols = world.cols || (tiles[0] ? tiles[0].length : 0);
    var rows = world.rows || tiles.length;
    var is2D = Array.isArray(tiles[0]);
    var tx = Math.floor(wx / ts);
    var startTy = Math.max(0, Math.floor(wy / ts));
    if (tx < 0 || tx >= cols) return null;
    var maxTy = Math.min(rows - 1, startTy + 4);
    for (var ty = startTy; ty <= maxTy; ty++) {
      var id = is2D ? tiles[ty][tx] : tiles[ty * cols + tx];
      if (id === 1 || id === 2 || id === 3 || id === 6) {
        return ty * ts;
      }
    }
    return null;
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
    var biomeId = biome.id || 'shattered_battlements';
    this._biomeId = biomeId;
    this._pal = pal;
    this._world = state.world || null;
    this._activePrompt = state.activePrompt || null;
    this._enemies = state.enemies || [];
    this._interactables = state.interactables || [];
    var tileSet = atlas && typeof atlas.getBiomeTiles === 'function' ? atlas.getBiomeTiles(biomeId, pal) : null;

    // 1. Pixel-Art Parallax Biome Background + Restored Weather Motes
    this._drawParallaxBackground(ctx, biome, pal, camX, camY, stepDt, tileSet);

    var lightSources = [];

    // 2. World Tiles, Environmental Hazards, Rain Splashes & Water Ripples
    if (state.world) {
      this._drawWorld(ctx, state.world, biomeId, pal, camX, camY, lightSources, tileSet, biome);
    }

    // 2b. Smashable Iron-Banded Doors
    var doors = state.doors || (state.world && state.world.doors);
    if (doors && doors.length) {
      this._drawDoors(ctx, doors, lightSources);
    }

    // 2c. Breakable Dungeon Props (Crates, Barrels, Relic Urns)
    var breakables = state.breakables || (state.world && state.world.breakables);
    if (breakables && breakables.length) {
      this._drawBreakables(ctx, breakables);
    }

    // 3. Interactables (Shrines, Pedestals, Fountains, Reward Doors, Biome Doors, Sparring Pillar)
    if (state.interactables && state.interactables.length) {
      var activeIt = this._activePrompt;
      for (var ii = 0; ii < state.interactables.length; ii++) {
        var itObj = state.interactables[ii];
        var isAct = !!(activeIt && (activeIt === itObj || (activeIt.uid && activeIt.uid === itObj.uid) || (activeIt.id && activeIt.id === itObj.id && Math.abs(activeIt.x - itObj.x) < 4)));
        this._drawInteractable(ctx, itObj, pal, lightSources, isAct);
      }
    }

    // 4. Deployables (Braziers, Voltaic Spires, Wards, Caltrops, Pitch Pools, Bell)
    if (state.deployables && state.deployables.length) {
      for (var di = 0; di < state.deployables.length; di++) {
        this._drawDeployable(ctx, state.deployables[di], lightSources);
      }
    }

    // 5. Pickups (Ember Shards, Gold Coins, Flasks)
    if (state.pickups && state.pickups.length) {
      for (var pi = 0; pi < state.pickups.length; pi++) {
        this._drawPickup(ctx, state.pickups[pi], lightSources);
      }
    }

    // 5b. Physical Bouncing Debris Chunks
    if (state.debris && state.debris.length) {
      this._drawDebris(ctx, state.debris);
    }

    // 6. Enemies (All 8 Articulated Archetypes)
    if (state.enemies && state.enemies.length) {
      for (var ei = 0; ei < state.enemies.length; ei++) {
        var en = state.enemies[ei];
        if (!en || en.dead || en.hp <= 0) continue;
        this._drawEnemy(ctx, en, lightSources, stepDt);
      }
    }

    // 7. Boss (All 5 Articulated Multi-Part Titans) + High-Contrast Boss Arena Backdrop Dimming
    if (state.boss && !state.boss.dead && (state.boss.hp === undefined || state.boss.hp > 0)) {
      ctx.save();
      ctx.fillStyle = 'rgba(5, 7, 14, 0.52)';
      ctx.fillRect(0, 0, this._rw, this._rh);
      ctx.restore();
      // Subtle high-contrast rim halo behind boss so silhouettes & telegraphs pop cleanly off dark walls
      var bCx = this._wx(state.boss.x + (state.boss.w || 96) * 0.5);
      var bCy = this._wy(state.boss.y + (state.boss.h || 96) * 0.5);
      var bAuraR = Math.round(Math.max(state.boss.w || 96, state.boss.h || 96) * this._scale * 0.62);
      var auraCol = state.boss.state === 'telegraph' ? 'rgba(255, 72, 86, 0.24)' : 'rgba(245, 208, 128, 0.14)';
      pixFilledCircle(ctx, bCx, bCy, bAuraR, auraCol);
      this._drawBoss(ctx, state.boss, lightSources, stepDt);
    }

    // 8. Player (Rigged Hero Sword + 8-Node Verlet Ribbon + Grapple Chain + Orbiting Relic)
    var isDeadSolo = !!(state.player && state.player.state === 'SHATTERED');
    if (state.player && !isDeadSolo) {
      this._drawPlayer(ctx, state.player, stepDt, lightSources);
    }

    // 9. Wide Tapered Dead Cells Slash Smear Crescents & Thrust Lances
    if (state.slashArcs && state.slashArcs.length) {
      for (var si = 0; si < state.slashArcs.length; si++) {
        this._drawSlashArc(ctx, state.slashArcs[si], state.player && state.player.cosmetics);
      }
    }

    // 9b. Forge Shard Stream Comet Orbs
    this._drawShardStreams(ctx, state.shardStreams, stepDt, lightSources);

    // 10. Pixel Projectiles
    if (state.projectiles && state.projectiles.length) {
      for (var pri = 0; pri < state.projectiles.length; pri++) {
        this._drawProjectile(ctx, state.projectiles[pri], lightSources);
      }
    }

    // 11. Square Pixel Particles & Water Droplets
    if (state.particles && state.particles.length) {
      this._drawParticles(ctx, state.particles);
    }
    this._drawWaterEffects(ctx, stepDt);

    // 12. Stepped Pixel Additive Lighting Pools
    this._drawDynamicLights(ctx, lightSources);

    // 12b. Optional Pixel-Accurate Hitbox Overlay (Options -> HITBOXES or H key)
    if (state.showHitboxes) {
      this._drawHitboxes(ctx, state);
    }

    // 13. 5x7 Pixel Bitmap Floating Combat Texts
    if (state.floatingTexts && state.floatingTexts.length) {
      this._drawFloatingTexts(ctx, state.floatingTexts);
    }

    // 14. Pixel-Stepped Gothic Vignette & Hit Flash
    this._drawForegroundAtmosphere(ctx, biome, pal, state.hitFlash);

    // 14a. Souls-Style Total Blackout: everything goes pitch black EXCEPT the lone sword continuing its journey!
    if (isDeadSolo) {
      var dFade = clamp(state.player.deathFade !== undefined ? state.player.deathFade : 1, 0, 1);
      ctx.save();
      ctx.fillStyle = dFade >= 0.99 ? '#000000' : ('rgba(0, 0, 0, ' + dFade.toFixed(3) + ')');
      ctx.fillRect(0, 0, this._rw, this._rh);
      ctx.restore();
      // Draw ONLY the hero sword + trailing crimson ribbon illuminated in the pitch-black void
      this._drawPlayer(ctx, state.player, stepDt, null);
    }

    // 14b. Dead Cells High-Contrast Impact Frame (Crits / Parries / Shatters / Boss Breaks)
    if (state.impactFrameTimer && state.impactFrameTimer > 0) {
      ctx.save();
      var imp = clamp(state.impactFrameTimer / 0.04, 0, 1);
      ctx.fillStyle = imp > 0.5 ? 'rgba(255,255,255,0.20)' : 'rgba(6,8,14,0.26)';
      ctx.fillRect(0, 0, this._rw, this._rh);
      if (state.player) {
        var ipx = this._wx(state.player.x + (state.player.w || 22) * 0.5);
        var ipy = this._wy(state.player.y + (state.player.h || 42) * 0.5);
        var ringR = Math.round(18 + (1 - imp) * 34);
        pixCircleRing(ctx, ipx, ipy, ringR, imp > 0.5 ? '#ffffff' : '#ffe27a', 2);
        pixArc(ctx, ipx, ipy, ringR + 8, -0.7, 0.85, 'rgba(255,244,190,0.85)', 2, false);
        pixArc(ctx, ipx, ipy, ringR + 8, Math.PI - 0.7, Math.PI + 0.85, 'rgba(255,244,190,0.85)', 2, false);
      }
      ctx.restore();
    }

    // 14c. Smooth Pixel-Stepped Iris / Curtain Transition (Zero Hard-Cut Teleports)
    var tAlpha = state.transitionAlpha !== undefined
      ? state.transitionAlpha
      : (state.transition && state.transition.alpha !== undefined ? state.transition.alpha : 0);
    if (tAlpha > 0.01) {
      this._drawTransitionCurtain(ctx, clamp(tAlpha, 0, 1), state.player);
    }

    // 15. Razor-Sharp Nearest-Neighbor Blit from 270p Pixel Buffer to Display Canvas
    if (usePix) {
      var mainCtx = this.ctx;
      mainCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      mainCtx.imageSmoothingEnabled = false;
      mainCtx.drawImage(this.pixCanvas, 0, 0, this.w, this.h);
    }
  };

  Renderer.prototype._drawTransitionCurtain = function (ctx, alpha, player) {
    var w = this._rw;
    var h = this._rh;
    if (alpha >= 0.96) {
      ctx.fillStyle = '#07090f';
      ctx.fillRect(0, 0, w, h);
      return;
    }
    // Crisp dark pixel-stepped gothic iris + curtain wipe
    var cx = player ? clamp(this._wx(player.x + (player.w || 22) * 0.5), 40, w - 40) : Math.round(w * 0.5);
    var cy = player ? clamp(this._wy(player.y + (player.h || 42) * 0.5), 32, h - 32) : Math.round(h * 0.5);
    var maxR = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy)) + 16;
    var curR = Math.max(0, Math.round(maxR * (1 - alpha)));
    ctx.fillStyle = '#07090f';
    // Step in 4px horizontal bands for authentic pixel-art iris silhouette
    var step = 4;
    for (var y = 0; y < h; y += step) {
      var dy = (y + step * 0.5) - cy;
      if (Math.abs(dy) >= curR) {
        ctx.fillRect(0, y, w, step);
      } else {
        var halfW = Math.floor(Math.sqrt(Math.max(0, curR * curR - dy * dy)) / step) * step;
        var leftW = Math.max(0, cx - halfW);
        var rightX = Math.min(w, cx + halfW);
        if (leftW > 0) ctx.fillRect(0, y, leftW, step);
        if (rightX < w) ctx.fillRect(rightX, y, w - rightX, step);
      }
    }
    // Soft dark fade veil for silky blend
    ctx.fillStyle = 'rgba(7,9,15,' + (alpha * 0.55).toFixed(3) + ')';
    ctx.fillRect(0, 0, w, h);
  };

  /* --------------------------------------------------------------------------
   * 1. Pixel-Art Parallax Biome Backgrounds (270p Integer Buffer + Restored Weather)
   * -------------------------------------------------------------------------- */
  Renderer.prototype._drawParallaxBackground = function (ctx, biome, pal, camX, camY, dt, tileSet) {
    var w = this._rw;
    var h = this._rh;
    var t = this.time;
    var fogCol = pal.fog || '#273348';

    // Nano Banana Per-Biome Gothic Pixel-Art Dungeon Backdrop (seamless mirror-tiled parallax)
    var atlas = REV.PixelAtlas;
    var bgImg = atlas && typeof atlas.getBiomeBg === 'function'
      ? atlas.getBiomeBg(biome && biome.id)
      : (atlas && typeof atlas.getDungeonBg === 'function' ? atlas.getDungeonBg() : null);
    if (bgImg) {
      var bgScale = h / Math.max(1, bgImg.naturalHeight || bgImg.height);
      var bgW = Math.max(1, Math.round((bgImg.naturalWidth || bgImg.width) * bgScale));
      var scrollX = camX * 0.14;
      var firstTile = Math.floor(scrollX / bgW);
      var startX = Math.round(firstTile * bgW - scrollX);
      for (var tIdx = firstTile, bx = startX; bx < w; tIdx++, bx += bgW) {
        if (Math.abs(tIdx) % 2 === 1) {
          ctx.save();
          ctx.translate(bx + bgW, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(bgImg, 0, 0, bgW, h);
          ctx.restore();
        } else {
          ctx.drawImage(bgImg, bx, 0, bgW, h);
        }
      }
      // Subtle biome atmospheric glaze so unique biome artwork shines while sprites pop sharply
      ctx.fillStyle = hexToRgba(pal.skyTop || '#0d1220', 0.28);
      ctx.fillRect(0, 0, w, h);
    } else {
      // Procedural Pixel Fallback while dungeon_bg loads
      var skyTop = pal.skyTop || '#0d1220';
      var skyBot = pal.skyBot || '#1c2538';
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

      if (biome.ambientType === 'astral' || biome.ambientType === 'belfry') {
        pixCircleRing(ctx, moonX, moonY, 32, hexToRgba(pal.accent || '#e0b868', 0.3), 1);
        pixArc(ctx, moonX, moonY, 44, t * 0.2, t * 0.2 + Math.PI * 1.25, hexToRgba(pal.accent || '#e0b868', 0.26), 1, false);
      }

      // Far Parallax Layer (0.12x): Silhouetted Citadel Spires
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
        var tw2 = 28 + (Math.abs(idx) % 3) * 8;
        var topY = h - towerH;
        ctx.fillStyle = spireCol;
        ctx.fillRect(fx, topY, tw2, towerH);
        ctx.fillRect(fx - 2, topY - 4, tw2 + 4, 4);
        var spireH = 26 + (Math.abs(idx) % 2) * 8;
        for (var sy2 = 0; sy2 < spireH; sy2 += 2) {
          var frac = 1 - sy2 / spireH;
          var sw2 = Math.max(2, Math.round((tw2 + 4) * frac));
          ctx.fillRect(fx + Math.round((tw2 - sw2) * 0.5), topY - 4 - sy2, sw2, 2);
        }
        ctx.fillRect(fx + Math.round(tw2 * 0.5), topY - spireH - 10, 1, 6);
        ctx.fillStyle = spireWin;
        ctx.fillRect(fx + Math.round(tw2 * 0.5) - 1, topY + 12, 2, 12);
        ctx.fillRect(fx + Math.round(tw2 * 0.5) - 1, topY + 30, 2, 8);
      }

      // Mid Parallax Layer (0.28x): Gothic Cathedral Arches, Chains & Banners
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
        ctx.fillStyle = archCol;
        ctx.fillRect(ax, archY, 14, h - archY + 24);
        ctx.fillRect(ax - 2, archY + 20, 18, 4);
        ctx.fillStyle = archHi;
        ctx.fillRect(ax, archY, 2, h - archY + 24);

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
        if (Math.abs(aIdx) % 2 === 0) {
          var bx2 = ax + 14 + halfW;
          var by2 = archY + 6;
          var sway = Math.round(Math.sin(t * 2.1 + aIdx) * 3);
          ctx.fillStyle = hexToRgba(pal.accent || '#9c2632', 0.62);
          for (var bh = 0; bh < 38; bh += 2) {
            var bOff = Math.round((bh / 38) * sway);
            var bw = bh > 28 ? (bh % 4 === 0 ? 4 : 8) : 12;
            ctx.fillRect(bx2 - Math.floor(bw * 0.5) + bOff, by2 + bh, bw, 2);
          }
        } else {
          var chX2 = ax + 14 + halfW;
          if (tileSet && tileSet.chain) {
            for (var chY2 = archY + 4; chY2 < archY + 52; chY2 += 16) {
              ctx.drawImage(tileSet.chain, chX2 - 4, chY2);
            }
          } else {
            ctx.fillStyle = '#3c4558';
            for (var cy2 = archY + 4; cy2 < archY + 52; cy2 += 4) {
              ctx.fillRect(chX2 - 1, cy2, 2, 3);
            }
          }
        }
      }
    }

    // ALWAYS render bottom atmospheric mist + ALL 72 ambient weather motes (never skipped!)
    var mistY = Math.round(h * 0.74);
    ctx.fillStyle = hexToRgba(fogCol, 0.22);
    ctx.fillRect(0, mistY, w, h - mistY);
    ctx.fillStyle = hexToRgba(fogCol, 0.30);
    ctx.fillRect(0, Math.round(h * 0.87), w, h - Math.round(h * 0.87));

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
      } else if (amb === 'passage') {
        m.x += Math.sin(t * 1.1 + m.ph) * dt * 0.015;
        m.y -= dt * 0.045 * m.z;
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
        pixLine(ctx, mx, my, mx - 2, my + rLen, hexToRgba(pal.stoneHi || '#a8c4e8', 0.36 * m.z), 1);
      } else if (amb === 'foundry') {
        ctx.fillStyle = (Math.floor(t * 5 + i) % 2 === 0) ? '#ff8833' : '#ffd257';
        ctx.fillRect(mx, my, m.s, m.s);
      } else if (amb === 'astral') {
        ctx.fillStyle = hexToRgba('#cce8ff', 0.4 + 0.4 * Math.sin(t * 3 + m.ph));
        ctx.fillRect(mx, my, m.s, m.s);
      } else if (amb === 'passage') {
        ctx.fillStyle = hexToRgba('#ffd88a', 0.25 + 0.25 * Math.sin(t * 2.4 + m.ph));
        ctx.fillRect(mx, my, m.s, m.s);
      } else {
        ctx.fillStyle = hexToRgba(pal.stoneHi || '#aab4c6', 0.30 * m.z);
        ctx.fillRect(mx, my, m.s, m.s);
      }
    }
  };

  /* --------------------------------------------------------------------------
   * 2. World Tiles (T_WATER=4, T_SPIKE=5, T_BREAKABLE_WALL=6) + Rain Splashes
   * -------------------------------------------------------------------------- */
  Renderer.prototype._drawWorld = function (ctx, world, biomeId, pal, camX, camY, lights, tileSet, biome) {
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
    var isRainBiome = (biome && biome.ambientType === 'rain');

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
            var upTile = getTile(tx, ty - 1);
            var airUp = upTile !== 1 && upTile !== 6;
            var airDown = getTile(tx, ty + 1) !== 1 && getTile(tx, ty + 1) !== 6;
            var airL = getTile(tx - 1, ty) !== 1 && getTile(tx - 1, ty) !== 6;
            var airR = getTile(tx + 1, ty) !== 1 && getTile(tx + 1, ty) !== 6;
            var isDeepBuried = !airUp && !airDown && !airL && !airR;

            if (airUp && tileSet && tileSet.floorCaps && tileSet.floorCaps[variant % 2]) {
              ctx.drawImage(tileSet.floorCaps[variant % 2], px0, py0, pw, ph);
            } else if (isDeepBuried && tileSet && tileSet.deepStone && tileSet.deepStone[variant % 2]) {
              ctx.drawImage(tileSet.deepStone[variant % 2], px0, py0, pw, ph);
            } else if (tileSet && tileSet.bricks && tileSet.bricks[variant]) {
              ctx.drawImage(tileSet.bricks[variant], px0, py0, pw, ph);
            } else {
              ctx.fillStyle = isDeepBuried ? '#0d1018' : stone;
              ctx.fillRect(px0, py0, pw, ph);
              if (!isDeepBuried) {
                ctx.fillStyle = 'rgba(0,0,0,0.36)';
                ctx.fillRect(px0, py0 + Math.floor(ph * 0.5), pw, 1);
              }
            }

            // Crisp Dead Cells surface contrast & edge-bevel detail
            if (!isDeepBuried) {
              if (airUp) {
                // Broken weathered flagstone highlight (organic slab seams instead of ruler-straight line)
                ctx.fillStyle = 'rgba(235,244,255,0.20)';
                ctx.fillRect(px0 + (variant % 2), py0 + 1, Math.max(4, pw - 2), 1);
                ctx.fillStyle = OUTLINE_COL;
                ctx.fillRect(px0, py0 - 1, pw, 1);
                // Organic weathered stone rubble chips & biome moss/ash tufts breaking up flat floor silhouette
                if (upTile === 0 && !airL && !airR) {
                  if (hsh > 0.78) {
                    var rxOff = px0 + 2 + Math.floor(tileHash(tx + 7, ty) * Math.max(2, pw - 8));
                    ctx.fillStyle = OUTLINE_COL;
                    ctx.fillRect(rxOff - 1, py0 - 2, 5, 2);
                    ctx.fillStyle = pal.stoneHi || '#68748a';
                    ctx.fillRect(rxOff, py0 - 2, 3, 1);
                    ctx.fillStyle = pal.stoneMid || '#424a5e';
                    ctx.fillRect(rxOff, py0 - 1, 4, 1);
                  } else if (hsh < 0.22) {
                    var mxOff = px0 + 3 + Math.floor(tileHash(tx + 13, ty) * Math.max(2, pw - 7));
                    var tuftCol = (biome && biome.id === 'cinder_foundry') ? '#5e3c2e' : ((biome && biome.id === 'weeping_belfry') ? '#355c4e' : '#3a4c44');
                    ctx.fillStyle = tuftCol;
                    ctx.fillRect(mxOff, py0 - 2, 2, 2);
                    ctx.fillRect(mxOff + 2, py0 - 1, 2, 1);
                  }
                }
                // Corner quoins bevel cutouts
                if (airL) {
                  ctx.fillStyle = OUTLINE_COL;
                  ctx.fillRect(px0, py0, 2, 1);
                  ctx.fillStyle = 'rgba(255,255,255,0.28)';
                  ctx.fillRect(px0 + 1, py0 + 1, 2, 2);
                }
                if (airR) {
                  ctx.fillStyle = OUTLINE_COL;
                  ctx.fillRect(px0 + pw - 2, py0, 2, 1);
                }
                // Cycling 2-frame raindrop splash ticks on exposed airUp floors in rain biomes
                if (isRainBiome && upTile === 0) {
                  var rTick = Math.floor(t * 10 + tx * 3.7 + ty * 1.9);
                  if (rTick % 11 === 0) {
                    var rsx = px0 + Math.floor(tileHash(tx + rTick, ty) * Math.max(2, pw - 4)) + 1;
                    var rf = Math.floor(t * 20 + tx) % 2;
                    ctx.fillStyle = 'rgba(196,228,255,0.72)';
                    if (rf === 0) {
                      ctx.fillRect(rsx, py0 - 2, 1, 1);
                      ctx.fillRect(rsx - 1, py0 - 1, 3, 1);
                    } else {
                      ctx.fillRect(rsx - 1, py0 - 2, 1, 1);
                      ctx.fillRect(rsx + 1, py0 - 2, 1, 1);
                    }
                  }
                }
              }
              if (airL) {
                ctx.fillStyle = 'rgba(205,224,255,0.18)';
                ctx.fillRect(px0, py0, 1, ph);
              }
              if (airR) {
                ctx.fillStyle = 'rgba(0,0,0,0.48)';
                ctx.fillRect(px0 + pw - 1, py0, 1, ph);
              }
              if (airDown) {
                ctx.fillStyle = 'rgba(0,0,0,0.60)';
                ctx.fillRect(px0, py0 + ph - 2, pw, 2);
                if (tileSet && tileSet.chain && hsh > 0.89 && getTile(tx, ty + 1) === 0 && getTile(tx, ty + 2) === 0) {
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
            // Rain splash ticks on open platforms too
            if (isRainBiome && getTile(tx, ty - 1) === 0 && (Math.floor(t * 9 + tx * 5) % 13 === 0)) {
              var psx = px0 + ((tx * 7) % Math.max(3, pw - 3)) + 1;
              ctx.fillStyle = 'rgba(196,228,255,0.65)';
              ctx.fillRect(psx - 1, py0 - 2, 1, 1);
              ctx.fillRect(psx + 1, py0 - 2, 1, 1);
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
            // T_WATER = 4: 3-frame animated pixel water with shimmer
            if (tileSet && tileSet.water && tileSet.water[waterFrame]) {
              ctx.drawImage(tileSet.water[waterFrame], px0, py0, pw, ph);
            } else {
              ctx.fillStyle = hexToRgba(waterCol, 0.78);
              ctx.fillRect(px0, py0 + 3, pw, ph - 3);
              if (getTile(tx, ty - 1) !== 4) {
                ctx.fillStyle = '#cceeff';
                ctx.fillRect(px0, py0 + 3, pw, 1);
              }
            }
            // Extra dancing specular glint on water surface
            if (getTile(tx, ty - 1) !== 4) {
              var glintX = px0 + (Math.floor(t * 14 + tx * 7) % Math.max(2, pw - 2));
              ctx.fillStyle = 'rgba(240,252,255,0.75)';
              ctx.fillRect(glintX, py0 + 3, 2, 1);
            }
          } else if (id === 5) {
            // T_SPIKE = 5: Razor-sharp pixel iron spikes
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
          } else if (id === 6) {
            // T_BREAKABLE_WALL = 6: Cracked secret masonry with subtle gold fracture veins
            if (tileSet && tileSet.breakableWall) {
              ctx.drawImage(tileSet.breakableWall, px0, py0, pw, ph);
            } else {
              ctx.fillStyle = stone;
              ctx.fillRect(px0, py0, pw, ph);
              pixLine(ctx, px0 + 4, py0 + 2, px0 + pw - 5, py0 + ph - 3, '#d9a441', 1);
            }
            // Subtle breathing gold shimmer pixel so observant players spot secret walls
            var glintA = 0.28 + 0.35 * Math.abs(Math.sin(t * 2.8 + ty * 1.3));
            ctx.fillStyle = hexToRgba('#ffe68a', glintA);
            ctx.fillRect(px0 + Math.floor(pw * 0.45), py0 + Math.floor(ph * 0.35), 2, 1);
            ctx.fillRect(px0 + Math.floor(pw * 0.55), py0 + Math.floor(ph * 0.65), 1, 2);
          }
        }
      }
    }

    // Midground Swaying Tattered Biome Banners (strictly anchored to overhead ceiling/beams)
    if (world.banners && world.banners.length) {
      for (var bi = 0; bi < world.banners.length; bi++) {
        var bn = world.banners[bi];
        if (!bn || bn.x < camX - 80 || bn.x > camX + viewW + 80) continue;
        var bpx = this._wx(bn.x);
        var bpy = this._wy(bn.y);
        var blen = clamp(Math.round((bn.length || 72) * this._scale), 22, 54);
        var bCol = bn.color || accent || '#a62634';
        var bHi = '#ebd09a';
        var bShade = 'rgba(6,8,14,0.42)';
        // Iron banner crossbar
        ctx.fillStyle = OUTLINE_COL;
        ctx.fillRect(bpx - 8, bpy - 1, 16, 3);
        ctx.fillStyle = '#7c889e';
        ctx.fillRect(bpx - 7, bpy, 14, 1);
        // Swaying tattered pennant strips (strictly geometric heraldic trim)
        var swayBase = Math.sin(t * 2.1 + bi * 1.7) * 2.4;
        for (var by = 2; by < blen; by += 2) {
          var frac = by / blen;
          var sOff = Math.round(frac * frac * swayBase);
          var halfW = frac > 0.78 ? (by % 4 === 0 ? 3 : 5) : 6;
          ctx.fillStyle = OUTLINE_COL;
          ctx.fillRect(bpx - halfW - 1 + sOff, bpy + by, halfW * 2 + 2, 2);
          ctx.fillStyle = bCol;
          ctx.fillRect(bpx - halfW + sOff, bpy + by, halfW * 2, 2);
          ctx.fillStyle = bShade;
          ctx.fillRect(bpx + halfW - 2 + sOff, bpy + by, 2, 2);
          // Gold geometric diamond embroidery band near top
          if (by === 8 || by === 10) {
            ctx.fillStyle = bHi;
            ctx.fillRect(bpx - halfW + 1 + sOff, bpy + by, halfW * 2 - 2, 1);
          } else if (by >= 14 && by <= 20 && Math.abs(by - 17) <= 3) {
            var dw = 3 - Math.abs(by - 17);
            ctx.fillStyle = bHi;
            ctx.fillRect(bpx - dw + sOff, bpy + by, dw * 2 + 1, 1);
          }
        }
      }
    }

    // Grounded Iron Floor Braziers & Warm Ambient Hearth Pools (strictly grounded on real floor!)
    var torches = world.torches || world.braziers || world.lights;
    if (torches && torches.length) {
      var atlasB = REV.PixelAtlas;
      var bFrame = Math.floor(t * 7) % 2;
      var fbSpr = atlasB && typeof atlasB.getPropSprite === 'function' ? atlasB.getPropSprite('floor_brazier', bFrame) : null;
      for (var ti = 0; ti < torches.length; ti++) {
        var tr = torches[ti];
        if (tr.x < camX - 120 || tr.x > camX + viewW + 120) continue;
        var floorY = this._findFloorY(world, tr.x, tr.y);
        var lightY = tr.y - 8;
        if (floorY !== null && Math.abs(floorY - tr.y) < 160 && !this._isTileSolidAt(world, tr.x, floorY - 12)) {
          // Avoid overlapping any nearby station or sparring pillar with the tripod stand
          var blockedByStation = false;
          if (this._interactables && this._interactables.length) {
            for (var si2 = 0; si2 < this._interactables.length; si2++) {
              if (Math.abs(this._interactables[si2].x - tr.x) < 44 && Math.abs(this._interactables[si2].y - floorY) < 48) {
                blockedByStation = true;
                break;
              }
            }
          }
          if (!blockedByStation) {
            // Draw grounded tripod iron brazier sitting cleanly on the flagstones
            var bzx = this._wx(tr.x);
            var bzy = this._wy(floorY);
            this._drawContactShadow(ctx, bzx, bzy, 8);
            if (fbSpr) {
              var bw2 = Math.round(fbSpr.width * this._zoom);
              var bh2 = Math.round(fbSpr.height * this._zoom);
              ctx.drawImage(fbSpr, Math.round(bzx - bw2 * 0.5), Math.round(bzy - bh2), bw2, bh2);
            }
            // Rising 1px warm brazier spark
            var spY = bzy - 18 - ((Math.floor(t * 20 + ti * 7)) % 14);
            var spX = bzx + Math.round(Math.sin(t * 6 + ti) * 2);
            ctx.fillStyle = (Math.floor(t * 10 + ti) % 2 === 0) ? '#ffe48a' : '#ff7b24';
            ctx.fillRect(spX, spY, 1, 1);
            lightY = floorY - 24;
          }
        }
        var flk = Math.sin(t * 9 + ti * 3.1) * 5;
        lights.push({
          x: tr.x,
          y: lightY,
          r: (tr.radius || 96) + flk,
          color: tr.color || accent || '#ff8833',
          alpha: 0.16
        });
      }
    }
  };

  Renderer.prototype._isTileSolidAt = function (world, wx, wy) {
    if (!world || !world.tiles) return false;
    var ts = world.tileSize || 32;
    var c = Math.floor(wx / ts);
    var r = Math.floor(wy / ts);
    var rows = world.rows || world.tiles.length;
    var cols = world.cols || (world.tiles[0] ? world.tiles[0].length : 0);
    if (r < 0 || r >= rows || c < 0 || c >= cols) return true;
    var v = Array.isArray(world.tiles[0]) ? world.tiles[r][c] : world.tiles[r * cols + c];
    return v === 1 || v === 3 || v === 6;
  };

  /* --------------------------------------------------------------------------
   * 2b. Smashable Iron-Banded Doors (state.doors) & Breakable Props (state.breakables)
   * -------------------------------------------------------------------------- */
  Renderer.prototype._drawBreakables = function (ctx, breakables) {
    var atlas = REV.PixelAtlas;
    for (var i = 0; i < breakables.length; i++) {
      var bp = breakables[i];
      if (!bp || bp.broken) continue;
      var px = this._wx(bp.x + (bp.w || 24) * 0.5);
      var pyBot = this._wy(bp.y + (bp.h || 26));
      if (px < -32 || px > this._rw + 32) continue;
      this._drawContactShadow(ctx, px, pyBot, 9);
      var kind = bp.kind || 'crate';
      var spr = atlas && typeof atlas.getPropSprite === 'function' ? atlas.getPropSprite(kind, 0) : null;
      if (spr) {
        var sw = Math.round(spr.width * this._zoom);
        var sh = Math.round(spr.height * this._zoom);
        ctx.drawImage(spr, Math.round(px - sw * 0.5), Math.round(pyBot - sh), sw, sh);
      } else {
        ctx.fillStyle = OUTLINE_COL;
        ctx.fillRect(px - 8, pyBot - 16, 16, 16);
        ctx.fillStyle = '#5e3f2b';
        ctx.fillRect(px - 7, pyBot - 15, 14, 14);
      }
    }
  };

  Renderer.prototype._drawDoors = function (ctx, doors, lights) {
    var atlas = REV.PixelAtlas;
    var spr = atlas && typeof atlas.getTintedNanoSprite === 'function'
      ? atlas.getTintedNanoSprite('smash_door', this._biomeId, this._pal)
      : (atlas && typeof atlas.getNanoSprite === 'function' ? atlas.getNanoSprite('smash_door') : null);

    for (var i = 0; i < doors.length; i++) {
      var d = doors[i];
      if (!d) continue;
      var st = d.state || (d.intact === false ? 'smashed' : (d.open ? 'open' : 'closed'));
      if (st === 'smashed') continue;

      var dw = d.w || 16;
      var dh = d.h || 96;
      var px = this._wx(d.x + dw * 0.5);
      var pyTop = this._wy(d.y);
      var pyBot = this._wy(d.y + dh);
      var sh = Math.max(12, pyBot - pyTop);
      var shakeOff = (d.shakeTimer && d.shakeTimer > 0) ? Math.round(Math.sin(this.time * 60) * 2) : 0;

      if (st === 'open') {
        // Swung-open thin dark oak & iron edge flush on jamb
        ctx.fillStyle = OUTLINE_COL;
        ctx.fillRect(px - 3, pyTop, 6, sh);
        ctx.fillStyle = '#4a3528';
        ctx.fillRect(px - 2, pyTop + 1, 4, sh - 2);
        ctx.fillStyle = '#7c889c';
        ctx.fillRect(px - 2, pyTop + Math.round(sh * 0.25), 4, 2);
        ctx.fillRect(px - 2, pyTop + Math.round(sh * 0.72), 4, 2);
        continue;
      }

      // Closed barricaded door
      this._drawContactShadow(ctx, px, pyBot, Math.max(6, Math.round(dw * this._scale * 0.7)));
      if (spr) {
        var natW = spr.naturalWidth || spr.width || 36;
        var natH = spr.naturalHeight || spr.height || 56;
        var sw = Math.max(10, Math.round(natW * (sh / Math.max(1, natH))));
        ctx.drawImage(spr, Math.round(px - sw * 0.5) + shakeOff, pyTop, sw, sh);
      } else {
        var bw = Math.max(8, Math.round(dw * this._scale));
        ctx.fillStyle = OUTLINE_COL;
        ctx.fillRect(px - Math.round(bw * 0.5) - 1 + shakeOff, pyTop, bw + 2, sh);
        ctx.fillStyle = '#4f3829';
        ctx.fillRect(px - Math.round(bw * 0.5) + shakeOff, pyTop + 1, bw, sh - 2);
        ctx.fillStyle = '#70523c';
        ctx.fillRect(px - Math.round(bw * 0.5) + 1 + shakeOff, pyTop + 1, 2, sh - 2);
        // Iron bands & rivets
        ctx.fillStyle = '#5a6578';
        ctx.fillRect(px - Math.round(bw * 0.5) + shakeOff, pyTop + Math.round(sh * 0.22), bw, 3);
        ctx.fillRect(px - Math.round(bw * 0.5) + shakeOff, pyTop + Math.round(sh * 0.52), bw, 3);
        ctx.fillRect(px - Math.round(bw * 0.5) + shakeOff, pyTop + Math.round(sh * 0.80), bw, 3);
        ctx.fillStyle = '#aebcd1';
        ctx.fillRect(px - Math.round(bw * 0.5) + 1 + shakeOff, pyTop + Math.round(sh * 0.22), 2, 1);
        ctx.fillRect(px - Math.round(bw * 0.5) + 1 + shakeOff, pyTop + Math.round(sh * 0.52), 2, 1);
        ctx.fillRect(px - Math.round(bw * 0.5) + 1 + shakeOff, pyTop + Math.round(sh * 0.80), 2, 1);
      }
    }
  };

  /* --------------------------------------------------------------------------
   * 2c. Physical Bouncing Debris Chunks (state.debris)
   * -------------------------------------------------------------------------- */
  Renderer.prototype._drawDebris = function (ctx, debris) {
    ctx.save();
    for (var i = 0; i < debris.length; i++) {
      var db = debris[i];
      if (!db) continue;
      var life = db.life !== undefined ? db.life : 1;
      if (life <= 0) continue;
      var alpha = life < 0.5 ? clamp(life / 0.5, 0, 1) : 1;
      var px = this._wx(db.x);
      var py = this._wy(db.y);
      if (px < -16 || px > this._rw + 16 || py < -16 || py > this._rh + 16) continue;

      var w = Math.max(2, Math.round((db.w || 5) * this._scale));
      var h = Math.max(2, Math.round((db.h || 3) * this._scale));
      var col = db.color || (
        db.kind === 'timber' ? '#6b4a34' :
        db.kind === 'iron_band' ? '#6c798f' :
        db.kind === 'stone_chunk' ? '#586075' :
        db.kind === 'crystal' ? '#8ce8ff' : '#a8b8cc'
      );
      var hi = db.highlight || (
        db.kind === 'timber' ? '#9c7252' :
        db.kind === 'crystal' ? '#ffffff' : '#e6f0ff'
      );

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(px, py);
      if (db.rot) ctx.rotate(db.rot);
      var hw = Math.floor(w * 0.5);
      var hh = Math.floor(h * 0.5);
      // 1px dark outline + chunk body + specular pixel
      ctx.fillStyle = OUTLINE_COL;
      ctx.fillRect(-hw - 1, -hh - 1, w + 2, h + 2);
      ctx.fillStyle = col;
      ctx.fillRect(-hw, -hh, w, h);
      ctx.fillStyle = hi;
      ctx.fillRect(-hw, -hh, Math.max(1, Math.min(2, w)), 1);
      ctx.restore();
    }
    ctx.restore();
  };

  /* --------------------------------------------------------------------------
   * 2d. Forge Shard Stream Comet Orbs (sleek glowing cyan-gold wisps)
   * -------------------------------------------------------------------------- */
  Renderer.prototype._drawShardStreams = function (ctx, engineStreams, dt, lights) {
    var drawOrb = function (x, y, pxPrev, pyPrev, pxPrev2, pyPrev2) {
      var px = this._wx(x);
      var py = this._wy(y);
      if (pxPrev2 !== undefined && pxPrev !== undefined) {
        pixLine(ctx, this._wx(pxPrev), this._wy(pyPrev), this._wx(pxPrev2), this._wy(pyPrev2), 'rgba(72,216,255,0.28)', 1);
      }
      if (pxPrev !== undefined) {
        pixLine(ctx, px, py, this._wx(pxPrev), this._wy(pyPrev), 'rgba(116,240,255,0.68)', 2);
        pixLine(ctx, px, py, this._wx(pxPrev), this._wy(pyPrev), 'rgba(235,253,255,0.85)', 1);
      }
      // Crisp 3x3 diamond ember-shard wisp (zero bulky outline boxes)
      ctx.fillStyle = 'rgba(92,236,255,0.55)';
      ctx.fillRect(px - 2, py, 5, 1);
      ctx.fillRect(px, py - 2, 1, 5);
      ctx.fillStyle = '#8ef4ff';
      ctx.fillRect(px - 1, py - 1, 3, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(px, py, 1, 1);
      if (lights) lights.push({ x: x, y: y, r: 28, color: '#78e8ff', alpha: 0.16 });
    }.bind(this);

    if (engineStreams && engineStreams.length) {
      for (var i = 0; i < engineStreams.length; i++) {
        var o = engineStreams[i];
        if (!o) continue;
        var t = clamp(o.t !== undefined ? o.t : 0.5, 0, 1);
        var ox = o.x;
        var oy = o.y;
        var prevX, prevY, prevX2, prevY2;
        if (o.sx !== undefined && o.tx !== undefined) {
          var mt = 1 - t;
          var ctrlX = (o.sx + o.tx) * 0.5;
          var ctrlY = Math.min(o.sy, o.ty) + (o.arcY || -55);
          ox = mt * mt * o.sx + 2 * mt * t * ctrlX + t * t * o.tx;
          oy = mt * mt * o.sy + 2 * mt * t * ctrlY + t * t * o.ty;
          var pt = Math.max(0, t - 0.10);
          var mpt = 1 - pt;
          prevX = mpt * mpt * o.sx + 2 * mpt * pt * ctrlX + pt * pt * o.tx;
          prevY = mpt * mpt * o.sy + 2 * mpt * pt * ctrlY + pt * pt * o.ty;
          var pt2 = Math.max(0, t - 0.22);
          var mpt2 = 1 - pt2;
          prevX2 = mpt2 * mpt2 * o.sx + 2 * mpt2 * pt2 * ctrlX + pt2 * pt2 * o.tx;
          prevY2 = mpt2 * mpt2 * o.sy + 2 * mpt2 * pt2 * ctrlY + pt2 * pt2 * o.ty;
        }
        drawOrb(ox, oy, prevX, prevY, prevX2, prevY2);
      }
    }

    for (var j = this._localShardStreams.length - 1; j >= 0; j--) {
      var lo = this._localShardStreams[j];
      lo.t += dt / Math.max(0.08, lo.dur);
      if (lo.t < 0) continue;
      if (lo.t >= 1) {
        this._localShardStreams.splice(j, 1);
        continue;
      }
      var lt = lo.t;
      var lmt = 1 - lt;
      var lcx = (lo.sx + lo.tx) * 0.5;
      var lcy = Math.min(lo.sy, lo.ty) + lo.arcY;
      var lx = lmt * lmt * lo.sx + 2 * lmt * lt * lcx + lt * lt * lo.tx;
      var ly = lmt * lmt * lo.sy + 2 * lmt * lt * lcy + lt * lt * lo.ty;
      var lpt = Math.max(0, lt - 0.11);
      var lmpt = 1 - lpt;
      var lpt2 = Math.max(0, lt - 0.22);
      var lmpt2 = 1 - lpt2;
      drawOrb(lx, ly,
        lmpt * lmpt * lo.sx + 2 * lmpt * lpt * lcx + lpt * lpt * lo.tx,
        lmpt * lmpt * lo.sy + 2 * lmpt * lpt * lcy + lpt * lpt * lo.ty,
        lmpt2 * lmpt2 * lo.sx + 2 * lmpt2 * lpt2 * lcx + lpt2 * lpt2 * lo.tx,
        lmpt2 * lmpt2 * lo.sy + 2 * lmpt2 * lpt2 * lcy + lpt2 * lpt2 * lo.ty);
    }
  };

  Renderer.prototype._drawWaterEffects = function (ctx, dt) {
    // Expanding horizontal 2px pixel water surface ripples
    for (var i = this._waterRipples.length - 1; i >= 0; i--) {
      var rp = this._waterRipples[i];
      rp.life -= dt;
      if (rp.life <= 0) {
        this._waterRipples.splice(i, 1);
        continue;
      }
      var prog = 1 - rp.life / rp.maxLife;
      var r = Math.round(lerp(rp.r, rp.maxR, prog) * this._scale);
      var px = this._wx(rp.x);
      var py = this._wy(rp.y);
      ctx.fillStyle = hexToRgba('#dff6ff', (1 - prog) * 0.85);
      ctx.fillRect(px - r, py, r * 2, 1);
      ctx.fillRect(px - r - 1, py - 1, 2, 1);
      ctx.fillRect(px + r - 1, py - 1, 2, 1);
    }
    // Parabolic splash droplets
    for (var j = this._waterDrops.length - 1; j >= 0; j--) {
      var dr = this._waterDrops[j];
      dr.life -= dt;
      if (dr.life <= 0) {
        this._waterDrops.splice(j, 1);
        continue;
      }
      dr.vy += 420 * dt;
      dr.x += dr.vx * dt;
      dr.y += dr.vy * dt;
      ctx.fillStyle = dr.life > 0.2 ? '#e6faff' : '#7ec8e8';
      ctx.fillRect(this._wx(dr.x), this._wy(dr.y), 2, 2);
    }
  };

  /* --------------------------------------------------------------------------
   * 3. Interactables (PixelAtlas Props + Pixel Prompt Labels)
   * -------------------------------------------------------------------------- */
  Renderer.prototype._drawInteractable = function (ctx, it, pal, lights, isActivePrompt) {
    if (!it) return;
    var px = this._wx(it.x);
    var py = this._wy(it.y);
    var t = this.time;
    var kind = (it.kind || it.type || 'oath_shrine').toLowerCase();
    var frame = Math.floor(t * 4 + it.x * 0.02) % 2;
    var bob = Math.round(Math.sin(t * 3 + it.x * 0.05) * 2);
    var atlas = REV.PixelAtlas;

    var propKey = 'oath_shrine';
    var lightCol = '#78d4ff';
    var lightR = 85;
    var lightYOff = -28;
    var targetH = 38;

    if (kind === 'virtue_pick' || kind === 'virtue' || kind === 'virtue_pedestal' || kind === 'scroll') {
      propKey = 'virtue_pedestal';
      lightCol = it.virtue === 'temper' ? '#e84545' : it.virtue === 'acuity' ? '#a65cff' : it.virtue === 'bastion' ? '#3ccf7e' : '#f2c14e';
      lightR = 96;
      lightYOff = -44;
      targetH = 38;
      // Organic rising swirling motes & soft aura halo (no stiff vertical rectangle bars)
      if (!it.used) {
        pixFilledCircle(ctx, px, py - 34, 14, hexToRgba(lightCol, 0.14 + 0.05 * Math.sin(t * 3.8)));
        for (var vm = 0; vm < 5; vm++) {
          var vPhase = (t * 0.85 + vm * 0.21) % 1;
          var vmy = Math.round(py - 12 - vPhase * 42);
          var vmx = Math.round(px + Math.sin(vPhase * Math.PI * 2.5 + vm * 1.4 + t * 2.4) * (5 + vPhase * 4));
          ctx.fillStyle = vm % 2 === 0 ? hexToRgba(lightCol, (1 - vPhase) * 0.85) : hexToRgba('#fff7d6', (1 - vPhase) * 0.78);
          ctx.fillRect(vmx, vmy, 2, 2);
        }
      }
    } else if (kind === 'cursed_vault' || kind === 'cursed_chest' || kind === 'chest') {
      propKey = 'cursed_chest';
      lightCol = '#b86bff';
      lightR = 88;
      lightYOff = -20;
      targetH = 32;
    } else if (kind === 'oath_stone' || kind === 'oath_shrine' || kind === 'shrine' || kind === 'weapon_rack' || kind === 'relic_pickup' || kind === 'relic') {
      propKey = 'oath_shrine';
      lightCol = it.color || (kind === 'oath_stone' ? '#b084ff' : '#78d4ff');
      lightR = 90;
      lightYOff = -36;
      targetH = 40;
    } else if (kind === 'seal_select' || kind === 'seal_pedestal') {
      propKey = 'oath_shrine';
      lightCol = '#f2c14e';
      lightR = 96;
      lightYOff = -34;
      targetH = 42;
    } else if (kind === 'lore_tablet' || kind === 'tablet' || kind === 'lore') {
      propKey = 'lore_tablet';
      lightCol = '#6ac4ff';
      lightR = 68;
      lightYOff = -24;
      targetH = 36;
    } else if (kind === 'reforge_anvil' || kind === 'anvil') {
      propKey = 'reforge_anvil';
      lightCol = '#ff8828';
      lightR = 85;
      lightYOff = -22;
      targetH = 34;
    } else if (kind === 'grand_forge' || kind === 'forge' || kind === 'sword_forge' || kind === 'cosmetic_forge') {
      propKey = 'grand_forge';
      lightCol = '#ff7a28';
      lightR = (it.pulseTimer && it.pulseTimer > 0) ? 185 : 148;
      lightYOff = -30;
      targetH = 46;
    } else if (kind === 'healing_fountain') {
      propKey = 'healing_fountain';
      var isDry = !!it.dry || it.charges === 0 || it.chargesToGrant === 0;
      lightCol = (isDry || it.used) ? '#465466' : '#3ee6c8';
      lightR = (isDry || it.used) ? 35 : 112;
      lightYOff = -28;
      targetH = 44;
    } else if (kind === 'reward_door') {
      propKey = 'reward_door';
      var unlocked = !!(it.unlocked || it.open);
      lightCol = unlocked ? '#56e89a' : '#d9414e';
      lightR = unlocked ? 118 : 62;
      lightYOff = -36;
      targetH = 54;
    } else if (kind === 'biome_door' || kind === 'biome_exit' || kind === 'exit_gate' || kind === 'gate' || kind === 'door' || kind === 'portal') {
      propKey = 'biome_exit';
      var bAcc = (it.biomePalette && it.biomePalette.accent) || pal.accent || '#6cc4ff';
      lightCol = it.locked ? '#d9414e' : bAcc;
      lightR = it.locked ? 48 : 130;
      lightYOff = -38;
      targetH = 56;
    } else if (kind === 'monument' || kind === 'gravestone') {
      propKey = 'monument';
      lightCol = '#e6c88a';
      lightR = 95;
      lightYOff = -36;
      targetH = 48;
    } else if (kind === 'sparring_pillar') {
      propKey = 'sparring_pillar';
      lightCol = '#f2c14e';
      lightR = 52;
      lightYOff = -28;
      targetH = 42;
    }

    // Grounded contact shadow beneath every station
    this._drawContactShadow(ctx, px, py, propKey === 'biome_exit' || propKey === 'reward_door' ? 22 : 16);

    var sprH = targetH;

    // Special procedural animated station: Iron Sparring Pillar (swaying dark-forged iron + oak post)
    if (kind === 'sparring_pillar') {
      // If a live sparring_pillar dummy enemy already occupies this spot, let _drawEnemy render it once cleanly
      if (this._enemies && this._enemies.length) {
        for (var spI = 0; spI < this._enemies.length; spI++) {
          var spE = this._enemies[spI];
          if (spE && !spE.dead && (spE.id === 'sparring_pillar' || spE.type === 'sparring_pillar') && Math.abs((spE.x + (spE.w || 28) * 0.5) - it.x) < 40) {
            return;
          }
        }
      }
      var tiltAmt = (it.hitTilt || it.shakeTimer || 0);
      var swayAng = tiltAmt > 0 ? Math.sin(t * 34) * clamp(tiltAmt * 0.65, -0.35, 0.35) : Math.sin(t * 1.8) * 0.015;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(swayAng);
      // Weathered oak base + dark-forged iron post + riveted iron striker plates
      ctx.fillStyle = OUTLINE_COL;
      ctx.fillRect(-10, -5, 20, 5);
      ctx.fillRect(-3, -38, 6, 34);
      ctx.fillRect(-12, -30, 24, 8);
      ctx.fillStyle = '#5a4232';
      ctx.fillRect(-9, -4, 18, 3);
      ctx.fillStyle = '#3a4354';
      ctx.fillRect(-2, -37, 4, 33);
      ctx.fillStyle = '#58657d';
      ctx.fillRect(-2, -37, 1, 33);
      ctx.fillStyle = tiltAmt > 0 ? '#9eabbf' : '#3a4354';
      ctx.fillRect(-11, -29, 22, 6);
      ctx.fillStyle = '#58657d';
      ctx.fillRect(-10, -28, 20, 1);
      ctx.fillStyle = '#8a99b5';
      ctx.fillRect(-8, -26, 2, 2);
      ctx.fillRect(6, -26, 2, 2);
      ctx.restore();
      sprH = 40;
    } else {
      var nanoSpr = atlas && typeof atlas.getTintedNanoSprite === 'function'
        ? atlas.getTintedNanoSprite(propKey, this._biomeId, pal)
        : (atlas && typeof atlas.getNanoSprite === 'function' ? atlas.getNanoSprite(propKey) : null);
      var spr = nanoSpr || (atlas && typeof atlas.getPropSprite === 'function' ? atlas.getPropSprite(propKey, frame) : null);

      if (spr) {
        var sc = nanoSpr ? (targetH / Math.max(1, spr.naturalHeight || spr.height)) : 1;
        var sw = Math.round((spr.naturalWidth || spr.width) * sc * this._zoom);
        var sh = Math.round((spr.naturalHeight || spr.height) * sc * this._zoom);
        sprH = sh;
        ctx.drawImage(spr, Math.round(px - sw * 0.5), Math.round(py - sh), sw, sh);
      } else {
        // Crisp geometric pixel fallbacks
        ctx.fillStyle = OUTLINE_COL;
        ctx.fillRect(px - 11, py - 27, 22, 27);
        ctx.fillStyle = '#363d4f';
        ctx.fillRect(px - 10, py - 26, 20, 26);
        ctx.fillStyle = lightCol;
        ctx.fillRect(px - 3, py - 20 + bob, 6, 6);
      }
    }

    // Station-specific live animated pixel overlays
    if (propKey === 'virtue_pedestal' && !it.used) {
      var dy = py - sprH - 9 + bob;
      // Glowing rolled Power Scroll silhouette + orbiting crescent
      pixArc(ctx, px, dy, 7, t * 2.6, t * 2.6 + Math.PI * 0.85, hexToRgba(lightCol, 0.78), 1, false);
      ctx.fillStyle = OUTLINE_COL;
      ctx.fillRect(px - 4, dy - 3, 8, 6);
      ctx.fillRect(px - 5, dy - 2, 10, 4);
      ctx.fillStyle = '#f2deb4';
      ctx.fillRect(px - 3, dy - 2, 6, 4);
      ctx.fillStyle = lightCol;
      ctx.fillRect(px - 1, dy - 2, 2, 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(px - 3, dy - 2, 2, 1);
    } else if (kind === 'relic_pickup' && it.offer && it.offer.item && !it.used) {
      // Hovering Virtue-tinted weapon/relic pixel icon above pedestal!
      var oItem = it.offer.item;
      var oSlot = it.offer.slot || 'primary';
      var ov = Array.isArray(oItem.virtues) && oItem.virtues[0] ? oItem.virtues[0] : 'temper';
      var vCol = ov === 'temper' ? '#ff4a58' : (ov === 'acuity' ? '#b86bff' : '#3ee69a');
      var oy = py - sprH - 10 + bob;
      // Soft circular aura halo behind floating relic (no vertical rectangle)
      pixFilledCircle(ctx, px, oy, 11, hexToRgba(vCol, 0.18 + 0.08 * Math.sin(t * 4.5 + it.x)));
      // Crisp floating item silhouette (sword / shield / bow / skill prism)
      if (oSlot === 'primary') {
        pixLine(ctx, px - 5, oy + 5, px + 5, oy - 5, OUTLINE_COL, 4);
        pixLine(ctx, px - 4, oy + 4, px + 4, oy - 4, '#e6f0ff', 2);
        pixLine(ctx, px - 5, oy + 1, px - 1, oy + 5, vCol, 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(px + 3, oy - 4, 2, 2);
      } else if (oSlot === 'secondary') {
        var sid = String(oItem.id || '').toLowerCase();
        if (sid.indexOf('shield') !== -1 || sid.indexOf('buckler') !== -1) {
          ctx.fillStyle = OUTLINE_COL;
          ctx.fillRect(px - 5, oy - 6, 10, 12);
          ctx.fillStyle = vCol;
          ctx.fillRect(px - 4, oy - 5, 8, 10);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(px - 2, oy - 4, 2, 7);
        } else {
          pixArc(ctx, px - 2, oy, 6, -Math.PI * 0.45, Math.PI * 0.45, vCol, 2, false);
          pixLine(ctx, px - 3, oy, px + 6, oy, '#ffffff', 1);
        }
      } else {
        // Curved glowing skill relic orb + crescent rim (no square box)
        pixFilledCircle(ctx, px, oy, 5, OUTLINE_COL);
        pixFilledCircle(ctx, px, oy, 4, vCol);
        pixArc(ctx, px, oy, 6, -Math.PI * 0.75, -Math.PI * 0.15, '#ffffff', 1, false);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(px - 1, oy - 2, 2, 2);
      }
      lightCol = vCol;
    } else if (kind === 'healing_fountain') {
      var dryBasin = !!it.dry || it.charges === 0 || it.chargesToGrant === 0;
      if (!dryBasin && !it.used) {
        // Shimmering animated turquoise water cascade + rising droplets
        for (var wf = 0; wf < 4; wf++) {
          var fy = py - Math.round(sprH * 0.58) + ((Math.floor(t * 28 + wf * 5)) % Math.max(6, Math.round(sprH * 0.36)));
          ctx.fillStyle = wf % 2 === 0 ? '#5cecff' : '#d8ffff';
          ctx.fillRect(px - 2 + (wf % 2) * 3, fy, 2, 3);
        }
        // Basin surface shimmer
        ctx.fillStyle = '#78f5e0';
        ctx.fillRect(px - 11, py - Math.round(sprH * 0.28), 22, 2);
        var bGlint = px - 9 + (Math.floor(t * 16) % 16);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(bGlint, py - Math.round(sprH * 0.28), 3, 1);
      } else if (dryBasin) {
        // Cracked dry basin fissure lines (4S/5S)
        pixLine(ctx, px - 6, py - Math.round(sprH * 0.35), px + 2, py - Math.round(sprH * 0.12), OUTLINE_COL, 1);
        pixLine(ctx, px + 5, py - Math.round(sprH * 0.32), px + 1, py - Math.round(sprH * 0.10), OUTLINE_COL, 1);
      }
    } else if (kind === 'reward_door') {
      var rUnlocked = !!(it.unlocked || it.open);
      var rCol = rUnlocked ? '#56e89a' : '#e84545';
      // Glow frame / barred crimson seal
      if (rUnlocked) {
        ctx.fillStyle = hexToRgba('#56e89a', 0.22 + 0.1 * Math.sin(t * 5));
        ctx.fillRect(px - 10, py - sprH + 8, 20, sprH - 10);
      } else {
        // Crossed crimson-iron bars across locked reward door
        pixLine(ctx, px - 10, py - sprH + 12, px + 10, py - 8, '#d9414e', 2);
        pixLine(ctx, px + 10, py - sprH + 12, px - 10, py - 8, '#d9414e', 2);
      }
      // Diegetic icon/number badge above reward door (e.g. '15', '30', '2:30')
      var badgeTxt = String(it.reqText || it.badge || (it.rewardKind === 'timed' ? '2:30' : '15')).toUpperCase();
      var bm = measurePixelTextSafe(badgeTxt, 1);
      var bw = bm.width + 8;
      var by = py - sprH - 12;
      ctx.fillStyle = 'rgba(9,11,18,0.88)';
      ctx.fillRect(Math.round(px - bw * 0.5), by - 2, bw, 11);
      ctx.fillStyle = rCol;
      ctx.fillRect(Math.round(px - bw * 0.5), by - 2, bw, 1);
      ctx.fillRect(Math.round(px - bw * 0.5), by + 8, bw, 1);
      drawPixelTextSafe(ctx, badgeTxt, px, by, rUnlocked ? '#c8ffe0' : '#ffb8be', OUTLINE_COL, 1, 'center');
    } else if (kind === 'biome_door' || kind === 'biome_exit') {
      // Biome-colored portal shimmer inside archway
      var pCol = it.locked ? '#d9414e' : ((it.biomePalette && it.biomePalette.accent) || pal.accent || '#6cc4ff');
      if (!it.locked) {
        var shimA = 0.22 + 0.12 * Math.sin(t * 4.5 + it.x);
        ctx.fillStyle = hexToRgba(pCol, shimA);
        ctx.fillRect(px - 10, py - sprH + 10, 20, sprH - 12);
        // Rising portal motes
        for (var pm = 0; pm < 3; pm++) {
          var pmy = py - 8 - ((Math.floor(t * 18 + pm * 14)) % Math.max(8, sprH - 16));
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(px - 5 + pm * 5, pmy, 1, 2);
        }
      } else {
        pixLine(ctx, px - 9, py - sprH + 14, px + 9, py - 10, '#d9414e', 2);
        pixLine(ctx, px + 9, py - sprH + 14, px - 9, py - 10, '#d9414e', 2);
      }
      // Crisp 1-word biome crest above physical biome_door
      var rawLbl = String(it.shortName || it.crest || it.label || '').trim();
      if (rawLbl && kind === 'biome_door') {
        var crest = rawLbl.replace(/^THE\s+/i, '').split(/\s+/)[0].toUpperCase();
        drawPixelTextSafe(ctx, crest, px, py - sprH - 11, it.locked ? '#ff8a94' : '#fff2cc', OUTLINE_COL, 1, 'center');
      }
    } else if (kind === 'grand_forge' && it.pulseTimer && it.pulseTimer > 0) {
      // Warm internal forge hearth flare + rising incandescent sparks (zero flat yellow outline ring!)
      var pf = clamp(it.pulseTimer / 0.25, 0, 1);
      ctx.fillStyle = hexToRgba('#ffaa38', pf * 0.45);
      ctx.fillRect(px - 7, py - Math.round(sprH * 0.44), 14, 11);
      ctx.fillStyle = hexToRgba('#fff5c2', pf * 0.78);
      ctx.fillRect(px - 3, py - Math.round(sprH * 0.36), 6, 6);
      for (var fs = 0; fs < 4; fs++) {
        var fsx = px + Math.round(Math.sin(t * 18 + fs * 2.1) * 7);
        var fsy = py - Math.round(sprH * 0.45) - Math.round((1 - pf) * 18 + fs * 3);
        ctx.fillStyle = fs % 2 === 0 ? '#78f0ff' : '#ffe27a';
        ctx.fillRect(fsx, fsy, 1, 2);
      }
    }

    if (!it.used || propKey === 'monument' || propKey === 'grand_forge' || propKey === 'reforge_anvil' || propKey === 'biome_exit' || propKey === 'reward_door') {
      lights.push({ x: it.x, y: it.y + lightYOff, r: lightR, color: lightCol, alpha: it.locked ? 0.12 : 0.28 });
    }

    // Diegetic World Prompt: sleek bobbing golden diamond chevron + tiny cost tag ONLY above activePrompt
    // Suppressed completely on relic_pickup (floating UI compare card handles it!)
    var showPrompt = (isActivePrompt || it.inRange || it.highlighted || it.showPrompt) && kind !== 'relic_pickup' && kind !== 'sparring_pillar';
    if (showPrompt) {
      var chevY = Math.round(py - sprH - 12 + bob);
      if (kind === 'reward_door' || kind === 'biome_door') chevY -= 10;
      // Sleek curved golden pointer arc + ember dot (no uniform diamond)
      pixArc(ctx, px, chevY - 2, 5, Math.PI * 0.2, Math.PI * 0.8, OUTLINE_COL, 3, false);
      pixArc(ctx, px, chevY - 2, 5, Math.PI * 0.2, Math.PI * 0.8, '#f2c14e', 1, false);
      ctx.fillStyle = OUTLINE_COL;
      ctx.fillRect(px - 1, chevY + 2, 3, 3);
      ctx.fillStyle = '#fff9d6';
      ctx.fillRect(px, chevY + 3, 1, 1);

      // Tiny cost/tag ONLY if item has a gold/shard cost
      if (it.cost && it.cost > 0) {
        drawPixelTextSafe(ctx, String(it.cost) + 'G', px, chevY - 12, '#ffe066', OUTLINE_COL, 1, 'center');
      }
    }
  };

  /* --------------------------------------------------------------------------
   * 4. Deployables & Pickups (Fixed kind || type Mapping)
   * -------------------------------------------------------------------------- */
  Renderer.prototype._drawDeployable = function (ctx, d, lights) {
    if (!d) return;
    var px = this._wx(d.x);
    var py = this._wy(d.y);
    var t = this.time;
    var kind = (d.kind || d.type || d.id || 'brazier').toLowerCase();
    var frame = Math.floor(t * 7) % 2;
    var atlas = REV.PixelAtlas;

    if (kind.indexOf('brazier') !== -1) {
      this._drawContactShadow(ctx, px, py, 8);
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
      this._drawContactShadow(ctx, px, py, 7);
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
      // Central geometric ward sigil
      ctx.fillStyle = OUTLINE_COL;
      ctx.fillRect(px - 3, py - 14, 6, 14);
      ctx.fillStyle = '#48e09a';
      ctx.fillRect(px - 2, py - 13, 4, 12);
      ctx.fillStyle = '#e0fff0';
      ctx.fillRect(px - 1, py - 12, 2, 4);
      lights.push({ x: d.x, y: d.y - 16, r: (d.radius || 46) * 1.4, color: '#3ee090', alpha: 0.24 });
    } else if (kind.indexOf('pitch') !== -1) {
      var pr = Math.round((d.radius || 32) * this._scale);
      ctx.fillStyle = OUTLINE_COL;
      ctx.fillRect(px - pr - 1, py - 4, pr * 2 + 2, 5);
      ctx.fillStyle = '#181324';
      ctx.fillRect(px - pr, py - 3, pr * 2, 4);
      ctx.fillStyle = '#5c4d7a';
      ctx.fillRect(px - pr + 2, py - 3, Math.max(2, pr * 2 - 4), 1);
      // Bubbling tar pixel
      var bx = px - pr + 4 + (Math.floor(t * 10 + d.x) % Math.max(4, pr * 2 - 8));
      ctx.fillStyle = '#8b76b8';
      ctx.fillRect(bx, py - 4, 2, 1);
    } else if (kind.indexOf('caltrop') !== -1) {
      ctx.fillStyle = OUTLINE_COL;
      for (var co = -12; co <= 12; co += 6) {
        ctx.fillRect(px + co - 2, py - 3, 5, 3);
      }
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
    var kind = (p.kind || p.type || 'shard').toLowerCase();
    var frame = Math.floor(this.time * 6) % 2;
    var atlas = REV.PixelAtlas;

    var propKey = 'shard';
    var lCol = '#5cecff';
    if (kind === 'gold' || kind === 'mark' || kind === 'coin') {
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
    // Crisp specular glint pixel on coins & shards
    if (frame === 0) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(px - 1, py - 2, 1, 1);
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

  Renderer.prototype._drawTelegraphGlint = function (ctx, px, py, parryGlint) {
    var s = Math.round((parryGlint ? 7 : 5) + Math.sin(this.time * 36) * 2);
    // Crisp 4-point golden pixel star glint
    ctx.fillStyle = parryGlint ? '#fff4a8' : '#ffe26a';
    ctx.fillRect(px - s, py, s * 2 + 1, 1);
    ctx.fillRect(px, py - s, 1, s * 2 + 1);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(px - 1, py - 1, 3, 3);
    // Bright gold pixel `!` bitmap glyph (scale 2 on parryGlint for unmistakable parry window!)
    drawPixelTextSafe(ctx, '!', px, py - s - (parryGlint ? 14 : 9), parryGlint ? '#ffffff' : '#ffe26a', OUTLINE_COL, parryGlint ? 2 : 1, 'center');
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
      ctx.fillStyle = '#2a2415';
      ctx.fillRect(bx, by + 5, bw, 1);
      ctx.fillStyle = '#f2c14e';
      ctx.fillRect(bx, by + 5, sw, 1);
    }
  };

  /* --------------------------------------------------------------------------
   * 6. Enemies — All 8 Non-Living Archetypes via PixelAtlas
   * -------------------------------------------------------------------------- */
  Renderer.prototype._drawEnemy = function (ctx, e, lights, dt) {
    var stepDt = dt || 0.016;
    var w = e.w || e.size || 28;
    var h = e.h || e.size || 36;
    var cx = e.w === undefined && e.h === undefined ? e.x : e.x + w * 0.5;
    var cy = e.w === undefined && e.h === undefined ? e.y : e.y + h * 0.5;
    var rx = (e.recoilX || 0) * this._scale;
    var ry = (e.recoilY || 0) * this._scale;
    var px = this._wx(cx) + Math.round(rx);
    var py = this._wy(cy) + Math.round(ry);
    var dir = e.facing === -1 || e.dir === -1 ? -1 : 1;
    var kind = (e.type || e.id || 'errant_halberd').toLowerCase();
    var t = this.time;
    var flash = (e.hitFlash > 0 || e.hurtFlash > 0);
    var telegraph = e.telegraph > 0 || e.state === 'telegraph' || e.state === 'windup';
    var attacking = e.state === 'attack' || e.state === 'lunge' || e.state === 'charge';
    var staggered = e.staggerTimer > 0;
    var tp = clamp(e.telegraphProgress !== undefined ? e.telegraphProgress : (telegraph ? 0.55 : 0), 0, 1);
    var frame = Math.floor(t * (telegraph ? 10 : 5) + cx * 0.03) % 2;
    var atlas = REV.PixelAtlas;

    var rigKey = e.uid || (kind + '_' + Math.round(e.x));
    var rig = this._entityRigs[rigKey];
    if (!rig) {
      rig = { wheelRot: 0 };
      this._entityRigs[rigKey] = rig;
    }

    // Monolith Obelisk undulating violet energy tether to linked ally (organic wave, no ruler laser)
    if (kind === 'monolith_obelisk' && e.shieldLinkUid && this._enemies && this._enemies.length) {
      for (var li = 0; li < this._enemies.length; li++) {
        var ally = this._enemies[li];
        if (ally && !ally.dead && ally.hp > 0 && ally.uid === e.shieldLinkUid) {
          var ax = this._wx(ally.x + (ally.w || 28) * 0.5);
          var ay = this._wy(ally.y + (ally.h || 36) * 0.5);
          var tdx = ax - px;
          var tdy = ay - (py - 4);
          var tdist = Math.max(1, Math.hypot(tdx, tdy));
          var nx = -tdy / tdist;
          var ny = tdx / tdist;
          var steps = Math.max(6, Math.min(18, Math.floor(tdist / 8)));
          for (var ts = 1; ts < steps; ts++) {
            var frac = ts / steps;
            var wave = Math.sin(frac * Math.PI * 3.5 - t * 9.5) * 4.2 * Math.sin(frac * Math.PI);
            var bx = Math.round(px + tdx * frac + nx * wave);
            var by = Math.round((py - 4) + tdy * frac + ny * wave);
            ctx.fillStyle = 'rgba(138, 108, 255, 0.58)';
            ctx.fillRect(bx - 1, by - 1, 3, 3);
            if (ts % 2 === 0) {
              ctx.fillStyle = '#e5d4ff';
              ctx.fillRect(bx, by, 1, 1);
            }
          }
          break;
        }
      }
    }

    // Shielded-by-Obelisk protective violet ring on buffed allies
    if (e.shieldedByObelisk && e.shieldedByObelisk > 0) {
      pixCircleRing(ctx, px, py, Math.round(Math.max(w, h) * this._scale * 0.56), '#b88aff', 1);
    }

    // Elite Guardian golden aura ring
    if (e.isElite) {
      var elR = Math.round(Math.max(w, h) * this._scale * 0.58 + Math.sin(t * 6) * 1.5);
      pixCircleRing(ctx, px, py, elR, 'rgba(245, 197, 66, 0.72)', 1);
      if (lights) lights.push({ x: e.x + w * 0.5, y: e.y + h * 0.5, r: 78, color: '#f5c542', alpha: 0.24 });
    }

    // Pendulum turret live tracked aim laser sightline
    if (kind === 'pendulum_turret' && telegraph) {
      var aim = e.aimAngle !== undefined ? e.aimAngle : (dir > 0 ? 0.12 : Math.PI - 0.12);
      var lx = px + Math.round(Math.cos(aim) * 145);
      var ly = py + Math.round(Math.sin(aim) * 145);
      var locked = tp >= 0.78;
      pixLine(ctx, px, py, lx, ly, locked ? '#fffae0' : 'rgba(255, 84, 72, 0.78)', locked ? 2 : 1);
    }

    // Grounded contact shadow beneath grounded enemies
    if (kind !== 'chained_censer' && kind !== 'monolith_obelisk' && kind !== 'pendulum_turret') {
      var footY = this._wy(e.y + h);
      this._drawContactShadow(ctx, px, footY, Math.max(8, Math.round(w * this._scale * 0.48)));
    }

    var nanoSpr = atlas && typeof atlas.getTintedNanoSprite === 'function'
      ? atlas.getTintedNanoSprite(kind, this._biomeId, this._pal)
      : (atlas && typeof atlas.getNanoSprite === 'function' ? atlas.getNanoSprite(kind) : null);
    var spr = nanoSpr || (atlas && typeof atlas.getEnemySprite === 'function' ? atlas.getEnemySprite(kind, frame) : null);
    var sprH = Math.round(h * this._scale);
    var targetH = nanoSpr ? (e.isElite ? 40 : 34) : (spr ? spr.height : 32);
    var sc = (nanoSpr && spr) ? (targetH / Math.max(1, spr.naturalHeight || spr.height)) : 1;
    var sw = spr ? Math.round((spr.naturalWidth || spr.width) * sc * this._zoom) : 16;
    var sh = spr ? Math.round((spr.naturalHeight || spr.height) * sc * this._zoom) : 24;
    sprH = sh;

    // Chained censer dynamic ceiling catenary chain from top eyelet (zero duplicate center bar!)
    if (kind === 'chained_censer') {
      var eyeX = px + Math.round(Math.sin(t * 3.2 + cx * 0.04) * 3);
      var eyeY = py - Math.round(sh * 0.44);
      var ceilY = Math.max(0, eyeY - 42);
      pixLine(ctx, eyeX, eyeY, px, ceilY, '#232833', 3);
      pixLine(ctx, eyeX, eyeY, px, ceilY, '#7b88a0', 1);
    }

    // Elite Construct aura ring
    if (e.isElite) {
      pixCircleRing(ctx, px, py, Math.round(sprH * 0.58 + Math.sin(t * 7) * 2), '#ff4058', 1);
      pixCircleRing(ctx, px, py, Math.round(sprH * 0.48), '#ffd05c', 1);
    }

    // Lunge afterimage trail (thrusting_lance / twin_sabers / siege_wheel)
    if (e.lungeTrail && e.lungeTrail.length && spr) {
      for (var ti = 0; ti < e.lungeTrail.length; ti++) {
        var tr = e.lungeTrail[ti];
        ctx.save();
        ctx.globalAlpha = clamp((tr.alpha || 0.35) * 0.45, 0.05, 0.4);
        ctx.translate(this._wx(tr.x + w * 0.5), this._wy(tr.y + h * 0.5));
        if (dir < 0 && kind !== 'siege_wheel' && kind !== 'monolith_obelisk' && kind !== 'pendulum_turret') ctx.scale(-1, 1);
        ctx.drawImage(spr, -Math.round(sw * 0.5), -Math.round(sh * 0.5), sw, sh);
        ctx.restore();
      }
    }

    // Per-enemy animation rig transforms
    var offX = 0;
    var offY = 0;
    var rot = 0;
    var sx = e.squashX || 1;
    var sy = e.squashY || 1;

    if (staggered) {
      offX += Math.round(Math.sin(t * 36) * 2);
      rot += Math.sin(t * 28) * 0.16;
    } else if (kind === 'errant_halberd') {
      offY = Math.round(Math.sin(t * 4.5 + cx * 0.05) * 2);
      rot = telegraph ? (-0.55 * tp * dir) : (attacking ? 0.65 * dir : 0.08 * dir);
      if (telegraph) offX -= Math.round(5 * tp * dir);
      if (attacking) { sx *= 1.18; sy *= 0.86; }
    } else if (kind === 'twin_sabers') {
      if (telegraph) {
        sx *= lerp(1, 0.80, tp);
        sy *= lerp(1, 1.16, tp);
        offX -= Math.round(4 * tp * dir);
      } else if (attacking) {
        rot = Math.sin(t * 32) * 0.45 * dir;
        sx *= 1.20; sy *= 0.84;
      }
    } else if (kind === 'thrusting_lance') {
      if (telegraph) {
        offX -= Math.round(8 * tp * dir);
        sx *= lerp(1, 0.86, tp);
        sy *= lerp(1, 1.14, tp);
        // Horizontal white-gold aim streak ahead of lance tip
        pixLine(ctx, px + dir * 10, py, px + dir * (28 + Math.round(tp * 22)), py, '#ffe89a', 1);
      } else if (attacking) {
        sx *= 1.26; sy *= 0.82;
      } else {
        offX += Math.round(Math.sin(t * 5) * dir);
      }
    } else if (kind === 'shield_warden') {
      if (telegraph) {
        sx *= lerp(1, 1.12, tp);
        sy *= lerp(1, 0.90, tp);
      } else if (attacking) {
        offX += Math.round(5 * dir);
        sx *= 1.18; sy *= 0.86;
      }
    } else if (kind === 'pendulum_turret') {
      if (telegraph) {
        offX += Math.round(Math.sin(t * 48) * 1);
      }
      if (e.aimAngle !== undefined) {
        var relA = dir > 0 ? e.aimAngle : (Math.PI - e.aimAngle);
        rot = clamp(Math.sin(relA) * 0.35, -0.35, 0.35);
      }
    } else if (kind === 'siege_wheel') {
      if (e.angle !== undefined && Math.abs(e.angle) > 0.001) {
        rot = e.angle;
      } else if (telegraph) {
        rig.wheelRot += stepDt * 18 * dir;
        rot = rig.wheelRot;
        sx *= 1.10; sy *= 0.90;
      } else {
        rig.wheelRot += ((e.vx || 0) * stepDt) / 14;
        rot = rig.wheelRot;
      }
    } else if (kind === 'chained_censer') {
      rot = telegraph ? (-0.55 * tp * dir) : Math.sin(t * 3.2 + cx * 0.04) * 0.24;
    } else if (kind === 'monolith_obelisk') {
      offY = Math.round(Math.sin(t * 2.4 + cx * 0.03) * 3);
      if (telegraph) {
        var cr = Math.round(lerp(24, 6, tp));
        pixCircleRing(ctx, px, py + offY, cr, '#d6b4ff', 1);
      }
    }

    ctx.save();
    ctx.translate(px + offX, py + offY);
    if (rot !== 0) ctx.rotate(rot);

    // Fix sprite orientation: pendulum_turret.png faces LEFT by default -> flip when dir > 0!
    var flipX = (kind === 'pendulum_turret')
      ? (dir > 0)
      : (dir < 0 && kind !== 'siege_wheel' && kind !== 'monolith_obelisk');
    ctx.scale(flipX ? -sx : sx, sy);

    if (spr) {
      // Pulsing golden silhouette outline behind sprite during telegraph
      if (telegraph && nanoSpr && atlas && typeof atlas.getNanoTelegraph === 'function') {
        var telSil = atlas.getNanoTelegraph(kind);
        if (telSil) {
          ctx.save();
          ctx.globalAlpha = 0.55 + 0.35 * Math.sin(t * 28);
          ctx.drawImage(telSil, -Math.round(sw * 0.5) - 1, -Math.round(sh * 0.5), sw, sh);
          ctx.drawImage(telSil, -Math.round(sw * 0.5) + 1, -Math.round(sh * 0.5), sw, sh);
          ctx.drawImage(telSil, -Math.round(sw * 0.5), -Math.round(sh * 0.5) - 1, sw, sh);
          ctx.drawImage(telSil, -Math.round(sw * 0.5), -Math.round(sh * 0.5) + 1, sw, sh);
          ctx.restore();
        }
      }

      // True alpha-masked white silhouette hit-flash (NEVER a white rectangle!)
      if (flash) {
        var whiteSil = nanoSpr && atlas && typeof atlas.getNanoWhite === 'function'
          ? atlas.getNanoWhite(kind)
          : (atlas && typeof atlas.getColoredSilhouette === 'function' ? atlas.getColoredSilhouette('en_' + kind + '_' + frame, spr, '#ffffff') : null);
        if (whiteSil) {
          ctx.drawImage(whiteSil, -Math.round(sw * 0.5), -Math.round(sh * 0.5), sw, sh);
        } else {
          ctx.drawImage(spr, -Math.round(sw * 0.5), -Math.round(sh * 0.5), sw, sh);
        }
      } else {
        ctx.drawImage(spr, -Math.round(sw * 0.5), -Math.round(sh * 0.5), sw, sh);
      }
    } else {
      ctx.fillStyle = flash ? '#ffffff' : (e.color || '#7c889e');
      ctx.fillRect(-8, -12, 16, 24);
    }
    ctx.restore();

    // Monolith Obelisk orbiting basalt chips (pure geometric pixel cubes)
    if (kind === 'monolith_obelisk') {
      for (var oc = 0; oc < 3; oc++) {
        var oa = t * 2.2 + oc * 2.094;
        var ox = px + Math.round(Math.cos(oa) * 14);
        var oy = py + offY + Math.round(Math.sin(oa) * 5);
        ctx.fillStyle = OUTLINE_COL;
        ctx.fillRect(ox - 2, oy - 2, 4, 4);
        ctx.fillStyle = '#6c7a96';
        ctx.fillRect(ox - 1, oy - 1, 2, 2);
      }
    }

    // Emissive lights
    if (kind === 'shield_warden') {
      lights.push({ x: cx, y: cy, r: 65, color: '#ff7b24', alpha: telegraph ? 0.42 : 0.25 });
    } else if (kind === 'chained_censer') {
      lights.push({ x: cx, y: cy - 6, r: 75, color: '#ff6e20', alpha: 0.25 });
    } else if (kind === 'monolith_obelisk') {
      lights.push({ x: cx, y: cy, r: 85, color: '#8a7cff', alpha: 0.28 });
    }

    this._drawStatusOverlays(ctx, e, px + offX, py + offY, Math.max(10, sprH * 0.45));

    // Staggered: 3 orbiting geometric 4-point gold stun stars above enemy!
    if (staggered) {
      var stY = py - Math.round(sprH * 0.56) - 6;
      for (var ss = 0; ss < 3; ss++) {
        var sa = t * 5.2 + ss * 2.094;
        var sxStar = px + Math.round(Math.cos(sa) * 10);
        var syStar = stY + Math.round(Math.sin(sa) * 3);
        ctx.fillStyle = '#ffe26a';
        ctx.fillRect(sxStar - 2, syStar, 5, 1);
        ctx.fillRect(sxStar, syStar - 2, 1, 5);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(sxStar, syStar, 1, 1);
      }
    }

    if (telegraph) {
      this._drawTelegraphGlint(ctx, px + offX, py - Math.round(sprH * 0.56) - 6, !!e.parryGlint || tp >= 0.72);
    }

    var curStag = e.stagger !== undefined ? e.stagger : (e.breach || 0);
    var maxStag = e.maxStagger || e.maxBreach || 0;
    if (e.maxHp && (e.hp < e.maxHp || curStag > 0)) {
      this._drawHealthBar(ctx, px, py - Math.round(sprH * 0.58) - 7, 26, e.hp, e.maxHp, curStag, maxStag);
    }
  };

  /* --------------------------------------------------------------------------
   * 7. Bosses — All 5 Articulated Multi-Part Titans
   * -------------------------------------------------------------------------- */
  Renderer.prototype._drawBoss = function (ctx, b, lights, dt) {
    var stepDt = dt || 0.016;
    var bw = b.w || 96;
    var bh = b.h || 96;
    var cx = b.w === undefined && b.h === undefined ? b.x : b.x + bw * 0.5;
    var cy = b.w === undefined && b.h === undefined ? b.y : b.y + bh * 0.5;
    var rx = (b.recoilX || 0) * this._scale;
    var ry = (b.recoilY || 0) * this._scale;
    var px = this._wx(cx) + Math.round(rx);
    var py = this._wy(cy) + Math.round(ry);
    var kind = (b.id || b.type || 'tolling_belfry').toLowerCase();
    var t = this.time;
    var flash = (b.hitFlash > 0 || b.hurtFlash > 0);
    var telegraph = b.telegraph > 0 || b.telegraphTimer > 0 || b.state === 'telegraph' || b.state === 'windup';
    var tp = clamp(b.telegraphProgress !== undefined ? b.telegraphProgress : (telegraph ? 0.6 : 0), 0, 1);
    var phase = b.phase || 1;
    var frame = Math.floor(t * (telegraph ? 8 : 4)) % 2;
    var atlas = REV.PixelAtlas;

    var nanoSpr = atlas && typeof atlas.getTintedNanoSprite === 'function'
      ? atlas.getTintedNanoSprite(kind, this._biomeId, this._pal)
      : (atlas && typeof atlas.getNanoSprite === 'function' ? atlas.getNanoSprite(kind) : null);
    var spr = nanoSpr || (atlas && typeof atlas.getBossSprite === 'function' ? atlas.getBossSprite(kind, phase, frame) : null);
    var targetH = nanoSpr ? (kind === 'astral_bell_heart' ? 104 : 92) : (spr ? spr.height : 88);
    var sc = (nanoSpr && spr) ? (targetH / Math.max(1, spr.naturalHeight || spr.height)) : 1;
    var sw = spr ? Math.round((spr.naturalWidth || spr.width) * sc * this._zoom) : 64;
    var sh = spr ? Math.round((spr.naturalHeight || spr.height) * sc * this._zoom) : 64;
    var sprH = sh;
    var sx = b.squashX || 1;
    var sy = b.squashY || 1;

    var drawBossSprite = function (dx, dy) {
      if (!spr) {
        ctx.fillStyle = flash ? '#ffffff' : '#6c758a';
        ctx.fillRect(dx - 32, dy - 32, 64, 64);
        return;
      }
      if (telegraph && nanoSpr && atlas && typeof atlas.getNanoTelegraph === 'function') {
        var tSil = atlas.getNanoTelegraph(kind);
        if (tSil) {
          ctx.save();
          ctx.globalAlpha = 0.5 + 0.38 * Math.sin(t * 26);
          ctx.drawImage(tSil, dx - 1, dy, sw, sh);
          ctx.drawImage(tSil, dx + 1, dy, sw, sh);
          ctx.drawImage(tSil, dx, dy - 1, sw, sh);
          ctx.drawImage(tSil, dx, dy + 1, sw, sh);
          ctx.restore();
        }
      }
      if (flash) {
        var wSil = nanoSpr && atlas && typeof atlas.getNanoWhite === 'function'
          ? atlas.getNanoWhite(kind)
          : (atlas && typeof atlas.getColoredSilhouette === 'function' ? atlas.getColoredSilhouette('boss_' + kind + '_' + phase + '_' + frame, spr, '#ffffff') : null);
        if (wSil) {
          ctx.drawImage(wSil, dx, dy, sw, sh);
          return;
        }
      }
      ctx.drawImage(spr, dx, dy, sw, sh);
    };

    // === 1. TOLLING BELFRY: Crown pivot + 2 dynamic chains + independent trailing bronze clapper ===
    if (kind === 'tolling_belfry') {
      var swing = b.angle !== undefined ? b.angle : Math.sin(t * (2.2 + phase * 0.4)) * (telegraph ? 0.24 : 0.14);
      var vibX = (telegraph || b.activePattern === 'sonic_rings') ? Math.round(Math.sin(t * 58) * 2) : 0;
      var pivotY = py - Math.round(sh * 0.44);
      var eyeSpan = Math.round(sw * 0.20);
      var leftEyeX = px + vibX - Math.round(Math.cos(swing) * eyeSpan);
      var leftEyeY = pivotY - Math.round(Math.sin(swing) * eyeSpan);
      var rightEyeX = px + vibX + Math.round(Math.cos(swing) * eyeSpan);
      var rightEyeY = pivotY + Math.round(Math.sin(swing) * eyeSpan);
      var ceilY = Math.max(-20, pivotY - 115);

      // 2 articulated chains attached to rotated crown eyelets up to ceiling
      pixLine(ctx, leftEyeX, leftEyeY, px - eyeSpan, ceilY, OUTLINE_COL, 4);
      pixLine(ctx, leftEyeX, leftEyeY, px - eyeSpan, ceilY, '#75829a', 2);
      pixLine(ctx, rightEyeX, rightEyeY, px + eyeSpan, ceilY, OUTLINE_COL, 4);
      pixLine(ctx, rightEyeX, rightEyeY, px + eyeSpan, ceilY, '#75829a', 2);

      // Independent trailing bronze clapper beneath bell mouth
      var clapAng = swing * 1.45 + Math.sin(t * 5.2) * 0.08;
      var clapLen = Math.round(sh * 0.56);
      var clapX = px + vibX + Math.round(Math.sin(clapAng) * clapLen);
      var clapY = pivotY + Math.round(Math.cos(clapAng) * clapLen);
      pixLine(ctx, px + vibX, pivotY + Math.round(sh * 0.22), clapX, clapY, OUTLINE_COL, 4);
      pixLine(ctx, px + vibX, pivotY + Math.round(sh * 0.22), clapX, clapY, '#b5843c', 2);
      pixFilledCircle(ctx, clapX, clapY, 6, OUTLINE_COL);
      pixFilledCircle(ctx, clapX, clapY, 5, '#d9a441');
      ctx.fillStyle = '#fff0a8';
      ctx.fillRect(clapX - 2, clapY - 2, 2, 2);

      // Bell body pivoted at crown
      ctx.save();
      ctx.translate(px + vibX, pivotY);
      ctx.rotate(swing);
      ctx.scale(sx, sy);
      drawBossSprite(-Math.round(sw * 0.5), -Math.round(sh * 0.06));
      ctx.restore();

    // === 2. CRUCIBLE MAW: Grounded rail track + 3 spinning wheels + smoking chimneys + furnace grates ===
    } else if (kind === 'crucible_maw') {
      var footY = this._wy(b.y + bh);
      this._drawContactShadow(ctx, px, footY, Math.round(sw * 0.48));
      // Steel rail track along floor
      ctx.fillStyle = OUTLINE_COL;
      ctx.fillRect(px - Math.round(sw * 0.65), footY - 3, Math.round(sw * 1.3), 4);
      ctx.fillStyle = '#6c7a90';
      ctx.fillRect(px - Math.round(sw * 0.65), footY - 2, Math.round(sw * 1.3), 2);

      var rattleX = telegraph ? Math.round(Math.sin(t * 52) * 2) : 0;
      ctx.save();
      ctx.translate(px + rattleX, py);
      ctx.scale(sx, sy);
      drawBossSprite(-Math.round(sw * 0.5), -Math.round(sh * 0.5));
      ctx.restore();

      // 3 spinning spoked iron wheel overlays along base
      var wRot = (b.x * 0.08) + t * (telegraph ? 9 : 2.5);
      for (var wi = -1; wi <= 1; wi++) {
        var wx = px + rattleX + wi * Math.round(sw * 0.28);
        var wy = footY - 6;
        pixFilledCircle(ctx, wx, wy, 6, OUTLINE_COL);
        pixCircleRing(ctx, wx, wy, 5, '#8a98b0', 2);
        pixLine(ctx, wx + Math.cos(wRot) * 4, wy + Math.sin(wRot) * 4, wx - Math.cos(wRot) * 4, wy - Math.sin(wRot) * 4, '#d0dcf0', 1);
        pixLine(ctx, wx - Math.sin(wRot) * 4, wy + Math.cos(wRot) * 4, wx + Math.sin(wRot) * 4, wy - Math.cos(wRot) * 4, '#d0dcf0', 1);
      }

      // Glowing furnace grates + rising chimney smoke/embers
      var grateA = telegraph ? 0.85 : (phase >= 2 ? 0.65 : 0.40);
      ctx.fillStyle = hexToRgba(telegraph ? '#fff2b0' : '#ff6a1a', grateA);
      ctx.fillRect(px + rattleX - Math.round(sw * 0.22), py + Math.round(sh * 0.05), Math.round(sw * 0.44), 6);
      for (var ch = -1; ch <= 1; ch++) {
        var chx = px + rattleX + ch * Math.round(sw * 0.24);
        var chy = py - Math.round(sh * 0.48) - ((Math.floor(t * 22 + (ch + 2) * 9)) % 18);
        ctx.fillStyle = ch === 0 && (telegraph || phase >= 2) ? '#ff8c38' : 'rgba(130,136,154,0.55)';
        ctx.fillRect(chx - 2, chy, 4, 4);
      }

    // === 3. ASTROLABE SOVEREIGN: 3-layer counter-rotating brass rings + pulsing core ===
    } else if (kind === 'astrolabe_sovereign') {
      var ringSpd = phase >= 3 ? 1.7 : (phase === 2 ? 1.35 : 1.0);
      var outerR = Math.round(Math.max(sw, sh) * 0.56);
      var innerR = Math.round(outerR * 0.78);
      var a1 = t * 0.9 * ringSpd;
      var a2 = -t * 1.5 * ringSpd;

      // Back brass meridian ring
      pixCircleRing(ctx, px, py, outerR, '#b88c3a', 2);
      pixArc(ctx, px, py, outerR, a1, a1 + Math.PI * 0.75, '#ffe28a', 2, false);
      pixArc(ctx, px, py, outerR, a1 + Math.PI, a1 + Math.PI * 1.75, '#ffe28a', 2, false);

      // Mid pulsing Nano core
      var pulseSc = 1 + Math.sin(t * 5) * 0.03;
      ctx.save();
      ctx.translate(px, py);
      ctx.scale(sx * pulseSc, sy * pulseSc);
      drawBossSprite(-Math.round(sw * 0.5), -Math.round(sh * 0.5));
      ctx.restore();

      // Front counter-rotating ecliptic ring + orbiting star pips
      pixArc(ctx, px, py, innerR, a2, a2 + Math.PI * 1.15, '#78d8ff', 1, false);
      for (var sp = 0; sp < 4; sp++) {
        var spa = a2 + sp * (Math.PI * 0.5);
        var spx = px + Math.round(Math.cos(spa) * outerR);
        var spy = py + Math.round(Math.sin(spa) * outerR);
        ctx.fillStyle = '#fff5c4';
        ctx.fillRect(spx - 1, spy - 1, 3, 3);
      }

    // === 4. EDICT CHAMPION: Firmly grounded monolith + detached animated crimson greatsword + P2/3 Seal halo ===
    } else if (kind === 'edict_champion') {
      var eFootY = this._wy(b.y + bh);
      this._drawContactShadow(ctx, px, eFootY, Math.round(sw * 0.44));

      // Phase 2/3 rotating Sovereign Seal halo behind crown
      if (phase >= 2) {
        var hY = py - Math.round(sh * 0.34);
        var hR = Math.round(sw * 0.36);
        pixCircleRing(ctx, px, hY, hR, phase >= 3 ? '#ff4d64' : '#e6a84c', 2);
        for (var hs = 0; hs < 6; hs++) {
          var ha = t * (phase >= 3 ? 2.4 : 1.3) + hs * (Math.PI / 3);
          pixLine(ctx, px + Math.cos(ha) * (hR - 3), hY + Math.sin(ha) * (hR - 3), px + Math.cos(ha) * (hR + 5), hY + Math.sin(ha) * (hR + 5), '#ffe69a', 1);
        }
      }

      // Grounded stone monolith (ZERO buoy rocking!)
      ctx.save();
      ctx.translate(px, py);
      ctx.scale(sx, sy);
      drawBossSprite(-Math.round(sw * 0.5), -Math.round(sh * 0.5));
      ctx.restore();

      // Detached animated crimson greatsword floating beside monolith
      var bDir = (b.facing === -1 || b.dir === -1) ? -1 : 1;
      var swOffX = bDir * (Math.round(sw * 0.44) + (telegraph ? -Math.round(tp * 8) : Math.round(Math.sin(t * 4) * 3)));
      var swOffY = Math.round(Math.cos(t * 3.4) * 4) - 4;
      var swAng = telegraph ? (-0.75 * tp * bDir) : (b.angle || Math.sin(t * 3.2) * 0.22);
      ctx.save();
      ctx.translate(px + swOffX, py + swOffY);
      ctx.rotate(swAng);
      ctx.fillStyle = OUTLINE_COL;
      ctx.fillRect(-4, -28, 8, 36);
      ctx.fillRect(-10, 4, 20, 5);
      ctx.fillStyle = '#d93848';
      ctx.fillRect(-3, -27, 6, 34);
      ctx.fillStyle = '#ff98a4';
      ctx.fillRect(-2, -26, 2, 31);
      ctx.fillStyle = '#f2c14e';
      ctx.fillRect(-9, 5, 18, 3);
      ctx.restore();

    // === 5. ASTRAL BELL HEART: New Nano PNG + 2 counter-rotating golden astrolabe rings + swinging star-clapper ===
    } else if (kind === 'astral_bell_heart') {
      var abR1 = Math.round(Math.max(sw, sh) * 0.58);
      var abR2 = Math.round(abR1 * 0.80);
      var abA1 = t * (0.8 + phase * 0.35);
      var abA2 = -t * (1.25 + phase * 0.4);
      var hoverY = Math.round(Math.sin(t * 2.6) * 4);

      // Back golden astrolabe ring
      pixCircleRing(ctx, px, py + hoverY, abR1, '#d9a441', 2);
      pixArc(ctx, px, py + hoverY, abR1, abA1, abA1 + Math.PI * 0.9, '#fff2b0', 2, false);

      // Swinging faceted star-clapper beneath bell heart
      var scAng = Math.sin(t * (2.8 + phase * 0.6)) * (telegraph ? 0.42 : 0.22);
      var scX = px + Math.round(Math.sin(scAng) * Math.round(sh * 0.56));
      var scY = py + hoverY + Math.round(Math.cos(scAng) * Math.round(sh * 0.56));
      pixLine(ctx, px, py + hoverY + Math.round(sh * 0.24), scX, scY, '#ffe699', 2);
      ctx.fillStyle = OUTLINE_COL;
      ctx.fillRect(scX - 4, scY - 4, 9, 9);
      ctx.fillStyle = '#78dcff';
      ctx.fillRect(scX - 3, scY - 3, 7, 7);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(scX - 1, scY - 1, 3, 3);

      // Main Astral Bell Heart Nano sprite
      ctx.save();
      ctx.translate(px, py + hoverY);
      ctx.scale(sx, sy);
      drawBossSprite(-Math.round(sw * 0.5), -Math.round(sh * 0.5));
      ctx.restore();

      // Front counter-rotating golden-cyan astrolabe arc
      pixArc(ctx, px, py + hoverY, abR2, abA2, abA2 + Math.PI * 1.1, '#8ce8ff', 2, false);
      if (telegraph) {
        pixCircleRing(ctx, px, py + hoverY, Math.round(lerp(abR1 + 14, abR2 * 0.5, tp)), '#fff2b0', 1);
      }

    // Fallback generic boss
    } else {
      ctx.save();
      ctx.translate(px, py);
      ctx.scale(sx, sy);
      drawBossSprite(-Math.round(sw * 0.5), -Math.round(sh * 0.5));
      ctx.restore();
    }

    // Boss stepped lighting
    var bCol = kind === 'crucible_maw' ? '#ff6a1a' :
      kind === 'astrolabe_sovereign' ? '#70c8ff' :
      kind === 'edict_champion' ? '#ff5464' :
      kind === 'astral_bell_heart' ? '#8ad8ff' : '#e6b450';
    lights.push({ x: cx, y: cy, r: 195, color: bCol, alpha: 0.34 });

    this._drawStatusOverlays(ctx, b, px, py, Math.round(sprH * 0.42));

    if (b.staggerTimer && b.staggerTimer > 0) {
      var bsY = py - Math.round(sprH * 0.54) - 8;
      for (var bs = 0; bs < 3; bs++) {
        var bsa = t * 5.2 + bs * 2.094;
        var bsx = px + Math.round(Math.cos(bsa) * 14);
        var bsy = bsY + Math.round(Math.sin(bsa) * 4);
        ctx.fillStyle = '#ffe26a';
        ctx.fillRect(bsx - 2, bsy, 5, 1);
        ctx.fillRect(bsx, bsy - 2, 1, 5);
      }
    }

    if (telegraph) {
      this._drawTelegraphGlint(ctx, px, py - Math.round(sprH * 0.54) - 8, !!b.parryGlint || tp >= 0.72);
    }
  };

  /* --------------------------------------------------------------------------
   * 8. Pixel-Stepped Verlet Pommel Ribbon Helper
   * -------------------------------------------------------------------------- */
  function drawPixelRibbonChain(ctx, pts, ribStyle) {
    if (!pts || pts.length < 2) return;
    var drawStrand = function (offsetY) {
      var n = pts.length;
      // 1px dark outline pass for crisp pixel-art readability (tapers 4px -> 3px -> 2px)
      for (var o = 0; o < n - 1; o++) {
        var oa = pts[o];
        var ob = pts[o + 1];
        var ofrac = o / (n - 1);
        var oTh = o < 2 ? 4 : (o < n - 3 ? 3 : 2);
        pixLine(ctx, oa.x, oa.y + offsetY * ofrac, ob.x, ob.y + offsetY * (ofrac + 0.14), OUTLINE_COL, oTh);
      }
      // Vivid pixel cloth fill pass (tapers 3px -> 2px -> 1px)
      for (var i = 0; i < n - 1; i++) {
        var a = pts[i];
        var b = pts[i + 1];
        var frac = i / (n - 1);
        var col = (i >= n - 2 && ribStyle.glowTip)
          ? ribStyle.glowTip
          : (i % 2 === 0 ? ribStyle.main : ribStyle.hi);
        var th = i < 2 ? 3 : (i < n - 3 ? 2 : 1);
        pixLine(ctx, a.x, a.y + offsetY * frac, b.x, b.y + offsetY * (frac + 0.14), col, th);
      }
      // Forked crimson pennant tip pixels at tail
      var tail = pts[n - 1];
      var prev = pts[n - 2];
      var tx = tail.x - prev.x;
      var ty = tail.y - prev.y;
      var tl = Math.hypot(tx, ty) || 1;
      var ux = tx / tl;
      var uy = ty / tl;
      var tipCol = ribStyle.glowTip || ribStyle.hi;
      ctx.fillStyle = tipCol;
      ctx.fillRect(Math.round(tail.x + ux * 2 - uy * 1.5), Math.round(tail.y + offsetY + uy * 2 + ux * 1.5), 1, 1);
      ctx.fillRect(Math.round(tail.x + ux * 2 + uy * 1.5), Math.round(tail.y + offsetY + uy * 2 - ux * 1.5), 1, 1);
    };

    if (ribStyle.twin) {
      drawStrand(-3);
      drawStrand(3);
    } else {
      drawStrand(0);
    }
  }

  /* --------------------------------------------------------------------------
   * 9. Player Renderer (Rigged Hero Sword + 8-Node Verlet Ribbon + Grapple + Relics)
   * -------------------------------------------------------------------------- */
  Renderer.prototype._drawPlayer = function (ctx, p, dt, lights) {
    var pw = p.w !== undefined ? p.w : 22;
    var ph = p.h !== undefined ? p.h : 42;
    var baseCx = p.w === undefined && p.h === undefined ? p.x : p.x + pw * 0.5;
    var baseCy = p.w === undefined && p.h === undefined ? p.y : p.y + ph * 0.5;
    var lungeX = p.lungeOffsetX || 0;
    var lungeY = p.lungeOffsetY || 0;
    var recoilX = p.recoilX || 0;
    var recoilY = p.recoilY || 0;
    var cx = baseCx + lungeX + recoilX;
    var cy = baseCy + lungeY + recoilY;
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
    var awakening = p.state === 'AWAKENING';
    var bob = (dashing || plunging || awakening || p.attackTimer > 0) ? 0 : Math.sin(t * 4.2) * 2.8;
    var sx = p.squashX || 1;
    var sy = p.squashY || 1;

    var baseAng = p.bladeAngle !== undefined ? p.bladeAngle : (p.angle !== undefined ? p.angle : clamp(vx * 0.0018, -0.45, 0.45));
    var angle = baseAng;
    if (plunging) angle = Math.PI;
    else if (dashing) angle = dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    else if (wallSlide) angle = (p.wallDir || dir) > 0 ? Math.PI * 0.46 : -Math.PI * 0.46;
    else if (p.attackAngle !== undefined && p.attackTimer > 0 && p.bladeAngle === undefined) angle = p.attackAngle;
    else if (p.spinAngle) angle = p.spinAngle;

    var angVel = clamp((angle - this._prevBladeAngle) / Math.max(0.008, dt), -40, 40);
    this._prevBladeAngle = angle;

    // Lift hovering hero sword & pommel ribbon cleanly above stone floor bricks (keep world hitbox unchanged!)
    var awLift = awakening ? (p.awakeningLift || 0) : 0;
    var hoverLiftPix = plunging ? 0 : (9 + awLift);
    var hoverLiftWorld = plunging ? 0 : (13 + awLift);
    var visCy = cy - hoverLiftWorld;
    var px = this._wx(cx);
    var py = this._wy(cy + bob) - hoverLiftPix;

    // Water splash & ripple emission when entering or moving across water
    var inWater = !!p.inWater;
    if (inWater) {
      if (!this._prevInWater) {
        this._emitWaterSplash(baseCx, p.y + ph, 8);
      } else if (Math.abs(vx) > 80 && Math.floor(t * 10) !== Math.floor((t - dt) * 10)) {
        this._emitWaterSplash(baseCx, p.y + ph, 3);
      }
    }
    this._prevInWater = inWater;

    // Grounded contact shadow projected onto nearest floor tile beneath hovering sword
    var floorY = this._findFloorY(this._world, baseCx, p.y + ph - 4);
    if (p.state !== 'SHATTERED' && floorY !== null) {
      var alt = Math.max(0, floorY - (p.y + ph));
      if (alt < 120) {
        var shFactor = clamp(1 - alt / 120, 0.25, 1);
        this._drawContactShadow(ctx, this._wx(baseCx), this._wy(floorY), Math.round(11 * shFactor));
      }
    }

    // Double-Jump high-speed spin glint ring
    if (p.spinTimer && p.spinTimer > 0 && !plunging && !dashing) {
      pixCircleRing(ctx, px, py, 16, 'rgba(225,244,255,0.62)', 1);
      pixArc(ctx, px, py, 19, t * 24, t * 24 + Math.PI * 0.9, '#ffffff', 1, false);
    }

    // Grapple Chain: iron hook & taut pixel chain line when grappleState is active
    if (p.grappleState && p.grappleState.hx !== undefined) {
      var gs = p.grappleState;
      var hx = this._wx(gs.hx);
      var hy = this._wy(gs.hy);
      pixLine(ctx, px, py, hx, hy, OUTLINE_COL, 3);
      pixLine(ctx, px, py, hx, hy, '#9aa8bf', 1);
      // Crisp iron grapple hook barb at tip
      ctx.fillStyle = OUTLINE_COL;
      ctx.fillRect(hx - 3, hy - 3, 7, 7);
      ctx.fillStyle = '#dce6f5';
      ctx.fillRect(hx - 2, hy - 1, 5, 3);
      ctx.fillRect(hx - 1, hy - 2, 3, 5);
      ctx.fillStyle = '#ffe082';
      ctx.fillRect(hx, hy, 1, 1);
    }

    // Dead Cells Ground-Smash tapered curved wind vortex & trailing sparks (zero stiff rectangles)
    if (plunging && !(p.plungeWindup > 0)) {
      for (var pw = 0; pw < 10; pw++) {
        var fracP = pw / 9;
        var wyP = Math.round(py + 16 - fracP * 58);
        var spreadP = 1.5 + fracP * 8.5;
        var swirlX = Math.round(Math.sin(t * 28 + pw * 1.1) * spreadP);
        var radP = Math.max(1, Math.round(3.5 - fracP * 2.5));
        ctx.fillStyle = pw < 4 ? 'rgba(230,250,255,0.82)' : 'rgba(130,220,255,' + (0.62 - fracP * 0.45).toFixed(2) + ')';
        ctx.fillRect(px + swirlX - radP, wyP, radP * 2, 3);
        if (pw % 2 === 0) {
          ctx.fillStyle = 'rgba(255,255,255,' + (0.75 - fracP * 0.55).toFixed(2) + ')';
          ctx.fillRect(px - swirlX, wyP - 2, 2, 2);
        }
      }
      pixArc(ctx, px, py + 12, 11, Math.PI * 0.15, Math.PI * 0.85, 'rgba(225,248,255,0.86)', 2, false);
      if (lights) lights.push({ x: cx, y: cy + 24, r: 96, color: '#9ee8ff', alpha: 0.48 });
    } else if (plunging && p.plungeWindup > 0) {
      var apexR = Math.round(12 + (0.065 - p.plungeWindup) * 160);
      pixCircleRing(ctx, px, py, apexR, '#e8f8ff', 2);
    }

    // Fetch active hero sword sprite (Nano hero_sword or modular PixelAtlas sword)
    var atlas = REV.PixelAtlas;
    var swordSpr = atlas && typeof atlas.getSwordSprite === 'function'
      ? atlas.getSwordSprite(bladeId, guardId, metalToAtlasParam(metal))
      : null;
    var nanoHero = (atlas && typeof atlas.getHeroSwordCanvas === 'function' && (!bladeId || bladeId === 'longsword'))
      ? atlas.getHeroSwordCanvas(metal) : null;
    var pivot = (atlas && atlas.SWORD_PIVOT) ? atlas.SWORD_PIVOT : { x: 14, y: 28, w: 28, h: 52 };

    // Record Phase-Dash / Grapple-Zip pixel afterimages using matching hero sprite
    if (dashing || (p.grappleState && p.grappleState.phase === 'zip')) {
      this.afterimages.push({ x: cx, y: visCy + bob, angle: angle, sx: sx, sy: sy, alpha: 0.72, color: trail.mid, useNano: !!nanoHero });
      if (this.afterimages.length > 10) this.afterimages.shift();
    }
    for (var ai = this.afterimages.length - 1; ai >= 0; ai--) {
      this.afterimages[ai].alpha -= dt * 3.8;
      if (this.afterimages[ai].alpha <= 0) this.afterimages.splice(ai, 1);
    }

    // Update Blade Tip/Hilt history for Layer 0 Pixel Slash Trail
    var tipX = cx + Math.sin(angle) * 34;
    var tipY = visCy + bob - Math.cos(angle) * 34;
    var hiltX = cx - Math.sin(angle) * 10;
    var hiltY = visCy + bob + Math.cos(angle) * 10;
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

    // LAYER 4 (behind): Matching Tinted Hero Sword Afterimages
    for (var fi = 0; fi < this.afterimages.length; fi++) {
      var img = this.afterimages[fi];
      ctx.save();
      ctx.globalAlpha = img.alpha * 0.55;
      ctx.translate(this._wx(img.x), this._wy(img.y));
      ctx.rotate(img.angle);
      ctx.scale(img.sx || 1, img.sy || 1);
      if (img.useNano && nanoHero) {
        var nhA = Math.round(50 * this._zoom);
        var nwA = Math.max(8, Math.round((nanoHero.naturalWidth || nanoHero.width) * (nhA / Math.max(1, nanoHero.naturalHeight || nanoHero.height))));
        var tintNano = atlas && typeof atlas.getColoredSilhouette === 'function'
          ? atlas.getColoredSilhouette('hero_after', nanoHero, img.color) : nanoHero;
        ctx.drawImage(tintNano || nanoHero, -Math.round(nwA * 0.5), -Math.round(nhA * 0.56), nwA, nhA);
      } else if (swordSpr) {
        var tintSw = atlas && typeof atlas.getColoredSilhouette === 'function'
          ? atlas.getColoredSilhouette('sw_after_' + bladeId + '_' + guardId, swordSpr, img.color) : swordSpr;
        ctx.drawImage(tintSw || swordSpr, -pivot.x, -pivot.y);
      } else {
        ctx.fillStyle = img.color;
        ctx.fillRect(-2, -24, 4, 34);
        ctx.fillRect(-7, 3, 14, 2);
      }
      ctx.restore();
    }

    // Recruited Secondary Relic: ONLY render on activation (activeTimer > 0) snapping in front of sword!
    if (p.relicOrbit && p.relicOrbit.activeTimer > 0 && p.secondary && p.state !== 'SHATTERED') {
      var secId = String(p.secondary.id || '').toLowerCase();
      var rX = px + dir * 15;
      var rY = py - 2;
      ctx.save();
      ctx.translate(rX, rY);
      if (dir < 0) ctx.scale(-1, 1);
      if (secId.indexOf('shield') !== -1 || secId.indexOf('buckler') !== -1) {
        // Metallic heater shield / frost buckler silhouette
        ctx.fillStyle = OUTLINE_COL;
        ctx.fillRect(-5, -8, 10, 16);
        ctx.fillStyle = secId.indexOf('frost') !== -1 ? '#78dcff' : '#8fa2bd';
        ctx.fillRect(-4, -7, 8, 14);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-3, -6, 2, 11);
      } else if (secId.indexOf('bow') !== -1 || secId.indexOf('crossbow') !== -1) {
        // Metallic crossbow / oath longbow arc
        pixArc(ctx, -4, 0, 9, -Math.PI * 0.42, Math.PI * 0.42, '#d9a441', 2, false);
        pixLine(ctx, -4, 0, 8, 0, '#ffe899', 2);
      } else if (secId.indexOf('hammer') !== -1 || secId.indexOf('flail') !== -1) {
        // Anvil warhammer / censer flail head
        pixLine(ctx, -8, 4, 4, -4, '#8a99b5', 2);
        ctx.fillStyle = OUTLINE_COL;
        ctx.fillRect(1, -9, 9, 9);
        ctx.fillStyle = '#c8d6eb';
        ctx.fillRect(2, -8, 7, 7);
        ctx.fillStyle = '#fff0a8';
        ctx.fillRect(3, -7, 3, 2);
      } else {
        // Twin knives / voltaic pike lance glint
        pixLine(ctx, -6, 0, 10, 0, OUTLINE_COL, 4);
        pixLine(ctx, -5, 0, 9, 0, '#dceaff', 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(7, -1, 3, 2);
      }
      // Activation spark flash
      ctx.fillStyle = '#fff5b8';
      ctx.fillRect(4, -5, 1, 10);
      ctx.fillRect(0, 0, 9, 1);
      ctx.restore();
    }

    // LAYER 1: 8-Segment Verlet Cloth Pommel Ribbon (buoyant wind-streamed & strictly floor-clamped!)
    var pomX = cx - Math.sin(angle) * 20;
    var pomY = visCy + bob + Math.cos(angle) * 20;
    var ribbonFloorLim = (floorY !== null ? floorY - 5 : p.y + ph - 3);
    if (!this.ribbonInit || this.ribbonNodes.length !== 8 || Math.hypot(pomX - this.ribbonNodes[0].x, pomY - this.ribbonNodes[0].y) > 180) {
      this.ribbonNodes = this._createRibbonChain(pomX, pomY, 8);
      this.ribbonInit = true;
    }
    this.ribbonNodes[0].x = pomX;
    this.ribbonNodes[0].y = Math.min(pomY, ribbonFloorLim);
    var whipX = -Math.cos(angle) * angVel * 14;
    var whipY = -Math.sin(angle) * angVel * 14;
    var windX = -dir * 42 + Math.sin(t * 4.6) * 16 - vx * 0.11 + whipX;
    var gravY = (p.state === 'SHATTERED' ? 42 : 12 + Math.cos(t * 5.2) * 8) + whipY;
    for (var rn = 1; rn < this.ribbonNodes.length; rn++) {
      var nd = this.ribbonNodes[rn];
      var nvx = (nd.x - nd.ox) * 0.86;
      var nvy = (nd.y - nd.oy) * 0.86;
      nd.ox = nd.x;
      nd.oy = nd.y;
      nd.x += nvx + windX * dt * dt * 22;
      nd.y += nvy + gravY * dt * dt * 22;
      if (nd.y > ribbonFloorLim) {
        nd.y = ribbonFloorLim;
      }
    }
    var segLen = 4.4;
    for (var iter = 0; iter < 4; iter++) {
      this.ribbonNodes[0].x = pomX;
      this.ribbonNodes[0].y = Math.min(pomY, ribbonFloorLim);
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
        if (n2.y > ribbonFloorLim) n2.y = ribbonFloorLim;
      }
    }
    var pixRibbonPts = [];
    for (var rp = 0; rp < this.ribbonNodes.length; rp++) {
      pixRibbonPts.push({ x: this._wx(this.ribbonNodes[rp].x), y: this._wy(this.ribbonNodes[rp].y) });
    }
    drawPixelRibbonChain(ctx, pixRibbonPts, ribbon);

    // Dead Cells Speed Boost organic curved wind wisps & drifting ember motes (zero straight lines)
    if (p.speedBoostTimer && p.speedBoostTimer > 0) {
      ctx.save();
      for (var sl = 0; sl < 6; sl++) {
        var phase = (t * 3.4 + sl * 0.19) % 1;
        var distBack = 8 + phase * 26;
        var sx2 = Math.round(px - dir * distBack);
        var sy2 = Math.round(py - 14 + (sl % 3) * 11 + Math.sin(phase * Math.PI * 2.4 + sl * 1.7 + t * 8) * 4.5);
        var alphaS = (1 - phase) * 0.85;
        ctx.fillStyle = sl % 2 === 0 ? hexToRgba('#5cecff', alphaS) : hexToRgba('#e8fcff', alphaS);
        ctx.fillRect(sx2, sy2, phase < 0.45 ? 3 : 2, phase < 0.45 ? 2 : 1);
        if (phase < 0.65) {
          ctx.fillStyle = hexToRgba('#5cecff', alphaS * 0.55);
          ctx.fillRect(sx2 - dir * 3, sy2 + Math.round(Math.cos(phase * 6 + sl) * 1.5), 2, 1);
        }
      }
      ctx.restore();
    }

    // LAYER 2 & 3: Rigged Hero Sword (stays intact & stark in the pitch-black void on death!)
    this._wasShattered = false;
    var pFlash = (p.hitFlash > 0 || p.hurtFlash > 0) && p.state !== 'SHATTERED';
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle);
    ctx.scale(sx, sy);
    if (p.invulnTimer > 0 && Math.floor(t * 24) % 2 === 0 && !dashing && !pFlash && p.state !== 'SHATTERED') {
      ctx.globalAlpha = 0.45;
    }
    if (p.state === 'SHATTERED' && 'filter' in ctx) {
      ctx.filter = 'brightness(1.48) contrast(1.12)';
    } else if (awakening && 'filter' in ctx) {
      var awProg = p.awakeningProgress || 0;
      if (awProg < 0.33) {
        ctx.filter = 'brightness(0.68) saturate(0.55)';
      } else if (awProg < 0.72) {
        ctx.filter = 'brightness(1.28) contrast(1.08)';
      }
    }
      if (nanoHero) {
        var nh = Math.round(50 * this._zoom);
        var nw = Math.max(8, Math.round((nanoHero.naturalWidth || nanoHero.width) * (nh / Math.max(1, nanoHero.naturalHeight || nanoHero.height))));
        var heroDraw = (pFlash && atlas && typeof atlas.getNanoWhite === 'function')
          ? (atlas.getNanoWhite('hero_sword') || nanoHero) : nanoHero;
        ctx.drawImage(heroDraw, -Math.round(nw * 0.5), -Math.round(nh * 0.56), nw, nh);
      } else if (swordSpr) {
        var sw = Math.round(swordSpr.width * this._zoom);
        var sh = Math.round(swordSpr.height * this._zoom);
        var swDraw = (pFlash && atlas && typeof atlas.getColoredSilhouette === 'function')
          ? (atlas.getColoredSilhouette('sw_white_' + bladeId + '_' + guardId, swordSpr, '#ffffff') || swordSpr) : swordSpr;
        ctx.drawImage(swDraw, -Math.round(pivot.x * this._zoom), -Math.round(pivot.y * this._zoom), sw, sh);
      } else {
        ctx.fillStyle = pFlash ? '#ffffff' : metal.base;
        ctx.fillRect(-3, -24, 6, 30);
        ctx.fillStyle = '#c8a85c';
        ctx.fillRect(-8, 4, 16, 3);
        ctx.fillStyle = '#3a2a24';
        ctx.fillRect(-2, 7, 4, 9);
      }
    if ((p.state === 'SHATTERED' || awakening) && 'filter' in ctx) {
      ctx.filter = 'none';
    }
      // Subtle animated steel edge glint sweeping up the blade every ~2.4s
      var sheenCycle = (t % 2.4);
      if (!pFlash && sheenCycle < 0.28) {
        var sf = sheenCycle / 0.28;
        var syGlint = Math.round(lerp(4, -22, sf));
        ctx.fillStyle = 'rgba(255,255,255,0.88)';
        ctx.fillRect(-1, syGlint, 3, 2);
        ctx.fillRect(0, syGlint - 2, 1, 6);
      }
      ctx.restore();

    // LAYER 4 (front): Perfect-Phase Pixel Ring & Block/Parry Crescent (fixed field bindings!)
    var ppTimer = p.perfectPhaseTimer > 0 ? p.perfectPhaseTimer : (p.perfectPhaseRing > 0 ? p.perfectPhaseRing : 0);
    if (ppTimer > 0 && p.state !== 'SHATTERED') {
      var pr = Math.round(14 + (1 - clamp(ppTimer * 2.5, 0, 1)) * 18);
      pixCircleRing(ctx, px, py, pr, '#ffe585', 2);
      pixCircleRing(ctx, px, py, Math.max(4, pr - 3), '#ffffff', 1);
    }

    if ((p.parryTimer > 0 || p.blocking || p.blockTimer > 0) && p.state !== 'SHATTERED') {
      pixArc(ctx, px + dir * 10, py, 14, -Math.PI * 0.45, Math.PI * 0.45, '#78e6ff', 3, dir < 0);
      pixArc(ctx, px + dir * 11, py, 14, -Math.PI * 0.38, Math.PI * 0.38, '#ffffff', 1, dir < 0);
    }

    if (lights) lights.push({ x: cx, y: cy, r: 90, color: trail.mid || '#c6d8ee', alpha: 0.14 });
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
    var col = arc.crit ? '#ffe066' : (arc.color || trail.mid);
    var flipX = arc.facing === -1 || arc.dir === -1;
    var dir = flipX ? -1 : 1;

    // 1. Razor Horizontal Needle Lance Flare + Tip Star (thrust stances)
    if (arc.style === 'thrust') {
      var len = Math.max(18, Math.round(r * (1.15 + (1 - lifeNorm) * 0.25)));
      var baseW = Math.max(2, Math.round((arc.crit ? 10 : 7) * lifeNorm));
      var steps = Math.max(8, Math.round(len * 0.5));
      // Outer bloom cone
      ctx.fillStyle = hexToRgba(col, lifeNorm * 0.42);
      for (var ti = 0; ti <= steps; ti++) {
        var tf = ti / steps;
        var tx = px + Math.round(tf * len) * dir;
        var th = Math.max(1, Math.round(baseW * (1 - tf * 0.85)));
        ctx.fillRect(tx - 1, py - Math.floor(th * 0.5), 3, th);
      }
      // Saturated lance body
      pixLine(ctx, px, py, px + len * dir, py, hexToRgba(col, lifeNorm * 0.94), Math.max(2, Math.round(baseW * 0.55)));
      // Pure-white razor needle core
      pixLine(ctx, px + 3 * dir, py, px + (len + 3) * dir, py, hexToRgba('#ffffff', lifeNorm * 0.98), Math.max(1, Math.round(lifeNorm * 2)));
      // Crisp 4-point tip star glint
      var tipX = px + (len + 2) * dir;
      var starR = Math.max(3, Math.round((arc.crit ? 9 : 6) * lifeNorm));
      ctx.fillStyle = hexToRgba('#ffffff', lifeNorm);
      ctx.fillRect(tipX - starR, py, starR * 2 + 1, 1);
      ctx.fillRect(tipX, py - starR, 1, starR * 2 + 1);
      ctx.fillStyle = hexToRgba(col, lifeNorm);
      ctx.fillRect(tipX - 2, py - 2, 5, 5);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(tipX - 1, py - 1, 3, 3);
      return;
    }

    // 2. Wide Tapered Dead Cells Smear Crescent (canonical right-facing, flipped ONCE by facing < 0)
    var start = arc.startAngle !== undefined ? arc.startAngle : -1.15;
    var end = arc.endAngle !== undefined ? arc.endAngle : 1.15;
    // Guard against double-flip if a caller already mirrored angles around PI
    var effectiveFlip = flipX;
    if (flipX && Math.abs((start + end) * 0.5) > Math.PI * 0.6) {
      effectiveFlip = false;
    }
    var arcDir = effectiveFlip ? -1 : 1;
    var span = end - start;
    var segs = Math.max(14, Math.round(Math.abs(span) * r * 1.6));
    var peakOuter = Math.max(3, Math.round((arc.crit ? 15 : (arc.style === 'cleave' ? 13 : 10)) * lifeNorm));
    var peakBody = Math.max(2, Math.round((arc.crit ? 9 : (arc.style === 'cleave' ? 8 : 6)) * lifeNorm));
    var peakRim = Math.max(1, Math.round((arc.crit ? 3 : 2) * lifeNorm));

    // Pass A: Outer smear bloom (tapered wide toward leading edge f -> 1)
    ctx.fillStyle = hexToRgba(col, lifeNorm * 0.36);
    for (var i = 0; i <= segs; i++) {
      var f = i / segs;
      var a = start + span * f;
      var taper = Math.sin(f * Math.PI) * (0.35 + 0.65 * Math.pow(f, 0.65));
      var thO = Math.max(1, Math.round(peakOuter * taper));
      var ox = px + Math.round(Math.cos(a) * r) * arcDir;
      var oy = py + Math.round(Math.sin(a) * r);
      ctx.fillRect(ox - Math.floor(thO * 0.5), oy - Math.floor(thO * 0.5), thO, thO);
    }

    // Pass B: Saturated virtue/trail body
    ctx.fillStyle = hexToRgba(col, lifeNorm * 0.94);
    for (var j = 0; j <= segs; j++) {
      var fj = j / segs;
      var aj = start + span * fj;
      var taperB = Math.sin(fj * Math.PI) * (0.30 + 0.70 * Math.pow(fj, 0.75));
      var thB = Math.max(1, Math.round(peakBody * taperB));
      var bx = px + Math.round(Math.cos(aj) * (r + 1)) * arcDir;
      var by = py + Math.round(Math.sin(aj) * (r + 1));
      ctx.fillRect(bx - Math.floor(thB * 0.5), by - Math.floor(thB * 0.5), thB, thB);
    }

    // Pass C: Razor-sharp pure-white leading outer rim
    ctx.fillStyle = hexToRgba('#ffffff', lifeNorm * 0.98);
    for (var k = Math.floor(segs * 0.15); k <= segs; k++) {
      var fk = k / segs;
      var ak = start + span * fk;
      var thR = Math.max(1, Math.round(peakRim * Math.sin(fk * Math.PI)));
      var rx = px + Math.round(Math.cos(ak) * (r + 3)) * arcDir;
      var ry = py + Math.round(Math.sin(ak) * (r + 3));
      ctx.fillRect(rx - Math.floor(thR * 0.5), ry - Math.floor(thR * 0.5), thR, thR);
    }

    // Trailing 2px pixel spark ticks along outer arc
    var mid = (start + end) * 0.5;
    ctx.fillStyle = hexToRgba('#ffffff', lifeNorm * 0.92);
    for (var s = -1; s <= 1; s++) {
      var ta = mid + s * (end - start) * 0.36;
      var sr = r + 5 + Math.round((1 - lifeNorm) * 7);
      ctx.fillRect(px + Math.round(Math.cos(ta) * sr) * arcDir - 1, py + Math.round(Math.sin(ta) * sr) - 1, 2, 2);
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

  Renderer.prototype._drawHitboxes = function (ctx, state) {
    if (!state) return;
    var sc = this._scale || 1;
    var drawBox = function (wx, wy, ww, wh, strokeCol, fillCol) {
      var sx = Math.round(this._wx(wx));
      var sy = Math.round(this._wy(wy));
      var sw = Math.max(2, Math.round(ww * sc));
      var sh = Math.max(2, Math.round(wh * sc));
      if (fillCol) {
        ctx.fillStyle = fillCol;
        ctx.fillRect(sx, sy, sw, sh);
      }
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(sx + 0.5, sy + 0.5, sw - 1, sh - 1);
    }.bind(this);

    ctx.save();
    if (state.doors) {
      for (var di = 0; di < state.doors.length; di++) {
        var dr = state.doors[di];
        if (dr && dr.state === 'closed') {
          drawBox(dr.x, dr.y, dr.w, dr.h, '#a8b4cc', 'rgba(168,180,204,0.12)');
        }
      }
    }
    if (state.enemies) {
      for (var ei = 0; ei < state.enemies.length; ei++) {
        var e = state.enemies[ei];
        if (!e || e.dead) continue;
        drawBox(e.x, e.y, e.w || 28, e.h || 36, '#ff4d6d', 'rgba(255,77,109,0.16)');
      }
    }
    if (state.boss && !state.boss.dead) {
      var b = state.boss;
      drawBox(b.x, b.y, b.w || 96, b.h || 96, '#ff3355', 'rgba(255,51,85,0.16)');
    }
    if (state.projectiles) {
      for (var pi = 0; pi < state.projectiles.length; pi++) {
        var pr = state.projectiles[pi];
        if (!pr) continue;
        var r = pr.r || 6;
        var col = pr.fromPlayer ? '#6bff95' : '#e066ff';
        var fill = pr.fromPlayer ? 'rgba(107,255,149,0.18)' : 'rgba(224,102,255,0.20)';
        drawBox(pr.x - r, pr.y - r, r * 2, r * 2, col, fill);
      }
    }
    if (state.player && state.player.state !== 'SHATTERED') {
      var p = state.player;
      drawBox(p.x, p.y, p.w, p.h, '#38e8ff', 'rgba(56,232,255,0.14)');
      if (p.dashTimer > 0) {
        drawBox(p.x, p.y + p.h - 20, p.w, 20, '#ffffff', 'rgba(140,232,255,0.25)');
      }
    }
    if (state.debugHitboxes) {
      for (var hi = 0; hi < state.debugHitboxes.length; hi++) {
        var hb = state.debugHitboxes[hi];
        drawBox(hb.x, hb.y, hb.w, hb.h, hb.color || '#ffd86b', 'rgba(255,216,107,0.22)');
      }
    }
    ctx.restore();
  };

  REV.SoundEngine = SoundEngine;
  REV.Renderer = Renderer;
})(typeof window !== 'undefined' ? window : globalThis);
