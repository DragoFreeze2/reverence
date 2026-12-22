#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const ARTIFACT_OUT = '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/f6f0c730-6c1d-46d7-97e7-b3d7bc288e38/reverence_playable.html';
const DIST_OUT = path.join(ROOT, 'dist', 'reverence_playable.html');

function readRequired(relPath) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) {
    throw new Error(`Missing required source file: ${full}`);
  }
  return fs.readFileSync(full, 'utf8');
}

function escapeInlineScript(js) {
  return js.replace(/<\/script>/gi, '<\\/script>');
}

function build() {
  let html = readRequired('index.html');
  const css = readRequired('css/style.css');

  const scripts = [
    'js/data.js',
    'js/pixel_sprites.js',
    'js/audio_render.js',
    'js/world_combat.js',
    'js/main.js'
  ];

  // Inline CSS
  const cssLinkRe = /<link\s+[^>]*href=["']css\/style\.css["'][^>]*>/i;
  if (!cssLinkRe.test(html)) {
    throw new Error('Could not find <link href="css/style.css"> in index.html');
  }
  html = html.replace(cssLinkRe, () => `<style>\n${css}\n</style>`);

  // Inline each JS file in exact order
  for (const rel of scripts) {
    const code = escapeInlineScript(readRequired(rel));
    const escapedRel = rel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const scriptRe = new RegExp(`<script\\s+[^>]*src=["']${escapedRel}["'][^>]*><\\/script>`, 'i');
    if (!scriptRe.test(html)) {
      throw new Error(`Could not find <script src="${rel}"></script> in index.html`);
    }
    html = html.replace(scriptRe, () => `<script>\n${code}\n</script>`);
  }

  // Inline image assets as base64 data URIs for zero-dependency offline play
  const imageAssets = [
    { rel: 'assets/title_bg.jpg', mime: 'image/jpeg' },
    { rel: 'assets/logo.png', mime: 'image/png' },
    { rel: 'assets/logo.jpg', mime: 'image/jpeg' },
    { rel: 'assets/icon-512.png', mime: 'image/png' },
    { rel: 'assets/apple-touch-icon.png', mime: 'image/png' }
  ];
  for (const img of imageAssets) {
    const full = path.join(ROOT, img.rel);
    if (fs.existsSync(full)) {
      const b64 = fs.readFileSync(full).toString('base64');
      const dataUri = `data:${img.mime};base64,${b64}`;
      html = html.split(`../${img.rel}`).join(dataUri);
      html = html.split(img.rel).join(dataUri);
    }
  }

  // Write both output targets
  for (const outPath of [DIST_OUT, ARTIFACT_OUT]) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, html, 'utf8');
  }

  const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
  console.log(`[build_singlefile] Built REVERENCE single-file HTML (${kb} KB):`);
  console.log(`  - ${DIST_OUT}`);
  console.log(`  - ${ARTIFACT_OUT}`);
}

try {
  build();
} catch (err) {
  console.error('[build_singlefile] ERROR:', err.message);
  process.exit(1);
}
