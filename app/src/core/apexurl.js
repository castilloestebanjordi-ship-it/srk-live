'use strict';
// Enlaces de live timing de Apex Timing. Hay dos formas y las dos sirven igual (config.js + WebSocket):
//   https://live.apex-timing.com/<circuito>/                       (Osona, Vendrell…)
//   https://www.apex-timing.com/live-timing/<circuito>/index.html   (Ariza…)
// Se acepta el enlace tal como lo copias del navegador (con index.html, ?…, #… o sin https) y se deja en la
// carpeta del circuito, que es donde está javascript/config.js.
const RX = [
  /^(?:https?:\/\/)?(live\.apex-timing\.com)\/([a-z0-9_.-]+)/i,
  /^(?:https?:\/\/)?((?:www\.)?apex-timing\.com)\/live-timing\/([a-z0-9_.-]+)/i,
];

function parseLiveUrl(input) {
  const u = String(input || '').trim().replace(/[#?].*$/, '');
  for (const rx of RX) {
    const m = u.match(rx);
    if (m && !/\.html?$/i.test(m[2])) {
      const host = m[1].toLowerCase();
      const slug = m[2].toLowerCase();
      const base = host === 'live.apex-timing.com'
        ? `https://live.apex-timing.com/${slug}/`
        : `https://www.apex-timing.com/live-timing/${slug}/`;
      return { slug, base };
    }
  }
  return null;
}

// Carpeta base para pedir config.js. Si no es un enlace de Apex conocido, se usa tal cual (sin el fichero final).
function liveBase(input) {
  const p = parseLiveUrl(input);
  if (p) return p.base;
  let u = String(input || '').trim().replace(/[#?].*$/, '');
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  u = u.replace(/\/[^/]*\.html?$/i, '/');
  return u.endsWith('/') ? u : u + '/';
}

module.exports = { parseLiveUrl, liveBase };
