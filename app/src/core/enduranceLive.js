'use strict';
// Modo resistencia en directo: lee el live timing de Apex y alimenta el motor de resistencia.
// - Entrenos libres: en el live timing sale el NÚMERO pintado del kart → se mide cada kart físico
//   (modelo de sprint) y eso sirve de pista cuando sabes qué número lleva un equipo.
// - Clasificación: sale el DORSAL. El kart es el mismo que el de la salida (relevos sin cambio de kart).
// - Carrera: sale el DORSAL. Las paradas se ven en la columna de estado (si = entra en box, so = sale) o,
//   si no la hay, en el contador de paradas. El nombre alterna entre equipo y piloto: se usan los dos.
const EventEmitter = require('events');
const { steadyOrder } = require('./steady');
const { ApexState } = require('./apexParser');
const { EventModel } = require('./model');
const { EnduranceEngine } = require('./endurance');
const { normCdf } = require('./model');

function sessionKind(titles, mode) {
  const txt = ((titles && titles.title1 || '') + ' ' + (titles && titles.title2 || '')).toUpperCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  if (/\bFP\s*\d|LIBRE|ENTRENO|ENTRENAMIENTO|PRACTIC|WARM/.test(txt) && !/CLASIF|QUAL/.test(txt)) return 'practice';
  if (/CLASIF|QUALY|QUALI/.test(txt)) return 'qualy';
  if (mode === 'r' || /CARRERA|RESIST|HORAS|\d+\s*H\b|RACE|FINAL|CURSA/.test(txt)) return 'race';
  return mode === 'p' ? 'practice' : 'qualy';
}
// "MATÍAS GARCÍA [0:42]" → "MATÍAS GARCÍA"
// "12:34", "1:02:10" o "42'" → segundos (columna «En pista» del live timing)
function onTrackSec(x) {
  const m = String(x || '').trim().match(/^(?:(\d+):)?(\d+):(\d{2})$/) || null;
  if (m) return (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3];
  const k = String(x || '').trim().match(/^(\d+)\s*'(?:\s*(\d+))?/); return k ? +k[1] * 60 + (+k[2] || 0) : null;
}
const cleanDriver = s => String(s || '').replace(/\s*\[[^\]]*\]\s*$/, '').trim();

