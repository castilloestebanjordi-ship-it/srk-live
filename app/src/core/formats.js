'use strict';
const { t } = require('./i18n');
// Formatos de carrera. Solo "Open Sprint Osona" está implementado; el resto se muestra como (No disponible).
const OSONA_POINTS = [40, 36, 33, 31, 30, 29, 28, 27, 26, 25, 24, 23, 22, 21, 20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];

// Cada formato es de un modo. Desde el modo sprint solo se eligen formatos sprint, y desde resistencia, los suyos.
// Los de resistencia se distinguen por cómo se reparte el kart en cada parada (end: lo que cambia en el cálculo).
const FORMATS = [
  { id: 'osona_sprint', mode: 'sprint', name: 'Open Sprint Osona (normativa 2026)', available: true, stages: ['Q', 'PF', 'F1', 'F2'], points: OSONA_POINTS, raceLaps: { PF: 12, F1: 12, F2: 12 } },
  { id: 'skc', mode: 'sprint', name: 'SKC (2 qualys puntuables, 2 carreras con parrilla invertida y final por puntos)', available: false },
  { id: 'sprint_clasico', mode: 'sprint', name: 'Sprint convencional (qualy + carrera con parrilla de qualy + 1 o 2 finales)', available: false },
  { id: 'sprint_qualys_mixtas', mode: 'sprint', name: 'Sprint con qualys que puntúan y qualys que no', available: false },
  { id: 'resistencia', mode: 'endurance', name: 'Resistencia por equipos', available: true, end: { assign: 'draw' } },
  { id: 'resistencia_fila', mode: 'endurance', name: 'Resistencia, fila única', available: true, end: { assign: 'draw', cols: 1 } },
  { id: 'resistencia_turno', mode: 'endurance', name: 'Resistencia, columnas por turno', available: true, end: { assign: 'turn' } },
  { id: 'resistencia_bombo', mode: 'endurance', name: 'Resistencia, bombo único', available: true, end: { assign: 'pool' } },
];
const modeOf = id => (FORMATS.find(f => f.id === id) || FORMATS[0]).mode;
const formatsOf = mode => FORMATS.filter(f => f.mode === mode);
// qué formato de resistencia es una configuración, y al revés
const endFormat = e => e && e.assign === 'turn' ? 'resistencia_turno' : e && e.assign === 'pool' ? 'resistencia_bombo' : e && e.cols === 1 ? 'resistencia_fila' : 'resistencia';
const fmtName = id => t('fm_' + id);

// Clasifica una sesión por el título del live timing
function classifySession(titles, mode) {
  const txt = ((titles && (titles.title1 || '')) + ' ' + (titles && (titles.title2 || ''))).toUpperCase()
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  let type = null;
  if (/PRE ?-?FINAL/.test(txt)) type = 'PF';
  else if (/FINAL\s*(1|A|I)\b|\bF1\b/.test(txt)) type = 'F1';
  else if (/FINAL\s*(2|B|II)\b|\bF2\b/.test(txt)) type = 'F2';
  else if (/ENTREN|QUALI|QUALY|CRONO|CLASIF|PRACTIC|TIMED/.test(txt)) type = 'Q';
  else if (/FINAL/.test(txt)) type = 'F1';
  else if (/CARRERA|CURSA|RACE|MANIGA|MANGA|HEAT/.test(txt)) type = 'R';
  if (!type) type = mode === 'r' ? 'R' : 'Q';
  let group = null;
  const g = txt.match(/\b(?:GRUP|GRUPO|GROUP|G)\s*([12])\b/);
  if (g) group = g[1];
  let tier = null;
  if (/GOLD|\bORO\b/.test(txt)) tier = 'gold';
  else if (/SILVER|PLATA|ARGENT/.test(txt)) tier = 'silver';
  let cat = null;
  if (/PROMO|JUNIOR/.test(txt)) cat = 'promo';
  else if (/SENIOR|OPEN 40/.test(txt)) cat = 'senior';
  return { type, group, tier, cat };
}

const STAGE_KEYS = { Q: 'st_q', PF: 'st_pf', F1: 'st_f1', F2: 'st_f2', R: 'st_r' };
const STAGE_NAMES = { Q: 'Entrenos', PF: 'Prefinal', F1: 'Final 1', F2: 'Final 2', R: 'Carrera' };

function stageName(type) { return STAGE_KEYS[type] ? t(STAGE_KEYS[type]) : type; }
function sessionLabel(c) {
  let s = stageName(c.type);
  if (c.tier) s += ' ' + (c.tier === 'gold' ? 'Gold' : 'Silver');
  if (c.group && !c.tier) s += ' · ' + t('group_word') + ' ' + c.group;
  return s;
}

// Gold/Silver tras la Prefinal: mitad de arriba de cada grupo (comprobado con la 4.ª prueba de 2026:
// grupo de 14 → 7 a Gold, grupo de 16 → 8 a Gold). Si es impar, el del medio va a Gold.
function goldCount(nGroup) { return Math.ceil(nGroup / 2); }

function pointsFor(pos, fmt) {
  const p = (fmt && fmt.points) || OSONA_POINTS;
  return pos >= 1 && pos <= p.length ? p[pos - 1] : 0;
}

// Parrilla Final 1 con dos grupos: P1 de cada grupo (el de mejor tiempo delante), luego P2... (art. 14.7)
function interleaveGrid(groupResults) { // groupResults: [[{key, best}], [...]] ordenados por posición
  const out = [];
  const maxN = Math.max(...groupResults.map(g => g.length));
  for (let i = 0; i < maxN; i++) {
    const row = groupResults.map(g => g[i]).filter(Boolean).sort((a, b) => (a.best || 999) - (b.best || 999));
    out.push(...row);
  }
  return out;
}

module.exports = { FORMATS, modeOf, formatsOf, endFormat, fmtName, OSONA_POINTS, classifySession, sessionLabel, stageName, goldCount, pointsFor, interleaveGrid, STAGE_NAMES };
