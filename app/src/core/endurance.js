'use strict';
// Modo resistencia: los dorsales son de los equipos y van cambiando de kart en cada parada.
//
// 1) Ritmo de cada stint. Cada vez que un equipo sale del box empieza un stint con un kart que no sabemos
//    cuál es. Vuelta = pista(franja de 10 min) + piloto + kart del stint + ruido. La franja recoge que la
//    pista se engoma, la noche, el cambio de sentido…; el piloto sale del nombre que da el live timing.
//    Lo que se rueda en mojado va aparte: ni un piloto ni un kart valen lo mismo que en seco.
// 2) Qué kart físico es cada uno. La cola del box se modela tal como funciona: N columnas, el equipo que
//    entra sortea una columna, se lleva el primer kart de esa columna y deja el suyo al final de ella
//    (también por turno o con bombo único, según el reglamento). Como no se sabe qué columna le tocó, se
//    siguen muchas historias posibles a la vez (partículas) y se les da más peso a las que explican mejor
//    los ritmos: si un kart físico pasa por varios equipos, sus stints deberían parecerse. Lo que
//    identifiques a mano («el 29 lleva el kart 12», «el 29 sacó la columna B») manda sobre el cálculo.
// 3) Con eso se sabe, en cada momento, qué karts buenos y malos hay en pista y en cada hueco del box.
// 4) Previsión: se simula cómo va a cambiar el box con las paradas que vienen, y sale el mejor momento
//    para parar dentro de lo que deja el reglamento.
const { cholesky, cholSolve, invDiag } = require('./linalg');
const { held } = require('./steady');
const { normCdf, quantile } = require('./model');

const DEF = {
  nKarts: 0,            // karts en total (con los de reserva). 0 = equipos + columnas
  cols: 3,              // columnas del box (las que se sortean)
  rows: 1,              // karts esperando en cada columna al empezar
  assign: 'draw',       // cómo toca el kart: 'draw' sorteo de columna · 'turn' columnas por turno · 'pool' bombo único
  noRepeat: false,      // el reglamento no deja repetir un kart que ya llevó el equipo
  pitMin: 90,           // s, parada mínima (pit-in → pit-out)
  longStops: 0,         // paradas largas obligatorias (p. ej. cambio de sentido), incluidas en «stops»
  longSec: 300,         // s, duración de la parada larga
  pitClosed: null,      // [desde, hasta] en minutos de carrera con el box cerrado, o una lista de ventanas
  stintMin: 15 * 60,    // s, sin contar el tiempo en box
  stintMax: 45 * 60,
  stops: 5,             // paradas obligatorias
  raceSec: 0,           // duración de la carrera (0 = la que diga la cuenta atrás del live timing)
  binSec: 600,          // franjas de pista
  kartSd: 0.30,         // s/vuelta a 60 s (como en sprint)
  driverSd: 0.60,       // nivel de un piloto de un equipo cualquiera
  teamShare: 0.5,       // parte de ese nivel que comparten los pilotos de un mismo equipo
  driftHour: 0.03,      // s/vuelta que puede cambiar un kart en una hora (en una de 24 h importa)
  wetKartSd: 0.20,      // un kart en mojado no rinde igual que en seco
  wetDrvSd: 0.30,       // y hay pilotos mejores o peores en mojado
  wetPct: 1.05,         // franja en mojado: un 5 % más lenta que la pista en seco
  thr: 0.15,            // s/vuelta para avión / pote
  confThr: 0.75,        // prob. mínima para marcarlo (como en sprint)
  maxLabel: 5,          // nunca más de 5 aviones ni 5 potes
  obsInfl: 1.25,        // un stint es algo menos fiable de lo que dice el ajuste (el piloto se repite de un stint a otro)
  particles: 600,
  freezeSec: 8 * 3600,  // los stints acabados hace más de esto ya no se recalculan (carreras de 12 y 24 h)
  seed: 12345,
};

function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function gauss(r) { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }

// mínimos cuadrados y ≈ c0 + c1·x + c2·z + c3·x²
function ols(x, z, y) {
  const A = new Float64Array(16), b = new Float64Array(4), n = x.length;
  for (let i = 0; i < n; i++) { const f = [1, x[i], z[i], x[i] * x[i]]; for (let p = 0; p < 4; p++) { b[p] += f[p] * y[i]; for (let q = 0; q < 4; q++) A[p * 4 + q] += f[p] * f[q]; } }
  for (let p = 0; p < 4; p++) A[p * 5] += 1e-6 * n;
  return cholSolve(cholesky(A, 4), 4, b);
}

