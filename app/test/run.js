'use strict';
// Todas las pruebas de SRK Live. `npm test` las pasa antes de cada versión publicada.
const fs = require('fs'), path = require('path'), os = require('os'), zlib = require('zlib'), crypto = require('crypto');
const R = path.join(__dirname, '..');
let fail = 0, n = 0;
function ok(cond, what, extra) {
  n++;
  if (cond) console.log('  ok   ' + what);
  else { fail++; console.log('  FALLA ' + what + (extra ? '  → ' + extra : '')); }
}
function group(name) { console.log('\n' + name); }

// ---------- 1. lectura de tiempos ----------
group('Tiempos del live timing');
const parse = require('../src/core/parse');
ok(parse.parseTime('1:01.234') === 61.234, '1:01.234');
ok(parse.parseTime('61,23') === 61.23, 'coma decimal');
ok(parse.parseTime('1:02.4') === 62.4, 'una sola décima (formato que fallaba antes)');
ok(parse.parseTime('') === null && parse.parseTime('abc') === null, 'texto que no es tiempo');
ok(parse.parseGap('1 Lap') === null && parse.parseGap('2 voltes') === null, 'vueltas de diferencia no son segundos');
ok(parse.parseGap('+0.350') === 0.35, 'diferencia con signo');
ok(parse.parseKart('12') === 12 && parse.parseKart('A3') === 'A3', 'número de kart');
ok(parse.fmtLap(61.2345) === '1:01.234' && parse.fmtLap(null) === '', 'formato de vuelta');

// ---------- 2. parser de Apex ----------
group('Parser de Apex Timing');
const { ApexState, parseGrid } = require('../src/core/apexParser');
const { buildEvent } = require('../src/core/sim');
const st = new ApexState();
let laps = [], sessions = [];
st.on('lap', l => laps.push(l)); st.on('session', s => sessions.push(s));
const demo = buildEvent([{ name: 'A', lvl: 0 }, { name: 'B', lvl: 1 }, { name: 'C', lvl: 2 }, { name: 'D', lvl: 3 }], { seed: 7, nKarts: 4 });
for (const [t, m] of demo.msgs) st.handleMessage(m, 1e12 + t * 1000);
ok(laps.length > 50, 'llegan vueltas (' + laps.length + ')');
ok(laps.every(l => l.time > 30 && l.time < 200), 'todas las vueltas tienen un tiempo razonable');
ok(laps.filter(l => l.sectors && l.sectors.length === 3).length > 50, 'llegan los parciales');
ok(sessions.length === 8, 'ocho sesiones en un Open Sprint (' + sessions.length + ')');
const g = parseGrid('<tbody><tr data-id="r0" class="head"><td data-id="c1" data-type="no">Kart</td><td data-id="c2" data-type="dr">Pilot</td></tr><tr data-id="r5" data-pos="1"><td data-id="r5c1">7</td><td data-id="r5c2">P&amp;REZ</td></tr></tbody>');
ok(g.cols.c1 === 'no' && g.rows.r5.cells.c2.val === 'P&REZ', 'parrilla en HTML con entidades');
{
  // Circuitos (p. ej. raktrack) con "Best lap" sin data-type y sin columna de última vuelta:
  // la vuelta llega como r123|*|ms|.
  const a = new ApexState(); const al = []; a.on('lap', l => al.push(l));
  a.handleMessage('init|p|\ntitle2||OFFICIAL PRACTICE 5\ngrid||<tbody><tr data-id="r0" class="head"><td data-id="c1" data-type="no">No.</td><td data-id="c2" data-type="tlp">Laps</td><td data-id="c3" data-type="">Best lap</td><td data-id="c4" data-type="">Time</td></tr><tr data-id="r9" data-pos="1"><td data-id="r9c1">316</td><td data-id="r9c2">6</td><td data-id="r9c3">56.285</td><td data-id="r9c4">6:06.430</td></tr></tbody>');
  a.handleMessage('r9c2|in|7\nr9c4|in|7:03.447\nr9|*|56535|\n');
  const v = a.standings()[0];
  ok(a.cols.c3 === 'blp' && a.cols.c4 === '', 'columna "Best lap" sin tipo se reconoce por su nombre');
  ok(al.length === 1 && al[0].time === 56.535 && v.lastT === 56.535 && v.bestT === 56.285, 'vuelta desde r|*|ms con última y mejor');
  const o = new ApexState(); let on = 0; o.on('lap', () => on++);
  o.handleMessage('init|r|\ngrid||<tbody><tr data-id="r0" class="head"><td data-id="c1" data-type="no">K</td><td data-id="c2" data-type="llp">Última</td></tr><tr data-id="r1" data-pos="1"><td data-id="r1c1">5</td><td data-id="r1c2"></td></tr></tbody>');
  const ot = []; o.on('lap', l => ot.push(l.time));
  o.handleMessage('r1c2|tn|52.100\nr1|*|52100|\n'); o.handleMessage('r1|*|91126|'); o.handleMessage('r1c2|tn|52.300');
  ok(on === 2 && ot.join() === '52.1,52.3', 'con columna de última vuelta manda la columna: r|*| se ignora (Osona igual que antes)');
}

