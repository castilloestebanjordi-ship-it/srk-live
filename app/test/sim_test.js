const { Ranking } = require('../src/core/ranking');
const { EventController } = require('../src/core/event');
const { buildEvent } = require('../src/core/sim');
const base = require('../data/ranking_base.json');
const rk = new Ranking(JSON.parse(JSON.stringify(base)));
const ps = rk.data.pilots;
const j = ps.findIndex(p => p.key === 'JORDI CASTILLO');
const pick = ps.slice(Math.max(0, j - 18), j + 12).map(p => ({ name: p.piloto, lvl: p.lvl - ps[0].lvl }));
const ev = buildEvent(pick, { seed: +(process.argv[2] || 3) });
const ctl = new EventController(rk, {});
let n = 0; const stops = [];
let lastSes = null;
for (const [t, m] of ev.msgs) {
  ctl.feed(m, 1e12 + t * 1000);
  if (ctl.current !== lastSes) { lastSes = ctl.current; }
  n++;
}
const v = ctl.view();
console.log('sessions', v.sessions.map(s => s.label + ' (' + s.results.length + ', laps ' + s.laps.length + ')').join(' | '));
const cor = v.fit.karts.map(k => [k.kart, +k.eff.toFixed(2), +ev.kartTrue[k.kart].toFixed(2), +k.sd.toFixed(2), k.label]);
console.log(cor.map(c => c.join(' ')).join('\n'));
const xs = cor.map(c => c[1]), ys = cor.map(c => c[2]); const mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length;
const r = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / Math.sqrt(xs.reduce((a, x) => a + (x - mx) ** 2, 0) * ys.reduce((a, y) => a + (y - my) ** 2, 0));
console.log('corr', r.toFixed(3));
console.log('focus', JSON.stringify({ t: v.focus.target && v.focus.target.label, exp: v.focus.expPos, win: v.focus.win && v.focus.win.map(w => w.name + ' ' + w.delta.toFixed(3) + ' P' + w.expPos.toFixed(1)), gs: v.focus.gs && { p: v.focus.gs.pGold, tier: v.focus.gs.final && v.focus.gs.final.tier }, pts: v.focus.pts }, null, 1));
console.log('rk', v.rk);