class EnduranceEngine {
  constructor(opts) {
    this.o = Object.assign({}, DEF, opts || {});
    this.rand = mulberry(this.o.seed);
    this.teams = {};        // id -> {id, name, inPit, pitInTs, pitOutTs, stint, stops, laps, …}
    this.stints = [];       // {i, team, start, end, laps:[{t, ts, driver}]}
    this.events = [];       // historial del box en orden (paradas y stints)
    this.manual = { kart: [], column: [], printedEff: {}, wet: [] };
    this.predictions = [];  // lo que se esperaba en cada parada, para medir después si acertó
    this.started = false;
    this.P = null;          // partículas
    this.fitCache = null;
    this.frozen = {};       // stint -> lectura ya cerrada (carreras largas)
    this.lapRef = null;
    this.bulk = false;      // recuperando una grabación: no se apuntan predicciones
    this.rev = 0;           // sube con cada cambio del box o dato a mano
  }
  set(opts) { Object.assign(this.o, opts); this._rebuild(); }
  team(id, name) {
    id = String(id);
    if (!this.teams[id]) this.teams[id] = { id, name: name || id, inPit: false, pitInTs: null, pitOutTs: null, stint: null, stops: 0, base: 0, pass: 0, pitTimes: [], lastLapTs: null, laps: 0, crossings: [] };
    if (name) this.teams[id].name = name;
    return this.teams[id];
  }
  // Paradas hechas: las vistas o las que marca el live timing, la que sea mayor. El contador del live timing
  // también suma los pasos por el pit lane que no son paradas: se descuentan.
  stopsOf(tm) { return Math.max(tm.stops || 0, (tm.stopsApex || 0) - (tm.pass || 0)); }
  // Paradas cuyo tiempo aún no sale en el gap: el live timing no lo actualiza hasta que el equipo vuelve a pasar
  // por meta. Mientras tanto, para igualar paradas esa cuenta como pendiente (si no, entrar en box te pondría primero).
  unpaid(tm) { return this.stopsOf(tm) > tm.base && (tm.inPit || (tm.pitInTs && (tm.crossings[tm.crossings.length - 1] || 0) < (tm.pitOutTs || 0))) ? 1 : 0; }
  // Salida de la carrera: cada equipo arranca con su kart (el de la qualy).
  start(ts, teamList) {
    if (teamList) for (const t of teamList) this.team(t.id, t.name);
    if (!(ts > 1e11)) ts = Date.now();
    this.started = true; this.t0 = ts;
    for (const tm of Object.values(this.teams)) if (tm.stint == null) this._newStint(tm, ts, true);
    this._rebuild();
  }
  // Conectarse con la carrera ya empezada: las paradas que ya lleva cada equipo cuentan, pero no se sabe
  // con qué karts, así que el box se empieza a seguir desde aquí.
  setBaseStops(teamId, n) {
    const tm = this.team(teamId);
    if (tm.stops || !(n > 0)) return;
    tm.stops = n; tm.base = n; this.rev++;
  }
  // Hora de salida de la carrera: la primera vuelta de los stints de carrera menos su tiempo
  raceStart() {
    if (this.raceStartFixed) return this.raceStartFixed;
    let t = Infinity;
    for (const s of this.stints) if ((s.phase || (s.first && !this.hadPhase)) && s.laps[0]) t = Math.min(t, s.laps[0].ts - (s.laps[0].t || 0) * 1000);
    return isFinite(t) ? t : null;
  }
  longDone(tm) { return tm.pitTimes.filter(x => x >= this.o.longSec * 800).length; }
  closedWindows() { const pc = this.o.pitClosed; return !pc || !pc.length ? [] : Array.isArray(pc[0]) ? pc : [pc]; }
  // ¿Está cerrado el box en este momento? (minutos de carrera)
  pitClosedNow(now) {
    const rs = this.raceStart(), w = this.closedWindows();
    if (!w.length || rs == null || !now) return false;
    const m = (now - rs) / 60000; return w.some(([a, b]) => m >= a && m < b);
  }
  // Empieza la carrera después de la clasificación: mismo kart, pero stint, paradas y tiempos desde cero.
  newPhase(ts) {
    if (!this.started) return;
    if (!(ts > 1e11)) ts = Date.now();
    this.hadPhase = true;
    for (const tm of Object.values(this.teams)) {
      const s = this.stints[tm.stint]; if (s && s.end == null) s.end = ts;
      tm.inPit = false; tm.stops = 0; tm.base = 0; tm.pass = 0; tm.stopsApex = 0; tm.pitTimes = []; tm.crossings = []; tm.laps = 0;
      // la hora de inicio la pone la primera vuelta (la sesión de carrera se carga antes de la salida)
      const ns = this._newStint(tm, ts, false); ns.phase = true; ns.start = 0;
      this.events.push({ type: 'stint', team: tm.id, ts, stint: ns.i, phase: true });
    }
    this.predictions = [];
    this._rebuild();
  }
  _newStint(tm, ts, first) {
    const s = { i: this.stints.length, team: tm.id, start: ts, end: null, laps: [], first: !!first };
    this.stints.push(s); tm.stint = s.i; tm.pitOutTs = ts;
    return s;
  }
  // inicio del stint: si no hay hora buena (p. ej. el live timing se cargó sin hora), la primera vuelta
  _stintStart(st) { return st && st.start > 1e11 ? st.start : st && st.laps[0] ? st.laps[0].ts - (st.laps[0].t || 0) * 1000 : null; }
  lap(teamId, t, ts, driver) {
    const tm = this.team(teamId);
    if (!this.started) this.start(ts);
    else if (tm.stint == null) this._newStint(tm, ts, true);      // equipo que aparece con la carrera en marcha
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
    if (this.o.track !== false && !this.bulk) {
      try {
        const fresh = this._last && ts - this._last.ts >= 0 && ts - this._last.ts < 60e3 && this._last.rev === this.rev;
        const a = fresh ? this._last.a : this.analyze(ts);
        const nx = a && this.nextKart(a, tm.id);
        if (nx) this.predictions.push({ team: tm.id, ts, stopNo: tm.stops + 1, exp: nx.eff, pAvion: nx.pAvion, pPote: nx.pPote });
      } catch (e) {}
    }
    tm.inPit = true; tm.pitInTs = ts; tm.stops++; this.rev++;
    const s = this.stints[tm.stint]; if (s) { s.end = ts; s.inLapDrop = true; }
    this._event({ type: 'swap', team: tm.id, ts, stopNo: tm.stops });
  }
  _event(e) {      // en orden de hora: una parada recuperada puede llegar tarde
    let i = this.events.length;
    if (e.late) while (i > 0 && this.events[i - 1].ts > e.ts) i--;
    this.events.splice(i, 0, e);
  }
  pitOut(teamId, ts) {
    const tm = this.team(teamId);
    if (!tm.inPit) return;
    const dur = ts - tm.pitInTs;
    // entrar y salir en mucho menos que la parada mínima no es una parada (paso por el pit lane, error del
    // live timing): se deshace y el stint sigue
    if (dur < 0.5 * this.o.pitMin * 1000 && !tm.pitApprox) {
      tm.inPit = false; tm.stops = Math.max(tm.base, tm.stops - 1); tm.pass++; this.rev++;
      for (let i = this.events.length - 1; i >= 0; i--) if (this.events[i].type === 'swap' && this.events[i].team === tm.id) { this.events.splice(i, 1); break; }
      const s = this.stints[tm.stint]; if (s) { s.end = null; s.inLapDrop = false; }
      for (let i = this.predictions.length - 1; i >= 0; i--) if (this.predictions[i].team === tm.id) { this.predictions.splice(i, 1); break; }
      this._rebuild();
      return;
    }
    // una «parada» de más de 15 min no es una parada (coche retirado, corte del live timing…): no cuenta para el coste
    tm.inPit = false; this.rev++; if (dur < 15 * 60e3) tm.pitTimes.push(tm.pitApprox ? Math.max(dur, this.o.pitMin * 1000) : dur);
    tm.pitApprox = false;
    const s = this._newStint(tm, ts, false); s.outLapDrop = true;
    this._event({ type: 'stint', team: tm.id, ts, stint: s.i });
  }
  // ----- paradas que no se vieron (corte de conexión) -----
  // El live timing dice que el equipo lleva más paradas de las que hemos visto: se añade el cambio de kart,
  // con la hora aproximada (o la exacta, si se sabe cuánto lleva en pista). list: [{team, n, outTs?, inPit?}]
  addMissedStops(list, ts) {
    let added = 0;
    const todo = [];
    for (const x of list) {
      const tm = this.team(x.team);
      if (!this.started || tm.stint == null) continue;
      if (tm.inPit) {                              // entró antes del corte y ya está fuera
        if (x.inPit) continue;
        const out = Math.max(tm.pitInTs + this.o.pitMin * 1000, Math.min(ts, x.outTs || (tm.pitInTs + this.o.pitMin * 1000)));
        this.pitOut(tm.id, out); if (x.n <= 0) continue;
      }
      const from = Math.max(tm.lastLapTs || 0, tm.pitOutTs || 0, this._stintStart(this.stints[tm.stint]) || 0) || ts - 60e3;
      for (let k = 0; k < x.n; k++) {
        const last = k === x.n - 1;
        const span = (ts - from) / (x.n + (x.inPit ? 0.5 : 1));
        let out = last && x.outTs ? x.outTs : from + span * (k + 1);
        let inn = Math.max(from, out - this.o.pitMin * 1000 * 1.1);
        if (last && x.inPit) { inn = Math.max(from, x.inTs || ts); out = null; }
        todo.push({ tm, inn, out });
      }
    }
    todo.sort((a, b) => a.inn - b.inn);
    for (const x of todo) {
      const { tm } = x;
      const s = this.stints[tm.stint]; if (s) { s.end = x.inn; s.inLapDrop = true; }
      tm.stops++; added++;
      this._event({ type: 'swap', team: tm.id, ts: x.inn, stopNo: tm.stops, late: true, missed: true });
      if (x.out == null) { tm.inPit = true; tm.pitInTs = x.inn; tm.pitApprox = true; continue; }     // sigue en box: no se sabe desde cuándo
      const ns = this._newStint(tm, x.out, false); ns.outLapDrop = true; ns.missed = true;
      this._event({ type: 'stint', team: tm.id, ts: x.out, stint: ns.i, late: true });
    }
    if (added || todo.length) { this.rev++; this.fitCache = null; }
    return added;
  }
  // ----- lo que se ve en el box -----
  _put(list, v, val) {             // un dato por parada: apuntarlo otra vez lo corrige
    const i = list.findIndex(m => m.team === v.team && m.stopNo === v.stopNo);
    if (i >= 0) list.splice(i, 1);
    if (val != null && val !== '') list.push(v);
    this.rev++; this._rebuild();
  }
  // El kart que lleva AHORA el equipo es el que tiene este número pintado (vacío = borrar el dato)
  setKart(teamId, printed, ts, stopNo) { const tm = this.team(teamId); const v = { team: tm.id, printed: String(printed == null ? '' : printed).trim(), stopNo: stopNo == null ? tm.stops : stopNo, ts }; this._put(this.manual.kart, v, v.printed); return v; }
  // En su parada n.º stopNo (por defecto la última) el equipo sacó la columna col (0..cols-1; null = borrar)
  setColumn(teamId, col, stopNo) { const tm = this.team(teamId); const v = { team: tm.id, col: col == null || col === '' ? null : +col, stopNo: stopNo == null ? tm.stops : stopNo }; this._put(this.manual.column, v, v.col); return v; }
  // Pista mojada o seca desde ahora, puesto a mano ('auto' = que lo decida el cálculo)
  setWet(mode, ts) { this.manual.wet.push({ ts, mode }); this.rev++; this.frozen = {}; this._rebuild(); }
  // Lo que vale el kart con este número pintado, visto en los entrenos
  setPrintedEffect(printed, eff, sd) {
    const k = String(printed), old = this.manual.printedEff[k];
    if (old && Math.abs(old.eff - eff) < 1e-4 && Math.abs(old.sd - (sd || 0.12)) < 1e-4) return;
    this.manual.printedEff[k] = { eff, sd: sd || 0.12 }; this.fitCache = null;
  }
  clearManual() { this.manual = { kart: [], column: [], printedEff: this.manual.printedEff, wet: [] }; this._rebuild(); }
  // Las últimas entradas a box, con lo que se ha apuntado de cada una
  stopLog(n) {
    const out = []; let seq = this.events.reduce((a, e) => a + (e.type === 'swap' ? 1 : 0), 0);   // número de orden de cada parada
    for (let i = this.events.length - 1; i >= 0 && out.length < (n || 12); i--) {
      const e = this.events[i]; if (e.type !== 'swap') continue; seq--;
      const c = this.manual.column.find(m => m.team === e.team && m.stopNo === e.stopNo), k = this.manual.kart.find(m => m.team === e.team && m.stopNo === e.stopNo);
      const tm = this.teams[e.team];
      out.push({ n: seq, team: e.team, name: tm && tm.name, stopNo: e.stopNo, ts: e.ts, col: c ? c.col : null, printed: k ? k.printed : null, missed: !!e.missed, inPit: !!(tm && tm.inPit && tm.stops === e.stopNo) });
    }
    return out;
  }

  // karts en total: los que diga el usuario; si no, equipos + los que caben esperando en el box
  nKarts() { const T = Object.keys(this.teams).length; return this.o.nKarts ? Math.max(this.o.nKarts, T + 1) : T + Math.max(1, this.o.cols * this.o.rows); }
  // columnas que se siguen por separado (en bombo único todo el box es un solo montón)
  nCols() { return this.o.assign === 'pool' ? 1 : Math.max(1, this.o.cols); }

