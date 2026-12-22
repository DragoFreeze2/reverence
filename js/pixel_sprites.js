/* ==========================================================================
 * REVERENCE — True Pixel-Art Sprite Atlas (window.REV.PixelAtlas)
 * Plain browser JS (no ES import/export).
 * Every sprite is baked onto small integer-sized offscreen canvases using
 * integer fillRect pixel drawing, crisp 1px dark outlines (#090b12),
 * 3-4 tone shading, specular highlights, and Dead Cells pixel dithering.
 * ========================================================================== */

(function () {
  'use strict';

  var root = typeof window !== 'undefined' ? window : globalThis;
  root.REV = root.REV || {};

  var OUTLINE = '#090b12';
  var SWORD_W = 28;
  var SWORD_H = 52;
  var SWORD_PIVOT_X = 14;
  var SWORD_PIVOT_Y = 28;

  // Internal sprite caches
  var _tileCache = {};
  var _swordCache = {};
  var _enemyCache = {};
  var _bossCache = {};
  var _propCache = {};

  // --------------------------------------------------------------------------
  // 0. COLOR UTILITIES (Dead Cells Cool-Shadow / Warm-Highlight Shading)
  // --------------------------------------------------------------------------
  function clamp255(v) {
    return v < 0 ? 0 : (v > 255 ? 255 : Math.round(v));
  }

  function hexToRgb(hex) {
    if (!hex || typeof hex !== 'string' || hex.charAt(0) !== '#') {
      return { r: 90, g: 100, b: 120 };
    }
    var h = hex.slice(1);
    if (h.length === 3) {
      h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    }
    var n = parseInt(h, 16);
    if (isNaN(n)) return { r: 90, g: 100, b: 120 };
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function rgbToHex(r, g, b) {
    var hr = clamp255(r).toString(16);
    var hg = clamp255(g).toString(16);
    var hb = clamp255(b).toString(16);
    return '#' + (hr.length < 2 ? '0' + hr : hr) +
                 (hg.length < 2 ? '0' + hg : hg) +
                 (hb.length < 2 ? '0' + hb : hb);
  }

  function shadeColor(hex, factor) {
    var c = hexToRgb(hex);
    if (factor < 1) {
      // Shift shadows slightly cooler (blue-indigo bias) for Dead Cells depth
      return rgbToHex(c.r * factor * 0.94, c.g * factor * 0.96, c.b * factor * 1.06);
    }
    return rgbToHex(
      c.r + (255 - c.r) * (factor - 1),
      c.g + (255 - c.g) * (factor - 1),
      c.b + (255 - c.b) * (factor - 1)
    );
  }

  function mixColor(hex1, hex2, t) {
    var a = hexToRgb(hex1);
    var b = hexToRgb(hex2);
    return rgbToHex(
      a.r + (b.r - a.r) * t,
      a.g + (b.g - a.g) * t,
      a.b + (b.b - a.b) * t
    );
  }

  // --------------------------------------------------------------------------
  // 1. PIXEL HELPER PRIMITIVES
  // --------------------------------------------------------------------------
  function createCanvas(w, h) {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
      return null;
    }
    var c = document.createElement('canvas');
    if (!c) return null;
    c.width = Math.max(1, w | 0);
    c.height = Math.max(1, h | 0);
    return c;
  }

  function markPx(ctx, x, y, color) {
    var ix = x | 0;
    var iy = y | 0;
    if (ctx._pixW && (ix < 0 || iy < 0 || ix >= ctx._pixW || iy >= ctx._pixH)) return;
    if (color) {
      ctx.fillStyle = color;
      ctx.fillRect(ix, iy, 1, 1);
      if (ctx._pixGrid) ctx._pixGrid[iy * ctx._pixW + ix] = 1;
    }
  }

  function erasePx(ctx, x, y) {
    var ix = x | 0;
    var iy = y | 0;
    if (ctx._pixW && (ix < 0 || iy < 0 || ix >= ctx._pixW || iy >= ctx._pixH)) return;
    if (typeof ctx.clearRect === 'function') {
      ctx.clearRect(ix, iy, 1, 1);
    }
    if (ctx._pixGrid) ctx._pixGrid[iy * ctx._pixW + ix] = 0;
  }

  function drawMatrix(ctx, rows, palette, ox, oy) {
    if (!ctx || !rows || !palette) return;
    var baseX = (ox || 0) | 0;
    var baseY = (oy || 0) | 0;
    for (var r = 0; r < rows.length; r++) {
      var row = rows[r];
      for (var c = 0; c < row.length; c++) {
        var ch = row.charAt(c);
        if (ch === '.' || ch === ' ') continue;
        var col = palette[ch];
        if (col) {
          markPx(ctx, baseX + c, baseY + r, col);
        }
      }
    }
  }

  function addOutline(ctx, w, h, color) {
    if (!ctx) return;
    var iw = (w || ctx._pixW || 0) | 0;
    var ih = (h || ctx._pixH || 0) | 0;
    if (iw <= 0 || ih <= 0) return;
    var outCol = color || OUTLINE;
    var grid = ctx._pixGrid;

    if (grid && grid.length === iw * ih) {
      var toOutline = [];
      for (var y = 0; y < ih; y++) {
        var rowOff = y * iw;
        for (var x = 0; x < iw; x++) {
          if (grid[rowOff + x]) continue;
          var touch =
            (x > 0 && grid[rowOff + x - 1]) ||
            (x + 1 < iw && grid[rowOff + x + 1]) ||
            (y > 0 && grid[rowOff - iw + x]) ||
            (y + 1 < ih && grid[rowOff + iw + x]);
          if (touch) {
            toOutline.push(x, y);
          }
        }
      }
      ctx.fillStyle = outCol;
      for (var i = 0; i < toOutline.length; i += 2) {
        var ox = toOutline[i];
        var oy = toOutline[i + 1];
        ctx.fillRect(ox, oy, 1, 1);
        grid[oy * iw + ox] = 1;
      }
      return;
    }

    // Fallback for external canvases without _pixGrid
    if (typeof ctx.getImageData === 'function') {
      try {
        var img = ctx.getImageData(0, 0, iw, ih);
        if (!img || !img.data) return;
        var d = img.data;
        var pts = [];
        for (var py = 0; py < ih; py++) {
          for (var px = 0; px < iw; px++) {
            var idx = (py * iw + px) * 4 + 3;
            if (d[idx] > 16) continue;
            var adj =
              (px > 0 && d[idx - 4] > 16) ||
              (px + 1 < iw && d[idx + 4] > 16) ||
              (py > 0 && d[idx - iw * 4] > 16) ||
              (py + 1 < ih && d[idx + iw * 4] > 16);
            if (adj) pts.push(px, py);
          }
        }
        ctx.fillStyle = outCol;
        for (var k = 0; k < pts.length; k += 2) {
          ctx.fillRect(pts[k], pts[k + 1], 1, 1);
        }
      } catch (_e) {
        // Safe no-op on mock canvases
      }
    }
  }

  function buildHelpers(ctx, w, h) {
    var helpers = {
      px: function (x, y, col) {
        markPx(ctx, x, y, col);
      },
      erase: function (x, y) {
        erasePx(ctx, x, y);
      },
      rect: function (x, y, rw, rh, col) {
        if (!col) return;
        var x0 = x | 0, y0 = y | 0, ew = rw | 0, eh = rh | 0;
        for (var yy = y0; yy < y0 + eh; yy++) {
          for (var xx = x0; xx < x0 + ew; xx++) {
            markPx(ctx, xx, yy, col);
          }
        }
      },
      ditherRect: function (x, y, rw, rh, c1, c2, step) {
        var x0 = x | 0, y0 = y | 0, ew = rw | 0, eh = rh | 0;
        var mod = step || 2;
        for (var yy = y0; yy < y0 + eh; yy++) {
          for (var xx = x0; xx < x0 + ew; xx++) {
            var useC2 = ((xx + yy) % mod) === 0;
            markPx(ctx, xx, yy, useC2 ? c2 : c1);
          }
        }
      },
      hline: function (x, y, len, col) {
        var x0 = x | 0, y0 = y | 0, l = len | 0;
        for (var i = 0; i < l; i++) markPx(ctx, x0 + i, y0, col);
      },
      vline: function (x, y, len, col) {
        var x0 = x | 0, y0 = y | 0, l = len | 0;
        for (var i = 0; i < l; i++) markPx(ctx, x0, y0 + i, col);
      },
      line: function (x0, y0, x1, y1, col) {
        x0 = Math.round(x0); y0 = Math.round(y0);
        x1 = Math.round(x1); y1 = Math.round(y1);
        var dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
        var dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
        var err = dx + dy;
        while (true) {
          markPx(ctx, x0, y0, col);
          if (x0 === x1 && y0 === y1) break;
          var e2 = 2 * err;
          if (e2 >= dy) { err += dy; x0 += sx; }
          if (e2 <= dx) { err += dx; y0 += sy; }
        }
      },
      ellipse: function (cx, cy, rx, ry, col) {
        var ix0 = Math.floor(cx - rx), ix1 = Math.ceil(cx + rx);
        var iy0 = Math.floor(cy - ry), iy1 = Math.ceil(cy + ry);
        var invRx2 = 1 / Math.max(0.25, rx * rx);
        var invRy2 = 1 / Math.max(0.25, ry * ry);
        for (var yy = iy0; yy <= iy1; yy++) {
          var dy = yy - cy;
          for (var xx = ix0; xx <= ix1; xx++) {
            var dx = xx - cx;
            if (dx * dx * invRx2 + dy * dy * invRy2 <= 1.0) {
              markPx(ctx, xx, yy, col);
            }
          }
        }
      },
      ring: function (cx, cy, rOuter, rInner, col) {
        var ix0 = Math.floor(cx - rOuter), ix1 = Math.ceil(cx + rOuter);
        var iy0 = Math.floor(cy - rOuter), iy1 = Math.ceil(cy + rOuter);
        var ro2 = rOuter * rOuter;
        var ri2 = rInner * rInner;
        for (var yy = iy0; yy <= iy1; yy++) {
          var dy = yy - cy;
          for (var xx = ix0; xx <= ix1; xx++) {
            var dx = xx - cx;
            var d2 = dx * dx + dy * dy;
            if (d2 <= ro2 && d2 >= ri2) {
              markPx(ctx, xx, yy, col);
            }
          }
        }
      },
      matrix: function (rows, pal, ox, oy) {
        drawMatrix(ctx, rows, pal, ox, oy);
      },
      outline: function (col) {
        addOutline(ctx, w, h, col || OUTLINE);
      }
    };
    return helpers;
  }

  function makeSprite(w, h, drawFn) {
    var iw = Math.max(1, w | 0);
    var ih = Math.max(1, h | 0);
    var c = createCanvas(iw, ih);
    if (!c) return null;
    var ctx = c.getContext && c.getContext('2d');
    if (ctx && typeof drawFn === 'function') {
      ctx.imageSmoothingEnabled = false;
      ctx._pixW = iw;
      ctx._pixH = ih;
      ctx._pixGrid = new Uint8Array(iw * ih);
      drawFn(ctx, iw, ih, buildHelpers(ctx, iw, ih));
    }
    return c;
  }

  // --------------------------------------------------------------------------
  // 2. BIOME TILE ATLAS (16x16 tiles + 8x16 chain + 16x24 animated brazier)
  // --------------------------------------------------------------------------
  function resolveBiomePalette(biomeId, palette) {
    if (palette && palette.stone) return palette;
    var data = root.REV && root.REV.DATA && root.REV.DATA.BIOMES;
    if (data && data[biomeId] && data[biomeId].palette) {
      return data[biomeId].palette;
    }
    return {
      skyTop: '#141829',
      skyBot: '#2c2d45',
      stone: '#383b4d',
      stoneHi: '#5a5f7a',
      accent: '#d9414e',
      water: '#2a3752'
    };
  }

  function getBiomeAccentDetail(biomeId, pal) {
    if (biomeId === 'monument_hub' || biomeId === 'shattered_battlements') {
      return { moss: '#3f6e5c', mossHi: '#6ca385', flame: '#ff7b2e', flameCore: '#fff0a8' };
    }
    if (biomeId === 'flooded_foundry') {
      return { moss: '#8f3d26', mossHi: '#ff7a33', flame: '#ff6620', flameCore: '#fff2b0' };
    }
    if (biomeId === 'great_armory' || biomeId === 'clockwork_belfry') {
      return { moss: '#8a7239', mossHi: '#e0b85c', flame: '#ff9638', flameCore: '#fff5bf' };
    }
    if (biomeId === 'iron_edict_sanctum') {
      return { moss: '#6e2636', mossHi: '#e85d4a', flame: '#ff4938', flameCore: '#ffd6a8' };
    }
    if (biomeId === 'astral_bell_heart') {
      return { moss: '#4a5a96', mossHi: '#f5d276', flame: '#78b8ff', flameCore: '#fff9d6' };
    }
    return { moss: '#486e5e', mossHi: pal.accent || '#d94854', flame: '#ff7b2e', flameCore: '#fff0a8' };
  }

  function bakeBrickVariant(variant, stoneDark, stoneMid, stoneHi, stoneTop, mortar, detail) {
    return makeSprite(16, 16, function (ctx, w, h, p) {
      // Base stone fill with subtle dithered deep stone
      p.ditherRect(0, 0, 16, 16, stoneMid, stoneDark, 4);

      // Horizontal mortar courses
      p.hline(0, 0, 16, mortar);
      p.hline(0, 8, 16, mortar);

      // Vertical staggered joints
      if (variant === 0 || variant === 2) {
        p.vline(7, 1, 7, mortar);
        p.vline(15, 1, 7, mortar);
        p.vline(3, 9, 7, mortar);
        p.vline(11, 9, 7, mortar);
      } else {
        p.vline(4, 1, 7, mortar);
        p.vline(12, 1, 7, mortar);
        p.vline(0, 9, 7, mortar);
        p.vline(8, 9, 7, mortar);
      }

      // Crisp 1px top bevel highlight on both brick courses
      p.hline(1, 1, 14, stoneHi);
      p.hline(1, 9, 14, stoneHi);
      // Re-stamp vertical mortar intersections so bevel doesn't cross mortar
      if (variant === 0 || variant === 2) {
        p.px(7, 1, mortar); p.px(15, 1, mortar);
        p.px(3, 9, mortar); p.px(11, 9, mortar);
        p.px(1, 1, stoneTop); p.px(8, 1, stoneTop);
        p.px(4, 9, stoneTop); p.px(12, 9, stoneTop);
      } else {
        p.px(4, 1, mortar); p.px(12, 1, mortar);
        p.px(0, 9, mortar); p.px(8, 9, mortar);
        p.px(5, 1, stoneTop); p.px(13, 1, stoneTop);
        p.px(1, 9, stoneTop); p.px(9, 9, stoneTop);
      }

      // Bottom inner shadow on each course
      p.hline(0, 7, 16, stoneDark);
      p.hline(0, 15, 16, stoneDark);

      if (variant === 0) {
        // Clean gothic masonry with subtle weathered pixels
        p.px(3, 3, stoneHi); p.px(10, 4, stoneDark);
        p.px(6, 12, stoneHi); p.px(14, 13, stoneDark);
      } else if (variant === 1) {
        // Mossy / biome-accented tufts along mortar seams
        p.px(2, 1, detail.mossHi); p.px(3, 1, detail.moss); p.px(3, 2, detail.moss);
        p.px(10, 8, detail.moss); p.px(11, 8, detail.mossHi); p.px(11, 9, detail.moss);
        p.px(12, 9, detail.moss); p.px(1, 14, detail.moss); p.px(2, 14, detail.mossHi);
      } else if (variant === 2) {
        // Diagonal stone fracture crack
        p.px(5, 2, mortar); p.px(6, 3, mortar); p.px(5, 4, mortar);
        p.px(4, 5, mortar); p.px(4, 6, stoneDark);
        p.px(6, 2, stoneTop); p.px(7, 3, stoneHi);
        p.px(12, 11, mortar); p.px(13, 12, mortar); p.px(12, 13, mortar);
        p.px(14, 12, stoneHi);
      } else {
        // Heavy carved gothic relief & iron rivets
        p.rect(6, 3, 5, 3, stoneDark);
        p.hline(6, 3, 5, mortar);
        p.hline(6, 5, 5, stoneHi);
        p.px(2, 11, stoneTop); p.px(10, 11, stoneTop);
        p.px(2, 12, mortar); p.px(10, 12, mortar);
      }
    });
  }

  function getBiomeTiles(biomeId, palette) {
    var pal = resolveBiomePalette(biomeId, palette);
    var key = (biomeId || 'default') + '|' + (pal.stone || '') + '|' + (pal.accent || '');
    if (_tileCache[key]) return _tileCache[key];

    var stoneMid = pal.stone || '#383b4d';
    var stoneHi = pal.stoneHi || shadeColor(stoneMid, 1.35);
    var stoneTop = shadeColor(stoneHi, 1.25);
    var stoneDark = shadeColor(stoneMid, 0.65);
    var mortar = OUTLINE;
    var detail = getBiomeAccentDetail(biomeId, pal);

    // 4 solid gothic stone brick variants (16x16)
    var bricks = [
      bakeBrickVariant(0, stoneDark, stoneMid, stoneHi, stoneTop, mortar, detail),
      bakeBrickVariant(1, stoneDark, stoneMid, stoneHi, stoneTop, mortar, detail),
      bakeBrickVariant(2, stoneDark, stoneMid, stoneHi, stoneTop, mortar, detail),
      bakeBrickVariant(3, stoneDark, stoneMid, stoneHi, stoneTop, mortar, detail)
    ];

    // 2 carved Dead Cells top-surface flagstone cap variants (16x16) with overhanging lip & biome accents
    var floorCaps = [0, 1].map(function (cv) {
      return makeSprite(16, 16, function (ctx, w, h, p) {
        var slabHi = shadeColor(stoneHi, 1.18);
        var slabMid = stoneHi;
        var slabShade = stoneMid;
        var subDark = shadeColor(stoneDark, 0.72);
        // Sub-masonry beneath top flagstone slab
        p.ditherRect(0, 5, 16, 11, stoneDark, subDark, 2);
        p.hline(0, 12, 16, mortar);
        p.vline(cv === 0 ? 6 : 9, 5, 7, mortar);
        p.vline(cv === 0 ? 13 : 3, 13, 3, mortar);
        p.hline(1, 13, 14, stoneMid);
        // Thick overhanging dressed flagstone top lip (rows 0..4)
        p.hline(0, 0, 16, mortar);
        p.hline(0, 1, 16, slabHi);
        p.hline(0, 2, 16, slabMid);
        p.hline(0, 3, 16, slabShade);
        p.hline(0, 4, 16, mortar);
        // Crisp 1px shadow cast underneath slab lip
        p.hline(0, 5, 16, OUTLINE);
        // Vertical slab seam joints
        var j1 = cv === 0 ? 7 : 5;
        var j2 = cv === 0 ? 15 : 12;
        p.vline(j1, 1, 3, mortar);
        p.vline(j2, 1, 3, mortar);
        p.px((j1 + 1) % 16, 1, stoneTop);
        p.px((j2 + 1) % 16, 1, stoneTop);
        // Subtle biome moss / ember-cinder / gilt overhang tufts along flagstone lip
        if (cv === 0) {
          p.px(2, 1, detail.mossHi); p.px(3, 1, detail.moss); p.px(3, 2, detail.moss);
          p.px(11, 2, detail.moss); p.px(12, 3, detail.mossHi); p.px(12, 4, detail.moss);
        } else {
          p.px(6, 1, detail.mossHi); p.px(7, 2, detail.moss); p.px(7, 3, detail.moss);
          p.px(14, 1, detail.moss); p.px(14, 2, detail.mossHi);
          // Weathered crack on lower stone
          p.px(10, 7, mortar); p.px(11, 8, mortar); p.px(10, 9, mortar);
        }
      });
    });

    // 2 deep buried sub-masonry tiles (16x16) so deep ground frames the scene cleanly without brick-grid noise
    var deepStone = [0, 1].map(function (dv) {
      return makeSprite(16, 16, function (ctx, w, h, p) {
        var d0 = '#0b0e16';
        var d1 = shadeColor(stoneDark, 0.42);
        var d2 = shadeColor(stoneDark, 0.56);
        p.ditherRect(0, 0, 16, 16, d0, d1, 3);
        // Faint subtle recessed stonework seams
        p.hline(0, 7, 16, '#07090f');
        p.vline(dv === 0 ? 7 : 11, 0, 7, '#07090f');
        p.vline(dv === 0 ? 3 : 5, 8, 8, '#07090f');
        if (dv === 0) {
          p.px(2, 3, d2); p.px(10, 11, d2);
        } else {
          p.px(13, 4, d2); p.px(6, 12, d2);
        }
      });
    });

    // 1-way weathered gothic timber & arched-iron catwalk tile (16x16)
    var platform = makeSprite(16, 16, function (ctx, w, h, p) {
      var woodDark = '#241a16';
      var woodMid = '#4c372c';
      var woodHi = '#735544';
      var woodSpec = '#8f6c56';
      var ironDark = '#1d222e';
      var ironMid = '#434d61';
      var ironHi = '#7c8ba6';
      var underShadow = 'rgba(5,7,14,0.48)';

      // Weathered uneven plank deck
      p.hline(0, 0, 16, OUTLINE);
      p.hline(0, 1, 16, woodHi);
      p.hline(0, 2, 16, woodMid);
      p.hline(0, 3, 16, woodDark);
      p.hline(0, 4, 16, OUTLINE);
      // Irregular wood grain & plank seam
      p.px(2, 1, woodSpec); p.px(3, 1, woodSpec); p.px(9, 1, woodSpec); p.px(12, 1, woodMid);
      p.px(6, 1, woodDark); p.px(6, 2, woodDark); p.px(6, 3, OUTLINE);
      p.px(11, 2, woodDark); p.px(4, 2, woodHi);

      // Soft underside shadow
      ctx.fillStyle = underShadow;
      ctx.fillRect(0, 5, 16, 2);

      // Forged iron strap band & curved arch rib (no sharp repeating sawtooth teeth)
      p.rect(0, 1, 2, 3, ironMid);
      p.px(0, 1, ironHi);
      p.rect(14, 1, 2, 3, ironDark);
      p.px(15, 2, ironMid);
      // Gentle curved underside iron arch
      p.px(0, 5, ironDark); p.px(0, 6, ironDark); p.px(0, 7, OUTLINE);
      p.px(1, 5, ironMid); p.px(1, 6, ironDark);
      p.px(2, 5, ironHi); p.px(3, 5, ironDark);
      p.px(12, 5, ironDark); p.px(13, 5, ironMid);
      p.px(14, 5, ironDark); p.px(14, 6, ironDark);
      p.px(15, 5, ironDark); p.px(15, 6, ironDark); p.px(15, 7, OUTLINE);
    });

    // Breakable cracked plunge-floor tile (16x16 with glowing fracture pixels)
    var breakable = makeSprite(16, 16, function (ctx, w, h, p) {
      var glow = pal.accent || '#ff732e';
      var glowHi = mixColor(glow, '#ffffff', 0.65);

      p.ditherRect(0, 0, 16, 16, stoneMid, stoneDark, 2);
      p.hline(0, 0, 16, OUTLINE);
      p.hline(0, 15, 16, OUTLINE);
      p.vline(0, 0, 16, OUTLINE);
      p.vline(15, 0, 16, OUTLINE);
      p.hline(1, 1, 14, stoneHi);

      // Jagged glowing fracture web radiating across tile
      var crackPts = [
        [3, 1], [4, 2], [5, 3], [6, 4], [7, 6], [8, 7], [8, 8],
        [9, 9], [10, 11], [11, 12], [12, 14],
        [12, 2], [11, 3], [10, 5], [9, 6],
        [6, 9], [5, 10], [4, 12], [3, 13]
      ];
      for (var i = 0; i < crackPts.length; i++) {
        var cx = crackPts[i][0], cy = crackPts[i][1];
        p.px(cx - 1, cy, OUTLINE);
        p.px(cx + 1, cy, OUTLINE);
        p.px(cx, cy, glow);
      }
      // Bright fracture intersections
      p.px(8, 7, glowHi); p.px(8, 8, glowHi);
      p.px(5, 3, glowHi); p.px(10, 11, glowHi);
      p.px(9, 6, glowHi); p.px(5, 10, glowHi);
    });

    // Breakable secret wall tile (16x16 cracked masonry with subtle gold fracture veins for T_BREAKABLE_WALL = 6)
    var breakableWall = makeSprite(16, 16, function (ctx, w, h, p) {
      var goldVein = '#d9a441';
      var goldSpec = '#fff0a6';
      p.ditherRect(0, 0, 16, 16, stoneMid, stoneDark, 4);
      // Matching brick mortar courses so it blends subtly into stone walls
      p.hline(0, 0, 16, mortar);
      p.hline(0, 8, 16, mortar);
      p.vline(7, 1, 7, mortar);
      p.vline(15, 1, 7, mortar);
      p.vline(3, 9, 7, mortar);
      p.vline(11, 9, 7, mortar);
      p.hline(1, 1, 6, stoneHi); p.hline(8, 1, 7, stoneHi);
      p.hline(4, 9, 7, stoneHi); p.hline(12, 9, 4, stoneHi);
      p.hline(0, 7, 16, stoneDark);
      p.hline(0, 15, 16, stoneDark);

      // Jagged vertical-diagonal masonry fissures with subtle gold fracture veins
      var veinPts = [
        [5, 2], [6, 3], [6, 4], [7, 5], [8, 6], [9, 7],
        [9, 8], [8, 9], [8, 10], [7, 11], [6, 12], [6, 13],
        [10, 4], [11, 5], [10, 11], [11, 12]
      ];
      for (var vi = 0; vi < veinPts.length; vi++) {
        var vx = veinPts[vi][0], vy = veinPts[vi][1];
        p.px(vx - 1, vy, OUTLINE);
        p.px(vx, vy, (vi % 3 === 0) ? goldVein : mortar);
      }
      // Subtle glittering gold micro-vein nodes
      p.px(6, 3, goldSpec);
      p.px(8, 6, goldVein);
      p.px(8, 10, goldSpec);
      p.px(6, 12, goldVein);
      p.px(11, 5, goldVein);
    });

    // 3-frame animated water surface tile (16x16) with rich specular shimmer
    var waterBase = pal.water || '#244d5c';
    var waterDeep = shadeColor(waterBase, 0.55);
    var waterMid = shadeColor(waterBase, 1.15);
    var waterFoam = mixColor(waterBase, '#d8f4ff', 0.72);
    var waterSpec = '#ffffff';
    var water = [];
    for (var wf = 0; wf < 3; wf++) {
      (function (frameIdx) {
        water.push(makeSprite(16, 16, function (ctx, w, h, p) {
          var shift = frameIdx * 5;
          // Deep body with horizontal dithering
          p.rect(0, 4, 16, 12, waterBase);
          p.ditherRect(0, 10, 16, 6, waterBase, waterDeep, 2);
          p.ditherRect(0, 5, 16, 4, waterMid, waterBase, 3);

          // Animated pixel wave crest
          for (var x = 0; x < 16; x++) {
            var phase = (x + shift) % 16;
            var wy = (phase < 4 || (phase >= 8 && phase < 12)) ? 2 : 3;
            p.px(x, wy - 1, OUTLINE);
            p.px(x, wy, waterFoam);
            p.px(x, wy + 1, waterMid);
            if (phase === 1 || phase === 9) {
              p.px(x, wy, waterSpec);
            } else if (phase === 2 || phase === 10) {
              p.px(x, wy, '#e8fbff');
            }
          }
          // Drifting underwater specular caustic pixels
          p.hline((2 + shift) % 13, 6, 3, waterFoam);
          p.px((3 + shift) % 14, 6, waterSpec);
          p.hline((9 + shift) % 13, 10, 2, waterFoam);
          p.hline((5 + shift * 2) % 13, 13, 3, waterMid);
        }));
      })(wf);
    }

    // Iron floor spikes tile (16x16)
    var spikes = makeSprite(16, 16, function (ctx, w, h, p) {
      var ironDark = '#2d3442';
      var ironMid = '#6b788f';
      var ironHi = '#c7d4e8';
      var tipGlint = '#ffffff';

      // Bolted iron base plate
      p.rect(0, 13, 16, 3, ironDark);
      p.hline(0, 12, 16, OUTLINE);
      p.hline(1, 13, 14, ironMid);
      p.px(2, 14, ironHi); p.px(8, 14, ironHi); p.px(13, 14, ironHi);

      // 3 razor-sharp iron spikes (left, center tall, right)
      var spikeSpecs = [
        { cx: 3, top: 4, baseW: 2 },
        { cx: 8, top: 2, baseW: 2 },
        { cx: 13, top: 5, baseW: 2 }
      ];
      for (var s = 0; s < spikeSpecs.length; s++) {
        var sp = spikeSpecs[s];
        for (var y = sp.top; y <= 12; y++) {
          var t = (y - sp.top) / Math.max(1, 12 - sp.top);
          var half = Math.floor(t * sp.baseW);
          for (var dx = -half; dx <= half; dx++) {
            var col = dx < 0 ? ironHi : (dx === 0 ? ironMid : ironDark);
            p.px(sp.cx + dx, y, col);
          }
        }
        p.px(sp.cx, sp.top, tipGlint);
        p.px(sp.cx, sp.top + 1, ironHi);
      }
      p.outline(OUTLINE);
    });

    // Hanging iron chain tile (8x16)
    var chain = makeSprite(8, 16, function (ctx, w, h, p) {
      var cDark = '#232833';
      var cMid = '#586478';
      var cHi = '#a8b6cc';

      // Top oval link (y 0..7)
      p.vline(2, 1, 6, cMid);
      p.vline(5, 1, 6, cDark);
      p.hline(3, 0, 2, cMid);
      p.hline(3, 7, 2, cDark);
      p.px(2, 2, cHi); p.px(2, 3, cHi);

      // Middle edge-on link (y 5..12)
      p.vline(3, 5, 7, cHi);
      p.vline(4, 5, 7, cDark);

      // Bottom oval link (y 10..15)
      p.vline(2, 10, 6, cMid);
      p.vline(5, 10, 6, cDark);
      p.hline(3, 10, 2, cMid);
      p.px(2, 12, cHi); p.px(2, 13, cHi);

      p.outline(OUTLINE);
    });

    // Gothic fluted stone pillar tile (16x16)
    var pillar = makeSprite(16, 16, function (ctx, w, h, p) {
      p.vline(1, 0, 16, OUTLINE);
      p.vline(14, 0, 16, OUTLINE);
      // Fluted vertical columns
      p.vline(2, 0, 16, stoneHi);
      p.vline(3, 0, 16, stoneTop);
      p.vline(4, 0, 16, stoneMid);
      p.vline(5, 0, 16, stoneDark);
      p.vline(6, 0, 16, stoneHi);
      p.vline(7, 0, 16, stoneMid);
      p.vline(8, 0, 16, stoneMid);
      p.vline(9, 0, 16, stoneDark);
      p.vline(10, 0, 16, stoneHi);
      p.vline(11, 0, 16, stoneMid);
      p.vline(12, 0, 16, stoneDark);
      p.vline(13, 0, 16, stoneDark);
      // Subtle horizontal masonry band
      p.hline(2, 7, 12, stoneDark);
      p.hline(2, 8, 12, stoneHi);
    });

    // 3-frame flickering wall-sconce brazier (16x24)
    var brazier = [];
    var fOuter = pal.accent || detail.flame;
    var fMid = detail.flame;
    var fCore = detail.flameCore;
    for (var bf = 0; bf < 3; bf++) {
      (function (fi) {
        brazier.push(makeSprite(16, 24, function (ctx, w, h, p) {
          var iDark = '#262b36';
          var iMid = '#545f73';
          var iHi = '#9aa8bf';

          // Wall bracket & wrought-iron stem
          p.rect(7, 15, 2, 8, iDark);
          p.vline(7, 15, 7, iMid);
          p.hline(5, 22, 6, iDark);
          p.hline(6, 21, 4, iMid);
          p.line(4, 15, 7, 19, iDark);
          p.line(11, 15, 8, 19, iDark);

          // Ribbed iron fire-bowl (y 11..15)
          p.hline(3, 11, 10, iHi);
          p.hline(3, 12, 10, iMid);
          p.hline(4, 13, 8, iDark);
          p.hline(5, 14, 6, iDark);
          p.px(5, 12, iDark); p.px(8, 12, iDark); p.px(11, 12, iDark);

          // Glowing coal bed
          p.hline(4, 10, 8, fOuter);
          p.hline(5, 10, 6, fMid);

          // Flickering 3-frame pixel flame
          var sway = fi === 0 ? 0 : (fi === 1 ? -1 : 1);
          var tipH = fi === 1 ? 2 : (fi === 2 ? 3 : 4);
          p.ellipse(8 + sway * 0.4, 8, 3.2, 3.2, fOuter);
          p.ellipse(8 + sway * 0.3, 8.5, 2.2, 2.4, fMid);
          p.ellipse(8, 9.2, 1.3, 1.5, fCore);

          // Flame tongue tip
          p.px(8 + sway, tipH + 2, fMid);
          p.px(8 + sway, tipH + 1, fOuter);
          p.px(7 + sway, tipH + 3, fMid);

          // Rising 1px ember sparks
          p.px(5 + fi * 2, 3 - (fi % 2), fCore);
          p.px(11 - fi * 2, 4 + (fi % 2), fMid);

          p.outline(OUTLINE);
        }));
      })(bf);
    }

    var atlas = {
      bricks: bricks,
      floorCaps: floorCaps,
      deepStone: deepStone,
      platform: platform,
      breakable: breakable,
      breakableWall: breakableWall,
      water: water,
      spikes: spikes,
      chain: chain,
      pillar: pillar,
      brazier: brazier
    };
    _tileCache[key] = atlas;
    return atlas;
  }

  // --------------------------------------------------------------------------
  // 3. MODULAR SWORD PIXEL SPRITES (28x52, tip-up, pivot (14, 28))
  // --------------------------------------------------------------------------
  function resolveMetal(metalPalette) {
    var metals = root.REV && root.REV.DATA && root.REV.DATA.COSMETICS && root.REV.DATA.COSMETICS.metals;
    if (typeof metalPalette === 'string' && metals) {
      for (var i = 0; i < metals.length; i++) {
        if (metals[i].id === metalPalette) {
          return {
            id: metals[i].id,
            style: metals[i].style,
            base: metals[i].colors.base,
            light: metals[i].colors.light,
            dark: metals[i].colors.dark,
            vein: metals[i].colors.vein
          };
        }
      }
    }
    if (metalPalette && metalPalette.colors) {
      return {
        id: metalPalette.id || metalPalette.style || 'custom',
        style: metalPalette.style || metalPalette.id || 'steel',
        base: metalPalette.colors.base || '#b8c4d4',
        light: metalPalette.colors.light || '#edf4ff',
        dark: metalPalette.colors.dark || '#5b6778',
        vein: metalPalette.colors.vein || null
      };
    }
    if (metalPalette && metalPalette.base) {
      return {
        id: metalPalette.id || metalPalette.style || (metalPalette.base + (metalPalette.vein || '')),
        style: metalPalette.style || 'steel',
        base: metalPalette.base,
        light: metalPalette.light || '#edf4ff',
        dark: metalPalette.dark || '#5b6778',
        vein: metalPalette.vein || null
      };
    }
    return { id: 'forged_steel', style: 'steel', base: '#b8c4d4', light: '#edf4ff', dark: '#5b6778', vein: null };
  }

  function resolveGuardColors(guardId) {
    var guards = root.REV && root.REV.DATA && root.REV.DATA.COSMETICS && root.REV.DATA.COSMETICS.guards;
    if (guards) {
      for (var i = 0; i < guards.length; i++) {
        if (guards[i].id === guardId) return guards[i].colors;
      }
    }
    return { primary: '#9ca8b8', accent: '#d8b46a' };
  }

  function pickBladePixelColor(x, y, leftX, rightX, midX, metal) {
    var isLeftEdge = (x === leftX);
    var isRightEdge = (x === rightX);
    var isCenter = (x === midX);
    var style = metal.style || 'steel';

    // Special metal pixel textures
    if (style === 'damascus') {
      var wave = ((x * 2 + y) % 5 === 0) || ((x * 2 - y + 60) % 7 === 0);
      if (isLeftEdge) return metal.light;
      if (isRightEdge) return metal.dark;
      if (wave && metal.vein) return metal.vein;
      return x < midX ? metal.light : metal.base;
    }
    if (style === 'kintsugi') {
      // Gilded lacquer fracture lines across dark forged iron
      var goldCrack =
        (y === 10 && x >= midX - 1 && x <= midX + 1) ||
        (y === 11 && x === midX + 1) ||
        (y === 18 && x === midX - 1) ||
        (y === 19 && x >= midX - 1 && x <= midX) ||
        (y === 20 && x === midX + 1) ||
        (y === 26 && x === midX) ||
        (y === 27 && x === midX - 1);
      if (goldCrack) return metal.vein || '#f5c556';
      if (isLeftEdge) return metal.light;
      if (isRightEdge) return metal.dark;
      return isCenter ? metal.dark : metal.base;
    }
    if (style === 'obsidian') {
      // Volcanic obsidian with purple-edge glint and glowing ember vein
      if (isLeftEdge) return ((y % 4) === 0) ? '#b59cff' : metal.light;
      if (isRightEdge) return ((y % 5) === 0) ? (metal.vein || '#ff6e30') : metal.dark;
      if (isCenter && (y % 6 === 2 || y % 6 === 3)) return metal.vein || '#ff6e30';
      return metal.base;
    }
    if (style === 'ruin') {
      var rust = ((x * 7 + y * 13) % 11 === 0) && metal.vein;
      if (rust) return metal.vein;
      if (isLeftEdge) return metal.light;
      if (isRightEdge) return metal.dark;
      return isCenter ? metal.dark : metal.base;
    }
    if (style === 'silver') {
      if (isLeftEdge || (y % 8 === 2 && x <= midX)) return '#ffffff';
      if (isRightEdge) return metal.dark;
      return x <= midX ? metal.light : metal.base;
    }

    // Default forged steel: crisp specular left bevel, fuller groove, shaded right bevel
    if (isLeftEdge) return metal.light;
    if (isRightEdge) return metal.dark;
    if (isCenter && y >= 9 && y <= 31) return metal.dark;
    return x < midX ? mixColor(metal.base, metal.light, 0.35) : metal.base;
  }

  function getSwordSprite(bladeId, guardId, metalPalette) {
    var bId = bladeId || 'longsword';
    var gId = guardId || 'cruciform';
    var metal = resolveMetal(metalPalette);
    var key = bId + '|' + gId + '|' + metal.id + '|' + metal.base + '|' + (metal.vein || '');
    if (_swordCache[key]) return _swordCache[key];

    var gCol = resolveGuardColors(gId);
    var gPri = gCol.primary || '#9ca8b8';
    var gAcc = gCol.accent || '#d8b46a';
    var gDark = shadeColor(gPri, 0.55);
    var gHi = shadeColor(gPri, 1.35);

    var spr = makeSprite(SWORD_W, SWORD_H, function (ctx, w, h, p) {
      var cx = SWORD_PIVOT_X; // 14

      // --- 1. BLADE SILHOUETTE (y = 2 .. 34) ---
      for (var y = 2; y <= 34; y++) {
        var leftX = cx - 2;
        var rightX = cx + 2;
        var midX = cx;

        if (bId === 'longsword') {
          if (y === 2) { leftX = cx; rightX = cx; }
          else if (y <= 5) { leftX = cx - 1; rightX = cx + 1; }
          else if (y <= 29) { leftX = cx - 2; rightX = cx + 2; }
          else { leftX = cx - 2; rightX = cx + 2; }
        } else if (bId === 'scimitar') {
          // Graceful curved crescent blade sweeping slightly right near tip
          var curve = Math.round(Math.sin(((34 - y) / 32) * Math.PI * 0.78) * 3.5);
          var belly = (y >= 8 && y <= 20) ? 1 : 0;
          if (y === 2) { leftX = cx + curve; rightX = cx + curve; }
          else if (y <= 5) { leftX = cx + curve - 1; rightX = cx + curve + 1; }
          else {
            leftX = cx + curve - 2 - belly;
            rightX = cx + curve + 1;
          }
          midX = Math.floor((leftX + rightX) * 0.5);
        } else if (bId === 'flamberge') {
          // Sinusoidal flame-waved edges
          var wave = Math.round(Math.sin(y * 0.75) * 1.4);
          if (y === 2) { leftX = cx; rightX = cx; }
          else if (y <= 4) { leftX = cx - 1; rightX = cx + 1; }
          else {
            leftX = cx - 2 + wave;
            rightX = cx + 2 + wave;
          }
          midX = cx + wave;
        } else if (bId === 'claymore') {
          // Broad heavy greatsword blade with recessed ricasso near guard
          if (y === 2) { leftX = cx - 1; rightX = cx + 1; }
          else if (y <= 5) { leftX = cx - 2; rightX = cx + 2; }
          else if (y <= 30) { leftX = cx - 3; rightX = cx + 3; }
          else { leftX = cx - 2; rightX = cx + 2; }
        } else if (bId === 'rapier') {
          // Slender needle-tapered thrusting blade
          if (y <= 10) { leftX = cx; rightX = cx; }
          else if (y <= 26) { leftX = cx - 1; rightX = cx + 1; }
          else { leftX = cx - 1; rightX = cx + 1; }
        } else if (bId === 'katana') {
          // Subtle rearward curve, single razor edge with pale hamon line
          var kCurve = Math.round(((34 - y) * (34 - y)) / 420);
          if (y === 2) { leftX = cx + kCurve; rightX = cx + kCurve; }
          else if (y <= 5) { leftX = cx + kCurve - 1; rightX = cx + kCurve + 1; }
          else { leftX = cx + kCurve - 2; rightX = cx + kCurve + 1; }
          midX = leftX + 1;
        }

        for (var x = leftX; x <= rightX; x++) {
          var col = pickBladePixelColor(x, y, leftX, rightX, midX, metal);
          // Katana hamon temper-line highlight
          if (bId === 'katana' && x === leftX + 1 && y >= 6 && y <= 32 && ((y % 3) === 0)) {
            col = metal.light;
          }
          p.px(x, y, col);
        }
      }

      // Tip specular glint
      if (bId === 'scimitar') p.px(cx + 2, 3, '#ffffff');
      else if (bId === 'katana') p.px(cx + 2, 3, '#ffffff');
      else p.px(cx, 3, '#ffffff');

      // --- 2. WRAPPED GRIP (y = 37 .. 44) & POMMEL (y = 45 .. 48) ---
      var gripDark = '#2b2024';
      var gripMid = '#5c343c';
      var gripHi = '#8c4b56';
      for (var gy = 37; gy <= 44; gy++) {
        p.px(cx - 1, gy, (gy % 2 === 0) ? gripHi : gripMid);
        p.px(cx, gy, (gy % 2 === 0) ? gripMid : gripDark);
        p.px(cx + 1, gy, gripDark);
      }

      // Pommel + jewel
      p.rect(cx - 2, 45, 5, 3, gPri);
      p.hline(cx - 1, 45, 3, gHi);
      p.hline(cx - 1, 48, 3, gDark);
      p.px(cx, 46, gAcc);

      // --- 3. CROSSGUARD (centered around y = 34 .. 36) ---
      if (gId === 'cruciform') {
        p.rect(cx - 7, 34, 15, 3, gPri);
        p.hline(cx - 7, 34, 15, gHi);
        p.hline(cx - 7, 36, 15, gDark);
        // Flared quillon finials
        p.rect(cx - 8, 33, 2, 5, gAcc);
        p.rect(cx + 7, 33, 2, 5, gAcc);
        p.px(cx, 35, gAcc);
      } else if (gId === 'winged') {
        // Swept upward arch-filigree guard
        p.rect(cx - 5, 34, 11, 3, gPri);
        p.line(cx - 5, 34, cx - 9, 30, gAcc);
        p.line(cx - 5, 35, cx - 8, 32, gPri);
        p.line(cx + 5, 34, cx + 9, 30, gAcc);
        p.line(cx + 5, 35, cx + 8, 32, gPri);
        p.px(cx, 34, '#ffffff');
        p.px(cx, 35, gAcc);
      } else if (gId === 'ringed') {
        // Basket-guard rings protecting the hilt
        p.rect(cx - 6, 34, 13, 3, gPri);
        p.hline(cx - 6, 34, 13, gHi);
        p.ring(cx - 4, 39, 3.2, 1.8, gAcc);
        p.ring(cx + 4, 39, 3.2, 1.8, gPri);
        p.px(cx, 35, gAcc);
      } else if (gId === 'obsidian') {
        // Jagged volcanic obsidian guard with ember fissures
        p.rect(cx - 6, 34, 13, 3, gPri);
        p.line(cx - 6, 34, cx - 9, 31, gPri);
        p.line(cx + 6, 34, cx + 9, 31, gPri);
        p.line(cx - 5, 36, cx - 8, 39, gDark);
        p.line(cx + 5, 36, cx + 8, 39, gDark);
        p.px(cx - 4, 35, gAcc); p.px(cx, 35, gAcc); p.px(cx + 4, 35, gAcc);
        p.px(cx - 8, 32, gAcc); p.px(cx + 8, 32, gAcc);
      } else if (gId === 'crowned') {
        // Regal brass crown collar guard
        p.rect(cx - 6, 34, 13, 3, gPri);
        p.hline(cx - 6, 34, 13, gAcc);
        // Upward crown prongs
        p.vline(cx - 6, 31, 3, gAcc);
        p.vline(cx - 3, 32, 2, gHi);
        p.vline(cx + 3, 32, 2, gHi);
        p.vline(cx + 6, 31, 3, gAcc);
        p.px(cx, 35, '#ffffff');
        // Crowned pommel prongs
        p.px(cx - 2, 48, gAcc); p.px(cx + 2, 48, gAcc);
      } else {
        // iron_bar: Stark minimalist forged-iron bar
        p.rect(cx - 6, 34, 13, 3, gPri);
        p.hline(cx - 6, 34, 13, gHi);
        p.hline(cx - 6, 36, 13, gDark);
        p.px(cx - 5, 35, gAcc); p.px(cx + 5, 35, gAcc);
      }

      // Crisp 1px dark pixel outline around entire modular sword
      p.outline(OUTLINE);
    });

    _swordCache[key] = spr;
    return spr;
  }

  // --------------------------------------------------------------------------
  // 4. ALL 8 NON-LIVING ENEMY PIXEL SPRITES (2 animation frames each)
  // --------------------------------------------------------------------------
  function getEnemySprite(enemyId, frame) {
    var f = ((frame | 0) % 2 + 2) % 2;
    var id = enemyId || 'errant_halberd';
    var key = id + '_' + f;
    if (_enemyCache[key]) return _enemyCache[key];

    var spr = null;

    if (id === 'errant_halberd') {
      // 28x44 floating gothic polearm + crimson pennant
      spr = makeSprite(28, 44, function (ctx, w, h, p) {
        var shaftD = '#2f292e', shaftM = '#594f57', shaftH = '#8c808a';
        var steelD = '#4e5b70', steelM = '#98a8bf', steelH = '#e8f1ff';
        var crimD = '#7a1929', crimM = '#c92a3e', crimH = '#f25c6e';
        var bob = f === 1 ? -1 : 0;

        // Polearm shaft
        p.vline(13, 8 + bob, 33, shaftH);
        p.vline(14, 8 + bob, 33, shaftM);
        p.vline(15, 8 + bob, 33, shaftD);

        // Spear finial at top
        p.vline(14, 2 + bob, 7, steelM);
        p.px(14, 2 + bob, '#ffffff');
        p.px(13, 5 + bob, steelH); p.px(15, 5 + bob, steelD);
        p.px(13, 6 + bob, steelH); p.px(15, 6 + bob, steelD);
        p.px(13, 7 + bob, steelM); p.px(15, 7 + bob, steelD);

        // Crescent axe blade (right side)
        p.rect(16, 10 + bob, 6, 11, steelM);
        p.vline(22, 11 + bob, 9, steelH);
        p.vline(23, 12 + bob, 7, '#ffffff');
        p.vline(16, 10 + bob, 11, steelD);
        p.px(21, 9 + bob, steelH); p.px(21, 21 + bob, steelH);

        // Armor-piercing back fluke (left side)
        p.line(12, 13 + bob, 6, 11 + bob, steelH);
        p.line(12, 14 + bob, 7, 13 + bob, steelM);
        p.line(12, 15 + bob, 8, 15 + bob, steelD);

        // Tattered crimson pennant swaying with frame
        var sway = f === 1 ? 2 : 0;
        p.line(12, 19 + bob, 5, 22 + bob + sway, crimH);
        p.line(12, 20 + bob, 4, 24 + bob + sway, crimM);
        p.line(12, 21 + bob, 6, 26 + bob + sway, crimD);
        p.px(3, 25 + bob + sway, crimM);

        // Iron butt-cap
        p.rect(13, 39 + bob, 3, 3, steelM);
        p.px(13, 39 + bob, steelH);

        p.outline(OUTLINE);
      });
    } else if (id === 'twin_sabers') {
      // 32x34 crossed crimson-and-steel sabers with ember core spark
      spr = makeSprite(32, 34, function (ctx, w, h, p) {
        var steelD = '#505b70', steelM = '#a4b4cc', steelH = '#f0f6ff';
        var crimM = '#d93d4d', crimH = '#ff7a82', gold = '#e3b354';
        var shift = f === 1 ? 1 : 0;

        // Saber 1 (top-left to bottom-right)
        p.line(5 + shift, 5, 25 - shift, 25, steelM);
        p.line(6 + shift, 4, 26 - shift, 24, steelH);
        p.line(4 + shift, 6, 24 - shift, 26, steelD);
        // Guard & hilt 1
        p.line(21 - shift, 27, 27 - shift, 21, gold);
        p.line(25 - shift, 25, 28 - shift, 28, crimM);

        // Saber 2 (top-right to bottom-left)
        p.line(26 - shift, 5, 6 + shift, 25, steelM);
        p.line(25 - shift, 4, 5 + shift, 24, steelH);
        p.line(27 - shift, 6, 7 + shift, 26, steelD);
        // Guard & hilt 2
        p.line(4 + shift, 21, 10 + shift, 27, gold);
        p.line(6 + shift, 25, 3 + shift, 28, crimM);

        // Glowing crimson core at crossing
        p.ellipse(16, 15, 2.5 + shift * 0.5, 2.5 + shift * 0.5, crimM);
        p.px(16, 15, '#ffffff');
        p.px(15, 14, crimH); p.px(17, 16, crimH);

        p.outline(OUTLINE);
      });
    } else if (id === 'thrusting_lance') {
      // 40x20 horizontal gilded jousting lance pointing right
      spr = makeSprite(40, 20, function (ctx, w, h, p) {
        var brassD = '#755622', brassM = '#d4a246', brassH = '#ffea9c';
        var steelM = '#a4b4cc', steelH = '#f2f7ff';
        var crimM = '#c93242', crimH = '#ff6978';
        var bob = f === 1 ? 1 : 0;

        // Tapered horizontal lance shaft (x = 9..36)
        p.hline(12, 8 + bob, 16, brassH);
        p.hline(12, 9 + bob, 22, brassM);
        p.hline(12, 10 + bob, 20, brassD);
        p.hline(12, 11 + bob, 14, brassD);

        // Razor steel spearhead tip (x = 28..38)
        p.hline(28, 8 + bob, 7, steelH);
        p.hline(28, 9 + bob, 10, '#ffffff');
        p.hline(28, 10 + bob, 8, steelM);

        // Vamplate conical hand-guard (x = 8..13)
        p.vline(10, 5 + bob, 10, brassH);
        p.vline(11, 6 + bob, 8, brassM);
        p.vline(12, 7 + bob, 6, brassD);
        p.vline(9, 6 + bob, 8, brassD);

        // Rear grip & fluttering pennon ribbons
        p.hline(4, 9 + bob, 5, brassD);
        p.line(9, 6 + bob, 2, 3 + (f === 1 ? 2 : 0), crimH);
        p.line(9, 7 + bob, 3, 5 + (f === 1 ? 2 : 0), crimM);
        p.line(9, 13 + bob, 2, 15 - (f === 1 ? 2 : 0), crimM);

        p.outline(OUTLINE);
      });
    } else if (id === 'shield_warden') {
      // 32x36 interlocking twin tower shields + glowing furnace core
      spr = makeSprite(32, 36, function (ctx, w, h, p) {
        var ironD = '#353e4f', ironM = '#6a7991', ironH = '#b8c8e0';
        var trim = '#d6aa52';
        var core = f === 1 ? '#ff8833' : '#d94826';
        var coreHi = f === 1 ? '#fff4b8' : '#ffaa44';

        // Left tower shield (x 3..13, y 4..32)
        p.rect(4, 5, 10, 26, ironM);
        p.vline(4, 5, 26, ironH);
        p.vline(5, 6, 24, ironH);
        p.vline(13, 5, 26, ironD);
        p.hline(4, 5, 10, trim);
        p.hline(4, 17, 10, ironD);
        p.hline(4, 18, 10, trim);
        p.hline(5, 31, 8, ironD);

        // Right tower shield (x 18..27, y 4..32)
        p.rect(18, 5, 10, 26, ironM);
        p.vline(18, 5, 26, ironH);
        p.vline(27, 5, 26, ironD);
        p.vline(26, 6, 24, ironD);
        p.hline(18, 5, 10, trim);
        p.hline(18, 17, 10, ironD);
        p.hline(18, 18, 10, trim);
        p.hline(19, 31, 8, ironD);

        // Central glowing furnace seam between interlocking shields
        p.rect(14, 9, 4, 18, '#291512');
        p.rect(15, 11, 2, 14, core);
        p.rect(15, 14, 2, 8, coreHi);
        if (f === 1) {
          p.px(14, 16, core); p.px(17, 16, core);
          p.px(15, 17, '#ffffff'); p.px(16, 17, '#ffffff');
        }

        // Top iron yoke connecting the shields
        p.rect(11, 3, 10, 3, ironD);
        p.hline(12, 3, 8, ironH);

        p.outline(OUTLINE);
      });
    } else if (id === 'pendulum_turret') {
      // 28x32 brass clockwork housing + crossbow + swinging pendulum
      spr = makeSprite(28, 32, function (ctx, w, h, p) {
        var bD = '#6e4e1e', bM = '#c99b44', bH = '#fae08c';
        var iD = '#323a4a', iM = '#6a7891', iH = '#c8d6eb';
        var glow = f === 1 ? '#ff7a33' : '#ffaa44';

        // Clockwork brass gear housing (centered at 14, 11)
        p.ring(14, 11, 8, 4, bM);
        p.ellipse(14, 11, 5, 5, bD);
        p.ellipse(14, 11, 3, 3, bM);
        p.px(14, 11, bH);
        // Gear teeth
        var teeth = [[14, 2], [22, 11], [14, 20], [6, 11], [8, 5], [20, 5], [8, 17], [20, 17]];
        for (var t = 0; t < teeth.length; t++) {
          p.rect(teeth[t][0], teeth[t][1], 2, 2, t % 2 === 0 ? bH : bM);
        }

        // Crossbow prod arms & glowing bolt
        p.hline(4, 19, 20, iM);
        p.hline(5, 18, 18, iH);
        p.hline(4, 20, 20, iD);
        // Loaded glowing bolt pointing down/forward
        p.vline(14, 16, 11, glow);
        p.px(14, 26, '#ffffff');

        // Swinging brass pendulum counterweight
        var pendX = f === 1 ? 18 : 10;
        p.line(14, 20, pendX, 28, bD);
        p.ellipse(pendX, 28, 2.2, 2.2, bM);
        p.px(pendX, 27, bH);

        p.outline(OUTLINE);
      });
    } else if (id === 'siege_wheel') {
      // 30x30 spiked iron rolling wheel, 2 rotation frames
      spr = makeSprite(30, 30, function (ctx, w, h, p) {
        var iD = '#33292b', iM = '#755b58', iH = '#c7a49c';
        var rD = '#5c2c20', rM = '#a64d37', hub = '#ff7b2e';
        var cx = 15, cy = 15;

        // Heavy outer iron rim
        p.ring(cx, cy, 11, 8, iM);
        p.ring(cx, cy, 10, 9, rM);
        p.ring(cx, cy, 8.2, 7.2, rD);

        // 4 spokes rotated by 22.5 deg on frame 1
        var baseAng = f === 1 ? Math.PI / 8 : 0;
        for (var s = 0; s < 4; s++) {
          var a = baseAng + s * (Math.PI / 4);
          var dx = Math.cos(a) * 9, dy = Math.sin(a) * 9;
          p.line(cx - dx, cy - dy, cx + dx, cy + dy, iD);
          p.line(cx - dx * 0.8, cy - dy * 0.8, cx + dx * 0.8, cy + dy * 0.8, iM);
        }

        // 8 outer iron spikes
        for (var k = 0; k < 8; k++) {
          var sa = baseAng + k * (Math.PI / 4);
          var sx0 = cx + Math.cos(sa) * 10;
          var sy0 = cy + Math.sin(sa) * 10;
          var sx1 = cx + Math.cos(sa) * 13.5;
          var sy1 = cy + Math.sin(sa) * 13.5;
          p.line(sx0, sy0, sx1, sy1, iH);
          p.px(Math.round(sx1), Math.round(sy1), '#ffffff');
        }

        // Glowing hot axle hub
        p.ellipse(cx, cy, 3.2, 3.2, rD);
        p.ellipse(cx, cy, 2, 2, hub);
        p.px(cx, cy, '#fff0b3');

        p.outline(OUTLINE);
      });
    } else if (id === 'chained_censer') {
      // 24x32 swinging iron fire-pot
      spr = makeSprite(24, 32, function (ctx, w, h, p) {
        var bD = '#473026', bM = '#8f593c', bH = '#d69765';
        var fO = '#ff5920', fM = '#ff9a33', fC = '#fff3b0';
        var sway = f === 1 ? 2 : -1;

        // Hanging chain from top
        p.line(12, 2, 12 + sway, 12, '#7d8ba3');
        p.px(12, 4, '#c7d4e8'); p.px(12 + Math.round(sway * 0.5), 8, '#c7d4e8');

        // Ornate censer lid & iron pot
        var cx = 12 + sway;
        p.hline(cx - 3, 12, 7, bH);
        p.hline(cx - 5, 13, 11, bM);
        p.rect(cx - 6, 14, 13, 10, bM);
        p.vline(cx - 6, 14, 10, bH);
        p.vline(cx + 6, 14, 10, bD);
        p.hline(cx - 5, 24, 11, bD);
        p.hline(cx - 3, 25, 7, bD);
        p.px(cx, 26, bM);

        // Perforated fire-lattice slots glowing with embers
        p.rect(cx - 4, 16, 2, 6, fO);
        p.rect(cx - 1, 15, 3, 7, fM);
        p.rect(cx + 3, 16, 2, 6, fO);
        p.vline(cx, 16, 5, fC);

        // Rising flame/ember wisps
        p.px(cx - 4, 10 - f, fM);
        p.px(cx + 4, 11 - (1 - f), fO);
        p.px(cx, 10 - f, fC);

        p.outline(OUTLINE);
      });
    } else if (id === 'sparring_pillar') {
      // sparring_pillar (28x44 dark-forged iron & weathered oak sparring post — 100% inanimate)
      spr = makeSprite(28, 44, function (ctx, w, h, p) {
        var iD = '#212733', iM = '#3a4354', iH = '#58657d', iSpec = '#8a99b5';
        var wD = '#36261c', wM = '#5a4232', wH = '#7c5d48';
        var sway = f === 1 ? 1 : 0;

        // Heavy weathered oak + bolted iron base plinth (y 36..42)
        p.rect(5, 39, 18, 3, wD);
        p.hline(6, 38, 16, wM);
        p.hline(7, 37, 14, wH);
        p.rect(8, 35, 12, 3, iD);
        p.hline(9, 35, 10, iM);
        p.px(10, 36, iSpec); p.px(17, 36, iSpec);

        // Forged iron central post shaft (y 6..35)
        p.rect(12, 7, 4, 29, iM);
        p.vline(12, 7, 29, iH);
        p.vline(15, 7, 29, iD);
        // Iron finial cap (y 3..7)
        p.rect(11, 5, 6, 3, iM);
        p.hline(12, 4, 4, iH);
        p.px(13, 3, iSpec); p.px(14, 3, iSpec);

        // Upper & lower horizontal swinging iron striker plates with steel rivets
        var pxOff = sway;
        // Upper cross-bar & iron striker plate (y 12..19)
        p.rect(3 + pxOff, 13, 22, 6, iM);
        p.hline(3 + pxOff, 13, 22, iH);
        p.hline(3 + pxOff, 18, 22, iD);
        p.vline(3 + pxOff, 13, 6, iH);
        p.vline(24 + pxOff, 13, 6, iD);
        // Steel rivets on upper plate
        p.px(5 + pxOff, 15, iSpec); p.px(22 + pxOff, 15, iSpec);
        p.px(13 + pxOff, 15, iSpec); p.px(14 + pxOff, 15, iSpec);
        // Center bolted collar
        p.rect(11, 12, 6, 8, iD);
        p.rect(12, 13, 4, 6, iM);
        p.vline(12, 13, 6, iH);

        // Lower timber-backed iron guard bar (y 24..28)
        p.rect(6 - pxOff, 24, 16, 4, wM);
        p.hline(6 - pxOff, 24, 16, wH);
        p.hline(6 - pxOff, 27, 16, wD);
        p.rect(6 - pxOff, 24, 3, 4, iM);
        p.rect(19 - pxOff, 24, 3, 4, iM);
        p.px(7 - pxOff, 25, iSpec);
        p.px(20 - pxOff, 25, iSpec);

        p.outline(OUTLINE);
      });
    } else {
      // monolith_obelisk (24x44 floating rune-carved basalt pillar)
      spr = makeSprite(24, 44, function (ctx, w, h, p) {
        var sD = '#1d1b2b', sM = '#3b3754', sH = '#6c6694';
        var rM = '#9e75ff', rH = '#e4d4ff';
        var bob = f === 1 ? -1 : 1;

        // Floating pyramidion capstone (y 3..10)
        for (var y = 3; y <= 10; y++) {
          var half = Math.floor((y - 3) * 0.75);
          for (var dx = -half; dx <= half; dx++) {
            var col = dx < 0 ? sH : (dx === 0 ? sM : sD);
            p.px(12 + dx, y + bob, col);
          }
        }
        p.px(12, 3 + bob, rH);

        // Levitation energy gap (y 12)
        p.hline(8, 12 + bob, 9, rM);
        p.hline(10, 12 + bob, 5, rH);

        // Main tapered basalt shaft (y 14..38)
        for (var sy = 14; sy <= 38; sy++) {
          var sh = sy < 32 ? 6 : Math.max(2, 6 - (sy - 32));
          for (var sx = -sh; sx <= sh; sx++) {
            var sc = sx <= -sh + 1 ? sH : (sx >= sh - 1 ? sD : sM);
            p.px(12 + sx, sy, sc);
          }
        }

        // Glowing carved vertical rune sigils
        p.vline(12, 16, 18, rM);
        p.hline(9, 19, 7, rM);
        p.hline(10, 24, 5, rM);
        p.hline(9, 29, 7, rM);
        if (f === 1) {
          p.px(12, 19, rH); p.px(12, 24, rH); p.px(12, 29, rH);
          p.px(4, 21, rH); p.px(20, 26, rM);
        } else {
          p.px(12, 21, rH); p.px(12, 27, rH);
          p.px(4, 23, rM); p.px(20, 24, rH);
        }

        // Floating bottom stone shard
        p.rect(10, 40 - bob, 5, 2, sM);
        p.px(12, 40 - bob, rM);

        p.outline(OUTLINE);
      });
    }

    _enemyCache[key] = spr;
    return spr;
  }

  // --------------------------------------------------------------------------
  // 5. ALL 5 ARCHITECTURAL / RELIC BOSS PIXEL SPRITES (72x72 to 104x96)
  // --------------------------------------------------------------------------
  function getBossSprite(bossId, phase, frame) {
    var ph = Math.max(1, Math.min(3, (phase | 0) || 1));
    var f = ((frame | 0) % 2 + 2) % 2;
    var id = bossId || 'tolling_belfry';
    var key = id + '_p' + ph + '_f' + f;
    if (_bossCache[key]) return _bossCache[key];

    var spr = null;

    if (id === 'tolling_belfry') {
      // 88x88 Cracked gothic cathedral bell + iron chains + glowing bronze clapper
      spr = makeSprite(88, 88, function (ctx, w, h, p) {
        var bD = '#4a381d', bM = '#9e7838', bH = '#e0b863', bSpec = '#fff0b3';
        var verd = '#467063';
        var ironD = '#272c38', ironM = '#58647a', ironH = '#9eabbf';
        var crack = ph >= 2 ? '#ff6b2b' : '#ffaa3b';
        var crackHi = ph >= 2 ? '#fff4b8' : '#ffe499';
        var cx = 44;

        // Heavy iron headstock beam at top (y 4..14)
        p.rect(16, 6, 56, 8, ironM);
        p.hline(16, 6, 56, ironH);
        p.hline(16, 13, 56, ironD);
        // Hanging iron chains on left & right
        for (var cy = 14; cy < 62; cy += 4) {
          p.rect(19, cy, 3, 3, ironM); p.px(19, cy, ironH);
          p.rect(66, cy, 3, 3, ironM); p.px(66, cy, ironH);
        }

        // Bell crown & flared gothic skirt (y 14..70)
        for (var y = 14; y <= 70; y++) {
          var t = (y - 14) / 56;
          var halfW = Math.round(14 + t * 14 + t * t * t * 14);
          for (var dx = -halfW; dx <= halfW; dx++) {
            var x = cx + dx;
            var col = bM;
            if (dx < -halfW + 4) col = bH;
            else if (dx < -halfW + 7 && y < 65) col = bSpec;
            else if (dx > halfW - 6) col = bD;
            else if (((x + y) % 9 === 0) && dx > 0) col = bD;
            // Verdigris patina bands
            if ((y === 24 || y === 25 || y === 58 || y === 59) && ((x % 2) === 0)) {
              col = verd;
            }
            p.px(x, y, col);
          }
        }

        // Decorative raised bronze ribs
        p.hline(24, 28, 40, bH);
        p.hline(24, 29, 40, bD);
        p.hline(16, 63, 56, bH);
        p.hline(16, 64, 56, bD);

        // Dark bell hollow underside
        p.ellipse(cx, 70, 32, 6, '#141118');

        // Iconic glowing vertical cathedral crack
        var crackPts = [
          [cx + 4, 20], [cx + 6, 26], [cx + 3, 33], [cx + 8, 40],
          [cx + 5, 48], [cx + 10, 56], [cx + 7, 65], [cx + 9, 70]
        ];
        for (var i = 0; i < crackPts.length - 1; i++) {
          p.line(crackPts[i][0], crackPts[i][1], crackPts[i + 1][0], crackPts[i + 1][1], crack);
          if (ph >= 2) {
            p.line(crackPts[i][0] - 1, crackPts[i][1], crackPts[i + 1][0] - 1, crackPts[i + 1][1], crackHi);
          }
        }

        // Swinging glowing bronze clapper
        var clapX = cx + (f === 1 ? 10 : -10);
        p.line(cx, 66, clapX, 79, ironD);
        p.ellipse(clapX, 80, 6, 6, bM);
        p.ellipse(clapX - 1, 79, 3, 3, crackHi);

        p.outline(OUTLINE);
      });
    } else if (id === 'crucible_maw') {
      // 104x84 Rail-bound industrial iron blast furnace with grated fire-doors & iron wheels
      spr = makeSprite(104, 84, function (ctx, w, h, p) {
        var iD = '#24222b', iM = '#4d4854', iH = '#8a8296';
        var rust = '#7d3f2c';
        var slagD = '#cc3814', slagM = '#ff7326', slagH = '#fff0a8';
        var cx = 52;

        // Twin smokestacks (y 4..24)
        p.rect(24, 6, 12, 20, iM);
        p.vline(24, 6, 20, iH); p.vline(35, 6, 20, iD);
        p.rect(22, 4, 16, 4, iD); p.hline(23, 4, 14, iH);

        p.rect(68, 6, 12, 20, iM);
        p.vline(68, 6, 20, iH); p.vline(79, 6, 20, iD);
        p.rect(66, 4, 16, 4, iD); p.hline(67, 4, 14, iH);

        // Chimney sparks
        p.px(29 + f * 2, 2, slagH); p.px(73 - f * 2, 2, slagM);

        // Main armored blast-furnace boiler body (x 14..90, y 22..68)
        p.rect(14, 22, 76, 46, iM);
        p.ditherRect(14, 52, 76, 16, iM, iD, 2);
        p.hline(14, 22, 76, iH);
        p.hline(14, 23, 76, iH);
        p.vline(14, 22, 46, iH);
        p.vline(89, 22, 46, iD);

        // Riveted iron armor straps
        p.hline(14, 34, 76, iD); p.hline(14, 35, 76, rust);
        p.hline(14, 58, 76, iD);
        for (var rx = 18; rx <= 86; rx += 8) {
          p.px(rx, 26, iH); p.px(rx, 27, iD);
          p.px(rx, 61, iH); p.px(rx, 62, iD);
        }

        // Grated roaring molten furnace-door (x 30..74, y 38..62)
        p.rect(30, 38, 44, 24, slagD);
        p.rect(32, 40, 40, 20, slagM);
        p.rect(36, 43, 32, 14, ph >= 2 ? '#ffffff' : slagH);
        // Heavy vertical iron grate bars
        for (var gx = 34; gx <= 70; gx += 6) {
          p.rect(gx, 38, 2, 24, iD);
          p.vline(gx, 38, 24, iH);
        }
        p.hline(30, 50, 44, iD);

        // Glowing side pressure vents (pulsing on frame 1)
        var ventCol = (f === 1 || ph >= 2) ? slagH : slagM;
        p.rect(18, 42, 6, 8, ventCol);
        p.rect(80, 42, 6, 8, ventCol);

        // Heavy spoked iron rail-wheels at base (y 66..80)
        var wheelXs = [26, 52, 78];
        for (var wi = 0; wi < wheelXs.length; wi++) {
          var wx = wheelXs[wi];
          p.ring(wx, 72, 10, 6, iM);
          p.ellipse(wx, 72, 4, 4, iD);
          p.px(wx, 72, slagM);
          if (f === 0) {
            p.hline(wx - 7, 72, 15, iH);
            p.vline(wx, 65, 15, iH);
          } else {
            p.line(wx - 5, 67, wx + 5, 77, iH);
            p.line(wx + 5, 67, wx - 5, 77, iH);
          }
        }

        p.outline(OUTLINE);
      });
    } else if (id === 'astrolabe_sovereign') {
      // 96x96 Interlocking brass pixel rings + floating faceted obsidian core
      spr = makeSprite(96, 96, function (ctx, w, h, p) {
        var bD = '#6e5120', bM = '#cfa24a', bH = '#ffe99c';
        var obsD = '#141221', obsM = '#2f294a', obsH = '#7c6ec2';
        var glow = ph >= 2 ? '#ffdd70' : '#a894ff';
        var cx = 48, cy = 48;

        // Outer graduated meridian brass ring
        p.ring(cx, cy, 42, 37, bM);
        p.ring(cx, cy, 41, 40, bH);
        p.ring(cx, cy, 38, 37, bD);

        // Cardinal brass degree finials
        var angOff = f === 1 ? Math.PI / 12 : 0;
        for (var i = 0; i < 8; i++) {
          var a = angOff + i * (Math.PI / 4);
          var rx = Math.round(cx + Math.cos(a) * 43);
          var ry = Math.round(cy + Math.sin(a) * 43);
          p.rect(rx - 2, ry - 2, 4, 4, i % 2 === 0 ? bH : bM);
        }

        // Tilted ecliptic brass ring (drawn as thick pixel ellipse)
        for (var t = 0; t < 180; t++) {
          var ta = (t / 180) * Math.PI * 2;
          var ex = Math.cos(ta) * 34;
          var ey = Math.sin(ta) * 16;
          var rot = f === 1 ? 0.55 : 0.35;
          var px = Math.round(cx + ex * Math.cos(rot) - ey * Math.sin(rot));
          var py = Math.round(cy + ex * Math.sin(rot) + ey * Math.cos(rot));
          p.rect(px - 1, py - 1, 3, 3, bM);
          p.px(px, py - 1, bH);
        }

        // Counter-tilted inner armillary ring
        for (var u = 0; u < 140; u++) {
          var ua = (u / 140) * Math.PI * 2;
          var ix = Math.cos(ua) * 26;
          var iy = Math.sin(ua) * 12;
          var irot = f === 1 ? -0.75 : -0.55;
          var ipx = Math.round(cx + ix * Math.cos(irot) - iy * Math.sin(irot));
          var ipy = Math.round(cy + ix * Math.sin(irot) + iy * Math.cos(irot));
          p.rect(ipx - 1, ipy - 1, 2, 2, bH);
        }

        // Floating faceted obsidian geometric octahedron core
        for (var dy = -14; dy <= 14; dy++) {
          var hw = Math.max(0, 12 - Math.abs(dy));
          for (var dx = -hw; dx <= hw; dx++) {
            var c = dx < 0 ? (dy < 0 ? obsH : obsM) : obsD;
            p.px(cx + dx, cy + dy, c);
          }
        }
        // Starlight core fracture
        p.vline(cx, cy - 8, 17, glow);
        p.hline(cx - 5, cy, 11, glow);
        p.rect(cx - 2, cy - 2, 5, 5, '#ffffff');

        p.outline(OUTLINE);
      });
    } else if (id === 'edict_champion') {
      // 80x96 Colossal cursed greatsword + armored obsidian sovereign monolith core
      spr = makeSprite(80, 96, function (ctx, w, h, p) {
        var obsD = '#15131f', obsM = '#2d2840', obsH = '#605882';
        var steelM = '#98a6bd', steelH = '#eef5ff';
        var crimD = '#851927', crimM = '#e33b49', crimH = '#ff9aa0';
        var cx = 40;
        var shift = f === 1 ? -2 : 0;

        // Flanking floating armored obsidian wing-plates (architectural shield slabs)
        p.rect(8, 22 + shift, 14, 38, obsM);
        p.vline(8, 22 + shift, 38, obsH);
        p.vline(21, 22 + shift, 38, obsD);
        p.hline(10, 30 + shift, 10, crimM);
        p.hline(10, 48 + shift, 10, crimM);

        p.rect(58, 22 + shift, 14, 38, obsM);
        p.vline(58, 22 + shift, 38, obsH);
        p.vline(71, 22 + shift, 38, obsD);
        p.hline(60, 30 + shift, 10, crimM);
        p.hline(60, 48 + shift, 10, crimM);

        // Central Sovereign Seal monolith diamond backing
        for (var dy = -22; dy <= 22; dy++) {
          var hw = Math.max(0, 18 - Math.floor(Math.abs(dy) * 0.8));
          p.hline(cx - hw, 44 + dy, hw * 2 + 1, dy < 0 ? obsM : obsD);
        }
        p.ring(cx, 44, 15, 13, crimM);
        if (ph >= 2) p.ring(cx, 44, 18, 17, crimH);

        // Colossal Cursed Greatsword anchored vertically down center (y 4..92)
        for (var y = 6; y <= 66; y++) {
          var bw = y < 14 ? Math.max(1, Math.floor((y - 5) * 0.8)) : 7;
          p.hline(cx - bw, y, bw * 2 + 1, steelM);
          p.px(cx - bw, y, steelH);
          p.px(cx - bw + 1, y, steelH);
          p.px(cx + bw, y, obsD);
          // Glowing crimson fuller rune channel
          if (y >= 16 && y <= 62) {
            p.px(cx, y, ph >= 2 ? crimH : crimM);
          }
        }
        p.px(cx, 5, '#ffffff');

        // Jagged obsidian & crimson greatsword crossguard (y 66..73)
        p.rect(cx - 22, 66, 45, 6, obsM);
        p.hline(cx - 22, 66, 45, obsH);
        p.line(cx - 22, 66, cx - 28, 60, crimM);
        p.line(cx + 22, 66, cx + 28, 60, crimM);
        p.rect(cx - 4, 67, 9, 4, crimH);

        // Heavy greatsword grip & crimson seal pommel
        p.rect(cx - 3, 72, 7, 14, crimD);
        p.rect(cx - 5, 86, 11, 6, obsM);
        p.rect(cx - 2, 88, 5, 3, crimH);

        p.outline(OUTLINE);
      });
    } else {
      // astral_bell_heart (104x96 Star-iron celestial bell framed by brass astrolabe arcs)
      spr = makeSprite(104, 96, function (ctx, w, h, p) {
        var stD = '#182142', stM = '#34477d', stH = '#7c9be3', stSpec = '#e8f3ff';
        var gD = '#806224', gM = '#e0b852', gH = '#fff4bd';
        var cx = 52, cy = 48;

        // Sweeping outer brass astrolabe arcs framing the bell
        p.ring(cx, cy, 46, 43, gM);
        p.ring(cx, cy, 45, 44, gH);
        // Celestial cardinal stars on outer arc
        var starOff = f === 1 ? 2 : 0;
        p.rect(cx - 47, cy - 2 + starOff, 4, 4, gH);
        p.rect(cx + 44, cy - 2 - starOff, 4, 4, gH);
        p.rect(cx - 2, 2, 4, 4, gH);
        p.rect(cx - 2, 90, 4, 4, gH);

        // Inner celestial ring
        p.ring(cx, cy, 37, 35, stH);

        // Star-iron celestial cathedral bell (y 16..76)
        for (var y = 16; y <= 76; y++) {
          var t = (y - 16) / 60;
          var hw = Math.round(12 + t * 14 + t * t * t * 12);
          for (var dx = -hw; dx <= hw; dx++) {
            var x = cx + dx;
            var c = stM;
            if (dx < -hw + 4) c = stH;
            else if (dx < -hw + 6 && y < 70) c = stSpec;
            else if (dx > hw - 5) c = stD;
            // Starlight flecks embedded in star-iron
            if (((x * 13 + y * 29) % 37) === 0) c = gH;
            p.px(x, y, c);
          }
        }

        // Gilded celestial bands on bell
        p.hline(34, 28, 36, gH);
        p.hline(34, 29, 36, gD);
        p.hline(20, 68, 64, gH);
        p.hline(20, 69, 64, gD);

        // Luminous golden True-Fracture heart crystal at center of bell
        var rad = ph >= 3 ? 9 : (ph >= 2 ? 7 : 5);
        for (var fy = -rad; fy <= rad; fy++) {
          var fhw = rad - Math.abs(fy);
          p.hline(cx - fhw, 48 + fy, fhw * 2 + 1, f === 1 ? '#ffffff' : gH);
        }
        p.vline(cx, 32, 32, gH);
        p.hline(cx - 12, 48, 25, gM);

        // Radiant suspended star-clapper below bell
        p.ellipse(cx, 81 + (f === 1 ? 1 : 0), 5, 5, gM);
        p.ellipse(cx, 81 + (f === 1 ? 1 : 0), 3, 3, '#ffffff');

        p.outline(OUTLINE);
      });
    }

    _bossCache[key] = spr;
    return spr;
  }

  // --------------------------------------------------------------------------
  // 6. INTERACTABLES, PICKUPS & DEPLOYABLES (getPropSprite(kind, frame))
  // --------------------------------------------------------------------------
  function getPropSprite(kind, frame) {
    var f = ((frame | 0) % 2 + 2) % 2;
    var k = kind || 'monument';
    var key = k + '_' + f;
    if (_propCache[key]) return _propCache[key];

    var spr = null;

    if (k === 'monument') {
      // 40x48 Cracked stone monument + upright blade + tattered crimson banner
      spr = makeSprite(40, 48, function (ctx, w, h, p) {
        var sD = '#262d3d', sM = '#465269', sH = '#7c8ca8';
        var crimD = '#751828', crimM = '#cf2b41', crimH = '#f56778';
        var steelM = '#b0bfd4', steelH = '#f2f7ff';

        // Stepped stone plinth (y 36..46)
        p.rect(4, 42, 32, 5, sD); p.hline(4, 42, 32, sH);
        p.rect(8, 37, 24, 5, sM); p.hline(8, 37, 24, sH);

        // Cracked monolith obelisk slab (x 12..28, y 12..37)
        p.rect(12, 14, 16, 23, sM);
        p.vline(12, 14, 23, sH); p.vline(27, 14, 23, sD);
        p.hline(14, 12, 12, sH); p.hline(13, 13, 14, sM);
        // Diagonal weathered crack
        p.line(15, 20, 23, 28, OUTLINE);
        p.line(16, 20, 24, 28, sH);

        // Upright iron blade embedded at summit (y 2..14)
        p.vline(20, 2, 12, steelH);
        p.vline(21, 3, 11, steelM);
        p.hline(17, 7, 8, '#d6aa52');

        // Tattered crimson banner tied to hilt fluttering right
        var sway = f === 1 ? 1 : 0;
        p.line(22, 8, 35, 11 + sway, crimH);
        p.line(22, 9, 36, 13 + sway, crimM);
        p.line(22, 10, 33, 15 + sway, crimD);
        p.line(28, 12, 34, 17 - sway, crimM);

        p.outline(OUTLINE);
      });
    } else if (k === 'oath_shrine') {
      // 24x34 Carved stone oath shrine + flickering amber flame
      spr = makeSprite(24, 34, function (ctx, w, h, p) {
        var sD = '#292e3d', sM = '#4e5870', sH = '#8996b5';
        var gM = '#e0a943', gH = '#fff0a8';
        p.rect(3, 29, 18, 4, sD); p.hline(3, 29, 18, sH);
        p.rect(6, 15, 12, 14, sM); p.vline(6, 15, 14, sH); p.vline(17, 15, 14, sD);
        p.rect(4, 12, 16, 3, sH);
        p.hline(7, 19, 10, gM); p.hline(9, 23, 6, gM);
        // Flickering oath flame
        p.ellipse(12, 8, 3.5, 4, '#ff6b26');
        p.ellipse(12 + (f === 1 ? 1 : 0), 8, 2, 3, gM);
        p.px(12, 7 - f, gH);
        p.outline(OUTLINE);
      });
    } else if (k === 'virtue_pedestal') {
      // 22x30 Fluted pedestal + levitating faceted virtue crystal
      spr = makeSprite(22, 30, function (ctx, w, h, p) {
        var sD = '#272c3b', sM = '#4b546b', sH = '#8794b3';
        var bob = f === 1 ? -1 : 0;
        p.rect(3, 25, 16, 4, sD); p.hline(3, 25, 16, sH);
        p.rect(6, 16, 10, 9, sM); p.vline(6, 16, 9, sH); p.vline(15, 16, 9, sD);
        p.rect(4, 14, 14, 2, sH);
        // Floating prism relic
        p.line(11, 3 + bob, 11, 11 + bob, '#ffffff');
        p.ellipse(11, 7 + bob, 3, 4, '#70d6ff');
        p.px(10, 6 + bob, '#ffffff');
        p.outline(OUTLINE);
      });
    } else if (k === 'lore_tablet') {
      // 20x28 Etched gothic stone lore tablet
      spr = makeSprite(20, 28, function (ctx, w, h, p) {
        var sD = '#232836', sM = '#424b61', sH = '#7885a3';
        var rune = f === 1 ? '#9ceeff' : '#58b8db';
        p.rect(3, 24, 14, 3, sD);
        p.rect(4, 4, 12, 20, sM);
        p.hline(6, 3, 8, sH);
        p.vline(4, 4, 20, sH); p.vline(15, 4, 20, sD);
        // Glowing inscribed rune lines
        p.hline(6, 8, 8, rune);
        p.hline(7, 11, 6, rune);
        p.hline(6, 14, 8, rune);
        p.hline(7, 17, 5, rune);
        p.outline(OUTLINE);
      });
    } else if (k === 'reforge_anvil') {
      // 28x22 Forged iron anvil on oak stump
      spr = makeSprite(28, 22, function (ctx, w, h, p) {
        var wD = '#36241b', wM = '#614130';
        var iD = '#2a303d', iM = '#5f6c82', iH = '#b8c7de';
        // Oak stump
        p.rect(6, 14, 16, 7, wM);
        p.vline(21, 14, 7, wD);
        p.hline(6, 16, 16, iD);
        // Anvil waist & broad top horn
        p.rect(9, 10, 10, 4, iD);
        p.rect(5, 5, 19, 5, iM);
        p.hline(2, 6, 4, iH); p.hline(3, 7, 3, iM);
        p.hline(5, 5, 19, iH);
        // Forge ember glint
        p.px(12 + f * 3, 3, '#ff8833');
        p.px(13 + f * 3, 4, '#fff0a8');
        p.outline(OUTLINE);
      });
    } else if (k === 'grand_forge') {
      // 44x44 Monumental gothic forge hearth + roaring fire arch
      spr = makeSprite(44, 44, function (ctx, w, h, p) {
        var sD = '#242530', sM = '#444859', sH = '#787e99';
        var fO = '#ff5920', fM = '#ff9830', fC = '#fff2b0';
        // Twin stone chimneys
        p.rect(6, 3, 9, 14, sM); p.vline(6, 3, 14, sH);
        p.rect(29, 3, 9, 14, sM); p.vline(29, 3, 14, sH);
        // Main hearth masonry
        p.rect(4, 15, 36, 27, sM);
        p.ditherRect(4, 28, 36, 14, sM, sD, 2);
        p.hline(4, 15, 36, sH);
        p.vline(4, 15, 27, sH); p.vline(39, 15, 27, sD);
        // Arched roaring fire hearth
        p.rect(12, 22, 20, 17, '#1a0c0a');
        p.ellipse(22, 33, 8, 7, fO);
        p.ellipse(22, 34, 6, 5, fM);
        p.ellipse(22 + (f === 1 ? 1 : -1), 35, 3.5, 3.5, fC);
        // Rising ember sparks
        p.px(10, 2 - f, fC); p.px(33, 3 - (1 - f), fM);
        p.outline(OUTLINE);
      });
    } else if (k === 'biome_exit') {
      // 36x48 Gothic pointed-arch iron gateway
      spr = makeSprite(36, 48, function (ctx, w, h, p) {
        var sD = '#212533', sM = '#42495e', sH = '#7b87a8';
        var portD = '#1d2d59', portM = '#4f7ee3', portH = f === 1 ? '#d4f0ff' : '#94c4ff';
        // Stone archway frame
        p.rect(3, 14, 30, 33, sM);
        p.ellipse(18, 15, 15, 13, sM);
        p.vline(3, 14, 33, sH); p.vline(32, 14, 33, sD);
        // Inner portal opening
        p.rect(9, 16, 18, 30, portD);
        p.ellipse(18, 16, 9, 8, portD);
        p.ditherRect(10, 17, 16, 28, portM, portD, 2);
        p.vline(18, 12, 32, portH);
        // Wrought-iron portcullis teeth at top of arch
        for (var bx = 11; bx <= 25; bx += 4) {
          p.vline(bx, 11, 8, '#232733');
        }
        p.outline(OUTLINE);
      });
    } else if (k === 'cursed_chest') {
      // 26x22 Chained iron-bound obsidian chest with pulsing violet-crimson seal
      spr = makeSprite(26, 22, function (ctx, w, h, p) {
        var cD = '#1a1526', cM = '#342a4a', cH = '#66548c';
        var iM = '#6f7c94', iH = '#b8c7de';
        var curse = f === 1 ? '#ff4d6d' : '#b83dff';
        p.rect(3, 7, 20, 13, cM);
        p.hline(3, 7, 20, cH);
        p.hline(3, 12, 20, OUTLINE);
        // Iron corner bands & chains
        p.vline(5, 7, 13, iM); p.vline(20, 7, 13, iM);
        p.line(3, 9, 22, 18, iH);
        p.line(22, 9, 3, 18, iM);
        // Glowing cursed lockplate
        p.rect(11, 10, 4, 5, curse);
        p.px(12, 11, '#ffffff');
        p.outline(OUTLINE);
      });
    } else if (k === 'shard') {
      // 8x10 Faceted glowing cyan-gold Temper Shard
      spr = makeSprite(8, 10, function (ctx, w, h, p) {
        var cM = f === 1 ? '#5ce1ff' : '#38b8e8';
        var cH = '#e8fcff';
        p.vline(4, 1, 8, cM);
        p.vline(3, 2, 6, cH);
        p.vline(5, 3, 4, '#2475a8');
        p.px(3, 3, '#ffffff');
        p.outline(OUTLINE);
      });
    } else if (k === 'gold') {
      // 8x8 Gleaming Gilded Mark coin
      spr = makeSprite(8, 8, function (ctx, w, h, p) {
        p.ellipse(4, 4, 2.5, 2.5, '#e0a938');
        p.px(3, 3, '#fff4b8');
        if (f === 1) p.px(4, 2, '#ffffff');
        p.outline(OUTLINE);
      });
    } else if (k === 'flask_pickup') {
      // 10x12 Integrity Flask with glowing emerald-teal temper liquid
      spr = makeSprite(10, 12, function (ctx, w, h, p) {
        p.rect(4, 1, 2, 2, '#9e6b43'); // cork
        p.rect(4, 3, 2, 2, '#b8d4e8'); // neck
        p.rect(2, 5, 6, 6, '#1f9e7a');
        p.rect(3, 6, 4, 4, f === 1 ? '#5ef2b8' : '#38d199');
        p.px(3, 6, '#e8fff6');
        p.outline(OUTLINE);
      });
    } else if (k === 'brazier_deploy') {
      // 16x20 Deployed tripod iron Ember Brazier
      spr = makeSprite(16, 20, function (ctx, w, h, p) {
        var iD = '#262b36', iM = '#586478', iH = '#9eabbf';
        p.line(3, 18, 6, 12, iD);
        p.line(12, 18, 9, 12, iD);
        p.vline(8, 12, 7, iM);
        p.rect(3, 9, 10, 4, iM); p.hline(3, 9, 10, iH);
        p.ellipse(8, 6, 3.5, 3.5, '#ff5920');
        p.ellipse(8 + (f === 1 ? 1 : 0), 6, 2, 2.5, '#ffaa33');
        p.px(8, 5 - f, '#fff5bf');
        p.outline(OUTLINE);
      });
    } else if (k === 'crate') {
      // 18x18 Iron-cornered oak dungeon crate (breakable prop)
      spr = makeSprite(18, 18, function (ctx, w, h, p) {
        var wD = '#342218', wM = '#5e3f2b', wH = '#8a6042';
        var iD = '#2c3342', iM = '#5c687d', iH = '#99a8bf';
        p.rect(2, 2, 14, 14, wM);
        p.hline(2, 2, 14, wH); p.vline(2, 2, 14, wH);
        p.hline(2, 15, 14, wD); p.vline(15, 2, 14, wD);
        // Horizontal plank seams + diagonal cross-brace
        p.hline(3, 6, 12, wD); p.hline(3, 11, 12, wD);
        p.line(3, 3, 14, 14, wH);
        p.line(3, 4, 13, 14, wD);
        // Iron corner brackets & rivets
        p.rect(2, 2, 3, 3, iM); p.px(2, 2, iH);
        p.rect(13, 2, 3, 3, iM); p.px(13, 2, iH);
        p.rect(2, 13, 3, 3, iD); p.px(3, 13, iM);
        p.rect(13, 13, 3, 3, iD); p.px(14, 13, iM);
        p.outline(OUTLINE);
      });
    } else if (k === 'barrel') {
      // 16x18 Iron-hooped oak dungeon barrel (breakable prop)
      spr = makeSprite(16, 18, function (ctx, w, h, p) {
        var wD = '#332018', wM = '#5e3c2a', wH = '#8c5e42';
        var iD = '#272d3a', iM = '#5e6a80', iH = '#a6b6cc';
        p.rect(3, 3, 10, 13, wM);
        p.vline(2, 5, 9, wH); p.vline(13, 5, 9, wD);
        p.vline(4, 3, 13, wH); p.vline(7, 3, 13, wD); p.vline(10, 3, 13, wD);
        p.hline(4, 2, 8, wH); p.hline(4, 15, 8, wD);
        // Two riveted iron hoops
        p.hline(2, 6, 12, iM); p.hline(3, 5, 4, iH); p.hline(2, 7, 12, iD);
        p.hline(2, 12, 12, iM); p.hline(3, 11, 4, iH); p.hline(2, 13, 12, iD);
        p.outline(OUTLINE);
      });
    } else if (k === 'urn') {
      // 14x18 Fluted bronze-banded stone relic urn (breakable prop)
      spr = makeSprite(14, 18, function (ctx, w, h, p) {
        var sD = '#2c3140', sM = '#515a70', sH = '#8b97b3';
        var gD = '#705224', gM = '#c79844', gH = '#fce28b';
        p.rect(4, 14, 6, 2, sD);
        p.ellipse(7, 10, 4.5, 5, sM);
        p.vline(4, 7, 6, sH); p.vline(10, 7, 6, sD);
        p.rect(5, 3, 4, 3, sM); p.hline(4, 2, 6, gM); p.px(5, 2, gH);
        // Decorative bronze belly band
        p.hline(3, 9, 8, gM); p.hline(3, 10, 8, gD); p.px(4, 9, gH);
        p.outline(OUTLINE);
      });
    } else if (k === 'floor_brazier') {
      // 18x26 Tall grounded wrought-iron tripod floor brazier
      spr = makeSprite(18, 26, function (ctx, w, h, p) {
        var iD = '#212633', iM = '#4d586e', iH = '#95a5bd';
        var fO = '#e84e1c', fM = '#ff982e', fC = '#fff3b8';
        var sw = f === 1 ? 1 : -1;
        // Tripod iron base legs + central fluted stem
        p.line(3, 24, 8, 17, iD); p.line(4, 24, 8, 18, iM);
        p.line(14, 24, 9, 17, iD);
        p.rect(8, 14, 2, 10, iM); p.vline(8, 14, 10, iH);
        // Wide iron fire-basin
        p.hline(3, 11, 12, iH);
        p.rect(4, 12, 10, 3, iM);
        p.hline(5, 15, 8, iD);
        p.px(6, 13, iD); p.px(11, 13, iD);
        // Glowing ember bed + animated flame tongues
        p.hline(4, 10, 10, fO);
        p.ellipse(9, 8, 4.2, 3.4, fO);
        p.ellipse(9 + sw * 0.4, 8, 2.8, 2.8, fM);
        p.ellipse(9, 9, 1.6, 1.8, fC);
        p.px(9 + sw, 3, fO); p.px(9 + sw, 4, fM); p.px(8 + sw, 5, fC);
        p.px(6 - sw, 2 + f, fM); p.px(12 + sw, 4 - f, fC);
        p.outline(OUTLINE);
      });
    } else {
      // spire_deploy (14x26 Deployed copper Voltaic Spire)
      spr = makeSprite(14, 26, function (ctx, w, h, p) {
        var cD = '#6e3b24', cM = '#c97442', cH = '#ffbe82';
        var vM = '#3bb8ff', vH = '#e8faff';
        p.rect(3, 22, 8, 3, '#3c4557');
        p.vline(6, 5, 17, cH); p.vline(7, 5, 17, cD);
        // Copper induction coils
        p.hline(4, 10, 6, cM); p.hline(4, 14, 6, cM); p.hline(4, 18, 6, cM);
        // Crackling electric cyan tip
        p.ellipse(7, 4, 2.5, 2.5, vM);
        p.px(7, 4, vH);
        if (f === 1) {
          p.line(2, 4, 5, 6, vH);
          p.line(11, 3, 9, 6, vH);
        } else {
          p.line(3, 7, 5, 5, vM);
          p.line(11, 7, 9, 5, vM);
        }
        p.outline(OUTLINE);
      });
    }

    _propCache[key] = spr;
    return spr;
  }

  // --------------------------------------------------------------------------
  // 7. CRISP 5x7 PIXEL BITMAP FONT (A-Z, 0-9, ! + - / % . : ? ' ( ) ,)
  // --------------------------------------------------------------------------
  var FONT_5X7 = {
    'A': ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
    'B': ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
    'C': ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
    'D': ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
    'E': ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
    'F': ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
    'G': ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
    'H': ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
    'I': ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
    'J': ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
    'K': ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
    'L': ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
    'M': ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
    'N': ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
    'O': ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
    'P': ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
    'Q': ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
    'R': ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
    'S': ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
    'T': ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
    'U': ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
    'V': ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
    'W': ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
    'X': ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
    'Y': ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
    'Z': ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
    '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
    '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
    '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
    '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
    '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
    '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
    '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
    '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
    '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
    '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
    '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
    '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
    '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
    '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
    '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
    ':': ['00000', '00100', '00100', '00000', '00100', '00100', '00000'],
    '?': ['01110', '10001', '00010', '00100', '00100', '00000', '00100'],
    "'": ['00100', '00100', '00000', '00000', '00000', '00000', '00000'],
    ',': ['00000', '00000', '00000', '00000', '00100', '00100', '01000'],
    '(': ['00010', '00100', '01000', '01000', '01000', '00100', '00010'],
    ')': ['01000', '00100', '00010', '00010', '00010', '00100', '01000'],
    ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000']
  };

  function measurePixelText(text, scale) {
    var s = String(text == null ? '' : text);
    var sc = Math.max(1, Math.round(scale || 1));
    if (s.length === 0) return { width: 0, height: 7 * sc };
    return {
      width: (s.length * 6 - 1) * sc,
      height: 7 * sc
    };
  }

  function drawPixelText(ctx, text, x, y, color, outlineColor, scale, align) {
    if (!ctx || text == null) return;
    var str = String(text).toUpperCase();
    var sc = Math.max(1, Math.round(scale || 1));
    var fg = color || '#ffffff';
    var ol = (outlineColor === undefined) ? OUTLINE : outlineColor;
    var totalW = (str.length * 6 - 1) * sc;

    var startX = Math.round(x);
    var startY = Math.round(y);
    if (align === 'center') startX = Math.round(x - totalW * 0.5);
    else if (align === 'right') startX = Math.round(x - totalW);

    // 1. Crisp 1px-scaled dark outline pass
    if (ol) {
      ctx.fillStyle = ol;
      for (var i = 0; i < str.length; i++) {
        var g = FONT_5X7[str.charAt(i)];
        if (!g) continue;
        var gx = startX + i * 6 * sc;
        for (var r = 0; r < 7; r++) {
          var row = g[r];
          for (var c = 0; c < 5; c++) {
            if (row.charAt(c) !== '1') continue;
            var px = gx + c * sc;
            var py = startY + r * sc;
            ctx.fillRect(px - sc, py, sc, sc);
            ctx.fillRect(px + sc, py, sc, sc);
            ctx.fillRect(px, py - sc, sc, sc);
            ctx.fillRect(px, py + sc, sc, sc);
          }
        }
      }
    }

    // 2. Crisp foreground glyph pixels
    ctx.fillStyle = fg;
    for (var j = 0; j < str.length; j++) {
      var fgGlyph = FONT_5X7[str.charAt(j)];
      if (!fgGlyph) continue;
      var fgx = startX + j * 6 * sc;
      for (var fr = 0; fr < 7; fr++) {
        var frow = fgGlyph[fr];
        for (var fc = 0; fc < 5; fc++) {
          if (frow.charAt(fc) === '1') {
            ctx.fillRect(fgx + fc * sc, startY + fr * sc, sc, sc);
          }
        }
      }
    }
  }

  function clearCache() {
    _tileCache = {};
    _swordCache = {};
    _enemyCache = {};
    _bossCache = {};
    _propCache = {};
    _tintedHeroCache = {};
    _nanoTintedCache = {};
    _silhouetteCache = {};
  }

  // --------------------------------------------------------------------------
  // 8. NANO BANANA PIXEL-ART SPRITE LOADER (Poster-Consistent Layers)
  // --------------------------------------------------------------------------
  var _nanoSprites = {};
  var _nanoLoaded = {};
  var _nanoClean = {};
  var _nanoWhite = {};
  var _nanoTelegraph = {};
  var _nanoTintedCache = {};
  var _tintedHeroCache = {};
  var _silhouetteCache = {};

  var NANO_MANIFEST = {
    hero_sword: 'assets/sprites/hero_sword.png',
    errant_halberd: 'assets/sprites/errant_halberd.png',
    shield_warden: 'assets/sprites/shield_warden.png',
    siege_wheel: 'assets/sprites/siege_wheel.png',
    monolith_obelisk: 'assets/sprites/monolith_obelisk.png',
    twin_sabers: 'assets/sprites/twin_sabers.png',
    thrusting_lance: 'assets/sprites/thrusting_lance.png',
    pendulum_turret: 'assets/sprites/pendulum_turret.png',
    chained_censer: 'assets/sprites/chained_censer.png',
    tolling_belfry: 'assets/sprites/tolling_belfry.png',
    crucible_maw: 'assets/sprites/crucible_maw.png',
    astrolabe_sovereign: 'assets/sprites/astrolabe_sovereign.png',
    edict_champion: 'assets/sprites/edict_champion.png',
    astral_bell_heart: 'assets/sprites/astral_bell_heart.png',
    monument: 'assets/sprites/monument.png',
    oath_shrine: 'assets/sprites/oath_shrine.png',
    reforge_anvil: 'assets/sprites/reforge_anvil.png',
    grand_forge: 'assets/sprites/grand_forge.png',
    biome_exit: 'assets/sprites/biome_exit.png',
    smash_door: 'assets/sprites/smash_door.png',
    healing_fountain: 'assets/sprites/healing_fountain.png',
    reward_door: 'assets/sprites/reward_door.png',
    virtue_pedestal: 'assets/sprites/virtue_pedestal.png',
    cursed_chest: 'assets/sprites/cursed_chest.png',
    lore_tablet: 'assets/sprites/lore_tablet.png',
    dungeon_bg: 'assets/dungeon_bg.jpg',
    bg_armory: 'assets/bg_armory.jpg',
    bg_foundry: 'assets/bg_foundry.jpg',
    bg_belfry: 'assets/bg_belfry.jpg',
    bg_sanctum: 'assets/bg_sanctum.jpg'
  };

  function isBgKey(key) {
    return key === 'dungeon_bg' || key === 'bg_armory' || key === 'bg_foundry' || key === 'bg_belfry' || key === 'bg_sanctum';
  }

  function makeSolidSilhouette(src, color) {
    if (!src || typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
    var w = src.naturalWidth || src.width || 0;
    var h = src.naturalHeight || src.height || 0;
    if (w <= 0 || h <= 0) return null;
    var c = document.createElement('canvas');
    if (!c) return null;
    c.width = w;
    c.height = h;
    var cx = c.getContext && c.getContext('2d');
    if (!cx) return null;
    cx.imageSmoothingEnabled = false;
    cx.drawImage(src, 0, 0, w, h);
    cx.globalCompositeOperation = 'source-in';
    cx.fillStyle = color;
    cx.fillRect(0, 0, w, h);
    cx.globalCompositeOperation = 'source-over';
    return c;
  }

  function bakeNanoSpritePack(key, img) {
    if (!key || !img || isBgKey(key)) return null;
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return img;
    var w = img.naturalWidth || img.width || 0;
    var h = img.naturalHeight || img.height || 0;
    if (w <= 0 || h <= 0) return img;

    var clean = document.createElement('canvas');
    if (!clean) return img;
    clean.width = w;
    clean.height = h;
    var cx = clean.getContext && clean.getContext('2d');
    if (!cx) return img;
    cx.imageSmoothingEnabled = false;
    cx.drawImage(img, 0, 0, w, h);

    // Runtime green chroma-key de-fringe + crisp #090b12 outline remap
    if (typeof cx.getImageData === 'function' && typeof cx.putImageData === 'function') {
      try {
        var imgData = cx.getImageData(0, 0, w, h);
        var d = imgData && imgData.data;
        if (d && d.length === w * h * 4) {
          var isOpaque = new Uint8Array(w * h);
          for (var i = 0; i < w * h; i++) {
            isOpaque[i] = d[i * 4 + 3] > 16 ? 1 : 0;
          }
          var isEdge1 = new Uint8Array(w * h);
          for (var y = 0; y < h; y++) {
            var row = y * w;
            for (var x = 0; x < w; x++) {
              var idx = row + x;
              if (!isOpaque[idx]) continue;
              if (
                x === 0 || y === 0 || x === w - 1 || y === h - 1 ||
                !isOpaque[idx - 1] || !isOpaque[idx + 1] ||
                !isOpaque[idx - w] || !isOpaque[idx + w]
              ) {
                isEdge1[idx] = 1;
              }
            }
          }
          for (var py = 0; py < h; py++) {
            var prow = py * w;
            for (var px = 0; px < w; px++) {
              var pidx = prow + px;
              if (!isOpaque[pidx]) continue;
              var nearEdge = isEdge1[pidx] ||
                (px > 0 && isEdge1[pidx - 1]) || (px + 1 < w && isEdge1[pidx + 1]) ||
                (py > 0 && isEdge1[pidx - w]) || (py + 1 < h && isEdge1[pidx + w]);
              if (!nearEdge) continue;

              var off = pidx * 4;
              var r = d[off], g = d[off + 1], b = d[off + 2];
              if (g > r + 8 && g > b + 8) {
                if (isEdge1[pidx]) {
                  // Count non-green opaque 4-neighbors to drop isolated green specks
                  var solidNbrs = 0;
                  var nbrs = [
                    px > 0 ? pidx - 1 : -1,
                    px + 1 < w ? pidx + 1 : -1,
                    py > 0 ? pidx - w : -1,
                    py + 1 < h ? pidx + w : -1
                  ];
                  for (var ni = 0; ni < 4; ni++) {
                    var nIdx = nbrs[ni];
                    if (nIdx >= 0 && isOpaque[nIdx]) {
                      var no = nIdx * 4;
                      if (!(d[no + 1] > d[no] + 12 && d[no + 1] > d[no + 2] + 12)) {
                        solidNbrs++;
                      }
                    }
                  }
                  var lum = 0.299 * r + 0.587 * g + 0.114 * b;
                  if (solidNbrs <= 1 && g > r + 24 && g > b + 24) {
                    d[off + 3] = 0;
                  } else if (lum < 115) {
                    // Remap dark green fringe to crisp #090b12 outline
                    d[off] = 9;
                    d[off + 1] = 11;
                    d[off + 2] = 18;
                    d[off + 3] = 255;
                  } else {
                    d[off + 1] = Math.min(g, Math.max(r, b) + 4);
                  }
                } else {
                  // 2px outer border subtle green spill clamp
                  d[off + 1] = Math.min(g, Math.max(r, b) + 4);
                }
              }
            }
          }
          cx.putImageData(imgData, 0, 0);
        }
      } catch (_e) {
        // Safe fallback on tainted/mock canvases
      }
    }

    _nanoClean[key] = clean;
    _nanoWhite[key] = makeSolidSilhouette(clean, '#ffffff');
    _nanoTelegraph[key] = makeSolidSilhouette(clean, '#ffe26a');
    return clean;
  }

  function preloadNanoSprites() {
    if (typeof Image === 'undefined') return;
    var inlineMap = (root.REV && root.REV.INLINE_ASSETS) || {};
    var keys = Object.keys(NANO_MANIFEST);
    for (var i = 0; i < keys.length; i++) {
      (function (k) {
        if (_nanoSprites[k]) return;
        var rel = NANO_MANIFEST[k];
        var img = new Image();
        img.onload = function () {
          _nanoLoaded[k] = true;
          if (!isBgKey(k)) {
            bakeNanoSpritePack(k, img);
          }
        };
        img.src = inlineMap[rel] || rel;
        _nanoSprites[k] = img;
      })(keys[i]);
    }
  }

  function getNanoSprite(key) {
    if (!key) return null;
    if (!_nanoSprites[key] && NANO_MANIFEST[key]) preloadNanoSprites();
    if (_nanoClean[key]) return _nanoClean[key];
    var img = _nanoSprites[key];
    if (img && _nanoLoaded[key] && (img.naturalWidth > 0 || img.width > 0)) {
      if (!isBgKey(key) && !_nanoClean[key]) {
        var baked = bakeNanoSpritePack(key, img);
        if (baked) return baked;
      }
      return img;
    }
    return null;
  }

  function getNanoWhite(key) {
    if (!key) return null;
    if (_nanoWhite[key]) return _nanoWhite[key];
    var base = getNanoSprite(key);
    if (!base) return null;
    if (!_nanoWhite[key]) {
      _nanoWhite[key] = makeSolidSilhouette(base, '#ffffff');
    }
    return _nanoWhite[key] || null;
  }

  function getNanoTelegraph(key) {
    if (!key) return null;
    if (_nanoTelegraph[key]) return _nanoTelegraph[key];
    var base = getNanoSprite(key);
    if (!base) return null;
    if (!_nanoTelegraph[key]) {
      _nanoTelegraph[key] = makeSolidSilhouette(base, '#ffe26a');
    }
    return _nanoTelegraph[key] || null;
  }

  function getTintedNanoSprite(key, biomeId, pal) {
    var base = getNanoSprite(key);
    if (!base) return null;
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return base;
    var p = pal || resolveBiomePalette(biomeId);
    var washCol = (p && (p.skyBot || p.accent)) || '#263048';
    var rimCol = (p && p.stoneHi) || '#7c8ba8';
    var cacheKey = key + '|' + (biomeId || 'default') + '|' + washCol + '|' + rimCol;
    if (_nanoTintedCache[cacheKey]) return _nanoTintedCache[cacheKey];

    var w = base.naturalWidth || base.width || 0;
    var h = base.naturalHeight || base.height || 0;
    if (w <= 0 || h <= 0) return base;

    var c = document.createElement('canvas');
    if (!c) return base;
    c.width = w;
    c.height = h;
    var cx = c.getContext && c.getContext('2d');
    if (!cx) return base;
    cx.imageSmoothingEnabled = false;
    cx.drawImage(base, 0, 0, w, h);

    // 11% biome ambient color wash so every Nano sprite sits cohesively in biome lighting
    cx.globalCompositeOperation = 'source-atop';
    cx.fillStyle = washCol;
    cx.globalAlpha = 0.11;
    cx.fillRect(0, 0, w, h);

    // Subtle 1px top-facing rim highlight strip (upper silhouette catch-light)
    cx.fillStyle = rimCol;
    cx.globalAlpha = 0.18;
    cx.fillRect(0, 0, w, Math.max(2, Math.round(h * 0.14)));

    cx.globalAlpha = 1;
    cx.globalCompositeOperation = 'source-over';
    _nanoTintedCache[cacheKey] = c;
    return c;
  }

  function getColoredSilhouette(cacheKey, spr, color) {
    if (!spr || !color) return null;
    var k = String(cacheKey) + '|' + String(color);
    if (_silhouetteCache[k]) return _silhouetteCache[k];
    var sil = makeSolidSilhouette(spr, color);
    if (sil) _silhouetteCache[k] = sil;
    return sil;
  }

  function getDungeonBg() {
    return getNanoSprite('dungeon_bg');
  }

  function getBiomeBg(biomeId) {
    var b = String(biomeId || '').toLowerCase();
    var key = 'dungeon_bg';
    if (b === 'great_armory' || b === 'transition_room' || b === 'passage') {
      key = 'bg_armory';
    } else if (b === 'flooded_foundry' || b === 'boss_crucible_maw') {
      key = 'bg_foundry';
    } else if (b === 'clockwork_belfry' || b === 'boss_tolling_belfry' || b === 'boss_astrolabe_sovereign') {
      key = 'bg_belfry';
    } else if (b === 'iron_edict_sanctum' || b === 'astral_bell_heart' || b === 'boss_edict_champion' || b === 'boss_astral_bell_heart') {
      key = 'bg_sanctum';
    }
    return getNanoSprite(key) || getNanoSprite('dungeon_bg');
  }

  function getHeroSwordCanvas(metalPalette) {
    var img = getNanoSprite('hero_sword');
    if (!img) return null;
    var metal = resolveMetal(metalPalette);
    var mId = metal.id || 'steel';
    if (mId === 'steel' || mId === 'forged_steel') return img;
    if (_tintedHeroCache[mId]) return _tintedHeroCache[mId];
    if (typeof document === 'undefined' || !document.createElement) return img;
    var w = img.naturalWidth || img.width || 0;
    var h = img.naturalHeight || img.height || 0;
    if (w <= 0 || h <= 0) return img;
    var c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    var cx = c.getContext('2d');
    cx.imageSmoothingEnabled = false;
    cx.drawImage(img, 0, 0, w, h);
    // Apply subtle metal patina tint onto the blade without muddying dark outlines
    cx.globalCompositeOperation = 'source-atop';
    cx.fillStyle = metal.base || '#c2d0e2';
    cx.globalAlpha = 0.28;
    cx.fillRect(0, 0, c.width, Math.round(c.height * 0.72));
    cx.globalAlpha = 1;
    cx.globalCompositeOperation = 'source-over';
    _tintedHeroCache[mId] = c;
    return c;
  }

  // Kick off async preloading automatically in browser environments
  preloadNanoSprites();

  // --------------------------------------------------------------------------
  // PUBLIC MODULE EXPORT (window.REV.PixelAtlas)
  // --------------------------------------------------------------------------
  var PixelAtlas = {
    OUTLINE: OUTLINE,
    SWORD_PIVOT: { x: SWORD_PIVOT_X, y: SWORD_PIVOT_Y, w: SWORD_W, h: SWORD_H },
    NANO_MANIFEST: NANO_MANIFEST,
    makeSprite: makeSprite,
    drawMatrix: drawMatrix,
    addOutline: addOutline,
    getBiomeTiles: getBiomeTiles,
    getSwordSprite: getSwordSprite,
    getHeroSwordCanvas: getHeroSwordCanvas,
    getEnemySprite: getEnemySprite,
    getBossSprite: getBossSprite,
    getPropSprite: getPropSprite,
    getNanoSprite: getNanoSprite,
    getNanoWhite: getNanoWhite,
    getNanoTelegraph: getNanoTelegraph,
    getTintedNanoSprite: getTintedNanoSprite,
    getColoredSilhouette: getColoredSilhouette,
    bakeNanoSpritePack: bakeNanoSpritePack,
    getDungeonBg: getDungeonBg,
    getBiomeBg: getBiomeBg,
    preloadNanoSprites: preloadNanoSprites,
    drawPixelText: drawPixelText,
    measurePixelText: measurePixelText,
    clearCache: clearCache
  };

  root.REV.PixelAtlas = PixelAtlas;
})();
