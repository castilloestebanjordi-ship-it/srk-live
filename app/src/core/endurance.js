'use strict';
// Modo resistencia: los dorsales son de los equipos y van cambiando de kart en cada parada.
//
// 1) Ritmo de cada stint. Cada vez que un equipo sale del box empieza un stint con un kart que no sabemos
//    cuál es. Vuelta = pista(franja de 10 min) + piloto + kart del stint + ruido. La franja recoge que la
//    pista se engoma, la noche, el cambio de sentido…; el piloto sale del nombre que da el live timing.
// 2) Qué kart físico es cada uno. La cola del box se modela tal como funciona: N columnas, el equipo que
//    entra sortea una columna, se lleva el primer kart de esa columna y deja el suyo al final de ella.
//    Como no se sabe qué columna le tocó, se siguen muchas historias posibles a la vez (partículas) y se
//    les da más peso a las que explican mejor los ritmos: si un kart físico pasa por varios equipos,
//    sus stints deberían parecerse. Lo que identifiques a mano («el 29 lleva el kart 12», «el 29 sacó
//    la columna verde») manda sobre el cálculo.
// 3) Con eso se sabe, en cada momento, qué karts buenos y malos hay en pista y en cada hueco del box,
//    y cuánto ganarías parando ahora.
const { cholesky, cholSolve, invDiag } = require('./linalg');
const { normCdf, quantile } = require('./model');

const DEF = {
  nKarts: 0,            // karts en total (con los de reserva). 0 = equipos + columnas
  cols: 3,              // columnas del box (las que se sortean)
  rows: 1,              // karts esperando en cada columna al empezar
  pitMin: 90,           // s, parada mínima (pit-in → pit-out)
  longStops: 0,         // paradas largas obligatorias (p. ej. cambio de sentido), incluidas en «stops»
  longSec: 300,         // s, duración de la parada larga
  pitClosed: null,      // [desde, hasta] en minutos de carrera con el box cerrado
  stintMin: 15 * 60,    // s, sin contar el tiempo en box
  stintMax: 45 * 60,
  stops: 5,             // paradas obligatorias
  chains: 6,            // cadenas de búsqueda de historias
  sweeps: 4,            // pasadas por análisis
  binSec: 600,          // franjas de pista
  kartSd: 0.30,         // s/vuelta a 60 s (como en sprint)
  driverSd: 0.60,
  thr: 0.15,            // s/vuelta para avión / pote
  confThr: 0.75,        // prob. mínima para marcarlo (como en sprint)
  maxLabel: 5,          // nunca más de 5 aviones ni 5 potes
  seed: 12345,
};

function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