// ---------- 3. formatos ----------
group('Formatos y reglas de Osona');
const F = require('../src/core/formats');
const cl = (t1, t2, mode) => F.classifySession({ title1: t1, title2: t2 }, mode || 'r');
ok(cl('OPEN VELOCITAT 2 GRUPS', 'FINAL A GOLD (FA-G)').tier === 'gold', 'FINAL A GOLD → Gold');
ok(cl('OPEN VELOCITAT 1 GRUP 3 CARRERES', 'ENTRENAMENTS SENIOR (E-QUA)', 'p').type === 'Q', 'entrenamientos → Q');
ok(cl('X', 'PREFINAL GRUP 2').type === 'PF' && cl('X', 'PREFINAL GRUP 2').group === '2', 'prefinal del grupo 2');
ok(cl('X', 'FINAL 2 SILVER').type === 'F2' && cl('X', 'FINAL 2 SILVER').tier === 'silver', 'Final 2 Silver');
ok(F.goldCount(14) === 7 && F.goldCount(15) === 8, 'corte de Gold (mitad de arriba)');
ok(F.pointsFor(1) === 40 && F.pointsFor(34) === 1 && F.pointsFor(35) === 0, 'tabla de puntos');
ok(F.FORMATS.filter(f => f.available).map(f => f.id).join(',') === 'osona_sprint,resistencia', 'implementados: Osona y resistencia');

{
  const { parseLiveUrl, liveBase } = require('../src/core/apexurl');
  ok(liveBase('https://www.apex-timing.com/live-timing/ariza-racing-circuit/index.html') === 'https://www.apex-timing.com/live-timing/ariza-racing-circuit/', 'enlace de Ariza (www.apex-timing.com/live-timing/…/index.html)');
  ok(liveBase('www.apex-timing.com/live-timing/ariza-racing-circuit') === 'https://www.apex-timing.com/live-timing/ariza-racing-circuit/', 'enlace de Ariza sin https ni barra');
  ok(liveBase('https://live.apex-timing.com/circuitosona/') === 'https://live.apex-timing.com/circuitosona/', 'enlace de Osona igual que siempre');
  ok(liveBase('live.apex-timing.com/karting-vendrell/index.html?x=1#y') === 'https://live.apex-timing.com/karting-vendrell/', 'enlace con index.html, ?… y #…');
  ok(parseLiveUrl('https://www.google.com/') === null && parseLiveUrl('https://live.apex-timing.com/index.html') === null, 'enlaces que no son de un circuito de Apex se rechazan');
}