class EnduranceController extends EventEmitter {
  constructor(cfg) {
    super();
    this.cfg = Object.assign({ myTeams: [], rivals: [] }, cfg || {});
    this.apex = new ApexState();
    this.engine = new EnduranceEngine(this.cfg.engine || {});
    this.practice = new EventModel(null);
    this.sessions = [];       // {key, kind, label, ts}
    this.cur = null;
    this.rowState = {};       // rid -> {team, driver, sta}
    this.lastGap = {};        // dorsal -> último gap no vacío
    this.lastTs = 0;          // hora del último mensaje del live timing
    this.alerts = [];         // avisos (los últimos primero)
    this.quiet = false;       // recuperando una grabación: sin avisos
    this._seen = new Map();
    this._a = null; this._aAt = 0; this._every = 1500; this.pending = false;
    this.apex.on('session', s => this._onSession(s));
    this.apex.on('grid', ts => this._onGrid(ts));
    this.apex.on('lap', l => this._onLap(l));
    this._wrapCells();
  }
  feed(msg, ts) { this.apex.handleMessage(msg, ts); this.lastTs = ts || Date.now(); }
  // Mientras se recupera la grabación de hoy no hay avisos ni predicciones: ya pasó
  recovering(on) { this.quiet = !!on; this.engine.bulk = !!on; if (!on) { this._a = null; this._prevAlert = null; } }
  setConfig(engineOpts) { this.engine.set(engineOpts); this._a = null; }
  setTeams(myTeams, rivals) { this._a = null; this.cfg.myTeams = (myTeams || []).map(String); this.cfg.rivals = (rivals || []).map(String); }
  setSessionOverride() {}
  setMe() {}
  // datos puestos a mano (se guardan con la grabación y se vuelven a aplicar al recuperarla)
  applyManual(list) { for (const m of list || []) this._manual(m); this._a = null; }
  _manual(m) {
    const E = this.engine, v = m.v || {};
    if (m.type === 'kart') { if (E.teams[v.team]) E.setKart(v.team, v.printed, v.ts, v.stopNo); else if (v.printed) E.manual.kart.push(v); }
    else if (m.type === 'column') { if (E.teams[v.team]) E.setColumn(v.team, v.col, v.stopNo); else if (v.col != null) E.manual.column.push(v); }
    else if (m.type === 'wet') E.setWet(v.mode, v.ts);
  }
  // Un dato puesto a mano, desde el ordenador o desde un móvil del box. Devuelve lo que hay que guardar
  // (con lo que había antes, para poder deshacerlo) o null si no vale.
  apply(m) {
    const E = this.engine, v = Object.assign({}, m.v);
    if (m.type === 'wet') { if (!['wet', 'dry', 'auto'].includes(v.mode)) return null; v.ts = v.ts || Date.now(); const r = { type: 'wet', v, prev: { mode: (E.manual.wet[E.manual.wet.length - 1] || {}).mode || 'auto' } }; this._manual(r); this._a = null; return r; }
    const tm = E.teams[String(v.team)]; if (!tm) return null;
    v.team = tm.id; v.stopNo = v.stopNo == null ? tm.stops : Math.round(+v.stopNo);
    if (!(v.stopNo >= 0 && v.stopNo <= tm.stops)) return null;
    if (m.type === 'column') {
      v.col = v.col == null || v.col === '' ? null : Math.round(+v.col);
      if (v.col != null && !(v.col >= 0 && v.col < E.nCols())) return null;
      const old = E.manual.column.find(q => q.team === v.team && q.stopNo === v.stopNo);
      const r = { type: 'column', v, prev: { col: old ? old.col : null } }; this._manual(r); this._a = null; return r;
    }
    if (m.type === 'kart') {
      v.printed = String(v.printed == null ? '' : v.printed).trim().slice(0, 6);
      const old = E.manual.kart.find(q => q.team === v.team && q.stopNo === v.stopNo);
      const r = { type: 'kart', v, prev: { printed: old ? old.printed : '' } }; this._manual(r); this._a = null; return r;
    }
    return null;
  }
  identify(teamId, printed, col) {
    const out = [];
    if (printed) out.push(this.apply({ type: 'kart', v: { team: teamId, printed } }));
    if (col !== '' && col != null) out.push(this.apply({ type: 'column', v: { team: teamId, col } }));
    return out.filter(Boolean);
  }
  _onSession(s) {
    const kind = sessionKind(s.titles, s.mode);
    this.cur = { key: s.key, kind, label: (s.titles.title2 || s.titles.title1 || '').trim(), ts: s.ts };
    // de la clasificación a la carrera: los stints y las paradas vuelven a cero (el kart es el mismo)
    if (kind === 'race' && this.engine.started && !this.racePhase) { this.racePhase = true; this.engine.newPhase(s.ts); }
    if (kind === 'race') this.racePhase = true;
    this.sessions.push(this.cur);
    this.rowState = {};
    if (kind === 'practice') this.practice.addSession({ key: s.key, title: this.cur.label, type: 'Q', mode: 'p', ts: s.ts });
    this.emit('session', this.cur);
  }
  _teamOf(rid) {
    const r = this.apex.view(rid); if (!r) return null;
    return r.kart != null ? String(r.kart) : null;
  }
  _onGrid(ts) {
    if (!this.cur) return;
    // en clasificación o al empezar la carrera, cada dorsal es un equipo con su kart de salida
    if (this.cur.kind !== 'practice') {
      const teams = [];
      for (const rid of Object.keys(this.apex.rows)) {
        const id = this._teamOf(rid); if (id == null) continue;
        teams.push({ id, name: this._teamName(rid) });
      }
      const fresh = !this.engine.started;
      if (fresh && teams.length) this.engine.start(ts, teams);
      else for (const t of teams) this.engine.team(t.id, t.name);
      if (this.cur.kind === 'race') {
        // al conectarse con la carrera empezada: las paradas que ya lleva cada uno (columna Pits)
        if (fresh) for (const rid of Object.keys(this.apex.rows)) { const id = this._teamOf(rid), n = this.apex.rows[rid].data.pits; if (id != null && n > 0) this.engine.setBaseStops(id, n); }
        this._reconcile(ts);
      }
    }
  }
  // Paradas que no hemos visto: la parrilla que manda el live timing al volver de un corte trae las paradas de
  // cada equipo. Si marca más de las nuestras, se añade el cambio de kart que falta (si no, el box queda
  // descuadrado para el resto de la carrera y el pit equalizer cuenta una parada pendiente de más).
  _reconcile(ts, only) {
    const E = this.engine; if (!E.started || this._raceOver(ts)) return 0;
    const list = [], sc = this.apex.colByType.sta;
    for (const rid of only ? [only] : Object.keys(this.apex.rows)) {
      const row = this.apex.rows[rid], id = this._teamOf(rid), tm = id != null && E.teams[id]; if (!tm) continue;
      const d = row.data, inNow = !!(sc && row.cells[sc] && row.cells[sc].cls === 'si');
      if (d.pits != null) tm.stopsApex = Math.max(tm.stopsApex || 0, d.pits);
      const miss = d.pits != null ? d.pits - tm.pass - tm.stops : 0;
      if (miss <= 0 && !(tm.inPit && !inNow && sc)) { if (inNow && !tm.inPit && !only) E.pitIn(id, ts); continue; }
      const ot = onTrackSec(d.ontrack), outTs = ot != null && !inNow ? ts - ot * 1000 : null;
      const lastSeen = Math.max(tm.lastLapTs || 0, tm.pitOutTs || 0);
      list.push({ team: id, n: Math.max(0, miss), inPit: inNow, outTs: outTs && outTs > lastSeen - 5000 ? outTs : null });
    }
    if (!list.length) return 0;
    const n = E.addMissedStops(list, ts);
    if (n) { this._a = null; this.recovered = { n, ts }; this._alert('missed:' + ts, 'missed', 'info', { n }, ts); }
    return n;
  }
  _teamName(rid) {
    const row = this.apex.rows[rid]; if (!row) return '';
    const col = this.apex.colByType.dr, c = col && row.cells[col];
    const st = this.rowState[rid];
    if (c && c.cls !== 'drteam') return c.val;
    return (st && st.teamName) || (c ? cleanDriver(c.val) : '');
  }
  // el nombre que sale ahora en la fila: equipo (clase dr) o piloto (clase drteam)
  _wrapCells() {
    const orig = this.apex._line.bind(this.apex);
    this.apex._line = (cmd, typ, val, ts) => {
      const m = cmd.match(/^(r\d+)(c\d+)$/);
      if (m && this.apex.rows[m[1]]) {
        const type = this.apex.cols[m[2]];
        const st = this.rowState[m[1]] = this.rowState[m[1]] || {};
        if (type === 'dr') {
          if (typ === 'drteam') st.driver = cleanDriver(val);
          else { st.teamName = val; const id = this._teamOf(m[1]); if (id != null && this.engine.teams[id]) this.engine.teams[id].name = val; }
        }
        if (type === 'gap' && String(val || '').trim()) { const id = this._teamOf(m[1]); if (id != null) this.lastGap[id] = String(val).trim(); }
        if (type === 'sta' && this.cur && this.cur.kind === 'race') {
          const id = this._teamOf(m[1]);
          if (id != null) {
            // tras la bandera a cuadros todos entran al box: eso no es una parada
            if (typ === 'si') { if (!this._raceOver(ts)) this.engine.pitIn(id, ts); }
            else if (typ === 'so') this.engine.pitOut(id, ts);
          }
          st.sawStatus = true;
        }
        if (type === 'pit' && this.cur && this.cur.kind === 'race') {
          const n = parseInt(val, 10) || 0, id = this._teamOf(m[1]);
          // sin columna de estado: el contador de paradas marca la entrada
          if (id != null && !st.sawStatus && st.pits != null && n > st.pits && !this._raceOver(ts)) { this.engine.pitIn(id, ts); st.pendingOut = true; }
          st.pits = n;
          if (n !== st.pitsPrev) { st.pitsPrev = n; st.pitsAt = ts; }
          if (id != null && this.engine.teams[id]) this.engine.teams[id].stopsApex = n;
        }
      }
      return orig(cmd, typ, val, ts);
    };
  }
  _onLap(l) {
    if (!this.cur) return;
    const id = l.kart != null ? String(l.kart) : null; if (id == null) return;
    if (this.cur.kind === 'practice') { this.practice.addLap(this.cur.key, l); return; }
    const st = this.rowState[l.rid] || {};
    if (st.pendingOut) { this.engine.pitOut(id, l.ts); st.pendingOut = false; }
    this.engine.lap(id, l.time, l.ts, st.driver || null);
    // el contador de paradas ha subido hace rato y no vimos entrar a este equipo (se perdió algún mensaje)
    const tm = this.engine.teams[id];
    if (this.cur.kind === 'race' && tm && !tm.inPit && (tm.stopsApex || 0) > tm.stops + tm.pass && st.pitsAt && l.ts - st.pitsAt > 40e3) this._reconcile(l.ts, l.rid);
  }
  // Distancia al líder de cada equipo en segundos, con la columna Gap del live timing
  // ("24.043", "1 Vuelta", "2 Vueltas"; el líder pone "Vuelta 81").
  // ¿Se ha acabado ya la carrera? (cuenta atrás a cero)
  _raceOver(ts) {
    const cd = this.apex.countdown;
    if (!cd || cd.ms == null || !cd.at) return false;
    return cd.ms - ((ts || cd.at) - cd.at) <= 0;
  }
  gapsToLeader(lapRef) {
    // El Gap del live timing va por grupos de vueltas: el primero doblado pone «1 Vuelta» y los que le siguen
    // ponen los segundos que llevan con ESE coche, no con el líder (y así con «2 Vueltas», …). Se recorre la
    // clasificación en orden: distancia = vueltas del grupo × vuelta media + segundos dentro del grupo.
    // Las celdas que el live timing vacía un momento se rellenan con el último valor, o con el intervalo.
    const L = lapRef || 60, out = {}, col = this.apex.colByType.gap, ci = this.apex.colByType.int;
    const secs = raw => { const m = String(raw || '').trim().match(/^\+?(?:(\d+):)?(\d+(?:[.,]\d+)?)$/); return m ? (+m[1] || 0) * 60 + parseFloat(m[2].replace(',', '.')) : null; };
    const rows = Object.entries(this.apex.rows).map(([rid, row]) => ({ rid, row, id: this._teamOf(rid) }))
      .filter(x => x.id != null).sort((a, b) => (a.row.data.rank || 999) - (b.row.data.rank || 999));
    // Cuando la celda no lo dice (vacía, o solo «2 Vueltas»), lo dice la hora a la que cada uno pasó por meta: los
    // segundos desde el último paso del líder son la distancia, salvo vueltas enteras. Esas las pone la tabla, y se
    // cuentan a vuelta media: es lo que tardará en recorrerlas, sin las paradas (que van aparte en el «a igualdad»).
    const T = this.engine.teams, X = id => (T[id] && T[id].crossings) || [], lead = rows.length ? rows[0].id : null, LC = X(lead);
    const ll = LC.slice(-6).map((c, i, a) => i ? (c - a[i - 1]) / 1000 : 0).filter(d => d > 0.8 * L && d < 1.25 * L).sort((a, b) => a - b), Ll = ll.length ? ll[ll.length >> 1] : L;
    const phase = id => {
      const c = X(id); if (!c.length || T[id].inPit || T[lead].inPit) return null;
      const ci1 = c[c.length - 1]; let k = LC.length - 1; while (k >= 0 && LC[k] > ci1 + 1200) k--;
      const d = k >= 0 ? (ci1 - LC[k]) / 1000 : -1; return d > -1.5 && d < 1.3 * Ll ? Math.max(0, d) : null;
    };
    let head = 0, prev = 0, first = true;   // head: a qué distancia va el primero del grupo de doblados
    const mem = this._gapMem = this._gapMem || {};
    for (const { row, id } of rows) {
      const cell = col && row.cells[col] ? String(row.cells[col].val || '').trim() : '', iv = ci && row.cells[ci] ? secs(row.cells[ci].val) : null, ph = first ? 0 : phase(id);
      const snap = (g, lo, hi) => { if (ph == null) return null; let z = ph + Math.round((g - ph) / L) * L; if (z < lo - 1.5) z += L; return z <= hi ? Math.max(0, z) : null; };
      let g = null;
      if (first) g = 0;
      else {
        const read = raw => {
          const laps = raw.match(/^(\d+)\s*(vueltas?|laps?|tours?|voltes?)/i), sec = secs(raw);
          if (laps) {
            // el primero de un grupo de doblados: está entre N y N+1 vueltas
            const lo = Math.max(prev, +laps[1] * L), lo1 = lo - 0.015 * L, hi = Math.max(lo, (+laps[1] + 1) * L), z = iv != null && prev + iv >= lo1 && prev + iv <= hi ? prev + iv : null, n = snap(z != null ? z : lo, lo1, hi + 2);
            return head = n != null ? n : z != null ? z : lo;
          }
          return sec != null ? head + sec : null;
        };
        if (cell) g = read(cell);
        if (g == null || g < prev - 1) { const n = snap(prev, prev, prev + L); g = iv != null ? prev + iv : n != null ? n : !cell && this.lastGap[id] ? read(this.lastGap[id]) : null; }
        if (g == null || g < prev) g = prev;
      }
      prev = g;
      // el valor que se enseña: el del paso por meta, y sin saltar una vuelta por una celda a medio escribir
      let z = first ? 0 : snap(g, 0, Infinity); const m = mem[id], key = lead + ':' + (T[lead] ? T[lead].stops : 0) + ':' + (T[id] ? T[id].stops : 0);
      if (z != null && Math.abs(z - g) > 0.35 * L) z = null;
      if (z == null) z = m && m.key === key && T[id] && !T[id].inPit && Math.abs(m.g - g) < 0.35 * L ? m.g : g;
      if (m && m.key === key && !first && Math.abs(z - m.g) > 20 && T[id] && !T[id].inPit) {
        const same = ph != null ? ph + Math.round((m.g - ph) / L) * L : m.g;
        if (Math.abs(same - m.g) < 12 && ++m.odd < 8) { out[id] = m.g = same; first = false; continue; }
      }
      mem[id] = { g: z, key, odd: 0 }; out[id] = z; first = false;
    }
    return out;
  }
  // Karts físicos medidos en los entrenos (por número pintado)
  practiceKarts() {
    if (!this.practice.order.length) return [];
    const f = this.practice.fit();
    return (f.karts || []).filter(k => k.nSes > 0);
  }
  // Lo que enseña la pantalla. Lo pesado (ajuste, box y previsión) se recalcula cada pocos segundos, o al
  // momento si alguien entra en box o se apunta algo; el reloj de los stints va al segundo.
  view(now) {
    for (const k of this.practiceKarts()) this.engine.setPrintedEffect(k.kart, k.eff, Math.max(0.06, k.sd || 0.12));
    const live = this.apex.standings().map(r => {
      const tm = r.kart != null && this.engine.teams[String(r.kart)];
      return { rank: r.rank, kart: r.kart, driver: r.driver, last: r.last, best: r.best, gap: r.gap, laps: r.laps != null && r.laps !== '' ? r.laps : (tm && tm.laps ? tm.laps : '') };
    });
    const E = this.engine, common = { sessions: this.sessions, practice: this.practiceKarts(), cur: this.cur, live, countdown: this.apex.countdown, cfg: E.o, staleSec: this._stale(now) };
    if (!E.started) return Object.assign({ started: false, alerts: this.alerts }, common);
    const wall = Date.now(), mark = E._infoMark();
    const heavy = !this._a || this._rev !== E.rev || (mark !== this._mark && wall - this._aAt >= this._every) || wall - this._aAt > 15000 || (now && this._now && Math.abs(now - this._now) > 60000);
    if (heavy) { this._compute(now); this._rev = E.rev; this._mark = mark; this._now = now; this._aAt = Date.now(); this._every = Math.min(8000, Math.max(1500, (Date.now() - wall) * 8)); }
    this.pending = !heavy && mark !== this._mark;
    const v = this._a;
    E.clock(v, now);
    v.remaining = this._remaining(now); v.lastTs = now; v.pitClosed = E.pitClosedNow(now);
    for (const ad of v.advices) { const me = v.teams.find(x => x.id === ad.id); if (me) { ad.stintSec = me.stintSec; ad.pitSec = me.pitSec; ad.minLeft = Math.max(0, ad.stintMin - me.stintSec); ad.maxLeft = Math.max(0, ad.stintMax - me.stintSec); ad.bestLeft = ad.bestAt != null && now ? Math.max(0, (ad.bestAt - now) / 1000) : ad.bestIn; } }
    Object.assign(v, common);
    this._tick(v, now);
    v.alerts = this.alerts;
    return v;
  }
  _stale(now) {
    if (!this.lastTs || !now || !this.cur || this._raceOver(now)) return 0;
    return Math.max(0, (now - this.lastTs) / 1000);
  }
  // Tiempo que queda de carrera: la cuenta atrás del live timing o, si no la hay, la duración puesta en Evento
  _remaining(now) {
    const cd = this.apex.countdown;
    if (!this.cur || this.cur.kind !== 'race') return null;
    if (cd && cd.ms != null) return Math.max(0, (cd.ms - ((now || cd.at) - cd.at)) / 1000);
    return this.engine._remaining(now, null);
  }
  _compute(now) {
    const E = this.engine, a = E.analyze(now), o = E.o, remaining = this._remaining(now), gl = this.gapsToLeader(a.lapRef);
    // Salida de la carrera: con la cuenta atrás es exacta (duración redondeada a 15 min − lo que queda);
    // si no, la primera vuelta vista. Con ella se calculan el reloj y la ventana de box cerrado.
    if (this.apex.countdown && this.apex.countdown.ms != null && remaining != null && now) {
      const rs0 = E.raceStart();
      if (rs0 != null) { const D = Math.round(((now - rs0) / 1000 + remaining) / 900) * 900; if (D > 0) E.raceStartFixed = now - (D - remaining) * 1000; }
    }
    // pit equalizer para toda la tabla: distancia al líder + lo que le falta por parar × coste de la parada
    const cost = E.stopCost(), eqAll = {}, adj = [];
    for (const [id, g] of Object.entries(gl)) {
      const tm = E.teams[id]; if (!tm || g == null) continue;
      const left = Math.max(0, o.stops - E.stopsOf(tm)), longLeft = Math.max(0, (o.longStops || 0) - E.longDone(tm));
      adj.push({ id, v: g + (left + E.unpaid(tm)) * cost + longLeft * Math.max(0, o.longSec - o.pitMin), left, longLeft });
    }
    // dos equipos separados por menos de un segundo no se intercambian a cada vuelta: solo cuando la diferencia es clara
    const eq = steadyOrder(adj, this._eqWas, 1); this._eqWas = eq.map(x => x.id);
    eq.forEach((x, i) => { eqAll[x.id] = { pos: i + 1, gap: Math.max(0, x.v - eq[0].v), left: x.left, longLeft: x.longLeft }; });
    const mine = this.cfg.myTeams.map(String).filter(id => E.teams[id]);
    const advices = mine.map(id => {
      const ad = Object.assign({ id }, E.advice(id, a, now, remaining) || {});
      if (ad.bestIn != null && now) ad.bestAt = now + ad.bestIn * 1000;
      ad.rejoin = this._rejoin(id, a, gl, cost, now);
      ad.proj = this._project(id, a, eqAll, remaining);
      return ad;
    });
    const ref = mine[0] || null;
    this._a = Object.assign(a, { started: true, computedAt: now, advices, advice: advices[0] || null, eqAll, stopCost: cost, raceStart: E.raceStart(), rivals: ref ? this._rivals(ref, a, eqAll, remaining) : [], refTeam: ref, drivers: E.drivers(now), score: E.score(), log: E.stopLog(16) });
    return this._a;
  }
  // Ritmo de un equipo ahora mismo (piloto + kart, s/vuelta respecto a la media)
  _pace(x, sc) { return (x.driverEff + x.eff) * sc; }
  // Cómo evoluciona la distancia entre dos equipos: con el ritmo de ahora lo que queda de estos stints, y
  // después con el nivel medio de sus pilotos (los karts que vengan son una lotería: de ahí el margen).
  _duel(me, r, gap, L, remaining) {
    const E = this.engine, sc = L / 60, closing = this._pace(r, sc) - this._pace(me, sc);        // > 0: tú eres más rápido
    const out = { gap, closing, laps: null, end: null, endSd: null };
    if (Math.abs(closing) > 0.02 && ((gap < 0 && closing > 0) || (gap > 0 && closing < 0))) out.laps = Math.abs(gap) / Math.abs(closing);
    if (remaining != null) {
      const nl = remaining / L, now1 = Math.min(nl, Math.max(4, (E.o.stintMax * 0.75 - Math.min(me.stintSec, r.stintSec)) / L)), rest = Math.max(0, nl - now1), lvl = (E.teamLevel(r.id) - E.teamLevel(me.id)) * sc;
      const per = Math.max(1, (E.o.stintMin + E.o.stintMax) / 2 / L), k = rest / per;
      out.end = gap + closing * now1 + lvl * rest;
      out.endSd = Math.sqrt(2 * Math.pow(E.o.kartSd * 0.85 * sc, 2) * (k * per * per) + Math.pow(0.12 * sc * now1, 2) + 36);
      out.inTime = out.laps != null && out.laps <= nl;
    }
    return out;
  }
  _rivals(ref, a, eqAll, remaining) {
    const me = a.teams.find(t => t.id === ref), em = eqAll[ref]; if (!me || !em) return [];
    let ids = this.cfg.myTeams.slice(1).concat(this.cfg.rivals).map(String).filter(id => id !== ref && eqAll[id]);
    const auto = !ids.length;
    if (auto) { const o = Object.entries(eqAll).sort((x, y) => x[1].pos - y[1].pos).map(x => x[0]), i = o.indexOf(ref); ids = o.slice(Math.max(0, i - 2), i).concat(o.slice(i + 1, i + 3)); }
    return ids.map(id => {
      const r = a.teams.find(t => t.id === id), e = eqAll[id]; if (!r) return null;
      return Object.assign({ id, name: r.name, driver: r.driver, mine: this.cfg.myTeams.map(String).includes(id), auto, pos: e.pos, cat: r.cat, eff: r.eff, stops: r.stops, left: e.left, inPit: r.inPit, stintSec: r.stintSec }, this._duel(me, r, e.gap - em.gap, a.lapRef, remaining));
    }).filter(Boolean).sort((x, y) => x.gap - y.gap);
  }
  // Puesto al que apunta el equipo al final, con todo lo que aún puede pasar
  _project(id, a, eqAll, remaining) {
    const me = a.teams.find(t => t.id === id), em = eqAll[id]; if (!me || !em || remaining == null) return null;
    let ahead = 0;
    for (const [rid, e] of Object.entries(eqAll)) { if (rid === id) continue; const r = a.teams.find(t => t.id === rid); if (!r) continue; const d = this._duel(me, r, e.gap - em.gap, a.lapRef, remaining); ahead += normCdf(-d.end / d.endSd); }
    return { pos: 1 + ahead, now: em.pos };
  }
  // Si paras ahora: en qué puesto sales y con quién te encuentras en pista
  _rejoin(id, a, gl, cost, now) {
    const E = this.engine, tm = E.teams[id], me = a.teams.find(t => t.id === id); if (!me || me.inPit || gl[id] == null) return null;
    const g = gl[id] + cost, list = Object.entries(gl).filter(([k, x]) => k !== id && x != null).sort((x, y) => x[1] - y[1]);
    const front = list.filter(x => x[1] <= g), back = list.filter(x => x[1] > g);
    const out = { pos: front.length + 1, posNow: list.filter(x => x[1] <= gl[id]).length + 1, ahead: null, behind: null, traffic: null };
    if (front.length) { const [k, x] = front[front.length - 1]; out.ahead = { id: k, gap: g - x }; }
    if (back.length) { const [k, x] = back[0]; out.behind = { id: k, gap: x - g }; }
    // tráfico: el coche que tendrás justo delante en la pista, vaya en la vuelta que vaya
    if (tm.lastLapTs && now) {
      const L = a.lapRef * 1000, c = tm.lastLapTs + L + cost * 1000; let bestT = null;
      for (const x of a.teams) { const o = E.teams[x.id]; if (x.id === id || x.inPit || !o.lastLapTs || now - o.lastLapTs > 3 * L) continue; const d = ((c - o.lastLapTs) % L + L) % L; if (!bestT || d < bestT.d) bestT = { id: x.id, d, slower: this._pace(x, L / 60000) - this._pace(me, L / 60000) }; }
      if (bestT) out.traffic = { id: bestT.id, gap: bestT.d / 1000, slower: bestT.slower };
    }
    return out;
  }
  // ----- avisos -----
  _alert(key, type, kind, vars, ts, every) {
    const last = this._seen.get(key);
    if (last != null && !(every && ts - last > every)) return;
    this._seen.set(key, ts || 0);
    if (this.quiet) return;
    const al = { id: key + '@' + (ts || 0), type, kind, vars: vars || {}, ts: ts || Date.now() };
    this.alerts.unshift(al); if (this.alerts.length > 40) this.alerts.length = 40;
    this.emit('alert', al);
  }
  _tick(v, now) {
    if (!now || !this.cur) return;
    const E = this.engine, race = this.cur.kind === 'race' && !this._raceOver(now);
    if (v.staleSec > 40 && race) this._alert('stale:' + this.lastTs, 'stale', 'warn', { s: Math.round(v.staleSec) }, now);
    // la pista cambia: se avisa cuando lleva 3 minutos así, no por un momento
    if (this._wasWet == null) this._wasWet = v.wet;
    if (v.wet === this._wasWet) this._wetSince = null;
    else if (!this._wetSince) this._wetSince = now;
    else if (now - this._wetSince >= 180e3) { this._wasWet = v.wet; this._wetSince = null; this._alert('wet:' + v.wet + ':' + Math.round(now / 6e5), v.wet ? 'wet' : 'dry', 'info', {}, now); }
    if (!race) return;
    // box cerrado: 10 minutos antes y al abrir
    const rs = E.raceStart();
    if (rs != null) for (const [x, y] of E.closedWindows()) {
      const m = (now - rs) / 60000;
      if (m >= x - 10 && m < x && x > 5) this._alert('close:' + x, 'pit_closing', 'warn', { m: Math.max(1, Math.round(x - m)) }, now);
      if (m >= y && m < y + 1) this._alert('open:' + y, 'pit_open', 'info', {}, now);
    }
    const many = v.advices.length > 1;
    for (const ad of v.advices) {
      const id = ad.id, tm = E.teams[id], si = tm.stint, me = v.teams.find(x => x.id === id), T = { id, team: many ? '#' + id + ' · ' : '' };
      if (me.inPit) {
        const need = ad.longLeft > 0 && ad.pitSec > ad.pitMin + 20 ? ad.longSec : ad.pitMin, left = need - me.pitSec;
        if (left <= 15 && left > 0) this._alert(`leave15:${id}:${tm.stops}:${need}`, 'leave_soon', 'warn', Object.assign({ s: Math.ceil(left) }, T), now);
        if (left <= 0 && left > -60) this._alert(`leave:${id}:${tm.stops}:${need}`, 'leave', 'good', T, now);
        continue;
      }
      if (ad.stopsLeft > 0 || ad.verdict === 'must_stop') {
        if (ad.minLeft <= 0 && ad.verdict !== 'too_early' && ad.verdict !== 'pit_closed') this._alert(`can:${id}:${si}`, 'can_stop', 'info', T, now);
        if (ad.maxLeft <= 300 && ad.maxLeft > 0) this._alert(`max5:${id}:${si}`, 'max5', 'warn', Object.assign({ m: Math.max(1, Math.round(ad.maxLeft / 60)) }, T), now);
        // «para ahora» tiene que aguantar unos segundos antes de avisar, para no marear
        if (ad.verdict === 'stop') { ad.since = this._stopSince && this._stopSince[id] || now; (this._stopSince = this._stopSince || {})[id] = ad.since; if (now - ad.since > 12000) this._alert(`stop:${id}:${si}`, 'stop_now', 'good', T, now, 5 * 60e3); }
        else if (this._stopSince) delete this._stopSince[id];
        if (ad.minLeft <= 0) for (const [j, col] of v.box.entries()) { const s = col[0]; if (s && s.cat === 'avion' && !v.pool) this._alert(`front:${id}:${si}:${j}:${s.from}:${s.fromTs}`, 'front', 'good', Object.assign({ c: String.fromCharCode(65 + j), one: v.box.length === 1, from: s.from }, T), now); }
      }
      if (me.stintLaps >= 6 && si > 0 && me.stintLaps < 30 && me.cat !== 'neutro' && tm.stops > tm.base) this._alert(`kart:${id}:${si}`, me.cat === 'avion' ? 'kart_fast' : 'kart_slow', me.cat === 'avion' ? 'good' : 'bad', Object.assign({ e: me.eff }, T), now);
    }
    for (const id of this.cfg.rivals.map(String)) { const tm = E.teams[id]; if (tm && tm.inPit && now - tm.pitInTs < 60e3) this._alert(`riv:${id}:${tm.stops}`, 'rival_in', 'info', { id, name: tm.name, n: tm.stops }, now); }
  }
}

module.exports = { EnduranceController, sessionKind, cleanDriver, onTrackSec };
