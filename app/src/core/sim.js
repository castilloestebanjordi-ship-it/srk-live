'use strict';
// Simulador de un evento Open Sprint Osona que emite mensajes con el mismo formato que Apex Timing.
// Sirve para probar la app sin sesiones reales (modo Demo).
const { mulberry, randn } = require('./predictor');

function fmtLap(t) {
  const m = Math.floor(t / 60), s = t - m * 60;
  return (m ? m + ':' + (s < 10 ? '0' : '') : '') + s.toFixed(3);
}
function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }

function gridHtml(rows) {
  const head = '<tr data-id="r0" class="head" data-pos="0"><td data-id="c1" data-type="sta"></td><td data-id="c2" data-type="rk">Pos</td><td data-id="c3" data-type="no">Kart</td><td data-id="c4" data-type="dr">Pilot</td><td data-id="c5" data-type="llp">Última</td><td data-id="c6" data-type="blp">Millor</td><td data-id="c7" data-type="gap">Dif.</td><td data-id="c8" data-type="tlp">Voltes</td><td data-id="c9" data-type="s1">S1</td><td data-id="c10" data-type="s2">S2</td><td data-id="c11" data-type="s3">S3</td></tr>';
  const body = rows.map((r, i) => `<tr data-id="${r.rid}" data-pos="${i + 1}"><td data-id="${r.rid}c1" class="in"></td><td class="rk"><div><p data-id="${r.rid}c2" class="">${i + 1}</p></div></td><td class="no"><div data-id="${r.rid}c3" class="no1">${r.kart}</div></td><td data-id="${r.rid}c4" class="dr">${esc(r.name)}</td><td data-id="${r.rid}c5" class="tn"></td><td data-id="${r.rid}c6" class="in"></td><td data-id="${r.rid}c7" class="in"></td><td data-id="${r.rid}c8" class="in">0</td><td data-id="${r.rid}c9" class="in"></td><td data-id="${r.rid}c10" class="in"></td><td data-id="${r.rid}c11" class="in"></td></tr>`).join('');
  return '<tbody>' + head + body + '</tbody>';
}