class EnduranceEngine {
  constructor(opts) {
    this.o = Object.assign({}, DEF, opts || {});
    this.rand = mulberry(this.o.seed);
    this.teams = {};        // id -> {id, name, inPit, pitInTs, pitOutTs, stint, stops, laps:[], drivers}
    this.stints = [];       // {i, team, start, end, laps:[{t, ts, driver}], kart:{particle -> latent} (en partículas)}
    this.events = [];       // historial para re-simular (pits y datos manuales)
    this.manual = { kart: [], column: [], printedEff: {} };
    this.predictions = [];  // lo que se esperaba en cada parada, para medir después si acertó
    this.started = false;
    this.P = null;          // partículas
    this.fitCache = null;
    this.lapRef = null;
  }
  set(opts) { Object.assign(this.o, opts); this._rebuild(); }
  team(id, name) {
    id = String(id);
    if (!this.teams[id]) this.teams[id] = { id, name: name || id, inPit: false, pitInTs: null, pitOutTs: null, stint: null, stops: 0, pitTimes: [], lastLapTs: null, laps: 0, crossings: [] };
    if (name) this.teams[id].name = name;
    return this.teams[id];
  }
  // Salida de la carrera: cada equipo arranca con su kart (el de la qualy).
  start(ts, teamList) {
    if (teamList) for (const t of teamList) this.team(t.id, t.name);
    if (!(ts > 1e11)) ts = Date.now();
    this.started = true; this.t0 = ts;
    for (const tm of Object.values(this.teams)) if (!tm.stint) this._newStint(tm, ts, true);
    this._rebuild();
  }
  // Hora de salida de la carrera: la primera vuelta de los stints de carrera menos su tiempo
  raceStart() {
    if (this.raceStartFixed) return this.raceStartFixed;
    let t = Infinity;
    for (const s of this.stints) if ((s.phase || (s.first && !this.hadPhase)) && s.laps[0]) t = Math.min(t, s.laps[0].ts - (s.laps[0].t || 0) * 1000);
    return isFinite(t) ? t : null;
  }
  longDone(tm) { return tm.pitTimes.filter(x => x >= this.o.longSec * 800).length; }
  // ¿Está cerrado el box ahora? (minutos de carrera)
  pitClosedNow(now) {
    const pc = this.o.pitClosed, rs = this.raceStart();
    if (!pc || rs == null || !now) return false;
    const m = (now - rs) / 60000; return m >= pc[0] && m < pc[1];
  }
  // Empieza la carrera después de la clasificación: mismo kart, pero stint, paradas y tiempos desde cero.
  newPhase(ts) {
    if (!this.started) return;
    if (!(ts > 1e11)) ts = Date.now();
    this.hadPhase = true;
    for (const tm of Object.values(this.teams)) {
      const s = this.stints[tm.stint]; if (s && s.end == null) s.end = ts;
      tm.inPit = false; tm.stops = 0; tm.stopsApex = 0; tm.pitTimes = []; tm.crossings = []; tm.laps = 0;
      // la hora de inicio la pone la primera vuelta (la sesión de carrera se carga antes de la salida)
      const ns = this._newStint(tm, ts, false); ns.phase = true; ns.start = 0;
      this.events.push({ type: 'stint', team: tm.id, ts, stint: ns.i, phase: true });
    }
    this.predictions = [];
    this.fitCache = null; this._rebuild();
  }
  _newStint(tm, ts, first) {
    const s = { i: this.stints.length, team: tm.id, start: ts, end: null, laps: [], first: !!first };
    this.stints.push(s); tm.stint = s.i; tm.pitOutTs = ts;
    return s;
  }
  lap(teamId, t, ts, driver) {
    const tm = this.team(teamId);
    if (!this.started) { this.start(ts); }
    // vueltas imposibles (p. ej. 3,5 s al pasar por la línea del pit lane) no cuentan como paso por meta
    const ref = this.lapRef;
    if (ref && t > 0 && t < 0.6 * ref) return;
    tm.laps++; tm.crossings.push(ts); tm.lastLapTs = ts;
    if (tm.inPit) return;                       // vuelta con la parada dentro
    const s = this.stints[tm.stint]; if (!s) return;
    s.laps.push({ t, ts, driver: driver || null });
    this.fitCache = null;
  }
  pitIn(teamId, ts) {
    const tm = this.team(teamId);
    if (!this.started || tm.inPit) return;
    // antes de la parada: lo que el modelo espera que le toque (primer kart de una columna al azar)
    if (this.o.track !== false) {
      try {
        const a = this.analyze(ts);
        const fr = a && a.box.map(c => c[0]).filter(Boolean);
        if (fr && fr.length) this.predictions.push({ team: tm.id, ts, stopNo: tm.stops + 1,
          exp: fr.reduce((x, q) => x + q.eff, 0) / fr.length, pAvion: fr.reduce((x, q) => x + q.pAvion, 0) / fr.length, pPote: fr.reduce((x, q) => x + q.pPote, 0) / fr.length });
      } catch (e) {}
    }
    tm.inPit = true; tm.pitInTs = ts; tm.stops++;
    const s = this.stints[tm.stint]; if (s) { s.end = ts; s.inLapDrop = true; }
    this.events.push({ type: 'swap', team: tm.id, ts, stopNo: tm.stops });
  }
  pitOut(teamId, ts) {
    const tm = this.team(teamId);
    if (!tm.inPit) return;
    const dur = ts - tm.pitInTs;
    // entrar y salir en mucho menos que la parada mínima no es una parada (paso por el pit lane, error del
    // live timing): se deshace y el stint sigue
    if (dur < 0.5 * this.o.pitMin * 1000) {
      tm.inPit = false; tm.stops = Math.max(0, tm.stops - 1);
      for (let i = this.events.length - 1; i >= 0; i--) if (this.events[i].type === 'swap' && this.events[i].team === tm.id) { this.events.splice(i, 1); break; }
      const s = this.stints[tm.stint]; if (s) { s.end = null; s.inLapDrop = false; }
      for (let i = this.predictions.length - 1; i >= 0; i--) if (this.predictions[i].team === tm.id) { this.predictions.splice(i, 1); break; }
      this._rebuild && this._rebuild();
      return;
    }
    // una «parada» de más de 15 min no es una parada (coche retirado, corte del live timing…): no cuenta para el coste
    tm.inPit = false; if (dur < 15 * 60e3) tm.pitTimes.push(dur);
    const s = this._newStint(tm, ts, false); s.outLapDrop = true;
    this.events.push({ type: 'stint', team: tm.id, ts, stint: s.i });
  }
  // ----- lo que se ve en el box -----
  // El kart que lleva AHORA el equipo es el que tiene este número pintado
  setKart(teamId, printed, ts) { this.manual.kart.push({ team: String(teamId), printed: String(printed), stopNo: this.team(teamId).stops, ts }); this._rebuild(); }
  // En su parada n.º stopNo (por defecto la última) el equipo sacó la columna col (0..cols-1)
  setColumn(teamId, col, stopNo) { const tm = this.team(teamId); this.manual.column.push({ team: tm.id, col: +col, stopNo: stopNo || tm.stops }); this._rebuild(); }
  // Lo que vale el kart con este número pintado, visto en los entrenos
  setPrintedEffect(printed, eff, sd) { this.manual.printedEff[String(printed)] = { eff, sd: sd || 0.12 }; this.fitCache = null; }
  clearManual() { this.manual = { kart: [], column: [], printedEff: this.manual.printedEff }; this._rebuild(); }