  // ----- mojado -----
  _wetManual(ts) { let m = null; for (const w of this.manual.wet) if (w.ts <= ts) m = w.mode; return m === 'wet' ? true : m === 'dry' ? false : null; }

  // ¿da el live timing el nombre de quien conduce?
  _named() { const s = this.stints.filter(x => x.laps.length >= 2); return !s.length || s.filter(x => x.laps.some(l => l.driver)).length >= s.length * 0.5; }
  // clave de un piloto. Si el live timing no da su nombre, cada stint es un piloto distinto (en una resistencia
  // cambian en cada parada): si no, el cambio de piloto se le cargaría al kart
  _dk(team, name, stint) { return 'D:' + team + ':' + (name || '#' + stint); }
  // Lo que se sabe de un piloto; sin nombre, la media de los stints del equipo
  _drv(fit, team, name, stint) {
    const d = fit.driver[this._dk(team, name, stint)]; if (d) return d;
    let a = 0, n = 0, v = 0, r = 0, rn = 0;
    for (const q of Object.values(fit.driver)) if (q.team === String(team) && q.n) { a += q.eff * q.n; v += q.sd * q.sd * q.n; n += q.n; if (q.reg != null) { r += q.reg * q.reg * q.n; rn += q.n; } }
    return n ? { eff: a / n, sd: Math.sqrt(v / n), n, team: String(team), name: null, reg: rn ? Math.sqrt(r / rn) : null, wet: 0 } : null;
  }
  // Cuánto se diferencian de verdad las vueltas, los pilotos de un equipo y los equipos en ESTA carrera: una de
  // aficionados no se parece a una de equipos buenos. Con pocos datos manda lo habitual.
  _spread(laps, kMed, scale) {
    const o = this.o, sq = x => x * x, g = {}, st = {}, lim = 0.08 * 60 * scale;
    for (const l of laps) { if (l.w) continue; const r = Math.max(-lim, Math.min(lim, l.t - kMed[l.b])); const S = st[l.s] = st[l.s] || []; S.push(r); (g[l.team] = g[l.team] || {})[l.d] = (g[l.team][l.d] || new Set()).add(l.s); }
    const pL = sq(0.35 * scale), pD = Math.max(1e-4, sq(o.driverSd * scale) * (1 - o.teamShare)), pT = Math.max(1e-4, sq(o.driverSd * scale) * o.teamShare), vK = sq(o.kartSd * scale);
    const mean = {}; let ss = 0, df = 0;
    for (const [k, r] of Object.entries(st)) { const m = r.reduce((a, b) => a + b, 0) / r.length; mean[k] = m; if (r.length >= 4) { for (const q of r) ss += sq(q - m); df += r.length - 1; } }
    const lap = Math.max(0.5 * pL, (60 * pL + ss) / (60 + df));
    // entre pilotos de un mismo equipo: lo que varía de uno a otro menos el ruido de las vueltas y el del kart
    let sw = 0, dw = 0, nz = 0; const tm = [];
    for (const ds of Object.values(g)) {
      const a = []; for (const S of Object.values(ds)) { let m = 0, n = 0, z = 0; for (const k of S) if (st[k].length >= 4) { m += mean[k]; z += lap / st[k].length + vK; n++; } if (n) a.push({ m: m / n, z: z / n / n }); }
      if (!a.length) continue;
      const m = a.reduce((x, y) => x + y.m, 0) / a.length; tm.push({ m, n: a.length, z: a.reduce((x, y) => x + y.z, 0) / a.length });
      if (a.length > 1) { for (const q of a) { sw += sq(q.m - m); nz += q.z * (1 - 1 / a.length); } dw += a.length - 1; }
    }
    const D = Math.min(sq(2 * scale), Math.max(0.5 * pD, (8 * pD + Math.max(0, sw - nz)) / (8 + dw)));
    let T = pT;
    if (tm.length >= 4) { const m = tm.reduce((a, q) => a + q.m, 0) / tm.length; let e = 0; for (const q of tm) e += sq(q.m - m) - (D + q.z) / q.n; T = Math.min(sq(3 * scale), Math.max(0.5 * pT, (6 * pT + Math.max(0, e)) / (6 + tm.length - 1))); }
    return { lap, D, T };
  }

