'use strict';
// Pruebas del modo resistencia 2.3: cortes, reglamentos, previsión, mojado, pilotos, rivales, avisos y box por QR.
const path = require('path'), http = require('http');
const { EnduranceEngine } = require('../src/core/endurance');
const { EnduranceController, onTrackSec } = require('../src/core/enduranceLive');
const { simulateEndurance, feedEngine } = require('../src/core/endsim');
const { buildEndurance } = require('../src/core/endmsgs');
const { parseRegulation, toConfig } = require('../src/core/regulation');
const V = require('../src/core/endView'), EF = require('../src/core/endForm'), I = require('../src/core/i18n');
const { BoxServer, addresses } = require('../src/core/boxServer');
const { WebSocket } = require('../src/core/apexClient');

const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const corr = (a, b) => { const ma = mean(a), mb = mean(b); let s = 0, sa = 0, sb = 0; a.forEach((v, i) => { s += (v - ma) * (b[i] - mb); sa += (v - ma) ** 2; sb += (b[i] - mb) ** 2; }); return s / Math.sqrt(sa * sb); };
const wait = ms => new Promise(r => setTimeout(r, ms));

// una carrera por mensajes de Apex hasta el minuto min
function race(o, min, ctl, notes) {
  const d = buildEndurance(Object.assign({ practice: false }, o)), C = new EnduranceController(Object.assign({ engine: { nKarts: d.cfg.nKarts, cols: d.cfg.cols, rows: d.cfg.rows, stops: d.cfg.stops, pitMin: 90, assign: d.cfg.assign, noRepeat: d.cfg.noRepeat, track: false } }, ctl)), upto = d.t0 + min * 60e3;
  C.recovering(true); for (const [ts, m] of d.msgs) { if (ts > upto) break; C.feed(m, ts); } C.recovering(false);
  const id = {}, n = {}; d.teams.forEach(x => { id[x.simId] = x.id; });
  const pits = d.sim.ev.filter(e => e.type === 'pitIn' && e.ts <= upto).map(e => ({ team: id[e.team], stopNo: n[e.team] = (n[e.team] || 0) + 1, col: e.col, out: e.out }));
  if (notes) pits.forEach(p => C.apply({ type: 'column', v: { team: p.team, stopNo: p.stopNo, col: p.col } }));
  const kart = {}; for (const e of d.sim.ev) { if (e.ts > upto) break; if (e.type === 'lap') kart[id[e.team]] = e.kart; }
  return { d, C, upto, pits, real: n, kart, v: C.view(upto), id };
}

