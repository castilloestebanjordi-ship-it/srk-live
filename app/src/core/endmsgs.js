'use strict';
// Una resistencia entera como la mandaría el live timing de Apex: entrenos con el número pintado, y carrera con
// dorsales, paradas, pilotos y cuenta atrás. Sirve para la demo y para las pruebas (también con cortes).
const { simulateEndurance } = require('./endsim');
const { fmtLap } = require('./parse');

const NAMES = ['Soul Racing Kart', 'Los Tardones', 'Apex Hunters', 'Box Box Box', 'La Penúltima', 'Curva Uno', 'Doble Embrague', 'Kart Attack', 'Sin Frenos', 'Los del Paddock', 'Vuelta Rápida', 'Goma Quemada', 'Equipo Bandera', 'Pole Dancers', 'Última Curva', 'Tracción Total', 'Rueda a Rueda', 'Los Pianos', 'Chicane Club', 'Stint Largo'];
const FIRST = ['Jordi', 'Marc', 'Laia', 'Pol', 'Nil', 'Aina', 'Biel', 'Júlia', 'Arnau', 'Carla', 'Oriol', 'Marta', 'Àlex', 'Iker', 'Noa', 'Hugo', 'Leo', 'Sara', 'Dani', 'Irene', 'Pau', 'Clara', 'Toni', 'Eva', 'Víctor'];
const LAST = ['Vidal', 'Serra', 'Puig', 'Roca', 'Soler', 'Ferrer', 'Mas', 'Costa', 'Pons', 'Riera', 'Bosch', 'Camps', 'Font', 'Prat', 'Sala', 'Torres', 'Navarro', 'Molina'];
const mmss = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

