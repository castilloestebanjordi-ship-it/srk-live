'use strict';
// Modelo del evento: ritmo(piloto, sesión) = pista(sesión) + piloto + kart + ruido
// - Los karts empiezan SIEMPRE en 0 (sin memoria de otros eventos: las caretas cambian).
// - Los pilotos parten de su nivel en la clasificación de Cataluña (si están) con incertidumbre.
// - Todo se re-estima con cada vuelta: cuantas más sesiones, más sólida la lectura.
const { cholesky, cholSolve, invDiag } = require('./linalg');
const { driverKey, isGeneric, makeKeyResolver } = require('./names');

const DEF = {
  kartPriorSd: 0.30,      // s/vuelta (a 60 s de vuelta)
  lapSd: 0.35,            // ruido de una vuelta suelta
  paceSd: 0.12,           // variación de ritmo de un piloto entre sesiones
  unknownSdPct: 0.75,     // % de vuelta para pilotos sin historial
  bestK: 3,               // media de las k mejores vueltas válidas
  avionThr: 0.10,         // s/vuelta para marcar avión/pote
  confThr: 0.80,          // prob. mínima para marcar
};

function quantile(arr, q) {
  if (!arr.length) return null;
  const a = arr.slice().sort((x, y) => x - y);
  const p = (a.length - 1) * q, i = Math.floor(p);
  return a[i] + (a[Math.min(i + 1, a.length - 1)] - a[i]) * (p - i);
}
function normCdf(z) { // Abramowitz-Stegun
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp(-z * z / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}

class EventModel {
  constructor(ranking, opts) {
    this.ranking = ranking;           // instancia de Ranking (puede ser null)
    this.o = Object.assign({}, DEF, opts || {});
    this.sessions = {};               // key -> {key, title, type, mode, group, ts, excluded, laps:[]}
    this.order = [];
    this.names = {};                  // driverKey -> nombre visible
    this.result = null;
    this.dirty = true;
    this.keyOf = makeKeyResolver(ranking);
  }
  kkey(driver, kart) { return isGeneric(driver) ? 'K#' + kart : (this.keyOf(driver) || driverKey(driver)); }
  addSession(s) {
    if (this.sessions[s.key]) return this.sessions[s.key];
    const ss = Object.assign({ laps: [], entries: {}, excluded: false }, s);
    this.sessions[s.key] = ss; this.order.push(s.key); this.dirty = true;
    return ss;
  }
  setEntries(key, list) { // list: [{rid, kart, driver}]
    const s = this.sessions[key]; if (!s) return;
    for (const e of list) {
      const k = this.kkey(e.driver, e.kart);
      s.entries[e.rid] = { kart: e.kart, driver: e.driver, key: k };
      if (!this.names[k]) this.names[k] = e.driver;
    }
  }
  addLap(key, lap) { // {rid, kart, driver, time, lap}
    const s = this.sessions[key]; if (!s) return;
    const k = this.kkey(lap.driver, lap.kart);
    if (!this.names[k]) this.names[k] = lap.driver;
    s.cnt = s.cnt || {}; s.cnt[k] = (s.cnt[k] || 0) + 1;
    s.laps.push({ key: k, kart: lap.kart, t: lap.time, n: lap.lap || s.cnt[k], ts: lap.ts || 0, sec: lap.sectors || null });
    this.dirty = true;
  }
  // vueltas válidas y ritmo por (piloto, sesión)
  observations() {
    const obs = [];
    // sesiones en mojado: mediana de vuelta >10 % más lenta que la mediana del evento
    const meds = {};
    for (const sk of this.order) { const s = this.sessions[sk]; if (s.laps.length >= 3 && !s.excluded) meds[sk] = quantile(s.laps.map(l => l.t), 0.5); }
    const evMed = quantile(Object.values(meds), 0.5);
    for (const sk of this.order) { const s = this.sessions[sk]; s.wet = !!(meds[sk] && evMed && meds[sk] > evMed * 1.10); }
    for (const sk of this.order) {
      const s = this.sessions[sk]; if (s.excluded || s.wet || s.laps.length < 3) continue;
      const times = s.laps.map(l => l.t);
      const med = quantile(times, 0.5);
      // una vuelta absurda (p. ej. 4 s por un corte de cronometraje) no puede ser la mejor de la sesión
      const best = Math.min(...times.filter(t => t >= 0.85 * med));
      const ruined = this._trafficLaps(s);                        // vueltas estropeadas en un solo sector (tráfico)
      const byD = {};
      for (const l of s.laps) {
        if (l.t < 0.85 * med || l.t > best * 1.07) continue;      // vueltas absurdas / paradas
        if (s.mode === 'r' && l.n <= 1) continue;                  // primera vuelta de carrera (salida)
        if (ruined.has(l)) continue;
        (byD[l.key + '|' + l.kart] = byD[l.key + '|' + l.kart] || []).push(l.t);
      }
      for (const [dk, ts] of Object.entries(byD)) {
        const [key, kart] = dk.split('|');
        const pb = Math.min(...ts);
        const good = ts.filter(t => t <= pb + 1.5).sort((a, b) => a - b);
        const k = Math.min(this.o.bestK, good.length);
        const pace = good.slice(0, k).reduce((a, b) => a + b, 0) / k;
        obs.push({ s: sk, key, kart: +kart || kart, pace, k, n: ts.length });
      }
    }
    return obs;
  }
  // Con los parciales se ve si una vuelta se perdió en un solo sector (te encontraste tráfico ahí)
  // en vez de ser una vuelta lenta de verdad. Esas vueltas no dicen nada del ritmo: fuera.
  _trafficLaps(s) {
    const out = new Set();
    const byD = {};
    for (const l of s.laps) if (l.sec && l.sec.length >= 2) (byD[l.key + '|' + l.kart] = byD[l.key + '|' + l.kart] || []).push(l);
    for (const laps of Object.values(byD)) {
      if (laps.length < 4) continue;
      const nS = laps[0].sec.length;
      if (laps.some(l => l.sec.length !== nS)) continue;
      const refs = [];
      for (let i = 0; i < nS; i++) refs.push(quantile(laps.map(l => l.sec[i]), 0.4));
      for (const l of laps) {
        let worst = 0, worstI = -1, sum = 0;
        for (let i = 0; i < nS; i++) { const d = l.sec[i] - refs[i]; sum += d; if (d > worst) { worst = d; worstI = i; } }
        // la vuelta se pierde casi entera en un sector: tráfico, no ritmo
        if (worstI >= 0 && worst > 0.5 && worst > sum * 0.8) out.add(l);
      }
    }
    return out;
  }
  fit() {
    if (!this.dirty && this.result) return this.result;
    const obs = this.observations();
    const o = this.o;
    if (!obs.length) { this.result = { karts: [], drivers: [], sessions: {}, kartMap: {}, drvMap: {}, L: 60, sc: 1, nObs: 0, obs: [] }; this.dirty = false; return this.result; }
    const L = quantile(obs.map(x => x.pace), 0.5);
    const sc = L / 60;
    const S = [...new Set(obs.map(x => x.s))], D = [...new Set(obs.map(x => x.key))], K = [...new Set(obs.map(x => String(x.kart)))];
    const si = {}, di = {}, ki = {};
    S.forEach((s, i) => si[s] = i); D.forEach((d, i) => di[d] = S.length + i); K.forEach((k, i) => ki[k] = S.length + D.length + i);
    const n = S.length + D.length + K.length;
    // priors de pilotos desde la clasificación
    const pr = this.driverPriors(D, L);
    const prec = new Float64Array(n), pm = new Float64Array(n);
    for (let i = 0; i < S.length; i++) prec[i] = 1e-6;
    D.forEach((d, i) => { const p = pr[d]; prec[S.length + i] = 1 / (p.sd * p.sd); pm[S.length + i] = p.mean; });
    const vk = Math.pow(o.kartPriorSd * sc, 2);
    for (let i = 0; i < K.length; i++) prec[S.length + D.length + i] = 1 / vk;
    // mu de sesión: anclar con la media de ritmos
    const sMean = {};
    for (const x of obs) (sMean[x.s] = sMean[x.s] || []).push(x.pace);
    S.forEach((s, i) => { pm[i] = quantile(sMean[s], 0.5); });
    let w = obs.map(() => 1), x;
    let Lc;
    for (let it = 0; it < 3; it++) {
      const A = new Float64Array(n * n), b = new Float64Array(n);
      for (let i = 0; i < n; i++) { A[i * n + i] += prec[i]; b[i] += prec[i] * pm[i]; }
      obs.forEach((ob, j) => {
        const v = (Math.pow(o.lapSd * sc, 2) / ob.k + Math.pow(o.paceSd * sc, 2)) / w[j];
        const idx = [si[ob.s], di[ob.key], ki[String(ob.kart)]];
        for (const a of idx) { b[a] += ob.pace / v; for (const c of idx) A[a * n + c] += 1 / v; }
      });
      Lc = cholesky(A, n);
      x = cholSolve(Lc, n, b);
      // Huber: rebajar peso a observaciones raras (kart averiado, trompo...)
      obs.forEach((ob, j) => {
        const v = Math.pow(o.lapSd * sc, 2) / ob.k + Math.pow(o.paceSd * sc, 2);
        const r = (ob.pace - x[si[ob.s]] - x[di[ob.key]] - x[ki[String(ob.kart)]]) / Math.sqrt(v);
        ob.resid = r; w[j] = Math.abs(r) > 2.5 ? 2.5 / Math.abs(r) : 1;
      });
    }
    const dg = invDiag(Lc, n, [...D.map(d => di[d]), ...K.map(k => ki[k])]);
    const kMean = K.reduce((a, k) => a + x[ki[k]], 0) / K.length;
    const karts = K.map(k => {
      const eff = x[ki[k]] - kMean, sd = Math.sqrt(dg[ki[k]]);
      const os = obs.filter(ob => String(ob.kart) === k);
      const pFast = normCdf(-eff / sd);
      let label = '';
      if (eff <= -o.avionThr * sc && pFast >= o.confThr) label = 'avion';
      else if (eff >= o.avionThr * sc && 1 - pFast >= o.confThr) label = 'pote';
      return {
        kart: isNaN(+k) ? k : +k, eff, sd, pFast, label,
        solidez: Math.max(0, Math.min(1, 1 - sd / (o.kartPriorSd * sc))),
        nSes: new Set(os.map(z => z.s)).size, nLaps: os.reduce((a, z) => a + z.n, 0),
        drivers: [...new Set(os.map(z => z.key))].map(dk => this.names[dk] || dk),
      };
    }).sort((a, b) => a.eff - b.eff);
    const drivers = D.map(d => ({ key: d, name: this.names[d] || d, eff: x[di[d]], sd: Math.sqrt(dg[di[d]]), prior: pr[d] }))
      .sort((a, b) => a.eff - b.eff);
    const sessions = {}; S.forEach(s => sessions[s] = x[si[s]]);
    const kartMap = {}; karts.forEach(k => kartMap[String(k.kart)] = k);
    const drvMap = {}; drivers.forEach(d => drvMap[d.key] = d);
    this.result = { karts, drivers, sessions, kartMap, drvMap, L, sc, nObs: obs.length, obs };
    this.dirty = false;
    return this.result;
  }
  driverPriors(D, L) {
    const out = {};
    const R = this.ranking;
    const lv = [];
    for (const d of D) { const r = R && !d.startsWith('K#') ? R.get(d) : null; if (r) lv.push(r.lvl); }
    const m = lv.length ? lv.reduce((a, b) => a + b, 0) / lv.length : 0;
    const qUnknown = R ? R.quantileLvl(0.7) : m + 0.5;
    for (const d of D) {
      const r = R && !d.startsWith('K#') ? R.get(d) : null;
      if (r) out[d] = { mean: (r.lvl - m) * L / 100, sd: L / 100 * (0.18 + 0.30 / Math.max(1, r.carreras)), ranked: true, lvl: r.lvl, puesto: r.puesto };
      else out[d] = { mean: (qUnknown - m) * L / 100, sd: L / 100 * this.o.unknownSdPct, ranked: false };
    }
    return out;
  }
  // ritmo esperado (s relativos) de un piloto con un kart (kart puede ser null = kart medio)
  pace(key, kart) {
    const r = this.fit();
    let mean = 0, v = 0;
    const d = r.drvMap[key];
    if (d) { mean += d.eff; v += d.sd * d.sd; }
    else { const p = this.driverPriors([key], r.L)[key]; // piloto que aún no ha rodado
      // alinear con la escala del ajuste: usar media de pilotos ajustados con ranking
      mean += p.mean + this._priorOffset(); v += p.sd * p.sd; }
    if (kart != null && r.kartMap[String(kart)]) { const k = r.kartMap[String(kart)]; mean += k.eff; v += k.sd * k.sd; }
    else if (kart != null) v += Math.pow(this.o.kartPriorSd * r.sc, 2);
    return { mean, sd: Math.sqrt(v) };
  }
  _priorOffset() { // diferencia media entre estimación y prior de los pilotos ya ajustados
    const r = this.result; if (!r || !r.drivers.length) return 0;
    let s = 0, n = 0; for (const d of r.drivers) { s += d.eff - d.prior.mean; n++; }
    return n ? s / n : 0;
  }
  // nivel de cada piloto SOLO con este evento (para actualizar la clasificación al final)
  eventOnlyLevels() {
    const saved = this.ranking; this.ranking = null; this.dirty = true;
    const r = this.fit();
    this.ranking = saved; this.dirty = true;
    const best = Math.min(...r.drivers.map(d => d.eff));
    const counts = {}; for (const ob of r.obs) counts[ob.key] = (counts[ob.key] || 0) + 1;
    const out = r.drivers.filter(d => !d.key.startsWith('K#')).map(d => ({ key: d.key, name: d.name, pct: (d.eff - best) / r.L * 100, n: counts[d.key] || 0 }));
    this.fit();
    return out;
  }
  toJSON() { return { sessions: this.sessions, order: this.order, names: this.names }; }
  load(j) { this.sessions = j.sessions || {}; this.order = j.order || []; this.names = j.names || {}; this.dirty = true; }
}

module.exports = { EventModel, normCdf, quantile };