// pilots: [{name, lvl}] (lvl en % de vuelta, como la clasificación)
function buildEvent(pilots, opts) {
  opts = Object.assign({ seed: 42, nKarts: 16, base: 61.2, me: 'JORDI CASTILLO ESTEBAN', laps: 12, qualyMin: 8 }, opts || {});
  const rng = mulberry(opts.seed);
  const karts = [...Array(opts.nKarts).keys()].map(i => i + 1);
  const kartTrue = {}; karts.forEach(k => kartTrue[k] = 0.28 * randn(rng));
  // algunos karts claramente buenos/malos
  kartTrue[karts[3]] = -0.45; kartTrue[karts[9]] = 0.55;
  const drv = pilots.map(p => ({ name: p.name.toUpperCase(), true: (p.lvl || 0) / 100 * opts.base + 0.10 * randn(rng) }));
  const shuffled = drv.slice().sort(() => rng() - 0.5);
  const half = Math.ceil(shuffled.length / 2);
  const groups = [shuffled.slice(0, half), shuffled.slice(half)];
  const draw = g => { const ks = karts.slice().sort(() => rng() - 0.5); g.forEach((d, i) => d.kart = ks[i % ks.length]); };
  groups.forEach(draw);
  const msgs = []; let clock = 0; let rid = 100;
  const sessions = [];
  const runSession = (title2, mode, entrants, gridOrder, laps, evo) => {
    const rows = gridOrder.map(d => ({ rid: 'r' + (rid++), kart: d.kart, name: d.name, d }));
    msgs.push([clock, `init|${mode}|\ntitle1||6è SPRINT OSONA 2026\ntitle2||${title2}\ntrack||Circuit Osona\ndyn1|text|\ngrid||${gridHtml(rows)}\n`]);
    clock += 60;
    msgs.push([clock - 1, 'light|lg|\n']);
    // tiempos por vuelta
    const evts = [];
    for (const [i, r] of rows.entries()) {
      let t = clock + (mode === 'r' ? i * 0.4 : i * 4);
      const nLaps = mode === 'r' ? laps : Math.floor(opts.qualyMin * 60 / opts.base) - 1;
      for (let l = 1; l <= nLaps; l++) {
        let lt = opts.base + evo + r.d.true + kartTrue[r.kart] + 0.22 * randn(rng) + Math.max(0, 0.35 * randn(rng));
        if (l === 1) lt += mode === 'r' ? 2.5 + i * 0.25 : 4;
        let hit = 0;
        if (mode === 'r' && rng() < 0.04) { hit = 1.5 + 2 * rng(); lt += hit; }   // incidente/tráfico
        t += lt; evts.push({ t, r, l, lt, hit });
      }
    }
    evts.sort((a, b) => a.t - b.t);
    const best = {}, total = {}, done = {};
    for (const e of evts) {
      best[e.r.rid] = Math.min(best[e.r.rid] || 999, e.lt); total[e.r.rid] = e.t; done[e.r.rid] = e.l;
      const cls = best[e.r.rid] === e.lt ? 'ti' : 'tn';
      // parciales: tres sectores que suman la vuelta; si hubo un incidente, se pierde en UN sector (como en la realidad)
      const clean = e.lt - (e.hit || 0);
      const sh = [0.34, 0.33, 0.33].map(f => clean * f + 0.03 * randn(rng));
      sh[2] += clean - sh.reduce((a, b) => a + b, 0);
      if (e.hit) sh[Math.floor(rng() * 3)] += e.hit;      // el tiempo perdido se pierde en UN sector
      const [s1, s2, s3] = sh;
      let m = `${e.r.rid}c5|${cls}|${fmtLap(e.lt)}\n${e.r.rid}c8|in|${e.l}\n`
        + `${e.r.rid}c9|tn|${s1.toFixed(3)}\n${e.r.rid}c10|tn|${s2.toFixed(3)}\n${e.r.rid}c11|tn|${s3.toFixed(3)}\n`;
      if (cls === 'ti') m += `${e.r.rid}c6|ib|${fmtLap(e.lt)}\n`;
      // diferencia con el líder (como la manda el live timing)
      if (mode === 'r') {
        const ld = rows.slice().sort((a, b) => (done[b.rid] || 0) - (done[a.rid] || 0) || (total[a.rid] || 0) - (total[b.rid] || 0))[0];
        if (ld && ld.rid !== e.r.rid) {
          const dl = (done[ld.rid] || 0) - e.l;
          m += `${e.r.rid}c7|in|${dl > 0 ? dl + ' Lap' : '+' + (e.t - (total[ld.rid] || e.t)).toFixed(3)}\n`;
        } else if (ld) m += `${e.r.rid}c7|in|\n`;
      }
      msgs.push([e.t, m]);
      // reordenar posiciones
      const order = rows.slice().sort((a, b) => mode === 'r'
        ? (evts.filter(x => x.r === b && x.t <= e.t).length - evts.filter(x => x.r === a && x.t <= e.t).length) || ((total[a.rid] || 0) - (total[b.rid] || 0))
        : (best[a.rid] || 999) - (best[b.rid] || 999));
      msgs.push([e.t + 0.01, order.map((r, i) => `${r.rid}c2||${i + 1}\n${r.rid}|#|${i + 1}`).join('\n') + '\n']);
    }
    const tEnd = evts.length ? evts[evts.length - 1].t + 2 : clock + 300;
    msgs.push([tEnd, 'light|lf|\n']);
    clock = tEnd + 120;
    const res = rows.slice().sort((a, b) => mode === 'r' ? (total[a.rid] - total[b.rid]) : (best[a.rid] - best[b.rid])).map(r => r.d);
    sessions.push({ title2, res });
    return res;
  };
  const q = groups.map((g, i) => runSession(`SENIOR GRUP ${i + 1} - ENTRENAMENTS`, 'p', g, g, 0, 0.05 - 0.03 * i));
  const pf = groups.map((g, i) => runSession(`SENIOR GRUP ${i + 1} - PREFINAL`, 'r', g, q[i], opts.laps, -0.05 - 0.02 * i));
  const gold = [], silver = [];
  pf.forEach(r => { const c = Math.ceil(r.length / 2); gold.push(...r.slice(0, c)); silver.push(...r.slice(c)); });
  // nuevo sorteo de karts para las finales
  [gold, silver].forEach(draw);
  const inter = (arr) => { const a = pf.map(r => r.filter(d => arr.includes(d))); const out = []; for (let i = 0; i < 20; i++) a.forEach(x => x[i] && out.push(x[i])); return out; };
  const f1g = runSession('SENIOR GOLD - FINAL 1', 'r', gold, inter(gold), opts.laps, -0.10);
  const f1s = runSession('SENIOR SILVER - FINAL 1', 'r', silver, inter(silver), opts.laps, -0.11);
  // Final 2: kart correlativo
  [gold, silver].forEach(g => g.forEach(d => d.kart = (d.kart % opts.nKarts) + 1));
  runSession('SENIOR GOLD - FINAL 2', 'r', gold, f1g, opts.laps, -0.12);
  runSession('SENIOR SILVER - FINAL 2', 'r', silver, f1s, opts.laps, -0.12);
  msgs.sort((a, b) => a[0] - b[0]);
  return { msgs, kartTrue, groups, sessions };
}

module.exports = { buildEvent, fmtLap, gridHtml };
