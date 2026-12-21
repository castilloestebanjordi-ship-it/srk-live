'use strict';
// Simulación de carrera vuelta a vuelta para karts de alquiler.
// La diferencia con una simulación simple es el "tapón": en alquiler, alcanzar a alguien no es pasarlo.
// Si llegas a menos de ~0,35 s y eres más rápido, tienes una probabilidad de adelantar por vuelta;
// mientras no lo consigues, vas a su ritmo (tren de karts). Eso cambia mucho las predicciones reales.
const { mulberry, randn } = require('./predictor');

const DEF = {
  laps: 12,
  gridCost: 1.5,       // s por puesto de parrilla: en sprint de alquiler adelantar es difícil (calibrado con las Open Sprint Osona 2026)
  raceSd: 0.6,         // ruido propio de la carrera (incidentes, tráfico) en s de resultado
  lapSd: 0.22,         // variación de una vuelta a otra
  passGap: 0.35,       // a menos de esto vas "pegado": hay que adelantar
  passBase: 0.35,      // prob. de adelantar por vuelta yendo algo más rápido
  passPerTenth: 0.28,  // cuánto sube esa prob. por cada 0,1 s/vuelta de ventaja
  paceScale: 0.6,      // cuánto se cree la diferencia de ritmo estimada entre pilotos (calibrado con carreras reales)
  sims: 1200,
  seed: 11,
};

// entries: [{key, name, kart, pace:{mean,sd}, grid, gapNow}]  (gapNow = s respecto al líder, si la carrera ya ha empezado)
// Devuelve, por piloto: expPos, probs[], y el tiempo medio final relativo.
function simulateRace(entries, opts) {
  const o = Object.assign({}, DEF, opts || {});
  const n = entries.length;
  if (!n) return [];
  const started = entries.some(e => e.gapNow != null);
  const rng = mulberry(o.seed);
  const posSum = new Float64Array(n), dist = entries.map(() => new Float64Array(n)), endSum = new Float64Array(n);
  const t = new Float64Array(n), pace = new Float64Array(n);
  const idx = [...Array(n).keys()];
  const laps = Math.max(1, Math.round(o.laps));
  for (let s = 0; s < o.sims; s++) {
    for (let i = 0; i < n; i++) {
      const e = entries[i];
      pace[i] = (e.pace.mean + e.pace.sd * randn(rng)) * o.paceScale;
      t[i] = started
        ? (e.gapNow || 0)
        : (e.grid ? (e.grid - 1) * o.gridCost : (n / 2) * o.gridCost) + 0.25 * o.raceSd * randn(rng);
    }
    for (let l = 0; l < laps; l++) {
      // orden actual en pista
      idx.sort((a, b) => t[a] - t[b]);
      const lapT = new Float64Array(n);
      for (let i = 0; i < n; i++) lapT[i] = pace[i] + o.lapSd * randn(rng);
      for (let r = 1; r < n; r++) {
        const me = idx[r], ahead = idx[r - 1];
        const gap = t[me] - t[ahead];
        if (gap > o.passGap) continue;                      // aire libre
        const adv = lapT[ahead] - lapT[me];                 // s/vuelta más rápido que el de delante
        if (adv <= 0) continue;                             // no eres más rápido: no hay problema
        const pPass = Math.min(0.95, o.passBase + adv * 10 * o.passPerTenth);
        if (rng() < pPass) continue;                        // adelanta limpio
        lapT[me] = lapT[ahead] + Math.min(0.08, gap > 0 ? gap * 0.3 : 0.05);  // se queda pegado detrás
      }
      for (let i = 0; i < n; i++) t[i] += lapT[i];
      // pequeño incidente aleatorio (trompo, toque)
      for (let i = 0; i < n; i++) if (rng() < 0.004) t[i] += 1.5 + 2.5 * rng();
    }
    idx.sort((a, b) => t[a] - t[b]);
    const t0 = t[idx[0]];
    for (let r = 0; r < n; r++) { posSum[idx[r]] += r + 1; dist[idx[r]][r] += 1; endSum[idx[r]] += t[idx[r]] - t0; }
  }
  return entries.map((e, i) => ({
    ...e,
    expPos: posSum[i] / o.sims,
    probs: Array.from(dist[i], v => v / o.sims),
    endGap: endSum[i] / o.sims,
  })).sort((a, b) => a.expPos - b.expPos || a.pace.mean - b.pace.mean);
}

// A quién cazas y quién te caza, con la carrera en marcha.
// list: resultado de simulateRace (o de simulate) con gapNow y pace; me: clave del piloto
function chaseList(list, me, lapsLeft) {
  const mine = list.find(x => x.key === me);
  if (!mine || mine.gapNow == null) return null;
  const out = { catching: [], threat: [] };
  for (const r of list) {
    if (r.key === me || r.gapNow == null) continue;
    const gap = +(r.gapNow - mine.gapNow).toFixed(3);       // < 0 = va por delante de ti
    const delta = r.pace.mean - mine.pace.mean;             // > 0 = más lento que tú (le recortas)
    const absGap = Math.abs(gap);
    if (gap < 0 && delta > 0.01) {                          // va delante y es más lento: lo cazas
      const lapsTo = absGap / delta;
      if (lapsTo <= lapsLeft * 1.35) out.catching.push({ key: r.key, name: r.name, kart: r.kart, gap, delta, laps: lapsTo, pos: r.rank });
    } else if (gap > 0 && delta < -0.01) {                  // va detrás y es más rápido: te caza
      const lapsTo = absGap / -delta;
      if (lapsTo <= lapsLeft * 1.35) out.threat.push({ key: r.key, name: r.name, kart: r.kart, gap, delta, laps: lapsTo, pos: r.rank });
    }
  }
  out.catching.sort((a, b) => a.laps - b.laps);
  out.threat.sort((a, b) => a.laps - b.laps);
  return out;
}

module.exports = { simulateRace, chaseList, DEF };
