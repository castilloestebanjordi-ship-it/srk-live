'use strict';
// Banco de pruebas de la lectura de karts en un evento sprint (tipo Osona/Vic) con verdad conocida.
// - pilotos con nivel conocido a medias (clasificación con ruido)
// - karts con efecto en seco y en mojado (parecidos pero no iguales)
// - algunos karts CAMBIAN a mitad de evento (motor, neumáticos…)
// - una sesión en mojado (la prefinal) opcional
// Mide, después de cada sesión: precisión de las etiquetas (¿es de verdad bueno/malo?) y si se ve a los claros.
const { EventModel } = require('../src/core/model');
const { mulberry, randn } = require('../src/core/predictor');
const { driverKey } = require('../src/core/names');

function scenario(seed, o) {
  o = Object.assign({ nKarts: 18, nDrv: 34, wet: true, drift: true, base: 61 }, o || {});
  const rng = mulberry(seed);
  const K = [...Array(o.nKarts).keys()].map(i => i + 1);
  const dry = {}, wet = {};
  for (const k of K) { dry[k] = 0.22 * randn(rng); wet[k] = 0.6 * dry[k] + 0.25 * randn(rng); }
  // un par de karts claramente buenos y malos
  dry[K[2]] = -0.50; dry[K[7]] = -0.38; dry[K[11]] = 0.55; dry[K[15]] = 0.42; dry[K[4]] = -0.40;
  // karts que cambian tras la prefinal (p. ej. el bueno en mojado que luego cae)
  const changes = o.drift ? [[K[4], +0.55], [K[9], -0.35]] : [];
  const NOM = ['GARCIA', 'MARTINEZ', 'LOPEZ', 'SANCHEZ', 'PEREZ', 'GOMEZ', 'MARTIN', 'JIMENEZ', 'RUIZ', 'HERNANDEZ', 'DIAZ', 'MORENO', 'ALVAREZ', 'MUNOZ', 'ROMERO', 'ALONSO', 'GUTIERREZ', 'NAVARRO', 'TORRES', 'DOMINGUEZ'];
  const PIL = ['MARC', 'POL', 'JAN', 'ARNAU', 'ORIOL', 'BIEL', 'NIL', 'PAU', 'ERIC', 'ALEX'];
  const drv = [...Array(o.nDrv).keys()].map(i => ({ name: PIL[i % 10] + ' ' + NOM[(i + Math.floor(i / 10) * 3) % 20] + ' ' + NOM[(i * 7 + 3) % 20], true: 0.9 * randn(rng) }));
  const lv = {}; drv.forEach(x => { lv[driverKey(x.name)] = (x.true + 0.4 * randn(rng)) / o.base * 100; });
  const ranking = { byKey: Object.fromEntries(drv.map(x => [driverKey(x.name), true])), data: { pilots: drv.map(x => ({ key: driverKey(x.name) })) }, get: d => lv[d] != null ? { lvl: lv[d], carreras: 6, puesto: 1 } : null, quantileLvl: () => 1.0 };
  const half = Math.ceil(drv.length / 2), groups = [drv.slice(0, half), drv.slice(half)];
  const sessions = [];
  const draw = g => { const ks = K.slice().sort(() => rng() - 0.5); g.forEach((d, i) => d.kart = ks[i % ks.length]); };
  const run = (title, mode, g, laps, isWet, after) => {
    const ss = { key: 's' + sessions.length, title, mode, wet: isWet, laps: [], after };
    for (const d of g) {
      const ke = (isWet ? wet : dry)[d.kart] + (after ? (changes.find(c => c[0] === d.kart) || [0, 0])[1] : 0);
      for (let l = 1; l <= laps; l++) {
        let t = o.base * (isWet ? 1.12 : 1) + d.true + ke + 0.20 * randn(rng) + Math.max(0, 0.30 * randn(rng));
        if (l === 1) t += mode === 'r' ? 2.5 : 4;
        if (mode === 'r' && rng() < 0.05) t += 1.5 + 2 * rng();
        ss.laps.push({ driver: d.name, kart: d.kart, time: t, lap: l });
      }
    }
    sessions.push(ss);
  };
  groups.forEach(draw);
  groups.forEach((g, i) => run('G' + (i + 1) + ' QUALY', 'p', g, 7, false, false));
  groups.forEach((g, i) => run('G' + (i + 1) + ' PREFINAL', 'r', g, 12, o.wet, false));
  const all = drv.slice().sort(() => rng() - 0.5), gold = all.slice(0, half), silver = all.slice(half);
  [gold, silver].forEach(draw);
  run('GOLD FINAL 1', 'r', gold, 12, false, true); run('SILVER FINAL 1', 'r', silver, 12, false, true);
  [gold, silver].forEach(g => g.forEach(d => d.kart = (d.kart % o.nKarts) + 1));
  run('GOLD FINAL 2', 'r', gold, 12, false, true); run('SILVER FINAL 2', 'r', silver, 12, false, true);
  // efecto real del kart AHORA (en seco, tras los cambios)
  const now = k => dry[k] + ((changes.find(c => c[0] === k) || [0, 0])[1]);
  return { sessions, ranking, now, nowBefore: k => dry[k], K, o };
}

