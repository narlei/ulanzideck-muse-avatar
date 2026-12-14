// The plugin mascot, drawn in a 512×512 box. Used by gen-icons.mjs (plugin icons) and
// gen-banners.mjs (store art). A neutral stand-in: never Meta's avatar art.
// state: idle | thinking | waiting | replying. `p` prefixes the SVG ids so several fit in one SVG.
export function mascot(state = 'thinking', p = 'm') {
  const ink = '#1c1446';
  const head = 'M64 330 C64 206 142 136 232 136 C322 136 400 206 400 330 C400 418 340 456 232 456 C124 456 64 418 64 330 Z';
  const look = state === 'thinking' ? [12, -18] : state === 'waiting' ? [0, -10] : [0, 4];
  let s = `<defs>
    <linearGradient id="${p}h" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff8ad6"/><stop offset=".5" stop-color="#8f6bff"/><stop offset="1" stop-color="#3f8cff"/></linearGradient>
    <filter id="${p}g" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="28"/></filter>
  </defs>
  <path d="${head}" fill="#7d5cff" opacity=".55" filter="url(#${p}g)"/>
  <path d="${head}" fill="url(#${p}h)"/>
  <ellipse cx="150" cy="212" rx="52" ry="24" fill="#fff" opacity=".3" transform="rotate(-35 150 212)"/>
  <ellipse cx="140" cy="360" rx="24" ry="13" fill="#ff5fa8" opacity=".45"/>
  <ellipse cx="324" cy="360" rx="24" ry="13" fill="#ff5fa8" opacity=".45"/>`;

  if (state === 'replying') {
    // happy closed eyes
    for (const x of [180, 284]) s += `<path d="M${x - 30} 306 Q${x} 270 ${x + 30} 306" fill="none" stroke="${ink}" stroke-width="16" stroke-linecap="round"/>`;
  } else {
    for (const x of [180, 284]) {
      s += `<ellipse cx="${x}" cy="300" rx="36" ry="46" fill="#fff"/>`
        + `<circle cx="${x + look[0]}" cy="${300 + look[1]}" r="21" fill="${ink}"/>`
        + `<circle cx="${x + look[0] - 7}" cy="${300 + look[1] - 8}" r="6" fill="#fff"/>`;
    }
  }

  if (state === 'idle') s += `<path d="M212 378 Q232 398 252 378" fill="none" stroke="${ink}" stroke-width="13" stroke-linecap="round"/>`;
  if (state === 'thinking') s += `<ellipse cx="236" cy="386" rx="14" ry="11" fill="${ink}"/>`;
  if (state === 'waiting') s += `<path d="M214 386 H254" stroke="${ink}" stroke-width="13" stroke-linecap="round"/>`;
  if (state === 'replying') s += `<path d="M204 368 H264 Q262 408 234 408 Q206 408 204 368 Z" fill="${ink}"/>`;

  // what Muse is doing, top right: thought dots / typing bubble / reply bubble
  if (state === 'thinking') {
    s += `<circle cx="366" cy="166" r="13" fill="#fff" opacity=".55"/><circle cx="400" cy="128" r="19" fill="#fff" opacity=".78"/><circle cx="440" cy="86" r="25" fill="#fff"/>`;
  } else if (state === 'waiting' || state === 'replying') {
    s += `<rect x="330" y="70" width="136" height="70" rx="35" fill="#fff"/><path d="M350 132 L336 162 L372 138 Z" fill="#fff"/>`;
    s += state === 'waiting'
      ? [366, 398, 430].map((x, i) => `<circle cx="${x}" cy="105" r="10" fill="${ink}" opacity="${1 - i * 0.25}"/>`).join('')
      : `<rect x="358" y="92" width="80" height="11" rx="5.5" fill="${ink}"/><rect x="358" y="110" width="52" height="11" rx="5.5" fill="${ink}" opacity=".6"/>`;
  }
  return s;
}

export const ICON_BG = (p = 'b') => `<defs><radialGradient id="${p}" cx=".3" cy=".22" r=".9"><stop offset="0" stop-color="#2b2456"/><stop offset="1" stop-color="#0e0f1c"/></radialGradient></defs>`
  + `<rect width="512" height="512" rx="112" fill="url(#${p})"/>`;
