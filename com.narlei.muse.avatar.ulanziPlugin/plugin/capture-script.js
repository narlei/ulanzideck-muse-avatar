/**
 * Runs INSIDE the Muse web page (injected with Playwright's addInitScript on every navigation).
 * It must be self-contained: Playwright serializes this function and nothing from the
 * surrounding module is available at runtime.
 *
 * What it does:
 *   - Finds the avatar <video> (the page swaps it between the idle and thinking clips).
 *   - Draws the current video frame, plus the status caption under the avatar, into a square
 *     canvas and sends it to Node as a data URL.
 *   - Opens whichever thread Muse is busy with: the page only animates the avatar for the open one.
 *   - Reports status changes (loading, live, no-avatar) and every video swap.
 *
 * Communication with Node goes through window.__museBridge (a Playwright exposeBinding).
 */
export function museCapturePageScript() {
  // addInitScript also runs in every iframe (tracking pixels, facebook.com login proxies). Those would
  // report "no-avatar" and flip the button to Login while the top page is live.
  if (window.top !== window || window.__museCapture) return;

  // Data attributes only: aria-labels are translated ("Avatar Muse" in pt-BR).
  // During a swap the avatar holds two <video>s; the one in slot "current" is the one on screen.
  const VIDEO_SELECTORS = [
    '[data-hatch-status-sidebar-avatar] video[data-hatch-avatar-slot="current"]',
    '[data-hatch-status-sidebar-avatar] video',
    '[data-hatch-avatar-interaction] video',
    '.hatch-muse-charm-media video',
  ];
  const ROOT_SELECTOR = '[data-hatch-status-sidebar-avatar] [data-hatch-avatar-interaction], [data-hatch-avatar-interaction]';
  const BUBBLE_SELECTOR = '[data-hatch-avatar-accessory="status-sidebar-bubble"]';
  const THREAD_ROW_SELECTOR = '[data-testid="hatch-thread-row"]';
  // What a thread row's time label says right after a message ("agora mesmo", "just now").
  // ponytail: fixed list + Intl's word for "now"; add a locale here if thread following misses it.
  const NOW_WORDS = new Set(['now', 'just now', 'agora', 'agora mesmo', 'ahora', 'ahora mismo', 'justo ahora',
    'à l’instant', "à l'instant", 'maintenant', 'jetzt', 'gerade eben', 'gerade', 'ora', 'adesso', 'proprio ora']);
  const NO_AVATAR_AFTER_MS = 25000;

  let cfg = { fps: 10, size: 196, running: true, format: 'image/png', quality: 0.85 };
  let timer = null;
  let lastSrc = null;
  let lastFrame = null;
  let lastStatus = null;
  let lastDomSignature = null;
  let lastSeenAvatarAt = Date.now();
  let tainted = false;
  let lastCaption = null;
  let lastThreadScan = 0;
  const rowWasNow = new Map(); // thread title -> its row showed "now" on the previous scan
  let threadsSeeded = false; // the thread list was scanned once, so a row missing from rowWasNow is new
  let intlNow = null;

  const canvas = document.createElement('canvas');
  const ctx2d = canvas.getContext('2d');

  function send(msg) {
    try {
      if (typeof window.__museBridge === 'function') return window.__museBridge(msg);
    } catch (_) { /* page is navigating away */ }
    return undefined;
  }

  function setStatus(status, extra) {
    if (status === lastStatus) return;
    lastStatus = status;
    send({ type: 'status', status, url: location.href, ...(extra || {}) });
  }

  function findVideo() {
    for (const sel of VIDEO_SELECTORS) {
      const v = document.querySelector(sel);
      if (v) return v;
    }
    return null;
  }

  // data-* attributes and classes of the avatar and a few ancestors. If the "thinking" state is
  // signalled by the DOM (not only by swapping the video), this is where it will show up.
  function domSignature(root) {
    const parts = [];
    let el = root;
    for (let depth = 0; el && depth < 4; depth++, el = el.parentElement) {
      const attrs = {};
      for (const a of el.attributes) {
        if (a.name.startsWith('data-') || a.name === 'class' || a.name === 'aria-label') attrs[a.name] = a.value;
      }
      parts.push(attrs);
    }
    return JSON.stringify(parts);
  }

  function isNowLabel(text) {
    const t = text.trim().toLowerCase();
    if (NOW_WORDS.has(t)) return true;
    if (intlNow === null) {
      try {
        intlNow = new Intl.RelativeTimeFormat(document.documentElement.lang || undefined, { numeric: 'auto' }).format(0, 'second').toLowerCase();
      } catch (_) { intlNow = ''; }
    }
    return !!intlNow && t === intlNow;
  }

  // Text under the avatar ("Muse está processando", "Muse Connected"...), without the avatar's name.
  function bubbleCaption() {
    const bubble = document.querySelector(BUBBLE_SELECTOR);
    if (!bubble) return '';
    const nameEl = bubble.querySelector('[data-hatch-speech-bubble-name-visible]');
    const name = nameEl ? nameEl.textContent.trim() : '';
    const lines = bubble.innerText.split('\n').map((s) => s.trim()).filter(Boolean);
    let text = lines.join(' ');
    if (name && text.startsWith(name)) text = text.slice(name.length).trim();
    else if (!name && lines.length > 1) text = lines.slice(1).join(' '); // name rendered on its own line
    return text;
  }

  // Ulanzi Studio does not render textData on data icons, so the caption is drawn into the frame.
  function drawCaption(text, size) {
    const band = Math.round(size * 0.22);
    ctx2d.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx2d.fillRect(0, size - band, size, band);
    const label = text.charAt(0).toUpperCase() + text.slice(1);
    let px = Math.round(band * 0.55);
    const font = () => `600 ${px}px -apple-system, "Helvetica Neue", Arial, sans-serif`;
    ctx2d.font = font();
    while (px > 10 && ctx2d.measureText(label).width > size - 12) { px--; ctx2d.font = font(); }
    ctx2d.fillStyle = '#fff';
    ctx2d.textAlign = 'center';
    ctx2d.textBaseline = 'middle';
    ctx2d.fillText(label, size / 2, size - band / 2);
  }

  // Muse only swaps the avatar video for the thread open in this tab. When another thread gets
  // activity (from any device), its row's time label turns into "now": open that thread.
  function followActiveThread() {
    let target = null;
    let sawRow = false;
    for (const row of document.querySelectorAll(THREAD_ROW_SELECTOR)) {
      if (row.querySelector('[data-testid="hatch-thread-channel-leading-icon"]')) continue; // Messenger/IG/WhatsApp mirrors
      sawRow = true;
      const title = (row.querySelector('span[title]') || row).textContent.trim();
      const when = [...row.children].filter((c) => c.tagName === 'SPAN').map((c) => c.textContent.trim()).join('');
      const isNow = isNowLabel(when);
      // Only on the transition into "now": several rows can stay "now" for a minute and must not ping-pong.
      // A row never seen before counts too (a new chat, or one renamed by Muse), except on the first scan.
      if (isNow && threadsSeeded && rowWasNow.get(title) !== true && !target && row.getAttribute('aria-current') !== 'page') target = { row, title };
      rowWasNow.set(title, isNow);
    }
    if (sawRow) threadsSeeded = true;
    if (!target) return;
    send({ type: 'follow', title: target.title, url: location.href });
    target.row.click();
  }

  function tick() {
    if (Date.now() - lastThreadScan > 1000) {
      lastThreadScan = Date.now();
      followActiveThread();
      const caption = bubbleCaption();
      if (caption !== lastCaption) {
        lastCaption = caption;
        send({ type: 'caption', text: caption });
      }
    }

    const video = findVideo();
    const root = document.querySelector(ROOT_SELECTOR);

    if (root) {
      const sig = domSignature(root);
      if (sig !== lastDomSignature) {
        lastDomSignature = sig;
        send({ type: 'dom', signature: JSON.parse(sig) });
      }
    }

    if (!video) {
      if (document.querySelector('[data-hatch-avatar-media-loading]')) {
        lastSeenAvatarAt = Date.now();
        setStatus('loading');
      } else if (Date.now() - lastSeenAvatarAt > NO_AVATAR_AFTER_MS) {
        // Usually means we are on a login page or the session expired.
        const hasPassword = !!document.querySelector('input[type="password"]');
        setStatus('no-avatar', { hasPasswordField: hasPassword, title: document.title });
      }
      return;
    }
    lastSeenAvatarAt = Date.now();

    const src = video.currentSrc || video.src || '';
    // Wait for metadata (readyState >= 1) so duration and size are known when reporting the swap.
    if (src !== lastSrc && video.readyState >= 1) {
      lastSrc = src;
      send({
        type: 'video',
        src,
        duration: video.duration,
        loop: video.loop,
        paused: video.paused,
        width: video.videoWidth,
        height: video.videoHeight,
      });
    }

    if (video.readyState < 2 || !video.videoWidth) return;
    setStatus('live');

    const size = cfg.size;
    if (canvas.width !== size) { canvas.width = size; canvas.height = size; }
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const side = Math.min(vw, vh);

    if (tainted) return;
    let data;
    try {
      ctx2d.drawImage(video, (vw - side) / 2, (vh - side) / 2, side, side, 0, 0, size, size);
      if (lastCaption) drawCaption(lastCaption, size);
      data = canvas.toDataURL(cfg.format, cfg.quality);
    } catch (err) {
      // Cross-origin video without CORS: the canvas cannot be read. Node falls back to screenshots.
      tainted = true;
      send({ type: 'tainted', message: String(err && err.message || err) });
      return;
    }
    if (data === lastFrame) return; // paused video: nothing new to send
    lastFrame = data;
    send({ type: 'frame', data });
  }

  function schedule() {
    clearInterval(timer);
    timer = null;
    if (cfg.running) timer = setInterval(tick, Math.max(30, Math.round(1000 / cfg.fps)));
  }

  window.__museCapture = {
    configure(next) {
      cfg = { ...cfg, ...(next || {}) };
      lastFrame = null; // force a fresh frame after any change
      schedule();
      return cfg;
    },
    // Downloads the video currently shown, as base64. Used by Node to keep a copy of each state.
    async grabVideo(src) {
      const res = await fetch(src);
      const blob = await res.blob();
      const buf = new Uint8Array(await blob.arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      return { type: blob.type, base64: btoa(bin) };
    },
    snapshot() {
      return { cfg, lastSrc, lastStatus, tainted, url: location.href };
    },
  };

  function boot() {
    Promise.resolve(send({ type: 'hello', url: location.href }))
      .then((remoteCfg) => window.__museCapture.configure(remoteCfg || {}))
      .catch(() => schedule());
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
}
