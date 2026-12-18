'use strict';
// Clasificación de ritmo de Cataluña: % de vuelta respecto al más rápido, corregido por kart y sesión.
// Se enlazan los eventos a través de los pilotos que corren en varios; los recientes pesan más
// (cada 3 meses de antigüedad un evento cuenta la mitad) y quien tiene poca info se acerca a la media.
const { cholesky, cholSolve } = require('./linalg');
const { driverKey } = require('./names');

class Ranking {
  constructor(data) {
    this.data = data || { events: {}, pilots: [] };
    if (!this.data.eventMeta) this.data.eventMeta = {};
    this._index();
  }
  _index() {
    this.byKey = {};
    for (const p of this.data.pilots) this.byKey[p.key] = p;
    this.sortedLvl = this.data.pilots.map(p => p.lvl).sort((a, b) => a - b);
  }
  get(key) { return this.byKey[key] || this.byKey[driverKey(key)] || null; }
  quantileLvl(q) {
    const a = this.sortedLvl; if (!a.length) return 0;
    return a[Math.min(a.length - 1, Math.floor(q * (a.length - 1)))];
  }
  size() { return this.data.pilots.length; }
  // "Eres el top XX" y distancia al de delante
  position(key) {
    const p = this.get(key); if (!p) return null;
    const ps = this.data.pilots;
    const i = ps.indexOf(p);
    const prev = i > 0 ? ps[i - 1] : null;
    return { puesto: p.puesto, total: ps.length, gap: p.gap_pct, prev: prev ? { name: prev.piloto, puesto: prev.puesto, gap: p.lvl - prev.lvl } : null };
  }
  // Añadir un evento nuevo: rows = [{key, name, pct, n}] y recalcular todo
  addEvent(id, dateStr, rows) {
    for (const r of rows) {
      let p = this.byKey[r.key];
      if (!p) { p = { key: r.key, piloto: r.name, lvl: 0, carreras: 0 }; this.data.pilots.push(p); this.byKey[r.key] = p; }
      p[id] = +r.pct.toFixed(3);
      p['n_' + id] = r.n;
    }
    this.data.events[id] = dateStr;
    this.recompute();
  }
  removeEvent(id) {
    delete this.data.events[id];
    for (const p of this.data.pilots) { delete p[id]; delete p['n_' + id]; }
    this.data.pilots = this.data.pilots.filter(p => Object.keys(this.data.events).some(e => p[e] != null));
    this.recompute();
  }
  recompute(today) {
    today = today ? new Date(today) : new Date();
    const E = Object.keys(this.data.events);
    const P = this.data.pilots;
    const nE = E.length, nP = P.length, n = nE + nP;
    const A = new Float64Array(n * n), b = new Float64Array(n);
    E.forEach((e, j) => {
      const age = (today - new Date(this.data.events[e])) / 864e5 / 30.44;
      const we = Math.pow(0.5, Math.max(0, age) / 3);
      P.forEach((p, i) => {
        if (p[e] == null) return;
        const nn = p['n_' + e] != null ? p['n_' + e] : 3;
        const w = we * Math.min(1, nn / 3);
        const ia = j, ib = nE + i;
        A[ia * n + ia] += w; A[ib * n + ib] += w; A[ia * n + ib] += w; A[ib * n + ia] += w;
        b[ia] += w * p[e]; b[ib] += w * p[e];
      });
    });
    for (let i = nE; i < n; i++) A[i * n + i] += 0.03;   // ridge hacia la media
    for (let i = 0; i < n; i++) A[i * n + i] += 1e-9;
    const x = cholSolve(cholesky(A, n), n, b);
    P.forEach((p, i) => { p.lvl = x[nE + i]; p.carreras = E.filter(e => p[e] != null).length; });
    P.sort((a, b) => a.lvl - b.lvl);
    const best = P.length ? P[0].lvl : 0;
    P.forEach((p, i) => { p.puesto = i + 1; p.gap_pct = +(p.lvl - best).toFixed(3); });
    this._index();
  }
  toJSON() { return this.data; }
}

// Qué clasificación usar al arrancar: la local (con los eventos cerrados en este ordenador) o la oficial que
// llega con cada versión (data/ranking_base.json). La oficial manda en cuanto es más nueva que la que sirvió
// de base a la local: así todos los ordenadores acaban con los mismos números y no se separan.
// La local guarda en baseGenerated de qué oficial salió; las copias antiguas no lo tienen y se comparan por generated.
function pickRankingData(local, base) {
  if (!base) return local || null;
  if (!local) return base;
  const from = local.baseGenerated || local.generated || '';
  return String(base.generated || '') > String(from) ? base : local;
}

module.exports = { Ranking, pickRankingData };
