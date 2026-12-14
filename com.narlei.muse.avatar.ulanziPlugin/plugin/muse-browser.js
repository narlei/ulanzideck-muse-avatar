import { EventEmitter } from 'events';
import { promises as fs } from 'fs';
import path from 'path';
import crypto from 'crypto';
import { chromium } from 'playwright-core';
import { museCapturePageScript } from './capture-script.js';

const LOGIN_SETTLE_MS = 4000;
const RESTART_BACKOFF_MS = [2000, 5000, 15000, 30000, 60000];

/**
 * Keeps one Chrome instance (persistent profile, so the Muse login survives restarts) with the
 * Muse page open, and turns the avatar into a stream of frames.
 *
 * Events:
 *   frame  (dataUrl)                 new square frame of the avatar
 *   status ({ status, ... })         loading | live | no-avatar | login | starting | stopped | error
 *   video  ({ src, duration, file }) the page swapped the avatar video (state change)
 *   dom    ({ signature })           data-* / class attributes around the avatar changed
 *   caption (text)                   status text under the avatar ("is thinking", "Connected"...)
 *   log    (line)
 */
export class MuseBrowser extends EventEmitter {
  constructor(options) {
    super();
    this.opts = {
      url: 'https://muse.ai/',
      fps: 10,
      size: 196,
      mode: 'headless', // headless | visible
      executablePath: '',
      saveVideos: false, // keep a copy of every avatar clip (dev.js turns it on to map states)
      ...options,
    };
    this.context = null;
    this.page = null;
    this.capturing = true;
    this.currentMode = null;
    this.loginMode = false;
    this.stopping = false;
    this.restartAttempt = 0;
    this.screenshotTimer = null;
    this.savedVideos = new Map(); // sha1 -> file name
    this.lastStatus = 'stopped';
    this.queue = Promise.resolve(); // serializes start/stop
  }

  get profileDir() { return path.join(this.opts.dataDir, 'chrome-profile'); }
  get videosDir() { return path.join(this.opts.dataDir, 'videos'); }

  log(...args) { this.emit('log', args.join(' ')); }

  setStatus(status, extra = {}) {
    this.lastStatus = status;
    this.emit('status', { status, ...extra });
  }

  /** Apply new settings. Restarts Chrome only when something that needs a relaunch changed. */
  async configure(next) {
    const before = this.opts;
    this.opts = { ...this.opts, ...next };
    const relaunch = ['url', 'mode', 'executablePath'].some((k) => next[k] !== undefined && next[k] !== before[k]);
    if (relaunch && this.context && !this.loginMode) return this.restart();
    await this.pushPageConfig();
  }

  setCapturing(on) {
    this.capturing = !!on;
    this.pushPageConfig().catch(() => {});
  }

  pageConfig() {
    return { fps: this.opts.fps, size: this.opts.size, running: this.capturing };
  }

  async pushPageConfig() {
    if (!this.page) return;
    try {
      await this.page.evaluate((cfg) => window.__museCapture && window.__museCapture.configure(cfg), this.pageConfig());
    } catch (_) { /* page navigating; the init script asks again on load */ }
  }

  start(mode = this.opts.mode) {
    this.queue = this.queue.then(() => this._start(mode)).catch((err) => this._fail(err));
    return this.queue;
  }

  stop() {
    this.queue = this.queue.then(() => this._stop());
    return this.queue;
  }

  restart(mode) {
    this.queue = this.queue
      .then(() => this._stop())
      .then(() => this._start(mode || this.opts.mode))
      .catch((err) => this._fail(err));
    return this.queue;
  }

  /** Opens a visible window so the user can log in. Goes back to the configured mode afterwards. */
  openLogin() {
    this.loginMode = true;
    this.setStatus('login');
    return this.restart('visible');
  }