function evaluate(nSeeds, o, modelOpts) {
  const tot = { lab: 0, bad: 0, clear: 0, found: 0, n: 0, perSes: [] };
  for (let s = 1; s <= nSeeds; s++) {
    const sc = scenario(s * 7919, o);
    const M = new EventModel(sc.ranking, modelOpts);
    sc.sessions.forEach((ss, i) => {
      M.addSession({ key: ss.key, title: ss.title, mode: ss.mode });
      for (const l of ss.laps) M.addLap(ss.key, l);
      M.dirty = true;
      const r = M.fit();
      // verdad que importa en este momento: lo que va a rendir el kart en la próxima sesión
      const nxt = sc.sessions[i + 1];
      const truth = k => (nxt && !nxt.after ? sc.nowBefore(k) : sc.now(k));
      const lab = r.karts.filter(k => k.label);
      const wrong = lab.filter(k => (k.label === 'avion' ? truth(k.kart) > -0.10 : truth(k.kart) < 0.10));
      const clear = sc.K.filter(k => Math.abs(truth(k)) >= 0.35);
      const found = clear.filter(k => { const x = r.kartMap[String(k)]; return x && x.label === (truth(k) < 0 ? 'avion' : 'pote'); });
      const ps = tot.perSes[i] = tot.perSes[i] || { lab: 0, bad: 0, clear: 0, found: 0, maxSide: 0 };
      ps.lab += lab.length; ps.bad += wrong.length; ps.clear += clear.length; ps.found += found.length;
      ps.maxSide = Math.max(ps.maxSide, lab.filter(k => k.label === 'avion').length, lab.filter(k => k.label === 'pote').length);
      tot.lab += lab.length; tot.bad += wrong.length; tot.clear += clear.length; tot.found += found.length;
      // el kart que era avión y cae tras la prefinal: ¿se sigue marcando avión al final?
      if (i === sc.sessions.length - 1 && o.drift) { const x = r.kartMap[String(sc.K[4])]; tot.stale = (tot.stale || 0) + (x && x.label === 'avion' ? 1 : 0); tot.staleN = (tot.staleN || 0) + 1; }
    });
  }
  return tot;
}

if (require.main === module) {
  const N = +(process.argv[2] || 12);
  for (const [name, o] of [['seco, sin cambios', { wet: false, drift: false }], ['prefinal en mojado', { wet: true, drift: false }], ['mojado + karts que cambian', { wet: true, drift: true }]]) {
    const t = evaluate(N, o);
    console.log(`${name.padEnd(28)} etiquetas ${t.lab}  falsas ${t.bad} (${(100 * t.bad / Math.max(1, t.lab)).toFixed(1)} %)  claros vistos ${t.found}/${t.clear}` + (t.staleN ? `  kart que cayó y sigue como avión: ${t.stale}/${t.staleN}` : ''));
    console.log('   por sesión (falsas/etiquetas, máx. por lado):', t.perSes.map(p => `${p.bad}/${p.lab} m${p.maxSide}`).join('  '));
  }
}
module.exports = { scenario, evaluate };
