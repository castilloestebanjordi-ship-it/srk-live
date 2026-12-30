'use strict';
// Controlador del evento: une el parser de Apex, el modelo y las reglas del formato.
// Todo es "Jordi-céntrico": la vista se construye alrededor del piloto configurado.
const EventEmitter = require('events');
const { ApexState } = require('./apexParser');
const { EventModel } = require('./model');
const { classifySession, sessionLabel, goldCount, pointsFor, interleaveGrid, FORMATS } = require('./formats');
const { simulate, probTop, window5 } = require('./predictor');
const { simulateRace, chaseList } = require('./projection');
const { calibrate } = require('./calibrate');
const { driverKey, isGeneric, titleCase } = require('./names');
const { t } = require('./i18n');
const { parseTime: parseLapStr, parseGap } = require('./parse');

class EventController extends EventEmitter {
  constructor(ranking, cfg) {
    super();
    this.ranking = ranking;
    this.cfg = Object.assign({ myName: 'JORDI CASTILLO', format: 'osona_sprint', myKarts: {} }, cfg || {});
    this.fmt = FORMATS.find(f => f.id === this.cfg.format) || FORMATS[0];
    this.apex = new ApexState();
    this.model = new EventModel(ranking);
    this.meKey = this.model.keyOf(this.cfg.myName) || driverKey(this.cfg.myName);
    this.current = null;
    this.alerts = [];          // avisos para la pantalla (los últimos primero)
    this._seen = new Set();    // para no repetir el mismo aviso
    this._calib = null;
    this.apex.on('session', s => this._onSession(s));
    this.apex.on('grid', () => this._onGrid());
    this.apex.on('lap', l => { if (this.current) { this.model.addLap(this.current, l); this._snapshot(); } });
    this.apex.on('rank', () => this._snapshot());
    this.apex.on('light', (l, ts) => {
      const s = this.model.sessions[this.current];
      if (s && l === 'lf') { s.finished = true; this._alert('flag:' + this.current, 'flag', t('al_flag')); }
      if (s && l === 'lg') this._alert('green:' + this.current, 'green', t('al_green', { s: s.label || '' }));
      if (s && l === 'lr') this._alert('red:' + this.current + ':' + ts, 'red', t('al_red'));
    });
  }
  feed(msg, ts) { this.apex.handleMessage(msg, ts); }
  // Cambiar el piloto al que mira la app (por nombre o por su clave en el live timing)
  setMe(name) {
    this.cfg.myName = name;
    this.meKey = this.model.keyOf(name) || driverKey(name);
    this.model.dirty = true;
    return this.meKey;
  }
  _alert(id, kind, text, extra) {
    if (this._seen.has(id)) return null;
    this._seen.add(id);
    const a = Object.assign({ id, kind, text, ts: Date.now() }, extra || {});
    this.alerts.unshift(a);
    if (this.alerts.length > 40) this.alerts.length = 40;
    this.emit('alert', a);
    return a;
  }
  _onSession(s) {
    if (this.current && this.model.sessions[this.current]) {
      const prev = this.model.sessions[this.current];
      prev.finished = true;
      // una sesión que no llegó a dar ninguna vuelta (reconexión, cambio de título) no aporta nada
      if (!prev.laps.length && (!prev.results || prev.results.length === 0)) {
        delete this.model.sessions[this.current];
        this.model.order = this.model.order.filter(k => k !== this.current);
      }
    }
    const cls = classifySession(s.titles, s.mode);
    const ss = this.model.addSession({ key: s.key, titles: s.titles, title: [s.titles.title1, s.titles.title2].filter(Boolean).join(' · '), mode: s.mode, ts: s.ts, cls, label: sessionLabel(cls), results: [] });
    if (cls.cat === 'promo') { ss.excluded = true; ss.autoNote = 'Promoció'; }
    this.current = ss.key;
    this.emit('session', ss);
  }
  _onGrid() {
    if (!this.current) return;
    const list = this.apex.standings().map(v => ({ rid: v.rid, kart: v.kart, driver: this.apex.driverName(v) }));
    this.model.setEntries(this.current, list);
    this._snapshot();
  }
  _snapshot() {
    const s = this.model.sessions[this.current]; if (!s) return;
    s.results = this.apex.standings().map(v => {
      const name = this.apex.driverName(v);
      return {
        rid: v.rid, rank: v.rank, kart: v.kart, name, key: this.model.kkey(name, v.kart),
        best: v.bestT != null ? v.bestT : parseLapStr(v.best), laps: v.laps || 0,
        last: v.lastT != null ? v.lastT : parseLapStr(v.last),
        gapTxt: v.gap, gap: v.gapS != null ? v.gapS : parseGap(v.gap), int: v.intS,
        pits: v.pits || 0, sectors: [v.s1T, v.s2T, v.s3T].some(x => x != null) ? [v.s1T, v.s2T, v.s3T] : null,
      };
    }).sort((a, b) => (a.rank || 999) - (b.rank || 999));
    s.nLapsMax = Math.max(0, ...s.results.map(r => r.laps || 0));
    // parrilla de salida: el orden con el que arranca la sesión (antes de dar una vuelta)
    if (!s.gridOrder && s.results.length >= 4 && (s.nLapsMax || 0) === 0) s.gridOrder = s.results.map(r => r.key);
  }
  setSessionOverride(key, patch) {
    const s = this.model.sessions[key]; if (!s) return;
    Object.assign(s.cls, patch); s.label = sessionLabel(s.cls);
    if ('excluded' in patch) { s.excluded = patch.excluded; this.model.dirty = true; }
  }
  // Coste real de salir más atrás y ruido de carrera, aprendidos de las carreras ya corridas hoy.
  calib(sessions) {
    const fit = this.model.fit();
    const races = [];
    for (const s of sessions || []) {
      if (!['PF', 'F1', 'F2', 'R'].includes(s.cls.type) || !s.finished || !s.gridOrder || !s.results.length) continue;
      const rows = s.results.map(r => {
        const g = s.gridOrder.indexOf(r.key);
        const p = this.model.pace(r.key, r.kart);
        return { key: r.key, gap: r.gap, pace: p.mean, grid: g >= 0 ? g + 1 : null };
      });
      races.push({ laps: s.nLapsMax || (this.fmt.raceLaps || {}).PF || 12, rows });
    }
    this._calib = calibrate(races, this.cfg.calibPrior);
    this._calib.sc = fit.sc || 1;
    return this._calib;
  }
  _raceOpts(extra) {
    const c = this._calib || { gridCost: 1.5, raceSd: 0.6 };
    return Object.assign({ gridCost: c.gridCost, raceSd: c.raceSd }, extra || {});
  }
  // ---------- vista ----------
  view() {
    const fit = this.model.fit();
    const sessions = this.model.order.map(k => this.model.sessions[k]).filter(Boolean);
    this.calib(sessions);
    const meIn = s => s.results && s.results.find(r => r.key === this.meKey);
    const mySessions = sessions.filter(meIn);
    const myKartsSeen = mySessions.map(s => ({ session: s.label, kart: meIn(s).kart, key: s.key }));
    const known = Object.entries(this.cfg.myKarts || {}).filter(([, k]) => k).map(([st, k]) => ({ session: st, kart: +k }));
    const focus = this.focus(sessions, fit);
    const now = this.rkNow || this.ranking, rk = now ? now.position(this.meKey) : null;
    const out = {
      fit, sessions, current: this.current, focus, rk, myKartsSeen, myKartsKnown: known,
      meKey: this.meKey, apex: this.apex, calib: this._calib,
      sectors: this.sectorReport(sessions), advice: this.kartAdvice(fit),
      alerts: this.alerts,
    };
    this._checkAlerts(out);
    return out;
  }
  _entry(key, name, kart, grid) {
    const pace = this.model.pace(key, kart);
    return { key, name, kart, grid, pace };
  }
  // Sesión en la que centrarse: la que corre Jordi ahora o la siguiente que le toca
  focus(sessions, fit) {
    const me = this.meKey;
    const cur = this.model.sessions[this.current];
    const laps = this.fmt.raceLaps || {};
    const live = cur && !cur.finished && cur.results && cur.results.find(r => r.key === me);
    let target = null;
    if (live) {
      const type = cur.mode === 'r' || /PF|F1|F2|R/.test(cur.cls.type) ? 'R' : 'Q';
      const lapsLeft = Math.max(1, (laps[cur.cls.type] || 12) - (cur.nLapsMax || 0));
      const started = (cur.nLapsMax || 0) > 0;
      const ents = cur.results.map((r, i) => this._entry(r.key, r.name, r.kart, started || type === 'R' ? i + 1 : null));
      if (type === 'R' && started) {
        // con la carrera en marcha: usar la diferencia real con el líder si el live timing la da
        const gaps = cur.results.map(r => parseGap(r.gapTxt));
        if (gaps.filter(g => g != null).length >= cur.results.length - 1) ents.forEach((e, i) => { e.gapNow = i === 0 ? 0 : gaps[i]; });
      }
      target = { label: cur.label, live: true, type, laps: lapsLeft, entries: ents };
    } else {
      target = this.nextFor(sessions);
    }
    const gs0 = this.goldSilver(sessions), pts0 = this.points(sessions);
    if (!target || !target.entries.length) {
      const mine = sessions.filter(s => s.results && s.results.find(r => r.key === me));
      const ls = mine[mine.length - 1];
      const last = ls ? { label: ls.label, pos: ls.results.findIndex(r => r.key === me) + 1, of: ls.results.length, kart: ls.results.find(r => r.key === me).kart, best: ls.results.find(r => r.key === me).best } : null;
      return { target: null, gs: gs0, pts: pts0, last };
    }
    const res = target.type === 'R'
      ? simulateRace(target.entries, this._raceOpts({ laps: target.laps || 12 }))
      : simulate(target.entries, target.type, { laps: target.laps || 12 });
    const mine = res.find(r => r.key === me);
    const myPace = mine ? mine.pace.mean : 0;
    const list = res.map((r, i) => ({ ...r, ord: i + 1, delta: r.pace.mean - myPace }));
    const win = window5(list, me);
    const gs = gs0, pts = pts0;
    const chase = target.live && target.type === 'R' ? chaseList(list, me, target.laps || 1) : null;
    return { target, list, win, mine, chase, expPos: mine ? list.find(r => r.key === me).ord : null, gs, pts };
  }
  nextFor(sessions) {
    const me = this.meKey;
    const done = sessions.filter(s => s.results && s.results.find(r => r.key === me));
    const last = done[done.length - 1];
    const laps = this.fmt.raceLaps || {};
    if (!last) return null;
    const stage = last.cls.type;
    if (stage === 'Q') {
      // Prefinal: mismos pilotos y mismo kart, parrilla según entrenos
      const ents = last.results.map((r, i) => this._entry(r.key, r.name, r.kart, i + 1));
      return { label: t('st_pf') + (last.cls.group ? ' · ' + t('group_word') + ' ' + last.cls.group : ''), live: false, type: 'R', laps: laps.PF || 12, entries: ents, note: t('note_pf') };
    }
    if (stage === 'PF' && !this.twoGroups(sessions)) {
      // un solo grupo: Final 1 con los mismos pilotos, parrilla según la Prefinal y kart correlativo
      const used = [...new Set(last.results.map(r => +r.kart).filter(k => !isNaN(k)))].sort((a, b) => a - b);
      const nextK = k => { const i = used.indexOf(+k); return i < 0 ? null : used[(i + 1) % used.length]; };
      const myK = +((this.cfg.myKarts || {}).F1) || null;
      const ents = last.results.map((r, i) => this._entry(r.key, r.name, r.key === me && myK ? myK : nextK(r.kart), i + 1));
      return { label: t('st_f1'), live: false, type: 'R', laps: laps.F1 || 12, entries: ents, note: t('note_single') };
    }
    if (stage === 'PF') {
      const gs = this.goldSilver(sessions);
      if (!gs || !gs.final) return null;
      const tier = gs.final.tier;
      const pool = gs.final[tier];
      const myK = +((this.cfg.myKarts || {}).F1) || null;
      const ents = pool.map((r, i) => this._entry(r.key, r.name, r.key === me ? myK : null, i + 1));
      return { label: t('st_f1') + ' ' + (tier === 'gold' ? 'Gold' : 'Silver'), live: false, type: 'R', laps: laps.F1 || 12, entries: ents, note: t('note_draw', { mine: myK ? t('note_draw_mine') : '' }) };
    }
    if (stage === 'F1') {
      // kart correlativo (art. 12.2): el siguiente número de la lista de karts usados en las Finales 1
      const used = [...new Set(sessions.filter(s => s.cls.type === 'F1').flatMap(s => s.results.map(r => +r.kart)).filter(k => !isNaN(k)))].sort((a, b) => a - b);
      const nextK = k => { const i = used.indexOf(+k); return i < 0 ? null : used[(i + 1) % used.length]; };
      const myK = +((this.cfg.myKarts || {}).F2) || null;
      const ents = last.results.map((r, i) => this._entry(r.key, r.name, r.key === me && myK ? myK : nextK(r.kart), i + 1));
      return { label: t('st_f2') + (last.cls.tier ? (last.cls.tier === 'gold' ? ' Gold' : ' Silver') : ''), live: false, type: 'R', laps: laps.F2 || 12, entries: ents, note: t('note_f2', { mine: myK ? t('note_f2_mine') : '' }) };
    }
    return null;
  }
  // Dónde pierdes tiempo: tus mejores parciales frente a los mejores de la sesión.
  sectorReport(sessions) {
    const me = this.meKey;
    for (let i = sessions.length - 1; i >= 0; i--) {
      const s = sessions[i];
      if (!s.results || !s.results.length) continue;
      const mine = s.results.find(r => r.key === me);
      if (!mine) continue;
      const laps = s.laps.filter(l => l.sec && l.sec.length >= 2);
      if (!laps.length) continue;
      const n = laps[0].sec.length;
      const bestAll = new Array(n).fill(Infinity), bestMe = new Array(n).fill(Infinity);
      const who = new Array(n).fill(null);
      for (const l of laps) {
        if (l.sec.length !== n) continue;
        l.sec.forEach((x, k) => {
          if (x == null) return;
          if (x < bestAll[k]) { bestAll[k] = x; who[k] = this.model.names[l.key] || l.key; }
          if (l.key === me && x < bestMe[k]) bestMe[k] = x;
        });
      }
      if (bestMe.some(x => !isFinite(x))) continue;
      const rows = bestAll.map((b, k) => ({ sector: k + 1, me: bestMe[k], best: b, loss: bestMe[k] - b, who: who[k] }));
      return { session: s.label, rows, totalLoss: rows.reduce((a, r) => a + r.loss, 0) };
    }
    return null;
  }
  // Si puedes pedir kart (o te toca elegir), cuáles son los mejores con lo que se sabe hasta ahora.
  kartAdvice(fit) {
    const ks = (fit.karts || []).filter(k => k.nSes > 0);
    if (ks.length < 4) return null;
    // solo se recomienda lo que es probable de verdad: primero los más seguros, no los de número más bonito
    const pick = k => ({ kart: k.kart, eff: k.eff, sd: k.sd, label: k.label, solidez: k.solidez });
    const best = ks.filter(k => (k.pFast || 0) >= 0.75).sort((a, b) => (b.pAvion || 0) - (a.pAvion || 0) || a.eff - b.eff).slice(0, 3).map(pick);
    const worst = ks.filter(k => (k.pFast || 1) <= 0.25).sort((a, b) => (b.pPote || 0) - (a.pPote || 0) || b.eff - a.eff).slice(0, 3).map(pick);
    if (!best.length && !worst.length) return null;
    const unseen = (fit.karts || []).filter(k => !k.nSes).map(k => k.kart);
    return { best, worst, unseen };
  }
  // Avisos: lo que no te puedes perder mientras miras la pantalla.
  _checkAlerts(v) {
    const f = v.focus || {};
    // veredicto firme de tu kart
    for (const k of [...(v.myKartsSeen || []), ...(v.myKartsKnown || [])]) {
      const kk = v.fit.kartMap[String(k.kart)];
      if (kk && kk.label && kk.solidez > 0.45) {
        this._alert('kart:' + kk.kart + ':' + kk.label, kk.label === 'avion' ? 'good' : 'bad',
          kk.label === 'avion' ? t('al_kart_fast', { k: kk.kart, s: kk.eff.toFixed(2) }) : t('al_kart_slow', { k: kk.kart, s: kk.eff.toFixed(2) }));
      }
    }
    // Gold/Silver
    const gs = f.gs || {};
    if (gs.pGold != null && f.target) {
      const up = gs.pGold >= 0.5;
      this._alert('gold:' + (up ? 'in' : 'out') + ':' + (this.current || ''), up ? 'good' : 'bad',
        up ? t('al_gold_in', { p: Math.round(gs.pGold * 100) }) : t('al_gold_out', { p: Math.round(gs.pGold * 100) }));
    }
    if (gs.final && gs.final.tier) this._alert('tier:' + gs.final.tier, gs.final.tier === 'gold' ? 'good' : 'info', gs.final.tier === 'gold' ? t('al_tier_gold') : t('al_tier_silver'));
    // a quién cazas / quién te caza
    if (f.chase) {
      for (const c of f.chase.catching.slice(0, 2)) if (c.laps <= (f.target.laps || 1)) this._alert('chase:' + this.current + ':' + c.key, 'good', t('al_chase', { name: titleCase(c.name || ''), n: c.laps.toFixed(1) }));
      for (const c of f.chase.threat.slice(0, 2)) if (c.laps <= (f.target.laps || 1)) this._alert('threat:' + this.current + ':' + c.key, 'bad', t('al_threat', { name: titleCase(c.name || ''), n: c.laps.toFixed(1) }));
    }
    // tu mejor vuelta del evento
    const cur = this.model.sessions[this.current];
    if (cur && cur.results) {
      const mine = cur.results.find(r => r.key === this.meKey);
      if (mine && mine.best) {
        if (!this._pb || mine.best < this._pb - 0.0005) {
          const prev = this._pb; this._pb = mine.best;
          if (prev) this._alert('pb:' + mine.best.toFixed(3), 'good', t('al_pb', { t: mine.best.toFixed(3), d: (prev - mine.best).toFixed(3) }));
        }
      }
    }
  }
  twoGroups(sessions) { return sessions.some(s => s.cls.group || s.cls.tier || /2 GRUPS|2 GRUPOS|GOLD|SILVER/i.test(s.title || '')); }
  // Probabilidad de Gold antes de la Prefinal y reparto real después
  goldSilver(sessions) {
    const me = this.meKey;
    if (sessions.length && !this.twoGroups(sessions)) return { single: true };
    const pfs = sessions.filter(s => s.cls.type === 'PF');
    const qs = sessions.filter(s => s.cls.type === 'Q');
    const myQ = qs.find(s => s.results.find(r => r.key === me));
    const myPF = pfs.find(s => s.results.find(r => r.key === me));
    const finished = s => s && s.results.length && (s.finished || (s.nLapsMax || 0) >= ((this.fmt.raceLaps || {}).PF || 12));
    const out = {};
    // reparto real cuando hay prefinales terminadas
    if (pfs.length) {
      const groups = pfs.map(s => s.results);
      const gold = [], silver = [];
      for (const g of groups) { const c = goldCount(g.length); gold.push(...g.slice(0, c)); silver.push(...g.slice(c)); }
      const tier = gold.find(r => r.key === me) ? 'gold' : silver.find(r => r.key === me) ? 'silver' : null;
      if (tier && myPF && finished(myPF)) {
        out.final = { tier, gold: interleaveGrid(groups.map(g => g.slice(0, goldCount(g.length)))), silver: interleaveGrid(groups.map(g => g.slice(goldCount(g.length)))) };
      }
    }
    // probabilidad (antes o durante la Prefinal)
    const base = myPF || myQ;
    if (base && !(out.final)) {
      const res = base.results;
      const ents = res.map((r, i) => this._entry(r.key, r.name, r.kart, i + 1));
      const type = 'R';
      const lapsDone = myPF ? (myPF.nLapsMax || 0) : 0;
      const sim = simulateRace(ents, this._raceOpts({ laps: Math.max(1, ((this.fmt.raceLaps || {}).PF || 12) - lapsDone) }));
      const c = goldCount(res.length);
      out.pGold = probTop(sim, me, c);
      out.cut = c; out.groupSize = res.length;
    }
    return out;
  }
  points(sessions) {
    const me = this.meKey; const rows = []; let total = 0;
    const gs = this.goldSilver(sessions);
    for (const s of sessions) {
      if (!['PF', 'F1', 'F2'].includes(s.cls.type)) continue;
      const r = s.results.find(x => x.key === me); if (!r) continue;
      let pos = s.results.indexOf(r) + 1;
      // Silver: se clasifica detrás de la Gold
      if (s.cls.tier === 'silver' && gs.final) pos += gs.final.gold.length;
      if (s.cls.type === 'PF') pos = this._pfOverall(sessions, me) || pos;
      const p = pointsFor(pos, this.fmt);
      if (s.finished) total += p;
      rows.push({ label: s.label, pos, pts: p, provisional: !s.finished });
    }
    return { rows, total };
  }
  _pfOverall(sessions, me) { // posición combinada de la Prefinal con dos grupos: intercalada por posición y tiempo
    const pfs = sessions.filter(s => s.cls.type === 'PF');
    if (pfs.length < 2) return null;
    const all = interleaveGrid(pfs.map(s => s.results));
    const i = all.findIndex(r => r.key === me);
    return i >= 0 ? i + 1 : null;
  }
}
module.exports = { EventController };