// ---------- 4. modelo: recuperar el efecto real de cada kart ----------
group('Modelo de karts y pilotos');
const { Ranking } = require('../src/core/ranking');
const { EventController } = require('../src/core/event');
const base = JSON.parse(fs.readFileSync(path.join(R, 'data', 'ranking_base.json'), 'utf8'));
{
  const { pickRankingData } = require('../src/core/ranking');
  const off1 = { generated: '2026-12-01', pilots: [] }, off2 = { generated: '2026-12-21', pilots: [] };
  const local = { generated: '2026-12-01', baseGenerated: '2026-12-01', pilots: [], local: true };
  ok(pickRankingData(local, off1) === local, 'clasificación: se queda la local si sale de la misma oficial');
  ok(pickRankingData(local, off2) === off2, 'clasificación: una oficial más nueva sustituye a la local');
  ok(pickRankingData({ generated: '2026-12-01', pilots: [] }, off2) === off2, 'clasificación: copias locales antiguas también se sustituyen');
  ok(pickRankingData(null, off1) === off1 && pickRankingData(local, null) === local, 'clasificación: sin una de las dos, la otra');
  ok(/^\d{4}-\d{2}-\d{2}/.test(base.generated || ''), 'la clasificación oficial lleva su fecha (generated)');
}
function runEvent(seed, upto) {
  const rk = new Ranking(JSON.parse(JSON.stringify(base)));
  const ps = rk.data.pilots, j = ps.findIndex(p => p.key === 'JORDI CASTILLO');
  const pick = ps.slice(Math.max(0, j - 18), j + 12).map(p => ({ name: p.piloto, lvl: p.lvl - ps[0].lvl }));
  const ev = buildEvent(pick, { seed });
  const ctl = new EventController(rk, {});
  const end = upto ? Math.floor(ev.msgs.length * upto) : ev.msgs.length;
  for (let i = 0; i < end; i++) ctl.feed(ev.msgs[i][1], 1e12 + ev.msgs[i][0] * 1000);
  return { ctl, ev, rk, view: ctl.view() };
}
let corrs = [];
for (const seed of [3, 11, 21]) {
  const { ev, view } = runEvent(seed);
  const xs = view.fit.karts.map(k => k.eff), ys = view.fit.karts.map(k => ev.kartTrue[k.kart]);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
  corrs.push(xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / Math.sqrt(xs.reduce((a, x) => a + (x - mx) ** 2, 0) * ys.reduce((a, y) => a + (y - my) ** 2, 0)));
}
ok(corrs.every(c => c > 0.9), 'el modelo encuentra los karts buenos y malos (corr ' + corrs.map(c => c.toFixed(2)).join(', ') + ')');
const full = runEvent(3);
ok(full.view.fit.karts.some(k => k.label === 'avion') && full.view.fit.karts.some(k => k.label === 'pote'), 'marca aviones y potes');
ok(full.view.focus.pts.total > 0, 'cuenta los puntos del evento (' + full.view.focus.pts.total + ')');
ok(['gold', 'silver'].includes((full.view.focus.gs.final || {}).tier), 'decide Gold o Silver');
ok(full.view.sectors && full.view.sectors.rows.length === 3, 'informe de parciales');
ok(full.view.advice && full.view.advice.best.length === 3, 'consejo de karts');
ok(full.view.alerts.length > 0, 'genera avisos (' + full.view.alerts.length + ')');
// regla sagrada: los karts no se arrastran entre eventos
const memory = JSON.stringify(full.ctl.model.toJSON());
ok(!/kartTrue|kartMemory/.test(memory), 'no se guarda ninguna memoria de karts entre eventos');

// ---------- 5. carrera en marcha ----------
group('Carrera en marcha');
const mid = runEvent(3, 0.42);
ok(mid.view.focus.target != null, 'sabe cuál es tu próxima carrera');
const { simulateRace, chaseList } = require('../src/core/projection');
const ents = [0.30, 0.25, 0.20, 0.15, 0.0, -0.12].map((p, i) => ({ key: 'd' + i, name: 'D' + i, kart: i + 1, rank: i + 1, gapNow: i * 0.8, pace: { mean: p, sd: 0.05 } }));
const sim = simulateRace(ents, { laps: 8, seed: 5 });
const ch = chaseList(sim, 'd4', 8);
ok(ch.catching.length === 4 && ch.catching[0].key === 'd3', 'cazas al de delante más cercano y más lento');
ok(ch.threat.length === 1 && ch.threat[0].key === 'd5', 'te caza el rápido de detrás');
ok(Math.abs(ch.catching[0].laps - 5.33) < 0.2, 'vueltas hasta alcanzarlo (0,8 s a 0,15 s/vuelta)');
ok(sim[0].probs.length === ents.length && Math.abs(sim[0].probs.reduce((a, b) => a + b, 0) - 1) < 1e-9, 'la distribución de posiciones suma 1');

// ---------- 6. calibración ----------
group('Calibración del evento');
const { calibrate } = require('../src/core/calibrate');
const rows = [...Array(14).keys()].map(i => ({ key: 'd' + i, pace: i * 0.02, grid: i + 1, gap: i * 0.02 * 12 + 0.35 * i }));
const cal = calibrate([{ laps: 12, rows }, { laps: 12, rows }]);
ok(Math.abs(cal.gridCost - 0.35) < 0.06, 'aprende el coste de la parrilla (' + cal.gridCost + ' s/puesto)');
ok(calibrate([]).gridCost === 1.5 && !calibrate([]).fromData, 'sin datos usa el valor de siempre');

// ---------- 7. clasificación de Cataluña ----------
group('Clasificación de Cataluña');
const rk2 = new Ranking(JSON.parse(JSON.stringify(base)));
const before = rk2.position('JORDI CASTILLO');
rk2.addEvent('ev_test', '2026-12-17', rk2.data.pilots.slice(0, 30).map((p, i) => ({ key: p.key, name: p.piloto, pct: i * 0.1, n: 5 })));
ok(rk2.data.pilots[0].puesto === 1, 'el primero sigue siendo el primero');
ok(rk2.position('JORDI CASTILLO') != null && before != null, 'el piloto sigue en la clasificación');
ok(rk2.data.pilots.every((p, i) => i === 0 || p.lvl >= rk2.data.pilots[i - 1].lvl), 'la clasificación queda ordenada');
rk2.removeEvent('ev_test');
ok(Math.abs(rk2.position('JORDI CASTILLO').puesto - before.puesto) <= 2, 'quitar el evento deja la clasificación como estaba');

