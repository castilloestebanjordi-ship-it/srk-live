'use strict';
// Calibración con los datos del propio evento: ¿cuánto cuesta de verdad salir una posición más atrás
// en este circuito, y cuánto ruido tiene una carrera? Antes eran dos números fijos (0,22 s y 1,2 s).
// Ahora se aprenden de las carreras ya terminadas y se van afinando; si no hay datos, se usa el valor de siempre.
// Esto NO guarda nada de los karts: es una propiedad del trazado y de las salidas, no de las caretas.
const { DEF } = require('./projection');

const PRIOR = { gridCost: DEF.gridCost, raceSd: DEF.raceSd, lam: 6 };

function median(a) { if (!a.length) return null; const b = a.slice().sort((x, y) => x - y); const i = b.length >> 1; return b.length % 2 ? b[i] : (b[i - 1] + b[i]) / 2; }

// races: [{laps, rows:[{key, pace, grid, gap}]}]   pace = s/vuelta del modelo, gap = s al líder al final
function calibrate(races, prior) {
  const p = Object.assign({}, PRIOR, prior || {});
  let num = 0, den = 0; const resid = [];
  let used = 0;
  for (const race of races || []) {
    const rows = (race.rows || []).filter(r => r.gap != null && r.pace != null && r.grid != null);
    if (rows.length < 5) continue;
    const lead = rows.reduce((a, b) => (a.gap <= b.gap ? a : b));
    const laps = Math.max(1, race.laps || DEF.laps);
    const pts = rows.filter(r => r !== lead).map(r => ({
      y: r.gap - lead.gap - (r.pace - lead.pace) * laps,
      x: (r.grid - lead.grid),
    })).filter(z => z.x > 0 && Math.abs(z.y) < 25);
    if (pts.length < 4) continue;
    used++;
    for (const z of pts) { num += z.y * z.x; den += z.x * z.x; }
  }
  const gridCost = Math.min(0.8, Math.max(0.03, (num + p.lam * p.gridCost) / (den + p.lam)));   // mínimos cuadrados con el valor de siempre como prior
  // ruido: dispersión de lo que el modelo no explica
  for (const race of races || []) {
    const rows = (race.rows || []).filter(r => r.gap != null && r.pace != null && r.grid != null);
    if (rows.length < 5) continue;
    const lead = rows.reduce((a, b) => (a.gap <= b.gap ? a : b));
    const laps = Math.max(1, race.laps || DEF.laps);
    for (const r of rows) {
      if (r === lead) continue;
      const e = (r.gap - lead.gap) - (r.pace - lead.pace) * laps - gridCost * (r.grid - lead.grid);
      if (Math.abs(e) < 25) resid.push(Math.abs(e));
    }
  }
  const mad = median(resid);
  const raceSd = mad == null ? p.raceSd : Math.min(4, Math.max(0.2, (mad * 1.4826 + p.raceSd) / 2));
  return { gridCost: +gridCost.toFixed(3), raceSd: +raceSd.toFixed(3), races: used, n: resid.length, fromData: used > 0 };
}

module.exports = { calibrate, PRIOR };
