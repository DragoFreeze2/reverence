/* ==========================================================================
 * REVERENCE — Geometric Icon Library & Micro-Chip Formatters (window.REV.ICONS)
 * Plain browser IIFE (no ES import/export) for multi-file and single-file builds.
 * Creative invariants: ZERO humans, animals, faces, eyes, skulls, skeletons,
 * biological hearts, wings/feathers, blood/gore, or musical instruments.
 * ========================================================================== */

(function () {
  'use strict';

  var root = typeof window !== 'undefined' ? window : globalThis;
  root.REV = root.REV || {};

  var STATUS_COLORS = {
    fracture: '#ffb84d',
    cinder: '#ff6a1a',
    quench: '#82e8ff',
    voltaic: '#6be2ff',
    corrode: '#74b85c',
    pitch: '#8e7bb0'
  };

  var VIRTUE_COLORS = {
    temper: '#e03c45',
    acuity: '#9b59e8',
    bastion: '#2ec27e'
  };

  // All paths assume viewBox="0 0 24 24", crisp chiseled geometric silhouettes
  var PATHS = {
    // ------------------------------------------------------------------------
    // 1. PRIMARY SWORD STANCES (7)
    // ------------------------------------------------------------------------
    vigilant_edge:
      '<path d="M12 2.5L14 6.5V15H10V6.5L12 2.5Z" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<line x1="12" y1="5" x2="12" y2="15" stroke="currentColor" stroke-width="1.2"/>' +
      '<path d="M7.5 15H16.5M12 15V21M10.2 21H13.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
      '<path d="M17.5 4.5V8.5M19.5 4.5V8.5M21.5 4.5V8.5" stroke="#f5d276" stroke-width="1.3" stroke-linecap="round"/>',

    sunder_cleave:
      '<path d="M5 3L10.5 3.5L16.5 13.5L13.5 16L4.5 6.5L5 3Z" fill="currentColor" fill-opacity="0.25" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<path d="M11.5 17.5L17.5 12.5M15.5 15.5L19 19.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' +
      '<path d="M3 16.5H10.5L9 21H3V16.5Z" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>' +
      '<path d="M9.5 15L11.5 18L10 21.5" stroke="#ffb84d" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',

    oathbreaker_flurry:
      '<path d="M4 17.5C6.5 10.5 12 6 19.5 4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' +
      '<path d="M4.5 12.5C7.5 8 11.5 5 16 3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity="0.72"/>' +
      '<path d="M7.5 20.5C11 15 15.5 11.5 21 9.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" opacity="0.88"/>' +
      '<polygon points="19.5,4 16.5,5.2 18.2,7" fill="#f5d276"/>',

    piercing_vow:
      '<path d="M3.5 20.5L15.5 8.5L19 5L15.5 8.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
      '<path d="M6.5 14.5L9.5 17.5M3.5 20.5L5.2 18.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
      '<polygon points="19,5 17.2,8.4 15.6,6.8" fill="currentColor"/>' +
      '<polygon points="19,2 22,5 19,8 16,5" fill="none" stroke="#9b59e8" stroke-width="1.4"/>',

    crescent_riposte:
      '<path d="M16.5 3.5C10 5.5 6.5 11 8 17.5L11.5 16.5C10.5 12 12.5 8 17.5 6L16.5 3.5Z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<path d="M6 17.5L12.5 16M8.5 17.2L7.5 21" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
      '<path d="M18 11V16M15.5 13.5H20.5M16.5 12L19.5 15M19.5 12L16.5 15" stroke="#f5d276" stroke-width="1.4" stroke-linecap="round"/>',

    crucible_brand:
      '<path d="M11 3L14.5 6.5L13 8.5L14.5 10.5L13 12.5V15.5H9V6L11 3Z" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<path d="M6.5 15.5H15.5M11 15.5V21" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
      '<path d="M18.5 6.5L21 10.5L18.5 14.5L16.5 11.5L18.5 6.5Z" fill="#ff6a1a" stroke="#ffb84d" stroke-width="1.2" stroke-linejoin="round"/>',

    gale_torn_arc:
      '<path d="M18.5 7.5A7.5 7.5 0 1 0 18.5 16.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' +
      '<path d="M15.5 5.5L19 7.5L16 10" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M9 14L12 10L15 14" stroke="#6be2ff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<line x1="12" y1="10.5" x2="12" y2="17" stroke="#6be2ff" stroke-width="1.6" stroke-linecap="round"/>',

    // ------------------------------------------------------------------------
    // 2. SECONDARY RELICS (8)
    // ------------------------------------------------------------------------
    aegis_shield:
      '<path d="M12 2.5L19.5 5.5V12C19.5 16.8 16.2 20 12 21.5C7.8 20 4.5 16.8 4.5 12V5.5L12 2.5Z" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<line x1="12" y1="3" x2="12" y2="21" stroke="currentColor" stroke-width="1.4"/>' +
      '<line x1="5" y1="10.5" x2="19" y2="10.5" stroke="currentColor" stroke-width="1.3"/>',

    cinder_crossbow:
      '<path d="M4.5 8.5C7.5 4.5 12.5 4.5 15.5 8.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' +
      '<line x1="4.5" y1="8.5" x2="15.5" y2="8.5" stroke="currentColor" stroke-width="1.2" opacity="0.7"/>' +
      '<line x1="10" y1="4.5" x2="10" y2="20" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' +
      '<path d="M8 18.5L12 18.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
      '<path d="M15 15L21 9M18 9H21V12" stroke="#ff6a1a" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',

    anvil_warhammer:
      '<path d="M4 5.5H20L18.5 11.5H5.5L4 5.5Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<line x1="12" y1="11.5" x2="12" y2="21" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>' +
      '<path d="M5 18.5L8 16.5L9.5 19.5M19 18.5L16 16.5L14.5 19.5" stroke="#ffb84d" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>',

    twin_knives:
      '<path d="M4 18.5L10 6.5L12 8L6.5 19.5Z" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<path d="M9.5 19.5L15 5L17 6.5L12 20Z" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<path d="M15 20L20 8.5L21.5 10L17 20.5Z" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',

    censer_flail:
      '<line x1="3.5" y1="20.5" x2="9" y2="15" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>' +
      '<path d="M9 15L11.5 12.5M13 11L15 9" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="1.8 1.8"/>' +
      '<polygon points="17.5,4.5 21,8 17.5,11.5 14,8" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<circle cx="17.5" cy="8" r="1.2" fill="#ff6a1a"/>',

    frost_buckler:
      '<circle cx="12" cy="12" r="8.5" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.9"/>' +
      '<circle cx="12" cy="12" r="5.5" stroke="currentColor" stroke-width="1.1" opacity="0.55"/>' +
      '<path d="M12 6.5V17.5M7.2 9.2L16.8 14.8M16.8 9.2L7.2 14.8" stroke="#82e8ff" stroke-width="1.5" stroke-linecap="round"/>',

    voltaic_pike:
      '<line x1="4" y1="20" x2="16.5" y2="7.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' +
      '<polygon points="20.5,3.5 14.5,6 18,9.5" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>' +
      '<path d="M13 14.5L16.5 14L15 17.5L19.5 17" stroke="#6be2ff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',

    oath_longbow:
      '<path d="M7 3.5C13.5 6 13.5 18 7 20.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' +
      '<line x1="7" y1="3.5" x2="7" y2="20.5" stroke="currentColor" stroke-width="1.2" opacity="0.7"/>' +
      '<line x1="4" y1="12" x2="20" y2="12" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>' +
      '<polygon points="21,12 17,9.8 17,14.2" fill="currentColor"/>' +
      '<path d="M4 10L6.5 12L4 14" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>',

    // ------------------------------------------------------------------------
    // 3. SKILLS (8) — Architectural / Alchemy / Iron Constructs
    // ------------------------------------------------------------------------
    tolling_bell:
      '<path d="M12 4C8.8 4 7 6.5 7 10V15L5 17.5H19L17 15V10C17 6.5 15.2 4 12 4Z" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<line x1="12" y1="2" x2="12" y2="4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
      '<circle cx="12" cy="19.5" r="1.5" fill="currentColor"/>' +
      '<path d="M11.5 8L13 11L11.5 14" stroke="#f5d276" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M3 10.5A9.5 9.5 0 0 0 3 15M21 10.5A9.5 9.5 0 0 1 21 15" stroke="#f5d276" stroke-width="1.4" stroke-linecap="round"/>',

    ember_brazier:
      '<path d="M5 13H19L17 17.5H7L5 13Z" fill="currentColor" fill-opacity="0.25" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<path d="M7.5 17.5L5.5 21M16.5 17.5L18.5 21M12 17.5V21" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>' +
      '<path d="M12 3.5L14.8 8.5L12 11.5L9.2 8.5L12 3.5Z" fill="#ff6a1a" stroke="#ffb84d" stroke-width="1.2" stroke-linejoin="round"/>' +
      '<path d="M7.5 7.5L9.2 11H6.2L7.5 7.5ZM16.5 7.5L17.8 11H14.8L16.5 7.5Z" fill="#ff6a1a"/>',

    voltaic_spire:
      '<path d="M12 3L14.5 19H9.5L12 3Z" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<line x1="7.5" y1="20.5" x2="16.5" y2="20.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' +
      '<path d="M4 6.5L7.5 8.5L5.5 11.5L8.5 13M20 6.5L16.5 8.5L18.5 11.5L15.5 13" stroke="#6be2ff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',

    grapple_chain:
      '<path d="M14 5L19 5V10" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M19 5L12 12" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' +
      '<path d="M13.5 10.5L19 10M13.5 10.5L14 5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>' +
      '<path d="M11 13L4.5 19.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-dasharray="2.4 2.4"/>',

    quench_flask:
      '<path d="M9.5 3.5H14.5M10.5 3.5V7.5L5.5 14.5V19L9 20.5H15L18.5 19V14.5L13.5 7.5V3.5" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<path d="M12 11.5V18M9.2 13.1L14.8 16.4M14.8 13.1L9.2 16.4" stroke="#82e8ff" stroke-width="1.5" stroke-linecap="round"/>',

    pitch_phial:
      '<path d="M9.5 3.5H14.5M10.5 3.5V7L6.5 12V16.5H17.5V12L13.5 7V3.5" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<ellipse cx="12" cy="19.5" rx="7.5" ry="2.2" fill="#8e7bb0" fill-opacity="0.5" stroke="#8e7bb0" stroke-width="1.4"/>',

    phalanx_ward:
      '<polygon points="12,3 15.5,5.2 15.5,9.5 12,11 8.5,9.5 8.5,5.2" fill="currentColor" fill-opacity="0.25" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>' +
      '<polygon points="6,13 9.5,15.2 9.5,19.5 6,21 2.5,19.5 2.5,15.2" fill="currentColor" fill-opacity="0.25" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>' +
      '<polygon points="18,13 21.5,15.2 21.5,19.5 18,21 14.5,19.5 14.5,15.2" fill="currentColor" fill-opacity="0.25" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>' +
      '<circle cx="12" cy="13.5" r="2.2" stroke="#2ec27e" stroke-width="1.4"/>',

    caltrop_scatter:
      '<path d="M7 13L7 8M7 13L3.5 16M7 13L10.5 16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
      '<path d="M17 13L17 8M17 13L13.5 16M17 13L20.5 16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
      '<path d="M12 18.5L12 14M12 18.5L8.5 21M12 18.5L15.5 21" stroke="#74b85c" stroke-width="1.8" stroke-linecap="round"/>',

    // ------------------------------------------------------------------------
    // 4. BUILD STATS: RED FURY (temper), PURPLE CRAFT (acuity), GREEN GUARD (bastion)
    // ------------------------------------------------------------------------
    temper:
      '<path d="M13 2C16.8 5.8 19.2 9.4 19.2 13.6A7.2 7.2 0 0 1 4.8 13.6C4.8 10.2 6.6 7.4 8.6 5.8C8.3 8.1 9.3 9.5 10.6 9.8C10 7.2 11 4.4 13 2Z" fill="#e03c45" fill-opacity="0.34" stroke="#ff5c66" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<path d="M12.4 10.8C14.3 12.6 14.9 14.5 14.2 16.5C13.2 17.8 10.9 17.8 9.9 16.4C9.2 14.6 10.3 12.6 12.4 10.8Z" fill="#ffd27a"/>',

    acuity:
      '<path d="M14.4 2.2L5.2 13.2H11.4L9.2 21.8L18.8 10.6H12.6L14.4 2.2Z" fill="#9b59e8" fill-opacity="0.36" stroke="#c78fff" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<path d="M4.2 7.5A8.5 8.5 0 0 1 9 3.6M19.8 16.5A8.5 8.5 0 0 1 15 20.4" stroke="#e4c7ff" stroke-width="1.4" stroke-linecap="round"/>',

    bastion:
      '<path d="M12 2.4C15.2 4 17.8 4.8 19.8 5.2V11.8C19.8 16.6 16.4 20 12 21.6C7.6 20 4.2 16.6 4.2 11.8V5.2C6.2 4.8 8.8 4 12 2.4Z" fill="#2ec27e" fill-opacity="0.28" stroke="#42e098" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<path d="M12 4.6V19.4M6.4 10.8H17.6" stroke="#a6f5cf" stroke-width="1.6" stroke-linecap="round"/>' +
      '<circle cx="8" cy="7.5" r="0.9" fill="#d9ffee"/><circle cx="16" cy="7.5" r="0.9" fill="#d9ffee"/>',

    // ------------------------------------------------------------------------
    // 5. STATUSES (6)
    // ------------------------------------------------------------------------
    fracture:
      '<path d="M12 2.5L10.5 8.5L14 11.5L11.5 16L13 21.5" stroke="#ffb84d" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M3 10L9.5 11.5M21 9.5L14.5 11.5M5 17.5L11 15.5M19 17.5L13 15.5" stroke="#fff0b3" stroke-width="1.5" stroke-linecap="round"/>',

    cinder:
      '<path d="M12.6 2.4C16 5.6 18 8.9 18 12.8A6 6 0 0 1 6 12.8C6 9.8 7.5 7.4 9.1 6C8.9 7.8 9.7 9 10.8 9.2C10.3 7 11.1 4.5 12.6 2.4Z" fill="#ff6a1a" fill-opacity="0.34" stroke="#ff7e33" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<path d="M12.2 11C13.8 12.6 14.2 14.3 13.6 16C12.8 17 11 17 10.2 15.9C9.7 14.4 10.6 12.6 12.2 11Z" fill="#ffd257"/>',

    quench:
      '<path d="M12 2.5V21.5M3.8 7.2L20.2 16.8M20.2 7.2L3.8 16.8" stroke="#82e8ff" stroke-width="1.8" stroke-linecap="round"/>' +
      '<circle cx="12" cy="12" r="3.4" fill="#82e8ff" fill-opacity="0.32" stroke="#d9f9ff" stroke-width="1.3"/>',

    voltaic:
      '<path d="M14.2 2L5.5 13H11.5L9.8 22L18.5 11H12.5L14.2 2Z" fill="#6be2ff" fill-opacity="0.32" stroke="#6be2ff" stroke-width="1.7" stroke-linejoin="round"/>',

    corrode:
      '<path d="M12 3C14.8 7 16.4 9.8 16.4 12.2A4.4 4.4 0 1 1 7.6 12.2C7.6 9.8 9.2 7 12 3Z" fill="#74b85c" fill-opacity="0.32" stroke="#74b85c" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<path d="M4.5 19.5C7 18.2 9.5 20.5 12 19.2C14.5 18 17 20.4 19.5 19.2" stroke="#a6e38c" stroke-width="1.6" stroke-linecap="round"/>',

    pitch:
      '<path d="M12 3C14.4 6.6 15.8 9 15.8 11.2A3.8 3.8 0 1 1 8.2 11.2C8.2 9 9.6 6.6 12 3Z" fill="#8e7bb0" fill-opacity="0.45" stroke="#8e7bb0" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<ellipse cx="12" cy="19" rx="7.5" ry="2.4" fill="#6f5e8c" fill-opacity="0.45" stroke="#b09bd4" stroke-width="1.5"/>',

    // ------------------------------------------------------------------------
    // 6. OATH PERKS (12)
    // ------------------------------------------------------------------------
    relentless_edge:
      '<path d="M18.5 12A6.5 6.5 0 1 1 15 6.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
      '<path d="M15 3.5V7H18.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M8.5 15.5L16.5 7.5" stroke="#e03c45" stroke-width="2" stroke-linecap="round"/>',

    white_hot_steel:
      '<path d="M12 2.5C13.2 7.5 16.5 10.8 21.5 12C16.5 13.2 13.2 16.5 12 21.5C10.8 16.5 7.5 13.2 2.5 12C7.5 10.8 10.8 7.5 12 2.5Z" fill="#ff6a1a" fill-opacity="0.28" stroke="#f5d276" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<circle cx="12" cy="12" r="2.2" fill="#fff4c2"/>',

    vengeance_surge:
      '<path d="M5 13.5C7.5 10 9.8 8 12 6.8C14.2 8 16.5 10 19 13.5M6.5 18.8C8.6 16 10.4 14.4 12 13.5C13.6 14.4 15.4 16 17.5 18.8" stroke="#e03c45" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M5 5.5H19" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',

    shatter_resonance:
      '<circle cx="12" cy="12" r="4.2" fill="#ffb84d" fill-opacity="0.3" stroke="#ffb84d" stroke-width="1.6"/>' +
      '<path d="M12 2.5V5.5M12 18.5V21.5M2.5 12H5.5M18.5 12H21.5M5.5 5.5L7.8 7.8M16.2 16.2L18.5 18.5M18.5 5.5L16.2 7.8M7.8 16.2L5.5 18.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',

    oathband_harmony:
      '<circle cx="9" cy="12" r="5" stroke="#9b59e8" stroke-width="1.8"/>' +
      '<circle cx="15" cy="12" r="5" stroke="currentColor" stroke-width="1.8"/>' +
      '<line x1="12" y1="3.5" x2="12" y2="20.5" stroke="#f5d276" stroke-width="1.6" stroke-linecap="round"/>',

    static_momentum:
      '<path d="M4 7.5C6.8 9.2 8.2 10.6 9.2 12C8.2 13.4 6.8 14.8 4 16.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' +
      '<path d="M16.5 3.5L10.5 12.5H14.5L13 20.5L20 11H15.5L16.5 3.5Z" fill="#6be2ff" fill-opacity="0.3" stroke="#6be2ff" stroke-width="1.6" stroke-linejoin="round"/>',

    keen_distance:
      '<circle cx="17" cy="12" r="4.5" stroke="#9b59e8" stroke-width="1.6"/>' +
      '<circle cx="17" cy="12" r="1.5" fill="#d5b3ff"/>' +
      '<line x1="3" y1="12" x2="14.5" y2="12" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' +
      '<path d="M11.5 9.5L14.5 12L11.5 14.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',

    swift_temper:
      '<path d="M3.5 7.5C6 9.2 7.5 10.6 8.5 12C7.5 13.4 6 14.8 3.5 16.5M9.5 7.5C12 9.2 13.5 10.6 14.5 12C13.5 13.4 12 14.8 9.5 16.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' +
      '<path d="M15.5 7.5C18 9.2 19.5 10.6 20.5 12C19.5 13.4 18 14.8 15.5 16.5" stroke="#c78fff" stroke-width="2" stroke-linecap="round"/>',

    unbroken_temper:
      '<path d="M12 3C15 4.4 17.4 5.2 19 5.6V12C19 16.2 16 19 12 20.5C8 19 5 16.2 5 12V5.6C6.6 5.2 9 4.4 12 3Z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<path d="M12 8.5V15.5M8.5 12H15.5" stroke="#2ec27e" stroke-width="2" stroke-linecap="round"/>',

    seismic_plunge:
      '<path d="M12 3V15.5M8.5 12L12 15.5L15.5 12" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<ellipse cx="12" cy="18.5" rx="8.5" ry="2.5" stroke="#2ec27e" stroke-width="1.6"/>' +
      '<line x1="6" y1="18.5" x2="18" y2="18.5" stroke="#ffb84d" stroke-width="1.3"/>',

    second_quench:
      '<circle cx="12" cy="12" r="8.2" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.7"/>' +
      '<path d="M10 4.5L13 10.2L10.5 13.5L14 19.5" stroke="#f5d276" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M17.5 4.5V8.5M15.5 6.5H19.5" stroke="#2ec27e" stroke-width="1.7" stroke-linecap="round"/>',

    iron_resolve:
      '<polygon points="12,2.5 20,7 20,17 12,21.5 4,17 4,7" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<polygon points="12,6 16.5,8.6 16.5,15.4 12,18 7.5,15.4 7.5,8.6" stroke="#2ec27e" stroke-width="1.5" stroke-linejoin="round"/>',

    // ------------------------------------------------------------------------
    // 7. META UPGRADES (5)
    // ------------------------------------------------------------------------
    flask_charges:
      '<path d="M8.5 3.5H13.5M9.5 3.5V7.5L5.5 13.5V19.5H16.5V13.5L12.5 7.5V3.5" fill="#2ec27e" fill-opacity="0.22" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<line x1="7.5" y1="15.5" x2="14.5" y2="15.5" stroke="#2ec27e" stroke-width="1.6"/>' +
      '<path d="M19 6.5V11.5M16.5 9H21.5" stroke="#2ec27e" stroke-width="1.8" stroke-linecap="round"/>',

    starting_gold:
      '<polygon points="12,3 18,7.5 12,12 6,7.5" fill="#f5d276" fill-opacity="0.32" stroke="#f5d276" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<path d="M6 12L12 16.5L18 12M6 16.5L12 21L18 16.5" stroke="#f5d276" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',

    relic_quality:
      '<path d="M5 19L16 8M13.5 5.5L18.5 10.5M4 20L6.5 17.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' +
      '<polygon points="19,3 20.5,5.5 18,7 16.5,4.5" fill="#f5d276"/>' +
      '<path d="M6.5 5V9M4.5 7H8.5M18.5 15V19M16.5 17H20.5" stroke="#f5d276" stroke-width="1.5" stroke-linecap="round"/>',

    virtue_start:
      '<polygon points="12,2.5 16.5,8.5 12,14.5 7.5,8.5" fill="#e03c45" fill-opacity="0.35" stroke="#e03c45" stroke-width="1.5" stroke-linejoin="round"/>' +
      '<polygon points="7.5,11 11.5,16 7.5,21 3.5,16" fill="#9b59e8" fill-opacity="0.35" stroke="#9b59e8" stroke-width="1.5" stroke-linejoin="round"/>' +
      '<polygon points="16.5,11 20.5,16 16.5,21 12.5,16" fill="#2ec27e" fill-opacity="0.35" stroke="#2ec27e" stroke-width="1.5" stroke-linejoin="round"/>',

    shatter_mastery:
      '<polygon points="12,5 17.5,12 12,19 6.5,12" fill="#ffb84d" fill-opacity="0.28" stroke="#ffb84d" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<path d="M12 2V5M12 19V22M2.5 12H6M18 12H21.5M5.5 5.5L8 8M16 16L18.5 18.5M18.5 5.5L16 8M8 16L5.5 18.5" stroke="#fff0b3" stroke-width="1.4" stroke-linecap="round"/>',

    // ------------------------------------------------------------------------
    // 8. COSMETIC TABS (5)
    // ------------------------------------------------------------------------
    cos_blade:
      '<path d="M12 2.5L15 7V19.5H9V7L12 2.5Z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<line x1="12" y1="5" x2="12" y2="19" stroke="currentColor" stroke-width="1.3"/>',

    cos_guard:
      '<path d="M3 10.5L7.5 13H16.5L21 10.5L18.5 15.5H5.5L3 10.5Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<line x1="12" y1="7" x2="12" y2="20" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',

    cos_metal:
      '<polygon points="5.5,10 18.5,10 21,17.5 3,17.5" fill="currentColor" fill-opacity="0.26" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<polygon points="8,6.5 16,6.5 18.5,10 5.5,10" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>' +
      '<line x1="9" y1="13.5" x2="15" y2="13.5" stroke="#f5d276" stroke-width="1.3" stroke-linecap="round"/>',

    cos_ribbon:
      '<path d="M6 4V20.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' +
      '<path d="M6 5C10.5 3.5 14 7.5 19.5 6L17 10.5L19.5 14.5C14 15.5 10.5 12 6 13.5Z" fill="#e03c45" fill-opacity="0.35" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',

    cos_trail:
      '<path d="M4.5 18.5C6.5 9.5 12.5 5 20 4.5C14.5 8 11.5 12.5 10 19.5L4.5 18.5Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<circle cx="18.5" cy="14" r="1.2" fill="#f5d276"/>' +
      '<circle cx="15" cy="17.5" r="1" fill="#f5d276"/>',

    // ------------------------------------------------------------------------
    // 9. STATIONS (9)
    // ------------------------------------------------------------------------
    st_forge:
      '<path d="M4 9.5H20L17.5 14H7.5L4 9.5Z" fill="currentColor" fill-opacity="0.25" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<path d="M8.5 14L7 20H17L15.5 14" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<path d="M12 3.5L14 6.5L12 8.5L10 6.5L12 3.5Z" fill="#ff6a1a"/>',

    st_grand_forge:
      '<path d="M4.5 20.5V10.5C4.5 6.2 7.8 3.5 12 3.5C16.2 3.5 19.5 6.2 19.5 10.5V20.5H4.5Z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<path d="M8.5 20.5V14C8.5 11.8 10 10.2 12 10.2C14 10.2 15.5 11.8 15.5 14V20.5" stroke="#ff6a1a" stroke-width="1.6"/>' +
      '<polygon points="12,12 14,16 12,19 10,16" fill="#ff6a1a"/>',

    st_oath_stone:
      '<path d="M7 20.5V6.5L12 3L17 6.5V20.5H7Z" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<circle cx="12" cy="11.5" r="2.6" stroke="#f5d276" stroke-width="1.5"/>' +
      '<line x1="12" y1="6.5" x2="12" y2="17" stroke="#f5d276" stroke-width="1.3" stroke-linecap="round"/>',

    st_reforge_anvil:
      '<path d="M3.5 11H20.5L17.5 15.5H7L3.5 11Z" fill="currentColor" fill-opacity="0.26" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<path d="M8 15.5L6.5 20.5H17.5L16 15.5" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<path d="M9 5.5H15L14 8.5H10L9 5.5Z" fill="#f5d276" stroke="currentColor" stroke-width="1.3"/>',

    st_seal:
      '<polygon points="12,2.5 20.5,7.2 20.5,16.8 12,21.5 3.5,16.8 3.5,7.2" fill="currentColor" fill-opacity="0.2" stroke="#f5d276" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<polygon points="12,6.5 16.5,12 12,17.5 7.5,12" fill="#f5d276" fill-opacity="0.3" stroke="#f5d276" stroke-width="1.4"/>',

    st_cursed_vault:
      '<rect x="3.5" y="7.5" width="17" height="13" rx="1.5" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.7"/>' +
      '<line x1="3.5" y1="12" x2="20.5" y2="12" stroke="currentColor" stroke-width="1.5"/>' +
      '<polygon points="12,9 15,12 12,15 9,12" fill="#9b59e8" stroke="#e03c45" stroke-width="1.3"/>',

    st_lore_tablet:
      '<path d="M6.5 20.5V7.5C6.5 4.8 9 3 12 3C15 3 17.5 4.8 17.5 7.5V20.5H6.5Z" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<path d="M9.5 9H14.5M9.5 12.5H14.5M10.5 16H13.5" stroke="#82e8ff" stroke-width="1.5" stroke-linecap="round"/>',

    st_fountain:
      '<path d="M4 14.5H20L18 20H6L4 14.5Z" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<path d="M12 4.5C12 4.5 15 8.5 15 10.5A3 3 0 0 1 9 10.5C9 8.5 12 4.5 12 4.5Z" fill="#2ec27e" fill-opacity="0.35" stroke="#6be2ff" stroke-width="1.5"/>' +
      '<line x1="6.5" y1="14.5" x2="17.5" y2="14.5" stroke="#6be2ff" stroke-width="1.6"/>',

    st_kill_door:
      '<path d="M5.5 21V9.5C5.5 5.8 8.4 3.5 12 3.5C15.6 3.5 18.5 5.8 18.5 9.5V21H5.5Z" fill="currentColor" fill-opacity="0.2" stroke="#f5d276" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<polygon points="12,8 13.4,11.6 17,13 13.4,14.4 12,18 10.6,14.4 7,13 10.6,11.6" fill="#f5d276"/>',

    // ------------------------------------------------------------------------
    // 10. HUD & ACTIONS (15)
    // ------------------------------------------------------------------------
    act_swap:
      '<path d="M4.5 8.5H19.5M15.5 4.5L19.5 8.5L15.5 12.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M19.5 15.5H4.5M8.5 11.5L4.5 15.5L8.5 19.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',

    act_salvage:
      '<polygon points="12,3 19,10 12,17 5,10" fill="#f5d276" fill-opacity="0.24" stroke="#f5d276" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<path d="M8.5 10H15.5M12 6.5V13.5" stroke="#f5d276" stroke-width="1.7" stroke-linecap="round"/>' +
      '<line x1="6" y1="20" x2="18" y2="20" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',

    act_reroll:
      '<path d="M19 8A7.5 7.5 0 1 0 19.5 13.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' +
      '<path d="M19.5 3.5V8.5H14.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',

    act_bank:
      '<path d="M12 4V15.5M8 11.5L12 15.5L16 11.5" stroke="#6be2ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M4.5 15.5V19.5H19.5V15.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',

    act_lock:
      '<rect x="5.5" y="10.5" width="13" height="10" rx="1.5" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.8"/>' +
      '<path d="M8.5 10.5V7.5A3.5 3.5 0 0 1 15.5 7.5V10.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
      '<polygon points="12,13.5 13.5,15.5 12,17.5 10.5,15.5" fill="currentColor"/>',

    act_check:
      '<path d="M4.5 12.5L9.5 17.5L19.5 6.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',

    act_enter:
      '<path d="M13 4.5H19.5V19.5H13" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M4.5 12H15.5M11.5 8L15.5 12L11.5 16" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',

    act_fight:
      '<path d="M4.5 19.5L17.5 6.5M14.5 5L19 9.5M4 16L8 20" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
      '<path d="M19.5 19.5L6.5 6.5M9.5 5L5 9.5M20 16L16 20" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',

    act_play:
      '<polygon points="7,4.5 19.5,12 7,19.5" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>',

    act_retry:
      '<path d="M5 10A7.5 7.5 0 1 1 6.5 16.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' +
      '<path d="M4.5 4.5V10H10" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',

    act_home:
      '<path d="M3.5 11.5L12 4L20.5 11.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M6 10V20H18V10" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<path d="M10 20V14.5H14V20" stroke="currentColor" stroke-width="1.6"/>',

    act_autohit:
      '<circle cx="12" cy="12" r="7.5" stroke="currentColor" stroke-width="1.6" stroke-dasharray="3 2"/>' +
      '<path d="M12 2.5V5.5M12 18.5V21.5M2.5 12H5.5M18.5 12H21.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' +
      '<path d="M8.5 15.5L15.5 8.5M13.5 8.5H15.5V10.5" stroke="#f5d276" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',

    act_speed:
      '<path d="M3.5 6.5L8.5 12L3.5 17.5M9.5 6.5L14.5 12L9.5 17.5M15.5 6.5L20.5 12L15.5 17.5" stroke="#6be2ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',

    act_foes:
      '<path d="M4.5 19.5L18.5 5.5M15 4.5L19.5 9M4 16L8 20" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
      '<path d="M19.5 19.5L5.5 5.5M9 4.5L4.5 9M20 16L16 20" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',

    act_options:
      '<line x1="4" y1="6.5" x2="20" y2="6.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
      '<circle cx="9" cy="6.5" r="2.2" fill="currentColor"/>' +
      '<line x1="4" y1="12" x2="20" y2="12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
      '<circle cx="15.5" cy="12" r="2.2" fill="currentColor"/>' +
      '<line x1="4" y1="17.5" x2="20" y2="17.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
      '<circle cx="10.5" cy="17.5" r="2.2" fill="currentColor"/>',

    // ------------------------------------------------------------------------
    // 11. STATS & OUTCOME CRESTS (10) — Organic Forged Medieval Silhouettes
    // ------------------------------------------------------------------------
    stat_hp:
      '<path d="M12 2.8C15 4.2 17.5 5 19.2 5.4V11.8C19.2 16.3 16 19.4 12 21C8 19.4 4.8 16.3 4.8 11.8V5.4C6.5 5 9 4.2 12 2.8Z" fill="#2ec27e" fill-opacity="0.24" stroke="#42e098" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<path d="M12 8V15.5M8.2 11.8H15.8" stroke="#a6f5cf" stroke-width="2" stroke-linecap="round"/>',

    stat_dps:
      '<path d="M4.5 19.5L18.5 5.5L20 4L14 6.5L6.5 14L4.5 19.5Z" fill="currentColor" fill-opacity="0.26" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<path d="M5.5 13.5L10.5 18.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',

    stat_crit:
      '<path d="M12 2C13.3 7.6 16.4 10.7 22 12C16.4 13.3 13.3 16.4 12 22C10.7 16.4 7.6 13.3 2 12C7.6 10.7 10.7 7.6 12 2Z" fill="#f5d276" fill-opacity="0.34" stroke="#f5d276" stroke-width="1.6" stroke-linejoin="round"/>',

    stat_cd:
      '<path d="M6.5 3.5H17.5C17 7.5 14.2 10.2 13 11.6V12.4C14.2 13.8 17 16.5 17.5 20.5H6.5C7 16.5 9.8 13.8 11 12.4V11.6C9.8 10.2 7 7.5 6.5 3.5Z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<line x1="5" y1="3.5" x2="19" y2="3.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
      '<line x1="5" y1="20.5" x2="19" y2="20.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',

    stat_shard:
      '<path d="M12.2 2.2C15.5 5.8 17.8 9.8 17.2 14.5C16.6 18.6 14.4 20.8 12 21.2C9.6 20.8 7.4 18.6 6.8 14.5C6.2 9.8 8.5 5.8 12.2 2.2Z" fill="#6be2ff" fill-opacity="0.28" stroke="#6be2ff" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<path d="M12 6.4C13.6 9.2 14.3 12.4 13.6 16.2L12 18L10.4 16.2C9.7 12.4 10.4 9.2 12 6.4Z" fill="#d9f9ff"/>',

    stat_gold:
      '<circle cx="12" cy="12" r="8.2" fill="#f5d276" fill-opacity="0.28" stroke="#f5d276" stroke-width="1.8"/>' +
      '<circle cx="12" cy="12" r="4.6" stroke="#fff0b3" stroke-width="1.3" stroke-dasharray="2.5 1.8"/>' +
      '<circle cx="12" cy="12" r="1.8" fill="#fff0b3"/>',

    stat_curse:
      '<circle cx="12" cy="12" r="8.2" fill="#9b59e8" fill-opacity="0.24" stroke="#e03c45" stroke-width="1.7"/>' +
      '<path d="M12 5L9.5 11L14.5 13L11.5 19" stroke="#ff8fa3" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',

    stat_shattered_blade:
      '<path d="M12 2.5L14.5 6.5L13.5 10.5L10.5 9L10 6.5L12 2.5Z" fill="currentColor" fill-opacity="0.26" stroke="#e03c45" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<path d="M10.5 12.5L13.5 14V16H10.5V12.5Z" fill="currentColor" fill-opacity="0.26" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<path d="M7.5 16H16.5M12 16V21.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
      '<path d="M5 10.5L8 11.5M19 11L16 12" stroke="#ffb84d" stroke-width="1.5" stroke-linecap="round"/>',

    stat_broken_seal:
      '<circle cx="12" cy="12" r="8.2" fill="#f5d276" fill-opacity="0.22" stroke="#f5d276" stroke-width="1.7"/>' +
      '<path d="M12 6.5C13 9.8 14.2 11 17.5 12C14.2 13 13 14.2 12 17.5C11 14.2 9.8 13 6.5 12C9.8 11 11 9.8 12 6.5Z" fill="#fff0b3"/>',

    stat_timer:
      '<circle cx="12" cy="13" r="7.5" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.8"/>' +
      '<path d="M9.5 3H14.5M12 3V5.5M12 13V8.8M12 13L15.2 14.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>'
  };

  var FALLBACK_PATH =
    '<circle cx="12" cy="12" r="7.5" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.8"/>';

  var KEYS = Object.keys(PATHS);

  function svg(id, cls) {
    var inner = (id && PATHS[id]) ? PATHS[id] : FALLBACK_PATH;
    var classAttr = cls ? 'rev-icon ' + cls : 'rev-icon';
    return '<svg class="' + classAttr + '" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">' + inner + '</svg>';
  }

  function micro(id) {
    return svg(id, 'dc-micro-ico');
  }

  function pillWrap(cls, content) {
    return '<span class="' + cls + '">' + content + '</span>';
  }

  function statusBadge(statusType, stacks) {
    if (!statusType) return '';
    var col = STATUS_COLORS[statusType] || '#cfd6e4';
    var countHtml = (stacks && stacks > 1) ? '<span class="dc-st-num">' + stacks + '</span>' : '';
    return '<span class="dc-status-badge dc-st-' + statusType + '" style="--st-col:' + col + '">' +
      svg(statusType, 'dc-st-ico') + countHtml + '</span>';
  }

  // Compact 2-token icon pill for every Stance & Secondary Relic crit condition
  function critPill(item) {
    if (!item) return '';
    var cond = item.critCond || item.id || '';
    var star = micro('stat_crit');
    var arr = '<span class="dc-arr">\u2192</span>';
    switch (cond) {
      case 'combo_finisher_or_unscathed':
      case 'vigilant_edge':
        return pillWrap('dc-crit-pill', '<span class="dc-tok">III</span>' + arr + star);
      case 'target_fractured_or_staggered':
      case 'sunder_cleave':
        return pillWrap('dc-crit-pill', micro('fracture') + arr + star);
      case 'streak_6':
      case 'oathbreaker_flurry':
        return pillWrap('dc-crit-pill', '<span class="dc-tok">6\u00d7</span>' + arr + star);
      case 'tip_sweetspot':
      case 'piercing_vow':
        return pillWrap('dc-crit-pill', micro('keen_distance') + arr + star);
      case 'post_parry_or_perfect_dash':
      case 'crescent_riposte':
        return pillWrap('dc-crit-pill', micro('aegis_shield') + arr + star);
      case 'target_cinder_or_pitch':
      case 'crucible_brand':
        return pillWrap('dc-crit-pill', micro('cinder') + micro('pitch') + arr + star);
      case 'airborne_or_wall_vault':
      case 'gale_torn_arc':
        return pillWrap('dc-crit-pill', '<span class="dc-tok">\u25b2AIR</span>' + arr + star);
      // Secondary relics
      case 'aegis_shield':
        return pillWrap('dc-crit-pill', micro('aegis_shield') + arr + star);
      case 'cinder_crossbow':
        return pillWrap('dc-crit-pill', '<span class="dc-tok">2\u00d7</span>' + arr + star);
      case 'anvil_warhammer':
        return pillWrap('dc-crit-pill', micro('quench') + arr + star);
      case 'twin_knives':
        return pillWrap('dc-crit-pill', '<span class="dc-tok">3\u00d7</span>' + arr + star);
      case 'censer_flail':
        return pillWrap('dc-crit-pill', micro('pitch') + arr + micro('cinder') + star);
      case 'frost_buckler':
        return pillWrap('dc-crit-pill', micro('frost_buckler') + arr + micro('quench'));
      case 'voltaic_pike':
        return pillWrap('dc-crit-pill', micro('voltaic') + arr + star);
      case 'oath_longbow':
        return pillWrap('dc-crit-pill', '<span class="dc-tok">FAR</span>' + arr + star);
      default:
        return '';
    }
  }

  // Compact icon+number micro-chip for all 12 AFFIXES
  function affixChip(affix) {
    if (!affix) return '';
    var id = typeof affix === 'string' ? affix : (affix.id || '');
    var arr = '<span class="dc-arr">\u2192</span>';
    switch (id) {
      case 'vs_fractured':
        return pillWrap('dc-affix-chip', micro('fracture') + '<span>+60%</span>');
      case 'vs_corroded':
        return pillWrap('dc-affix-chip', micro('corrode') + '<span>+80%</span>');
      case 'vs_cinder':
        return pillWrap('dc-affix-chip', micro('cinder') + '<span>+60%</span>');
      case 'vs_quenched':
        return pillWrap('dc-affix-chip', micro('quench') + '<span>+75%</span>');
      case 'vs_voltaic':
        return pillWrap('dc-affix-chip', micro('voltaic') + '<span>+60%</span>');
      case 'vs_pitch':
        return pillWrap('dc-affix-chip', micro('pitch') + '<span>+50%</span>');
      case 'dash_pitch':
        return pillWrap('dc-affix-chip', micro('act_speed') + arr + micro('pitch'));
      case 'parry_voltaic':
        return pillWrap('dc-affix-chip', micro('aegis_shield') + arr + micro('voltaic'));
      case 'shatter_shrapnel':
        return pillWrap('dc-affix-chip', micro('fracture') + arr + micro('shatter_mastery'));
      case 'crit_damage':
        return pillWrap('dc-affix-chip', micro('stat_crit') + '<span>+25%</span>');
      case 'pierce_extra':
        return pillWrap('dc-affix-chip', micro('oath_longbow') + '<span>+1</span>');
      case 'tempered_edge':
        return pillWrap('dc-affix-chip dc-affix-risk', micro('stat_dps') + '<span>+35%</span>' + micro('stat_curse') + '<span>+15%</span>');
      default:
        return pillWrap('dc-affix-chip', micro('stat_crit') + '<span>+</span>');
    }
  }

  // Compact 3-token icon formula for all 12 OATH_PERKS
  function perkFormula(perkId) {
    if (!perkId) return '';
    var id = typeof perkId === 'string' ? perkId : (perkId.id || '');
    var arr = '<span class="dc-arr">\u2192</span>';
    switch (id) {
      case 'relentless_edge':
        return pillWrap('dc-perk-formula', micro('act_foes') + arr + micro('stat_cd') + '<span>-1.2s</span>');
      case 'white_hot_steel':
        return pillWrap('dc-perk-formula', micro('stat_crit') + arr + '<span>2\u00d7</span>' + micro('cinder'));
      case 'vengeance_surge':
        return pillWrap('dc-perk-formula', micro('stat_hp') + arr + '<span>+35% 6s</span>');
      case 'shatter_resonance':
        return pillWrap('dc-perk-formula', micro('fracture') + arr + '<span>+40%</span>');
      case 'oathband_harmony':
        return pillWrap('dc-perk-formula', micro('act_swap') + arr + '<span>+45%</span>' + micro('stat_dps'));
      case 'static_momentum':
        return pillWrap('dc-perk-formula', micro('act_speed') + arr + micro('voltaic'));
      case 'keen_distance':
        return pillWrap('dc-perk-formula', micro('oath_longbow') + arr + '<span>+25%</span>');
      case 'swift_temper':
        return pillWrap('dc-perk-formula', micro('act_speed') + micro('stat_cd') + '<span>-25%</span>');
      case 'unbroken_temper':
        return pillWrap('dc-perk-formula', micro('aegis_shield') + arr + '<span>+4%</span>' + micro('stat_hp'));
      case 'seismic_plunge':
        return pillWrap('dc-perk-formula', micro('seismic_plunge') + '<span>2\u00d7+3</span>' + micro('fracture'));
      case 'second_quench':
        return pillWrap('dc-perk-formula', '<span>0</span>' + micro('stat_hp') + arr + '<span>25% 1\u00d7</span>');
      case 'iron_resolve':
        return pillWrap('dc-perk-formula', '<span>+25%</span>' + micro('stat_hp') + '<span>-10%</span>');
      default:
        return '';
    }
  }

  root.REV.ICONS = {
    svg: svg,
    critPill: critPill,
    affixChip: affixChip,
    perkFormula: perkFormula,
    statusBadge: statusBadge,
    KEYS: KEYS,
    STATUS_COLORS: STATUS_COLORS,
    VIRTUE_COLORS: VIRTUE_COLORS
  };
})();
