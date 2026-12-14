#!/usr/bin/env node
// Plugin icons: assets/icons/icon.png (512), login.png and error.png (196, the key's status images).
//   node tools/gen-icons.mjs        (needs `make deps` first)
import { fileURLToPath } from 'url';
import path from 'path';
import { mascot, ICON_BG } from './mascot.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN = path.join(ROOT, 'com.narlei.muse.avatar.ulanziPlugin');
const OUT = path.join(PLUGIN, 'assets/icons');
const { chromium } = await import(path.join(PLUGIN, 'node_modules/playwright-core/index.mjs'));

const glyph = (state) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="100%" height="100%">${ICON_BG()}${mascot(state)}</svg>`;

const page = (size, state, pill) => `<!doctype html><html><body style="margin:0;background:transparent">
<div style="position:relative;width:${size}px;height:${size}px">${glyph(state)}
${pill ? `<div style="position:absolute;inset:0;background:rgba(0,0,0,.5);border-radius:${size * 0.22}px"></div>
<div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);background:${pill.color};color:#fff;
  font:700 ${Math.round(size * 0.16)}px -apple-system,'Helvetica Neue',Arial,sans-serif;padding:${size * 0.03}px ${size * 0.08}px;
  border-radius:${size * 0.06}px;white-space:nowrap">${pill.text}</div>` : ''}
</div></body></html>`;

const browser = await chromium.launch({ channel: 'chrome' });
const p = await (await browser.newContext({ deviceScaleFactor: 1 })).newPage();
for (const [file, size, state, pill] of [
  ['icon.png', 512, 'thinking', null],
  ['login.png', 196, 'idle', { text: 'Log in', color: '#2f6fe4' }],
  ['error.png', 196, 'idle', { text: 'Error', color: '#d93a3a' }],
]) {
  await p.setViewportSize({ width: size, height: size });
  await p.setContent(page(size, state, pill));
  await p.screenshot({ path: path.join(OUT, file), omitBackground: true });
  console.log(`wrote assets/icons/${file}`);
}
await browser.close();