  // ----- 1) ritmo de cada stint -----
  fit() {
    if (this.fitCache) return this.fitCache;
    const o = this.o, t0 = this.t0 || 0;
    // en una carrera larga, los stints de hace muchas horas ya no se recalculan
    let lastTs = 0; for (const s of this.stints) { const l = s.laps[s.laps.length - 1]; if (l && l.ts > lastTs) lastTs = l.ts; }
    const limit = lastTs - o.freezeSec * 1000;
    const act = this.stints.filter(s => !this.frozen[s.i]);
    const allT = [];
    for (const s of act) for (let i = s.outLapDrop ? 1 : 0; i < s.laps.length; i++) allT.push(s.laps[i].t);
    const med0 = quantile(allT, 0.5) || this.lapRef || 60;
    // mediana por franja para quitar vueltas raras (tráfico, trompos, banderas) y ver si la pista está mojada
    const bin0 = l => Math.floor((l.ts - t0) / 1000 / o.binSec);
    const byBin = {};
    for (const s of act) for (const l of s.laps) (byBin[bin0(l)] = byBin[bin0(l)] || []).push(l.t);
    const med35 = {}; for (const [b, ts] of Object.entries(byBin)) med35[b] = quantile(ts, 0.35);
    const refs = Object.entries(med35).filter(([b]) => byBin[b].length >= 8).map(([, v]) => v);
    const dryRef = Math.min(this.dryRef || Infinity, refs.length ? quantile(refs, 0.2) : Infinity);
    // mojado: franja claramente más lenta que la pista en seco, con vueltas de casi todos y que no sea un tramo suelto
    // (un coche de seguridad o un corte del live timing también dan unas vueltas lentas)
    const nT = new Set(act.filter(s => s.laps.length).map(s => s.team)).size, slow = b => !!byBin[b] && byBin[b].length >= Math.max(8, 0.8 * nT) && med35[b] > dryRef * o.wetPct, wetB = {};
    for (const b of Object.keys(byBin)) wetB[b] = isFinite(dryRef) && slow(b) && (slow(+b - 1) || slow(+b + 1) || byBin[b].length >= 3 * nT);
    const wetOf = l => { const m = this._wetManual(l.ts); return m != null ? m : wetB[bin0(l)]; };
    // en mojado la pista cambia más deprisa: franjas de la mitad
    const key = (l, w) => w ? 'w' + Math.floor((l.ts - t0) / 1000 / (o.binSec / 2)) : 'd' + bin0(l);
    const byKey = {}, all = [];
    for (const s of act) {
      // si el nombre del piloto llega a media tanda, vale para toda ella
      let drv = null; for (const l of s.laps) if (l.driver) { drv = l.driver; break; }
      for (let i = s.outLapDrop ? 1 : 0; i < s.laps.length; i++) {
        const l = s.laps[i], w = wetOf(l), k = key(l, w), name = l.driver || drv;
        (byKey[k] = byKey[k] || []).push(l.t);
        all.push({ s: s.i, team: s.team, b: k, w, d: this._dk(s.team, name, s.i), name, t: l.t, ts: l.ts });
      }
    }
    const kMed = {}; for (const [k, ts] of Object.entries(byKey)) kMed[k] = quantile(ts, 0.35);
    // vueltas raras (tráfico, trompos, banderas): se miran contra el ritmo del propio stint, no contra el de la
    // pista, para no tirar las de un equipo lento
    const rat = {}; for (const l of all) (rat[l.s] = rat[l.s] || []).push(l.t / kMed[l.b]);
    const own = {}; for (const [k, r] of Object.entries(rat)) { const q = quantile(r, 0.4), u = r.length / (r.length + 2); own[k] = Math.min(1.15, Math.max(0.9, u * q + (1 - u))); }
    const laps = all.filter(l => { const r = l.t / kMed[l.b] / own[l.s]; return r <= (l.w ? 1.06 : 1.03) && r >= (l.w ? 0.93 : 0.955); });
    const dryT = laps.filter(l => !l.w).map(l => l.t);
    const med = dryT.length >= 20 ? quantile(dryT, 0.5) : med0;
    this.lapRef = med;
    const scale = med / 60, sq = x => x * x;
    let last = null; for (const l of all) if (!last || l.ts > last.ts) last = l;
    const mNow = last ? this._wetManual(Infinity) : null;
    const wetNow = mNow != null ? mNow : !!(last && last.w);
    const V = this._spread(laps, kMed, scale), vK = sq(o.kartSd * scale), vKw = vK + sq(o.wetKartSd * scale);
    const res = { med, scale, stint: Object.assign({}, this.frozen), driver: {}, wetNow, anyWet: all.some(l => l.w), base: null, clean: {}, spread: { lap: Math.sqrt(V.lap) / scale, driver: Math.sqrt(V.D) / scale, team: Math.sqrt(V.T) / scale } };
    for (const [k, v] of Object.entries(this.drvOld || {})) res.driver[k] = Object.assign({}, v);
    // parámetros: pista (una línea quebrada: va cambiando, no a saltos), equipos, pilotos y stints (en seco y en
    // mojado por separado). Si no se sabe quién conduce, piloto y kart de ese stint van juntos y se reparten después.
    const ix = {}; let n = 0;
    const id = k => ix[k] == null ? (ix[k] = n++) : ix[k];
    for (const l of laps) {
      const u = (l.ts - t0) / 1000 / (l.w ? o.binSec / 2 : o.binSec), k0 = Math.floor(u), f = u - k0, c = l.w ? 'w' : 'd';
      l.i = [id('b' + c + k0), id('b' + c + (k0 + 1)), id('t' + l.team), id((l.w ? 'x' : 's') + l.s)]; l.c = [1 - f, f, 1, 1];
      if (l.name) { l.i.push(id(l.d)); l.c.push(1); if (l.w) { l.i.push(id('m' + l.d)); l.c.push(1); } }
    }
    if (!n) { this.fitCache = res; return res; }
    const A = new Float64Array(n * n), y = new Float64Array(n);
    for (const l of laps) { const v = l.w ? V.lap * 2.2 : V.lap, K = l.i.length; for (let p = 0; p < K; p++) { const a = l.i[p], ca = l.c[p] / v; y[a] += l.t * ca; for (let q = 0; q < K; q++) A[a * n + l.i[q]] += ca * l.c[q]; } }
    // a priori: la pista cambia poco de una franja a la siguiente; pilotos y karts centrados en 0
    const old = this.drvOld || {}, noName = {}; for (const l of laps) if (!l.name) noName[l.s] = 1;
    const prior = (k, m, v) => { A[k * n + k] += 1 / v; y[k] += m / v; };
    // lo que ya se sabía de cada piloto por los stints cerrados
    const lvl = {}, ln = {}; for (const p of Object.values(old)) { lvl[p.team] = (lvl[p.team] || 0) + p.eff; ln[p.team] = (ln[p.team] || 0) + 1; } for (const k of Object.keys(lvl)) lvl[k] /= ln[k];
    for (const [k, i] of Object.entries(ix)) {
      if (k[0] === 'b') {
        prior(i, med, 900);
        const nx = ix[k.slice(0, 2) + (+k.slice(2) + 1)];
        if (nx != null) { const g = 1 / sq(0.012 * med * (k[1] === 'w' ? 2 : 1)); A[i * n + i] += g; A[nx * n + nx] += g; A[i * n + nx] -= g; A[nx * n + i] -= g; }
      }
      else if (k[0] === 't') { const tl = lvl[k.slice(1)]; prior(i, tl != null ? tl : 0, tl != null ? sq(0.1 * scale) : V.T); }
      else if (k[0] === 'D') { const p = old[k], tl = lvl[k.split(':')[1]]; if (p) prior(i, p.eff - tl, Math.max(sq(0.1 * scale), p.sd * p.sd)); else prior(i, 0, V.D); }
      else if (k[0] === 's') prior(i, 0, vK + (noName[k.slice(1)] ? V.D : 0));
      else if (k[0] === 'x') prior(i, 0, vKw + (noName[k.slice(1)] ? V.D + sq(o.wetDrvSd * scale) : 0));
      else if (k[0] === 'm') prior(i, 0, sq(o.wetDrvSd * scale));
    }
    const L = cholesky(A, n), x = cholSolve(L, n, y);
    const sKeys = Object.keys(ix).filter(k => k[0] === 's' || k[0] === 'x'), v = invDiag(L, n, sKeys.map(k => ix[k]));
    const cnt = {}, firstOf = {}; for (const l of laps) { const k = (l.w ? 'x' : 's') + l.s; cnt[k] = (cnt[k] || 0) + 1; firstOf[l.s] = firstOf[l.s] || l; }
    // el efecto de cada stint quitando lo que ya pone el a priori: se usa como "observación" del kart
    const byStint = {};   // stints sin nombre de piloto: lo que se lleva el piloto
    for (const k of sKeys) {
      const si = +k.slice(1), wet = k[0] === 'x', un = !!noName[si], vk = wet ? vKw : vK, vd = un ? V.D + (wet ? sq(o.wetDrvSd * scale) : 0) : 0, pv = vk + vd, post = Math.max(v[ix[k]], 1e-6), m = x[ix[k]];
      // de posterior N(m, post) con prior N(0, pv) a observación N(e, w): 1/w = 1/post - 1/pv
      const w0 = 1 / Math.max(1 / post - 1 / pv, 1e-3), e = m * w0 / post, w = w0 * o.obsInfl + vd, sh = vk / pv;
      const eff = m * sh, sd = Math.sqrt(sh * sh * post + sh * vd);
      if (un) { const r = byStint[si] = byStint[si] || { d: 0, v: 0, n: 0 }; if (cnt[k] > r.n) Object.assign(r, { d: m - eff, v: (1 - sh) * (1 - sh) * post + sh * vd, n: cnt[k] }); }
      const r = res.stint[si] = res.stint[si] || { eff: 0, sd: Math.sqrt(vk), obs: 0, obsVar: 1e3, n: 0, parts: [] };
      r.parts.push({ e, w, wet, n: cnt[k] });
      // resumen (lo que se enseña y con lo que se mide si acertamos): las condiciones con más vueltas
      if (cnt[k] > r.n) Object.assign(r, { eff, sd, obs: e, obsVar: w, n: cnt[k] });
    }
    // pilotos: nivel sin contar el kart (equipo + piloto), regularidad y vueltas limpias
    const byD = {};
    for (const l of laps) { let r = l.t; for (let p = 0; p < l.i.length; p++) r -= x[l.i[p]] * l.c[p]; l.r = r; const d = byD[l.d] = byD[l.d] || { r: [], n: 0, team: l.team, name: l.name, s: l.s }; d.n++; if (!l.w) d.r.push(r); (res.clean[l.s] = res.clean[l.s] || []).push(l); }
    for (const [k, d] of Object.entries(byD)) {
      const e = new Float64Array(n), un = !d.name, ti = ix['t' + d.team], u = un ? byStint[d.s] : null; e[ti] = 1; if (!un) e[ix[k]] = 1; const z = cholSolve(L, n, e);
      const sdv = d.r.length >= 5 ? Math.sqrt(d.r.reduce((a, q) => a + q * q, 0) / d.r.length) : null;
      const vv = un ? z[ti] + u.v : z[ix[k]] + z[ti];
      res.driver[k] = { eff: x[ti] + (un ? u.d : x[ix[k]]), sd: Math.sqrt(Math.max(0, vv)), n: d.n, team: d.team, name: d.name, reg: sdv, wet: !un && ix['m' + k] != null ? x[ix['m' + k]] : 0 };
    }
    // vuelta de un piloto y un kart medios en la pista de ahora
    let lb = null; for (const l of laps) if (!lb || l.ts > lb.ts) lb = l;
    if (lb) res.base = x[lb.i[0]] * lb.c[0] + x[lb.i[1]] * lb.c[1];
    // carreras largas: lo terminado hace horas se cierra (de hora en hora, para no hacerlo a cada vuelta)
    if (limit > t0) {
      const oldS = act.filter(s => s.end != null && s.end < limit && res.stint[s.i]);
      if (oldS.length && (!this._frozeAt || lastTs - this._frozeAt > 3600e3)) {
        for (const s of oldS) this.frozen[s.i] = res.stint[s.i];
        for (const s of act) if (s.end != null && s.end < limit && !res.stint[s.i]) this.frozen[s.i] = { eff: 0, sd: o.kartSd * scale, obs: 0, obsVar: 1e3, n: 0, parts: [] };
        this.drvOld = Object.assign({}, this.drvOld, res.driver); this.dryRef = dryRef; this._frozeAt = lastTs;
      }
    }
    this.fitCache = res;
    return res;
  }

