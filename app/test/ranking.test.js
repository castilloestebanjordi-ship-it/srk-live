'use strict';
// Pruebas de la clasificación común (nombres, cálculo y nube), de los formatos por modo, de los temas y de la pantalla quieta.
const fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..'), core = f => require('../src/core/' + f);
const N = core('names'), S = core('standings'), { CloudRanking } = core('cloud'), { EventController } = core('event'), { buildEvent } = core('sim'), { Ranking } = core('ranking'), F = core('formats'), T = core('themes'), ST = core('steady');
const mock = require('./cloudmock');
const base = JSON.parse(fs.readFileSync(path.join(R, 'data', 'ranking_base.json'), 'utf8')), copy = o => JSON.parse(JSON.stringify(o));
const sig = r => JSON.stringify(r.pilots.map(p => [p.key, p.puesto, p.lvl.toFixed(6)]));

module.exports = async function (ok, group) {
  group('Quién es quién (nombres del live timing)');
  const same = (a, b) => N.sameName(N.norm(a).split(' '), N.norm(b).split(' '));
  for (const [a, b, w] of [['CASTILLO ESTEBAN JORDI', 'Jordi Castillo Esteban', 1], ['CASTILLO JORDI', 'Jordi Castillo Esteban', 1], ['Jordi Castilo', 'Jordi Castillo Esteban', 1], ['GARCIA RAUL', 'Raúl García', 1], ['Juan Carlos', 'Juan Carlos Rodríguez González', 1],
    ['Sergi Garcia', 'Sergio Garcia', 0], ['Jordi Garcia Lopez', 'Jordi Garcia Sandoval', 0], ['Joel Gonzalez', 'Joel Gonzalvez', 0], ['David Martinez', 'David Martin', 0], ['Raul Garcia', 'Raul Asensio Garcia', 0], ['Eric Perez Rodrigo', 'Erik Perez Rodrigo', 0], ['J Castillo', 'Jordi Castillo', 0]])
    ok(!!same(a, b) === !!w, `${a} ${w ? '=' : '≠'} ${b}`);

  group('Clasificación: siempre el mismo resultado');
  const B0 = S.compute(base, []), P = B0.pilots;
  ok(P.length <= base.pilots.length && P.length > base.pilots.length - 15, `la de partida se limpia de repetidos (${base.pilots.length} → ${P.length})`);
  ok(new Set(P.map(p => p.key)).size === P.length, 'una persona, una fila');
  ok(P.every((p, i) => i === 0 || p.lvl >= P[i - 1].lvl), 'ordenada por nivel');
  // dos eventos simulados, grabados por tres personas cada uno: una entera, otra que llega tarde y otra que se va antes
  const t0 = Date.UTC(2027, 0, 10, 9), NOW = t0 + 40 * 864e5, evs = [];
  const rec = (msgs, t, from, to, skew) => { const c = new EventController(new Ranking(copy(B0)), { myName: 'Jordi Castillo Esteban', format: 'osona_sprint' }); for (const [ts, m] of msgs) if (ts >= from && ts <= to) c.feed(m, t + ts * 1000 + (skew || 0)); return c; };
  const out = c => c.model.order.map(k => S.contribution(c.model, k, 'circuitosona')).filter(e => S.valid(e, NOW)).map(e => ({ id: S.idOf(e), e }));
  for (let i = 0; i < 2; i++) {
    const j = P.findIndex(p => p.key === 'JORDI CASTILLO'), who = P.slice(Math.max(0, j - 16), j + 14).map((p, k) => ({ name: k % 7 === 3 ? p.piloto.split(' ').slice(1).concat(p.piloto.split(' ')[0]).join(' ') : p.piloto, lvl: p.lvl }));
    const M = buildEvent(who, { seed: 40 + i * 9, nKarts: 16 }).msgs, end = M[M.length - 1][0], t = t0 + i * 21 * 864e5;
    evs.push([rec(M, t, 0, end), rec(M, t, end * 0.3, end, 45e3), rec(M, t, 0, end * 0.6, -2.1 * 36e5)]);
  }
  const sets = evs.map(e => e.map(out)), all = [].concat(...sets.map(x => [].concat(...x))), r1 = S.compute(base, all, { now: NOW });
  ok(Object.keys(r1.events).length === Object.keys(B0.events).length + 2, 'los dos eventos entran, aunque los grabaron tres personas');
  let eq = 0; for (let k = 1; k <= 6; k++) { const sh = all.concat(all.slice(k, k + 5)).map((x, i) => [(i * 7919 * k) % 101, x]).sort((a, b) => a[0] - b[0]).map(x => x[1]); if (sig(S.compute(base, sh, { now: NOW })) === sig(r1)) eq++; }
  ok(eq === 6, 'lleguen en el orden que lleguen, y aunque lleguen repetidas, sale lo mismo (' + eq + ' de 6)');
  const rf = S.compute(base, [].concat(...sets.map(x => x[0])), { now: NOW }), dm = Math.max(...r1.pilots.map(p => { const q = rf.pilots.find(z => z.key === p.key); return q ? Math.abs(q.lvl - p.lvl) : 9; }));
  ok(dm < 0.15, 'tres grabaciones a trozos dan lo mismo que una entera (diferencia máxima ' + dm.toFixed(3) + ' %)');
  ok(new Set(r1.pilots.map(p => N.norm(p.piloto).split(' ').sort().join(' '))).size === r1.pilots.length, 'apellidos delante o detrás no duplican a nadie');
  const id0 = 'ev_2027-01-10_circuitosona';
  ok(S.compute(base, all, { now: NOW, exclude: id0 }).events[id0] === undefined && r1.events[id0] === '2027-01-10', 'el evento que se está corriendo se puede dejar fuera del punto de partida');
  ok(S.compute(base, all, { now: NOW, void: all.map(x => x.id) }).pilots.length === P.length, 'una sesión anulada deja de contar en todas partes');
  const inv = sets[1][0].map(x => { const e = copy(x.e), v = e.rows.map(r => r[2]); e.a += 5 * 864e5; e.b += 5 * 864e5; e.rows.forEach((r, i) => { r[2] = v[v.length - 1 - i]; r[5] = Math.min(r[5], r[2]); }); return { id: S.idOf(e), e }; });
  ok(sig(S.compute(base, all.concat(inv), { now: NOW })) === sig(r1), 'un evento con los tiempos al revés no se cuela');
  const e0 = all[0].e, brk = (f, w) => { const e = copy(e0); f(e); ok(!S.valid(e, NOW), 'no se acepta: ' + w); };
  ok(S.valid(e0, NOW), 'una sesión de verdad se acepta');
  brk(e => { e.b = e.a + 3 * 36e5; }, 'una sesión de tres horas'); brk(e => { e.rows[0][2] = 5; }, 'una vuelta de 5 ms'); brk(e => { e.rows[0][0] = 'Kart 3'; }, 'un nombre genérico'); brk(e => { e.a = NOW + 9 * 864e5; e.b = e.a + 6e5; }, 'una carrera del futuro'); brk(e => { e.c = '../x'; }, 'un circuito raro');

  group('Clasificación en la nube');
  const m = await mock(); m.st.clock = () => NOW; const dev = (o) => { let st = null; const c = new CloudRanking(Object.assign({ url: m.url, base, fetch, now: () => NOW, load: () => st, save: s => { st = copy(s); }, timeout: 3000 }, o)); c.disk = () => st; return c; };
  const slug = 'circuitosona', A = dev(), B = dev(), C = dev();
  ok(A.addEvent(evs[0][0].model, slug, evs[0][0].current) === evs[0][0].model.order.length - 1, 'la sesión que aún se corre no se manda');
  ok(A.addEvent(evs[0][0].model, slug, null) === 1 && A.addEvent(evs[0][0].model, slug, null) === 0, 'al acabar se manda, y solo una vez');
  const before = sig(A.data()); ok(before !== sig(B0) && A.pending() === 8, 'lo tuyo cuenta en tu pantalla antes de salir');
  await A.sync(); ok(A.pending() === 0 && Object.keys(m.db.s).length === 8, 'llega a la nube');
  await B.sync(); ok(sig(B.data()) === sig(A.data()) && sig(B.data()) === before, 'otro dispositivo, al abrir, tiene la misma clasificación');
  B.addEvent(evs[0][1].model, slug, null); C.addEvent(evs[0][2].model, slug, null); C.addEvent(evs[1][0].model, slug, null);
  await Promise.all([B.sync(), C.sync()]); for (const x of [A, B, C, A, B]) await x.sync();
  ok(sig(A.data()) === sig(B.data()) && sig(B.data()) === sig(C.data()), 'tres personas graban lo mismo a la vez: las tres acaban igual');
  ok(Object.keys(A.data().events).length === Object.keys(B0.events).length + 2, 'y cada carrera cuenta una vez');
  // red mala
  const D = dev(); m.st.down = true; D.addEvent(evs[1][1].model, slug, null); const nD = D.pending(); let r = await D.sync(); ok(r.error && D.pending() === nD && nD > 0, 'sin conexión no se pierde nada');
  const D2 = dev(); D2.restore(D.disk()); ok(D2.pending() === nD, 'aunque se cierre la app');
  m.st.down = false; m.st.drop = 2; for (let k = 0; k < 4; k++) await D2.sync();
  ok(D2.pending() === 0, 'si la respuesta se pierde por el camino, se comprueba y no se repite');
  m.st.fail = 3; const E = dev(); await E.sync(); await E.sync(); await E.sync(); await E.sync(); ok(!E.error && sig(E.data()) === sig(D2.data()), 'si la nube falla un rato, se recupera sola');
  // la nube no se fía, y la app de la nube tampoco
  const k0 = Object.keys(m.db.s)[0], doc = copy(m.db.s[k0]); const w = await fetch(m.url + '/s/' + k0 + '.json', { method: 'PUT', body: JSON.stringify({ c: slug, a: NOW, d: 'x'.repeat(80), at: { '.sv': 'timestamp' } }) });
  ok(w.status === 401 && m.db.s[k0].d === doc.d, 'nadie puede cambiar una carrera ya enviada');
  const s1 = sig(E.data()); m.db.s['00000000000000aa'] = { c: slug, a: NOW, d: doc.d.replace(/"rows":\[\["[^"]+"/, '"rows":[["Alguien Falso"'), at: NOW }; m.db.s['00000000000000ab'] = { d: '{roto', at: NOW }; m.db.s['00000000000000ac'] = 7;
  const G = dev(); await G.sync(); ok(!G.error && sig(G.data()) === s1, 'un dato roto o manipulado en la nube no entra');
  m.db.x[k0] = true; await G.sync(); await E.sync(); ok(sig(G.data()) === sig(E.data()) && sig(G.data()) !== s1, 'una carrera anulada desaparece en todos los dispositivos');
  const H = dev({ share: false }); H.addEvent(evs[1][2].model, slug, null); const n0 = Object.keys(m.db.s).length; await H.sync(); ok(Object.keys(m.db.s).length === n0 && !H.error, 'con el envío apagado se recibe pero no se manda');
  const Z = dev({ url: '' }); ok((await Z.sync()).off && !Z.status().on && Z.ranking().size() === P.length, 'sin nube configurada, funciona con la clasificación de la app');
  // el mismo cálculo en el iPhone
  const PH = require('../../phone/core.js'); ok(sig(PH.standings.compute(base, all, { now: NOW })) === sig(r1), 'el iPhone calcula exactamente lo mismo');
  m.close();
  const rules = JSON.parse(fs.readFileSync(path.join(R, '..', 'nube', 'reglas.json'), 'utf8')).rules;
  ok(rules['.write'] === false && rules.v1.s.$id['.write'].includes('!data.exists()') && !rules.v1.x['.write'], 'las reglas de la nube: solo añadir, nunca cambiar ni borrar');

  group('Formatos por modo');
  ok(F.formatsOf('sprint').every(f => F.modeOf(f.id) === 'sprint') && F.formatsOf('endurance').every(f => F.modeOf(f.id) === 'endurance') && F.formatsOf('sprint').length + F.formatsOf('endurance').length === F.FORMATS.length, 'cada formato es de un solo modo');
  ok(F.formatsOf('sprint').some(f => f.available) && F.formatsOf('endurance').every(f => f.available), 'en los dos modos hay formatos que elegir');
  ok(F.formatsOf('endurance').every(f => F.endFormat(Object.assign({ assign: 'draw', cols: 2 }, f.end)) === f.id), 'cada formato de resistencia se reconoce por su configuración');
  const i18 = core('i18n'); ok(F.FORMATS.every(f => i18.S['fm_' + f.id] && (!f.available || i18.S['fmd_' + f.id])), 'todos tienen nombre y explicación en los tres idiomas');

  group('Temas');
  const css = fs.readFileSync(path.join(R, 'src', 'ui', 'theme.css'), 'utf8'), vars = id => { const o = {}; for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (sel.includes(':root') || sel.includes(`[data-theme="${id}"]`) && !sel.includes('.cvd')) for (const [, k, v] of body.matchAll(/--([a-z0-9]+):\s*(#[0-9a-f]{3,6})\b/gi)) o[k] = v; return o; };
  const lum = h => { h = h.slice(1); if (h.length === 3) h = [...h].map(c => c + c).join(''); const [a, b, c] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * a + 0.7152 * b + 0.0722 * c; }, con = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  for (const id of T.THEMES) { const v = vars(id), low = [['txt', 's1', 7], ['mut', 's1', 4.5], ['dim', 's1', 4], ['fast', 's1', 4.5], ['slow', 's1', 4.5], ['warn', 's1', 4.5], ['info', 's1', 4.5]].filter(([a, b, m2]) => !v[a] || !v[b] || con(v[a], v[b]) < m2).map(([a, b]) => a + '/' + b + ' ' + (v[a] && v[b] ? con(v[a], v[b]).toFixed(1) : '?')); ok(!low.length, id + ': se lee bien (contraste)', low.join(', ')); }
  ok(!/transition:(?!\s*none)|animation:(?!\s*none)|@keyframes/.test(['src/renderer/style.css', 'src/ui/endurance.css', 'src/ui/theme.css', 'src/box/box.css', '../phone/style.css'].map(f => fs.readFileSync(path.join(R, f), 'utf8')).join('\n')), 'ninguna animación ni transición en ninguna pantalla');

  group('Pantalla quieta');
  const mem = [null, null, null], al = (...x) => x.map(id => ({ id })), ids = () => mem.map(a => a && a.id).join();
  ST.slots(mem, al('a')); ST.slots(mem, al('b', 'a')); ST.slots(mem, al('c', 'b', 'a')); ok(ids() === 'a,b,c', 'cada aviso tiene su sitio');
  ST.slots(mem, al('d', 'c', 'b', 'a')); ok(ids() === 'd,b,c', 'el nuevo ocupa el sitio del más viejo y los demás no se mueven'); ST.slots(mem, al('d', 'c')); ok(ids() === 'd,,c', 'al quitar uno, los demás no se mueven');
  const K = new ST.KartOrder(), ks = [{ kart: 10, eff: -1, nSes: 1 }, { kart: 2, eff: 0, nSes: 1 }, { kart: 7, eff: 1, nSes: 1 }], o = (by, st) => K.sort(ks, by, st).map(k => k.kart).join();
  ok(o('num', 'x') === '2,7,10', 'por número, siempre igual'); o('pace', 's1'); ks[0].eff = 5; ok(o('pace', 's1') === '10,2,7', 'por ritmo no se mueve durante la sesión'); ok(o('pace', 's2') === '2,7,10', 'y se ordena al empezar la siguiente');
  const L = ST.steadyOrder([{ id: 'a', v: 1.2 }, { id: 'b', v: 1 }, { id: 'c', v: 5 }], ['a', 'b', 'c'], 1).map(x => x.id).join(), L2 = ST.steadyOrder([{ id: 'a', v: 2.5 }, { id: 'b', v: 1 }, { id: 'c', v: 5 }], ['a', 'b', 'c'], 1).map(x => x.id).join();
  ok(L === 'a,b,c' && L2 === 'b,a,c', 'dos equipos casi empatados no se intercambian a cada vuelta');
};