// opts: los de simulateEndurance + {practice: bool, seed, numbers}
function buildEndurance(opts) {
  const o = Object.assign({ seed: 4, teams: 15, karts: 21, cols: 3, hours: 4, lap: 52, stops: 5, kartSd: 0.27, driverSd: 0.22, teamSd: 0.25, practice: true }, opts || {});
  const sim = simulateEndurance(o), msgs = [], t0 = sim.t0;
  const num = i => String((o.numbers && o.numbers[i]) || [7, 12, 3, 21, 29, 5, 18, 33, 44, 9, 27, 13, 16, 8, 31, 50, 61, 72, 83, 94][i] || 100 + i);
  const drvName = {}; let c = o.seed * 7;
  for (const tm of sim.teams) tm.drv.forEach(d => { drvName[d.name] = (FIRST[c % FIRST.length] + ' ' + LAST[(c * 5 + 3) % LAST.length]).toUpperCase(); c += 3; });
  const head = '<tr data-id="r0" class="head"><td data-id="c1" data-type="sta"></td><td data-id="c2" data-type="rk">Clasif.</td><td data-id="c3" data-type="no">Kart</td><td data-id="c4" data-type="dr">Equipo</td><td data-id="c5" data-type="llp">Última</td><td data-id="c6" data-type="blp">Mejor</td><td data-id="c7" data-type="gap">Gap</td><td data-id="c8" data-type="tlp">Vueltas</td><td data-id="c9" data-type="otr">En pista</td><td data-id="c10" data-type="pit">Pits</td></tr>';
  // entrenos: cada kart con su número pintado, pilotos sueltos
  if (o.practice) {
    const pt = t0 - 75 * 60e3; let h = head.replace('Equipo', 'Piloto');
    const n = Math.min(o.karts, 18), rows = Array.from({ length: n }, (_, k) => ({ rid: 'r' + (500 + k), kart: k, no: k + 1, tm: sim.teams[k % sim.teams.length] }));
    rows.forEach((r, i) => { r.d = r.tm.drv[i % 3]; h += `<tr data-id="${r.rid}" data-pos="${i + 1}"><td data-id="${r.rid}c1" class="sr"></td><td data-id="${r.rid}c2">${i + 1}</td><td data-id="${r.rid}c3">${r.no}</td><td data-id="${r.rid}c4" class="dr">${drvName[r.d.name]}</td><td data-id="${r.rid}c5"></td><td data-id="${r.rid}c6"></td><td data-id="${r.rid}c7"></td><td data-id="${r.rid}c8"></td><td data-id="${r.rid}c9"></td><td data-id="${r.rid}c10"></td></tr>`; });
    msgs.push([pt, `init|p|\ntitle1||${o.hours} HORAS SRK\ntitle2||Entrenos libres\ndyn1|countdown|1200000\ngrid||<tbody>${h}</tbody>\nlight|lg|\n`]);
    let s = o.seed * 991; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (const r of rows) { let t = pt + rnd() * 40e3, b = 1e9; for (let k = 1; k <= 14; k++) { const L = o.lap + r.d.lvl + sim.q[r.kart] + 0.3 * rnd() + (rnd() < 0.08 ? 1.5 : 0) + (k < 3 ? 0.8 : 0); t += L * 1000; b = Math.min(b, L); msgs.push([t, `${r.rid}c5|tn|${fmtLap(L)}\n${r.rid}c6|ib|${fmtLap(b)}\n${r.rid}c8|in|${k}\n`]); } }
  }
  // carrera
  const S = sim.teams.map((tm, i) => ({ rid: 'r' + (100 + i), no: num(i), name: NAMES[i % NAMES.length], id: tm.id, laps: 0, last: '', best: 1e9, tot: 0, pits: 0, sta: 'sr', drv: null, out: t0, at: t0, shown: '', hist: { 0: t0 } }));
  const byId = {}; S.forEach(x => { byId[x.id] = x; });
  const order = () => S.slice().sort((a, b) => b.laps - a.laps || a.at - b.at);
  // como Apex: el líder pone «Vuelta N», el primero de cada grupo de doblados «N Vueltas» y los demás los
  // segundos con el primero de su grupo, medidos al pasar por meta en la misma vuelta
  const gaps = ord => {
    const out = {}, L0 = ord[0]; let grp = 0, ref = L0;
    ord.forEach((x, i) => {
      if (!i) { out[x.rid] = 'Vuelta ' + x.laps; return; }
      let d = 0; while (L0.hist[x.laps + d + 1] && L0.hist[x.laps + d + 1] <= x.at) d++;
      if (d > grp) { grp = d; ref = x; out[x.rid] = d + (d === 1 ? ' Vuelta' : ' Vueltas'); return; }
      const h = ref.hist[x.laps]; out[x.rid] = h ? Math.max(0, (x.at - h) / 1000).toFixed(3) : '';
    });
    return out;
  };
  const grid = ts => { const ord = order(), g = gaps(ord); return '<tbody>' + head + ord.map((x, i) => `<tr data-id="${x.rid}" data-pos="${i + 1}"><td data-id="${x.rid}c1" class="${x.sta}"></td><td data-id="${x.rid}c2" class="rk">${i + 1}</td><td data-id="${x.rid}c3" class="no">${x.no}</td><td data-id="${x.rid}c4" class="dr">${x.name}</td><td data-id="${x.rid}c5" class="tn">${x.last}</td><td data-id="${x.rid}c6" class="ib">${x.best < 1e8 ? fmtLap(x.best) : ''}</td><td data-id="${x.rid}c7" class="in">${x.laps ? g[x.rid] : ''}</td><td data-id="${x.rid}c8" class="in">${x.laps || ''}</td><td data-id="${x.rid}c9" class="in">${x.sta === 'si' ? '' : mmss((ts - x.out) / 1000)}</td><td data-id="${x.rid}c10" class="in">${x.pits || ''}</td></tr>`).join('') + '</tbody>'; };
  const init = ts => `init|r|\ntitle1||${o.hours} HORAS SRK\ntitle2||Carrera\ndyn1|countdown|${Math.max(0, sim.end - ts)}\ngrid||${grid(ts)}\nlight|lg|\n`;
  const cuts = (o.cuts || []).map(([a, b]) => [t0 + a * 60e3, t0 + b * 60e3]);
  msgs.push([t0 - 20e3, init(t0).replace('light|lg|\n', '')]); msgs.push([t0, `dyn1|countdown|${sim.end - t0}\nlight|lg|\n`]);
  let k = 0, wasCut = null;
  for (const e of sim.ev) {
    if (e.type === 'start') continue;
    const x = byId[e.team], cut = cuts.find(q => e.ts >= q[0] && e.ts < q[1]); let m = '';
    if (e.type === 'lap') {
      x.laps++; x.at = e.ts; x.hist[x.laps] = e.ts; x.last = fmtLap(e.t); const nb = e.t < x.best; if (nb) x.best = e.t; x.drv = e.driver;
      m = `${x.rid}c4|drteam|${drvName[e.driver]} [${mmss((e.ts - x.out) / 1000)}]\n${x.rid}c5|${nb ? 'ti' : 'tn'}|${x.last}\n${nb ? `${x.rid}c6|ib|${x.last}\n` : ''}${x.rid}c8|in|${x.laps}\n`;
      if (x.sta !== 'sr') { x.sta = 'sr'; m += `${x.rid}c1|sr|\n`; }
      const ord = order(), g = gaps(ord), i = ord.indexOf(x); if (x.shown !== i) { m += ord.map((y, p) => { if (y.shown === p) return ''; y.shown = p; return `${y.rid}c2||${p + 1}\n${y.rid}|#|${p + 1}\n`; }).join(''); }
      for (const y of ord) if (y.laps && y.gapS !== g[y.rid]) { y.gapS = g[y.rid]; m += `${y.rid}c7|in|${g[y.rid]}\n`; }
      if (++k % 12 === 0) m += `dyn1|countdown|${Math.max(0, sim.end - e.ts)}\n${x.rid}c4|dr|${x.name}\n${x.rid}c4|drteam|${drvName[e.driver]} [${mmss((e.ts - x.out) / 1000)}]\n`;
    } else if (e.type === 'pitIn') { x.pits++; x.sta = 'si'; m = `${x.rid}c1|si|\n${x.rid}c10|in|${x.pits}\n`; }
    else if (e.type === 'pitOut') { x.sta = 'so'; x.out = e.ts; m = `${x.rid}c1|so|\n`; }
    if (cut) { wasCut = cut; continue; }
    if (wasCut) { msgs.push([wasCut[1], init(wasCut[1])]); wasCut = null; }
    msgs.push([e.ts, m]);
  }
  msgs.push([sim.end + 1000, 'dyn1|countdown|0\nlight|lf|\n']);
  msgs.sort((a, b) => a[0] - b[0]);
  return { msgs, sim, t0, end: sim.end, teams: S.map(x => ({ id: x.no, simId: x.id, name: x.name })), cfg: { nKarts: o.karts, cols: o.cols, rows: Math.ceil((o.karts - o.teams) / o.cols), pitMin: o.pit || 90, stintMin: o.stintMin || 15, stintMax: o.stintMax || 45, stops: o.stops, assign: o.assign || 'draw', noRepeat: !!o.noRepeat } };
}
module.exports = { buildEndurance };
