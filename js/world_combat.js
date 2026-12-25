/* ============================================================================
 * REVERENCE — World Generator, Kinetic Sword Controller & Combat Engine
 * Exports: window.REV.GameEngine
 * Strict Creative Rules: Zero living beings, zero musical instruments.
 * ============================================================================ */
(function () {
  'use strict';

  window.REV = window.REV || {};

  var TILE = 32;
  var FIXED_DT = 1 / 60;

  // Canonical Tile codes (shared with Renderer & Minimap)
  var T_EMPTY = 0;
  var T_SOLID = 1;
  var T_PLATFORM = 2;
  var T_BREAKABLE = 3;
  var T_WATER = 4;
  var T_SPIKE = 5;
  var T_BREAKABLE_WALL = 6;

  // Deterministic PRNG (Mulberry32)
  function createRng(seed) {
    var s = (seed >>> 0) || 1337;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function easeOutCubic(t) {
    var u = clamp(t, 0, 1);
    return 1 - Math.pow(1 - u, 3);
  }

  function easeOutQuint(t) {
    var u = clamp(t, 0, 1);
    return 1 - Math.pow(1 - u, 5);
  }

  function normalizeAiType(aiType) {
    if (aiType === 'agile_flurry') return 'fast_flurry';
    if (aiType === 'charge_pierce') return 'lance_charge';
    if (aiType === 'front_shield') return 'shielded';
    if (aiType === 'ranged_bolt') return 'ranged_turret';
    if (aiType === 'roller_bounce') return 'wheel_roller';
    if (aiType === 'hover_lob') return 'hover_censer';
    if (aiType === 'shield_aura_pulse') return 'support_obelisk';
    return aiType || 'melee_lunge';
  }

  function distSq(ax, ay, bx, by) {
    var dx = ax - bx;
    var dy = ay - by;
    return dx * dx + dy * dy;
  }

  function rectOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
  }

  // Defensive DATA helpers (support both Array and Object map shapes)
  function getData() {
    return (window.REV && window.REV.DATA) ? window.REV.DATA : {};
  }

  function asList(col) {
    if (!col) return [];
    if (Array.isArray(col)) return col;
    var keys = Object.keys(col);
    var out = [];
    for (var i = 0; i < keys.length; i++) {
      var item = col[keys[i]];
      if (item && typeof item === 'object') {
        if (!item.id) item.id = keys[i];
        out.push(item);
      }
    }
    return out;
  }

  function byId(col, id) {
    if (!col || !id) return null;
    if (!Array.isArray(col) && col[id]) return col[id];
    var list = asList(col);
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].id === id) return list[i];
    }
    return null;
  }

  // Sensible Fallbacks if optional DATA fields are absent
  var FALLBACK_STANCE = {
    id: 'vigilant_edge',
    name: 'Vigilant Edge',
    virtues: ['temper', 'acuity'],
    baseDamage: 26,
    combo: [
      { startup: 0.06, active: 0.11, recovery: 0.12, reach: 58, arc: 115, mult: 1.0, lunge: 45, anim: { style: 'slash_down', windAng: -1.40, endAng: 1.75, thrustPx: 14 } },
      { startup: 0.05, active: 0.11, recovery: 0.13, reach: 62, arc: 130, mult: 1.15, lunge: 55, anim: { style: 'slash_up', windAng: 1.75, endAng: -1.30, thrustPx: 16 } },
      { startup: 0.08, active: 0.13, recovery: 0.18, reach: 78, arc: 72, mult: 1.45, lunge: 95, anim: { style: 'thrust', windAng: 1.57, endAng: 1.57, thrustPx: 30 } }
    ],
    critCond: 'combo_finisher_or_unscathed',
    critMult: 1.9,
    critDesc: '3rd thrust always crits; +20% bonus crit damage if unscathed for 5s.',
    status: null,
    inscription: 'Kept sharp by silence and vow.'
  };

  var FALLBACK_SECONDARY = {
    id: 'aegis_shield',
    name: 'Aegis Kite-Shield',
    kind: 'shield',
    virtues: ['bastion'],
    baseDamage: 22,
    cooldown: 0.45,
    range: 56,
    projectileSpeed: 0,
    status: { type: 'stagger', stacks: 1 },
    critDesc: 'Timed parry reflects projectiles and staggers melee foes.',
    inscription: 'An unbroken wall of oath-iron.'
  };

  var FALLBACK_SKILLS = [
    {
      id: 'tolling_bell',
      name: 'Tolling Hand-Bell',
      virtues: ['bastion'],
      cooldown: 6.5,
      baseDamage: 32,
      radius: 170,
      duration: 0.35,
      effectType: 'shockwave',
      status: { type: 'stagger', stacks: 1 },
      desc: 'Emits a shockwave shattering shields and reflecting projectiles.',
      inscription: 'Sound alone divides iron.'
    },
    {
      id: 'ember_brazier',
      name: 'Ember Brazier',
      virtues: ['temper'],
      cooldown: 9.0,
      baseDamage: 16,
      radius: 145,
      duration: 9.0,
      effectType: 'turret_cinder',
      status: { type: 'cinder', stacks: 1 },
      desc: 'Deploys an iron fire-pot pulsing Cinder waves.',
      inscription: 'Unquenched coals from the first forge.'
    }
  ];

  var FALLBACK_PALETTE = {
    skyTop: '#0d1018',
    skyBot: '#1d2230',
    stone: '#2b303e',
    stoneHi: '#485168',
    accent: '#d6a44b',
    fog: 'rgba(20,25,38,0.45)',
    water: 'rgba(65,135,175,0.45)'
  };

  var FALLBACK_BIOMES = {
    monument_hub: {
      id: 'monument_hub',
      name: 'The Monument Grounds',
      tier: 0,
      nextBiomes: ['shattered_battlements'],
      bossId: null,
      palette: FALLBACK_PALETTE,
      ambientType: 'wind',
      enemyPool: [],
      roomCount: 1,
      hasWater: false,
      sealRequired: 0
    },
    shattered_battlements: {
      id: 'shattered_battlements',
      name: 'Shattered Battlements',
      tier: 1,
      nextBiomes: ['great_armory', 'flooded_foundry'],
      bossId: null,
      palette: FALLBACK_PALETTE,
      ambientType: 'rain',
      enemyPool: ['errant_halberd', 'twin_sabers', 'pendulum_turret', 'shield_warden'],
      roomCount: 6,
      hasWater: false,
      sealRequired: 0
    },
    great_armory: {
      id: 'great_armory',
      name: 'The Great Armory',
      tier: 2,
      nextBiomes: ['clockwork_belfry'],
      bossId: 'tolling_belfry',
      palette: FALLBACK_PALETTE,
      ambientType: 'wind',
      enemyPool: ['errant_halberd', 'twin_sabers', 'thrusting_lance', 'shield_warden', 'siege_wheel'],
      roomCount: 7,
      hasWater: false,
      sealRequired: 0
    },
    flooded_foundry: {
      id: 'flooded_foundry',
      name: 'Flooded Foundry',
      tier: 2,
      nextBiomes: ['clockwork_belfry'],
      bossId: 'crucible_maw',
      palette: FALLBACK_PALETTE,
      ambientType: 'foundry',
      enemyPool: ['chained_censer', 'siege_wheel', 'pendulum_turret', 'shield_warden', 'monolith_obelisk'],
      roomCount: 7,
      hasWater: true,
      sealRequired: 0
    },
    clockwork_belfry: {
      id: 'clockwork_belfry',
      name: 'Clockwork Belfry',
      tier: 3,
      nextBiomes: ['iron_edict_sanctum'],
      bossId: 'astrolabe_sovereign',
      palette: FALLBACK_PALETTE,
      ambientType: 'belfry',
      enemyPool: ['thrusting_lance', 'pendulum_turret', 'chained_censer', 'monolith_obelisk', 'twin_sabers'],
      roomCount: 8,
      hasWater: false,
      sealRequired: 0
    },
    iron_edict_sanctum: {
      id: 'iron_edict_sanctum',
      name: 'The Iron Edict Sanctum',
      tier: 4,
      nextBiomes: ['astral_bell_heart'],
      bossId: 'edict_champion',
      palette: FALLBACK_PALETTE,
      ambientType: 'sanctum',
      enemyPool: ['thrusting_lance', 'shield_warden', 'siege_wheel', 'chained_censer', 'monolith_obelisk'],
      roomCount: 8,
      hasWater: false,
      sealRequired: 0
    },
    astral_bell_heart: {
      id: 'astral_bell_heart',
      name: 'The Astral Bell-Heart',
      tier: 5,
      nextBiomes: [],
      bossId: 'astral_bell_heart',
      palette: FALLBACK_PALETTE,
      ambientType: 'astral',
      enemyPool: ['thrusting_lance', 'twin_sabers', 'shield_warden', 'monolith_obelisk', 'chained_censer'],
      roomCount: 6,
      hasWater: false,
      sealRequired: 5
    }
  };

  var FALLBACK_ENEMIES = {
    errant_halberd: { id: 'errant_halberd', name: 'Errant Halberd', hp: 75, damage: 14, speed: 120, range: 78, telegraph: 0.45, cooldown: 1.35, aiType: 'melee_lunge', xpShards: 3, gold: 18, size: 34, color: '#9aa4b8' },
    twin_sabers: { id: 'twin_sabers', name: 'Twin Sabers', hp: 62, damage: 11, speed: 165, range: 64, telegraph: 0.34, cooldown: 1.0, aiType: 'fast_flurry', xpShards: 3, gold: 20, size: 30, color: '#c4cddb' },
    thrusting_lance: { id: 'thrusting_lance', name: 'Thrusting Lance', hp: 82, damage: 18, speed: 140, range: 140, telegraph: 0.50, cooldown: 1.5, aiType: 'lance_charge', xpShards: 4, gold: 24, size: 36, color: '#d4b26a' },
    shield_warden: { id: 'shield_warden', name: 'Tower-Shield Warden', hp: 120, damage: 17, speed: 78, range: 68, telegraph: 0.55, cooldown: 1.65, aiType: 'shielded', xpShards: 5, gold: 28, size: 40, color: '#7a8499' },
    pendulum_turret: { id: 'pendulum_turret', name: 'Wall-Crossbow Turret', hp: 65, damage: 15, speed: 0, range: 360, telegraph: 0.55, cooldown: 1.9, aiType: 'ranged_turret', xpShards: 3, gold: 20, size: 30, color: '#c2934b' },
    siege_wheel: { id: 'siege_wheel', name: 'Rolling Siege-Wheel', hp: 95, damage: 20, speed: 240, range: 240, telegraph: 0.48, cooldown: 1.8, aiType: 'wheel_roller', xpShards: 4, gold: 25, size: 36, color: '#8f6b53' },
    chained_censer: { id: 'chained_censer', name: 'Chained Censer', hp: 85, damage: 16, speed: 95, range: 170, telegraph: 0.52, cooldown: 1.75, aiType: 'hover_censer', xpShards: 4, gold: 24, size: 34, color: '#d96b38' },
    monolith_obelisk: { id: 'monolith_obelisk', name: 'Monolith Obelisk', hp: 110, damage: 16, speed: 45, range: 260, telegraph: 0.60, cooldown: 2.2, aiType: 'support_obelisk', xpShards: 5, gold: 30, size: 42, color: '#7c65b8' }
  };

  var FALLBACK_BOSSES = {
    tolling_belfry: { id: 'tolling_belfry', name: 'The Tolling Belfry', subtitle: 'Cracked Cathedral Titan', hp: 780, damage: 22, phases: 2, patterns: ['pendulum_sweep', 'bell_slam', 'sonic_ring', 'clapper_rain'], shards: 30, gold: 180, size: 88, color: '#b89452' },
    crucible_maw: { id: 'crucible_maw', name: 'The Crucible Maw', subtitle: 'Iron Rail Blast-Furnace', hp: 840, damage: 24, phases: 2, patterns: ['rail_charge', 'slag_wave', 'coal_barrage', 'piston_slam'], shards: 32, gold: 190, size: 92, color: '#d46233' },
    astrolabe_sovereign: { id: 'astrolabe_sovereign', name: 'The Astrolabe Sovereign', subtitle: 'Brass Celestial Array', hp: 1180, damage: 26, phases: 2, patterns: ['light_beams', 'spear_volley', 'voltaic_nova', 'ring_dash'], shards: 45, gold: 260, size: 94, color: '#d9b85c' },
    edict_champion: { id: 'edict_champion', name: 'The Edict\'s Greatsword', subtitle: 'Sovereign Seal & Iron Core', hp: 1620, damage: 30, phases: 2, patterns: ['rival_combo', 'rival_dash', 'edict_barrage', 'chain_pylons'], shards: 65, gold: 380, size: 78, color: '#c44b4b' },
    astral_bell_heart: { id: 'astral_bell_heart', name: 'The Unbroken Bell-Heart', subtitle: 'Source of the Fractured Loop', hp: 2350, damage: 34, phases: 3, patterns: ['astral_toll', 'star_beams', 'monolith_ring', 'fracture_wave'], shards: 100, gold: 600, size: 104, color: '#7cc6ff' }
  };

  var FALLBACK_SEAL_TIERS = [
    { tier: 0, hpMult: 1.0, dmgMult: 1.0, flaskRefill: 'full', desc: '0S — Unsealed Citadel. Full flask refills between biomes.' },
    { tier: 1, hpMult: 1.25, dmgMult: 1.2, flaskRefill: 'two', desc: '1S — First Sovereign Seal. Harder constructs, 2 flask refills.' },
    { tier: 2, hpMult: 1.55, dmgMult: 1.45, flaskRefill: 'one', desc: '2S — Second Sovereign Seal. Fierce elites, 1 flask refill.' },
    { tier: 3, hpMult: 1.9, dmgMult: 1.75, flaskRefill: 'one', desc: '3S — Third Sovereign Seal. High-tier relics, 1 flask refill.' },
    { tier: 4, hpMult: 2.35, dmgMult: 2.1, flaskRefill: 'none', desc: '4S — Fourth Sovereign Seal. No free flask refills.' },
    { tier: 5, hpMult: 2.9, dmgMult: 2.5, flaskRefill: 'none', desc: '5S — True Sovereign Seal. Unlocks The Astral Bell-Heart.' }
  ];

  // ============================================================================
  // GameEngine Class
  // ============================================================================
  function GameEngine(sound, onUIEvent) {
    this.sound = sound || null;
    this.onUIEvent = typeof onUIEvent === 'function' ? onUIEvent : function () {};

    this.time = 0;
    this.accumulator = 0;
    this.hitstopTimer = 0;
    this.impactFrameTimer = 0;
    this.slowMoTimer = 0;
    this.screenShake = 0;
    this.hitFlash = 0;
    this.paused = false;
    this.modalOpen = false;
    this.activeModal = null;

    this.mode = 'hub'; // 'hub' | 'combat' | 'transition' | 'boss'
    this.sealTier = 0;
    this.biomeSeed = 1001;
    this.nextEntityId = 1;
    this.fromBoss = false;
    this.bossIntroTimer = 0;

    this.transition = {
      active: false,
      phase: 'none', // 'none' | 'out' | 'in'
      alpha: 0,
      t: 0,
      dur: 0.24,
      cx: 480,
      cy: 270,
      onMidpoint: null
    };

    this.settings = {
      autoHit: false,
      enemyDamageScale: 1.0
    };

    this.metaSave = this._normalizeMeta(null);

    this.biome = null;
    this.prevBiomeId = null;
    this.world = null;
    this.player = null;
    this.enemies = [];
    this.boss = null;
    this.doors = [];
    this.debris = [];
    this.shardStreams = [];
    this._shardStreamTick = 0;
    this._shardStreamCount = 0;
    this.breakables = [];
    this.projectiles = [];
    this.deployables = [];
    this.pickups = [];
    this.interactables = [];
    this.particles = [];
    this.slashArcs = [];
    this.debugHitboxes = [];
    this.floatingTexts = [];
    this.activePrompt = null;

    this.camera = { x: 0, y: 0, w: 960, h: 540, tx: 0, ty: 0, zoom: 1.0 };

    this.runStats = {
      kills: 0,
      biomesCleared: 0,
      bossesDefeated: 0,
      damageDealt: 0,
      parries: 0,
      perfectPhases: 0,
      flawlessBoss: true,
      elapsed: 0,
      visitedBiomes: []
    };

    // Edge-detection for input buttons
    this._prevInput = {};
  }

  // --------------------------------------------------------------------------
  // Meta & Save Helpers
  // --------------------------------------------------------------------------
  GameEngine.prototype._normalizeMeta = function (meta) {
    var m = meta && typeof meta === 'object' ? meta : {};
    return {
      emberShards: typeof m.emberShards === 'number' ? m.emberShards : 0,
      maxSealUnlocked: typeof m.maxSealUnlocked === 'number' ? m.maxSealUnlocked : 0,
      selectedSeal: typeof m.selectedSeal === 'number' ? m.selectedSeal : 0,
      unlockedStances: Array.isArray(m.unlockedStances) && m.unlockedStances.length ? m.unlockedStances.slice() : ['vigilant_edge'],
      unlockedSecondaries: Array.isArray(m.unlockedSecondaries) && m.unlockedSecondaries.length ? m.unlockedSecondaries.slice() : ['aegis_shield', 'cinder_crossbow'],
      unlockedSkills: Array.isArray(m.unlockedSkills) && m.unlockedSkills.length ? m.unlockedSkills.slice() : ['tolling_bell', 'ember_brazier'],
      unlockedPerks: Array.isArray(m.unlockedPerks) ? m.unlockedPerks.slice() : [],
      unlockedCosmetics: m.unlockedCosmetics && typeof m.unlockedCosmetics === 'object' ? m.unlockedCosmetics : {
        blades: ['longsword'],
        guards: ['cruciform'],
        metals: ['steel'],
        ribbons: ['crimson'],
        trails: ['steel_gleam']
      },
      cosmetics: m.cosmetics && typeof m.cosmetics === 'object' ? Object.assign({
        blade: 'longsword',
        guard: 'cruciform',
        metal: 'steel',
        ribbon: 'crimson',
        trail: 'steel_gleam'
      }, m.cosmetics) : {
        blade: 'longsword',
        guard: 'cruciform',
        metal: 'steel',
        ribbon: 'crimson',
        trail: 'steel_gleam'
      },
      upgrades: m.upgrades && typeof m.upgrades === 'object' ? Object.assign({
        flask_charges: 1,
        starting_gold: 0,
        relic_quality: 0,
        virtue_start: 0,
        shatter_mastery: 0
      }, m.upgrades) : {
        flask_charges: 1,
        starting_gold: 0,
        relic_quality: 0,
        virtue_start: 0,
        shatter_mastery: 0
      },
      discoveredLore: Array.isArray(m.discoveredLore) ? m.discoveredLore.slice() : []
    };
  };

  GameEngine.prototype._sfx = function (name, opts) {
    if (this.sound && typeof this.sound.play === 'function') {
      try {
        this.sound.play(name, opts);
      } catch (e) { /* safe audio guard */ }
    }
  };

  GameEngine.prototype._setAmbient = function (type, intensity) {
    if (this.sound && typeof this.sound.setAmbient === 'function') {
      try {
        this.sound.setAmbient(type, intensity);
      } catch (e) { /* safe audio guard */ }
    }
  };

  GameEngine.prototype._emit = function (type, payload) {
    try {
      this.onUIEvent(type, payload);
    } catch (e) { /* isolate UI listener errors */ }
  };

  GameEngine.prototype.setSettings = function (settings) {
    if (!settings) return;
    if (typeof settings.autoHit === 'boolean') this.settings.autoHit = settings.autoHit;
    if (typeof settings.showHitboxes === 'boolean') this.settings.showHitboxes = settings.showHitboxes;
    if (typeof settings.enemyDamageScale === 'number') {
      this.settings.enemyDamageScale = clamp(settings.enemyDamageScale, 0.25, 2.0);
    }
  };

  GameEngine.prototype.updateCosmetics = function (cosmetics) {
    if (!cosmetics) return;
    this.metaSave.cosmetics = Object.assign({}, this.metaSave.cosmetics, cosmetics);
    if (this.player) {
      this.player.cosmetics = Object.assign({}, this.metaSave.cosmetics);
    }
  };

  GameEngine.prototype.setViewportSize = function (vw, vh) {
    if (!vw || !vh) return;
    this.camera.w = Math.max(420, vw);
    this.camera.h = Math.max(260, vh);
  };

  GameEngine.prototype._getSealConfig = function (tier) {
    var data = getData();
    var list = asList(data.SEAL_TIERS);
    if (!list.length) list = FALLBACK_SEAL_TIERS;
    var idx = clamp(tier || 0, 0, list.length - 1);
    return list[idx] || FALLBACK_SEAL_TIERS[0];
  };

  GameEngine.prototype._getBiomeDef = function (biomeId) {
    var data = getData();
    var b = byId(data.BIOMES, biomeId) || FALLBACK_BIOMES[biomeId] || FALLBACK_BIOMES.shattered_battlements;
    return Object.assign({}, FALLBACK_BIOMES.shattered_battlements, b, {
      palette: Object.assign({}, FALLBACK_PALETTE, b.palette || {})
    });
  };

  GameEngine.prototype._getStanceDef = function (stanceId) {
    var data = getData();
    var s = byId(data.STANCES, stanceId) || asList(data.STANCES)[0] || FALLBACK_STANCE;
    var copy = Object.assign({}, FALLBACK_STANCE, s);
    if (!Array.isArray(copy.combo) || !copy.combo.length) copy.combo = FALLBACK_STANCE.combo;
    return copy;
  };

  GameEngine.prototype._getSecondaryDef = function (id) {
    var data = getData();
    var s = byId(data.SECONDARY_RELICS, id) || asList(data.SECONDARY_RELICS)[0] || FALLBACK_SECONDARY;
    return Object.assign({}, FALLBACK_SECONDARY, s);
  };

  GameEngine.prototype._getSkillDef = function (id, fallbackIdx) {
    var data = getData();
    var list = asList(data.SKILLS);
    var s = byId(data.SKILLS, id) || list[fallbackIdx || 0] || FALLBACK_SKILLS[fallbackIdx || 0] || FALLBACK_SKILLS[0];
    return Object.assign({}, FALLBACK_SKILLS[0], s);
  };

  // --------------------------------------------------------------------------
  // Item Instance & Affix Rolling
  // --------------------------------------------------------------------------
  GameEngine.prototype._rollAffixes = function (rng, tier, count) {
    var data = getData();
    var pool = asList(data.AFFIXES);
    if (!pool.length) {
      pool = [
        { id: 'vs_fractured', text: '+60% damage to Fractured targets', bonusType: 'vs_fracture', value: 0.6 },
        { id: 'vs_corroded', text: '+80% damage to Corroded targets', bonusType: 'vs_corrode', value: 0.8 },
        { id: 'vs_cinder', text: '+60% damage to Cinder targets', bonusType: 'vs_cinder', value: 0.6 },
        { id: 'crit_dmg', text: '+25% Critical Hit damage', bonusType: 'crit_mult', value: 0.25 },
        { id: 'dash_pitch', text: 'Phase-Dashing leaves a trail of Pitch', bonusType: 'dash_pitch', value: 1 },
        { id: 'parry_voltaic', text: 'Parrying unleashes a Voltaic arc', bonusType: 'parry_voltaic', value: 1 },
        { id: 'shatter_shrapnel', text: 'Victims burst into shrapnel on Shatter', bonusType: 'shatter_shrapnel', value: 1 }
      ];
    }
    var n = count || clamp(1 + Math.floor((tier || 1) / 2) + (rng() < 0.45 ? 1 : 0), 1, 4);
    var chosen = [];
    var used = {};
    for (var i = 0; i < n && i < pool.length; i++) {
      var pick = pool[Math.floor(rng() * pool.length)];
      if (pick && !used[pick.id]) {
        used[pick.id] = true;
        chosen.push(Object.assign({}, pick));
      }
    }
    return chosen;
  };

  GameEngine.prototype._makeGearInstance = function (slot, def, tier, rng) {
    var qualityBonus = (this.metaSave.upgrades.relic_quality || 0) + Math.floor((this.sealTier || 0) / 2);
    var level = Math.max(1, (tier || 1) + qualityBonus);
    var affixCount = slot === 'primary' || slot === 'secondary' || slot === 'skill'
      ? clamp(1 + Math.floor(level / 2), 1, 4)
      : 1;
    return {
      slot: slot,
      id: def.id,
      name: def.name,
      level: level,
      tier: tier || 1,
      virtues: Array.isArray(def.virtues) ? def.virtues.slice() : ['temper'],
      baseDamage: Math.round((def.baseDamage || 20) * (1 + (level - 1) * 0.16)),
      affixes: rng ? this._rollAffixes(rng, level, affixCount) : [],
      def: def
    };
  };

  // --------------------------------------------------------------------------
  // Player Factory & Verlet Ribbon
  // --------------------------------------------------------------------------
  GameEngine.prototype._createPlayer = function (x, y, meta) {
    var upgrades = meta.upgrades || {};
    var startVirtue = 1 + (upgrades.virtue_start || 0);
    var maxFlasks = clamp(1 + (upgrades.flask_charges || 1) - 1, 1, 4);
    // If flask_charges is stored as 1..4 directly:
    if (upgrades.flask_charges >= 1) maxFlasks = clamp(upgrades.flask_charges, 1, 4);

    var stanceDef = this._getStanceDef('vigilant_edge');
    var secDef = this._getSecondaryDef('aegis_shield');
    var sk1Def = this._getSkillDef('tolling_bell', 0);
    var sk2Def = this._getSkillDef('ember_brazier', 1);

    var ribbon = [];
    for (var i = 0; i < 8; i++) {
      ribbon.push({ x: x - i * 5, y: y + 12, ox: x - i * 5, oy: y + 12 });
    }

    var p = {
      x: x,
      y: y,
      w: 22,
      h: 44,
      vx: 0,
      vy: 0,
      prevVy: 0,
      facing: 1,
      state: 'IDLE_HOVER',
      onGround: false,
      wasOnGround: false,
      onOneWay: false,
      inWater: false,
      wasInWater: false,
      wallDir: 0, // -1 left wall, 1 right wall
      wallSlide: false,
      wallCoyoteTimer: 0,
      wallCoyoteDir: 0,
      coyoteTimer: 0,
      jumpsLeft: 2,
      spinTimer: 0,
      spinAngle: 0,
      dropThroughTimer: 0,
      wallJumpLock: 0,
      afterWallTimer: 0,
      isPlunging: false,
      plungeWindup: 0,

      // Dead Cells Kinetic Animation & Rigging State
      squashX: 1,
      squashY: 1,
      recoilX: 0,
      recoilY: 0,
      lungeOffsetX: 0,
      lungeOffsetY: 0,
      swingPhase: 'none', // 'none' | 'startup' | 'active' | 'recovery'
      swingProgress: 0,
      swingStyle: 'slash_down',
      swingDir: 1,
      attackPhaseDur: 0.1,
      attackDuration: 0.1,
      grappleState: null, // { phase:'shoot'|'zip', hx, hy, tx, ty, target, timer, maxTimer }

      // Dead Cells Rally (recoverable recent damage)
      rallyHp: 0,
      rallyTimer: 0,

      // Dead Cells Kill Streak, Biome Mastery & Speed Boost
      killStreak: 0,
      biomeKills: 0,
      biomeBestStreak: 0,
      biomeHitTaken: false,
      biomeStartTime: 0,
      rapidKillCount: 0,
      rapidKillWindow: 0,
      speedBoostTimer: 0,

      // Dash & i-frames
      dashTimer: 0,
      dashCooldown: 0,
      dashCooldownMax: 0.42,
      invulnTimer: 0,
      perfectPhaseWindow: 0,
      perfectPhaseRing: 0,
      perfectPhaseTimer: 0,
      afterimages: [],

      // Buffers
      jumpBuffer: 0,
      dashBuffer: 0,
      primaryBuffer: 0,
      secondaryBuffer: 0,

      // Attack state
      attackSlot: null, // 'primary' | 'secondary'
      attackPhase: null, // 'startup' | 'active' | 'recovery'
      attackTimer: 0,
      comboIndex: 0,
      comboResetTimer: 0,
      consecutiveHits: 0,
      consecutiveTimer: 0,
      hitTargetsThisSwing: {},
      bladeAngle: 0,
      angle: 0,

      // Parry & Buffs
      parryTimer: 0,
      blockTimer: 0,
      blocking: false,
      riposteTimer: 0,
      noHitTimer: 5.0,
      vengeanceTimer: 0,
      harmonyEmpowered: false,
      grappleEmpowered: false,
      wardTimer: 0,
      secondQuenchUsed: false,

      // Resources & Build
      virtues: { temper: startVirtue, acuity: startVirtue, bastion: startVirtue },
      hp: 100,
      maxHp: 100,
      flasks: maxFlasks,
      maxFlasks: maxFlasks,
      emberShards: 0, // unbanked run shards
      gold: (upgrades.starting_gold || 0) * 150,
      curseKills: 0,

      // Hybrid 4-Slot Arsenal
      primary: this._makeGearInstance('primary', stanceDef, 1, null),
      secondary: this._makeGearInstance('secondary', secDef, 1, null),
      skills: [
        this._makeGearInstance('skill', sk1Def, 1, null),
        this._makeGearInstance('skill', sk2Def, 1, null)
      ],
      secondaryCooldown: 0,
      skillCooldowns: [0, 0],
      relicOrbit: { x: x - 24, y: y - 10, activeTimer: 0, strikeX: x, strikeY: y },
      oathPerks: [], // array of perk IDs (max 3)

      // Visuals
      cosmetics: Object.assign({}, meta.cosmetics),
      ribbon: ribbon,
      hurtFlash: 0,
      hitFlash: 0,
      healFlash: 0,
      hoverPhase: 0,
      staggerTimer: 0
    };

    p.maxHp = this._calcMaxHp(p);
    p.hp = p.maxHp;
    return p;
  };

  GameEngine.prototype._calcMaxHp = function (p) {
    var v = p.virtues;
    var data = getData();
    var vhp = data.VIRTUE_HP || { temper: 20, acuity: 14, bastion: 34 };
    var base = 100 + (v.temper - 1) * (vhp.temper || 20) + (v.acuity - 1) * (vhp.acuity || 14) + (v.bastion - 1) * (vhp.bastion || 34);
    var hasIronResolve = false;
    if (p && Array.isArray(p.oathPerks)) {
      for (var i = 0; i < p.oathPerks.length; i++) {
        if (p.oathPerks[i] === 'iron_resolve' || p.oathPerks[i] === 'max_hp_armor') {
          hasIronResolve = true;
          break;
        }
      }
    }
    if (hasIronResolve) base *= 1.25;
    return Math.round(base);
  };

  GameEngine.prototype._hasPerk = function (keyOrId) {
    if (!this.player || !this.player.oathPerks) return false;
    var data = getData();
    for (var i = 0; i < this.player.oathPerks.length; i++) {
      var pid = this.player.oathPerks[i];
      if (pid === keyOrId) return true;
      var def = byId(data.OATH_PERKS, pid);
      if (def && (def.effectKey === keyOrId || def.id === keyOrId)) return true;
    }
    return false;
  };

  GameEngine.prototype._getAffixBonus = function (gear, bonusType) {
    var total = 0;
    var matchAffix = function (a, query) {
      if (!a) return false;
      if (a.id === query || a.bonusType === query) return true;
      if (a.bonusType === 'dmg_vs_status' && a.status) {
        if (query === 'vs_' + a.status || query === 'vs_' + a.status + 'd') return true;
        if (a.status === 'fracture' && (query === 'vs_fracture' || query === 'vs_fractured')) return true;
        if (a.status === 'corrode' && (query === 'vs_corrode' || query === 'vs_corroded')) return true;
        if (a.status === 'quench' && (query === 'vs_quench' || query === 'vs_quenched')) return true;
      }
      if ((query === 'crit_mult' || query === 'crit_mult_add' || query === 'crit_damage') &&
          (a.bonusType === 'crit_mult_add' || a.bonusType === 'crit_mult' || a.id === 'crit_damage')) return true;
      if ((query === 'pierce' || query === 'pierce_extra') &&
          (a.bonusType === 'pierce' || a.id === 'pierce_extra')) return true;
      if ((query === 'glass_cannon' || query === 'tempered_edge') &&
          (a.bonusType === 'glass_cannon' || a.id === 'tempered_edge')) return true;
      if ((query === 'dash_pitch' || query === 'dash_trail') &&
          (a.bonusType === 'dash_trail' || a.id === 'dash_pitch')) return true;
      if ((query === 'parry_voltaic' || query === 'parry_proc') &&
          (a.bonusType === 'parry_proc' || a.id === 'parry_voltaic')) return true;
      if ((query === 'shatter_shrapnel' || query === 'shatter_aoe') &&
          (a.bonusType === 'shatter_aoe' || a.id === 'shatter_shrapnel')) return true;
      return false;
    };
    var check = function (item) {
      if (!item || !Array.isArray(item.affixes)) return;
      for (var i = 0; i < item.affixes.length; i++) {
        var a = item.affixes[i];
        if (matchAffix(a, bonusType)) {
          total += (typeof a.value === 'number' ? a.value : 1);
        }
      }
    };
    if (gear) {
      check(gear);
    } else if (this.player) {
      check(this.player.primary);
      check(this.player.secondary);
      check(this.player.skills[0]);
      check(this.player.skills[1]);
    }
    return total;
  };

  GameEngine.prototype._virtueMultiplier = function (virtues) {
    if (!this.player) return 1;
    var list = Array.isArray(virtues) && virtues.length ? virtues : ['temper'];
    var best = 1;
    for (var i = 0; i < list.length; i++) {
      var val = this.player.virtues[list[i]] || 1;
      if (val > best) best = val;
    }
    return Math.pow(1.15, Math.max(0, best - 1));
  };

  // --------------------------------------------------------------------------
  // Smooth Fade-Wipe / Iris Transitions (Zero Hard-Cut Teleports)
  // --------------------------------------------------------------------------
  GameEngine.prototype._beginTransition = function (onMidpoint) {
    if (typeof onMidpoint !== 'function') return;
    if (this.transition && this.transition.active) {
      onMidpoint();
      return;
    }
    var cx = this.camera ? this.camera.w * 0.5 : 480;
    var cy = this.camera ? this.camera.h * 0.5 : 270;
    if (this.player && this.camera) {
      cx = clamp((this.player.x + this.player.w * 0.5) - this.camera.x, 40, this.camera.w - 40);
      cy = clamp((this.player.y + this.player.h * 0.5) - this.camera.y, 40, this.camera.h - 40);
    }
    this.transition = {
      active: true,
      phase: 'out',
      alpha: 0,
      t: 0,
      dur: 0.24,
      cx: cx,
      cy: cy,
      onMidpoint: onMidpoint
    };
  };

  // --------------------------------------------------------------------------
  // Public Lifecycle Methods
  // --------------------------------------------------------------------------
  GameEngine.prototype.startHub = function (metaSave, opts) {
    this.metaSave = this._normalizeMeta(metaSave);
    this.sealTier = clamp(this.metaSave.selectedSeal || 0, 0, this.metaSave.maxSealUnlocked || 0);
    this.mode = 'hub';
    this.fromBoss = false;
    this.modalOpen = false;
    this.activeModal = null;
    this.paused = false;
    this.pendingRunEnd = null;
    this.deathSeqTimer = 0;
    this.slowMoTimer = 0;
    this.hitstopTimer = 0;
    this.awakeningTimer = 0;
    this.awakeningMax = 2.55;
    this.awakeningStage = 0;
    if (this.camera) this.camera.zoom = 1.0;
    this.player = this._createPlayer(288, 420, this.metaSave);
    this.generateBiome('monument_hub', 42, this.sealTier);
    if (opts && opts.playAwakening && this.player) {
      this.awakeningTimer = this.awakeningMax;
      this.awakeningStage = 0;
      this.player.state = 'AWAKENING';
      this.player.bladeAngle = Math.PI + 0.14;
      this.player.angle = Math.PI + 0.14;
      this.player.awakeningLift = -14;
      this.player.awakeningProgress = 0;
      if (this.camera) {
        this.camera.zoom = 1.62;
        this.camera.x = clamp(this.player.x + this.player.w * 0.5 - this.camera.w * 0.5, 0, Math.max(0, this.world.width - this.camera.w));
        this.camera.y = clamp(this.player.y + this.player.h * 0.5 - this.camera.h * 0.54, 0, Math.max(0, this.world.height - this.camera.h));
      }
    }
    return this.getState();
  };

  GameEngine.prototype.startRun = function (metaSave, sealTier, opts) {
    var prevLoadout = null;
    if (opts && opts.keepHubLoadout && this.player) {
      prevLoadout = {
        primary: this.player.primary,
        secondary: this.player.secondary,
        skills: [this.player.skills[0], this.player.skills[1]]
      };
    }
    this.metaSave = this._normalizeMeta(metaSave);
    if (typeof sealTier === 'number') {
      this.sealTier = clamp(sealTier, 0, this.metaSave.maxSealUnlocked || 0);
    } else {
      this.sealTier = clamp(this.metaSave.selectedSeal || 0, 0, this.metaSave.maxSealUnlocked || 0);
    }
    this.mode = 'combat';
    this.fromBoss = false;
    this.modalOpen = false;
    this.activeModal = null;
    this.paused = false;
    this.pendingRunEnd = null;
    this.deathSeqTimer = 0;
    this.slowMoTimer = 0;
    this.hitstopTimer = 0;
    if (this.camera) this.camera.zoom = 1.0;
    this.runStats = {
      kills: 0,
      biomesCleared: 0,
      bossesDefeated: 0,
      damageDealt: 0,
      parries: 0,
      perfectPhases: 0,
      flawlessBoss: true,
      elapsed: 0,
      visitedBiomes: ['shattered_battlements']
    };
    this.player = this._createPlayer(120, 300, this.metaSave);
    if (prevLoadout) {
      if (prevLoadout.primary) this.player.primary = prevLoadout.primary;
      if (prevLoadout.secondary) this.player.secondary = prevLoadout.secondary;
      if (prevLoadout.skills) {
        if (prevLoadout.skills[0]) this.player.skills[0] = prevLoadout.skills[0];
        if (prevLoadout.skills[1]) this.player.skills[1] = prevLoadout.skills[1];
      }
    }
    var rawSeed = (opts && opts.seed) || (metaSave && metaSave.settings && metaSave.settings.customSeed) || '';
    var seedStr = String(rawSeed || '').trim().toUpperCase();
    if (!seedStr) {
      seedStr = String(100000 + Math.floor(Math.random() * 900000));
    }
    var hSeed = 2166136261 >>> 0;
    for (var si = 0; si < seedStr.length; si++) {
      hSeed ^= seedStr.charCodeAt(si);
      hSeed = Math.imul(hSeed, 16777619) >>> 0;
    }
    this.runSeed = (hSeed & 0x7fffffff) || 7777;
    this.runSeedCode = seedStr;
    this.biomeSeed = this._deriveBiomeSeed(this.runSeed, 'shattered_battlements');
    this.generateBiome('shattered_battlements', this.biomeSeed, this.sealTier);
    this._emit('save_request', { reason: 'run_start' });
    return this.getState();
  };

  GameEngine.prototype._deriveBiomeSeed = function (baseSeed, biomeId) {
    var s = String(biomeId || 'biome');
    var h = (Number(baseSeed) || 7777) ^ 0x9e3779b9;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return (h & 0x7fffffff) || 1337;
  };

  GameEngine.prototype.exportRunState = function () {
    if (!this.player || this.mode === 'hub') return null;
    var packGear = function (g) {
      if (!g) return null;
      return {
        slot: g.slot,
        id: g.id,
        name: g.name,
        level: g.level,
        tier: g.tier,
        virtues: g.virtues,
        baseDamage: g.baseDamage,
        affixes: g.affixes
      };
    };
    return {
      version: 1,
      mode: this.mode,
      biomeId: this.biome ? this.biome.id : 'shattered_battlements',
      prevBiomeId: this.prevBiomeId,
      biomeSeed: this.biomeSeed,
      sealTier: this.sealTier,
      runStats: Object.assign({}, this.runStats),
      player: {
        hp: this.player.hp,
        maxHp: this.player.maxHp,
        flasks: this.player.flasks,
        maxFlasks: this.player.maxFlasks,
        emberShards: this.player.emberShards,
        gold: this.player.gold,
        curseKills: this.player.curseKills,
        virtues: Object.assign({}, this.player.virtues),
        oathPerks: this.player.oathPerks.slice(),
        secondQuenchUsed: this.player.secondQuenchUsed,
        primary: packGear(this.player.primary),
        secondary: packGear(this.player.secondary),
        skills: [packGear(this.player.skills[0]), packGear(this.player.skills[1])]
      }
    };
  };

  GameEngine.prototype.loadRunState = function (runSave, metaSave) {
    this.metaSave = this._normalizeMeta(metaSave);
    if (!runSave || !runSave.player) {
      return this.startHub(this.metaSave);
    }
    this.sealTier = runSave.sealTier || 0;
    this.biomeSeed = runSave.biomeSeed || 1337;
    this.prevBiomeId = runSave.prevBiomeId || null;
    this.runStats = Object.assign({
      kills: 0, biomesCleared: 0, bossesDefeated: 0, damageDealt: 0,
      parries: 0, perfectPhases: 0, flawlessBoss: true, elapsed: 0, visitedBiomes: []
    }, runSave.runStats || {});

    this.player = this._createPlayer(120, 300, this.metaSave);
    var sp = runSave.player;
    this.player.virtues = Object.assign({ temper: 1, acuity: 1, bastion: 1 }, sp.virtues || {});
    this.player.maxHp = this._calcMaxHp(this.player);
    this.player.hp = clamp(sp.hp || this.player.maxHp, 1, this.player.maxHp);
    this.player.maxFlasks = sp.maxFlasks || this.player.maxFlasks;
    this.player.flasks = clamp(typeof sp.flasks === 'number' ? sp.flasks : this.player.maxFlasks, 0, this.player.maxFlasks);
    this.player.emberShards = sp.emberShards || 0;
    this.player.gold = sp.gold || 0;
    this.player.curseKills = sp.curseKills || 0;
    this.player.oathPerks = Array.isArray(sp.oathPerks) ? sp.oathPerks.slice(0, 3) : [];
    this.player.secondQuenchUsed = !!sp.secondQuenchUsed;

    var rehydrate = function (self, packed, slot, fallbackIdx) {
      if (!packed || !packed.id) return null;
      var def = slot === 'primary'
        ? self._getStanceDef(packed.id)
        : slot === 'secondary'
          ? self._getSecondaryDef(packed.id)
          : self._getSkillDef(packed.id, fallbackIdx);
      return Object.assign({}, packed, { def: def });
    };
    if (sp.primary) this.player.primary = rehydrate(this, sp.primary, 'primary') || this.player.primary;
    if (sp.secondary) this.player.secondary = rehydrate(this, sp.secondary, 'secondary') || this.player.secondary;
    if (Array.isArray(sp.skills)) {
      if (sp.skills[0]) this.player.skills[0] = rehydrate(this, sp.skills[0], 'skill', 0) || this.player.skills[0];
      if (sp.skills[1]) this.player.skills[1] = rehydrate(this, sp.skills[1], 'skill', 1) || this.player.skills[1];
    }

    this.modalOpen = false;
    this.activeModal = null;
    this.paused = false;

    if (runSave.mode === 'transition') {
      this._generateTransitionRoom(this.prevBiomeId || 'shattered_battlements');
    } else if (runSave.mode === 'boss' && runSave.biomeId && runSave.biomeId.indexOf('boss_') === 0) {
      this._generateBossArena(runSave.biomeId.replace('boss_', ''), this.prevBiomeId || 'great_armory');
    } else {
      this.generateBiome(runSave.biomeId || 'shattered_battlements', this.biomeSeed, this.sealTier);
    }
    this._emit('toast', { text: 'Run Resumed — ' + (this.biome ? this.biome.name : 'Citadel'), kind: 'info' });
    return this.getState();
  };

  // --------------------------------------------------------------------------
  // World Grid Builder Helpers
  // --------------------------------------------------------------------------
  GameEngine.prototype._createEmptyWorld = function (cols, rows) {
    var tiles = [];
    for (var r = 0; r < rows; r++) {
      var row = new Array(cols);
      for (var c = 0; c < cols; c++) row[c] = T_EMPTY;
      tiles.push(row);
    }
    return {
      tileSize: TILE,
      cols: cols,
      rows: rows,
      width: cols * TILE,
      height: rows * TILE,
      tiles: tiles,
      rooms: [],
      torches: [],
      banners: [],
      waterZones: [],
      breakableFloors: [],
      breakableWalls: [],
      spikes: [],
      doors: [],
      spawnX: 128,
      spawnY: (rows - 4) * TILE
    };
  };

  GameEngine.prototype._fillTiles = function (world, c0, r0, w, h, val) {
    for (var r = r0; r < r0 + h; r++) {
      if (r < 0 || r >= world.rows) continue;
      for (var c = c0; c < c0 + w; c++) {
        if (c < 0 || c >= world.cols) continue;
        world.tiles[r][c] = val;
      }
    }
  };

  GameEngine.prototype._rebuildWorldFeatures = function (world) {
    world.waterZones = [];
    world.breakableFloors = [];
    world.breakableWalls = [];
    world.spikes = [];
    for (var r = 0; r < world.rows; r++) {
      for (var c = 0; c < world.cols; c++) {
        var t = world.tiles[r][c];
        if (t === T_WATER) {
          world.waterZones.push({ x: c * TILE, y: r * TILE, w: TILE, h: TILE });
        } else if (t === T_BREAKABLE) {
          world.breakableFloors.push({ c: c, r: r, x: c * TILE, y: r * TILE, w: TILE, h: TILE });
        } else if (t === T_BREAKABLE_WALL) {
          world.breakableWalls.push({ c: c, r: r, x: c * TILE, y: r * TILE, w: TILE, h: TILE });
        } else if (t === T_SPIKE) {
          world.spikes.push({ x: c * TILE, y: r * TILE + 12, w: TILE, h: TILE - 12 });
        }
      }
    }
    world.doors = this.doors;
  };

  GameEngine.prototype._resetEntities = function () {
    this.enemies = [];
    this.boss = null;
    this.doors = [];
    this.breakables = [];
    this.debris = [];
    this.shardStreams = [];
    this._shardStreamTick = 0;
    this._shardStreamCount = 0;
    this.bossIntroTimer = 0;
    this.projectiles = [];
    this.deployables = [];
    this.pickups = [];
    this.interactables = [];
    this.particles = [];
    this.slashArcs = [];
    this.debugHitboxes = [];
    this.floatingTexts = [];
    this.activePrompt = null;
    this._emit('interact_prompt', null);
  };

  GameEngine.prototype._placePlayerAtSpawn = function (world) {
    if (!this.player) return;
    this.player.x = world.spawnX;
    this.player.y = world.spawnY;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.prevVy = 0;
    this.player.onGround = false;
    this.player.wasOnGround = false;
    this.player.dashTimer = 0;
    this.player.grappleState = null;
    this.player.attackSlot = null;
    this.player.attackPhase = null;
    this.player.swingPhase = 'none';
    this.player.lungeOffsetX = 0;
    this.player.lungeOffsetY = 0;
    this.player.squashX = 1;
    this.player.squashY = 1;
    this.player.recoilX = 0;
    this.player.recoilY = 0;
    this.player.state = 'IDLE_HOVER';
    for (var i = 0; i < this.player.ribbon.length; i++) {
      this.player.ribbon[i].x = this.player.x - i * 5;
      this.player.ribbon[i].y = this.player.y + 12;
      this.player.ribbon[i].ox = this.player.ribbon[i].x;
      this.player.ribbon[i].oy = this.player.ribbon[i].y;
    }
    this.camera.x = clamp(this.player.x - this.camera.w * 0.4, 0, Math.max(0, world.width - this.camera.w));
    this.camera.y = clamp(this.player.y - this.camera.h * 0.55, 0, Math.max(0, world.height - this.camera.h));
  };

  GameEngine.prototype._addDoor = function (col, floorRow, roomIndex, kind) {
    var door = {
      uid: this.nextEntityId++,
      x: col * TILE + 7,
      y: (floorRow - 3) * TILE,
      w: 18,
      h: 96,
      state: 'closed', // 'closed' | 'open' | 'smashed'
      intact: true,
      open: false,
      kind: kind || 'wood_iron',
      hp: 1,
      openDir: 0,
      shakeTimer: 0,
      roomIndex: roomIndex || 0
    };
    this.doors.push(door);
    return door;
  };

  GameEngine.prototype._addBreakable = function (wx, floorY, kind) {
    var k = kind || 'crate';
    var w = k === 'urn' ? 20 : 24;
    var h = k === 'urn' ? 24 : 26;
    var prop = {
      uid: this.nextEntityId++,
      kind: k,
      x: Math.round(wx - w * 0.5),
      y: Math.round(floorY - h),
      w: w,
      h: h,
      broken: false
    };
    this.breakables.push(prop);
    return prop;
  };

  // --------------------------------------------------------------------------
  // Procedural Biome & Hub Generator (28-Row Multi-Tier + 7 Room Archetypes)
  // --------------------------------------------------------------------------
  GameEngine.prototype.generateBiome = function (biomeId, seed, sealTier) {
    this.biomeSeed = (seed >>> 0) || 1001;
    if (typeof sealTier === 'number') this.sealTier = sealTier;
    this._resetEntities();

    if (biomeId === 'monument_hub') {
      return this._generateMonumentHub();
    }
    if (biomeId === 'transition_room') {
      return this._generateTransitionRoom(this.prevBiomeId || 'shattered_battlements');
    }
    if (biomeId && biomeId.indexOf('boss_') === 0) {
      return this._generateBossArena(biomeId.replace('boss_', ''), this.prevBiomeId || 'great_armory');
    }

    var biome = this._getBiomeDef(biomeId);
    this.biome = biome;
    this.mode = 'combat';
    this.fromBoss = false;
    this._setAmbient(biome.ambientType || 'wind', 0.65);

    if (this.player) {
      this.player.biomeKills = 0;
      this.player.biomeBestStreak = 0;
      this.player.biomeHitTaken = false;
      this.player.biomeStartTime = this.runStats.elapsed;
    }

    if (!seed && this.runSeed) {
      this.biomeSeed = this._deriveBiomeSeed(this.runSeed, biomeId);
    }
    var rng = createRng(this.biomeSeed);
    var baseRooms = biome.roomCount || 10;
    var roomCount = clamp(baseRooms + Math.floor(rng() * 3), 8, 16);
    var roomW = 24; // tiles per room (768px)
    var rows = 28;  // 896px tall for rich multi-tier verticality
    var cols = roomCount * roomW + 4;
    var world = this._createEmptyWorld(cols, rows);

    // Outer solid shell
    this._fillTiles(world, 0, 0, cols, 2, T_SOLID);
    this._fillTiles(world, 0, rows - 2, cols, 2, T_SOLID);
    this._fillTiles(world, 0, 0, 2, rows, T_SOLID);
    this._fillTiles(world, cols - 2, 0, 2, rows, T_SOLID);

    // Compute per-room variable elevation (dramatic stepped rises/drops within 18..24)
    var roomFloors = [];
    var curFloor = 22;
    for (var fi = 0; fi < roomCount; fi++) {
      if (fi === 0) {
        curFloor = 22;
      } else if (fi === roomCount - 1) {
        curFloor = clamp(curFloor, 19, 23);
      } else {
        var stepRoll = rng();
        var delta = 0;
        if (biome.id === 'clockwork_belfry') {
          delta = stepRoll < 0.42 ? -2 : (stepRoll < 0.62 ? -3 : (stepRoll < 0.80 ? 0 : 2));
        } else if (biome.id === 'flooded_foundry') {
          delta = stepRoll < 0.42 ? 2 : (stepRoll < 0.62 ? 3 : (stepRoll < 0.80 ? 0 : -2));
        } else {
          delta = stepRoll < 0.25 ? -3 : (stepRoll < 0.48 ? -2 : (stepRoll < 0.65 ? 0 : (stepRoll < 0.85 ? 2 : 3)));
        }
        curFloor = clamp(curFloor + delta, 18, 24);
      }
      roomFloors.push(curFloor);
    }

    var tier = Math.max(1, biome.tier || 1);
    var enemyTarget = clamp(Math.round(roomCount * (2.5 + tier * 0.45)) + (this.sealTier || 0) * 3, 22, 54);
    var enemyPool = Array.isArray(biome.enemyPool) && biome.enemyPool.length
      ? biome.enemyPool
      : ['errant_halberd', 'twin_sabers', 'shield_warden', 'pendulum_turret'];

    // Procedurally shuffle interior room indices from runSeed so every seed has a unique map!
    var interior = [];
    for (var ri = 1; ri < roomCount - 1; ri++) interior.push(ri);
    for (var sh = interior.length - 1; sh > 0; sh--) {
      var sw = Math.floor(rng() * (sh + 1));
      var tmpR = interior[sh];
      interior[sh] = interior[sw];
      interior[sw] = tmpR;
    }

    var cursedRoom = interior[0] || 2;
    var secretRoom = interior[1] || 1;
    var virtueRooms = interior.slice(2, Math.min(interior.length, 6)); // 3-4 Power Scrolls per biome
    var shrineRooms = interior.slice(0, Math.min(interior.length, 3)); // 2-3 Weapon/Relic Shrines
    var loreRooms = interior.slice(3, Math.min(interior.length, 5));
    var eliteRooms = [interior[Math.min(interior.length - 1, 2)], interior[Math.min(interior.length - 1, 5)]];
    // 2D Multi-Tier Branching Side-Wings (Upper Sky-Vaults + Carved Deep Crypts visible on minimap!)
    var upperWingRooms = interior.slice(4, Math.min(interior.length, 6));
    var cryptRooms = interior.slice(6, Math.min(interior.length, 8));

    var spawnedEnemies = 0;

    for (var rIdx = 0; rIdx < roomCount; rIdx++) {
      var rx = 2 + rIdx * roomW;
      var floorRow = roomFloors[rIdx];
      var roomKind = rIdx === 0 ? 'entry' : (rIdx === roomCount - 1 ? 'exit' : 'combat');

      // Fill solid foundation from floorRow down to bottom of map
      this._fillTiles(world, rx, floorRow, roomW, rows - floorRow, T_SOLID);

      world.rooms.push({
        id: 'room_' + rIdx,
        index: rIdx,
        x: rx * TILE,
        y: 2 * TILE,
        w: roomW * TILE,
        h: (floorRow - 2) * TILE,
        floorRow: floorRow,
        kind: roomKind,
        visited: rIdx === 0
      });

      // Decorative torches & shattered banners
      world.torches.push({ x: (rx + 5) * TILE, y: (floorRow - 3) * TILE, color: biome.palette.accent, radius: 135 });
      world.torches.push({ x: (rx + roomW - 5) * TILE, y: (floorRow - 3) * TILE, color: biome.palette.accent, radius: 135 });
      if (rng() < 0.75) {
        world.banners.push({ x: (rx + 12) * TILE, y: 3 * TILE, color: biome.palette.accent, length: 84 + Math.floor(rng() * 40) });
      }

      // Room doorway divider + Smashable Iron-Banded Door
      if (rIdx > 0) {
        var prevFloor = roomFloors[rIdx - 1];
        var doorFloor = Math.min(prevFloor, floorRow);
        // Solid wall above doorway (leaves 3-tile tall doorway: doorFloor-3 .. doorFloor-1)
        this._fillTiles(world, rx, 2, 1, Math.max(1, doorFloor - 5), T_SOLID);
        // Step platform if elevation changed between adjacent rooms
        if (prevFloor > floorRow) {
          this._fillTiles(world, rx - 3, floorRow + 1, 3, 1, T_PLATFORM);
        } else if (floorRow > prevFloor) {
          this._fillTiles(world, rx + 1, prevFloor, 3, 1, T_PLATFORM);
        }
        this._addDoor(rx, doorFloor, rIdx, 'wood_iron');
      }

      // Entry room: safe landing + intro platform
      if (rIdx === 0) {
        world.spawnX = (rx + 4) * TILE;
        world.spawnY = (floorRow - 2) * TILE;
        this._fillTiles(world, rx + 11, floorRow - 3, 7, 1, T_PLATFORM);
        continue;
      }

      // Pick one of 7 Grounded Room Archetypes
      var archetype;
      if (rIdx === cursedRoom) {
        archetype = 4; // sealed_plunge_cellar
      } else if (rIdx === secretRoom && rIdx < roomCount - 1) {
        archetype = 5; // cracked_wall_secret
      } else {
        var poolArch = [0, 1, 2, 3, 6];
        archetype = poolArch[Math.floor(rng() * poolArch.length)];
      }

      // Validated grounded anchor points & enemy spawn positions (zero floating!)
      var anchors = {
        virtue: { x: (rx + 12) * TILE, y: floorRow * TILE },
        shrine: { x: (rx + 17) * TILE, y: floorRow * TILE },
        lore: { x: (rx + 5) * TILE, y: floorRow * TILE },
        cursed: { x: (rx + 12) * TILE, y: floorRow * TILE }
      };
      var enemySpawns = [];

      if (archetype === 0) {
        // 0: dual_route — Stepped dais hall + upper timber catwalk + interior Smashable Door
        this._fillTiles(world, rx + 2, floorRow - 1, 3, 1, T_SOLID);
        this._fillTiles(world, rx + 3, floorRow - 3, 4, 1, T_PLATFORM);
        this._fillTiles(world, rx + 6, floorRow - 6, 12, 1, T_PLATFORM);
        this._fillTiles(world, rx + 17, floorRow - 3, 4, 1, T_PLATFORM);
        this._fillTiles(world, rx + 19, floorRow - 1, 3, 1, T_SOLID);
        this._fillTiles(world, rx + 12, floorRow - 6, 1, 3, T_SOLID);
        this._addDoor(rx + 12, floorRow, rIdx, 'wood_iron');
        anchors.virtue = { x: (rx + 12) * TILE, y: (floorRow - 6) * TILE };
        anchors.shrine = { x: (rx + 17) * TILE, y: floorRow * TILE };
        anchors.lore = { x: (rx + 7) * TILE, y: floorRow * TILE };
        enemySpawns = [
          { x: (rx + 7) * TILE, y: floorRow * TILE, elevated: false },
          { x: (rx + 15) * TILE, y: floorRow * TILE, elevated: false },
          { x: (rx + 10) * TILE, y: (floorRow - 6) * TILE, elevated: true },
          { x: (rx + 15) * TILE, y: (floorRow - 6) * TILE, elevated: true },
          { x: (rx + 19) * TILE, y: (floorRow - 3) * TILE, elevated: true }
        ];
      } else if (archetype === 1) {
        // 1: wall_shaft — Sturdy 2T gothic masonry buttress shaft + flanking ledges + high Power Scroll balcony
        this._fillTiles(world, rx + 7, floorRow - 8, 2, 5, T_SOLID);
        this._fillTiles(world, rx + 13, floorRow - 8, 2, 5, T_SOLID);
        this._fillTiles(world, rx + 2, floorRow - 1, 2, 1, T_SOLID);
        this._fillTiles(world, rx + 3, floorRow - 3, 4, 1, T_PLATFORM);
        this._fillTiles(world, rx + 15, floorRow - 4, 5, 1, T_PLATFORM);
        this._fillTiles(world, rx + 7, floorRow - 9, 8, 1, T_PLATFORM);
        anchors.virtue = { x: (rx + 11) * TILE, y: (floorRow - 9) * TILE };
        anchors.shrine = { x: (rx + 17) * TILE, y: (floorRow - 4) * TILE };
        anchors.lore = { x: (rx + 5) * TILE, y: floorRow * TILE };
        enemySpawns = [
          { x: (rx + 5) * TILE, y: (floorRow - 3) * TILE, elevated: true },
          { x: (rx + 16) * TILE, y: (floorRow - 4) * TILE, elevated: true },
          { x: (rx + 10) * TILE, y: floorRow * TILE, elevated: false },
          { x: (rx + 18) * TILE, y: floorRow * TILE, elevated: false },
          { x: (rx + 12) * TILE, y: (floorRow - 9) * TILE, elevated: true }
        ];
      } else if (archetype === 2) {
        // 2: hazard_basin — Stepped stone stairs flanking Water Pool or Spike Pit + overhead bridge
        this._fillTiles(world, rx + 2, floorRow - 1, 6, 1, T_SOLID);
        this._fillTiles(world, rx + 3, floorRow - 2, 4, 1, T_SOLID);
        this._fillTiles(world, rx + 15, floorRow - 1, 6, 1, T_SOLID);
        this._fillTiles(world, rx + 16, floorRow - 2, 4, 1, T_SOLID);
        this._fillTiles(world, rx + 8, floorRow - 5, 7, 1, T_PLATFORM);
        var useWater = biome.hasWater || (biome.ambientType === 'rain' && rng() < 0.45);
        if (useWater) {
          this._fillTiles(world, rx + 8, floorRow, 7, 1, T_WATER);
        } else {
          this._fillTiles(world, rx + 9, floorRow - 1, 4, 1, T_SPIKE);
        }
        anchors.virtue = { x: (rx + 11) * TILE, y: (floorRow - 5) * TILE };
        anchors.shrine = { x: (rx + 18) * TILE, y: (floorRow - 2) * TILE };
        anchors.lore = { x: (rx + 5) * TILE, y: (floorRow - 2) * TILE };
        enemySpawns = [
          { x: (rx + 5) * TILE, y: (floorRow - 2) * TILE, elevated: false },
          { x: (rx + 11) * TILE, y: (floorRow - 5) * TILE, elevated: true },
          { x: (rx + 17) * TILE, y: (floorRow - 2) * TILE, elevated: false },
          { x: (rx + 21) * TILE, y: floorRow * TILE, elevated: false }
        ];
      } else if (archetype === 3) {
        // 3: belfry_tiers — 3 staggered catwalk tiers (-3, -6, -9) for aerial combos & plunges
        this._fillTiles(world, rx + 3, floorRow - 3, 6, 1, T_PLATFORM);
        this._fillTiles(world, rx + 14, floorRow - 3, 6, 1, T_PLATFORM);
        this._fillTiles(world, rx + 8, floorRow - 6, 8, 1, T_PLATFORM);
        this._fillTiles(world, rx + 10, floorRow - 9, 6, 1, T_PLATFORM);
        if (biome.hasWater) {
          this._fillTiles(world, rx + 6, floorRow, 11, 1, T_WATER);
        }
        anchors.virtue = { x: (rx + 13) * TILE, y: (floorRow - 9) * TILE };
        anchors.shrine = { x: (rx + 17) * TILE, y: (floorRow - 3) * TILE };
        anchors.lore = { x: (rx + 5) * TILE, y: (floorRow - 3) * TILE };
        enemySpawns = [
          { x: (rx + 6) * TILE, y: (floorRow - 3) * TILE, elevated: true },
          { x: (rx + 17) * TILE, y: (floorRow - 3) * TILE, elevated: true },
          { x: (rx + 11) * TILE, y: (floorRow - 6) * TILE, elevated: true },
          { x: (rx + 10) * TILE, y: floorRow * TILE, elevated: false },
          { x: (rx + 15) * TILE, y: floorRow * TILE, elevated: false }
        ];
      } else if (archetype === 4) {
        // 4: sealed_plunge_cellar — Truly sealed Cursed Vault! Must Plunge through T_BREAKABLE roof!
        this._fillTiles(world, rx + 4, floorRow - 4, 15, 1, T_SOLID);
        this._fillTiles(world, rx + 10, floorRow - 4, 4, 1, T_BREAKABLE);
        // Solid side walls sealing the cellar until you plunge in (right exit sealed by Smashable Door)
        this._fillTiles(world, rx + 4, floorRow - 4, 1, 4, T_SOLID);
        this._fillTiles(world, rx + 18, floorRow - 4, 1, 1, T_SOLID);
        this._addDoor(rx + 18, floorRow, rIdx, 'wood_iron');
        // Access platforms to climb onto the cellar roof
        this._fillTiles(world, rx + 1, floorRow - 2, 3, 1, T_PLATFORM);
        this._fillTiles(world, rx + 19, floorRow - 2, 3, 1, T_PLATFORM);
        this._fillTiles(world, rx + 8, floorRow - 7, 8, 1, T_PLATFORM);
        anchors.cursed = { x: (rx + 11) * TILE, y: floorRow * TILE };
        anchors.virtue = { x: (rx + 12) * TILE, y: (floorRow - 7) * TILE };
        anchors.shrine = { x: (rx + 16) * TILE, y: (floorRow - 4) * TILE };
        anchors.lore = { x: (rx + 6) * TILE, y: (floorRow - 4) * TILE };
        enemySpawns = [
          { x: (rx + 7) * TILE, y: (floorRow - 4) * TILE, elevated: true },
          { x: (rx + 15) * TILE, y: (floorRow - 4) * TILE, elevated: true },
          { x: (rx + 11) * TILE, y: (floorRow - 7) * TILE, elevated: true },
          { x: (rx + 21) * TILE, y: floorRow * TILE, elevated: false }
        ];
      } else if (archetype === 5) {
        // 5: cracked_wall_secret — Hidden treasure alcove behind 3 vertical T_BREAKABLE_WALL tiles!
        this._fillTiles(world, rx + 3, floorRow - 3, 6, 1, T_PLATFORM);
        this._fillTiles(world, rx + 9, floorRow - 6, 6, 1, T_PLATFORM);
        // Secret stone enclosure on right side of room (cols rx+16 .. rx+21)
        this._fillTiles(world, rx + 16, floorRow - 4, 6, 1, T_SOLID);
        this._fillTiles(world, rx + 21, floorRow - 4, 1, 4, T_SOLID);
        // 3-tile vertical cracked breakable wall blocking entry at rx+16
        this._fillTiles(world, rx + 16, floorRow - 3, 1, 3, T_BREAKABLE_WALL);
        // Secret treasure inside!
        var secretOffer = this._rollRandomRelicOffer(rng, tier + 1);
        secretOffer.cost = 0;
        this.interactables.push({
          id: 'secret_shrine_' + rIdx,
          kind: 'relic_pickup',
          x: (rx + 19) * TILE,
          y: floorRow * TILE,
          label: 'Hidden Vault: ' + secretOffer.item.name,
          sublabel: secretOffer.slot.toUpperCase(),
          cost: 0,
          offer: secretOffer,
          used: false
        });
        this.pickups.push({ uid: this.nextEntityId++, kind: 'gold', value: 75 + tier * 25, x: (rx + 18) * TILE, y: (floorRow - 1) * TILE, vx: 0, vy: 0, life: 9999 });
        this.pickups.push({ uid: this.nextEntityId++, kind: 'shard', value: 8 + tier * 3, x: (rx + 19.5) * TILE, y: (floorRow - 1) * TILE, vx: 0, vy: 0, life: 9999 });
        anchors.virtue = { x: (rx + 12) * TILE, y: (floorRow - 6) * TILE };
        anchors.shrine = { x: (rx + 6) * TILE, y: (floorRow - 3) * TILE };
        anchors.lore = { x: (rx + 5) * TILE, y: floorRow * TILE };
        enemySpawns = [
          { x: (rx + 6) * TILE, y: floorRow * TILE, elevated: false },
          { x: (rx + 12) * TILE, y: floorRow * TILE, elevated: false },
          { x: (rx + 6) * TILE, y: (floorRow - 3) * TILE, elevated: true },
          { x: (rx + 12) * TILE, y: (floorRow - 6) * TILE, elevated: true }
        ];
      } else {
        // 6: armory_barricade — Twin Smashable Doors framing central raised dais
        this._fillTiles(world, rx + 8, floorRow - 2, 8, 2, T_SOLID);
        this._fillTiles(world, rx + 7, floorRow - 6, 1, 3, T_SOLID);
        this._fillTiles(world, rx + 16, floorRow - 6, 1, 3, T_SOLID);
        this._fillTiles(world, rx + 7, floorRow - 6, 10, 1, T_PLATFORM);
        this._addDoor(rx + 7, floorRow, rIdx, 'wood_iron');
        this._addDoor(rx + 16, floorRow, rIdx, 'wood_iron');
        anchors.virtue = { x: (rx + 12) * TILE, y: (floorRow - 6) * TILE };
        anchors.shrine = { x: (rx + 12) * TILE, y: (floorRow - 2) * TILE };
        anchors.lore = { x: (rx + 4) * TILE, y: floorRow * TILE };
        enemySpawns = [
          { x: (rx + 10) * TILE, y: (floorRow - 2) * TILE, elevated: false },
          { x: (rx + 14) * TILE, y: (floorRow - 2) * TILE, elevated: false },
          { x: (rx + 12) * TILE, y: (floorRow - 6) * TILE, elevated: true },
          { x: (rx + 19) * TILE, y: floorRow * TILE, elevated: false }
        ];
      }

      // Populate Grounded Interactables in this room
      if (virtueRooms.indexOf(rIdx) !== -1) {
        this.interactables.push({
          id: 'virtue_' + rIdx,
          kind: 'virtue_pick',
          x: anchors.virtue.x,
          y: anchors.virtue.y,
          label: 'POWER SCROLL',
          sublabel: 'Fury / Craft / Guard',
          used: false
        });
      }

      if (shrineRooms.indexOf(rIdx) !== -1) {
        var offer = this._rollRandomRelicOffer(rng, tier);
        var isShop = rIdx > 2 && rng() < 0.5;
        this.interactables.push({
          id: 'shrine_' + rIdx,
          kind: 'relic_pickup',
          x: anchors.shrine.x,
          y: anchors.shrine.y,
          label: isShop ? offer.item.name + ' (' + offer.cost + 'g)' : offer.item.name,
          sublabel: offer.slot.toUpperCase(),
          cost: isShop ? offer.cost : 0,
          offer: offer,
          used: false
        });
      }

      if (loreRooms.indexOf(rIdx) !== -1) {
        var tablet = this._pickBiomeLore(biome.id, rng);
        if (tablet) {
          this.interactables.push({
            id: 'lore_' + tablet.id + '_' + rIdx,
            kind: 'lore_tablet',
            x: anchors.lore.x,
            y: anchors.lore.y,
            label: 'TABLET',
            sublabel: tablet.title || 'Inscription',
            tablet: tablet,
            used: false
          });
        }
      }

      if (rIdx === cursedRoom) {
        var cursedOffer = this._rollRandomRelicOffer(rng, tier + 2);
        cursedOffer.cost = 0;
        this.interactables.push({
          id: 'cursed_vault_' + rIdx,
          kind: 'cursed_vault',
          x: anchors.cursed.x,
          y: anchors.cursed.y,
          label: 'CURSED VAULT',
          sublabel: '5-Kill Oath',
          offer: cursedOffer,
          used: false
        });
      }

      // 2D Branching Upper Sky-Vault Balcony (vertical exploration wing visible on minimap!)
      if (upperWingRooms.indexOf(rIdx) !== -1 && floorRow >= 19) {
        var skyRow = floorRow - 10;
        this._fillTiles(world, rx + 5, skyRow, 12, 1, T_PLATFORM);
        this._fillTiles(world, rx + 3, skyRow + 3, 4, 1, T_PLATFORM);
        this._fillTiles(world, rx + 16, skyRow + 3, 4, 1, T_PLATFORM);
        world.rooms.push({
          id: 'sky_wing_' + rIdx,
          index: world.rooms.length,
          x: (rx + 4) * TILE,
          y: Math.max(2, skyRow - 4) * TILE,
          w: 14 * TILE,
          h: 5 * TILE,
          floorRow: skyRow,
          kind: 'vault',
          visited: false
        });
        this.pickups.push({ uid: this.nextEntityId++, kind: 'gold', value: 65 + tier * 20, x: (rx + 9) * TILE, y: (skyRow - 1) * TILE, vx: 0, vy: 0, life: 9999 });
        this.pickups.push({ uid: this.nextEntityId++, kind: 'shard', value: 7 + tier * 3, x: (rx + 12) * TILE, y: (skyRow - 1) * TILE, vx: 0, vy: 0, life: 9999 });
      }

      // 2D Branching Carved Deep Crypt Sub-Chamber (drop-through floor shaft + treasure!)
      if (cryptRooms.indexOf(rIdx) !== -1 && floorRow <= 22) {
        var cryptFloor = Math.min(rows - 3, floorRow + 4);
        this._fillTiles(world, rx + 6, floorRow, 12, cryptFloor - floorRow, 0);
        this._fillTiles(world, rx + 6, floorRow, 4, 1, T_PLATFORM);
        this._fillTiles(world, rx + 14, floorRow, 4, 1, T_PLATFORM);
        this._fillTiles(world, rx + 10, floorRow + 2, 4, 1, T_PLATFORM);
        world.rooms.push({
          id: 'crypt_wing_' + rIdx,
          index: world.rooms.length,
          x: (rx + 6) * TILE,
          y: floorRow * TILE,
          w: 12 * TILE,
          h: (cryptFloor - floorRow) * TILE,
          floorRow: cryptFloor,
          kind: 'crypt',
          visited: false
        });
        this.pickups.push({ uid: this.nextEntityId++, kind: 'gold', value: 80 + tier * 25, x: (rx + 11) * TILE, y: (cryptFloor - 1) * TILE, vx: 0, vy: 0, life: 9999 });
        this.pickups.push({ uid: this.nextEntityId++, kind: 'shard', value: 8 + tier * 3, x: (rx + 13) * TILE, y: (cryptFloor - 1) * TILE, vx: 0, vy: 0, life: 9999 });
      }

      // Spawn enemies strictly at validated grounded spawn points
      if (rIdx > 0 && enemySpawns.length) {
        var roomsLeft = roomCount - rIdx;
        var remaining = Math.max(0, enemyTarget - spawnedEnemies);
        var countHere = roomsLeft <= 1 ? remaining : clamp(Math.round(remaining / roomsLeft + (rng() - 0.35)), 2, Math.min(5, enemySpawns.length));
        for (var e = 0; e < countHere; e++) {
          var sp = enemySpawns[e % enemySpawns.length];
          var enemyType = enemyPool[Math.floor(rng() * enemyPool.length)];
          var enemy = this._createEnemy(enemyType, sp.x, sp.y - 44, tier, rng);
          var isHover = enemy.aiType === 'hover_censer' || enemy.aiType === 'support_obelisk';
          if (isHover) {
            enemy.y = sp.y - TILE * 3 - enemy.h * 0.5;
            enemy.homeY = enemy.y;
          } else {
            enemy.y = sp.y - enemy.h;
          }
          // Slight horizontal jitter when reusing spawn points
          if (e >= enemySpawns.length) {
            enemy.x = clamp(enemy.x + (e % 2 === 0 ? 28 : -28), (rx + 2) * TILE, (rx + roomW - 3) * TILE);
          }
          if (e === 0 && eliteRooms.indexOf(rIdx) !== -1 && !enemy.isElite) {
            enemy.isElite = true;
            if (!/^elite\b/i.test(enemy.name || '')) {
              enemy.name = 'Elite ' + enemy.name;
            }
            enemy.maxHp = Math.round(enemy.maxHp * 2.1);
            enemy.hp = enemy.maxHp;
            enemy.damage = Math.round(enemy.damage * 1.32);
            enemy.speed = Math.round((enemy.speed || 120) * 1.20);
            enemy.cooldown = Math.max(0.45, (enemy.cooldown || 1.1) * 0.78);
            enemy.gold = Math.round((enemy.gold || 25) * 2.5);
            enemy.xpShards = Math.round((enemy.xpShards || 3) * 3);
            enemy.color = '#f5c542';
          }
          this.enemies.push(enemy);
          spawnedEnemies++;
        }
      }

      // Grounded Smashable Dungeon Props (Crates, Barrels, Relic Urns) for tactile Dead Cells corridors
      if (rIdx > 0) {
        var propKinds = ['crate', 'barrel', 'urn'];
        var propCols = [rx + 4, rx + 9, rx + 15, rx + 20];
        var propCount = 2 + (rIdx % 2);
        for (var pi = 0; pi < propCount; pi++) {
          var pc = propCols[(pi + rIdx) % propCols.length];
          var belowT = world.tiles[floorRow] ? world.tiles[floorRow][pc] : T_SOLID;
          var aboveT = world.tiles[floorRow - 1] ? world.tiles[floorRow - 1][pc] : T_EMPTY;
          if (belowT === T_SOLID && aboveT === T_EMPTY) {
            var pk = propKinds[Math.floor(rng() * propKinds.length)];
            this._addBreakable((pc + 0.5) * TILE, floorRow * TILE, pk);
          }
        }
      }

      // Exit Gate in final room
      if (rIdx === roomCount - 1) {
        var hasBoss = !!biome.bossId;
        this.interactables.push({
          id: 'biome_exit',
          kind: 'biome_exit',
          x: (rx + roomW - 5) * TILE,
          y: floorRow * TILE,
          label: hasBoss ? 'BOSS GATE' : 'PASSAGE',
          sublabel: hasBoss ? 'Guardian Arena' : 'Sanctuary Between Spires',
          targetType: hasBoss ? 'boss' : 'transition',
          bossId: biome.bossId || null,
          used: false
        });
      }
    }

    this._rebuildWorldFeatures(world);
    this.world = world;
    this._placePlayerAtSpawn(world);
    return this.getState();
  };

  // --------------------------------------------------------------------------
  // Upgraded Monument Hub (68x20 with Sparring Pillar, 2 Racks & Practice Door)
  // --------------------------------------------------------------------------
  GameEngine.prototype._generateMonumentHub = function () {
    this._resetEntities();
    this.biome = this._getBiomeDef('monument_hub');
    this.mode = 'hub';
    this._setAmbient('wind', 0.45);

    var cols = 68;
    var rows = 20;
    var world = this._createEmptyWorld(cols, rows);
    var floorRow = rows - 3; // 17

    this._fillTiles(world, 0, 0, cols, 2, T_SOLID);
    this._fillTiles(world, 0, floorRow, cols, 3, T_SOLID);
    this._fillTiles(world, 0, 0, 2, rows, T_SOLID);
    this._fillTiles(world, cols - 2, 0, 2, rows, T_SOLID);

    // Clean Practice Mezzanines + Recessed Archway with Smashable Practice Door (zero floating brick sticks!)
    this._fillTiles(world, 18, floorRow - 3, 7, 1, T_PLATFORM);
    this._fillTiles(world, 29, floorRow - 5, 7, 1, T_PLATFORM);
    this._fillTiles(world, 56, 2, 2, floorRow - 5, T_SOLID);
    this._addDoor(56, floorRow, 0, 'wood_iron');

    // Smashable practice crates & barrels in the Hub
    this._addBreakable(12.5 * TILE, floorRow * TILE, 'barrel');
    this._addBreakable(13.4 * TILE, floorRow * TILE, 'crate');
    this._addBreakable(21 * TILE, (floorRow - 3) * TILE, 'urn');

    world.rooms.push({
      id: 'hub_courtyard',
      index: 0,
      x: 2 * TILE,
      y: 2 * TILE,
      w: (cols - 4) * TILE,
      h: (rows - 5) * TILE,
      floorRow: floorRow,
      kind: 'hub',
      visited: true
    });

    for (var tx = 6; tx < cols - 4; tx += 10) {
      world.torches.push({ x: tx * TILE, y: (floorRow - 3) * TILE, color: '#e8a848', radius: 150 });
      world.banners.push({ x: (tx + 3) * TILE, y: 2 * TILE, color: '#9e2b2b', length: 92 });
    }

    world.spawnX = 9 * TILE;
    world.spawnY = (floorRow - 2) * TILE;

    var rng = createRng(99 + (this.metaSave.emberShards || 0) + Math.floor(Math.random() * 997));
    var curPriId = (this.player && this.player.primary) ? this.player.primary.id : 'vigilant_edge';
    var starterStanceOffer = this._rollRandomRelicOffer(rng, 1, 'primary');
    for (var tries = 0; tries < 8 && starterStanceOffer.item.id === curPriId; tries++) {
      starterStanceOffer = this._rollRandomRelicOffer(rng, 1, 'primary');
    }
    if (starterStanceOffer.item.id === curPriId) {
      var stancesList = getData().STANCES || [];
      for (var si = 0; si < stancesList.length; si++) {
        if (stancesList[si].id !== curPriId) {
          starterStanceOffer = { slot: 'primary', item: this._makeGearInstance('primary', stancesList[si], 1, rng), cost: 0 };
          break;
        }
      }
    }
    starterStanceOffer.cost = 0;
    var starterRelicOffer = this._rollRandomRelicOffer(rng, 1, rng() < 0.5 ? 'secondary' : 'skill');
    starterRelicOffer.cost = 0;

    // Iron Sparring Pillar (infinite-HP non-living target dummy!)
    var pillarX = 16 * TILE;
    var pillarY = floorRow * TILE - 56;
    this.enemies.push({
      uid: this.nextEntityId++,
      id: 'sparring_pillar',
      name: 'Iron Sparring Pillar',
      isDummy: true,
      isElite: false,
      aiType: 'sparring_pillar',
      x: pillarX - 14,
      y: pillarY,
      w: 28,
      h: 56,
      vx: 0,
      vy: 0,
      facing: -1,
      onGround: true,
      inWater: false,
      hp: 999999,
      maxHp: 999999,
      damage: 0,
      speed: 0,
      range: 0,
      telegraphDur: 0.5,
      telegraphMax: 0.5,
      telegraphProgress: 0,
      parryGlint: false,
      attackProgress: 0,
      attackCooldown: 99,
      xpShards: 0,
      gold: 0,
      color: '#9aa8bd',
      shieldFront: false,
      shieldedByObelisk: 0,
      state: 'idle',
      stateTimer: 99,
      attackFired: false,
      cooldownTimer: 99,
      patrolDir: 1,
      statuses: this._createStatusBag(),
      staggerTimer: 0,
      hurtFlash: 0,
      hitFlash: 0,
      squashX: 1,
      squashY: 1,
      recoilX: 0,
      recoilY: 0,
      lungeTrail: [],
      aimAngle: 0,
      angle: 0,
      breach: 0,
      maxBreach: 120,
      stagger: 0,
      maxStagger: 120,
      superArmor: false,
      shieldLinkUid: null,
      dead: false
    });

    this.interactables = [
      {
        id: 'hub_monument',
        kind: 'monument',
        x: 6 * TILE,
        y: floorRow * TILE,
        label: 'MONUMENT',
        sublabel: 'Read Inscription',
        tablet: {
          id: 'monument_intro',
          title: 'The Broken Oath',
          lines: [
            'Here stood an oathbound blade when the Iron Edict fell.',
            'No voice remains — only forged steel, a tattered crimson ribbon, and the ascent through the Citadel.'
          ]
        },
        used: false
      },
      {
        id: 'hub_sparring_pillar',
        kind: 'sparring_pillar',
        x: pillarX,
        y: floorRow * TILE,
        label: 'SPARRING PILLAR',
        sublabel: 'Test Stances',
        used: true // non-interactable marker so renderer draws pillar base without blocking prompts
      },
      {
        id: 'hub_reforge',
        kind: 'forge',
        x: 24 * TILE,
        y: floorRow * TILE,
        label: 'SWORD FORGE',
        sublabel: 'Customize Blade',
        used: false
      },
      {
        id: 'hub_grand_forge',
        kind: 'grand_forge',
        x: 32 * TILE,
        y: floorRow * TILE,
        label: 'GRAND FORGE',
        sublabel: 'Ember Upgrades',
        used: false
      },
      {
        id: 'hub_seal_pedestal',
        kind: 'seal_select',
        x: 40 * TILE,
        y: floorRow * TILE,
        label: 'SEAL ' + this.sealTier + 'S',
        sublabel: 'Unlocked: ' + (this.metaSave.maxSealUnlocked || 0) + 'S',
        used: false
      },
      {
        id: 'hub_starter_rack_1',
        kind: 'relic_pickup',
        x: 47 * TILE,
        y: floorRow * TILE,
        label: starterStanceOffer.item.name,
        sublabel: 'STANCE',
        cost: 0,
        offer: starterStanceOffer,
        used: false
      },
      {
        id: 'hub_starter_rack_2',
        kind: 'relic_pickup',
        x: 51 * TILE,
        y: floorRow * TILE,
        label: starterRelicOffer.item.name,
        sublabel: starterRelicOffer.slot.toUpperCase(),
        cost: 0,
        offer: starterRelicOffer,
        used: false
      },
      {
        id: 'hub_citadel_gate',
        kind: 'biome_exit',
        x: 62 * TILE,
        y: floorRow * TILE,
        label: 'CITADEL GATE',
        sublabel: 'Begin Ascent',
        targetType: 'start_run',
        used: false
      }
    ];

    this._rebuildWorldFeatures(world);
    this.world = world;
    this._placePlayerAtSpawn(world);
    return this.getState();
  };

  // --------------------------------------------------------------------------
  // Physical Walk-Through Passage Chamber (90x18 — 4 Physical Zones, ZERO Modal)
  // --------------------------------------------------------------------------
  GameEngine.prototype._generateTransitionRoom = function (fromBiomeId) {
    this._resetEntities();
    this.prevBiomeId = fromBiomeId;
    var prevBiome = this._getBiomeDef(fromBiomeId);
    this.biome = {
      id: 'transition_room',
      name: 'Sanctuary Between Spires',
      tier: prevBiome.tier,
      nextBiomes: prevBiome.nextBiomes || ['great_armory'],
      palette: prevBiome.palette,
      ambientType: 'passage',
      hasWater: false
    };
    this.mode = 'transition';
    this._setAmbient('passage', 0.5);

    var cols = 90;
    var rows = 18;
    var world = this._createEmptyWorld(cols, rows);
    var floorRow = rows - 3; // 15

    this._fillTiles(world, 0, 0, cols, 2, T_SOLID);
    this._fillTiles(world, 0, floorRow, cols, 3, T_SOLID);
    this._fillTiles(world, 0, 0, 2, rows, T_SOLID);
    this._fillTiles(world, cols - 2, 0, 2, rows, T_SOLID);

    // Zone 1: Dual Reward Vault alcoves (upper-stepped or side-by-side gated bays)
    // Bay A (Timed Vault): cols 12..18, door at col 12
    this._fillTiles(world, 12, 2, 1, floorRow - 5, T_SOLID);
    this._fillTiles(world, 18, 2, 1, floorRow - 5, T_SOLID);
    this._fillTiles(world, 12, floorRow - 5, 7, 1, T_SOLID);
    // Bay B (Kill-Streak Vault): cols 21..27, door at col 21
    this._fillTiles(world, 21, 2, 1, floorRow - 5, T_SOLID);
    this._fillTiles(world, 27, 2, 1, floorRow - 5, T_SOLID);
    this._fillTiles(world, 21, floorRow - 5, 7, 1, T_SOLID);

    world.rooms.push({
      id: 'transition_sanctuary',
      index: 0,
      x: 2 * TILE,
      y: 2 * TILE,
      w: (cols - 4) * TILE,
      h: (rows - 5) * TILE,
      floorRow: floorRow,
      kind: 'transition',
      visited: true
    });

    for (var tx = 7; tx < cols - 4; tx += 9) {
      world.torches.push({ x: tx * TILE, y: (floorRow - 3) * TILE, color: '#f0b85b', radius: 145 });
    }

    world.spawnX = 5 * TILE;
    world.spawnY = (floorRow - 2) * TILE;

    var tier = Math.max(1, prevBiome.tier || 1);
    var data = getData();
    var thresholds = (data.PASSAGE_THRESHOLDS && data.PASSAGE_THRESHOLDS[tier]) || {
      kills: 15 + (tier - 1) * 5,
      timeSec: 150 + (tier - 1) * 180
    };
    var rng = createRng((this.biomeSeed ^ 0x51a7) >>> 0);

    var timedUnlocked = this.runStats.elapsed <= thresholds.timeSec;
    var p = this.player;
    var streakUnlocked = !!(p && (
      (p.biomeBestStreak || 0) >= thresholds.kills ||
      (p.killStreak || 0) >= thresholds.kills ||
      ((p.biomeKills || 0) >= thresholds.kills && !p.biomeHitTaken)
    ));

    var mins = Math.floor(thresholds.timeSec / 60);
    var secs = thresholds.timeSec % 60;
    var timeLabel = (mins < 10 ? '0' : '') + mins + ':' + (secs < 10 ? '0' : '') + secs;

    // Physical Reward Doors (Zone 1)
    this.interactables.push({
      id: 'reward_door_timed',
      kind: 'reward_door',
      rewardType: 'timed',
      x: 12 * TILE + 16,
      y: floorRow * TILE,
      unlocked: timedUnlocked,
      opened: false,
      reqText: timeLabel,
      label: timedUnlocked ? 'TIMED VAULT' : 'LOCKED ' + timeLabel,
      sublabel: timeLabel,
      used: false
    });

    if (timedUnlocked) {
      var timedOffer = this._rollRandomRelicOffer(rng, tier + 2);
      timedOffer.cost = 0;
      this.interactables.push({
        id: 'timed_vault_relic',
        kind: 'relic_pickup',
        x: 15 * TILE,
        y: floorRow * TILE,
        label: timedOffer.item.name,
        sublabel: 'TIMED REWARD',
        cost: 0,
        offer: timedOffer,
        used: false
      });
      this.pickups.push({ uid: this.nextEntityId++, kind: 'shard', value: 20, x: 16.5 * TILE, y: (floorRow - 1) * TILE, vx: 0, vy: 0, life: 9999 });
      this.pickups.push({ uid: this.nextEntityId++, kind: 'gold', value: 120, x: 14 * TILE, y: (floorRow - 1) * TILE, vx: 0, vy: 0, life: 9999 });
    }

    this.interactables.push({
      id: 'reward_door_streak',
      kind: 'reward_door',
      rewardType: 'streak',
      x: 21 * TILE + 16,
      y: floorRow * TILE,
      unlocked: streakUnlocked,
      opened: false,
      reqText: thresholds.kills + ' KILLS',
      label: streakUnlocked ? 'STREAK VAULT' : 'LOCKED ' + thresholds.kills,
      sublabel: thresholds.kills + ' KILLS',
      used: false
    });

    if (streakUnlocked) {
      var streakOffer = this._rollRandomRelicOffer(rng, tier + 2);
      streakOffer.cost = 0;
      this.interactables.push({
        id: 'streak_vault_relic',
        kind: 'relic_pickup',
        x: 24 * TILE,
        y: floorRow * TILE,
        label: streakOffer.item.name,
        sublabel: 'STREAK REWARD',
        cost: 0,
        offer: streakOffer,
        used: false
      });
      this.interactables.push({
        id: 'streak_vault_virtue',
        kind: 'virtue_pick',
        x: 26 * TILE,
        y: floorRow * TILE,
        label: 'VIRTUE',
        sublabel: 'STREAK REWARD',
        used: false
      });
    }

    // Zone 2: Physical Healing Fountain (honors Seal Tier — ZERO auto-heal on spawn!)
    var sealCfg = this._getSealConfig(this.sealTier);
    var fountainCharges = 0;
    var fountainFull = false;
    if (sealCfg.flaskRefill === 'full') {
      fountainFull = true;
      fountainCharges = 4;
    } else if (sealCfg.flaskRefill === 'two') {
      fountainCharges = 2;
    } else if (sealCfg.flaskRefill === 'one') {
      fountainCharges = 1;
    } else if (sealCfg.flaskRefill === 'boss_only') {
      fountainCharges = this.fromBoss ? 1 : 0;
    }
    var fountainDry = !fountainFull && fountainCharges <= 0;

    this.interactables.push({
      id: 'trans_healing_fountain',
      kind: 'healing_fountain',
      x: 35 * TILE,
      y: floorRow * TILE,
      charges: fountainCharges,
      fullRefill: fountainFull,
      dry: fountainDry,
      label: fountainDry ? 'DRY BASIN' : 'FOUNTAIN',
      sublabel: fountainDry ? (this.sealTier + 'S') : (fountainFull ? 'FULL' : '+' + fountainCharges + ' FLASK'),
      used: false
    });

    // Zone 3: Forge & Oath Hall (Grand Forge auto-streams carried shards!)
    this.interactables.push({
      id: 'trans_grand_forge',
      kind: 'grand_forge',
      x: 46 * TILE,
      y: floorRow * TILE,
      pulseTimer: 0,
      label: 'GRAND FORGE',
      sublabel: 'Shards: ' + (p ? p.emberShards : 0),
      used: false
    });
    this.interactables.push({
      id: 'trans_oath_stone',
      kind: 'oath_stone',
      x: 54 * TILE,
      y: floorRow * TILE,
      label: 'OATH STONE',
      sublabel: (p ? p.oathPerks.length : 0) + '/3',
      used: false
    });
    this.interactables.push({
      id: 'trans_reforge_anvil',
      kind: 'reforge_anvil',
      x: 62 * TILE,
      y: floorRow * TILE,
      flaskBought: false,
      label: 'ANVIL',
      sublabel: this.sealTier >= 4 ? 'Reforge / Flask' : 'Reforge',
      used: false
    });

    // Zone 4: Separate Physical Biome Exit Doors (1 per nextBiome — ZERO route-picker modal!)
    var nextList = Array.isArray(prevBiome.nextBiomes) && prevBiome.nextBiomes.length
      ? prevBiome.nextBiomes
      : ['great_armory'];
    for (var ni = 0; ni < nextList.length; ni++) {
      var nextDef = this._getBiomeDef(nextList[ni]);
      var doorCol = nextList.length === 1 ? 77 : (73 + ni * 9);
      var isLocked = (nextDef.sealRequired || 0) > this.sealTier;
      this.interactables.push({
        id: 'biome_door_' + nextDef.id,
        kind: 'biome_door',
        x: doorCol * TILE,
        y: floorRow * TILE,
        targetBiome: nextDef.id,
        biomePalette: nextDef.palette,
        locked: isLocked,
        sealRequired: nextDef.sealRequired || 0,
        label: nextDef.name,
        sublabel: isLocked ? (nextDef.sealRequired + 'S SEAL') : ('TIER ' + (nextDef.tier || 1) + (nextDef.hasWater ? ' · WATER' : '')),
        used: false
      });
    }

    this._rebuildWorldFeatures(world);
    this.world = world;
    this._placePlayerAtSpawn(world);
    this._emit('save_request', { reason: 'transition_room' });
    return this.getState();
  };

  // --------------------------------------------------------------------------
  // Bespoke 5-Boss Arena Generator + 0.8s Boss Entrance Beat
  // --------------------------------------------------------------------------
  GameEngine.prototype._generateBossArena = function (bossId, fromBiomeId) {
    this._resetEntities();
    this.prevBiomeId = fromBiomeId;
    var parentBiome = this._getBiomeDef(fromBiomeId);
    var data = getData();
    var bDef = byId(data.BOSSES, bossId) || FALLBACK_BOSSES[bossId] || FALLBACK_BOSSES.tolling_belfry;

    this.biome = {
      id: 'boss_' + bDef.id,
      name: bDef.name,
      tier: parentBiome.tier,
      nextBiomes: parentBiome.nextBiomes || [],
      palette: parentBiome.palette,
      ambientType: parentBiome.ambientType || 'belfry',
      hasWater: bDef.id === 'crucible_maw',
      isBossArena: true
    };
    this.mode = 'boss';
    this.fromBoss = true;
    this.runStats.flawlessBoss = true;
    this.bossIntroTimer = 0.25;
    this._setAmbient(parentBiome.ambientType || 'belfry', 0.95);

    var cols = bDef.id === 'astral_bell_heart' ? 48 : (bDef.id === 'tolling_belfry' ? 44 : 46);
    var rows = (bDef.id === 'astrolabe_sovereign' || bDef.id === 'astral_bell_heart') ? 22 : 20;
    var world = this._createEmptyWorld(cols, rows);
    var floorRow = rows - 3;

    this._fillTiles(world, 0, 0, cols, 2, T_SOLID);
    this._fillTiles(world, 0, floorRow, cols, 3, T_SOLID);
    this._fillTiles(world, 0, 0, 2, rows, T_SOLID);
    this._fillTiles(world, cols - 2, 0, 2, rows, T_SOLID);

    // Bespoke Arena Geometry per Boss
    if (bDef.id === 'tolling_belfry') {
      // Cathedral Belfry: high central beam + twin side balconies
      this._fillTiles(world, 7, floorRow - 4, 8, 1, T_PLATFORM);
      this._fillTiles(world, cols - 15, floorRow - 4, 8, 1, T_PLATFORM);
      this._fillTiles(world, Math.floor(cols * 0.5) - 4, floorRow - 7, 8, 1, T_PLATFORM);
    } else if (bDef.id === 'crucible_maw') {
      // Foundry Rail Pit: twin quench troughs + elevated foundry catwalks
      this._fillTiles(world, 6, floorRow - 4, 10, 1, T_PLATFORM);
      this._fillTiles(world, cols - 16, floorRow - 4, 10, 1, T_PLATFORM);
      this._fillTiles(world, 12, floorRow, 5, 1, T_WATER);
      this._fillTiles(world, cols - 17, floorRow, 5, 1, T_WATER);
    } else if (bDef.id === 'astrolabe_sovereign') {
      // Orbital Spire: symmetric 5-platform orbital array
      this._fillTiles(world, 6, floorRow - 3, 7, 1, T_PLATFORM);
      this._fillTiles(world, cols - 13, floorRow - 3, 7, 1, T_PLATFORM);
      this._fillTiles(world, 12, floorRow - 6, 6, 1, T_PLATFORM);
      this._fillTiles(world, cols - 18, floorRow - 6, 6, 1, T_PLATFORM);
      this._fillTiles(world, Math.floor(cols * 0.5) - 3, floorRow - 9, 6, 1, T_PLATFORM);
    } else if (bDef.id === 'edict_champion') {
      // Mirror Duelist Sanctum: clean duelist floor + 2 low flank ledges
      this._fillTiles(world, 7, floorRow - 4, 7, 1, T_PLATFORM);
      this._fillTiles(world, cols - 14, floorRow - 4, 7, 1, T_PLATFORM);
    } else {
      // Astral Bell-Heart (5S True Sanctum): terraced celestial chamber
      this._fillTiles(world, 6, floorRow - 4, 7, 1, T_PLATFORM);
      this._fillTiles(world, cols - 13, floorRow - 4, 7, 1, T_PLATFORM);
      this._fillTiles(world, Math.floor(cols * 0.5) - 5, floorRow - 7, 10, 1, T_PLATFORM);
    }

    world.rooms.push({
      id: 'boss_arena_' + bDef.id,
      index: 0,
      x: 2 * TILE,
      y: 2 * TILE,
      w: (cols - 4) * TILE,
      h: (rows - 5) * TILE,
      floorRow: floorRow,
      kind: 'boss',
      visited: true
    });

    for (var tx = 6; tx < cols - 4; tx += 8) {
      world.torches.push({ x: tx * TILE, y: (floorRow - 3) * TILE, color: bDef.color || '#d6a44b', radius: 165 });
    }

    world.spawnX = 6 * TILE;
    world.spawnY = (floorRow - 2) * TILE;

    var sealCfg = this._getSealConfig(this.sealTier);
    var maxHp = Math.round((bDef.hp || 1200) * (sealCfg.hpMult || 1.0));
    var isGroundedBoss = (bDef.id === 'crucible_maw' || bDef.id === 'edict_champion');
    var bSize = bDef.size || 92;
    var homeY = isGroundedBoss ? (floorRow * TILE - bSize) : Math.round((floorRow - 3.6) * TILE);

    this.boss = {
      uid: this.nextEntityId++,
      id: bDef.id,
      name: bDef.name,
      subtitle: bDef.subtitle || '',
      x: (cols - 16) * TILE,
      y: homeY,
      w: bSize,
      h: bSize,
      vx: 0,
      vy: 0,
      facing: -1,
      hp: maxHp,
      maxHp: maxHp,
      damage: Math.round((bDef.damage || 26) * (sealCfg.dmgMult || 1.0)),
      phase: 1,
      maxPhases: bDef.phases || 2,
      patterns: Array.isArray(bDef.patterns) && bDef.patterns.length ? bDef.patterns : ['pendulum_sweep', 'bell_slam_wave', 'sonic_rings', 'clapper_rain'],
      patternIndex: 0,
      state: 'idle', // 'idle' | 'telegraph' | 'attack' | 'recover'
      stateTimer: 0.25,
      activePattern: null,
      telegraphTimer: 0,
      telegraphMax: 0.50,
      telegraphProgress: 0,
      parryGlint: false,
      attackProgress: 0,
      attackDur: 0.72,
      attackStep: 0,
      attackFired: false,
      parryStance: false,
      shards: bDef.shards || 35,
      gold: bDef.gold || 200,
      color: bDef.color || '#d6a44b',
      statuses: this._createStatusBag(),
      staggerTimer: 0,
      hurtFlash: 0,
      hitFlash: 0,
      squashX: 1,
      squashY: 1,
      recoilX: 0,
      recoilY: 0,
      lungeTrail: [],
      aimAngle: Math.PI,
      angle: 0,
      breach: 0,
      maxBreach: 460,
      stagger: 0,
      maxStagger: 460,
      breachDecayDelay: 0,
      superArmor: false,
      dead: false,
      homeY: homeY,
      grounded: isGroundedBoss
    };

    this._rebuildWorldFeatures(world);
    this.world = world;
    this._placePlayerAtSpawn(world);
    this._sfx('boss_bell');
    this.screenShake = Math.max(this.screenShake, 8);
    return this.getState();
  };

  // --------------------------------------------------------------------------
  // Enemy & Loot Factories (Normalized aiType + Breach/Poise + Animation Rig)
  // --------------------------------------------------------------------------
  GameEngine.prototype._createStatusBag = function () {
    return {
      fracture: 0,
      fractureTimer: 0,
      cinder: 0,
      cinderTick: 0,
      pitch: 0,
      quench: 0,
      voltaic: 0,
      corrode: 0
    };
  };

  GameEngine.prototype._createEnemy = function (enemyId, x, y, tier, rng) {
    var data = getData();
    var def = byId(data.ENEMIES, enemyId) || FALLBACK_ENEMIES[enemyId] || FALLBACK_ENEMIES.errant_halberd;
    var aiType = normalizeAiType(def.aiType);
    var sealCfg = this._getSealConfig(this.sealTier);
    var isElite = (tier >= 1 && rng() < 0.16);
    var tierScale = 1 + (tier - 1) * 0.36;
    var hp = Math.round((def.hp || 75) * tierScale * (sealCfg.hpMult || 1.0) * (isElite ? 1.85 : 1.05));
    var dmg = Math.round((def.damage || 14) * 1.48 * (1 + (tier - 1) * 0.24) * (sealCfg.dmgMult || 1.0) * (isElite ? 1.28 : 1.0));
    var sz = (def.size || 34) + (isElite ? 6 : 0);

    var baseBreach = (aiType === 'fast_flurry' || aiType === 'ranged_turret') ? 28
      : (aiType === 'shielded' || aiType === 'wheel_roller' || aiType === 'support_obelisk') ? 70
      : 45;
    var maxBreach = Math.round(baseBreach * (isElite ? 1.65 : 1.0));
    var telDur = Math.max(0.30, (def.telegraph || 0.44) * (isElite ? 0.84 : 0.94));

    return {
      uid: this.nextEntityId++,
      id: def.id,
      name: (isElite ? 'Elite ' : '') + def.name,
      isElite: isElite,
      aiType: aiType,
      x: x,
      y: y,
      homeY: y,
      w: sz,
      h: sz + 6,
      vx: 0,
      vy: 0,
      facing: rng() < 0.5 ? -1 : 1,
      onGround: false,
      inWater: false,
      hp: hp,
      maxHp: hp,
      damage: dmg,
      speed: Math.round((def.speed || 120) * (isElite ? 1.24 : 1.14)),
      range: def.range || 76,
      telegraphDur: telDur,
      telegraphMax: telDur,
      telegraphProgress: 0,
      parryGlint: false,
      attackProgress: 0,
      attackDur: 0.28,
      attackStep: 0,
      attackCooldown: Math.max(0.55, (def.cooldown || 1.35) * (isElite ? 0.68 : 0.78)),
      xpShards: Math.round((def.xpShards || 3) * (isElite ? 2.6 : 1)),
      gold: Math.round((def.gold || 18) * (isElite ? 2.5 : 1)),
      color: isElite ? '#ff4058' : (def.color || '#9aa4b8'),
      shieldFront: aiType === 'shielded' || def.id === 'shield_warden',
      shieldedByObelisk: 0,
      shieldLinkUid: null,
      state: 'patrol', // 'patrol' | 'chase' | 'telegraph' | 'attack' | 'recover' | 'stagger'
      stateTimer: 0.6 + rng() * 1.0,
      attackFired: false,
      cooldownTimer: 0.4 + rng() * 0.5,
      patrolDir: rng() < 0.5 ? -1 : 1,
      statuses: this._createStatusBag(),
      staggerTimer: 0,
      hurtFlash: 0,
      hitFlash: 0,
      squashX: 1,
      squashY: 1,
      recoilX: 0,
      recoilY: 0,
      lungeTrail: [],
      aimAngle: 0,
      angle: 0,
      breach: 0,
      maxBreach: maxBreach,
      stagger: 0,
      maxStagger: maxBreach,
      breachDecayDelay: 0,
      superArmor: false,
      dead: false
    };
  };

  GameEngine.prototype._rollRandomRelicOffer = function (rng, tier, forcedSlot) {
    var data = getData();
    var roll = rng();
    var slot = forcedSlot || (roll < 0.36 ? 'primary' : (roll < 0.68 ? 'secondary' : 'skill'));
    var pool = [];
    if (slot === 'primary') {
      pool = asList(data.STANCES).filter(function (s) {
        return !s.unlockCost || this.metaSave.unlockedStances.indexOf(s.id) !== -1;
      }, this);
      if (!pool.length) pool = [FALLBACK_STANCE];
    } else if (slot === 'secondary') {
      pool = asList(data.SECONDARY_RELICS).filter(function (s) {
        return !s.unlockCost || this.metaSave.unlockedSecondaries.indexOf(s.id) !== -1;
      }, this);
      if (!pool.length) pool = [FALLBACK_SECONDARY];
    } else {
      pool = asList(data.SKILLS).filter(function (s) {
        return !s.unlockCost || this.metaSave.unlockedSkills.indexOf(s.id) !== -1;
      }, this);
      if (!pool.length) pool = FALLBACK_SKILLS;
    }
    var def = pool[Math.floor(rng() * pool.length)];
    var item = this._makeGearInstance(slot, def, tier, rng);
    return {
      slot: slot,
      item: item,
      cost: 65 + tier * 35
    };
  };

  GameEngine.prototype._pickBiomeLore = function (biomeId, rng) {
    var data = getData();
    var all = asList(data.LORE_TABLETS);
    if (!all.length) {
      return {
        id: 'lore_' + biomeId,
        title: 'Etched Stone',
        lines: ['The banners tore before the wall broke. Only steel remembers the vow.']
      };
    }
    var discovered = this.metaSave.discoveredLore || [];
    var unseen = all.filter(function (t) {
      var tb = t.biomeId || t.biome;
      var matchBiome = !tb || tb === biomeId;
      return matchBiome && discovered.indexOf(t.id) === -1;
    });
    if (unseen.length) return unseen[Math.floor(rng() * unseen.length)];
    var matching = all.filter(function (t) {
      var tb = t.biomeId || t.biome;
      return !tb || tb === biomeId;
    });
    if (matching.length) return matching[Math.floor(rng() * matching.length)];
    return all[Math.floor(rng() * all.length)];
  };

  // --------------------------------------------------------------------------
  // Fixed-Timestep Simulation Entry Point
  // --------------------------------------------------------------------------
  GameEngine.prototype.step = function (dt, input) {
    var clampedDt = clamp(dt || 0, 0, 0.05);
    var inp = input || {};

    // Always decay visual feedback gently
    if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - clampedDt * 28);
    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - clampedDt * 5.5);

    // Smooth Fade-Wipe / Iris Transition Controller
    if (this.transition && this.transition.active) {
      var tr = this.transition;
      tr.t += clampedDt / Math.max(0.05, tr.dur || 0.24);
      if (tr.phase === 'out') {
        tr.alpha = clamp(tr.t, 0, 1);
        if (tr.t >= 1) {
          var cb = tr.onMidpoint;
          tr.onMidpoint = null;
          tr.phase = 'in';
          tr.t = 0;
          tr.alpha = 1;
          if (typeof cb === 'function') cb();
        }
        this._capturePrevInput(inp);
        return;
      } else if (tr.phase === 'in') {
        tr.alpha = clamp(1 - tr.t, 0, 1);
        if (tr.t >= 1) {
          tr.active = false;
          tr.phase = 'none';
          tr.alpha = 0;
          tr.t = 0;
        }
      }
    }

    if (this.paused || !this.player || !this.world) {
      this._capturePrevInput(inp);
      return;
    }

    if (this.modalOpen) {
      if (this.player.state === 'SHATTERED') {
        this.time += clampedDt;
        this._updatePlayer(clampedDt * 0.52, {});
        if (this.camera) {
          this.camera.zoom = lerp(this.camera.zoom || 1.0, 1.58, Math.min(1, clampedDt * 2.4));
        }
        this._updateCamera(clampedDt);
      }
      this._capturePrevInput(inp);
      return;
    }

    this.time += clampedDt;
    if (this.mode === 'combat' || this.mode === 'boss') {
      this.runStats.elapsed += clampedDt;
    }

    // 0.8s Boss Entrance Beat
    if (this.bossIntroTimer > 0) {
      this.bossIntroTimer = Math.max(0, this.bossIntroTimer - clampedDt);
    }

    // Decay Impact Frame & Camera Micro-Zoom Punch
    if (this.impactFrameTimer > 0) {
      this.impactFrameTimer = Math.max(0, this.impactFrameTimer - clampedDt);
    }
    if (this.deathSeqTimer > 0) {
      this.deathSeqTimer = Math.max(0, this.deathSeqTimer - clampedDt);
      if (this.camera) {
        this.camera.zoom = lerp(this.camera.zoom || 1.0, 1.58, Math.min(1, clampedDt * 2.4));
      }
      if (this.deathSeqTimer <= 0 && this.pendingRunEnd) {
        var payload = this.pendingRunEnd;
        this.pendingRunEnd = null;
        this.modalOpen = true;
        this._emit('run_end', payload);
      }
    }
    if (this.camera && this.camera.zoom !== 1.0 && !(this.deathSeqTimer > 0) && !(this.awakeningTimer > 0) && this.player.state !== 'SHATTERED') {
      this.camera.zoom = lerp(this.camera.zoom || 1.0, 1.0, Math.min(1, clampedDt * 14));
      if (Math.abs(this.camera.zoom - 1.0) < 0.002) this.camera.zoom = 1.0;
    }

    // Sword Awakening Intro Sequence ("Coming to Life" from cracked stone)
    if (this.awakeningTimer > 0 && this.player && this.player.state === 'AWAKENING') {
      var pAw = this.player;
      this.awakeningTimer = Math.max(0, this.awakeningTimer - clampedDt);
      var elAw = (this.awakeningMax || 2.55) - this.awakeningTimer;
      pAw.awakeningProgress = clamp(elAw / (this.awakeningMax || 2.55), 0, 1);
      pAw.vx = 0;
      pAw.vy = 0;

      // Allow instant skip after 0.55s on any action input
      var skipAw = elAw > 0.55 && inp && (inp.jumpPressed || inp.primaryPressed || inp.dashPressed);
      if (skipAw) {
        this.awakeningTimer = 0;
        elAw = this.awakeningMax || 2.55;
      }

      if (elAw < 0.85) {
        // Beat 1: Dormant in stone -> first ember tremor at 0.42s
        pAw.awakeningLift = -14;
        pAw.bladeAngle = Math.PI + 0.14;
        if (elAw >= 0.42) {
          if (this.awakeningStage < 1) {
            this.awakeningStage = 1;
            this._sfx('parry', { pitch: 0.48 });
            this._spawnSparks(pAw.x + pAw.w * 0.5, pAw.y + pAw.h * 0.35, 8, '#ffd86b', 0, -65);
          }
          pAw.recoilX = Math.sin(elAw * 72) * 1.9;
          if (Math.random() < 0.35) {
            this._spawnSparks(pAw.x + pAw.w * 0.5 + (Math.random() * 10 - 5), pAw.y + pAw.h - 2, 1, '#9aa6bd', 0, -55);
          }
        } else {
          pAw.recoilX = 0;
        }
        if (this.camera) this.camera.zoom = 1.62;
      } else if (elAw < 1.55) {
        // Beat 2: Crimson-gold ignition & wrenching upward out of cracked stone
        var f2 = (elAw - 0.85) / 0.70;
        if (this.awakeningStage < 2) {
          this.awakeningStage = 2;
          this._sfx('plunge');
          this.screenShake = Math.max(this.screenShake, 8);
          this._spawnDebris(pAw.x + pAw.w * 0.5, pAw.y + pAw.h - 2, 7, 'stone_chunk', '#5a6275', '#9aa6bd', 0, -165);
          this._spawnSparks(pAw.x + pAw.w * 0.5, pAw.y + pAw.h * 0.5, 16, '#ff6a4d', 0, -120);
          this.slashArcs.push({
            x: pAw.x + pAw.w * 0.5,
            y: pAw.y + pAw.h - 4,
            radius: 44,
            startAngle: Math.PI,
            endAngle: Math.PI * 2,
            facing: 1,
            style: 'ring',
            color: '#ffd86b',
            life: 0.28,
            maxLife: 0.28
          });
        }
        pAw.recoilX = Math.sin(elAw * 88) * (2.6 * (1 - f2 * 0.6));
        pAw.awakeningLift = lerp(-14, 4, f2 * f2);
        pAw.bladeAngle = lerp(Math.PI + 0.14, Math.PI, f2);
        if (Math.random() < 0.55) {
          this._spawnSparks(pAw.x + pAw.w * 0.5 + (Math.random() * 12 - 6), pAw.y + pAw.h - 2, 1, '#ffd86b', 0, -90);
        }
        if (this.camera) this.camera.zoom = lerp(1.62, 1.42, f2);
      } else {
        // Beat 3: Break free! Levitate, spin upright into combat stance, pull camera back
        var f3 = clamp((elAw - 1.55) / 1.0, 0, 1);
        var ease3 = 1 - Math.pow(1 - f3, 3);
        if (this.awakeningStage < 3) {
          this.awakeningStage = 3;
          this._sfx('virtue');
          this.screenShake = Math.max(this.screenShake, 6);
          this._spawnSparks(pAw.x + pAw.w * 0.5, pAw.y + pAw.h * 0.5, 24, '#8ce8ff', 0, -140);
          this._spawnSparks(pAw.x + pAw.w * 0.5, pAw.y + pAw.h * 0.5, 14, '#ffd86b', 0, -110);
          this.slashArcs.push({
            x: pAw.x + pAw.w * 0.5,
            y: pAw.y + pAw.h * 0.45,
            radius: 72,
            startAngle: 0,
            endAngle: Math.PI * 2,
            facing: 1,
            style: 'ring',
            color: '#8ce8ff',
            life: 0.32,
            maxLife: 0.32
          });
        }
        pAw.recoilX = 0;
        pAw.awakeningLift = lerp(4, 0, ease3);
        // Smooth upright spin (point-down PI -> full 2*PI upright combat hover)
        pAw.bladeAngle = Math.PI + ease3 * Math.PI;
        if (this.camera) this.camera.zoom = lerp(1.42, 1.0, ease3);
      }

      pAw.angle = pAw.bladeAngle;
      this.time += clampedDt;
      this._updateParticlesAndVfx(clampedDt);
      this._updateCamera(clampedDt);

      if (this.awakeningTimer <= 0) {
        pAw.state = 'IDLE_HOVER';
        pAw.bladeAngle = 0;
        pAw.angle = 0;
        pAw.recoilX = 0;
        pAw.awakeningLift = 0;
        pAw.awakeningProgress = 1;
        if (this.camera) this.camera.zoom = 1.0;
      }
      this._capturePrevInput(inp);
      return;
    }

    // Hitstop freeze frames (micro-pause on impact/crit/parry/shatter)
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - clampedDt);
      this._capturePrevInput(inp);
      return;
    }

    // Perfect Phase micro-slowmo
    var timeScale = 1.0;
    if (this.slowMoTimer > 0) {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - clampedDt);
      timeScale = 0.35;
    }

    // Capture edge-triggered inputs once per frame into player buffers
    this._bufferFrameInputs(inp);

    this.accumulator += clampedDt * timeScale;
    var steps = 0;
    while (this.accumulator >= FIXED_DT && steps < 4) {
      this._fixedUpdate(FIXED_DT, inp);
      this.accumulator -= FIXED_DT;
      steps++;
    }

    // Update combat tension audio pulse (pass phase & aggro count for dynamic intensity)
    if (this.sound && typeof this.sound.updateCombatPulse === 'function') {
      var aggroCount = this._countAggroEnemies();
      var bossActive = !!(this.mode === 'boss' && this.boss && !this.boss.dead);
      var inCombat = bossActive || aggroCount > 0;
      var bossPhase = bossActive ? (this.boss.phase || 1) : 1;
      try {
        if (this.sound.updateCombatPulse.length >= 4) {
          this.sound.updateCombatPulse(inCombat, bossActive, bossPhase, aggroCount, clampedDt);
        } else {
          this.sound.updateCombatPulse(inCombat, bossActive, clampedDt);
        }
      } catch (e) { /* safe audio guard */ }
    }

    this._capturePrevInput(inp);
  };

  GameEngine.prototype._capturePrevInput = function (inp) {
    this._prevInput = {
      jump: !!inp.jump,
      dash: !!inp.dash || !!inp.phase_dash,
      primary: !!inp.primary,
      secondary: !!inp.secondary,
      skill1: !!inp.skill1 || !!inp.skill_1,
      skill2: !!inp.skill2 || !!inp.skill_2,
      interact: !!inp.interact,
      flask: !!inp.flask
    };
  };

  GameEngine.prototype._bufferFrameInputs = function (inp) {
    var p = this.player;
    var prev = this._prevInput;
    if (typeof inp.autoHit === 'boolean') this.settings.autoHit = inp.autoHit;
    if (typeof inp.enemyDamageScale === 'number' && inp.enemyDamageScale > 0) {
      this.settings.enemyDamageScale = clamp(inp.enemyDamageScale, 0.25, 2.0);
    }
    var jumpPressed = !!inp.jumpPressed || (!!inp.jump && !prev.jump);
    var dashPressed = !!inp.dashPressed || ((!!inp.dash || !!inp.phase_dash) && !prev.dash);
    var primaryPressed = !!inp.primaryPressed || (!!inp.primary && !prev.primary);
    var secondaryPressed = !!inp.secondaryPressed || (!!inp.secondary && !prev.secondary);
    var skill1Pressed = !!inp.skill1Pressed || ((!!inp.skill1 || !!inp.skill_1) && !prev.skill1);
    var skill2Pressed = !!inp.skill2Pressed || ((!!inp.skill2 || !!inp.skill_2) && !prev.skill2);
    var interactPressed = !!inp.interactPressed || (!!inp.interact && !prev.interact);
    var flaskPressed = !!inp.flaskPressed || (!!inp.flask && !prev.flask);

    if (jumpPressed) p.jumpBuffer = 0.12;
    if (dashPressed) p.dashBuffer = 0.12;
    if (primaryPressed) p.primaryBuffer = 0.12;
    if (secondaryPressed) p.secondaryBuffer = 0.12;
    if (skill1Pressed) this._activateSkill(0);
    if (skill2Pressed) this._activateSkill(1);
    if (flaskPressed) this._useFlask();
    if (interactPressed) this._tryInteract();
  };

  GameEngine.prototype._anyEnemyAggro = function () {
    return this._countAggroEnemies() > 0;
  };

  GameEngine.prototype._countAggroEnemies = function () {
    var count = 0;
    for (var i = 0; i < this.enemies.length; i++) {
      var e = this.enemies[i];
      if (!e.dead && !e.isDummy && (e.state === 'chase' || e.state === 'telegraph' || e.state === 'attack')) count++;
    }
    return count;
  };

  // --------------------------------------------------------------------------
  // Fixed-Timestep Update (60Hz)
  // --------------------------------------------------------------------------
  GameEngine.prototype._fixedUpdate = function (dt, inp) {
    this._updatePlayer(dt, inp);
    this._updateRibbon(dt);
    this._updateEnemies(dt);
    if (this.boss && !this.boss.dead) this._updateBoss(dt);
    this._updateProjectiles(dt);
    this._updateDeployables(dt);
    this._updatePickups(dt);
    this._updateDebris(dt);
    this._updateShardStreams(dt);
    this._updateParticlesAndVfx(dt);
    this._updateInteractPrompt();
    this._updateRoomDiscovery();
    this._updateCamera(dt);
  };

  // --------------------------------------------------------------------------
  // Kinetic Sword Controller (Dead Cells Animation Curves & Physics)
  // --------------------------------------------------------------------------
  GameEngine.prototype._updatePlayer = function (dt, inp) {
    var p = this.player;
    p.hoverPhase += dt * 4.2;

    // Remember previous frame state for landing & water splash impulses
    p.wasOnGround = p.onGround;
    p.wasInWater = p.inWater;
    p.prevVy = p.vy;

    // Spring-relax squash/stretch & recoil
    p.squashX = lerp(p.squashX || 1, 1.0, Math.min(1, dt * 16));
    p.squashY = lerp(p.squashY || 1, 1.0, Math.min(1, dt * 16));
    p.recoilX = lerp(p.recoilX || 0, 0, Math.min(1, dt * 18));
    p.recoilY = lerp(p.recoilY || 0, 0, Math.min(1, dt * 18));
    if (!p.attackSlot) {
      p.lungeOffsetX = lerp(p.lungeOffsetX || 0, 0, Math.min(1, dt * 18));
      p.lungeOffsetY = lerp(p.lungeOffsetY || 0, 0, Math.min(1, dt * 18));
      p.swingPhase = 'none';
      p.swingProgress = 0;
    }

    // Timers
    if (p.coyoteTimer > 0) p.coyoteTimer -= dt;
    if (p.wallCoyoteTimer > 0) p.wallCoyoteTimer -= dt;
    if (p.jumpBuffer > 0) p.jumpBuffer -= dt;
    if (p.dashBuffer > 0) p.dashBuffer -= dt;
    if (p.primaryBuffer > 0) p.primaryBuffer -= dt;
    if (p.secondaryBuffer > 0) p.secondaryBuffer -= dt;
    if (p.dashCooldown > 0) p.dashCooldown -= dt;
    if (p.invulnTimer > 0) p.invulnTimer -= dt;
    if (p.perfectPhaseWindow > 0) p.perfectPhaseWindow -= dt;
    if (p.perfectPhaseRing > 0) p.perfectPhaseRing = Math.max(0, p.perfectPhaseRing - dt);
    if (p.dropThroughTimer > 0) p.dropThroughTimer -= dt;
    if (p.wallJumpLock > 0) p.wallJumpLock -= dt;
    if (p.afterWallTimer > 0) p.afterWallTimer -= dt;
    if (p.spinTimer > 0) p.spinTimer -= dt;
    if (p.comboResetTimer > 0) {
      p.comboResetTimer -= dt;
      if (p.comboResetTimer <= 0) p.comboIndex = 0;
    }
    if (p.consecutiveTimer > 0) {
      p.consecutiveTimer -= dt;
      if (p.consecutiveTimer <= 0) p.consecutiveHits = 0;
    }
    if (p.parryTimer > 0) p.parryTimer = Math.max(0, p.parryTimer - dt);
    if (p.blockTimer > 0) p.blockTimer = Math.max(0, p.blockTimer - dt);
    if (p.riposteTimer > 0) p.riposteTimer -= dt;
    if (p.vengeanceTimer > 0) p.vengeanceTimer -= dt;
    if (p.wardTimer > 0) p.wardTimer -= dt;
    if (p.hurtFlash > 0) p.hurtFlash = Math.max(0, p.hurtFlash - dt);
    if (p.healFlash > 0) p.healFlash = Math.max(0, p.healFlash - dt);
    if (p.staggerTimer > 0) p.staggerTimer -= dt;
    if (p.secondaryCooldown > 0) p.secondaryCooldown -= dt;

    // Sync renderer-expected aliases every tick!
    p.hitFlash = p.hurtFlash;
    p.perfectPhaseTimer = p.perfectPhaseRing;
    p.blocking = (p.blockTimer > 0 || p.parryTimer > 0);

    // Dead Cells Rally health decay
    if (p.rallyTimer > 0) {
      p.rallyTimer -= dt;
    } else if (p.rallyHp > p.hp) {
      p.rallyHp = Math.max(p.hp, p.rallyHp - p.maxHp * 0.45 * dt);
    }
    p.rallyHp = Math.max(p.hp, Math.min(p.maxHp, p.rallyHp || p.hp));
    if (p.rapidKillWindow > 0) {
      p.rapidKillWindow -= dt;
      if (p.rapidKillWindow <= 0) p.rapidKillCount = 0;
    }
    if (p.speedBoostTimer > 0) {
      p.speedBoostTimer = Math.max(0, p.speedBoostTimer - dt);
    }
    for (var s = 0; s < 2; s++) {
      if (p.skillCooldowns[s] > 0) p.skillCooldowns[s] = Math.max(0, p.skillCooldowns[s] - dt);
    }
    p.noHitTimer += dt;

    // Fade afterimages
    for (var ai = p.afterimages.length - 1; ai >= 0; ai--) {
      p.afterimages[ai].alpha -= dt * 4.5;
      if (p.afterimages[ai].alpha <= 0) p.afterimages.splice(ai, 1);
    }

    // Orbiting recruited relic spring lag
    var targetOrbX = p.x + p.w * 0.5 - p.facing * 26;
    var targetOrbY = p.y + 8 + Math.sin(p.hoverPhase * 1.2) * 4;
    if (p.relicOrbit.activeTimer > 0) {
      p.relicOrbit.activeTimer -= dt;
      p.relicOrbit.x = lerp(p.relicOrbit.x, p.relicOrbit.strikeX, Math.min(1, dt * 28));
      p.relicOrbit.y = lerp(p.relicOrbit.y, p.relicOrbit.strikeY, Math.min(1, dt * 28));
    } else {
      p.relicOrbit.x = lerp(p.relicOrbit.x, targetOrbX, Math.min(1, dt * 10));
      p.relicOrbit.y = lerp(p.relicOrbit.y, targetOrbY, Math.min(1, dt * 10));
    }

    if (p.state === 'SHATTERED') {
      p.deathElapsed = (p.deathElapsed || 0) + dt;
      p.deathFade = Math.min(1, (p.deathFade || 0) + dt * 3.4);
      var prevVyD = p.vy;
      p.vy = Math.min(820, p.vy + 1420 * dt);
      this._moveAndCollidePlayer(dt, false, false);
      if (p.onGround) {
        if (!p.wasOnGround && prevVyD > 130) {
          // Gentle metallic bounce on landing
          p.vy = -prevVyD * 0.28;
          p.onGround = false;
          this._sfx('land', { intensity: 0.55 });
        } else {
          // Smooth slide friction until he naturally comes to a stop
          p.vx *= Math.pow(0.32, dt);
          if (Math.abs(p.vx) < 4) p.vx = 0;
          var flatTarget = (p.facing >= 0 ? 1 : -1) * (Math.PI * 0.48);
          p.bladeAngle = lerp(p.bladeAngle, flatTarget, Math.min(1, dt * 4.2));
        }
      } else {
        // Low air drag: continues his journey across the black void while tumbling
        p.vx *= Math.pow(0.92, dt);
        p.bladeAngle += (p.deathSpinVel || (p.facing * 3.2)) * dt;
      }
      p.angle = p.bladeAngle;
      return;
    }

    // Non-Teleporting Grapple Chain (hook shoot -> smooth high-speed zip!)
    if (p.grappleState) {
      var gs = p.grappleState;
      gs.timer -= dt;
      if (gs.phase === 'shoot') {
        var uShoot = clamp(1 - gs.timer / Math.max(0.01, gs.maxTimer), 0, 1);
        var tgtX = gs.target && !gs.target.dead ? (gs.target.x + gs.target.w * 0.5) : gs.tx;
        var tgtY = gs.target && !gs.target.dead ? (gs.target.y + gs.target.h * 0.5) : gs.ty;
        gs.hx = lerp(gs.sx, tgtX, easeOutCubic(uShoot));
        gs.hy = lerp(gs.sy, tgtY, easeOutCubic(uShoot));
        if (gs.timer <= 0) {
          this._spawnSparks(gs.hx, gs.hy, 10, '#e8c47a', 0, 0);
          this._sfx('hit_metal', { pitch: 1.55 });
          gs.phase = 'zip';
          gs.maxTimer = 0.14;
          gs.timer = 0.14;
          gs.startPx = p.x;
          gs.startPy = p.y;
          gs.destX = clamp((gs.target ? gs.target.x : tgtX) - p.facing * (p.w + 10), TILE * 2, this.world.width - TILE * 2 - p.w);
          gs.destY = clamp((gs.target ? gs.target.y : tgtY - p.h * 0.5), TILE * 2, this.world.height - TILE * 2 - p.h);
          p.invulnTimer = Math.max(p.invulnTimer, 0.20);
          p.squashX = 1.32;
          p.squashY = 0.74;
        }
        return;
      } else if (gs.phase === 'zip') {
        var uZip = clamp(1 - gs.timer / Math.max(0.01, gs.maxTimer), 0, 1);
        var nextX = lerp(gs.startPx, gs.destX, easeOutCubic(uZip));
        var nextY = lerp(gs.startPy, gs.destY, easeOutCubic(uZip));
        if (!this._isSolidAt(nextX + p.w * 0.5, nextY + p.h * 0.5)) {
          p.x = nextX;
          p.y = nextY;
        }
        p.afterimages.push({ x: p.x, y: p.y, facing: p.facing, alpha: 0.65, angle: p.facing * 1.4 });
        if (gs.timer <= 0) {
          p.vy = -130;
          p.grappleEmpowered = true;
          p.squashX = 1.24;
          p.squashY = 0.80;
          if (gs.target && !gs.target.dead) {
            this._applyHitToTarget(gs.target, {
              baseDamage: gs.damage || 26,
              virtues: gs.virtues || ['temper', 'acuity'],
              gear: gs.gear || null,
              stagger: 0.9,
              knockX: p.facing * 140
            });
          }
          p.grappleState = null;
        }
        return;
      }
    }

    var moveX = clamp((inp.moveX || inp.move_x || 0), -1, 1);
    var downHeld = !!inp.down || (inp.moveY || inp.move_y || 0) > 0.55;

    // Auto-Hit assist mode
    if (this.settings.autoHit && p.dashTimer <= 0 && !p.attackSlot && p.staggerTimer <= 0 && p.state !== 'PLUNGE_SLAM') {
      if (this._hasEnemyInFrontRange(p)) {
        p.primaryBuffer = 0.08;
      }
    }

    // Phase-Dash (can cancel attack startup/recovery; honors swift_temper perk!)
    var canDashCancel = !p.attackSlot || p.attackPhase === 'recovery' || p.attackPhase === 'startup';
    if (p.dashBuffer > 0 && p.dashCooldown <= 0 && p.dashTimer <= 0 && p.staggerTimer <= 0 && canDashCancel) {
      p.dashBuffer = 0;
      p.attackSlot = null;
      p.attackPhase = null;
      p.swingPhase = 'none';
      if (Math.abs(moveX) > 0.15) p.facing = moveX > 0 ? 1 : -1;
      var hasSwift = this._hasPerk('swift_temper');
      p.dashTimer = 0.17;
      p.dashHitIds = {};
      p.dashCooldownMax = hasSwift ? 0.315 : 0.42;
      p.dashCooldown = p.dashCooldownMax;
      p.invulnTimer = 0.22;
      p.perfectPhaseWindow = hasSwift ? 0.16 : 0.11;
      p.vx = p.facing * 760;
      p.vy = 0;
      p.squashX = 1.38;
      p.squashY = 0.72;
      p.state = 'PHASE_DASH';
      this._sfx('dash');
      this._spawnSparks(p.x + p.w * 0.5, p.y + p.h * 0.5, 8, '#a8dcff', -p.facing * 120, 0);

      // Affix: Dash leaves Pitch
      if (this._getAffixBonus(null, 'dash_pitch') > 0) {
        this._spawnPitchZone(p.x + p.w * 0.5, p.y + p.h, 3.5);
      }
    }

    // Decay active debug hitboxes
    if (this.debugHitboxes && this.debugHitboxes.length) {
      for (var dhi = this.debugHitboxes.length - 1; dhi >= 0; dhi--) {
        this.debugHitboxes[dhi].life -= dt;
        if (this.debugHitboxes[dhi].life <= 0) this.debugHitboxes.splice(dhi, 1);
      }
    }

    // Active Phase-Dash update
    if (p.dashTimer > 0) {
      var prevDashX = p.x;
      p.dashTimer -= dt;
      p.vx = p.facing * 760;
      p.vy = 0;
      if (Math.random() < 0.78) {
        p.afterimages.push({ x: p.x, y: p.y, facing: p.facing, alpha: 0.65, angle: p.facing * 1.4 });
      }
      // Smash through closed doors, cracked walls & dungeon crates/barrels during Phase-Dash!
      this._checkDoorSmash(p.x - 6, p.y, p.w + 12, p.h, p.facing);
      this._checkBreakableWalls(p.x + (p.facing > 0 ? p.w - 4 : -14), p.y + 4, 18, p.h - 8, p.facing);
      this._checkBreakableProps(p.x - 8, p.y, p.w + 16, p.h, p.facing);

      // Static Momentum perk: Phase-Dashing shocks passed enemies
      if (this._hasPerk('static_momentum')) {
        this._checkDashShock(p);
      }
      this._moveAndCollidePlayer(dt, false, true);

      // Horizontal Blade-Pierce Damage: dashing straight through foes slices them!
      var dSweepX = Math.min(prevDashX, p.x) - 4;
      var dSweepW = Math.max(p.w, Math.abs(p.x - prevDashX) + p.w) + 8;
      var dSweepY = p.y + p.h - 24;
      var dSweepH = 22;
      if (this.settings && this.settings.showHitboxes && this.debugHitboxes) {
        this.debugHitboxes.push({ x: dSweepX, y: dSweepY, w: dSweepW, h: dSweepH, color: '#5cecff', life: 0.08 });
      }
      if (!p.dashHitIds) p.dashHitIds = {};
      var dashTargets = this._getAllTargets();
      for (var dti = 0; dti < dashTargets.length; dti++) {
        var dtgt = dashTargets[dti];
        if (!dtgt || dtgt.dead || p.dashHitIds[dtgt.uid]) continue;
        if (rectOverlap(dSweepX, dSweepY, dSweepW, dSweepH, dtgt.x, dtgt.y, dtgt.w, dtgt.h)) {
          p.dashHitIds[dtgt.uid] = true;
          var dashDmg = Math.max(8, Math.round((p.primary ? p.primary.baseDamage : 24) * 0.58));
          this._applyHitToTarget(dtgt, {
            baseDamage: dashDmg,
            virtues: ['temper', 'flux'],
            gear: p.primary,
            isHeavy: false,
            isCrit: false,
            stagger: 0.35,
            knockX: p.facing * 120
          });
          this._spawnSparks(dtgt.x + dtgt.w * 0.5, dtgt.y + dtgt.h * 0.45, 9, '#8ce8ff', p.facing * 160, -45);
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.022);
        }
      }

      if (p.dashTimer <= 0) {
        var ceilingAbove = this._isSolidAt(p.x + 3, p.y + 4) || this._isSolidAt(p.x + p.w - 3, p.y + 4);
        if (ceilingAbove && Math.abs(p.vx) > 10) {
          p.dashTimer = 0.04;
        } else {
          p.vx *= 0.42;
          p.dashHitIds = {};
          p.state = p.onGround ? 'MOVE' : 'AIR_FALL';
        }
      }
      return;
    }

    // Active Plunge-Strike update (Momentum-scaled downward blade impale)
    if (p.state === 'PLUNGE_SLAM') {
      p.isPlunging = true;
      p.bladeAngle = Math.PI;
      p.angle = Math.PI;
      p.spinTimer = 0;
      p.spinAngle = 0;
      if (p.plungeWindup > 0) {
        p.plungeWindup -= dt;
        p.vx = 0;
        p.vy = 0;
        p.squashX = 0.78;
        p.squashY = 1.24;
        return;
      }
      var prevPlungeY = p.y;
      p.vx *= 0.85;
      // Build real downward momentum the further you fall (620 -> 1480 px/s)
      p.vy = Math.min(1480, Math.max(620, (p.vy || 620) + 2100 * dt));
      var fallDist = Math.max(0, p.y - (p.plungeStartY != null ? p.plungeStartY : p.y));
      p.squashX = clamp(0.76 - fallDist * 0.00025, 0.62, 0.76);
      p.squashY = clamp(1.30 + fallDist * 0.00055, 1.30, 1.56);
      if (Math.random() < 0.85) {
        var streakCol = fallDist >= 200 ? '#ffd86b' : '#d8f3ff';
        this._spawnSparks(p.x + p.w * 0.5 + (Math.random() * 10 - 5), p.y + 4, fallDist >= 200 ? 2 : 1, streakCol, 0, -240 - Math.min(200, fallDist * 0.4));
      }
      this._moveAndCollidePlayer(dt, true, false);

      // Pierce & impale enemies directly along the falling sword's sweep path!
      var sweepTop = Math.min(prevPlungeY, p.y) - 2;
      var sweepBot = Math.max(prevPlungeY, p.y) + p.h + 6;
      var sweepX = p.x - 6;
      var sweepW = p.w + 12;
      var sweepH = sweepBot - sweepTop;
      if (this.settings && this.settings.showHitboxes && this.debugHitboxes) {
        this.debugHitboxes.push({ x: sweepX, y: sweepTop, w: sweepW, h: sweepH, color: '#ff9c38', life: 0.08 });
      }
      var curFallDist = Math.max(0, p.y - (p.plungeStartY != null ? p.plungeStartY : p.y));
      var targetsDown = this._getAllTargets();
      if (!p.plungeHitIds) p.plungeHitIds = {};
      for (var pi = 0; pi < targetsDown.length; pi++) {
        var pt = targetsDown[pi];
        if (!pt || pt.dead || p.plungeHitIds[pt.uid]) continue;
        if (rectOverlap(sweepX, sweepTop, sweepW, sweepH, pt.x, pt.y, pt.w, pt.h)) {
          p.plungeHitIds[pt.uid] = true;
          var momMult = clamp(0.42 + (curFallDist / 190) * 0.95, 0.45, 2.8);
          if (this._hasPerk('seismic_plunge')) momMult *= 1.25;
          var pierceDmg = Math.round((p.primary ? p.primary.baseDamage : 24) * momMult);
          var isHighDive = curFallDist >= 200;
          this._applyHitToTarget(pt, {
            baseDamage: pierceDmg,
            virtues: ['bastion', 'temper'],
            gear: p.primary,
            isHeavy: curFallDist >= 110,
            isCrit: isHighDive,
            breaksShield: curFallDist >= 110,
            status: curFallDist >= 140 ? { type: 'fracture', stacks: curFallDist >= 260 ? 2 : 1 } : null,
            stagger: clamp(0.35 + curFallDist / 240, 0.35, 1.85),
            knockX: Math.sign((pt.x + pt.w * 0.5) - (p.x + p.w * 0.5) || p.facing) * (100 + Math.min(180, curFallDist * 0.42))
          });
          this._spawnSparks(pt.x + pt.w * 0.5, pt.y + pt.h * 0.4, isHighDive ? 14 : 8, isHighDive ? '#ffd86b' : '#e8f4ff', 0, -140);
          this.hitstopTimer = Math.max(this.hitstopTimer, isHighDive ? 0.048 : 0.024);
        }
      }

      if (p.onGround) {
        this._onPlungeLand();
      }
      return;
    } else {
      p.isPlunging = false;
    }

    // Helper: trigger Plunge-Slam (works on Down + Jump OR Down + Primary Attack in midair!)
    var startPlunge = function () {
      p.jumpBuffer = 0;
      p.primaryBuffer = 0;
      p.attackSlot = null;
      p.attackPhase = null;
      p.swingPhase = 'none';
      p.state = 'PLUNGE_SLAM';
      p.isPlunging = true;
      p.plungeWindup = 0.065;
      p.plungeStartY = p.y;
      p.plungeHitIds = {};
      p.bladeAngle = Math.PI;
      p.angle = Math.PI;
      p.spinTimer = 0;
      p.spinAngle = 0;
      p.squashX = 0.78;
      p.squashY = 1.24;
      p.vy = 0;
      p.vx = 0;
      this._spawnSparks(p.x + p.w * 0.5, p.y + p.h * 0.65, 10, '#d8f3ff', 0, -70);
      this._sfx('plunge');
    }.bind(this);

    // Jump / Drop-Through / Plunge / Wall-Jump (with 0.14s Wall-Coyote!)
    if (p.jumpBuffer > 0 && p.staggerTimer <= 0) {
      var activeWallDir = p.wallDir !== 0 ? p.wallDir : (p.wallCoyoteTimer > 0 ? p.wallCoyoteDir : 0);
      if (downHeld && p.onGround && p.onOneWay) {
        // Drop through one-way platform
        p.jumpBuffer = 0;
        p.dropThroughTimer = 0.20;
        p.y += 4;
        p.vy = 120;
        p.onGround = false;
      } else if (downHeld && !p.onGround) {
        startPlunge();
        return;
      } else if (activeWallDir !== 0 && !p.onGround) {
        // Wall-Impale Vault (Wall-Jump)
        p.jumpBuffer = 0;
        p.wallCoyoteTimer = 0;
        p.jumpCutDone = false;
        p.facing = -activeWallDir;
        p.vx = -activeWallDir * 395;
        p.vy = -575;
        p.wallJumpLock = 0.11;
        p.afterWallTimer = 1.6;
        p.jumpsLeft = 1;
        p.spinTimer = 0.22;
        p.squashX = 0.76;
        p.squashY = 1.28;
        this._sfx('wall_impale');
        this._spawnSparks(p.x + (activeWallDir > 0 ? p.w : 0), p.y + 18, 10, '#ffd480', -activeWallDir * 140, -80);
      } else if (p.coyoteTimer > 0) {
        // Ground / Coyote Jump
        p.jumpBuffer = 0;
        p.coyoteTimer = 0;
        p.jumpCutDone = false;
        p.onGround = false;
        p.vy = -615;
        p.jumpsLeft = 1;
        p.squashX = 0.78;
        p.squashY = 1.28;
        this._sfx('jump');
        this._spawnSparks(p.x + p.w * 0.5, p.y + p.h, 5, '#cfd8e8', 0, -40);
      } else if (p.jumpsLeft > 0) {
        // Double Spin-Jump
        p.jumpBuffer = 0;
        p.jumpCutDone = false;
        p.vy = -560;
        p.jumpsLeft--;
        p.spinTimer = 0.28;
        p.squashX = 0.74;
        p.squashY = 1.32;
        this._sfx('jump', { pitch: 1.18 });
        this._spawnSparks(p.x + p.w * 0.5, p.y + p.h * 0.5, 8, '#e8f1ff', 0, 20);
      }
    }

    // Variable Jump Height: releasing Jump early cuts upward momentum for surgical Dead Cells short-hops!
    if (!inp.jump && !p.onGround && p.vy < -220 && !p.jumpCutDone && p.wallJumpLock <= 0) {
      p.vy *= 0.54;
      p.jumpCutDone = true;
    }

    // Start Primary (or Down+Primary midair Plunge-Slam!) or Secondary Attack
    if (!p.attackSlot && p.staggerTimer <= 0) {
      if (p.primaryBuffer > 0) {
        if (downHeld && !p.onGround) {
          startPlunge();
          return;
        }
        p.primaryBuffer = 0;
        this._startPrimaryAttack();
      } else if (p.secondaryBuffer > 0 && p.secondaryCooldown <= 0) {
        p.secondaryBuffer = 0;
        this._startSecondaryAttack();
      }
    }

    // Update Active Attack (continuous 3-beat interpolation)
    if (p.attackSlot) {
      this._updatePlayerAttack(dt);
    }

    // Horizontal Movement (snappy Dead Cells acceleration + +32% Speed Boost!)
    if (p.wallJumpLock <= 0 && p.staggerTimer <= 0) {
      var spdMult = p.speedBoostTimer > 0 ? 1.32 : 1.0;
      var accel = (p.onGround ? 4200 : 2950) * spdMult;
      var decel = p.onGround ? 3400 : 1050;
      var maxSpd = (p.attackSlot ? 175 : 385) * spdMult;
      if (Math.abs(moveX) > 0.1) {
        if (!p.attackSlot) p.facing = moveX > 0 ? 1 : -1;
        p.vx = clamp(p.vx + moveX * accel * dt, -maxSpd, maxSpd);
        // Subtle kinetic floor dust puffs kicking off flagstones while sprinting
        if (p.onGround && Math.abs(p.vx) > 250 && Math.random() < (p.speedBoostTimer > 0 ? 0.36 : 0.18)) {
          this._spawnSparks(p.x + p.w * 0.5 - p.facing * 6, p.y + p.h - 2, 1, p.speedBoostTimer > 0 ? '#78ecff' : '#8e99ad', -p.facing * 65, -28);
        }
      } else {
        var stepDec = decel * dt;
        if (Math.abs(p.vx) <= stepDec) p.vx = 0;
        else p.vx -= Math.sign(p.vx) * stepDec;
      }
    }

    // Tight Dead Cells Gravity (crisp, non-floaty arcs)
    var grav = 1780;
    p.vy = Math.min(840, p.vy + grav * dt);

    // Move & Collide
    this._moveAndCollidePlayer(dt, false, false);

    // Landing squash & stone dust + land foley
    if (p.onGround && !p.wasOnGround && p.prevVy > 95) {
      var landK = clamp(p.prevVy / 780, 0.22, 1.0);
      p.squashX = 1 + 0.34 * landK;
      p.squashY = 1 - 0.30 * landK;
      this._spawnSparks(p.x + p.w * 0.5, p.y + p.h, Math.round(4 + 4 * landK), '#9aa4b8', 0, -50 * landK);
      this._sfx('land', { intensity: landK });
    }

    // Wall-Impale detection (triggers when vy > -110 + 0.14s wallCoyoteTimer!)
    p.wallDir = 0;
    if (!p.onGround && p.vy > -110) {
      if (this._isSolidAt(p.x + p.w + 2, p.y + 10) || this._isSolidAt(p.x + p.w + 2, p.y + p.h - 10)) {
        if (moveX > 0.1) p.wallDir = 1;
      } else if (this._isSolidAt(p.x - 2, p.y + 10) || this._isSolidAt(p.x - 2, p.y + p.h - 10)) {
        if (moveX < -0.1) p.wallDir = -1;
      }
      if (p.wallDir !== 0) {
        p.wallCoyoteTimer = 0.14;
        p.wallCoyoteDir = p.wallDir;
        if (p.vy > 0) p.vy = Math.min(p.vy, 115);
        p.squashX = 0.84;
        p.squashY = 1.16;
        p.state = 'WALL_IMPALE';
        if (Math.random() < 0.25) {
          this._spawnSparks(p.x + (p.wallDir > 0 ? p.w : 0), p.y + 16, 1, '#ffd480', -p.wallDir * 50, -30);
        }
      }
    }

    // State classification & renderer pose sync
    p.wallSlide = (p.wallDir !== 0 && !p.onGround);
    p.isPlunging = (p.state === 'PLUNGE_SLAM');
    if (!p.attackSlot && p.wallDir === 0) {
      if (p.staggerTimer > 0) p.state = 'STAGGERED';
      else if (!p.onGround) p.state = p.vy < 0 ? 'AIR_ASCEND' : 'AIR_FALL';
      else if (Math.abs(p.vx) > 20) p.state = 'MOVE';
      else p.state = 'IDLE_HOVER';
    }

    // Expressive Kinetic Sword Posture (Heroic Ready Poise -> Aggressive Forward Sprint Lean -> Air Pitch)
    if (p.spinTimer > 0) {
      p.spinAngle = (1 - p.spinTimer / 0.28) * Math.PI * 2 * p.facing;
    } else {
      p.spinAngle = 0;
    }
    if (!p.attackSlot) {
      if (p.spinTimer > 0) {
        p.bladeAngle = p.spinAngle;
      } else {
        var targetAng;
        if (!p.onGround) {
          targetAng = p.vy < 0 ? (p.facing * 0.28 + (p.vx / 480) * 0.16) : (p.facing * 0.50 + (p.vx / 480) * 0.14);
        } else if (Math.abs(p.vx) > 25) {
          var leanCap = p.speedBoostTimer > 0 ? 0.64 : 0.46;
          targetAng = clamp((p.vx / 385) * leanCap, -leanCap, leanCap);
        } else {
          // Commanding ready-stance hover poise (never stiff 0° fence-post!)
          targetAng = p.facing * 0.20 + Math.sin(this.time * 2.4) * 0.04;
        }
        p.bladeAngle = lerp(p.bladeAngle, targetAng, Math.min(1, dt * 15));
      }
    }
    p.angle = p.bladeAngle;

    // Water & Spike checks (with water_splash SFX!)
    p.inWater = this._isTileTypeAt(p.x + p.w * 0.5, p.y + p.h - 4, T_WATER);
    if (p.inWater && !p.wasInWater) {
      this._sfx('water_splash');
      this._spawnSparks(p.x + p.w * 0.5, p.y + p.h - 2, 8, '#7cd4f5', p.vx * 0.25, -130);
    }
    if (this._isTileTypeAt(p.x + p.w * 0.5, p.y + p.h - 6, T_SPIKE)) {
      this._damagePlayer(14, p.x, p.y, 'spike');
    }
  };

  GameEngine.prototype._moveAndCollidePlayer = function (dt, isPlunge, isDash) {
    var p = this.player;
    var world = this.world;

    // Horizontal + Dead Cells Auto Ledge-Mantle (vaults cleanly over step-lips up to 18px)
    p.x += p.vx * dt;
    p.x = clamp(p.x, TILE * 2, world.width - TILE * 2 - p.w);
    var probeTopY = isDash ? (p.y + p.h - 20) : (p.y + 4);
    if (p.vx > 0) {
      var hitTopR = this._isSolidAt(p.x + p.w, probeTopY);
      var hitBotR = this._isSolidAt(p.x + p.w, p.y + p.h - 4);
      if (hitTopR || hitBotR) {
        var ledgeRowR = Math.floor((p.y + p.h - 4) / TILE);
        var ledgeTopYR = ledgeRowR * TILE;
        var stepDiffR = (p.y + p.h) - ledgeTopYR;
        if (!isPlunge && !hitTopR && hitBotR && stepDiffR > 0 && stepDiffR <= 18 &&
            !this._isSolidAt(p.x + p.w + 2, ledgeTopYR - 4) && !this._isSolidAt(p.x + p.w + 2, ledgeTopYR - p.h + 4)) {
          p.y = ledgeTopYR - p.h - 0.01;
          if (p.vy > 0) p.vy = 0;
        } else {
          p.x = Math.floor((p.x + p.w) / TILE) * TILE - p.w - 0.01;
          p.vx = 0;
        }
      }
    } else if (p.vx < 0) {
      var hitTopL = this._isSolidAt(p.x, probeTopY);
      var hitBotL = this._isSolidAt(p.x, p.y + p.h - 4);
      if (hitTopL || hitBotL) {
        var ledgeRowL = Math.floor((p.y + p.h - 4) / TILE);
        var ledgeTopYL = ledgeRowL * TILE;
        var stepDiffL = (p.y + p.h) - ledgeTopYL;
        if (!isPlunge && !hitTopL && hitBotL && stepDiffL > 0 && stepDiffL <= 18 &&
            !this._isSolidAt(p.x - 2, ledgeTopYL - 4) && !this._isSolidAt(p.x - 2, ledgeTopYL - p.h + 4)) {
          p.y = ledgeTopYL - p.h - 0.01;
          if (p.vy > 0) p.vy = 0;
        } else {
          p.x = (Math.floor(p.x / TILE) + 1) * TILE + 0.01;
          p.vx = 0;
        }
      }
    }

    // Closed Smashable Doors block normal walk (Phase-Dash smashes right through!)
    if (!isDash && this.doors.length) {
      for (var di = 0; di < this.doors.length; di++) {
        var dr = this.doors[di];
        if (dr.state !== 'closed') continue;
        if (rectOverlap(p.x, p.y, p.w, p.h, dr.x, dr.y, dr.w, dr.h)) {
          if (p.vx > 0) {
            p.x = dr.x - p.w - 0.01;
            p.vx = 0;
          } else if (p.vx < 0) {
            p.x = dr.x + dr.w + 0.01;
            p.vx = 0;
          }
        }
      }
    }

    // Passage Reward Doors: unlocked vaults open with celebratory sparks; locked bonus doors NEVER soft-lock the hallway!
    if (this.mode === 'transition') {
      for (var ri = 0; ri < this.interactables.length; ri++) {
        var it = this.interactables[ri];
        if (it.kind === 'reward_door' && !it.opened && it.unlocked) {
          var dx0 = it.x - 12;
          var dy0 = it.y - 96;
          if (rectOverlap(p.x, p.y, p.w, p.h, dx0, dy0, 24, 96)) {
            it.opened = true;
            it.used = true;
            this._sfx('reward_door_open');
            this._spawnSparks(it.x, it.y - 48, 16, '#ffd86b', p.facing * 120, -60);
            this._addFloatingText(it.x, it.y - 64, 'UNLOCKED!', '#ffd86b', true);
          }
        }
      }
    }

    // Vertical
    var prevBottom = p.y + p.h;
    p.y += p.vy * dt;
    p.onGround = false;
    p.onOneWay = false;

    if (p.vy >= 0) {
      var bottom = p.y + p.h;
      var row = Math.floor(bottom / TILE);
      var cLeft = Math.floor((p.x + 3) / TILE);
      var cRight = Math.floor((p.x + p.w - 3) / TILE);
      var landed = false;
      var landedOneWay = false;

      for (var c = cLeft; c <= cRight; c++) {
        var t = this._tileAt(c, row);
        if (t === T_SOLID || t === T_BREAKABLE || t === T_BREAKABLE_WALL) {
          landed = true;
          landedOneWay = false;
          if (isPlunge && t === T_BREAKABLE) {
            this._shatterBreakableFloor(c, row);
            landed = false;
          }
        } else if (t === T_PLATFORM && p.dropThroughTimer <= 0 && !isPlunge) {
          if (prevBottom <= row * TILE + 8) {
            landed = true;
            landedOneWay = true;
          }
        }
      }

      if (landed) {
        p.y = row * TILE - p.h;
        p.vy = 0;
        p.onGround = true;
        p.onOneWay = landedOneWay;
        p.coyoteTimer = 0.10;
        p.jumpsLeft = 2;
      }
    } else if (p.vy < 0) {
      var topRow = Math.floor(p.y / TILE);
      var cL = Math.floor((p.x + 3) / TILE);
      var cR = Math.floor((p.x + p.w - 3) / TILE);
      for (var cc = cL; cc <= cR; cc++) {
        var tt = this._tileAt(cc, topRow);
        if (tt === T_SOLID || tt === T_BREAKABLE || tt === T_BREAKABLE_WALL) {
          p.y = (topRow + 1) * TILE + 0.01;
          p.vy = 0;
          break;
        }
      }
    }
  };

  GameEngine.prototype._shatterBreakableFloor = function (c, r) {
    // Break contiguous breakable tiles in that row + spawn physical bouncing stone_chunk debris
    for (var cc = c - 3; cc <= c + 3; cc++) {
      if (this._tileAt(cc, r) === T_BREAKABLE) {
        this.world.tiles[r][cc] = T_EMPTY;
        this._spawnSparks(cc * TILE + 16, r * TILE + 16, 10, '#c2a67a', 0, 80);
        this._spawnDebris(cc * TILE + 16, r * TILE + 16, 3, 'stone_chunk', '#6e655c', '#a89b8c', 0, -90);
      }
    }
    this._rebuildWorldFeatures(this.world);
    this._sfx('shatter');
    this.screenShake = Math.max(this.screenShake, 10);
  };

  GameEngine.prototype._checkBreakableWalls = function (hx, hy, hw, hh, dir) {
    if (!this.world || !this.world.breakableWalls || !this.world.breakableWalls.length) return false;
    var brokeAny = false;
    for (var i = 0; i < this.world.breakableWalls.length; i++) {
      var bw = this.world.breakableWalls[i];
      if (rectOverlap(hx, hy, hw, hh, bw.x - 4, bw.y - 4, bw.w + 8, bw.h + 8)) {
        // Shatter entire vertical cracked column
        var col = bw.c;
        for (var r = Math.max(2, bw.r - 4); r <= Math.min(this.world.rows - 3, bw.r + 4); r++) {
          if (this.world.tiles[r][col] === T_BREAKABLE_WALL) {
            this.world.tiles[r][col] = T_EMPTY;
            this._spawnSparks(col * TILE + 16, r * TILE + 16, 10, '#e8c47a', (dir || 1) * 140, -60);
            this._spawnDebris(col * TILE + 16, r * TILE + 16, 4, 'stone_chunk', '#5c5550', '#d4b26a', (dir || 1) * 180, -120);
            brokeAny = true;
          }
        }
      }
    }
    if (brokeAny) {
      this._rebuildWorldFeatures(this.world);
      this._sfx('wall_crack');
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.04);
      this.screenShake = Math.max(this.screenShake, 8);
      this._addFloatingText(hx + hw * 0.5, hy, 'SECRET!', '#ffd86b', true);
    }
    return brokeAny;
  };

  GameEngine.prototype._checkDoorSmash = function (hx, hy, hw, hh, dir) {
    if (!this.doors || !this.doors.length) return false;
    var smashed = false;
    for (var i = 0; i < this.doors.length; i++) {
      var door = this.doors[i];
      if (door.state !== 'closed') continue;
      if (rectOverlap(hx, hy, hw, hh, door.x - 6, door.y, door.w + 12, door.h)) {
        this._smashDoor(door, dir || (this.player ? this.player.facing : 1));
        smashed = true;
      }
    }
    return smashed;
  };

  GameEngine.prototype._checkBreakableProps = function (hx, hy, hw, hh, dir) {
    if (!this.breakables || !this.breakables.length) return false;
    var d = dir >= 0 ? 1 : -1;
    var smashed = false;
    for (var i = 0; i < this.breakables.length; i++) {
      var bp = this.breakables[i];
      if (!bp || bp.broken) continue;
      if (rectOverlap(hx, hy, hw, hh, bp.x - 4, bp.y - 4, bp.w + 8, bp.h + 8)) {
        bp.broken = true;
        smashed = true;
        var cx = bp.x + bp.w * 0.5;
        var cy = bp.y + bp.h * 0.5;
        var isUrn = bp.kind === 'urn';
        this._spawnDebris(cx, cy, isUrn ? 6 : 7, isUrn ? 'stone_chunk' : 'timber', isUrn ? '#5a637a' : '#6e472b', isUrn ? '#d4b26a' : '#a8764c', d * 210, -145);
        if (bp.kind === 'barrel' || bp.kind === 'crate') {
          this._spawnDebris(cx, cy, 2, 'iron_band', '#4e5869', '#a6b4c8', d * 240, -165);
        }
        this._spawnSparks(cx, cy, 8, isUrn ? '#f0d284' : '#d6a972', d * 120, -90);
        this._sfx('prop_smash', { pitch: isUrn ? 1.25 : (0.9 + Math.random() * 0.2) });
        this.screenShake = Math.max(this.screenShake, 2.5);
        if (this.mode !== 'hub' && Math.random() < 0.42) {
          var coinVal = 6 + ((this.biome && this.biome.tier) || 1) * 4;
          this.pickups.push({
            uid: this.nextEntityId++,
            kind: 'gold',
            type: 'gold',
            value: coinVal,
            x: cx,
            y: cy - 4,
            vx: d * (45 + Math.random() * 55),
            vy: -175,
            life: 25
          });
        }
      }
    }
    return smashed;
  };

  GameEngine.prototype._smashDoor = function (door, smashDir) {
    if (!door || door.state !== 'closed') return;
    var dir = smashDir >= 0 ? 1 : -1;
    door.state = 'smashed';
    door.intact = false;
    door.open = true;
    door.openDir = dir;

    var cx = door.x + door.w * 0.5;
    var cy = door.y + door.h * 0.5;
    this._spawnDebris(cx, cy, 8, 'timber', '#6e472b', '#a8764c', dir * 320, -150);
    this._spawnDebris(cx, cy, 4, 'iron_band', '#4e5869', '#a6b4c8', dir * 380, -180);
    this._spawnSparks(cx, cy, 14, '#e6b87a', dir * 190, -80);
    this._sfx('door_smash');
    this.hitstopTimer = Math.max(this.hitstopTimer, 0.048);
    this.screenShake = Math.max(this.screenShake, 8.5);

    // Dead Cells 145px Door-Smash Ambush Stun Cone!
    var tier = (this.biome && this.biome.tier) || 1;
    var dmg = 24 + tier * 10;
    var targets = this._getAllTargets();
    for (var i = 0; i < targets.length; i++) {
      var t = targets[i];
      if (t.dead || t.isDummy) continue;
      var tx = t.x + t.w * 0.5;
      var ty = t.y + t.h * 0.5;
      var dx = tx - cx;
      var dy = Math.abs(ty - cy);
      if (dx * dir >= -16 && Math.abs(dx) <= 145 && dy <= 95) {
        t.staggerTimer = Math.max(t.staggerTimer || 0, 2.0);
        t.state = 'stagger';
        t.breach = 0;
        t.stagger = 0;
        this._applyHitToTarget(t, {
          baseDamage: dmg,
          virtues: ['temper', 'bastion'],
          gear: this.player ? this.player.primary : null,
          isHeavy: true,
          breaksShield: true,
          stagger: 2.0,
          knockX: dir * 240
        });
        this._addFloatingText(tx, t.y - 16, 'STUN!', '#ffd86b', true);
      }
    }
  };

  GameEngine.prototype._onPlungeLand = function () {
    var p = this.player;
    var fallDist = Math.max(0, p.y - (p.plungeStartY != null ? p.plungeStartY : p.y));
    var intensity = clamp(fallDist / 240, 0.22, 1.35);
    p.state = 'IDLE_HOVER';
    p.isPlunging = false;
    p.plungeWindup = 0;
    p.bladeAngle = 0;
    p.angle = 0;
    p.squashX = 1.18 + 0.28 * Math.min(1, intensity);
    p.squashY = 0.84 - 0.22 * Math.min(1, intensity);
    p.recoilY = 2 + 4 * Math.min(1, intensity);
    this._sfx('plunge');
    if (intensity >= 0.45) {
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.025 + 0.03 * Math.min(1, intensity));
      if (intensity >= 0.85) this.impactFrameTimer = Math.max(this.impactFrameTimer, 0.022);
      if (this.camera) {
        this.camera.zoom = Math.max(this.camera.zoom || 1.0, 1.0 + 0.042 * Math.min(1, intensity));
        this.camera.kickY = 3 + 5 * Math.min(1, intensity);
      }
    }
    this.screenShake = Math.max(this.screenShake, Math.round(3 + 10 * Math.min(1, intensity)));
    this._spawnSparks(p.x + p.w * 0.5, p.y + p.h, Math.round(6 + 14 * Math.min(1, intensity)), intensity >= 0.85 ? '#ffd86b' : '#e8f4ff', 0, -100 - 80 * Math.min(1, intensity));
    this._spawnDebris(p.x + p.w * 0.5, p.y + p.h - 4, Math.round(2 + 5 * Math.min(1, intensity)), 'stone_chunk', '#5a6275', '#9aa6bd', 0, -120 - 65 * Math.min(1, intensity));

    // Smash directly-adjacent doors & breakable props underneath the blade
    this._checkDoorSmash(p.x - 24, p.y - 6, p.w + 48, p.h + 14, p.facing);
    this._checkBreakableProps(p.x - 28, p.y - 8, p.w + 56, p.h + 18, p.facing);

    // Compact ground-impact dust arc (visual only, scaled to fall height — NO AoE damage!)
    var dustR = Math.round(26 + 38 * Math.min(1, intensity));
    this.slashArcs.push({
      x: p.x + p.w * 0.5,
      y: p.y + p.h - 4,
      radius: dustR,
      startAngle: Math.PI,
      endAngle: Math.PI * 2,
      facing: 1,
      style: 'ring',
      color: intensity >= 0.85 ? '#ffd86b' : '#d8e6f5',
      life: 0.16,
      maxLife: 0.16
    });

    // Final point-blank blade-tip contact check ONLY for foes directly touching the sword on landing
    var targets = this._getAllTargets();
    if (!p.plungeHitIds) p.plungeHitIds = {};
    for (var i = 0; i < targets.length; i++) {
      var t = targets[i];
      if (!t || t.dead || p.plungeHitIds[t.uid]) continue;
      if (rectOverlap(p.x - 6, p.y, p.w + 12, p.h + 6, t.x, t.y, t.w, t.h)) {
        p.plungeHitIds[t.uid] = true;
        var momMult = clamp(0.42 + (fallDist / 190) * 0.95, 0.45, 2.8);
        if (this._hasPerk('seismic_plunge')) momMult *= 1.25;
        var tipDmg = Math.round((p.primary ? p.primary.baseDamage : 24) * momMult);
        this._applyHitToTarget(t, {
          baseDamage: tipDmg,
          virtues: ['bastion', 'temper'],
          gear: p.primary,
          isHeavy: fallDist >= 110,
          isCrit: fallDist >= 200,
          breaksShield: fallDist >= 110,
          status: fallDist >= 140 ? { type: 'fracture', stacks: fallDist >= 260 ? 2 : 1 } : null,
          stagger: clamp(0.35 + fallDist / 240, 0.35, 1.85),
          knockX: Math.sign((t.x + t.w * 0.5) - (p.x + p.w * 0.5) || p.facing) * (100 + Math.min(180, fallDist * 0.42))
        });
      }
    }
    p.plungeHitIds = {};
  };

  // --------------------------------------------------------------------------
  // Verlet 8-Segment Pommel Ribbon Physics
  // --------------------------------------------------------------------------
  GameEngine.prototype._updateRibbon = function (dt) {
    var p = this.player;
    if (!p || !p.ribbon || !p.ribbon.length) return;
    var segLen = 5.5;
    var anchorX = p.x + p.w * 0.5 - p.facing * 4 + (p.lungeOffsetX || 0) * 0.5;
    var anchorY = p.y + p.h - 10 + (p.lungeOffsetY || 0) * 0.5;

    p.ribbon[0].x = anchorX;
    p.ribbon[0].y = anchorY;

    var windX = -p.facing * 55 + Math.sin(this.time * 4.5) * 28 - p.vx * 0.16;
    var gravY = 140;

    for (var i = 1; i < p.ribbon.length; i++) {
      var node = p.ribbon[i];
      var vx = (node.x - node.ox) * 0.86;
      var vy = (node.y - node.oy) * 0.86;
      node.ox = node.x;
      node.oy = node.y;
      node.x += vx + windX * dt * dt * 20;
      node.y += vy + gravY * dt * dt * 20;
    }

    for (var iter = 0; iter < 3; iter++) {
      p.ribbon[0].x = anchorX;
      p.ribbon[0].y = anchorY;
      for (var j = 1; j < p.ribbon.length; j++) {
        var prev = p.ribbon[j - 1];
        var cur = p.ribbon[j];
        var dx = cur.x - prev.x;
        var dy = cur.y - prev.y;
        var d = Math.sqrt(dx * dx + dy * dy) || 0.001;
        var diff = (d - segLen) / d;
        cur.x -= dx * diff;
        cur.y -= dy * diff;
      }
    }
  };

  // --------------------------------------------------------------------------
  // Primary Stance (Continuous 3-Beat 7-Stance Curves) & Secondary Attacks
  // --------------------------------------------------------------------------
  GameEngine.prototype._getStepAnim = function (step, comboIndex) {
    if (step && step.anim) return step.anim;
    var isUp = (comboIndex % 2) === 1;
    return {
      style: isUp ? 'slash_up' : 'slash_down',
      windAng: isUp ? 1.65 : -1.35,
      endAng: isUp ? -1.30 : 1.70,
      thrustPx: 14
    };
  };

  GameEngine.prototype._startPrimaryAttack = function () {
    var p = this.player;
    var stance = p.primary.def || FALLBACK_STANCE;
    var combo = stance.combo || FALLBACK_STANCE.combo;
    var idx = p.comboIndex % combo.length;
    var step = combo[idx];
    var anim = this._getStepAnim(step, idx);
    var speedMult = p.vengeanceTimer > 0 ? 1.35 : 1.0;

    // Dead Cells Melee Target-Magnetism Lunge: snaps smoothly toward nearby foe in front
    var pcx = p.x + p.w * 0.5;
    var pcy = p.y + p.h * 0.5;
    var bestTarget = null;
    var bestDist = 118;
    var candidates = this.enemies ? this.enemies.slice() : [];
    if (this.boss && !this.boss.dead) candidates.push(this.boss);
    for (var ci = 0; ci < candidates.length; ci++) {
      var cand = candidates[ci];
      if (!cand || cand.dead || cand.hp <= 0) continue;
      var dx = (cand.x + (cand.w || 28) * 0.5) - pcx;
      var dy = Math.abs((cand.y + (cand.h || 36) * 0.5) - pcy);
      if (dy > 58) continue;
      var adx = Math.abs(dx);
      // Prefer targets in facing direction, or very close behind (< 36px)
      if ((dx * p.facing >= -12 || adx < 36) && adx < bestDist) {
        bestDist = adx;
        bestTarget = cand;
      }
    }
    var isLastCombo = idx === combo.length - 1;
    if (bestTarget) {
      var tdx = (bestTarget.x + (bestTarget.w || 28) * 0.5) - pcx;
      if (Math.abs(tdx) > 10) p.facing = tdx > 0 ? 1 : -1;
      if (Math.abs(tdx) > 24) {
        p.vx = p.facing * clamp(Math.abs(tdx) * 5.2, isLastCombo ? 235 : 195, 375);
      }
    } else if (p.onGround) {
      // Crisp Dead Cells forward lunge step scaled by combo finisher
      p.vx = p.facing * Math.max(Math.abs(p.vx), isLastCombo ? 225 : 165);
    } else {
      // Subtle forward momentum on aerial swings
      p.vx = p.facing * Math.max(Math.abs(p.vx), 115);
    }

    p.attackSlot = 'primary';
    p.attackPhase = 'startup';
    p.swingPhase = 'startup';
    p.swingProgress = 0;
    p.swingStyle = anim.style || 'slash_down';
    p.swingDir = (anim.style === 'slash_up') ? -1 : 1;
    p.attackPhaseDur = (step.startup || 0.06) / speedMult;
    p.attackDuration = p.attackPhaseDur;
    p.attackTimer = p.attackPhaseDur;
    p.hitTargetsThisSwing = {};
    p.state = 'ATTACK_PRIMARY';
  };

  GameEngine.prototype._startSecondaryAttack = function () {
    var p = this.player;
    var sec = p.secondary.def || FALLBACK_SECONDARY;
    p.secondaryCooldown = sec.cooldown || 0.5;
    p.relicOrbit.activeTimer = 0.28;
    p.relicOrbit.strikeX = p.x + p.w * 0.5 + p.facing * 32;
    p.relicOrbit.strikeY = p.y + p.h * 0.45;

    if (this._hasPerk('oathband_harmony')) {
      p.harmonyEmpowered = true;
    }

    if (sec.kind === 'shield') {
      p.parryTimer = 0.22;
      p.blockTimer = 0.34;
      p.blocking = true;
      p.attackSlot = 'secondary';
      p.attackPhase = 'active';
      p.swingPhase = 'active';
      p.attackPhaseDur = 0.22;
      p.attackDuration = 0.22;
      p.attackTimer = 0.22;
      p.hitTargetsThisSwing = {};
      p.state = 'ATTACK_SECONDARY';
      this._sfx('slash', { pitch: 0.85 });
      this._spawnSparks(p.relicOrbit.strikeX, p.relicOrbit.strikeY, 6, '#9ed4ff', p.facing * 90, 0);
      return;
    }

    if (sec.kind === 'ranged') {
      var count = sec.id === 'twin_knives' ? 3 : 1;
      var spd = sec.projectileSpeed || 640;
      var extraPierce = Math.round(this._getAffixBonus(p.secondary, 'pierce_extra') + this._getAffixBonus(p.primary, 'pierce_extra'));
      var basePierce = (sec.id === 'cinder_crossbow' || sec.id === 'oath_longbow') ? 2 : 0;
      p.recoilX = -p.facing * 4;
      for (var i = 0; i < count; i++) {
        var spread = count === 3 ? (i - 1) * 0.14 : 0;
        this.projectiles.push({
          uid: this.nextEntityId++,
          fromPlayer: true,
          kind: sec.id,
          x: p.x + p.w * 0.5 + p.facing * 20,
          y: p.y + p.h * 0.45,
          vx: Math.cos(spread) * spd * p.facing,
          vy: Math.sin(spread) * spd,
          r: 7,
          damage: p.secondary.baseDamage,
          virtues: p.secondary.virtues,
          gear: p.secondary,
          status: sec.status || null,
          pierce: basePierce + extraPierce,
          startX: p.x,
          life: 1.4,
          color: '#ffbe66'
        });
      }
      this._sfx('slash', { pitch: 1.3 });
      return;
    }

    // Heavy / Whip / Pierce melee secondary
    p.attackSlot = 'secondary';
    p.attackPhase = 'startup';
    p.swingPhase = 'startup';
    p.swingStyle = sec.kind === 'heavy' ? 'heavy_cleave' : (sec.kind === 'pierce' ? 'thrust' : 'slash_down');
    p.attackPhaseDur = sec.kind === 'heavy' ? 0.16 : 0.08;
    p.attackDuration = p.attackPhaseDur;
    p.attackTimer = p.attackPhaseDur;
    p.hitTargetsThisSwing = {};
    p.state = 'ATTACK_SECONDARY';
  };

  GameEngine.prototype._updatePlayerAttack = function (dt) {
    var p = this.player;
    p.attackTimer -= dt;

    if (p.attackSlot === 'primary') {
      var stance = p.primary.def || FALLBACK_STANCE;
      var combo = stance.combo || FALLBACK_STANCE.combo;
      var idx = p.comboIndex % combo.length;
      var step = combo[idx];
      var anim = this._getStepAnim(step, idx);
      var speedMult = p.vengeanceTimer > 0 ? 1.35 : 1.0;
      var isFinisher = (idx === combo.length - 1);
      var u = clamp(1 - p.attackTimer / Math.max(0.001, p.attackPhaseDur || 0.08), 0, 1);
      p.swingProgress = u;

      if (p.attackPhase === 'startup') {
        var eUp = easeOutCubic(u);
        p.bladeAngle = lerp(0, anim.windAng, eUp) * p.facing;
        p.lungeOffsetX = -p.facing * 6 * eUp;
        p.squashX = lerp(1, 0.88, eUp);
        p.squashY = lerp(1, 1.10, eUp);

        if (p.attackTimer <= 0) {
          p.attackPhase = 'active';
          p.swingPhase = 'active';
          p.attackPhaseDur = (step.active || 0.10) / speedMult;
          p.attackDuration = p.attackPhaseDur;
          p.attackTimer = p.attackPhaseDur;
          p.vx = p.facing * (step.lunge || 75);
          this._sfx(step.mult >= 1.3 || anim.style === 'heavy_cleave' ? 'heavy_slash' : 'slash', {
            pitch: 0.94 + idx * 0.07,
            comboStep: idx,
            isFinisher: isFinisher
          });

          // Canonical right-facing slash arc (renderer flips ONCE on facing < 0 — ZERO double-mirror!)
          var reach = step.reach || 68;
          var arcStyle = anim.style === 'thrust' ? 'thrust'
            : (anim.style === 'heavy_cleave' ? 'cleave'
            : (anim.style === 'spin_arc' ? 'ring' : 'arc'));
          var sAng = anim.style === 'slash_up' ? 1.25 : (anim.style === 'spin_arc' ? 0 : -1.25);
          var eAng = anim.style === 'slash_up' ? -1.25 : (anim.style === 'spin_arc' ? Math.PI * 2 : 1.25);
          var arcColor = (stance.id === 'crucible_brand') ? '#ff7b3b' : this._getTrailColor();
          this.slashArcs.push({
            x: p.x + p.w * 0.5 + p.facing * 12,
            y: p.y + p.h * 0.46,
            radius: reach,
            reach: reach,
            startAngle: sAng,
            endAngle: eAng,
            facing: p.facing,
            style: arcStyle,
            crit: isFinisher && stance.id === 'vigilant_edge',
            color: arcColor,
            life: 0.16,
            maxLife: 0.16
          });
          if (stance.id === 'crucible_brand') {
            this._spawnSparks(p.x + p.w * 0.5 + p.facing * (reach * 0.5), p.y + p.h * 0.45, 7, '#ff8533', p.facing * 110, -40);
          }
        }
      } else if (p.attackPhase === 'active') {
        var eAct = easeOutQuint(u);
        if (anim.style === 'thrust') {
          p.bladeAngle = p.facing * (Math.PI * 0.5);
          p.lungeOffsetX = p.facing * ((anim.thrustPx || 28) * easeOutCubic(u));
          p.squashX = 1.26;
          p.squashY = 0.78;
        } else if (anim.style === 'spin_arc') {
          p.bladeAngle = lerp(anim.windAng, anim.windAng + Math.PI * 2, eAct) * p.facing;
          p.lungeOffsetX = p.facing * ((anim.thrustPx || 18) * Math.sin(u * Math.PI));
        } else {
          p.bladeAngle = lerp(anim.windAng, anim.endAng, eAct) * p.facing;
          p.lungeOffsetX = p.facing * ((anim.thrustPx || 14) * Math.sin(u * Math.PI));
        }

        this._checkPlayerMeleeHits(step, stance, p.primary, anim.style === 'heavy_cleave', isFinisher);
        if (p.attackTimer <= 0) {
          p.attackPhase = 'recovery';
          p.swingPhase = 'recovery';
          p.attackPhaseDur = (step.recovery || 0.14) / speedMult;
          p.attackDuration = p.attackPhaseDur;
          p.attackTimer = p.attackPhaseDur;
        }
      } else if (p.attackPhase === 'recovery') {
        var overAng = anim.endAng + 0.18 * Math.sin(u * Math.PI);
        p.bladeAngle = lerp(overAng * p.facing, 0, easeOutCubic(u));
        p.lungeOffsetX = lerp(p.lungeOffsetX, 0, easeOutCubic(u));
        if (p.attackTimer <= 0) {
          p.attackSlot = null;
          p.attackPhase = null;
          p.swingPhase = 'none';
          p.lungeOffsetX = 0;
          p.comboIndex = (p.comboIndex + 1) % combo.length;
          p.comboResetTimer = 0.75;
        }
      }
      p.angle = p.bladeAngle;
      return;
    }

    if (p.attackSlot === 'secondary') {
      var sec = p.secondary.def || FALLBACK_SECONDARY;
      var uSec = clamp(1 - p.attackTimer / Math.max(0.001, p.attackPhaseDur || 0.1), 0, 1);
      p.swingProgress = uSec;

      if (p.attackPhase === 'startup' && p.attackTimer <= 0) {
        p.attackPhase = 'active';
        p.swingPhase = 'active';
        p.attackPhaseDur = 0.12;
        p.attackDuration = 0.12;
        p.attackTimer = 0.12;
        this._sfx(sec.kind === 'heavy' ? 'heavy_slash' : 'slash', { pitch: 0.82 });
        this.slashArcs.push({
          x: p.x + p.w * 0.5 + p.facing * 16,
          y: p.y + p.h * 0.45,
          radius: sec.range || 85,
          reach: sec.range || 85,
          startAngle: -1.3,
          endAngle: 1.3,
          facing: p.facing,
          style: sec.kind === 'heavy' ? 'cleave' : (sec.kind === 'pierce' ? 'thrust' : 'arc'),
          color: '#f0b85b',
          life: 0.18,
          maxLife: 0.18
        });
      }

      if (p.attackPhase === 'active') {
        if (sec.kind === 'shield') {
          this._checkShieldParryProjectiles();
        } else {
          this._checkPlayerMeleeHits({ reach: sec.range || 85, mult: 1.0 }, sec, p.secondary, sec.kind === 'heavy', false);
        }
        if (p.attackTimer <= 0) {
          p.attackPhase = 'recovery';
          p.swingPhase = 'recovery';
          p.attackPhaseDur = 0.12;
          p.attackDuration = 0.12;
          p.attackTimer = 0.12;
        }
      } else if (p.attackPhase === 'recovery' && p.attackTimer <= 0) {
        p.attackSlot = null;
        p.attackPhase = null;
        p.swingPhase = 'none';
      }
    }
  };

  GameEngine.prototype._getTrailColor = function () {
    var trail = this.player && this.player.cosmetics ? this.player.cosmetics.trail : 'steel_gleam';
    if (trail === 'forge_ember') return '#ff7b3b';
    if (trail === 'cobalt_lightning') return '#5cb8ff';
    if (trail === 'frost_mist') return '#9cecff';
    if (trail === 'ink_gold') return '#f0c869';
    return '#e2ecff';
  };

  GameEngine.prototype._checkPlayerMeleeHits = function (step, def, gear, isHeavy, isFinisher) {
    var p = this.player;
    var reach = step.reach || 72;
    var hx = p.facing > 0 ? p.x + p.w * 0.3 : p.x + p.w * 0.7 - reach;
    var hy = p.y - 10;
    var hw = reach;
    var hh = p.h + 20;
    if (this.settings && this.settings.showHitboxes && this.debugHitboxes) {
      this.debugHitboxes.push({ x: hx, y: hy, w: hw, h: hh, color: '#ffd86b', life: 0.11 });
    }

    // Smash closed doors, secret cracked walls & dungeon crates/barrels!
    this._checkDoorSmash(hx, hy, hw, hh, p.facing);
    this._checkBreakableWalls(hx, hy, hw, hh, p.facing);
    this._checkBreakableProps(hx, hy, hw, hh, p.facing);

    var targets = this._getAllTargets();
    var pCenter = p.x + p.w * 0.5;
    for (var i = 0; i < targets.length; i++) {
      var t = targets[i];
      if (p.hitTargetsThisSwing[t.uid]) continue;
      if (!rectOverlap(hx, hy, hw, hh, t.x, t.y, t.w, t.h)) continue;
      p.hitTargetsThisSwing[t.uid] = true;

      // Edict Champion Parry-Counter Stance!
      if (t.parryStance && !isHeavy) {
        var playerInFrontOfBoss = (t.facing > 0 && pCenter > t.x + t.w * 0.5) || (t.facing < 0 && pCenter < t.x + t.w * 0.5);
        if (playerInFrontOfBoss) {
          t.parryStance = false;
          this._sfx('parry', { pitch: 0.75 });
          this._spawnSparks(t.x + t.w * 0.5, t.y + t.h * 0.45, 16, '#ff5c5c', t.facing * 180, -60);
          this._addFloatingText(t.x + t.w * 0.5, t.y - 18, 'COUNTER!', '#ff5c5c', true);
          this._damagePlayer(Math.round(t.damage * 0.85), t.x + t.w * 0.5, t.y + t.h * 0.5, 'boss_counter', t);
          continue;
        }
      }

      // Check Backstab (attacking enemy from behind!)
      var tCenter = t.x + t.w * 0.5;
      var isBackstab = !t.isDummy && ((t.facing > 0 && pCenter < tCenter - 4) || (t.facing < 0 && pCenter > tCenter + 4));

      // Check Shield Warden front block (Backstab bypasses shield completely!)
      if (t.shieldFront && t.staggerTimer <= 0 && !isHeavy && !isBackstab && t.statuses.corrode <= 0) {
        var playerInFront = (t.facing > 0 && pCenter > tCenter) || (t.facing < 0 && pCenter < tCenter);
        if (playerInFront) {
          this._sfx('hit_metal', { pitch: 0.7 });
          this._spawnSparks(tCenter, t.y + t.h * 0.4, 8, '#a8b8d0', -p.facing * 120, -60);
          this._addFloatingText(tCenter, t.y - 8, 'BLOCKED', '#9aa8bd', false);
          p.recoilX = -p.facing * 5;
          continue;
        }
      }

      // Evaluate Stance Critical Hit Condition
      var isCrit = this._evalCritCondition(def, t, reach);
      var baseDmg = (gear.baseDamage || 24) * (step.mult || 1.0);
      if (def.id === 'vigilant_edge' && p.noHitTimer >= 5.0) {
        baseDmg *= 1.2;
      }
      if (isBackstab) {
        baseDmg *= t.shieldFront ? 1.35 : 1.25;
      }

      p.consecutiveHits++;
      p.consecutiveTimer = 2.2;
      p.recoilX = -p.facing * (isHeavy || isFinisher ? 6 : 3);
      p.squashX = 1.12;
      p.squashY = 0.90;

      var bonusMult = 1.0;
      if (p.harmonyEmpowered && gear.slot === 'primary') {
        bonusMult *= 1.45;
        p.harmonyEmpowered = false;
      }
      if (p.grappleEmpowered) {
        bonusMult *= 1.65;
        p.grappleEmpowered = false;
      }

      var baseKnock = isHeavy ? 210 : 120;
      if (isFinisher) baseKnock = Math.round(baseKnock * 1.55);

      this._applyHitToTarget(t, {
        baseDamage: baseDmg * bonusMult,
        virtues: gear.virtues,
        gear: gear,
        isCrit: isCrit,
        critMult: def.critMult || 2.0,
        isHeavy: isHeavy || (step.mult >= 1.35),
        isFinisher: !!isFinisher,
        isBackstab: isBackstab,
        comboStep: p.comboIndex,
        status: def.status || null,
        knockX: p.facing * baseKnock
      });
    }
  };

  GameEngine.prototype._evalCritCondition = function (def, target, reach) {
    var p = this.player;
    var cond = def.critCond || '';
    if (cond === 'third_hit' || cond === 'combo_finisher_or_unscathed' || def.id === 'vigilant_edge') {
      return p.comboIndex === (def.combo ? def.combo.length - 1 : 2);
    }
    if (cond === 'fracture_or_stagger' || cond === 'target_fractured_or_staggered' || def.id === 'sunder_cleave') {
      return target.statuses.fracture > 0 || target.staggerTimer > 0;
    }
    if (cond === 'combo_6' || cond === 'streak_6' || def.id === 'oathbreaker_flurry') {
      return p.consecutiveHits >= 5;
    }
    if (cond === 'tip_sweetspot' || def.id === 'piercing_vow') {
      var d = Math.abs((target.x + target.w * 0.5) - (p.x + p.w * 0.5));
      return d >= reach * 0.55;
    }
    if (cond === 'post_parry_or_dash' || cond === 'post_parry_or_perfect_dash' || def.id === 'crescent_riposte') {
      return p.riposteTimer > 0;
    }
    if (cond === 'cinder_or_pitch' || cond === 'target_cinder_or_pitch' || def.id === 'crucible_brand') {
      return target.statuses.cinder > 0 || target.statuses.pitch > 0;
    }
    if (cond === 'airborne_or_wall' || cond === 'airborne_or_wall_vault' || def.id === 'gale_torn_arc') {
      return !p.onGround || p.afterWallTimer > 0;
    }
    return false;
  };

  GameEngine.prototype._hasEnemyInFrontRange = function (p) {
    var stance = p.primary && p.primary.def ? p.primary.def : FALLBACK_STANCE;
    var reach = (stance.combo && stance.combo[0] && stance.combo[0].reach) || 72;
    var hx = p.facing > 0 ? p.x + p.w * 0.3 : p.x + p.w * 0.7 - reach;
    var targets = this._getAllTargets();
    for (var i = 0; i < targets.length; i++) {
      var t = targets[i];
      if (rectOverlap(hx, p.y - 12, reach, p.h + 24, t.x, t.y, t.w, t.h)) return true;
    }
    return false;
  };

  // --------------------------------------------------------------------------
  // Skill Relics (Slots 3 & 4)
  // --------------------------------------------------------------------------
  GameEngine.prototype._activateSkill = function (idx) {
    var p = this.player;
    if (!p || p.staggerTimer > 0 || !p.skills[idx]) return;
    if (p.skillCooldowns[idx] > 0) return;

    var skill = p.skills[idx];
    var def = skill.def || FALLBACK_SKILLS[idx] || FALLBACK_SKILLS[0];
    p.skillCooldowns[idx] = def.cooldown || 7.0;
    if (this._hasPerk('oathband_harmony')) p.harmonyEmpowered = true;

    var cx = p.x + p.w * 0.5;
    var cy = p.y + p.h * 0.5;
    var radius = def.radius || 155;
    var id = def.id;

    if (id === 'tolling_bell' || def.effectType === 'shockwave' || def.effectType === 'shockwave_reflect') {
      this._sfx('boss_bell', { pitch: 1.35 });
      this.screenShake = Math.max(this.screenShake, 8);
      this.slashArcs.push({ x: cx, y: cy, radius: radius, startAngle: 0, endAngle: Math.PI * 2, facing: 1, style: 'ring', color: '#f5d27a', life: 0.28, maxLife: 0.28 });
      for (var pi = 0; pi < this.projectiles.length; pi++) {
        var pr = this.projectiles[pi];
        if (!pr.fromPlayer && distSq(cx, cy, pr.x, pr.y) <= radius * radius) {
          pr.fromPlayer = true;
          pr.vx = -pr.vx * 1.4;
          pr.vy = -pr.vy * 1.4;
          pr.damage = Math.round(pr.damage * 2.2);
          pr.color = '#ffe082';
        }
      }
      var targets = this._getAllTargets();
      for (var i = 0; i < targets.length; i++) {
        var t = targets[i];
        if (distSq(cx, cy, t.x + t.w * 0.5, t.y + t.h * 0.5) <= radius * radius) {
          t.shieldedByObelisk = 0;
          this._applyHitToTarget(t, {
            baseDamage: skill.baseDamage,
            virtues: skill.virtues,
            gear: skill,
            breaksShield: true,
            stagger: 1.4,
            status: { type: 'corrode', stacks: 1 },
            knockX: Math.sign((t.x - p.x) || p.facing) * 180
          });
        }
      }
      return;
    }

    if (id === 'ember_brazier' || def.effectType === 'turret_cinder') {
      this._sfx('cinder');
      this.deployables.push({
        uid: this.nextEntityId++,
        kind: 'ember_brazier',
        type: 'ember_brazier',
        x: cx,
        y: p.y + p.h - 14,
        radius: radius,
        damage: skill.baseDamage,
        virtues: skill.virtues,
        gear: skill,
        life: def.duration || 9.0,
        tick: 0.2
      });
      return;
    }

    if (id === 'voltaic_spire' || def.effectType === 'turret_voltaic') {
      this._sfx('voltaic');
      this.deployables.push({
        uid: this.nextEntityId++,
        kind: 'voltaic_spire',
        type: 'voltaic_spire',
        x: cx,
        y: p.y + p.h - 18,
        radius: radius + 40,
        damage: skill.baseDamage,
        virtues: skill.virtues,
        gear: skill,
        life: def.duration || 9.0,
        tick: 0.15
      });
      return;
    }

    if (id === 'grapple_chain' || def.effectType === 'grapple' || def.effectType === 'grapple_pull') {
      // Non-teleporting Grapple Chain: shoot hook (0.11s) -> zip pull (0.14s)
      var best = null;
      var bestD = 360 * 360;
      var list = this._getAllTargets();
      for (var gi = 0; gi < list.length; gi++) {
        var gt = list[gi];
        var dx = (gt.x + gt.w * 0.5) - cx;
        if (dx * p.facing < -20) continue;
        var d2 = distSq(cx, cy, gt.x + gt.w * 0.5, gt.y + gt.h * 0.5);
        if (d2 < bestD) { bestD = d2; best = gt; }
      }
      this._sfx('hit_metal', { pitch: 1.4 });
      if (best) {
        p.grappleState = {
          phase: 'shoot',
          sx: cx,
          sy: cy,
          hx: cx,
          hy: cy,
          tx: best.x + best.w * 0.5,
          ty: best.y + best.h * 0.5,
          target: best,
          timer: 0.11,
          maxTimer: 0.11,
          damage: skill.baseDamage,
          virtues: skill.virtues,
          gear: skill
        };
      }
      return;
    }

    if (id === 'quench_flask' || def.effectType === 'freeze_aoe' || def.effectType === 'aoe_freeze') {
      this._sfx('quench');
      var qx = cx + p.facing * 90;
      this._spawnSparks(qx, cy, 18, '#8ce8ff', 0, -40);
      var qtargs = this._getAllTargets();
      for (var qi = 0; qi < qtargs.length; qi++) {
        var qt = qtargs[qi];
        if (distSq(qx, cy, qt.x + qt.w * 0.5, qt.y + qt.h * 0.5) <= radius * radius) {
          this._applyHitToTarget(qt, {
            baseDamage: skill.baseDamage,
            virtues: skill.virtues,
            gear: skill,
            status: { type: 'quench', stacks: 1 }
          });
        }
      }
      return;
    }

    if (id === 'pitch_phial' || def.effectType === 'pitch_zone' || def.effectType === 'zone_pitch') {
      this._sfx('corrode');
      this._spawnPitchZone(cx + p.facing * 95, p.y + p.h, def.duration || 6.5);
      return;
    }

    if (id === 'phalanx_ward' || def.effectType === 'ward_shield' || def.effectType === 'barrier_orbit') {
      this._sfx('parry', { pitch: 0.9 });
      p.wardTimer = def.duration || 5.0;
      this._addFloatingText(cx, p.y - 12, 'WARD', '#8ad6ff', false);
      return;
    }

    // Default / caltrop_scatter
    this._sfx('hit_metal', { pitch: 1.2 });
    this.deployables.push({
      uid: this.nextEntityId++,
      kind: 'caltrops',
      type: 'caltrops',
      x: cx + p.facing * 45,
      y: p.y + p.h - 6,
      radius: 95,
      damage: skill.baseDamage,
      virtues: skill.virtues,
      gear: skill,
      life: def.duration || 8.0,
      tick: 0.1
    });
  };

  GameEngine.prototype._spawnPitchZone = function (x, y, duration) {
    this.deployables.push({
      uid: this.nextEntityId++,
      kind: 'pitch_zone',
      type: 'pitch_zone',
      x: x,
      y: y - 4,
      radius: 95,
      damage: 0,
      virtues: ['temper'],
      gear: null,
      life: duration || 5.5,
      tick: 0.15
    });
  };

  GameEngine.prototype._useFlask = function () {
    var p = this.player;
    if (!p || p.flasks <= 0 || p.hp >= p.maxHp) return;
    p.flasks--;
    var heal = Math.round(p.maxHp * 0.65);
    p.hp = Math.min(p.maxHp, p.hp + heal);
    p.healFlash = 0.55;
    p.invulnTimer = Math.max(p.invulnTimer, 0.35);
    this._sfx('flask');
    this._spawnSparks(p.x + p.w * 0.5, p.y + p.h * 0.5, 16, '#6bffa8', 0, -90);
    this._addFloatingText(p.x + p.w * 0.5, p.y - 14, '+' + heal, '#6bffa8', false);
  };

  // --------------------------------------------------------------------------
  // 6-Stage Damage, Breach/Poise, Statuses & Elemental Reactions Pipeline
  // --------------------------------------------------------------------------
  GameEngine.prototype._applyHitToTarget = function (target, hit) {
    if (!target || target.dead) return;
    var p = this.player;
    var dmg = hit.baseDamage || 15;

    // Tower-Shield Warden frontal block (Backstab, Heavy, Crit, or Bell bypasses!)
    if (target.shieldFront && target.staggerTimer <= 0 && !hit.isHeavy && !hit.breaksShield && !hit.isCrit && !hit.isBackstab) {
      var attackerSide = Math.sign((p.x + p.w * 0.5) - (target.x + target.w * 0.5));
      if (attackerSide !== 0 && attackerSide === target.facing) {
        this._sfx('parry', { pitch: 0.78 });
        this._spawnSparks(target.x + target.w * 0.5 + target.facing * 12, target.y + target.h * 0.45, 10, '#c8d8f0', target.facing * 110, -50);
        this._addFloatingText(target.x + target.w * 0.5, target.y - 10, 'BLOCKED', '#b8c8e0', false);
        p.vx = -target.facing * 120;
        p.recoilX = -target.facing * 5;
        return;
      }
    }

    // Stage 2: Virtue exponential scaling (1.15^(v-1))
    dmg *= this._virtueMultiplier(hit.virtues);

    // Tempered Edge (Glass Cannon) affix: +35% damage dealt
    var glassBonus = this._getAffixBonus(null, 'tempered_edge');
    if (glassBonus > 0) dmg *= (1 + glassBonus);

    // Staggered targets take +25% bonus damage!
    if (target.staggerTimer > 0) dmg *= 1.25;

    // Stage 3: Critical Hit check (with crit_damage / crit_mult_add affix!)
    var isCrit = !!hit.isCrit;
    if (isCrit) {
      var critMult = (hit.critMult || 2.0) + this._getAffixBonus(hit.gear, 'crit_damage');
      dmg *= critMult;
    }

    // Stage 4: Affix & Status synergy multipliers (ALL 6 statuses wired!)
    if (target.statuses.fracture > 0) dmg *= (1 + this._getAffixBonus(hit.gear, 'vs_fractured'));
    if (target.statuses.corrode > 0) dmg *= (1 + this._getAffixBonus(hit.gear, 'vs_corroded') + 0.40);
    if (target.statuses.cinder > 0) dmg *= (1 + this._getAffixBonus(hit.gear, 'vs_cinder'));
    if (target.statuses.quench > 0) dmg *= (1 + this._getAffixBonus(hit.gear, 'vs_quenched'));
    if (target.statuses.pitch > 0) dmg *= (1 + this._getAffixBonus(hit.gear, 'vs_pitch'));
    if (target.statuses.voltaic > 0) dmg *= (1 + this._getAffixBonus(hit.gear, 'vs_voltaic'));

    // Obelisk shield mitigation
    if (target.shieldedByObelisk > 0) {
      dmg *= 0.45;
    }

    // Reaction: Quench + Heavy Impact -> Brittle Shatter!
    var brittleShatter = false;
    if (target.statuses.quench > 0 && (hit.isHeavy || isCrit)) {
      target.statuses.quench = 0;
      dmg *= 1.85;
      brittleShatter = true;
      this._sfx('shatter', { pitch: 1.25 });
      this._spawnSparks(target.x + target.w * 0.5, target.y + target.h * 0.5, 18, '#9cecff', 0, -90);
      this._spawnDebris(target.x + target.w * 0.5, target.y + target.h * 0.5, 7, 'crystal', '#7ad9f5', '#e6fbff', (hit.knockX || 0) * 0.8, -170);
      this._addFloatingText(target.x + target.w * 0.5, target.y - 24, 'SHATTER!', '#9cecff', true);
    }

    var finalDmg = Math.max(1, Math.round(dmg));
    if (!target.isDummy) {
      target.hp -= finalDmg;
      this.runStats.damageDealt += finalDmg;
    } else {
      // Sparring Pillar in Monument Hub: infinite HP, swings & rings on impact!
      target.hp = target.maxHp;
      target.angle = Math.sign(hit.knockX || (p ? p.facing : 1)) * 0.35;
    }

    // Sync white hit-flash + micro-flinch recoil & squash
    target.hurtFlash = 0.14;
    target.hitFlash = 0.14;
    var knockDir = Math.sign(hit.knockX || (p ? p.facing : 1));
    target.recoilX = knockDir * (hit.isHeavy || hit.isFinisher ? 8 : 5);
    target.squashX = 0.86;
    target.squashY = 1.15;

    // Dead Cells Rally recovery
    var pl = this.player;
    if (pl && pl.rallyHp > pl.hp && !target.isDummy) {
      var rallyGain = Math.min(pl.rallyHp - pl.hp, Math.max(2, Math.round(finalDmg * 0.16)));
      if (rallyGain > 0) {
        pl.hp = Math.min(pl.maxHp, pl.hp + rallyGain);
        this._spawnSparks(pl.x + pl.w * 0.5, pl.y + pl.h * 0.5, 4, '#ff9933', 0, -55);
      }
    }

    // Breach / Poise Stagger Accumulation!
    var isBoss = !!target.patterns;
    if (typeof target.maxBreach === 'number' && target.maxBreach > 0) {
      var breachDeal = (hit.baseDamage || 15) * (hit.isHeavy ? 1.55 : 0.9) * (isCrit ? 1.35 : 1.0) * (hit.isFinisher ? 1.5 : 1.0);
      target.breach = (target.breach || 0) + breachDeal;
      target.breachDecayDelay = 2.5;
      if (target.breach >= target.maxBreach) {
        target.breach = 0;
        if (!target.isDummy) {
          target.staggerTimer = Math.max(target.staggerTimer || 0, isBoss ? 1.3 : 1.45);
          if (!isBoss && !target.superArmor) {
            target.state = 'stagger';
            target.telegraphProgress = 0;
            target.parryGlint = false;
          }
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.062);
          this.impactFrameTimer = Math.max(this.impactFrameTimer, 0.028);
          if (this.camera) this.camera.zoom = Math.max(this.camera.zoom || 1.0, 1.048);
          this.slashArcs.push({
            x: target.x + target.w * 0.5,
            y: target.y + target.h * 0.45,
            radius: isBoss ? 86 : 52,
            startAngle: 0,
            endAngle: Math.PI * 2,
            facing: 1,
            style: 'ring',
            color: '#ffd86b',
            life: 0.2,
            maxLife: 0.2
          });
          this._spawnSparks(target.x + target.w * 0.5, target.y + target.h * 0.4, 18, '#ffd86b', 0, -110);
          this._addFloatingText(target.x + target.w * 0.5, target.y - 20, 'STAGGERED!', '#ffd86b', true);
        }
      }
      target.stagger = target.breach;
      target.maxStagger = target.maxBreach;
    }

    if (hit.stagger && !target.isBossUnstaggerable && !target.isDummy) {
      target.staggerTimer = Math.max(target.staggerTimer, hit.stagger);
      if (target.state !== 'stagger' && !isBoss) target.state = 'stagger';
    }
    if (hit.knockX && !isBoss && !target.isDummy && target.aiType !== 'ranged_turret') {
      target.vx = hit.knockX;
    }

    // Stage 5: Apply status & Perk triggers
    if (hit.status && hit.status.type) {
      this._applyStatus(target, hit.status.type, hit.status.stacks || 1, finalDmg);
    }
    if (isCrit && this._hasPerk('white_hot_steel')) {
      this._applyStatus(target, 'cinder', 2, finalDmg);
    }

    // Stage 6: Feedback (hitstop, finisher weight, impact frames, micro-zoom punch, sparks, damage numbers)
    var baseStop = brittleShatter ? 0.078 : (isCrit ? 0.062 : 0.036);
    if (hit.isFinisher) baseStop += 0.028;
    this.hitstopTimer = Math.max(this.hitstopTimer, baseStop);
    if (isCrit || brittleShatter || hit.isFinisher) {
      if (isCrit || brittleShatter) {
        this.impactFrameTimer = Math.max(this.impactFrameTimer, brittleShatter ? 0.045 : 0.036);
      }
      if (this.camera) {
        var z = brittleShatter ? 1.07 : (isCrit ? 1.052 : 1.045);
        this.camera.zoom = Math.max(this.camera.zoom || 1.0, z);
      }
    } else if (this.camera) {
      this.camera.zoom = Math.max(this.camera.zoom || 1.0, 1.018);
    }
    if (this.camera) {
      var kickDir = hit.knockX ? Math.sign(hit.knockX) : (this.player ? this.player.facing : 1);
      var kickMag = brittleShatter ? 12 : (isCrit ? 9.5 : (hit.isFinisher ? 8 : 4.5));
      this.camera.kickX = kickDir * kickMag;
      this.camera.kickY = (isCrit || hit.isFinisher) ? -3.0 : -1.2;
    }
    var shakeAmt = (isCrit ? 7 : 3) + (hit.isFinisher ? 3 : 0);
    this.screenShake = Math.max(this.screenShake, shakeAmt);
    this._sfx(isCrit ? 'crit' : 'hit_metal', {
      pitch: 0.92 + Math.random() * 0.16,
      comboStep: hit.comboStep || 0,
      isFinisher: !!hit.isFinisher
    });
    this._spawnSparks(target.x + target.w * 0.5, target.y + target.h * 0.45, isCrit ? 12 : 6, isCrit ? '#ffd86b' : '#ffffff', (hit.knockX || 0) * 0.6, -60);
    var label = '' + finalDmg + (isCrit ? '!' : '');
    this._addFloatingText(target.x + target.w * 0.5, target.y - 6, label, isCrit ? '#ffd86b' : (hit.isBackstab ? '#ffae52' : '#f2f4f8'), isCrit || hit.isBackstab);

    if (!target.isDummy && target.hp <= 0) {
      this._killTarget(target);
    }
  };

  GameEngine.prototype._applyStatus = function (target, type, stacks, refDmg) {
    if (!target || target.dead) return;
    var st = target.statuses;
    if (type === 'stagger') {
      target.staggerTimer = Math.max(target.staggerTimer, 1.1);
      return;
    }
    if (type === 'fracture') {
      st.fracture += (stacks || 1);
      st.fractureTimer = 6.0;
      if (st.fracture >= 5) {
        // 5x Fracture -> SHATTER BURST! (honors shatter_resonance perk!)
        st.fracture = 0;
        var mastery = 1 + (this.metaSave.upgrades.shatter_mastery || 0) * 0.20;
        var hasRes = this._hasPerk('shatter_resonance');
        var burst = Math.round(Math.max(45, (refDmg || 30) * 2.2) * mastery * (hasRes ? 1.40 : 1.0));
        if (!target.isDummy) target.hp -= burst;
        target.staggerTimer = Math.max(target.staggerTimer, 1.2);
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.065);
        this.screenShake = Math.max(this.screenShake, 10);
        this._sfx('shatter');
        this._spawnSparks(target.x + target.w * 0.5, target.y + target.h * 0.5, 22, '#ffae52', 0, -100);
        this._spawnDebris(target.x + target.w * 0.5, target.y + target.h * 0.5, 6, 'crystal', '#ffae52', '#fff0c4', 0, -160);
        this._addFloatingText(target.x + target.w * 0.5, target.y - 26, 'SHATTER ' + burst + '!', '#ffae52', true);
        if (hasRes) {
          this._spawnFractureSplash(target, 120);
        }
        if (this._getAffixBonus(null, 'shatter_shrapnel') > 0) {
          this._spawnShrapnelBurst(target, Math.round(burst * 0.55));
        }
        if (!target.isDummy && target.hp <= 0) this._killTarget(target);
      }
      return;
    }
    if (type === 'cinder') {
      st.cinder = Math.max(st.cinder, 4.2);
      this._sfx('cinder');
      return;
    }
    if (type === 'pitch') {
      st.pitch = Math.max(st.pitch, 5.5);
      return;
    }
    if (type === 'quench') {
      st.quench = Math.max(st.quench, target.patterns ? 1.2 : 2.6);
      this._sfx('quench');
      return;
    }
    if (type === 'corrode') {
      st.corrode = Math.max(st.corrode, 5.5);
      this._sfx('corrode');
      return;
    }
    if (type === 'voltaic') {
      st.voltaic = Math.max(st.voltaic, 3.5);
      this._triggerVoltaicChain(target, Math.max(12, Math.round((refDmg || 25) * 0.48)));
    }
  };

  GameEngine.prototype._spawnFractureSplash = function (source, radius) {
    var sx = source.x + source.w * 0.5;
    var sy = source.y + source.h * 0.5;
    var targets = this._getAllTargets();
    for (var i = 0; i < targets.length; i++) {
      var t = targets[i];
      if (t.uid === source.uid || t.dead) continue;
      if (distSq(sx, sy, t.x + t.w * 0.5, t.y + t.h * 0.5) <= radius * radius) {
        t.statuses.fracture = Math.min(4, (t.statuses.fracture || 0) + 2);
        t.statuses.fractureTimer = 6.0;
        this._spawnSparks(t.x + t.w * 0.5, t.y + t.h * 0.5, 5, '#ffae52', 0, -40);
      }
    }
  };

  GameEngine.prototype._triggerVoltaicChain = function (source, dmg) {
    var range = (source.inWater || (this.biome && this.biome.hasWater)) ? 340 : 195;
    var sx = source.x + source.w * 0.5;
    var sy = source.y + source.h * 0.5;
    var targets = this._getAllTargets();
    var jumps = 0;
    this._sfx('voltaic');
    for (var i = 0; i < targets.length && jumps < 3; i++) {
      var t = targets[i];
      if (t.uid === source.uid || t.dead) continue;
      if (distSq(sx, sy, t.x + t.w * 0.5, t.y + t.h * 0.5) <= range * range) {
        jumps++;
        if (!t.isDummy) t.hp -= dmg;
        t.hurtFlash = 0.12;
        t.hitFlash = 0.12;
        this._spawnSparks(t.x + t.w * 0.5, t.y + t.h * 0.5, 8, '#66ccff', 0, -40);
        this._addFloatingText(t.x + t.w * 0.5, t.y - 8, '' + dmg, '#66ccff', false);
        if (!t.isDummy && t.hp <= 0) this._killTarget(t);
      }
    }
  };

  GameEngine.prototype._spawnShrapnelBurst = function (source, dmg) {
    var sx = source.x + source.w * 0.5;
    var sy = source.y + source.h * 0.5;
    var targets = this._getAllTargets();
    for (var i = 0; i < targets.length; i++) {
      var t = targets[i];
      if (t.uid === source.uid || t.dead) continue;
      if (distSq(sx, sy, t.x + t.w * 0.5, t.y + t.h * 0.5) <= 150 * 150) {
        if (!t.isDummy) t.hp -= dmg;
        t.hurtFlash = 0.12;
        t.hitFlash = 0.12;
        this._addFloatingText(t.x + t.w * 0.5, t.y - 8, '' + dmg, '#ffae52', false);
        if (!t.isDummy && t.hp <= 0) this._killTarget(t);
      }
    }
  };

  GameEngine.prototype._tickTargetStatuses = function (t, dt) {
    var st = t.statuses;
    if (st.fractureTimer > 0) {
      st.fractureTimer -= dt;
      if (st.fractureTimer <= 0) st.fracture = 0;
    }
    if (st.pitch > 0) st.pitch = Math.max(0, st.pitch - dt);
    if (st.quench > 0) st.quench = Math.max(0, st.quench - dt);
    if (st.voltaic > 0) st.voltaic = Math.max(0, st.voltaic - dt);
    if (st.corrode > 0) st.corrode = Math.max(0, st.corrode - dt);
    if (st.cinder > 0) {
      st.cinder = Math.max(0, st.cinder - dt);
      st.cinderTick -= dt;
      if (st.cinderTick <= 0) {
        st.cinderTick = 0.35;
        var burn = Math.round(9 * this._virtueMultiplier(['temper']));
        var inferno = st.pitch > 0;
        if (inferno) burn *= 2;
        if (!t.isDummy) t.hp -= burn;
        this._spawnSparks(t.x + t.w * 0.5, t.y + 10, inferno ? 5 : 2, inferno ? '#ff4e1a' : '#ff8c3a', 0, -50);
        this._addFloatingText(t.x + t.w * 0.5, t.y - 4, '' + burn + (inferno ? '!' : ''), inferno ? '#ff6a2b' : '#ff9f4d', inferno);
        if (!t.isDummy && t.hp <= 0) this._killTarget(t);
      }
    }
  };

  GameEngine.prototype._killTarget = function (target) {
    if (target.dead || target.isDummy) return;
    target.dead = true;
    var cx = target.x + target.w * 0.5;
    var cy = target.y + target.h * 0.5;
    var isBoss = !!target.patterns;
    this._spawnSparks(cx, cy, isBoss ? 45 : 16, target.color || '#ffd480', 0, -110);
    // Physical bouncing metal_shard debris chunks on every kill!
    this._spawnDebris(cx, cy, isBoss ? 18 : (target.isElite ? 12 : 7), 'metal_shard', target.color || '#8c99ad', '#e6f0ff', (target.vx || 0) * 0.4, -180);
    if (!isBoss) {
      this._sfx('enemy_shatter', { elite: !!target.isElite });
    }

    var p = this.player;
    this.runStats.kills++;
    p.biomeKills = (p.biomeKills || 0) + 1;
    p.killStreak = (p.killStreak || 0) + 1;
    if (p.killStreak > (p.biomeBestStreak || 0)) {
      p.biomeBestStreak = p.killStreak;
    }

    if (p.killStreak === 15) {
      p.emberShards = (p.emberShards || 0) + 15;
      this._emit('toast', { text: '+15 SHARDS', kind: 'gold' });
      this._sfx('virtue');
    } else if (p.killStreak === 30) {
      p.emberShards = (p.emberShards || 0) + 30;
      this._emit('toast', { text: '+30 SHARDS', kind: 'gold' });
      this._sfx('virtue');
    }

    // Dead Cells Rapid-Kill Speed Boost (4 rapid kills -> +32% speed + speed_boost SFX!)
    p.rapidKillWindow = 6.0;
    p.rapidKillCount = (p.rapidKillCount || 0) + 1;
    if (p.rapidKillCount >= 4) {
      var wasActive = p.speedBoostTimer > 0;
      p.speedBoostTimer = 6.8;
      if (!wasActive) {
        this._addFloatingText(p.x + p.w * 0.5, p.y - 26, 'SPEED BOOST', '#5cecff', true);
        this._sfx('speed_boost');
      }
    }

    // Crisp kill confirmation pop (hitstop + micro-zoom) on every enemy defeat
    if (target.isElite) {
      this.impactFrameTimer = Math.max(this.impactFrameTimer, 0.048);
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.078);
      if (this.camera) this.camera.zoom = Math.max(this.camera.zoom || 1.0, 1.075);
      this._addFloatingText(cx, cy - 18, 'ELITE!', '#ff5c72', true);
    } else {
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.032);
      if (this.camera) this.camera.zoom = Math.max(this.camera.zoom || 1.0, 1.032);
    }

    if (p.curseKills > 0) {
      p.curseKills--;
      if (p.curseKills === 0) {
        this._emit('toast', { text: 'CURSE LIFTED', kind: 'info' });
        this._sfx('virtue');
      }
    }

    // Relentless Edge perk: kills reduce skill cooldowns by 1.2s
    if (this._hasPerk('relentless_edge')) {
      p.skillCooldowns[0] = Math.max(0, p.skillCooldowns[0] - 1.2);
      p.skillCooldowns[1] = Math.max(0, p.skillCooldowns[1] - 1.2);
    }

    // Drop Ember Shards & Gilded Marks (honoring Seal Tier shardMult!)
    var sealCfg = this._getSealConfig(this.sealTier);
    var shardMult = sealCfg.shardMult || 1.0;
    var shards = Math.max(1, Math.round((target.shards || target.xpShards || 3) * shardMult));
    var gold = target.gold || 18;
    this.pickups.push({ uid: this.nextEntityId++, kind: 'shard', type: 'shard', value: shards, x: cx - 10, y: cy, vx: -50, vy: -180, life: 30 });
    this.pickups.push({ uid: this.nextEntityId++, kind: 'gold', type: 'gold', value: gold, x: cx + 10, y: cy, vx: 55, vy: -195, life: 30 });

    if (this.boss && target.uid === this.boss.uid) {
      this._onBossDefeated(target);
    }
  };

  GameEngine.prototype._onBossDefeated = function (boss) {
    this.runStats.bossesDefeated++;
    this.fromBoss = true;
    this.hitstopTimer = 0.08;
    this.screenShake = 16;
    this._sfx('boss_phase');
    this._sfx('shatter', { pitch: 0.75 });

    if (boss.id === 'astral_bell_heart') {
      this._emit('victory', {
        trueEnding: true,
        sealTier: this.sealTier,
        flawless: this.runStats.flawlessBoss,
        stats: Object.assign({}, this.runStats),
        shardsBanked: this.player.emberShards
      });
      this.modalOpen = true;
      return;
    }

    if (boss.id === 'edict_champion') {
      var unlockedNewSeal = false;
      if (this.sealTier >= (this.metaSave.maxSealUnlocked || 0) && this.metaSave.maxSealUnlocked < 5) {
        this.metaSave.maxSealUnlocked = this.sealTier + 1;
        unlockedNewSeal = true;
      }
      if (this.sealTier >= 5) {
        this.interactables.push({
          id: 'true_final_gate',
          kind: 'biome_door',
          x: (this.world.cols - 7) * TILE,
          y: (this.world.rows - 3) * TILE,
          label: 'BELL-HEART',
          sublabel: '5S FINAL',
          targetType: 'direct_biome',
          targetBiome: 'astral_bell_heart',
          locked: false,
          used: false
        });
        this._emit('toast', { text: 'BELL-HEART OPEN', kind: 'boss' });
        this._emit('save_request', { reason: 'boss_defeat' });
        return;
      }

      this._emit('victory', {
        trueEnding: false,
        sealTier: this.sealTier,
        unlockedSeal: unlockedNewSeal ? this.metaSave.maxSealUnlocked : null,
        flawless: this.runStats.flawlessBoss,
        stats: Object.assign({}, this.runStats),
        shardsBanked: this.player.emberShards
      });
      this.modalOpen = true;
      return;
    }

    var floorY = (this.world.rows - 3) * TILE;
    this.interactables.push({
      id: 'boss_virtue_reward',
      kind: 'virtue_pick',
      x: Math.floor(this.world.cols * 0.5) * TILE,
      y: floorY,
      label: 'VIRTUE',
      sublabel: 'Boss Reward',
      used: false
    });
    this.interactables.push({
      id: 'boss_exit_gate',
      kind: 'biome_exit',
      x: (this.world.cols - 7) * TILE,
      y: floorY,
      label: 'PASSAGE',
      sublabel: 'Sanctuary',
      targetType: 'transition',
      used: false
    });
    this._emit('toast', {
      text: this.runStats.flawlessBoss ? 'FLAWLESS!' : 'TITAN SHATTERED',
      kind: 'boss'
    });
    this._emit('save_request', { reason: 'boss_defeat' });
  };

  // --------------------------------------------------------------------------
  // Player Damage, Perfect Phase-Dash & Parry Handling
  // --------------------------------------------------------------------------
  GameEngine.prototype._damagePlayer = function (amount, srcX, srcY, sourceKind, attacker) {
    var p = this.player;
    if (!p || p.state === 'SHATTERED') return false;

    // Perfect Phase-Dash check!
    if (p.perfectPhaseWindow > 0 && sourceKind !== 'spike') {
      p.perfectPhaseWindow = 0;
      p.riposteTimer = 4.0;
      p.perfectPhaseRing = 0.45;
      p.perfectPhaseTimer = 0.45;
      this.slowMoTimer = 0.18;
      this.runStats.perfectPhases++;
      if (p.skillCooldowns) {
        p.skillCooldowns[0] = Math.max(0, (p.skillCooldowns[0] || 0) - 1.0);
        p.skillCooldowns[1] = Math.max(0, (p.skillCooldowns[1] || 0) - 1.0);
      }
      if (this.camera) this.camera.zoom = Math.max(this.camera.zoom || 1.0, 1.055);
      this._sfx('perfect_dash');
      this.slashArcs.push({
        x: p.x + p.w * 0.5,
        y: p.y + p.h * 0.5,
        radius: 62,
        startAngle: 0,
        endAngle: Math.PI * 2,
        facing: 1,
        style: 'ring',
        color: '#8ce8ff',
        life: 0.22,
        maxLife: 0.22
      });
      this._spawnSparks(p.x + p.w * 0.5, p.y + p.h * 0.5, 20, '#8ce8ff', 0, -60);
      this._addFloatingText(p.x + p.w * 0.5, p.y - 18, 'PERFECT PHASE!', '#8ce8ff', true);
      if (this._hasPerk('unbroken_temper')) {
        var pHeal = Math.max(4, Math.round(p.maxHp * 0.04));
        p.hp = Math.min(p.maxHp, p.hp + pHeal);
      }
      return false;
    }

    if (p.invulnTimer > 0) return false;

    // Shield Parry check!
    if (p.parryTimer > 0 && sourceKind !== 'spike') {
      p.parryTimer = 0;
      p.invulnTimer = 0.35;
      p.riposteTimer = 4.0;
      this.runStats.parries++;
      this.hitstopTimer = 0.075;
      this.impactFrameTimer = 0.045;
      this.slowMoTimer = Math.max(this.slowMoTimer || 0, 0.14);
      if (p.skillCooldowns) {
        p.skillCooldowns[0] = Math.max(0, (p.skillCooldowns[0] || 0) - 1.5);
        p.skillCooldowns[1] = Math.max(0, (p.skillCooldowns[1] || 0) - 1.5);
      }
      if (this.camera) this.camera.zoom = Math.max(this.camera.zoom || 1.0, 1.068);
      this.screenShake = 10;
      this._sfx('parry');
      this.slashArcs.push({
        x: p.x + p.w * 0.5 + p.facing * 14,
        y: p.y + p.h * 0.45,
        radius: 64,
        startAngle: 0,
        endAngle: Math.PI * 2,
        facing: 1,
        style: 'ring',
        color: '#ffd86b',
        life: 0.22,
        maxLife: 0.22
      });
      this._spawnSparks(p.x + p.w * 0.5 + p.facing * 20, p.y + p.h * 0.4, 22, '#ffd86b', p.facing * 165, -70);
      this._addFloatingText(p.x + p.w * 0.5, p.y - 18, 'PARRY!', '#ffd86b', true);

      if (attacker && !attacker.dead) {
        // Parrying halts siege wheels and staggers enemies cleanly!
        attacker.vx = -Math.sign(attacker.vx || attacker.facing) * 140;
        this._applyHitToTarget(attacker, {
          baseDamage: (p.secondary ? p.secondary.baseDamage : 24) * 2.5,
          virtues: ['bastion'],
          gear: p.secondary,
          isCrit: true,
          breaksShield: true,
          stagger: 1.75,
          status: p.secondary && p.secondary.id === 'frost_buckler' ? { type: 'quench', stacks: 2 } : null
        });
      }
      if (this._hasPerk('unbroken_temper')) {
        var heal = Math.max(4, Math.round(p.maxHp * 0.04));
        p.hp = Math.min(p.maxHp, p.hp + heal);
      }
      if (this._getAffixBonus(null, 'parry_voltaic') > 0 && attacker) {
        this._triggerVoltaicChain(attacker, 35);
      }
      return false;
    }

    // Apply assist damage slider, Iron Resolve (-10%), Tempered Edge (+15%), Ward & Block
    var dmg = amount * (this.settings.enemyDamageScale || 1.0);
    if (this._hasPerk('iron_resolve')) dmg *= 0.90;
    if (this._getAffixBonus(null, 'tempered_edge') > 0) dmg *= 1.15;
    if (p.wardTimer > 0) dmg *= 0.5;
    if (p.blockTimer > 0) dmg *= 0.35;
    dmg = Math.max(1, Math.round(dmg));

    // Curse: any hit while cursed is fatal!
    if (p.curseKills > 0) {
      dmg = p.hp;
    }

    // Dead Cells Rally pool
    if (p.curseKills <= 0) {
      p.rallyHp = Math.max(p.rallyHp || 0, p.hp);
      p.rallyTimer = 3.2;
    }

    p.hp -= dmg;
    p.killStreak = 0;
    p.biomeHitTaken = true;
    p.invulnTimer = 0.72;
    p.hurtFlash = 0.25;
    p.hitFlash = 0.25;
    p.noHitTimer = 0;
    p.recoilX = Math.sign((p.x + p.w * 0.5) - (srcX || p.x) || -p.facing) * 7;
    p.squashX = 1.18;
    p.squashY = 0.84;
    this.hitFlash = 0.45;
    this.screenShake = Math.max(this.screenShake, 9);
    this.runStats.flawlessBoss = false;
    this._sfx('hurt');
    this._addFloatingText(p.x + p.w * 0.5, p.y - 12, '-' + dmg, '#ff5c5c', true);

    if (this._hasPerk('vengeance_surge')) {
      p.vengeanceTimer = 6.0;
    }

    if (p.hp <= 0) {
      if (this._hasPerk('second_quench') && !p.secondQuenchUsed && p.curseKills <= 0) {
        p.secondQuenchUsed = true;
        p.hp = Math.max(1, Math.round(p.maxHp * 0.25));
        p.invulnTimer = 1.6;
        this._sfx('quench');
        this._addFloatingText(p.x + p.w * 0.5, p.y - 24, 'SECOND QUENCH!', '#9cecff', true);
        return true;
      }

      // Souls-Style Blackout Death: everything goes pitch black EXCEPT the sword, which keeps its velocity until it stops!
      p.hp = 0;
      p.state = 'SHATTERED';
      p.deathFade = 0.01;
      p.deathElapsed = 0;
      // Preserve live momentum (if standing almost still, give a subtle knockback drift away from the blow)
      if (Math.abs(p.vx) < 28 && Math.abs(p.vy) < 28) {
        var kDir = (srcX !== undefined && srcX !== null) ? (p.x + p.w * 0.5 >= srcX ? 1 : -1) : -p.facing;
        p.vx = kDir * 145;
        p.vy = -110;
      } else if (p.onGround && p.vy >= 0) {
        p.vy = Math.min(p.vy, -85);
      }
      p.deathSpinVel = (p.vx >= 0 ? 1 : -1) * clamp(Math.abs(p.vx) * 0.022, 1.8, 7.2);
      this.deathSeqTimer = 1.45;
      this.slowMoTimer = 1.65;
      this.hitstopTimer = 0.08;
      this.impactFrameTimer = 0.06;
      this.screenShake = 11;
      this.hitFlash = 0.25;
      if (this.camera) this.camera.zoom = 1.12;
      this._sfx('shatter', { pitch: 0.68 });
      this._sfx('boss_bell', { pitch: 0.85 });
      this._sfx('death');
      var dcx = p.x + p.w * 0.5;
      var dcy = p.y + p.h * 0.5;
      this._spawnDebris(dcx, dcy, 8, 'metal_shard', '#b8c4d4', '#ffffff', 0, -210);
      this.pendingRunEnd = {
        biome: this.biome ? this.biome.name : 'Citadel',
        sealTier: this.sealTier,
        lostShards: p.emberShards,
        stats: Object.assign({}, this.runStats)
      };
      this._emit('death_start', this.pendingRunEnd);
    }
    return true;
  };

  GameEngine.prototype._checkDashShock = function (p) {
    var targets = this._getAllTargets();
    for (var i = 0; i < targets.length; i++) {
      var t = targets[i];
      if (rectOverlap(p.x - 8, p.y, p.w + 16, p.h, t.x, t.y, t.w, t.h) && t.statuses.voltaic <= 0) {
        this._applyStatus(t, 'voltaic', 1, 28);
      }
    }
  };

  GameEngine.prototype._checkShieldParryProjectiles = function () {
    var p = this.player;
    var sx = p.x + p.w * 0.5 + p.facing * 26;
    var sy = p.y + p.h * 0.45;
    for (var i = 0; i < this.projectiles.length; i++) {
      var pr = this.projectiles[i];
      if (pr.fromPlayer) continue;
      if (distSq(sx, sy, pr.x, pr.y) <= 46 * 46) {
        pr.fromPlayer = true;
        pr.vx = -pr.vx * 1.5;
        pr.vy = -pr.vy * 1.2;
        pr.damage = Math.round(pr.damage * 2.4);
        pr.color = '#ffd86b';
        p.riposteTimer = 4.0;
        this.runStats.parries++;
        this.hitstopTimer = 0.055;
        this._sfx('parry');
        this._addFloatingText(pr.x, pr.y - 12, 'REFLECT!', '#ffd86b', true);
      }
    }
  };

  // --------------------------------------------------------------------------
  // Enemy AI & Physics (All 8 Non-Living Archetypes + Sparring Pillar)
  // --------------------------------------------------------------------------
  GameEngine.prototype._isDoorBlockingSegment = function (x1, x2, y) {
    if (!this.doors || !this.doors.length) return false;
    var lo = Math.min(x1, x2);
    var hi = Math.max(x1, x2);
    for (var i = 0; i < this.doors.length; i++) {
      var d = this.doors[i];
      if (d.state !== 'closed') continue;
      if (d.x + d.w > lo && d.x < hi && y >= d.y - 16 && y <= d.y + d.h + 16) {
        return true;
      }
    }
    return false;
  };

  GameEngine.prototype._updateEnemies = function (dt) {
    var p = this.player;
    var px = p.x + p.w * 0.5;
    var py = p.y + p.h * 0.5;

    for (var i = 0; i < this.enemies.length; i++) {
      var e = this.enemies[i];
      if (e.dead) continue;

      if (e.hurtFlash > 0) e.hurtFlash = Math.max(0, e.hurtFlash - dt);
      e.hitFlash = e.hurtFlash; // Keep renderer alias synced!
      e.squashX = lerp(e.squashX || 1, 1.0, Math.min(1, dt * 14));
      e.squashY = lerp(e.squashY || 1, 1.0, Math.min(1, dt * 14));
      e.recoilX = lerp(e.recoilX || 0, 0, Math.min(1, dt * 16));
      e.recoilY = lerp(e.recoilY || 0, 0, Math.min(1, dt * 16));

      // Decay lungeTrail afterimages
      if (e.lungeTrail && e.lungeTrail.length) {
        for (var ti = e.lungeTrail.length - 1; ti >= 0; ti--) {
          e.lungeTrail[ti].alpha -= dt * 5.0;
          if (e.lungeTrail[ti].alpha <= 0) e.lungeTrail.splice(ti, 1);
        }
      }

      // Breach / Poise gradual decay after 2.5s without hits
      if (e.breachDecayDelay > 0) {
        e.breachDecayDelay -= dt;
      } else if (e.breach > 0) {
        e.breach = Math.max(0, e.breach - 8 * dt);
      }
      e.stagger = e.breach || 0;
      e.maxStagger = e.maxBreach || 45;

      // Hub Iron Sparring Pillar: springs upright cleanly, never moves or attacks
      if (e.isDummy) {
        e.angle = lerp(e.angle || 0, 0, Math.min(1, dt * 10));
        this._tickTargetStatuses(e, dt);
        continue;
      }

      if (e.cooldownTimer > 0) e.cooldownTimer -= dt;
      if (e.shieldedByObelisk > 0) e.shieldedByObelisk = Math.max(0, e.shieldedByObelisk - dt);
      this._tickTargetStatuses(e, dt);
      if (e.dead) continue;

      // Frozen by Quench or Staggered
      if (e.statuses.quench > 0 || e.staggerTimer > 0) {
        if (e.staggerTimer > 0) e.staggerTimer = Math.max(0, e.staggerTimer - dt);
        e.telegraphProgress = 0;
        e.parryGlint = false;
        e.superArmor = false;
        e.vx *= 0.85;
        this._moveEnemy(e, dt);
        if (e.staggerTimer <= 0 && e.state === 'stagger') e.state = 'chase';
        continue;
      }

      var ex = e.x + e.w * 0.5;
      var ey = e.y + e.h * 0.5;
      var dx = px - ex;
      var dy = py - ey;
      var dist = Math.sqrt(dx * dx + dy * dy);
      var slowMult = e.statuses.pitch > 0 ? 0.65 : 1.0;

      // Sleep far-away enemies for smooth 60fps
      if (dist > 820) continue;

      var doorBlocked = this._isDoorBlockingSegment(ex, px, ey);

      if (e.state === 'telegraph') {
        e.vx *= 0.82;
        e.stateTimer -= dt;
        var tProg = clamp(1 - e.stateTimer / Math.max(0.05, e.telegraphMax || e.telegraphDur || 0.45), 0, 1);
        e.telegraphProgress = tProg;
        e.parryGlint = tProg >= 0.72;
        e.recoilX = -e.facing * 7 * tProg;

        // Per-archetype telegraph choreography
        if (e.aiType === 'ranged_turret') {
          if (tProg < 0.80) e.aimAngle = Math.atan2(dy, dx);
        } else if (e.aiType === 'wheel_roller') {
          e.angle = (e.angle || 0) + dt * 18 * e.facing;
          if (Math.random() < 0.4) {
            this._spawnSparks(ex, e.y + e.h - 2, 1, '#ff9c42', -e.facing * 120, -40);
          }
        } else if (e.aiType === 'hover_censer') {
          e.angle = -e.facing * 0.55 * tProg;
        }

        if (e.stateTimer <= 0) {
          e.state = 'attack';
          e.attackFired = false;
          e.attackStep = 0;
          e.telegraphProgress = 0;
          e.parryGlint = false;
          e.attackDur = e.aiType === 'wheel_roller' ? 0.75 : (e.aiType === 'fast_flurry' ? 0.36 : 0.26);
          e.stateTimer = e.attackDur;
          e.superArmor = (e.aiType === 'shielded' || e.isElite);
        }
      } else if (e.state === 'attack') {
        e.attackProgress = clamp(1 - e.stateTimer / Math.max(0.05, e.attackDur || 0.26), 0, 1);
        this._executeEnemyAttack(e, dx, dy, dist, slowMult, dt);
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) {
          e.state = 'recover';
          e.stateTimer = 0.32;
          e.attackProgress = 0;
          e.superArmor = false;
          e.cooldownTimer = e.attackCooldown;
        }
      } else if (e.state === 'recover') {
        e.vx *= 0.85;
        e.angle = lerp(e.angle || 0, 0, Math.min(1, dt * 8));
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) e.state = 'chase';
      } else {
        e.telegraphProgress = 0;
        e.parryGlint = false;
        e.superArmor = false;
        // Patrol / Chase (closed doors block aggro sightline so enemies wait for ambush!)
        if (!doorBlocked && dist < 440 && Math.abs(dy) < 240) {
          e.state = 'chase';
          e.facing = dx >= 0 ? 1 : -1;
          if (e.aiType === 'ranged_turret') {
            e.aimAngle = Math.atan2(dy, dx);
          }

          if (dist <= e.range && e.cooldownTimer <= 0) {
            e.state = 'telegraph';
            e.telegraphMax = e.telegraphDur || 0.45;
            e.stateTimer = e.telegraphMax;
            e.vx = 0;
          } else if (e.aiType !== 'ranged_turret') {
            var desiredVx = e.facing * e.speed * slowMult;
            if (e.aiType === 'hover_censer' || e.aiType === 'support_obelisk') {
              var keepDist = e.aiType === 'support_obelisk' ? 200 : 140;
              var dirMove = dist < keepDist * 0.7 ? -e.facing : (dist > keepDist * 1.2 ? e.facing : 0);
              e.vx = lerp(e.vx, dirMove * e.speed * 0.85 * slowMult, Math.min(1, dt * 4));
              var hoverY = (e.homeY || e.y) + Math.sin(this.time * 3 + e.uid) * 14;
              e.vy = (hoverY - e.y) * 3.5;
            } else {
              e.vx = desiredVx;
            }
          }
        } else {
          e.state = 'patrol';
          e.stateTimer -= dt;
          if (e.stateTimer <= 0) {
            e.patrolDir = -e.patrolDir;
            e.stateTimer = 1.8 + (e.uid % 3) * 0.5;
          }
          e.facing = e.patrolDir;
          e.vx = e.aiType === 'ranged_turret' ? 0 : e.patrolDir * e.speed * 0.45 * slowMult;
          if (e.aiType === 'hover_censer' || e.aiType === 'support_obelisk') {
            e.vy = Math.sin(this.time * 2.4 + e.uid) * 28;
          }
        }
      }

      // Obelisk passive shield tether maintenance
      if (e.aiType === 'support_obelisk') {
        var bestAlly = null;
        var bestD2 = 300 * 300;
        for (var ai = 0; ai < this.enemies.length; ai++) {
          var al = this.enemies[ai];
          if (!al.dead && !al.isDummy && al.uid !== e.uid) {
            var d2 = distSq(ex, ey, al.x + al.w * 0.5, al.y + al.h * 0.5);
            if (d2 < bestD2) { bestD2 = d2; bestAlly = al; }
          }
        }
        e.shieldLinkUid = bestAlly ? bestAlly.uid : null;
      }

      this._moveEnemy(e, dt);
      e.inWater = this._isTileTypeAt(e.x + e.w * 0.5, e.y + e.h - 4, T_WATER);
    }
  };

  GameEngine.prototype._executeEnemyAttack = function (e, dx, dy, dist, slowMult, dt) {
    var p = this.player;
    var ex = e.x + e.w * 0.5;
    var ey = e.y + e.h * 0.5;

    // 1. Pendulum Turret (tracks & locks aimAngle, fires parryable bolt)
    if (e.aiType === 'ranged_turret') {
      if (!e.attackFired) {
        e.attackFired = true;
        var ang = typeof e.aimAngle === 'number' ? e.aimAngle : Math.atan2(dy, dx);
        e.recoilX = -Math.cos(ang) * 6;
        this.projectiles.push({
          uid: this.nextEntityId++,
          fromPlayer: false,
          kind: 'turret_bolt',
          x: ex + Math.cos(ang) * 14,
          y: ey + Math.sin(ang) * 14,
          vx: Math.cos(ang) * 440,
          vy: Math.sin(ang) * 440,
          r: 6,
          damage: e.damage,
          life: 2.2,
          color: '#ff964f'
        });
        this._sfx('slash', { pitch: 1.4 });
      }
      return;
    }

    // 2. Chained Censer (hovers & lobs parabolic gravity Cinder bomb!)
    if (e.aiType === 'hover_censer') {
      if (!e.attackFired) {
        e.attackFired = true;
        e.angle = e.facing * 0.65;
        this.projectiles.push({
          uid: this.nextEntityId++,
          fromPlayer: false,
          kind: 'cinder_orb',
          x: ex,
          y: ey + 8,
          vx: clamp(dx * 1.15, -240, 240),
          vy: -210,
          gravity: 650,
          r: 8,
          damage: e.damage,
          life: 2.2,
          color: '#ff6a2b'
        });
        this._sfx('cinder', { pitch: 1.1 });
      }
      return;
    }

    // 3. Monolith Obelisk (tethers shieldLinkUid + shields allies + 6-way slow astral orbs)
    if (e.aiType === 'support_obelisk') {
      if (!e.attackFired) {
        e.attackFired = true;
        for (var j = 0; j < this.enemies.length; j++) {
          var ally = this.enemies[j];
          if (!ally.dead && !ally.isDummy && ally.uid !== e.uid && distSq(ex, ey, ally.x, ally.y) < 300 * 300) {
            ally.shieldedByObelisk = 3.5;
            e.shieldLinkUid = ally.uid;
          }
        }
        for (var k = 0; k < 6; k++) {
          var a = k * (Math.PI / 3) + 0.25;
          this.projectiles.push({
            uid: this.nextEntityId++,
            fromPlayer: false,
            kind: 'obelisk_orb',
            x: ex,
            y: ey,
            vx: Math.cos(a) * 215,
            vy: Math.sin(a) * 215,
            r: 7,
            damage: e.damage,
            life: 2.4,
            color: '#b088ff'
          });
        }
        this._sfx('voltaic', { pitch: 0.85 });
      }
      return;
    }

    // 4. Twin Sabers (2-hit rapid flurry with visible crimson slashArcs!)
    if (e.aiType === 'fast_flurry') {
      var hit1 = !e.attackFired;
      var hit2 = (e.attackStep === 1 && e.attackProgress >= 0.50);
      if (hit1 || hit2) {
        e.attackFired = true;
        e.attackStep = hit1 ? 1 : 2;
        e.vx = e.facing * 260 * slowMult;
        e.squashX = 1.24;
        e.squashY = 0.82;
        this._sfx('slash', { pitch: hit1 ? 1.15 : 1.32 });
        this.slashArcs.push({
          x: ex + e.facing * 12,
          y: ey,
          radius: 48,
          startAngle: hit1 ? -1.1 : 1.1,
          endAngle: hit1 ? 1.1 : -1.1,
          facing: e.facing,
          style: 'arc',
          color: '#ff4b64',
          life: 0.14,
          maxLife: 0.14
        });
      }
      var fReach = 54;
      var fHx = e.facing > 0 ? e.x + e.w * 0.4 : e.x + e.w * 0.6 - fReach;
      if (rectOverlap(fHx, e.y - 4, fReach, e.h + 8, p.x, p.y, p.w, p.h)) {
        this._damagePlayer(e.damage, ex, ey, 'melee', e);
      }
      return;
    }

    // 5. Rolling Siege-Wheel (high-speed bouncing roll with spin angle!)
    if (e.aiType === 'wheel_roller') {
      if (!e.attackFired) {
        e.attackFired = true;
        e.vx = e.facing * 380 * slowMult;
        this._sfx('heavy_slash', { pitch: 0.72 });
      }
      e.angle = (e.angle || 0) + (e.vx * (dt || FIXED_DT)) / 14;
      if (Math.random() < 0.45) {
        e.lungeTrail.push({ x: e.x, y: e.y, alpha: 0.55 });
        if (e.lungeTrail.length > 4) e.lungeTrail.shift();
      }
      if (rectOverlap(e.x - 4, e.y, e.w + 8, e.h, p.x, p.y, p.w, p.h)) {
        this._damagePlayer(e.damage, ex, ey, 'melee', e);
      }
      return;
    }

    // 6. Thrusting Lance (fast horizontal pierce charge with lungeTrail & 96px reach!)
    if (e.aiType === 'lance_charge') {
      if (!e.attackFired) {
        e.attackFired = true;
        e.vx = e.facing * 420 * slowMult;
        e.squashX = 1.28;
        e.squashY = 0.80;
        this._sfx('heavy_slash', { pitch: 0.95 });
        this.slashArcs.push({
          x: ex + e.facing * 14,
          y: ey,
          radius: 86,
          startAngle: 0,
          endAngle: 0,
          facing: e.facing,
          style: 'thrust',
          color: '#ffd06b',
          life: 0.16,
          maxLife: 0.16
        });
      }
      if (Math.random() < 0.6) {
        e.lungeTrail.push({ x: e.x, y: e.y, alpha: 0.55 });
        if (e.lungeTrail.length > 4) e.lungeTrail.shift();
      }
      var lReach = 92;
      var lHx = e.facing > 0 ? e.x + e.w * 0.4 : e.x + e.w * 0.6 - lReach;
      if (rectOverlap(lHx, e.y + 4, lReach, e.h - 8, p.x, p.y, p.w, p.h)) {
        this._damagePlayer(e.damage, ex, ey, 'melee', e);
      }
      return;
    }

    // 7 & 8. Errant Halberd & Shield Warden (Fair directional front melee hitbox!)
    if (!e.attackFired) {
      e.attackFired = true;
      e.vx = e.facing * (e.aiType === 'shielded' ? 190 : 230) * slowMult;
      e.squashX = 1.20;
      e.squashY = 0.86;
      this._sfx(e.aiType === 'shielded' ? 'heavy_slash' : 'slash', { pitch: 0.78 });
      this.slashArcs.push({
        x: ex + e.facing * 10,
        y: ey,
        radius: e.aiType === 'shielded' ? 56 : 64,
        startAngle: -1.15,
        endAngle: 1.15,
        facing: e.facing,
        style: e.aiType === 'shielded' ? 'cleave' : 'arc',
        color: e.aiType === 'shielded' ? '#ffd06b' : '#d8e4f5',
        life: 0.16,
        maxLife: 0.16
      });
    }

    var mReach = e.aiType === 'shielded' ? 58 : 66;
    var mHx = e.facing > 0 ? e.x + e.w * 0.4 : e.x + e.w * 0.6 - mReach;
    if (rectOverlap(mHx, e.y - 4, mReach, e.h + 8, p.x, p.y, p.w, p.h)) {
      this._damagePlayer(e.damage, ex, ey, 'melee', e);
    }
  };

  GameEngine.prototype._moveEnemy = function (e, dt) {
    var hover = e.aiType === 'hover_censer' || e.aiType === 'support_obelisk' || e.aiType === 'ranged_turret';
    if (!hover) {
      e.vy = Math.min(680, e.vy + 1450 * dt);
    }

    var nextX = e.x + e.vx * dt;
    nextX = clamp(nextX, TILE * 2, this.world.width - TILE * 2 - e.w);
    var hitWall = false;
    if (e.vx > 0 && this._isSolidAt(nextX + e.w, e.y + e.h * 0.5)) {
      hitWall = true;
      e.patrolDir = -1;
    } else if (e.vx < 0 && this._isSolidAt(nextX, e.y + e.h * 0.5)) {
      hitWall = true;
      e.patrolDir = 1;
    }

    // Closed doors block enemy movement
    if (!hitWall && this.doors && this.doors.length) {
      for (var di = 0; di < this.doors.length; di++) {
        var dr = this.doors[di];
        if (dr.state !== 'closed') continue;
        if (rectOverlap(nextX, e.y, e.w, e.h, dr.x, dr.y, dr.w, dr.h)) {
          hitWall = true;
          e.patrolDir = -e.patrolDir;
          break;
        }
      }
    }

    if (hitWall) {
      if (e.aiType === 'wheel_roller') {
        e.vx = -e.vx * 0.85;
        e.facing = e.vx >= 0 ? 1 : -1;
        e.squashX = 0.74;
        e.squashY = 1.30;
        this._sfx('hit_metal', { pitch: 0.7 });
      } else {
        e.vx = 0;
      }
    } else {
      e.x = nextX;
    }

    e.y += e.vy * dt;
    if (!hover && e.vy >= 0) {
      var row = Math.floor((e.y + e.h) / TILE);
      var col = Math.floor((e.x + e.w * 0.5) / TILE);
      var t = this._tileAt(col, row);
      if (t === T_SOLID || t === T_PLATFORM || t === T_BREAKABLE) {
        e.y = row * TILE - e.h;
        e.vy = 0;
        e.onGround = true;
      }
    }
    e.y = clamp(e.y, TILE * 2, this.world.height - TILE * 2 - e.h);
  };

  // --------------------------------------------------------------------------
  // Multi-Phase Boss AI (ALL 20 Patterns Across All 5 Architectural Titans!)
  // --------------------------------------------------------------------------
  GameEngine.prototype._getBossTelegraphKind = function (pat) {
    if (pat === 'pendulum_sweep' || pat === 'piston_charge' || pat === 'mirror_dash_slash' || pat === 'rail_charge' || pat === 'rival_dash') return 'charge';
    if (pat === 'solar_beam_sweep' || pat === 'astrolabe_crossfire' || pat === 'light_beams' || pat === 'star_beams') return 'beam';
    if (pat === 'sonic_rings' || pat === 'ring_collapse' || pat === 'gravity_pulse' || pat === 'parry_counter' || pat === 'astral_toll_rings') return 'ring';
    return 'slam';
  };

  GameEngine.prototype._updateBoss = function (dt) {
    var b = this.boss;
    var p = this.player;
    if (b.hurtFlash > 0) b.hurtFlash = Math.max(0, b.hurtFlash - dt);
    b.hitFlash = b.hurtFlash; // Keep renderer alias synced!
    b.squashX = lerp(b.squashX || 1, 1.0, Math.min(1, dt * 12));
    b.squashY = lerp(b.squashY || 1, 1.0, Math.min(1, dt * 12));
    b.recoilX = lerp(b.recoilX || 0, 0, Math.min(1, dt * 14));
    b.recoilY = lerp(b.recoilY || 0, 0, Math.min(1, dt * 14));
    if (b.lungeTrail && b.lungeTrail.length) {
      for (var ti = b.lungeTrail.length - 1; ti >= 0; ti--) {
        b.lungeTrail[ti].alpha -= dt * 4.5;
        if (b.lungeTrail[ti].alpha <= 0) b.lungeTrail.splice(ti, 1);
      }
    }
    if (b.breachDecayDelay > 0) b.breachDecayDelay -= dt;
    else if (b.breach > 0) b.breach = Math.max(0, b.breach - 18 * dt);
    b.stagger = b.breach || 0;
    b.maxStagger = b.maxBreach || 460;

    this._tickTargetStatuses(b, dt);
    if (b.dead) return;

    // 0.8s boss entrance beat before combat opens
    if (this.bossIntroTimer > 0) return;

    // Phase escalation with brief phase-break + radial shockwave burst!
    var hpPct = b.hp / b.maxHp;
    if (b.maxPhases >= 3 && hpPct <= 0.34 && b.phase < 3) {
      b.phase = 3;
      b.staggerTimer = 0.65;
      b.parryStance = false;
      b.state = 'recover';
      b.stateTimer = 0.45;
      this._sfx('boss_phase');
      this.screenShake = 15;
      this._spawnSparks(b.x + b.w * 0.5, b.y + b.h * 0.5, 32, b.color, 0, -120);
      this.slashArcs.push({
        x: b.x + b.w * 0.5, y: b.y + b.h * 0.5, radius: 135, startAngle: 0, endAngle: Math.PI * 2,
        facing: 1, style: 'ring', color: '#ff4a58', life: 0.35, maxLife: 0.35, crit: true
      });
      this._emit('toast', { text: 'PHASE III — ENRAGED', kind: 'boss' });
    } else if (hpPct <= 0.60 && b.phase < 2) {
      b.phase = 2;
      b.staggerTimer = 0.60;
      b.parryStance = false;
      b.state = 'recover';
      b.stateTimer = 0.45;
      this._sfx('boss_phase');
      this.screenShake = 13;
      this._spawnSparks(b.x + b.w * 0.5, b.y + b.h * 0.5, 24, b.color, 0, -95);
      this.slashArcs.push({
        x: b.x + b.w * 0.5, y: b.y + b.h * 0.5, radius: 115, startAngle: 0, endAngle: Math.PI * 2,
        facing: 1, style: 'ring', color: b.color || '#f5c542', life: 0.32, maxLife: 0.32, crit: true
      });
      this._emit('toast', { text: 'PHASE II', kind: 'boss' });
    }

    if (b.staggerTimer > 0) {
      b.staggerTimer = Math.max(0, b.staggerTimer - dt);
      b.vx *= 0.85;
      b.parryStance = false;
      b.telegraphProgress = 0;
      b.parryGlint = false;
      return;
    }

    var bx = b.x + b.w * 0.5;
    var by = b.y + b.h * 0.5;
    var px = p.x + p.w * 0.5;
    var py = p.y + p.h * 0.5;
    var pace = b.phase === 3 ? 1.62 : (b.phase === 2 ? 1.36 : 1.12);

    b.stateTimer -= dt * pace;

    if (b.state === 'idle') {
      b.facing = px < bx ? -1 : 1;
      b.parryStance = false;
      var targetX = clamp(px + (bx > px ? 185 : -185), TILE * 5, this.world.width - TILE * 8 - b.w);
      b.x = lerp(b.x, targetX, dt * 2.1 * pace);
      if (!b.grounded) {
        b.y = lerp(b.y, b.homeY + Math.sin(this.time * 2.6) * 18, dt * 3.4);
      } else {
        b.y = lerp(b.y, b.homeY, dt * 8);
      }

      if (b.stateTimer <= 0) {
        b.activePattern = b.patterns[b.patternIndex % b.patterns.length];
        b.patternIndex++;
        b.state = 'telegraph';
        b.telegraphMax = b.activePattern === 'parry_counter' ? 0.30 : 0.50;
        b.stateTimer = b.telegraphMax;
        b.telegraphTimer = b.telegraphMax;
        b.attackFired = false;
        b.attackStep = 0;
        b.aimAngle = Math.atan2(py - by, px - bx);
        this._sfx('boss_telegraph', { kind: this._getBossTelegraphKind(b.activePattern) });
      }
    } else if (b.state === 'telegraph') {
      b.telegraphTimer = Math.max(0, b.stateTimer);
      b.telegraphProgress = clamp(1 - b.stateTimer / Math.max(0.05, b.telegraphMax || 0.62), 0, 1);
      b.parryGlint = b.telegraphProgress >= 0.72;
      if (b.telegraphProgress < 0.75) {
        b.aimAngle = Math.atan2(py - by, px - bx);
      }
      if (b.stateTimer <= 0) {
        b.state = 'attack';
        b.telegraphProgress = 0;
        b.parryGlint = false;
        b.attackDur = (b.activePattern === 'fracture_crescendo' || b.activePattern === 'solar_beam_sweep') ? 1.1 : 0.78;
        b.stateTimer = b.attackDur;
      }
    } else if (b.state === 'attack') {
      b.attackProgress = clamp(1 - b.stateTimer / Math.max(0.05, b.attackDur || 0.78), 0, 1);
      this._executeBossPattern(b, bx, by, px, py, dt);
      if (b.stateTimer <= 0) {
        b.state = 'recover';
        b.parryStance = false;
        b.attackProgress = 0;
        // Fracture Crescendo ends in a generous 1.4s expose window!
        if (b.activePattern === 'fracture_crescendo') {
          b.staggerTimer = 1.4;
          b.stateTimer = 0.5;
        } else {
          b.stateTimer = 0.72;
        }
      }
    } else if (b.state === 'recover') {
      b.vx *= 0.85;
      b.y = lerp(b.y, b.homeY, dt * 4.0);
      b.angle = lerp(b.angle || 0, 0, Math.min(1, dt * 6));
      if (b.stateTimer <= 0) {
        b.state = 'idle';
        b.stateTimer = 0.82;
      }
    }

    // Contact hazard during active charge/slam patterns
    if (b.state === 'attack' && !b.parryStance && rectOverlap(b.x + 8, b.y + 8, b.w - 16, b.h - 16, p.x, p.y, p.w, p.h)) {
      this._damagePlayer(b.damage, bx, by, 'boss_contact', b);
    }
  };

  GameEngine.prototype._executeBossPattern = function (b, bx, by, px, py, dt) {
    var pat = b.activePattern || 'bell_slam_wave';
    var floorY = (this.world.rows - 3) * TILE;
    var p = this.player;

    // --- 1. TOLLING BELFRY PATTERNS ---
    if (pat === 'pendulum_sweep') {
      // Wide pendulum arc sweep low across arena
      if (!b.attackFired) {
        b.attackFired = true;
        b.vx = (px >= bx ? 1 : -1) * (470 + b.phase * 55);
        this._sfx('heavy_slash', { pitch: 0.65 });
      }
      b.x = clamp(b.x + b.vx * dt, TILE * 3, this.world.width - TILE * 3 - b.w);
      b.y = lerp(b.y, floorY - b.h - 6, dt * 8);
      b.angle = Math.sin(b.attackProgress * Math.PI) * Math.sign(b.vx) * 0.45;
      return;
    }

    if (pat === 'bell_slam_wave' || pat === 'bell_slam') {
      // Hover over player then slam floor sending twin shockwaves!
      b.y = lerp(b.y, floorY - b.h, dt * 15);
      if (!b.attackFired && b.y >= floorY - b.h - 18) {
        b.attackFired = true;
        b.squashX = 1.28;
        b.squashY = 0.76;
        this.screenShake = 12;
        this._sfx('plunge');
        this._spawnDebris(bx, floorY - 6, 8, 'stone_chunk', '#697285', '#b0bcd4', 0, -170);
        for (var dir = -1; dir <= 1; dir += 2) {
          this.projectiles.push({
            uid: this.nextEntityId++,
            fromPlayer: false,
            kind: 'shockwave',
            x: bx + dir * 24,
            y: floorY - 14,
            vx: dir * (320 + b.phase * 50),
            vy: 0,
            r: 14,
            damage: b.damage,
            life: 2.6,
            color: b.color
          });
        }
      }
      return;
    }

    if (pat === 'sonic_rings' || pat === 'sonic_ring') {
      // 2 staggered expanding parryable rings
      if ((b.attackStep === 0) || (b.attackStep === 1 && b.attackProgress >= 0.48)) {
        b.attackStep++;
        b.attackFired = true;
        var count = 9 + b.phase * 2;
        this._sfx('boss_telegraph', { kind: 'ring' });
        for (var i = 0; i < count; i++) {
          var a = (i / count) * Math.PI * 2 + b.attackStep * 0.25;
          this.projectiles.push({
            uid: this.nextEntityId++,
            fromPlayer: false,
            kind: 'boss_orb',
            x: bx,
            y: by,
            vx: Math.cos(a) * (230 + b.phase * 30),
            vy: Math.sin(a) * (230 + b.phase * 30),
            r: 9,
            damage: b.damage,
            life: 3.0,
            color: b.color
          });
        }
      }
      return;
    }

    if (pat === 'clapper_rain') {
      if (!b.attackFired) {
        b.attackFired = true;
        var drops = 6 + b.phase * 2;
        for (var d = 0; d < drops; d++) {
          var dx = TILE * 4 + (d + 0.5) * ((this.world.width - TILE * 8) / drops);
          this.projectiles.push({
            uid: this.nextEntityId++,
            fromPlayer: false,
            kind: 'rain_drop',
            x: dx,
            y: TILE * 3,
            vx: 0,
            vy: 310 + b.phase * 45,
            r: 10,
            damage: b.damage,
            life: 2.5,
            color: b.color
          });
        }
      }
      return;
    }

    // --- 2. CRUCIBLE MAW PATTERNS ---
    if (pat === 'piston_charge' || pat === 'rail_charge') {
      if (!b.attackFired) {
        b.attackFired = true;
        b.vx = (px >= bx ? 1 : -1) * (520 + b.phase * 65);
        this._sfx('heavy_slash', { pitch: 0.6 });
      }
      var nextBx = b.x + b.vx * dt;
      if (nextBx <= TILE * 3 || nextBx >= this.world.width - TILE * 3 - b.w) {
        // Wall crash briefly staggers the Crucible Maw!
        b.x = clamp(nextBx, TILE * 3, this.world.width - TILE * 3 - b.w);
        b.vx = 0;
        b.staggerTimer = 0.85;
        b.squashX = 0.76;
        b.squashY = 1.26;
        this.screenShake = 12;
        this._sfx('shatter', { pitch: 0.8 });
        this._spawnDebris(bx, by, 8, 'stone_chunk', '#6e4c3d', '#ff8c42', 0, -160);
      } else {
        b.x = nextBx;
      }
      return;
    }

    if (pat === 'slag_surge' || pat === 'slag_wave') {
      if (!b.attackFired) {
        b.attackFired = true;
        this._sfx('cinder', { pitch: 0.7 });
        for (var sDir = -1; sDir <= 1; sDir += 2) {
          for (var wv = 0; wv < 2; wv++) {
            this.projectiles.push({
              uid: this.nextEntityId++,
              fromPlayer: false,
              kind: 'shockwave',
              x: bx + sDir * (20 + wv * 34),
              y: floorY - 14,
              vx: sDir * (280 + wv * 70 + b.phase * 35),
              vy: 0,
              r: 15,
              damage: b.damage,
              life: 2.8,
              color: '#ff6624'
            });
          }
        }
      }
      return;
    }

    if (pat === 'coal_barrage') {
      // Parabolic gravity slag boulders (parryable!)
      if (!b.attackFired) {
        b.attackFired = true;
        var coals = 4 + b.phase;
        for (var ci = 0; ci < coals; ci++) {
          var spreadVx = (px >= bx ? 1 : -1) * (150 + ci * 85);
          this.projectiles.push({
            uid: this.nextEntityId++,
            fromPlayer: false,
            kind: 'cinder_orb',
            x: bx,
            y: by - 12,
            vx: spreadVx,
            vy: -360 - (ci % 2) * 80,
            gravity: 780,
            r: 11,
            damage: b.damage,
            life: 2.8,
            color: '#ff732e'
          });
        }
      }
      return;
    }

    if (pat === 'vent_eruption') {
      // 4-5 vertical furnace geyser columns erupting upward from floor grates!
      if (!b.attackFired) {
        b.attackFired = true;
        this._sfx('cinder', { pitch: 0.65 });
        this.screenShake = 9;
        var vents = 3 + b.phase;
        for (var vi = 0; vi < vents; vi++) {
          var vx = TILE * 5 + (vi + 0.5) * ((this.world.width - TILE * 10) / vents);
          for (var seg = 0; seg < 3; seg++) {
            this.projectiles.push({
              uid: this.nextEntityId++,
              fromPlayer: false,
              kind: 'cinder_orb',
              x: vx,
              y: floorY - 12 - seg * 26,
              vx: 0,
              vy: -340 - seg * 45,
              r: 12,
              damage: b.damage,
              life: 1.5,
              color: '#ff5a1f'
            });
          }
        }
      }
      return;
    }

    // --- 3. ASTROLABE SOVEREIGN PATTERNS ---
    if (pat === 'solar_beam_sweep' || pat === 'light_beams') {
      // Rotating beam volley sweeping 120 degrees
      var stepIdx = Math.floor(b.attackProgress * 5);
      if (stepIdx > b.attackStep) {
        b.attackStep = stepIdx;
        var sweepAng = b.aimAngle - 0.8 + b.attackProgress * 1.6;
        this._sfx('voltaic', { pitch: 1.2 + b.attackProgress * 0.3 });
        for (var segB = 0; segB < 2; segB++) {
          this.projectiles.push({
            uid: this.nextEntityId++,
            fromPlayer: false,
            kind: 'boss_spear',
            x: bx + Math.cos(sweepAng) * (32 + segB * 24),
            y: by + Math.sin(sweepAng) * (32 + segB * 24),
            vx: Math.cos(sweepAng) * (410 + b.phase * 35),
            vy: Math.sin(sweepAng) * (410 + b.phase * 35),
            r: 8,
            damage: b.damage,
            life: 2.2,
            color: '#ffe58f'
          });
        }
      }
      return;
    }

    if (pat === 'orbiting_spears' || pat === 'spear_volley') {
      // Sequential brass spears launching toward player
      var sIdx = Math.floor(b.attackProgress * (3 + b.phase));
      if (sIdx > b.attackStep) {
        b.attackStep = sIdx;
        var sAng = Math.atan2(py - by, px - bx);
        var ox = bx + Math.cos(sIdx * 1.1) * 48;
        var oy = by + Math.sin(sIdx * 1.1) * 48;
        this._sfx('slash', { pitch: 1.25 });
        this.projectiles.push({
          uid: this.nextEntityId++,
          fromPlayer: false,
          kind: 'boss_spear',
          x: ox,
          y: oy,
          vx: Math.cos(sAng) * (400 + b.phase * 40),
          vy: Math.sin(sAng) * (400 + b.phase * 40),
          r: 8,
          damage: b.damage,
          life: 2.6,
          color: '#f2cf6d'
        });
      }
      return;
    }

    if (pat === 'ring_collapse' || pat === 'voltaic_nova') {
      // Outer ring of 10 orbs contracting inward with a 60-deg safe gap!
      if (!b.attackFired) {
        b.attackFired = true;
        var gapAngle = Math.atan2(py - by, px - bx);
        for (var ri = 0; ri < 10; ri++) {
          var ra = (ri / 10) * Math.PI * 2;
          if (Math.abs(Math.atan2(Math.sin(ra - gapAngle), Math.cos(ra - gapAngle))) < 0.45) continue;
          var rx0 = px + Math.cos(ra) * 230;
          var ry0 = clamp(py + Math.sin(ra) * 190, TILE * 3, floorY - 16);
          this.projectiles.push({
            uid: this.nextEntityId++,
            fromPlayer: false,
            kind: 'boss_orb',
            x: rx0,
            y: ry0,
            vx: -Math.cos(ra) * (190 + b.phase * 25),
            vy: -Math.sin(ra) * (190 + b.phase * 25),
            r: 8,
            damage: b.damage,
            life: 2.4,
            color: '#7cc6ff'
          });
        }
      }
      return;
    }

    if (pat === 'gravity_pulse') {
      // Gentle inward pull followed by radial shockwave release!
      if (b.attackProgress < 0.55) {
        var gdx = bx - px;
        var gdy = by - py;
        var gd = Math.sqrt(gdx * gdx + gdy * gdy) || 1;
        p.vx += (gdx / gd) * 420 * dt;
      } else if (!b.attackFired) {
        b.attackFired = true;
        this.screenShake = 10;
        this._sfx('voltaic', { pitch: 0.75 });
        for (var gi = 0; gi < 10; gi++) {
          var ga = (gi / 10) * Math.PI * 2;
          this.projectiles.push({
            uid: this.nextEntityId++,
            fromPlayer: false,
            kind: 'boss_orb',
            x: bx,
            y: by,
            vx: Math.cos(ga) * 280,
            vy: Math.sin(ga) * 280,
            r: 9,
            damage: b.damage,
            life: 2.2,
            color: '#c9a6ff'
          });
        }
      }
      return;
    }

    // --- 4. EDICT CHAMPION (MIRROR RIVAL) PATTERNS ---
    if (pat === 'mirror_dash_slash' || pat === 'rival_dash' || pat === 'rival_combo') {
      // Rapid 2-hit (3-hit in P2+) rival dash-slash across player with crimson smear!
      var maxHits = b.phase >= 2 ? 3 : 2;
      var dashBeat = Math.floor(b.attackProgress * maxHits);
      if (dashBeat >= b.attackStep && b.attackStep < maxHits) {
        b.attackStep++;
        b.facing = px >= bx ? 1 : -1;
        b.vx = b.facing * (540 + b.phase * 50);
        this._sfx('heavy_slash', { pitch: 0.95 + b.attackStep * 0.1 });
        this.slashArcs.push({
          x: bx + b.facing * 24,
          y: by,
          radius: 96,
          startAngle: -1.4,
          endAngle: 1.4,
          facing: b.facing,
          style: 'cleave',
          color: '#ff3b52',
          life: 0.18,
          maxLife: 0.18
        });
      }
      b.x = clamp(b.x + b.vx * dt, TILE * 3, this.world.width - TILE * 3 - b.w);
      b.vx *= 0.92;
      if (Math.random() < 0.6) {
        b.lungeTrail.push({ x: b.x, y: b.y, alpha: 0.6 });
        if (b.lungeTrail.length > 4) b.lungeTrail.shift();
      }
      return;
    }

    if (pat === 'parry_counter') {
      // Raises glowing crimson ward — frontal light hits trigger counter; behind/heavy punishes!
      b.parryStance = true;
      b.vx *= 0.8;
      return;
    }

    if (pat === 'chained_pillars' || pat === 'chain_pylons') {
      if (!b.attackFired) {
        b.attackFired = true;
        var pillars = 3 + b.phase;
        for (var pi = 0; pi < pillars; pi++) {
          var pxCol = TILE * 5 + (pi + 0.5) * ((this.world.width - TILE * 10) / pillars);
          this.projectiles.push({
            uid: this.nextEntityId++,
            fromPlayer: false,
            kind: 'rain_drop',
            x: pxCol,
            y: TILE * 3,
            vx: 0,
            vy: 360 + b.phase * 40,
            r: 12,
            damage: b.damage,
            life: 2.2,
            color: '#e85d4a'
          });
        }
      }
      return;
    }

    if (pat === 'seal_barrage' || pat === 'edict_barrage') {
      // 5-7 spinning crimson greatsword-projection fan (reflectable!)
      if (!b.attackFired) {
        b.attackFired = true;
        var baseA = Math.atan2(py - by, px - bx);
        var fanCount = 4 + b.phase;
        this._sfx('heavy_slash', { pitch: 0.85 });
        for (var fi = 0; fi < fanCount; fi++) {
          var spA = (fi - (fanCount - 1) * 0.5) * 0.20;
          this.projectiles.push({
            uid: this.nextEntityId++,
            fromPlayer: false,
            kind: 'boss_spear',
            x: bx,
            y: by,
            vx: Math.cos(baseA + spA) * (360 + b.phase * 40),
            vy: Math.sin(baseA + spA) * (360 + b.phase * 40),
            r: 9,
            damage: b.damage,
            life: 2.8,
            color: '#ff4b64'
          });
        }
      }
      return;
    }

    // --- 5. ASTRAL BELL-HEART (5S TRUE FINAL BOSS) PATTERNS ---
    if (pat === 'astral_toll_rings' || pat === 'astral_toll' || pat === 'monolith_ring') {
      var ringBeat = Math.floor(b.attackProgress * 3);
      if (ringBeat >= b.attackStep && b.attackStep < 3) {
        b.attackStep++;
        var rCnt = 10 + b.phase * 2;
        this._sfx('boss_telegraph', { kind: 'ring' });
        for (var ai = 0; ai < rCnt; ai++) {
          var aa = (ai / rCnt) * Math.PI * 2 + b.attackStep * 0.22;
          this.projectiles.push({
            uid: this.nextEntityId++,
            fromPlayer: false,
            kind: 'boss_orb',
            x: bx,
            y: by,
            vx: Math.cos(aa) * (240 + b.phase * 30),
            vy: Math.sin(aa) * (240 + b.phase * 30),
            r: 9,
            damage: b.damage,
            life: 3.0,
            color: '#f5d97e'
          });
        }
      }
      return;
    }

    if (pat === 'astrolabe_crossfire' || pat === 'star_beams') {
      if (!b.attackFired) {
        b.attackFired = true;
        this._sfx('voltaic', { pitch: 1.1 });
        var dirs = b.phase >= 2 ? 8 : 4;
        var offset = (b.patternIndex % 2) * (Math.PI / 4);
        for (var ci2 = 0; ci2 < dirs; ci2++) {
          var ca = offset + (ci2 / dirs) * Math.PI * 2;
          for (var r2 = 0; r2 < 2; r2++) {
            this.projectiles.push({
              uid: this.nextEntityId++,
              fromPlayer: false,
              kind: 'boss_spear',
              x: bx + Math.cos(ca) * (24 + r2 * 28),
              y: by + Math.sin(ca) * (24 + r2 * 28),
              vx: Math.cos(ca) * (390 + b.phase * 35),
              vy: Math.sin(ca) * (390 + b.phase * 35),
              r: 8,
              damage: b.damage,
              life: 2.6,
              color: '#88e0ff'
            });
          }
        }
      }
      return;
    }

    if (pat === 'chain_shatter_rain') {
      if (!b.attackFired) {
        b.attackFired = true;
        var blades = 7 + b.phase * 2;
        for (var bi = 0; bi < blades; bi++) {
          var rxB = TILE * 4 + (bi + 0.5) * ((this.world.width - TILE * 8) / blades);
          this.projectiles.push({
            uid: this.nextEntityId++,
            fromPlayer: false,
            kind: 'rain_drop',
            x: rxB,
            y: TILE * 3,
            vx: (bi % 2 === 0 ? 1 : -1) * 55,
            vy: 330 + b.phase * 40,
            r: 10,
            damage: b.damage,
            life: 2.6,
            color: '#f5d97e'
          });
        }
      }
      return;
    }

    // fracture_crescendo (Signature 3-beat slam -> radial ring -> targeted spear finale!)
    if (b.attackStep === 0) {
      b.attackStep = 1;
      this.screenShake = 12;
      this._sfx('plunge');
      for (var dC = -1; dC <= 1; dC += 2) {
        this.projectiles.push({
          uid: this.nextEntityId++,
          fromPlayer: false,
          kind: 'shockwave',
          x: bx + dC * 24,
          y: floorY - 14,
          vx: dC * 360,
          vy: 0,
          r: 14,
          damage: b.damage,
          life: 2.4,
          color: '#f5d97e'
        });
      }
    } else if (b.attackStep === 1 && b.attackProgress >= 0.42) {
      b.attackStep = 2;
      this._sfx('boss_telegraph', { kind: 'ring' });
      for (var rC = 0; rC < 10; rC++) {
        var aC = (rC / 10) * Math.PI * 2;
        this.projectiles.push({
          uid: this.nextEntityId++,
          fromPlayer: false,
          kind: 'boss_orb',
          x: bx,
          y: by,
          vx: Math.cos(aC) * 260,
          vy: Math.sin(aC) * 260,
          r: 9,
          damage: b.damage,
          life: 2.5,
          color: '#7cc6ff'
        });
      }
    } else if (b.attackStep === 2 && b.attackProgress >= 0.78) {
      b.attackStep = 3;
      var angF = Math.atan2(py - by, px - bx);
      for (var spF = -2; spF <= 2; spF++) {
        this.projectiles.push({
          uid: this.nextEntityId++,
          fromPlayer: false,
          kind: 'boss_spear',
          x: bx,
          y: by,
          vx: Math.cos(angF + spF * 0.16) * 410,
          vy: Math.sin(angF + spF * 0.16) * 410,
          r: 8,
          damage: b.damage,
          life: 2.6,
          color: '#ffd86b'
        });
      }
    }
  };

  // --------------------------------------------------------------------------
  // Projectiles, Deployables, Pickups, Bouncing Debris & Forge Shard Streams
  // --------------------------------------------------------------------------
  GameEngine.prototype._updateProjectiles = function (dt) {
    var p = this.player;
    var targets = this._getAllTargets();

    for (var i = this.projectiles.length - 1; i >= 0; i--) {
      var pr = this.projectiles[i];
      pr.life -= dt;
      if (pr.gravity) pr.vy += pr.gravity * dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      var hitClosedDoor = false;
      if (!pr.fromPlayer && this.doors && this.doors.length) {
        for (var di = 0; di < this.doors.length; di++) {
          var dr = this.doors[di];
          if (dr.state === 'closed' && rectOverlap(pr.x - pr.r, pr.y - pr.r, pr.r * 2, pr.r * 2, dr.x, dr.y, dr.w, dr.h)) {
            hitClosedDoor = true;
            break;
          }
        }
      }

      if (pr.life <= 0 || hitClosedDoor || this._isSolidAt(pr.x, pr.y)) {
        this._spawnSparks(pr.x, pr.y, pr.kind === 'cinder_orb' ? 10 : 4, pr.color || '#ffd480', -pr.vx * 0.15, -60);
        this.projectiles.splice(i, 1);
        continue;
      }

      if (pr.fromPlayer) {
        var consumed = false;
        for (var j = 0; j < targets.length; j++) {
          var t = targets[j];
          if (rectOverlap(pr.x - pr.r, pr.y - pr.r, pr.r * 2, pr.r * 2, t.x, t.y, t.w, t.h)) {
            var dmg = pr.damage;
            if (this._hasPerk('keen_distance') && Math.abs(pr.x - (pr.startX || pr.x)) > 180) {
              dmg *= 1.25;
            }
            var isLongbowCrit = (pr.kind === 'oath_longbow' && Math.abs(pr.x - (pr.startX || pr.x)) >= 220);
            this._applyHitToTarget(t, {
              baseDamage: dmg,
              virtues: pr.virtues || ['acuity'],
              gear: pr.gear || null,
              isCrit: isLongbowCrit,
              status: pr.status || null
            });
            if (pr.pierce && pr.pierce > 0) {
              pr.pierce--;
            } else {
              consumed = true;
              break;
            }
          }
        }
        if (consumed) this.projectiles.splice(i, 1);
      } else {
        if (rectOverlap(pr.x - pr.r, pr.y - pr.r, pr.r * 2, pr.r * 2, p.x, p.y, p.w, p.h)) {
          var hit = this._damagePlayer(pr.damage, pr.x, pr.y, 'projectile', null);
          if (hit || p.parryTimer <= 0) {
            this.projectiles.splice(i, 1);
          }
        }
      }
    }
  };

  GameEngine.prototype._updateDeployables = function (dt) {
    var targets = this._getAllTargets();
    for (var i = this.deployables.length - 1; i >= 0; i--) {
      var d = this.deployables[i];
      d.life -= dt;
      if (d.life <= 0) {
        this.deployables.splice(i, 1);
        continue;
      }
      d.tick -= dt;
      if (d.tick <= 0) {
        d.tick = d.kind === 'pitch_zone' ? 0.45 : 0.9;
        for (var j = 0; j < targets.length; j++) {
          var t = targets[j];
          if (distSq(d.x, d.y, t.x + t.w * 0.5, t.y + t.h * 0.5) <= d.radius * d.radius) {
            if (d.kind === 'pitch_zone') {
              this._applyStatus(t, 'pitch', 1, 0);
            } else if (d.kind === 'ember_brazier') {
              this._applyHitToTarget(t, { baseDamage: d.damage, virtues: d.virtues, gear: d.gear, status: { type: 'cinder', stacks: 1 } });
            } else if (d.kind === 'voltaic_spire') {
              this._applyHitToTarget(t, { baseDamage: d.damage, virtues: d.virtues, gear: d.gear, status: { type: 'voltaic', stacks: 1 } });
            } else if (d.kind === 'caltrops') {
              // Caltrops halt & stagger Rolling Siege-Wheels!
              var haltStagger = t.aiType === 'wheel_roller' ? 1.6 : 0;
              if (haltStagger > 0) t.vx = 0;
              this._applyHitToTarget(t, { baseDamage: d.damage, virtues: d.virtues, gear: d.gear, stagger: haltStagger, status: { type: 'corrode', stacks: 2 } });
            }
          }
        }
        if (d.kind === 'ember_brazier') this._spawnSparks(d.x, d.y - 6, 5, '#ff7b3b', 0, -60);
        if (d.kind === 'voltaic_spire') this._spawnSparks(d.x, d.y - 12, 5, '#66ccff', 0, -40);
      }
    }
  };

  GameEngine.prototype._updatePickups = function (dt) {
    var p = this.player;
    var px = p.x + p.w * 0.5;
    var py = p.y + p.h * 0.5;

    for (var i = this.pickups.length - 1; i >= 0; i--) {
      var pk = this.pickups[i];
      pk.life -= dt;
      if (pk.life <= 0) {
        this.pickups.splice(i, 1);
        continue;
      }
      pk.vy = Math.min(480, pk.vy + 900 * dt);
      pk.x += pk.vx * dt;
      pk.y += pk.vy * dt;
      pk.vx *= 0.92;

      var row = Math.floor((pk.y + 8) / TILE);
      var col = Math.floor(pk.x / TILE);
      if (this._tileAt(col, row) === T_SOLID || this._tileAt(col, row) === T_PLATFORM) {
        pk.y = row * TILE - 8;
        pk.vy = 0;
      }

      var d2 = distSq(pk.x, pk.y, px, py);
      if (d2 < 120 * 120) {
        pk.x = lerp(pk.x, px, dt * 9);
        pk.y = lerp(pk.y, py, dt * 9);
      }
      if (d2 < 28 * 28) {
        if (pk.kind === 'shard') {
          p.emberShards += pk.value;
          this._addFloatingText(px, p.y - 10, '+' + pk.value, '#ff9d52', false);
          this._sfx('shard_collect');
        } else if (pk.kind === 'gold') {
          p.gold += pk.value;
          this._addFloatingText(px, p.y - 10, '+' + pk.value + 'g', '#ffd86b', false);
          this._sfx('gold_collect');
        }
        this.pickups.splice(i, 1);
      }
    }
  };

  // Physical Bouncing Debris Chunks (max 90, gravity 1180, tile bounce 0.46)
  GameEngine.prototype._spawnDebris = function (x, y, count, kind, color, highlight, vxBias, vyBias) {
    for (var i = 0; i < count; i++) {
      if (this.debris.length >= 90) this.debris.shift();
      var maxL = 2.4 + Math.random() * 1.1;
      this.debris.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 14,
        vx: (vxBias || 0) + (Math.random() - 0.5) * 280,
        vy: (vyBias || -120) + (Math.random() - 0.5) * 160,
        w: kind === 'timber' ? (6 + Math.random() * 6) : (3 + Math.random() * 4),
        h: kind === 'timber' ? (3 + Math.random() * 2) : (3 + Math.random() * 4),
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 16,
        color: color || '#8c99ad',
        highlight: highlight || '#e6f0ff',
        kind: kind || 'metal_shard',
        bounces: 0,
        life: maxL,
        maxLife: maxL
      });
    }
  };

  GameEngine.prototype._updateDebris = function (dt) {
    if (!this.debris || !this.debris.length) return;
    for (var i = this.debris.length - 1; i >= 0; i--) {
      var db = this.debris[i];
      db.life -= dt;
      if (db.life <= 0) {
        this.debris.splice(i, 1);
        continue;
      }
      db.vy = Math.min(720, db.vy + 1180 * dt);
      var nx = db.x + db.vx * dt;
      var ny = db.y + db.vy * dt;

      if (this._isSolidAt(nx, db.y)) {
        db.vx = -db.vx * 0.46;
      } else {
        db.x = nx;
      }

      var row = Math.floor((ny + db.h * 0.5) / TILE);
      var col = Math.floor(db.x / TILE);
      var tileBelow = this._tileAt(col, row);
      if (db.vy > 0 && (tileBelow === T_SOLID || tileBelow === T_PLATFORM || tileBelow === T_BREAKABLE)) {
        db.y = row * TILE - db.h * 0.5;
        db.vy = -db.vy * 0.46;
        db.vx *= 0.62;
        db.vrot *= 0.65;
        db.bounces++;
        if (Math.abs(db.vy) < 42) {
          db.vy = 0;
          db.vrot = 0;
        }
      } else {
        db.y = ny;
      }
      db.rot += db.vrot * dt;
    }
  };

  // Auto-Streaming Ember Shards into Grand Forge (Dead Cells Collector feel!)
  GameEngine.prototype._updateShardStreams = function (dt) {
    var p = this.player;
    var forge = null;
    for (var i = 0; i < this.interactables.length; i++) {
      if (this.interactables[i].kind === 'grand_forge') {
        forge = this.interactables[i];
        if (forge.pulseTimer > 0) forge.pulseTimer = Math.max(0, forge.pulseTimer - dt);
        break;
      }
    }

    // Stream carried shards automatically when standing within 135px of Grand Forge in Passage/Hub!
    if (forge && p && p.emberShards > 0 && (this.mode === 'transition' || this.mode === 'hub')) {
      var px = p.x + p.w * 0.5;
      var py = p.y + p.h * 0.4;
      if (distSq(px, py, forge.x, forge.y - 24) <= 135 * 135) {
        this._shardStreamTick -= dt;
        if (this._shardStreamTick <= 0) {
          this._shardStreamTick = 0.045;
          var batch = p.emberShards > 40 ? 2 : 1;
          p.emberShards = Math.max(0, p.emberShards - batch);
          this._shardStreamCount++;
          this.shardStreams.push({
            x: px,
            y: py,
            sx: px,
            sy: py,
            tx: forge.x,
            ty: forge.y - 36,
            t: 0,
            dur: 0.36,
            arcY: -45 - Math.random() * 35,
            value: batch
          });
          forge.sublabel = 'Shards: ' + p.emberShards;
        }
      }
    }

    // Advance Bezier shard stream orbs
    var completedAny = false;
    for (var j = this.shardStreams.length - 1; j >= 0; j--) {
      var orb = this.shardStreams[j];
      orb.t += dt / Math.max(0.05, orb.dur || 0.36);
      var u = clamp(orb.t, 0, 1);
      var midX = (orb.sx + orb.tx) * 0.5;
      var midY = Math.min(orb.sy, orb.ty) + (orb.arcY || -50);
      var inv = 1 - u;
      orb.x = inv * inv * orb.sx + 2 * inv * u * midX + u * u * orb.tx;
      orb.y = inv * inv * orb.sy + 2 * inv * u * midY + u * u * orb.ty;

      if (orb.t >= 1) {
        this.metaSave.emberShards = (this.metaSave.emberShards || 0) + (orb.value || 1);
        if (forge) forge.pulseTimer = 0.25;
        this._spawnSparks(orb.tx, orb.ty, 4, '#ffae52', 0, -50);
        this._sfx('shard_stream', { pitch: 0.95 + Math.min(0.85, this._shardStreamCount * 0.03) });
        this.shardStreams.splice(j, 1);
        completedAny = true;
      }
    }
    if (completedAny && this.shardStreams.length === 0) {
      this._shardStreamCount = 0;
      this._emit('save_request', { reason: 'shard_stream_bank' });
    }
  };

  GameEngine.prototype._updateParticlesAndVfx = function (dt) {
    for (var i = this.particles.length - 1; i >= 0; i--) {
      var pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) { this.particles.splice(i, 1); continue; }
      pt.vy += 420 * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
    }
    for (var j = this.slashArcs.length - 1; j >= 0; j--) {
      this.slashArcs[j].life -= dt;
      if (this.slashArcs[j].life <= 0) this.slashArcs.splice(j, 1);
    }
    for (var k = this.floatingTexts.length - 1; k >= 0; k--) {
      var ft = this.floatingTexts[k];
      ft.life -= dt;
      if (ft.vx) ft.x += ft.vx * dt;
      if (ft.vy !== undefined) {
        ft.y += ft.vy * dt;
        ft.vy += (ft.grav || 0) * dt;
      } else {
        ft.y -= 36 * dt;
      }
      if (ft.life <= 0) this.floatingTexts.splice(k, 1);
    }
  };

  GameEngine.prototype._spawnSparks = function (x, y, count, color, vxBias, vyBias) {
    if (this.particles.length > 220) return;
    for (var i = 0; i < count; i++) {
      this.particles.push({
        x: x,
        y: y,
        vx: (vxBias || 0) + (Math.random() - 0.5) * 240,
        vy: (vyBias || 0) + (Math.random() - 0.5) * 200,
        size: 2 + Math.random() * 2.5,
        color: color || '#ffd480',
        life: 0.22 + Math.random() * 0.28,
        maxLife: 0.5
      });
    }
  };

  GameEngine.prototype._addFloatingText = function (x, y, text, color, big) {
    var str = String(text || '');
    var isNumeric = /^[+-]?\d/.test(str);
    var yOffset = isNumeric ? 0 : -22;
    // Nudge vertically if another floating text just spawned nearby
    for (var i = this.floatingTexts.length - 1; i >= Math.max(0, this.floatingTexts.length - 6); i--) {
      var prev = this.floatingTexts[i];
      if (Math.abs(prev.x - x) < 38 && Math.abs(prev.y - (y + yOffset)) < 16) {
        yOffset -= 16;
      }
    }
    this.floatingTexts.push({
      x: x + (Math.random() - 0.5) * (isNumeric ? 24 : 10),
      y: y + yOffset,
      vx: isNumeric ? ((Math.random() - 0.5) * 68) : 0,
      vy: isNumeric ? -115 : -34,
      grav: isNumeric ? 260 : 0,
      text: str,
      color: color || '#ffffff',
      big: !!big,
      crit: !!big && isNumeric,
      life: big ? 0.92 : 0.72,
      maxLife: big ? 0.92 : 0.72
    });
  };

  // --------------------------------------------------------------------------
  // Interactables, Non-Blocking Floor Pickups, Lore Whispers & Passage Stations
  // --------------------------------------------------------------------------
  GameEngine.prototype._updateInteractPrompt = function () {
    var p = this.player;
    var px = p.x + p.w * 0.5;
    var py = p.y + p.h * 0.5;
    var nearest = null;
    var bestD2 = 76 * 76;

    for (var i = 0; i < this.interactables.length; i++) {
      var it = this.interactables[i];
      if (it.used) continue;
      var d2 = distSq(px, py, it.x, it.y - 20);
      if (d2 < bestD2) {
        bestD2 = d2;
        nearest = it;
      }
    }

    var prevId = this.activePrompt ? this.activePrompt.id : null;
    var nextId = nearest ? nearest.id : null;
    this.activePrompt = nearest;
    if (prevId !== nextId) {
      if (!nearest) {
        this._emit('interact_prompt', null);
      } else if (nearest.kind === 'relic_pickup' && nearest.offer) {
        // Non-blocking floating floor compare payload for Dead Cells Mobile UX!
        this._emit('interact_prompt', {
          id: nearest.id,
          kind: nearest.kind,
          label: nearest.label,
          sublabel: nearest.sublabel || '',
          offer: nearest.offer,
          cost: nearest.cost || 0,
          current: this._getCurrentSlotGear(nearest.offer.slot),
          skills: [p.skills[0], p.skills[1]],
          gold: p.gold,
          virtues: Object.assign({}, p.virtues)
        });
      } else {
        this._emit('interact_prompt', {
          id: nearest.id,
          kind: nearest.kind,
          label: nearest.label,
          sublabel: nearest.sublabel || '',
          cost: nearest.cost || 0,
          locked: !!nearest.locked
        });
      }
    }
  };

  GameEngine.prototype._tryQuietOpenNearbyDoor = function () {
    if (!this.doors || !this.doors.length || !this.player) return false;
    var p = this.player;
    var px = p.x + p.w * 0.5;
    var py = p.y + p.h * 0.5;
    for (var i = 0; i < this.doors.length; i++) {
      var d = this.doors[i];
      if (d.state !== 'closed') continue;
      if (distSq(px, py, d.x + d.w * 0.5, d.y + d.h * 0.5) <= 64 * 64) {
        d.state = 'open';
        d.open = true;
        d.openDir = p.facing;
        this._sfx('ui_tap', { pitch: 0.75 });
        return true;
      }
    }
    return false;
  };

  GameEngine.prototype._tryInteract = function () {
    if (!this.activePrompt || this.activePrompt.used) {
      this._tryQuietOpenNearbyDoor();
      return;
    }
    var it = this.activePrompt;
    var self = this;
    this._sfx('ui_tap');

    // Physical Passage Reward Door (Timed / Kill-Streak Vault)
    if (it.kind === 'reward_door') {
      if (it.unlocked) {
        it.opened = true;
        it.used = true;
        this._sfx('reward_door_open');
        this._spawnSparks(it.x, it.y - 48, 18, '#ffd86b', 0, -70);
        this._addFloatingText(it.x, it.y - 60, 'UNLOCKED!', '#ffd86b', true);
      } else {
        this._sfx('door_locked');
        this._addFloatingText(it.x, it.y - 54, 'LOCKED', '#ff5c5c', false);
      }
      return;
    }

    // Physical Passage Healing Fountain (ZERO modal!)
    if (it.kind === 'healing_fountain') {
      var p = this.player;
      if (it.dry || (!it.fullRefill && (it.charges || 0) <= 0)) {
        this._sfx('door_locked');
        this._addFloatingText(it.x, it.y - 48, 'DRY BASIN', '#9aa4b8', false);
        return;
      }
      it.used = true;
      if (it.fullRefill) {
        p.hp = p.maxHp;
        p.flasks = p.maxFlasks;
      } else {
        p.flasks = Math.min(p.maxFlasks, p.flasks + (it.charges || 1));
        p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.35));
      }
      p.healFlash = 0.65;
      this._sfx('fountain_heal');
      this._spawnSparks(it.x, it.y - 24, 24, '#5cecff', 0, -140);
      this._addFloatingText(p.x + p.w * 0.5, p.y - 20, 'RESTORED', '#6bffa8', true);
      this._emit('toast', { text: 'RESTORED', kind: 'info' });
      this._emit('save_request', { reason: 'fountain_heal' });
      return;
    }

    // Physical Passage Biome Exit Door (direct smooth fade transition — ZERO route modal!)
    if (it.kind === 'biome_door') {
      if (it.locked) {
        this._sfx('door_locked');
        this._addFloatingText(it.x, it.y - 54, (it.sealRequired || 5) + 'S SEAL', '#ff5c5c', false);
        return;
      }
      var targetId = it.targetBiome;
      this._beginTransition(function () {
        self.biomeSeed = (self.biomeSeed * 1664525 + 1013904223) >>> 0;
        self.runStats.visitedBiomes.push(targetId);
        self.generateBiome(targetId, self.biomeSeed, self.sealTier);
        self._emit('save_request', { reason: 'biome_enter' });
      });
      return;
    }

    // Biome Exit / Hub Citadel Gate / Boss Gate (all routed through smooth fade transition!)
    if (it.kind === 'biome_exit') {
      if (it.targetType === 'start_run') {
        this._beginTransition(function () {
          self.startRun(self.metaSave, self.sealTier, { keepHubLoadout: true });
        });
        return;
      }
      if (it.targetType === 'boss' && it.bossId) {
        var bId = it.bossId;
        var fromId = this.biome.id;
        this.runStats.biomesCleared++;
        this._beginTransition(function () {
          self._generateBossArena(bId, fromId);
        });
        return;
      }
      if (it.targetType === 'transition') {
        var prevId = this.biome.id.indexOf('boss_') === 0 ? this.prevBiomeId : this.biome.id;
        this.runStats.biomesCleared++;
        this._beginTransition(function () {
          self._generateTransitionRoom(prevId);
        });
        return;
      }
      if (it.targetType === 'direct_biome' && it.targetBiome) {
        var dirTarget = it.targetBiome;
        this._beginTransition(function () {
          self.biomeSeed = (self.biomeSeed * 1664525 + 1013904223) >>> 0;
          self.generateBiome(dirTarget, self.biomeSeed, self.sealTier);
        });
        return;
      }
      var options = (it.nextBiomes || ['great_armory']).map(function (bid) {
        var b = this._getBiomeDef(bid);
        return {
          id: b.id,
          name: b.name,
          tier: b.tier,
          locked: (b.sealRequired || 0) > this.sealTier,
          sealRequired: b.sealRequired || 0
        };
      }, this);
      this.modalOpen = true;
      this.activeModal = { type: 'biome_exit', interactable: it };
      this._emit('open_modal', { type: 'biome_exit', options: options });
      return;
    }

    if (it.kind === 'cursed_vault') {
      it.used = true;
      this.player.curseKills += 5;
      this._sfx('boss_bell', { pitch: 0.72 });
      this._emit('toast', { text: 'CURSE: ' + this.player.curseKills, kind: 'danger' });
      this.modalOpen = true;
      this.activeModal = { type: 'relic_pickup', interactable: it, grantVirtueAfter: true };
      this._emit('open_modal', {
        type: 'relic_pickup',
        offer: it.offer,
        cost: 0,
        current: this._getCurrentSlotGear(it.offer.slot),
        gold: this.player.gold,
        fromCursedVault: true
      });
      return;
    }

    // Floor Relic Pickup: quick-equip on Interact (floating compare card handles swap/salvage without modal!)
    if (it.kind === 'relic_pickup') {
      this.resolveFloorPickup(it.id, { action: 'equip', skillSlot: 0 });
      return;
    }

    if (it.kind === 'virtue_pick') {
      this.modalOpen = true;
      this.activeModal = { type: 'virtue_pick', interactable: it };
      this._emit('open_modal', {
        type: 'virtue_pick',
        virtues: Object.assign({}, this.player.virtues),
        hp: this.player.hp,
        maxHp: this.player.maxHp
      });
      return;
    }

    // Non-blocking Lore Whisper on Lore Tablets & Monument (ZERO game pause!)
    if (it.kind === 'lore_tablet' || it.kind === 'monument') {
      if (it.tablet && it.tablet.id && this.metaSave.discoveredLore.indexOf(it.tablet.id) === -1) {
        this.metaSave.discoveredLore.push(it.tablet.id);
      }
      this._spawnSparks(it.x, it.y - 28, 10, '#88e0ff', 0, -60);
      this._emit('lore_whisper', {
        id: it.tablet ? it.tablet.id : it.id,
        title: it.tablet ? it.tablet.title : it.label,
        lines: it.tablet ? (it.tablet.lines || (it.tablet.text ? [it.tablet.text] : [])) : [],
        discoveredCount: this.metaSave.discoveredLore.length
      });
      this._emit('save_request', { reason: 'lore_discovered' });
      return;
    }

    // Hub & Transition modals: forge, grand_forge, oath_stone, reforge_anvil, seal_select
    this.modalOpen = true;
    this.activeModal = { type: it.kind, interactable: it };
    this._emit('open_modal', {
      type: it.kind,
      meta: this.metaSave,
      player: this.player,
      sealTier: this.sealTier
    });
  };

  // Non-Blocking Floor Pickup Resolution (called directly by floating compare tray!)
  GameEngine.prototype.resolveFloorPickup = function (interactableId, choice) {
    var it = null;
    for (var i = 0; i < this.interactables.length; i++) {
      if (this.interactables[i].id === interactableId) {
        it = this.interactables[i];
        break;
      }
    }
    if (!it || it.used || !it.offer || !choice) return false;
    var p = this.player;
    var offer = it.offer;
    var cost = it.cost || 0;

    if (choice.action === 'salvage') {
      var gain = 25 + ((offer.item && offer.item.level) || 1) * 15;
      p.gold += gain;
      it.used = true;
      this._sfx('gold_collect');
      this._emit('toast', { text: '+' + gain + 'G', kind: 'gold' });
      this._emit('interact_prompt', null);
      this.activePrompt = null;
      this._emit('save_request', { reason: 'relic_salvage' });
      return true;
    }

    if (choice.action === 'equip' && offer.item) {
      if (cost > 0 && p.gold < cost) {
        this._sfx('door_locked');
        this._emit('toast', { text: 'NEED ' + cost + 'G', kind: 'danger' });
        return false;
      }
      if (cost > 0) p.gold -= cost;
      if (offer.slot === 'primary') {
        p.primary = offer.item;
      } else if (offer.slot === 'secondary') {
        p.secondary = offer.item;
      } else {
        var skIdx = choice.skillSlot === 1 ? 1 : 0;
        p.skills[skIdx] = offer.item;
      }
      it.used = true;
      this._sfx('recruit');
      this._spawnSparks(p.x + p.w * 0.5, p.y + p.h * 0.4, 14, '#ffd86b', 0, -70);
      this._emit('toast', { text: offer.item.name.toUpperCase(), kind: 'virtue' });
      this._emit('interact_prompt', null);
      this.activePrompt = null;
      this._emit('save_request', { reason: 'relic_pickup' });
      return true;
    }
    return false;
  };

  GameEngine.prototype._getCurrentSlotGear = function (slot) {
    if (!this.player) return null;
    if (slot === 'primary') return this.player.primary;
    if (slot === 'secondary') return this.player.secondary;
    return this.player.skills[0];
  };

  GameEngine.prototype.applyModalChoice = function (type, choice) {
    var modal = this.activeModal;
    this.modalOpen = false;
    this.activeModal = null;

    if (!choice || choice.cancel) {
      if (modal && modal.grantVirtueAfter) {
        this.modalOpen = true;
        this.activeModal = { type: 'virtue_pick', interactable: null };
        this._emit('open_modal', { type: 'virtue_pick', virtues: Object.assign({}, this.player.virtues), hp: this.player.hp, maxHp: this.player.maxHp });
      }
      return;
    }

    var p = this.player;
    var self = this;

    if (type === 'virtue_pick' && choice.virtue) {
      var v = choice.virtue;
      if (p.virtues[v] !== undefined) {
        p.virtues[v]++;
        var oldMax = p.maxHp;
        p.maxHp = this._calcMaxHp(p);
        p.hp = Math.min(p.maxHp, p.hp + Math.max(14, p.maxHp - oldMax));
        if (modal && modal.interactable) modal.interactable.used = true;
        this._sfx('virtue');
        var vName = v === 'temper' ? 'FURY' : (v === 'acuity' ? 'CRAFT' : 'GUARD');
        this._emit('toast', { text: vName + ' ' + p.virtues[v], kind: 'virtue' });
        this._emit('save_request', { reason: 'virtue_pick' });
      }
      return;
    }

    if (type === 'relic_pickup') {
      if (choice.interactableId && !modal) {
        this.resolveFloorPickup(choice.interactableId, choice);
        return;
      }
      var it = modal && modal.interactable;
      var offer = it ? it.offer : choice.offer;
      var cost = (it && it.cost) || 0;
      if (choice.action === 'salvage') {
        var gain = 25 + ((offer && offer.item && offer.item.level) || 1) * 15;
        p.gold += gain;
        if (it) it.used = true;
        this._sfx('gold_collect');
        this._emit('toast', { text: '+' + gain + 'G', kind: 'gold' });
      } else if (choice.action === 'equip' && offer && offer.item) {
        if (cost > 0 && p.gold < cost) {
          this._emit('toast', { text: 'NEED ' + cost + 'G', kind: 'danger' });
          return;
        }
        if (cost > 0) p.gold -= cost;
        if (offer.slot === 'primary') {
          p.primary = offer.item;
        } else if (offer.slot === 'secondary') {
          p.secondary = offer.item;
        } else {
          var skIdx = choice.skillSlot === 1 ? 1 : 0;
          p.skills[skIdx] = offer.item;
        }
        if (it) it.used = true;
        this._sfx('recruit');
        this._emit('toast', { text: offer.item.name.toUpperCase(), kind: 'virtue' });
      }
      if (modal && modal.grantVirtueAfter) {
        this.modalOpen = true;
        this.activeModal = { type: 'virtue_pick', interactable: null };
        this._emit('open_modal', { type: 'virtue_pick', virtues: Object.assign({}, p.virtues), hp: p.hp, maxHp: p.maxHp });
      }
      this._emit('save_request', { reason: 'relic_pickup' });
      return;
    }

    if (type === 'biome_exit' && choice.biomeId) {
      var nextBid = choice.biomeId;
      this._beginTransition(function () {
        self.biomeSeed = (self.biomeSeed * 1664525 + 1013904223) >>> 0;
        self.runStats.visitedBiomes.push(nextBid);
        self.generateBiome(nextBid, self.biomeSeed, self.sealTier);
        self._emit('save_request', { reason: 'biome_enter' });
      });
      return;
    }

    if (type === 'oath_stone' && Array.isArray(choice.perks)) {
      p.oathPerks = choice.perks.slice(0, 3);
      var prevMax = p.maxHp;
      p.maxHp = this._calcMaxHp(p);
      if (p.maxHp > prevMax) p.hp += (p.maxHp - prevMax);
      else p.hp = Math.min(p.hp, p.maxHp);
      this._sfx('virtue');
      this._emit('save_request', { reason: 'oath_stone' });
      return;
    }

    if (type === 'reforge_anvil') {
      // 4S/5S Emergency Flask Charge purchase
      if (choice.buyFlask) {
        var fCost = choice.cost || 150;
        if (p.gold < fCost) {
          this._emit('toast', { text: 'NEED ' + fCost + 'G', kind: 'danger' });
          return;
        }
        if (p.flasks < p.maxFlasks) {
          p.gold -= fCost;
          p.flasks++;
          this._sfx('fountain_heal');
          this._emit('toast', { text: '+1 FLASK', kind: 'info' });
          this._emit('save_request', { reason: 'anvil_flask' });
        }
        return;
      }
      if (choice.slot) {
        var rerollCost = choice.cost || 45;
        if (p.gold < rerollCost) {
          this._emit('toast', { text: 'NEED ' + rerollCost + 'G', kind: 'danger' });
          return;
        }
        p.gold -= rerollCost;
        var rng = createRng((Date.now() & 0x7fffffff) ^ this.biomeSeed);
        var gear = choice.slot === 'primary' ? p.primary
          : choice.slot === 'secondary' ? p.secondary
          : choice.slot === 'skill1' ? p.skills[1] : p.skills[0];
        if (gear) {
          gear.affixes = this._rollAffixes(rng, gear.level || 2);
          this._sfx('hit_metal', { pitch: 1.15 });
          this._emit('toast', { text: 'REFORGED', kind: 'virtue' });
        }
        this._emit('save_request', { reason: 'reforge_anvil' });
      }
      return;
    }

    if (type === 'grand_forge' && choice.meta) {
      this.metaSave = this._normalizeMeta(choice.meta);
      if (typeof choice.spentRunShards === 'number' && p) {
        p.emberShards = Math.max(0, p.emberShards - choice.spentRunShards);
      }
      if (p && this.metaSave.upgrades.flask_charges) {
        p.maxFlasks = clamp(this.metaSave.upgrades.flask_charges, 1, 4);
      }
      this._sfx('virtue');
      this._emit('save_request', { reason: 'grand_forge' });
      return;
    }

    if (type === 'forge' && choice.cosmetics) {
      this.updateCosmetics(choice.cosmetics);
      if (choice.meta) this.metaSave = this._normalizeMeta(choice.meta);
      this._sfx('recruit');
      this._emit('save_request', { reason: 'forge_cosmetics' });
      return;
    }

    if (type === 'seal_select' && typeof choice.sealTier === 'number') {
      this.sealTier = clamp(choice.sealTier, 0, this.metaSave.maxSealUnlocked || 0);
      this.metaSave.selectedSeal = this.sealTier;
      this._sfx('boss_bell', { pitch: 1.0 + this.sealTier * 0.08 });
      this._emit('toast', { text: 'SEAL ' + this.sealTier + 'S', kind: 'info' });
      this._emit('save_request', { reason: 'seal_select' });
    }
  };

  // --------------------------------------------------------------------------
  // Spatial Queries, Room Discovery, Camera & State Export
  // --------------------------------------------------------------------------
  GameEngine.prototype._tileAt = function (c, r) {
    if (!this.world || !(r >= 0 && r < this.world.rows && c >= 0 && c < this.world.cols)) return T_SOLID;
    return this.world.tiles[r][c];
  };

  GameEngine.prototype._isSolidAt = function (x, y) {
    var t = this._tileAt(Math.floor(x / TILE), Math.floor(y / TILE));
    return t === T_SOLID || t === T_BREAKABLE || t === T_BREAKABLE_WALL;
  };

  GameEngine.prototype._isTileTypeAt = function (x, y, type) {
    return this._tileAt(Math.floor(x / TILE), Math.floor(y / TILE)) === type;
  };

  GameEngine.prototype._getAllTargets = function () {
    var out = [];
    for (var i = 0; i < this.enemies.length; i++) {
      if (!this.enemies[i].dead) out.push(this.enemies[i]);
    }
    if (this.boss && !this.boss.dead) out.push(this.boss);
    return out;
  };

  GameEngine.prototype._updateRoomDiscovery = function () {
    if (!this.world || !this.player) return;
    var px = this.player.x + this.player.w * 0.5;
    for (var i = 0; i < this.world.rooms.length; i++) {
      var rm = this.world.rooms[i];
      if (!rm.visited && px >= rm.x && px <= rm.x + rm.w) {
        rm.visited = true;
      }
    }
  };

  GameEngine.prototype._updateCamera = function (dt) {
    var p = this.player;
    var w = this.world;
    if (p.state === 'SHATTERED') {
      var dtx = p.x + p.w * 0.5 - this.camera.w * 0.5;
      var dty = p.y + p.h * 0.5 - this.camera.h * 0.24;
      this.camera.tx = dtx;
      this.camera.ty = dty;
      this.camera.x = lerp(this.camera.x, dtx, Math.min(1, dt * 6.5));
      this.camera.y = lerp(this.camera.y, dty, Math.min(1, dt * 6.5));
      return;
    }
    if (this.boss && !this.boss.dead && this.boss.hp > 0) {
      this.camera.kickX = lerp(this.camera.kickX || 0, 0, Math.min(1, dt * 15));
      this.camera.kickY = lerp(this.camera.kickY || 0, 0, Math.min(1, dt * 15));
      var pcxB = p.x + p.w * 0.5;
      var bcxB = this.boss.x + (this.boss.w || 96) * 0.5;
      var midX = pcxB * 0.54 + bcxB * 0.46;
      var btx = clamp(midX - this.camera.w * 0.46, 0, Math.max(0, w.width - this.camera.w));
      var bty = clamp(p.y + p.h * 0.5 - this.camera.h * 0.56, 0, Math.max(0, w.height - this.camera.h));
      this.camera.tx = btx;
      this.camera.ty = bty;
      this.camera.x = clamp(lerp(this.camera.x, btx, Math.min(1, dt * 7.5)) + this.camera.kickX, 0, Math.max(0, w.width - this.camera.w));
      this.camera.y = clamp(lerp(this.camera.y, bty, Math.min(1, dt * 7.0)) + this.camera.kickY, 0, Math.max(0, w.height - this.camera.h));
      return;
    }
    var lookAhead = p.facing * 82;
    this.camera.kickX = lerp(this.camera.kickX || 0, 0, Math.min(1, dt * 15));
    this.camera.kickY = lerp(this.camera.kickY || 0, 0, Math.min(1, dt * 15));
    var tx = clamp(p.x + p.w * 0.5 + lookAhead - this.camera.w * 0.5, 0, Math.max(0, w.width - this.camera.w));
    var ty = clamp(p.y + p.h * 0.5 - this.camera.h * 0.54, 0, Math.max(0, w.height - this.camera.h));
    this.camera.tx = tx;
    this.camera.ty = ty;
    this.camera.x = clamp(lerp(this.camera.x, tx, Math.min(1, dt * 9.5)) + this.camera.kickX, 0, Math.max(0, w.width - this.camera.w));
    this.camera.y = clamp(lerp(this.camera.y, ty, Math.min(1, dt * 8.2)) + this.camera.kickY, 0, Math.max(0, w.height - this.camera.h));
  };

  GameEngine.prototype.getState = function () {
    return {
      mode: this.mode,
      sealTier: this.sealTier,
      biome: this.biome,
      world: this.world,
      player: this.player,
      enemies: this.enemies,
      boss: this.boss,
      doors: this.doors,
      breakables: this.breakables,
      debris: this.debris,
      shardStreams: this.shardStreams,
      transition: this.transition,
      transitionAlpha: this.transition ? this.transition.alpha : 0,
      projectiles: this.projectiles,
      deployables: this.deployables,
      pickups: this.pickups,
      interactables: this.interactables,
      particles: this.particles,
      slashArcs: this.slashArcs,
      debugHitboxes: this.debugHitboxes,
      showHitboxes: !!(this.settings && this.settings.showHitboxes),
      floatingTexts: this.floatingTexts,
      camera: this.camera,
      time: this.time,
      screenShake: this.screenShake,
      hitFlash: this.hitFlash,
      impactFrameTimer: this.impactFrameTimer,
      runStats: this.runStats,
      runSeed: this.runSeed,
      runSeedCode: this.runSeedCode || '',
      activePrompt: this.activePrompt,
      metaSave: this.metaSave
    };
  };

  window.REV.GameEngine = GameEngine;
})();
