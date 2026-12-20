'use strict';
// Modo resistencia en directo: lee el live timing de Apex y alimenta el motor de resistencia.
// - Entrenos libres: en el live timing sale el NÚMERO pintado del kart → se mide cada kart físico
//   (modelo de sprint) y eso sirve de pista cuando sabes qué número lleva un equipo.
// - Clasificación: sale el DORSAL. El kart es el mismo que el de la salida (relevos sin cambio de kart).
// - Carrera: sale el DORSAL. Las paradas se ven en la columna de estado (si = entra en box, so = sale) o,
//   si no la hay, en el contador de paradas. El nombre alterna entre equipo y piloto: se usan los dos.
const EventEmitter = require('events');
const { ApexState } = require('./apexParser');
const { EventModel } = require('./model');
const { EnduranceEngine } = require('./endurance');

function sessionKind(titles, mode) {
  const txt = ((titles && titles.title1 || '') + ' ' + (titles && titles.title2 || '')).toUpperCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  if (/\bFP\s*\d|LIBRE|ENTRENO|ENTRENAMIENTO|PRACTIC|WARM/.test(txt) && !/CLASIF|QUAL/.test(txt)) return 'practice';
  if (/CLASIF|QUALY|QUALI/.test(txt)) return 'qualy';
  if (mode === 'r' || /CARRERA|RESIST|HORAS|\d+\s*H\b|RACE|FINAL|CURSA/.test(txt)) return 'race';
  return mode === 'p' ? 'practice' : 'qualy';
}
// "MATÍAS GARCÍA [0:42]" → "MATÍAS GARCÍA"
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
    this.apex.on('session', s => this._onSession(s));
    this.apex.on('grid', ts => this._onGrid(ts));
    this.apex.on('lap', l => this._onLap(l));
    this._wrapCells();
  }
  feed(msg, ts) { this.apex.handleMessage(msg, ts); this._scan(ts); }
  setConfig(engineOpts) { this.engine.set(engineOpts); }
  setTeams(myTeams, rivals) { this.cfg.myTeams = (myTeams || []).map(String); this.cfg.rivals = (rivals || []).map(String); }
  setSessionOverride() {}
  setMe() {}
  // datos puestos a mano (se guardan con la grabación y se vuelven a aplicar al recuperarla)
  applyManual(list) {
    for (const m of list || []) {
      if (m.type === 'kart') this.engine.manual.kart.push(m.v);
      else if (m.type === 'column') this.engine.manual.column.push(m.v);
    }
    this.engine._rebuild();
  }
  identify(teamId, printed, col) {
    const out = [];
    const tm = this.engine.team(teamId);
    if (printed) { const v = { team: String(teamId), printed: String(printed), stopNo: tm.stops }; this.engine.manual.kart.push(v); out.push({ type: 'kart', v }); }
    if (col !== '' && col != null) { const v = { team: tm.id, col: +col, stopNo: tm.stops }; this.engine.manual.column.push(v); out.push({ type: 'column', v }); }
    this.engine._rebuild();
    return out;
  }
  _onSession(s) {
    const kind = sessionKind(s.titles, s.mode);
    const prev = this.cur;
    this.cur = { key: s.key, kind, label: (s.titles.title2 || s.titles.title1 || '').trim(), ts: s.ts };
    // de la clasificación a la carrera: los stints y las paradas vuelven a cero (el kart es el mismo)
    if (kind === 'race' && this.engine.started && !this.racePhase) { this.racePhase = true; this.engine.newPhase(s.ts); }
    if (kind === 'race') this.racePhase = true;
    void prev;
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
      if (!this.engine.started && teams.length) this.engine.start(ts, teams);
      else for (const t of teams) this.engine.team(t.id, t.name);
      // al conectarse con la carrera empezada: las paradas que ya lleva cada uno (columna Pits)
      if (this.cur.kind === 'race') for (const rid of Object.keys(this.apex.rows)) {
        const id = this._teamOf(rid), d = this.apex.rows[rid].data, tm = id != null && this.engine.teams[id];
        if (tm && d.pits != null) tm.stopsApex = Math.max(tm.stopsApex || 0, d.pits);
      }
    }
    this._scan(ts);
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
  }
  _scan() {}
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
    let group = 0, prev = 0, first = true;
    for (const { row, id } of rows) {
      const cell = col && row.cells[col] ? String(row.cells[col].val || '').trim() : '';
      const raw = cell || this.lastGap[id] || '';
      let g = null;
      if (first) { g = 0; group = 0; }
      else {
        const laps = raw.match(/^(\d+)\s*(vueltas?|laps?|tours?|voltes?)/i);
        const sec = secs(raw);
        if (laps) { group = +laps[1]; g = group * L; }
        else if (sec != null && !/^(vuelta|lap|tour|volta)/i.test(raw)) g = group * L + sec;
        if (g == null || g < prev) {
          // sin dato fiable: el de delante más el intervalo
          const iv = ci && row.cells[ci] ? secs(row.cells[ci].val) : null;
          g = Math.max(prev, prev + (iv != null ? iv : 0));
        }
      }
      out[id] = g; prev = g; first = false;
    }
    return out;
  }
  // Karts físicos medidos en los entrenos (por número pintado)
  practiceKarts() {
    if (!this.practice.order.length) return [];
    const f = this.practice.fit();
    return (f.karts || []).filter(k => k.nSes > 0);
  }
  view(now) {
    // lo que se midió en entrenos, como pista para los karts que identifiques
    for (const k of this.practiceKarts()) this.engine.setPrintedEffect(k.kart, k.eff, Math.max(0.06, k.sd || 0.12));
    const my = this.cfg.myTeams[0];
    const a = this.engine.analyze(now, my);
    const live = this.apex.standings().map(r => {
      const tm = r.kart != null && this.engine.teams[String(r.kart)];
      return { rank: r.rank, kart: r.kart, driver: r.driver, last: r.last, best: r.best, gap: r.gap, laps: r.laps != null && r.laps !== '' ? r.laps : (tm && tm.laps ? tm.laps : '') };
    });
    if (!a) return { started: false, sessions: this.sessions, practice: this.practiceKarts(), cur: this.cur, live };
    const ref = my != null ? String(my) : null;
    const gl = this.gapsToLeader(a.lapRef);
    const eq = ref ? this.cfg.myTeams.slice(1).concat(this.cfg.rivals).map(r => Object.assign({ team: String(r), mine: this.cfg.myTeams.map(String).includes(String(r)) }, this.engine.equalizedGap(ref, r, gl[ref], gl[String(r)]) || {})) : [];
    // tiempo que queda de carrera (cuenta atrás del live timing)
    const cd = this.apex.countdown, o = this.engine.o;
    const remaining = cd && cd.ms != null && this.cur && this.cur.kind === 'race' ? Math.max(0, (cd.ms - ((now || cd.at) - cd.at)) / 1000) : null;
    // Salida de la carrera: con la cuenta atrás es exacta (duración redondeada a 15 min − lo que queda);
    // si no, la primera vuelta vista. Con ella se calculan el reloj y la ventana de box cerrado.
    if (remaining != null && now) {
      const rs0 = this.engine.raceStart();
      if (rs0 != null) {
        const D = Math.round(((now - rs0) / 1000 + remaining) / 900) * 900;
        if (D > 0) this.engine.raceStartFixed = now - (D - remaining) * 1000;
      }
    }
    const advices = this.cfg.myTeams.map(String).filter(id => this.engine.teams[id]).map(id => {
      const ad = Object.assign({ id }, this.engine.advice(id, a, now) || {});
      // ¿caben las paradas que faltan? cada una pide parada + stint mínimo después
      if (remaining != null && ad.stopsLeft > 0) {
        const need = Math.max(0, (ad.stintMin || 0) - (ad.stintSec || 0)) + ad.stopsLeft * (o.pitMin + (ad.stintMin || 0)) + (ad.longLeft || 0) * (o.longSec - o.pitMin);
        ad.remaining = remaining; ad.slack = remaining - need; ad.tight = ad.slack < 10 * 60;
      }
      return ad;
    });
    // pit equalizer para toda la tabla: distancia al líder + lo que le falta por parar × coste de la parada
    const cost = this.engine.stopCost(), eqAll = {};
    const adj = [];
    for (const [id, g] of Object.entries(gl)) {
      const tm = this.engine.teams[id]; if (!tm || g == null) continue;
      const left = Math.max(0, this.engine.o.stops - (tm.stops || tm.stopsApex || 0));
      const longLeft = Math.max(0, (this.engine.o.longStops || 0) - this.engine.longDone(tm));
      adj.push({ id, v: g + left * cost + longLeft * Math.max(0, this.engine.o.longSec - this.engine.o.pitMin), left, longLeft });
    }
    adj.sort((x, y) => x.v - y.v);
    adj.forEach((x, i) => { eqAll[x.id] = { pos: i + 1, gap: x.v - adj[0].v, left: x.left, longLeft: x.longLeft }; });
    return Object.assign(a, { advices, eqAll, remaining, lastTs: now, raceStart: this.engine.raceStart(), pitClosed: this.engine.pitClosedNow(now), started: true, sessions: this.sessions, cur: this.cur, practice: this.practiceKarts(), live, equalizer: eq, stopCost: this.engine.stopCost(), countdown: this.apex.countdown, cfg: this.engine.o, score: this.engine.score() });
  }
}

module.exports = { EnduranceController, sessionKind, cleanDriver };