  // karts en total: los que diga el usuario; si no, equipos + los que caben esperando en el box
  nKarts() { const T = Object.keys(this.teams).length; return this.o.nKarts ? Math.max(this.o.nKarts, T + 1) : T + Math.max(1, this.o.cols * this.o.rows); }

  // ----- historias posibles de qué kart lleva cada uno -----
  // Una historia = qué columna sacó cada equipo en cada parada. Con eso, el box es determinista: se sabe
  // qué kart físico usó cada stint y qué hay en cada hueco. Se buscan las historias que mejor explican los
  // ritmos con un muestreo de Gibbs (se cambia la columna de una parada cada vez, probando las C opciones),
  // usando TODO lo visto hasta ahora: un stint de dentro de una hora aclara una parada de hace dos.
  _sim(draws) {
    const ids = Object.keys(this.teams).sort((a, b) => (+a || 0) - (+b || 0) || a.localeCompare(b));
    const N = this.nKarts(), C = Math.max(1, this.o.cols);
    const kartOf = {}; ids.forEach((id, i) => { kartOf[id] = i; });
    const queues = Array.from({ length: C }, () => []);
    for (let k = ids.length, j = 0; k < N; k++, j++) queues[j % C].push(k);
    const stintKart = {}, label = {}, byLabel = {};
    let dead = false;
    const lab = (lat, pr) => {
      if (label[lat] != null && label[lat] !== pr) dead = true;
      if (byLabel[pr] != null && byLabel[pr] !== lat) dead = true;
      label[lat] = pr; byLabel[pr] = lat;
    };
    for (const s of this.stints) if (s.first) stintKart[s.i] = kartOf[s.team];
    for (const m of this.manual.kart) if (m.stopNo === 0) lab(kartOf[m.team], m.printed);
    let si = 0;
    for (const e of this.events) {
      if (e.type === 'swap') {
        let j = draws[si++] || 0;
        if (!queues[j].length) { for (let d = 1; d < C; d++) if (queues[(j + d) % C].length) { j = (j + d) % C; break; } }
        if (queues[j].length) { const out = queues[j].shift(); queues[j].push(kartOf[e.team]); kartOf[e.team] = out; }
        for (const m of this.manual.kart) if (m.team === e.team && m.stopNo === e.stopNo) lab(kartOf[e.team], m.printed);
      } else if (e.type === 'stint') stintKart[e.stint] = kartOf[e.team];
    }
    return { kartOf, queues, stintKart, label, byLabel, dead };
  }
  _ll(st, fit, tau2) {
    if (st.dead) return -Infinity;
    let lw = 0;
    for (const list of Object.values(this._kartObs(st, fit))) {
      let a = 0, b = 0; for (const [e, w] of list) { a += 1 / w; b += e / w; }
      lw += -0.5 * Math.log(1 + tau2 * a) + 0.5 * tau2 * b * b / (1 + tau2 * a);
    }
    return lw;
  }
  _forced() {
    const f = {}; let si = 0;
    for (const e of this.events) if (e.type === 'swap') { const m = this.manual.column.find(m => m.team === e.team && m.stopNo === e.stopNo); if (m) f[si] = m.col; si++; }
    return f;
  }
  // ----- filtro de partículas (por defecto) -----
  // Se recorre la carrera en orden. Cada partícula es un box posible: qué kart físico hay en cada hueco y qué
  // se sabe de cada kart (media y varianza de su efecto). En cada parada el kart que entra se queda con lo que
  // se sabe de él (sus stints), y para el que sale se prueban las columnas: pesa más la columna cuyo primer
  // kart explica mejor los tiempos del stint siguiente. Si el que "debía" ser bueno no aparece rápido en
  // pista, las partículas que lo dejan en el box ganan peso. Con una sola columna no hay nada que adivinar.
  _searchPF(nP) {
    const ids = Object.keys(this.teams).sort((a, b) => (+a || 0) - (+b || 0) || a.localeCompare(b));
    const N = this.nKarts(), C = Math.max(1, this.o.cols);
    const fit = this.fit(), tau2 = Math.pow(this.o.kartSd * fit.scale, 2), forced = this._forced();
    const obsOf = si => { const f = fit.stint[si]; return f && f.n >= 3 ? f : null; };
    const prEff = pr => { const pe = this.manual.printedEff[pr]; return pe ? [pe.eff * fit.scale, Math.pow(pe.sd * fit.scale, 2)] : null; };
    const upd = (P, k, e, w) => { const v = P.kv[k], m = P.km[k]; const g = v / (v + w); P.km[k] = m + g * (e - m); P.kv[k] = v * (1 - g); };
    const lab = (P, k, pr) => {
      if (P.label[k] != null && P.label[k] !== pr) return false;
      if (P.byLabel[pr] != null && P.byLabel[pr] !== k) return false;
      if (P.label[k] == null) { P.label = Object.assign({}, P.label, { [k]: pr }); P.byLabel = Object.assign({}, P.byLabel, { [pr]: k }); const o = prEff(pr); if (o) upd(P, k, o[0], o[1]); }
      return true;
    };
    // primer stint de cada equipo y stint que sigue a cada parada
    const firstStint = {}; for (const s of this.stints) if (s.first) firstStint[s.team] = s.i;
    const nextStint = []; { const pend = {}; let si = 0;
      for (const e of this.events) { if (e.type === 'swap') pend[e.team] = si++; else if (e.type === 'stint' && pend[e.team] != null) { nextStint[pend[e.team]] = e.stint; delete pend[e.team]; } } }
    // estado inicial
    const kartOf0 = {}; ids.forEach((id, i) => { kartOf0[id] = i; });
    const q0 = Array.from({ length: C }, () => []);
    for (let k = ids.length, j = 0; k < N; k++, j++) q0[j % C].push(k);
    let Ps = [];
    for (let n = 0; n < nP; n++) {
      const P = { kartOf: Object.assign({}, kartOf0), queues: q0.map(q => q.slice()), km: new Float64Array(N), kv: new Float64Array(N).fill(tau2), label: {}, byLabel: {}, lw: 0, draws: [] };
      for (const id of ids) { const f = obsOf(firstStint[id]); if (f) upd(P, P.kartOf[id], f.obs, f.obsVar); }
      let okP = true; for (const m of this.manual.kart) if (m.stopNo === 0) okP = lab(P, P.kartOf[m.team], m.printed) && okP;
      if (!okP) P.lw = -Infinity;
      Ps.push(P);
    }
    const clone = P => ({ kartOf: Object.assign({}, P.kartOf), queues: P.queues.map(q => q.slice()), km: P.km.slice(), kv: P.kv.slice(), label: P.label, byLabel: P.byLabel, lw: 0, draws: P.draws.slice() });
    const resample = () => {
      const mx = Math.max(...Ps.map(P => P.lw));
      if (!isFinite(mx)) { for (const P of Ps) P.lw = 0; return; }
      const w = Ps.map(P => Math.exp(P.lw - mx)), z = w.reduce((a, b) => a + b, 0);
      const ess = z * z / w.reduce((a, b) => a + b * b, 0);
      if (ess > nP / 2) return;
      const out = []; let u = this.rand() * z / nP, c = w[0], i = 0;
      for (let n = 0; n < nP; n++) { const t = u + n * z / nP; while (t > c && i < nP - 1) c += w[++i]; out.push(clone(Ps[i])); }
      Ps = out;
    };
    let si = 0;
    for (const e of this.events) {
      if (e.type === 'stint' && e.phase) {   // nueva fase (clasificación → carrera): mismo kart, más datos de él
        const f = obsOf(e.stint);
        if (f) for (const P of Ps) if (P.lw !== -Infinity) upd(P, P.kartOf[e.team], f.obs, f.obsVar);
        continue;
      }
      if (e.type !== 'swap') continue;
      const f = obsOf(nextStint[si]), fc = forced[si];
      for (const P of Ps) {
        if (P.lw === -Infinity) { P.draws.push(0); continue; }
        const cand = [];
        for (let j = 0; j < C; j++) {
          if (fc != null && j !== fc) continue;
          if (!P.queues[j].length) continue;
          const k = P.queues[j][0];
          // verosimilitud del stint siguiente si sale con el kart k
          const l = f ? -0.5 * Math.log(P.kv[k] + f.obsVar) - 0.5 * Math.pow(f.obs - P.km[k], 2) / (P.kv[k] + f.obsVar) : 0;
          cand.push([j, l]);
        }
        if (!cand.length) { P.draws.push(0); continue; }
        const mx = Math.max(...cand.map(c => c[1])), ps = cand.map(c => Math.exp(c[1] - mx)), z = ps.reduce((a, b) => a + b, 0);
        let u = this.rand() * z, x = 0; while (u > ps[x] && x < ps.length - 1) { u -= ps[x]; x++; }
        const j = cand[x][0];
        // peso: media de las verosimilitudes de las columnas posibles (elección guiada)
        P.lw += mx + Math.log(z / (fc != null ? 1 : C));
        const out = P.queues[j].shift(); P.queues[j].push(P.kartOf[e.team]); P.kartOf[e.team] = out; P.draws.push(j);
        if (f) upd(P, out, f.obs, f.obsVar);
        for (const m of this.manual.kart) if (m.team === e.team && m.stopNo === e.stopNo && !lab(P, out, m.printed)) P.lw = -Infinity;
      }
      si++;
      resample();
    }
    const mx = Math.max(...Ps.map(P => P.lw));
    const w = Ps.map(P => isFinite(mx) ? Math.exp(P.lw - mx) : 1), z = w.reduce((a, b) => a + b, 0) || 1;
    this.P = Ps.map((P, i) => Object.assign(P, { w: w[i] / z }));
    this._searchedAt = this._infoMark();
  }