  // ----- 2) qué kart físico lleva cada uno: filtro de partículas -----
  // Se recorre la carrera en orden. Cada partícula es un box posible: qué kart físico hay en cada hueco y qué
  // se sabe de cada kart (media y varianza de su efecto, en seco y lo que cambia en mojado). En cada parada el
  // kart que entra se queda con lo que se sabe de él (sus stints), y para el que sale se prueban los karts que
  // le podían tocar: pesa más el que explica mejor los tiempos del stint siguiente. Si el que "debía" ser bueno
  // no aparece rápido en pista, las partículas que lo dejan en el box ganan peso. Con una sola columna no hay
  // nada que adivinar.
  _q(P, k, wet) { return wet ? { m: P.m0[k] + P.m1[k], v: P.a[k] + 2 * P.b[k] + P.c[k] } : { m: P.m0[k], v: P.a[k] }; }
  _upd(P, k, e, w, wet, ts, drift) {
    if (drift && P.t[k] && ts > P.t[k]) P.a[k] += drift * (ts - P.t[k]) / 3600e3;
    if (ts) P.t[k] = ts;
    const h = wet ? 1 : 0, s0 = P.a[k] + h * P.b[k], s1 = P.b[k] + h * P.c[k], S = s0 + h * s1 + w, d = e - P.m0[k] - h * P.m1[k];
    const g0 = s0 / S, g1 = s1 / S;
    P.m0[k] += g0 * d; P.m1[k] += g1 * d;
    P.a[k] -= g0 * s0; P.b[k] -= g0 * s1; P.c[k] -= g1 * s1;
  }
  // karts que le pueden tocar a un equipo: [columna, hueco]
  _cands(queues, driven, fc) {
    const o = this.o, C = queues.length, ok = k => !driven || !driven[k], first = q => { if (!driven) return 0; const r = q.findIndex(ok); return r < 0 ? 0 : r; };
    if (o.assign === 'pool') { const q = queues[0], a = []; q.forEach((k, r) => { if (ok(k)) a.push([0, r]); }); return a.length ? a : q.map((k, r) => [0, r]); }
    if (C === 1) return queues[0].length ? [[0, first(queues[0])]] : [];
    if (fc != null && queues[fc] && queues[fc].length) return [[fc, 0]];
    const all = [], good = [];
    for (let j = 0; j < C; j++) if (queues[j].length) { all.push([j, 0]); if (ok(queues[j][0])) good.push([j, 0]); }
    return good.length ? good : all;
  }
  // columna de cada parada, si se sabe: apuntada a mano o por el turno del reglamento
  _forced() {
    const f = [], C = this.nCols(); let turn = -1;
    for (const e of this.events) {
      if (e.type !== 'swap') continue;
      const m = this.manual.column.find(q => q.team === e.team && q.stopNo === e.stopNo);
      let c = m && m.col < C ? m.col : null;
      if (this.o.assign === 'turn') { turn = c != null ? c : (turn + 1) % C; c = turn; }
      f.push(c);
    }
    this._nextTurn = this.o.assign === 'turn' ? (turn + 1) % C : null;
    return f;
  }
  _search() {
    const o = this.o, ids = Object.keys(this.teams).sort((a, b) => (+a || 0) - (+b || 0) || a.localeCompare(b));
    const T = ids.length, N = this.nKarts(), C = this.nCols(), tix = {}; ids.forEach((id, i) => { tix[id] = i; });
    const fit = this.fit(), sc2 = fit.scale * fit.scale, tau2 = o.kartSd * o.kartSd * sc2, wk2 = o.wetKartSd * o.wetKartSd * sc2, drift = o.driftHour * o.driftHour * sc2;
    const forced = this._forced();
    const nSw = forced.length, nP = nSw > 250 ? Math.min(o.particles, 400) : o.particles;
    const obsOf = si => { const f = fit.stint[si]; return f && f.parts && f.n >= 3 ? f.parts.filter(p => p.n >= 3) : null; };
    const lab = (P, k, pr) => {
      if (P.label[k] != null && P.label[k] !== pr) return false;
      if (P.byLabel[pr] != null && P.byLabel[pr] !== k) return false;
      if (P.label[k] == null) {
        P.label = Object.assign({}, P.label, { [k]: pr }); P.byLabel = Object.assign({}, P.byLabel, { [pr]: k });
        const pe = this.manual.printedEff[pr]; if (pe) this._upd(P, k, pe.eff * fit.scale, Math.pow(pe.sd * fit.scale, 2), false, 0, 0);
      }
      return true;
    };
    const manualAt = {}; for (const m of this.manual.kart) (manualAt[m.team + '|' + m.stopNo] = manualAt[m.team + '|' + m.stopNo] || []).push(m.printed);
    // primer stint de cada equipo y stint que sigue a cada parada
    const firstStint = {}; for (const s of this.stints) if (s.first && firstStint[s.team] == null) firstStint[s.team] = s.i;
    const nextStint = []; { const pend = {}; let si = 0;
      for (const e of this.events) { if (e.type === 'swap') pend[e.team] = si++; else if (e.type === 'stint' && pend[e.team] != null) { nextStint[pend[e.team]] = e.stint; delete pend[e.team]; } } }
    // estado inicial
    const q0 = Array.from({ length: C }, () => []);
    for (let k = T, j = 0; k < N; k++, j++) q0[j % C].push(k);
    const f64 = (n, v) => { const a = new Float64Array(n); if (v) a.fill(v); return a; };
    let Ps = [];
    for (let n = 0; n < nP; n++) {
      const P = { kartOf: Int16Array.from(ids, (_, i) => i), queues: q0.map(q => q.slice()), m0: f64(N), m1: f64(N), a: f64(N, tau2), b: f64(N), c: f64(N, wk2), t: f64(N),
        from: new Int16Array(N).fill(-1), fts: f64(N), driven: o.noRepeat ? new Uint8Array(N * T) : null, label: {}, byLabel: {}, lw: 0 };
      for (let i = 0; i < T; i++) {
        if (P.driven) P.driven[i * N + i] = 1;
        const f = obsOf(firstStint[ids[i]]), st = this.stints[firstStint[ids[i]]];
        if (f) for (const p of f) this._upd(P, i, p.e, p.w, p.wet, st.end || 0, 0);
      }
      let okP = true; for (const id of ids) for (const pr of manualAt[id + '|' + this.teams[id].base] || []) okP = lab(P, P.kartOf[tix[id]], pr) && okP;
      if (!okP) P.lw = -Infinity;
      Ps.push(P);
    }
    const clone = P => ({ kartOf: P.kartOf.slice(), queues: P.queues.map(q => q.slice()), m0: P.m0.slice(), m1: P.m1.slice(), a: P.a.slice(), b: P.b.slice(), c: P.c.slice(), t: P.t.slice(),
      from: P.from.slice(), fts: P.fts.slice(), driven: P.driven && P.driven.slice(), label: P.label, byLabel: P.byLabel, lw: 0 });
    const resample = () => {
      let mx = -Infinity; for (const P of Ps) if (P.lw > mx) mx = P.lw;
      if (!isFinite(mx)) { for (const P of Ps) P.lw = 0; return; }
      let z = 0, z2 = 0; const w = Ps.map(P => { const q = Math.exp(P.lw - mx); z += q; z2 += q * q; return q; });
      if (z * z / z2 > nP / 2) return;
      const out = [], u = this.rand() * z / nP, used = new Uint8Array(nP); let c = w[0], i = 0;
      for (let n = 0; n < nP; n++) { const t = u + n * z / nP; while (t > c && i < nP - 1) c += w[++i]; if (used[i]) out.push(clone(Ps[i])); else { used[i] = 1; out.push(Ps[i]); } }
      for (const P of out) P.lw = 0;
      Ps = out;
    };
    let si = 0;
    for (const e of this.events) {
      const ti = tix[e.team];
      if (e.type === 'stint' && e.phase) {   // nueva fase (clasificación → carrera): mismo kart, más datos de él
        const f = obsOf(e.stint), st = this.stints[e.stint];
        if (f) for (const P of Ps) if (P.lw !== -Infinity) for (const p of f) this._upd(P, P.kartOf[ti], p.e, p.w, p.wet, st.end || 0, drift);
        const lb = manualAt[e.team + '|0'];
        if (lb) for (const P of Ps) for (const pr of lb) if (!lab(P, P.kartOf[ti], pr)) P.lw = -Infinity;
        continue;
      }
      if (e.type !== 'swap') continue;
      const ns = nextStint[si], f = ns != null ? obsOf(ns) : null, fc = forced[si], st = ns != null ? this.stints[ns] : null, tEnd = st ? st.end || (st.laps.length ? st.laps[st.laps.length - 1].ts : e.ts) : 0;
      const lb = manualAt[e.team + '|' + e.stopNo];
      for (const P of Ps) {
        if (P.lw === -Infinity) continue;
        const cs = this._cands(P.queues, P.driven && P.driven.subarray(ti * N, ti * N + N), fc);
        if (!cs.length) continue;
        let x = 0;
        if (cs.length > 1) {
          let mx = -Infinity; const ls = cs.map(([j, r]) => {
            const k = P.queues[j][r]; let l = 0;
            if (lb && ((P.label[k] != null && !lb.includes(P.label[k])) || lb.some(pr => P.byLabel[pr] != null && P.byLabel[pr] !== k))) l = -30;
            // verosimilitud del stint siguiente si sale con el kart k
            if (f) for (const p of f) { const q = this._q(P, k, p.wet), s = q.v + p.w; l += -0.5 * Math.log(s) - 0.5 * (p.e - q.m) * (p.e - q.m) / s; }
            if (l > mx) mx = l; return l;
          });
          let z = 0; const ps = ls.map(l => { const q = Math.exp(l - mx); z += q; return q; });
          let u = this.rand() * z; while (u > ps[x] && x < ps.length - 1) { u -= ps[x]; x++; }
          // peso: media de las verosimilitudes de los karts posibles (elección guiada)
          P.lw += mx + Math.log(z / cs.length);
        } else if (f) { const k = P.queues[cs[0][0]][cs[0][1]]; for (const p of f) { const q = this._q(P, k, p.wet), s = q.v + p.w; P.lw += -0.5 * Math.log(s) - 0.5 * (p.e - q.m) * (p.e - q.m) / s; } }
        const [j, r] = cs[x], out = P.queues[j].splice(r, 1)[0], mine = P.kartOf[ti];
        P.queues[j].push(mine); P.from[mine] = ti; P.fts[mine] = e.ts; P.kartOf[ti] = out;
        if (P.driven) P.driven[ti * N + out] = 1;
        if (f) for (const p of f) this._upd(P, out, p.e, p.w, p.wet, tEnd, drift);
        if (lb) for (const pr of lb) if (!lab(P, out, pr)) P.lw = -Infinity;
      }
      si++;
      resample();
    }
    let mx = -Infinity; for (const P of Ps) if (P.lw > mx) mx = P.lw;
    let z = 0; const w = Ps.map(P => { const q = isFinite(mx) ? Math.exp(P.lw - mx) : 1; z += q; return q; });
    Ps.forEach((P, i) => { P.w = w[i] / z; });
    this.P = Ps; this.ids = ids; this.tix = tix;
    this._searchedAt = this._infoMark();
  }
  _infoMark() { let n = 0; for (const s of this.stints) n += s.laps.length; return this.rev + ':' + this.events.length + ':' + n; }
  _rebuild() { this.fitCache = null; this._searchedAt = null; }

