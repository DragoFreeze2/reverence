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

  // Tile codes
  var T_EMPTY = 0;
  var T_SOLID = 1;
  var T_PLATFORM = 2;
  var T_BREAKABLE = 3;
  var T_WATER = 4;
  var T_SPIKE = 5;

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
    baseDamage: 24,
    combo: [
      { startup: 0.06, active: 0.09, recovery: 0.13, reach: 68, arc: 145, mult: 1.0, lunge: 95 },
      { startup: 0.06, active: 0.09, recovery: 0.14, reach: 72, arc: 155, mult: 1.15, lunge: 110 },
      { startup: 0.09, active: 0.11, recovery: 0.20, reach: 88, arc: 175, mult: 1.45, lunge: 165 }
    ],
    critCond: 'third_hit',
    critMult: 2.0,
    critDesc: '3rd hit always crits; bonus damage if unharmed for 5s.',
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
    this.projectiles = [];
    this.deployables = [];
    this.pickups = [];
    this.interactables = [];
    this.particles = [];
    this.slashArcs = [];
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
    for (var i = 0; i < 6; i++) {
      ribbon.push({ x: x - i * 6, y: y + 12, ox: x - i * 6, oy: y + 12 });
    }

    var p = {
      x: x,
      y: y,
      w: 22,
      h: 44,
      vx: 0,
      vy: 0,
      facing: 1,
      state: 'IDLE_HOVER',
      onGround: false,
      onOneWay: false,
      inWater: false,
      wallDir: 0, // -1 left wall, 1 right wall
      wallSlide: false,
      coyoteTimer: 0,
      jumpsLeft: 2,
      spinTimer: 0,
      spinAngle: 0,
      dropThroughTimer: 0,
      wallJumpLock: 0,
      afterWallTimer: 0,
      isPlunging: false,
      plungeWindup: 0,

      // Dead Cells Rally (recoverable recent damage)
      rallyHp: 0,
      rallyTimer: 0,

      // Dead Cells Kill Streak & Speed Boost
      killStreak: 0,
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
      gold: (upgrades.starting_gold || 0) * 50,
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
    return Math.round(100 + (v.temper - 1) * 14 + (v.acuity - 1) * 10 + (v.bastion - 1) * 26);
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
    var check = function (item) {
      if (!item || !Array.isArray(item.affixes)) return;
      for (var i = 0; i < item.affixes.length; i++) {
        var a = item.affixes[i];
        if (a && (a.bonusType === bonusType || a.id === bonusType)) {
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
  // Public Lifecycle Methods
  // --------------------------------------------------------------------------
  GameEngine.prototype.startHub = function (metaSave) {
    this.metaSave = this._normalizeMeta(metaSave);
    this.sealTier = clamp(this.metaSave.selectedSeal || 0, 0, this.metaSave.maxSealUnlocked || 0);
    this.mode = 'hub';
    this.modalOpen = false;
    this.activeModal = null;
    this.paused = false;
    this.player = this._createPlayer(160, 420, this.metaSave);
    this.generateBiome('monument_hub', 42, this.sealTier);
    this._emit('toast', { text: 'The Monument Grounds — Awaken at the Fallen Knight\'s Oath', kind: 'info' });
    return this.getState();
  };

  GameEngine.prototype.startRun = function (metaSave, sealTier) {
    this.metaSave = this._normalizeMeta(metaSave);
    if (typeof sealTier === 'number') {
      this.sealTier = clamp(sealTier, 0, this.metaSave.maxSealUnlocked || 0);
    } else {
      this.sealTier = clamp(this.metaSave.selectedSeal || 0, 0, this.metaSave.maxSealUnlocked || 0);
    }
    this.mode = 'combat';
    this.modalOpen = false;
    this.activeModal = null;
    this.paused = false;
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
    this.biomeSeed = (Date.now() & 0x7fffffff) || 7777;
    this.generateBiome('shattered_battlements', this.biomeSeed, this.sealTier);
    this._emit('toast', { text: 'Shattered Battlements — Seal ' + this.sealTier + 'S', kind: 'biome' });
    this._emit('save_request', { reason: 'run_start' });
    return this.getState();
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
      spikes: [],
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
    world.spikes = [];
    for (var r = 0; r < world.rows; r++) {
      for (var c = 0; c < world.cols; c++) {
        var t = world.tiles[r][c];
        if (t === T_WATER) {
          world.waterZones.push({ x: c * TILE, y: r * TILE, w: TILE, h: TILE });
        } else if (t === T_BREAKABLE) {
          world.breakableFloors.push({ c: c, r: r, x: c * TILE, y: r * TILE, w: TILE, h: TILE });
        } else if (t === T_SPIKE) {
          world.spikes.push({ x: c * TILE, y: r * TILE + 12, w: TILE, h: TILE - 12 });
        }
      }
    }
  };

  GameEngine.prototype._resetEntities = function () {
    this.enemies = [];
    this.boss = null;
    this.projectiles = [];
    this.deployables = [];
    this.pickups = [];
    this.interactables = [];
    this.particles = [];
    this.slashArcs = [];
    this.floatingTexts = [];
    this.activePrompt = null;
  };

  GameEngine.prototype._placePlayerAtSpawn = function (world) {
    if (!this.player) return;
    this.player.x = world.spawnX;
    this.player.y = world.spawnY;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.onGround = false;
    this.player.dashTimer = 0;
    this.player.attackSlot = null;
    this.player.state = 'IDLE_HOVER';
    for (var i = 0; i < this.player.ribbon.length; i++) {
      this.player.ribbon[i].x = this.player.x - i * 6;
      this.player.ribbon[i].y = this.player.y + 12;
      this.player.ribbon[i].ox = this.player.ribbon[i].x;
      this.player.ribbon[i].oy = this.player.ribbon[i].y;
    }
    this.camera.x = Math.max(0, this.player.x - this.camera.w * 0.4);
    this.camera.y = Math.max(0, this.player.y - this.camera.h * 0.55);
  };

  // --------------------------------------------------------------------------
  // Procedural Biome & Hub Generator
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
    this._setAmbient(biome.ambientType || 'wind', 0.65);

    var rng = createRng(this.biomeSeed);
    var roomCount = clamp(biome.roomCount || 6, 5, 9);
    var roomW = 24; // tiles per room (768px)
    var rows = 24;  // 768px tall
    var cols = roomCount * roomW + 4;
    var world = this._createEmptyWorld(cols, rows);
    var floorRow = rows - 4;

    // Outer solid shell
    this._fillTiles(world, 0, 0, cols, 2, T_SOLID);
    this._fillTiles(world, 0, rows - 2, cols, 2, T_SOLID);
    this._fillTiles(world, 0, 0, 2, rows, T_SOLID);
    this._fillTiles(world, cols - 2, 0, 2, rows, T_SOLID);

    // Base continuous stone floor with variation
    this._fillTiles(world, 2, floorRow, cols - 4, 2, T_SOLID);

    var tier = Math.max(1, biome.tier || 1);
    var enemyTarget = clamp(12 + tier * 3 + (this.sealTier || 0) * 2, 12, 28);
    var enemyPool = Array.isArray(biome.enemyPool) && biome.enemyPool.length
      ? biome.enemyPool
      : ['errant_halberd', 'twin_sabers', 'shield_warden', 'pendulum_turret'];

    var virtueRooms = [];
    var shrineRooms = [];
    var loreRooms = [];
    var cursedRoom = Math.max(2, Math.floor(roomCount * 0.65));

    // Distribute landmarks across rooms (skip room 0 = entry, last room = exit)
    for (var ri = 1; ri < roomCount - 1; ri++) {
      if (ri === 1 || ri === Math.floor(roomCount / 2) || (roomCount >= 7 && ri === roomCount - 2)) {
        virtueRooms.push(ri);
      }
      if (ri === 2 || ri === Math.max(3, roomCount - 2)) {
        shrineRooms.push(ri);
      }
      if (ri === 1 || ri === Math.max(2, roomCount - 3)) {
        loreRooms.push(ri);
      }
    }

    var spawnedEnemies = 0;

    for (var rIdx = 0; rIdx < roomCount; rIdx++) {
      var rx = 2 + rIdx * roomW;
      var roomKind = rIdx === 0 ? 'entry' : (rIdx === roomCount - 1 ? 'exit' : 'combat');
      world.rooms.push({
        id: 'room_' + rIdx,
        index: rIdx,
        x: rx * TILE,
        y: 2 * TILE,
        w: roomW * TILE,
        h: (rows - 4) * TILE,
        kind: roomKind,
        visited: rIdx === 0
      });

      // Decorative torches & shattered banners
      world.torches.push({ x: (rx + 5) * TILE, y: (floorRow - 3) * TILE, color: biome.palette.accent, radius: 135 });
      world.torches.push({ x: (rx + roomW - 5) * TILE, y: (floorRow - 3) * TILE, color: biome.palette.accent, radius: 135 });
      if (rng() < 0.75) {
        world.banners.push({ x: (rx + 12) * TILE, y: 3 * TILE, color: biome.palette.accent, length: 84 + Math.floor(rng() * 40) });
      }

      // Room doorway pillar separator (with wide passable opening)
      if (rIdx > 0) {
        this._fillTiles(world, rx, 2, 1, floorRow - 7, T_SOLID);
      }

      // Entry room: safe landing + first sign
      if (rIdx === 0) {
        world.spawnX = (rx + 4) * TILE;
        world.spawnY = (floorRow - 2) * TILE;
        // Intro elevated platform for quick movement feel
        this._fillTiles(world, rx + 11, floorRow - 3, 7, 1, T_PLATFORM);
        continue;
      }

      // Procedural room templates (Dead Cells-style platforming clearances)
      var archetype = Math.floor(rng() * 4);
      if (rIdx === cursedRoom) archetype = 4; // secret plunge-floor cellar

      if (archetype === 0) {
        // Tiered Courtyard: 2 mid platforms + 1 upper bridge
        this._fillTiles(world, rx + 3, floorRow - 3, 6, 1, T_PLATFORM);
        this._fillTiles(world, rx + 14, floorRow - 3, 6, 1, T_PLATFORM);
        this._fillTiles(world, rx + 8, floorRow - 6, 8, 1, T_PLATFORM);
      } else if (archetype === 1) {
        // Wall-Jump Shaft & High Balcony
        this._fillTiles(world, rx + 7, floorRow - 8, 1, 6, T_SOLID);
        this._fillTiles(world, rx + 12, floorRow - 8, 1, 6, T_SOLID);
        this._fillTiles(world, rx + 2, floorRow - 4, 5, 1, T_PLATFORM);
        this._fillTiles(world, rx + 13, floorRow - 6, 8, 1, T_PLATFORM);
        this._fillTiles(world, rx + 7, floorRow - 9, 6, 1, T_PLATFORM);
      } else if (archetype === 2) {
        // Stepped Battlements + Optional Water Pool or Spike Pit
        this._fillTiles(world, rx + 4, floorRow - 2, 4, 2, T_SOLID);
        this._fillTiles(world, rx + 15, floorRow - 3, 4, 3, T_SOLID);
        this._fillTiles(world, rx + 9, floorRow - 5, 6, 1, T_PLATFORM);
        if (biome.hasWater) {
          this._fillTiles(world, rx + 8, floorRow, 7, 1, T_WATER);
        } else if (rng() < 0.55) {
          this._fillTiles(world, rx + 9, floorRow - 1, 3, 1, T_SPIKE);
        }
      } else if (archetype === 3) {
        // Belfry Bridges (great for vertical aerial combat)
        this._fillTiles(world, rx + 3, floorRow - 3, 5, 1, T_PLATFORM);
        this._fillTiles(world, rx + 10, floorRow - 5, 5, 1, T_PLATFORM);
        this._fillTiles(world, rx + 16, floorRow - 3, 5, 1, T_PLATFORM);
        this._fillTiles(world, rx + 7, floorRow - 8, 10, 1, T_PLATFORM);
        if (biome.hasWater) {
          this._fillTiles(world, rx + 5, floorRow, 12, 1, T_WATER);
        }
      } else {
        // Cursed Vault Alcove with Breakable Plunge Floor!
        this._fillTiles(world, rx + 4, floorRow - 4, 16, 1, T_SOLID);
        this._fillTiles(world, rx + 10, floorRow - 4, 4, 1, T_BREAKABLE);
        this._fillTiles(world, rx + 2, floorRow - 2, 2, 1, T_PLATFORM);
        this._fillTiles(world, rx + 20, floorRow - 2, 2, 1, T_PLATFORM);
        this._fillTiles(world, rx + 8, floorRow - 7, 8, 1, T_PLATFORM);
      }

      // Populate Interactables in this room
      if (virtueRooms.indexOf(rIdx) !== -1) {
        this.interactables.push({
          id: 'virtue_' + rIdx,
          kind: 'virtue_pick',
          x: (rx + 11) * TILE,
          y: (floorRow - 6) * TILE,
          label: 'Virtue Pedestal',
          sublabel: 'Temper / Acuity / Bastion',
          used: false
        });
      }

      if (shrineRooms.indexOf(rIdx) !== -1) {
        var offer = this._rollRandomRelicOffer(rng, tier);
        var isShop = rIdx > 2 && rng() < 0.5;
        this.interactables.push({
          id: 'shrine_' + rIdx,
          kind: 'relic_pickup',
          x: (rx + 17) * TILE,
          y: floorRow * TILE,
          label: isShop ? 'Oath Forge Pedestal (' + offer.cost + 'g)' : 'Oath Shrine: ' + offer.item.name,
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
            x: (rx + 5) * TILE,
            y: floorRow * TILE,
            label: 'Etched Lore Tablet',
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
          x: (rx + 12) * TILE,
          y: floorRow * TILE,
          label: 'Cursed Vault (5-Kill Oath)',
          sublabel: 'High-Tier Relic + Virtue',
          offer: cursedOffer,
          used: false
        });
      }

      // Spawn enemies in combat rooms
      if (rIdx > 0) {
        var roomsLeft = roomCount - rIdx;
        var remaining = Math.max(0, enemyTarget - spawnedEnemies);
        var countHere = roomsLeft <= 1 ? remaining : clamp(Math.round(remaining / roomsLeft + (rng() - 0.35)), 2, 5);
        for (var e = 0; e < countHere; e++) {
          var enemyType = enemyPool[Math.floor(rng() * enemyPool.length)];
          var ex = (rx + 4 + Math.floor(rng() * (roomW - 8))) * TILE;
          var ey = (floorRow - 1) * TILE - 10;
          if (e % 2 === 1 && archetype !== 4) {
            ey = (floorRow - 4) * TILE - 10;
          }
          this.enemies.push(this._createEnemy(enemyType, ex, ey, tier, rng));
          spawnedEnemies++;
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
          label: hasBoss ? 'Boss Sanctum Gate' : 'Transition Sanctuary Gate',
          sublabel: hasBoss ? 'Confront the Guardian' : 'Grand Forge & Next Route',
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

  GameEngine.prototype._generateMonumentHub = function () {
    this.biome = this._getBiomeDef('monument_hub');
    this.mode = 'hub';
    this._setAmbient('wind', 0.45);

    var cols = 56;
    var rows = 18;
    var world = this._createEmptyWorld(cols, rows);
    var floorRow = rows - 3;

    this._fillTiles(world, 0, 0, cols, 2, T_SOLID);
    this._fillTiles(world, 0, floorRow, cols, 3, T_SOLID);
    this._fillTiles(world, 0, 0, 2, rows, T_SOLID);
    this._fillTiles(world, cols - 2, 0, 2, rows, T_SOLID);

    // Practice platforms for testing jumps/wall-impale in hub
    this._fillTiles(world, 18, floorRow - 3, 6, 1, T_PLATFORM);
    this._fillTiles(world, 28, floorRow - 5, 6, 1, T_PLATFORM);

    world.rooms.push({
      id: 'hub_courtyard',
      index: 0,
      x: 2 * TILE,
      y: 2 * TILE,
      w: (cols - 4) * TILE,
      h: (rows - 5) * TILE,
      kind: 'hub',
      visited: true
    });

    for (var tx = 6; tx < cols - 4; tx += 10) {
      world.torches.push({ x: tx * TILE, y: (floorRow - 3) * TILE, color: '#e8a848', radius: 150 });
      world.banners.push({ x: (tx + 3) * TILE, y: 2 * TILE, color: '#9e2b2b', length: 92 });
    }

    world.spawnX = 7 * TILE;
    world.spawnY = (floorRow - 2) * TILE;

    var rng = createRng(99);
    var starterOffer = this._rollRandomRelicOffer(rng, 1, 'primary');

    this.interactables = [
      {
        id: 'hub_monument',
        kind: 'lore_tablet',
        x: 6 * TILE,
        y: floorRow * TILE,
        label: 'The Fallen Knight\'s Monument',
        sublabel: 'Read Inscription',
        tablet: {
          id: 'monument_intro',
          title: 'The Broken Oath',
          text: 'Here stood an oathbound blade when the Iron Edict fell. No voice remains — only forged steel, a tattered crimson ribbon, and the ascent through the Citadel.'
        },
        used: false
      },
      {
        id: 'hub_reforge',
        kind: 'forge',
        x: 14 * TILE,
        y: floorRow * TILE,
        label: 'Reforge Pedestal',
        sublabel: 'Customize Blade & Ribbon',
        used: false
      },
      {
        id: 'hub_grand_forge',
        kind: 'grand_forge',
        x: 22 * TILE,
        y: floorRow * TILE,
        label: 'Grand Forge',
        sublabel: 'Permanent Ember Upgrades',
        used: false
      },
      {
        id: 'hub_seal_pedestal',
        kind: 'seal_select',
        x: 30 * TILE,
        y: floorRow * TILE,
        label: 'Sovereign Seal Pedestal',
        sublabel: 'Current: ' + this.sealTier + 'S (Unlocked: ' + (this.metaSave.maxSealUnlocked || 0) + 'S)',
        used: false
      },
      {
        id: 'hub_starter_rack',
        kind: 'relic_pickup',
        x: 38 * TILE,
        y: floorRow * TILE,
        label: 'Starter Weapon Rack',
        sublabel: starterOffer.item.name,
        cost: 0,
        offer: starterOffer,
        used: false
      },
      {
        id: 'hub_citadel_gate',
        kind: 'biome_exit',
        x: 49 * TILE,
        y: floorRow * TILE,
        label: 'Iron Citadel Gate',
        sublabel: 'Begin Ascent (Shattered Battlements)',
        targetType: 'start_run',
        used: false
      }
    ];

    this._rebuildWorldFeatures(world);
    this.world = world;
    this._placePlayerAtSpawn(world);
    return this.getState();
  };

  GameEngine.prototype._generateTransitionRoom = function (fromBiomeId) {
    this.prevBiomeId = fromBiomeId;
    var prevBiome = this._getBiomeDef(fromBiomeId);
    this.biome = {
      id: 'transition_room',
      name: 'Sanctuary Between Spires',
      tier: prevBiome.tier,
      nextBiomes: prevBiome.nextBiomes || ['great_armory'],
      palette: prevBiome.palette,
      ambientType: 'foundry',
      hasWater: false
    };
    this.mode = 'transition';
    this._setAmbient('foundry', 0.4);

    // Refill flasks per Seal Tier rules
    if (this.player) {
      var sealCfg = this._getSealConfig(this.sealTier);
      if (sealCfg.flaskRefill === 'full') {
        this.player.flasks = this.player.maxFlasks;
        this.player.hp = this.player.maxHp;
      } else if (sealCfg.flaskRefill === 'two') {
        this.player.flasks = Math.min(this.player.maxFlasks, this.player.flasks + 2);
      } else if (sealCfg.flaskRefill === 'one') {
        this.player.flasks = Math.min(this.player.maxFlasks, this.player.flasks + 1);
      }
    }

    var cols = 48;
    var rows = 17;
    var world = this._createEmptyWorld(cols, rows);
    var floorRow = rows - 3;

    this._fillTiles(world, 0, 0, cols, 2, T_SOLID);
    this._fillTiles(world, 0, floorRow, cols, 3, T_SOLID);
    this._fillTiles(world, 0, 0, 2, rows, T_SOLID);
    this._fillTiles(world, cols - 2, 0, 2, rows, T_SOLID);

    world.rooms.push({
      id: 'transition_sanctuary',
      index: 0,
      x: 2 * TILE,
      y: 2 * TILE,
      w: (cols - 4) * TILE,
      h: (rows - 5) * TILE,
      kind: 'transition',
      visited: true
    });

    for (var tx = 7; tx < cols - 5; tx += 9) {
      world.torches.push({ x: tx * TILE, y: (floorRow - 3) * TILE, color: '#f0b85b', radius: 145 });
    }

    world.spawnX = 6 * TILE;
    world.spawnY = (floorRow - 2) * TILE;

    this.interactables = [
      {
        id: 'trans_grand_forge',
        kind: 'grand_forge',
        x: 13 * TILE,
        y: floorRow * TILE,
        label: 'Grand Forge',
        sublabel: 'Bank Ember Shards (' + (this.player ? this.player.emberShards : 0) + ')',
        used: false
      },
      {
        id: 'trans_oath_stone',
        kind: 'oath_stone',
        x: 22 * TILE,
        y: floorRow * TILE,
        label: 'Oath Stone',
        sublabel: 'Equip Oath Perks (' + (this.player ? this.player.oathPerks.length : 0) + '/3)',
        used: false
      },
      {
        id: 'trans_reforge_anvil',
        kind: 'reforge_anvil',
        x: 31 * TILE,
        y: floorRow * TILE,
        label: 'Reforge Anvil',
        sublabel: 'Reroll Forge Affixes',
        used: false
      },
      {
        id: 'trans_next_gate',
        kind: 'biome_exit',
        x: 42 * TILE,
        y: floorRow * TILE,
        label: 'Citadel Ascent Gate',
        sublabel: 'Choose Next Biome',
        targetType: 'choose_next',
        nextBiomes: prevBiome.nextBiomes || ['great_armory'],
        used: false
      }
    ];

    this._rebuildWorldFeatures(world);
    this.world = world;
    this._placePlayerAtSpawn(world);
    this._emit('save_request', { reason: 'transition_room' });
    return this.getState();
  };

  GameEngine.prototype._generateBossArena = function (bossId, fromBiomeId) {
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
      hasWater: false,
      isBossArena: true
    };
    this.mode = 'boss';
    this.runStats.flawlessBoss = true;
    this._setAmbient(parentBiome.ambientType || 'belfry', 0.95);

    var cols = 44;
    var rows = 19;
    var world = this._createEmptyWorld(cols, rows);
    var floorRow = rows - 3;

    this._fillTiles(world, 0, 0, cols, 2, T_SOLID);
    this._fillTiles(world, 0, floorRow, cols, 3, T_SOLID);
    this._fillTiles(world, 0, 0, 2, rows, T_SOLID);
    this._fillTiles(world, cols - 2, 0, 2, rows, T_SOLID);

    // 3 tactical elevated one-way platforms
    this._fillTiles(world, 8, floorRow - 4, 7, 1, T_PLATFORM);
    this._fillTiles(world, 19, floorRow - 6, 6, 1, T_PLATFORM);
    this._fillTiles(world, 29, floorRow - 4, 7, 1, T_PLATFORM);

    world.rooms.push({
      id: 'boss_arena_' + bDef.id,
      index: 0,
      x: 2 * TILE,
      y: 2 * TILE,
      w: (cols - 4) * TILE,
      h: (rows - 5) * TILE,
      kind: 'boss',
      visited: true
    });

    for (var tx = 6; tx < cols - 4; tx += 8) {
      world.torches.push({ x: tx * TILE, y: (floorRow - 3) * TILE, color: bDef.color || '#d6a44b', radius: 165 });
    }

    world.spawnX = 6 * TILE;
    world.spawnY = (floorRow - 2) * TILE;

    var sealCfg = this._getSealConfig(this.sealTier);
    var maxHp = Math.round((bDef.hp || 800) * (sealCfg.hpMult || 1.0));
    this.boss = {
      uid: this.nextEntityId++,
      id: bDef.id,
      name: bDef.name,
      subtitle: bDef.subtitle || '',
      x: (cols - 12) * TILE,
      y: (floorRow - 4) * TILE,
      w: bDef.size || 88,
      h: bDef.size || 88,
      vx: 0,
      vy: 0,
      facing: -1,
      hp: maxHp,
      maxHp: maxHp,
      damage: Math.round((bDef.damage || 22) * (sealCfg.dmgMult || 1.0)),
      phase: 1,
      maxPhases: bDef.phases || 2,
      patterns: Array.isArray(bDef.patterns) && bDef.patterns.length ? bDef.patterns : ['bell_slam', 'sonic_ring'],
      patternIndex: 0,
      state: 'idle', // 'idle' | 'telegraph' | 'attack' | 'recover'
      stateTimer: 1.1,
      activePattern: null,
      telegraphTimer: 0,
      attackFired: false,
      shards: bDef.shards || 35,
      gold: bDef.gold || 200,
      color: bDef.color || '#d6a44b',
      statuses: this._createStatusBag(),
      staggerTimer: 0,
      hurtFlash: 0,
      dead: false,
      homeY: (floorRow - 5) * TILE
    };

    this._rebuildWorldFeatures(world);
    this.world = world;
    this._placePlayerAtSpawn(world);
    this._sfx('boss_bell');
    this._emit('toast', { text: bDef.name + ' — ' + (bDef.subtitle || 'Guardian'), kind: 'boss' });
    return this.getState();
  };

  // --------------------------------------------------------------------------
  // Enemy & Loot Factories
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
    var sealCfg = this._getSealConfig(this.sealTier);
    var isElite = (tier >= 1 && rng() < 0.16);
    var tierScale = 1 + (tier - 1) * 0.36;
    var hp = Math.round((def.hp || 75) * tierScale * (sealCfg.hpMult || 1.0) * (isElite ? 1.85 : 1.05));
    var dmg = Math.round((def.damage || 14) * 1.48 * (1 + (tier - 1) * 0.24) * (sealCfg.dmgMult || 1.0) * (isElite ? 1.28 : 1.0));
    var sz = (def.size || 34) + (isElite ? 6 : 0);

    return {
      uid: this.nextEntityId++,
      id: def.id,
      name: (isElite ? 'Elite ' : '') + def.name,
      isElite: isElite,
      aiType: def.aiType || 'melee_lunge',
      x: x,
      y: y,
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
      telegraphDur: Math.max(0.32, (def.telegraph || 0.44) * (isElite ? 0.84 : 0.94)),
      attackCooldown: Math.max(0.55, (def.cooldown || 1.35) * (isElite ? 0.68 : 0.78)),
      xpShards: Math.round((def.xpShards || 3) * (isElite ? 2.6 : 1)),
      gold: Math.round((def.gold || 18) * (isElite ? 2.5 : 1)),
      color: isElite ? '#ff4058' : (def.color || '#9aa4b8'),
      shieldFront: def.aiType === 'shielded' || def.id === 'shield_warden',
      shieldedByObelisk: 0,
      state: 'patrol', // 'patrol' | 'chase' | 'telegraph' | 'attack' | 'recover' | 'stagger'
      stateTimer: 0.6 + rng() * 1.0,
      attackFired: false,
      cooldownTimer: 0.4 + rng() * 0.5,
      patrolDir: rng() < 0.5 ? -1 : 1,
      statuses: this._createStatusBag(),
      staggerTimer: 0,
      hurtFlash: 0,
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
        text: 'The banners tore before the wall broke. Only steel remembers the vow.'
      };
    }
    var discovered = this.metaSave.discoveredLore || [];
    var unseen = all.filter(function (t) {
      var matchBiome = !t.biome || t.biome === biomeId;
      return matchBiome && discovered.indexOf(t.id) === -1;
    });
    if (unseen.length) return unseen[Math.floor(rng() * unseen.length)];
    var matching = all.filter(function (t) { return !t.biome || t.biome === biomeId; });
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

    if (this.paused || this.modalOpen || !this.player || !this.world) {
      this._capturePrevInput(inp);
      return;
    }

    this.time += clampedDt;
    if (this.mode === 'combat' || this.mode === 'boss') {
      this.runStats.elapsed += clampedDt;
    }

    // Decay Impact Frame & Camera Micro-Zoom Punch
    if (this.impactFrameTimer > 0) {
      this.impactFrameTimer = Math.max(0, this.impactFrameTimer - clampedDt);
    }
    if (this.deathSeqTimer > 0) {
      this.deathSeqTimer = Math.max(0, this.deathSeqTimer - clampedDt);
      if (this.deathSeqTimer <= 0 && this.pendingRunEnd) {
        var payload = this.pendingRunEnd;
        this.pendingRunEnd = null;
        this.modalOpen = true;
        this._emit('run_end', payload);
      }
    }
    if (this.camera && this.camera.zoom !== 1.0 && !(this.deathSeqTimer > 0)) {
      this.camera.zoom = lerp(this.camera.zoom || 1.0, 1.0, Math.min(1, clampedDt * 14));
      if (Math.abs(this.camera.zoom - 1.0) < 0.002) this.camera.zoom = 1.0;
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

    // Update combat tension audio pulse
    if (this.sound && typeof this.sound.updateCombatPulse === 'function') {
      var inCombat = this.mode === 'boss' || this._anyEnemyAggro();
      try {
        this.sound.updateCombatPulse(inCombat, this.mode === 'boss' && this.boss && !this.boss.dead, clampedDt);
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
    for (var i = 0; i < this.enemies.length; i++) {
      var e = this.enemies[i];
      if (!e.dead && (e.state === 'chase' || e.state === 'telegraph' || e.state === 'attack')) return true;
    }
    return false;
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
    this._updateParticlesAndVfx(dt);
    this._updateInteractPrompt();
    this._updateRoomDiscovery();
    this._updateCamera(dt);
  };

  // --------------------------------------------------------------------------
  // Kinetic Sword Controller
  // --------------------------------------------------------------------------
  GameEngine.prototype._updatePlayer = function (dt, inp) {
    var p = this.player;
    p.hoverPhase += dt * 4.2;

    // Timers
    if (p.coyoteTimer > 0) p.coyoteTimer -= dt;
    if (p.jumpBuffer > 0) p.jumpBuffer -= dt;
    if (p.dashBuffer > 0) p.dashBuffer -= dt;
    if (p.primaryBuffer > 0) p.primaryBuffer -= dt;
    if (p.secondaryBuffer > 0) p.secondaryBuffer -= dt;
    if (p.dashCooldown > 0) p.dashCooldown -= dt;
    if (p.invulnTimer > 0) p.invulnTimer -= dt;
    if (p.perfectPhaseWindow > 0) p.perfectPhaseWindow -= dt;
    if (p.perfectPhaseRing > 0) p.perfectPhaseRing -= dt;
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
    if (p.parryTimer > 0) p.parryTimer -= dt;
    if (p.blockTimer > 0) p.blockTimer -= dt;
    if (p.riposteTimer > 0) p.riposteTimer -= dt;
    if (p.vengeanceTimer > 0) p.vengeanceTimer -= dt;
    if (p.wardTimer > 0) p.wardTimer -= dt;
    if (p.hurtFlash > 0) p.hurtFlash -= dt;
    if (p.healFlash > 0) p.healFlash -= dt;
    if (p.staggerTimer > 0) p.staggerTimer -= dt;
    if (p.secondaryCooldown > 0) p.secondaryCooldown -= dt;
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

    var moveX = clamp((inp.moveX || inp.move_x || 0), -1, 1);
    var downHeld = !!inp.down || (inp.moveY || inp.move_y || 0) > 0.55;

    // Auto-Hit assist mode
    if (this.settings.autoHit && p.dashTimer <= 0 && !p.attackSlot && p.staggerTimer <= 0 && p.state !== 'PLUNGE_SLAM') {
      if (this._hasEnemyInFrontRange(p)) {
        p.primaryBuffer = 0.08;
      }
    }

    // Phase-Dash (can cancel attack recovery!)
    var canDashCancel = !p.attackSlot || p.attackPhase === 'recovery' || p.attackPhase === 'startup';
    if (p.dashBuffer > 0 && p.dashCooldown <= 0 && p.dashTimer <= 0 && p.staggerTimer <= 0 && canDashCancel) {
      p.dashBuffer = 0;
      p.attackSlot = null;
      p.attackPhase = null;
      if (Math.abs(moveX) > 0.15) p.facing = moveX > 0 ? 1 : -1;
      p.dashTimer = 0.17;
      p.dashCooldownMax = 0.42;
      p.dashCooldown = p.dashCooldownMax;
      p.invulnTimer = 0.22;
      p.perfectPhaseWindow = 0.11;
      p.vx = p.facing * 760;
      p.vy = 0;
      p.state = 'PHASE_DASH';
      this._sfx('dash');
      this._spawnSparks(p.x + p.w * 0.5, p.y + p.h * 0.5, 8, '#a8dcff', -p.facing * 120, 0);

      // Affix: Dash leaves Pitch
      if (this._getAffixBonus(null, 'dash_pitch') > 0) {
        this._spawnPitchZone(p.x + p.w * 0.5, p.y + p.h, 3.5);
      }
    }

    // Active Phase-Dash update
    if (p.dashTimer > 0) {
      p.dashTimer -= dt;
      p.vx = p.facing * 760;
      p.vy = 0;
      if (Math.random() < 0.75) {
        p.afterimages.push({ x: p.x, y: p.y, facing: p.facing, alpha: 0.65, angle: p.facing * 1.4 });
      }
      // Static Momentum perk: Phase-Dashing shocks passed enemies
      if (this._hasPerk('static_momentum')) {
        this._checkDashShock(p);
      }
      this._moveAndCollidePlayer(dt, false);
      if (p.dashTimer <= 0) {
        p.vx *= 0.42;
        p.state = p.onGround ? 'MOVE' : 'AIR_FALL';
      }
      return;
    }

    // Active Plunge-Strike update (Dead Cells Ground Smash)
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
        return;
      }
      p.vx *= 0.85;
      p.vy = 980;
      if (Math.random() < 0.85) {
        this._spawnSparks(p.x + p.w * 0.5 + (Math.random() * 10 - 5), p.y + 4, 1, '#d8f3ff', 0, -240);
      }
      this._moveAndCollidePlayer(dt, true);
      if (p.onGround) {
        this._onPlungeLand();
      }
      return;
    } else {
      p.isPlunging = false;
    }

    // Jump / Drop-Through / Plunge / Wall-Jump
    if (p.jumpBuffer > 0 && p.staggerTimer <= 0) {
      if (downHeld && p.onGround && p.onOneWay) {
        // Drop through one-way platform
        p.jumpBuffer = 0;
        p.dropThroughTimer = 0.20;
        p.y += 4;
        p.vy = 120;
        p.onGround = false;
      } else if (downHeld && !p.onGround) {
        // Plunge-Strike (Ground Smash with crisp apex freeze & tip straight down!)
        p.jumpBuffer = 0;
        p.attackSlot = null;
        p.state = 'PLUNGE_SLAM';
        p.isPlunging = true;
        p.plungeWindup = 0.065;
        p.bladeAngle = Math.PI;
        p.angle = Math.PI;
        p.spinTimer = 0;
        p.spinAngle = 0;
        p.vy = 0;
        p.vx = 0;
        this._spawnSparks(p.x + p.w * 0.5, p.y + p.h * 0.65, 10, '#d8f3ff', 0, -70);
        this._sfx('plunge');
        return;
      } else if (p.wallDir !== 0 && !p.onGround) {
        // Wall-Impale Vault (Wall-Jump)
        p.jumpBuffer = 0;
        p.facing = -p.wallDir;
        p.vx = -p.wallDir * 350;
        p.vy = -530;
        p.wallJumpLock = 0.12;
        p.afterWallTimer = 1.6;
        p.jumpsLeft = 1;
        p.spinTimer = 0.22;
        this._sfx('wall_impale');
        this._spawnSparks(p.x + (p.wallDir > 0 ? p.w : 0), p.y + 18, 10, '#ffd480', -p.wallDir * 140, -80);
      } else if (p.coyoteTimer > 0) {
        // Ground / Coyote Jump
        p.jumpBuffer = 0;
        p.coyoteTimer = 0;
        p.onGround = false;
        p.vy = -560;
        p.jumpsLeft = 1;
        this._sfx('jump');
        this._spawnSparks(p.x + p.w * 0.5, p.y + p.h, 5, '#cfd8e8', 0, -40);
      } else if (p.jumpsLeft > 0) {
        // Double Spin-Jump
        p.jumpBuffer = 0;
        p.vy = -515;
        p.jumpsLeft--;
        p.spinTimer = 0.28;
        this._sfx('jump', { pitch: 1.18 });
        this._spawnSparks(p.x + p.w * 0.5, p.y + p.h * 0.5, 8, '#e8f1ff', 0, 20);
      }
    }

    // Start Primary or Secondary Attack
    if (!p.attackSlot && p.staggerTimer <= 0) {
      if (p.primaryBuffer > 0) {
        p.primaryBuffer = 0;
        this._startPrimaryAttack();
      } else if (p.secondaryBuffer > 0 && p.secondaryCooldown <= 0) {
        p.secondaryBuffer = 0;
        this._startSecondaryAttack();
      }
    }

    // Update Active Attack
    if (p.attackSlot) {
      this._updatePlayerAttack(dt);
    }

    // Horizontal Movement (boosted +32% during Dead Cells Speed Boost!)
    if (p.wallJumpLock <= 0 && p.staggerTimer <= 0) {
      var spdMult = p.speedBoostTimer > 0 ? 1.32 : 1.0;
      var accel = (p.onGround ? 2800 : 2000) * spdMult;
      var decel = p.onGround ? 2600 : 900;
      var maxSpd = (p.attackSlot ? 140 : 325) * spdMult;
      if (Math.abs(moveX) > 0.1) {
        if (!p.attackSlot) p.facing = moveX > 0 ? 1 : -1;
        p.vx = clamp(p.vx + moveX * accel * dt, -maxSpd, maxSpd);
      } else {
        var stepDec = decel * dt;
        if (Math.abs(p.vx) <= stepDec) p.vx = 0;
        else p.vx -= Math.sign(p.vx) * stepDec;
      }
    }

    // Gravity & Wall-Impale slow-slide
    var grav = 1550;
    p.vy = Math.min(720, p.vy + grav * dt);

    // Move & Collide
    this._moveAndCollidePlayer(dt, false);

    // Wall-Impale detection when airborne and pressing toward wall
    p.wallDir = 0;
    if (!p.onGround && p.vy > 0) {
      if (this._isSolidAt(p.x + p.w + 2, p.y + 10) || this._isSolidAt(p.x + p.w + 2, p.y + p.h - 10)) {
        if (moveX > 0.1) p.wallDir = 1;
      } else if (this._isSolidAt(p.x - 2, p.y + 10) || this._isSolidAt(p.x - 2, p.y + p.h - 10)) {
        if (moveX < -0.1) p.wallDir = -1;
      }
      if (p.wallDir !== 0) {
        p.vy = Math.min(p.vy, 115);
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

    // Blade lean angle for crisp kinetic feel
    if (p.spinTimer > 0) {
      p.spinAngle = (1 - p.spinTimer / 0.28) * Math.PI * 2 * p.facing;
    } else {
      p.spinAngle = 0;
    }
    if (!p.attackSlot) {
      if (p.spinTimer > 0) {
        p.bladeAngle = p.spinAngle;
      } else {
        p.bladeAngle = lerp(p.bladeAngle, (p.vx / 325) * 0.28, Math.min(1, dt * 14));
      }
    }
    p.angle = p.bladeAngle;

    // Water & Spike checks
    p.inWater = this._isTileTypeAt(p.x + p.w * 0.5, p.y + p.h - 4, T_WATER);
    if (this._isTileTypeAt(p.x + p.w * 0.5, p.y + p.h - 6, T_SPIKE)) {
      this._damagePlayer(14, p.x, p.y, 'spike');
    }
  };

  GameEngine.prototype._moveAndCollidePlayer = function (dt, isPlunge) {
    var p = this.player;
    var world = this.world;

    // Horizontal
    p.x += p.vx * dt;
    p.x = clamp(p.x, TILE * 2, world.width - TILE * 2 - p.w);
    if (p.vx > 0) {
      if (this._isSolidAt(p.x + p.w, p.y + 4) || this._isSolidAt(p.x + p.w, p.y + p.h - 4)) {
        p.x = Math.floor((p.x + p.w) / TILE) * TILE - p.w - 0.01;
        p.vx = 0;
      }
    } else if (p.vx < 0) {
      if (this._isSolidAt(p.x, p.y + 4) || this._isSolidAt(p.x, p.y + p.h - 4)) {
        p.x = (Math.floor(p.x / TILE) + 1) * TILE + 0.01;
        p.vx = 0;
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
        if (t === T_SOLID || t === T_BREAKABLE) {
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
        if (tt === T_SOLID || tt === T_BREAKABLE) {
          p.y = (topRow + 1) * TILE + 0.01;
          p.vy = 0;
          break;
        }
      }
    }
  };

  GameEngine.prototype._shatterBreakableFloor = function (c, r) {
    // Break contiguous breakable tiles in that row
    for (var cc = c - 3; cc <= c + 3; cc++) {
      if (this._tileAt(cc, r) === T_BREAKABLE) {
        this.world.tiles[r][cc] = T_EMPTY;
        this._spawnSparks(cc * TILE + 16, r * TILE + 16, 10, '#c2a67a', 0, 80);
      }
    }
    this._rebuildWorldFeatures(this.world);
    this._sfx('shatter');
    this.screenShake = Math.max(this.screenShake, 10);
  };

  GameEngine.prototype._onPlungeLand = function () {
    var p = this.player;
    p.state = 'IDLE_HOVER';
    p.isPlunging = false;
    p.plungeWindup = 0;
    p.bladeAngle = 0;
    p.angle = 0;
    var radius = this._hasPerk('seismic_plunge') ? 210 : 132;
    var baseDmg = Math.round((p.primary ? p.primary.baseDamage : 24) * 1.65);
    this._sfx('plunge');
    this.hitstopTimer = Math.max(this.hitstopTimer, 0.055);
    this.screenShake = Math.max(this.screenShake, 12);
    this._spawnSparks(p.x + p.w * 0.5, p.y + p.h, 22, '#e8f4ff', 0, -170);
    this._spawnSparks(p.x + p.w * 0.5, p.y + p.h, 14, '#8b97ad', 0, -95);
    // Twin expanding ground shockwave arcs
    this.slashArcs.push({
      x: p.x + p.w * 0.5,
      y: p.y + p.h - 4,
      radius: radius,
      startAngle: Math.PI,
      endAngle: Math.PI * 2,
      color: '#e8f4ff',
      life: 0.24,
      maxLife: 0.24
    });
    this.slashArcs.push({
      x: p.x + p.w * 0.5,
      y: p.y + p.h - 4,
      radius: radius * 0.68,
      startAngle: Math.PI,
      endAngle: Math.PI * 2,
      color: '#ff9c38',
      life: 0.18,
      maxLife: 0.18
    });

    var cx = p.x + p.w * 0.5;
    var cy = p.y + p.h;
    var targets = this._getAllTargets();
    for (var i = 0; i < targets.length; i++) {
      var t = targets[i];
      var tx = t.x + t.w * 0.5;
      var ty = t.y + t.h * 0.5;
      if (distSq(cx, cy, tx, ty) <= radius * radius) {
        this._applyHitToTarget(t, {
          baseDamage: baseDmg,
          virtues: ['bastion', 'temper'],
          gear: p.primary,
          isHeavy: true,
          status: { type: 'fracture', stacks: 2 },
          stagger: 1.15,
          knockX: Math.sign(tx - cx || p.facing) * 210
        });
      }
    }
  };

  // --------------------------------------------------------------------------
  // Verlet 6-Segment Pommel Ribbon Physics
  // --------------------------------------------------------------------------
  GameEngine.prototype._updateRibbon = function (dt) {
    var p = this.player;
    if (!p || !p.ribbon || !p.ribbon.length) return;
    var segLen = 7.5;
    var anchorX = p.x + p.w * 0.5 - p.facing * 4;
    var anchorY = p.y + p.h - 10;

    p.ribbon[0].x = anchorX;
    p.ribbon[0].y = anchorY;

    var windX = -p.facing * 55 + Math.sin(this.time * 4.5) * 28 - p.vx * 0.14;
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

    // Distance constraints (3 iterations for crisp cloth feel)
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
  // Primary Stance & Secondary Relic Attacks
  // --------------------------------------------------------------------------
  GameEngine.prototype._startPrimaryAttack = function () {
    var p = this.player;
    var stance = p.primary.def || FALLBACK_STANCE;
    var combo = stance.combo || FALLBACK_STANCE.combo;
    var step = combo[p.comboIndex % combo.length];
    var speedMult = p.vengeanceTimer > 0 ? 1.35 : 1.0;

    p.attackSlot = 'primary';
    p.attackPhase = 'startup';
    p.attackTimer = (step.startup || 0.06) / speedMult;
    p.hitTargetsThisSwing = {};
    p.state = 'ATTACK_PRIMARY';
    p.bladeAngle = -p.facing * 1.1;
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
      // Snap Kite-Shield / Buckler in front for Parry + Block
      p.parryTimer = 0.22;
      p.blockTimer = 0.34;
      p.attackSlot = 'secondary';
      p.attackPhase = 'active';
      p.attackTimer = 0.22;
      p.hitTargetsThisSwing = {};
      p.state = 'ATTACK_SECONDARY';
      this._sfx('slash', { pitch: 0.85 });
      this._spawnSparks(p.relicOrbit.strikeX, p.relicOrbit.strikeY, 6, '#9ed4ff', p.facing * 90, 0);
      return;
    }

    if (sec.kind === 'ranged') {
      // Fire bolts / fan knives / longbow arrow
      var count = sec.id === 'twin_knives' ? 3 : 1;
      var spd = sec.projectileSpeed || 640;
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
          pierce: sec.id === 'cinder_crossbow' || sec.id === 'oath_longbow' ? 2 : 0,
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
    p.attackTimer = sec.kind === 'heavy' ? 0.16 : 0.08;
    p.hitTargetsThisSwing = {};
    p.state = 'ATTACK_SECONDARY';
  };

  GameEngine.prototype._updatePlayerAttack = function (dt) {
    var p = this.player;
    p.attackTimer -= dt;

    if (p.attackSlot === 'primary') {
      var stance = p.primary.def || FALLBACK_STANCE;
      var combo = stance.combo || FALLBACK_STANCE.combo;
      var step = combo[p.comboIndex % combo.length];
      var speedMult = p.vengeanceTimer > 0 ? 1.35 : 1.0;

      if (p.attackPhase === 'startup' && p.attackTimer <= 0) {
        p.attackPhase = 'active';
        p.attackTimer = (step.active || 0.09) / speedMult;
        p.vx = p.facing * (step.lunge || 100);
        p.bladeAngle = p.facing * 1.45;
        this._sfx(step.mult >= 1.3 ? 'heavy_slash' : 'slash', { pitch: 0.94 + (p.comboIndex * 0.07) });

        // Visual slash arc
        var reach = step.reach || 72;
        this.slashArcs.push({
          x: p.x + p.w * 0.5 + p.facing * 12,
          y: p.y + p.h * 0.46,
          radius: reach,
          startAngle: p.facing > 0 ? -1.1 : Math.PI - 1.1,
          endAngle: p.facing > 0 ? 1.1 : Math.PI + 1.1,
          facing: p.facing,
          color: this._getTrailColor(),
          life: 0.16,
          maxLife: 0.16
        });
      }

      if (p.attackPhase === 'active') {
        this._checkPlayerMeleeHits(step, stance, p.primary, false);
        if (p.attackTimer <= 0) {
          p.attackPhase = 'recovery';
          p.attackTimer = (step.recovery || 0.14) / speedMult;
        }
      } else if (p.attackPhase === 'recovery' && p.attackTimer <= 0) {
        p.attackSlot = null;
        p.attackPhase = null;
        p.comboIndex = (p.comboIndex + 1) % combo.length;
        p.comboResetTimer = 0.75;
      }
      return;
    }

    if (p.attackSlot === 'secondary') {
      var sec = p.secondary.def || FALLBACK_SECONDARY;
      if (p.attackPhase === 'startup' && p.attackTimer <= 0) {
        p.attackPhase = 'active';
        p.attackTimer = 0.12;
        this._sfx(sec.kind === 'heavy' ? 'heavy_slash' : 'slash', { pitch: 0.82 });
        this.slashArcs.push({
          x: p.x + p.w * 0.5 + p.facing * 16,
          y: p.y + p.h * 0.45,
          radius: sec.range || 85,
          startAngle: p.facing > 0 ? -1.3 : Math.PI - 1.3,
          endAngle: p.facing > 0 ? 1.3 : Math.PI + 1.3,
          facing: p.facing,
          color: '#f0b85b',
          life: 0.18,
          maxLife: 0.18
        });
      }

      if (p.attackPhase === 'active') {
        if (sec.kind === 'shield') {
          this._checkShieldParryProjectiles();
        } else {
          this._checkPlayerMeleeHits({ reach: sec.range || 85, mult: 1.0 }, sec, p.secondary, sec.kind === 'heavy');
        }
        if (p.attackTimer <= 0) {
          p.attackPhase = 'recovery';
          p.attackTimer = 0.12;
        }
      } else if (p.attackPhase === 'recovery' && p.attackTimer <= 0) {
        p.attackSlot = null;
        p.attackPhase = null;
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

  GameEngine.prototype._checkPlayerMeleeHits = function (step, def, gear, isHeavy) {
    var p = this.player;
    var reach = step.reach || 72;
    var hx = p.facing > 0 ? p.x + p.w * 0.3 : p.x + p.w * 0.7 - reach;
    var hy = p.y - 10;
    var hw = reach;
    var hh = p.h + 20;

    var targets = this._getAllTargets();
    for (var i = 0; i < targets.length; i++) {
      var t = targets[i];
      if (p.hitTargetsThisSwing[t.uid]) continue;
      if (!rectOverlap(hx, hy, hw, hh, t.x, t.y, t.w, t.h)) continue;
      p.hitTargetsThisSwing[t.uid] = true;

      // Check Shield Warden front block
      if (t.shieldFront && t.staggerTimer <= 0 && !isHeavy && t.statuses.corrode <= 0) {
        var playerInFront = (t.facing > 0 && p.x > t.x) || (t.facing < 0 && p.x < t.x);
        if (playerInFront) {
          this._sfx('hit_metal', { pitch: 0.7 });
          this._spawnSparks(t.x + t.w * 0.5, t.y + t.h * 0.4, 8, '#a8b8d0', -p.facing * 120, -60);
          this._addFloatingText(t.x + t.w * 0.5, t.y - 8, 'BLOCKED', '#9aa8bd', false);
          continue;
        }
      }

      // Evaluate Stance Critical Hit Condition
      var isCrit = this._evalCritCondition(def, t, reach);
      var baseDmg = (gear.baseDamage || 24) * (step.mult || 1.0);
      if (def.id === 'vigilant_edge' && p.noHitTimer >= 5.0) {
        baseDmg *= 1.2;
      }

      p.consecutiveHits++;
      p.consecutiveTimer = 2.2;

      var bonusMult = 1.0;
      if (p.harmonyEmpowered && gear.slot === 'primary') {
        bonusMult *= 1.45;
        p.harmonyEmpowered = false;
      }
      if (p.grappleEmpowered) {
        bonusMult *= 1.65;
        p.grappleEmpowered = false;
      }

      this._applyHitToTarget(t, {
        baseDamage: baseDmg * bonusMult,
        virtues: gear.virtues,
        gear: gear,
        isCrit: isCrit,
        critMult: def.critMult || 2.0,
        isHeavy: isHeavy || (step.mult >= 1.35),
        status: def.status || null,
        knockX: p.facing * (isHeavy ? 210 : 120)
      });
    }
  };

  GameEngine.prototype._evalCritCondition = function (def, target, reach) {
    var p = this.player;
    var cond = def.critCond || '';
    if (cond === 'third_hit' || def.id === 'vigilant_edge') {
      return p.comboIndex === (def.combo ? def.combo.length - 1 : 2);
    }
    if (cond === 'fracture_or_stagger' || def.id === 'sunder_cleave') {
      return target.statuses.fracture > 0 || target.staggerTimer > 0;
    }
    if (cond === 'combo_6' || def.id === 'oathbreaker_flurry') {
      return p.consecutiveHits >= 5;
    }
    if (cond === 'tip_sweetspot' || def.id === 'piercing_vow') {
      var d = Math.abs((target.x + target.w * 0.5) - (p.x + p.w * 0.5));
      return d >= reach * 0.55;
    }
    if (cond === 'post_parry_or_dash' || def.id === 'crescent_riposte') {
      return p.riposteTimer > 0;
    }
    if (cond === 'cinder_or_pitch' || def.id === 'crucible_brand') {
      return target.statuses.cinder > 0 || target.statuses.pitch > 0;
    }
    if (cond === 'airborne_or_wall' || def.id === 'gale_torn_arc') {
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

    if (id === 'tolling_bell' || def.effectType === 'shockwave') {
      this._sfx('boss_bell', { pitch: 1.35 });
      this.screenShake = Math.max(this.screenShake, 8);
      this.slashArcs.push({ x: cx, y: cy, radius: radius, startAngle: 0, endAngle: Math.PI * 2, color: '#f5d27a', life: 0.28, maxLife: 0.28 });
      // Reflect enemy projectiles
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
      // Damage & stagger enemies + break shields
      var targets = this._getAllTargets();
      for (var i = 0; i < targets.length; i++) {
        var t = targets[i];
        if (distSq(cx, cy, t.x + t.w * 0.5, t.y + t.h * 0.5) <= radius * radius) {
          t.shieldedByObelisk = 0;
          this._applyHitToTarget(t, {
            baseDamage: skill.baseDamage,
            virtues: skill.virtues,
            gear: skill,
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

    if (id === 'grapple_chain' || def.effectType === 'grapple') {
      // Yank sword to nearest enemy in front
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
        this._spawnSparks(best.x + best.w * 0.5, best.y + best.h * 0.5, 12, '#e8c47a', 0, 0);
        p.x = clamp(best.x - p.facing * (p.w + 10), TILE * 2, this.world.width - TILE * 2 - p.w);
        p.y = best.y;
        p.vy = -120;
        p.grappleEmpowered = true;
        this._applyHitToTarget(best, {
          baseDamage: skill.baseDamage,
          virtues: skill.virtues,
          gear: skill,
          stagger: 0.8
        });
      }
      return;
    }

    if (id === 'quench_flask' || def.effectType === 'freeze_aoe') {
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

    if (id === 'pitch_phial' || def.effectType === 'pitch_zone') {
      this._sfx('corrode');
      this._spawnPitchZone(cx + p.facing * 95, p.y + p.h, def.duration || 6.5);
      return;
    }

    if (id === 'phalanx_ward' || def.effectType === 'ward_shield') {
      this._sfx('parry', { pitch: 0.9 });
      p.wardTimer = def.duration || 5.0;
      this._addFloatingText(cx, p.y - 12, 'PHALANX WARD', '#8ad6ff', false);
      return;
    }

    // Default / caltrop_scatter
    this._sfx('hit_metal', { pitch: 1.2 });
    this.deployables.push({
      uid: this.nextEntityId++,
      kind: 'caltrops',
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
    this._addFloatingText(p.x + p.w * 0.5, p.y - 14, '+' + heal + ' INTEGRITY', '#6bffa8', false);
  };

  // --------------------------------------------------------------------------
  // 6-Stage Damage, Statuses & Elemental Reactions Pipeline
  // --------------------------------------------------------------------------
  GameEngine.prototype._applyHitToTarget = function (target, hit) {
    if (!target || target.dead) return;
    var p = this.player;
    var dmg = hit.baseDamage || 15;

    // Tower-Shield Warden frontal block (forces Phase-Dash behind, Parry, Plunge-Slam, or Bell shatter!)
    if (target.shieldFront && target.staggerTimer <= 0 && !hit.isHeavy && !hit.breaksShield && !hit.isCrit) {
      var attackerSide = Math.sign((p.x + p.w * 0.5) - (target.x + target.w * 0.5));
      if (attackerSide !== 0 && attackerSide === target.facing) {
        this._sfx('parry', { pitch: 0.78 });
        this._spawnSparks(target.x + target.w * 0.5 + target.facing * 12, target.y + target.h * 0.45, 10, '#c8d8f0', target.facing * 110, -50);
        this._addFloatingText(target.x + target.w * 0.5, target.y - 10, 'BLOCKED', '#b8c8e0', false);
        p.vx = -target.facing * 120;
        return;
      }
    }

    // Stage 2: Virtue exponential scaling (1.15^(v-1))
    dmg *= this._virtueMultiplier(hit.virtues);

    // Stage 3: Critical Hit check
    var isCrit = !!hit.isCrit;
    if (isCrit) {
      var critMult = (hit.critMult || 2.0) + this._getAffixBonus(hit.gear, 'crit_mult');
      dmg *= critMult;
    }

    // Stage 4: Affix & Status synergy multipliers
    if (target.statuses.fracture > 0) dmg *= (1 + this._getAffixBonus(hit.gear, 'vs_fracture'));
    if (target.statuses.corrode > 0) dmg *= (1 + this._getAffixBonus(hit.gear, 'vs_corrode') + 0.40); // Corrode -40% armor
    if (target.statuses.cinder > 0) dmg *= (1 + this._getAffixBonus(hit.gear, 'vs_cinder'));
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
      this._addFloatingText(target.x + target.w * 0.5, target.y - 24, 'BRITTLE SHATTER!', '#9cecff', true);
    }

    var finalDmg = Math.max(1, Math.round(dmg));
    target.hp -= finalDmg;
    target.hurtFlash = 0.14;
    this.runStats.damageDealt += finalDmg;

    // Dead Cells Rally recovery: aggressive counter-strikes regain recent lost HP
    var pl = this.player;
    if (pl && pl.rallyHp > pl.hp) {
      var rallyGain = Math.min(pl.rallyHp - pl.hp, Math.max(2, Math.round(finalDmg * 0.16)));
      if (rallyGain > 0) {
        pl.hp = Math.min(pl.maxHp, pl.hp + rallyGain);
        this._spawnSparks(pl.x + pl.w * 0.5, pl.y + pl.h * 0.5, 4, '#ff9933', 0, -55);
      }
    }

    if (hit.stagger && !target.isBossUnstaggerable) {
      target.staggerTimer = Math.max(target.staggerTimer, hit.stagger);
      if (target.state !== 'stagger' && !target.patterns) target.state = 'stagger';
    }
    if (hit.knockX && !target.patterns && target.aiType !== 'ranged_turret') {
      target.vx = hit.knockX;
    }

    // Stage 5: Apply status & Perk triggers
    if (hit.status && hit.status.type) {
      this._applyStatus(target, hit.status.type, hit.status.stacks || 1, finalDmg);
    }
    if (isCrit && this._hasPerk('white_hot_steel')) {
      this._applyStatus(target, 'cinder', 1, finalDmg);
    }

    // Stage 6: Feedback (hitstop, Dead Cells impact frames, micro-zoom punch, sparks, damage numbers)
    this.hitstopTimer = Math.max(this.hitstopTimer, brittleShatter ? 0.072 : (isCrit ? 0.052 : 0.026));
    if (isCrit || brittleShatter) {
      this.impactFrameTimer = Math.max(this.impactFrameTimer, brittleShatter ? 0.042 : 0.032);
      if (this.camera) this.camera.zoom = Math.max(this.camera.zoom || 1.0, brittleShatter ? 1.065 : 1.045);
    }
    this.screenShake = Math.max(this.screenShake, isCrit ? 7 : 3);
    this._sfx(isCrit ? 'crit' : 'hit_metal', { pitch: 0.92 + Math.random() * 0.16 });
    this._spawnSparks(target.x + target.w * 0.5, target.y + target.h * 0.45, isCrit ? 12 : 6, isCrit ? '#ffd86b' : '#ffffff', (hit.knockX || 0) * 0.6, -60);
    this._addFloatingText(target.x + target.w * 0.5, target.y - 6, '' + finalDmg + (isCrit ? '!' : ''), isCrit ? '#ffd86b' : '#f2f4f8', isCrit);

    if (target.hp <= 0) {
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
        // 5x Fracture -> SHATTER BURST!
        st.fracture = 0;
        var mastery = 1 + (this.metaSave.upgrades.shatter_mastery || 0) * 0.18;
        var burst = Math.round(Math.max(45, (refDmg || 30) * 2.2) * mastery);
        target.hp -= burst;
        target.staggerTimer = Math.max(target.staggerTimer, 1.2);
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.065);
        this.screenShake = Math.max(this.screenShake, 10);
        this._sfx('shatter');
        this._spawnSparks(target.x + target.w * 0.5, target.y + target.h * 0.5, 22, '#ffae52', 0, -100);
        this._addFloatingText(target.x + target.w * 0.5, target.y - 26, 'SHATTER ' + burst + '!', '#ffae52', true);
        if (this._getAffixBonus(null, 'shatter_shrapnel') > 0) {
          this._spawnShrapnelBurst(target, Math.round(burst * 0.55));
        }
        if (target.hp <= 0) this._killTarget(target);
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
        t.hp -= dmg;
        t.hurtFlash = 0.12;
        this._spawnSparks(t.x + t.w * 0.5, t.y + t.h * 0.5, 8, '#66ccff', 0, -40);
        this._addFloatingText(t.x + t.w * 0.5, t.y - 8, '' + dmg, '#66ccff', false);
        if (t.hp <= 0) this._killTarget(t);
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
        t.hp -= dmg;
        this._addFloatingText(t.x + t.w * 0.5, t.y - 8, '' + dmg, '#ffae52', false);
        if (t.hp <= 0) this._killTarget(t);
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
        if (inferno) burn *= 2; // Pitch + Cinder = +100% Inferno crit!
        t.hp -= burn;
        this._spawnSparks(t.x + t.w * 0.5, t.y + 10, inferno ? 5 : 2, inferno ? '#ff4e1a' : '#ff8c3a', 0, -50);
        this._addFloatingText(t.x + t.w * 0.5, t.y - 4, '' + burn + (inferno ? '!' : ''), inferno ? '#ff6a2b' : '#ff9f4d', inferno);
        if (t.hp <= 0) this._killTarget(t);
      }
    }
  };

  GameEngine.prototype._killTarget = function (target) {
    if (target.dead) return;
    target.dead = true;
    var cx = target.x + target.w * 0.5;
    var cy = target.y + target.h * 0.5;
    this._spawnSparks(cx, cy, target.patterns ? 45 : 16, target.color || '#ffd480', 0, -110);

    var p = this.player;
    this.runStats.kills++;
    // Dead Cells No-Hit Kill Streak & Flawless Milestones
    p.killStreak = (p.killStreak || 0) + 1;
    if (p.killStreak === 15) {
      p.emberShards = (p.emberShards || 0) + 15;
      this._emit('toast', { text: '15-KILL FLAWLESS STREAK! +15 SHARDS', kind: 'gold' });
      this._sfx('virtue');
    } else if (p.killStreak === 30) {
      p.emberShards = (p.emberShards || 0) + 30;
      this._emit('toast', { text: '30-KILL UNTOUCHED! +30 SHARDS', kind: 'gold' });
      this._sfx('virtue');
    }

    // Dead Cells Rapid-Kill Speed Boost (5 rapid kills -> +32% speed + cyan speed-lines!)
    p.rapidKillWindow = 5.5;
    p.rapidKillCount = (p.rapidKillCount || 0) + 1;
    if (p.rapidKillCount >= 5) {
      var wasActive = p.speedBoostTimer > 0;
      p.speedBoostTimer = 6.5;
      if (!wasActive) {
        this._addFloatingText(p.x + p.w * 0.5, p.y - 26, 'SPEED BOOST!', '#5cecff', true);
        this._sfx('perfect_dash', { pitch: 1.25 });
      }
    }

    // Extra impact frame punch on Elite kills
    if (target.isElite) {
      this.impactFrameTimer = Math.max(this.impactFrameTimer, 0.045);
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.075);
      if (this.camera) this.camera.zoom = Math.max(this.camera.zoom || 1.0, 1.07);
      this._addFloatingText(cx, cy - 18, 'ELITE SHATTERED!', '#ff5c72', true);
    }

    if (p.curseKills > 0) {
      p.curseKills--;
      if (p.curseKills === 0) {
        this._emit('toast', { text: 'Curse Lifted — Oath Fulfilled!', kind: 'info' });
        this._sfx('virtue');
      }
    }

    // Relentless Edge perk: kills reduce skill cooldowns
    if (this._hasPerk('relentless_edge')) {
      p.skillCooldowns[0] = Math.max(0, p.skillCooldowns[0] - 1.5);
      p.skillCooldowns[1] = Math.max(0, p.skillCooldowns[1] - 1.5);
    }

    // Drop Ember Shards & Gilded Marks
    var shards = target.shards || target.xpShards || 3;
    var gold = target.gold || 18;
    this.pickups.push({ uid: this.nextEntityId++, kind: 'shard', value: shards, x: cx - 10, y: cy, vx: -50, vy: -180, life: 30 });
    this.pickups.push({ uid: this.nextEntityId++, kind: 'gold', value: gold, x: cx + 10, y: cy, vx: 55, vy: -195, life: 30 });

    // Boss defeat celebration & progression
    if (this.boss && target.uid === this.boss.uid) {
      this._onBossDefeated(target);
    }
  };

  GameEngine.prototype._onBossDefeated = function (boss) {
    this.runStats.bossesDefeated++;
    this.hitstopTimer = 0.08;
    this.screenShake = 16;
    this._sfx('shatter', { pitch: 0.75 });
    this._sfx('boss_bell', { pitch: 1.1 });

    // Final Boss or True Final Boss -> Victory!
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
      // At Seal Tier 5, spawn gate to True Final Biome (Astral Bell-Heart)!
      if (this.sealTier >= 5) {
        this.interactables.push({
          id: 'true_final_gate',
          kind: 'biome_exit',
          x: (this.world.cols - 7) * TILE,
          y: (this.world.rows - 3) * TILE,
          label: 'The Astral Bell-Heart',
          sublabel: 'Enter True Final Biome (5S)',
          targetType: 'direct_biome',
          targetBiome: 'astral_bell_heart',
          used: false
        });
        this._emit('toast', { text: 'The Astral Bell-Heart Awaits!', kind: 'boss' });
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

    // Mid-run boss defeated -> spawn Virtue Pedestal + Exit Gate to Transition Room
    var floorY = (this.world.rows - 3) * TILE;
    this.interactables.push({
      id: 'boss_virtue_reward',
      kind: 'virtue_pick',
      x: Math.floor(this.world.cols * 0.5) * TILE,
      y: floorY,
      label: 'Guardian\'s Virtue Pedestal',
      sublabel: 'Claim Boss Virtue',
      used: false
    });
    this.interactables.push({
      id: 'boss_exit_gate',
      kind: 'biome_exit',
      x: (this.world.cols - 7) * TILE,
      y: floorY,
      label: 'Sanctuary Gate',
      sublabel: 'Advance to Transition Room',
      targetType: 'transition',
      used: false
    });
    this._emit('toast', {
      text: boss.name + ' Shattered!' + (this.runStats.flawlessBoss ? ' (FLAWLESS!)' : ''),
      kind: 'boss'
    });
    this._emit('save_request', { reason: 'boss_defeat' });
  };

  // --------------------------------------------------------------------------
  // Player Damage, Perfect Phase-Dash & Parry Handling
  // --------------------------------------------------------------------------
  GameEngine.prototype._damagePlayer = function (amount, srcX, srcY, sourceKind, attacker) {
    var p = this.player;
    if (!p) return false;

    // Perfect Phase-Dash check!
    if (p.perfectPhaseWindow > 0 && sourceKind !== 'spike') {
      p.perfectPhaseWindow = 0;
      p.riposteTimer = 4.0;
      p.perfectPhaseRing = 0.45;
      this.slowMoTimer = 0.18;
      this.runStats.perfectPhases++;
      this._sfx('perfect_dash');
      this._spawnSparks(p.x + p.w * 0.5, p.y + p.h * 0.5, 16, '#8ce8ff', 0, -50);
      this._addFloatingText(p.x + p.w * 0.5, p.y - 18, 'PERFECT PHASE!', '#8ce8ff', true);
      return false;
    }

    if (p.invulnTimer > 0) return false;

    // Shield Parry check!
    if (p.parryTimer > 0 && sourceKind !== 'spike') {
      p.parryTimer = 0;
      p.invulnTimer = 0.35;
      p.riposteTimer = 4.0;
      this.runStats.parries++;
      this.hitstopTimer = 0.072;
      this.impactFrameTimer = 0.042;
      if (this.camera) this.camera.zoom = 1.06;
      this.screenShake = 9;
      this._sfx('parry');
      this._spawnSparks(p.x + p.w * 0.5 + p.facing * 20, p.y + p.h * 0.4, 18, '#ffd86b', p.facing * 150, -60);
      this._addFloatingText(p.x + p.w * 0.5, p.y - 18, 'PARRY!', '#ffd86b', true);

      if (attacker && !attacker.dead) {
        this._applyHitToTarget(attacker, {
          baseDamage: (p.secondary ? p.secondary.baseDamage : 24) * 1.4,
          virtues: ['bastion'],
          gear: p.secondary,
          isCrit: true,
          stagger: 1.7,
          status: p.secondary && p.secondary.id === 'frost_buckler' ? { type: 'quench', stacks: 1 } : null
        });
      }
      if (this._hasPerk('unbroken_temper')) {
        var heal = Math.max(3, Math.round(p.maxHp * 0.03));
        p.hp = Math.min(p.maxHp, p.hp + heal);
      }
      if (this._getAffixBonus(null, 'parry_voltaic') > 0 && attacker) {
        this._triggerVoltaicChain(attacker, 28);
      }
      return false;
    }

    // Apply assist damage slider & Phalanx Ward mitigation
    var dmg = Math.max(1, Math.round(amount * (this.settings.enemyDamageScale || 1.0)));
    if (p.wardTimer > 0) dmg = Math.max(1, Math.round(dmg * 0.5));
    if (p.blockTimer > 0) dmg = Math.max(1, Math.round(dmg * 0.35));

    // Curse: any hit while cursed is fatal!
    if (p.curseKills > 0) {
      dmg = p.hp;
    }

    // Dead Cells Rally pool: hold recent HP so counter-attacks can recover it
    if (p.curseKills <= 0) {
      p.rallyHp = Math.max(p.rallyHp || 0, p.hp);
      p.rallyTimer = 3.2;
    }

    p.hp -= dmg;
    p.killStreak = 0;
    p.invulnTimer = 0.72;
    p.hurtFlash = 0.25;
    p.noHitTimer = 0;
    this.hitFlash = 0.45;
    this.screenShake = Math.max(this.screenShake, 9);
    this.runStats.flawlessBoss = false;
    this._sfx('hurt');
    this._addFloatingText(p.x + p.w * 0.5, p.y - 12, '-' + dmg, '#ff5c5c', true);

    if (this._hasPerk('vengeance_surge')) {
      p.vengeanceTimer = 6.0;
    }

    if (p.hp <= 0) {
      // Second Quench perk: survive once per run!
      if (this._hasPerk('second_quench') && !p.secondQuenchUsed && p.curseKills <= 0) {
        p.secondQuenchUsed = true;
        p.hp = Math.max(1, Math.round(p.maxHp * 0.25));
        p.invulnTimer = 1.6;
        this._sfx('quench');
        this._addFloatingText(p.x + p.w * 0.5, p.y - 24, 'SECOND QUENCH!', '#9cecff', true);
        return true;
      }

      // Dramatic Dead Cells Sword-Shatter Death Animation (1.45s slow-mo + blade shards + bell toll!)
      if (p.state === 'SHATTERED') return true;
      p.hp = 0;
      p.state = 'SHATTERED';
      p.vx = 0;
      p.vy = -40;
      this.deathSeqTimer = 1.45;
      this.slowMoTimer = 1.35;
      this.hitstopTimer = 0.11;
      this.impactFrameTimer = 0.085;
      this.screenShake = 15;
      this.hitFlash = 0.65;
      if (this.camera) this.camera.zoom = 1.22;
      this._sfx('shatter', { pitch: 0.68 });
      this._sfx('boss_bell', { pitch: 0.85 });
      this._sfx('death');
      var dcx = p.x + p.w * 0.5;
      var dcy = p.y + p.h * 0.5;
      this._spawnSparks(dcx, dcy, 24, '#e6f0ff', 0, -140);
      this._spawnSparks(dcx, dcy, 16, '#e03545', 0, -90);
      this.slashArcs.push({
        x: dcx, y: dcy, radius: 74, startAngle: 0, endAngle: Math.PI * 2,
        color: '#ff3b52', life: 0.42, maxLife: 0.42, crit: true
      });
      this.pendingRunEnd = {
        biome: this.biome ? this.biome.name : 'Citadel',
        sealTier: this.sealTier,
        lostShards: p.emberShards,
        stats: Object.assign({}, this.runStats)
      };
    }
    return true;
  };

  GameEngine.prototype._checkDashShock = function (p) {
    var targets = this._getAllTargets();
    for (var i = 0; i < targets.length; i++) {
      var t = targets[i];
      if (rectOverlap(p.x - 8, p.y, p.w + 16, p.h, t.x, t.y, t.w, t.h) && t.statuses.voltaic <= 0) {
        this._applyStatus(t, 'voltaic', 1, 20);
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
  // Enemy AI & Physics (8 Non-Living Archetypes)
  // --------------------------------------------------------------------------
  GameEngine.prototype._updateEnemies = function (dt) {
    var p = this.player;
    var px = p.x + p.w * 0.5;
    var py = p.y + p.h * 0.5;

    for (var i = 0; i < this.enemies.length; i++) {
      var e = this.enemies[i];
      if (e.dead) continue;

      if (e.hurtFlash > 0) e.hurtFlash -= dt;
      if (e.cooldownTimer > 0) e.cooldownTimer -= dt;
      if (e.shieldedByObelisk > 0) e.shieldedByObelisk -= dt;
      this._tickTargetStatuses(e, dt);
      if (e.dead) continue;

      // Frozen by Quench or Staggered
      if (e.statuses.quench > 0 || e.staggerTimer > 0) {
        if (e.staggerTimer > 0) e.staggerTimer -= dt;
        e.vx *= 0.85;
        this._moveEnemy(e, dt);
        continue;
      }

      var ex = e.x + e.w * 0.5;
      var ey = e.y + e.h * 0.5;
      var dx = px - ex;
      var dy = py - ey;
      var dist = Math.sqrt(dx * dx + dy * dy);
      var slowMult = e.statuses.pitch > 0 ? 0.65 : 1.0;

      // Sleep far-away enemies for smooth 60fps
      if (dist > 780) continue;

      if (e.state === 'telegraph') {
        e.vx *= 0.82;
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) {
          e.state = 'attack';
          e.attackFired = false;
          e.stateTimer = e.aiType === 'wheel_roller' ? 0.65 : 0.24;
        }
      } else if (e.state === 'attack') {
        this._executeEnemyAttack(e, dx, dy, dist, slowMult);
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) {
          e.state = 'recover';
          e.stateTimer = 0.32;
          e.cooldownTimer = e.attackCooldown;
        }
      } else if (e.state === 'recover') {
        e.vx *= 0.85;
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) e.state = 'chase';
      } else {
        // Patrol / Chase
        if (dist < 420 && Math.abs(dy) < 220) {
          e.state = 'chase';
          e.facing = dx >= 0 ? 1 : -1;

          if (dist <= e.range && e.cooldownTimer <= 0) {
            e.state = 'telegraph';
            e.stateTimer = e.telegraphDur;
            e.vx = 0;
          } else if (e.aiType !== 'ranged_turret') {
            var desiredVx = e.facing * e.speed * slowMult;
            if (e.aiType === 'hover_censer' || e.aiType === 'support_obelisk') {
              e.vx = lerp(e.vx, desiredVx * 0.8, dt * 4);
              e.vy = Math.sin(this.time * 3 + e.uid) * 35;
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
        }
      }

      this._moveEnemy(e, dt);
      e.inWater = this._isTileTypeAt(e.x + e.w * 0.5, e.y + e.h - 4, T_WATER);
    }
  };

  GameEngine.prototype._executeEnemyAttack = function (e, dx, dy, dist, slowMult) {
    var p = this.player;
    var ex = e.x + e.w * 0.5;
    var ey = e.y + e.h * 0.5;

    if (e.aiType === 'ranged_turret') {
      if (!e.attackFired) {
        e.attackFired = true;
        var ang = Math.atan2(dy, dx);
        this.projectiles.push({
          uid: this.nextEntityId++,
          fromPlayer: false,
          kind: 'turret_bolt',
          x: ex,
          y: ey,
          vx: Math.cos(ang) * 380,
          vy: Math.sin(ang) * 380,
          r: 6,
          damage: e.damage,
          life: 2.2,
          color: '#ff964f'
        });
        this._sfx('slash', { pitch: 1.4 });
      }
      return;
    }

    if (e.aiType === 'hover_censer') {
      if (!e.attackFired) {
        e.attackFired = true;
        this.projectiles.push({
          uid: this.nextEntityId++,
          fromPlayer: false,
          kind: 'cinder_orb',
          x: ex,
          y: ey + 10,
          vx: clamp(dx * 0.8, -160, 160),
          vy: 140,
          r: 8,
          damage: e.damage,
          life: 2.0,
          color: '#ff6a2b'
        });
      }
      return;
    }

    if (e.aiType === 'support_obelisk') {
      if (!e.attackFired) {
        e.attackFired = true;
        // Shield nearby constructs & fire radial pulse
        for (var j = 0; j < this.enemies.length; j++) {
          var ally = this.enemies[j];
          if (!ally.dead && ally.uid !== e.uid && distSq(ex, ey, ally.x, ally.y) < 280 * 280) {
            ally.shieldedByObelisk = 3.5;
          }
        }
        for (var k = 0; k < 4; k++) {
          var a = k * Math.PI * 0.5 + 0.4;
          this.projectiles.push({
            uid: this.nextEntityId++,
            fromPlayer: false,
            kind: 'obelisk_orb',
            x: ex,
            y: ey,
            vx: Math.cos(a) * 240,
            vy: Math.sin(a) * 240,
            r: 7,
            damage: e.damage,
            life: 2.0,
            color: '#b088ff'
          });
        }
      }
      return;
    }

    // Melee lunge / wheel roller / lance charge
    if (!e.attackFired) {
      e.attackFired = true;
      var burst = e.aiType === 'wheel_roller' ? 380 : (e.aiType === 'lance_charge' ? 340 : 220);
      e.vx = e.facing * burst * slowMult;
      this._sfx('slash', { pitch: 0.78 });
    }

    if (rectOverlap(e.x - 10, e.y, e.w + 20, e.h, p.x, p.y, p.w, p.h)) {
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
    if (e.vx > 0 && this._isSolidAt(nextX + e.w, e.y + e.h * 0.5)) {
      e.vx = e.aiType === 'wheel_roller' ? -e.vx * 0.8 : 0;
      e.patrolDir = -1;
    } else if (e.vx < 0 && this._isSolidAt(nextX, e.y + e.h * 0.5)) {
      e.vx = e.aiType === 'wheel_roller' ? -e.vx * 0.8 : 0;
      e.patrolDir = 1;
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
  // Multi-Phase Boss AI (All 5 Architectural & Relic Titans)
  // --------------------------------------------------------------------------
  GameEngine.prototype._updateBoss = function (dt) {
    var b = this.boss;
    var p = this.player;
    if (b.hurtFlash > 0) b.hurtFlash -= dt;
    this._tickTargetStatuses(b, dt);
    if (b.dead) return;

    // Phase escalation
    var hpPct = b.hp / b.maxHp;
    if (b.maxPhases >= 3 && hpPct <= 0.33 && b.phase < 3) {
      b.phase = 3;
      this._sfx('boss_bell', { pitch: 0.75 });
      this.screenShake = 12;
      this._emit('toast', { text: b.name + ' — Final Phase!', kind: 'boss' });
    } else if (hpPct <= 0.55 && b.phase < 2) {
      b.phase = 2;
      this._sfx('boss_bell', { pitch: 0.88 });
      this.screenShake = 10;
      this._emit('toast', { text: b.name + ' — Phase II', kind: 'boss' });
    }

    if (b.staggerTimer > 0) {
      b.staggerTimer -= dt;
      b.vx *= 0.85;
      return;
    }

    var bx = b.x + b.w * 0.5;
    var by = b.y + b.h * 0.5;
    var px = p.x + p.w * 0.5;
    var py = p.y + p.h * 0.5;
    var pace = b.phase >= 2 ? 1.25 : 1.0;

    b.stateTimer -= dt * pace;

    if (b.state === 'idle') {
      b.facing = px < bx ? -1 : 1;
      // Hover smoothly toward tactical range
      var targetX = clamp(px + (bx > px ? 210 : -210), TILE * 4, this.world.width - TILE * 4 - b.w);
      b.x = lerp(b.x, targetX, dt * 1.6 * pace);
      b.y = lerp(b.y, b.homeY + Math.sin(this.time * 2.2) * 18, dt * 3);

      if (b.stateTimer <= 0) {
        b.activePattern = b.patterns[b.patternIndex % b.patterns.length];
        b.patternIndex++;
        b.state = 'telegraph';
        b.stateTimer = 0.62;
        b.telegraphTimer = 0.62;
        b.attackFired = false;
        this._sfx('boss_bell', { pitch: 1.25 });
      }
    } else if (b.state === 'telegraph') {
      b.telegraphTimer = Math.max(0, b.stateTimer);
      if (b.stateTimer <= 0) {
        b.state = 'attack';
        b.stateTimer = 0.72;
      }
    } else if (b.state === 'attack') {
      this._executeBossPattern(b, bx, by, px, py, dt);
      if (b.stateTimer <= 0) {
        b.state = 'recover';
        b.stateTimer = 0.75;
      }
    } else if (b.state === 'recover') {
      b.vx *= 0.85;
      b.y = lerp(b.y, b.homeY, dt * 3.5);
      if (b.stateTimer <= 0) {
        b.state = 'idle';
        b.stateTimer = 0.85;
      }
    }

    // Contact hazard during active charge patterns
    if (b.state === 'attack' && rectOverlap(b.x + 8, b.y + 8, b.w - 16, b.h - 16, p.x, p.y, p.w, p.h)) {
      this._damagePlayer(b.damage, bx, by, 'boss_contact', b);
    }
  };

  GameEngine.prototype._executeBossPattern = function (b, bx, by, px, py, dt) {
    var pat = b.activePattern || 'bell_slam';
    var floorY = (this.world.rows - 3) * TILE;

    if (pat === 'bell_slam' || pat === 'piston_slam' || pat === 'fracture_wave') {
      // Slam down and send twin floor shockwaves
      b.y = lerp(b.y, floorY - b.h, dt * 14);
      if (!b.attackFired && b.y >= floorY - b.h - 16) {
        b.attackFired = true;
        this.screenShake = 12;
        this._sfx('plunge');
        for (var dir = -1; dir <= 1; dir += 2) {
          this.projectiles.push({
            uid: this.nextEntityId++,
            fromPlayer: false,
            kind: 'shockwave',
            x: bx + dir * 24,
            y: floorY - 14,
            vx: dir * (310 + b.phase * 45),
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

    if (pat === 'sonic_ring' || pat === 'voltaic_nova' || pat === 'astral_toll' || pat === 'monolith_ring') {
      if (!b.attackFired) {
        b.attackFired = true;
        var count = 8 + b.phase * 2;
        for (var i = 0; i < count; i++) {
          var a = (i / count) * Math.PI * 2 + this.time;
          this.projectiles.push({
            uid: this.nextEntityId++,
            fromPlayer: false,
            kind: 'boss_orb',
            x: bx,
            y: by,
            vx: Math.cos(a) * (230 + b.phase * 35),
            vy: Math.sin(a) * (230 + b.phase * 35),
            r: 9,
            damage: b.damage,
            life: 3.0,
            color: b.color
          });
        }
      }
      return;
    }

    if (pat === 'clapper_rain' || pat === 'coal_barrage' || pat === 'chain_pylons') {
      if (!b.attackFired) {
        b.attackFired = true;
        var drops = 5 + b.phase * 2;
        for (var d = 0; d < drops; d++) {
          var dx = TILE * 4 + (d + 0.5) * ((this.world.width - TILE * 8) / drops);
          this.projectiles.push({
            uid: this.nextEntityId++,
            fromPlayer: false,
            kind: 'rain_drop',
            x: dx,
            y: TILE * 3,
            vx: (Math.random() - 0.5) * 40,
            vy: 290 + b.phase * 45,
            r: 10,
            damage: b.damage,
            life: 2.5,
            color: b.color
          });
        }
      }
      return;
    }

    if (pat === 'rail_charge' || pat === 'pendulum_sweep' || pat === 'rival_dash' || pat === 'ring_dash') {
      if (!b.attackFired) {
        b.attackFired = true;
        b.vx = (px >= bx ? 1 : -1) * (460 + b.phase * 60);
      }
      b.x = clamp(b.x + b.vx * dt, TILE * 3, this.world.width - TILE * 3 - b.w);
      return;
    }

    // Targeted volley (spear_volley, light_beams, slag_wave, rival_combo, edict_barrage, star_beams)
    if (!b.attackFired) {
      b.attackFired = true;
      var baseAng = Math.atan2(py - by, px - bx);
      var volley = 3 + b.phase;
      for (var v = 0; v < volley; v++) {
        var spread = (v - (volley - 1) * 0.5) * 0.22;
        this.projectiles.push({
          uid: this.nextEntityId++,
          fromPlayer: false,
          kind: 'boss_spear',
          x: bx,
          y: by,
          vx: Math.cos(baseAng + spread) * (350 + b.phase * 40),
          vy: Math.sin(baseAng + spread) * (350 + b.phase * 40),
          r: 8,
          damage: b.damage,
          life: 2.8,
          color: b.color
        });
      }
    }
  };

  // --------------------------------------------------------------------------
  // Projectiles, Deployables, Pickups & Particles
  // --------------------------------------------------------------------------
  GameEngine.prototype._updateProjectiles = function (dt) {
    var p = this.player;
    var targets = this._getAllTargets();

    for (var i = this.projectiles.length - 1; i >= 0; i--) {
      var pr = this.projectiles[i];
      pr.life -= dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      if (pr.life <= 0 || this._isSolidAt(pr.x, pr.y)) {
        this._spawnSparks(pr.x, pr.y, 4, pr.color || '#ffd480', -pr.vx * 0.15, -40);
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
            this._applyHitToTarget(t, {
              baseDamage: dmg,
              virtues: pr.virtues || ['acuity'],
              gear: pr.gear || null,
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
              this._applyHitToTarget(t, { baseDamage: d.damage, virtues: d.virtues, gear: d.gear, status: { type: 'fracture', stacks: 1 } });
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

      // Magnetic pull toward player
      var d2 = distSq(pk.x, pk.y, px, py);
      if (d2 < 120 * 120) {
        pk.x = lerp(pk.x, px, dt * 9);
        pk.y = lerp(pk.y, py, dt * 9);
      }
      if (d2 < 28 * 28) {
        if (pk.kind === 'shard') {
          p.emberShards += pk.value;
          this._addFloatingText(px, p.y - 10, '+' + pk.value + ' Shards', '#ff9d52', false);
        } else if (pk.kind === 'gold') {
          p.gold += pk.value;
          this._addFloatingText(px, p.y - 10, '+' + pk.value + 'g', '#ffd86b', false);
        }
        this._sfx('ui_tap', { pitch: 1.3 });
        this.pickups.splice(i, 1);
      }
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
      ft.y -= 36 * dt;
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
    this.floatingTexts.push({
      x: x + (Math.random() - 0.5) * 16,
      y: y,
      text: text,
      color: color || '#ffffff',
      big: !!big,
      life: big ? 0.95 : 0.72,
      maxLife: big ? 0.95 : 0.72
    });
  };

  // --------------------------------------------------------------------------
  // Interactables & Modal Dispatch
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
      this._emit('interact_prompt', nearest ? {
        id: nearest.id,
        kind: nearest.kind,
        label: nearest.label,
        sublabel: nearest.sublabel || ''
      } : null);
    }
  };

  GameEngine.prototype._tryInteract = function () {
    if (!this.activePrompt || this.activePrompt.used) return;
    var it = this.activePrompt;
    this._sfx('ui_tap');

    if (it.kind === 'biome_exit') {
      if (it.targetType === 'start_run') {
        this.startRun(this.metaSave, this.sealTier);
        return;
      }
      if (it.targetType === 'boss' && it.bossId) {
        this.runStats.biomesCleared++;
        this._generateBossArena(it.bossId, this.biome.id);
        return;
      }
      if (it.targetType === 'transition') {
        this.runStats.biomesCleared++;
        this._generateTransitionRoom(this.biome.id.indexOf('boss_') === 0 ? this.prevBiomeId : this.biome.id);
        return;
      }
      if (it.targetType === 'direct_biome' && it.targetBiome) {
        this.biomeSeed = (this.biomeSeed * 1664525 + 1013904223) >>> 0;
        this.generateBiome(it.targetBiome, this.biomeSeed, this.sealTier);
        return;
      }
      // Choose next branching biome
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
      // Immediately impose 5-kill curse + open relic comparison + queue virtue
      it.used = true;
      this.player.curseKills += 5;
      this._sfx('boss_bell', { pitch: 0.72 });
      this._emit('toast', { text: 'CURSED! Defeat 5 constructs without taking a hit!', kind: 'danger' });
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

    if (it.kind === 'relic_pickup') {
      this.modalOpen = true;
      this.activeModal = { type: 'relic_pickup', interactable: it };
      this._emit('open_modal', {
        type: 'relic_pickup',
        offer: it.offer,
        cost: it.cost || 0,
        current: this._getCurrentSlotGear(it.offer.slot),
        gold: this.player.gold
      });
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

    if (it.kind === 'lore_tablet') {
      if (it.tablet && it.tablet.id && this.metaSave.discoveredLore.indexOf(it.tablet.id) === -1) {
        this.metaSave.discoveredLore.push(it.tablet.id);
      }
      this.modalOpen = true;
      this.activeModal = { type: 'lore_tablet', interactable: it };
      this._emit('open_modal', {
        type: 'lore_tablet',
        tablet: it.tablet,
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

    if (type === 'virtue_pick' && choice.virtue) {
      var v = choice.virtue;
      if (p.virtues[v] !== undefined) {
        p.virtues[v]++;
        var oldMax = p.maxHp;
        p.maxHp = this._calcMaxHp(p);
        p.hp = Math.min(p.maxHp, p.hp + Math.max(12, p.maxHp - oldMax));
        if (modal && modal.interactable) modal.interactable.used = true;
        this._sfx('virtue');
        this._emit('toast', { text: v.toUpperCase() + ' +1 (Level ' + p.virtues[v] + ')', kind: 'virtue' });
        this._emit('save_request', { reason: 'virtue_pick' });
      }
      return;
    }

    if (type === 'relic_pickup') {
      var it = modal && modal.interactable;
      var offer = it ? it.offer : choice.offer;
      var cost = (it && it.cost) || 0;
      if (choice.action === 'salvage') {
        var gain = 25 + ((offer && offer.item && offer.item.level) || 1) * 15;
        p.gold += gain;
        if (it) it.used = true;
        this._sfx('ui_tap');
        this._emit('toast', { text: 'Salvaged Relic for +' + gain + ' Gilded Marks', kind: 'info' });
      } else if (choice.action === 'equip' && offer && offer.item) {
        if (cost > 0 && p.gold < cost) {
          this._emit('toast', { text: 'Not enough Gilded Marks!', kind: 'danger' });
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
        this._emit('toast', { text: 'Recruited: ' + offer.item.name, kind: 'virtue' });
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
      this.biomeSeed = (this.biomeSeed * 1664525 + 1013904223) >>> 0;
      this.runStats.visitedBiomes.push(choice.biomeId);
      this.generateBiome(choice.biomeId, this.biomeSeed, this.sealTier);
      this._emit('toast', { text: this.biome.name, kind: 'biome' });
      this._emit('save_request', { reason: 'biome_enter' });
      return;
    }

    if (type === 'oath_stone' && Array.isArray(choice.perks)) {
      p.oathPerks = choice.perks.slice(0, 3);
      this._sfx('virtue');
      this._emit('save_request', { reason: 'oath_stone' });
      return;
    }

    if (type === 'reforge_anvil' && choice.slot) {
      var rerollCost = choice.cost || 45;
      if (p.gold < rerollCost) {
        this._emit('toast', { text: 'Not enough Gilded Marks to Reforge', kind: 'danger' });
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
        this._emit('toast', { text: 'Reforged ' + gear.name + ' Affixes!', kind: 'virtue' });
      }
      this._emit('save_request', { reason: 'reforge_anvil' });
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
      this._emit('toast', { text: 'Active Sovereign Seal: ' + this.sealTier + 'S', kind: 'info' });
      this._emit('save_request', { reason: 'seal_select' });
    }
  };

  // --------------------------------------------------------------------------
  // Spatial Queries, Room Discovery, Camera & State Export
  // --------------------------------------------------------------------------
  GameEngine.prototype._tileAt = function (c, r) {
    if (!this.world || r < 0 || r >= this.world.rows || c < 0 || c >= this.world.cols) return T_SOLID;
    return this.world.tiles[r][c];
  };

  GameEngine.prototype._isSolidAt = function (x, y) {
    var t = this._tileAt(Math.floor(x / TILE), Math.floor(y / TILE));
    return t === T_SOLID || t === T_BREAKABLE;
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
    var lookAhead = p.facing * 75;
    var tx = clamp(p.x + p.w * 0.5 + lookAhead - this.camera.w * 0.5, 0, Math.max(0, w.width - this.camera.w));
    var ty = clamp(p.y + p.h * 0.5 - this.camera.h * 0.54, 0, Math.max(0, w.height - this.camera.h));
    this.camera.tx = tx;
    this.camera.ty = ty;
    this.camera.x = lerp(this.camera.x, tx, Math.min(1, dt * 8.5));
    this.camera.y = lerp(this.camera.y, ty, Math.min(1, dt * 7.5));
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
      projectiles: this.projectiles,
      deployables: this.deployables,
      pickups: this.pickups,
      interactables: this.interactables,
      particles: this.particles,
      slashArcs: this.slashArcs,
      floatingTexts: this.floatingTexts,
      camera: this.camera,
      time: this.time,
      screenShake: this.screenShake,
      hitFlash: this.hitFlash,
      impactFrameTimer: this.impactFrameTimer,
      runStats: this.runStats,
      activePrompt: this.activePrompt,
      metaSave: this.metaSave
    };
  };

  window.REV.GameEngine = GameEngine;
})();
