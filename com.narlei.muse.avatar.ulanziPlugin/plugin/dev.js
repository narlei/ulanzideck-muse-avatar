/**
 * Runs only the Muse side, without Ulanzi Studio. Good for logging in, checking that capture works
 * and mapping the avatar states.
 *
 *   node plugin/dev.js --login            opens a visible window to log in (close it when done)
 *   node plugin/dev.js                    headless capture; logs every state change
 *   node plugin/dev.js --visible          same, with the window visible
 *   node plugin/dev.js --url=https://...  another start page
 *   node plugin/dev.js --chrome=/path     another Chrome/Chromium executable
 *
 * The latest frame is written to <data dir>/last-frame.png every second, and each different avatar
 * video is saved once in <data dir>/videos/.
 */
import os from 'os';
import path from 'path';
import { promises as fs } from 'fs';
import { MuseBrowser } from './muse-browser.js';

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const [k, v] = a.replace(/^--/, '').split('=');
  return [k, v === undefined ? true : v];
}));

const dataDir = process.env.MUSE_AVATAR_DATA_DIR || path.join(os.homedir(), '.muse-avatar-ulanzi');
const browser = new MuseBrowser({
  dataDir,
  url: args.url || 'https://muse.ai/',
  fps: Number(args.fps || 10),
  mode: args.visible || args.login ? 'visible' : 'headless',
  executablePath: args.chrome || '',
  saveVideos: true,
});

const t0 = Date.now();
const ts = () => `+${((Date.now() - t0) / 1000).toFixed(1)}s`;
let frames = 0;
let lastFrame = null;

browser.on('log', (l) => console.log(ts(), '[browser]', l));
browser.on('status', (s) => console.log(ts(), '[status]', s.status, s.message || '', s.url || ''));
browser.on('video', (v) => console.log(ts(), '[VIDEO]', v.file || v.src, `duration=${v.duration}`, `loop=${v.loop}`, v.isNew ? '<< NEW STATE' : ''));
browser.on('dom', (d) => console.log(ts(), '[dom]', JSON.stringify(d.signature)));
browser.on('caption', (t) => console.log(ts(), '[caption]', t));
browser.on('frame', (data) => { frames++; lastFrame = data; });

setInterval(async () => {
  if (!lastFrame) return;
  const b64 = lastFrame.split(',')[1];
  await fs.writeFile(path.join(dataDir, 'last-frame.png'), Buffer.from(b64, 'base64')).catch(() => {});
}, 1000);

setInterval(() => {
  console.log(ts(), `[fps] ${frames} frames in the last 5s`);
  frames = 0;
}, 5000);

console.log(`data dir: ${dataDir}`);
if (args.login) {
  console.log('Log in to Muse in the window that opened. It closes by itself once the avatar shows up, and capture goes on headless.');
  browser.opts.mode = 'headless';
  browser.openLogin();
} else {
  browser.start();
}

const quit = async () => {
  await browser.stop();
  process.exit(0);
};
process.on('SIGINT', quit);
process.on('SIGTERM', quit);