  // ----- 3) lo que se enseña -----
  analyze(now, myTeam) {
    if (!this.started) return null;
    if (!this.P || this._searchedAt !== this._infoMark()) this._search();
    const fit = this.fit(), o = this.o, thr = o.thr * fit.scale, C = this.nCols(), wet = fit.wetNow, ids = this.ids;
    const acc = () => ({ m: 0, pA: 0, pP: 0, w: 0 });
    const add = (a, q, w) => { const sd = Math.sqrt(Math.max(1e-9, q.v)); a.m += w * q.m; a.pA += w * normCdf((-thr - q.m) / sd); a.pP += w * normCdf((q.m - thr) / sd); a.w += w; };
    const teamQ = {}, slotQ = Array.from({ length: C }, () => []), labels = {}, tFrom = {};
    const bump = (o2, k, w) => { o2[k] = (o2[k] || 0) + w; };
    for (const P of this.P) {
      if (!P.w) continue;
      for (let i = 0; i < ids.length; i++) {
        const tid = ids[i], k = P.kartOf[i];
        add(teamQ[tid] = teamQ[tid] || acc(), this._q(P, k, wet), P.w);
        if (P.label[k]) bump(labels[tid] = labels[tid] || {}, P.label[k], P.w);
        if (P.from[k] >= 0) bump(tFrom[tid] = tFrom[tid] || {}, P.from[k], P.w);
      }
      for (let j = 0; j < C; j++) P.queues[j].forEach((k, r) => {
        const s = slotQ[j][r] = slotQ[j][r] || Object.assign(acc(), { id: {}, from: {}, lab: {} });
        add(s, this._q(P, k, wet), P.w); bump(s.id, k, P.w); bump(s.from, P.from[k] + '|' + P.fts[k], P.w); if (P.label[k]) bump(s.lab, P.label[k], P.w);
      });
    }
    const top = m => { let b = null, bw = 0; for (const [k, w] of Object.entries(m || {})) if (w > bw) { b = k; bw = w; } return [b, bw]; };
    const fin = a => ({ eff: a.w ? a.m / a.w / fit.scale : 0, pAvion: a.w ? a.pA / a.w : 0, pPote: a.w ? a.pP / a.w : 0 });
    const was = this._was || {}, cat = (q, k) => q.pAvion + held(was, k, 'avion') >= o.confThr ? 'avion' : q.pPote + held(was, k, 'pote') >= o.confThr ? 'pote' : 'neutro';
    const teams = Object.values(this.teams).map(tm => {
      const q = fin(teamQ[tm.id] || acc()), st = this.stints[tm.stint], s0 = this._stintStart(st), lb = top(labels[tm.id]);
      const lastL = st && st.laps.length ? st.laps[st.laps.length - 1] : null;
      const prevD = !lastL && this.stints.filter(s => s.team === tm.id && s.laps.length).pop();
      const driver = (lastL && lastL.driver) || null;
      const cl = (fit.clean[tm.stint] || []).slice(-6), dr = this._drv(fit, tm.id, driver, tm.stint);
      const dEff = dr ? (dr.eff + (wet ? dr.wet : 0)) / fit.scale : 0;
      return Object.assign({ id: tm.id, name: tm.name, inPit: tm.inPit, driver, prevDriver: prevD ? prevD.laps[prevD.laps.length - 1].driver : null, laps: tm.laps, stops: this.stopsOf(tm), s0, pitInTs: tm.pitInTs,
        cat: cat(q, 's' + tm.stint), hk: 's' + tm.stint, printed: lb[1] > 0.5 ? lb[0] : null, stintLaps: st ? st.laps.length : 0,
        driverEff: dEff, driverSd: dr ? dr.sd / fit.scale : o.driverSd,
        // vuelta que debería hacer este piloto con este kart en la pista de ahora, y cómo va en sus últimas vueltas
        target: fit.base != null ? fit.base + (dEff + q.eff) * fit.scale : null,
        recent: cl.length >= 4 ? cl.reduce((a, l) => a + l.t, 0) / cl.length : null }, q);
    });
    const box = slotQ.map(col => col.map(s => {
      const q = fin(s), [fk, fw] = top(s.from), [lb, lw] = top(s.lab), idP = top(s.id)[1];
      const [fi, fts] = fk ? fk.split('|') : [-1, 0];
      const hk = +fi >= 0 && fw > 0.5 ? 'b' + fi + '|' + fts : null;
      return Object.assign({ cat: cat(q, hk), hk, known: idP, from: +fi >= 0 && fw > 0.5 ? ids[+fi] : null, spare: +fi < 0 && fw > 0.5, fromTs: +fi >= 0 && fw > 0.5 ? +fts : null, printed: lw > 0.5 ? lb : null }, q);
    }));
    // como mucho 5 aviones y 5 potes entre pista y box (los más seguros); el resto, normales
    const flat = [].concat(...box), every = teams.concat(flat);
    for (const side of ['avion', 'pote']) {
      const key = side === 'avion' ? 'pAvion' : 'pPote';
      every.filter(t => t.cat === side).sort((a, b) => b[key] + held(was, b.hk, side) - a[key] - held(was, a.hk, side)).slice(o.maxLabel).forEach(t => { t.cat = 'neutro'; });
    }
    this._was = {}; for (const z of every) { if (z.hk && z.cat !== 'neutro') this._was[z.hk] = z.cat; delete z.hk; }
    // los mismos karts que salen marcados en pantalla: lo que no está claro cuenta como normal
    const count = list => ({ avion: list.filter(q => q.cat === 'avion').length, pote: list.filter(q => q.cat === 'pote').length, total: list.length });
    const nSw = this.events.filter(e => e.type === 'swap').length;
    const out = { teams, box, onTrack: count(teams.filter(t => !t.inPit)), inBox: count(flat), lapRef: fit.med, stintFit: fit.stint, wet, anyWet: fit.anyWet, base: fit.base, named: this._named(), pool: o.assign === 'pool', nextTurn: this._nextTurn,
      // de cuántos huecos se sabe qué kart hay, y cuántas columnas hay apuntadas
      boxKnown: flat.length ? flat.reduce((a, s) => a + s.known, 0) / flat.length : 1,
      noted: { n: this.manual.column.filter(m => this.events.some(e => e.type === 'swap' && e.team === m.team && e.stopNo === m.stopNo)).length, of: C > 1 && o.assign === 'draw' ? nSw : 0 } };
    this.clock(out, now);
    this._last = { a: out, ts: now || 0, rev: this.rev };
    if (myTeam != null && this.teams[String(myTeam)]) out.advice = this.advice(String(myTeam), out, now);
    return out;
  }
  // Lo que cambia con el reloj, sin recalcular nada: tiempo de stint y de box
  clock(a, now) {
    for (const x of a.teams) {
      const tm = this.teams[x.id];
      x.inPit = tm.inPit;
      x.stintSec = tm.inPit || !x.s0 ? 0 : Math.max(0, ((now || tm.lastLapTs || x.s0) - x.s0) / 1000);
      x.pitSec = tm.inPit && tm.pitInTs && now ? Math.max(0, (now - tm.pitInTs) / 1000) : 0; x.pitApprox = !!(tm.inPit && tm.pitApprox);
    }
    return a;
  }