module.exports = async function (ok, group) {
  group('Resistencia 2.3: cortes de conexión');
  {
    const cut = [[80, 86]];
    const a = race({ seed: 2, cols: 1 }, 170), b = race({ seed: 2, cols: 1, cuts: cut }, 170), c = race({ seed: 6, cols: 1, cuts: [[60, 75], [130, 136]] }, 170);
    const cnt = r => r.v.teams.reduce((s, t) => s + t.stops, 0), rl = r => Object.values(r.real).reduce((x, y) => x + y, 0);
    ok(cnt(a) === rl(a), 'sin cortes cuenta todas las paradas', cnt(a) + '/' + rl(a));
    ok(cnt(b) === rl(b) && cnt(c) === rl(c), 'con cortes de 6 y 15 min recupera las paradas que no vio', cnt(b) + '/' + rl(b) + ' ' + cnt(c) + '/' + rl(c));
    ok(b.C.engine.events.filter(e => e.type === 'swap').length === rl(b) && b.C.engine.events.some(e => e.missed), 'y añade el cambio de kart de cada una');
    const Q = r => { const mq = mean(r.d.sim.q), t = r.v.teams.filter(x => !x.inPit); return corr(t.map(x => x.eff), t.map(x => r.d.sim.q[r.kart[x.id]] - mq)); };
    ok(Q(b) > Q(a) - 0.12 && Q(b) > 0.75, 'la lectura de karts aguanta el corte', Q(a).toFixed(2) + ' → ' + Q(b).toFixed(2));
    const E = new EnduranceEngine({ stops: 5 }), tm = E.team('1'); tm.stops = 1; tm.stopsApex = 2;
    ok(E.stopsOf(tm) === 2 && (tm.pass = 1, E.stopsOf(tm) === 1), 'manda la cuenta más alta, sin los pasos por el pit lane');
    ok(onTrackSec('12:34') === 754 && onTrackSec('1:02:03') === 3723 && onTrackSec("7'") === 420 && onTrackSec('') === null, 'columna «En pista»');
    { const U = new EnduranceEngine({ stops: 5, pitMin: 90 }), T0 = 1.8e12; U.start(T0, [{ id: '1' }, { id: '2' }]); for (let k = 1; k < 9; k++) { U.lap('1', 60, T0 + k * 60e3); U.lap('2', 60, T0 + k * 60e3 + 5000); }
      const before = U.equalizedGap('1', '2', 0, 5).equalized; U.o.track = false; U.pitIn('2', T0 + 500e3); const inPit = U.equalizedGap('1', '2', 0, 5).equalized; ok(Math.abs(before - inPit) < 1e-6, 'igualar paradas: entrar en box no adelanta a nadie hasta que se nota en el gap', before + ' ' + inPit); }
    // conectarse con la carrera empezada
    const d = buildEndurance({ seed: 3, cols: 1, practice: false, cuts: [[-1, 120]] }), L = new EnduranceController({ engine: { nKarts: 21, cols: 1, rows: 6, stops: 5, pitMin: 90, track: false } });
    for (const [ts, m] of d.msgs) if (ts >= d.t0 + 119 * 60e3 && ts < d.t0 + 200 * 60e3) L.feed(m, ts);
    const v = L.view(d.t0 + 200 * 60e3), n = {}; d.sim.ev.forEach(e => { if (e.type === 'pitIn' && e.ts < d.t0 + 200 * 60e3) n[e.team] = (n[e.team] || 0) + 1; });
    ok(d.teams.every(t => v.teams.find(x => x.id === t.id).stops === (n[t.simId] || 0)), 'al conectarse a media carrera cuenta las paradas ya hechas');
  }

  group('Resistencia 2.3: formas de repartir el kart');
  {
    const q = (cfg, notes) => { const X = [], Y = []; for (let s = 1; s <= 5; s++) { const r = race(Object.assign({ seed: s * 3 }, cfg), 170, null, notes), mq = mean(r.d.sim.q); r.v.teams.forEach(t => { if (!t.inPit) { X.push(t.eff); Y.push(r.d.sim.q[r.kart[t.id]] - mq); } }); } return corr(X, Y); };
    ok(q({ cols: 3, assign: 'turn' }) > 0.8, 'columnas por turno: se sabe el kart sin apuntar nada');
    ok(q({ cols: 3 }, true) > 0.8, 'sorteo con las columnas apuntadas');
    ok(q({ cols: 3, assign: 'pool' }) > 0.45, 'bombo único: lee los karts en pista');
    const r = race({ seed: 4, cols: 3, noRepeat: true }, 170, null, true); ok(r.v.box.length === 3 && r.v.boxKnown > 0.99, 'sin repetir kart, con columnas apuntadas');
    const C = r.C, p = r.pits[r.pits.length - 1];
    C.apply({ type: 'column', v: { team: p.team, stopNo: p.stopNo, col: (p.col + 1) % 3 } }); const u = C.apply({ type: 'column', v: { team: p.team, stopNo: p.stopNo, col: p.col } });
    ok(u.prev.col === (p.col + 1) % 3 && C.engine.manual.column.filter(m => m.team === p.team && m.stopNo === p.stopNo).length === 1, 'apuntar otra vez corrige el dato (y se puede deshacer)');
    ok(C.apply({ type: 'column', v: { team: p.team, stopNo: 99, col: 0 } }) === null && C.apply({ type: 'column', v: { team: p.team, stopNo: 1, col: 7 } }) === null && C.apply({ type: 'column', v: { team: 'xx', stopNo: 1, col: 0 } }) === null && C.apply({ type: 'rm -rf', v: {} }) === null, 'los datos imposibles se rechazan');
  }

  group('Resistencia 2.3: previsión de parada');
  {
    // ganancia real por parada (segundos) contra parar en un momento cualquiera y contra el semáforo de la 2.2.0
    const res = { old: [], now: [] };
    for (let seed = 1; seed <= 4; seed++) {
      const sim = simulateEndurance({ seed: seed * 31, hours: 4, cols: 1, karts: 20 }), mq = mean(sim.q), e = new EnduranceEngine({ cols: 1, rows: 5, nKarts: 20, stops: 5, track: false, particles: 100 }), W = [], st = {};
      for (const v of sim.ev) { if (v.type === 'pitOut') st[v.team] = v.ts; if (v.type === 'pitIn' && +v.team <= 5 && st[v.team] && v.ts - st[v.team] > 27 * 60e3) W.push({ team: v.team, a: st[v.team] + 15 * 60e3, b: v.ts - 1000, c: [], d: {} }); }
      const q = [15, 16, 17, 18, 19], kart = {}; for (let i = 0; i < 15; i++) kart[i + 1] = i; let next = sim.t0 + 30 * 60e3;
      for (const v of sim.ev) {
        while (v.ts > next) {
          const now = next; next += 120e3; const act = W.filter(w => now >= w.a && now <= w.b); if (!act.length) continue; const a = e.analyze(now), fr = sim.q[q[0]] - mq;
          for (const w of act) { const H = (w.b - w.a) / 1000 + 1800, t = (now - w.a) / 1000, c = ((sim.q[kart[w.team]] - mq) * t + fr * (H - t)) / 45, last = now + 120e3 > w.b, me = a.teams.find(x => x.id === w.team), nx = e.nextKart(a, w.team); w.c.push(c); if (w.d.old == null && (last || (nx.eff - me.eff < -0.15 && nx.pAvion > nx.pPote))) w.d.old = c; if (w.d.now == null && (last || e.forecast(w.team, a, now, (sim.end - now) / 1000, { hi: (w.b - now) / 1000 }).gainWait <= 0.3)) w.d.now = c; }
        }
        if (v.type === 'start') e.start(v.ts, v.teams); else if (v.type === 'lap') e.lap(v.team, v.t, v.ts, v.driver); else if (v.type === 'pitOut') e.pitOut(v.team, v.ts); else if (v.type === 'pitIn') { e.pitIn(v.team, v.ts); q.splice(q.indexOf(v.out), 1); q.push(kart[v.team]); kart[v.team] = v.out; }
      }
      for (const w of W) if (w.c.length > 3) for (const k of ['old', 'now']) res[k].push(w.d[k] - mean(w.c));
    }
    ok(mean(res.now) < -5 && mean(res.now) < mean(res.old) + 0.5, 'la previsión gana segundos de verdad, y al menos tantos como el semáforo anterior', mean(res.now).toFixed(1) + ' s frente a ' + mean(res.old).toFixed(1) + ' s por parada');
    const r = race({ seed: 7, cols: 1 }, 100, { myTeams: ['7'] }), ad = r.v.advices[0];
    ok(ad && ad.forecast && ad.forecast.pts.length > 3 && ['stop', 'wait', 'neutral', 'too_early', 'must_stop'].includes(ad.verdict), 'consejo con su previsión', ad && ad.verdict);
    // ventanas del reglamento
    const E = new EnduranceEngine({ stintMin: 900, stintMax: 2700, stops: 5, pitMin: 90 }); E.start(1.8e12, [{ id: '1' }, { id: '2' }]); const tm = E.teams['1'];
    let w = E.stopWindow({ stintSec: 600 }, tm, 1.8e12, 4 * 3600 - 600); ok(w.lo === 300 && w.hi > 1900, 'no deja parar antes del stint mínimo');
    tm.stops = 4; w = E.stopWindow({ stintSec: 600 }, tm, 1.8e12, 4000); ok(w.lo === 4000 - 90 - 2700, 'ni tan pronto que el último stint se pase del máximo', JSON.stringify(w));
    tm.stops = 2; w = E.stopWindow({ stintSec: 1000 }, tm, 1.8e12, 3600); ok(w.hi === 3600 - 3 * 90 - 3 * 900 && w.by === 'stops', 'ni tan tarde que no quepan las paradas que faltan', JSON.stringify(w));
    E.set({ pitClosed: [[0, 10], [225, 240]] }); E.raceStartFixed = 1.8e12; ok(E.pitClosedNow(1.8e12 + 5 * 60e3) && !E.pitClosedNow(1.8e12 + 60 * 60e3) && E.pitClosedNow(1.8e12 + 230 * 60e3), 'varias ventanas de box cerrado');
  }

  group('Resistencia 2.3: mojado, pilotos y rivales');
  {
    const C = [], D = []; let wetOk = true;
    for (let s = 1; s <= 6; s++) { const sim = simulateEndurance({ seed: s * 9, cols: 1, karts: 20, rain: [1.5, 4] }), E = new EnduranceEngine({ nKarts: 20, cols: 1, rows: 5, track: false }), up = sim.t0 + 3 * 3600e3; feedEngine(E, sim, up); const a = E.analyze(up), k = {}; for (const e of sim.ev) { if (e.ts > up) break; if (e.type === 'lap') k[e.team] = e.kart; } if (!a.wet) wetOk = false; const mq = mean(sim.qw); a.teams.forEach(t => { if (!t.inPit) { C.push(t.eff); D.push(sim.qw[k[t.id]] - mq); } }); }
    ok(wetOk, 'detecta la pista mojada'); ok(corr(C, D) > 0.65, 'y lee los karts en mojado', corr(C, D).toFixed(2));
    const r = race({ seed: 5, cols: 1 }, 200, { myTeams: ['7'], rivals: ['12', '3'] });
    r.C.apply({ type: 'wet', v: { mode: 'wet', ts: r.upto - 60e3 } }); ok(r.C.view(r.upto).wet === true, 'se puede marcar mojado a mano'); r.C.apply({ type: 'wet', v: { mode: 'auto', ts: r.upto } });
    const dr = r.v.drivers, X = [], Y = []; const nm = {}; for (const [, m] of r.d.msgs) for (const l of m.split('\n')) { const q = l.match(/^r1(\d\d)c4\|drteam\|(.+) \[/); if (q) nm[q[2]] = 1; }
    r.d.sim.teams.forEach((tm, i) => { const mine = dr.filter(d => d.team === r.d.teams[i].id); const lv = tm.drv.map(d => d.lvl).sort((a, b) => a - b), ef = mine.map(d => d.eff).filter(x => x != null).sort((a, b) => a - b); if (ef.length === 3) { ef.forEach((e, k) => { X.push(e); Y.push(lv[k]); }); } });
    ok(X.length > 20 && corr(X, Y) > 0.8, 'nivel de cada piloto sin contar el kart', corr(X, Y).toFixed(2));
    ok(dr.every(d => d.sec > 0 && d.stints > 0) && dr.some(d => d.reg > 0), 'tiempo al volante, stints y regularidad');
    const rv = r.v.rivals; ok(rv.length === 2 && rv.every(x => isFinite(x.gap) && isFinite(x.end) && x.endSd > 0), 'rivales: distancia igualada, ritmo y final previsto');
    const ad = r.v.advices[0]; ok(ad.inPit || ad.verdict === 'in_pit' || (ad.rejoin && ad.rejoin.pos >= ad.rejoin.posNow), 'dónde sales si paras'); ok(ad.proj && ad.proj.pos >= 1 && ad.proj.pos <= 15, 'puesto previsto al final');
    const me = r.v.teams.find(t => t.id === '7'); ok(me.target > 45 && me.target < 60, 'ritmo objetivo', me.target);
    const a24 = simulateEndurance({ seed: 5, hours: 24, stops: 30, teams: 20, karts: 26, cols: 3 }), E = new EnduranceEngine({ nKarts: 26, cols: 3, rows: 2, stops: 30, track: false }); let t = 0; for (const e of a24.ev) { if (e.type === 'start') E.start(e.ts, e.teams); else if (e.type === 'lap') E.lap(e.team, e.t, e.ts, e.driver); else if (e.type === 'pitIn') E.pitIn(e.team, e.ts); else E.pitOut(e.team, e.ts); if (e.ts - t > 3600e3) { t = e.ts; E.fit(); } }
    const t0 = Date.now(); E.fitCache = null; E._searchedAt = null; E.analyze(a24.end); ok(Object.keys(E.frozen).length > 200 && Date.now() - t0 < 2500, 'una de 24 horas se calcula sin atascos', (Date.now() - t0) + ' ms');
  }

  group('Resistencia 2.3: carrera real de 26 equipos (Vendrell 4H, sin nombres de piloto)');
  {
    const D = JSON.parse(require('zlib').gunzipSync(require('fs').readFileSync(path.join(__dirname, 'fixtures', 'endurance-real.json.gz')))), T0 = 1.7e12;
    const E = new EnduranceEngine({ cols: 3, rows: 2, stops: 5, pitMin: 110 }); E.start(T0, D.teams.map(id => ({ id: String(id), name: 'E' + id })));
    const med = a => { a = a.slice().sort((x, y) => x - y); return a[a.length >> 1]; };
    const snaps = []; let next = 45 * 600, lab = 0, side = 0, n = 0, wet = false;
    for (const [ds, id, k, ms] of D.ev) {
      const ts = T0 + ds * 100, x = String(id);
      if (ds >= next) {
        next += 2400; const a = E.analyze(ts); wet = wet || a.wet; n += a.teams.length;
        for (const c of ['avion', 'pote']) { const q = a.teams.filter(t => t.cat === c).length; lab += q; side = Math.max(side, q); }
        snaps.push({ ts, L: a.lapRef, t: a.teams.filter(t => !t.inPit && t.stintLaps >= 3).map(t => ({ st: E.teams[t.id].stint, v: t.driverEff + t.eff })) });
      }
      if (k === 0) E.lap(x, ms / 1000, ts); else if (k === 1) E.pitIn(x, ts); else E.pitOut(x, ts);
    }
    // ¿acierta a qué ritmo irá cada equipo las 8 vueltas siguientes, respecto a los demás?
    let e = 0, z = 0, m = 0;
    for (const s of snaps) {
      const r = []; for (const q of s.t) { const l = E.stints[q.st].laps.filter(y => y.ts > s.ts).slice(0, 8); if (l.length >= 5) r.push([q.v, med(l.map(y => y.t)) / s.L * 60]); }
      if (r.length < 5) continue; const a = mean(r.map(y => y[0])), b = mean(r.map(y => y[1])); for (const [p, y] of r) { e += (p - a - y + b) ** 2; z += (y - b) ** 2; m++; }
    }
    ok(m > 150 && Math.sqrt(e / m) < 0.65 * Math.sqrt(z / m), 'acierta el ritmo de los equipos', Math.sqrt(e / m).toFixed(2) + ' de ' + Math.sqrt(z / m).toFixed(2) + ' (' + m + ')');
    ok(lab / n < 0.08 && side <= 5, 'sin saber quién conduce, no llena la pantalla de aviones y potes', lab + '/' + n);
    ok(!wet, 'una pista que mejora no es lluvia');
    ok(E.analyze(T0 + 9e6).named === false, 'avisa de que no hay nombres');
  }
  {
    let okk = 0, tot = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const sim = simulateEndurance({ seed: seed * 17, cols: 1, karts: 20, teamSd: 1, driverSd: 0.8, noise: 0.6 }), upto = sim.t0 + 2.75 * 3600e3; for (const v of sim.ev) if (v.type === 'lap') v.driver = null;
      const E = new EnduranceEngine({ cols: 1, rows: 5, nKarts: 20, stops: 5 }); feedEngine(E, sim, upto); const kart = {}; for (const v of sim.ev) { if (v.ts > upto) break; if (v.type === 'lap') kart[v.team] = v.kart; }
      const mq = mean(sim.q); for (const t of E.analyze(upto).teams) if (!t.inPit && t.cat !== 'neutro') { tot++; if ((t.cat === 'avion') === (sim.q[kart[t.id]] < mq)) okk++; }
    }
    ok(tot <= 18 && okk >= tot * 0.8, 'equipos de aficionados sin nombres: pocos karts marcados y con razón', okk + '/' + tot);
  }
  {
    // una vuelta más lenta para todos (bandera o corte) no es lluvia
    const E = new EnduranceEngine({ cols: 1, rows: 4 }), T0 = 1.7e12, ids = [...Array(12)].map((_, i) => String(i + 1)); E.start(T0, ids.map(id => ({ id })));
    for (let k = 1; k <= 60; k++) for (const id of ids) E.lap(id, (k === 60 ? 66 : 60) + (+id) * 0.03, T0 + k * 60e3 + id * 100);
    ok(!E.fit().wetNow, 'unas vueltas lentas sueltas no son lluvia');
    // distancias: celda vacía → la hora de paso por meta
    const G = new EnduranceController({ myTeams: [] }); G.apex.colByType = { gap: 'g', int: 'i' };
    const mk = (rank, kart, gap, iv) => ({ data: { rank, kart }, cells: { g: { val: gap }, i: { val: iv } } });
    G.apex.rows = { a: mk(1, 1, 'Vuelta 20', ''), b: mk(2, 2, '', ''), c: mk(3, 3, '31.000', ''), d: mk(4, 4, '1 Vuelta', ''), e: mk(5, 5, '9.000', '9.000') };
    G.engine.start(T0, ['1', '2', '3', '4', '5'].map(id => ({ id }))); const at = { 1: 0, 2: 12, 3: 31, 4: 44, 5: 53 };
    for (let k = 1; k <= 20; k++) for (const id in at) G.engine.lap(id, 100, T0 + k * 100e3 + at[id] * 1000);
    const g = G.gapsToLeader(100);
    ok(Math.abs(g['2'] - 12) < 1 && Math.abs(g['3'] - 31) < 1 && Math.abs(g['4'] - 144) < 1 && Math.abs(g['5'] - 153) < 1, 'distancias: lo que la tabla no dice sale del paso por meta', JSON.stringify(g));
  }

  group('Resistencia 2.3: avisos y pantallas');
  {
    const d = buildEndurance({ seed: 8, cols: 1, practice: false }), C = new EnduranceController({ myTeams: ['7'], rivals: ['12'], engine: { nKarts: 21, cols: 1, rows: 6, stops: 5, pitMin: 90, track: false, pitClosed: [[100, 110]] } }), seen = {}; C.on('alert', a => { seen[a.type] = (seen[a.type] || 0) + 1; });
    let next = d.t0; for (const [ts, m] of d.msgs) { C.feed(m, ts); if (ts >= next) { C._aAt = 0; C.view(ts); next = ts + 5000; } }
    ok(seen.can_stop >= 4 && seen.leave_soon >= 4 && seen.leave >= 1 && seen.rival_in === 5 && seen.pit_closing === 1 && seen.pit_open === 1, 'avisos: ya puedes parar, ya puedes salir, el rival para y box cerrado', JSON.stringify(seen));
    ok(seen.can_stop <= 6 && (seen.stop_now || 0) <= 15, 'sin repetirse', JSON.stringify(seen));
    ok(!C.alerts.some(a => !I.S['end_al_' + (a.type === 'front' ? 'front' : a.type)]), 'todos los avisos tienen texto');
    const v = C.view(d.t0 + 3 * 3600e3), S = V.snapshot(v, { now: d.t0 + 3 * 3600e3, myTeams: ['7'], rivals: ['12'], eqOn: true }), J = JSON.stringify(S);
    ok(J.length < 40000 && JSON.parse(J).teams.length === 15, 'la foto para los móviles pesa poco', (J.length / 1024).toFixed(0) + ' KB');
    for (const code of ['es', 'ca', 'en']) { I.setLang(code); const h = [V.hero(S), V.boxGrid(S), V.stopLog(S, true), V.forecast(S.mine[0], S), V.rejoin(S.mine[0]), V.rivals(S), V.standings(S, { edit: true }), V.drivers(S), V.counts(S), V.raceClock(S)].join(''); ok(!/undefined|NaN|\{[a-z]\}|end_[a-z]/.test(h.replace(/data-[a-z]+="[^"]*"/g, '')), 'pantallas completas en ' + code, (h.match(/.{30}(undefined|NaN|\{[a-z]\}|end_[a-z]).{20}/) || [''])[0]); }
    I.setLang('es');
    const X = JSON.parse(J); X.teams[0].name = '<img src=x onerror=alert(1)>'; X.log[0].name = X.teams[0].name; X.mine[0].name = X.teams[0].name; ok(!/<img/.test(V.standings(X, {}) + V.stopLog(X, true) + V.hero(X)), 'un nombre raro del live timing no puede colar código');
    const mk = x => Object.assign({ verdict: 'neutral', stintSec: 100, stintMin: 900, stintMax: 2700, minLeft: 800, maxLeft: 2600, win: { lo: 0, hi: 1000 } }, x);
    ok(['in_pit', 'must_stop', 'pit_closed', 'too_early', 'wait', 'stop', 'done', 'neutral'].every(k => { const q = V.verdict(mk({ verdict: k, pitSec: 30, pitMin: 90, bestLeft: 300, gainSec: 5 })); return q.txt && q.tone && !/end_/.test(q.txt + q.sub); }), 'un titular para cada situación');
    const e = EF.engineOpts({ stintMinMin: 20, stintMaxMin: 50, raceMin: 360, assign: 'turn' }); ok(e.stintMin === 1200 && e.stintMax === 3000 && e.raceSec === 21600 && e.assign === 'turn' && e.cols === 3, 'del formulario al motor');
  }

  group('Resistencia 2.3: reglamento');
  {
    const c = t => toConfig(parseRegulation(t));
    const a = c('RESISTENCIA 4 HORAS\nLa carrera tendrá una duración de 4 horas.\nSe dispondrá de 30 karts, incluidos los de reserva.\nCada equipo deberá realizar un mínimo de 6 paradas obligatorias con cambio de kart.\nEl tiempo mínimo de parada será de 1 minuto y 30 segundos.\nEl stint máximo será de 45 minutos y el mínimo de 15 minutos.\nUna será parada larga de 5 minutos por el cambio de sentido.\nEl box permanecerá cerrado los primeros 10 minutos y los últimos 15 minutos.\nLos karts se asignan por sorteo: 3 bolas, una por columna.\nNo se podrá repetir el mismo kart.');
    ok(a.raceMin === 240 && a.nKarts === 30 && a.stops === 6 && a.pitMin === 90 && a.stintMaxMin === 45 && a.stintMinMin === 15 && a.longSec === 300 && a.cols === 3 && a.noRepeat && JSON.stringify(a.pitClosed) === '[[0,10],[225,240]]', 'castellano', JSON.stringify(a));
    const b = c('Cursa de resistència de 6 hores. Màxim de 16 equips i 4 karts de recanvi. Hauran de fer 8 parades obligatòries. Temps mínim de box: 2:30. Relleus entre 20 i 50 minuts. Els karts surten en una sola fila.');
    ok(b.raceMin === 360 && b.nKarts === 20 && b.stops === 8 && b.pitMin === 150 && b.stintMinMin === 20 && b.stintMaxMin === 50 && b.cols === 1, 'català', JSON.stringify(b));
    const e = c('Endurance race, duration 12 hours. Mandatory pit stops: 15. Minimum pit time 3 minutes. Maximum driver stint 60 minutes.'); ok(e.raceMin === 720 && e.stops === 15 && e.pitMin === 180 && e.stintMaxMin === 60, 'english', JSON.stringify(e));
    ok(Object.keys(parseRegulation('Hola, ¿a qué hora quedamos el sábado?')).length === 0, 'no se inventa datos');
  }

  group('Box por QR');
  {
    const got = [], S = path.join(__dirname, '..', 'src'), b = new BoxServer({ WebSocket, coreDir: path.join(S, 'core'), boxDir: path.join(S, 'box'), uiDir: path.join(S, 'ui'), fontDir: path.join(S, '..', 'assets', 'fonts'), icon: path.join(S, '..', 'assets', 'icon.png'), lang: () => 'es', t: I.t, port: 0 + 47170 + Math.floor(Math.random() * 500), onAction: m => { got.push(m); return m.v.team === '7' ? { type: m.type, v: m.v, prev: { col: null } } : null; } });
    await b.start(); b.push({ started: true, teams: [] });
    const get = p => new Promise(r => http.get({ host: '127.0.0.1', port: b.port, path: p }, x => { let s = ''; x.on('data', c => { s += c; }); x.on('end', () => r({ code: x.statusCode, s, h: x.headers })); }));
    const pg = await get('/b/' + b.keys.edit + '/'), js = await get('/b/' + b.keys.edit + '/box.js'), css = await get('/v/' + b.keys.view + '/box.css');
    ok(pg.code === 200 && /box\.js/.test(pg.s) && /default-src 'none'/.test(pg.h['content-security-policy']) && js.code === 200 && css.code === 200, 'sirve la página, con su política de seguridad');
    let good = true; try { new Function(js.s); } catch (e) { good = false; } ok(good, 'el código del móvil es válido');
    ok((await get('/')).code === 404 && (await get('/b/' + b.keys.view + '/')).code === 404 && (await get('/b/' + b.keys.edit + '/..%2f..%2fpackage.json')).code === 404, 'sin la clave no contesta, y no da otros ficheros');
    const open = (role, key) => new Promise(r => { const w = new WebSocket(`ws://127.0.0.1:${b.port}/${role}/${key}/ws`), M = []; w.on('message', d => M.push(JSON.parse(d))); w.on('open', () => r({ w, M })); w.on('error', () => r(null)); });
    const e = await open('b', b.keys.edit), v = await open('v', b.keys.view), bad = await open('b', 'malaclave1234'); await wait(60);
    ok(e && v && !bad && b.count() === 2 && e.M[0].role === 'edit' && v.M[0].role === 'view' && e.M.some(m => m.t === 's'), 'dos móviles conectados, cada uno con su permiso');
    e.w.send(JSON.stringify({ t: 'column', id: 'a1', v: { team: '7', stopNo: 2, col: 1 } })); e.w.send(JSON.stringify({ t: 'column', id: 'a2', v: { team: '99', stopNo: 2, col: 1 } })); e.w.send('{mal'); e.w.send(JSON.stringify({ t: 'column', id: 'a3', v: { team: '7', stopNo: 'x', col: 1 } })); v.w.send(JSON.stringify({ t: 'column', id: 'v1', v: { team: '7', stopNo: 2, col: 2 } })); await wait(120);
    const ack = id => e.M.find(m => m.t === 'ack' && m.id === id);
    ok(ack('a1').ok && !ack('a2').ok && !ack('a3').ok && got.length === 2, 'lo apuntado llega y se confirma; lo que no vale, no');
    ok(!got.some(m => m.v.col === 2) && !v.M.some(m => m.t === 'ack'), 'el enlace de solo mirar no puede apuntar');
    const old = b.keys.edit; b.newKeys(); await wait(80); ok(old !== b.keys.edit && (await get('/b/' + old + '/')).code === 404 && b.count() === 0, 'al cambiar los enlaces, los de antes dejan de valer');
    b.stop(); ok(!b.running, 'se apaga');
    const ad = addresses({ 'vEthernet (WSL)': [{ family: 'IPv4', address: '172.20.0.1', internal: false }], 'Wi-Fi': [{ family: 'IPv4', address: '192.168.1.34', internal: false }], lo: [{ family: 'IPv4', address: '127.0.0.1', internal: true }] }); ok(ad[0].address === '192.168.1.34' && ad.length === 2, 'elige la wifi antes que las redes virtuales');
  }
};