  async _start(mode) {
    if (this.context) return;
    this.stopping = false;
    this.currentMode = mode;
    this.setStatus('starting', { mode });
    await fs.mkdir(this.profileDir, { recursive: true });

    const headless = mode === 'headless';
    const launchOptions = {
      headless,
      viewport: headless ? { width: 1280, height: 860 } : null,
      ignoreDefaultArgs: ['--enable-automation'],
      args: [
        '--autoplay-policy=no-user-gesture-required',
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
        '--disable-backgrounding-occluded-windows',
        '--disable-blink-features=AutomationControlled',
        '--mute-audio',
        ...(headless ? [] : ['--window-size=1200,900']),
      ],
    };
    if (this.opts.executablePath) launchOptions.executablePath = this.opts.executablePath;
    else launchOptions.channel = 'chrome';

    this.log(`launching Chrome (${mode}) profile=${this.profileDir}`);
    try {
      this.context = await chromium.launchPersistentContext(this.profileDir, launchOptions);
    } catch (err) {
      const msg = String(err && err.message || err);
      if (/executable doesn't exist|Chromium distribution 'chrome' is not found/i.test(msg)) {
        throw new Error('Google Chrome not found. Install Chrome or set the browser path in the button settings.');
      }
      if (/ProcessSingleton|profile.*in use|SingletonLock/i.test(msg)) {
        throw new Error('The plugin Chrome profile is already open in another process. Close that window and try again.');
      }
      throw err;
    }

    this.context.on('close', () => this._onContextClosed());
    await this.context.exposeBinding('__museBridge', (_source, msg) => this._onPageMessage(msg));
    await this.context.addInitScript(museCapturePageScript);

    this.page = this.context.pages()[0] || (await this.context.newPage());
    this.page.on('crash', () => { this.log('page crashed'); this.restart(); });

    if (headless) await this._hideHeadless(this.page);

    await this.page.goto(this.opts.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    this.log(`page open: ${this.page.url()}`);
  }

  // Headless Chrome announces itself as "HeadlessChrome" in the user agent. Use the normal one.
  async _hideHeadless(page) {
    try {
      const ua = await page.evaluate(() => navigator.userAgent);
      if (!ua.includes('HeadlessChrome')) return;
      const cdp = await this.context.newCDPSession(page);
      await cdp.send('Emulation.setUserAgentOverride', { userAgent: ua.replace('HeadlessChrome', 'Chrome') });
    } catch (err) {
      this.log(`could not override user agent: ${err.message}`);
    }
  }

  async _stop() {
    this.stopping = true;
    this._stopScreenshotFallback();
    const ctx = this.context;
    this.context = null;
    this.page = null;
    if (ctx) {
      try { await ctx.close(); } catch (_) { /* already closed */ }
    }
    this.setStatus('stopped');
  }

  _onContextClosed() {
    if (this.stopping) return;
    this.context = null;
    this.page = null;
    this._stopScreenshotFallback();
    if (this.loginMode) {
      // The user closed the login window: go back to the normal mode and see if it worked.
      this.log('login window closed by the user');
      this.loginMode = false;
      this.start(this.opts.mode);
      return;
    }
    const delay = RESTART_BACKOFF_MS[Math.min(this.restartAttempt++, RESTART_BACKOFF_MS.length - 1)];
    this.log(`Chrome closed unexpectedly, restarting in ${delay} ms`);
    this.setStatus('error', { message: 'Chrome closed, restarting…' });
    setTimeout(() => { if (!this.context && !this.stopping) this.start(); }, delay);
  }

  _fail(err) {
    this.log(`error: ${err && err.stack || err}`);
    this.setStatus('error', { message: String(err && err.message || err) });
  }

  async _onPageMessage(msg) {
    if (!msg || typeof msg !== 'object') return undefined;
    switch (msg.type) {
      case 'hello':
        return this.pageConfig();
      case 'frame':
        this.restartAttempt = 0;
        this.emit('frame', msg.data);
        return undefined;
      case 'status':
        this.log(`status: ${msg.status} ${msg.url || ''}`);
        if (msg.status === 'live' && this.loginMode) this._finishLogin();
        // While the login window is open, keep reporting "login" to the buttons.
        if (!this.loginMode || msg.status === 'live') this.setStatus(msg.status, msg);
        return undefined;
      case 'video':
        await this._onVideo(msg);
        return undefined;
      case 'dom':
        this.emit('dom', msg);
        return undefined;
      case 'caption':
        this.emit('caption', msg.text || '');
        return undefined;
      case 'follow':
        this.log(`following active thread: ${msg.title}`);
        return undefined;
      case 'tainted':
        this.log(`canvas blocked (${msg.message}); switching to screenshots`);
        this._startScreenshotFallback();
        return undefined;
      default:
        return undefined;
    }
  }

  _finishLogin() {
    if (this._loginTimer) return;
    this.log('avatar visible in the login window, going back to normal mode');
    this._loginTimer = setTimeout(() => {
      this._loginTimer = null;
      this.loginMode = false;
      if (this.opts.mode !== 'visible') this.restart(this.opts.mode);
    }, LOGIN_SETTLE_MS);
  }

  async _onVideo(info) {
    const event = { ...info, file: null, isNew: false };
    if (this.opts.saveVideos && info.src && this.page) {
      try {
        const grabbed = await this.page.evaluate((src) => window.__museCapture.grabVideo(src), info.src);
        const buf = Buffer.from(grabbed.base64, 'base64');
        const hash = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 12);
        let file = this.savedVideos.get(hash);
        if (!file) {
          const ext = (grabbed.type.split('/')[1] || 'mp4').split(';')[0];
          file = `state-${hash}.${ext}`;
          await fs.mkdir(this.videosDir, { recursive: true });
          const full = path.join(this.videosDir, file);
          try { await fs.access(full); } catch { await fs.writeFile(full, buf); event.isNew = true; }
          this.savedVideos.set(hash, file);
        }
        event.file = file;
      } catch (err) {
        this.log(`could not save video: ${err.message}`);
      }
    }
    this.log(`video changed: ${event.file || info.src} duration=${info.duration} loop=${info.loop}${event.isNew ? ' (NEW)' : ''}`);
    this.emit('video', event);
  }

  // Fallback when the canvas cannot read the video: screenshot just the avatar element.
  _startScreenshotFallback() {
    if (this.screenshotTimer) return;
    const loop = async () => {
      if (!this.page) return;
      if (this.capturing) {
        try {
          const el = this.page.locator('[data-hatch-avatar-interaction]').first();
          const buf = await el.screenshot({ type: 'jpeg', quality: 80, timeout: 2000, animations: 'allow' });
          this.emit('frame', `data:image/jpeg;base64,${buf.toString('base64')}`);
        } catch (_) { /* element not there right now */ }
      }
      this.screenshotTimer = setTimeout(loop, Math.max(100, 1000 / this.opts.fps));
    };
    this.screenshotTimer = setTimeout(loop, 0);
  }

  _stopScreenshotFallback() {
    clearTimeout(this.screenshotTimer);
    this.screenshotTimer = null;
  }
}