  // sweeps: cuántas pasadas de Gibbs; chains: cuántas cadenas independientes
  _search(sweeps, chains) {
    if (this.o.method !== 'gibbs') return this._searchPF(this.o.particles || 600);
    const nSw = this.events.filter(e => e.type === 'swap').length, C = Math.max(1, this.o.cols);
    const fit = this.fit(), tau2 = Math.pow(this.o.kartSd * fit.scale, 2), forced = this._forced();
    this.chains = this.chains || [];
    while (this.chains.length < chains) this.chains.push([]);
    const samples = [];
    for (const ch of this.chains) {
      while (ch.length < nSw) ch.push(Math.floor(this.rand() * C));
      ch.length = nSw;
      for (const [i, c] of Object.entries(forced)) ch[i] = c;
      let cur = this._ll(this._sim(ch), fit, tau2);
      for (let sw = 0; sw < sweeps; sw++) {
        for (let i = nSw - 1; i >= 0; i--) {
          if (forced[i] != null || C === 1) continue;
          const lls = [], old = ch[i];
          for (let j = 0; j < C; j++) { if (j === old) { lls.push(cur); continue; } ch[i] = j; lls.push(this._ll(this._sim(ch), fit, tau2)); }
          const mx = Math.max(...lls);
          if (!isFinite(mx)) { ch[i] = old; continue; }
          const ps = lls.map(l => Math.exp(l - mx)), z = ps.reduce((a, b) => a + b, 0);
          let u = this.rand() * z, j = 0; while (u > ps[j] && j < C - 1) { u -= ps[j]; j++; }
          ch[i] = j; cur = lls[j];
        }
        samples.push(ch.slice());
      }
    }
    // las muestras de las últimas pasadas de cada cadena, todas con el mismo peso
    const keep = samples.slice(-Math.max(chains, Math.floor(samples.length / 2)));
    this.P = keep.map(d => Object.assign(this._sim(d), { w: 1 / keep.length, draws: d }));
    this._searchedAt = this._infoMark();
  }
  _infoMark() { return this.events.length + ':' + this.stints.reduce((a, s) => a + s.laps.length, 0); }
  _rebuild() { if (this.started) { this.fitCache = null; this._search(this.o.sweeps || 6, this.o.chains || 8); } }
  _applySwap() { /* la búsqueda se hace al analizar */ }