// ---------- 8. idiomas ----------
group('Resistencia');
{
  const { EnduranceEngine } = require('../src/core/endurance');
  const { simulateEndurance, feedEngine } = require('../src/core/endsim');
  const { EnduranceController, sessionKind, cleanDriver } = require('../src/core/enduranceLive');
  const corr = (a, b) => { const n = a.length, ma = a.reduce((x, y) => x + y) / n, mb = b.reduce((x, y) => x + y) / n; let s = 0, sa = 0, sb = 0; for (let i = 0; i < n; i++) { s += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) ** 2; sb += (b[i] - mb) ** 2; } return s / Math.sqrt(sa * sb); };
  const score = (E, sim) => { const a = E.analyze(sim.end, '1'); const e = [], tr = []; for (const t of a.teams) { e.push(t.eff); tr.push(sim.q[sim.teams.find(x => x.id === t.id).kart]); } return { a, c: corr(e, tr) }; };
  // box de una sola fila: entran y salen en orden, se sabe qué kart lleva cada uno
  const s1 = simulateEndurance({ seed: 3, cols: 1 });
  const E1 = new EnduranceEngine({ nKarts: 20, cols: 1, rows: 5 }); feedEngine(E1, s1);
  const r1 = score(E1, s1);
  ok(r1.c > 0.85, `resistencia, box en fila: sabe qué kart lleva cada equipo (corr ${r1.c.toFixed(2)})`);
  ok(E1.stints.length === s1.teams.length * 6 && Object.values(E1.teams).every(t => t.stops === 5), 'resistencia: cuenta stints y paradas');
  // tres columnas apuntando la bola de cada parada
  const s3 = simulateEndurance({ seed: 3, cols: 3 });
  const E3 = new EnduranceEngine({ nKarts: 20, cols: 3, rows: 2 }); feedEngine(E3, s3);
  const cnt = {}; for (const e of E3.events) if (e.type === 'swap') { const tm = s3.teams.find(x => x.id === e.team); cnt[e.team] = cnt[e.team] || 0; E3.manual.column.push({ team: e.team, col: tm.draws[cnt[e.team]++], stopNo: e.stopNo }); }
  E3.chains = null; E3._rebuild();
  const r3 = score(E3, s3);
  ok(r3.c > 0.8, `resistencia, 3 columnas con las bolas apuntadas (corr ${r3.c.toFixed(2)})`);
  ok(r3.a.box.length === 3 && r3.a.advice && ['stop', 'wait', 'neutral', 'too_early', 'must_stop', 'in_pit'].includes(r3.a.advice.verdict), 'resistencia: box por columnas y semáforo de parar');
  // identificar un kart a mano: el número pintado queda asociado al equipo
  {
    const { simulateEndurance: simS, feedEngine: feedS } = require('../src/core/endsim');
    const { EnduranceEngine: EE } = require('../src/core/endurance');
    const sS = simS({ seed: 1, cols: 1 }); const ES = new EE({ nKarts: 20, cols: 1, rows: 5 }); feedS(ES, sS);
    const sc = ES.score();
    ok(sc.n > 40 && sc.mae < sc.mae0, 'resistencia: mide en cada parada si el modelo acertó (y con fila única gana a no saber nada)', sc.n + ' ' + sc.mae + ' ' + sc.mae0);
  }
  {
    const { EnduranceEngine: EP } = require('../src/core/endurance');
    const P = new EP({ nKarts: 6, cols: 1, rows: 3, stops: 6, longStops: 1, longSec: 300, pitClosed: [110, 130] });
    const T0 = 1.8e12;
    P.start(T0, [{ id: '1' }, { id: '2' }]);
    for (let k = 1; k <= 8; k++) { P.lap('1', 60, T0 + k * 60e3); P.lap('2', 61, T0 + k * 61e3); }
    P.newPhase(T0 + 3600e3);
    for (let k = 1; k <= 5; k++) { P.lap('1', 60, T0 + 3600e3 + 30e3 + k * 60e3); P.lap('2', 61, T0 + 3600e3 + 30e3 + k * 61e3); }
    const an = P.analyze(T0 + 3600e3 + 330e3, '1'), me = an.teams.find(x => x.id === '1');
    ok(me.stintSec > 250 && me.stintSec < 400 && me.stops === 0, 'resistencia: al empezar la carrera los stints y las paradas vuelven a cero', me.stintSec + ' ' + me.stops);
    ok(P.pitClosedNow(P.raceStart() + 115 * 60e3) && !P.pitClosedNow(P.raceStart() + 100 * 60e3), 'resistencia: ventana de box cerrado');
    ok(an.advice.longLeft === 1, 'resistencia: cuenta la parada larga pendiente');
  }
  {
    const { EnduranceController: EC } = require('../src/core/enduranceLive');
    const G = new EC({});
    G.apex.colByType = { gap: 'g', int: 'i' };
    const mk = (rank, kart, gap, iv) => ({ data: { rank, kart }, cells: { g: { val: gap }, i: { val: iv } } });
    G.apex.rows = { a: mk(1, 29, 'Vuelta 66', ''), b: mk(2, 13, '1 Vuelta', '1 Vuelta'), c: mk(3, 23, '37.517', '37.517'), d: mk(4, 17, '47.513', '9.996'), e: mk(5, 12, '2 Vueltas', '47.983') };
    const gg = G.gapsToLeader(100);
    ok(gg['13'] === 100 && Math.abs(gg['17'] - 147.513) < 1e-6 && gg['12'] === 200 && gg['17'] > gg['13'], 'resistencia: el gap del live timing va por grupos de vueltas', JSON.stringify(gg));
  }
  {
    const { EnduranceEngine: ES2 } = require('../src/core/endurance');
    const Q = new ES2({ nKarts: 5, cols: 1, rows: 3, pitMin: 90 }); const T0 = 1.8e12;
    Q.start(T0, [{ id: '1' }, { id: '2' }]);
    for (let k = 1; k <= 5; k++) Q.lap('1', 60, T0 + k * 60e3);
    Q.pitIn('1', T0 + 330e3); Q.pitOut('1', T0 + 350e3);
    ok(Q.teams['1'].stops === 0 && !Q.events.some(e => e.type === 'swap'), 'resistencia: un paso de 20 s por el box no cuenta como parada');
  }
  {
    const BS = require('../tools/bench-sprint');
    const bt = BS.evaluate(3, { wet: true, drift: true });
    ok(bt.bad / Math.max(1, bt.lab) < 0.08 && bt.perSes.every(p => p.maxSide <= 5), 'sprint: aviones/potes fiables (<8 % falsos) y nunca más de 5 por lado, con mojado y karts que cambian', bt.bad + '/' + bt.lab);
  }
  {
    const BO = require('../tools/backtest-osona');
    const t = BO.run({});
    const lab = t.av + t.po, okk = t.avOk + t.poOk;
    ok(lab >= 15 && okk / lab >= 0.85 && t.maxSide <= 5, 'sprint (carreras reales, 6 Open Sprint Osona 2026): las etiquetas aciertan el lado en ≥85 %', okk + '/' + lab);
  }
  {
    const BP = require('../tools/backtest-posicion');
    const tp = BP.run({});
    ok(tp.cnt >= 15 && tp.spApp / tp.cnt >= tp.spGrid / tp.cnt, 'sprint (carreras reales): la posición esperada acierta el orden al menos como «llegan como salen»', (tp.spApp / tp.cnt).toFixed(2) + ' vs ' + (tp.spGrid / tp.cnt).toFixed(2));
  }
  E1.setKart('1', '12'); ok(E1.analyze(s1.end, '1').teams.find(t => t.id === '1').printed === '12', 'resistencia: kart identificado a mano');
  ok(E1.equalizedGap('1', '2', 10, 30).raw === 20, 'pit equalizer: distancia con la columna Gap');
  // nada de karts de otros eventos: todo empieza en 0
  ok(new EnduranceEngine({}).manual.kart.length === 0 && Object.keys(new EnduranceEngine({}).manual.printedEff).length === 0, 'resistencia: sin karts de otros eventos');
  ok(sessionKind({ title2: 'FP1' }, 'p') === 'practice' && sessionKind({ title2: 'Clasificación' }, 'r') === 'qualy' && sessionKind({ title1: '2HORAS AMATEUR', title2: 'Final' }, 'r') === 'race', 'resistencia: tipo de sesión por el título');
  ok(cleanDriver('MATÍAS GARCÍA [0:42]') === 'MATÍAS GARCÍA', 'resistencia: nombre del piloto sin el tiempo');
  // live timing: entra y sale de box por la columna de estado
  const C = new EnduranceController({ myTeams: ['32'] });
  const grid = '<tbody><tr data-id="r0" class="head"><td data-id="c1" data-type="sta"></td><td data-id="c2" data-type="rk">Clasif.</td><td data-id="c3" data-type="no">Kart</td><td data-id="c4" data-type="dr">Equipo</td><td data-id="c5" data-type="llp">Última</td><td data-id="c6" data-type="gap">Gap</td><td data-id="c7" data-type="pit">Pits</td></tr>' +
    '<tr data-id="r1"><td data-id="r1c1"></td><td data-id="r1c2">1</td><td data-id="r1c3">32</td><td data-id="r1c4">KARTING NOW</td><td data-id="r1c5"></td><td data-id="r1c6"></td><td data-id="r1c7">0</td></tr>' +
    '<tr data-id="r2"><td data-id="r2c1"></td><td data-id="r2c2">2</td><td data-id="r2c3">27</td><td data-id="r2c4">OTRO</td><td data-id="r2c5"></td><td data-id="r2c6">3.2</td><td data-id="r2c7">0</td></tr></tbody>';
  C.feed('init|r|\ntitle1||4H\ntitle2||Carrera\ngrid||' + grid, 1000);
  C.feed('r1c4|drteam|ANA PÉREZ [0:10]\nr1c5|tn|45.100', 46000);
  C.feed('r1c1|si|\nr1c7|in|1', 60000);
  C.feed('r1c1|so|', 160000);
  const tm = C.engine.teams['32'];
  ok(tm && tm.stops === 1 && !tm.inPit && C.engine.stints.filter(s => s.team === '32').length === 2, 'resistencia: paradas leídas del live timing (si / so)');
  ok(C.engine.stints.find(s => s.team === '32').laps.some(l => l.driver === 'ANA PÉREZ'), 'resistencia: piloto de cada vuelta');
}

