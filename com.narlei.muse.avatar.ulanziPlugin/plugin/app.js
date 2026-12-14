import os from 'os';
import path from 'path';
import { promises as fs, readFileSync, appendFileSync, statSync, renameSync, mkdirSync } from 'fs';
import { fileURLToPath } from 'url';
import UlanziApi from './ulanzi-api/index.js';
import { MuseBrowser } from './muse-browser.js';

const PLUGIN_UUID = 'com.narlei.muse.avatar';
const STOP_BROWSER_AFTER_MS = 60_000; // keep Chrome warm for a minute after the last button goes away

const PLUGIN_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Outside the plugin folder, so reinstalling the plugin keeps the login and the saved videos.
const DATA_DIR = process.env.MUSE_AVATAR_DATA_DIR || path.join(os.homedir(), '.muse-avatar-ulanzi');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const LOG_FILE = path.join(DATA_DIR, 'muse-avatar.log');

const DEFAULT_SETTINGS = {
  url: 'https://muse.ai/',
  fps: 10,
  mode: 'headless', // headless | visible
  executablePath: '',
};

mkdirSync(DATA_DIR, { recursive: true });

// ---------- logging ----------
function log(...args) {
  const line = `[${new Date().toISOString()}] ${args.join(' ')}`;
  console.log(line);
  try {
    if (statSync(LOG_FILE, { throwIfNoEntry: false })?.size > 2 * 1024 * 1024) renameSync(LOG_FILE, `${LOG_FILE}.1`);
    appendFileSync(LOG_FILE, `${line}\n`);
  } catch (_) { /* logging must never break the plugin */ }
}

// ---------- settings ----------
function loadSettings() {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(readFileSync(CONFIG_FILE, 'utf8')) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

async function saveSettings() {
  await fs.writeFile(CONFIG_FILE, JSON.stringify(settings, null, 2));
}

function sanitize(raw) {
  const out = {};
  if (typeof raw.url === 'string' && /^https?:\/\//.test(raw.url.trim())) out.url = raw.url.trim();
  if (raw.fps !== undefined && Number.isFinite(Number(raw.fps))) out.fps = Math.min(20, Math.max(1, Number(raw.fps)));
  if (raw.mode === 'headless' || raw.mode === 'visible') out.mode = raw.mode;
  if (typeof raw.executablePath === 'string') out.executablePath = raw.executablePath.trim();
  return out;
}

let settings = loadSettings();

// ---------- status icons ----------
function iconData(name) {
  try {
    return `data:image/png;base64,${readFileSync(path.join(PLUGIN_DIR, 'assets', 'icons', name)).toString('base64')}`;
  } catch {
    return null;
  }
}
const ICONS = {
  idle: iconData('icon.png'),
  login: iconData('login.png'),
  error: iconData('error.png'),
};

// ---------- buttons ----------
// Ulanzi Studio does not draw textData on data icons: every label is part of the image
// (status icons in assets/icons, the live caption drawn by capture-script.js).
/** context -> { active } */
const buttons = new Map();
let lastFrame = null;
let status = 'stopped';
let stopTimer = null;

function activeContexts() {
  return [...buttons.entries()].filter(([, b]) => b.active).map(([ctx]) => ctx);
}

function renderButton(context) {
  const icon = status === 'live' && lastFrame ? lastFrame
    : status === 'no-avatar' || status === 'login' ? ICONS.login
      : status === 'error' ? ICONS.error
        : lastFrame || ICONS.idle;
  if (icon) $UD.setBaseDataIcon(context, icon);
}

function renderAll() {
  for (const ctx of activeContexts()) renderButton(ctx);
}

function updateCapturing() {
  browser.setCapturing(activeContexts().length > 0);
}

function ensureBrowser() {
  clearTimeout(stopTimer);
  stopTimer = null;
  if (!browser.context && status !== 'starting') browser.start();
}

function scheduleStopIfUnused() {
  if (buttons.size > 0) return;
  clearTimeout(stopTimer);
  stopTimer = setTimeout(() => {
    if (buttons.size === 0) {
      log('no buttons left, closing Chrome');
      browser.stop();
    }
  }, STOP_BROWSER_AFTER_MS);
}

// ---------- browser ----------
const browser = new MuseBrowser({
  dataDir: DATA_DIR,
  url: settings.url,
  fps: settings.fps,
  mode: settings.mode,
  executablePath: settings.executablePath,
});

browser.on('log', (line) => log('[browser]', line));

browser.on('frame', (data) => {
  lastFrame = data;
  if (status !== 'live') return;
  for (const ctx of activeContexts()) $UD.setBaseDataIcon(ctx, data);
});

browser.on('status', (evt) => {
  status = evt.status;
  if (evt.status === 'error') log('status error:', evt.message || '');
  renderAll();
});

browser.on('video', (evt) => log(`[state] video=${evt.file || evt.src} duration=${evt.duration}`));
browser.on('caption', (text) => log('[caption]', text));

// ---------- Ulanzi ----------
const $UD = new UlanziApi();
$UD.connect(PLUGIN_UUID);

$UD.onConnected(() => log(`connected to Ulanzi Studio. data dir: ${DATA_DIR}`));

$UD.onClose(() => {
  log('connection to Ulanzi Studio closed, shutting down');
  shutdown();
});

$UD.onAdd((jsn) => {
  const ctx = jsn.context;
  if (!buttons.has(ctx)) buttons.set(ctx, { active: true });
  applySettings(jsn.param);
  ensureBrowser();
  updateCapturing();
  renderButton(ctx);
});

$UD.onSetActive((jsn) => {
  const b = buttons.get(jsn.context);
  if (!b) return;
  b.active = jsn.active === true || String(jsn.active) === 'true';
  updateCapturing();
  if (b.active) renderButton(jsn.context);
});

$UD.onClear((jsn) => {
  for (const item of jsn.param || []) buttons.delete(item.context);
  updateCapturing();
  scheduleStopIfUnused();
});

$UD.onRun((jsn) => {
  if (!buttons.has(jsn.context)) buttons.set(jsn.context, { active: true });
  if (status === 'live') {
    // Button press while the avatar is showing: open Muse in the default browser.
    $UD.openUrl(settings.url);
  } else if (status === 'error' && !browser.context) {
    browser.restart();
  } else {
    log('button pressed without avatar: opening login window');
    browser.openLogin();
  }
});

$UD.onParamFromApp((jsn) => applySettings(jsn.param));
$UD.onParamFromPlugin((jsn) => applySettings(jsn.param));

function applySettings(param) {
  if (!param || typeof param !== 'object' || Object.keys(param).length === 0) return;
  const next = sanitize(param);
  const changed = Object.keys(next).filter((k) => next[k] !== settings[k]);
  if (changed.length === 0) return;
  settings = { ...settings, ...next };
  log('settings changed:', changed.join(', '));
  saveSettings().catch((err) => log('could not save settings:', err.message));
  browser.configure({ url: settings.url, fps: settings.fps, mode: settings.mode, executablePath: settings.executablePath });
  renderAll();
}

let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  try { await browser.stop(); } finally { process.exit(0); }
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('unhandledRejection', (err) => log('unhandled rejection:', err && err.stack || err));