  // compatibilidad: kart que lleva cada equipo y cola del box en cada historia
  // ----- 1) ritmo de cada stint -----
  fit() {
    if (this.fitCache) return this.fitCache;
    const laps = [];
    const allT = [];
    for (const s of this.stints) {
      const L = s.laps.slice(s.outLapDrop ? 1 : 0);
      for (const l of L) allT.push(l.t);
    }
    const med = quantile(allT, 0.5) || 60;
    this.lapRef = med;
    const scale = med / 60;
    const t0 = this.t0 || 0, bin = l => Math.floor((l.ts - t0) / 1000 / this.o.binSec);
    // mediana por franja para quitar vueltas raras (tráfico, trompos, banderas)
    const byBin = {};
    for (const s of this.stints) for (const l of s.laps) (byBin[bin(l)] = byBin[bin(l)] || []).push(l.t);
    const binMed = {}; for (const [b, ts] of Object.entries(byBin)) binMed[b] = quantile(ts, 0.35);
    for (const s of this.stints) {
      const L = s.laps.slice(s.outLapDrop ? 1 : 0);
      for (const l of L) {
        const bm = binMed[bin(l)];
        if (!bm || l.t > bm * 1.035 || l.t < bm * 0.95) continue;
        laps.push({ s: s.i, b: bin(l), d: l.driver ? 'D:' + l.driver : 'T:' + s.team, t: l.t });
      }
    }
    // parámetros: franjas, pilotos, stints
    const bIdx = {}, dIdx = {}, sIdx = {};
    let n = 0;
    for (const l of laps) { if (bIdx[l.b] == null) bIdx[l.b] = n++; }
    for (const l of laps) { if (dIdx[l.d] == null) dIdx[l.d] = n++; }
    for (const l of laps) { if (sIdx[l.s] == null) sIdx[l.s] = n++; }
    const res = { med, scale, stint: {}, driver: {} };
    if (!n) { this.fitCache = res; return res; }
    const A = new Float64Array(n * n), y = new Float64Array(n);
    const lapVar = Math.pow(0.35 * scale, 2);
    for (const l of laps) {
      const ii = [bIdx[l.b], dIdx[l.d], sIdx[l.s]];
      for (const a of ii) { y[a] += l.t / lapVar; for (const b of ii) A[a * n + b] += 1 / lapVar; }
    }
    // a priori: franjas libres (casi), pilotos y karts centrados en 0
    for (const k of Object.values(bIdx)) { A[k * n + k] += 1 / 900; y[k] += med / 900; }
    for (const k of Object.values(dIdx)) A[k * n + k] += 1 / Math.pow(this.o.driverSd * scale, 2);
    for (const k of Object.values(sIdx)) A[k * n + k] += 1 / Math.pow(this.o.kartSd * scale, 2);
    const L = cholesky(A, n), x = cholSolve(L, n, y), v = invDiag(L, n, Object.values(sIdx).concat(Object.values(dIdx)));
    // el efecto de cada stint quitando lo que ya pone el a priori: se usa como "observación" del kart
    const prior = Math.pow(this.o.kartSd * scale, 2);
    for (const [si, k] of Object.entries(sIdx)) {
      const post = Math.max(v[k], 1e-6), m = x[k];
      // de posterior N(m, post) con prior N(0, prior) a observación N(e, w): 1/w = 1/post - 1/prior
      const prec = Math.max(1 / post - 1 / prior, 1e-3);
      const w = 1 / prec, e = m * w / post;
      const nl = laps.filter(l => l.s === +si).length;
      res.stint[si] = { eff: m, sd: Math.sqrt(post), obs: e, obsVar: w, n: nl };
    }
    for (const [dk, k] of Object.entries(dIdx)) res.driver[dk] = { eff: x[k], sd: Math.sqrt(v[k]) };
    this.fitCache = res;
    return res;
  }

