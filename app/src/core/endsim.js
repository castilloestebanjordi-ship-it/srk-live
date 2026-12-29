'use strict';
// Simulador de una resistencia para las pruebas del modo resistencia: karts con un efecto real oculto,
// equipos de 3 pilotos, stints de duración variable y el box tal como funciona (se sortea columna, sales
// con el primero de esa columna y dejas el tuyo al final). Devuelve los sucesos y la verdad para comparar.
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function simulateEndurance(o) {
  o = Object.assign({ seed: 1, teams: 15, karts: 20, cols: 3, hours: 4, lap: 45, kartSd: 0.25, driverSd: 0.35, noise: 0.25, stops: 5, stintMin: 15, stintMax: 45, pit: 90,
    teamSd: 0, assign: 'draw', noRepeat: false, rain: null, wetKartSd: 0.2, wetDrvSd: 0.3 }, o || {});   // rain: [hora inicio, hora fin]
  const r = rng(o.seed);
  const g = () => { const u = r() || 1e-9, v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const q = Array.from({ length: o.karts }, () => o.kartSd * g());
  const qw = q.map(x => x + (o.rain ? o.wetKartSd * g() : 0));            // en mojado cada kart cambia
  const C = o.assign === 'pool' ? 1 : o.cols;
  const queues = Array.from({ length: C }, () => []);
  for (let k = o.teams, j = 0; k < o.karts; k++, j++) queues[j % C].push(k);
  let turn = 0; const driven = Array.from({ length: o.teams }, (_, i) => new Set([i]));
  const t0 = 1e12, end = t0 + o.hours * 3600e3;
  const tl = Array.from({ length: o.teams }, () => o.teamSd ? o.teamSd * g() : 0);
  const teams = Array.from({ length: o.teams }, (_, i) => ({
    id: String(i + 1), kart: i, d: 0, drv: [0, 1, 2].map(n => ({ name: `PILOTO ${i + 1}-${n + 1}`, lvl: tl[i] + o.driverSd * g(), wet: o.rain ? o.wetDrvSd * g() : 0 })),
    next: t0 + (o.lap + 2) * 1000, stintStart: t0, stintLen: 0, state: 'track', stops: 0, draws: [],
  }));
  const span = (o.hours * 60 - 10) / (o.stops + 1);   // minutos por stint de media para cumplir las paradas
  for (const tm of teams) tm.stintLen = Math.min(o.stintMax, Math.max(o.stintMin, span * (0.7 + 0.6 * r()))) * 60e3;
  const ev = [], truth = { stintKart: [] };
  ev.push({ type: 'start', ts: t0, teams: teams.map(t => ({ id: t.id, name: 'EQUIPO ' + t.id })) });
  for (;;) {
    let tm = null; for (const x of teams) if (!tm || x.next < tm.next) tm = x;
    if (tm.next > end) break;
    const ts = tm.next;
    if (tm.state === 'track') {
      const evo = 0.15 * Math.sin((ts - t0) / 3600e3 * 1.3);
      const h = (ts - t0) / 3600e3, wet = !!(o.rain && h >= o.rain[0] && h < o.rain[1]);
      const D = tm.drv[tm.d];
      const t = (wet ? o.lap * 1.12 + 0.6 * Math.sin((h - o.rain[0]) * 4) + D.wet + qw[tm.kart] : o.lap + evo + q[tm.kart]) + D.lvl + o.noise * (wet ? 1.8 : 1) * Math.abs(g()) + (r() < 0.05 ? 1 + 2 * r() : 0);
      ev.push({ type: 'lap', ts, team: tm.id, t, driver: tm.drv[tm.d].name, kart: tm.kart });
      const left = o.stops - tm.stops;
      if (ts - tm.stintStart > tm.stintLen && left > 0 && ts + 60e3 * o.stintMin < end) {
        tm.state = 'enter'; tm.next = ts + o.lap * 400;   // entra en box al final del pit lane
      } else tm.next = ts + t * 1000;
    } else if (tm.state === 'enter') {
      // sorteo de columna: sale con el primero de esa columna y deja el suyo al final
      ev.push({ type: 'pitIn', ts, team: tm.id });
      let j = o.assign === 'turn' ? turn : Math.floor(r() * C), row = 0;
      if (o.assign === 'turn') turn = (turn + 1) % C;
      const mine = driven[+tm.id - 1], ok = k => !o.noRepeat || !mine.has(k);
      if (o.assign === 'pool') { const c = queues[0].map((k, i) => i).filter(i => ok(queues[0][i])); row = c.length ? c[Math.floor(r() * c.length)] : 0; }
      else if (C === 1) { const i = queues[0].findIndex(ok); row = i < 0 ? 0 : i; }
      else if (o.assign !== 'turn' && !ok(queues[j][0])) { const c = queues.map((x, i) => i).filter(i => queues[i].length && ok(queues[i][0])); if (c.length) j = c[Math.floor(r() * c.length)]; }
      const out = queues[j].splice(row, 1)[0]; queues[j].push(tm.kart); tm.kart = out; mine.add(out); tm.draws.push(j);
      ev[ev.length - 1].col = j; ev[ev.length - 1].out = out;
      tm.state = 'pit'; tm.next = ts + (o.pit + 5 * r()) * 1000; tm.stops++;
    } else {
      ev.push({ type: 'pitOut', ts, team: tm.id });
      tm.d = (tm.d + 1) % 3; tm.state = 'track'; tm.stintStart = ts;
      tm.stintLen = Math.min(o.stintMax, Math.max(o.stintMin, span * (0.7 + 0.6 * r()))) * 60e3;
      tm.next = ts + (o.lap + 15) * 1000;
    }
  }
  ev.sort((a, b) => a.ts - b.ts);
  return { ev, q, qw, teams, queues, t0, end, o };
}

// Pasa los sucesos de la simulación al motor
function feedEngine(E, sim, upto) {
  for (const e of sim.ev) {
    if (upto && e.ts > upto) break;
    if (e.type === 'start') E.start(e.ts, e.teams);
    else if (e.type === 'lap') E.lap(e.team, e.t, e.ts, e.driver);
    else if (e.type === 'pitIn') E.pitIn(e.team, e.ts);
    else if (e.type === 'pitOut') E.pitOut(e.team, e.ts);
  }
}

module.exports = { simulateEndurance, feedEngine };
