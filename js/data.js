/* ==========================================================================
 * REVERENCE — Master Content & Balance Data (window.REV.DATA)
 * Plain browser JS (no ES import/export) for multi-file and single-file builds.
 * Creative invariants: ZERO living beings/anatomy; ZERO musical instruments.
 * ========================================================================== */

(function () {
  'use strict';

  window.REV = window.REV || {};

  // --------------------------------------------------------------------------
  // 1. PRIMARY SWORD STANCES (Always YOUR Sword)
  // --------------------------------------------------------------------------
  var STANCES = [
    {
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
      inscription: 'Drawn at the gate when all else bowed.',
      unlockCost: 0
    },
    {
      id: 'sunder_cleave',
      name: 'Sunder Cleave',
      virtues: ['temper', 'bastion'],
      baseDamage: 42,
      combo: [
        { startup: 0.13, active: 0.15, recovery: 0.22, reach: 74, arc: 160, mult: 1.15, lunge: 60, anim: { style: 'heavy_cleave', windAng: -2.15, endAng: 2.05, thrustPx: 16 } },
        { startup: 0.16, active: 0.16, recovery: 0.28, reach: 84, arc: 175, mult: 1.55, lunge: 85, anim: { style: 'heavy_cleave', windAng: -2.40, endAng: 2.25, thrustPx: 22 } }
      ],
      critCond: 'target_fractured_or_staggered',
      critMult: 2.2,
      critDesc: 'Crits against constructs afflicted with Fracture or Stagger.',
      status: { type: 'fracture', stacks: 2 },
      inscription: 'No iron pillar endures a patient edge.',
      unlockCost: 25
    },
    {
      id: 'oathbreaker_flurry',
      name: "Oathbreaker's Flurry",
      virtues: ['temper'],
      baseDamage: 17,
      combo: [
        { startup: 0.04, active: 0.08, recovery: 0.08, reach: 50, arc: 105, mult: 0.85, lunge: 35, anim: { style: 'flurry', windAng: -1.00, endAng: 1.35, thrustPx: 10 } },
        { startup: 0.03, active: 0.08, recovery: 0.08, reach: 52, arc: 115, mult: 0.9, lunge: 40, anim: { style: 'flurry', windAng: 1.30, endAng: -1.10, thrustPx: 11 } },
        { startup: 0.03, active: 0.09, recovery: 0.09, reach: 55, arc: 125, mult: 1.0, lunge: 45, anim: { style: 'flurry', windAng: -1.15, endAng: 1.45, thrustPx: 12 } },
        { startup: 0.04, active: 0.09, recovery: 0.09, reach: 58, arc: 135, mult: 1.1, lunge: 55, anim: { style: 'flurry', windAng: 1.45, endAng: -1.20, thrustPx: 14 } },
        { startup: 0.05, active: 0.12, recovery: 0.15, reach: 66, arc: 155, mult: 1.35, lunge: 75, anim: { style: 'thrust', windAng: 1.57, endAng: 1.57, thrustPx: 26 } }
      ],
      critCond: 'streak_6',
      critMult: 1.85,
      critDesc: 'Crits continuously once you land 6+ consecutive strikes without pausing.',
      status: { type: 'fracture', stacks: 1 },
      inscription: 'Strike before the bell finishes its toll.',
      unlockCost: 35
    },
    {
      id: 'piercing_vow',
      name: 'Piercing Vow',
      virtues: ['acuity'],
      baseDamage: 29,
      combo: [
        { startup: 0.06, active: 0.10, recovery: 0.12, reach: 86, arc: 45, mult: 1.0, lunge: 70, anim: { style: 'thrust', windAng: 1.57, endAng: 1.57, thrustPx: 26 } },
        { startup: 0.06, active: 0.10, recovery: 0.12, reach: 90, arc: 45, mult: 1.1, lunge: 80, anim: { style: 'thrust', windAng: 1.50, endAng: 1.50, thrustPx: 30 } },
        { startup: 0.08, active: 0.13, recovery: 0.18, reach: 104, arc: 50, mult: 1.35, lunge: 115, anim: { style: 'thrust', windAng: 1.57, endAng: 1.57, thrustPx: 38 } }
      ],
      critCond: 'tip_sweetspot',
      critMult: 2.15,
      critDesc: 'Crits when striking with the outer tip of the blade (sweet-spot spacing).',
      status: { type: 'corrode', stacks: 1 },
      inscription: 'Measure the distance; waste no steel.',
      unlockCost: 30
    },
    {
      id: 'crescent_riposte',
      name: 'Crescent Riposte',
      virtues: ['bastion', 'temper'],
      baseDamage: 30,
      combo: [
        { startup: 0.07, active: 0.12, recovery: 0.13, reach: 62, arc: 140, mult: 1.0, lunge: 50, anim: { style: 'slash_up', windAng: 1.55, endAng: -1.40, thrustPx: 14 } },
        { startup: 0.07, active: 0.12, recovery: 0.14, reach: 66, arc: 150, mult: 1.15, lunge: 60, anim: { style: 'slash_down', windAng: -1.45, endAng: 1.70, thrustPx: 16 } },
        { startup: 0.09, active: 0.14, recovery: 0.19, reach: 74, arc: 165, mult: 1.4, lunge: 85, anim: { style: 'heavy_cleave', windAng: 1.85, endAng: -1.85, thrustPx: 20 } }
      ],
      critCond: 'post_parry_or_perfect_dash',
      critMult: 2.25,
      critDesc: 'Crits for 4s after a Perfect Phase-Dash or Shield Parry.',
      status: { type: 'fracture', stacks: 1 },
      inscription: 'Yield an inch to the storm; return it tenfold.',
      unlockCost: 40
    },
    {
      id: 'crucible_brand',
      name: 'Crucible Brand',
      virtues: ['temper'],
      baseDamage: 27,
      combo: [
        { startup: 0.07, active: 0.11, recovery: 0.13, reach: 64, arc: 135, mult: 1.0, lunge: 50, anim: { style: 'slash_down', windAng: -1.50, endAng: 1.70, thrustPx: 14 } },
        { startup: 0.07, active: 0.12, recovery: 0.13, reach: 68, arc: 145, mult: 1.1, lunge: 60, anim: { style: 'slash_up', windAng: 1.70, endAng: -1.35, thrustPx: 16 } },
        { startup: 0.09, active: 0.14, recovery: 0.20, reach: 76, arc: 165, mult: 1.35, lunge: 80, anim: { style: 'heavy_cleave', windAng: -2.05, endAng: 2.05, thrustPx: 20 } }
      ],
      critCond: 'target_cinder_or_pitch',
      critMult: 2.05,
      critDesc: 'Crits against targets coated in Cinder or Pitch.',
      status: { type: 'cinder', stacks: 2 },
      inscription: 'Tempered in foundry troughs that never cooled.',
      unlockCost: 45
    },
    {
      id: 'gale_torn_arc',
      name: 'Gale-Torn Arc',
      virtues: ['acuity'],
      baseDamage: 25,
      combo: [
        { startup: 0.05, active: 0.10, recovery: 0.10, reach: 60, arc: 160, mult: 0.95, lunge: 45, anim: { style: 'slash_up', windAng: 1.55, endAng: -1.45, thrustPx: 14 } },
        { startup: 0.05, active: 0.10, recovery: 0.10, reach: 64, arc: 180, mult: 1.05, lunge: 55, anim: { style: 'slash_down', windAng: -1.55, endAng: 1.65, thrustPx: 16 } },
        { startup: 0.06, active: 0.11, recovery: 0.11, reach: 68, arc: 200, mult: 1.15, lunge: 65, anim: { style: 'spin_arc', windAng: -1.60, endAng: 4.68, thrustPx: 18 } },
        { startup: 0.07, active: 0.13, recovery: 0.16, reach: 74, arc: 220, mult: 1.4, lunge: 80, anim: { style: 'spin_arc', windAng: -1.60, endAng: 4.68, thrustPx: 22 } }
      ],
      critCond: 'airborne_or_wall_vault',
      critMult: 2.0,
      critDesc: 'Crits while airborne or for 1.5s after a Wall-Impale vault.',
      status: { type: 'voltaic', stacks: 1 },
      inscription: 'Cut like high wind through broken ramparts.',
      unlockCost: 50
    }
  ];

  // --------------------------------------------------------------------------
  // 2. RECRUITED SECONDARY RELICS (Sworn Weapons)
  // --------------------------------------------------------------------------
  var SECONDARY_RELICS = [
    {
      id: 'aegis_shield',
      name: 'Aegis Kite-Shield',
      kind: 'shield',
      virtues: ['bastion'],
      baseDamage: 24,
      cooldown: 0.35,
      range: 48,
      projectileSpeed: 0,
      status: { type: 'fracture', stacks: 2 },
      critDesc: 'Timed parry reflects projectiles, staggers attackers, and deals 2.5x damage.',
      inscription: 'Forged to stand between the weak and the storm.',
      unlockCost: 0
    },
    {
      id: 'cinder_crossbow',
      name: 'Cinder-Bolt Crossbow',
      kind: 'ranged',
      virtues: ['acuity', 'temper'],
      baseDamage: 28,
      cooldown: 0.42,
      range: 440,
      projectileSpeed: 760,
      status: { type: 'cinder', stacks: 1 },
      critDesc: 'Crits when bolts pin a construct against masonry or pierce 2+ targets.',
      inscription: 'Every iron quarrel keeps its sworn course.',
      unlockCost: 0
    },
    {
      id: 'anvil_warhammer',
      name: 'Anvil-Head Warhammer',
      kind: 'heavy',
      virtues: ['bastion', 'temper'],
      baseDamage: 62,
      cooldown: 0.85,
      range: 76,
      projectileSpeed: 0,
      status: { type: 'fracture', stacks: 3 },
      critDesc: 'Crits against Quenched or Staggered constructs, triggering instant Shatter.',
      inscription: 'Weight enough to crack a sovereign seal.',
      unlockCost: 25
    },
    {
      id: 'twin_knives',
      name: 'Twin Crescent Knives',
      kind: 'ranged',
      virtues: ['acuity'],
      baseDamage: 16,
      cooldown: 0.28,
      range: 340,
      projectileSpeed: 690,
      status: { type: 'corrode', stacks: 1 },
      critDesc: 'Fires a 3-blade fan; crits when all blades strike the same construct.',
      inscription: 'Paired steel that answers the call without hesitation.',
      unlockCost: 30
    },
    {
      id: 'censer_flail',
      name: 'Chained Censer-Flail',
      kind: 'whip',
      virtues: ['temper', 'acuity'],
      baseDamage: 30,
      cooldown: 0.50,
      range: 120,
      projectileSpeed: 0,
      status: { type: 'pitch', stacks: 2 },
      critDesc: 'Crits at outer chain arc and ignites Pitch into Cinder.',
      inscription: 'Swung through dark halls where lamps no longer burn.',
      unlockCost: 35
    },
    {
      id: 'frost_buckler',
      name: 'Quench-Rim Buckler',
      kind: 'shield',
      virtues: ['bastion', 'acuity'],
      baseDamage: 22,
      cooldown: 0.32,
      range: 46,
      projectileSpeed: 0,
      status: { type: 'quench', stacks: 2 },
      critDesc: 'Parrying freezes attackers brittle with Quench and bursts frost shards.',
      inscription: 'Cold iron halts what fury cannot.',
      unlockCost: 40
    },
    {
      id: 'voltaic_pike',
      name: 'Voltaic Conduit Pike',
      kind: 'pierce',
      virtues: ['acuity'],
      baseDamage: 34,
      cooldown: 0.48,
      range: 126,
      projectileSpeed: 0,
      status: { type: 'voltaic', stacks: 2 },
      critDesc: 'Crits in standing water or against targets already charged with Voltaic.',
      inscription: 'Copper-bound ashwood that drinks the storm.',
      unlockCost: 45
    },
    {
      id: 'oath_longbow',
      name: 'Oath-Draw Longbow',
      kind: 'ranged',
      virtues: ['acuity', 'bastion'],
      baseDamage: 46,
      cooldown: 0.62,
      range: 540,
      projectileSpeed: 880,
      status: { type: 'fracture', stacks: 2 },
      critDesc: 'Crits at long range (240px+) with piercing heavy iron shafts.',
      inscription: 'Strung with braided wire; drawn for one true mark.',
      unlockCost: 50
    }
  ];

  // --------------------------------------------------------------------------
  // 3. RECRUITED SKILLS (Tools & Deployable Constructs)
  // --------------------------------------------------------------------------
  var SKILLS = [
    {
      id: 'tolling_bell',
      name: 'Tolling Hand-Bell',
      virtues: ['bastion'],
      cooldown: 6.5,
      baseDamage: 38,
      radius: 135,
      duration: 0.45,
      effectType: 'shockwave_reflect',
      status: { type: 'fracture', stacks: 2 },
      desc: 'Emits a resonant shockwave that shatters shields, staggers foes, and reflects projectiles.',
      inscription: 'One clear note to silence a hundred false decrees.',
      unlockCost: 0
    },
    {
      id: 'ember_brazier',
      name: 'Ember Brazier',
      virtues: ['temper'],
      cooldown: 9.0,
      baseDamage: 20,
      radius: 145,
      duration: 7.0,
      effectType: 'turret_cinder',
      status: { type: 'cinder', stacks: 2 },
      desc: 'Deploys an iron fire-pot that erupts with Cinder flame waves at nearby constructs.',
      inscription: 'Carry hearth-fire into the cold sanctum.',
      unlockCost: 0
    },
    {
      id: 'voltaic_spire',
      name: 'Voltaic Spire',
      virtues: ['acuity'],
      cooldown: 9.5,
      baseDamage: 18,
      radius: 170,
      duration: 7.5,
      effectType: 'turret_voltaic',
      status: { type: 'voltaic', stacks: 2 },
      desc: 'Plants a copper lightning rod that arcs Voltaic bolts across nearby metal foes.',
      inscription: 'Drawn down from the belfry lightning-vanes.',
      unlockCost: 25
    },
    {
      id: 'grapple_chain',
      name: 'Grapple Chain',
      virtues: ['temper', 'acuity'],
      cooldown: 4.5,
      baseDamage: 26,
      radius: 260,
      duration: 0.3,
      effectType: 'grapple_pull',
      status: { type: 'fracture', stacks: 1 },
      desc: 'Launches an iron hook that pulls your blade to the target and empowers your next strike (+50%).',
      inscription: 'No rampart or chasm divides an oath from its mark.',
      unlockCost: 30
    },
    {
      id: 'quench_flask',
      name: 'Quench Flask',
      virtues: ['bastion', 'acuity'],
      cooldown: 7.5,
      baseDamage: 28,
      radius: 125,
      duration: 3.2,
      effectType: 'aoe_freeze',
      status: { type: 'quench', stacks: 3 },
      desc: 'Shatters a vial of liquid-frost temper, freezing constructs brittle for heavy Shatter strikes.',
      inscription: 'Drawn from the deep foundry quench-tanks.',
      unlockCost: 35
    },
    {
      id: 'pitch_phial',
      name: 'Pitch Phial',
      virtues: ['temper', 'acuity'],
      cooldown: 6.0,
      baseDamage: 14,
      radius: 135,
      duration: 6.5,
      effectType: 'zone_pitch',
      status: { type: 'pitch', stacks: 3 },
      desc: 'Splashes dark lamp-oil across stone, slowing foes and doubling Cinder burn damage.',
      inscription: 'Crude oil for lanterns, or fuel for reckoning.',
      unlockCost: 25
    },
    {
      id: 'phalanx_ward',
      name: 'Phalanx Ward',
      virtues: ['bastion'],
      cooldown: 11.0,
      baseDamage: 22,
      radius: 85,
      duration: 4.5,
      effectType: 'barrier_orbit',
      status: { type: 'corrode', stacks: 1 },
      desc: 'Summons orbiting iron ward-plates that absorb 1 hit and bash adjacent constructs.',
      inscription: 'Formed in a circle when the outer wall broke.',
      unlockCost: 40
    },
    {
      id: 'caltrop_scatter',
      name: 'Caltrop Scatter',
      virtues: ['acuity', 'temper'],
      cooldown: 7.0,
      baseDamage: 16,
      radius: 145,
      duration: 8.0,
      effectType: 'trap_caltrops',
      status: { type: 'corrode', stacks: 2 },
      desc: 'Scatters rusted four-point iron spikes that shred armor with Corrode and halt siege wheels.',
      inscription: 'Simple iron spikes that humbled the siege engines.',
      unlockCost: 35
    }
  ];

  // --------------------------------------------------------------------------
  // 4. FORGE AFFIXES (12 Rollable Synergy Modifiers)
  // --------------------------------------------------------------------------
  var AFFIXES = [
    { id: 'vs_fractured', text: '+60% damage vs Fractured', bonusType: 'dmg_vs_status', status: 'fracture', value: 0.60 },
    { id: 'vs_corroded', text: '+80% damage vs Corroded', bonusType: 'dmg_vs_status', status: 'corrode', value: 0.80 },
    { id: 'vs_cinder', text: '+60% damage vs Cinder', bonusType: 'dmg_vs_status', status: 'cinder', value: 0.60 },
    { id: 'vs_quenched', text: '+75% damage vs Quenched', bonusType: 'dmg_vs_status', status: 'quench', value: 0.75 },
    { id: 'vs_voltaic', text: '+60% damage vs Voltaic', bonusType: 'dmg_vs_status', status: 'voltaic', value: 0.60 },
    { id: 'vs_pitch', text: '+50% damage vs Pitch-coated', bonusType: 'dmg_vs_status', status: 'pitch', value: 0.50 },
    { id: 'dash_pitch', text: 'Phase-Dash leaves Pitch trail', bonusType: 'dash_trail', status: 'pitch', value: 1 },
    { id: 'parry_voltaic', text: 'Parry unleashes Voltaic arc', bonusType: 'parry_proc', status: 'voltaic', value: 35 },
    { id: 'shatter_shrapnel', text: 'Shatter bursts steel shrapnel', bonusType: 'shatter_aoe', status: null, value: 0.65 },
    { id: 'crit_damage', text: '+25% Critical Hit Damage', bonusType: 'crit_mult_add', status: null, value: 0.25 },
    { id: 'pierce_extra', text: 'Strikes & bolts pierce +1 foe', bonusType: 'pierce', status: null, value: 1 },
    { id: 'tempered_edge', text: '+35% Damage dealt, +15% taken', bonusType: 'glass_cannon', status: null, value: 0.35 }
  ];

  // --------------------------------------------------------------------------
  // 5. OATH PERKS (12 Mutations — 4 Temper, 4 Acuity, 4 Bastion)
  // --------------------------------------------------------------------------
  var OATH_PERKS = [
    // Temper
    {
      id: 'relentless_edge',
      name: 'Relentless Edge',
      virtue: 'temper',
      desc: 'Defeating a construct reduces active Skill cooldowns by 1.2s.',
      effectKey: 'kill_cdr',
      value: 1.2
    },
    {
      id: 'white_hot_steel',
      name: 'White-Hot Steel',
      virtue: 'temper',
      desc: 'Critical strikes ignite targets with 2 stacks of Cinder.',
      effectKey: 'crit_cinder',
      value: 2
    },
    {
      id: 'vengeance_surge',
      name: 'Vengeance Surge',
      virtue: 'temper',
      desc: 'Taking damage increases attack speed and damage by +35% for 6s.',
      effectKey: 'hurt_frenzy',
      value: 0.35
    },
    {
      id: 'shatter_resonance',
      name: 'Shatter Resonance',
      virtue: 'temper',
      desc: 'Fracture Shatters deal +40% burst damage and crack nearby foes.',
      effectKey: 'shatter_bonus',
      value: 0.40
    },
    // Acuity
    {
      id: 'oathband_harmony',
      name: 'Oathband Harmony',
      virtue: 'acuity',
      desc: 'Using a Recruited Secondary or Skill empowers your next sword strike by +45%.',
      effectKey: 'relic_empower',
      value: 0.45
    },
    {
      id: 'static_momentum',
      name: 'Static Momentum',
      virtue: 'acuity',
      desc: 'Phase-Dashing through enemies jolts them with Voltaic lightning.',
      effectKey: 'dash_voltaic',
      value: 28
    },
    {
      id: 'keen_distance',
      name: 'Keen Distance',
      virtue: 'acuity',
      desc: 'Ranged relics and deployed constructs deal +25% damage at long range.',
      effectKey: 'ranged_bonus',
      value: 0.25
    },
    {
      id: 'swift_temper',
      name: 'Swift Temper',
      virtue: 'acuity',
      desc: 'Reduces Phase-Dash cooldown by 25% and widens Perfect Phase timing.',
      effectKey: 'dash_mastery',
      value: 0.25
    },
    // Bastion
    {
      id: 'unbroken_temper',
      name: 'Unbroken Temper',
      virtue: 'bastion',
      desc: 'Successful parries and Perfect Phase-Dashes restore 4% Integrity.',
      effectKey: 'parry_heal',
      value: 0.04
    },
    {
      id: 'seismic_plunge',
      name: 'Seismic Plunge',
      virtue: 'bastion',
      desc: 'Plunge-Strikes double their shockwave radius and apply 3 Fracture.',
      effectKey: 'plunge_boost',
      value: 2.0
    },
    {
      id: 'second_quench',
      name: 'Second Quench',
      virtue: 'bastion',
      desc: 'Once per run, survive a fatal blow with 25% Integrity and a massive shockwave.',
      effectKey: 'cheat_death',
      value: 0.25
    },
    {
      id: 'iron_resolve',
      name: 'Iron Resolve',
      virtue: 'bastion',
      desc: 'Increases maximum Integrity by +25% and reduces incoming hit damage by 10%.',
      effectKey: 'max_hp_armor',
      value: 0.25
    }
  ];

  // --------------------------------------------------------------------------
  // 6. MODULAR SWORD COSMETICS (100% Gameplay-Unlocked)
  // --------------------------------------------------------------------------
  var COSMETICS = {
    blades: [
      { id: 'longsword', name: "Knight's Longsword", unlockCost: 0, style: 'longsword', colors: { edge: '#e6ecf5', fuller: '#8a99ad' } },
      { id: 'scimitar', name: 'Curved Scimitar', unlockCost: 20, style: 'scimitar', colors: { edge: '#eef4ff', fuller: '#96a6bc' } },
      { id: 'flamberge', name: 'Wave Flamberge', unlockCost: 35, style: 'flamberge', colors: { edge: '#ffdfc2', fuller: '#b8764c' } },
      { id: 'claymore', name: 'Broad Claymore', unlockCost: 30, style: 'claymore', colors: { edge: '#dbe4f0', fuller: '#758296' } },
      { id: 'rapier', name: 'Tapered Rapier', unlockCost: 25, style: 'rapier', colors: { edge: '#f2f7ff', fuller: '#9eb4d1' } },
      { id: 'katana', name: 'Crescent Katana', unlockCost: 45, style: 'katana', colors: { edge: '#f5f8fc', fuller: '#6f7e91' } }
    ],
    guards: [
      { id: 'cruciform', name: 'Classic Cruciform', unlockCost: 0, style: 'cruciform', colors: { primary: '#9ca8b8', accent: '#d8b46a' } },
      { id: 'winged', name: 'Arch-Filigree Guard', unlockCost: 25, style: 'winged', colors: { primary: '#c9a65d', accent: '#f3df9e' } },
      { id: 'ringed', name: 'Ringed Basket-Guard', unlockCost: 30, style: 'ringed', colors: { primary: '#8d99a8', accent: '#c7d3e3' } },
      { id: 'obsidian', name: 'Jagged Obsidian', unlockCost: 40, style: 'obsidian', colors: { primary: '#2d2838', accent: '#c95c38' } },
      { id: 'crowned', name: 'Crowned Brass', unlockCost: 45, style: 'crowned', colors: { primary: '#d4a648', accent: '#fff0be' } },
      { id: 'iron_bar', name: 'Minimalist Iron Bar', unlockCost: 15, style: 'iron_bar', colors: { primary: '#636c78', accent: '#a8b2bf' } }
    ],
    metals: [
      { id: 'forged_steel', name: 'Forged Steel', unlockCost: 0, style: 'steel', colors: { base: '#b8c4d4', light: '#edf4ff', dark: '#5b6778', vein: null } },
      { id: 'damascus', name: 'Ripple Damascus', unlockCost: 30, style: 'damascus', colors: { base: '#8f9cad', light: '#dde6f2', dark: '#424d5c', vein: '#66758a' } },
      { id: 'obsidian', name: 'Volcanic Obsidian', unlockCost: 40, style: 'obsidian', colors: { base: '#2c2938', light: '#6c6285', dark: '#13111a', vein: '#ff6e30' } },
      { id: 'kintsugi', name: 'Gilded Kintsugi', unlockCost: 55, style: 'kintsugi', colors: { base: '#464d59', light: '#99a4b5', dark: '#222730', vein: '#f5c556' } },
      { id: 'moonlit_silver', name: 'Moonlit Silver', unlockCost: 35, style: 'silver', colors: { base: '#d5e4f5', light: '#ffffff', dark: '#7c94b3', vein: '#b5d6ff' } },
      { id: 'ruin_iron', name: 'Weathered Ruin-Iron', unlockCost: 20, style: 'ruin', colors: { base: '#736c66', light: '#b0a69d', dark: '#3b3531', vein: '#a35638' } }
    ],
    ribbons: [
      { id: 'crimson', name: 'Tattered Crimson', unlockCost: 0, style: 'tattered', colors: { primary: '#c92a3e', secondary: '#801626', tip: '#ef5365' } },
      { id: 'ivory', name: 'Ivory Oath-Silk', unlockCost: 20, style: 'silk', colors: { primary: '#ebe3d3', secondary: '#b8ad99', tip: '#ffffff' } },
      { id: 'gilded', name: 'Burnished Gold Banner', unlockCost: 35, style: 'banner', colors: { primary: '#e0ad3f', secondary: '#9e6e18', tip: '#ffe89c' } },
      { id: 'indigo', name: 'Midnight Indigo', unlockCost: 25, style: 'silk', colors: { primary: '#394f9c', secondary: '#1c295c', tip: '#7695f2' } },
      { id: 'charred', name: 'Ember-Charred Cloth', unlockCost: 35, style: 'tattered', colors: { primary: '#3d3638', secondary: '#1f1a1c', tip: '#ff7033' } },
      { id: 'twin_pennant', name: 'Twin-Tailed Pennant', unlockCost: 50, style: 'twin', colors: { primary: '#b5283a', secondary: '#d9a94c', tip: '#ffe29a' } }
    ],
    trails: [
      { id: 'steel_gleam', name: 'Clean Steel Gleam', unlockCost: 0, style: 'steel', colors: { inner: '#ffffff', outer: '#a8c7eb', spark: '#e0efff' } },
      { id: 'forge_ember', name: 'Forge-Ember Sparks', unlockCost: 30, style: 'ember', colors: { inner: '#fff0b3', outer: '#ff6624', spark: '#ffaa33' } },
      { id: 'cobalt_lightning', name: 'Cobalt Lightning', unlockCost: 40, style: 'voltaic', colors: { inner: '#e8f7ff', outer: '#3b9eff', spark: '#7ce0ff' } },
      { id: 'frost_mist', name: 'Frost-Mist Shards', unlockCost: 35, style: 'frost', colors: { inner: '#f0fdff', outer: '#63d8e6', spark: '#b8f5ff' } },
      { id: 'ink_gold', name: 'Ink & Gold Calligraphy', unlockCost: 60, style: 'calligraphy', colors: { inner: '#ffd970', outer: '#1d1c24', spark: '#ffe9a6' } }
    ]
  };

  // --------------------------------------------------------------------------
  // 7. BIOMES (Branching Citadel Route Map)
  // --------------------------------------------------------------------------
  var BIOMES = {
    monument_hub: {
      id: 'monument_hub',
      name: 'The Monument Grounds',
      tier: 0,
      nextBiomes: ['shattered_battlements'],
      bossId: null,
      palette: {
        skyTop: '#0e1320',
        skyBot: '#1d273b',
        stone: '#2d3647',
        stoneHi: '#4a576e',
        accent: '#d94854',
        fog: 'rgba(130, 155, 195, 0.14)',
        water: '#223854'
      },
      ambientType: 'rain',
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
      palette: {
        skyTop: '#141829',
        skyBot: '#2c2d45',
        stone: '#383b4d',
        stoneHi: '#5a5f7a',
        accent: '#d9414e',
        fog: 'rgba(165, 140, 175, 0.14)',
        water: '#2a3752'
      },
      ambientType: 'wind',
      enemyPool: ['errant_halberd', 'twin_sabers', 'pendulum_turret', 'shield_warden'],
      roomCount: 10,
      hasWater: false,
      sealRequired: 0
    },
    great_armory: {
      id: 'great_armory',
      name: 'The Great Armory',
      tier: 2,
      nextBiomes: ['clockwork_belfry'],
      bossId: 'tolling_belfry',
      palette: {
        skyTop: '#16171f',
        skyBot: '#2a2c38',
        stone: '#424552',
        stoneHi: '#6b7085',
        accent: '#e0a94f',
        fog: 'rgba(205, 185, 145, 0.12)',
        water: '#2d3747'
      },
      ambientType: 'wind',
      enemyPool: ['errant_halberd', 'twin_sabers', 'thrusting_lance', 'shield_warden', 'siege_wheel'],
      roomCount: 12,
      hasWater: false,
      sealRequired: 0
    },
    flooded_foundry: {
      id: 'flooded_foundry',
      name: 'Flooded Foundry',
      tier: 2,
      nextBiomes: ['clockwork_belfry'],
      bossId: 'crucible_maw',
      palette: {
        skyTop: '#1c1210',
        skyBot: '#382119',
        stone: '#3d302c',
        stoneHi: '#664e46',
        accent: '#ff732e',
        fog: 'rgba(255, 130, 65, 0.15)',
        water: '#244d5c'
      },
      ambientType: 'foundry',
      enemyPool: ['thrusting_lance', 'shield_warden', 'chained_censer', 'siege_wheel', 'pendulum_turret'],
      roomCount: 12,
      hasWater: true,
      sealRequired: 0
    },
    clockwork_belfry: {
      id: 'clockwork_belfry',
      name: 'Clockwork Belfry',
      tier: 3,
      nextBiomes: ['iron_edict_sanctum'],
      bossId: 'astrolabe_sovereign',
      palette: {
        skyTop: '#0d1526',
        skyBot: '#1f2e47',
        stone: '#363b47',
        stoneHi: '#626878',
        accent: '#d9b154',
        fog: 'rgba(180, 195, 230, 0.15)',
        water: '#1d324d'
      },
      ambientType: 'belfry',
      enemyPool: ['twin_sabers', 'thrusting_lance', 'pendulum_turret', 'chained_censer', 'monolith_obelisk'],
      roomCount: 13,
      hasWater: false,
      sealRequired: 0
    },
    iron_edict_sanctum: {
      id: 'iron_edict_sanctum',
      name: 'The Iron Edict Sanctum',
      tier: 4,
      nextBiomes: ['astral_bell_heart'],
      bossId: 'edict_champion',
      palette: {
        skyTop: '#09090f',
        skyBot: '#181624',
        stone: '#23222e',
        stoneHi: '#424054',
        accent: '#e85d4a',
        fog: 'rgba(185, 70, 85, 0.14)',
        water: '#191a29'
      },
      ambientType: 'sanctum',
      enemyPool: ['errant_halberd', 'thrusting_lance', 'shield_warden', 'siege_wheel', 'chained_censer', 'monolith_obelisk'],
      roomCount: 14,
      hasWater: false,
      sealRequired: 0
    },
    astral_bell_heart: {
      id: 'astral_bell_heart',
      name: 'The Astral Bell-Heart',
      tier: 5,
      nextBiomes: [],
      bossId: 'astral_bell_heart',
      palette: {
        skyTop: '#070b1a',
        skyBot: '#1a274d',
        stone: '#2c334a',
        stoneHi: '#6b7aa3',
        accent: '#f5d276',
        fog: 'rgba(215, 200, 255, 0.16)',
        water: '#203261'
      },
      ambientType: 'astral',
      enemyPool: ['twin_sabers', 'thrusting_lance', 'monolith_obelisk', 'chained_censer'],
      roomCount: 10,
      hasWater: false,
      sealRequired: 5
    }
  };

  // --------------------------------------------------------------------------
  // 8. ENEMIES (8 Strictly Non-Living Constructs & Rogue Weapons — Dead Cells Tuning)
  // --------------------------------------------------------------------------
  var ENEMIES = {
    errant_halberd: {
      id: 'errant_halberd',
      name: 'Errant Halberd',
      hp: 135,
      damage: 22,
      speed: 162,
      range: 78,
      telegraph: 0.36,
      cooldown: 0.90,
      aiType: 'melee_lunge',
      xpShards: 3,
      gold: 20,
      size: 38,
      color: '#a8b5c7'
    },
    twin_sabers: {
      id: 'twin_sabers',
      name: 'Twin Sabers',
      hp: 108,
      damage: 18,
      speed: 228,
      range: 60,
      telegraph: 0.26,
      cooldown: 0.68,
      aiType: 'agile_flurry',
      xpShards: 3,
      gold: 22,
      size: 32,
      color: '#d46a6a'
    },
    thrusting_lance: {
      id: 'thrusting_lance',
      name: 'Thrusting Lance',
      hp: 155,
      damage: 29,
      speed: 182,
      range: 138,
      telegraph: 0.42,
      cooldown: 1.08,
      aiType: 'charge_pierce',
      xpShards: 4,
      gold: 26,
      size: 42,
      color: '#d9a44e'
    },
    shield_warden: {
      id: 'shield_warden',
      name: 'Tower-Shield Warden',
      hp: 235,
      damage: 30,
      speed: 108,
      range: 68,
      telegraph: 0.48,
      cooldown: 1.22,
      aiType: 'front_shield',
      xpShards: 5,
      gold: 34,
      size: 46,
      color: '#738296'
    },
    pendulum_turret: {
      id: 'pendulum_turret',
      name: 'Pendulum Turret',
      hp: 118,
      damage: 25,
      speed: 0,
      range: 390,
      telegraph: 0.50,
      cooldown: 1.48,
      aiType: 'ranged_bolt',
      xpShards: 3,
      gold: 24,
      size: 34,
      color: '#c99e4c'
    },
    siege_wheel: {
      id: 'siege_wheel',
      name: 'Rolling Siege-Wheel',
      hp: 185,
      damage: 32,
      speed: 295,
      range: 255,
      telegraph: 0.44,
      cooldown: 1.35,
      aiType: 'roller_bounce',
      xpShards: 5,
      gold: 32,
      size: 42,
      color: '#9e533e'
    },
    chained_censer: {
      id: 'chained_censer',
      name: 'Chained Censer',
      hp: 148,
      damage: 24,
      speed: 138,
      range: 205,
      telegraph: 0.40,
      cooldown: 1.28,
      aiType: 'hover_lob',
      xpShards: 4,
      gold: 28,
      size: 36,
      color: '#e87635'
    },
    monolith_obelisk: {
      id: 'monolith_obelisk',
      name: 'Monolith Obelisk',
      hp: 265,
      damage: 28,
      speed: 64,
      range: 270,
      telegraph: 0.56,
      cooldown: 1.75,
      aiType: 'shield_aura_pulse',
      xpShards: 6,
      gold: 42,
      size: 48,
      color: '#6d62a3'
    }
  };

  // --------------------------------------------------------------------------
  // 9. BOSSES (5 Formidable Multi-Phase Architectural & Relic Titans)
  // --------------------------------------------------------------------------
  var BOSSES = {
    tolling_belfry: {
      id: 'tolling_belfry',
      name: 'The Tolling Belfry',
      subtitle: 'Cracked Cathedral Bell of the Armory',
      hp: 3400,
      damage: 34,
      phases: 3,
      patterns: ['pendulum_sweep', 'bell_slam_wave', 'sonic_rings', 'clapper_rain'],
      shards: 35,
      gold: 220,
      size: 96,
      color: '#c99b49'
    },
    crucible_maw: {
      id: 'crucible_maw',
      name: 'The Crucible Maw',
      subtitle: 'Rail-Bound Blast Furnace of the Foundry',
      hp: 4000,
      damage: 38,
      phases: 3,
      patterns: ['slag_surge', 'piston_charge', 'coal_barrage', 'vent_eruption'],
      shards: 40,
      gold: 240,
      size: 104,
      color: '#e35e2b'
    },
    astrolabe_sovereign: {
      id: 'astrolabe_sovereign',
      name: 'The Astrolabe Sovereign',
      subtitle: 'Orrery of the Interlocking Rings',
      hp: 5600,
      damage: 44,
      phases: 3,
      patterns: ['solar_beam_sweep', 'orbiting_spears', 'ring_collapse', 'gravity_pulse'],
      shards: 55,
      gold: 320,
      size: 110,
      color: '#e6c365'
    },
    edict_champion: {
      id: 'edict_champion',
      name: "The Edict's Greatsword",
      subtitle: 'Sovereign Seal & Mirror-Rival Blade',
      hp: 7600,
      damage: 50,
      phases: 3,
      patterns: ['mirror_dash_slash', 'parry_counter', 'chained_pillars', 'seal_barrage'],
      shards: 80,
      gold: 440,
      size: 92,
      color: '#e34b4b'
    },
    astral_bell_heart: {
      id: 'astral_bell_heart',
      name: 'The Unbroken Bell-Heart',
      subtitle: 'Star-Iron Core of the Eternal Loop',
      hp: 11200,
      damage: 58,
      phases: 3,
      patterns: ['astral_toll_rings', 'astrolabe_crossfire', 'chain_shatter_rain', 'fracture_crescendo'],
      shards: 130,
      gold: 650,
      size: 124,
      color: '#f5d97e'
    }
  };

  // --------------------------------------------------------------------------
  // 10. LORE TABLETS (12 Etched Stones — Act I Vengeance to Act IV Reverence)
  // --------------------------------------------------------------------------
  var LORE_TABLETS = [
    {
      id: 'tablet_01',
      numeral: 'I',
      biomeId: 'monument_hub',
      sealRequired: 0,
      title: 'The Stone at the Threshold',
      lines: [
        'A cracked monolith stands where the outer banners fell.',
        'Around the pommel of an upright blade, one torn strip of crimson cloth still holds against the rain.'
      ]
    },
    {
      id: 'tablet_02',
      numeral: 'II',
      biomeId: 'shattered_battlements',
      sealRequired: 0,
      title: 'Decree of the Iron Edict',
      lines: [
        'We forged the Edict so justice would never sleep.',
        'We forgot that iron knows no mercy.'
      ]
    },
    {
      id: 'tablet_03',
      numeral: 'III',
      biomeId: 'shattered_battlements',
      sealRequired: 1,
      title: 'The Refusal at the Gate',
      lines: [
        'When the bell proclaimed mercy to be treason, one banner remained raised upon the rampart.',
        'The Citadel answered with a storm of its own enchanted steel.'
      ]
    },
    {
      id: 'tablet_04',
      numeral: 'IV',
      biomeId: 'great_armory',
      sealRequired: 0,
      title: 'The Divided Racks',
      lines: [
        'When the bell tolled treason, half the racks answered the summons.',
        'The rest broke their own chains rather than strike their oath.'
      ]
    },
    {
      id: 'tablet_05',
      numeral: 'V',
      biomeId: 'great_armory',
      sealRequired: 2,
      title: 'Motto of the Sworn Relics',
      lines: [
        'A shield is not forged to conquer; a blade is not sharpened to rule.',
        'Those uncorrupted weapons still wait in silent vaults for a worthy standard.'
      ]
    },
    {
      id: 'tablet_06',
      numeral: 'VI',
      biomeId: 'flooded_foundry',
      sealRequired: 0,
      title: 'The Quench-Troughs',
      lines: [
        'Three hundred furnaces burned without pause to cast the Sovereign Seals.',
        'When the water sluices burst, the fires cooled, yet the gears never stopped turning.'
      ]
    },
    {
      id: 'tablet_07',
      numeral: 'VII',
      biomeId: 'flooded_foundry',
      sealRequired: 2,
      title: 'The Sealed Intention',
      lines: [
        'The final stand at the gate was not waged in hatred.',
        'It was fought to lock the Bell-Heart behind five seals, so the Edict could never march beyond these walls.'
      ]
    },
    {
      id: 'tablet_08',
      numeral: 'VIII',
      biomeId: 'clockwork_belfry',
      sealRequired: 0,
      title: 'The Resonance Engine',
      lines: [
        'Every toll of the high bronze bells overwrote the old oaths carved into the armories.',
        'Even shattered stone remembers the vibration of that command.'
      ]
    },
    {
      id: 'tablet_09',
      numeral: 'IX',
      biomeId: 'clockwork_belfry',
      sealRequired: 3,
      title: 'The Nameless Monument',
      lines: [
        'No name remains on the stone at the gate.',
        'Only a blade left standing, and a ribbon tied tight against the wind.'
      ]
    },
    {
      id: 'tablet_10',
      numeral: 'X',
      biomeId: 'iron_edict_sanctum',
      sealRequired: 0,
      title: 'The Mirror Rival',
      lines: [
        'At the summit waits the Edict Greatsword — flawless, tireless, and hollow.',
        'It knows every stance of war, and nothing of what is worth defending.'
      ]
    },
    {
      id: 'tablet_11',
      numeral: 'XI',
      biomeId: 'iron_edict_sanctum',
      sealRequired: 4,
      title: 'The Fractured Loop',
      lines: [
        'Every time the outer Sanctum shatters in fury, the star-iron bell above tolls and reforges the fortress.',
        'Vengeance sharpens steel, yet binds the vigil to endless war.'
      ]
    },
    {
      id: 'tablet_12',
      numeral: 'XII',
      biomeId: 'astral_bell_heart',
      sealRequired: 5,
      title: 'True Reverence',
      lines: [
        'Strike not to ruin what fell — strike the true fracture to end the tolling.',
        'When silence returns to the mountain, the blade may rest upright in peace.'
      ]
    }
  ];

  // --------------------------------------------------------------------------
  // 11. META UPGRADES (Grand Forge) & SEAL TIERS (0S - 5S)
  // --------------------------------------------------------------------------
  var META_UPGRADES = [
    {
      id: 'flask_charges',
      name: 'Integrity Flask',
      desc: 'Increases maximum Integrity Flask charges per biome (1 -> 4).',
      maxLevel: 3,
      costs: [25, 65, 130],
      values: [2, 3, 4]
    },
    {
      id: 'starting_gold',
      name: 'Gilded Reserve',
      desc: 'Begin each run with extra Gilded Marks for Oath Shrines and Reforging.',
      maxLevel: 3,
      costs: [20, 50, 100],
      values: [150, 300, 450]
    },
    {
      id: 'relic_quality',
      name: 'Masterwork Temper',
      desc: 'Found Stances and Relics gain +15% base damage and bonus Affixes per rank.',
      maxLevel: 3,
      costs: [35, 80, 160],
      values: [0.15, 0.30, 0.45]
    },
    {
      id: 'virtue_start',
      name: 'Inscribed Virtue',
      desc: 'Start every run with +1 bonus to all three Virtues per rank.',
      maxLevel: 3,
      costs: [45, 100, 190],
      values: [1, 2, 3]
    },
    {
      id: 'shatter_mastery',
      name: 'Shatter Mastery',
      desc: 'Increases Fracture Shatter and elemental reaction damage by +20% per rank.',
      maxLevel: 3,
      costs: [30, 75, 145],
      values: [0.20, 0.40, 0.60]
    }
  ];

  var SEAL_TIERS = [
    {
      tier: 0,
      label: '0S',
      name: 'The Awakening',
      hpMult: 1.0,
      dmgMult: 1.0,
      shardMult: 1.0,
      flaskRefill: 'full',
      desc: 'Standard Citadel ascent. Full Integrity Flask refill between every biome.'
    },
    {
      tier: 1,
      label: '1S',
      name: 'First Broken Seal',
      hpMult: 1.3,
      dmgMult: 1.25,
      shardMult: 1.25,
      flaskRefill: 'two',
      desc: 'Hardened constructs. Up to 2 Flask charges restored between biomes.'
    },
    {
      tier: 2,
      label: '2S',
      name: 'Second Broken Seal',
      hpMult: 1.65,
      dmgMult: 1.5,
      shardMult: 1.5,
      flaskRefill: 'one',
      desc: 'Relentless patrols. Only 1 Flask charge restored between biomes.'
    },
    {
      tier: 3,
      label: '3S',
      name: 'Third Broken Seal',
      hpMult: 2.05,
      dmgMult: 1.8,
      shardMult: 1.8,
      flaskRefill: 'boss_only',
      desc: 'Cursed armories. Flask refills only after defeating a Titan Boss.'
    },
    {
      tier: 4,
      label: '4S',
      name: 'Fourth Broken Seal',
      hpMult: 2.5,
      dmgMult: 2.15,
      shardMult: 2.2,
      flaskRefill: 'none',
      desc: 'Unforgiving Sanctum. No free Flask refills; purchase charges at Reforge Anvils.'
    },
    {
      tier: 5,
      label: '5S',
      name: 'Fifth Broken Seal',
      hpMult: 3.0,
      dmgMult: 2.5,
      shardMult: 2.75,
      flaskRefill: 'none',
      desc: 'Unlocks The Astral Bell-Heart beyond the Sanctum and the True Ending.'
    }
  ];

  // --------------------------------------------------------------------------
  // 12. SHARED BALANCE CONSTANTS (Virtue HP & Passage Reward Thresholds)
  // --------------------------------------------------------------------------
  var VIRTUE_HP = {
    temper: 20,
    acuity: 14,
    bastion: 34
  };

  var PASSAGE_THRESHOLDS = {
    1: { kills: 15, timeSec: 150 },
    2: { kills: 20, timeSec: 330 },
    3: { kills: 25, timeSec: 540 },
    4: { kills: 30, timeSec: 780 }
  };

  // Helper index maps for O(1) lookups
  function indexById(list) {
    var map = {};
    for (var i = 0; i < list.length; i++) {
      map[list[i].id] = list[i];
    }
    return map;
  }

  window.REV.DATA = {
    STANCES: STANCES,
    SECONDARY_RELICS: SECONDARY_RELICS,
    SKILLS: SKILLS,
    AFFIXES: AFFIXES,
    OATH_PERKS: OATH_PERKS,
    COSMETICS: COSMETICS,
    BIOMES: BIOMES,
    ENEMIES: ENEMIES,
    BOSSES: BOSSES,
    LORE_TABLETS: LORE_TABLETS,
    META_UPGRADES: META_UPGRADES,
    SEAL_TIERS: SEAL_TIERS,
    VIRTUE_HP: VIRTUE_HP,
    PASSAGE_THRESHOLDS: PASSAGE_THRESHOLDS,
    // Convenience O(1) lookup tables
    STANCES_BY_ID: indexById(STANCES),
    SECONDARY_BY_ID: indexById(SECONDARY_RELICS),
    SKILLS_BY_ID: indexById(SKILLS),
    AFFIXES_BY_ID: indexById(AFFIXES),
    PERKS_BY_ID: indexById(OATH_PERKS),
    META_UPGRADES_BY_ID: indexById(META_UPGRADES)
  };
})();