  // ----- 2) lo que dice cada historia de cada kart -----
  _kartObs(p, fit) {
    const obs = {};
    for (const [si, k] of Object.entries(p.stintKart)) {
      const f = fit.stint[si]; if (!f || f.n < 3) continue;
      (obs[k] = obs[k] || []).push([f.obs, f.obsVar]);
    }
    for (const [lat, pr] of Object.entries(p.label)) {
      const pe = this.manual.printedEff[pr]; if (pe) (obs[lat] = obs[lat] || []).push([pe.eff * fit.scale, Math.pow(pe.sd * fit.scale, 2)]);
    }
    return obs;
  }
  // ----- 3) lo que se enseña -----
  // Calidad de un kart en una historia: N(m, v) a partir de sus stints (efecto en s/vuelta; negativo = rápido)
  _kq(list, tau2) {
    let a = 0, b = 0; for (const [e, w] of list || []) { a += 1 / w; b += e / w; }
    const v = tau2 / (1 + tau2 * a); return { m: v * b, v };
  }
  analyze(now, myTeam) {
    if (!this.started) return null;
    if (!this.P || this._searchedAt !== this._infoMark()) this._search(this.o.sweeps || 4, this.o.chains || 6);
    const fit = this.fit(), tau2 = Math.pow(this.o.kartSd * fit.scale, 2), thr = this.o.thr * fit.scale;
    const C = this.o.cols;
    const acc = () => ({ m: 0, pA: 0, pP: 0, w: 0 });
    const add = (o, q, w) => { const sd = Math.sqrt(q.v); o.m += w * q.m; o.pA += w * normCdf((-thr - q.m) / sd); o.pP += w * (1 - normCdf((thr - q.m) / sd)); o.w += w; };
    const teamQ = {}, slotQ = [], labels = {};
    for (const p of this.P) {
      if (!p.w) continue;
      const obs = p.km ? null : this._kartObs(p, fit), q = {};
      const kq = k => q[k] || (q[k] = p.km ? { m: p.km[k], v: p.kv[k] } : this._kq(obs[k], tau2));
      for (const [tid, k] of Object.entries(p.kartOf)) { add(teamQ[tid] = teamQ[tid] || acc(), kq(k), p.w); const lb = p.label[k]; if (lb) (labels[tid] = labels[tid] || {})[lb] = (labels[tid][lb] || 0) + p.w; }
      for (let j = 0; j < C; j++) {
        slotQ[j] = slotQ[j] || [];
        p.queues[j].forEach((k, r) => { add(slotQ[j][r] = slotQ[j][r] || acc(), kq(k), p.w); });
      }
    }
    const fin = o => ({ eff: o.w ? o.m / o.w / fit.scale : 0, pAvion: o.w ? o.pA / o.w : 0, pPote: o.w ? o.pP / o.w : 0 });
    const cat = q => q.pAvion >= this.o.confThr ? 'avion' : q.pPote >= this.o.confThr ? 'pote' : 'neutro';
    const teams = Object.values(this.teams).map(tm => {
      const q = fin(teamQ[tm.id] || acc());
      const st = this.stints[tm.stint];
      // inicio del stint: si no hay hora buena (p. ej. el live timing se cargó sin hora), la primera vuelta
      const s0 = st && st.start > 1e11 ? st.start : st && st.laps[0] ? st.laps[0].ts - (st.laps[0].t || 0) * 1000 : null;
      const stintSec = tm.inPit || !s0 ? 0 : Math.max(0, ((now || tm.lastLapTs || s0) - s0) / 1000);
      const lb = labels[tm.id] ? Object.entries(labels[tm.id]).sort((a, b) => b[1] - a[1])[0] : null;
      const lastL = st && st.laps.length ? st.laps[st.laps.length - 1] : null;
      return Object.assign({ id: tm.id, name: tm.name, inPit: tm.inPit, driver: lastL && lastL.driver, laps: tm.laps, pitSec: tm.inPit && tm.pitInTs && now ? Math.max(0, (now - tm.pitInTs) / 1000) : 0, stops: tm.stops || tm.stopsApex || 0, stintSec, cat: cat(q), printed: lb && lb[1] > 0.5 ? lb[0] : null }, q);
    });
    const box = slotQ.map(col => (col || []).map(o => { const q = fin(o); return Object.assign({ cat: cat(q) }, q); }));
    // como mucho 5 aviones y 5 potes en pista (los más seguros); el resto, normales
    for (const side of ['avion', 'pote']) {
      const key = side === 'avion' ? 'pAvion' : 'pPote';
      teams.filter(t => t.cat === side).sort((a, b) => b[key] - a[key]).slice(this.o.maxLabel).forEach(t => { t.cat = 'neutro'; });
    }
    const count = list => ({ avion: list.reduce((a, q) => a + q.pAvion, 0), pote: list.reduce((a, q) => a + q.pPote, 0), total: list.length });
    const onTrack = count(teams.filter(t => !t.inPit)), inBox = count([].concat(...box));
    const out = { teams, box, onTrack, inBox, lapRef: fit.med, stintFit: fit.stint };
    if (myTeam != null && this.teams[String(myTeam)]) out.advice = this.advice(String(myTeam), out, now);
    return out;
  }
  // ¿Paro ahora? Lo que me tocaría (primer kart de una columna al azar) contra lo que llevo, y la ventana del stint.
  advice(tid, a, now) {
    const me = a.teams.find(t => t.id === tid); if (!me) return null;
    const fronts = a.box.map(col => col[0]).filter(Boolean);
    const exp = fronts.length ? fronts.reduce((s, q) => s + q.eff, 0) / fronts.length : 0;
    const pA = fronts.length ? fronts.reduce((s, q) => s + q.pAvion, 0) / fronts.length : 0;
    const pP = fronts.length ? fronts.reduce((s, q) => s + q.pPote, 0) / fronts.length : 0;
    const gain = exp - me.eff;                         // <0: el kart que me tocaría es más rápido que el mío
    const st = me.stintSec, o = this.o;
    const tm = this.teams[tid];
    const left = Math.max(0, o.stops - (tm.stops || tm.stopsApex || 0));
    let verdict;
    const closed = this.pitClosedNow(now);
    const longLeft = Math.max(0, this.o.longStops - this.longDone(tm));
    if (me.inPit) verdict = 'in_pit';
    else if (closed) verdict = 'pit_closed';
    else if (st < o.stintMin) verdict = 'too_early';
    else if (st >= o.stintMax - 120) verdict = 'must_stop';
    else if (gain < -this.o.thr && pA > pP) verdict = 'stop';
    else if (gain > this.o.thr) verdict = 'wait';
    else verdict = 'neutral';
    return { verdict, closed, longLeft, pitSec: me.pitSec, pitMin: o.pitMin, longSec: o.longSec, gain, expEff: exp, pAvion: pA, pPote: pP, stintSec: st, stintMin: o.stintMin, stintMax: o.stintMax, stopsLeft: left, minLeft: Math.max(0, o.stintMin - st), maxLeft: Math.max(0, o.stintMax - st) };
  }