group('Idiomas');
const i18n = require('../src/core/i18n');
ok(i18n.KEYS.every(k => i18n.S[k].length === 3 && i18n.S[k].every(x => x && x.length)), 'los ' + i18n.KEYS.length + ' textos están en los tres idiomas');
const ren = fs.readFileSync(path.join(R, 'src', 'renderer', 'app.js'), 'utf8');
const FAM = ['al_g_', 'end_al_', 'end_w_', 'wet_'];         // familias de textos que se piden con el final variable
const texts = src => [...src.matchAll(/\bt\('([a-z0-9_]+)'/g)].map(m => m[1]).filter(k => !FAM.includes(k));
const used = texts(ren);
for (const f of ['core/endView.js', 'core/endForm.js', 'box/box.js', 'core/boxServer.js', 'renderer/endurance-ui.js']) used.push(...texts(fs.readFileSync(path.join(R, 'src', f), 'utf8')));
const missing = [...new Set(used)].filter(k => !i18n.S[k]);
ok(!missing.length, 'la pantalla no pide ningún texto que falte', missing.join(', '));
for (const code of ['es', 'ca', 'en']) { i18n.setLang(code); ok(i18n.t('you_are_top', { n: 5 }).includes('5'), 'idioma ' + code); }
// en inglés, lo que se ve tiene que estar en inglés (nombres de sesión, avisos y notas)
i18n.setLang('en');
const enRun = runEvent(3);
const enText = enRun.view.sessions.map(s2 => s2.label).join(' | ') + ' ‖ ' + enRun.view.alerts.map(a => a.text).join(' | ');
ok(!/Entrenos|Bandera|Cazas|vueltas|Verde|Confirmado|Grupo/i.test(enText), 'en inglés no queda nada en castellano', enText.slice(0, 160));
ok(/Practice|Prefinal|Final/.test(enText) && /flag|catch|Confirmed|Green/i.test(enText), 'los nombres y avisos salen en inglés');
i18n.setLang('es');
const esRun = runEvent(3);
ok(/Entrenos/.test(esRun.view.sessions.map(s2 => s2.label).join(' ')), 'en castellano siguen saliendo en castellano');

// ---------- 9. zip y actualizaciones firmadas ----------
group('Actualizaciones firmadas');
const { unzip } = require('../src/core/zip');
function makeZip(files) {   // zip sin comprimir, solo para la prueba
  const chunks = [], central = []; let off = 0;
  for (const [name, buf] of files) {
    const nb = Buffer.from(name, 'utf8'), crc = zlib.crc32 ? zlib.crc32(buf) : crc32(buf);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0, 8);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(buf.length, 18); lh.writeUInt32LE(buf.length, 22); lh.writeUInt16LE(nb.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0, 10);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(buf.length, 20); ch.writeUInt32LE(buf.length, 24); ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(off, 42);
    central.push(Buffer.concat([ch, nb]));
    chunks.push(lh, nb, buf); off += 30 + nb.length + buf.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...chunks, cd, end]);
}
function crc32(buf) { let c, crc = 0xffffffff; for (let i = 0; i < buf.length; i++) { c = (crc ^ buf[i]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; } return (crc ^ 0xffffffff) >>> 0; }
const zbuf = makeZip([['src/boot.js', Buffer.from('module.exports=()=>{};')], ['a.txt', Buffer.from('hola')]]);
const unz = unzip(zbuf);
ok(unz.length === 2 && unz.find(f => f.name === 'a.txt').data.toString() === 'hola', 'lee un zip');
const { Updater, sha256, verifySig, newer } = require('../src/core/updater');
ok(newer('2.1.0', '2.0.9') && !newer('2.0.0', '2.0.0') && newer('2.0.10', '2.0.9'), 'compara versiones');
const KEY = path.join(os.homedir(), 'TenderRadar', 'update-signing', 'private.pem');
if (fs.existsSync(KEY)) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'srk-upd-'));
  const man = Buffer.from(JSON.stringify({ version: '9.9.9', bootApi: 1, app: { name: 'app-9.9.9.zip', sha256: sha256(zbuf) } }));
  const sig = crypto.sign('sha256', man, fs.readFileSync(KEY));
  fs.mkdirSync(path.join(dir, 'app', 'src'), { recursive: true });
  for (const f of unz) { const p = path.join(dir, 'app', f.name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, f.data); }
  fs.writeFileSync(path.join(dir, 'update.json'), man); fs.writeFileSync(path.join(dir, 'update.json.sig'), sig); fs.writeFileSync(path.join(dir, 'app.zip'), zbuf);
  ok(verifySig(man, sig), 'la firma de Orges Cara se reconoce');
  ok(Updater.verifyFolder(dir, '9.9.9').ok, 'una actualización firmada se acepta');
  fs.writeFileSync(path.join(dir, 'app', 'a.txt'), 'cambiado');
  ok(!Updater.verifyFolder(dir, '9.9.9').ok, 'si alguien cambia un fichero, se rechaza');
  fs.writeFileSync(path.join(dir, 'app', 'a.txt'), 'hola');
  fs.writeFileSync(path.join(dir, 'update.json.sig'), crypto.randomBytes(sig.length));
  ok(!Updater.verifyFolder(dir, '9.9.9').ok, 'con firma falsa, se rechaza');
  fs.rmSync(dir, { recursive: true, force: true });
} else {
  ok(true, 'firma: la clave privada no está en este ordenador, se salta');
}
ok(!Updater.verifyFolder(path.join(os.tmpdir(), 'no-existe-srk'), '1.0.0').ok, 'una carpeta que no existe no se usa');

