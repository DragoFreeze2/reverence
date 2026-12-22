/* ==========================================================================
   REVERENCE — Main Shell, Input Router, HUD, Modals & Auto-Save (js/main.js)
   Zero ES module syntax; attaches cleanly to window.REV.App
   ========================================================================== */
(function () {
  'use strict';

  window.REV = window.REV || {};

  const STORAGE_META_KEY = 'reverence_meta_v1';
  const STORAGE_RUN_KEY = 'reverence_run_v1';

  // --------------------------------------------------------------------------
  // Safe localStorage helpers
  // --------------------------------------------------------------------------
  function storageGet(key) {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function storageSet(key, val) {
    try {
      window.localStorage.setItem(key, JSON.stringify(val));
      return true;
    } catch (_) {
      return false;
    }
  }

  function storageRemove(key) {
    try {
      window.localStorage.removeItem(key);
    } catch (_) {}
  }

  // --------------------------------------------------------------------------
  // Default Meta-Save Factory (seeded from window.REV.DATA)
  // --------------------------------------------------------------------------
  function createDefaultMetaSave() {
    const D = window.REV.DATA || {};
    const cosmetics = D.COSMETICS || {};

    const unlockedFrom = (arr, fallback) => {
      if (!Array.isArray(arr) || arr.length === 0) return [fallback];
      const free = arr.filter(x => !x.unlockCost).map(x => x.id);
      return free.length ? free : [arr[0].id];
    };

    return {
      version: 1,
      emberShards: 0,
      maxSealTier: 0,
      activeSealTier: 0,
      unlockedStances: unlockedFrom(D.STANCES, 'vigilant_edge'),
      unlockedRelics: unlockedFrom(D.SECONDARY_RELICS, 'aegis_shield'),
      unlockedSkills: unlockedFrom(D.SKILLS, 'tolling_bell'),
      unlockedCosmetics: {
        blades: unlockedFrom(cosmetics.blades, 'longsword'),
        guards: unlockedFrom(cosmetics.guards, 'cruciform'),
        metals: unlockedFrom(cosmetics.metals, 'forged_steel'),
        ribbons: unlockedFrom(cosmetics.ribbons, 'crimson'),
        trails: unlockedFrom(cosmetics.trails, 'steel_gleam')
      },
      equippedCosmetics: {
        blade: (cosmetics.blades && cosmetics.blades[0] && cosmetics.blades[0].id) || 'longsword',
        guard: (cosmetics.guards && cosmetics.guards[0] && cosmetics.guards[0].id) || 'cruciform',
        metal: (cosmetics.metals && cosmetics.metals[0] && cosmetics.metals[0].id) || 'forged_steel',
        ribbon: (cosmetics.ribbons && cosmetics.ribbons[0] && cosmetics.ribbons[0].id) || 'crimson',
        trail: (cosmetics.trails && cosmetics.trails[0] && cosmetics.trails[0].id) || 'steel_gleam'
      },
      metaUpgrades: {
        flask_charges: 0,
        starting_gold: 0,
        relic_quality: 0,
        virtue_start: 0,
        shatter_mastery: 0
      },
      discoveredLore: [],
      stats: {
        runs: 0,
        kills: 0,
        victories: 0,
        bestBiome: 'The Monument Grounds'
      },
      settings: {
        autoHit: false,
        touchMode: 'auto', // 'auto' | 'on' | 'off'
        touchOpacity: 0.78,
        touchScale: 1.0,
        enemyDamageScale: 1.0,
        muted: false
      }
    };
  }

  function mergeMetaSave(saved) {
    const def = createDefaultMetaSave();
    if (!saved || typeof saved !== 'object') return def;
    const out = Object.assign({}, def, saved);
    out.unlockedCosmetics = Object.assign({}, def.unlockedCosmetics, saved.unlockedCosmetics || {});
    out.equippedCosmetics = Object.assign({}, def.equippedCosmetics, saved.equippedCosmetics || {});
    out.metaUpgrades = Object.assign({}, def.metaUpgrades, saved.metaUpgrades || {});
    out.stats = Object.assign({}, def.stats, saved.stats || {});
    out.settings = Object.assign({}, def.settings, saved.settings || {});
    if (!Array.isArray(out.discoveredLore)) out.discoveredLore = [];
    if (!Array.isArray(out.unlockedStances)) out.unlockedStances = def.unlockedStances;
    if (!Array.isArray(out.unlockedRelics)) out.unlockedRelics = def.unlockedRelics;
    if (!Array.isArray(out.unlockedSkills)) out.unlockedSkills = def.unlockedSkills;
    return out;
  }

  // --------------------------------------------------------------------------
  // Main Application Controller
  // --------------------------------------------------------------------------
  class ReverenceApp {
    constructor() {
      this.canvas = document.getElementById('game-canvas');
      this.minimapCanvas = document.getElementById('minimap-canvas');
      this.minimapCtx = this.minimapCanvas ? this.minimapCanvas.getContext('2d') : null;

      this.meta = mergeMetaSave(storageGet(STORAGE_META_KEY));
      this.savedRun = storageGet(STORAGE_RUN_KEY);

      this.sound = window.REV.SoundEngine ? new window.REV.SoundEngine() : this._noopSound();
      this.renderer = window.REV.Renderer ? new window.REV.Renderer(this.canvas) : null;
      this.engine = window.REV.GameEngine
        ? new window.REV.GameEngine(this.sound, (type, payload) => this.onUIEvent(type, payload))
        : null;

      this.mode = 'title'; // 'title' | 'playing'
      this.activeModal = null; // { type, payload, onClose }
      this.swordPreviewRaf = 0;
      this.swordPreviewTab = 'blades';
      this.lastTime = 0;
      this.lastBiomeId = null;
      this.lastRoomIdx = -1;
      this.hudTick = 0;
      this.hpTrailPct = 100;
      this.interactPrompt = null;

      // Input state
      this.keys = new Set();
      this.touchActions = {
        primary: new Set(),
        secondary: new Set(),
        skill1: new Set(),
        skill2: new Set(),
        dash: new Set(),
        jump: new Set(),
        flask: new Set(),
        interact: new Set()
      };
      this.vstick = { active: false, touchId: null, x: 0, y: 0 };
      this.canvasSwipe = { active: false, touchId: null, startX: 0, startY: 0, startTime: 0 };
      this.latched = {
        jump: false,
        dash: false,
        primary: false,
        secondary: false,
        skill1: false,
        skill2: false,
        interact: false,
        flask: false,
        swipeDir: 0
      };
      this.prevGamepadButtons = [];
      this.gamepadConnected = false;
      this.isTouchDevice =
        ('ontouchstart' in window) ||
        (navigator.maxTouchPoints && navigator.maxTouchPoints > 0) ||
        (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

      this._cacheDOM();
      this._bindEvents();
      this._applySettings();
      this._updateTitleScreen();

      // Start hub preview in background so title screen has live gothic canvas behind it
      if (this.engine && typeof this.engine.startHub === 'function') {
        try {
          this.engine.startHub(this._toEngineMeta());
        } catch (err) {
          console.warn('[ReverenceApp] Background hub init warning:', err);
        }
      }

      this.lastTime = performance.now();
      requestAnimationFrame((t) => this._loop(t));
    }

    _noopSound() {
      return {
        init() {},
        setMuted() {},
        setAmbient() {},
        updateCombatPulse() {},
        play() {}
      };
    }

    _cacheDOM() {
      const $ = (id) => document.getElementById(id);
      this.dom = {
        hudLayer: $('hud-layer'),
        titleScreen: $('title-screen'),
        btnContinueRun: $('btn-continue-run'),
        btnContinueSub: $('btn-continue-sub'),
        btnEnterHub: $('btn-enter-hub'),
        btnTitleSettings: $('btn-title-settings'),
        titleSealBadge: $('title-seal-badge'),
        titleShardsBadge: $('title-shards-badge'),
        titleLoreBadge: $('title-lore-badge'),

        hudSealBadge: $('hud-seal-badge'),
        hudHpFill: $('hud-hp-fill'),
        hudHpRally: $('hud-hp-rally'),
        hudHpTrail: $('hud-hp-trail'),
        hudHpText: $('hud-hp-text'),
        hudCurse: $('hud-curse'),
        hudCurseCount: $('hud-curse-count'),
        hudFlasks: $('hud-flasks'),
        hudVTemper: $('hud-v-temper'),
        hudVAcuity: $('hud-v-acuity'),
        hudVBastion: $('hud-v-bastion'),
        hudShards: $('hud-shards'),
        hudGold: $('hud-gold'),
        hudStreak: $('hud-streak'),
        hudStreakCount: $('hud-streak-count'),
        hudSpeed: $('hud-speed'),

        hudBiomeName: $('hud-biome-name'),
        hudBiomeSub: $('hud-biome-sub'),
        hudBoss: $('hud-boss'),
        hudBossName: $('hud-boss-name'),
        hudBossSub: $('hud-boss-sub'),
        hudBossFill: $('hud-boss-fill'),
        hudToasts: $('hud-toasts'),
        hudProgress: $('hud-progress'),

        btnAutohit: $('btn-autohit'),
        btnMute: $('btn-mute'),
        iconSoundOn: $('icon-sound-on'),
        iconSoundOff: $('icon-sound-off'),
        btnPause: $('btn-pause'),

        hudInteractBanner: $('hud-interact-banner'),
        hudInteractText: $('hud-interact-text'),

        slotPrimary: $('slot-primary'),
        slotPrimaryName: $('slot-primary-name'),
        slotSecondary: $('slot-secondary'),
        slotSecondaryName: $('slot-secondary-name'),
        slotSecondaryCd: $('slot-secondary-cd'),
        slotSkill1: $('slot-skill1'),
        slotSkill1Name: $('slot-skill1-name'),
        slotSkill1Cd: $('slot-skill1-cd'),
        slotSkill2: $('slot-skill2'),
        slotSkill2Name: $('slot-skill2-name'),
        slotSkill2Cd: $('slot-skill2-cd'),
        hudOaths: $('hud-oaths'),

        touchControls: $('touch-controls'),
        vstickZone: $('vstick-zone'),
        vstickNub: $('vstick-nub'),
        tbtnInteract: $('tbtn-interact'),
        tbtnInteractSub: $('tbtn-interact-sub'),
        tbtnFlaskCount: $('tbtn-flask-count'),
        tbtnPrimary: $('tbtn-primary'),
        tbtnSecondary: $('tbtn-secondary'),
        tbtnSecondaryCd: $('tbtn-secondary-cd'),
        tbtnSecondaryFill: $('tbtn-secondary-fill'),
        tbtnDash: $('tbtn-dash'),
        tbtnDashCd: $('tbtn-dash-cd'),
        tbtnDashFill: $('tbtn-dash-fill'),
        tbtnSkill1: $('tbtn-skill1'),
        tbtnSkill1Cd: $('tbtn-skill1-cd'),
        tbtnSkill1Fill: $('tbtn-skill1-fill'),
        tbtnSkill2: $('tbtn-skill2'),
        tbtnSkill2Cd: $('tbtn-skill2-cd'),
        tbtnSkill2Fill: $('tbtn-skill2-fill'),

        modalBackdrop: $('modal-backdrop'),
        modalBox: $('modal-box'),
        modalTitle: $('modal-title'),
        modalSubtitle: $('modal-subtitle'),
        modalCloseBtn: $('modal-close-btn'),
        modalBody: $('modal-body'),
        modalFooter: $('modal-footer')
      };
    }

    _unlockAudio() {
      if (this.sound && typeof this.sound.init === 'function') {
        this.sound.init();
      }
    }

    // ------------------------------------------------------------------------
    // Event Bindings (Keyboard, Multi-Touch, Swipe-to-Dash, Gamepad, Auto-Save)
    // ------------------------------------------------------------------------
    _syncViewport() {
      const vh = (window.visualViewport && window.visualViewport.height) || window.innerHeight || 540;
      document.documentElement.style.setProperty('--app-h', `${Math.round(vh)}px`);
      if (this.renderer && typeof this.renderer.resize === 'function') {
        this.renderer.resize();
        const targetWorldH = 410;
        const viewScale = Math.max(0.62, Math.min(1.45, (this.renderer.h || vh) / targetWorldH));
        this.renderer.viewScale = viewScale;
        this.renderer.worldViewW = (this.renderer.w || window.innerWidth || 960) / viewScale;
        this.renderer.worldViewH = (this.renderer.h || vh) / viewScale;
        if (this.engine && typeof this.engine.setViewportSize === 'function') {
          this.engine.setViewportSize(this.renderer.worldViewW, this.renderer.worldViewH);
        }
      }
    }

    _bindEvents() {
      this._syncViewport();
      window.addEventListener('resize', () => this._syncViewport());
      window.addEventListener('orientationchange', () => {
        setTimeout(() => this._syncViewport(), 80);
        setTimeout(() => this._syncViewport(), 260);
      });
      if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', () => this._syncViewport());
      }

      // Title buttons
      this.dom.btnContinueRun.addEventListener('click', () => {
        this._unlockAudio();
        this.sound.play('ui_tap');
        this.continueSavedRun();
      });

      this.dom.btnEnterHub.addEventListener('click', () => {
        this._unlockAudio();
        this.sound.play('ui_tap');
        this.enterMonumentHub();
      });

      this.dom.btnTitleSettings.addEventListener('click', () => {
        this._unlockAudio();
        this.sound.play('ui_tap');
        this.openModal('settings', { fromTitle: true });
      });

      // Top-Right HUD quick buttons
      this.dom.btnAutohit.addEventListener('click', () => {
        this._unlockAudio();
        this.meta.settings.autoHit = !this.meta.settings.autoHit;
        this._applySettings();
        this.saveMeta();
        this.sound.play('ui_tap');
        this.showToast(this.meta.settings.autoHit ? 'Auto-Hit Assist: ON' : 'Auto-Hit Assist: OFF', 'gold');
      });

      this.dom.btnMute.addEventListener('click', () => {
        this._unlockAudio();
        this.meta.settings.muted = !this.meta.settings.muted;
        this._applySettings();
        this.saveMeta();
      });

      this.dom.btnPause.addEventListener('click', () => {
        this._unlockAudio();
        this.sound.play('ui_tap');
        this.openModal('settings', { fromTitle: false });
      });

      this.dom.hudInteractBanner.addEventListener('click', () => {
        this._unlockAudio();
        this.latched.interact = true;
      });

      this.dom.modalCloseBtn.addEventListener('click', () => {
        this.sound.play('ui_tap');
        this.closeModal();
      });

      // Keyboard
      window.addEventListener('keydown', (e) => {
        const code = e.code;
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
          e.preventDefault();
        }
        this._unlockAudio();

        if (code === 'Escape' || code === 'KeyP') {
          if (this.activeModal) {
            if (this.activeModal.type !== 'run_end' && this.activeModal.type !== 'victory') {
              this.closeModal();
            }
          } else if (this.mode === 'playing') {
            this.openModal('settings', { fromTitle: false });
          }
          return;
        }

        if (this.activeModal || this.mode !== 'playing') return;

        const isFirst = !this.keys.has(code);
        this.keys.add(code);

        if (isFirst) {
          if (code === 'Space' || code === 'KeyW' || code === 'ArrowUp') {
            if (code === 'Space') this.latched.jump = true;
          }
          if (code === 'KeyJ' || code === 'KeyZ') this.latched.primary = true;
          if (code === 'KeyK' || code === 'KeyX') this.latched.secondary = true;
          if (code === 'KeyQ' || code === 'Digit1') this.latched.skill1 = true;
          if (code === 'KeyE' || code === 'Digit2') this.latched.skill2 = true;
          if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyL' || code === 'KeyC') {
            this.latched.dash = true;
          }
          if (code === 'KeyF') this.latched.interact = true;
          if (code === 'KeyH' || code === 'KeyR') this.latched.flask = true;
        }
      }, { passive: false });

      window.addEventListener('keyup', (e) => {
        this.keys.delete(e.code);
      });

      window.addEventListener('blur', () => {
        this.keys.clear();
        this._resetTouchState();
      });

      // Virtual Stick Touch
      this._bindVirtualStick();

      // Action Buttons Multi-Touch (covers Flask on left + all right-hand controls)
      const tbtns = document.querySelectorAll('#touch-controls .dc-btn[data-action]');
      tbtns.forEach((btn) => {
        const action = btn.dataset.action;
        if (!action || !this.touchActions[action]) return;

        const onDown = (e) => {
          e.preventDefault();
          this._unlockAudio();
          this.isTouchDevice = true;
          const list = e.changedTouches ? Array.from(e.changedTouches) : [{ identifier: e.pointerId || 1 }];
          for (const t of list) {
            if (!this.touchActions[action].has(t.identifier)) {
              this.touchActions[action].add(t.identifier);
              this.latched[action] = true;
            }
          }
          btn.classList.add('pressed');
        };

        const onUp = (e) => {
          e.preventDefault();
          const list = e.changedTouches ? Array.from(e.changedTouches) : [{ identifier: e.pointerId || 1 }];
          for (const t of list) {
            this.touchActions[action].delete(t.identifier);
          }
          if (this.touchActions[action].size === 0) {
            btn.classList.remove('pressed');
          }
        };

        btn.addEventListener('touchstart', onDown, { passive: false });
        btn.addEventListener('touchend', onUp, { passive: false });
        btn.addEventListener('touchcancel', onUp, { passive: false });
        btn.addEventListener('mousedown', onDown);
        btn.addEventListener('mouseup', onUp);
        btn.addEventListener('mouseleave', onUp);
      });

      // Canvas Swipe-to-Dash
      this.canvas.addEventListener('touchstart', (e) => {
        if (this.mode !== 'playing' || this.activeModal) return;
        this._unlockAudio();
        if (!this.canvasSwipe.active && e.changedTouches.length > 0) {
          const t = e.changedTouches[0];
          this.canvasSwipe = {
            active: true,
            touchId: t.identifier,
            startX: t.clientX,
            startY: t.clientY,
            startTime: performance.now()
          };
        }
      }, { passive: true });

      this.canvas.addEventListener('touchmove', (e) => {
        if (!this.canvasSwipe.active) return;
        for (const t of Array.from(e.changedTouches)) {
          if (t.identifier === this.canvasSwipe.touchId) {
            const dx = t.clientX - this.canvasSwipe.startX;
            const dy = t.clientY - this.canvasSwipe.startY;
            const dt = performance.now() - this.canvasSwipe.startTime;
            if (dt < 260 && Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.4) {
              this.latched.dash = true;
              this.latched.swipeDir = dx > 0 ? 1 : -1;
              this.canvasSwipe.active = false;
            }
          }
        }
      }, { passive: true });

      const endSwipe = (e) => {
        if (!this.canvasSwipe.active) return;
        for (const t of Array.from(e.changedTouches)) {
          if (t.identifier === this.canvasSwipe.touchId) {
            this.canvasSwipe.active = false;
          }
        }
      };
      this.canvas.addEventListener('touchend', endSwipe, { passive: true });
      this.canvas.addEventListener('touchcancel', endSwipe, { passive: true });

      // Gamepad connect/disconnect
      window.addEventListener('gamepadconnected', () => {
        this.gamepadConnected = true;
        this._updateTouchVisibility();
        this.showToast('Hardware Controller Connected', 'gold');
      });
      window.addEventListener('gamepaddisconnected', () => {
        this.gamepadConnected = false;
        this._updateTouchVisibility();
      });

      // Instant iPhone Safari Auto-Save on backgrounding / tab hide
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          this.saveAll();
        }
      });
      window.addEventListener('pagehide', () => this.saveAll());
      window.addEventListener('beforeunload', () => this.saveAll());
    }

    _bindVirtualStick() {
      const zone = this.dom.vstickZone;
      const nub = this.dom.vstickNub;
      if (!zone || !nub) return;

      const updateStick = (clientX, clientY) => {
        const rect = zone.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const maxR = rect.width * 0.36;
        let dx = clientX - cx;
        let dy = clientY - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > maxR && dist > 0) {
          dx = (dx / dist) * maxR;
          dy = (dy / dist) * maxR;
        }
        this.vstick.x = Math.abs(dx) < 8 ? 0 : dx / maxR;
        this.vstick.y = Math.abs(dy) < 10 ? 0 : dy / maxR;
        nub.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
      };

      const resetStick = () => {
        this.vstick.active = false;
        this.vstick.touchId = null;
        this.vstick.x = 0;
        this.vstick.y = 0;
        nub.style.transform = 'translate3d(0, 0, 0)';
      };

      zone.addEventListener('touchstart', (e) => {
        e.preventDefault();
        this._unlockAudio();
        if (!this.vstick.active && e.changedTouches.length > 0) {
          const t = e.changedTouches[0];
          this.vstick.active = true;
          this.vstick.touchId = t.identifier;
          updateStick(t.clientX, t.clientY);
        }
      }, { passive: false });

      zone.addEventListener('touchmove', (e) => {
        e.preventDefault();
        if (!this.vstick.active) return;
        for (const t of Array.from(e.changedTouches)) {
          if (t.identifier === this.vstick.touchId) {
            updateStick(t.clientX, t.clientY);
          }
        }
      }, { passive: false });

      const onEnd = (e) => {
        e.preventDefault();
        if (!this.vstick.active) return;
        for (const t of Array.from(e.changedTouches)) {
          if (t.identifier === this.vstick.touchId) {
            resetStick();
          }
        }
      };

      zone.addEventListener('touchend', onEnd, { passive: false });
      zone.addEventListener('touchcancel', onEnd, { passive: false });

      // Mouse fallback for desktop testing of virtual stick
      let mouseDown = false;
      zone.addEventListener('mousedown', (e) => {
        mouseDown = true;
        this.vstick.active = true;
        updateStick(e.clientX, e.clientY);
      });
      window.addEventListener('mousemove', (e) => {
        if (mouseDown) updateStick(e.clientX, e.clientY);
      });
      window.addEventListener('mouseup', () => {
        if (mouseDown) {
          mouseDown = false;
          resetStick();
        }
      });
    }

    _resetTouchState() {
      this.vstick.active = false;
      this.vstick.touchId = null;
      this.vstick.x = 0;
      this.vstick.y = 0;
      if (this.dom.vstickNub) this.dom.vstickNub.style.transform = 'translate3d(0, 0, 0)';
      for (const k of Object.keys(this.touchActions)) {
        this.touchActions[k].clear();
      }
      document.querySelectorAll('#touch-controls .dc-btn.pressed').forEach(b => b.classList.remove('pressed'));
    }

    // ------------------------------------------------------------------------
    // Settings & Persistence
    // ------------------------------------------------------------------------
    _toEngineMeta() {
      const m = this.meta;
      const mu = m.metaUpgrades || {};
      return {
        emberShards: m.emberShards || 0,
        maxSealUnlocked: m.maxSealTier || 0,
        selectedSeal: m.activeSealTier || 0,
        unlockedStances: (m.unlockedStances || ['vigilant_edge']).slice(),
        unlockedSecondaries: (m.unlockedRelics || ['aegis_shield']).slice(),
        unlockedSkills: (m.unlockedSkills || ['tolling_bell']).slice(),
        unlockedCosmetics: m.unlockedCosmetics,
        cosmetics: Object.assign({}, m.equippedCosmetics),
        upgrades: {
          flask_charges: Math.min(4, 1 + (mu.flask_charges || 0)),
          starting_gold: mu.starting_gold || 0,
          relic_quality: mu.relic_quality || 0,
          virtue_start: mu.virtue_start || 0,
          shatter_mastery: mu.shatter_mastery || 0
        },
        discoveredLore: (m.discoveredLore || []).slice()
      };
    }

    _applySettings() {
      const s = this.meta.settings;
      document.documentElement.style.setProperty('--touch-opacity', String(s.touchOpacity));
      document.documentElement.style.setProperty('--touch-scale', String(s.touchScale));

      if (this.sound && typeof this.sound.setMuted === 'function') {
        this.sound.setMuted(!!s.muted);
      }
      if (this.engine && typeof this.engine.setSettings === 'function') {
        this.engine.setSettings({
          autoHit: !!s.autoHit,
          enemyDamageScale: Number(s.enemyDamageScale) || 1.0
        });
      }
      this.dom.btnMute.setAttribute('aria-pressed', String(!!s.muted));
      this.dom.iconSoundOn.classList.toggle('hidden', !!s.muted);
      this.dom.iconSoundOff.classList.toggle('hidden', !s.muted);

      this.dom.btnAutohit.classList.toggle('active', !!s.autoHit);
      this.dom.btnAutohit.setAttribute('aria-pressed', String(!!s.autoHit));

      this._updateTouchVisibility();
    }

    _updateTouchVisibility() {
      const mode = this.meta.settings.touchMode;
      let show = false;
      if (mode === 'on') show = true;
      else if (mode === 'off') show = false;
      else show = this.isTouchDevice && !this.gamepadConnected;
      this.dom.touchControls.classList.toggle('hidden', !show || this.mode !== 'playing');
    }

    saveMeta() {
      storageSet(STORAGE_META_KEY, this.meta);
    }

    saveRun() {
      if (!this.engine || this.mode !== 'playing') return;
      if (typeof this.engine.exportRunState !== 'function') return;
      const runState = this.engine.exportRunState();
      if (runState && (runState.biomeId || runState.inRun)) {
        this.savedRun = runState;
        storageSet(STORAGE_RUN_KEY, runState);
      } else {
        this.savedRun = null;
        storageRemove(STORAGE_RUN_KEY);
      }
    }

    saveAll() {
      this.saveMeta();
      this.saveRun();
    }

    // ------------------------------------------------------------------------
    // Title Screen & Session Transitions
    // ------------------------------------------------------------------------
    _updateTitleScreen() {
      const totalLore = (window.REV.DATA && window.REV.DATA.LORE_TABLETS) ? window.REV.DATA.LORE_TABLETS.length : 12;
      this.dom.titleSealBadge.textContent = `Seal Tier ${this.meta.activeSealTier}S`;
      this.dom.titleShardsBadge.textContent = `${this.meta.emberShards} Ember Shards`;
      this.dom.titleLoreBadge.textContent = `${this.meta.discoveredLore.length} / ${totalLore} Tablets`;

      this.savedRun = storageGet(STORAGE_RUN_KEY);
      if (this.savedRun && this.savedRun.biomeId) {
        const biomeObj = window.REV.DATA && window.REV.DATA.BIOMES && window.REV.DATA.BIOMES[this.savedRun.biomeId];
        const bName = biomeObj ? biomeObj.name : this.savedRun.biomeId;
        this.dom.btnContinueRun.classList.remove('hidden');
        this.dom.btnContinueSub.textContent = `${bName} • ${this.savedRun.sealTier || 0}S`;
      } else {
        this.dom.btnContinueRun.classList.add('hidden');
      }
    }

    enterMonumentHub() {
      this.mode = 'playing';
      this.dom.titleScreen.classList.add('hidden');
      this.dom.hudLayer.classList.remove('hidden');
      this._updateTouchVisibility();
      if (this.engine && typeof this.engine.startHub === 'function') {
        this.engine.startHub(this._toEngineMeta());
      }
      this.saveMeta();
    }

    continueSavedRun() {
      if (!this.savedRun || !this.engine || typeof this.engine.loadRunState !== 'function') {
        this.enterMonumentHub();
        return;
      }
      this.mode = 'playing';
      this.dom.titleScreen.classList.add('hidden');
      this.dom.hudLayer.classList.remove('hidden');
      this._updateTouchVisibility();
      this.engine.loadRunState(this.savedRun, this._toEngineMeta());
      this.showToast('Run Restored from Auto-Save', 'gold');
    }

    returnToTitle() {
      this.saveAll();
      this.closeModal();
      this.mode = 'title';
      this.dom.hudLayer.classList.add('hidden');
      this.dom.touchControls.classList.add('hidden');
      this.dom.titleScreen.classList.remove('hidden');
      this._updateTitleScreen();
    }

    // ------------------------------------------------------------------------
    // Unified Input Polling (Keyboard + Multi-Touch + Gamepad)
    // ------------------------------------------------------------------------
    _pollInput() {
      let moveX = 0;
      let moveY = 0;

      // Keyboard
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveY -= 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveY += 1;

      // Virtual stick
      if (Math.abs(this.vstick.x) > Math.abs(moveX)) moveX = this.vstick.x;
      if (Math.abs(this.vstick.y) > Math.abs(moveY)) moveY = this.vstick.y;

      // Swipe direction override for dash frame
      if (this.latched.swipeDir !== 0) {
        moveX = this.latched.swipeDir;
      }

      // Gamepad polling
      let gpJump = false, gpDash = false, gpPrimary = false, gpSecondary = false;
      let gpSkill1 = false, gpSkill2 = false, gpFlask = false, gpInteract = false;

      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = pads && Array.from(pads).find(p => p && p.connected);
      if (pad) {
        if (!this.gamepadConnected) {
          this.gamepadConnected = true;
          this._updateTouchVisibility();
        }
        const ax0 = Math.abs(pad.axes[0] || 0) > 0.22 ? pad.axes[0] : 0;
        const ax1 = Math.abs(pad.axes[1] || 0) > 0.22 ? pad.axes[1] : 0;
        if (Math.abs(ax0) > Math.abs(moveX)) moveX = ax0;
        if (Math.abs(ax1) > Math.abs(moveY)) moveY = ax1;

        const b = (i) => !!(pad.buttons[i] && pad.buttons[i].pressed);
        const edge = (i) => b(i) && !this.prevGamepadButtons[i];

        if (b(14)) moveX = -1;
        if (b(15)) moveX = 1;
        if (b(12)) moveY = -1;
        if (b(13)) moveY = 1;

        gpJump = b(0);
        gpDash = b(1) || b(7);
        gpPrimary = b(2);
        gpSecondary = b(3);
        gpSkill1 = b(4);
        gpSkill2 = b(5);
        gpFlask = b(6);
        gpInteract = b(12);

        if (edge(0)) this.latched.jump = true;
        if (edge(1) || edge(7)) this.latched.dash = true;
        if (edge(2)) this.latched.primary = true;
        if (edge(3)) this.latched.secondary = true;
        if (edge(4)) this.latched.skill1 = true;
        if (edge(5)) this.latched.skill2 = true;
        if (edge(6)) this.latched.flask = true;
        if (edge(12) && this.interactPrompt) this.latched.interact = true;
        if (edge(9) && this.mode === 'playing' && !this.activeModal) {
          this.openModal('settings', { fromTitle: false });
        }

        this.prevGamepadButtons = pad.buttons.map(btn => !!btn.pressed);
      }

      const input = {
        moveX: Math.max(-1, Math.min(1, moveX)),
        moveY: Math.max(-1, Math.min(1, moveY)),
        left: moveX < -0.25,
        right: moveX > 0.25,
        up: moveY < -0.35,
        down: moveY > 0.45,
        jump: this.keys.has('Space') || this.touchActions.jump.size > 0 || gpJump,
        jumpPressed: this.latched.jump,
        dash: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('KeyL') || this.touchActions.dash.size > 0 || gpDash,
        dashPressed: this.latched.dash,
        primary: this.keys.has('KeyJ') || this.keys.has('KeyZ') || this.touchActions.primary.size > 0 || gpPrimary,
        primaryPressed: this.latched.primary,
        secondary: this.keys.has('KeyK') || this.keys.has('KeyX') || this.touchActions.secondary.size > 0 || gpSecondary,
        secondaryPressed: this.latched.secondary,
        skill1: this.keys.has('KeyQ') || this.keys.has('Digit1') || this.touchActions.skill1.size > 0 || gpSkill1,
        skill1Pressed: this.latched.skill1,
        skill2: this.keys.has('KeyE') || this.keys.has('Digit2') || this.touchActions.skill2.size > 0 || gpSkill2,
        skill2Pressed: this.latched.skill2,
        interact: this.keys.has('KeyF') || this.touchActions.interact.size > 0 || gpInteract,
        interactPressed: this.latched.interact,
        flask: this.keys.has('KeyH') || this.keys.has('KeyR') || this.touchActions.flask.size > 0 || gpFlask,
        flaskPressed: this.latched.flask,
        autoHit: !!this.meta.settings.autoHit,
        enemyDamageScale: Number(this.meta.settings.enemyDamageScale) || 1.0
      };

      // Clear single-frame latched edges
      this.latched.jump = false;
      this.latched.dash = false;
      this.latched.primary = false;
      this.latched.secondary = false;
      this.latched.skill1 = false;
      this.latched.skill2 = false;
      this.latched.interact = false;
      this.latched.flask = false;
      this.latched.swipeDir = 0;

      return input;
    }

    // ------------------------------------------------------------------------
    // Main requestAnimationFrame Loop
    // ------------------------------------------------------------------------
    _loop(now) {
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;

      if (this.engine) {
        if (this.renderer && this.renderer.worldViewW && typeof this.engine.setViewportSize === 'function') {
          this.engine.setViewportSize(this.renderer.worldViewW, this.renderer.worldViewH);
        }
        if (this.mode === 'playing' && !this.activeModal) {
          const input = this._pollInput();
          this.engine.step(dt, input);
        } else {
          // Clear latched inputs while paused/title so nothing fires on resume
          this.latched.jump = this.latched.dash = this.latched.primary = false;
          this.latched.secondary = this.latched.skill1 = this.latched.skill2 = false;
          this.latched.interact = this.latched.flask = false;
        }

        const state = this.engine.getState();
        if (this.renderer && state) {
          this.renderer.render(state, dt);
        }

        if (this.mode === 'playing' && state) {
          this.hudTick += dt;
          if (this.hudTick >= 0.05) {
            this.hudTick = 0;
            this._updateHUD(state);
          }

          // Auto-save whenever biome changes
          const curBiomeId = state.biome && state.biome.id;
          if (curBiomeId && curBiomeId !== this.lastBiomeId) {
            this.lastBiomeId = curBiomeId;
            if (this.sound && typeof this.sound.setAmbient === 'function') {
              this.sound.setAmbient(state.biome.ambientType || 'wind', 0.6);
            }
            this.saveAll();
          }
        }
      }

      requestAnimationFrame((t) => this._loop(t));
    }

    // ------------------------------------------------------------------------
    // HUD & Minimap Updates
    // ------------------------------------------------------------------------
    _updateHUD(state) {
      const p = state.player || {};
      const hp = Math.max(0, Math.ceil(p.hp || 0));
      const maxHp = Math.max(1, Math.ceil(p.maxHp || 100));
      const pct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
      const rallyVal = p.rallyHp != null ? p.rallyHp : hp;
      const rallyPct = Math.max(pct, Math.min(100, (rallyVal / maxHp) * 100));

      this.dom.hudHpFill.style.width = `${pct}%`;
      if (this.dom.hudHpRally) {
        this.dom.hudHpRally.style.width = `${rallyPct}%`;
      }
      if (pct < this.hpTrailPct) {
        this.hpTrailPct += (pct - this.hpTrailPct) * 0.25;
      } else {
        this.hpTrailPct = pct;
      }
      this.dom.hudHpTrail.style.width = `${this.hpTrailPct}%`;
      this.dom.hudHpText.textContent = `${hp} / ${maxHp}`;

      const sealTier = state.sealTier != null ? state.sealTier : this.meta.activeSealTier;
      this.dom.hudSealBadge.textContent = `${sealTier}S`;

      // Curse Seal
      const curseKills = p.curseKills || 0;
      this.dom.hudCurse.classList.toggle('hidden', curseKills <= 0);
      if (curseKills > 0) this.dom.hudCurseCount.textContent = String(curseKills);

      // Flasks
      const maxFlask = Math.max(1, p.maxFlasks || 1);
      const curFlask = Math.max(0, p.flasks || 0);
      if (this.dom.hudFlasks.childElementCount !== maxFlask) {
        this.dom.hudFlasks.innerHTML = '';
        for (let i = 0; i < maxFlask; i++) {
          const pip = document.createElement('span');
          pip.className = 'flask-pip';
          this.dom.hudFlasks.appendChild(pip);
        }
      }
      Array.from(this.dom.hudFlasks.children).forEach((el, idx) => {
        el.classList.toggle('filled', idx < curFlask);
      });
      this.dom.tbtnFlaskCount.textContent = String(curFlask);

      // Virtues
      const v = p.virtues || { temper: 1, acuity: 1, bastion: 1 };
      this.dom.hudVTemper.textContent = String(v.temper || 1);
      this.dom.hudVAcuity.textContent = String(v.acuity || 1);
      this.dom.hudVBastion.textContent = String(v.bastion || 1);

      // Currencies
      const carriedShards = p.emberShards != null ? p.emberShards : (state.runShards || 0);
      this.dom.hudShards.textContent = String(carriedShards);
      this.dom.hudGold.textContent = String(p.gold != null ? p.gold : 0);

      // Dead Cells No-Hit Kill Streak & Speed Boost HUD
      const ks = p.killStreak || 0;
      if (this.dom.hudStreak) {
        this.dom.hudStreak.classList.toggle('hidden', ks <= 0);
        this.dom.hudStreak.classList.toggle('streak-gold', ks >= 15);
        if (this.dom.hudStreakCount) this.dom.hudStreakCount.textContent = String(ks);
      }
      if (this.dom.hudSpeed) {
        this.dom.hudSpeed.classList.toggle('hidden', !(p.speedBoostTimer > 0));
      }

      // Biome Banner
      if (state.biome) {
        this.dom.hudBiomeName.textContent = state.biome.name || 'Iron Citadel';
        this.dom.hudBiomeSub.textContent = state.biome.tier === 0 ? 'Hub' : `Tier ${state.biome.tier}`;
      }

      // Boss Bar
      const boss = state.boss;
      if (boss && !boss.dead && boss.hp > 0) {
        this.dom.hudBoss.classList.remove('hidden');
        this.dom.hudBossName.textContent = (boss.name || 'CITADEL TITAN').toUpperCase();
        this.dom.hudBossSub.textContent = boss.subtitle || (boss.phase ? `Phase ${boss.phase}` : 'Boss');
        const bpct = Math.max(0, Math.min(100, (boss.hp / Math.max(1, boss.maxHp)) * 100));
        this.dom.hudBossFill.style.width = `${bpct}%`;
      } else {
        this.dom.hudBoss.classList.add('hidden');
      }

      // Loadout & Cooldowns (supports both world_combat.js direct fields and nested loadout/cooldowns)
      const loadout = p.loadout || {};
      const primary = p.primary || loadout.primary;
      const secondary = p.secondary || loadout.secondary;
      const skill1 = (Array.isArray(p.skills) ? p.skills[0] : null) || loadout.skill1;
      const skill2 = (Array.isArray(p.skills) ? p.skills[1] : null) || loadout.skill2;

      this.dom.slotPrimaryName.textContent = (primary && primary.name) || 'Vigilant Edge';
      this.dom.slotSecondaryName.textContent = (secondary && secondary.name) || 'None';
      this.dom.slotSkill1Name.textContent = (skill1 && skill1.name) || 'Empty';
      this.dom.slotSkill2Name.textContent = (skill2 && skill2.name) || 'Empty';

      // Apply Dead Cells Virtue tint borders (Red Temper / Purple Acuity / Green Bastion)
      this._applyVirtueTint(this.dom.slotPrimary, primary);
      this._applyVirtueTint(this.dom.slotSecondary, secondary);
      this._applyVirtueTint(this.dom.slotSkill1, skill1);
      this._applyVirtueTint(this.dom.slotSkill2, skill2);
      this._applyVirtueTint(this.dom.tbtnPrimary, primary);
      this._applyVirtueTint(this.dom.tbtnSecondary, secondary);
      this._applyVirtueTint(this.dom.tbtnSkill1, skill1);
      this._applyVirtueTint(this.dom.tbtnSkill2, skill2);

      const cds = p.cooldowns || {};
      const dashCd = p.dashCooldown || 0;
      const dashMax = p.dashCooldownMax || 0.42;
      const secCd = p.secondaryCooldown != null ? p.secondaryCooldown : (cds.secondary || 0);
      const secMax = (secondary && secondary.cooldown) || 1.2;
      const sk1Cd = (Array.isArray(p.skillCooldowns) && p.skillCooldowns[0] != null) ? p.skillCooldowns[0] : (cds.skill1 || 0);
      const sk1Max = (skill1 && skill1.cooldown) || 6;
      const sk2Cd = (Array.isArray(p.skillCooldowns) && p.skillCooldowns[1] != null) ? p.skillCooldowns[1] : (cds.skill2 || 0);
      const sk2Max = (skill2 && skill2.cooldown) || 6;

      this._setCooldownUI(null, this.dom.tbtnDash, this.dom.tbtnDashCd, this.dom.tbtnDashFill, dashCd, dashMax, true);
      this._setCooldownUI(this.dom.slotSecondaryCd, this.dom.tbtnSecondary, this.dom.tbtnSecondaryCd, this.dom.tbtnSecondaryFill, secCd, secMax, false);
      this._setCooldownUI(this.dom.slotSkill1Cd, this.dom.tbtnSkill1, this.dom.tbtnSkill1Cd, this.dom.tbtnSkill1Fill, sk1Cd, sk1Max, false);
      this._setCooldownUI(this.dom.slotSkill2Cd, this.dom.tbtnSkill2, this.dom.tbtnSkill2Cd, this.dom.tbtnSkill2Fill, sk2Cd, sk2Max, false);

      // Oath Perks pips
      const oaths = p.oathPerks || [];
      if (this.dom.hudOaths.dataset.sig !== oaths.join(',')) {
        this.dom.hudOaths.dataset.sig = oaths.join(',');
        this.dom.hudOaths.innerHTML = '';
        const perksMap = (window.REV.DATA && window.REV.DATA.PERKS_BY_ID) || {};
        oaths.forEach((id) => {
          const perk = perksMap[id];
          const pip = document.createElement('span');
          pip.className = `oath-pip ${perk ? 'v-' + perk.virtue : ''}`;
          pip.title = perk ? `${perk.name}: ${perk.desc}` : id;
          this.dom.hudOaths.appendChild(pip);
        });
      }

      // Progress text (enemies remaining)
      const enemies = state.enemies || [];
      const alive = enemies.filter(e => !e.dead && e.hp > 0).length;
      const total = enemies.length;
      this.dom.hudProgress.textContent = total > 0 ? `Foes: ${alive}/${total}` : 'Sanctuary';

      // Minimap
      this._renderMinimap(state);
    }

    _applyVirtueTint(el, item) {
      if (!el) return;
      el.classList.remove('v-temper', 'v-acuity', 'v-bastion');
      const v = item && Array.isArray(item.virtues) && item.virtues[0];
      if (v === 'temper' || v === 'acuity' || v === 'bastion') {
        el.classList.add(`v-${v}`);
      }
    }

    _setCooldownUI(slotEl, touchBtnEl, touchCdTextEl, touchFillEl, sec, maxSec, hideShortText) {
      if (sec > 0.04) {
        const pct = Math.max(0, Math.min(100, (sec / Math.max(0.05, maxSec || 1)) * 100));
        const txt = sec >= 10 ? `${Math.ceil(sec)}` : `${sec.toFixed(1)}`;
        if (slotEl) {
          slotEl.textContent = `${txt}s`;
          slotEl.classList.add('cooling');
        }
        if (touchBtnEl) touchBtnEl.classList.add('cooling');
        if (touchFillEl) touchFillEl.style.setProperty('--cd-pct', pct.toFixed(1));
        if (touchCdTextEl) touchCdTextEl.textContent = (hideShortText && sec < 0.5) ? '' : txt;
      } else {
        if (slotEl) slotEl.classList.remove('cooling');
        if (touchBtnEl) touchBtnEl.classList.remove('cooling');
        if (touchFillEl) touchFillEl.style.setProperty('--cd-pct', '0');
        if (touchCdTextEl) touchCdTextEl.textContent = '';
      }
    }

    _renderMinimap(state) {
      const ctx = this.minimapCtx;
      if (!ctx || !state.world) return;
      const cw = this.minimapCanvas.width;
      const ch = this.minimapCanvas.height;
      ctx.clearRect(0, 0, cw, ch);

      const tileSize = state.world.tileSize || 32;
      const w = state.world.width || ((state.world.cols || 75) * tileSize);
      const h = state.world.height || ((state.world.rows || 25) * tileSize);
      const sx = cw / Math.max(1, w);
      const sy = ch / Math.max(1, h);

      // Platforms or Tile grid
      ctx.fillStyle = 'rgba(130, 145, 175, 0.45)';
      const plats = state.world.platforms || state.world.solids;
      if (Array.isArray(plats) && plats.length > 0) {
        for (let i = 0; i < plats.length; i++) {
          const pl = plats[i];
          ctx.fillRect(pl.x * sx, pl.y * sy, Math.max(1.5, pl.w * sx), Math.max(1.5, pl.h * sy));
        }
      } else if (Array.isArray(state.world.tiles)) {
        const tiles = state.world.tiles;
        const rows = state.world.rows || tiles.length;
        const cols = state.world.cols || (tiles[0] ? tiles[0].length : 0);
        const tw = Math.max(1, tileSize * sx);
        const th = Math.max(1, tileSize * sy);
        for (let r = 0; r < rows; r++) {
          const row = tiles[r];
          if (!row) continue;
          for (let c = 0; c < cols; c++) {
            const t = row[c];
            if (t === 1 || t === 2 || t === 4) {
              ctx.fillRect(c * tileSize * sx, r * tileSize * sy, tw, th);
            }
          }
        }
      }

      // Interactables
      const inters = state.interactables || [];
      for (let i = 0; i < inters.length; i++) {
        const it = inters[i];
        if (it.used) continue;
        const k = it.kind || it.type || '';
        ctx.fillStyle = (k === 'biome_exit' || k === 'exit_gate' || k === 'citadel_gate') ? '#f3d48c' : '#5bd4ff';
        ctx.fillRect(it.x * sx - 1.5, it.y * sy - 2, 3, 3);
      }

      // Enemies
      ctx.fillStyle = '#e04b4b';
      const enemies = state.enemies || [];
      for (let i = 0; i < enemies.length; i++) {
        const en = enemies[i];
        if (en.dead || en.hp <= 0) continue;
        ctx.fillRect(en.x * sx - 1, en.y * sy - 1, 2.2, 2.2);
      }

      // Player
      if (state.player) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(state.player.x * sx - 2, state.player.y * sy - 2, 4, 4);
      }
    }

    // ------------------------------------------------------------------------
    // Engine -> UI Event Handler
    // ------------------------------------------------------------------------
    onUIEvent(type, payload) {
      switch (type) {
        case 'interact_prompt':
          this.interactPrompt = payload || null;
          if (payload && payload.label) {
            this.dom.hudInteractBanner.classList.remove('hidden');
            this.dom.hudInteractText.textContent = payload.label;
            this.dom.tbtnInteract.classList.remove('hidden');
            this.dom.tbtnInteractSub.textContent = payload.shortLabel || 'USE';
          } else {
            this.dom.hudInteractBanner.classList.add('hidden');
            this.dom.tbtnInteract.classList.add('hidden');
          }
          break;

        case 'toast':
          this.showToast(
            typeof payload === 'string' ? payload : (payload && payload.text) || '',
            payload && payload.kind
          );
          break;

        case 'open_modal':
          if (payload && payload.type) {
            this.openModal(payload.type, payload);
          }
          break;

        case 'save_request':
          if (payload && payload.meta) {
            this.meta = mergeMetaSave(payload.meta);
          }
          this.saveAll();
          break;

        case 'run_end':
          this.savedRun = null;
          storageRemove(STORAGE_RUN_KEY);
          if (payload && payload.meta) this.meta = mergeMetaSave(payload.meta);
          this.saveMeta();
          this.openModal('run_end', payload || {});
          break;

        case 'victory':
          this.savedRun = null;
          storageRemove(STORAGE_RUN_KEY);
          if (payload && payload.meta) this.meta = mergeMetaSave(payload.meta);
          if (payload && typeof payload.shardsBanked === 'number' && payload.shardsBanked > 0) {
            this.meta.emberShards = (this.meta.emberShards || 0) + payload.shardsBanked;
          }
          if (payload && typeof payload.unlockedSeal === 'number' && payload.unlockedSeal > (this.meta.maxSealTier || 0)) {
            this.meta.maxSealTier = payload.unlockedSeal;
          }
          this.saveMeta();
          this.openModal('victory', payload || {});
          break;

        default:
          break;
      }
    }

    showToast(text, kind) {
      if (!text) return;
      const el = document.createElement('div');
      el.className = `toast-item ${kind === 'gold' ? 'toast-gold' : kind === 'danger' ? 'toast-danger' : ''}`;
      el.textContent = text;
      this.dom.hudToasts.appendChild(el);
      while (this.dom.hudToasts.children.length > 3) {
        this.dom.hudToasts.removeChild(this.dom.hudToasts.firstChild);
      }
      setTimeout(() => {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 2800);
    }

    // ------------------------------------------------------------------------
    // Modal System
    // ------------------------------------------------------------------------
    openModal(type, payload) {
      this._stopSwordPreview();
      this.activeModal = { type, payload: payload || {} };
      this.dom.modalBody.innerHTML = '';
      this.dom.modalFooter.innerHTML = '';
      this.dom.modalBackdrop.classList.remove('hidden');

      const closable = type !== 'run_end' && type !== 'victory';
      this.dom.modalCloseBtn.classList.toggle('hidden', !closable);

      switch (type) {
        case 'forge':
          this._renderForgeModal();
          break;
        case 'virtue_pick':
          this._renderVirtueModal(payload);
          break;
        case 'relic_pickup':
          this._renderRelicModal(payload);
          break;
        case 'grand_forge':
          this._renderGrandForgeModal(payload);
          break;
        case 'oath_stone':
          this._renderOathStoneModal(payload);
          break;
        case 'reforge_anvil':
          this._renderReforgeAnvilModal(payload);
          break;
        case 'biome_exit':
          this._renderBiomeExitModal(payload);
          break;
        case 'seal_select':
          this._renderSealSelectModal();
          break;
        case 'lore_tablet':
          this._renderLoreModal(payload);
          break;
        case 'settings':
          this._renderSettingsModal(payload);
          break;
        case 'run_end':
        case 'victory':
          this._renderSummaryModal(type, payload);
          break;
        default:
          this.dom.modalTitle.textContent = 'Citadel Notice';
          this.dom.modalSubtitle.textContent = '';
          this.dom.modalBody.innerHTML = '<p class="card-desc">No action available.</p>';
          this._addFooterBtn('Close', 'btn-gold', () => this.closeModal());
      }
    }

    closeModal(skipEngineCancel) {
      const prev = this.activeModal;
      this._stopSwordPreview();
      this.activeModal = null;
      this.dom.modalBackdrop.classList.add('hidden');
      if (!skipEngineCancel && prev && prev.type !== 'settings' && prev.type !== 'run_end' && prev.type !== 'victory') {
        if (this.engine && typeof this.engine.applyModalChoice === 'function') {
          this.engine.applyModalChoice(prev.type, { cancel: true });
        }
      }
      this.saveAll();
    }

    _commitChoice(type, choice, closeAfter) {
      this.sound.play('ui_tap');
      const prevModal = this.activeModal;
      if (this.engine && typeof this.engine.applyModalChoice === 'function') {
        this.engine.applyModalChoice(type, choice);
      }
      this.saveAll();
      if (closeAfter !== false && this.activeModal === prevModal) {
        this.closeModal(true);
      }
    }

    _addFooterBtn(label, cls, onClick) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `btn-forge btn-sm ${cls || ''}`;
      btn.textContent = label;
      btn.addEventListener('click', onClick);
      this.dom.modalFooter.appendChild(btn);
      return btn;
    }

    // 1. Modular Sword Forge Modal
    _renderForgeModal() {
      this._stopSwordPreview();
      this.dom.modalBody.innerHTML = '';
      this.dom.modalFooter.innerHTML = '';

      const D = window.REV.DATA || {};
      const C = D.COSMETICS || {};
      const tabs = [
        { key: 'blades', equipKey: 'blade', label: 'Blade Profile' },
        { key: 'guards', equipKey: 'guard', label: 'Crossguard' },
        { key: 'metals', equipKey: 'metal', label: 'Metal & Patina' },
        { key: 'ribbons', equipKey: 'ribbon', label: 'Pommel Ribbon' },
        { key: 'trails', equipKey: 'trail', label: 'Slash Trail' }
      ];

      this.dom.modalTitle.textContent = 'The Forge of Reverence';
      this.dom.modalSubtitle.textContent = `Banked Ember Shards: ${this.meta.emberShards} • 100% Cosmetic`;

      const previewWrap = document.createElement('div');
      previewWrap.className = 'forge-preview-wrap';
      const pCanvas = document.createElement('canvas');
      pCanvas.id = 'sword-preview-canvas';
      pCanvas.width = 340;
      pCanvas.height = 150;
      previewWrap.appendChild(pCanvas);
      this.dom.modalBody.appendChild(previewWrap);

      const tabRow = document.createElement('div');
      tabRow.className = 'tab-row';
      tabs.forEach((t) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `tab-btn ${this.swordPreviewTab === t.key ? 'active' : ''}`;
        b.textContent = t.label;
        b.addEventListener('click', () => {
          this.sound.play('ui_tap');
          this.swordPreviewTab = t.key;
          this._renderForgeModal();
        });
        tabRow.appendChild(b);
      });
      this.dom.modalBody.appendChild(tabRow);

      const activeTab = tabs.find(t => t.key === this.swordPreviewTab) || tabs[0];
      const items = C[activeTab.key] || [];
      const unlocked = this.meta.unlockedCosmetics[activeTab.key] || [];
      const equippedId = this.meta.equippedCosmetics[activeTab.equipKey];

      const grid = document.createElement('div');
      grid.className = 'card-grid';

      items.forEach((item) => {
        const isUnlocked = unlocked.includes(item.id) || !item.unlockCost;
        const isEquipped = equippedId === item.id;
        const card = document.createElement('div');
        card.className = `forge-card ${isEquipped ? 'equipped' : ''}`;

        const title = document.createElement('div');
        title.className = 'card-title';
        title.textContent = item.name;
        card.appendChild(title);

        const stat = document.createElement('div');
        stat.className = 'card-stat';
        stat.textContent = isEquipped ? 'EQUIPPED' : isUnlocked ? 'Unlocked' : `Cost: ${item.unlockCost} Ember Shards`;
        card.appendChild(stat);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `btn-forge btn-sm ${isEquipped ? 'btn-ghost' : isUnlocked ? 'btn-primary' : 'btn-gold'}`;
        btn.textContent = isEquipped ? 'Equipped' : isUnlocked ? 'Equip' : `Forge (${item.unlockCost})`;
        btn.disabled = isEquipped || (!isUnlocked && this.meta.emberShards < item.unlockCost);
        btn.addEventListener('click', () => {
          if (!isUnlocked) {
            if (this.meta.emberShards < item.unlockCost) return;
            this.meta.emberShards -= item.unlockCost;
            if (!this.meta.unlockedCosmetics[activeTab.key].includes(item.id)) {
              this.meta.unlockedCosmetics[activeTab.key].push(item.id);
            }
            this.sound.play('recruit');
          } else {
            this.sound.play('ui_tap');
          }
          this.meta.equippedCosmetics[activeTab.equipKey] = item.id;
          this._commitChoice('forge', { cosmetics: Object.assign({}, this.meta.equippedCosmetics), meta: this._toEngineMeta() }, false);
          this._renderForgeModal();
        });
        card.appendChild(btn);
        grid.appendChild(card);
      });

      this.dom.modalBody.appendChild(grid);
      this._addFooterBtn('Done', 'btn-gold', () => this.closeModal());

      // Start live animated sword preview
      this._startSwordPreview(pCanvas);
    }

    _startSwordPreview(canvas) {
      this._stopSwordPreview();
      const ctx = canvas.getContext('2d');
      const start = performance.now();
      const tick = (now) => {
        if (!this.activeModal || this.activeModal.type !== 'forge') return;
        const t = (now - start) / 1000;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (this.renderer && typeof this.renderer.renderSwordPreview === 'function') {
          this.renderer.renderSwordPreview(ctx, canvas.width * 0.5, canvas.height * 0.55, 2.2, this.meta.equippedCosmetics, t);
        }
        this.swordPreviewRaf = requestAnimationFrame(tick);
      };
      this.swordPreviewRaf = requestAnimationFrame(tick);
    }

    _stopSwordPreview() {
      if (this.swordPreviewRaf) {
        cancelAnimationFrame(this.swordPreviewRaf);
        this.swordPreviewRaf = 0;
      }
    }

    // 2. Virtue Pedestal Modal
    _renderVirtueModal(payload) {
      this.dom.modalBody.innerHTML = '';
      this.dom.modalFooter.innerHTML = '';

      const state = this.engine ? this.engine.getState() : null;
      const v = (state && state.player && state.player.virtues) || (payload && payload.virtues) || { temper: 1, acuity: 1, bastion: 1 };
      const maxHp = (state && state.player && state.player.maxHp) || (payload && payload.maxHp) || 100;

      this.dom.modalTitle.textContent = 'Virtue Pedestal';
      this.dom.modalSubtitle.textContent = 'Inscribe a Virtue to gain +15% compounding damage & Integrity.';

      const defs = [
        { key: 'temper', name: 'Temper', color: 'card-temper', hpGain: 28, desc: 'Relentless offense, fast melee combos, Cinder & Fracture scaling.' },
        { key: 'acuity', name: 'Acuity', color: 'card-acuity', hpGain: 22, desc: 'Ranged relics, deployable constructs, Voltaic lightning & mobility.' },
        { key: 'bastion', name: 'Bastion', color: 'card-bastion', hpGain: 45, desc: 'Heavy impacts, shields, parries, Quench shatter & high Integrity.' }
      ];

      const grid = document.createElement('div');
      grid.className = 'card-grid';

      defs.forEach((d) => {
        const cur = v[d.key] || 1;
        const curMult = Math.round(Math.pow(1.15, cur - 1) * 100);
        const nextMult = Math.round(Math.pow(1.15, cur) * 100);

        const card = document.createElement('div');
        card.className = `forge-card ${d.color}`;
        card.innerHTML = `
          <div class="card-title">${d.name} (${cur} &rarr; ${cur + 1})</div>
          <div class="card-stat">Damage Scaling: ${curMult}% &rarr; ${nextMult}%</div>
          <div class="card-stat">Max Integrity: ${Math.ceil(maxHp)} &rarr; ${Math.ceil(maxHp + d.hpGain)}</div>
          <div class="card-desc">${d.desc}</div>
        `;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-forge btn-gold btn-sm';
        btn.textContent = `Inscribe ${d.name}`;
        btn.addEventListener('click', () => {
          this.sound.play('virtue');
          this._commitChoice('virtue_pick', { virtue: d.key, interactableId: payload && payload.interactableId });
        });
        card.appendChild(btn);
        grid.appendChild(card);
      });

      this.dom.modalBody.appendChild(grid);
      this._addFooterBtn('Leave for Now', 'btn-ghost', () => this.closeModal());
    }

    // 3. Relic / Stance Recruitment Comparison Modal
    _renderRelicModal(payload) {
      this.dom.modalBody.innerHTML = '';
      this.dom.modalFooter.innerHTML = '';

      const offer = payload && payload.offer;
      const item = (offer && offer.item) || (payload && payload.item);
      const slot = (offer && offer.slot) || (payload && payload.slot) || 'primary';
      const cost = (payload && payload.cost) || 0;
      const salvageGold = (payload && payload.salvageGold) || (25 + ((item && item.level) || 1) * 15);

      const state = this.engine ? this.engine.getState() : null;
      const p = (state && state.player) || {};
      const gold = (payload && payload.gold != null) ? payload.gold : (p.gold || 0);

      let current = payload && payload.current;
      if (current === undefined) {
        if (slot === 'primary') current = p.primary || (p.loadout && p.loadout.primary);
        else if (slot === 'secondary') current = p.secondary || (p.loadout && p.loadout.secondary);
        else current = (Array.isArray(p.skills) ? p.skills[0] : null) || (p.loadout && p.loadout.skill1);
      }
      const isSkill = slot === 'skill' || slot === 'skill1' || slot === 'skill2';

      const slotNames = { primary: 'Primary Sword Stance', secondary: 'Secondary Relic', skill: 'Recruited Skill', skill1: 'Skill I', skill2: 'Skill II' };
      this.dom.modalTitle.textContent = slot === 'primary' ? 'Tempered Stance' : 'Recruit Sworn Relic';
      this.dom.modalSubtitle.textContent = cost > 0
        ? `${slotNames[slot] || slot} • Oath Shrine Cost: ${cost} Gilded Marks (You have ${gold}G)`
        : `${slotNames[slot] || slot} • Side-by-Side Comparison`;

      const renderCard = (heading, obj, isNew) => {
        const card = document.createElement('div');
        card.className = `forge-card ${isNew ? 'selected' : ''}`;
        if (!obj) {
          card.innerHTML = `<div class="card-title">${heading}: Empty</div><div class="card-desc">No relic currently assigned to this slot.</div>`;
          return card;
        }
        const virtues = Array.isArray(obj.virtues) ? obj.virtues.map(x => x.toUpperCase()).join(' / ') : '';
        const affixes = Array.isArray(obj.affixes) ? obj.affixes : [];
        const affixHtml = affixes.length
          ? `<ul class="affix-list">${affixes.map(a => `<li>${a.text || a}</li>`).join('')}</ul>`
          : '';
        card.innerHTML = `
          <div class="card-stat">${heading} ${obj.level ? `• Mk.${obj.level}` : ''}</div>
          <div class="card-title">${obj.name || obj.id}</div>
          <div class="card-stat">Base Damage: ${obj.baseDamage || 0} ${virtues ? `• ${virtues}` : ''}</div>
          ${obj.critDesc ? `<div class="card-desc"><strong>Crit:</strong> ${obj.critDesc}</div>` : ''}
          ${obj.desc ? `<div class="card-desc">${obj.desc}</div>` : ''}
          ${affixHtml}
          ${obj.inscription ? `<div class="inscription-quote">"${obj.inscription}"</div>` : ''}
        `;
        return card;
      };

      const grid = document.createElement('div');
      grid.className = 'card-grid-2';
      grid.appendChild(renderCard('CURRENTLY EQUIPPED', current, false));
      grid.appendChild(renderCard('FOUND', item, true));
      this.dom.modalBody.appendChild(grid);

      if (isSkill) {
        const b1 = this._addFooterBtn(cost > 0 ? `Equip Skill I (${cost}G)` : 'Equip Skill I', 'btn-gold', () => {
          this.sound.play('recruit');
          this._commitChoice('relic_pickup', { action: 'equip', skillSlot: 0, targetSlot: 'skill1', offer, interactableId: payload && payload.interactableId });
        });
        const b2 = this._addFooterBtn(cost > 0 ? `Equip Skill II (${cost}G)` : 'Equip Skill II', 'btn-primary', () => {
          this.sound.play('recruit');
          this._commitChoice('relic_pickup', { action: 'equip', skillSlot: 1, targetSlot: 'skill2', offer, interactableId: payload && payload.interactableId });
        });
        if (cost > 0 && gold < cost) {
          b1.disabled = true;
          b2.disabled = true;
        }
      } else {
        const eqBtn = this._addFooterBtn(
          cost > 0 ? `Recruit & Equip (${cost}G)` : (slot === 'primary' ? 'Adopt Stance' : 'Recruit & Equip'),
          'btn-gold',
          () => {
            this.sound.play('recruit');
            this._commitChoice('relic_pickup', { action: 'equip', targetSlot: slot, offer, interactableId: payload && payload.interactableId });
          }
        );
        if (cost > 0 && gold < cost) eqBtn.disabled = true;
      }

      if (cost <= 0) {
        this._addFooterBtn(`Salvage (+${salvageGold}G)`, 'btn-ghost', () => {
          this._commitChoice('relic_pickup', { action: 'salvage', offer, interactableId: payload && payload.interactableId });
        });
      }
      this._addFooterBtn('Leave', 'btn-ghost', () => this.closeModal());
    }

    // 4. Grand Forge Modal (Permanent Ember Shard Upgrades & Arsenal Unlocks)
    _renderGrandForgeModal(payload) {
      this.dom.modalBody.innerHTML = '';
      this.dom.modalFooter.innerHTML = '';

      const D = window.REV.DATA || {};
      const state = this.engine ? this.engine.getState() : null;
      const carried = (state && state.player && state.player.emberShards) || 0;
      const totalShards = this.meta.emberShards + carried;

      this.dom.modalTitle.textContent = 'The Grand Forge';
      this.dom.modalSubtitle.textContent = `Available Ember Shards: ${totalShards} (${carried} carried + ${this.meta.emberShards} banked)`;

      const spendShards = (cost) => {
        if (totalShards < cost) return { ok: false, spentRun: 0 };
        let rem = cost;
        let spentRun = 0;
        if (carried > 0 && state && state.player) {
          const take = Math.min(state.player.emberShards, rem);
          spentRun = take;
          rem -= take;
        }
        if (rem > 0) this.meta.emberShards = Math.max(0, this.meta.emberShards - rem);
        return { ok: true, spentRun };
      };

      // Bank carried shards button if carrying any
      if (carried > 0) {
        const bankBanner = document.createElement('div');
        bankBanner.className = 'forge-card selected';
        bankBanner.style.marginBottom = '12px';
        bankBanner.innerHTML = `<div class="card-title">Bank ${carried} Carried Ember Shards</div><div class="card-desc">Unbanked shards are lost if your blade falls. Deposit them safely into the Grand Forge.</div>`;
        const bankBtn = document.createElement('button');
        bankBtn.type = 'button';
        bankBtn.className = 'btn-forge btn-gold btn-sm';
        bankBtn.textContent = `Bank ${carried} Ember Shards`;
        bankBtn.addEventListener('click', () => {
          const toBank = state.player.emberShards;
          this.meta.emberShards += toBank;
          this.sound.play('recruit');
          this._commitChoice('grand_forge', { action: 'bank', spentRunShards: toBank, meta: this._toEngineMeta() }, false);
          this._renderGrandForgeModal(payload);
        });
        bankBanner.appendChild(bankBtn);
        this.dom.modalBody.appendChild(bankBanner);
      }

      const grid = document.createElement('div');
      grid.className = 'card-grid';

      // Permanent Meta Upgrades
      (D.META_UPGRADES || []).forEach((up) => {
        const lvl = this.meta.metaUpgrades[up.id] || 0;
        const maxed = lvl >= up.maxLevel;
        const cost = maxed ? 0 : up.costs[lvl];

        const card = document.createElement('div');
        card.className = `forge-card ${maxed ? 'equipped' : ''}`;
        card.innerHTML = `
          <div class="card-title">${up.name} (Rank ${lvl}/${up.maxLevel})</div>
          <div class="card-desc">${up.desc}</div>
          <div class="card-stat">${maxed ? 'MASTERED' : `Next Rank: ${cost} Ember Shards`}</div>
        `;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `btn-forge btn-sm ${maxed ? 'btn-ghost' : 'btn-gold'}`;
        btn.textContent = maxed ? 'Maxed' : `Forge (${cost})`;
        btn.disabled = maxed || totalShards < cost;
        btn.addEventListener('click', () => {
          const res = spendShards(cost);
          if (!res.ok) return;
          this.meta.metaUpgrades[up.id] = lvl + 1;
          this.sound.play('virtue');
          this._commitChoice('grand_forge', { action: 'upgrade', upgradeId: up.id, spentRunShards: res.spentRun, meta: this._toEngineMeta() }, false);
          this._renderGrandForgeModal(payload);
        });
        card.appendChild(btn);
        grid.appendChild(card);
      });

      // Unlockable Stances / Relics / Skills
      const unlockGroups = [
        { list: D.STANCES || [], unlocked: this.meta.unlockedStances, tag: 'Stance' },
        { list: D.SECONDARY_RELICS || [], unlocked: this.meta.unlockedRelics, tag: 'Relic' },
        { list: D.SKILLS || [], unlocked: this.meta.unlockedSkills, tag: 'Skill' }
      ];

      unlockGroups.forEach((grp) => {
        grp.list.forEach((it) => {
          if (!it.unlockCost || grp.unlocked.includes(it.id)) return;
          const card = document.createElement('div');
          card.className = 'forge-card';
          card.innerHTML = `
            <div class="card-stat">UNLOCK ${grp.tag.toUpperCase()}</div>
            <div class="card-title">${it.name}</div>
            <div class="card-desc">${it.critDesc || it.desc || ''}</div>
            <div class="card-stat">Cost: ${it.unlockCost} Ember Shards</div>
          `;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn-forge btn-primary btn-sm';
          btn.textContent = `Unlock (${it.unlockCost})`;
          btn.disabled = totalShards < it.unlockCost;
          btn.addEventListener('click', () => {
            const res = spendShards(it.unlockCost);
            if (!res.ok) return;
            grp.unlocked.push(it.id);
            this.sound.play('recruit');
            this._commitChoice('grand_forge', { action: 'unlock', id: it.id, spentRunShards: res.spentRun, meta: this._toEngineMeta() }, false);
            this._renderGrandForgeModal(payload);
          });
          card.appendChild(btn);
          grid.appendChild(card);
        });
      });

      this.dom.modalBody.appendChild(grid);
      this._addFooterBtn('Close Forge', 'btn-gold', () => this.closeModal());
    }

    // 5. Oath Stone Modal (Equip up to 3 Oath Perks)
    _renderOathStoneModal(payload) {
      this.dom.modalBody.innerHTML = '';
      this.dom.modalFooter.innerHTML = '';

      const D = window.REV.DATA || {};
      const state = this.engine ? this.engine.getState() : null;
      const equipped = (state && state.player && Array.isArray(state.player.oathPerks)) ? state.player.oathPerks.slice() : [];

      this.dom.modalTitle.textContent = 'The Oath Stone';
      this.dom.modalSubtitle.textContent = `Equipped Oath Perks: ${equipped.length} / 3`;

      const grid = document.createElement('div');
      grid.className = 'card-grid';

      (D.OATH_PERKS || []).forEach((perk) => {
        const isOn = equipped.includes(perk.id);
        const card = document.createElement('div');
        card.className = `forge-card card-${perk.virtue} ${isOn ? 'equipped' : ''}`;
        card.innerHTML = `
          <div class="card-stat">${(perk.virtue || '').toUpperCase()}</div>
          <div class="card-title">${perk.name}</div>
          <div class="card-desc">${perk.desc}</div>
        `;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `btn-forge btn-sm ${isOn ? 'btn-danger' : 'btn-gold'}`;
        btn.textContent = isOn ? 'Remove Oath' : 'Swear Oath';
        btn.disabled = !isOn && equipped.length >= 3;
        btn.addEventListener('click', () => {
          const nextPerks = isOn
            ? equipped.filter(id => id !== perk.id)
            : equipped.concat(perk.id).slice(0, 3);
          this.sound.play('virtue');
          this._commitChoice('oath_stone', { perks: nextPerks }, false);
          this._renderOathStoneModal(payload);
        });
        card.appendChild(btn);
        grid.appendChild(card);
      });

      this.dom.modalBody.appendChild(grid);
      this._addFooterBtn('Done', 'btn-gold', () => this.closeModal());
    }

    // 6. Reforge Anvil Modal (Reroll Affixes with Gilded Marks)
    _renderReforgeAnvilModal(payload) {
      this.dom.modalBody.innerHTML = '';
      this.dom.modalFooter.innerHTML = '';

      const state = this.engine ? this.engine.getState() : null;
      const p = (state && state.player) || {};
      const loadout = p.loadout || {};
      const gold = p.gold || 0;
      const rerollCost = (payload && (payload.rerollCost || payload.cost)) || 45;

      this.dom.modalTitle.textContent = 'Reforge Anvil';
      this.dom.modalSubtitle.textContent = `Gilded Marks: ${gold} • Reroll Forge Affixes (${rerollCost}G)`;

      const slots = [
        { key: 'primary', label: 'Primary Stance', item: p.primary || loadout.primary },
        { key: 'secondary', label: 'Secondary Relic', item: p.secondary || loadout.secondary },
        { key: 'skill0', label: 'Skill I', item: (Array.isArray(p.skills) ? p.skills[0] : null) || loadout.skill1 },
        { key: 'skill1', label: 'Skill II', item: (Array.isArray(p.skills) ? p.skills[1] : null) || loadout.skill2 }
      ];

      const grid = document.createElement('div');
      grid.className = 'card-grid';

      slots.forEach((s) => {
        const card = document.createElement('div');
        card.className = 'forge-card';
        if (!s.item) {
          card.innerHTML = `<div class="card-stat">${s.label}</div><div class="card-title">Empty</div>`;
          grid.appendChild(card);
          return;
        }
        const affixes = Array.isArray(s.item.affixes) ? s.item.affixes : [];
        card.innerHTML = `
          <div class="card-stat">${s.label}</div>
          <div class="card-title">${s.item.name}</div>
          <ul class="affix-list">${affixes.length ? affixes.map(a => `<li>${a.text || a}</li>`).join('') : '<li>No Affixes yet</li>'}</ul>
        `;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-forge btn-gold btn-sm';
        btn.textContent = `Reforge Affixes (${rerollCost}G)`;
        btn.disabled = gold < rerollCost;
        btn.addEventListener('click', () => {
          this.sound.play('hit_metal');
          this._commitChoice('reforge_anvil', { slot: s.key, cost: rerollCost }, false);
          this._renderReforgeAnvilModal(payload);
        });
        card.appendChild(btn);
        grid.appendChild(card);
      });

      this.dom.modalBody.appendChild(grid);
      this._addFooterBtn('Done', 'btn-gold', () => this.closeModal());
    }

    // 7. Branching Next Biome Gate Modal (with Transition Services!)
    _renderBiomeExitModal(payload) {
      this.dom.modalBody.innerHTML = '';
      this.dom.modalFooter.innerHTML = '';

      const D = window.REV.DATA || {};
      const options = (payload && Array.isArray(payload.options)) ? payload.options : null;
      const nextIds = (payload && Array.isArray(payload.nextBiomes)) ? payload.nextBiomes : [];
      const bossId = payload && payload.bossId;

      this.dom.modalTitle.textContent = 'Transition Sanctum & Citadel Gate';
      this.dom.modalSubtitle.textContent = 'Prepare your blade at the transition stations, then choose your route.';

      // Quick transition service bar
      const services = document.createElement('div');
      services.className = 'tab-row';
      const mkSvc = (label, modalType) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'tab-btn active';
        b.textContent = label;
        b.addEventListener('click', () => {
          this.sound.play('ui_tap');
          this.openModal(modalType, { returnToGate: payload });
        });
        services.appendChild(b);
      };
      mkSvc('Grand Forge (Spend Shards)', 'grand_forge');
      mkSvc('Oath Stone (Perks)', 'oath_stone');
      mkSvc('Reforge Anvil (Affixes)', 'reforge_anvil');
      this.dom.modalBody.appendChild(services);

      const grid = document.createElement('div');
      grid.className = 'card-grid';

      if (bossId && D.BOSSES && D.BOSSES[bossId]) {
        const boss = D.BOSSES[bossId];
        const card = document.createElement('div');
        card.className = 'forge-card selected';
        card.innerHTML = `
          <div class="card-stat">TITAN BOSS ARENA</div>
          <div class="card-title">${boss.name}</div>
          <div class="card-desc">${boss.subtitle || 'Face the Citadel guardian.'}</div>
        `;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-forge btn-danger btn-sm';
        btn.textContent = `Challenge ${boss.name}`;
        btn.addEventListener('click', () => {
          this.sound.play('boss_bell');
          this._commitChoice('biome_exit', { biomeId: `boss_${bossId}`, bossId });
        });
        card.appendChild(btn);
        grid.appendChild(card);
      }

      const routeList = options
        ? options.map(opt => {
            const b = (D.BIOMES && D.BIOMES[opt.id]) || {};
            return {
              id: opt.id,
              name: opt.name || b.name || opt.id,
              tier: opt.tier != null ? opt.tier : (b.tier || 1),
              hasWater: !!b.hasWater,
              roomCount: b.roomCount || 6,
              sealRequired: opt.sealRequired != null ? opt.sealRequired : (b.sealRequired || 0),
              locked: opt.locked != null ? !!opt.locked : ((b.sealRequired || 0) > this.meta.activeSealTier)
            };
          })
        : nextIds.map(bid => {
            const b = D.BIOMES && D.BIOMES[bid];
            if (!b) return null;
            return {
              id: bid,
              name: b.name,
              tier: b.tier || 1,
              hasWater: !!b.hasWater,
              roomCount: b.roomCount || 6,
              sealRequired: b.sealRequired || 0,
              locked: (b.sealRequired || 0) > this.meta.activeSealTier
            };
          }).filter(Boolean);

      routeList.forEach((b) => {
        const card = document.createElement('div');
        card.className = 'forge-card';
        card.innerHTML = `
          <div class="card-stat">TIER ${b.tier} ${b.hasWater ? '• WET / VOLTAIC' : ''}</div>
          <div class="card-title">${b.name}</div>
          <div class="card-desc">${b.locked ? `Requires Seal Tier ${b.sealRequired}S` : `${b.roomCount} Chambers • Proceed deeper into the Citadel.`}</div>
        `;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-forge btn-gold btn-sm';
        btn.textContent = b.locked ? `Locked (${b.sealRequired}S)` : `Enter ${b.name}`;
        btn.disabled = b.locked;
        btn.addEventListener('click', () => {
          this.sound.play('ui_tap');
          this._commitChoice('biome_exit', { biomeId: b.id });
        });
        card.appendChild(btn);
        grid.appendChild(card);
      });

      this.dom.modalBody.appendChild(grid);
      this._addFooterBtn('Stay in Chamber', 'btn-ghost', () => this.closeModal());
    }

    // 8. Seal Tier Pedestal Modal (0S - 5S)
    _renderSealSelectModal() {
      this.dom.modalBody.innerHTML = '';
      this.dom.modalFooter.innerHTML = '';

      const D = window.REV.DATA || {};
      this.dom.modalTitle.textContent = 'Sovereign Seal Pedestal';
      this.dom.modalSubtitle.textContent = `Highest Unlocked Seal: ${this.meta.maxSealTier}S`;

      const grid = document.createElement('div');
      grid.className = 'card-grid';

      (D.SEAL_TIERS || []).forEach((s) => {
        const locked = s.tier > this.meta.maxSealTier;
        const active = s.tier === this.meta.activeSealTier;
        const card = document.createElement('div');
        card.className = `forge-card ${active ? 'equipped' : ''}`;
        card.innerHTML = `
          <div class="card-stat">${s.label} • HP x${s.hpMult} • DMG x${s.dmgMult}</div>
          <div class="card-title">${s.name}</div>
          <div class="card-desc">${s.desc}</div>
        `;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `btn-forge btn-sm ${active ? 'btn-ghost' : 'btn-gold'}`;
        btn.textContent = active ? 'Active Seal' : locked ? 'Locked' : `Activate ${s.label}`;
        btn.disabled = locked || active;
        btn.addEventListener('click', () => {
          this.meta.activeSealTier = s.tier;
          this.sound.play('boss_bell');
          this._commitChoice('seal_select', { sealTier: s.tier, meta: this._toEngineMeta() }, false);
          this._renderSealSelectModal();
        });
        card.appendChild(btn);
        grid.appendChild(card);
      });

      this.dom.modalBody.appendChild(grid);
      this._addFooterBtn('Close', 'btn-gold', () => this.closeModal());
    }

    // 9. Etched Lore Tablet Modal
    _renderLoreModal(payload) {
      this.dom.modalBody.innerHTML = '';
      this.dom.modalFooter.innerHTML = '';

      const D = window.REV.DATA || {};
      const tablets = D.LORE_TABLETS || [];
      const tablet = (payload && payload.tablet) || tablets.find(t => t.id === (payload && payload.tabletId)) || tablets[0];

      if (tablet && !this.meta.discoveredLore.includes(tablet.id)) {
        this.meta.discoveredLore.push(tablet.id);
        this.saveMeta();
      }

      this.dom.modalTitle.textContent = tablet ? `Tablet ${tablet.numeral || ''} — ${tablet.title}` : 'Etched Lore Tablet';
      this.dom.modalSubtitle.textContent = `Tablets Discovered: ${this.meta.discoveredLore.length} / ${tablets.length || 12}`;

      const card = document.createElement('div');
      card.className = 'lore-tablet-card';
      const lines = tablet && Array.isArray(tablet.lines) ? tablet.lines.join('\n\n') : (tablet && tablet.text) || '';
      card.innerHTML = `<div class="lore-text">${lines}</div>`;
      this.dom.modalBody.appendChild(card);

      this._addFooterBtn('Continue', 'btn-gold', () => this.closeModal());
    }

    // 10. Settings & Assist Modal
    _renderSettingsModal(payload) {
      this.dom.modalBody.innerHTML = '';
      this.dom.modalFooter.innerHTML = '';

      const fromTitle = !!(payload && payload.fromTitle);
      const s = this.meta.settings;

      this.dom.modalTitle.textContent = fromTitle ? 'Settings & Assist Options' : 'Paused — Settings & Assist';
      this.dom.modalSubtitle.textContent = 'Tuned for iPhone Touch, Desktop Keyboard, and Hardware Controllers';

      const body = this.dom.modalBody;

      const addRow = (title, help, controlEl) => {
        const row = document.createElement('div');
        row.className = 'setting-row';
        const left = document.createElement('div');
        left.innerHTML = `<div class="setting-label">${title}</div><div class="setting-help">${help}</div>`;
        const right = document.createElement('div');
        right.className = 'setting-control';
        right.appendChild(controlEl);
        row.appendChild(left);
        row.appendChild(right);
        body.appendChild(row);
      };

      // Auto-Hit Toggle
      const autoBtn = document.createElement('button');
      autoBtn.type = 'button';
      autoBtn.className = `btn-forge btn-sm ${s.autoHit ? 'btn-gold' : 'btn-ghost'}`;
      autoBtn.textContent = s.autoHit ? 'ON' : 'OFF';
      autoBtn.addEventListener('click', () => {
        s.autoHit = !s.autoHit;
        this._applySettings();
        this.saveMeta();
        this._renderSettingsModal(payload);
      });
      addRow('Auto-Hit Assist', 'Automatically swings Primary Sword when a construct is in range.', autoBtn);

      // Touch Controls Mode
      const touchSel = document.createElement('select');
      touchSel.className = 'forge-select';
      [['auto', 'Auto-Detect'], ['on', 'Always On'], ['off', 'Hidden']].forEach(([val, lbl]) => {
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = lbl;
        if (s.touchMode === val) opt.selected = true;
        touchSel.appendChild(opt);
      });
      touchSel.addEventListener('change', () => {
        s.touchMode = touchSel.value;
        this._applySettings();
        this.saveMeta();
      });
      addRow('Touch Controls', 'Show iPhone virtual stick & arched combat buttons.', touchSel);

      // Touch Opacity
      const opWrap = document.createElement('div');
      opWrap.className = 'setting-control';
      const opRange = document.createElement('input');
      opRange.type = 'range';
      opRange.min = '30';
      opRange.max = '100';
      opRange.value = String(Math.round(s.touchOpacity * 100));
      const opVal = document.createElement('span');
      opVal.className = 'card-stat';
      opVal.textContent = `${opRange.value}%`;
      opRange.addEventListener('input', () => {
        s.touchOpacity = Number(opRange.value) / 100;
        opVal.textContent = `${opRange.value}%`;
        this._applySettings();
        this.saveMeta();
      });
      opWrap.appendChild(opRange);
      opWrap.appendChild(opVal);
      addRow('Touch HUD Opacity', 'Adjust visibility of on-screen touch buttons.', opWrap);

      // Touch Scale
      const scWrap = document.createElement('div');
      scWrap.className = 'setting-control';
      const scRange = document.createElement('input');
      scRange.type = 'range';
      scRange.min = '75';
      scRange.max = '130';
      scRange.value = String(Math.round(s.touchScale * 100));
      const scVal = document.createElement('span');
      scVal.className = 'card-stat';
      scVal.textContent = `${scRange.value}%`;
      scRange.addEventListener('input', () => {
        s.touchScale = Number(scRange.value) / 100;
        scVal.textContent = `${scRange.value}%`;
        this._applySettings();
        this.saveMeta();
      });
      scWrap.appendChild(scRange);
      scWrap.appendChild(scVal);
      addRow('Touch HUD Scale', 'Resize stick and buttons for your iPhone screen.', scWrap);

      // Enemy Damage Assist Slider (50% - 100%)
      const dmgWrap = document.createElement('div');
      dmgWrap.className = 'setting-control';
      const dmgRange = document.createElement('input');
      dmgRange.type = 'range';
      dmgRange.min = '50';
      dmgRange.max = '100';
      dmgRange.step = '5';
      dmgRange.value = String(Math.round((s.enemyDamageScale || 1) * 100));
      const dmgVal = document.createElement('span');
      dmgVal.className = 'card-stat';
      dmgVal.textContent = `${dmgRange.value}%`;
      dmgRange.addEventListener('input', () => {
        s.enemyDamageScale = Number(dmgRange.value) / 100;
        dmgVal.textContent = `${dmgRange.value}%`;
        this._applySettings();
        this.saveMeta();
      });
      dmgWrap.appendChild(dmgRange);
      dmgWrap.appendChild(dmgVal);
      addRow('Enemy Damage Assist', 'Scale incoming enemy & boss damage (50% to 100%).', dmgWrap);

      // Sound Mute
      const muteBtn = document.createElement('button');
      muteBtn.type = 'button';
      muteBtn.className = `btn-forge btn-sm ${s.muted ? 'btn-danger' : 'btn-gold'}`;
      muteBtn.textContent = s.muted ? 'Muted' : 'Active';
      muteBtn.addEventListener('click', () => {
        s.muted = !s.muted;
        this._applySettings();
        this.saveMeta();
        this._renderSettingsModal(payload);
      });
      addRow('Atmospheric Audio', 'Instrument-free wind, forge, anvil pulse, and steel foley.', muteBtn);

      // Reset Save
      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'btn-forge btn-danger btn-sm';
      resetBtn.textContent = 'Reset All Save Data';
      let armed = false;
      resetBtn.addEventListener('click', () => {
        if (!armed) {
          armed = true;
          resetBtn.textContent = 'Tap Again to Confirm Reset';
          return;
        }
        storageRemove(STORAGE_META_KEY);
        storageRemove(STORAGE_RUN_KEY);
        this.meta = createDefaultMetaSave();
        this.savedRun = null;
        this._applySettings();
        this.saveMeta();
        this.showToast('Save Data Cleared', 'danger');
        this.returnToTitle();
      });
      addRow('Reset Progress', 'Clears meta upgrades, cosmetics, Seal Tiers, and active run.', resetBtn);

      // Footer Actions
      if (!fromTitle) {
        this._addFooterBtn('Return to Monument Hub', 'btn-ghost', () => {
          this.closeModal();
          this.enterMonumentHub();
        });
        this._addFooterBtn('Title Screen', 'btn-ghost', () => this.returnToTitle());
        this._addFooterBtn('Resume', 'btn-gold', () => this.closeModal());
      } else {
        this._addFooterBtn('Done', 'btn-gold', () => this.closeModal());
      }
    }

    // 11. Run End / Victory Summary Modal
    _renderSummaryModal(type, payload) {
      this.dom.modalBody.innerHTML = '';
      this.dom.modalFooter.innerHTML = '';

      const isWin = type === 'victory';
      const biomeLabel = (payload && (payload.biome || payload.biomeName)) || 'Iron Citadel';
      const kills = (payload && ((payload.stats && payload.stats.kills) || payload.kills)) || 0;
      const shardsLine = isWin
        ? `Ember Shards Banked: +${(payload && payload.shardsBanked) || 0} &bull; Banked Total: ${this.meta.emberShards}`
        : `Ember Shards Lost: ${(payload && payload.lostShards) || 0} &bull; Banked Total: ${this.meta.emberShards}`;

      this.dom.modalTitle.textContent = isWin ? 'Sovereign Seal Shattered' : 'Blade Shattered';
      this.dom.modalSubtitle.textContent = isWin
        ? 'The oath endures across the Citadel.'
        : 'The tattered ribbon returns to the Monument Grounds.';

      const card = document.createElement('div');
      card.className = 'forge-card selected';
      card.innerHTML = `
        <div class="card-title">${biomeLabel}</div>
        <div class="card-stat">Seal Tier: ${(payload && payload.sealTier) || 0}S</div>
        <div class="card-stat">Constructs Shattered: ${kills}</div>
        <div class="card-stat">${shardsLine}</div>
        ${payload && payload.unlockedSeal ? `<div class="card-desc" style="color:var(--gold-hi)">New Seal Tier Unlocked: ${payload.unlockedSeal}S!</div>` : ''}
      `;
      this.dom.modalBody.appendChild(card);

      this._addFooterBtn('Return to Monument Grounds', 'btn-gold', () => {
        this.closeModal(true);
        this.enterMonumentHub();
      });
      this._addFooterBtn('Title Screen', 'btn-ghost', () => this.returnToTitle());
    }
  }

  // Boot once DOM is ready
  function boot() {
    window.REV.app = new ReverenceApp();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