  // ¿Acierta el modelo? En cada parada se apunta lo que esperaba que le tocara al equipo; cuando el stint
  // siguiente lleva suficientes vueltas, se compara con lo que ha valido de verdad ese kart.
  // Solo cuenta lo que no se sabía: el ritmo del stint nuevo no entra en la predicción, que se hizo antes.
  score(minLaps) {
    minLaps = minLaps || 8;
    const fit = this.fit(), out = [];
    for (const p of this.predictions) {
      const s = this.stints.find(x => x.team === p.team && x.start >= p.ts);
      const f = s && fit.stint[s.i];
      if (!f || f.n < minLaps) continue;
      const obs = f.eff / fit.scale, thr = this.o.thr;
      const realCat = obs < -thr ? 'avion' : obs > thr ? 'pote' : 'neutro';
      const predCat = p.pAvion > 0.5 ? 'avion' : p.pPote > 0.5 ? 'pote' : p.exp < -thr / 2 ? 'avion' : p.exp > thr / 2 ? 'pote' : 'neutro';
      out.push({ team: p.team, ts: p.ts, exp: p.exp, obs, err: obs - p.exp, predCat, realCat, hit: predCat === realCat });
    }
    const n = out.length;
    const mae = n ? out.reduce((a, x) => a + Math.abs(x.err), 0) / n : null;
    // comparado con no saber nada (esperar siempre un kart normal, 0)
    const mae0 = n ? out.reduce((a, x) => a + Math.abs(x.obs), 0) / n : null;
    return { n, hits: out.filter(x => x.hit).length, mae, mae0, list: out };
  }

