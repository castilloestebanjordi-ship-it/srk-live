'use strict';
// Modelo del evento: ritmo(piloto, sesión) = pista(sesión) + piloto + kart + ruido
// - Los karts empiezan SIEMPRE en 0 (sin memoria de otros eventos: las caretas cambian).
// - Los pilotos parten de su nivel en la clasificación de Cataluña (si están) con incertidumbre.
// - Todo se re-estima con cada vuelta: cuantas más sesiones, más sólida la lectura.
const { cholesky, cholSolve, invDiag } = require('./linalg');
const { driverKey, isGeneric, makeKeyResolver } = require('./names');
const { held } = require('./steady');

const DEF = {
  kartPriorSd: 0.30,      // s/vuelta (a 60 s de vuelta)
  lapSd: 0.35,            // ruido de una vuelta suelta
  paceSd: 0.12,           // variación de ritmo de un piloto entre sesiones
  unknownSdPct: 0.75,     // % de vuelta para pilotos sin historial
  unknownQ: 0.5,          // un piloto que no está en la clasificación: de media
  rankSdPct: 1.0,         // % de vuelta: lo que se puede equivocar la clasificación (sale de otros circuitos y karts)
  bestK: 3,               // media de las k mejores vueltas válidas
  avionThr: 0.15,         // s/vuelta (a 60 s) para que un kart sea avión/pote
  confThr: 0.75,          // prob. mínima para marcarlo (calibrada con los 6 Open Sprint Osona 2026)
  maxLabel: 5,            // nunca más de 5 aviones ni 5 potes
  driftSd: 0.07,          // s/vuelta que puede cambiar un kart de una sesión a otra (mecánica, neumáticos…)
  wetKartSd: 0.20,        // s/vuelta: un kart en mojado no rinde igual que en seco
  wetDrvSd: 0.30,         // s/vuelta: hay pilotos mejores o peores en mojado
  wetPct: 1.05,           // sesión en mojado: mediana un 5 % más lenta que la del evento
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
  // Observaciones ya hechas (la clasificación común las recibe así, sin las vueltas una a una)
  setObs(obs, best) { this._fixed = obs; this._wet(best); for (const o of obs) o.wet = !!this.sessions[o.s].wet; this.dirty = true; }
  observations() {
    if (this._fixed) return this._fixed;
    const obs = [];
    // sesiones en mojado: mediana de vuelta >10 % más lenta que la mediana del evento
    // Mojado: se compara cada sesión con las demás DESCONTANDO quién corre en ella (un grupo Silver es más
    // lento por pilotos, no por la pista). Mejor vuelta de cada piloto, piloto y sesión por mínimos cuadrados.
    const bestOf = [];
    for (const sk of this.order) {
      const s = this.sessions[sk]; if (s.laps.length < 3 || s.excluded) continue;
      const by = {};
      for (const l of s.laps) by[l.key] = Math.min(by[l.key] || 1e9, l.t);
      const m = quantile(Object.values(by), 0.5);
      for (const [key, t] of Object.entries(by)) if (t < m * 1.15) bestOf.push({ sk, key, t });
    }
    this._wet(bestOf);
    for (const sk of this.order) {
      const s = this.sessions[sk]; if (s.excluded || s.laps.length < 3) continue;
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
        obs.push({ s: sk, key, kart: +kart || kart, pace, k, n: ts.length, wet: s.wet });
      }
    }
    return obs;
  }
  // Qué sesiones fueron en mojado, descontando quién corría en cada una
  _wet(bestOf) {
    const by = {}, sEff = {}, dEff = {};
    for (const b of bestOf) (by[b.sk] = by[b.sk] || []).push(b.t);
    for (const sk of Object.keys(by)) sEff[sk] = quantile(by[sk], 0.5);
    for (let it = 0; it < 12; it++) {
      const dd = {}, ss = {};
      for (const b of bestOf) (dd[b.key] = dd[b.key] || []).push(b.t - sEff[b.sk]);
      for (const [k, a] of Object.entries(dd)) dEff[k] = quantile(a, 0.5);
      for (const b of bestOf) (ss[b.sk] = ss[b.sk] || []).push(b.t - dEff[b.key]);
      for (const [k, a] of Object.entries(ss)) sEff[k] = quantile(a, 0.5);
    }
    const ref = Math.min(...Object.values(sEff));
    for (const sk of this.order) { const s = this.sessions[sk]; s.wet = s.wetManual != null ? !!s.wetManual : !!(sEff[sk] != null && isFinite(ref) && sEff[sk] > ref * this.o.wetPct); }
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
  // Ajuste conjunto: ritmo = pista(sesión) + piloto (+ piloto en mojado) + kart(sesión) (+ kart en mojado) + ruido
  // - El kart puede cambiar poco a poco de una sesión a otra (paseo aleatorio): un kart que cae se ve caer,
  //   y lo de hace muchas sesiones pesa menos que lo de ahora.
  // - El mojado tiene su propia diferencia por kart y por piloto: lo que hizo un kart en mojado no lo
  //   convierte en avión en seco (ni al revés).
  // - La lectura que se enseña es la de AHORA: la última sesión y sus condiciones.
  // - Las incertidumbres se recalibran con los propios residuos: si el evento es más ruidoso de lo previsto,
  //   la app se fía menos (y marca menos).
  fit() {
    if (!this.dirty && this.result) return this.result;
    const obs = this.observations();
    const o = this.o;
    if (!obs.length) { this.result = { karts: [], drivers: [], sessions: {}, kartMap: {}, drvMap: {}, L: 60, sc: 1, nObs: 0, obs: [], wetNow: false }; this.dirty = false; return this.result; }
    const dryObs = obs.filter(x => !x.wet);
    const L = quantile((dryObs.length ? dryObs : obs).map(x => x.pace), 0.5);
    const sc = L / 60;
    // sesiones en orden de tiempo (las que tienen vueltas válidas)
    const S = this.order.filter(sk => obs.some(x => x.s === sk));
    const D = [...new Set(obs.map(x => x.key))], K = [...new Set(obs.map(x => String(x.kart)))];
    const wetS = new Set(obs.filter(x => x.wet).map(x => x.s));
    const anyWet = wetS.size > 0;
    let n = 0;
    const si = {}, di = {}, dwi = {}, kti = {}, kwi = {};
    S.forEach(s => si[s] = n++);
    D.forEach(d => di[d] = n++);
    if (anyWet) D.forEach(d => dwi[d] = n++);
    K.forEach(k => { kti[k] = S.map(() => n++); });
    if (anyWet) K.forEach(k => kwi[k] = n++);
    const pr = this.driverPriors(D, L);
    const prec = new Float64Array(n), pm = new Float64Array(n);
    for (const s of S) prec[si[s]] = 1e-6;
    D.forEach(d => { const p = pr[d]; prec[di[d]] = 1 / (p.sd * p.sd); pm[di[d]] = p.mean; if (anyWet) prec[dwi[d]] = 1 / Math.pow(o.wetDrvSd * sc, 2); });
    const vk = Math.pow(o.kartPriorSd * sc, 2), vq = Math.pow(o.driftSd * sc, 2);
    if (anyWet) K.forEach(k => { prec[kwi[k]] = 1 / Math.pow(o.wetKartSd * sc, 2); });
    const sMean = {};
    for (const x of obs) (sMean[x.s] = sMean[x.s] || []).push(x.pace);
    S.forEach(s => { pm[si[s]] = quantile(sMean[s], 0.5); });
    const idxOf = ob => {
      const r = [si[ob.s], di[ob.key], kti[String(ob.kart)][S.indexOf(ob.s)]];
      if (ob.wet) r.push(dwi[ob.key], kwi[String(ob.kart)]);
      return r;
    };
    const baseVar = ob => Math.pow(o.lapSd * sc, 2) / ob.k + Math.pow(o.paceSd * sc, 2);
    let w = obs.map(() => 1), x, Lc;
    for (let it = 0; it < 3; it++) {
      const A = new Float64Array(n * n), b = new Float64Array(n);
      for (let i = 0; i < n; i++) { A[i * n + i] += prec[i]; b[i] += prec[i] * pm[i]; }
      // karts: el primero con su prior; de una sesión a la siguiente, paseo aleatorio
      for (const k of K) {
        const ix = kti[k];
        A[ix[0] * n + ix[0]] += 1 / vk;
        for (let j = 1; j < ix.length; j++) {
          const a = ix[j - 1], c = ix[j];
          A[a * n + a] += 1 / vq; A[c * n + c] += 1 / vq; A[a * n + c] -= 1 / vq; A[c * n + a] -= 1 / vq;
        }
      }
      obs.forEach((ob, j) => {
        const v = baseVar(ob) / w[j];
        const idx = idxOf(ob);
        for (const a of idx) { b[a] += ob.pace / v; for (const c of idx) A[a * n + c] += 1 / v; }
      });
      Lc = cholesky(A, n);
      x = cholSolve(Lc, n, b);
      // Huber: rebajar peso a observaciones raras (kart averiado, trompo...)
      obs.forEach((ob, j) => {
        const r = (ob.pace - idxOf(ob).reduce((a, i) => a + x[i], 0)) / Math.sqrt(baseVar(ob));
        ob.resid = r; w[j] = Math.abs(r) > 2.5 ? 2.5 / Math.abs(r) : 1;
      });
    }
    // calibración: si los residuos son más grandes de lo esperado, todas las incertidumbres crecen
    // (cada residuo se corrige por lo que esa misma observación ha movido el ajuste: 1 − h)
    let rr = 0, dfree = 0;
    obs.forEach((ob, j) => {
      const idx = idxOf(ob), e = new Float64Array(n); idx.forEach(i => e[i] += 1);
      const z = cholSolve(Lc, n, e), v = baseVar(ob) / w[j];
      const h = Math.min(0.99, idx.reduce((a, i) => a + z[i], 0) / v);
      rr += Math.min(ob.resid * ob.resid, 9) * w[j]; dfree += 1 - h;
    });
    const infl = dfree >= 8 ? Math.sqrt(Math.max(1, Math.min(4, rr / dfree))) : 1;
    // lectura de AHORA: último paso del kart (+ mojado si la última sesión fue en mojado)
    const last = S.length - 1, wetNow = wetS.has(S[last]);
    const cur = k => { const c = [kti[k][last]]; if (wetNow) c.push(kwi[k]); return c; };
    const val = c => c.reduce((a, i) => a + x[i], 0);
    const varOf = c => { const e = new Float64Array(n); c.forEach(i => e[i] += 1); const z = cholSolve(Lc, n, e); return c.reduce((a, i) => a + z[i], 0); };
    const kMean = K.reduce((a, k) => a + val(cur(k)), 0) / K.length;
    const thr = o.avionThr * sc;
    let karts = K.map(k => {
      const eff = val(cur(k)) - kMean, sd = Math.sqrt(varOf(cur(k))) * infl;
      const os = obs.filter(ob => String(ob.kart) === k);
      // ¿ha cambiado? diferencia entre ahora y su primera sesión con datos
      const firstS = Math.min(...os.map(ob => S.indexOf(ob.s)));
      const trend = x[kti[k][last]] - x[kti[k][firstS]];
      return {
        kart: isNaN(+k) ? k : +k, eff, sd,
        pFast: normCdf(-eff / sd), pAvion: normCdf((-thr - eff) / sd), pPote: normCdf((eff - thr) / sd),
        label: '', trend,
        // solidez: cuánto ha reducido la incertidumbre lo visto, frente a no saber nada del kart hoy
        solidez: Math.max(0, Math.min(1, 1 - sd / (Math.sqrt(vk + vq * last + (wetNow ? Math.pow(o.wetKartSd * sc, 2) : 0)) * infl))),
        nSes: new Set(os.map(z => z.s)).size, nLaps: os.reduce((a, z) => a + z.n, 0),
        nWet: os.filter(z => z.wet).length,
        drivers: [...new Set(os.map(z => z.key))].map(dk => this.names[dk] || dk),
      };
    });
    // etiquetas: solo los que están claramente lejos de la media, y como mucho 5 por lado
    // (quien ya la tiene la conserva hasta que deja de estar claro: si no, parpadea al pasar rozando el umbral)
    const pA = k => k.pAvion + held(this._was, k.kart, 'avion'), pP = k => k.pPote + held(this._was, k.kart, 'pote');
    const av = karts.filter(k => pA(k) >= o.confThr).sort((a, b) => pA(b) - pA(a) || a.eff - b.eff).slice(0, o.maxLabel);
    const po = karts.filter(k => pP(k) >= o.confThr).sort((a, b) => pP(b) - pP(a) || b.eff - a.eff).slice(0, o.maxLabel);
    av.forEach(k => k.label = 'avion'); po.forEach(k => k.label = 'pote');
    this._was = {}; for (const k of karts) if (k.label) this._was[k.kart] = k.label;
    karts = karts.sort((a, b) => a.eff - b.eff);
    // karts que han salido a pista pero aún no tienen vueltas válidas: también se enseñan (sin datos)
    const seenK = new Set(K);
    for (const sk of this.order) { const s = this.sessions[sk];
      for (const e of Object.values(s.entries || {})) if (e.kart != null && e.kart !== '' && !seenK.has(String(e.kart))) { seenK.add(String(e.kart)); karts.push({ kart: isNaN(+e.kart) ? e.kart : +e.kart, eff: 0, sd: o.kartPriorSd * sc, pFast: 0.5, pAvion: 0, pPote: 0, label: '', trend: 0, solidez: 0, nSes: 0, nLaps: 0, nWet: 0, drivers: [] }); }
      for (const l of s.laps) if (l.kart != null && !seenK.has(String(l.kart))) { seenK.add(String(l.kart)); karts.push({ kart: isNaN(+l.kart) ? l.kart : +l.kart, eff: 0, sd: o.kartPriorSd * sc, pFast: 0.5, pAvion: 0, pPote: 0, label: '', trend: 0, solidez: 0, nSes: 0, nLaps: 0, nWet: 0, drivers: [] }); }
    }
    const dg = invDiag(Lc, n, D.map(d => di[d]));
    const drivers = D.map(d => ({ key: d, name: this.names[d] || d, eff: x[di[d]], sd: Math.sqrt(dg[di[d]]) * infl, prior: pr[d] }))
      .sort((a, b) => a.eff - b.eff);
    const sessions = {}; S.forEach(s => sessions[s] = x[si[s]]);
    const kartMap = {}; karts.forEach(k => kartMap[String(k.kart)] = k);
    const drvMap = {}; drivers.forEach(d => drvMap[d.key] = d);
    this.result = { karts, drivers, sessions, kartMap, drvMap, L, sc, nObs: obs.length, obs, wetNow, infl };
    this.dirty = false;
    return this.result;
  }
  driverPriors(D, L) {
    const out = {};
    const R = this.ranking;
    const lv = [];
    for (const d of D) { const r = R && !d.startsWith('K#') ? R.get(d) : null; if (r) lv.push(r.lvl); }
    const m = lv.length ? lv.reduce((a, b) => a + b, 0) / lv.length : 0;
    const qUnknown = R ? R.quantileLvl(this.o.unknownQ) : m + 0.5;
    for (const d of D) {
      const r = R && !d.startsWith('K#') ? R.get(d) : null;
      if (r) out[d] = { mean: (r.lvl - m) * L / 100, sd: L / 100 * (this.o.rankSdPct + 0.30 / Math.max(1, r.carreras)), ranked: true, lvl: r.lvl, puesto: r.puesto };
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
  eventOnlyLevels(once) {
    const saved = this.ranking; this.ranking = null; this.dirty = true;
    const r = this.fit();
    this.ranking = saved; this.dirty = true;
    const best = Math.min(...r.drivers.map(d => d.eff));
    const counts = {}; for (const ob of r.obs) counts[ob.key] = (counts[ob.key] || 0) + 1;
    const out = r.drivers.filter(d => !d.key.startsWith('K#')).map(d => ({ key: d.key, name: d.name, pct: (d.eff - best) / r.L * 100, n: counts[d.key] || 0 }));
    if (!once) this.fit();
    return out;
  }
  toJSON() { return { sessions: this.sessions, order: this.order, names: this.names }; }
  load(j) { this.sessions = j.sessions || {}; this.order = j.order || []; this.names = j.names || {}; this.dirty = true; }
}

module.exports = { EventModel, normCdf, quantile };
