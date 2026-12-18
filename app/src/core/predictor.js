'use strict';
// Predicción de resultados por Monte Carlo a partir del ritmo (piloto + kart) y su incertidumbre.
function randn(rng) { let u = 0, v = 0; while (!u) u = rng(); while (!v) v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
function mulberry(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// entries: [{key, name, kart, pace:{mean, sd}, grid?}]  type: 'Q' | 'R'
// opts: {laps, gridCost (s por puesto de parrilla), raceSd (s por carrera), qualySd (s), sims}
function simulate(entries, type, opts) {
  opts = Object.assign({ laps: 12, gridCost: 0.22, raceSd: 1.2, qualySd: 0.12, sims: 3000, seed: 7 }, opts || {});
  const n = entries.length; if (!n) return [];
  const rng = mulberry(opts.seed);
  const posSum = new Float64Array(n), dist = entries.map(() => new Float64Array(n));
  const perf = new Float64Array(n);
  const idx = [...Array(n).keys()];
  for (let s = 0; s < opts.sims; s++) {
    for (let i = 0; i < n; i++) {
      const e = entries[i];
      const p = e.pace.mean + e.pace.sd * randn(rng);    // incertidumbre del ritmo real
      if (type === 'Q') perf[i] = p + opts.qualySd * randn(rng);
      else if (e.gapNow != null) perf[i] = e.gapNow + p * opts.laps + opts.raceSd * Math.sqrt(opts.laps / 12) * randn(rng);
      else perf[i] = p * opts.laps + opts.raceSd * randn(rng) + (e.grid ? (e.grid - 1) * opts.gridCost : (n / 2) * opts.gridCost);
    }
    idx.sort((a, b) => perf[a] - perf[b]);
    for (let r = 0; r < n; r++) { posSum[idx[r]] += r + 1; dist[idx[r]][r] += 1; }
  }
  return entries.map((e, i) => ({
    ...e, expPos: posSum[i] / opts.sims,
    probs: Array.from(dist[i], v => v / opts.sims),
  })).sort((a, b) => a.expPos - b.expPos || a.pace.mean - b.pace.mean);
}
// Probabilidad de acabar entre los "top" primeros
function probTop(res, key, top) {
  const r = res.find(x => x.key === key); if (!r) return null;
  return r.probs.slice(0, top).reduce((a, b) => a + b, 0);
}
// Ventana de 5 alrededor de un piloto: 2 arriba y 2 abajo (o los 4 siguientes/anteriores en los extremos)
function window5(list, key) {
  const i = list.findIndex(x => x.key === key); if (i < 0) return list.slice(0, 5);
  let a = i - 2, b = i + 3;
  if (a < 0) { b -= a; a = 0; }
  if (b > list.length) { a -= b - list.length; b = list.length; a = Math.max(0, a); }
  return list.slice(a, b);
}
module.exports = { simulate, probTop, window5, mulberry, randn };