  // ----- pit equalizer -----
  // Coste de una parada: lo que se pierde en la vuelta de entrada + la de salida frente a una vuelta normal.
  stopCost() {
    const costs = [];
    for (const s of this.stints) {
      if (!s.outLapDrop) continue;
      const prev = this.stints.filter(x => x.team === s.team && x.i < s.i).pop();
      const tm = this.teams[s.team];
      if (!prev || !prev.laps.length || !s.laps.length) continue;
      const ref = quantile(prev.laps.map(l => l.t), 0.3);
      // vuelta de la parada: la que cruza meta justo después de salir del box
      const idx = tm.crossings.findIndex(ts => ts > s.start);
      const before = tm.crossings.filter(ts => ts <= prev.end).pop();
      if (idx < 0 || before == null) continue;
      const span = (tm.crossings[idx] - before) / 1000;
      const nLaps = 1;
      if (span > ref) costs.push(span - nLaps * ref);
    }
    return costs.length ? quantile(costs, 0.5) : this.o.pitMin + 20;
  }
  // Distancia real a igualdad de paradas entre dos equipos (s). >0: a va por delante de b.
  // gapA / gapB: distancia de cada uno al líder en segundos (del live timing). Sin ellas, por los pasos por meta.
  equalizedGap(a, b, gapA, gapB) {
    const A = this.teams[String(a)], B = this.teams[String(b)];
    if (!A || !B) return null;
    let gap;
    if (gapA != null && gapB != null) gap = gapB - gapA;
    else {
      if (!A.crossings.length || !B.crossings.length) return null;
      const la = A.crossings.length, lb = B.crossings.length;
      gap = la >= lb ? (B.crossings[lb - 1] - A.crossings[lb - 1]) / 1000 : -((A.crossings[la - 1] - B.crossings[la - 1]) / 1000);
    }
    const cost = this.stopCost();
    const sA = A.stops || A.stopsApex || 0, sB = B.stops || B.stopsApex || 0;
    const leftA = Math.max(0, this.o.stops - sA), leftB = Math.max(0, this.o.stops - sB);
    return { raw: gap, equalized: gap - (leftA - leftB) * cost, stopsLeftDiff: leftB - leftA, stopsA: sA, stopsB: sB, stopCost: cost, lapRef: this.lapRef || 60 };
  }
}

module.exports = { EnduranceEngine, ENDURANCE_DEFAULTS: DEF };
