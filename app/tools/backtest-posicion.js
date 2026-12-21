'use strict';
// ¿Acierta la «posición esperada»? Con las carreras reales que tienen la parrilla publicada: la app predice
// el orden de llegada justo antes de la salida y se compara con el resultado. Referencia: «llegan como salen».
const path = require('path');
const { buildEvent } = require('./replay-real');
const { EventController } = require('../src/core/event');
const { Ranking } = require('../src/core/ranking');
const R0 = require('../data/ranking_base.json');
function spearman(a, b) { const n = a.length; let d = 0; for (let i = 0; i < n; i++) d += (a[i] - b[i]) ** 2; return 1 - 6 * d / (n * (n * n - 1)); }
function run(opts) {
  const tot = { n: 0, spApp: 0, spGrid: 0, maeApp: 0, maeGrid: 0, cnt: 0, top3: 0 };
  for (const e of [1, 2, 3, 4, 5, 6]) {
    const { msgs, sessions } = buildEvent(e);
    const R = new Ranking(JSON.parse(JSON.stringify(R0)));
    const C = new EventController(R, Object.assign({ myName: 'NADIE' }, (opts && opts.cfg) || {}));
    if (opts && opts.raceOpts) { const orig = C._raceOpts.bind(C); C._raceOpts = x => Object.assign(orig(x), opts.raceOpts); }
    for (const s of sessions) s.done = false;
    let mi = 0;
    for (const s of sessions) {
      // alimentar hasta justo después de la parrilla de esta sesión
      while (mi < msgs.length && msgs[mi][0] <= s.startTs) { C.feed(msgs[mi][1], msgs[mi][0]); mi++; }
      const isRace = !/qualif|entrenament|quali/i.test(s.title);
      if (isRace && s.realGrid && s.drivers.length >= 6) {
        const cur = C.model.sessions[C.current];
        const me = cur && cur.results[0] && cur.results[0].name;
        if (me) {
          C.setMe(me);
          const v = C.view(), f = v.focus;
          if (f && f.list && f.target && f.target.live) {
            const finalPos = {}; s.drivers.forEach((d, i) => { finalPos[C.model.kkey(d.name, d.kart)] = d.pos || i + 1; });
            const grid = cur.results.map(r => r.key);
            const keys = grid.filter(k => finalPos[k] != null);
            const app = keys.map(k => f.list.find(r => r.key === k).ord), gr = keys.map(k => grid.indexOf(k) + 1), act = keys.map(k => finalPos[k]);
            const rank = arr => { const o = arr.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]); const r = []; o.forEach(([, i], j) => r[i] = j + 1); return r; };
            const ra = rank(act), rp = rank(app), rg = rank(gr);
            tot.spApp += spearman(rp, ra); tot.spGrid += spearman(rg, ra); tot.cnt++;
            tot.maeApp += rp.reduce((a, x, i) => a + Math.abs(x - ra[i]), 0) / keys.length; tot.maeGrid += rg.reduce((a, x, i) => a + Math.abs(x - ra[i]), 0) / keys.length;
            if (opts && opts.verbose) console.log(`E${e} ${s.title.slice(-26)} acierto orden app ${spearman(rp, ra).toFixed(2)} parrilla ${spearman(rg, ra).toFixed(2)} · error medio de puesto app ${(rp.reduce((a, x, i) => a + Math.abs(x - ra[i]), 0) / keys.length).toFixed(1)} parrilla ${(rg.reduce((a, x, i) => a + Math.abs(x - ra[i]), 0) / keys.length).toFixed(1)}`);
          }
        }
      }
    }
    while (mi < msgs.length) { C.feed(msgs[mi][1], msgs[mi][0]); mi++; }
  }
  return tot;
}
if (require.main === module) {
  const t = run({ verbose: process.argv.includes('-v') });
  console.log(`carreras ${t.cnt} · acierto del orden (Spearman) app ${(t.spApp / t.cnt).toFixed(2)} vs «llegan como salen» ${(t.spGrid / t.cnt).toFixed(2)} · error medio de puesto app ${(t.maeApp / t.cnt).toFixed(2)} vs ${(t.maeGrid / t.cnt).toFixed(2)}`);
}
module.exports = { run };
