'use strict';
// Convierte las sesiones reales (Sportity) de un Open Sprint en mensajes como los del live timing de Apex,
// para repetir el evento entero en la app (escritorio o móvil) como si fuera en directo.
const path = require('path');
const { gridHtml, fmtLap } = require('../src/core/sim');
const S = require(path.join(__dirname, 'data/osona-2026-sesiones.json'));
const G = require(path.join(__dirname, 'data/osona-2026-parrillas.json'));
const { driverKey } = require('../src/core/names');

function sessionsOf(e) {
  const ss = S.filter(s => s.e === e && !(s.e === 4 && s.idx >= 130) && s.date && s.time);
  return ss.filter(s => !(s.kind === 'res' && ss.some(x => x.kind === 'laps' && x.time === s.time))).sort((a, b) => a.time.localeCompare(b.time));
}
// Para un vuelta a vuelta, el orden de salida no está: se usa el resultado de la sesión anterior del mismo
// grupo si existe, y si no el propio resultado.
function buildEvent(e) {
  const ss = sessionsOf(e);
  const msgs = []; let rid = 100;
  for (const s of ss) {
    const [hh, mm] = s.time.split(':').map(Number);
    const [d, mo, y] = s.date.split('/').map(Number);
    let clock = Date.UTC(y, mo - 1, d, hh - 1, mm) ;
    const title2 = s.title.replace(/\s+\d{2}\/\d{2}\/\d{4}.*$/, '').replace(/^.*? - (?=[^-]*$)/, '').trim() || s.title;
    const title1 = s.title.split(' - ')[0].trim();
    const isQ = /qualif|entrenament|quali/i.test(s.title);
    let rows = s.drivers.map(dr => ({ rid: 'r' + (rid++), kart: dr.kart, name: dr.name, dr }));
    // parrilla real si está publicada (y completa); si no, el orden del resultado no se usa como parrilla
    const code = (s.title.match(/\(([^)]+)\)/) || [])[1];
    const g = code && G.find(x => x.e === e && x.code === code && x.grid.length >= 0.8 * rows.length);
    s.realGrid = !!g;
    if (g) { const pos = {}; g.grid.forEach((x, i) => { pos[driverKey(x.name)] = i; pos['#' + x.kart] = pos['#' + x.kart] != null ? pos['#' + x.kart] : i; });
      rows = rows.slice().sort((a, b) => (pos[driverKey(a.name)] != null ? pos[driverKey(a.name)] : pos['#' + a.kart] != null ? pos['#' + a.kart] : 99) - (pos[driverKey(b.name)] != null ? pos[driverKey(b.name)] : pos['#' + b.kart] != null ? pos['#' + b.kart] : 99)); }
    msgs.push([clock, `init|${isQ ? 'p' : 'r'}|\ntitle1||${title1}\ntitle2||${title2}\ntrack||Circuit Osona\ndyn1|text|\ngrid||${gridHtml(rows)}\n`]);
    clock += 60e3;
    msgs.push([clock - 1000, 'light|lg|\n']);
    s.startTs = clock - 1000;
    const ev = [];
    for (const r of rows) {
      const laps = s.kind === 'laps' ? r.dr.laps : (r.dr.best ? [r.dr.best + 3, r.dr.best] : []);
      let t = clock;
      laps.forEach((lt, i) => { t += lt * 1000; ev.push({ t, r, n: i + 1, lt }); });
    }
    ev.sort((a, b) => a.t - b.t);
    const best = {}, done = {}, tot = {};
    for (const x of ev) {
      best[x.r.rid] = Math.min(best[x.r.rid] || 1e9, x.lt); done[x.r.rid] = x.n; tot[x.r.rid] = x.t;
      let m = `${x.r.rid}c5|${best[x.r.rid] === x.lt ? 'ti' : 'tn'}|${fmtLap(x.lt)}\n${x.r.rid}c8|in|${x.n}\n`;
      if (best[x.r.rid] === x.lt) m += `${x.r.rid}c6|ib|${fmtLap(x.lt)}\n`;
      msgs.push([x.t, m]);
      const order = rows.slice().sort((a, b) => isQ ? (best[a.rid] || 1e9) - (best[b.rid] || 1e9) : ((done[b.rid] || 0) - (done[a.rid] || 0)) || ((tot[a.rid] || 0) - (tot[b.rid] || 0)));
      msgs.push([x.t + 10, order.map((r, i) => `${r.rid}c2||${i + 1}\n${r.rid}|#|${i + 1}`).join('\n') + '\n']);
    }
    const tEnd = ev.length ? ev[ev.length - 1].t + 2000 : clock + 300e3;
    msgs.push([tEnd, 'light|lf|\n']);
  }
  msgs.sort((a, b) => a[0] - b[0]);
  return { msgs, sessions: ss };
}
module.exports = { buildEvent, sessionsOf };