// --- las dos fuentes (una por dueño) ---
const { readSources, verifyAny, keyOf } = require('../src/core/updater');
const srcs = readSources(R);
ok(srcs.length >= 1 && srcs.every(s2 => s2.repo && keyOf(s2)), 'update_sources.json tiene al menos una fuente lista');
const srcFile = JSON.parse(fs.readFileSync(path.join(R, 'update_sources.json'), 'utf8'));
ok(srcFile.sources.length === 2, 'hay sitio para las dos fuentes (una por dueño)');
ok(srcs.length === srcFile.sources.filter(s2 => s2.enabled && s2.repo).length, 'una fuente vacía o apagada se ignora');
// una segunda clave distinta: su firma vale si está configurada, y no vale si no lo está
const k2 = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const pub2 = k2.publicKey.export({ type: 'spki', format: 'pem' }).toString().trim();
const man2 = Buffer.from(JSON.stringify({ version: '3.0.0', app: { name: 'x', sha256: 'y' } }));
const sig2 = crypto.sign('sha256', man2, k2.privateKey);
ok(!verifyAny(man2, sig2, srcs), 'una firma de fuera no se acepta');
ok(verifyAny(man2, sig2, [...srcs, { id: 'socio', repo: 'x/y', publicKey: pub2 }]), 'la firma del segundo dueño se acepta cuando su clave está puesta');
const KEY1 = path.join(os.homedir(), 'TenderRadar', 'update-signing', 'private.pem');
if (fs.existsSync(KEY1)) {
  const sig1 = crypto.sign('sha256', man2, fs.readFileSync(KEY1));
  ok(verifyAny(man2, sig1, [...srcs, { id: 'socio', repo: 'x/y', publicKey: pub2 }]), 'con dos fuentes, la firma del primer dueño sigue valiendo');
  ok(!verifyAny(man2, sig1, [{ id: 'socio', repo: 'x/y', publicKey: pub2 }]), 'cada fuente solo vale con su propia clave');
}
const up2 = new Updater({ sources: [{ id: 'a', repo: 'x/y', publicKey: 'builtin' }, { id: 'b', repo: 'z/w', publicKey: pub2 }], dataDir: os.tmpdir(), version: '1.0.0' });
ok(up2.sources.length === 2 && up2.repo.includes('x/y') && up2.repo.includes('z/w'), 'el actualizador mira las dos fuentes');
const resolved = Updater.resolveAppDir(R, path.join(os.tmpdir(), 'no-existe-srk-data'), '2.0.0');
ok(resolved.source === 'bundled' && resolved.dir === R, 'sin actualizaciones arranca la versión del programa');

