#!/usr/bin/env node
/**
 * Store art for Muse Avatar: resources/cover.png (1600×800), banner1.png and banner2.png (2400×1600).
 * Built as SVG, rasterized with the plugin's own playwright-core + Google Chrome.
 *
 *   node tools/gen-banners.mjs        (needs `make deps` first)
 *
 * Keys use a neutral stand-in character (no Meta art) with the caption band exactly as
 * plugin/capture-script.js draws it; the Log in / Error keys are the plugin's real icons.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN = path.join(ROOT, 'com.narlei.muse.avatar.ulanziPlugin');
const OUT = path.join(ROOT, 'resources');
const { chromium } = await import(path.join(PLUGIN, 'node_modules/playwright-core/index.mjs'));

const png = (f) => `data:image/png;base64,${readFileSync(path.join(PLUGIN, 'assets/icons', f)).toString('base64')}`;
const ICON = png('icon.png');
const LOGIN = png('login.png');
const ERROR = png('error.png');

const FONT = 'Helvetica Neue, Helvetica, Arial, sans-serif';
const WHITE = '#ffffff';
const MUTED = '#8b93a7';
const CARD = '#15181f';
const CARD_BORDER = 'rgba(255,255,255,0.07)';
const KEY_BG = '#0e0e12';

let uid = 0;
const id = () => `i${uid++}`;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function txt(s, x, y, size, { fill = WHITE, weight = 700, anchor = 'start', spacing = 0 } = {}) {
  const ls = spacing ? ` letter-spacing="${spacing}"` : '';
  return `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}"${ls}>${esc(s)}</text>`;
}

function bg(w, h) {
  const g = id();
  const glow = id();
  return `<defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0a0e1a"/><stop offset="1" stop-color="#0d1117"/></linearGradient>`
    + `<radialGradient id="${glow}" cx="0.14" cy="0.1" r="0.5"><stop offset="0" stop-color="rgba(46,86,170,0.38)"/><stop offset="1" stop-color="rgba(46,86,170,0)"/></radialGradient></defs>`
    + `<rect width="${w}" height="${h}" fill="url(#${g})"/><rect width="${w}" height="${h}" fill="url(#${glow})"/>`;
}

const headlineGradient = (gid) => `<defs><linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3ecf6b"/><stop offset="0.55" stop-color="#22d3ee"/><stop offset="1" stop-color="#4772fa"/></linearGradient></defs>`;
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>`;

function appIcon(x, y, size) {
  const clip = id();
  const glow = id();
  return `<defs><clipPath id="${clip}"><rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${size * 0.24}"/></clipPath>`
    + `<filter id="${glow}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="18"/></filter></defs>`
    + `<rect x="${x - 4}" y="${y - 4}" width="${size + 8}" height="${size + 8}" rx="${size * 0.28}" filter="url(#${glow})" fill="#3ecf6b" opacity="0.6"/>`
    + `<image href="${ICON}" x="${x}" y="${y}" width="${size}" height="${size}" clip-path="url(#${clip})"/>`;
}

function pills(x, y, labels, size = 28, gap = 18) {
  let cx = x;
  let out = '';
  for (const l of labels) {
    const padX = Math.round(size * 0.9);
    const w = Math.round(l.length * size * 0.56 + padX * 2);
    const h = Math.round(size * 1.9);
    out += `<rect x="${cx}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.10)" stroke-width="1"/>`
      + txt(l, cx + w / 2, y + h / 2 + size * 0.34, size, { fill: '#d3d8e3', weight: 600, anchor: 'middle' });
    cx += w + gap;
  }
  return out;
}

function check(x, y, label, accent, size = 40) {
  const box = size * 1.1;
  const by = y - box * 0.75;
  return `<rect x="${x}" y="${by}" width="${box}" height="${box}" rx="${box * 0.28}" fill="${accent}" fill-opacity="0.14" stroke="${accent}" stroke-width="2"/>`
    + `<path d="M ${x + box * 0.25} ${by + box * 0.52} L ${x + box * 0.44} ${by + box * 0.7} L ${x + box * 0.76} ${by + box * 0.3}" fill="none" stroke="${accent}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>`
    + txt(label, x + box + size * 0.5, y, size, { fill: '#e6e9f0', weight: 600 });
}

// Neutral stand-in for the user's Muse avatar. state: idle | thinking | waiting | replying
function character(x, y, s, state) {
  const g = id();
  const cx = x + s * 0.46;
  const cy = y + s * 0.4;
  const r = s * 0.19;
  const eyeDy = state === 'thinking' || state === 'waiting' ? -r * 0.28 : -r * 0.05;
  const eyeDx = state === 'thinking' ? r * 0.12 : 0;
  let out = `<defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a48bff"/><stop offset="1" stop-color="#5b8def"/></linearGradient></defs>`
    + `<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#${g})"/>`
    + `<path d="M ${cx - s * 0.3} ${y + s} C ${cx - s * 0.3} ${cy + r * 1.5} ${cx - s * 0.16} ${cy + r * 1.15} ${cx} ${cy + r * 1.15} C ${cx + s * 0.16} ${cy + r * 1.15} ${cx + s * 0.3} ${cy + r * 1.5} ${cx + s * 0.3} ${y + s} Z" fill="url(#${g})" opacity="0.92"/>`;
  for (const side of [-1, 1]) {
    out += `<ellipse cx="${cx + side * r * 0.38 + eyeDx}" cy="${cy + eyeDy}" rx="${r * 0.11}" ry="${r * 0.16}" fill="#1a1b2e"/>`;
  }
  if (state === 'idle') out += `<path d="M ${cx - r * 0.28} ${cy + r * 0.32} Q ${cx} ${cy + r * 0.58} ${cx + r * 0.28} ${cy + r * 0.32}" fill="none" stroke="#1a1b2e" stroke-width="${s * 0.014}" stroke-linecap="round"/>`;
  if (state === 'replying') out += `<ellipse cx="${cx}" cy="${cy + r * 0.42}" rx="${r * 0.18}" ry="${r * 0.14}" fill="#1a1b2e"/>`;
  if (state === 'thinking' || state === 'waiting') out += `<path d="M ${cx - r * 0.2} ${cy + r * 0.42} L ${cx + r * 0.2} ${cy + r * 0.42}" stroke="#1a1b2e" stroke-width="${s * 0.014}" stroke-linecap="round"/>`;
  if (state !== 'idle') {
    const bx = x + s * 0.64;
    const byy = y + s * 0.1;
    const bw = s * 0.3;
    const bh = s * 0.16;
    out += `<rect x="${bx}" y="${byy}" width="${bw}" height="${bh}" rx="${bh / 2}" fill="#2c2e37"/>`;
    if (state === 'replying') {
      out += `<rect x="${bx + bw * 0.18}" y="${byy + bh * 0.32}" width="${bw * 0.64}" height="${bh * 0.12}" rx="${bh * 0.06}" fill="#fff"/>`
        + `<rect x="${bx + bw * 0.18}" y="${byy + bh * 0.56}" width="${bw * 0.42}" height="${bh * 0.12}" rx="${bh * 0.06}" fill="#fff" opacity="0.7"/>`;
    } else {
      [0.28, 0.5, 0.72].forEach((f, i) => { out += `<circle cx="${bx + bw * f}" cy="${byy + bh / 2}" r="${bh * 0.13}" fill="#fff" opacity="${1 - i * 0.25}"/>`; });
    }
  }
  return out;
}

// Same band as capture-script.js drawCaption(): 22% high, black 60%, white 600, shrinks to fit.
function captionBand(x, y, s, text) {
  const band = s * 0.22;
  let px = band * 0.55;
  while (px > 10 && text.length * px * 0.55 > s - 12) px -= 1;
  return `<rect x="${x}" y="${y + s - band}" width="${s}" height="${band}" fill="rgba(0,0,0,0.6)"/>`
    + txt(text, x + s / 2, y + s - band / 2 + px * 0.35, px, { weight: 600, anchor: 'middle' });
}

// A deck key. key: { state, caption } | { image } | null (empty)
function deckKey(x, y, size, key, radius = 22) {
  const clip = id();
  const ix = x + 8;
  const iy = y + 8;
  const is = size - 16;
  let out = `<defs><clipPath id="${clip}"><rect x="${ix}" y="${iy}" width="${is}" height="${is}" rx="${radius - 6}"/></clipPath></defs>`
    + `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${radius}" fill="${KEY_BG}" stroke="rgba(255,255,255,0.05)" stroke-width="1"/>`;
  if (!key) return out;
  if (key.image) return out + `<image href="${key.image}" x="${ix}" y="${iy}" width="${is}" height="${is}" clip-path="url(#${clip})"/>`;
  const rg = id();
  return out + `<defs><radialGradient id="${rg}" cx="0.5" cy="0.35" r="0.8"><stop offset="0" stop-color="#22243a"/><stop offset="1" stop-color="#101118"/></radialGradient></defs>`
    + `<g clip-path="url(#${clip})"><rect x="${ix}" y="${iy}" width="${is}" height="${is}" fill="url(#${rg})"/>`
    + character(ix, iy, is, key.state) + captionBand(ix, iy, is, key.caption) + '</g>';
}

const KEYS = {
  idle: { state: 'idle', caption: 'Connected' },
  processing: { state: 'thinking', caption: 'Processing' },
  waiting: { state: 'waiting', caption: 'Waiting for reply' },
  replying: { state: 'replying', caption: 'Replying' },
  login: { image: LOGIN },
  error: { image: ERROR },
};

function cover() {
  const W = 1600;
  const H = 800;
  const gid = id();
  let s = bg(W, H) + headlineGradient(gid);
  s += appIcon(90, 150, 120);
  s += txt('Muse Avatar', 240, 210, 60, { weight: 800 });
  s += txt('UlanziDeck · macOS', 242, 250, 26, { fill: MUTED, weight: 600 });
  s += txt('See Muse think.', 90, 400, 88, { weight: 800 });
  s += txt('On your deck.', 90, 500, 88, { weight: 800, fill: `url(#${gid})` });
  s += txt('Your avatar, live on a key — from any device.', 92, 560, 32, { fill: '#aeb6c6', weight: 500 });
  s += pills(90, 610, ['Live avatar', 'Thinking clip', 'Any device']);

  const px = 900;
  const py = 190;
  const pw = 610;
  const ph = 430;
  s += `<rect x="${px}" y="${py}" width="${pw}" height="${ph}" rx="34" fill="#141414" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>`;
  s += txt('U · STUDIO', px + pw / 2, py + 60, 26, { fill: '#6b7180', weight: 700, anchor: 'middle', spacing: 8 });
  const k = 118;
  const gap = 24;
  const gx = px + 40;
  const gy = py + 90;
  [KEYS.processing, null, null, null].forEach((key, i) => { s += deckKey(gx + i * (k + gap), gy, k, key); });
  [null, null, null, null].forEach((key, i) => { s += deckKey(gx + i * (k + gap), gy + k + gap, k, key); });
  return svg(W, H, s);
}

function leftColumn(b, gid) {
  const lx = 130;
  let s = `<circle cx="${lx + 8}" cy="335" r="9" fill="${b.accent}"/>`
    + txt(b.eyebrow, lx + 34, 345, 32, { fill: '#9aa2b4', weight: 700, spacing: 6 })
    + txt(b.h1, lx, 500, 118, { weight: 800 })
    + txt(b.h2, lx, 630, 118, { weight: 800, fill: `url(#${gid})` });
  b.body.forEach((line, i) => { s += txt(line, lx, 770 + i * 58, 42, { fill: '#aeb6c6', weight: 500 }); });
  b.checks.forEach((c, i) => { s += check(lx, 1130 + i * 100, c, b.accent); });
  return s;
}

function banner1() {
  const gid = id();
  let s = bg(2400, 1600) + headlineGradient(gid);
  s += leftColumn({
    eyebrow: 'EVERY STATE ON THE KEY',
    accent: '#22d3ee',
    h1: 'Muse thinks.',
    h2: 'You see it.',
    body: ['The key plays your avatar’s own clips and', 'shows what Muse says it is doing right now.'],
    checks: ['Follows the chat Muse is busy with', 'Chats from your phone or the web', 'Press the key to open Muse'],
  }, gid);
  const cards = [
    { key: KEYS.idle, title: 'Idle', sub: 'connected', accent: '#4772fa' },
    { key: KEYS.processing, title: 'Processing', sub: 'thinking clip', accent: '#22d3ee' },
    { key: KEYS.waiting, title: 'Waiting', sub: 'for a reply', accent: '#e3b341' },
    { key: KEYS.replying, title: 'Replying', sub: 'answer on the way', accent: '#3ecf6b' },
    { key: KEYS.login, title: 'Log in', sub: 'first run', accent: '#4772fa' },
    { key: KEYS.error, title: 'Error', sub: 'press to retry', accent: '#e3434c' },
  ];
  const cw = 360;
  const ch = 500;
  cards.forEach((c, i) => {
    const cx = 1120 + (i % 3) * (cw + 44);
    const cy = 300 + Math.floor(i / 3) * (ch + 60);
    s += `<rect x="${cx}" y="${cy}" width="${cw}" height="${ch}" rx="30" fill="${CARD}" stroke="${CARD_BORDER}" stroke-width="1"/>`;
    s += `<rect x="${cx + 24}" y="${cy}" width="${cw - 48}" height="6" rx="3" fill="${c.accent}"/>`;
    s += deckKey(cx + (cw - 236) / 2, cy + 46, 236, c.key, 26);
    s += txt(c.title, cx + cw / 2, cy + 380, 40, { weight: 800, anchor: 'middle' });
    s += txt(c.sub, cx + cw / 2, cy + 428, 30, { fill: MUTED, weight: 600, anchor: 'middle' });
  });
  return svg(2400, 1600, s);
}

// Mirrors property-inspector/inspector.html: URL, FPS, Browser, Chrome + hint.
function banner2() {
  const gid = id();
  let s = bg(2400, 1600) + headlineGradient(gid);
  s += leftColumn({
    eyebrow: 'PRIVATE BY DESIGN',
    accent: '#3ecf6b',
    h1: 'Log in once.',
    h2: 'Stays local.',
    body: ['Your Muse login lives in a Chrome profile', 'used only by the plugin, on your Mac.'],
    checks: ['Sign-in window closes by itself', 'Hidden browser or visible window', 'Pauses when the key is off screen'],
  }, gid);

  const px = 1150;
  const py = 360;
  const pw = 1120;
  const ph = 880;
  s += `<rect x="${px}" y="${py}" width="${pw}" height="${ph}" rx="26" fill="#1e1f22" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>`;
  s += `<rect x="${px}" y="${py}" width="${pw}" height="70" rx="26" fill="#26272b"/><rect x="${px}" y="${py + 40}" width="${pw}" height="30" fill="#26272b"/>`;
  s += `<circle cx="${px + 34}" cy="${py + 35}" r="9" fill="#ff5f57"/><circle cx="${px + 64}" cy="${py + 35}" r="9" fill="#febc2e"/><circle cx="${px + 94}" cy="${py + 35}" r="9" fill="#28c840"/>`;
  s += txt('Muse Avatar', px + pw / 2, py + 44, 28, { fill: '#c9cdd6', weight: 600, anchor: 'middle' });

  const lx = px + 60;
  const cx = px + 400;
  const cw = pw - 460;
  const field = (fy, label, value, { focus = false, select = false, placeholder = false } = {}) => {
    let out = txt(label, lx, fy + 6, 30, { fill: '#c9cdd6', weight: 600 })
      + `<rect x="${cx}" y="${fy - 40}" width="${cw}" height="64" rx="10" fill="#18191b" stroke="${focus ? '#3ecf6b' : 'rgba(255,255,255,0.10)'}" stroke-width="${focus ? 2 : 1}"/>`
      + txt(value, cx + 24, fy + 3, 28, { fill: placeholder ? '#6b7180' : WHITE, weight: placeholder ? 500 : 600 });
    if (select) out += `<path d="M ${cx + cw - 44} ${fy - 16} l 14 16 l 14 -16" fill="none" stroke="#8b93a7" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
    return out;
  };
  s += field(py + 160, 'URL', 'https://muse.ai/');
  s += field(py + 270, 'FPS', '10', { select: true });
  const by = py + 380;
  s += field(by, 'Browser', 'Hidden', { select: true, focus: true });
  s += field(by + 270, 'Chrome', '(installed Google Chrome)', { placeholder: true });

  const dy = by + 44;
  const rowH = 74;
  const opts = [{ t: 'Hidden', sel: true }, { t: 'Visible window', sel: false }];
  s += `<rect x="${cx}" y="${dy}" width="${cw}" height="${opts.length * rowH + 20}" rx="12" fill="#0f1012" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>`;
  opts.forEach((o, i) => {
    const ry = dy + 10 + i * rowH;
    if (o.sel) {
      s += `<rect x="${cx + 8}" y="${ry}" width="${cw - 16}" height="${rowH - 8}" rx="8" fill="rgba(62,207,107,0.16)"/>`;
      s += `<path d="M ${cx + cw - 60} ${ry + rowH / 2 - 2} l 12 12 l 22 -24" fill="none" stroke="#3ecf6b" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
    s += txt(o.t, cx + 28, ry + rowH / 2 + 6, 27, { fill: o.sel ? '#e6ffe9' : '#cfd4e0', weight: o.sel ? 700 : 500 });
  });

  const hy = by + 400;
  s += txt('Button shows “Log in”? Press it: a Chrome window opens so you', lx, hy, 26, { fill: MUTED, weight: 500 });
  s += txt('can sign in to Muse. It closes once your avatar shows up.', lx, hy + 40, 26, { fill: MUTED, weight: 500 });
  return svg(2400, 1600, s);
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const page = await (await browser.newContext({ deviceScaleFactor: 1 })).newPage();
for (const [name, w, h, build] of [['cover', 1600, 800, cover], ['banner1', 2400, 1600, banner1], ['banner2', 2400, 1600, banner2]]) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<!doctype html><html><body style="margin:0;background:#0a0e1a">${build()}</body></html>`);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  console.log(`wrote resources/${name}.png (${w}×${h})`);
}
await browser.close();