  // Lo que le tocaría a un equipo si entrara ahora: media de los karts que le pueden salir
  nextKart(a, tid) {
    if (!this.P) return null;
    const ti = this.tix[String(tid)], N = this.nKarts(), fit = this.fit(), thr = this.o.thr * fit.scale, fc = this.o.assign === 'turn' ? this._nextTurn : null;
    let m = 0, pA = 0, pP = 0, w = 0;
    for (const P of this.P) {
      if (!P.w) continue;
      const cs = this._cands(P.queues, P.driven && ti != null ? P.driven.subarray(ti * N, ti * N + N) : null, fc);
      for (const [j, r] of cs) { const q = this._q(P, P.queues[j][r], fit.wetNow), sd = Math.sqrt(Math.max(1e-9, q.v)), u = P.w / cs.length; m += u * q.m; pA += u * normCdf((-thr - q.m) / sd); pP += u * normCdf((q.m - thr) / sd); w += u; }
    }
    return w ? { eff: m / w / fit.scale, pAvion: pA / w, pPote: pP / w } : null;
  }

  // ----- 4) previsión: ¿cuándo conviene parar? -----
  // Tiempo que queda de carrera si no lo dice el live timing
  _remaining(now, rem) {
    if (rem != null) return rem;
    const rs = this.raceStart();
    return this.o.raceSec && rs != null && now ? Math.max(0, this.o.raceSec - (now - rs) / 1000) : null;
  }
  // Ventana en la que el reglamento deja parar, en segundos desde ahora
  stopWindow(me, tm, now, rem) {
    const o = this.o, st = me.stintSec, left = Math.max(0, o.stops - this.stopsOf(tm)), longLeft = Math.max(0, o.longStops - this.longDone(tm)), L = this.lapRef || 60;
    const lo0 = Math.max(0, o.stintMin - st), hi0 = Math.max(0, o.stintMax - st - L);
    let lo = lo0, hi = hi0, by = 'stint';
    if (rem != null && left > 0) {
      const pits = left * o.pitMin + longLeft * Math.max(0, o.longSec - o.pitMin);
      const latest = rem - pits - left * o.stintMin, earliest = rem - pits - left * o.stintMax;
      if (latest < hi) { hi = Math.max(0, latest); by = 'stops'; }
      if (earliest > lo) lo = Math.min(earliest, hi);
    } else if (rem != null && rem < hi) { hi = rem; by = 'end'; }
    if (lo > hi) lo = hi;
    return { lo, hi, lo0, hi0, by, left, longLeft };
  }
  // Se simulan muchos futuros del box y se decide como en la carrera: a cada minuto se puede entrar o seguir
  // esperando, viendo qué kart hay entonces en primera fila. Eso vale más que elegir ahora un minuto fijo:
  // esperar tiene premio si aún puede aparecer algo mejor (parada óptima por regresión, Longstaff-Schwartz).
  forecast(tid, a, now, remIn, opt) {
    const o = this.o, tm = this.teams[tid], me = a.teams.find(t => t.id === tid); if (!me || !tm || !this.P) return null;
    const rem = this._remaining(now, remIn), W = this.stopWindow(me, tm, now, rem), L = this.lapRef || 60, fit = this.fit(), sc = fit.scale, thr = o.thr * sc, wet = fit.wetNow;
    if (opt && opt.hi != null) { W.hi = Math.min(W.hi0, opt.hi); W.lo = Math.min(W.lo0, W.hi); }      // para las pruebas: ventana fija
    const N = this.nKarts(), ti = this.tix[tid], step = Math.max(60, Math.ceil(W.hi / 45 / 30) * 30), G = Math.floor(W.hi / step) + 1;
    const mid = (o.stintMin + o.stintMax) / 2, closed = this.closedWindows(), rs = this.raceStart();
    const shut = t => rs != null && closed.some(([x, y]) => { const m = (now + t * 1000 - rs) / 60000; return m >= x && m < y; });
    const eff = new Float64Array(G), pA = new Float64Array(G), pP = new Float64Array(G), M = 300, r = mulberry(777);
    const F = Array.from({ length: G }, () => new Float64Array(M)), S2 = Array.from({ length: G }, () => new Float64Array(M));   // primera y segunda fila en cada futuro
    // cuándo puede parar cada equipo: reparte lo que le queda entre las paradas que le faltan, con margen
    const others = a.teams.filter(t => t.id !== tid && !t.inPit).map(t => ({ ti: this.tix[t.id], st: t.stintSec, left: Math.max(0, o.stops - this.stopsOf(this.teams[t.id])) })).filter(t => t.ti != null);
    // Mientras se espera, los karts que están en pista se van conociendo mejor: cuando lleguen al box, su lectura
    // será otra. Cuánto puede cambiar sale de lo que falta por saber de cada uno (varianza de hoy − la de entonces).
    const full = Object.values(fit.stint).filter(f => f.n >= 15).map(f => f.obsVar * f.n), wLap = full.length ? quantile(full, 0.5) : Math.pow(0.6 * sc, 2) * 20;
    const cum = []; let z = 0; for (const P of this.P) { z += P.w; cum.push(z); }
    let nStops = 0;
    for (let m = 0; m < M; m++) {
      const u = (m + 0.5) / M * z; let lo = 0, hiI = cum.length - 1; while (lo < hiI) { const c = (lo + hiI) >> 1; if (cum[c] < u) lo = c + 1; else hiI = c; }
      const P = this.P[lo], Q = P.queues.map(q => q.slice()), K = P.kartOf.slice(), drv = P.driven ? P.driven.subarray(ti * N, ti * N + N) : null;
      const ev = [], sh = new Float64Array(N);
      const learn = (k, sec) => { const v = P.a[k], w = wLap / Math.max(1, sec / L); sh[k] = Math.sqrt(Math.max(0, v - v * w / (v + w))) * gauss(r); };
      for (const t of others) {
        let left = t.left, st = t.st, at = 0;
        let one = true;
        while (left > 0) {
          let len = rem != null ? Math.max(o.stintMin, (rem - at - left * o.pitMin + st) / (left + 1)) : mid;
          // cuánto le queda al stint, sabiendo que ya ha llegado hasta aquí
          let d = -1; for (let q = 0; q < 6 && d < 0; q++) d = Math.min(o.stintMax, Math.max(o.stintMin, len * (1 + 0.18 * gauss(r)))) - st;
          if (d < 0) d = Math.max(60, o.stintMax - st) * r();
          at += d; if (one) { learn(K[t.ti], Math.min(at, W.hi)); one = false; } if (at > W.hi) break;
          if (shut(at)) { const c = closed.map(([, y]) => (rs + y * 60000 - now) / 1000).filter(x => x > at)[0]; if (c != null) at = c + 30 * r(); }
          ev.push([at, t.ti]); at += o.pitMin; st = 0; left--;
        }
      }
      ev.sort((x, y) => x[0] - y[0]); nStops += ev.length;
      let i = 0, turn = this._nextTurn;
      for (let g = 0; g < G; g++) {
        while (i < ev.length && ev[i][0] <= g * step) {
          const t2 = ev[i][1], cs = this._cands(Q, P.driven ? P.driven.subarray(t2 * N, t2 * N + N) : null, o.assign === 'turn' ? turn : null);
          if (cs.length) { const [j, row] = cs[Math.floor(r() * cs.length)], k = Q[j].splice(row, 1)[0]; Q[j].push(K[t2]); K[t2] = k; if (turn != null) turn = (j + 1) % Q.length; }
          i++;
        }
        const cs = this._cands(Q, drv, o.assign === 'turn' ? turn : null); if (!cs.length) continue;
        let e = 0, x = 0, y = 0;
        for (const [j, row] of cs) { const q = this._q(P, Q[j][row], wet), sd = Math.sqrt(Math.max(1e-9, q.v)); q.m += sh[Q[j][row]]; e += q.m; x += normCdf((-thr - q.m) / sd); y += normCdf((q.m - thr) / sd); }
        eff[g] += e / cs.length / M; pA[g] += x / cs.length / M; pP[g] += y / cs.length / M;
        F[g][m] = e / cs.length;
        let e2 = 0, n2 = 0; if (o.assign !== 'pool') for (const [j, row] of cs) if (Q[j].length > row + 1) { e2 += this._q(P, Q[j][row + 1], wet).m + sh[Q[j][row + 1]]; n2++; }
        S2[g][m] = n2 ? e2 / n2 : F[g][m];
      }
    }
    // Coste de parar en cada momento: hasta entonces ruedas con tu kart; después, con el que te toque.
    // Se cuenta hasta el final del stint siguiente, así que alargar un kart bueno también suma.
    const after = rem != null && W.left > 0 ? Math.min(o.stintMax, Math.max(o.stintMin, (rem - W.hi - W.left * o.pitMin) / W.left)) : mid, H = W.hi + after;
    const pts = [];
    for (let g = 0; g < G; g++) { const t = g * step; pts.push({ t, eff: eff[g] / sc, pAvion: pA[g], pPote: pP[g], cost: (me.eff * sc * t + eff[g] * (H - t)) / L, ok: t >= W.lo - 1 && !shut(t) }); }
    const can = pts.filter(p => p.ok), pool = can.length ? can : [pts[pts.length - 1]];
    let fixed = pool[0]; for (const p of pool) if (p.cost < fixed.cost - 0.25) fixed = p;       // el mejor minuto elegido de antemano
    const first = pool[0], lastP = pool[pool.length - 1];
    // Decidiendo sobre la marcha: hacia atrás, ¿entrar en este minuto o seguir? cost(m, g) = lo que cuesta entrar en g
    const cost = (m, g) => (me.eff * sc * g * step + F[g][m] * (H - g * step)) / L;
    const gs = pool.map(p => Math.round(p.t / step)), V = new Float64Array(M), at = new Int32Array(M);
    for (let m = 0; m < M; m++) { const g = gs[gs.length - 1]; V[m] = cost(m, g); at[m] = g; }
    for (let i = gs.length - 2; i >= 1; i--) {
      const g = gs[i], c = ols(F[g], S2[g], V);
      for (let m = 0; m < M; m++) { const now2 = cost(m, g), go = c[0] + c[1] * F[g][m] + c[2] * S2[g][m] + c[3] * F[g][m] * F[g][m]; if (now2 <= go) { V[m] = now2; at[m] = g; } }
    }
    // Lo que de verdad se va a saber mientras se espera: con una fila, por turno o con bombo, todo; con sorteo,
    // solo si se apuntan las columnas. Lo que no se ve no sirve para decidir mejor.
    const see = o.assign !== 'draw' || this.nCols() === 1 ? 1 : a.noted && a.noted.of ? Math.min(1, a.noted.n / a.noted.of) : 0;
    let live = 0; for (let m = 0; m < M; m++) live += V[m] / M;
    const wait = gs.length > 1 ? see * Math.min(live, fixed.cost) + (1 - see) * fixed.cost : first.cost;
    const times = Array.from(at).sort((x, y) => x - y), med = times[M >> 1] * step;
    const best = wait < first.cost - 0.25 ? (see > 0.5 ? pts[Math.min(G - 1, Math.round(med / step))] : fixed) : first;
    return { pts, step, best, first, last: lastP, window: W, rem, gainWait: first.cost - wait, gainStop: Math.min(lastP.cost, first.cost + 60) - first.cost, stopsAhead: nStops / M, see,
      range: see > 0.5 ? [times[Math.floor(M * 0.2)] * step, times[Math.floor(M * 0.8)] * step] : null };
  }
  // ¿Paro ahora, espero o da igual? Con la previsión y la ventana del stint.
  advice(tid, a, now, remIn) {
    tid = String(tid);
    const me = a.teams.find(t => t.id === tid); if (!me) return null;
    const o = this.o, tm = this.teams[tid], rem = this._remaining(now, remIn), nx = this.nextKart(a, tid) || { eff: 0, pAvion: 0, pPote: 0 };
    const st = me.stintSec, left = Math.max(0, o.stops - this.stopsOf(tm)), longLeft = Math.max(0, o.longStops - this.longDone(tm)), closed = this.pitClosedNow(now);
    const f = me.inPit ? null : this.forecast(tid, a, now, remIn), W = f ? f.window : null;
    const out = { closed, longLeft, pitSec: me.pitSec, pitMin: o.pitMin, longSec: o.longSec, gain: nx.eff - me.eff, expEff: nx.eff, pAvion: nx.pAvion, pPote: nx.pPote, stintSec: st, stintMin: o.stintMin, stintMax: o.stintMax,
      stopsLeft: left, minLeft: Math.max(0, o.stintMin - st), maxLeft: Math.max(0, o.stintMax - st), forecast: f, window: W, remaining: rem };
    if (rem != null && left > 0) {
      const need = Math.max(0, o.stintMin - st) + left * (o.pitMin + o.stintMin) + longLeft * (o.longSec - o.pitMin);
      out.slack = rem - need; out.tight = out.slack < 10 * 60;
    }
    const min = 1.5;       // s: por debajo de esto no hay diferencia que valga
    let verdict = 'neutral';
    if (me.inPit) verdict = 'in_pit';
    else if (W.hi <= 90 && (left > 0 || rem == null || rem > W.hi0 + 60)) verdict = 'must_stop';
    else if (left <= 0 && rem != null && rem <= W.hi0 + 60) verdict = 'done';            // ya no hay que parar más
    else if (closed) verdict = 'pit_closed';
    else if (W.lo > 45) verdict = 'too_early';
    else if (f.best.t > 60 && f.gainWait > min) verdict = 'wait';
    else if (f.gainStop > min) verdict = 'stop';
    out.verdict = verdict;
    if (f) {
      out.bestIn = f.best.t; out.gainSec = verdict === 'stop' ? f.gainStop : f.gainWait;
      out.why = this._why(a, me, f, nx);
    }
    return out;
  }
  // El motivo, en datos (el texto lo pone la pantalla)
  _why(a, me, f, nx) {
    const best = f.best, C = a.box.length;
    if (best.t <= 60) return nx.eff < me.eff - 0.08 ? { k: 'better_now' } : null;
    // un avión que va avanzando en su columna: ¿cuántas paradas faltan para que llegue arriba?
    if (best.eff < f.first.eff - 0.04) {
      let hit = null;
      if (!a.pool) for (let j = 0; j < C; j++) for (let r = 1; r < a.box[j].length; r++) { const s = a.box[j][r]; if (s.pAvion >= 0.5 && (!hit || r < hit.stops)) hit = { k: 'avion_queue', stops: r, col: j, from: s.from, one: C === 1 }; }
      if (hit) return hit;
      if (!a.pool && C === 1 && a.box[0][0] && a.box[0][0].pPote >= 0.5) return { k: 'pote_front', from: a.box[0][0].from };
      const soon = a.teams.filter(t => !t.inPit && t.id !== me.id && t.pAvion >= 0.6).sort((p, q) => q.stintSec - p.stintSec)[0];
      if (soon) return { k: 'avion_track', team: soon.id };
      return { k: 'box_better' };
    }
    if (me.eff < best.eff - 0.05) return { k: 'keep_kart' };
    return { k: 'box_same' };
  }