// ---------- 10. ficheros que tiene que haber ----------
group('Ficheros del programa');
for (const f of ['VERSION', 'package.json', 'src/main.js', 'src/boot.js', 'src/renderer/index.html', 'src/renderer/app.js', 'src/renderer/style.css', 'data/ranking_base.json', 'assets/icon.png', 'assets/casco_512.png', 'assets/srk_logo_dark.png']) {
  ok(fs.existsSync(path.join(R, f)), 'existe ' + f);
}
const pkg = JSON.parse(fs.readFileSync(path.join(R, 'package.json'), 'utf8'));
ok(pkg.version === fs.readFileSync(path.join(R, 'VERSION'), 'utf8').trim(), 'package.json y VERSION dicen la misma versión');
const html = fs.readFileSync(path.join(R, 'src', 'renderer', 'index.html'), 'utf8');
const ids = [...html.matchAll(/id="([a-zA-Z0-9]+)"/g)].map(m => m[1]);
const needed = [...new Set([...ren.matchAll(/\$\('#([a-zA-Z0-9]+)'\)/g)].map(m => m[1]))];
const noId = needed.filter(i => !ids.includes(i) && !['barGo', 'barX', 'barR', 'updBox', 'updTxt', 'updGo', 'updRestart', 'updSources', 'qrStat'].includes(i));
ok(!noId.length, 'la pantalla no busca ningún elemento que no exista', noId.join(', '));


