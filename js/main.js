/* ==========================================================================
   REVERENCE — Main Shell, Input Router, HUD, Modals & Auto-Save (js/main.js)
   Zero ES module syntax; attaches cleanly to window.REV.App
   ========================================================================== */
(function () {
  'use strict';

  window.REV = window.REV || {};

  const STORAGE_META_KEY = 'reverence_meta_v1';
  const STORAGE_RUN_KEY = 'reverence_run_v1';

  const VIRTUE_HEX = {
    temper: '#e03c45',
    acuity: '#9b59e8',
    bastion: '#2ec27e'
  };

  const FALLBACK_SVG =
    '<svg class="dc-ico" viewBox="0 0 24 24" aria-hidden="true">' +
    '<polygon points="12,3 21,12 12,21 3,12" fill="none" stroke="currentColor" stroke-width="2"/>' +
    '<polygon points="12,8 16,12 12,16 8,12" fill="currentColor" opacity="0.65"/>' +
    '</svg>';

  function iconSvg(id, cls) {
    const I = window.REV && window.REV.ICONS;
    if (I && typeof I.svg === 'function') {
      return I.svg(id, cls || '');
    }
    return cls ? FALLBACK_SVG.replace('class="dc-ico"', `class="dc-ico ${cls}"`) : FALLBACK_SVG;
  }

  function iconCritPill(item) {
    const I = window.REV && window.REV.ICONS;
    if (I && typeof I.critPill === 'function') return I.critPill(item) || '';
    return '';
  }

  function iconAffixChip(affix) {
    const I = window.REV && window.REV.ICONS;
    if (I && typeof I.affixChip === 'function') return I.affixChip(affix) || '';
    return '';
  }

  function iconPerkFormula(perkId) {
    const I = window.REV && window.REV.ICONS;
    if (I && typeof I.perkFormula === 'function') return I.perkFormula(perkId) || '';
    return '';
  }

  function iconStatusBadge(status) {
    if (!status) return '';
    const stType = typeof status === 'string' ? status : status.type;
    if (!stType) return '';
    const I = window.REV && window.REV.ICONS;
    if (I && typeof I.statusBadge === 'function') return I.statusBadge(stType) || '';
    return `<span class="dc-status-badge">${iconSvg(stType)}</span>`;
  }

  function toRoman(n) {
    const map = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
    const num = Math.max(0, Math.floor(n || 0));
    return map[num] || (num > 0 ? String(num) : '');
  }

  function shortLabel(name) {
    if (!name) return '';
    const words = String(name).trim().split(/\s+/);
    if (words.length <= 2) return name;
    return words.slice(-2).join(' ');
  }

  function calcItemDps(item, virtues) {
    if (!item) return 0;
    const lvl = item.level || 1;
    const base = (item.baseDamage || 0) * (1 + (lvl - 1) * 0.22);
    let maxV = 1;
    if (virtues && Array.isArray(item.virtues)) {
      for (let i = 0; i < item.virtues.length; i++) {
        const val = virtues[item.virtues[i]] || 1;
        if (val > maxV) maxV = val;
      }
    }
    const scaled = base * Math.pow(1.15, Math.max(0, maxV - 1));
    if (Array.isArray(item.combo) && item.combo.length > 0) {
      let totalTime = 0;
      let totalMult = 0;
      for (let i = 0; i < item.combo.length; i++) {
        const c = item.combo[i];
        totalTime += (c.startup || 0.06) + (c.active || 0.1) + (c.recovery || 0.12);
        totalMult += (c.mult || 1);
      }
      return Math.max(1, Math.round((scaled * totalMult) / Math.max(0.25, totalTime)));
    }
    if (item.cooldown && item.cooldown > 0) {
      return Math.max(1, Math.round(scaled / Math.max(0.25, item.cooldown)));
    }
    return Math.max(1, Math.round(scaled));
  }

  function interactIconForKind(kind) {
    switch (kind) {
      case 'forge': return 'st_forge';
      case 'grand_forge': return 'st_grand_forge';
      case 'oath_stone': return 'st_oath_stone';
      case 'reforge_anvil': return 'st_reforge_anvil';
      case 'healing_fountain': return 'st_fountain';
      case 'reward_door': return 'st_kill_door';
      case 'seal_select': return 'st_seal';
      case 'lore_tablet':
      case 'monument': return 'st_lore_tablet';
      case 'cursed_vault':
      case 'cursed_chest': return 'st_cursed_vault';
      case 'virtue_pick':
      case 'virtue': return 'temper';
      case 'relic_pickup': return 'act_swap';
      case 'biome_door':
      case 'biome_exit':
      case 'exit_gate':
      case 'citadel_gate': return 'act_enter';
      default: return 'act_enter';
    }
  }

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
      this.grandForgeTab = 'upgrades';
      this.oathFilter = 'all';
      this.lastTime = 0;
      this.lastBiomeId = null;
      this.lastRoomIdx = -1;
      this.hudTick = 0;
      this.hpTrailPct = 100;
      this.interactPrompt = null;
      this.compareKey = '';
      this.biomeFadeTimer = null;
      this.whisperTimer = null;
      this.prevCooling = { dash: false, secondary: false, skill1: false, skill2: false };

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
      this._initStaticIcons();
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
        hudSpeedIcon: $('hud-speed-icon'),

        hudBiome: $('hud-biome'),
        hudBiomeName: $('hud-biome-name'),
        hudBiomeSub: $('hud-biome-sub'),
        hudBoss: $('hud-boss'),
        hudBossName: $('hud-boss-name'),
        hudBossSub: $('hud-boss-sub'),
        hudBossFill: $('hud-boss-fill'),
        hudToasts: $('hud-toasts'),
        hudProgress: $('hud-progress'),

        btnAutohit: $('btn-autohit'),
        btnAutohitIcon: $('btn-autohit-icon'),
        btnMute: $('btn-mute'),
        iconSoundOn: $('icon-sound-on'),
        iconSoundOff: $('icon-sound-off'),
        btnPause: $('btn-pause'),

        hudInteractBanner: $('hud-interact-banner'),
        hudInteractIcon: $('hud-interact-icon'),
        hudInteractText: $('hud-interact-text'),
        dcCompareTray: $('dc-compare-tray'),
        dcLoreWhisper: $('dc-lore-whisper'),

        slotPrimary: $('slot-primary'),
        slotPrimaryIcon: $('slot-primary-icon'),
        slotPrimaryTier: $('slot-primary-tier'),
        slotSecondary: $('slot-secondary'),
        slotSecondaryIcon: $('slot-secondary-icon'),
        slotSecondaryTier: $('slot-secondary-tier'),
        slotSecondaryCd: $('slot-secondary-cd'),
        slotSkill1: $('slot-skill1'),
        slotSkill1Icon: $('slot-skill1-icon'),
        slotSkill1Tier: $('slot-skill1-tier'),
        slotSkill1Cd: $('slot-skill1-cd'),
        slotSkill2: $('slot-skill2'),
        slotSkill2Icon: $('slot-skill2-icon'),
        slotSkill2Tier: $('slot-skill2-tier'),
        slotSkill2Cd: $('slot-skill2-cd'),
        hudOaths: $('hud-oaths'),

        touchControls: $('touch-controls'),
        vstickZone: $('vstick-zone'),
        vstickNub: $('vstick-nub'),
        tbtnInteract: $('tbtn-interact'),
        tbtnInteractIcon: $('tbtn-interact-icon'),
        tbtnInteractTier: $('tbtn-interact-tier'),
        tbtnInteractSub: $('tbtn-interact-sub'),
        tbtnFlaskCount: $('tbtn-flask-count'),
        tbtnPrimary: $('tbtn-primary'),
        tbtnPrimaryIcon: $('tbtn-primary-icon'),
        tbtnPrimaryTier: $('tbtn-primary-tier'),
        tbtnSecondary: $('tbtn-secondary'),
        tbtnSecondaryIcon: $('tbtn-secondary-icon'),
        tbtnSecondaryTier: $('tbtn-secondary-tier'),
        tbtnSecondaryCd: $('tbtn-secondary-cd'),
        tbtnSecondaryFill: $('tbtn-secondary-fill'),
        tbtnDash: $('tbtn-dash'),
        tbtnDashCd: $('tbtn-dash-cd'),
        tbtnDashFill: $('tbtn-dash-fill'),
        tbtnSkill1: $('tbtn-skill1'),
        tbtnSkill1Icon: $('tbtn-skill1-icon'),
        tbtnSkill1Tier: $('tbtn-skill1-tier'),
        tbtnSkill1Cd: $('tbtn-skill1-cd'),
        tbtnSkill1Fill: $('tbtn-skill1-fill'),
        tbtnSkill2: $('tbtn-skill2'),
        tbtnSkill2Icon: $('tbtn-skill2-icon'),
        tbtnSkill2Tier: $('tbtn-skill2-tier'),
        tbtnSkill2Cd: $('tbtn-skill2-cd'),
        tbtnSkill2Fill: $('tbtn-skill2-fill'),

        modalBackdrop: $('modal-backdrop'),
        modalBox: $('modal-box'),
        modalTitle: $('modal-title'),
        modalSubtitle: $('modal-subtitle'),
        modalCloseBtn: $('modal-close-btn'),
        modalBody: $('modal-body'),
        modalFooter: $('modal-footer'),

        gameShell: $('game-shell'),
        soulsDeathOverlay: $('souls-death-overlay'),
        btnSoulsRestart: $('btn-souls-restart'),
        btnSoulsGitGud: $('btn-souls-gitgud'),
        btnSoulsQuit: $('btn-souls-quit'),

        touchLeft: $('touch-left'),
        touchRight: $('touch-right'),
        layoutEditorBar: $('layout-editor-bar'),
        leSelectedName: $('le-selected-name'),
        leSizeSlider: $('le-size-slider'),
        leSizeVal: $('le-size-val'),
        leResetBtn: $('le-reset-btn'),
        leDoneBtn: $('le-done-btn')
      };
    }

    _initStaticIcons() {
      if (this.dom.btnAutohitIcon) {
        this.dom.btnAutohitIcon.innerHTML = iconSvg('act_autohit');
      }
      if (this.dom.hudSpeedIcon) {
        this.dom.hudSpeedIcon.innerHTML = iconSvg('act_speed');
      }
      if (this.dom.tbtnInteractIcon) {
        this.dom.tbtnInteractIcon.innerHTML = iconSvg('act_enter', 'dc-icon');
      }
      if (this.dom.btnSoulsGitGud) {
        this.dom.btnSoulsGitGud.addEventListener('click', () => {
          this._unlockAudio();
          this._hideSoulsDeath();
          this.enterMonumentHub();
          if (this.engine && typeof this.engine.startRun === 'function') {
            this.engine.startRun();
          }
        });
      }
      if (this.dom.btnSoulsQuit) {
        this.dom.btnSoulsQuit.addEventListener('click', () => {
          this._unlockAudio();
          this._hideSoulsDeath();
          this.returnToTitle();
        });
      }
      this._initLayoutEditor();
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
        this.showToast(this.meta.settings.autoHit ? 'AUTO-HIT ON' : 'AUTO-HIT OFF', 'gold');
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

        // Instant 1/2/3 hotkeys for Virtue Scroll Picker
        if (this.activeModal && this.activeModal.type === 'virtue_pick') {
          const vMap = { Digit1: 'temper', Digit2: 'acuity', Digit3: 'bastion' };
          if (vMap[code]) {
            e.preventDefault();
            const pld = this.activeModal.payload || {};
            this.sound.play('virtue');
            this._commitChoice('virtue_pick', { virtue: vMap[code], interactableId: pld.interactableId });
            return;
          }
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
          if (this.layoutEditing) return;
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
          if (this.layoutEditing) return;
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
        if (this.layoutEditing) return;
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
        if (this.layoutEditing) return;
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
          showHitboxes: !!s.showHitboxes,
          enemyDamageScale: Number(s.enemyDamageScale) || 1.0
        });
      }
      this.dom.btnMute.setAttribute('aria-pressed', String(!!s.muted));
      this.dom.iconSoundOn.classList.toggle('hidden', !!s.muted);
      this.dom.iconSoundOff.classList.toggle('hidden', !s.muted);

      this.dom.btnAutohit.classList.toggle('active', !!s.autoHit);
      this.dom.btnAutohit.setAttribute('aria-pressed', String(!!s.autoHit));

      this._updateTouchVisibility();
      this._applyCustomLayout();
    }

    _getEditableControls() {
      return [
        { key: 'vstick', el: this.dom.vstickZone, label: 'STICK' },
        { key: 'flask', el: this.dom.tbtnFlask, label: 'FLASK' },
        { key: 'primary', el: this.dom.tbtnPrimary, label: 'PRIMARY' },
        { key: 'secondary', el: this.dom.tbtnSecondary, label: 'SECONDARY' },
        { key: 'skill1', el: this.dom.tbtnSkill1, label: 'SKILL 1' },
        { key: 'skill2', el: this.dom.tbtnSkill2, label: 'SKILL 2' },
        { key: 'dash', el: this.dom.tbtnDash, label: 'DODGE' },
        { key: 'jump', el: this.dom.tbtnJump, label: 'JUMP' },
        { key: 'interact', el: this.dom.tbtnInteract, label: 'INTERACT' }
      ].filter((c) => c.el);
    }

    _ensureCustomLayoutSeeded() {
      const clampVal = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
      const s = this.meta.settings;
      if (s.customLayout && typeof s.customLayout === 'object' && Object.keys(s.customLayout).length > 0) {
        return s.customLayout;
      }
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);
      const map = {};
      for (const c of this._getEditableControls()) {
        const rect = c.el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          map[c.key] = {
            xPct: clampVal((rect.left + rect.width * 0.5) / vw, 0.05, 0.95),
            yPct: clampVal((rect.top + rect.height * 0.5) / vh, 0.14, 0.94),
            scale: 1.0
          };
        }
      }
      s.customLayout = map;
      return map;
    }

    _applyCustomLayout() {
      const clampVal = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
      const s = this.meta && this.meta.settings;
      const custom = s && s.customLayout;
      const hasCustom = !!(custom && typeof custom === 'object' && Object.keys(custom).length > 0);
      if (this.dom.touchLeft) this.dom.touchLeft.classList.toggle('has-custom-layout', hasCustom);
      if (this.dom.touchRight) this.dom.touchRight.classList.toggle('has-custom-layout', hasCustom);
      for (const c of this._getEditableControls()) {
        const entry = hasCustom ? custom[c.key] : null;
        if (entry) {
          const sc = clampVal(Number(entry.scale) || 1, 0.6, 1.6);
          c.el.classList.add('le-custom-pos');
          c.el.style.left = `${(clampVal(entry.xPct, 0.07, 0.91) * 100).toFixed(2)}%`;
          c.el.style.top = `${(clampVal(entry.yPct, 0.16, 0.87) * 100).toFixed(2)}%`;
          c.el.style.transform = `translate(-50%, -50%) scale(${sc.toFixed(2)})`;
        } else {
          c.el.classList.remove('le-custom-pos');
          c.el.style.left = '';
          c.el.style.top = '';
          c.el.style.transform = '';
        }
      }
    }

    _initLayoutEditor() {
      const clampVal = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
      this.layoutEditing = false;
      this._leSelectedKey = null;
      this._leDrag = null;

      const selectKey = (key) => {
        this._leSelectedKey = key;
        const controls = this._getEditableControls();
        let label = 'TAP A BUTTON';
        for (const c of controls) {
          const isSel = c.key === key;
          c.el.classList.toggle('le-selected', isSel);
          if (isSel) label = c.label;
        }
        if (this.dom.leSelectedName) this.dom.leSelectedName.textContent = label;
        const custom = this.meta.settings.customLayout;
        const sc = (custom && custom[key] && custom[key].scale) ? custom[key].scale : 1.0;
        if (this.dom.leSizeSlider) this.dom.leSizeSlider.value = String(sc);
        if (this.dom.leSizeVal) this.dom.leSizeVal.textContent = `${Math.round(sc * 100)}%`;
      };
      this._leSelectKey = selectKey;

      const tc = this.dom.touchControls;
      if (tc) {
        tc.addEventListener('pointerdown', (e) => {
          if (!this.layoutEditing) return;
          const controls = this._getEditableControls();
          const hit = controls.find((c) => c.el === e.target || c.el.contains(e.target));
          if (!hit) return;
          e.preventDefault();
          e.stopImmediatePropagation();
          this._ensureCustomLayoutSeeded();
          this._applyCustomLayout();
          selectKey(hit.key);
          this._leDrag = { key: hit.key, pointerId: e.pointerId };
        }, true);

        window.addEventListener('pointermove', (e) => {
          if (!this.layoutEditing || !this._leDrag || e.pointerId !== this._leDrag.pointerId) return;
          e.preventDefault();
          const vw = Math.max(1, window.innerWidth);
          const vh = Math.max(1, window.innerHeight);
          const map = this._ensureCustomLayoutSeeded();
          const entry = map[this._leDrag.key] || { xPct: 0.5, yPct: 0.5, scale: 1.0 };
          entry.xPct = clampVal(e.clientX / vw, 0.07, 0.91);
          entry.yPct = clampVal(e.clientY / vh, 0.16, 0.87);
          map[this._leDrag.key] = entry;
          this._applyCustomLayout();
        }, { passive: false });

        const endDrag = (e) => {
          if (!this.layoutEditing) return;
          if (this._leDrag && e.pointerId === this._leDrag.pointerId) {
            this._leDrag = null;
            this.saveMeta();
          }
        };
        window.addEventListener('pointerup', endDrag);
        window.addEventListener('pointercancel', endDrag);
      }

      if (this.dom.leSizeSlider) {
        this.dom.leSizeSlider.addEventListener('input', () => {
          if (!this.layoutEditing) return;
          const key = this._leSelectedKey || 'primary';
          const sc = clampVal(parseFloat(this.dom.leSizeSlider.value) || 1.0, 0.6, 1.6);
          const map = this._ensureCustomLayoutSeeded();
          const entry = map[key] || { xPct: 0.5, yPct: 0.5, scale: 1.0 };
          entry.scale = sc;
          map[key] = entry;
          if (this.dom.leSizeVal) this.dom.leSizeVal.textContent = `${Math.round(sc * 100)}%`;
          this._applyCustomLayout();
          this.saveMeta();
        });
      }

      if (this.dom.leResetBtn) {
        this.dom.leResetBtn.addEventListener('click', () => {
          this.meta.settings.customLayout = null;
          this._applyCustomLayout();
          this.saveMeta();
          selectKey(this._leSelectedKey || 'primary');
          this.showToast('CONTROLS RESET', 'gold');
        });
      }

      if (this.dom.leDoneBtn) {
        this.dom.leDoneBtn.addEventListener('click', () => {
          this.closeLayoutEditor();
        });
      }
    }

    openLayoutEditor() {
      this._leReturnToTitle = (this.mode === 'title');
      this.closeModal(true);
      this.layoutEditing = true;
      if (this.engine) this.engine.paused = true;
      document.body.classList.add('layout-editing');
      if (this.dom.layoutEditorBar) this.dom.layoutEditorBar.classList.remove('hidden');
      this._applyCustomLayout();
      if (this._leSelectKey) this._leSelectKey('primary');
    }

    closeLayoutEditor() {
      this.layoutEditing = false;
      this._leDrag = null;
      document.body.classList.remove('layout-editing');
      if (this.dom.layoutEditorBar) this.dom.layoutEditorBar.classList.add('hidden');
      for (const c of this._getEditableControls()) {
        c.el.classList.remove('le-selected');
      }
      if (this.engine) this.engine.paused = false;
      this.saveMeta();
      this._updateTouchVisibility();
      this._applyCustomLayout();
      this.showToast('CONTROLS SAVED', 'gold');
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
      this.dom.titleSealBadge.innerHTML = `${iconSvg('st_seal')}<span>${this.meta.activeSealTier}S</span>`;
      this.dom.titleShardsBadge.innerHTML = `${iconSvg('stat_shard')}<span>${this.meta.emberShards}</span>`;
      this.dom.titleLoreBadge.innerHTML = `${iconSvg('st_lore_tablet')}<span>${this.meta.discoveredLore.length}/${totalLore}</span>`;

      this.savedRun = storageGet(STORAGE_RUN_KEY);
      if (this.savedRun && this.savedRun.biomeId) {
        const biomeObj = window.REV.DATA && window.REV.DATA.BIOMES && window.REV.DATA.BIOMES[this.savedRun.biomeId];
        const bName = biomeObj ? biomeObj.name : this.savedRun.biomeId;
        this.dom.btnContinueRun.classList.remove('hidden');
        this.dom.btnContinueSub.textContent = `${bName} · ${this.savedRun.sealTier || 0}S`;
      } else {
        this.dom.btnContinueRun.classList.add('hidden');
      }
    }

    _showSoulsDeath() {
      this._hideCompareTray();
      this._soulsShownAt = performance.now();
      document.body.classList.add('death-blackout');
      if (this.dom.soulsDeathOverlay) {
        this.dom.soulsDeathOverlay.classList.remove('hidden');
        this.dom.soulsDeathOverlay.classList.remove('is-active');
        this.dom.soulsDeathOverlay.classList.remove('is-skipped');
        // Force reflow so Souls slow-fade CSS animations restart cleanly on every death
        void this.dom.soulsDeathOverlay.offsetWidth;
        this.dom.soulsDeathOverlay.classList.add('is-active');
        if (!this._soulsSkipBound) {
          this._soulsSkipBound = true;
          this.dom.soulsDeathOverlay.addEventListener('pointerdown', (e) => {
            if (e.target && e.target.closest && e.target.closest('.souls-btn')) return;
            if (performance.now() - (this._soulsShownAt || 0) > 450) {
              this.dom.soulsDeathOverlay.classList.add('is-skipped');
            }
          });
        }
      }
    }

    _hideSoulsDeath() {
      document.body.classList.remove('death-blackout');
      if (this.dom.soulsDeathOverlay) {
        this.dom.soulsDeathOverlay.classList.remove('is-active');
        this.dom.soulsDeathOverlay.classList.remove('is-skipped');
        this.dom.soulsDeathOverlay.classList.add('hidden');
      }
    }

    enterMonumentHub() {
      this._hideSoulsDeath();
      this.mode = 'playing';
      this.dom.titleScreen.classList.add('hidden');
      this.dom.hudLayer.classList.remove('hidden');
      this._hideCompareTray();
      this._updateTouchVisibility();
      if (this.engine && typeof this.engine.startHub === 'function') {
        this.engine.startHub(this._toEngineMeta(), { playAwakening: true });
      }
      this.saveMeta();
    }

    continueSavedRun() {
      this._hideSoulsDeath();
      if (!this.savedRun || !this.engine || typeof this.engine.loadRunState !== 'function') {
        this.enterMonumentHub();
        return;
      }
      this.mode = 'playing';
      this.dom.titleScreen.classList.add('hidden');
      this.dom.hudLayer.classList.remove('hidden');
      this._hideCompareTray();
      this._updateTouchVisibility();
      this.engine.loadRunState(this.savedRun, this._toEngineMeta());
      this.showToast('RUN RESTORED', 'gold');
    }

    returnToTitle() {
      this._hideSoulsDeath();
      this.saveAll();
      this.closeModal();
      this._hideCompareTray();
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

          // Auto-save & gently auto-fade biome banner whenever biome changes
          const curBiomeId = state.biome && state.biome.id;
          if (curBiomeId && curBiomeId !== this.lastBiomeId) {
            this.lastBiomeId = curBiomeId;
            this._passageFlaskBought = false;
            if (this.dom.hudBiome) {
              this.dom.hudBiome.classList.remove('biome-faded');
              if (this.biomeFadeTimer) clearTimeout(this.biomeFadeTimer);
              this.biomeFadeTimer = setTimeout(() => {
                if (this.dom.hudBiome) this.dom.hudBiome.classList.add('biome-faded');
              }, 3200);
            }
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
    _syncSlotIcon(el, iconEl, tierEl, item, fallbackId, iconCls) {
      if (!el) return;
      const isEmpty = !item;
      el.classList.toggle('is-empty', isEmpty);
      const nextId = (item && item.id) || fallbackId || '';
      if (iconEl && el.dataset.iconId !== nextId) {
        el.dataset.iconId = nextId;
        iconEl.innerHTML = nextId ? iconSvg(nextId, iconCls || 'dc-icon') : '';
      }
      if (tierEl) {
        const tierTxt = (item && item.level > 1) ? toRoman(item.level) : '';
        if (tierEl.textContent !== tierTxt) tierEl.textContent = tierTxt;
      }
      if (item && item.name) {
        el.title = item.name;
      }
      this._applyVirtueTint(el, item);
    }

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

      // Dead Cells No-Hit Kill Streak & Speed Boost Icon
      const ks = p.killStreak || 0;
      if (this.dom.hudStreak) {
        this.dom.hudStreak.classList.toggle('hidden', ks <= 0);
        this.dom.hudStreak.classList.toggle('streak-gold', ks >= 15);
        if (this.dom.hudStreakCount) this.dom.hudStreakCount.textContent = String(ks);
      }
      if (this.dom.hudSpeed) {
        this.dom.hudSpeed.classList.toggle('hidden', !(p.speedBoostTimer > 0));
      }

      // Biome Banner (hidden during active boss fight so boss title isn't duplicated above the Boss HP bar)
      const boss = state.boss;
      const bossActive = !!(boss && !boss.dead && boss.hp > 0);
      if (state.biome) {
        this.dom.hudBiomeName.textContent = bossActive ? '' : (state.biome.name || 'Iron Citadel');
        this.dom.hudBiomeSub.textContent = bossActive ? '' : (state.biome.tier === 0 ? 'HUB' : (state.mode === 'transition' ? 'PASSAGE' : `T${state.biome.tier}`));
      }

      // Boss Bar
      if (bossActive) {
        this.dom.hudBoss.classList.remove('hidden');
        this.dom.hudBossName.textContent = (boss.name || 'CITADEL TITAN').toUpperCase();
        this.dom.hudBossSub.textContent = boss.phase ? `PHASE ${boss.phase}` : 'TITAN';
        const bpct = Math.max(0, Math.min(100, (boss.hp / Math.max(1, boss.maxHp)) * 100));
        this.dom.hudBossFill.style.width = `${bpct}%`;
      } else {
        this.dom.hudBoss.classList.add('hidden');
      }

      // Dynamic Equipped Weapon/Relic/Skill Icons (Desktop 52x52 Tiles + Touch Buttons)
      const loadout = p.loadout || {};
      const primary = p.primary || loadout.primary;
      const secondary = p.secondary || loadout.secondary;
      const skill1 = (Array.isArray(p.skills) ? p.skills[0] : null) || loadout.skill1;
      const skill2 = (Array.isArray(p.skills) ? p.skills[1] : null) || loadout.skill2;

      this._syncSlotIcon(this.dom.slotPrimary, this.dom.slotPrimaryIcon, this.dom.slotPrimaryTier, primary, 'vigilant_edge', 'dc-icon');
      this._syncSlotIcon(this.dom.slotSecondary, this.dom.slotSecondaryIcon, this.dom.slotSecondaryTier, secondary, 'aegis_shield', 'dc-icon');
      this._syncSlotIcon(this.dom.slotSkill1, this.dom.slotSkill1Icon, this.dom.slotSkill1Tier, skill1, '', 'dc-icon');
      this._syncSlotIcon(this.dom.slotSkill2, this.dom.slotSkill2Icon, this.dom.slotSkill2Tier, skill2, '', 'dc-icon');

      this._syncSlotIcon(this.dom.tbtnPrimary, this.dom.tbtnPrimaryIcon, this.dom.tbtnPrimaryTier, primary, 'vigilant_edge', 'dc-icon dc-icon-lg');
      this._syncSlotIcon(this.dom.tbtnSecondary, this.dom.tbtnSecondaryIcon, this.dom.tbtnSecondaryTier, secondary, 'aegis_shield', 'dc-icon');
      this._syncSlotIcon(this.dom.tbtnSkill1, this.dom.tbtnSkill1Icon, this.dom.tbtnSkill1Tier, skill1, '', 'dc-icon');
      this._syncSlotIcon(this.dom.tbtnSkill2, this.dom.tbtnSkill2Icon, this.dom.tbtnSkill2Tier, skill2, '', 'dc-icon');

      const cds = p.cooldowns || {};
      const dashCd = p.dashCooldown || 0;
      const dashMax = p.dashCooldownMax || 0.42;
      const secCd = p.secondaryCooldown != null ? p.secondaryCooldown : (cds.secondary || 0);
      const secMax = (secondary && secondary.cooldown) || 1.2;
      const sk1Cd = (Array.isArray(p.skillCooldowns) && p.skillCooldowns[0] != null) ? p.skillCooldowns[0] : (cds.skill1 || 0);
      const sk1Max = (skill1 && skill1.cooldown) || 6;
      const sk2Cd = (Array.isArray(p.skillCooldowns) && p.skillCooldowns[1] != null) ? p.skillCooldowns[1] : (cds.skill2 || 0);
      const sk2Max = (skill2 && skill2.cooldown) || 6;

      this._setCooldownUI('dash', null, null, this.dom.tbtnDash, this.dom.tbtnDashCd, this.dom.tbtnDashFill, dashCd, dashMax, true);
      this._setCooldownUI('secondary', this.dom.slotSecondary, this.dom.slotSecondaryCd, this.dom.tbtnSecondary, this.dom.tbtnSecondaryCd, this.dom.tbtnSecondaryFill, secCd, secMax, false);
      this._setCooldownUI('skill1', this.dom.slotSkill1, this.dom.slotSkill1Cd, this.dom.tbtnSkill1, this.dom.tbtnSkill1Cd, this.dom.tbtnSkill1Fill, sk1Cd, sk1Max, false);
      this._setCooldownUI('skill2', this.dom.slotSkill2, this.dom.slotSkill2Cd, this.dom.tbtnSkill2, this.dom.tbtnSkill2Cd, this.dom.tbtnSkill2Fill, sk2Cd, sk2Max, false);

      // Oath Perks 26x26 SVG Badges
      const oaths = p.oathPerks || [];
      if (this.dom.hudOaths.dataset.sig !== oaths.join(',')) {
        this.dom.hudOaths.dataset.sig = oaths.join(',');
        this.dom.hudOaths.innerHTML = '';
        const perksMap = (window.REV.DATA && window.REV.DATA.PERKS_BY_ID) || {};
        oaths.forEach((id) => {
          const perk = perksMap[id];
          const badge = document.createElement('span');
          badge.className = `oath-badge ${perk ? 'v-' + perk.virtue : ''}`;
          badge.title = perk ? perk.name : id;
          badge.innerHTML = iconSvg(id);
          this.dom.hudOaths.appendChild(badge);
        });
      }

      // Progress Counter ([act_foes] X/Y — hidden in Hub/Passage)
      const enemies = state.enemies || [];
      const total = enemies.length;
      const inSanctuary = state.mode === 'hub' || state.mode === 'transition' || total === 0;
      this.dom.hudProgress.classList.toggle('hidden', inSanctuary);
      if (!inSanctuary) {
        const alive = enemies.filter(e => !e.dead && e.hp > 0).length;
        const progKey = `${alive}/${total}`;
        if (this.dom.hudProgress.dataset.sig !== progKey) {
          this.dom.hudProgress.dataset.sig = progKey;
          this.dom.hudProgress.innerHTML = `${iconSvg('act_foes')}<span>${progKey}</span>`;
        }
      }

      // Minimap
      this._renderMinimap(state);
    }

    _applyVirtueTint(el, item) {
      if (!el) return;
      el.classList.remove('v-temper', 'v-acuity', 'v-bastion', 'v-dual');
      el.style.removeProperty('--v1');
      el.style.removeProperty('--v2');
      const vs = item && Array.isArray(item.virtues) ? item.virtues : [];
      if (vs.length >= 2 && VIRTUE_HEX[vs[0]] && VIRTUE_HEX[vs[1]]) {
        el.style.setProperty('--v1', VIRTUE_HEX[vs[0]]);
        el.style.setProperty('--v2', VIRTUE_HEX[vs[1]]);
        el.classList.add('v-dual', `v-${vs[0]}`);
      } else if (vs.length >= 1 && VIRTUE_HEX[vs[0]]) {
        el.style.setProperty('--v1', VIRTUE_HEX[vs[0]]);
        el.classList.add(`v-${vs[0]}`);
      }
    }

    _triggerReadyPop(el) {
      if (!el) return;
      el.classList.remove('cd-ready-pop');
      void el.offsetWidth;
      el.classList.add('cd-ready-pop');
      setTimeout(() => el.classList.remove('cd-ready-pop'), 300);
    }

    _setCooldownUI(slotKey, slotTileEl, slotCdEl, touchBtnEl, touchCdTextEl, touchFillEl, sec, maxSec, hideShortText) {
      const isCooling = sec > 0.04;
      const wasCooling = !!this.prevCooling[slotKey];
      this.prevCooling[slotKey] = isCooling;

      if (isCooling) {
        const pct = Math.max(0, Math.min(100, (sec / Math.max(0.05, maxSec || 1)) * 100));
        const txt = sec >= 10 ? `${Math.ceil(sec)}` : `${sec.toFixed(1)}`;
        if (slotCdEl) {
          slotCdEl.textContent = `${txt}s`;
          slotCdEl.classList.add('cooling');
        }
        if (touchBtnEl) touchBtnEl.classList.add('cooling');
        if (touchFillEl) touchFillEl.style.setProperty('--cd-pct', pct.toFixed(1));
        if (touchCdTextEl) touchCdTextEl.textContent = (hideShortText && sec < 0.5) ? '' : txt;
      } else {
        if (slotCdEl) slotCdEl.classList.remove('cooling');
        if (touchBtnEl) touchBtnEl.classList.remove('cooling');
        if (touchFillEl) touchFillEl.style.setProperty('--cd-pct', '0');
        if (touchCdTextEl) touchCdTextEl.textContent = '';
        if (wasCooling) {
          this._triggerReadyPop(touchBtnEl);
          this._triggerReadyPop(slotTileEl);
        }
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

      // Dead Cells style player-centered local minimap (~3.5 rooms wide) for large biomes; full-map for Hub/Passage/Boss
      const p = state.player;
      const viewW = w > 2800 ? 2560 : w;
      const pcx = p ? (p.x + (p.w || 22) * 0.5) : (w * 0.5);
      const camLeft = Math.max(0, Math.min(w - viewW, pcx - viewW * 0.5));
      const sx = cw / Math.max(1, viewW);
      const sy = ch / Math.max(1, h);
      const mx = (wx) => (wx - camLeft) * sx;

      // Tile grid with exact standardized tile IDs:
      // 1=SOLID, 2=PLATFORM, 3=BREAKABLE (amber), 4=WATER (cyan), 5=SPIKE (crimson), 6=BREAKABLE_WALL (dim gold)
      if (Array.isArray(state.world.tiles)) {
        const tiles = state.world.tiles;
        const rows = state.world.rows || tiles.length;
        const cols = state.world.cols || (tiles[0] ? tiles[0].length : 0);
        const startCol = Math.max(0, Math.floor(camLeft / tileSize) - 1);
        const endCol = Math.min(cols - 1, Math.ceil((camLeft + viewW) / tileSize) + 1);
        const tw = Math.max(1.2, tileSize * sx + 0.3);
        const th = Math.max(1.2, tileSize * sy + 0.3);
        for (let r = 0; r < rows; r++) {
          const row = tiles[r];
          if (!row) continue;
          for (let c = startCol; c <= endCol; c++) {
            const t = row[c];
            if (!t) continue;
            if (t === 1) ctx.fillStyle = 'rgba(130, 148, 182, 0.56)';
            else if (t === 2) ctx.fillStyle = 'rgba(196, 212, 240, 0.50)';
            else if (t === 3) ctx.fillStyle = '#e09a3e';
            else if (t === 4) ctx.fillStyle = '#45c4e8';
            else if (t === 5) ctx.fillStyle = '#e03c45';
            else if (t === 6) ctx.fillStyle = '#d4b45a';
            else continue;
            ctx.fillRect(mx(c * tileSize), r * tileSize * sy, tw, th);
          }
        }
      } else {
        ctx.fillStyle = 'rgba(130, 145, 175, 0.45)';
        const plats = state.world.platforms || state.world.solids;
        if (Array.isArray(plats)) {
          for (let i = 0; i < plats.length; i++) {
            const pl = plats[i];
            ctx.fillRect(mx(pl.x), pl.y * sy, Math.max(1.5, pl.w * sx), Math.max(1.5, pl.h * sy));
          }
        }
      }

      // Intact Smashable Doors (vertical tan bars)
      const doors = state.doors || state.world.doors || [];
      if (Array.isArray(doors) && doors.length) {
        ctx.fillStyle = '#d4a66a';
        for (let i = 0; i < doors.length; i++) {
          const d = doors[i];
          if (d.state === 'smashed' || d.state === 'open' || d.intact === false) continue;
          const dx = mx(d.x);
          if (dx < -4 || dx > cw + 4) continue;
          ctx.fillRect(dx, d.y * sy, Math.max(1.8, (d.w || 16) * sx), Math.max(3, (d.h || 96) * sy));
        }
      }

      // Interactables (Fountain=emerald, Reward Door=gold, Power Scroll=gold, Biome Door=bright arch)
      const inters = state.interactables || [];
      for (let i = 0; i < inters.length; i++) {
        const it = inters[i];
        if (it.used) continue;
        const k = it.kind || it.type || '';
        const ix = mx(it.x);
        if (ix < -4 || ix > cw + 4) continue;
        const iy = it.y * sy;
        if (k === 'healing_fountain') {
          ctx.fillStyle = '#2ec27e';
          ctx.fillRect(ix - 2, iy - 2.5, 4, 4);
        } else if (k === 'reward_door') {
          ctx.fillStyle = '#f5c84c';
          ctx.fillRect(ix - 1.5, iy - 3.5, 3, 5);
        } else if (k === 'virtue_pick' || k === 'virtue') {
          ctx.fillStyle = '#ffd966';
          ctx.beginPath();
          ctx.moveTo(ix, iy - 3);
          ctx.lineTo(ix + 2.5, iy);
          ctx.lineTo(ix, iy + 3);
          ctx.lineTo(ix - 2.5, iy);
          ctx.closePath();
          ctx.fill();
        } else if (k === 'biome_door' || k === 'biome_exit' || k === 'exit_gate' || k === 'citadel_gate') {
          ctx.fillStyle = '#ffe58f';
          ctx.fillRect(ix - 2, iy - 4, 4, 5.5);
        } else {
          ctx.fillStyle = '#5bd4ff';
          ctx.fillRect(ix - 1.5, iy - 2, 3, 3);
        }
      }

      // Enemies (Gold dot for Elites, Crimson for regular foes)
      const enemies = state.enemies || [];
      for (let i = 0; i < enemies.length; i++) {
        const en = enemies[i];
        if (en.dead || en.hp <= 0) continue;
        const ex = mx(en.x);
        if (ex < -3 || ex > cw + 3) continue;
        ctx.fillStyle = en.isElite ? '#f5c542' : '#e04b4b';
        const esz = en.isElite ? 3 : 2.2;
        ctx.fillRect(ex - esz * 0.5, en.y * sy - esz * 0.5, esz, esz);
      }

      // Player Beacon
      if (state.player) {
        const pxM = mx(state.player.x + (state.player.w || 22) * 0.5);
        const pyM = (state.player.y + (state.player.h || 42) * 0.5) * sy;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(pxM - 2, pyM - 2, 4, 4);
      }
    }

    // ------------------------------------------------------------------------
    // Non-Blocking Floating Gear Compare Card (#dc-compare-tray)
    // ------------------------------------------------------------------------
    _buildCompactItemCardHTML(item, roleCls, virtues, deltaBaseDps, isSkill) {
      if (!item) {
        return `
          <div class="cmp-card ${roleCls}">
            <div class="cmp-top">
              <span class="cmp-ico">${iconSvg('act_swap')}</span>
              <div class="cmp-meta">
                <div class="cmp-name">EMPTY</div>
              </div>
            </div>
          </div>
        `;
      }
      const vs = Array.isArray(item.virtues) ? item.virtues : [];
      let vStyle = '';
      let vCls = '';
      if (vs.length >= 2 && VIRTUE_HEX[vs[0]] && VIRTUE_HEX[vs[1]]) {
        vStyle = `--v1:${VIRTUE_HEX[vs[0]]};--v2:${VIRTUE_HEX[vs[1]]};`;
        vCls = 'v-dual';
      } else if (vs[0] && VIRTUE_HEX[vs[0]]) {
        vStyle = `--v1:${VIRTUE_HEX[vs[0]]};`;
      }

      const tier = item.level > 1 ? toRoman(item.level) : 'I';
      let statHtml = '';
      if (isSkill) {
        const cd = (item.cooldown || 6).toFixed(1).replace(/\.0$/, '');
        statHtml = `${iconSvg('stat_cd')}<span>${cd}s</span>`;
        if (item.baseDamage > 0) {
          statHtml += `${iconSvg('stat_dps')}<span>${Math.round(item.baseDamage * (1 + ((item.level || 1) - 1) * 0.22))}</span>`;
        }
      } else {
        const dps = calcItemDps(item, virtues);
        let deltaHtml = '';
        if (typeof deltaBaseDps === 'number' && deltaBaseDps > 0) {
          const diff = dps - deltaBaseDps;
          if (diff > 0) deltaHtml = `<span class="cmp-delta-up">&#9650;+${diff}</span>`;
          else if (diff < 0) deltaHtml = `<span class="cmp-delta-dn">&#9660;${diff}</span>`;
        }
        statHtml = `${iconSvg('stat_dps')}<span>${dps}</span>${deltaHtml}`;
      }

      const crit = iconCritPill(item);
      const st = iconStatusBadge(item.status);
      const affixes = Array.isArray(item.affixes) ? item.affixes.slice(0, 3).map(iconAffixChip).join('') : '';

      return `
        <div class="cmp-card ${roleCls} ${vCls}" style="${vStyle}">
          <div class="cmp-top">
            <span class="cmp-ico">${iconSvg(item.id)}</span>
            <div class="cmp-meta">
              <div class="cmp-title-row">
                <span class="cmp-name">${shortLabel(item.name || item.id)}</span>
                <span class="cmp-tier">${tier}</span>
              </div>
              <div class="cmp-stat-row">${statHtml}</div>
            </div>
          </div>
          ${(crit || st || affixes) ? `<div class="dc-pill-row">${crit}${st}${affixes}</div>` : ''}
        </div>
      `;
    }

    _resolveCompareChoice(payload, choice) {
      const eng = this.engine;
      if (eng) {
        if (typeof eng.resolveFloorPickup === 'function') {
          eng.resolveFloorPickup(payload.id || payload.interactableId, choice);
        } else if (typeof eng.applyModalChoice === 'function') {
          eng.applyModalChoice('relic_pickup', Object.assign({ interactableId: payload.id || payload.interactableId }, choice));
        }
      }
      this.sound.play(choice.action === 'salvage' ? 'gold_collect' : 'recruit');
      this._hideCompareTray();
      this.saveAll();
    }

    _showCompareTray(payload) {
      const tray = this.dom.dcCompareTray;
      if (!tray || !payload || !payload.offer) return;
      const offer = payload.offer;
      const item = offer.item || offer;
      const slot = offer.slot || 'primary';
      const cost = payload.cost || 0;
      const state = this.engine ? this.engine.getState() : null;
      const p = (state && state.player) || {};
      const virtues = payload.virtues || p.virtues || { temper: 1, acuity: 1, bastion: 1 };
      const gold = payload.gold != null ? payload.gold : (p.gold || 0);
      const skills = payload.skills || (Array.isArray(p.skills) ? p.skills : [null, null]);
      const isSkill = slot === 'skill' || slot === 'skill1' || slot === 'skill2';

      let current = payload.current;
      if (current === undefined) {
        if (slot === 'primary') current = p.primary || (p.loadout && p.loadout.primary);
        else if (slot === 'secondary') current = p.secondary || (p.loadout && p.loadout.secondary);
        else current = skills[0] || null;
      }

      const key = `${payload.id || ''}:${item.id}:${item.level || 1}:${cost}:${gold}:${current ? current.id : 'none'}`;
      if (this.compareKey === key && !tray.classList.contains('hidden')) return;
      this.compareKey = key;

      const curDps = (!isSkill && current) ? calcItemDps(current, virtues) : 0;
      const salvageGold = payload.salvageGold || (25 + ((item.level || 1) * 15));
      const canAfford = cost <= 0 || gold >= cost;

      tray.innerHTML = `
        <div class="cmp-grid">
          ${this._buildCompactItemCardHTML(current, 'is-current', virtues, null, isSkill)}
          ${this._buildCompactItemCardHTML(item, 'is-ground', virtues, curDps, isSkill)}
        </div>
        <div class="cmp-actions" id="cmp-actions-row"></div>
      `;

      const actRow = tray.querySelector('#cmp-actions-row');
      if (isSkill) {
        [0, 1].forEach((idx) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `cmp-btn ${idx === 0 ? 'cmp-btn-primary' : ''}`;
          btn.disabled = !canAfford;
          const existing = skills[idx];
          const existingMini = existing ? iconSvg(existing.id) : '';
          btn.innerHTML = cost > 0
            ? `${iconSvg('stat_gold')}<span>${cost}</span><span>&rarr; ${idx === 0 ? 'I' : 'II'}</span>`
            : `${iconSvg('act_swap')}<span>${idx === 0 ? 'I' : 'II'}</span>${existingMini}`;
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            this._resolveCompareChoice(payload, { action: 'equip', skillSlot: idx, targetSlot: idx === 0 ? 'skill1' : 'skill2', offer });
          });
          actRow.appendChild(btn);
        });
      } else {
        const eqBtn = document.createElement('button');
        eqBtn.type = 'button';
        eqBtn.className = 'cmp-btn cmp-btn-primary';
        eqBtn.disabled = !canAfford;
        eqBtn.innerHTML = cost > 0
          ? `${iconSvg('stat_gold')}<span>${cost}</span>`
          : `${iconSvg('act_swap')}<span>SWAP</span>`;
        eqBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this._resolveCompareChoice(payload, { action: 'equip', targetSlot: slot, offer });
        });
        actRow.appendChild(eqBtn);
      }

      if (cost <= 0) {
        const salBtn = document.createElement('button');
        salBtn.type = 'button';
        salBtn.className = 'cmp-btn cmp-btn-salvage';
        salBtn.innerHTML = `${iconSvg('act_salvage')}<span>+${salvageGold}</span>`;
        salBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this._resolveCompareChoice(payload, { action: 'salvage', offer });
        });
        actRow.appendChild(salBtn);
      }

      if (this.dom.hudToasts) this.dom.hudToasts.innerHTML = '';
      tray.classList.remove('hidden');
    }

    _hideCompareTray() {
      this.compareKey = '';
      if (this.dom.dcCompareTray) {
        this.dom.dcCompareTray.classList.add('hidden');
      }
    }

    _showLoreWhisper(payload) {
      const el = this.dom.dcLoreWhisper;
      if (!el || !payload) return;
      const tid = payload.id || payload.tabletId || (payload.tablet && payload.tablet.id);
      if (tid && !this.meta.discoveredLore.includes(tid)) {
        this.meta.discoveredLore.push(tid);
        this.saveMeta();
      }
      const title = payload.title || (payload.tablet && payload.tablet.title) || 'TABLET';
      const lines = Array.isArray(payload.lines)
        ? payload.lines.join(' ')
        : (payload.text || (payload.tablet && Array.isArray(payload.tablet.lines) ? payload.tablet.lines.join(' ') : ''));
      const totalLore = (window.REV.DATA && window.REV.DATA.LORE_TABLETS) ? window.REV.DATA.LORE_TABLETS.length : 12;
      const count = payload.discoveredCount || this.meta.discoveredLore.length;

      el.innerHTML = `
        <div class="whisper-head">${iconSvg('st_lore_tablet')}<span>${title} &middot; ${count}/${totalLore}</span></div>
        ${lines ? `<div class="whisper-line">${lines}</div>` : ''}
      `;
      el.classList.remove('hidden');
      if (this.whisperTimer) clearTimeout(this.whisperTimer);
      this.whisperTimer = setTimeout(() => {
        el.classList.add('hidden');
      }, 4500);
    }

    // ------------------------------------------------------------------------
    // Engine -> UI Event Handler
    // ------------------------------------------------------------------------
    onUIEvent(type, payload) {
      switch (type) {
        case 'interact_prompt': {
          this.interactPrompt = payload || null;
          if (payload && (payload.label || payload.offer)) {
            const icId = interactIconForKind(payload.kind);
            if (this.dom.tbtnInteractIcon && this.dom.tbtnInteract.dataset.iconId !== icId) {
              this.dom.tbtnInteract.dataset.iconId = icId;
              this.dom.tbtnInteractIcon.innerHTML = iconSvg(icId, 'dc-icon');
            }
            this.dom.tbtnInteract.classList.remove('hidden');
            this.dom.tbtnInteractSub.textContent = payload.shortLabel || 'USE';

            const touchVisible = this.dom.touchControls && !this.dom.touchControls.classList.contains('hidden');
            if (payload.kind === 'relic_pickup' && payload.offer) {
              this.dom.hudInteractBanner.classList.add('hidden');
              const pLive = this.engine && this.engine.player;
              const inCombatAction = !!(pLive && (pLive.attackTimer > 0 || pLive.dodgeTimer > 0));
              if (inCombatAction) {
                this._hideCompareTray();
              } else {
                this._showCompareTray(payload);
              }
            } else {
              this._hideCompareTray();
              if (touchVisible) {
                this.dom.hudInteractBanner.classList.add('hidden');
              } else {
                this.dom.hudInteractBanner.classList.remove('hidden');
                if (this.dom.hudInteractIcon) this.dom.hudInteractIcon.innerHTML = iconSvg(icId);
                this.dom.hudInteractText.textContent = payload.label || 'INTERACT';
              }
            }
          } else {
            this._hideCompareTray();
            this.dom.hudInteractBanner.classList.add('hidden');
            this.dom.tbtnInteract.classList.add('hidden');
          }
          break;
        }

        case 'lore_whisper':
          this._showLoreWhisper(payload);
          break;

        case 'toast':
          this.showToast(
            typeof payload === 'string' ? payload : (payload && payload.text) || '',
            payload && payload.kind
          );
          break;

        case 'open_modal':
          if (payload && payload.type) {
            this._hideCompareTray();
            this.openModal(payload.type, payload);
          }
          break;

        case 'save_request':
          if (payload && payload.meta) {
            this.meta = mergeMetaSave(payload.meta);
          }
          this.saveAll();
          break;

        case 'death_start':
          this._showSoulsDeath();
          break;

        case 'run_end':
          if (this.engine && this.engine.player && this.engine.player.hp > 0 && this.engine.player.state !== 'SHATTERED') {
            break;
          }
          this._hideCompareTray();
          this.savedRun = null;
          storageRemove(STORAGE_RUN_KEY);
          if (payload && payload.meta) this.meta = mergeMetaSave(payload.meta);
          this.saveMeta();
          if (this.dom.soulsDeathOverlay && this.dom.soulsDeathOverlay.classList.contains('hidden')) {
            this._showSoulsDeath();
          }
          break;

        case 'victory':
          this._hideCompareTray();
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
      if (this.dom.dcCompareTray && !this.dom.dcCompareTray.classList.contains('hidden')) return;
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
      this.dom.modalBox.className = 'modal-box';
      this.dom.modalBackdrop.classList.remove('is-death-backdrop');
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
          this.dom.modalTitle.textContent = 'CITADEL';
          this.dom.modalSubtitle.textContent = '';
          this._addFooterBtn('CLOSE', 'btn-gold', () => this.closeModal());
      }
    }

    closeModal(skipEngineCancel) {
      const prev = this.activeModal;
      this._stopSwordPreview();
      this.activeModal = null;
      this.dom.modalBackdrop.classList.remove('is-death-backdrop');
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

    _addFooterBtn(label, cls, onClick, isHtml) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `btn-forge btn-sm btn-inline ${cls || ''}`;
      if (isHtml) btn.innerHTML = label;
      else btn.textContent = label;
      btn.addEventListener('click', onClick);
      this.dom.modalFooter.appendChild(btn);
      return btn;
    }

    _buildSnapshotHTML(state) {
      const p = (state && state.player) || {};
      const loadout = p.loadout || {};
      const gear = [
        p.primary || loadout.primary,
        p.secondary || loadout.secondary,
        (Array.isArray(p.skills) ? p.skills[0] : null) || loadout.skill1,
        (Array.isArray(p.skills) ? p.skills[1] : null) || loadout.skill2
      ];
      const v = p.virtues || { temper: 1, acuity: 1, bastion: 1 };
      const oaths = Array.isArray(p.oathPerks) ? p.oathPerks : [];
      const perksMap = (window.REV.DATA && window.REV.DATA.PERKS_BY_ID) || {};

      const gearHtml = gear.map((it) => {
        if (!it) return '<span class="snap-tile is-empty"></span>';
        const vs = Array.isArray(it.virtues) ? it.virtues : [];
        let style = '';
        let cls = '';
        if (vs.length >= 2 && VIRTUE_HEX[vs[0]] && VIRTUE_HEX[vs[1]]) {
          style = `--v1:${VIRTUE_HEX[vs[0]]};--v2:${VIRTUE_HEX[vs[1]]};`;
          cls = 'v-dual';
        } else if (vs[0] && VIRTUE_HEX[vs[0]]) {
          style = `--v1:${VIRTUE_HEX[vs[0]]};`;
        }
        return `<span class="snap-tile ${cls}" style="${style}" title="${it.name || it.id}">${iconSvg(it.id)}</span>`;
      }).join('');

      const oathHtml = oaths.map((id) => {
        const pk = perksMap[id];
        return `<span class="oath-badge ${pk ? 'v-' + pk.virtue : ''}" title="${pk ? pk.name : id}">${iconSvg(id)}</span>`;
      }).join('');

      return `
        <div class="pause-snapshot">
          <div class="snap-gear-row">${gearHtml}</div>
          <div class="virtue-row">
            <span class="virtue-stat v-temper"><i class="v-gem"></i><span>${v.temper || 1}</span></span>
            <span class="virtue-stat v-acuity"><i class="v-gem"></i><span>${v.acuity || 1}</span></span>
            <span class="virtue-stat v-bastion"><i class="v-gem"></i><span>${v.bastion || 1}</span></span>
          </div>
          ${oathHtml ? `<div class="oath-pips">${oathHtml}</div>` : ''}
        </div>
      `;
    }

    // 1. Modular Sword Forge Modal (Animated Preview + 5 Icon Tabs + Visual Swatch Tiles)
    _renderForgeModal() {
      this._stopSwordPreview();
      this.dom.modalBody.innerHTML = '';
      this.dom.modalFooter.innerHTML = '';

      const D = window.REV.DATA || {};
      const C = D.COSMETICS || {};
      const tabs = [
        { key: 'blades', equipKey: 'blade', icon: 'cos_blade', label: 'BLADE' },
        { key: 'guards', equipKey: 'guard', icon: 'cos_guard', label: 'GUARD' },
        { key: 'metals', equipKey: 'metal', icon: 'cos_metal', label: 'METAL' },
        { key: 'ribbons', equipKey: 'ribbon', icon: 'cos_ribbon', label: 'RIBBON' },
        { key: 'trails', equipKey: 'trail', icon: 'cos_trail', label: 'TRAIL' }
      ];

      this.dom.modalTitle.textContent = 'SWORD FORGE';
      this.dom.modalSubtitle.innerHTML = `<span class="title-stat-chip">${iconSvg('stat_shard')}<span>${this.meta.emberShards}</span></span>`;

      const previewWrap = document.createElement('div');
      previewWrap.className = 'forge-preview-wrap';
      const pCanvas = document.createElement('canvas');
      pCanvas.id = 'sword-preview-canvas';
      pCanvas.width = 340;
      pCanvas.height = 140;
      previewWrap.appendChild(pCanvas);
      this.dom.modalBody.appendChild(previewWrap);

      const tabRow = document.createElement('div');
      tabRow.className = 'tab-row';
      tabs.forEach((t) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `tab-btn btn-inline ${this.swordPreviewTab === t.key ? 'active' : ''}`;
        b.innerHTML = `${iconSvg(t.icon)}<span>${t.label}</span>`;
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
      grid.className = 'dc-icon-grid';

      items.forEach((item) => {
        const isUnlocked = unlocked.includes(item.id) || !item.unlockCost;
        const isEquipped = equippedId === item.id;
        const canBuy = isUnlocked || this.meta.emberShards >= item.unlockCost;

        const tile = document.createElement('button');
        tile.type = 'button';
        tile.className = `dc-tile is-clickable ${isEquipped ? 'equipped' : ''} ${!canBuy ? 'is-disabled' : ''}`;
        tile.disabled = isEquipped || !canBuy;

        // Visual swatch / silhouette preview
        const col = item.colors || {};
        let swatchStyle = 'background:#141a28;';
        let swatchInner = iconSvg(activeTab.icon);
        if (activeTab.key === 'metals') {
          swatchStyle = `background:linear-gradient(135deg, ${col.light || '#eef'} 0%, ${col.base || '#89a'} 52%, ${col.dark || '#234'} 100%);`;
          swatchInner = col.vein ? `<span style="width:100%;height:3px;background:${col.vein};transform:rotate(-35deg);"></span>` : '';
        } else if (activeTab.key === 'ribbons') {
          swatchStyle = `background:linear-gradient(135deg, ${col.tip || '#fff'} 0%, ${col.primary || '#c34'} 55%, ${col.secondary || '#512'} 100%);color:#fff;`;
        } else if (activeTab.key === 'trails') {
          swatchStyle = `background:radial-gradient(circle, ${col.inner || '#fff'} 10%, ${col.outer || '#6cf'} 65%, #0c1018 100%);color:${col.inner || '#fff'};`;
        } else {
          swatchStyle = `background:#111622;color:${col.edge || col.accent || col.primary || '#edf3ff'};`;
        }

        const badgeHtml = isEquipped
          ? `<span class="dc-micro-pill">${iconSvg('act_check')}<span>ON</span></span>`
          : isUnlocked
            ? `<span class="dc-micro-pill">${iconSvg('act_swap')}<span>EQUIP</span></span>`
            : `<span class="dc-micro-pill">${iconSvg('stat_shard')}<span>${item.unlockCost}</span></span>`;

        tile.innerHTML = `
          <span class="cos-swatch" style="${swatchStyle}">${swatchInner}</span>
          <span class="dc-tile-name">${shortLabel(item.name)}</span>
          ${badgeHtml}
        `;

        tile.addEventListener('click', () => {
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
        grid.appendChild(tile);
      });

      this.dom.modalBody.appendChild(grid);
      this._addFooterBtn(`${iconSvg('act_check')}<span>DONE</span>`, 'btn-gold', () => this.closeModal(), true);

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

    // 2. Virtue Scroll Picker (3 Tall Tap-Anywhere Vertical Cards + 1/2/3 Hotkeys — ZERO PROSE)
    _renderVirtueModal(payload) {
      this.dom.modalBox.classList.add('modal-virtue');
      this.dom.modalBody.innerHTML = '';
      this.dom.modalFooter.innerHTML = '';

      const state = this.engine ? this.engine.getState() : null;
      const v = (state && state.player && state.player.virtues) || (payload && payload.virtues) || { temper: 1, acuity: 1, bastion: 1 };
      const vHp = (window.REV.DATA && window.REV.DATA.VIRTUE_HP) || { temper: 20, acuity: 14, bastion: 34 };

      this.dom.modalTitle.textContent = 'POWER SCROLL';
      this.dom.modalSubtitle.textContent = 'BOOST MATCHING COLOR WEAPONS + MAX HP';

      const defs = [
        { key: 'temper', name: 'FURY', role: 'RED · MELEE', cls: 'virtue-card-temper', hpGain: vHp.temper != null ? vHp.temper : 20, keyNum: '1' },
        { key: 'acuity', name: 'CRAFT', role: 'PURPLE · SKILLS', cls: 'virtue-card-acuity', hpGain: vHp.acuity != null ? vHp.acuity : 14, keyNum: '2' },
        { key: 'bastion', name: 'GUARD', role: 'GREEN · HEAVY & HP', cls: 'virtue-card-bastion', hpGain: vHp.bastion != null ? vHp.bastion : 34, keyNum: '3' }
      ];

      const grid = document.createElement('div');
      grid.className = 'virtue-grid';

      defs.forEach((d) => {
        const cur = v[d.key] || 1;
        const card = document.createElement('button');
        card.type = 'button';
        card.className = `virtue-card ${d.cls}`;
        card.innerHTML = `
          <span class="virtue-hotkey">${d.keyNum}</span>
          <span class="virtue-emblem">${iconSvg(d.key)}</span>
          <span class="virtue-label">${d.name}</span>
          <span class="virtue-role">${d.role}</span>
          <span class="virtue-lvl">${cur} &rarr; ${cur + 1}</span>
          <div class="virtue-pills">
            <span class="dc-micro-pill">${iconSvg('stat_dps')}<span>+15%</span></span>
            <span class="dc-micro-pill">${iconSvg('stat_hp')}<span>+${d.hpGain} HP</span></span>
          </div>
        `;
        card.addEventListener('click', () => {
          this.sound.play('virtue');
          this._commitChoice('virtue_pick', { virtue: d.key, interactableId: payload && payload.interactableId });
        });
        grid.appendChild(card);
      });

      this.dom.modalBody.appendChild(grid);
    }

    // 3. Relic / Stance Icon-First Fallback Modal (used only if open_modal('relic_pickup') is explicitly emitted)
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
      const virtues = p.virtues || { temper: 1, acuity: 1, bastion: 1 };
      const gold = (payload && payload.gold != null) ? payload.gold : (p.gold || 0);
      const isSkill = slot === 'skill' || slot === 'skill1' || slot === 'skill2';

      let current = payload && payload.current;
      if (current === undefined) {
        if (slot === 'primary') current = p.primary || (p.loadout && p.loadout.primary);
        else if (slot === 'secondary') current = p.secondary || (p.loadout && p.loadout.secondary);
        else current = (Array.isArray(p.skills) ? p.skills[0] : null) || (p.loadout && p.loadout.skill1);
      }

      this.dom.modalTitle.textContent = slot === 'primary' ? 'STANCE' : 'RELIC';
      this.dom.modalSubtitle.innerHTML = cost > 0
        ? `<span class="title-stat-chip">${iconSvg('stat_gold')}<span>${cost} / ${gold}</span></span>`
        : '';

      const curDps = (!isSkill && current) ? calcItemDps(current, virtues) : 0;
      const wrap = document.createElement('div');
      wrap.className = 'cmp-grid';
      wrap.innerHTML =
        this._buildCompactItemCardHTML(current, 'is-current', virtues, null, isSkill) +
        this._buildCompactItemCardHTML(item, 'is-ground', virtues, curDps, isSkill);
      this.dom.modalBody.appendChild(wrap);

      if (isSkill) {
        const b1 = this._addFooterBtn(
          cost > 0 ? `${iconSvg('stat_gold')}<span>${cost} &rarr; I</span>` : `${iconSvg('act_swap')}<span>SLOT I</span>`,
          'btn-gold',
          () => {
            this.sound.play('recruit');
            this._commitChoice('relic_pickup', { action: 'equip', skillSlot: 0, targetSlot: 'skill1', offer, interactableId: payload && payload.interactableId });
          },
          true
        );
        const b2 = this._addFooterBtn(
          cost > 0 ? `${iconSvg('stat_gold')}<span>${cost} &rarr; II</span>` : `${iconSvg('act_swap')}<span>SLOT II</span>`,
          'btn-primary',
          () => {
            this.sound.play('recruit');
            this._commitChoice('relic_pickup', { action: 'equip', skillSlot: 1, targetSlot: 'skill2', offer, interactableId: payload && payload.interactableId });
          },
          true
        );
        if (cost > 0 && gold < cost) {
          b1.disabled = true;
          b2.disabled = true;
        }
      } else {
        const eqBtn = this._addFooterBtn(
          cost > 0 ? `${iconSvg('stat_gold')}<span>${cost}</span>` : `${iconSvg('act_swap')}<span>SWAP</span>`,
          'btn-gold',
          () => {
            this.sound.play('recruit');
            this._commitChoice('relic_pickup', { action: 'equip', targetSlot: slot, offer, interactableId: payload && payload.interactableId });
          },
          true
        );
        if (cost > 0 && gold < cost) eqBtn.disabled = true;
      }

      if (cost <= 0) {
        this._addFooterBtn(`${iconSvg('act_salvage')}<span>+${salvageGold}</span>`, 'btn-ghost', () => {
          this.sound.play('gold_collect');
          this._commitChoice('relic_pickup', { action: 'salvage', offer, interactableId: payload && payload.interactableId });
        }, true);
      }
      this._addFooterBtn('LEAVE', 'btn-ghost', () => this.closeModal());
    }

    // 4. Grand Forge Modal (Icon Tabs: UPGRADES & BLUEPRINTS — ZERO PROSE)
    _renderGrandForgeModal(payload) {
      this.dom.modalBody.innerHTML = '';
      this.dom.modalFooter.innerHTML = '';

      const D = window.REV.DATA || {};
      const state = this.engine ? this.engine.getState() : null;
      const carried = (state && state.player && state.player.emberShards) || 0;
      const totalShards = this.meta.emberShards + carried;

      this.dom.modalTitle.textContent = 'GRAND FORGE';
      this.dom.modalSubtitle.innerHTML = `<span class="title-stat-chip">${iconSvg('stat_shard')}<span>${totalShards}</span></span>`;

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

      // 1-tap Bank button if carried shards remain unstreamed
      if (carried > 0) {
        const bankBtn = document.createElement('button');
        bankBtn.type = 'button';
        bankBtn.className = 'btn-forge btn-gold btn-sm btn-inline';
        bankBtn.style.width = '100%';
        bankBtn.style.marginBottom = '10px';
        bankBtn.innerHTML = `${iconSvg('act_bank')}<span>+${carried}</span>${iconSvg('stat_shard')}`;
        bankBtn.addEventListener('click', () => {
          const toBank = state.player.emberShards;
          this.meta.emberShards += toBank;
          this.sound.play('recruit');
          this._commitChoice('grand_forge', { action: 'bank', spentRunShards: toBank, meta: this._toEngineMeta() }, false);
          this._renderGrandForgeModal(payload);
        });
        this.dom.modalBody.appendChild(bankBtn);
      }

      // 2 Icon Tabs: UPGRADES & BLUEPRINTS
      const tabRow = document.createElement('div');
      tabRow.className = 'tab-row';
      [
        { key: 'upgrades', icon: 'st_grand_forge', label: 'UPGRADES' },
        { key: 'blueprints', icon: 'stat_dps', label: 'BLUEPRINTS' }
      ].forEach((t) => {
        const tb = document.createElement('button');
        tb.type = 'button';
        tb.className = `tab-btn btn-inline ${this.grandForgeTab === t.key ? 'active' : ''}`;
        tb.innerHTML = `${iconSvg(t.icon)}<span>${t.label}</span>`;
        tb.addEventListener('click', () => {
          this.sound.play('ui_tap');
          this.grandForgeTab = t.key;
          this._renderGrandForgeModal(payload);
        });
        tabRow.appendChild(tb);
      });
      this.dom.modalBody.appendChild(tabRow);

      const grid = document.createElement('div');
      grid.className = 'dc-icon-grid';

      if (this.grandForgeTab === 'upgrades') {
        const effectChip = (up, lvl) => {
          const nextVal = up.values && up.values[Math.min(lvl, up.values.length - 1)];
          switch (up.id) {
            case 'flask_charges': return `${1 + lvl}&rarr;${nextVal || 4}`;
            case 'starting_gold': return `+${nextVal || 150}G`;
            case 'relic_quality': return `+${Math.round((nextVal || 0.15) * 100)}%`;
            case 'virtue_start': return `+${nextVal || 1} ALL`;
            case 'shatter_mastery': return `+${Math.round((nextVal || 0.2) * 100)}%`;
            default: return `LV ${lvl + 1}`;
          }
        };

        (D.META_UPGRADES || []).forEach((up) => {
          const lvl = this.meta.metaUpgrades[up.id] || 0;
          const maxed = lvl >= up.maxLevel;
          const cost = maxed ? 0 : up.costs[lvl];
          const pips = Array.from({ length: up.maxLevel }, (_, i) =>
            `<span class="rank-pip ${i < lvl ? 'filled' : ''}"></span>`
          ).join('');

          const tile = document.createElement('div');
          tile.className = `dc-tile ${maxed ? 'equipped' : ''}`;
          tile.innerHTML = `
            <span class="dc-tile-icon">${iconSvg(up.id)}</span>
            <span class="dc-tile-name">${shortLabel(up.name)}</span>
            <span class="dc-micro-pill">${maxed ? 'MAX' : effectChip(up, lvl)}</span>
            <div class="rank-pips">${pips}</div>
          `;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `btn-forge btn-sm btn-inline ${maxed ? 'btn-ghost' : 'btn-gold'}`;
          btn.style.width = '100%';
          btn.innerHTML = maxed
            ? `${iconSvg('act_check')}<span>MAX</span>`
            : `${iconSvg('stat_shard')}<span>${cost}</span>`;
          btn.disabled = maxed || totalShards < cost;
          btn.addEventListener('click', () => {
            const res = spendShards(cost);
            if (!res.ok) return;
            this.meta.metaUpgrades[up.id] = lvl + 1;
            this.sound.play('virtue');
            this._commitChoice('grand_forge', { action: 'upgrade', upgradeId: up.id, spentRunShards: res.spentRun, meta: this._toEngineMeta() }, false);
            this._renderGrandForgeModal(payload);
          });
          tile.appendChild(btn);
          grid.appendChild(tile);
        });
      } else {
        const unlockGroups = [
          { list: D.STANCES || [], unlocked: this.meta.unlockedStances },
          { list: D.SECONDARY_RELICS || [], unlocked: this.meta.unlockedRelics },
          { list: D.SKILLS || [], unlocked: this.meta.unlockedSkills }
        ];
        let lockedCount = 0;
        unlockGroups.forEach((grp) => {
          grp.list.forEach((it) => {
            if (!it.unlockCost || grp.unlocked.includes(it.id)) return;
            lockedCount++;
            const tile = document.createElement('div');
            tile.className = 'dc-tile';
            this._applyVirtueTint(tile, it);
            const st = iconStatusBadge(it.status);
            tile.innerHTML = `
              <span class="dc-tile-icon">${iconSvg(it.id)}</span>
              <span class="dc-tile-name">${shortLabel(it.name)}</span>
              ${st ? `<div class="dc-pill-row">${st}</div>` : ''}
            `;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'btn-forge btn-primary btn-sm btn-inline';
            btn.style.width = '100%';
            btn.innerHTML = `${iconSvg('stat_shard')}<span>${it.unlockCost}</span>`;
            btn.disabled = totalShards < it.unlockCost;
            btn.addEventListener('click', () => {
              const res = spendShards(it.unlockCost);
              if (!res.ok) return;
              grp.unlocked.push(it.id);
              this.sound.play('recruit');
              this._commitChoice('grand_forge', { action: 'unlock', id: it.id, spentRunShards: res.spentRun, meta: this._toEngineMeta() }, false);
              this._renderGrandForgeModal(payload);
            });
            tile.appendChild(btn);
            grid.appendChild(tile);
          });
        });
        if (lockedCount === 0) {
          grid.innerHTML = `<div class="dc-tile equipped"><span class="dc-tile-icon">${iconSvg('act_check')}</span><span class="dc-tile-name">ALL UNLOCKED</span></div>`;
        }
      }

      this.dom.modalBody.appendChild(grid);
      this._addFooterBtn(`${iconSvg('act_check')}<span>DONE</span>`, 'btn-gold', () => this.closeModal(), true);
    }

    // 5. Oath Stone Modal (3 Equipped Hex Slots + Virtue Filter Dots + 4-Col Perk Formula Grid)
    _renderOathStoneModal(payload) {
      this.dom.modalBody.innerHTML = '';
      this.dom.modalFooter.innerHTML = '';

      const D = window.REV.DATA || {};
      const state = this.engine ? this.engine.getState() : null;
      const equipped = (state && state.player && Array.isArray(state.player.oathPerks)) ? state.player.oathPerks.slice() : [];
      const perksMap = D.PERKS_BY_ID || {};

      this.dom.modalTitle.textContent = 'OATH STONE';
      this.dom.modalSubtitle.textContent = `${equipped.length} / 3`;

      // Top bar: 3 equipped hex slots + Virtue color filter dots
      const topBar = document.createElement('div');
      topBar.className = 'oath-top-bar';

      const hexBar = document.createElement('div');
      hexBar.className = 'oath-hex-bar';
      for (let i = 0; i < 3; i++) {
        const pid = equipped[i];
        const pk = pid ? perksMap[pid] : null;
        const slotBtn = document.createElement('button');
        slotBtn.type = 'button';
        slotBtn.className = `oath-hex-slot ${pk ? 'filled' : ''}`;
        if (pk && VIRTUE_HEX[pk.virtue]) {
          slotBtn.style.setProperty('--v1', VIRTUE_HEX[pk.virtue]);
        }
        slotBtn.title = pk ? `${pk.name} (Tap to remove)` : 'Empty Slot';
        slotBtn.innerHTML = pk ? iconSvg(pk.id) : '';
        if (pk) {
          slotBtn.addEventListener('click', () => {
            const nextPerks = equipped.filter(id => id !== pk.id);
            this.sound.play('ui_tap');
            this._commitChoice('oath_stone', { perks: nextPerks }, false);
            this._renderOathStoneModal(payload);
          });
        }
        hexBar.appendChild(slotBtn);
      }
      topBar.appendChild(hexBar);

      const filterRow = document.createElement('div');
      filterRow.className = 'virtue-filter-row';
      ['all', 'temper', 'acuity', 'bastion'].forEach((fk) => {
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.className = `vf-dot vf-dot-${fk} ${this.oathFilter === fk ? 'active' : ''}`;
        dot.title = fk.toUpperCase();
        dot.addEventListener('click', () => {
          this.sound.play('ui_tap');
          this.oathFilter = fk;
          this._renderOathStoneModal(payload);
        });
        filterRow.appendChild(dot);
      });
      topBar.appendChild(filterRow);
      this.dom.modalBody.appendChild(topBar);

      const grid = document.createElement('div');
      grid.className = 'dc-icon-grid-4';

      (D.OATH_PERKS || []).forEach((perk) => {
        if (this.oathFilter !== 'all' && perk.virtue !== this.oathFilter) return;
        const isOn = equipped.includes(perk.id);
        const disabled = !isOn && equipped.length >= 3;
        const tile = document.createElement('button');
        tile.type = 'button';
        tile.className = `dc-tile is-clickable v-${perk.virtue} ${isOn ? 'equipped' : ''} ${disabled ? 'is-disabled' : ''}`;
        tile.style.setProperty('--v1', VIRTUE_HEX[perk.virtue] || '#edf3ff');
        tile.disabled = disabled;
        tile.innerHTML = `
          <span class="dc-tile-icon">${iconSvg(perk.id)}</span>
          <span class="dc-tile-name">${shortLabel(perk.name)}</span>
          ${iconPerkFormula(perk.id)}
        `;
        tile.addEventListener('click', () => {
          const nextPerks = isOn
            ? equipped.filter(id => id !== perk.id)
            : equipped.concat(perk.id).slice(0, 3);
          this.sound.play('virtue');
          this._commitChoice('oath_stone', { perks: nextPerks }, false);
          this._renderOathStoneModal(payload);
        });
        grid.appendChild(tile);
      });

      this.dom.modalBody.appendChild(grid);
      this._addFooterBtn(`${iconSvg('act_check')}<span>DONE</span>`, 'btn-gold', () => this.closeModal(), true);
    }

    // 6. Reforge Anvil Modal (2x2 Icon Grid + Affix Micro-Chips + 4S/5S Emergency Flask)
    _renderReforgeAnvilModal(payload) {
      this.dom.modalBody.innerHTML = '';
      this.dom.modalFooter.innerHTML = '';

      const state = this.engine ? this.engine.getState() : null;
      const p = (state && state.player) || {};
      const loadout = p.loadout || {};
      const gold = p.gold || 0;
      const rerollCost = (payload && (payload.rerollCost || payload.cost)) || 45;
      const sealTier = state && state.sealTier != null ? state.sealTier : this.meta.activeSealTier;

      this.dom.modalTitle.textContent = 'REFORGE ANVIL';
      this.dom.modalSubtitle.innerHTML = `<span class="title-stat-chip">${iconSvg('stat_gold')}<span>${gold}</span></span>`;

      const slots = [
        { key: 'primary', label: 'STANCE', item: p.primary || loadout.primary },
        { key: 'secondary', label: 'RELIC', item: p.secondary || loadout.secondary },
        { key: 'skill0', label: 'SKILL I', item: (Array.isArray(p.skills) ? p.skills[0] : null) || loadout.skill1 },
        { key: 'skill1', label: 'SKILL II', item: (Array.isArray(p.skills) ? p.skills[1] : null) || loadout.skill2 }
      ];

      const grid = document.createElement('div');
      grid.className = 'dc-icon-grid-2';

      slots.forEach((s) => {
        const tile = document.createElement('div');
        tile.className = 'dc-tile';
        if (!s.item) {
          tile.classList.add('is-disabled');
          tile.innerHTML = `<span class="dc-tile-name">${s.label}</span><span class="dc-micro-pill">EMPTY</span>`;
          grid.appendChild(tile);
          return;
        }
        this._applyVirtueTint(tile, s.item);
        const tier = s.item.level > 1 ? toRoman(s.item.level) : 'I';
        const affixes = Array.isArray(s.item.affixes) ? s.item.affixes : [];
        const affixHtml = affixes.length
          ? affixes.map(iconAffixChip).join('')
          : '<span class="dc-micro-pill">&mdash;</span>';

        tile.innerHTML = `
          <span class="dc-tile-icon">${iconSvg(s.item.id)}</span>
          <span class="dc-tile-name">${shortLabel(s.item.name)} &middot; ${tier}</span>
          <div class="dc-pill-row" style="justify-content:center;">${affixHtml}</div>
        `;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-forge btn-gold btn-sm btn-inline';
        btn.style.width = '100%';
        btn.innerHTML = `${iconSvg('act_reroll')}<span>${rerollCost}</span>${iconSvg('stat_gold')}`;
        btn.disabled = gold < rerollCost;
        btn.addEventListener('click', () => {
          this.sound.play('hit_metal');
          this._commitChoice('reforge_anvil', { slot: s.key, cost: rerollCost }, false);
          this._renderReforgeAnvilModal(payload);
        });
        tile.appendChild(btn);
        grid.appendChild(tile);
      });

      this.dom.modalBody.appendChild(grid);

      // 4S/5S Passage Emergency Flask Refill Button
      const inPassage = state && state.mode === 'transition';
      const flaskCost = (payload && payload.flaskCost) || 120;
      const needsFlask = (p.flasks || 0) < (p.maxFlasks || 1);
      if (sealTier >= 4 && inPassage && !this._passageFlaskBought) {
        const fBtn = document.createElement('button');
        fBtn.type = 'button';
        fBtn.className = 'btn-forge btn-primary btn-sm btn-inline';
        fBtn.style.width = '100%';
        fBtn.style.marginTop = '10px';
        fBtn.innerHTML = `${iconSvg('flask_charges')}<span>+1 FLASK</span>${iconSvg('stat_gold')}<span>${flaskCost}</span>`;
        fBtn.disabled = gold < flaskCost || !needsFlask;
        fBtn.addEventListener('click', () => {
          this._passageFlaskBought = true;
          this.sound.play('fountain_heal');
          this._commitChoice('reforge_anvil', { action: 'buy_flask', cost: flaskCost }, false);
          this._renderReforgeAnvilModal(payload);
        });
        this.dom.modalBody.appendChild(fBtn);
      }

      this._addFooterBtn(`${iconSvg('act_check')}<span>DONE</span>`, 'btn-gold', () => this.closeModal(), true);
    }

    // 7. Biome Exit Portal Banner Fallback (Physical Passage Doors bypass this)
    _renderBiomeExitModal(payload) {
      this.dom.modalBody.innerHTML = '';
      this.dom.modalFooter.innerHTML = '';

      const D = window.REV.DATA || {};
      const options = (payload && Array.isArray(payload.options)) ? payload.options : null;
      const nextIds = (payload && Array.isArray(payload.nextBiomes)) ? payload.nextBiomes : [];
      const bossId = payload && payload.bossId;

      this.dom.modalTitle.textContent = 'PASSAGE';
      this.dom.modalSubtitle.textContent = '';

      const grid = document.createElement('div');
      grid.className = 'dc-icon-grid';

      if (bossId && D.BOSSES && D.BOSSES[bossId]) {
        const boss = D.BOSSES[bossId];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'portal-banner';
        btn.style.background = `linear-gradient(180deg, rgba(140, 22, 34, 0.72) 0%, #120b10 100%)`;
        btn.style.borderColor = '#e03c45';
        btn.innerHTML = `
          <span class="dc-tile-icon">${iconSvg('act_fight')}</span>
          <span class="dc-tile-name">${shortLabel(boss.name)}</span>
          <span class="dc-micro-pill">${iconSvg('act_fight')}<span>BOSS</span></span>
        `;
        btn.addEventListener('click', () => {
          this.sound.play('boss_bell');
          this._commitChoice('biome_exit', { biomeId: `boss_${bossId}`, bossId });
        });
        grid.appendChild(btn);
      }

      const routeList = options
        ? options.map(opt => {
            const b = (D.BIOMES && D.BIOMES[opt.id]) || {};
            return {
              id: opt.id,
              name: opt.name || b.name || opt.id,
              tier: opt.tier != null ? opt.tier : (b.tier || 1),
              hasWater: !!b.hasWater,
              palette: b.palette || {},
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
              palette: b.palette || {},
              sealRequired: b.sealRequired || 0,
              locked: (b.sealRequired || 0) > this.meta.activeSealTier
            };
          }).filter(Boolean);

      routeList.forEach((b) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'portal-banner';
        btn.disabled = b.locked;
        const cTop = (b.palette && b.palette.skyTop) || '#182032';
        const cBot = (b.palette && b.palette.skyBot) || '#0c1018';
        btn.style.background = `linear-gradient(180deg, ${cTop} 0%, ${cBot} 100%)`;
        btn.innerHTML = `
          <span class="dc-tile-icon">${iconSvg(b.locked ? 'act_lock' : 'act_enter')}</span>
          <span class="dc-tile-name">${shortLabel(b.name)}</span>
          <div class="dc-pill-row" style="justify-content:center;">
            <span class="dc-micro-pill">${toRoman(b.tier)}</span>
            ${b.hasWater ? `<span class="dc-micro-pill">${iconSvg('voltaic')}</span>` : ''}
            ${b.locked ? `<span class="dc-micro-pill">${iconSvg('act_lock')}<span>${b.sealRequired}S</span></span>` : ''}
          </div>
        `;
        btn.addEventListener('click', () => {
          this.sound.play('ui_tap');
          this._commitChoice('biome_exit', { biomeId: b.id });
        });
        grid.appendChild(btn);
      });

      this.dom.modalBody.appendChild(grid);
      this._addFooterBtn('BACK', 'btn-ghost', () => this.closeModal());
    }

    // 8. Seal Select Modal (6-Tile Horizontal Crest Bar 0S-5S — ZERO PROSE)
    _renderSealSelectModal() {
      this.dom.modalBody.innerHTML = '';
      this.dom.modalFooter.innerHTML = '';

      const D = window.REV.DATA || {};
      this.dom.modalTitle.textContent = 'SOVEREIGN SEALS';
      this.dom.modalSubtitle.innerHTML = `<span class="title-stat-chip">${iconSvg('st_seal')}<span>MAX ${this.meta.maxSealTier}S</span></span>`;

      const bar = document.createElement('div');
      bar.className = 'seal-crest-bar';

      const flaskTag = (refill) => {
        if (refill === 'full') return 'MAX';
        if (refill === 'two') return '2';
        if (refill === 'one') return '1';
        if (refill === 'boss_only') return 'BOSS';
        return '0';
      };

      (D.SEAL_TIERS || []).forEach((s) => {
        const locked = s.tier > this.meta.maxSealTier;
        const active = s.tier === this.meta.activeSealTier;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `seal-crest ${active ? 'active' : ''}`;
        btn.disabled = locked || active;
        btn.innerHTML = `
          <span class="dc-tile-icon" style="width:28px;height:28px;">${iconSvg(locked ? 'act_lock' : 'st_seal')}</span>
          <span class="seal-crest-num">${s.label}</span>
          <span class="dc-micro-pill">${iconSvg('stat_hp')}<span>&times;${s.hpMult}</span></span>
          <span class="dc-micro-pill">${iconSvg('stat_dps')}<span>&times;${s.dmgMult}</span></span>
          <span class="dc-micro-pill">${iconSvg('stat_shard')}<span>&times;${s.shardMult}</span></span>
          <span class="dc-micro-pill">${iconSvg('flask_charges')}<span>${flaskTag(s.flaskRefill)}</span></span>
        `;
        btn.addEventListener('click', () => {
          this.meta.activeSealTier = s.tier;
          this.sound.play('boss_bell');
          this._commitChoice('seal_select', { sealTier: s.tier, meta: this._toEngineMeta() }, false);
          this._renderSealSelectModal();
        });
        bar.appendChild(btn);
      });

      this.dom.modalBody.appendChild(bar);
      this._addFooterBtn(`${iconSvg('act_check')}<span>DONE</span>`, 'btn-gold', () => this.closeModal(), true);
    }

    // 9. Etched Lore Tablet Modal (Optional Carved Slab when explicitly inspected)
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

      this.dom.modalTitle.textContent = tablet ? `${tablet.numeral || ''} · ${tablet.title}` : 'LORE TABLET';
      this.dom.modalSubtitle.innerHTML = `<span class="title-stat-chip">${iconSvg('st_lore_tablet')}<span>${this.meta.discoveredLore.length}/${tablets.length || 12}</span></span>`;

      const card = document.createElement('div');
      card.className = 'lore-tablet-card';
      const lines = tablet && Array.isArray(tablet.lines) ? tablet.lines.join('\n\n') : (tablet && tablet.text) || '';
      card.innerHTML = `<div class="lore-text">${lines}</div>`;
      this.dom.modalBody.appendChild(card);

      this._addFooterBtn(`${iconSvg('act_check')}<span>CLOSE</span>`, 'btn-gold', () => this.closeModal(), true);
    }

    // 10. Pause Card & Icon-First Options Modal (ZERO .setting-help prose!)
    _renderSettingsModal(payload) {
      this.dom.modalBody.innerHTML = '';
      this.dom.modalFooter.innerHTML = '';

      const fromTitle = !!(payload && payload.fromTitle);
      const showOptions = fromTitle || !!(payload && payload.showOptions);
      const state = this.engine ? this.engine.getState() : null;

      // Mid-run Pause Card first (Build Snapshot + 4 crisp icon actions)
      if (!showOptions) {
        this.dom.modalTitle.textContent = 'PAUSED';
        const bName = (state && state.biome && state.biome.name) ? state.biome.name.toUpperCase() : '';
        const seedTag = (state && state.runSeedCode) ? `SEED ${state.runSeedCode}` : '';
        this.dom.modalSubtitle.textContent = [bName, seedTag].filter(Boolean).join('  ·  ');

        const wrap = document.createElement('div');
        wrap.innerHTML = this._buildSnapshotHTML(state);
        this.dom.modalBody.appendChild(wrap);

        const actions = document.createElement('div');
        actions.className = 'pause-actions';
        const mkBtn = (iconId, label, cls, fn) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = `btn-forge btn-inline ${cls}`;
          b.innerHTML = `${iconSvg(iconId)}<span>${label}</span>`;
          b.addEventListener('click', fn);
          actions.appendChild(b);
        };
        mkBtn('act_play', 'RESUME', 'btn-gold', () => this.closeModal());
        mkBtn('st_reforge_anvil', 'OPTIONS', 'btn-ghost', () => this._renderSettingsModal({ fromTitle: false, showOptions: true }));
        mkBtn('act_autohit', 'EDIT CONTROLS', 'btn-ghost', () => this.openLayoutEditor());
        mkBtn('act_home', 'HUB', 'btn-ghost', () => {
          this.closeModal();
          this.enterMonumentHub();
        });
        mkBtn('act_enter', 'TITLE', 'btn-ghost', () => this.returnToTitle());

        this.dom.modalBody.appendChild(actions);
        return;
      }

      // Compact Icon-First Options Rows (ZERO .setting-help sentences!)
      const s = this.meta.settings;
      this.dom.modalTitle.textContent = 'OPTIONS';
      this.dom.modalSubtitle.textContent = '';

      const body = this.dom.modalBody;
      const addRow = (iconId, label, controlEl) => {
        const row = document.createElement('div');
        row.className = 'setting-row';
        const left = document.createElement('div');
        left.className = 'setting-left';
        left.innerHTML = `${iconSvg(iconId)}<span class="setting-label">${label}</span>`;
        const right = document.createElement('div');
        right.className = 'setting-control';
        right.appendChild(controlEl);
        row.appendChild(left);
        row.appendChild(right);
        body.appendChild(row);
      };

      // Auto-Hit
      const autoBtn = document.createElement('button');
      autoBtn.type = 'button';
      autoBtn.className = `btn-forge btn-sm ${s.autoHit ? 'btn-gold' : 'btn-ghost'}`;
      autoBtn.textContent = s.autoHit ? 'ON' : 'OFF';
      autoBtn.addEventListener('click', () => {
        s.autoHit = !s.autoHit;
        this._applySettings();
        this.saveMeta();
        this._renderSettingsModal({ fromTitle, showOptions: true });
      });
      addRow('act_autohit', 'AUTO-HIT', autoBtn);

      // Hitboxes Overlay
      const hbBtn = document.createElement('button');
      hbBtn.type = 'button';
      hbBtn.className = `btn-forge btn-sm ${s.showHitboxes ? 'btn-gold' : 'btn-ghost'}`;
      hbBtn.textContent = s.showHitboxes ? 'ON' : 'OFF';
      hbBtn.addEventListener('click', () => {
        s.showHitboxes = !s.showHitboxes;
        this._applySettings();
        this.saveMeta();
        this._renderSettingsModal({ fromTitle, showOptions: true });
      });
      addRow('act_target', 'HITBOXES', hbBtn);

      // Touch Mode
      const touchSel = document.createElement('select');
      touchSel.className = 'forge-select';
      [['auto', 'AUTO'], ['on', 'ON'], ['off', 'OFF']].forEach(([val, lbl]) => {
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
      addRow('act_swap', 'TOUCH PAD', touchSel);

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
      addRow('cos_trail', 'OPACITY', opWrap);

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
      addRow('stat_dps', 'PAD SCALE', scWrap);

      // Enemy Damage Assist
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
      addRow('aegis_shield', 'FOE DMG', dmgWrap);

      // Custom Run Seed (leave blank for random seed every run)
      const seedInput = document.createElement('input');
      seedInput.type = 'text';
      seedInput.maxLength = 12;
      seedInput.placeholder = 'RANDOM';
      seedInput.value = s.customSeed || '';
      seedInput.style.cssText = 'width:104px;padding:4px 8px;background:rgba(12,16,26,0.92);border:1px solid rgba(214,226,248,0.34);border-radius:4px;color:#ffe28a;font-family:var(--font-mono);font-size:11px;font-weight:800;text-transform:uppercase;text-align:center;';
      seedInput.addEventListener('change', () => {
        s.customSeed = seedInput.value.trim().toUpperCase();
        seedInput.value = s.customSeed;
        this.saveMeta();
        this.showToast(s.customSeed ? `SEED SET: ${s.customSeed}` : 'SEED: RANDOM', 'gold');
      });
      addRow('st_seal', 'RUN SEED', seedInput);

      // Customize Touch Button Positions & Sizes
      const layoutBtn = document.createElement('button');
      layoutBtn.type = 'button';
      layoutBtn.className = 'btn-forge btn-gold btn-sm';
      layoutBtn.textContent = 'EDIT LAYOUT';
      layoutBtn.addEventListener('click', () => {
        this.openLayoutEditor();
      });
      addRow('act_autohit', 'TOUCH LAYOUT', layoutBtn);

      // Audio
      const muteBtn = document.createElement('button');
      muteBtn.type = 'button';
      muteBtn.className = `btn-forge btn-sm ${s.muted ? 'btn-danger' : 'btn-gold'}`;
      muteBtn.textContent = s.muted ? 'MUTED' : 'ON';
      muteBtn.addEventListener('click', () => {
        s.muted = !s.muted;
        this._applySettings();
        this.saveMeta();
        this._renderSettingsModal({ fromTitle, showOptions: true });
      });
      addRow('tolling_bell', 'AUDIO', muteBtn);

      // Reset Save
      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'btn-forge btn-danger btn-sm';
      resetBtn.textContent = 'RESET';
      let armed = false;
      resetBtn.addEventListener('click', () => {
        if (!armed) {
          armed = true;
          resetBtn.textContent = 'CONFIRM?';
          return;
        }
        storageRemove(STORAGE_META_KEY);
        storageRemove(STORAGE_RUN_KEY);
        this.meta = createDefaultMetaSave();
        this.savedRun = null;
        this._applySettings();
        this.saveMeta();
        this.showToast('SAVE CLEARED', 'danger');
        this.returnToTitle();
      });
      addRow('stat_curse', 'RESET SAVE', resetBtn);

      if (!fromTitle) {
        this._addFooterBtn('BACK', 'btn-ghost', () => this._renderSettingsModal({ fromTitle: false, showOptions: false }));
      }
      this._addFooterBtn(`${iconSvg('act_check')}<span>DONE</span>`, 'btn-gold', () => this.closeModal(), true);
    }

    // 11. Death / Victory Summary Modal (Crest + 3 Icon Stat Tiles + Build Snapshot Strip)
    _renderSummaryModal(type, payload) {
      this.dom.modalBody.innerHTML = '';
      this.dom.modalFooter.innerHTML = '';

      const isWin = type === 'victory';
      const state = this.engine ? this.engine.getState() : null;
      const biomeLabel = (payload && (payload.biome || payload.biomeName)) || 'Iron Citadel';
      const kills = (payload && ((payload.stats && payload.stats.kills) || payload.kills)) || 0;
      const shardsVal = isWin
        ? `+${(payload && payload.shardsBanked) || 0}`
        : `-${(payload && payload.lostShards) || 0}`;

      if (isWin) {
        this.dom.modalTitle.textContent = 'SEAL SHATTERED';
        this.dom.modalSubtitle.textContent = biomeLabel.toUpperCase();

        const crest = document.createElement('div');
        crest.className = 'summary-crest';
        crest.style.color = '#f2dc96';
        crest.innerHTML = iconSvg('stat_broken_seal');
        this.dom.modalBody.appendChild(crest);
      } else {
        this.dom.modalBox.classList.add('modal-death');
        this.dom.modalBackdrop.classList.add('is-death-backdrop');
        this.dom.modalTitle.textContent = 'ded';
        this.dom.modalSubtitle.textContent = 'maybe him skill issue';

        const hero = document.createElement('div');
        hero.className = 'death-hero';
        hero.innerHTML = `
          <div class="death-crest">${iconSvg('stat_shattered_blade')}</div>
          <div class="death-headline">ded</div>
          <div class="death-subline">maybe him skill issue</div>
          <div class="death-biome-tag">${biomeLabel.toUpperCase()}</div>
        `;
        this.dom.modalBody.appendChild(hero);
      }

      const statsGrid = document.createElement('div');
      statsGrid.className = 'dc-stat-grid';
      statsGrid.innerHTML = `
        <div class="dc-stat-tile">
          <div class="dc-stat-icon">${iconSvg('act_foes')}</div>
          <div class="dc-stat-num">${kills}</div>
          <div class="dc-stat-lbl">KILLS</div>
        </div>
        <div class="dc-stat-tile">
          <div class="dc-stat-icon">${iconSvg('stat_shard')}</div>
          <div class="dc-stat-num" style="color:${isWin ? '#5ef5ae' : '#ff5c72'}">${shardsVal}</div>
          <div class="dc-stat-lbl">SHARDS</div>
        </div>
        <div class="dc-stat-tile">
          <div class="dc-stat-icon">${iconSvg('st_seal')}</div>
          <div class="dc-stat-num">${(payload && payload.sealTier) || 0}S</div>
          <div class="dc-stat-lbl">SEAL</div>
        </div>
      `;
      this.dom.modalBody.appendChild(statsGrid);

      if (payload && payload.unlockedSeal) {
        const badge = document.createElement('div');
        badge.className = 'card-stat';
        badge.style.textAlign = 'center';
        badge.style.marginTop = '10px';
        badge.style.color = '#ffe066';
        badge.innerHTML = `<span class="title-stat-chip">${iconSvg('st_seal')}<span>SEAL ${payload.unlockedSeal}S UNLOCKED</span></span>`;
        this.dom.modalBody.appendChild(badge);
      }

      if (state) {
        const snap = document.createElement('div');
        snap.style.marginTop = '10px';
        snap.innerHTML = this._buildSnapshotHTML(state);
        this.dom.modalBody.appendChild(snap);
      }

      this._addFooterBtn(`${iconSvg('act_retry')}<span>RETRY</span>`, 'btn-primary', () => {
        this.closeModal(true);
        this.enterMonumentHub();
      }, true);
      this._addFooterBtn(`${iconSvg('act_home')}<span>TITLE</span>`, 'btn-ghost', () => this.returnToTitle(), true);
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