  // ----- pilotos -----
  // Cada piloto sin contar el kart: cuánto vale, su regularidad, sus stints y su tiempo al volante
  drivers(now) {
    const fit = this.fit(), out = {};
    for (const s of this.stints) {
      if (this.hadPhase && !s.phase && !this.events.some(e => e.type === 'stint' && e.stint === s.i)) continue;   // la clasificación no cuenta
      let prev = null;
      for (const l of s.laps) {
        const k = 'D:' + s.team + ':' + (l.driver || ''), tm = this.teams[s.team];
        const d = out[k] = out[k] || { key: k, team: s.team, teamName: tm && tm.name, name: l.driver || '', laps: 0, sec: 0, stints: 0, best: null, times: [], cur: false };
        d.laps++; d.sec += l.t; d.times.push(l.t); if (d.best == null || l.t < d.best) d.best = l.t;
        if (prev !== k) { d.stints++; prev = k; }
      }
      const lastL = s.laps[s.laps.length - 1], tm = this.teams[s.team];
      if (lastL && tm.stint === s.i && !tm.inPit) { const d = out['D:' + s.team + ':' + (lastL.driver || '')]; d.cur = true; if (now) d.sec += Math.min(180, Math.max(0, (now - lastL.ts) / 1000)); }
    }
    for (const d of Object.values(out)) {
      const f = this._drv(fit, d.team, d.name); d.med = quantile(d.times, 0.5); delete d.times;
      if (f) { d.eff = f.eff / fit.scale; d.sd = f.sd / fit.scale; d.reg = f.reg; d.n = f.n; }
    }
    return Object.values(out).sort((a, b) => (a.eff == null) - (b.eff == null) || a.eff - b.eff);
  }
  // Nivel medio de los pilotos de un equipo (sin karts): para saber cómo acabará la carrera
  teamLevel(id) {
    const fit = this.fit(); let a = 0, n = 0;
    for (const d of Object.values(fit.driver)) if (d.team === String(id) && d.n) { a += d.eff * d.n; n += d.n; }
    return n ? a / n / fit.scale : 0;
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
    const costs = [], lastOf = {};
    for (const s of this.stints) {
      const prev = lastOf[s.team]; lastOf[s.team] = s;
      if (!s.outLapDrop || s.missed) continue;      // de una parada recuperada no se sabe lo que duró
      const tm = this.teams[s.team];
      if (!prev || !prev.laps.length || !s.laps.length) continue;
      const ref = quantile(prev.laps.map(l => l.t), 0.3);
      // vuelta de la parada: la que cruza meta justo después de salir del box
      const idx = tm.crossings.findIndex(ts => ts > s.start);
      const before = tm.crossings.filter(ts => ts <= prev.end).pop();
      if (idx < 0 || before == null) continue;
      const span = (tm.crossings[idx] - before) / 1000;
      if (span > ref) costs.push(span - ref);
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
    const sA = this.stopsOf(A), sB = this.stopsOf(B);
    const leftA = Math.max(0, this.o.stops - sA) + this.unpaid(A), leftB = Math.max(0, this.o.stops - sB) + this.unpaid(B);
    return { raw: gap, equalized: gap - (leftA - leftB) * cost, stopsLeftDiff: leftB - leftA, stopsA: sA, stopsB: sB, stopCost: cost, lapRef: this.lapRef || 60 };
  }
}

module.exports = { EnduranceEngine, ENDURANCE_DEFAULTS: DEF };