// ---------- 11. el móvil (iPhone) ----------
group('Móvil');
const PH = path.join(R, '..', 'phone');
const IOSD = path.join(R, '..', 'ios');
for (const f of ['index.html', 'app.js', 'style.css', 'core.js', 'ranking_base.json', 'icon-180.png', 'VERSION']) {
  ok(fs.existsSync(path.join(PH, f)), 'existe phone/' + f);
}
for (const f of ['SRKLive/SRKLiveApp.swift', 'SRKLive/AppScheme.swift', 'SRKLive/AppIcon60x60@3x.png', 'SRKLive.xcodeproj/project.pbxproj', 'Info.plist']) {
  ok(fs.existsSync(path.join(IOSD, f)), 'existe ios/' + f);
}
const pbx = fs.readFileSync(path.join(IOSD, 'SRKLive.xcodeproj', 'project.pbxproj'), 'utf8');
ok(pbx.includes('/../phone/'), 'el proyecto del iPhone copia los ficheros de phone/');
ok(pbx.includes('al.oc.srklive'), 'el proyecto del iPhone tiene su identificador');
const phoneJs = fs.readFileSync(path.join(PH, 'app.js'), 'utf8');
const phoneHtml = fs.readFileSync(path.join(PH, 'index.html'), 'utf8');
const phIds = [...phoneHtml.matchAll(/id="([a-zA-Z0-9]+)"/g)].map(m => m[1]);
const phNeed = [...new Set([...phoneJs.matchAll(/\$\('#([a-zA-Z0-9]+)'\)/g)].map(m => m[1]))];
const phNoId = phNeed.filter(i => !phIds.includes(i));
ok(!phNoId.length, 'la pantalla del movil no busca ningun elemento que no exista', phNoId.join(', '));
const phKeys = [...new Set([
  ...texts(phoneJs),
  ...[...phoneJs.matchAll(/set\('#[A-Za-z]+', '([a-z0-9_]+)'\)/g)].map(m => m[1]),
])];
const phMissing = phKeys.filter(k => !i18n.S[k]);
ok(!phMissing.length, 'el movil no pide ningun texto que falte', phMissing.join(', '));
const bundle = fs.readFileSync(path.join(PH, 'core.js'), 'utf8');
for (const m of ['event', 'model', 'projection', 'calibrate', 'apexParser', 'i18n', 'sim', 'endurance', 'enduranceLive', 'endView', 'endForm', 'regulation']) {
  const src = fs.readFileSync(path.join(R, 'src', 'core', m + '.js'), 'utf8');
  ok(bundle.includes(src.trim().slice(0, 400)), 'phone/core.js lleva ' + m + '.js tal cual');
}
ok(fs.readFileSync(path.join(PH, 'VERSION'), 'utf8').trim() === fs.readFileSync(path.join(R, 'VERSION'), 'utf8').trim(),
  'el movil y el ordenador van por la misma version');

ok(fs.readFileSync(path.join(PH, 'box.js'), 'utf8') === fs.readFileSync(path.join(R, 'src', 'box', 'box.js'), 'utf8'), 'el iPhone y el box por QR usan la misma pantalla');

require('./endurance.test')(ok, group).catch(e => ok(false, 'pruebas de resistencia', e.stack)).then(() => {
  console.log(`\n${n - fail} de ${n} pruebas bien.` + (fail ? ' ' + fail + ' FALLAN.' : ' Todo correcto.'));
  process.exit(fail ? 1 : 0);
});
