const { Ranking } = require('../src/core/ranking');
const { EventController } = require('../src/core/event');
const { buildEvent } = require('../src/core/sim');
const base = require('../data/ranking_base.json');
const rk = new Ranking(JSON.parse(JSON.stringify(base)));
const ps = rk.data.pilots; const j = ps.findIndex(p => p.key === 'JORDI CASTILLO');
const pick = ps.slice(Math.max(0, j - 18), j + 12).map(p => ({ name: p.piloto, lvl: p.lvl - ps[0].lvl }));
const ev = buildEvent(pick, { seed: 3 });
const ctl = new EventController(rk, {});
let last = null;
const show = (tag) => { const v = ctl.view(); const f = v.focus;
  console.log('==', tag, '| target:', f.target && f.target.label, f.target && f.target.live ? 'LIVE' : '', '| P', f.expPos, '| gold', f.gs && f.gs.pGold != null ? (f.gs.pGold*100).toFixed(0)+'%' : '', f.gs && f.gs.final ? f.gs.final.tier : '', '| pts', f.pts && f.pts.total);
  if (f.win) console.log('   ', f.win.map(w => `${w.name} ${w.delta>=0?'+':''}${w.delta.toFixed(3)} (P${w.expPos.toFixed(1)})`).join(' | '));
};
let i = 0;
for (const [t, m] of ev.msgs) { const before = ctl.current; ctl.feed(m, 1e12 + t * 1000); if (ctl.current !== before && before) show('antes de ' + ctl.model.sessions[ctl.current].label); i++; if (i === Math.floor(ev.msgs.length * 0.45)) show('mitad'); }
show('final');
