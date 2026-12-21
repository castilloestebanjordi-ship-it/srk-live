'use strict';
// Prueba con carreras REALES: los 6 Open Sprint Osona 2026 (resultados y vuelta a vuelta de Sportity).
// La app va viendo las sesiones en orden; después de cada una se mira lo que dice de cada kart y se
// compara con lo que ese kart rindió DE VERDAD en la sesión siguiente (descontando el nivel del piloto,
// medido con todo el evento).
const path = require('path');
const MODEL = process.argv[2] && !process.argv[2].startsWith('-') && process.argv[2] !== 'x' ? process.argv[2] : path.join(__dirname, '../src/core/model');
const { EventModel } = require(MODEL);
const { Ranking } = require(path.join(__dirname, '../src/core/ranking'));
const S = require(path.join(__dirname, 'data/osona-2026-sesiones.json'));
const R0 = require(path.join(__dirname, '../data/ranking_base.json'));

function q(a, p) { a = a.slice().sort((x, y) => x - y); const i = (a.length - 1) * p, f = Math.floor(i); return a[f] + (a[Math.min(f + 1, a.length - 1)] - a[f]) * (i - f); }

function eventSessions(e) {
  const ss = S.filter(s => s.e === e && !(s.e === 4 && s.idx >= 130) && s.date && s.time);
  const out = [];
  for (const s of ss) {
    if (s.kind === 'res' && ss.some(x => x.kind === 'laps' && x.time === s.time)) continue;  // ya está el vuelta a vuelta
    out.push(s);
  }
  return out.sort((a, b) => a.time.localeCompare(b.time));
}
function feed(M, s, key) {
  const isQ = /qualif|entrenament|quali/i.test(s.title);
  M.addSession({ key, title: s.title, mode: isQ ? 'p' : 'r' });
  for (const d of s.drivers) {
    if (s.kind === 'laps') d.laps.forEach((t, i) => M.addLap(key, { driver: d.name, kart: d.kart, time: t, lap: i + 1 }));
    else if (d.best) M.addLap(key, { driver: d.name, kart: d.kart, time: d.best, lap: 2 });
  }
  M.dirty = true;
}
function run(modelOpts, verbose) {
  // la clasificación va aprendiendo evento a evento, como en la app (cerrar evento → actualizar clasificación)
  const R = new Ranking(modelOpts && modelOpts.noRank ? { events: {}, pilots: [] } : JSON.parse(JSON.stringify(R0)));
  const DATES = { 1: '2026-02-01', 2: '2026-03-01', 3: '2026-04-12', 4: '2026-07-24', 5: '2026-10-18', 6: '2026-12-20' };
  const tot = { av: 0, avOk: 0, avBad: 0, po: 0, poOk: 0, poBad: 0, maxSide: 0, corrN: 0, corrS: 0 };
  for (const e of [1, 2, 3, 4, 5, 6]) {
    const ss = eventSessions(e); if (ss.length < 2) continue;
    // nivel de cada piloto con TODO el evento (la referencia, igual para cualquier modelo que se pruebe):
    // mínimos cuadrados alternos ritmo = sesión + piloto + kart con las sesiones en seco
    const ref = reference(ss);
    const F = new EventModel(null); ss.forEach((s, i) => feed(F, s, 's' + i));
    const full = { drvMap: ref };
    const M = new EventModel(R, modelOpts);
    ss.forEach((s, i) => {
      feed(M, s, 's' + i);
      const r = M.fit();
      const nx = ss[i + 1]; if (!nx) return;
      // lo que rindió cada kart en la sesión siguiente, descontando el piloto
      const T = new EventModel(null); feed(T, nx, 'x'); const ob = T.observations();
      if (ob.length < 4) return;
      const med = q(ob.map(o => o.pace), 0.5);
      const truth = {};
      for (const o of ob) { const d = full.drvMap[o.key] || full.drvMap[F.kkey(o.key)]; if (!d) continue; (truth[o.kart] = truth[o.kart] || []).push(o.pace - med - d.eff); }
      const tm = {}; const md = q(Object.values(truth).map(a => a.reduce((x, y) => x + y, 0) / a.length), 0.5);
      for (const [k, a] of Object.entries(truth)) tm[k] = a.reduce((x, y) => x + y, 0) / a.length - md;
      let sideA = r.karts.filter(k => k.label === 'avion'), sideP = r.karts.filter(k => k.label === 'pote');
      if (modelOpts && modelOpts.oracle) {   // techo: etiquetas sacadas del evento entero (incluye el futuro)
        const kk = Object.entries(ref._kart).map(([kart, eff]) => ({ kart, eff })).sort((a, b) => a.eff - b.eff);
        sideA = kk.filter(x => x.eff < -0.15).slice(0, 5); sideP = kk.filter(x => x.eff > 0.15).reverse().slice(0, 5);
      }
      tot.maxSide = Math.max(tot.maxSide, sideA.length, sideP.length);
      const wet = nx.drivers.length && false;
      void wet;
      for (const k of sideA) { const t = tm[String(k.kart)]; if (t == null) continue; tot.av++; if (t < 0) tot.avOk++; if (t > 0.15) tot.avBad++; }
      for (const k of sideP) { const t = tm[String(k.kart)]; if (t == null) continue; tot.po++; if (t > 0) tot.poOk++; if (t < -0.15) tot.poBad++; }
      const pairs = r.karts.filter(k => tm[String(k.kart)] != null && k.nSes).map(k => [k.eff, tm[String(k.kart)]]);
      if (pairs.length >= 5) { const c = corr(pairs); if (isFinite(c)) { tot.corrS += c; tot.corrN++; } }
      if (i === ss.length - 2 && !(modelOpts && modelOpts.noLearn)) {
        const lv = M.eventOnlyLevels ? (feed(M, nx, 's' + (i + 1)), M.eventOnlyLevels()) : [];
        R.recompute(DATES[e] + 'T23:00'); R.addEvent('osona' + e, DATES[e], lv); R.recompute(DATES[e] + 'T23:00');
      }
      if (verbose && i === 0) { const cov = s.drivers.filter(d => R.get(d.name)).length; console.log(`E${e}: pilotos con nivel conocido ${cov}/${s.drivers.length}`); }
      if (verbose) console.log(`E${e} tras ${s.title.slice(-28).trim().padEnd(28)} → ${nx.title.slice(-22).trim().padEnd(22)} aviones ${sideA.map(k => k.kart + '(' + (tm[String(k.kart)] != null ? tm[String(k.kart)].toFixed(2) : '–') + ')').join(' ')} | potes ${sideP.map(k => k.kart + '(' + (tm[String(k.kart)] != null ? tm[String(k.kart)].toFixed(2) : '–') + ')').join(' ')}`);
    });
  }
  return tot;
}
function reference(ss) {
  const all = [];
  ss.forEach((s, i) => { const T = new EventModel(null); feed(T, s, 's' + i); const ob = T.observations(); const md = ob.length ? q(ob.map(o => o.pace), 0.5) : 0; ob.forEach(o => all.push({ s: i, key: o.key, kart: String(o.kart), pace: o.pace, md })); });
  const dryMed = q(all.map(o => o.md), 0.25);
  const ob = all.filter(o => o.md < dryMed * 1.05);
  const d = {}, k = {};
  for (let it = 0; it < 30; it++) {
    const sd = {}, sk = {};
    for (const o of ob) (sd[o.key] = sd[o.key] || []).push(o.pace - o.md - (k[o.kart] || 0));
    for (const [x, a] of Object.entries(sd)) d[x] = a.reduce((p, c) => p + c, 0) / a.length;
    for (const o of ob) (sk[o.kart] = sk[o.kart] || []).push(o.pace - o.md - d[o.key]);
    for (const [x, a] of Object.entries(sk)) k[x] = a.reduce((p, c) => p + c, 0) / (a.length + 1);   // un poco hacia 0
  }
  const out = {}; for (const [x, v] of Object.entries(d)) out[x] = { eff: v };
  Object.defineProperty(out, '_kart', { value: k });
  return out;
}
function corr(p) { const n = p.length, ma = p.reduce((a, x) => a + x[0], 0) / n, mb = p.reduce((a, x) => a + x[1], 0) / n; let s = 0, sa = 0, sb = 0; for (const [a, b] of p) { s += (a - ma) * (b - mb); sa += (a - ma) ** 2; sb += (b - mb) ** 2; } return s / Math.sqrt(sa * sb); }
if (require.main === module) {
  const t = run(process.argv.includes('--techo') ? { oracle: true } : {}, process.argv.includes('-v'));
  const lab = t.av + t.po, ok = t.avOk + t.poOk, bad = t.avBad + t.poBad;
  console.log(`etiquetas comprobables ${lab} · en el lado bueno ${ok} (${(100 * ok / Math.max(1, lab)).toFixed(0)} %) · muy equivocadas ${bad} (${(100 * bad / Math.max(1, lab)).toFixed(0)} %) · máx. por lado ${t.maxSide} · correlación media lectura↔siguiente sesión ${(t.corrS / Math.max(1, t.corrN)).toFixed(2)}`);
}
module.exports = { run, eventSessions, feed, reference, q, corr };
