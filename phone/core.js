'use strict';
// SRK Live — motor compartido (generado por tools/build-phone.mjs; no se edita a mano).
(function () {
const mods = {}, cache = {};
function req(name) {
  const key = String(name).replace(/^\.\//, '').replace(/\.js$/, '');
  if (cache[key]) return cache[key].exports;
  const mk = mods[key];
  if (!mk) throw new Error('módulo desconocido: ' + name);
  const m = { exports: {} };
  cache[key] = m;
  mk(m, m.exports, req);
  return m.exports;
}
mods['events'] = function (module, exports, require) {
// 'events' de Node, lo justo para el navegador
function EventEmitter() { this._ev = {}; }
EventEmitter.prototype.on = function (k, f) { (this._ev[k] = this._ev[k] || []).push(f); return this; };
EventEmitter.prototype.once = function (k, f) { const g = (...a) => { this.off(k, g); f(...a); }; return this.on(k, g); };
EventEmitter.prototype.off = function (k, f) { this._ev[k] = (this._ev[k] || []).filter(x => x !== f); return this; };
EventEmitter.prototype.removeAllListeners = function (k) { if (k) delete this._ev[k]; else this._ev = {}; return this; };
EventEmitter.prototype.emit = function (k, ...a) { (this._ev[k] || []).slice().forEach(f => { try { f(...a); } catch (e) { console.error(e); } }); return this; };
module.exports = EventEmitter;
module.exports.EventEmitter = EventEmitter;
};
mods["parse"] = function (module, exports, require) {
'use strict';
// Un único sitio para leer los tiempos que manda Apex Timing.
// El live timing no siempre usa el mismo formato: "1:01.234", "1:01.23", "61.234", "61,23", "+0.350", "1 Lap", "5 Volta".
function clean(s) {
  return String(s == null ? '' : s).replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/\u00a0/g, ' ').trim();
}
// Tiempo de vuelta en segundos (null si no es un tiempo)
function parseTime(s) {
  s = clean(s).replace(/^\+/, '');
  if (!s) return null;
  const m = s.match(/^(?:(\d{1,2}):)?(\d{1,3})[.,](\d{1,3})$/);
  if (!m) return null;
  const dec = (m[3] + '00').slice(0, 3);
  const t = (m[1] ? +m[1] * 60 : 0) + +m[2] + +dec / 1000;
  return t > 0 && t < 3600 ? t : null;
}
// Diferencia con el de delante: null si son vueltas ("1 Lap", "2 voltes") o no hay dato
function parseGap(s) {
  const t = clean(s);
  if (!t || t === '-' || t === '--') return null;
  if (/vuelta|vueltas|lap|laps|tour|volta|voltes|runde/i.test(t)) return null;
  if (/^\d{1,2}$/.test(t)) return null;              // "1" suelto suele ser una vuelta de diferencia
  return parseTime(t);
}
// Número de kart (puede venir con letras en algunos circuitos)
function parseKart(v) {
  const t = clean(v);
  if (!t) return null;
  const n = parseInt(t, 10);
  return isNaN(n) ? t : n;
}
function fmtLap(t, dec) {
  if (t == null || isNaN(t)) return '';
  const d = dec == null ? 3 : dec;
  const m = Math.floor(t / 60), s = t - m * 60;
  return (m ? m + ':' + (s < 10 ? '0' : '') : '') + s.toFixed(d);
}
module.exports = { clean, parseTime, parseGap, parseKart, fmtLap };

};
mods["names"] = function (module, exports, require) {
'use strict';
// Nombres de piloto: quién es quién.
// Un mismo piloto sale escrito de muchas formas («CASTILLO ESTEBAN, JORDI», «Jordi Castillo», una errata) y dos
// pilotos distintos pueden parecerse mucho («Jordi García Sandoval» y «Jordi García López»). Confundirlos estropea la
// clasificación, así que ante la duda NO se juntan.
const seen = new Map();
function norm(s) {
  s = String(s || ''); let r = seen.get(s); if (r === undefined) { if (seen.size > 4000) seen.clear(); seen.set(s, r = norm0(s)); } return r;
}
function norm0(s) {
  return s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
    .replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
}
const ALIAS = { 'ERIC GARCIA': 'ERIC GARCIA SANCHEZ', 'NOE TORELLO': 'NOE TORELLO MOREL', 'IAN REVERTE': 'IAN REVERTE BARCELO', 'LLAN SZEKELY': 'ILAN SZEKELY' };
// segundos nombres de pila: «Juan Carlos Rodríguez» no es «Juan Carlos» a secas
const SECOND = new Set('LUIS CARLOS MIGUEL ANGEL MANUEL ANTONIO JOSE JUAN JOAN MARIA PAU MARC DAVID ALEJANDRO VICENTE FELIPE JAVIER RAMON IGNACIO PABLO FRANCISCO ENRIQUE ALBERTO EDUARD JOSEP JORDI JUNIOR JESUS ANDRES DANIEL FERNANDO RAFAEL PEDRO SANTIAGO LLUIS CARLES MIQUEL XAVIER'.split(' '));
const PART = new Set(['DE', 'DEL', 'LA', 'LAS', 'LOS', 'DA', 'DI', 'DOS', 'VAN', 'VON', 'EL', 'I', 'Y']);
const strip = toks => toks.filter(t => !PART.has(t));
// clave de piloto: nombre + primer apellido, sin acentos
function driverKey(name) {
  let n = norm(name);
  n = ALIAS[n] || n;
  const t = n.split(' ');
  if (t.length < 2) return n;
  let k = 2;
  if (t.length >= 3 && SECOND.has(t[1])) k = 3;
  while (k < t.length && PART.has(t[k - 1])) k++;
  return t.slice(0, k).join(' ');
}
// nombres genéricos de alquiler ("KART 12", "PILOTO 3") no identifican a nadie
function isGeneric(name) {
  return /^(KART|PILOT|PILOTO|DRIVER|EQUIPE|TEAM)\s*\d+$/i.test(String(name || '').trim()) || !String(name || '').trim();
}
function titleCase(s) {
  return String(s || '').toLowerCase().replace(/(^|[\s\-'])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
}
// ¿se diferencian en una sola letra (una de más, de menos, cambiada o dos cruzadas)?
function oneOff(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  let x = a.length - 1, y = b.length - 1; while (x >= i && y >= i && a[x] === b[y]) { x--; y--; }
  if (x - i <= 0 && y - i <= 0) return true;                                                   // cambiada, sobra o falta
  return a.length === b.length && x - i === 1 && y - i === 1 && a[i] === b[y] && a[x] === b[i];   // cruzadas
}
const letters = s => s.split('').sort().join('');
// nombres de pila habituales: para saber si «GARCIA RAUL» va al revés
const GIVEN = new Set(('AARON ADAM ADRIA ADRIAN AGUSTI AIMAR AITOR ALAN ALBA ALBERT ALBERTO ALEIX ALEJANDRO ALEX ALFONSO ALFRED ALICIA ALVARO AMADOR ANDREA ANDRES ANDREU ANGEL ANGELO ANNA ANTONI ANTONIO ARNAU ARON ARTUR AXEL BERNARDO BERNAT BIEL BLAI BORJA BRU BRUNO CARLES CARLOS CARLA CESAR CHRISTIAN CLAUDIA CRISTIAN CRISTINA CRISTOBAL DANI DANIEL DAVI DAVID DELFIN DENIS DENNIS DIDAC DIEGO EDGAR EDU EDUARD EDUARDO ELOI EMILIO ENRIC ENRICO ENRIQUE ERIC ERIK ESTEVE EVA EZEQUIEL FELIPE FELIX FERNANDO FERRAN FRAN FRANCESC FRANCISCO GABRIEL GAEL GERARD GERMAN GONZALO GORKA GUERAU GUILLEM GUILLERMO GUSTAVO HECTOR HUC HUGO IAN IGNACIO IGNASI IKER ILAN ILAI IMAD ISAAC ISMAEL IU IVAN IZAN JAIME JAN JAUME JAVI JAVIER JEREMY JESUS JOAN JOAQUIN JOEL JOHN JONATHAN JORDI JORGE JOSE JOSEP JUAN JUANPE JUDIT JULI JULIA JULIAN JULIO KEVIN KILIAN LAIA LAURA LEO LEONEL LLUC LLUIS LOLO LUCAS LUIS MAGI MANEL MANU MANUEL MARC MARCAL MARCEL MARCO MARCOS MARIA MARINA MARIO MARK MARTA MATEU MAX MAXI MIGUEL MIQUEL MIREIA NACHO NEIL NICO NICOLAS NIL NOA NOAH NOE NURIA OCTAVI ORGES ORIOL OSCAR OT PABLO PACO PAOLA PAU PAUL PAULA PEDRO PEP PERE PETER PLACIDO POL QUIM RAFA RAFAEL RAMON RAUL RICARD RICARDO ROBERT ROBERTO ROC ROGER RUBEN SALVADOR SAMUEL SANTI SANTIAGO SARA SEBAS SEBASTIAN SERGI SERGIO SILVIA SONIA TONI TXEMA UNAI VALERIO VICENTE VICTOR VICTORIA XAVI XAVIER YAEL YERAY').split(' '));
// apellidos corrientes: si los dos lo son, una letra de diferencia no es una errata (González y Gonzálvez)
const COMMON = new Set(('ALONSO ALVAREZ ARAGON BLANCO BOSCH CABALLERO CANO CASTILLO CASTRO COMAS CORTES CRUZ DELGADO DIAZ DIEZ DOMINGO DOMINGUEZ ESTEBAN ESTEVE FERNANDEZ FERRER FERRE FLORES FONT GALLEGO GALLEGOS GARCIA GARRIDO GIMENEZ GOMEZ GONZALEZ GONZALVEZ GUERRERO GUTIERREZ HERNANDEZ HERNANDO HERRERA HERRERO IBANEZ IBARRA IGLESIAS JIMENEZ LEON LOPEZ LORENTE LLORENTE LOZANO MARIN MARTI MARTIN MARTINEZ MARTINES MEDINA MENDEZ MENDOZA MOLINA MOLINER MONTERO MORALES MORAN MORENO MUNOZ NAVARRO NUNEZ ORTEGA ORTIZ PARRA PASCUAL PASTOR PENA PEREZ PEREIRA PERERA PRIETO PUIG RAMIREZ RAMOS RAMON REYES RIBAS RIVAS RIBERA RIVERA RODRIGUEZ ROCA ROMERO ROSELL ROSSELL RUBIO RUIZ RUEDA SALAS SALA SANCHEZ SANCHIS SANTANA SANTIAGO SANTOS SANZ SERRANO SERRANO SERRA SOLER SOLE SUAREZ TOMAS TORRES TORRE VALLS VARGAS VAZQUEZ VEGA VELASCO VIDAL VILA VILLA').split(' '));
// las dos formas de leer un nombre: «Jordi Castillo Esteban» y «Castillo Esteban Jordi»
function orders(t) {
  const out = [t], L = t[t.length - 1];
  if (GIVEN.has(L) && !(GIVEN.has(t[0]) && !SECOND.has(L) && t.length === 2)) {
    out.push([L].concat(t.slice(0, -1)));
    if (t.length >= 3 && SECOND.has(L) && GIVEN.has(t[t.length - 2])) out.push(t.slice(-2).concat(t.slice(0, -2)));
  }
  return out;
}
const starts = (s, l) => s.every((x, i) => l[i] === x);
// Cuánto se parecen dos nombres: 3 = los mismos, 2 = uno es el otro sin el segundo apellido, 1 = errata clara, 0 = otra persona
function sameName(A, B) {
  const a = strip(A), b = strip(B);
  if (a.length < 2 || b.length < 2) return 0;
  const sa = new Set(a), sb = new Set(b);
  if (a.length === b.length && a.every(t => sb.has(t)) && b.every(t => sa.has(t))) return 3;
  const [s, l] = a.length <= b.length ? [a, b] : [b, a], os = orders(s), ol = orders(l);
  // «Raúl García» no es «Raúl Asensio García»: tiene que llevar el PRIMER apellido
  if (s.length < l.length) for (const x of os) for (const y of ol) if (starts(x, y)) return 2;
  let best = 0;
  for (const x of os) for (const y of ol) {
    const bad = []; for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) bad.push(i);
    if (bad.length !== 1) continue;
    const i = bad[0], m = x[i], t = y[i];
    if (i > 0 && (m.length === 1 || t.length === 1)) { if (m[0] === t[0]) best = 1; continue; }        // «Ignat K»
    const near = oneOff(m, t) || (m.length >= 6 && m.length === t.length && letters(m) === letters(t));
    if (!near) continue;
    // en un apellido basta que coincida todo lo demás; en el nombre de pila hacen falta los dos apellidos iguales
    // y que no sean dos nombres de verdad (Sergi y Sergio, Eric y Erik son personas distintas)
    if (i === 0 ? x.length >= 3 && m.length >= 4 && !(GIVEN.has(m) && GIVEN.has(t)) : Math.min(m.length, t.length) >= 6 && !(COMMON.has(m) && COMMON.has(t))) best = 1;
  }
  return best;
}
// Busca a un piloto en una lista [{key, toks}]. Devuelve {key} o {ambiguous:true} o null.
// clash(key): true si no puede ser él (p. ej. ya ha corrido esa misma sesión con otro nombre)
function findPerson(name, idx, clash) {
  const toks = norm(name).split(' ').filter(Boolean); let best = 0, hits = [];
  for (const e of idx) {
    const v = sameName(toks, e.toks); if (!v || (clash && clash(e.key))) continue;
    if (v > best) { best = v; hits = [e]; } else if (v === best) hits.push(e);
  }
  const keys = [...new Set(hits.map(h => h.key))];
  return keys.length === 1 ? { key: keys[0], level: best } : keys.length ? { ambiguous: true, level: best } : null;
}
// Resolver de claves: reconoce "CASTILLO ESTEBAN, JORDI" o "Jordi Castillo" como el mismo piloto de la clasificación
function makeKeyResolver(ranking) {
  const idx = [];
  if (ranking) for (const p of ranking.data.pilots) for (const n of [p.piloto || p.key].concat(p.alias || [])) idx.push({ key: p.key, toks: norm(n).split(' ') });
  const cache = {};
  return function keyOf(name) {
    if (isGeneric(name)) return null;
    const n = norm(name); if (cache[n]) return cache[n];
    const f = findPerson(ALIAS[n] || n, idx);
    let k = f && f.key;
    // no está: su clave es la suya, sin pisar la de otro que se llame casi igual
    if (!k) { k = driverKey(n); if (ranking && ranking.byKey[k]) k = n; }
    cache[n] = k; return k;
  };
}
module.exports = { norm, driverKey, isGeneric, titleCase, makeKeyResolver, sameName, findPerson, oneOff };

};
mods["linalg"] = function (module, exports, require) {
'use strict';
// Álgebra lineal mínima: resolver sistemas simétricos definidos positivos (Cholesky) y diagonal de la inversa.
function cholesky(A, n) {
  const L = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let s = A[i * n + j];
      for (let k = 0; k < j; k++) s -= L[i * n + k] * L[j * n + k];
      if (i === j) L[i * n + i] = Math.sqrt(Math.max(s, 1e-12));
      else L[i * n + j] = s / L[j * n + j];
    }
  }
  return L;
}
function cholSolve(L, n, b) {
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i * n + k] * y[k]; y[i] = s / L[i * n + i]; }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < n; k++) s -= L[k * n + i] * x[k]; x[i] = s / L[i * n + i]; }
  return x;
}
// diagonal de A^-1 a partir de Cholesky (columna a columna)
function invDiag(L, n, idx) {
  const out = {};
  for (const i of idx) {
    const e = new Float64Array(n); e[i] = 1;
    const x = cholSolve(L, n, e); out[i] = x[i];
  }
  return out;
}
module.exports = { cholesky, cholSolve, invDiag };

};
mods["ranking"] = function (module, exports, require) {
'use strict';
// Clasificación de ritmo de Cataluña: % de vuelta respecto al más rápido, corregido por kart y sesión.
// Se enlazan los eventos a través de los pilotos que corren en varios; los recientes pesan más
// (cada 3 meses de antigüedad un evento cuenta la mitad) y quien tiene poca info se acerca a la media.
const { cholesky, cholSolve } = require('./linalg');
const { driverKey } = require('./names');

class Ranking {
  constructor(data) {
    this.data = data || { events: {}, pilots: [] };
    if (!this.data.eventMeta) this.data.eventMeta = {};
    this._index();
  }
  _index() {
    this.byKey = {};
    for (const p of this.data.pilots) this.byKey[p.key] = p;
    this.sortedLvl = this.data.pilots.map(p => p.lvl).sort((a, b) => a - b);
  }
  get(key) { return this.byKey[key] || this.byKey[driverKey(key)] || null; }
  quantileLvl(q) {
    const a = this.sortedLvl; if (!a.length) return 0;
    return a[Math.min(a.length - 1, Math.floor(q * (a.length - 1)))];
  }
  size() { return this.data.pilots.length; }
  // "Eres el top XX" y distancia al de delante
  position(key) {
    const p = this.get(key); if (!p) return null;
    const ps = this.data.pilots;
    const i = ps.indexOf(p);
    const prev = i > 0 ? ps[i - 1] : null;
    return { puesto: p.puesto, total: ps.length, gap: p.gap_pct, prev: prev ? { name: prev.piloto, puesto: prev.puesto, gap: p.lvl - prev.lvl } : null };
  }
  // Añadir un evento nuevo: rows = [{key, name, pct, n}] y recalcular todo
  addEvent(id, dateStr, rows) {
    for (const r of rows) {
      let p = this.byKey[r.key];
      if (!p) { p = { key: r.key, piloto: r.name, lvl: 0, carreras: 0 }; this.data.pilots.push(p); this.byKey[r.key] = p; }
      p[id] = +r.pct.toFixed(3);
      p['n_' + id] = r.n;
    }
    this.data.events[id] = dateStr;
    this.recompute();
  }
  removeEvent(id) {
    delete this.data.events[id];
    for (const p of this.data.pilots) { delete p[id]; delete p['n_' + id]; }
    this.data.pilots = this.data.pilots.filter(p => Object.keys(this.data.events).some(e => p[e] != null));
    this.recompute();
  }
  recompute(today) {
    today = today ? new Date(today) : new Date();
    const E = Object.keys(this.data.events);
    const P = this.data.pilots;
    const nE = E.length, nP = P.length, n = nE + nP;
    const A = new Float64Array(n * n), b = new Float64Array(n);
    E.forEach((e, j) => {
      const age = (today - new Date(this.data.events[e])) / 864e5 / 30.44;
      const we = Math.pow(0.5, Math.max(0, age) / 3);
      P.forEach((p, i) => {
        if (p[e] == null) return;
        const nn = p['n_' + e] != null ? p['n_' + e] : 3;
        const w = we * Math.min(1, nn / 3);
        const ia = j, ib = nE + i;
        A[ia * n + ia] += w; A[ib * n + ib] += w; A[ia * n + ib] += w; A[ib * n + ia] += w;
        b[ia] += w * p[e]; b[ib] += w * p[e];
      });
    });
    for (let i = nE; i < n; i++) A[i * n + i] += 0.03;   // ridge hacia la media
    for (let i = 0; i < n; i++) A[i * n + i] += 1e-9;
    const x = cholSolve(cholesky(A, n), n, b);
    P.forEach((p, i) => { p.lvl = x[nE + i]; p.carreras = E.filter(e => p[e] != null).length; });
    P.sort((a, b) => a.lvl - b.lvl || (a.key < b.key ? -1 : 1));
    const best = P.length ? P[0].lvl : 0;
    P.forEach((p, i) => { p.puesto = i + 1; p.gap_pct = +(p.lvl - best).toFixed(3); });
    this._index();
  }
  toJSON() { return this.data; }
}

module.exports = { Ranking };

};
mods["formats"] = function (module, exports, require) {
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

};
mods["i18n"] = function (module, exports, require) {
'use strict';
// Idiomas: castellano (como siempre), catalán (el de los circuitos y el live timing de Osona) e inglés.
// Cada texto está una sola vez, con sus tres versiones juntas, para que no se descuadren.
const S = {
  // cabecera
  you_are_top: ['Eres el <span class="top">top {n}</span> de Cataluña', 'Ets el <span class="top">top {n}</span> de Catalunya', 'You are <span class="top">top {n}</span> in Catalonia'],
  of_total: ['de {n}', 'de {n}', 'of {n}'],
  next_up: ['El siguiente, <b>{name}</b> ({pos}.º), está a <b>{pct} %</b> ≈ {s} s/vuelta', 'El següent, <b>{name}</b> ({pos}è), és a <b>{pct} %</b> ≈ {s} s/volta', 'Next up, <b>{name}</b> (P{pos}), is <b>{pct} %</b> ≈ {s} s/lap away'],
  you_are_first: ['¡Eres el primero!', 'Ets el primer!', 'You are first!'],
  not_ranked: ['Aún no estás en la clasificación', 'Encara no ets a la classificació', 'You are not in the ranking yet'],
  choose_circuit: ['Elige un circuito', 'Tria un circuit', 'Pick a circuit'],
  waiting_session: ['Esperando sesión', 'Esperant sessió', 'Waiting for a session'],
  st_live: ['EN DIRECTO', 'EN DIRECTE', 'LIVE'],
  st_connecting: ['CONECTANDO', 'CONNECTANT', 'CONNECTING'],
  st_reconnecting: ['RECONECTANDO', 'RECONNECTANT', 'RECONNECTING'],
  st_offline: ['SIN CONEXIÓN', 'SENSE CONNEXIÓ', 'OFFLINE'],
  st_demo: ['DEMO', 'DEMO', 'DEMO'],
  st_replay: ['REPETICIÓN', 'REPETICIÓ', 'REPLAY'],
  st_replay_end: ['FIN REPETICIÓN', 'FI REPETICIÓ', 'REPLAY ENDED'],
  st_demo_end: ['FIN DEMO', 'FI DEMO', 'DEMO ENDED'],
  st_no_session: ['CONECTADO · SIN SESIÓN', 'CONNECTAT · SENSE SESSIÓ', 'CONNECTED · NO SESSION'],
  time_left: ['Quedan {m}:{s}', 'Queden {m}:{s}', '{m}:{s} left'],
  lap_n: ['Vuelta {n}', 'Volta {n}', 'Lap {n}'],
  // navegación
  nav_circuit: ['Circuito', 'Circuit', 'Circuit'],
  nav_event: ['Evento', 'Esdeveniment', 'Event'],
  nav_ranking: ['Clasificación', 'Classificació', 'Ranking'],
  nav_web: ['Web oficial', 'Web oficial', 'Official site'],
  nav_demo: ['Demo', 'Demo', 'Demo'],
  nav_settings: ['Ajustes', 'Ajustos', 'Settings'],
  nav_full: ['Pantalla completa', 'Pantalla completa', 'Full screen'],
  nav_help: ['Ayuda', 'Ajuda', 'Help'],
  // karts
  karts_title: ['Aviones y potes', 'Avions i pots', 'Fast and slow karts'],
  karts_none: ['Sin datos todavía', 'Encara sense dades', 'No data yet'],
  karts_sub: ['{n} karts · {a} aviones · {p} potes · lectura <b>{s} %</b> sólida', '{n} karts · {a} avions · {p} pots · lectura <b>{s} %</b> sòlida', '{n} karts · {a} fast · {p} slow · reading <b>{s} %</b> firm'],
  karts_legend: ['<span class="lg avion">AVIÓN</span> más rápido que la media · <span class="lg pote">POTE</span> más lento · barra fina = margen de error', '<span class="lg avion">AVIÓ</span> més ràpid que la mitjana · <span class="lg pote">POT</span> més lent · barra fina = marge d\'error', '<span class="lg avion">FAST</span> quicker than average · <span class="lg pote">SLOW</span> slower · thin bar = margin of error'],
  karts_empty: ['Todavía no hay vueltas.<br>En cuanto empiece la primera sesión,<br>aquí verás qué karts vuelan y cuáles son potes.', 'Encara no hi ha voltes.<br>Quan comenci la primera sessió,<br>aquí veuràs quins karts volen i quins són pots.', 'No laps yet.<br>As soon as the first session starts,<br>you will see which karts fly and which are slow.'],
  karts_ses: ['ses', 'ses', 'ses'],
  karts_laps: ['v', 'v', 'l'],
  st_q: ['Entrenos', 'Entrenaments', 'Practice'],
  st_pf: ['Prefinal', 'Prefinal', 'Prefinal'],
  st_f1: ['Final 1', 'Final 1', 'Final 1'],
  st_f2: ['Final 2', 'Final 2', 'Final 2'],
  st_r: ['Carrera', 'Cursa', 'Race'],
  al_flag: ['Bandera a cuadros', 'Bandera a quadres', 'Chequered flag'],
  al_green: ['Verde: {s}', 'Verd: {s}', 'Green: {s}'],
  al_red: ['Bandera roja', 'Bandera vermella', 'Red flag'],
  al_kart_fast: ['Tu kart {k} es un AVIÓN ({s} s/vuelta)', 'El teu kart {k} és un AVIÓ ({s} s/volta)', 'Your kart {k} is FAST ({s} s/lap)'],
  al_kart_slow: ['Tu kart {k} es un POTE (+{s} s/vuelta)', 'El teu kart {k} és un POT (+{s} s/volta)', 'Your kart {k} is SLOW (+{s} s/lap)'],
  al_gold_in: ['Vas dentro del corte de Gold ({p} %)', 'Vas dins del tall de Gold ({p} %)', 'You are inside the Gold cut ({p} %)'],
  al_gold_out: ['Estás fuera del corte de Gold ({p} %)', 'Estàs fora del tall de Gold ({p} %)', 'You are outside the Gold cut ({p} %)'],
  al_tier_gold: ['Confirmado: corres la final GOLD', 'Confirmat: corres la final GOLD', 'Confirmed: you race the GOLD final'],
  al_tier_silver: ['Confirmado: corres la final SILVER', 'Confirmat: corres la final SILVER', 'Confirmed: you race the SILVER final'],
  al_chase: ['Cazas a {name} en ~{n} vueltas', 'Caces {name} en ~{n} voltes', 'You catch {name} in ~{n} laps'],
  al_threat: ['{name} te caza en ~{n} vueltas', '{name} et caça en ~{n} voltes', '{name} catches you in ~{n} laps'],
  al_pb: ['Nueva mejor vuelta: {t} (−{d})', 'Nova millor volta: {t} (−{d})', 'New best lap: {t} (−{d})'],
  note_pf: ['Mismo kart que en entrenos (art. 12.2). Parrilla según entrenos.', 'Mateix kart que als entrenaments (art. 12.2). Graella segons els entrenaments.', 'Same kart as in practice (art. 12.2). Grid from practice.'],
  note_single: ['Un solo grupo: parrilla según la Prefinal y kart correlativo (estimado).', 'Un sol grup: graella segons la Prefinal i kart correlatiu (estimat).', 'One group: grid from the Prefinal and the next kart in sequence (estimated).'],
  note_draw: ['Karts por sortear (nuevo sorteo para las finales): kart medio para todos{mine}.', 'Karts per sortejar (nou sorteig per a les finals): kart mitjà per a tothom{mine}.', 'Karts not drawn yet (new draw for the finals): average kart for everyone{mine}.'],
  note_draw_mine: [' salvo el tuyo', ' tret del teu', ' except yours'],
  note_f2: ['Parrilla según la Final 1. Karts: el correlativo de cada uno (estimado{mine}).', 'Graella segons la Final 1. Karts: el correlatiu de cadascú (estimat{mine}).', 'Grid from Final 1. Karts: each driver\'s next in sequence (estimated{mine}).'],
  note_f2_mine: [', el tuyo confirmado', ', el teu confirmat', ', yours confirmed'],
  connecting: ['CONECTANDO', 'CONNECTANT', 'CONNECTING'],
  no_connection: ['SIN CONEXIÓN', 'SENSE CONNEXIÓ', 'NO CONNECTION'],
  live_word: ['EN DIRECTO', 'EN DIRECTE', 'LIVE'],
  reconnecting: ['RECONECTANDO', 'RECONNECTANT', 'RECONNECTING'],
  demo_end: ['FIN DEMO', 'FI DEMO', 'DEMO ENDED'],
  no_session: ['Sin sesión', 'Sense sessió', 'No session'],
  kart_word: ['Kart', 'Kart', 'Kart'],
  last_word: ['Última', 'Última', 'Last'],
  best_word: ['Mejor', 'Millor', 'Best'],
  advice_pick: ['Si puedes elegir kart: {good}. Evita: {bad}.', 'Si pots triar kart: {good}. Evita: {bad}.', 'If you can pick a kart: {good}. Avoid: {bad}.'],
  ph_driver: ['Tu piloto', 'El teu pilot', 'Your driver'],
  ph_circuit: ['Circuito', 'Circuit', 'Circuit'],
  ph_shell: ['app {v}', 'app {v}', 'app {v}'],
  tab_live: ['Directo', 'Directe', 'Live'],
  tab_karts: ['Karts', 'Karts', 'Karts'],
  tab_settings: ['Ajustes', 'Ajustos', 'Settings'],
  ph_awake: ['Pantalla siempre encendida', 'Pantalla sempre encesa', 'Keep the screen on'],
  ph_notify: ['Avisos', 'Avisos', 'Alerts'],
  ph_haptic: ['Vibración', 'Vibració', 'Vibration'],
  ph_connection: ['Conexión', 'Connexió', 'Connection'],
  ph_reconnect: ['Reconectar', 'Reconnectar', 'Reconnect'],
  close: ['Cerrar', 'Tancar', 'Close'],
  tab_you: ['Tú', 'Tu', 'You'],
  tag_fast: ['AVIÓN', 'AVIÓ', 'FAST'],
  tag_slow: ['POTE', 'POT', 'SLOW'],
  sum_fast: ['AVIONES', 'AVIONS', 'FAST'],
  sum_slow: ['POTES', 'POTS', 'SLOW'],
  sum_none: ['ninguno claro todavía', 'cap de clar encara', 'none clear yet'],
  sum_jump: ['Ir al kart {k} en la lista', 'Anar al kart {k} a la llista', 'Go to kart {k} in the list'],
  grid_cost: ['{s} s/puesto', '{s} s/lloc', '{s} s/place'],
  grid_cost_tip: ['Calibrado con {n} carrera(s) de hoy', 'Calibrat amb {n} cursa/es d\'avui', 'Calibrated with {n} race(s) from today'],
  rep_title: ['Informe del evento', 'Informe de l\'esdeveniment', 'Event report'],
  rep_karts: ['Karts (solo de este evento)', 'Karts (només d\'aquest esdeveniment)', 'Karts (this event only)'],
  rep_points: ['puntos del evento', 'punts de l\'esdeveniment', 'event points'],
  rep_you: ['Tú: P{pos} de {n} con el kart {k}', 'Tu: P{pos} de {n} amb el kart {k}', 'You: P{pos} of {n} with kart {k}'],
  rep_foot: ['SRK Live {v} · los karts no se guardan de un evento a otro: las caretas cambian.', 'SRK Live {v} · els karts no es guarden d\'un esdeveniment a un altre: les caretes canvien.', 'SRK Live {v} · karts are never carried over between events: the plates get swapped.'],
  rep_norank: ['sin clasificación', 'sense classificació', 'not ranked'],
  rep_top: ['top {n} de {total} de Cataluña', 'top {n} de {total} de Catalunya', 'top {n} of {total} in Catalonia'],
  advice: ['Si puedes elegir kart: <b>{best}</b>. Evita: <b>{worst}</b>', 'Si pots triar kart: <b>{best}</b>. Evita: <b>{worst}</b>', 'If you can pick a kart: <b>{best}</b>. Avoid: <b>{worst}</b>'],
  // tarjeta del piloto
  next_race: ['Tu próxima carrera', 'La teva pròxima cursa', 'Your next race'],
  on_track: ['En pista ahora', 'A pista ara', 'On track now'],
  last_race: ['Tu última carrera', 'La teva última cursa', 'Your last race'],
  your_race: ['Tu carrera', 'La teva cursa', 'Your race'],
  exp_pos: ['Posición esperada', 'Posició esperada', 'Expected position'],
  result: ['Resultado', 'Resultat', 'Result'],
  laps_word: ['{n} vueltas', '{n} voltes', '{n} laps'],
  of_n_kart: ['de {n} · kart <b>{k}</b> {eff}', 'de {n} · kart <b>{k}</b> {eff}', 'of {n} · kart <b>{k}</b> {eff}'],
  best_lap: ['Mejor vuelta {t}', 'Millor volta {t}', 'Best lap {t}'],
  podium_win: ['Podio {p} % · Victoria {w} %', 'Podi {p} % · Victòria {w} %', 'Podium {p} % · Win {w} %'],
  kart_is: ['Kart <b>{k}</b> {note}', 'Kart <b>{k}</b> {note}', 'Kart <b>{k}</b> {note}'],
  kart_none_yet: ['(sin datos aún)', '(encara sense dades)', '(no data yet)'],
  kart_to_draw: ['Kart por sortear', 'Kart per sortejar', 'Kart not drawn yet'],
  tab_pre: ['Antes', 'Abans', 'Before'],
  tab_race: ['Carrera', 'Cursa', 'Race'],
  next_kart_lbl: ['Tu próximo kart', 'El teu pròxim kart', 'Your next kart'],
  kart_now_lbl: ['Tu kart ahora', 'El teu kart ara', 'Your kart now'],
  kart_rank: ['{n}º de {t} karts', '{n}è de {t} karts', '#{n} of {t} karts'],
  to_best: ['Al mejor kart (#{k}): <b>{d} s</b> por vuelta', 'Al millor kart (#{k}): <b>{d} s</b> per volta', 'To the best kart (#{k}): <b>{d} s</b> per lap'],
  is_best: ['Es el mejor kart que se ha visto hoy', 'És el millor kart que s\'ha vist avui', 'It is the best kart seen today'],
  kart_no_data: ['Este kart aún no ha rodado hoy', 'Aquest kart encara no ha rodat avui', 'This kart has not run yet today'],
  kart_next_hint: ['En cuanto se sepa tu kart, verás aquí lo que vale frente al mejor.', 'Quan se sàpiga el teu kart, hi veuràs què val respecte al millor.', 'Once your kart is known, you will see here how it compares with the best.'],
  waiting_plain: ['Esperando a que empiece una sesión.', 'Esperant que comenci una sessió.', 'Waiting for a session to start.'],
  event_kept: ['Evento de hoy recuperado: {n} sesiones', 'Esdeveniment d\'avui recuperat: {n} sessions', 'Today\'s event restored: {n} sessions'],
  ph_new_event: ['Empezar evento nuevo', 'Començar esdeveniment nou', 'Start a new event'],
  ph_event_info: ['Evento guardado: {n} sesiones', 'Esdeveniment desat: {n} sessions', 'Saved event: {n} sessions'],
  ph_end_cfg: ['Carrera, box y avisos', 'Cursa, box i avisos', 'Race, pit and alerts'],
  ph_add_circuit: ['Añadir circuito', 'Afegir circuit', 'Add circuit'],
  ph_circuit_name: ['Nombre del circuito', 'Nom del circuit', 'Circuit name'],
  ph_circuit_url: ['Enlace del live timing de Apex Timing (cópialo tal cual del navegador)', 'Enllaç del live timing d\'Apex Timing (copia\'l tal qual del navegador)', 'Apex Timing live timing link (copy it as is from the browser)'],
  ph_add: ['Añadir', 'Afegir', 'Add'],
  ph_remove: ['Quitar', 'Treure', 'Remove'],
  ph_bad_url: ['El enlace tiene que ser de Apex Timing (live.apex-timing.com/… o apex-timing.com/live-timing/…)', 'L\'enllaç ha de ser d\'Apex Timing (live.apex-timing.com/… o apex-timing.com/live-timing/…)', 'The link must be an Apex Timing one (live.apex-timing.com/… or apex-timing.com/live-timing/…)'],
  normal: ['normal', 'normal', 'normal'],
  waiting_you: ['Esperando a que aparezcas en el live timing<br><span class="s">(se te busca como «{name}»)</span>', 'Esperant que apareguis al live timing<br><span class="s">(se\'t busca com a «{name}»)</span>', 'Waiting for you to appear in the live timing<br><span class="s">(looking for «{name}»)</span>'],
  waiting_start: ['Esperando a que empiece una sesión.<br><span class="s">En cuanto salgas a pista verás aquí tu posición esperada y tus rivales directos.</span>', 'Esperant que comenci una sessió.<br><span class="s">Quan surtis a pista hi veuràs la teva posició esperada i els teus rivals directes.</span>', 'Waiting for a session to start.<br><span class="s">Once you are on track you will see your expected position and your direct rivals.</span>'],
  connect_or_demo: ['Conecta con el live timing o lanza la demo', 'Connecta amb el live timing o engega la demo', 'Connect to the live timing or run the demo'],
  you_word: ['TÚ', 'TU', 'YOU'],
  gap_note: ['Diferencia = piloto + kart frente a ti, en segundos por vuelta (negativo = más rápido que tú).', 'Diferència = pilot + kart respecte a tu, en segons per volta (negatiu = més ràpid que tu).', 'Gap = driver + kart against you, in seconds per lap (negative = faster than you).'],
  next_session_hint: ['Cuando aparezca tu siguiente sesión, aquí verás la predicción.', 'Quan aparegui la teva pròxima sessió, hi veuràs la predicció.', 'When your next session appears, the prediction shows up here.'],
  where_finish: ['Dónde puedes acabar', 'On pots acabar', 'Where you can finish'],
  gold_silver: ['Gold / Silver', 'Gold / Silver', 'Gold / Silver'],
  not_apply: ['No aplica', 'No aplica', 'Not applicable'],
  single_group: ['Un solo grupo: no hay Gold/Silver', 'Un sol grup: no hi ha Gold/Silver', 'One group only: no Gold/Silver'],
  confirmed_pf: ['Confirmado con la Prefinal', 'Confirmat amb la Prefinal', 'Confirmed by the Prefinal'],
  prob_gold: ['Prob. de Gold: entran los {c} primeros de {n} de tu grupo', 'Prob. de Gold: hi entren els {c} primers de {n} del teu grup', 'Chance of Gold: top {c} of {n} in your group get in'],
  after_practice: ['Se calcula tras tus entrenos', 'Es calcula després dels teus entrenaments', 'Worked out after your practice'],
  format_na: ['Formato no disponible', 'Format no disponible', 'Format not available'],
  event_points: ['Puntos del evento', 'Punts de l\'esdeveniment', 'Event points'],
  points_note: ['Prefinal, Final 1 y Final 2 puntúan', 'Prefinal, Final 1 i Final 2 puntuen', 'Prefinal, Final 1 and Final 2 score'],
  points_row: ['{label}: P{pos} general → {pts}{prov}', '{label}: P{pos} general → {pts}{prov}', '{label}: P{pos} overall → {pts}{prov}'],
  provisional: [' (prov.)', ' (prov.)', ' (prov.)'],
  your_karts: ['Tus karts', 'Els teus karts', 'Your karts'],
  karts_src: ['Se cogen del live timing o los apuntas en ⚙ Evento', 'Es prenen del live timing o els apuntes a ⚙ Esdeveniment', 'Taken from the live timing, or enter them in ⚙ Event'],
  stage_q: ['Entrenos/Prefinal', 'Entrenaments/Prefinal', 'Practice/Prefinal'],
  stage_f1: ['Final 1', 'Final 1', 'Final 1'],
  stage_f2: ['Final 2', 'Final 2', 'Final 2'],
  // persecución
  chase_title: ['A quién cazas', 'A qui caces', 'Who you catch'],
  chase_none: ['Con la carrera en marcha verás aquí a quién alcanzas y quién te alcanza, y en cuántas vueltas.', 'Amb la cursa en marxa hi veuràs a qui atrapes i qui t\'atrapa, i en quantes voltes.', 'Once the race is running you will see who you reach and who reaches you, and in how many laps.'],
  you_catch_title: ['A quién cazas', 'A qui caces', 'Who you catch'],
  points_title: ['Puntos', 'Punts', 'Points'],
  you_catch: ['Cazas', 'Caces', 'You catch'],
  catches_you: ['Te cazan', 'Et cacen', 'Catching you'],
  in_laps: ['en {n} v', 'en {n} v', 'in {n} laps'],
  not_in_time: ['no llegas', 'no hi arribes', 'not in time'],
  sectors_title: ['Dónde pierdes tiempo', 'On perds temps', 'Where you lose time'],
  sector_n: ['Sector {n}', 'Sector {n}', 'Sector {n}'],
  sector_loss: ['+{s} s frente a {who}', '+{s} s respecte a {who}', '+{s} s against {who}'],
  sector_total: ['Vuelta teórica a {s} s de la mejor', 'Volta teòrica a {s} s de la millor', 'Theoretical lap {s} s off the best'],
  // en pista
  live_title: ['En pista', 'A pista', 'On track'],
  n_drivers: ['{n} pilotos', '{n} pilots', '{n} drivers'],
  sessions_title: ['Sesiones', 'Sessions', 'Sessions'],
  click_fix: ['clic para corregir el tipo', 'clic per corregir el tipus', 'click to fix the type'],
  sessions_empty: ['Las sesiones del evento irán apareciendo aquí', 'Les sessions de l\'esdeveniment aniran apareixent aquí', 'The event sessions will show up here'],
  th_pos: ['P', 'P', 'P'], th_kart: ['Kart', 'Kart', 'Kart'], th_driver: ['Piloto', 'Pilot', 'Driver'],
  th_last: ['Última', 'Última', 'Last'], th_best: ['Mejor', 'Millor', 'Best'], th_laps: ['V', 'V', 'L'],
  wet: ['mojado · ', 'mullat · ', 'wet · '],
  excluded: ['fuera · ', 'fora · ', 'out · '],
  // ajustes
  settings: ['Ajustes', 'Ajustos', 'Settings'],
  language: ['Idioma', 'Idioma', 'Language'],
  look: ['Tema', 'Tema', 'Theme'],
  autoconnect: ['Conectar al abrir', 'Connectar en obrir', 'Connect on start'],
  notifications: ['Avisos del sistema', 'Avisos del sistema', 'System notifications'],
  keep_awake: ['No dejar que se apague la pantalla en directo', 'No deixar que s\'apagui la pantalla en directe', 'Keep the screen awake when live'],
  updates: ['Actualizaciones', 'Actualitzacions', 'Updates'],
  check_now: ['Buscar ahora', 'Cerca ara', 'Check now'],
  checking: ['Mirando…', 'Mirant…', 'Checking…'],
  up_to_date: ['Tienes la última versión ({v})', 'Tens l\'última versió ({v})', 'You have the latest version ({v})'],
  new_version: ['Versión nueva: {v}', 'Versió nova: {v}', 'New version: {v}'],
  install_now: ['Instalar', 'Instal·lar', 'Install'],
  installing: ['Instalando… {p} %', 'Instal·lant… {p} %', 'Installing… {p} %'],
  installed_restart: ['Instalada la {v}. Reinicia para usarla.', 'Instal·lada la {v}. Reinicia per fer-la servir.', 'Version {v} installed. Restart to use it.'],
  restart: ['Reiniciar', 'Reiniciar', 'Restart'],
  updates_off: ['Las actualizaciones automáticas no están configuradas en esta copia.', 'Les actualitzacions automàtiques no estan configurades en aquesta còpia.', 'Automatic updates are not set up in this copy.'],
  sources_title: ['De dónde vienen las actualizaciones', 'D\'on vénen les actualitzacions', 'Where updates come from'],
  source_line: ['{name}: versión {v}', '{name}: versió {v}', '{name}: version {v}'],
  source_from: ['Publicada por {name}', 'Publicada per {name}', 'Published by {name}'],
  source_none: ['Esta copia no tiene ninguna fuente de actualizaciones configurada.', 'Aquesta còpia no té cap font d\'actualitzacions configurada.', 'This copy has no update source set up.'],
  source_warn: ['Una fuente no contestó: {e}', 'Una font no ha contestat: {e}', 'One source did not answer: {e}'],
  update_err: ['No se pudo mirar: {e}', 'No s\'ha pogut mirar: {e}', 'Could not check: {e}'],
  needs_installer: ['La versión {v} necesita el instalador nuevo (descárgalo de GitHub).', 'La versió {v} necessita l\'instal·lador nou (descarrega\'l de GitHub).', 'Version {v} needs the new installer (download it from GitHub).'],
  version_label: ['Versión {v}{src}', 'Versió {v}{src}', 'Version {v}{src}'],
  from_update: [' (actualizada)', ' (actualitzada)', ' (updated)'],
  data_folder: ['Abrir carpeta de datos', 'Obre la carpeta de dades', 'Open data folder'],
  // modales varios
  circuits: ['Circuitos', 'Circuits', 'Circuits'],
  connect: ['Conectar', 'Connectar', 'Connect'],
  edit: ['Editar', 'Editar', 'Edit'],
  delete: ['Borrar', 'Esborrar', 'Delete'],
  add_circuit: ['+ Añadir circuito', '+ Afegir circuit', '+ Add circuit'],
  circuit_help: ['El enlace es la página de Apex Timing del circuito (p. ej. <i>https://live.apex-timing.com/circuitosona/</i> o <i>https://www.apex-timing.com/live-timing/ariza-racing-circuit/index.html</i>); se puede pegar tal cual. La app lee de ahí el canal de datos en directo.', 'L\'enllaç és la pàgina d\'Apex Timing del circuit (p. ex. <i>https://live.apex-timing.com/circuitosona/</i> o <i>https://www.apex-timing.com/live-timing/ariza-racing-circuit/index.html</i>); es pot enganxar tal qual. L\'app hi llegeix el canal de dades en directe.', 'The link is the circuit\'s Apex Timing page (e.g. <i>https://live.apex-timing.com/circuitosona/</i> or <i>https://www.apex-timing.com/live-timing/ariza-racing-circuit/index.html</i>); paste it as is. The app reads the live data channel from there.'],
  name_word: ['Nombre', 'Nom', 'Name'],
  live_link: ['Enlace live timing', 'Enllaç live timing', 'Live timing link'],
  track_image: ['Imagen del trazado', 'Imatge del traçat', 'Track map'],
  pick_image: ['Elegir imagen…', 'Tria imatge…', 'Pick an image…'],
  none_f: ['ninguna', 'cap', 'none'],
  included_image: ['imagen incluida', 'imatge inclosa', 'bundled image'],
  got_it: ['Vale', 'D\'acord', 'Got it'],
  images: ['Imágenes', 'Imatges', 'Images'],
  save: ['Guardar', 'Desar', 'Save'],
  cancel: ['Cancelar', 'Cancel·lar', 'Cancel'],
  saved: ['Guardado', 'Desat', 'Saved'],
  format: ['Formato', 'Format', 'Format'],
  your_name: ['Tu nombre en el live timing', 'El teu nom al live timing', 'Your name in the live timing'],
  pick_from_grid: ['Elegir de la lista…', 'Tria de la llista…', 'Pick from the list…'],
  pick_driver: ['¿Cuál eres tú?', 'Qui ets tu?', 'Which one are you?'],
  no_grid_yet: ['Todavía no hay pilotos en pista. Conecta o lanza la demo.', 'Encara no hi ha pilots a pista. Connecta o engega la demo.', 'No drivers on track yet. Connect or run the demo.'],
  kart_q: ['Kart entrenos + Prefinal', 'Kart entrenaments + Prefinal', 'Kart practice + Prefinal'],
  optional: ['opcional', 'opcional', 'optional'],
  if_known: ['si lo sabes antes (opcional)', 'si ho saps abans (opcional)', 'if you know it in advance (optional)'],
  after_event: ['Al terminar el evento', 'En acabar l\'esdeveniment', 'When the event is over'],
  export_csv: ['Exportar resultados (CSV)', 'Exportar resultats (CSV)', 'Export results (CSV)'],
  export_report: ['Informe del evento (HTML)', 'Informe de l\'esdeveniment (HTML)', 'Event report (HTML)'],
  ranking_title: ['Clasificación de ritmo · Cataluña', 'Classificació de ritme · Catalunya', 'Pace ranking · Catalonia'],
  search_driver: ['Buscar piloto…', 'Cerca pilot…', 'Search driver…'],
  th_gap: ['Gap', 'Gap', 'Gap'],
  th_races: ['Carreras', 'Curses', 'Events'],
  demo_title: ['Demo y repeticiones', 'Demo i repeticions', 'Demo and replays'],
  demo_help: ['La demo simula un Open Sprint Osona completo (2 grupos, entrenos, prefinales, Gold/Silver y finales) con pilotos reales de la clasificación y karts inventados, para ver la app funcionando sin sesión real.', 'La demo simula un Open Sprint Osona sencer (2 grups, entrenaments, prefinals, Gold/Silver i finals) amb pilots reals de la classificació i karts inventats, per veure l\'app funcionant sense sessió real.', 'The demo runs a full Open Sprint Osona (2 groups, practice, prefinals, Gold/Silver and finals) with real drivers from the ranking and made-up karts, so you can see the app working without a real session.'],
  demo_fast: ['▶ Demo rápida (×40)', '▶ Demo ràpida (×40)', '▶ Fast demo (×40)'],
  demo_10: ['Demo ×10', 'Demo ×10', 'Demo ×10'],
  demo_instant: ['Demo instantánea', 'Demo instantània', 'Instant demo'],
  recordings: ['Repeticiones grabadas', 'Repeticions gravades', 'Saved recordings'],
  rec_help: ['Todo lo que llega del live timing se graba automáticamente. Puedes volver a verlo como si fuera en directo.', 'Tot el que arriba del live timing es grava automàticament. Ho pots tornar a veure com si fos en directe.', 'Everything that arrives from the live timing is recorded. You can play it back as if it were live.'],
  no_recordings: ['Aún no hay grabaciones.', 'Encara no hi ha gravacions.', 'No recordings yet.'],
  back_live: ['Volver al directo', 'Tornar al directe', 'Back to live'],
  session_word: ['Sesión', 'Sessió', 'Session'],
  laps_recorded: ['{n} vueltas registradas', '{n} voltes registrades', '{n} laps recorded'],
  type_word: ['Tipo', 'Tipus', 'Type'],
  group_word: ['Grupo', 'Grup', 'Group'],
  final_word: ['Final', 'Final', 'Final'],
  use_in_model: ['Usar en el modelo', 'Fer servir al model', 'Use in the model'],
  yes: ['Sí', 'Sí', 'Yes'],
  no_wet: ['No (mojado, otra categoría, etc.)', 'No (mullat, una altra categoria, etc.)', 'No (wet, other category, etc.)'],
  t_q: ['Entrenos / qualy', 'Entrenaments / qualy', 'Practice / qualifying'],
  t_pf: ['Prefinal', 'Prefinal', 'Prefinal'],
  t_r: ['Otra carrera', 'Una altra cursa', 'Other race'],
  // avisos y ayuda
  alerts_title: ['Avisos', 'Avisos', 'Alerts'],
  help_title: ['Cómo se usa SRK Live', 'Com es fa servir SRK Live', 'How to use SRK Live'],
  help_body: [
    '<p>La app lee el live timing del circuito y, con cada vuelta, calcula dos cosas: <b>qué karts van bien o mal hoy</b> y <b>dónde vas a acabar tú</b>.</p><ul><li><b>Aviones y potes</b>: cada kart frente a la media del evento, en segundos por vuelta. La barra fina es el margen de error: se estrecha según hay más vueltas. Los karts nunca se arrastran de un evento a otro.</li><li><b>Tu próxima carrera</b>: posición esperada, rivales directos (diferencia en s/vuelta) y dónde puedes acabar.</li><li><b>A quién cazas</b>: con la carrera en marcha, a quién alcanzas y quién te alcanza, y en cuántas vueltas.</li><li><b>Sesiones</b>: si el live timing pone un nombre raro, haz clic en la sesión y corrige el tipo.</li><li><b>Sprint o Resistencia</b>: se cambia arriba a la izquierda. Cada modo tiene sus formatos, en Evento.</li><li><b>Clasificación</b>: cada carrera entra sola al terminar, la grabe quien la grabe.</li></ul><p><b>Teclas:</b> F11 pantalla completa · F5 recargar · Esc cerrar ventanas.</p>',
    '<p>L\'app llegeix el live timing del circuit i, a cada volta, calcula dues coses: <b>quins karts van bé o malament avui</b> i <b>on acabaràs tu</b>.</p><ul><li><b>Avions i pots</b>: cada kart respecte a la mitjana de l\'esdeveniment, en segons per volta. La barra fina és el marge d\'error: s\'estreny a mesura que hi ha més voltes. Els karts mai s\'arrosseguen d\'un esdeveniment a un altre.</li><li><b>La teva pròxima cursa</b>: posició esperada, rivals directes (diferència en s/volta) i on pots acabar.</li><li><b>A qui caces</b>: amb la cursa en marxa, a qui atrapes i qui t\'atrapa, i en quantes voltes.</li><li><b>Sessions</b>: si el live timing hi posa un nom estrany, fes clic a la sessió i corregeix-ne el tipus.</li><li><b>Sprint o Resistència</b>: es canvia a dalt a l\'esquerra. Cada mode té els seus formats, a Esdeveniment.</li><li><b>Classificació</b>: cada cursa hi entra sola quan acaba, la gravi qui la gravi.</li></ul><p><b>Tecles:</b> F11 pantalla completa · F5 recarregar · Esc tancar finestres.</p>',
    '<p>The app reads the circuit\'s live timing and, with every lap, works out two things: <b>which karts are good or bad today</b> and <b>where you will finish</b>.</p><ul><li><b>Fast and slow karts</b>: each kart against the event average, in seconds per lap. The thin bar is the margin of error: it narrows as laps pile up. Karts are never carried over between events.</li><li><b>Your next race</b>: expected position, direct rivals (gap in s/lap) and where you can finish.</li><li><b>Who you catch</b>: with the race running, who you reach and who reaches you, and in how many laps.</li><li><b>Sessions</b>: if the live timing uses an odd name, click the session and fix its type.</li><li><b>Sprint or Endurance</b>: switch at the top left. Each mode has its own formats, in Event.</li><li><b>Ranking</b>: every race goes in by itself when it ends, whoever records it.</li></ul><p><b>Keys:</b> F11 full screen · F5 reload · Esc close dialogs.</p>'],
  help_end: [
    '<h4>En resistencia</h4><ol><li>En <b>Evento</b>, pega el reglamento o rellena paradas, stint y box, y pon tu dorsal.</li><li>Arriba tienes si toca parar, qué kart te tocaría y cómo va tu stint.</li><li>En cada parada, toca la <b>columna</b> de la que sale el kart. Es lo que más ayuda a saber qué hay en el box. Si te equivocas, toca otra.</li><li><b>Box en el móvil</b>: quien esté en el box escanea el código y lo apunta desde su teléfono. Los dos en la misma wifi; si Windows pregunta, permite el acceso.</li><li>En la tabla, <b>Igualar paradas</b> ordena como si todos hubieran parado lo mismo.</li></ol><p>Si el live timing no dice quién conduce, un buen piloto parece un buen kart: por eso se marcan menos.</p>',
    '<h4>En resistència</h4><ol><li>A <b>Esdeveniment</b>, enganxa el reglament o omple parades, stint i box, i posa-hi el teu dorsal.</li><li>A dalt tens si toca parar, quin kart et tocaria i com va el teu stint.</li><li>A cada parada, toca la <b>columna</b> d\'on surt el kart. És el que més ajuda a saber què hi ha al box. Si t\'equivoques, toca\'n una altra.</li><li><b>Box al mòbil</b>: qui sigui al box escaneja el codi i ho apunta des del telèfon. Tots dos a la mateixa wifi; si Windows pregunta, permet l\'accés.</li><li>A la taula, <b>Igualar parades</b> ordena com si tothom hagués parat el mateix.</li></ol><p>Si el live timing no diu qui condueix, un bon pilot sembla un bon kart: per això se\'n marquen menys.</p>',
    '<h4>In endurance</h4><ol><li>In <b>Event</b>, paste the regulations or fill in stops, stint and pit, and enter your number.</li><li>The top row shows whether to stop, which kart you would get and how your stint is going.</li><li>At each stop, tap the <b>column</b> the kart leaves from. Nothing helps more to know what is in the pit. If you get it wrong, tap another.</li><li><b>Pit on phones</b>: whoever is in the pit scans the code and logs it from their phone. Both on the same Wi-Fi; if Windows asks, allow access.</li><li>In the table, <b>Equal stops</b> ranks everyone as if they had stopped the same number of times.</li></ol><p>If the live timing does not say who is driving, a good driver looks like a good kart, so fewer karts are marked.</p>'],
  // modos y formatos
  mode_sprint: ['Sprint', 'Sprint', 'Sprint'],
  mode_end: ['Resistencia', 'Resistència', 'Endurance'],
  ev_title_sprint: ['Evento sprint', 'Esdeveniment sprint', 'Sprint event'],
  ev_title_end: ['Evento de resistencia', 'Esdeveniment de resistència', 'Endurance event'],
  ev_you: ['Tú', 'Tu', 'You'],
  fm_osona_sprint: ['Open Sprint Osona', 'Open Sprint Osona', 'Open Sprint Osona'],
  fm_skc: ['SKC', 'SKC', 'SKC'],
  fm_sprint_clasico: ['Sprint convencional', 'Sprint convencional', 'Conventional sprint'],
  fm_sprint_qualys_mixtas: ['Sprint con qualys que puntúan', 'Sprint amb qualys que puntuen', 'Sprint with scoring qualifying'],
  fm_resistencia: ['Sorteo de columna', 'Sorteig de columna', 'Column draw'],
  fm_resistencia_fila: ['Fila única', 'Fila única', 'Single row'],
  fm_resistencia_turno: ['Columnas por turno', 'Columnes per torn', 'Columns in turn'],
  fm_resistencia_bombo: ['Bombo único', 'Bombo únic', 'Single pool'],
  fmd_osona_sprint: ['Entrenos cronometrados (8 min), Prefinal, Final 1 y Final 2. Con 2 grupos, tras la Prefinal la mitad de arriba de cada grupo va a Gold y el resto a Silver, con nuevo sorteo de karts.', 'Entrenaments cronometrats (8 min), Prefinal, Final 1 i Final 2. Amb 2 grups, després de la Prefinal la meitat de dalt de cada grup va a Gold i la resta a Silver, amb nou sorteig de karts.', 'Timed practice (8 min), Prefinal, Final 1 and Final 2. With 2 groups, the top half of each goes to Gold after the Prefinal and the rest to Silver, with a new kart draw.'],
  fmd_resistencia: ['En cada parada se sortea la columna y sales con el primer kart de esa columna.', 'A cada parada se sorteja la columna i surts amb el primer kart d\'aquella columna.', 'At each stop a column is drawn and you leave with the first kart in it.'],
  fmd_resistencia_fila: ['Una sola fila en el box: siempre sales con el primero.', 'Una sola fila al box: sempre surts amb el primer.', 'A single row in the pit: you always leave with the first kart.'],
  fmd_resistencia_turno: ['Las columnas van por orden: a cada equipo le toca la siguiente.', 'Les columnes van per ordre: a cada equip li toca la següent.', 'Columns go in order: each team gets the next one.'],
  fmd_resistencia_bombo: ['Se sortea entre todos los karts que hay en el box.', 'Se sorteja entre tots els karts que hi ha al box.', 'The kart is drawn from everything in the pit.'],
  // clasificación común
  cl_now: ['Al día.', 'Al dia.', 'Up to date.'],
  cl_ago: ['Al día hace {n} min.', 'Al dia fa {n} min.', 'Up to date {n} min ago.'],
  cl_wait: ['Buscando carreras nuevas…', 'Buscant curses noves…', 'Looking for new races…'],
  cl_err: ['Sin conexión. Última actualización: {t}.', 'Sense connexió. Última actualització: {t}.', 'Offline. Last update: {t}.'],
  cl_err0: ['Sin conexión. Se actualizará en cuanto haya red.', 'Sense connexió. S\'actualitzarà quan hi hagi xarxa.', 'Offline. It will update as soon as there is a connection.'],
  cl_pending: ['Sesiones por enviar: {n}.', 'Sessions per enviar: {n}.', 'Sessions waiting to be sent: {n}.'],
  cl_off: ['La clasificación en la nube aún no está activada en esta versión.', 'La classificació al núvol encara no està activada en aquesta versió.', 'The cloud ranking is not switched on in this version yet.'],
  cl_off_n: ['La nube aún no está activada. Sesiones guardadas para enviar: {n}.', 'El núvol encara no està activat. Sessions desades per enviar: {n}.', 'The cloud is not switched on yet. Sessions saved to send: {n}.'],
  cl_go: ['Actualizar ahora', 'Actualitza ara', 'Update now'],
  cl_auto: ['No tienes que hacer nada: cada sesión entra sola en la clasificación común al terminar. Si varias personas graban la misma carrera, cuenta una vez.', 'No has de fer res: cada sessió entra sola a la classificació comuna quan acaba. Si diverses persones graven la mateixa cursa, compta un cop.', 'Nothing to do: each session joins the shared ranking on its own when it ends. If several people record the same race, it counts once.'],
  cl_set: ['Clasificación común', 'Classificació comuna', 'Shared ranking'],
  cl_share: ['Enviar las carreras que siga esta copia', 'Envia les curses que segueixi aquesta còpia', 'Send the races this copy follows'],
  cl_share_help: ['Se envían el circuito, la sesión y, de cada piloto, su nombre, su kart y su ritmo, tal como salen en el live timing. Lo ve cualquiera que tenga la app. No se envía nada más.', 'S\'envien el circuit, la sessió i, de cada pilot, el nom, el kart i el ritme, tal com surten al live timing. Ho veu qualsevol que tingui l\'app. No s\'envia res més.', 'It sends the circuit, the session and each driver\'s name, kart and pace, as shown in the live timing. Anyone with the app can see it. Nothing else is sent.'],
  ranking_help2: ['{n} pilotos, {e} eventos. Ritmo sin contar el kart ni la pista, en % de vuelta respecto al más rápido. Lo reciente pesa más.', '{n} pilots, {e} esdeveniments. Ritme sense comptar el kart ni la pista, en % de volta respecte al més ràpid. El més recent pesa més.', '{n} drivers, {e} events. Pace with kart and track removed, as % of a lap from the fastest. Recent races count more.'],
  ks_num: ['Por número', 'Per número', 'By number'],
  ks_pace: ['Por ritmo', 'Per ritme', 'By pace'],
  karts_sub2: ['{n} karts · lectura <b>{s} %</b> sólida', '{n} karts · lectura <b>{s} %</b> sòlida', '{n} karts · reading <b>{s} %</b> solid'],
  fmt_no: ['No disponible', 'No disponible', 'Not available'],
  rk_see: ['Ver clasificación', 'Veure classificació', 'See ranking'],
  rk_out: ['Aún no estás en la clasificación', 'Encara no ets a la classificació', 'You are not in the ranking yet'],
  fmt_only_sprint: ['Formatos de sprint. Para elegir uno de resistencia, cambia de modo arriba.', 'Formats d\'esprint. Per triar-ne un de resistència, canvia de mode a dalt.', 'Sprint formats. To pick an endurance one, switch mode at the top.'],
  fmt_only_end: ['Formatos de resistencia. Para elegir uno de sprint, cambia de modo arriba.', 'Formats de resistència. Per triar-ne un d\'esprint, canvia de mode a dalt.', 'Endurance formats. To pick a sprint one, switch mode at the top.'],
  // temas
  th_dark: ['Oscuro', 'Fosc', 'Dark'],
  th_night: ['Azul noche', 'Blau nit', 'Midnight blue'],
  th_light: ['Claro', 'Clar', 'Light'],
  th_paper: ['Papel', 'Paper', 'Paper'],
  th_sun: ['Sol', 'Sol', 'Sun'],
  th_cvd: ['Azul y naranja en vez de verde y rojo (daltonismo)', 'Blau i taronja en lloc de verd i vermell (daltonisme)', 'Blue and orange instead of green and red (colour blindness)'],
  // toasts
  recovered: ['Recuperadas {n} actualizaciones de hoy', 'Recuperades {n} actualitzacions d\'avui', 'Recovered {n} updates from today'],
  fallback_web: ['Conexión directa fallida: leyendo la web oficial del live timing en segundo plano', 'Connexió directa fallida: llegint la web oficial del live timing en segon pla', 'Direct connection failed: reading the official live timing site in the background'],
  exported: ['Exportado: {f}', 'Exportat: {f}', 'Exported: {f}'],
  no_event_data: ['No hay datos de este evento', 'No hi ha dades d\'aquest esdeveniment', 'No data for this event'],
  one_circuit: ['Tiene que quedar al menos un circuito', 'Hi ha d\'haver almenys un circuit', 'At least one circuit must stay'],
  update_ready_toast: ['Hay una versión nueva ({v}). Ábrela en Ajustes.', 'Hi ha una versió nova ({v}). Obre-la als Ajustos.', 'A new version is out ({v}). Open Settings to get it.'],
  cat_avion: ['Avión', 'Avió', 'Fast'],
  cat_pote: ['Pote', 'Pot', 'Slow'],
  cat_neutro: ['Normal', 'Normal', 'Average'],
  end_kind_practice: ['Entrenos libres', 'Entrenaments lliures', 'Free practice'],
  end_kind_qualy: ['Clasificación', 'Classificació', 'Qualifying'],
  end_kind_race: ['Carrera', 'Cursa', 'Race'],
  end_setup_needed: ['Resistencia: dime cuántos karts hay en total y cómo es el box para seguir los karts.', 'Resistència: digues quants karts hi ha en total i com és el box per seguir els karts.', 'Endurance: tell me how many karts there are and how the pit queue is laid out.'],
  end_setup: ['Configurar', 'Configurar', 'Set up'],
  end_waiting: ['Esperando a la clasificación o a la carrera. En entrenos se miden los karts por su número pintado.', 'Esperant la classificació o la cursa. Als entrenaments es mesuren els karts pel número pintat.', 'Waiting for qualifying or the race. Practice measures karts by their painted number.'],
  end_on_track: ['En pista', 'A pista', 'On track'],
  end_in_box: ['En el box', 'Al box', 'In the pit'],
  end_slot_tip: ['Avión {a} · pote {p}', 'Avió {a} · pot {p}', 'Fast {a} · slow {p}'],
  end_no_practice: ['Sin entrenos todavía.', 'Encara sense entrenaments.', 'No practice yet.'],
  end_pick_team: ['Pon tu dorsal en Evento (equipos propios) para ver tu stint y el semáforo de parar.', 'Posa el teu dorsal a Esdeveniment (equips propis) per veure el teu stint i el semàfor.', 'Set your number in Event (own teams) to see your stint and the stop light.'],
  end_stint: ['Stint ', 'Stint ', 'Stint '],
  end_min: ['mín. {m}', 'mín. {m}', 'min {m}'],
  end_max: ['máx. {m}', 'màx. {m}', 'max {m}'],
  end_my_kart: ['Tu kart', 'El teu kart', 'Your kart'],
  end_printed: ['nº {n}', 'núm. {n}', 'no. {n}'],
  end_stops: ['Paradas', 'Parades', 'Stops'],
  end_stops_left: ['faltan {n}', 'en falten {n}', '{n} left'],
  end_teams_title: ['Equipos', 'Equips', 'Teams'],
  end_th_team: ['Equipo', 'Equip', 'Team'],
  end_th_kart: ['Kart', 'Kart', 'Kart'],
  end_th_stint: ['Stint', 'Stint', 'Stint'],
  end_th_stops: ['Paradas', 'Parades', 'Stops'],
  end_in_pit: ['Box', 'Box', 'Pit'],
  end_identify_help: ['Si ves qué kart se lleva un equipo (el número pintado) o de qué columna lo sacó en su última parada, apúntalo: manda sobre el cálculo.', 'Si veus quin kart s\'emporta un equip (el número pintat) o de quina columna l\'ha tret a l\'última parada, apunta-ho: mana sobre el càlcul.', 'If you see which kart a team takes (painted number) or which column it took it from at its last stop, log it: it overrides the estimate.'],
  end_printed_now: ['Número pintado del kart que lleva ahora', 'Número pintat del kart que porta ara', 'Painted number of the kart it has now'],
  end_printed_ph: ['p. ej. 12', 'p. ex. 12', 'e.g. 12'],
  end_my_teams: ['Tus equipos: {list}', 'Els teus equips: {list}', 'Your teams: {list}'],
  end_no_teams: ['Resistencia · pon tus dorsales en Evento', 'Resistència · posa els teus dorsals a Esdeveniment', 'Endurance · set your numbers in Event'],
  end_no_ranking: ['En resistencia no se actualiza la clasificación de Cataluña. He exportado los stints.', 'En resistència no s\'actualitza la classificació de Catalunya. He exportat els stints.', 'Endurance does not update the Catalonia ranking. Stints exported.'],
  end_f_karts: ['Karts en total (con los de reserva)', 'Karts en total (amb els de reserva)', 'Total karts (including spares)'],
  end_f_karts_ph: ['p. ej. 20 para 15 equipos', 'p. ex. 20 per a 15 equips', 'e.g. 20 for 15 teams'],
  end_f_cols: ['Columnas del box (las que se sortean)', 'Columnes del box (les que se sortegen)', 'Pit columns (drawn)'],
  end_f_rows: ['Karts por columna', 'Karts per columna', 'Karts per column'],
  end_f_pit: ['Parada mínima (s o m:ss)', 'Parada mínima (s o m:ss)', 'Minimum stop (s or m:ss)'],
  end_f_smin: ['Stint mínimo (min)', 'Stint mínim (min)', 'Minimum stint (min)'],
  end_f_smax: ['Stint máximo (min)', 'Stint màxim (min)', 'Maximum stint (min)'],
  end_f_stops: ['Paradas obligatorias', 'Parades obligatòries', 'Mandatory stops'],
  end_f_mine: ['Tus equipos (dorsales)', 'Els teus equips (dorsals)', 'Your teams (numbers)'],
  end_f_mine_ph: ['p. ej. 12, 31', 'p. ex. 12, 31', 'e.g. 12, 31'],
  end_f_rivals: ['Rivales a seguir (dorsales)', 'Rivals a seguir (dorsals)', 'Rivals to follow (numbers)'],
  end_f_rivals_ph: ['p. ej. 7, 22', 'p. ex. 7, 22', 'e.g. 7, 22'],
  end_f_help: ['Lo puedes corregir en cualquier momento. El primero de tus equipos es el del semáforo y el de referencia del pit equalizer.', 'Ho pots corregir en qualsevol moment. El primer dels teus equips és el del semàfor i el de referència del pit equalizer.', 'You can change this at any time. Your first team drives the stop light and is the pit equalizer reference.'],
  end_mark_mine: ['Marcar como equipo tuyo (el primero es el del semáforo)', 'Marcar com a equip teu (el primer és el del semàfor)', 'Mark as your team (the first one drives the stop light)'],
  end_mark_rival: ['Marcar como rival', 'Marcar com a rival', 'Mark as rival'],
  end_mine_short: ['Mío', 'Meu', 'Mine'],
  end_rival_short: ['Rival', 'Rival', 'Rival'],
  end_score: ['El modelo, en las paradas de hoy: acertó si el kart nuevo era avión, normal o pote en {h} de {n}. Error medio {e} s/vuelta (sin modelo, {e0}).', 'El model, a les parades d\'avui: ha encertat si el kart nou era avió, normal o pot en {h} de {n}. Error mitjà {e} s/volta (sense model, {e0}).', 'The model at today\'s stops: guessed fast/average/slow for the new kart in {h} of {n}. Mean error {e} s/lap (no model: {e0}).'],
  end_show_marked: ['Solo tuyos y rivales', 'Només teus i rivals', 'Only yours and rivals'],
  end_th_pos: ['Pos.', 'Pos.', 'Pos.'],
  end_th_driver: ['Piloto', 'Pilot', 'Driver'],
  end_th_last: ['Última', 'Última', 'Last'],
  end_th_best: ['Mejor', 'Millor', 'Best'],
  end_th_gap: ['Gap', 'Gap', 'Gap'],
  end_th_laps: ['Vueltas', 'Voltes', 'Laps'],
  end_no_live: ['Esperando al live timing.', 'Esperant el live timing.', 'Waiting for live timing.'],
  end_th_pos_s: ['P', 'P', 'P'],
  end_eq_note2: ['Pit equalizer activado: posición y gap como si todos hubieran hecho ya todas sus paradas (cada parada cuesta {s} s, medido hoy). Pasa el ratón por el gap para ver el del live timing.', 'Pit equalizer activat: posició i gap com si tothom ja hagués fet totes les parades (cada parada costa {s} s, mesurat avui). Passa el ratolí pel gap per veure el del live timing.', 'Pit equalizer on: position and gap as if everyone had already made all their stops (each stop costs {s} s, measured today). Hover the gap to see the live timing one.'],
  end_f_long: ['Paradas largas (p. ej. cambio de sentido, incluidas arriba)', 'Parades llargues (p. ex. canvi de sentit, incloses a dalt)', 'Long stops (e.g. direction change, included above)'],
  end_f_longsec: ['Duración de la parada larga (s o m:ss)', 'Durada de la parada llarga (s o m:ss)', 'Long stop length (s or m:ss)'],
  end_tight: ['Vas justo para las paradas que faltan (margen {s})', 'Vas just per a les parades que falten (marge {s})', 'Tight for the remaining stops (margin {s})'],
  end_long_left: ['Falta {n} parada larga de {m}', 'Falta {n} parada llarga de {m}', '{n} long stop of {m} left'],
  end_pit_closed: ['BOX CERRADO', 'BOX TANCAT', 'PIT CLOSED'],
  kart_no_data_s: ['sin datos', 'sense dades', 'no data'],
  karts_wet_now: ['lectura en mojado', 'lectura en moll', 'wet reading'],
  kart_trend_down: ['va a peor', 'va a pitjor', 'getting worse'],
  kart_trend_up: ['va a mejor', 'va a millor', 'getting better'],
  chase_nobody: ['Nadie a tiro en las vueltas que quedan: ni cazas ni te cazan.', 'Ningú a tir en les voltes que queden: ni atrapes ni t\'atrapen.', 'Nobody within reach in the laps left: you catch no one and no one catches you.'],
  lap_left_1: ['queda 1 vuelta', 'queda 1 volta', '1 lap left'],
  laps_left_n: ['quedan {n} vueltas', 'queden {n} voltes', '{n} laps left'],
  // resistencia: cabecera, previsión, rivales, pilotos, avisos y box en el móvil
  end_h_pit: ['Sal en {l}', 'Surt en {l}', 'Leave in {l}'],
  end_h_pit_sub: ['Lleváis {t} en box de {n} mínimo', 'Porteu {t} al box de {n} mínim', '{t} in the pit of {n} minimum'],
  end_h_go: ['Ya puedes salir', 'Ja pots sortir', 'You can leave now'],
  end_h_must: ['Para ya', 'Para ja', 'Stop now'],
  end_h_must_sub: ['Quedan {m} de stint máximo', 'Queden {m} de stint màxim', '{m} left of the maximum stint'],
  end_h_must_stops: ['Si no, no te caben las paradas que faltan', 'Si no, no hi caben les parades que falten', 'Otherwise the remaining stops do not fit'],
  end_h_closed: ['Box cerrado', 'Box tancat', 'Pit closed'],
  end_h_early: ['Aún no: {m}', 'Encara no: {m}', 'Not yet: {m}'],
  end_h_early_then: ['En cuanto puedas parar, conviene mirar el box', 'Quan puguis parar, convé mirar el box', 'As soon as you can stop, check the pit'],
  end_h_early_best: ['El mejor momento será dentro de unos {m} min', 'El millor moment serà d\'aquí a uns {m} min', 'The best moment is about {m} min away'],
  end_h_wait: ['Espera unos {m} min', 'Espera uns {m} min', 'Wait about {m} min'],
  end_h_gain: ['Esperar vale unos {s} s', 'Esperar val uns {s} s', 'Waiting is worth about {s} s'],
  end_h_stop: ['Para ahora', 'Para ara', 'Stop now'],
  end_h_gain_stop: ['Alargarlo te costaría unos {s} s', 'Allargar-ho et costaria uns {s} s', 'Staying out would cost about {s} s'],
  end_h_done: ['Hasta el final', 'Fins al final', 'To the finish'],
  end_h_done_sub: ['No te quedan paradas obligatorias', 'No et queden parades obligatòries', 'No mandatory stops left'],
  end_h_neutral: ['Da igual cuándo', 'Tant fa quan', 'Any time is fine'],
  end_h_neutral_sub: ['Tienes {m} de margen', 'Tens {m} de marge', 'You have {m} to spare'],
  end_h_next: ['Si paras ahora te toca', 'Si pares ara et toca', 'If you stop now you get'],
  end_h_odds: ['avión {a} · pote {p}', 'avió {a} · pot {p}', 'fast {a} · slow {p}'],
  end_h_pace: ['Ritmo objetivo', 'Ritme objectiu', 'Target lap'],
  end_h_pace_wait: ['faltan vueltas limpias', 'falten voltes netes', 'needs clean laps'],
  end_h_pace_ok: ['va en su ritmo', 'va al seu ritme', 'on pace'],
  end_h_pace_slow: ['va {s} s más lento', 'va {s} s més lent', '{s} s off pace'],
  end_h_pace_fast: ['va {s} s más rápido', 'va {s} s més ràpid', '{s} s faster'],
  end_left_by: ['(lo dejó el {n})', '(el va deixar el {n})', '(left by {n})'],
  end_left_by_s: ['del {n}', 'del {n}', 'from {n}'],
  end_slot_start: ['de reserva', 'de reserva', 'spare'],
  end_slot_unk: ['sin confirmar', 'sense confirmar', 'unconfirmed'],
  end_h_early_rem: ['Si paras antes, no llegas al final con los stints que te quedan', 'Si pares abans, no arribes al final amb els stints que et queden', 'Stop sooner and your remaining stints will not reach the finish'],
  end_w_queue_one: ['Hay un avión en la posición {p} de la fila: saldrá tras {n} paradas más', 'Hi ha un avió a la posició {p} de la fila: sortirà després de {n} parades més', 'A fast kart is {p} in the queue: it comes up after {n} more stops'],
  end_w_queue: ['Hay un avión en la columna {c}: llega a la primera fila tras {n} paradas en esa columna', 'Hi ha un avió a la columna {c}: arriba a la primera fila després de {n} parades en aquesta columna', 'A fast kart sits in column {c}: it reaches the front after {n} stops in that column'],
  end_w_pote: ['Ahora te tocaría un pote', 'Ara et tocaria un pot', 'You would get a slow kart now'],
  end_w_track: ['El {n} lleva un avión y tiene que parar pronto', 'El {n} porta un avió i ha de parar aviat', '{n} has a fast kart and must stop soon'],
  end_w_box_better: ['Se espera algo mejor en el box', 'S\'espera alguna cosa millor al box', 'Something better is expected in the pit'],
  end_w_keep_kart: ['Tu kart va mejor que lo que hay en el box', 'El teu kart va millor que el que hi ha al box', 'Your kart is better than what is in the pit'],
  end_w_better_now: ['Lo que hay en el box es mejor que tu kart', 'El que hi ha al box és millor que el teu kart', 'What is in the pit beats your kart'],
  end_w_box_same: ['No se espera nada mejor ni peor', 'No s\'espera res millor ni pitjor', 'Nothing better or worse is expected'],
  end_exit: ['Sale', 'Surt', 'Out'],
  end_next_turn: ['le toca', 'li toca', 'next'],
  end_nonames: ['Este live timing no dice quién conduce. Parte de lo que parece el kart puede ser el piloto, así que solo se marcan los muy claros.', 'Aquest live timing no diu qui condueix. Part del que sembla el kart pot ser el pilot, així que només es marquen els molt clars.', 'This live timing does not say who is driving. Part of what looks like the kart may be the driver, so only very clear ones are marked.'],
  end_known_good: ['Se sabe qué kart hay en el {p} de los huecos.', 'Se sap quin kart hi ha al {p} dels forats.', 'We know which kart is in {p} of the slots.'],
  end_known_mid: ['Lectura a medias: se sabe qué kart hay en el {p} de los huecos.', 'Lectura a mitges: se sap quin kart hi ha al {p} dels forats.', 'Partial reading: we know {p} of the slots.'],
  end_known_bad: ['Lectura floja: solo se sabe qué kart hay en el {p} de los huecos. Apunta las columnas.', 'Lectura fluixa: només se sap quin kart hi ha al {p} dels forats. Apunta les columnes.', 'Weak reading: we only know {p} of the slots. Log the columns.'],
  end_noted: ['Columnas apuntadas: {n} de {of}.', 'Columnes apuntades: {n} de {of}.', 'Columns logged: {n} of {of}.'],
  end_log_title: ['Últimas entradas a box', 'Últimes entrades a box', 'Latest pit entries'],
  end_log_sub: ['toca la columna de la que sale', 'toca la columna de la qual surt', 'tap the column it leaves from'],
  end_log_none: ['Aún no ha parado nadie.', 'Encara no ha parat ningú.', 'Nobody has stopped yet.'],
  end_log_stop: ['parada {n}', 'parada {n}', 'stop {n}'],
  end_log_missed: ['recuperada', 'recuperada', 'recovered'],
  end_ago: ['hace {t}', 'fa {t}', '{t} ago'],
  end_fc_title: ['Qué kart te tocaría según cuándo pares', 'Quin kart et tocaria segons quan paris', 'Which kart you would get, by stop time'],
  end_fc_sub: ['por encima de la línea, mejor que el tuyo', 'per sobre de la línia, millor que el teu', 'above the line, better than yours'],
  end_fc_pick: ['Marca tu equipo en la tabla para ver cuándo te conviene parar.', 'Marca el teu equip a la taula per veure quan et convé parar.', 'Mark your team in the table to see when to stop.'],
  end_fc_none: ['La previsión sale en cuanto empiece la carrera.', 'La previsió surt quan comenci la cursa.', 'The forecast appears once the race starts.'],
  end_fc_must: ['Ya no hay margen para elegir.', 'Ja no hi ha marge per triar.', 'No room left to choose.'],
  end_fc_pit: ['Estás en box.', 'Ets al box.', 'You are in the pit.'],
  end_fc_now: ['ahora', 'ara', 'now'],
  end_fc_fast: ['rápido', 'ràpid', 'fast'],
  end_fc_slow: ['lento', 'lent', 'slow'],
  end_fc_early: ['aún no puedes', 'encara no pots', 'too early'],
  end_fc_mine: ['tu kart', 'el teu kart', 'your kart'],
  end_fc_best: ['mejor en {m}′', 'millor en {m}′', 'best in {m}′'],
  end_rj_title: ['Si paras ahora, sales', 'Si pares ara, surts', 'If you stop now, you rejoin'],
  end_rj_ahead: ['a {g} del {n}', 'a {g} del {n}', '{g} behind {n}'],
  end_rj_behind: ['{g} por delante del {n}', '{g} per davant del {n}', '{g} ahead of {n}'],
  end_rj_clear: ['Pista libre al salir', 'Pista lliure en sortir', 'Clear track on exit'],
  end_rj_traffic: ['Tendrás al {n} a {g} s', 'Tindràs el {n} a {g} s', '{n} will be {g} s ahead'],
  end_rj_slow: ['Ojo: el {n}, más lento, a {g} s', 'Compte: el {n}, més lent, a {g} s', 'Careful: {n}, slower, {g} s ahead'],
  end_rv_title: ['Rivales', 'Rivals', 'Rivals'],
  end_rv_sub: ['a igualdad de paradas', 'a igualtat de parades', 'with equal stops'],
  end_rv_none: ['Marca tu equipo en la tabla para ver a tus rivales.', 'Marca el teu equip a la taula per veure els teus rivals.', 'Mark your team in the table to see your rivals.'],
  end_rv_inpit: ['está en box', 'és al box', 'in the pit'],
  end_rv_same: ['vais al mismo ritmo', 'aneu al mateix ritme', 'same pace'],
  end_rv_catch: ['lo pillas en {n} vueltas', 'l\'atrapes en {n} voltes', 'you catch it in {n} laps'],
  end_rv_nocatch: ['le recortas, pero no llegas', 'li retalles, però no hi arribes', 'closing, but not in time'],
  end_rv_away: ['se te va', 'se t\'escapa', 'pulling away'],
  end_rv_safe: ['te alejas', 't\'allunyes', 'you pull away'],
  end_rv_caught: ['te pilla en {n} vueltas', 't\'atrapa en {n} voltes', 'catches you in {n} laps'],
  end_rv_nocaught: ['te recorta, pero no llega', 'et retalla, però no hi arriba', 'closing, but not in time'],
  end_rv_end_tip: ['Diferencia prevista al final, con su margen', 'Diferència prevista al final, amb el marge', 'Expected gap at the finish, with its margin'],
  end_rv_auto: ['Los más cercanos al {n}. Marca a tus rivales en la tabla para seguirlos.', 'Els més propers al {n}. Marca els teus rivals a la taula per seguir-los.', 'Closest to {n}. Mark rivals in the table to follow them.'],
  end_rv_note: ['Respecto al {n}. A la derecha, la diferencia prevista al final.', 'Respecte al {n}. A la dreta, la diferència prevista al final.', 'Relative to {n}. On the right, the expected gap at the finish.'],
  end_pj: ['Vas P{a} a igualdad de paradas. Con estos ritmos acabarías hacia el P{b}.', 'Vas P{a} a igualtat de parades. Amb aquests ritmes acabaries cap al P{b}.', 'You are P{a} with equal stops. At this pace you would finish around P{b}.'],
  end_dr_title: ['Pilotos', 'Pilots', 'Drivers'],
  end_dr_none: ['Aún no hay vueltas de carrera.', 'Encara no hi ha voltes de cursa.', 'No race laps yet.'],
  end_dr_unknown: ['Sin nombre', 'Sense nom', 'No name'],
  end_dr_stints: ['{n} stints', '{n} stints', '{n} stints'],
  end_dr_stint1: ['1 stint', '1 stint', '1 stint'],
  end_rv_catch1: ['lo pillas ya', 'l\'atrapes ja', 'you catch it now'],
  end_rv_caught1: ['te pilla ya', 't\'atrapa ja', 'catches you now'],
  upd_auto: ['Buscarlas automáticamente', 'Buscar-les automàticament', 'Check automatically'],
  end_dr_reg_tip: ['Regularidad: cuánto varían sus vueltas limpias', 'Regularitat: quant varien les voltes netes', 'Consistency: spread of clean laps'],
  end_dr_note: ['Ritmo de cada piloto sin contar el kart que le tocó, en s/vuelta. Después, su regularidad y su tiempo al volante.', 'Ritme de cada pilot sense comptar el kart que li va tocar, en s/volta. Després, la regularitat i el temps al volant.', 'Each driver\'s pace without the kart effect, in s/lap. Then consistency and time at the wheel.'],
  end_tab_table: ['Clasificación', 'Classificació', 'Standings'],
  end_tab_practice: ['Karts de entrenos', 'Karts d\'entrenaments', 'Practice karts'],
  end_practice_note: ['Por el número pintado. Si ves qué kart lleva un equipo, apúntalo con # y la app usa este dato.', 'Pel número pintat. Si veus quin kart porta un equip, apunta\'l amb # i l\'app fa servir aquesta dada.', 'By painted number. If you see which kart a team has, log it with # and the app uses this.'],
  end_left: ['para el final', 'per al final', 'to go'],
  end_wet: ['MOJADO', 'MULLAT', 'WET'],
  end_eq_short: ['Igualar paradas', 'Igualar parades', 'Equal stops'],
  end_al_can_stop: ['Ya puedes parar', 'Ja pots parar', 'You can stop now'],
  end_al_max5: ['{m} min para el stint máximo', '{m} min per al stint màxim', '{m} min to the maximum stint'],
  end_al_stop_now: ['Buen momento para parar', 'Bon moment per parar', 'Good moment to stop'],
  end_al_front: ['Avión en primera fila, columna {c}', 'Avió a primera fila, columna {c}', 'Fast kart at the front, column {c}'],
  end_al_front_one: ['El siguiente en salir es un avión', 'El següent a sortir és un avió', 'The next kart out is a fast one'],
  end_al_rival_in: ['El {id} entra en box (parada {n})', 'El {id} entra a box (parada {n})', '{id} enters the pit (stop {n})'],
  end_al_leave_soon: ['Prepárate: sales en {s} s', 'Prepara\'t: surts en {s} s', 'Get ready: leave in {s} s'],
  end_al_leave: ['Ya puedes salir del box', 'Ja pots sortir del box', 'You can leave the pit'],
  end_al_kart_fast: ['Tu kart nuevo es un avión ({e})', 'El teu kart nou és un avió ({e})', 'Your new kart is fast ({e})'],
  end_al_kart_slow: ['Tu kart nuevo es un pote ({e})', 'El teu kart nou és un pot ({e})', 'Your new kart is slow ({e})'],
  end_al_pit_closing: ['El box cierra en {m} min', 'El box tanca en {m} min', 'Pit closes in {m} min'],
  end_al_pit_open: ['Box abierto', 'Box obert', 'Pit open'],
  end_al_stale: ['Sin datos del live timing desde hace {s} s', 'Sense dades del live timing des de fa {s} s', 'No live timing data for {s} s'],
  end_al_missed: ['Conexión recuperada: {n} paradas añadidas', 'Connexió recuperada: {n} parades afegides', 'Connection back: {n} stops added'],
  end_al_wet: ['Pista mojada: karts y pilotos se leen aparte', 'Pista mullada: karts i pilots es llegeixen a part', 'Wet track: karts and drivers are read separately'],
  end_al_dry: ['Pista seca otra vez', 'Pista seca un altre cop', 'Dry track again'],
  end_stale: ['Sin datos desde hace {t}', 'Sense dades des de fa {t}', 'No data for {t}'],
  al_set_title: ['Avisos de resistencia', 'Avisos de resistència', 'Endurance alerts'],
  al_sound: ['Con sonido', 'Amb so', 'With sound'],
  al_try: ['Probar', 'Provar', 'Test'],
  al_g_stop: ['Cuándo parar', 'Quan parar', 'When to stop'],
  al_g_max: ['Stint máximo', 'Stint màxim', 'Maximum stint'],
  al_g_front: ['Avión en primera fila', 'Avió a primera fila', 'Fast kart at the front'],
  al_g_rival: ['Un rival entra en box', 'Un rival entra a box', 'A rival pits'],
  al_g_leave: ['Salir del box', 'Sortir del box', 'Leaving the pit'],
  al_g_kart: ['Cómo es tu kart nuevo', 'Com és el teu kart nou', 'How your new kart is'],
  al_g_pit: ['Box cerrado y abierto', 'Box tancat i obert', 'Pit closed and open'],
  al_g_data: ['Cortes y cambios de pista', 'Talls i canvis de pista', 'Dropouts and track changes'],
  end_f_len: ['Duración (min)', 'Durada (min)', 'Length (min)'],
  end_f_len_ph: ['si no hay cuenta atrás en el live timing', 'si no hi ha compte enrere al live timing', 'if the live timing has no countdown'],
  end_f_assign: ['Cómo toca el kart', 'Com toca el kart', 'How karts are given'],
  end_f_as_draw: ['Sorteo de columna', 'Sorteig de columna', 'Column draw'],
  end_f_as_turn: ['Columnas por turno (A, B, C…)', 'Columnes per torn (A, B, C…)', 'Columns in turn (A, B, C…)'],
  end_f_as_pool: ['Cualquier kart del box (bombo)', 'Qualsevol kart del box (bombo)', 'Any kart in the pit (pool)'],
  end_f_norep: ['No se puede repetir kart', 'No es pot repetir kart', 'No repeated karts'],
  end_f_names: ['Nombre de las columnas', 'Nom de les columnes', 'Column names'],
  end_f_names_ph: ['p. ej. Roja, Verde, Azul (opcional)', 'p. ex. Vermella, Verda, Blava (opcional)', 'e.g. Red, Green, Blue (optional)'],
  end_f_closed2: ['Box cerrado (minutos de carrera)', 'Box tancat (minuts de cursa)', 'Pit closed (race minutes)'],
  end_f_closed2_ph: ['p. ej. 0-10, 225-240', 'p. ex. 0-10, 225-240', 'e.g. 0-10, 225-240'],
  end_f_sec_race: ['La carrera', 'La cursa', 'The race'],
  end_f_sec_box: ['El box', 'El box', 'The pit'],
  end_f_sec_teams: ['Equipos', 'Equips', 'Teams'],
  end_rg_title: ['Rellenar con el reglamento', 'Omplir amb el reglament', 'Fill in from the rules'],
  end_rg_help: ['Pega aquí el texto del reglamento. La app busca los datos y te enseña de qué frase sale cada uno antes de usarlos.', 'Enganxa aquí el text del reglament. L\'app busca les dades i t\'ensenya de quina frase surt cadascuna abans de fer-les servir.', 'Paste the rules here. The app finds the values and shows the sentence each one comes from before using them.'],
  end_rg_ph: ['Pega el reglamento…', 'Enganxa el reglament…', 'Paste the rules…'],
  end_rg_read: ['Leer', 'Llegir', 'Read'],
  end_rg_none: ['No he encontrado ningún dato en ese texto.', 'No he trobat cap dada en aquest text.', 'No values found in that text.'],
  end_rg_use: ['Usar los marcados', 'Fer servir els marcats', 'Use the ticked ones'],
  end_pr_title: ['Carreras guardadas', 'Curses desades', 'Saved races'],
  end_pr_save: ['Guardar esta configuración', 'Desar aquesta configuració', 'Save this setup'],
  end_pr_name: ['Nombre, p. ej. 4H Vendrell', 'Nom, p. ex. 4H Vendrell', 'Name, e.g. 4H Vendrell'],
  end_pr_use: ['Usar', 'Usar', 'Use'],
  qr_nav: ['Box en el móvil', 'Box al mòbil', 'Pit on phones'],
  qr_title: ['El box, en el móvil de tu equipo', 'El box, al mòbil del teu equip', 'The pit, on your team\'s phones'],
  qr_help: ['Escanea el código con la cámara. El móvil tiene que estar en la misma wifi que este ordenador, o los dos en el punto de acceso de un móvil. No hay que instalar nada.', 'Escaneja el codi amb la càmera. El mòbil ha d\'estar a la mateixa wifi que aquest ordinador, o tots dos al punt d\'accés d\'un mòbil. No cal instal·lar res.', 'Scan the code with the camera. The phone must be on the same Wi-Fi as this computer, or both on a phone hotspot. Nothing to install.'],
  qr_edit: ['Para apuntar', 'Per apuntar', 'To log'],
  qr_edit_s: ['Marca columnas y karts', 'Marca columnes i karts', 'Logs columns and karts'],
  qr_view: ['Solo mirar', 'Només mirar', 'View only'],
  qr_view_s: ['Para pilotos y familia', 'Per a pilots i família', 'For drivers and family'],
  qr_on: ['Activar', 'Activar', 'Turn on'],
  qr_off: ['Apagar', 'Apagar', 'Turn off'],
  qr_new: ['Cambiar los enlaces', 'Canviar els enllaços', 'Change the links'],
  qr_new_help: ['Los códigos de antes dejan de funcionar.', 'Els codis d\'abans deixen de funcionar.', 'The old codes stop working.'],
  qr_net: ['Red', 'Xarxa', 'Network'],
  qr_conn: ['{n} móviles conectados', '{n} mòbils connectats', '{n} phones connected'],
  qr_conn1: ['1 móvil conectado', '1 mòbil connectat', '1 phone connected'],
  qr_conn0: ['Ningún móvil conectado', 'Cap mòbil connectat', 'No phones connected'],
  qr_none: ['Este ordenador no está en ninguna red. Conéctalo a una wifi o al punto de acceso de un móvil.', 'Aquest ordinador no és a cap xarxa. Connecta\'l a una wifi o al punt d\'accés d\'un mòbil.', 'This computer is not on any network. Connect it to Wi-Fi or a phone hotspot.'],
  qr_fw: ['Si el móvil no abre la página, Windows la está bloqueando: acepta el aviso del cortafuegos para redes privadas y públicas. En algunas wifis de circuito los aparatos no se ven entre sí; entonces usa el punto de acceso de un móvil.', 'Si el mòbil no obre la pàgina, Windows l\'està bloquejant: accepta l\'avís del tallafoc per a xarxes privades i públiques. En algunes wifis de circuit els aparells no es veuen entre si; llavors fes servir el punt d\'accés d\'un mòbil.', 'If the phone cannot open the page, Windows is blocking it: accept the firewall prompt for private and public networks. On some track Wi-Fi devices cannot see each other; use a phone hotspot then.'],
  qr_err: ['No se ha podido activar: {e}', 'No s\'ha pogut activar: {e}', 'Could not turn it on: {e}'],
  qr_only_end: ['El box en el móvil es para carreras de resistencia. Elige ese formato en Evento.', 'El box al mòbil és per a curses de resistència. Tria aquest format a Esdeveniment.', 'The pit on phones is for endurance races. Pick that format in Event.'],
  bx_box: ['Box', 'Box', 'Pit'],
  bx_stint: ['Stint', 'Stint', 'Stint'],
  bx_race: ['Carrera', 'Cursa', 'Race'],
  bx_drivers: ['Pilotos', 'Pilots', 'Drivers'],
  bx_conn: ['Conectando con el ordenador…', 'Connectant amb l\'ordinador…', 'Connecting to the computer…'],
  bx_lost: ['Sin conexión con el ordenador. Lo que apuntes se envía al volver.', 'Sense connexió amb l\'ordinador. El que apuntis s\'envia en tornar.', 'No connection to the computer. What you log is sent when it is back.'],
  bx_bad: ['Este enlace ya no vale. Pide el código QR de nuevo.', 'Aquest enllaç ja no val. Demana el codi QR de nou.', 'This link no longer works. Ask for the QR code again.'],
  bx_undo: ['Deshacer', 'Desfer', 'Undo'],
  bx_done_col: ['{n}: columna {c}', '{n}: columna {c}', '{n}: column {c}'],
  bx_done_del: ['{n}: columna borrada', '{n}: columna esborrada', '{n}: column cleared'],
  bx_done_kart: ['{n}: kart {k}', '{n}: kart {k}', '{n}: kart {k}'],
  bx_view: ['Solo mirar', 'Només mirar', 'View only'],
  bx_wait: ['Esperando a que empiece la carrera.', 'Esperant que comenci la cursa.', 'Waiting for the race to start.'],
  bx_kart_q: ['¿Qué número pintado lleva el {n}?', 'Quin número pintat porta el {n}?', 'Which painted number does {n} have?'],
  bx_ok: ['Guardar', 'Desar', 'Save'],
  bx_del: ['Borrar', 'Esborrar', 'Delete'],
  bx_sound: ['Sonido', 'So', 'Sound'],
  wet_auto: ['Pista: automático', 'Pista: automàtic', 'Track: auto'],
  wet_wet: ['Pista mojada', 'Pista mullada', 'Wet track'],
  wet_dry: ['Pista seca', 'Pista seca', 'Dry track'],
  demo_endur: ['Demo de resistencia', 'Demo de resistència', 'Endurance demo'],
  demo_endur_help: ['Una carrera inventada de 4 horas, con 15 equipos y sorteo de columnas. Empieza a mitad de carrera.', 'Una cursa inventada de 4 hores, amb 15 equips i sorteig de columnes. Comença a mitja cursa.', 'A made-up 4-hour race with 15 teams and a column draw. It starts mid-race.'],
};

const LANGS = [['es', 'Castellano'], ['ca', 'Català'], ['en', 'English']];
let cur = 0;
function setLang(code) { const i = LANGS.findIndex(l => l[0] === code); cur = i < 0 ? 0 : i; return LANGS[cur][0]; }
function lang() { return LANGS[cur][0]; }
function t(key, vars) {
  const row = S[key];
  let s = row ? (row[cur] != null ? row[cur] : row[0]) : key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split('{' + k + '}').join(v == null ? '' : String(v));
  return s;
}
module.exports = { t, setLang, lang, LANGS, KEYS: Object.keys(S), S };

};
mods["themes"] = function (module, exports, require) {
'use strict';
// Temas de color. Aquí solo está la lista: los colores de cada uno están en ui/theme.css (los mismos en el
// ordenador, el box por QR y el iPhone). El verde y el rojo significan rápido y lento en todos; quien no los
// distinga puede cambiarlos por azul y naranja sin cambiar de tema.
const { t } = require('./i18n');
const THEMES = ['dark', 'night', 'light', 'paper', 'sun'];
const isLight = id => id === 'light' || id === 'paper';
const themeOf = id => THEMES.includes(id) ? id : 'dark';
// muestras para elegir: cada una se pinta con sus propios colores
const swatches = (cur, esc) => THEMES.map(k => `<button type="button" data-th="${k}" class="${themeOf(cur) === k ? 'on' : ''}" aria-pressed="${themeOf(cur) === k}"><u data-theme="${k}"><i class="f"></i><i></i><i class="s"></i></u><span>${esc(t('th_' + k))}</span></button>`).join('');
function applyTheme(body, id, cvd) {
  id = themeOf(id); body.dataset.theme = id; body.classList.toggle('light', isLight(id)); body.classList.toggle('cvd', !!cvd);
  const m = body.ownerDocument && body.ownerDocument.querySelector('meta[name=theme-color]'); if (m) m.content = BG[id];
  return id;
}
const BG = { dark: '#0b0d10', night: '#0a1020', light: '#eef0f3', paper: '#f1ece2', sun: '#000000' };
module.exports = { THEMES, themeOf, isLight, swatches, applyTheme, BG };

};
mods["steady"] = function (module, exports, require) {
'use strict';
// Lo que hace falta para que la pantalla no baile: sitios fijos y un orden que no cambia solo.
// Lo usan el ordenador y el iPhone.

// Avisos en casillas: uno nuevo ocupa un hueco libre o el del más viejo; los demás no se mueven.
// mem: array con tantas casillas como avisos caben. list: avisos con id, el más nuevo primero.
function slots(mem, list) {
  const L = list.slice(0, mem.length), on = id => L.some(a => a.id === id);
  mem.forEach((a, i) => { if (a && !on(a.id)) mem[i] = null; });
  for (const a of L.slice().reverse()) {
    const j = mem.findIndex(x => x && x.id === a.id); if (j >= 0) { mem[j] = a; continue; }
    const i = mem.findIndex(x => !x); mem[i < 0 ? 0 : i] = a;
  }
  return mem;
}

// Lista de karts. Por número no se mueve nunca. Por ritmo solo se reordena cuando empieza o acaba una sesión
// (stamp), no a cada vuelta: así se puede leer mientras se corre.
const byNum = (a, b) => (+a.kart || 0) - (+b.kart || 0) || String(a.kart).localeCompare(String(b.kart));
class KartOrder {
  constructor() { this.k = null; this.at = {}; }
  reset() { this.k = null; }
  sort(karts, by, stamp) {
    const L = karts.slice(); if (by !== 'pace') return L.sort(byNum);
    if (this.k !== stamp || !Object.keys(this.at).length) { this.k = stamp; this.at = {}; L.slice().sort((a, b) => (a.nSes ? 0 : 1) - (b.nSes ? 0 : 1) || a.eff - b.eff).forEach((x, i) => { this.at[x.kart] = i; }); }
    const p = x => this.at[x.kart] == null ? 1e6 : this.at[x.kart];
    return L.sort((a, b) => p(a) - p(b) || byNum(a, b));
  }
}
const stampOf = v => v.sessions.map(s => s.key + (s.finished ? '!' : '')).join() + '|' + (v.current || '');

// Orden de una tabla por una cifra que cambia a cada vuelta: dos filas solo se cruzan si la diferencia pasa del margen.
// list: [{id, v}] · prev: ids en el orden anterior. Devuelve la lista ordenada.
function steadyOrder(list, prev, margin) {
  const at = {}; (prev || []).forEach((id, i) => { at[id] = i; });
  const L = list.slice().sort((a, b) => a.v - b.v);
  if (!prev || !prev.length) return L;
  for (let pass = 0; pass < L.length; pass++) {
    let sw = false;
    for (let i = 0; i + 1 < L.length; i++) { const a = L[i], b = L[i + 1]; if (at[a.id] != null && at[b.id] != null && at[b.id] < at[a.id] && b.v - a.v < margin) { L[i] = b; L[i + 1] = a; sw = true; } }
    if (!sw) break;
  }
  return L;
}

// Etiquetas avión/pote: para ganarla hay que pasar el umbral; para perderla, bajar claramente de él.
const HOLD = 0.1;
const held = (was, k, side) => was && was[k] === side ? HOLD : 0;
module.exports = { slots, KartOrder, stampOf, steadyOrder, HOLD, held };

};
mods["model"] = function (module, exports, require) {
'use strict';
// Modelo del evento: ritmo(piloto, sesión) = pista(sesión) + piloto + kart + ruido
// - Los karts empiezan SIEMPRE en 0 (sin memoria de otros eventos: las caretas cambian).
// - Los pilotos parten de su nivel en la clasificación de Cataluña (si están) con incertidumbre.
// - Todo se re-estima con cada vuelta: cuantas más sesiones, más sólida la lectura.
const { cholesky, cholSolve, invDiag } = require('./linalg');
const { driverKey, isGeneric, makeKeyResolver } = require('./names');
const { held } = require('./steady');

const DEF = {
  kartPriorSd: 0.30,      // s/vuelta (a 60 s de vuelta)
  lapSd: 0.35,            // ruido de una vuelta suelta
  paceSd: 0.12,           // variación de ritmo de un piloto entre sesiones
  unknownSdPct: 0.75,     // % de vuelta para pilotos sin historial
  unknownQ: 0.5,          // un piloto que no está en la clasificación: de media
  rankSdPct: 1.0,         // % de vuelta: lo que se puede equivocar la clasificación (sale de otros circuitos y karts)
  bestK: 3,               // media de las k mejores vueltas válidas
  avionThr: 0.15,         // s/vuelta (a 60 s) para que un kart sea avión/pote
  confThr: 0.75,          // prob. mínima para marcarlo (calibrada con los 6 Open Sprint Osona 2026)
  maxLabel: 5,            // nunca más de 5 aviones ni 5 potes
  driftSd: 0.07,          // s/vuelta que puede cambiar un kart de una sesión a otra (mecánica, neumáticos…)
  wetKartSd: 0.20,        // s/vuelta: un kart en mojado no rinde igual que en seco
  wetDrvSd: 0.30,         // s/vuelta: hay pilotos mejores o peores en mojado
  wetPct: 1.05,           // sesión en mojado: mediana un 5 % más lenta que la del evento
};

function quantile(arr, q) {
  if (!arr.length) return null;
  const a = arr.slice().sort((x, y) => x - y);
  const p = (a.length - 1) * q, i = Math.floor(p);
  return a[i] + (a[Math.min(i + 1, a.length - 1)] - a[i]) * (p - i);
}
function normCdf(z) { // Abramowitz-Stegun
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp(-z * z / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}

class EventModel {
  constructor(ranking, opts) {
    this.ranking = ranking;           // instancia de Ranking (puede ser null)
    this.o = Object.assign({}, DEF, opts || {});
    this.sessions = {};               // key -> {key, title, type, mode, group, ts, excluded, laps:[]}
    this.order = [];
    this.names = {};                  // driverKey -> nombre visible
    this.result = null;
    this.dirty = true;
    this.keyOf = makeKeyResolver(ranking);
  }
  kkey(driver, kart) { return isGeneric(driver) ? 'K#' + kart : (this.keyOf(driver) || driverKey(driver)); }
  addSession(s) {
    if (this.sessions[s.key]) return this.sessions[s.key];
    const ss = Object.assign({ laps: [], entries: {}, excluded: false }, s);
    this.sessions[s.key] = ss; this.order.push(s.key); this.dirty = true;
    return ss;
  }
  setEntries(key, list) { // list: [{rid, kart, driver}]
    const s = this.sessions[key]; if (!s) return;
    for (const e of list) {
      const k = this.kkey(e.driver, e.kart);
      s.entries[e.rid] = { kart: e.kart, driver: e.driver, key: k };
      if (!this.names[k]) this.names[k] = e.driver;
    }
  }
  addLap(key, lap) { // {rid, kart, driver, time, lap}
    const s = this.sessions[key]; if (!s) return;
    const k = this.kkey(lap.driver, lap.kart);
    if (!this.names[k]) this.names[k] = lap.driver;
    s.cnt = s.cnt || {}; s.cnt[k] = (s.cnt[k] || 0) + 1;
    s.laps.push({ key: k, kart: lap.kart, t: lap.time, n: lap.lap || s.cnt[k], ts: lap.ts || 0, sec: lap.sectors || null });
    this.dirty = true;
  }
  // vueltas válidas y ritmo por (piloto, sesión)
  // Observaciones ya hechas (la clasificación común las recibe así, sin las vueltas una a una)
  setObs(obs, best) { this._fixed = obs; this._wet(best); for (const o of obs) o.wet = !!this.sessions[o.s].wet; this.dirty = true; }
  observations() {
    if (this._fixed) return this._fixed;
    const obs = [];
    // sesiones en mojado: mediana de vuelta >10 % más lenta que la mediana del evento
    // Mojado: se compara cada sesión con las demás DESCONTANDO quién corre en ella (un grupo Silver es más
    // lento por pilotos, no por la pista). Mejor vuelta de cada piloto, piloto y sesión por mínimos cuadrados.
    const bestOf = [];
    for (const sk of this.order) {
      const s = this.sessions[sk]; if (s.laps.length < 3 || s.excluded) continue;
      const by = {};
      for (const l of s.laps) by[l.key] = Math.min(by[l.key] || 1e9, l.t);
      const m = quantile(Object.values(by), 0.5);
      for (const [key, t] of Object.entries(by)) if (t < m * 1.15) bestOf.push({ sk, key, t });
    }
    this._wet(bestOf);
    for (const sk of this.order) {
      const s = this.sessions[sk]; if (s.excluded || s.laps.length < 3) continue;
      const times = s.laps.map(l => l.t);
      const med = quantile(times, 0.5);
      // una vuelta absurda (p. ej. 4 s por un corte de cronometraje) no puede ser la mejor de la sesión
      const best = Math.min(...times.filter(t => t >= 0.85 * med));
      const ruined = this._trafficLaps(s);                        // vueltas estropeadas en un solo sector (tráfico)
      const byD = {};
      for (const l of s.laps) {
        if (l.t < 0.85 * med || l.t > best * 1.07) continue;      // vueltas absurdas / paradas
        if (s.mode === 'r' && l.n <= 1) continue;                  // primera vuelta de carrera (salida)
        if (ruined.has(l)) continue;
        (byD[l.key + '|' + l.kart] = byD[l.key + '|' + l.kart] || []).push(l.t);
      }
      for (const [dk, ts] of Object.entries(byD)) {
        const [key, kart] = dk.split('|');
        const pb = Math.min(...ts);
        const good = ts.filter(t => t <= pb + 1.5).sort((a, b) => a - b);
        const k = Math.min(this.o.bestK, good.length);
        const pace = good.slice(0, k).reduce((a, b) => a + b, 0) / k;
        obs.push({ s: sk, key, kart: +kart || kart, pace, k, n: ts.length, wet: s.wet });
      }
    }
    return obs;
  }
  // Qué sesiones fueron en mojado, descontando quién corría en cada una
  _wet(bestOf) {
    const by = {}, sEff = {}, dEff = {};
    for (const b of bestOf) (by[b.sk] = by[b.sk] || []).push(b.t);
    for (const sk of Object.keys(by)) sEff[sk] = quantile(by[sk], 0.5);
    for (let it = 0; it < 12; it++) {
      const dd = {}, ss = {};
      for (const b of bestOf) (dd[b.key] = dd[b.key] || []).push(b.t - sEff[b.sk]);
      for (const [k, a] of Object.entries(dd)) dEff[k] = quantile(a, 0.5);
      for (const b of bestOf) (ss[b.sk] = ss[b.sk] || []).push(b.t - dEff[b.key]);
      for (const [k, a] of Object.entries(ss)) sEff[k] = quantile(a, 0.5);
    }
    const ref = Math.min(...Object.values(sEff));
    for (const sk of this.order) { const s = this.sessions[sk]; s.wet = s.wetManual != null ? !!s.wetManual : !!(sEff[sk] != null && isFinite(ref) && sEff[sk] > ref * this.o.wetPct); }
  }
  // Con los parciales se ve si una vuelta se perdió en un solo sector (te encontraste tráfico ahí)
  // en vez de ser una vuelta lenta de verdad. Esas vueltas no dicen nada del ritmo: fuera.
  _trafficLaps(s) {
    const out = new Set();
    const byD = {};
    for (const l of s.laps) if (l.sec && l.sec.length >= 2) (byD[l.key + '|' + l.kart] = byD[l.key + '|' + l.kart] || []).push(l);
    for (const laps of Object.values(byD)) {
      if (laps.length < 4) continue;
      const nS = laps[0].sec.length;
      if (laps.some(l => l.sec.length !== nS)) continue;
      const refs = [];
      for (let i = 0; i < nS; i++) refs.push(quantile(laps.map(l => l.sec[i]), 0.4));
      for (const l of laps) {
        let worst = 0, worstI = -1, sum = 0;
        for (let i = 0; i < nS; i++) { const d = l.sec[i] - refs[i]; sum += d; if (d > worst) { worst = d; worstI = i; } }
        // la vuelta se pierde casi entera en un sector: tráfico, no ritmo
        if (worstI >= 0 && worst > 0.5 && worst > sum * 0.8) out.add(l);
      }
    }
    return out;
  }
  // Ajuste conjunto: ritmo = pista(sesión) + piloto (+ piloto en mojado) + kart(sesión) (+ kart en mojado) + ruido
  // - El kart puede cambiar poco a poco de una sesión a otra (paseo aleatorio): un kart que cae se ve caer,
  //   y lo de hace muchas sesiones pesa menos que lo de ahora.
  // - El mojado tiene su propia diferencia por kart y por piloto: lo que hizo un kart en mojado no lo
  //   convierte en avión en seco (ni al revés).
  // - La lectura que se enseña es la de AHORA: la última sesión y sus condiciones.
  // - Las incertidumbres se recalibran con los propios residuos: si el evento es más ruidoso de lo previsto,
  //   la app se fía menos (y marca menos).
  fit() {
    if (!this.dirty && this.result) return this.result;
    const obs = this.observations();
    const o = this.o;
    if (!obs.length) { this.result = { karts: [], drivers: [], sessions: {}, kartMap: {}, drvMap: {}, L: 60, sc: 1, nObs: 0, obs: [], wetNow: false }; this.dirty = false; return this.result; }
    const dryObs = obs.filter(x => !x.wet);
    const L = quantile((dryObs.length ? dryObs : obs).map(x => x.pace), 0.5);
    const sc = L / 60;
    // sesiones en orden de tiempo (las que tienen vueltas válidas)
    const S = this.order.filter(sk => obs.some(x => x.s === sk));
    const D = [...new Set(obs.map(x => x.key))], K = [...new Set(obs.map(x => String(x.kart)))];
    const wetS = new Set(obs.filter(x => x.wet).map(x => x.s));
    const anyWet = wetS.size > 0;
    let n = 0;
    const si = {}, di = {}, dwi = {}, kti = {}, kwi = {};
    S.forEach(s => si[s] = n++);
    D.forEach(d => di[d] = n++);
    if (anyWet) D.forEach(d => dwi[d] = n++);
    K.forEach(k => { kti[k] = S.map(() => n++); });
    if (anyWet) K.forEach(k => kwi[k] = n++);
    const pr = this.driverPriors(D, L);
    const prec = new Float64Array(n), pm = new Float64Array(n);
    for (const s of S) prec[si[s]] = 1e-6;
    D.forEach(d => { const p = pr[d]; prec[di[d]] = 1 / (p.sd * p.sd); pm[di[d]] = p.mean; if (anyWet) prec[dwi[d]] = 1 / Math.pow(o.wetDrvSd * sc, 2); });
    const vk = Math.pow(o.kartPriorSd * sc, 2), vq = Math.pow(o.driftSd * sc, 2);
    if (anyWet) K.forEach(k => { prec[kwi[k]] = 1 / Math.pow(o.wetKartSd * sc, 2); });
    const sMean = {};
    for (const x of obs) (sMean[x.s] = sMean[x.s] || []).push(x.pace);
    S.forEach(s => { pm[si[s]] = quantile(sMean[s], 0.5); });
    const idxOf = ob => {
      const r = [si[ob.s], di[ob.key], kti[String(ob.kart)][S.indexOf(ob.s)]];
      if (ob.wet) r.push(dwi[ob.key], kwi[String(ob.kart)]);
      return r;
    };
    const baseVar = ob => Math.pow(o.lapSd * sc, 2) / ob.k + Math.pow(o.paceSd * sc, 2);
    let w = obs.map(() => 1), x, Lc;
    for (let it = 0; it < 3; it++) {
      const A = new Float64Array(n * n), b = new Float64Array(n);
      for (let i = 0; i < n; i++) { A[i * n + i] += prec[i]; b[i] += prec[i] * pm[i]; }
      // karts: el primero con su prior; de una sesión a la siguiente, paseo aleatorio
      for (const k of K) {
        const ix = kti[k];
        A[ix[0] * n + ix[0]] += 1 / vk;
        for (let j = 1; j < ix.length; j++) {
          const a = ix[j - 1], c = ix[j];
          A[a * n + a] += 1 / vq; A[c * n + c] += 1 / vq; A[a * n + c] -= 1 / vq; A[c * n + a] -= 1 / vq;
        }
      }
      obs.forEach((ob, j) => {
        const v = baseVar(ob) / w[j];
        const idx = idxOf(ob);
        for (const a of idx) { b[a] += ob.pace / v; for (const c of idx) A[a * n + c] += 1 / v; }
      });
      Lc = cholesky(A, n);
      x = cholSolve(Lc, n, b);
      // Huber: rebajar peso a observaciones raras (kart averiado, trompo...)
      obs.forEach((ob, j) => {
        const r = (ob.pace - idxOf(ob).reduce((a, i) => a + x[i], 0)) / Math.sqrt(baseVar(ob));
        ob.resid = r; w[j] = Math.abs(r) > 2.5 ? 2.5 / Math.abs(r) : 1;
      });
    }
    // calibración: si los residuos son más grandes de lo esperado, todas las incertidumbres crecen
    // (cada residuo se corrige por lo que esa misma observación ha movido el ajuste: 1 − h)
    let rr = 0, dfree = 0;
    obs.forEach((ob, j) => {
      const idx = idxOf(ob), e = new Float64Array(n); idx.forEach(i => e[i] += 1);
      const z = cholSolve(Lc, n, e), v = baseVar(ob) / w[j];
      const h = Math.min(0.99, idx.reduce((a, i) => a + z[i], 0) / v);
      rr += Math.min(ob.resid * ob.resid, 9) * w[j]; dfree += 1 - h;
    });
    const infl = dfree >= 8 ? Math.sqrt(Math.max(1, Math.min(4, rr / dfree))) : 1;
    // lectura de AHORA: último paso del kart (+ mojado si la última sesión fue en mojado)
    const last = S.length - 1, wetNow = wetS.has(S[last]);
    const cur = k => { const c = [kti[k][last]]; if (wetNow) c.push(kwi[k]); return c; };
    const val = c => c.reduce((a, i) => a + x[i], 0);
    const varOf = c => { const e = new Float64Array(n); c.forEach(i => e[i] += 1); const z = cholSolve(Lc, n, e); return c.reduce((a, i) => a + z[i], 0); };
    const kMean = K.reduce((a, k) => a + val(cur(k)), 0) / K.length;
    const thr = o.avionThr * sc;
    let karts = K.map(k => {
      const eff = val(cur(k)) - kMean, sd = Math.sqrt(varOf(cur(k))) * infl;
      const os = obs.filter(ob => String(ob.kart) === k);
      // ¿ha cambiado? diferencia entre ahora y su primera sesión con datos
      const firstS = Math.min(...os.map(ob => S.indexOf(ob.s)));
      const trend = x[kti[k][last]] - x[kti[k][firstS]];
      return {
        kart: isNaN(+k) ? k : +k, eff, sd,
        pFast: normCdf(-eff / sd), pAvion: normCdf((-thr - eff) / sd), pPote: normCdf((eff - thr) / sd),
        label: '', trend,
        // solidez: cuánto ha reducido la incertidumbre lo visto, frente a no saber nada del kart hoy
        solidez: Math.max(0, Math.min(1, 1 - sd / (Math.sqrt(vk + vq * last + (wetNow ? Math.pow(o.wetKartSd * sc, 2) : 0)) * infl))),
        nSes: new Set(os.map(z => z.s)).size, nLaps: os.reduce((a, z) => a + z.n, 0),
        nWet: os.filter(z => z.wet).length,
        drivers: [...new Set(os.map(z => z.key))].map(dk => this.names[dk] || dk),
      };
    });
    // etiquetas: solo los que están claramente lejos de la media, y como mucho 5 por lado
    // (quien ya la tiene la conserva hasta que deja de estar claro: si no, parpadea al pasar rozando el umbral)
    const pA = k => k.pAvion + held(this._was, k.kart, 'avion'), pP = k => k.pPote + held(this._was, k.kart, 'pote');
    const av = karts.filter(k => pA(k) >= o.confThr).sort((a, b) => pA(b) - pA(a) || a.eff - b.eff).slice(0, o.maxLabel);
    const po = karts.filter(k => pP(k) >= o.confThr).sort((a, b) => pP(b) - pP(a) || b.eff - a.eff).slice(0, o.maxLabel);
    av.forEach(k => k.label = 'avion'); po.forEach(k => k.label = 'pote');
    this._was = {}; for (const k of karts) if (k.label) this._was[k.kart] = k.label;
    karts = karts.sort((a, b) => a.eff - b.eff);
    // karts que han salido a pista pero aún no tienen vueltas válidas: también se enseñan (sin datos)
    const seenK = new Set(K);
    for (const sk of this.order) { const s = this.sessions[sk];
      for (const e of Object.values(s.entries || {})) if (e.kart != null && e.kart !== '' && !seenK.has(String(e.kart))) { seenK.add(String(e.kart)); karts.push({ kart: isNaN(+e.kart) ? e.kart : +e.kart, eff: 0, sd: o.kartPriorSd * sc, pFast: 0.5, pAvion: 0, pPote: 0, label: '', trend: 0, solidez: 0, nSes: 0, nLaps: 0, nWet: 0, drivers: [] }); }
      for (const l of s.laps) if (l.kart != null && !seenK.has(String(l.kart))) { seenK.add(String(l.kart)); karts.push({ kart: isNaN(+l.kart) ? l.kart : +l.kart, eff: 0, sd: o.kartPriorSd * sc, pFast: 0.5, pAvion: 0, pPote: 0, label: '', trend: 0, solidez: 0, nSes: 0, nLaps: 0, nWet: 0, drivers: [] }); }
    }
    const dg = invDiag(Lc, n, D.map(d => di[d]));
    const drivers = D.map(d => ({ key: d, name: this.names[d] || d, eff: x[di[d]], sd: Math.sqrt(dg[di[d]]) * infl, prior: pr[d] }))
      .sort((a, b) => a.eff - b.eff);
    const sessions = {}; S.forEach(s => sessions[s] = x[si[s]]);
    const kartMap = {}; karts.forEach(k => kartMap[String(k.kart)] = k);
    const drvMap = {}; drivers.forEach(d => drvMap[d.key] = d);
    this.result = { karts, drivers, sessions, kartMap, drvMap, L, sc, nObs: obs.length, obs, wetNow, infl };
    this.dirty = false;
    return this.result;
  }
  driverPriors(D, L) {
    const out = {};
    const R = this.ranking;
    const lv = [];
    for (const d of D) { const r = R && !d.startsWith('K#') ? R.get(d) : null; if (r) lv.push(r.lvl); }
    const m = lv.length ? lv.reduce((a, b) => a + b, 0) / lv.length : 0;
    const qUnknown = R ? R.quantileLvl(this.o.unknownQ) : m + 0.5;
    for (const d of D) {
      const r = R && !d.startsWith('K#') ? R.get(d) : null;
      if (r) out[d] = { mean: (r.lvl - m) * L / 100, sd: L / 100 * (this.o.rankSdPct + 0.30 / Math.max(1, r.carreras)), ranked: true, lvl: r.lvl, puesto: r.puesto };
      else out[d] = { mean: (qUnknown - m) * L / 100, sd: L / 100 * this.o.unknownSdPct, ranked: false };
    }
    return out;
  }
  // ritmo esperado (s relativos) de un piloto con un kart (kart puede ser null = kart medio)
  pace(key, kart) {
    const r = this.fit();
    let mean = 0, v = 0;
    const d = r.drvMap[key];
    if (d) { mean += d.eff; v += d.sd * d.sd; }
    else { const p = this.driverPriors([key], r.L)[key]; // piloto que aún no ha rodado
      // alinear con la escala del ajuste: usar media de pilotos ajustados con ranking
      mean += p.mean + this._priorOffset(); v += p.sd * p.sd; }
    if (kart != null && r.kartMap[String(kart)]) { const k = r.kartMap[String(kart)]; mean += k.eff; v += k.sd * k.sd; }
    else if (kart != null) v += Math.pow(this.o.kartPriorSd * r.sc, 2);
    return { mean, sd: Math.sqrt(v) };
  }
  _priorOffset() { // diferencia media entre estimación y prior de los pilotos ya ajustados
    const r = this.result; if (!r || !r.drivers.length) return 0;
    let s = 0, n = 0; for (const d of r.drivers) { s += d.eff - d.prior.mean; n++; }
    return n ? s / n : 0;
  }
  // nivel de cada piloto SOLO con este evento (para actualizar la clasificación al final)
  eventOnlyLevels(once) {
    const saved = this.ranking; this.ranking = null; this.dirty = true;
    const r = this.fit();
    this.ranking = saved; this.dirty = true;
    const best = Math.min(...r.drivers.map(d => d.eff));
    const counts = {}; for (const ob of r.obs) counts[ob.key] = (counts[ob.key] || 0) + 1;
    const out = r.drivers.filter(d => !d.key.startsWith('K#')).map(d => ({ key: d.key, name: d.name, pct: (d.eff - best) / r.L * 100, n: counts[d.key] || 0 }));
    if (!once) this.fit();
    return out;
  }
  toJSON() { return { sessions: this.sessions, order: this.order, names: this.names }; }
  load(j) { this.sessions = j.sessions || {}; this.order = j.order || []; this.names = j.names || {}; this.dirty = true; }
}

module.exports = { EventModel, normCdf, quantile };

};
mods["standings"] = function (module, exports, require) {
'use strict';
// La clasificación común: de las carreras que mandan las apps a una sola clasificación.
// Es una cuenta pura: con los mismos datos sale SIEMPRE lo mismo, en cualquier dispositivo y en cualquier orden.
//   sesión grabada → «entrada» (contribution) → se juntan las repetidas (mergeSessions) → eventos → niveles → puestos
const { norm, isGeneric, driverKey, findPerson, titleCase } = require('./names');
const { EventModel } = require('./model');
const { Ranking } = require('./ranking');

const DAY = 864e5, V = 1;
const O = {
  minRows: 5,        // pilotos con nombre para que una sesión sirva
  minKnown: 3,       // de ellos, cuántos tienen que estar ya en la clasificación (si no, no hay con qué compararla)
  minEvent: 8,       // pilotos distintos en el evento
  maxMin: 45,        // una sesión sprint no dura más
  maxLaps: 60,       // ni nadie da tantas vueltas
  maxAgeDays: 800,   // lo de hace más de dos años ya no pesa
};
// circuitos de fuera: lo que se corre allí cuenta para los de aquí, pero no mete a gente nueva en la lista
const AWAY = new Set(['karting-rivas', 'circuito-dr7', 'henakart', 'kartcenter-campillos', 'karting-cabanillas', 'karting-lossantos', 'karting-pinto', 'karting-sevilla', 'kartodromo-lucas-guerrero', 'karting-ariza', 'karting-zuera']);

// ---------- identificador: depende solo del contenido ----------
function hash(s) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (b >>> 0).toString(16).padStart(8, '0') + (a >>> 0).toString(16).padStart(8, '0');
}
const idOf = e => hash(JSON.stringify(e));
const person = n => { const t = norm(n).split(' '); return !isGeneric(n) && t.length >= 2 && t.join('').length >= 5; };

// ---------- 1) una sesión terminada → una entrada ----------
// rows: [nombre, kart, ritmo ms, vueltas del ritmo, vueltas válidas, mejor ms]
function contribution(model, sk, slug) {
  const s = model.sessions[sk]; if (!s || s.excluded || !s.laps.length) return null;
  const by = {}; for (const l of s.laps) by[l.key + '|' + l.kart] = Math.min(by[l.key + '|' + l.kart] || 1e9, l.t);
  const rows = model.observations().filter(o => o.s === sk && person(model.names[o.key] || o.key))
    .map(o => [String(model.names[o.key] || o.key).trim().slice(0, 48), o.kart, Math.round(o.pace * 1000), o.k, o.n, Math.round((by[o.key + '|' + o.kart] || o.pace) * 1000)])
    .sort((a, b) => a[2] - b[2] || (a[0] < b[0] ? -1 : 1));
  const ts = s.laps.map(l => l.ts < 1e11 ? Math.round(l.ts * 1000) : l.ts).filter(Boolean); if (!ts.length || rows.length < O.minRows) return null;
  // una resistencia aquí no pinta nada: dura más, o el live timing pone el tiempo de cada piloto junto al nombre
  if (Math.max(...ts) - Math.min(...ts) > O.maxMin * 6e4 || rows.some(r => r[4] > O.maxLaps || /\[\d+:\d\d\]/.test(r[0]))) return null;
  const T = s.titles || {};
  return { v: V, c: slug, t: [T.title1 || '', T.title2 || ''].map(x => String(x).slice(0, 80)), k: s.cls.type, g: s.cls.group || '', r: s.cls.tier || '', m: s.mode || '', a: Math.min(...ts), b: Math.max(...ts), w: s.wetManual != null ? (s.wetManual ? 1 : 0) : -1, rows };
}
// ¿Vale la pena mandarla? Con menos de 3 conocidos es una tanda cualquiera de alquiler, no una carrera nuestra
function worth(e, ranking) {
  if (!e) return false;
  const idx = people(ranking.data.pilots); let n = 0;
  for (const r of e.rows) { const f = findPerson(r[0], idx); if (f && f.key) n++; }
  return n >= O.minKnown;
}
// Lo que llega de fuera no se da por bueno: se comprueba campo a campo
function valid(e, now) {
  const num = (x, a, b) => typeof x === 'number' && isFinite(x) && x >= a && x <= b;
  if (!e || e.v !== V || typeof e.c !== 'string' || !/^[a-z0-9_.-]{2,60}$/.test(e.c)) return false;
  if (!Array.isArray(e.t) || e.t.length !== 2 || !Array.isArray(e.rows) || e.rows.length < O.minRows || e.rows.length > 120) return false;
  if (!num(e.a, 1.5e12, 4e12) || !num(e.b, e.a, e.a + O.maxMin * 6e4)) return false;
  if (now && (e.a > now + DAY || e.a < now - O.maxAgeDays * DAY)) return false;
  if (e.k === 'PROMO') return false;
  for (const r of e.rows) if (!Array.isArray(r) || r.length !== 6 || typeof r[0] !== 'string' || !person(r[0]) || !num(r[2], 15e3, 3e5) || !num(r[3], 1, 3) || !num(r[4], 1, O.maxLaps) || !num(r[5], 15e3, 3e5) || r[5] > r[2] + 1) return false;
  return true;
}

// ---------- 2) la misma sesión grabada por varios → una sola ----------
function same(x, y) {
  if (x.c !== y.c || Math.abs(x.a - y.a) > 1.5 * DAY) return false;
  // en un circuito solo hay una sesión a la vez: si se pisan en el tiempo, es la misma
  const ov = Math.min(x.b, y.b) - Math.max(x.a, y.a), sh = Math.max(1, Math.min(x.b - x.a, y.b - y.a));
  const bx = {}; for (const r of x.rows) bx[norm(r[0])] = r[5];
  let both = 0, eq = 0; for (const r of y.rows) { const b = bx[norm(r[0])]; if (b != null) { both++; if (Math.abs(b - r[5]) <= 1) eq++; } }
  if (ov / sh >= 0.5 && both >= Math.min(x.rows.length, y.rows.length) * 0.4) return true;
  // y si un reloj va mal, los tiempos la delatan: las mejores vueltas son idénticas a la milésima
  return both >= 4 && eq >= both * 0.6;
}
function mergeSessions(list) {
  const E = list.slice().sort((p, q) => p.e.c < q.e.c ? -1 : p.e.c > q.e.c ? 1 : p.e.a - q.e.a || (p.id < q.id ? -1 : 1));
  const up = E.map((_, i) => i), find = i => up[i] === i ? i : (up[i] = find(up[i]));
  for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length && E[j].e.c === E[i].e.c && E[j].e.a - E[i].e.a <= 1.5 * DAY; j++) if (find(i) !== find(j) && same(E[i].e, E[j].e)) up[find(j)] = find(i);
  const G = {}; E.forEach((x, i) => { const r = find(i); (G[r] = G[r] || []).push(x); });
  const laps = e => e.rows.reduce((a, r) => a + r[4], 0);
  return Object.values(G).map(g => {
    // manda la grabación más completa; las otras solo rellenan lo que le falte
    g.sort((p, q) => laps(q.e) - laps(p.e) || (p.id < q.id ? -1 : 1));
    const seen = {}, twice = new Set();
    for (const x of g) { const own = {}; for (const r of x.e.rows) { const n = norm(r[0]); if (own[n]) twice.add(n); own[n] = 1; if (!seen[n] || r[4] > seen[n][4]) seen[n] = r; } }
    const rows = Object.entries(seen).filter(([n]) => !twice.has(n)).map(([, r]) => r).sort((p, q) => p[2] - q[2] || (norm(p[0]) < norm(q[0]) ? -1 : 1));
    // la hora: la mediana, para que un reloj mal puesto no cambie el día
    const mid = f => { const a = g.map(f).sort((p, q) => p - q); return a[(a.length - 1) >> 1]; };
    return Object.assign({}, g[0].e, { rows, a: mid(x => x.e.a), b: mid(x => x.e.b), ids: g.map(x => x.id).sort(), n: g.length });
  }).sort((p, q) => p.a - q.a || (p.ids[0] < q.ids[0] ? -1 : 1));
}

// ---------- 3) personas ----------
function people(pilots) { const idx = []; for (const p of pilots) for (const n of [p.piloto || p.key].concat(p.alias || [])) idx.push({ key: p.key, toks: norm(n).split(' ') }); return idx; }
function newPerson(D, idx, name) {
  let key = driverKey(name); if (D.byKey[key]) key = norm(name); if (D.byKey[key]) return null;
  const p = { key, piloto: titleCase(name), lvl: 0, carreras: 0 }; D.pilots.push(p); D.byKey[key] = p; idx.push({ key, toks: norm(name).split(' ') });
  return p;
}
function addName(p, idx, name) {
  const n = norm(name); if (n === norm(p.piloto) || (p.alias || []).includes(n)) return;
  (p.alias = p.alias || []).push(n); idx.push({ key: p.key, toks: n.split(' ') });
}
// La oficial de partida: claves al día y las erratas juntas (media según las sesiones de cada una)
function cleanBase(base) {
  const E = Object.keys(base.events || {}), D = { pilots: [], byKey: {} }, idx = [];
  const w = p => E.reduce((a, e) => a + (p[e] != null ? (p['n_' + e] || 3) : 0), 0);
  for (const q of (base.pilots || []).slice().sort((a, b) => norm(b.piloto).split(' ').length - norm(a.piloto).split(' ').length || w(b) - w(a) || (a.piloto < b.piloto ? -1 : 1))) {
    const f = findPerson(q.piloto, idx); let p = f && f.key ? D.byKey[f.key] : null;
    if (p) addName(p, idx, q.piloto); else { p = newPerson(D, idx, q.piloto); if (!p) continue; p.piloto = q.piloto; }
    for (const e of E) if (q[e] != null) {
      const n = q['n_' + e] != null ? q['n_' + e] : 3, n0 = p['n_' + e] || 0;
      p[e] = p[e] != null ? +((p[e] * n0 + q[e] * n) / Math.max(1, n0 + n)).toFixed(3) : q[e]; p['n_' + e] = n0 + n;
    }
  }
  return { D, idx, events: Object.assign({}, base.events), meta: JSON.parse(JSON.stringify(base.eventMeta || {})) };
}

// ---------- 4) nivel de cada piloto en un evento (sin el kart ni la pista) ----------
function eventLevels(sessions, keyOf) {
  const m = new EventModel(null), obs = [], best = [];
  sessions.forEach((s, i) => {
    const sk = 's' + i; m.addSession({ key: sk, titles: {}, title: '', mode: s.m, ts: s.a, cls: { type: s.k }, wetManual: s.w >= 0 ? !!s.w : null });
    for (const r of s.rows) { const key = keyOf(r[0]); if (!key) continue; m.names[key] = r[0]; obs.push({ s: sk, key, kart: r[1], pace: r[2] / 1000, k: r[3], n: r[4], wet: false }); best.push({ sk, key, t: r[5] / 1000 }); }
  });
  m.setObs(obs, best);
  return m.eventOnlyLevels(true);
}
// ¿Se parece a lo que ya sabemos de esos pilotos? Un evento al revés es un error (o una broma), no una carrera
function rankCorr(a, b) {
  const rk = v => { const o = v.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]), r = []; o.forEach(([, i], j) => r[i] = j); return r; };
  const x = rk(a), y = rk(b), n = x.length, m = (n - 1) / 2; let s = 0, d = 0; for (let i = 0; i < n; i++) { s += (x[i] - m) * (y[i] - m); d += (x[i] - m) ** 2; }
  return d ? s / d : 0;
}

// ---------- 5) todo junto ----------
// entries: [{id, e}]. opts.void: ids anulados. opts.exclude: evento que no se cuenta (el que se está corriendo).
// opts.memo: lo ya calculado de cada evento (depende solo de sus sesiones y de quién es quién), para no rehacerlo cada vez.
function compute(base, entries, opts) {
  opts = opts || {};
  const B = cleanBase(base || { events: {}, pilots: [] }), { D, idx } = B, bad = new Set(opts.void || []), issues = [];
  const uniq = {}; for (const x of entries || []) if (x && valid(x.e, opts.now) && idOf(x.e) === x.id) uniq[x.id] = x;
  const ses = mergeSessions(Object.values(uniq)).filter(s => !s.ids.some(i => bad.has(i)));
  const used = new Set(), evs = {}; for (const s of ses) { const d = new Date(s.a + 36e5).toISOString().slice(0, 10), id = 'ev_' + d + '_' + s.c; (evs[id] = evs[id] || { id, d, c: s.c, s: [] }).s.push(s); }
  const list = Object.values(evs).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : a.c < b.c ? -1 : 1);
  let gen = String((base && base.generated) || ''); const R = new Ranking({ events: B.events, eventMeta: B.meta, pilots: D.pilots });
  const today = () => { const last = Object.values(B.events).sort().pop() || gen; return gen > last ? gen : last; };
  R.recompute(today());
  for (const ev of list) {
    if (opts.exclude && ev.id === opts.exclude) continue;
    const cnt = {}; for (const s of ev.s) for (const r of s.rows) { const n = norm(r[0]); (cnt[n] = cnt[n] || { name: r[0], ses: new Set(), laps: 0 }).ses.add(s); cnt[n].laps += r[4]; }
    const names = Object.entries(cnt).sort((p, q) => q[0].split(' ').length - p[0].split(' ').length || q[1].laps - p[1].laps || (p[0] < q[0] ? -1 : 1));
    // quién es cada uno: dos nombres de una misma sesión son siempre dos personas
    const map = {}, taken = {}, fresh = []; let known = 0; const idx2 = idx.slice();
    const place = (n, x, key) => { map[n] = key; (taken[key] = taken[key] || []).push(x); };
    for (const [n, x] of names) {
      const clash = k => (taken[k] || []).some(o => [...o.ses].some(s => x.ses.has(s)));
      const f = findPerson(n, idx2, clash);
      if (f && f.ambiguous) { issues.push({ ev: ev.id, name: x.name, why: 'ambiguous' }); continue; }
      if (f) { place(n, x, f.key); if (D.byKey[f.key] && Object.keys(B.events).some(e => D.byKey[f.key][e] != null)) known++; }
      else { const key = '+' + n; idx2.push({ key, toks: n.split(' ') }); fresh.push([key, x.name]); place(n, x, key); }
    }
    const total = new Set(Object.values(map)).size, meta = { name: titleCase(ev.s.map(s => s.t[0]).filter(Boolean)[0] || ev.c), c: ev.c, pilots: total, sessions: ev.s.length, by: Math.max(...ev.s.map(s => s.n)) };
    // hace falta al menos una carrera: unos entrenos sueltos (o los de una resistencia) no son un evento
    if (!ev.s.some(s => s.k !== 'Q')) { issues.push({ ev: ev.id, why: 'norace' }); continue; }
    if (known < O.minKnown || total < O.minEvent) { issues.push({ ev: ev.id, why: 'few', known, total }); continue; }
    const mk = opts.memo && hash(JSON.stringify([ev.s.map(s => s.ids), Object.entries(map)]));
    let raw = mk && opts.memo[mk]; if (!Array.isArray(raw)) { raw = eventLevels(ev.s, n => map[norm(n)]).map(r => [r.key, r.pct, r.n]); if (mk) opts.memo[mk] = raw; }
    used.add(mk);
    const lv = raw.map(r => ({ key: r[0], pct: r[1], n: r[2] })).filter(r => r.n >= 1 && isFinite(r.pct));
    const anc = lv.filter(r => D.byKey[r.key] && D.byKey[r.key].lvl != null && D.byKey[r.key].carreras > 0);
    if (anc.length >= 6 && rankCorr(anc.map(r => D.byKey[r.key].lvl), anc.map(r => r.pct)) < (anc.length >= 10 ? 0.1 : -0.2)) { issues.push({ ev: ev.id, why: 'odd' }); continue; }
    const real = {}; for (const [key, name] of fresh) { if (AWAY.has(ev.c)) continue; const p = newPerson(D, idx, name); if (p) real[key] = p.key; else issues.push({ ev: ev.id, name, why: 'ambiguous' }); }
    for (const [n, k] of Object.entries(map)) { const p = D.byKey[real[k] || k]; if (p) addName(p, idx, cnt[n].name); }
    for (const r of lv) { const p = D.byKey[real[r.key] || r.key]; if (!p) continue; p[ev.id] = +r.pct.toFixed(3); p['n_' + ev.id] = r.n; }
    B.events[ev.id] = ev.d; B.meta[ev.id] = meta; R.data.pilots = D.pilots; R._index(); R.recompute(today());
  }
  if (opts.memo && !opts.exclude) for (const k of Object.keys(opts.memo)) if (!used.has(k)) delete opts.memo[k];
  return Object.assign(R.toJSON(), { generated: today(), base: gen, issues, nEntries: Object.keys(uniq).length });
}

module.exports = { contribution, worth, valid, idOf, mergeSessions, compute, cleanBase, person, OPTS: O, V };

};
mods["cloud"] = function (module, exports, require) {
'use strict';
// La clasificación en la nube: manda cada carrera terminada y se baja lo que hayan mandado los demás.
// No calcula ni decide nada (eso es standings.js). Aquí solo está el ir y venir, pensado para una red mala:
//  - lo que hay que mandar se guarda en el dispositivo y se reintenta hasta que la nube confirma que lo tiene;
//  - mandar dos veces lo mismo no hace nada (el identificador sale del contenido);
//  - sin conexión se usa lo último descargado, y lo tuyo ya cuenta aunque aún no haya salido.
const EventEmitter = require('events');
const { compute, valid, idOf, worth, contribution } = require('./standings');
const { Ranking } = require('./ranking');

class CloudRanking extends EventEmitter {
  // o: { url, base, load(), save(estado), fetch, now, share }
  constructor(o) {
    super();
    this.o = Object.assign({ url: '', share: true, now: () => Date.now(), timeout: 15000 }, o);
    this.url = String(this.o.url || '').replace(/\/+$/, '');
    this.st = { entries: {}, out: {}, voids: [], cursor: 0, last: 0, done: {}, memo: {}, ver: '' };
    this.busy = null; this.error = null; this._cache = {};
  }
  restore(s) { if (s && typeof s === 'object') for (const k of Object.keys(this.st)) if (s[k] != null && typeof s[k] === typeof this.st[k]) this.st[k] = s[k];
    // con otra versión de la app la cuenta puede ser otra: no se aprovecha nada de lo calculado
    const v = String(this.o.ver || ''); if (this.st.ver !== v || !v) { this.st.memo = {}; this.st.ver = v; }
    this._touch(); return this; }
  async init() { return this.restore(await this.o.load()); }
  _touch() { this._cache = {}; this.ver = (this.ver || 0) + 1; }
  _save() { return Promise.resolve(this.o.save(this.st)).catch(() => {}); }
  // ---------- la clasificación, con todo lo que se sabe ahora ----------
  data(exclude) {
    const k = exclude || '';
    if (!this._cache[k]) { const m = Object.assign({}, this.st.entries, this.st.out); this._cache[k] = compute(this.o.base, Object.entries(m).map(([id, x]) => ({ id, e: x.e })), { void: this.st.voids, now: this.o.now(), exclude, memo: this.st.memo }); }
    return this._cache[k];
  }
  ranking(exclude) { return new Ranking(JSON.parse(JSON.stringify(this.data(exclude)))); }
  pending() { return Object.keys(this.st.out).length; }
  status() { return { on: !!this.url, last: this.st.last, pending: this.pending(), error: this.error, busy: !!this.busy, events: Object.keys(this.data().events).length, share: this.o.share }; }
  // ---------- mandar ----------
  // Apunta una sesión terminada. Devuelve true si es nueva.
  add(e) {
    if (!valid(e, this.o.now())) return false;
    const id = idOf(e); if (this.st.entries[id] || this.st.out[id]) return false;
    // una versión más completa de la misma sesión desde este mismo dispositivo sustituye a la que aún no ha salido
    for (const [k, x] of Object.entries(this.st.out)) if (x.e.c === e.c && x.e.a === e.a && x.e.t.join() === e.t.join()) delete this.st.out[k];
    this.st.out[id] = { e, tries: 0 }; this._touch(); this._save(); this.emit('change'); return true;
  }
  // Todas las sesiones terminadas de un evento que merezcan la pena (skip: la que aún se está corriendo)
  addEvent(model, slug, skip) {
    if (!slug) return 0; let n = 0; const rk = { data: this.data() };
    for (const sk of model.order.slice()) { if (sk === skip) continue; const e = contribution(model, sk, slug); if (worth(e, rk) && this.add(e)) n++; }
    return n;
  }
  async _req(path, opt) {
    const ac = typeof AbortController !== 'undefined' ? new AbortController() : null, tm = ac && setTimeout(() => ac.abort(), this.o.timeout);
    try { const r = await this.o.fetch(this.url + path, Object.assign({ cache: 'no-store' }, opt, ac ? { signal: ac.signal } : {})); let j = null; try { j = await r.json(); } catch (e) {} return { ok: r.ok, status: r.status, j }; }
    finally { if (tm) clearTimeout(tm); }
  }
  async _push() {
    if (!this.o.share) return;
    for (const [id, x] of Object.entries(this.st.out)) {
      const doc = { c: x.e.c, a: x.e.a, d: JSON.stringify(x.e), at: { '.sv': 'timestamp' } };
      let r = await this._req('/s/' + id + '.json', { method: 'PUT', body: JSON.stringify(doc) });
      // la nube no deja tocar lo que ya tiene: si dice que no, se mira si es que ya estaba
      if (!r.ok) { const q = await this._req('/s/' + id + '/at.json'); if (q.ok && typeof q.j === 'number') r = q; }
      if (r.ok) { this.st.entries[id] = { e: x.e }; delete this.st.out[id]; this._touch(); }
      else { x.tries++; if (r.status >= 500 || r.status === 429) throw new Error('HTTP ' + r.status); if (r.status === 400 || x.tries > 40) delete this.st.out[id]; }
    }
  }
  async _pull() {
    // se repite un minuto por si dos envíos llegaron a la vez; los repetidos no molestan
    const from = Math.max(0, this.st.cursor - 60000);
    const r = await this._req('/s.json?orderBy=' + encodeURIComponent('"at"') + '&startAt=' + from);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    let n = 0;
    for (const [id, doc] of Object.entries(r.j || {})) {
      if (!doc || typeof doc.at !== 'number') continue;
      this.st.cursor = Math.max(this.st.cursor, doc.at);
      if (this.st.entries[id]) continue;
      let e = null; try { e = JSON.parse(doc.d); } catch (x) {}
      if (!e || idOf(e) !== id || !valid(e, this.o.now())) continue;
      this.st.entries[id] = { e }; delete this.st.out[id]; n++;
    }
    const v = await this._req('/x.json');
    if (v.ok) { const l = Object.keys(v.j || {}).sort(); if (l.join() !== this.st.voids.join()) { this.st.voids = l; n++; } }
    if (n) this._touch();
    return n;
  }
  // Se puede llamar cuando se quiera: si ya hay una en marcha, se espera a esa
  sync() {
    if (this.busy) return this.busy;
    if (!this.url) return Promise.resolve({ off: true });
    this.busy = (async () => {
      const v0 = this.ver; let n = 0;
      try { n = await this._pull(); await this._push(); this.st.last = this.o.now(); this.error = null; }
      catch (e) { this.error = e && e.name === 'AbortError' ? 'timeout' : String((e && e.message) || e); }
      await this._save(); this.busy = null; if (this.ver !== v0) this.emit('change'); this.emit('sync');
      return { n, error: this.error };
    })();
    return this.busy;
  }
}
module.exports = { CloudRanking };

};
mods["predictor"] = function (module, exports, require) {
'use strict';
// Predicción de resultados por Monte Carlo a partir del ritmo (piloto + kart) y su incertidumbre.
function randn(rng) { let u = 0, v = 0; while (!u) u = rng(); while (!v) v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
function mulberry(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// entries: [{key, name, kart, pace:{mean, sd}, grid?}]  type: 'Q' | 'R'
// opts: {laps, gridCost (s por puesto de parrilla), raceSd (s por carrera), qualySd (s), sims}
function simulate(entries, type, opts) {
  opts = Object.assign({ laps: 12, gridCost: 0.22, raceSd: 1.2, qualySd: 0.12, sims: 3000, seed: 7 }, opts || {});
  const n = entries.length; if (!n) return [];
  const rng = mulberry(opts.seed);
  const posSum = new Float64Array(n), dist = entries.map(() => new Float64Array(n));
  const perf = new Float64Array(n);
  const idx = [...Array(n).keys()];
  for (let s = 0; s < opts.sims; s++) {
    for (let i = 0; i < n; i++) {
      const e = entries[i];
      const p = e.pace.mean + e.pace.sd * randn(rng);    // incertidumbre del ritmo real
      if (type === 'Q') perf[i] = p + opts.qualySd * randn(rng);
      else if (e.gapNow != null) perf[i] = e.gapNow + p * opts.laps + opts.raceSd * Math.sqrt(opts.laps / 12) * randn(rng);
      else perf[i] = p * opts.laps + opts.raceSd * randn(rng) + (e.grid ? (e.grid - 1) * opts.gridCost : (n / 2) * opts.gridCost);
    }
    idx.sort((a, b) => perf[a] - perf[b]);
    for (let r = 0; r < n; r++) { posSum[idx[r]] += r + 1; dist[idx[r]][r] += 1; }
  }
  return entries.map((e, i) => ({
    ...e, expPos: posSum[i] / opts.sims,
    probs: Array.from(dist[i], v => v / opts.sims),
  })).sort((a, b) => a.expPos - b.expPos || a.pace.mean - b.pace.mean);
}
// Probabilidad de acabar entre los "top" primeros
function probTop(res, key, top) {
  const r = res.find(x => x.key === key); if (!r) return null;
  return r.probs.slice(0, top).reduce((a, b) => a + b, 0);
}
// Ventana de 5 alrededor de un piloto: 2 arriba y 2 abajo (o los 4 siguientes/anteriores en los extremos)
function window5(list, key) {
  const i = list.findIndex(x => x.key === key); if (i < 0) return list.slice(0, 5);
  let a = i - 2, b = i + 3;
  if (a < 0) { b -= a; a = 0; }
  if (b > list.length) { a -= b - list.length; b = list.length; a = Math.max(0, a); }
  return list.slice(a, b);
}
module.exports = { simulate, probTop, window5, mulberry, randn };

};
mods["projection"] = function (module, exports, require) {
'use strict';
// Simulación de carrera vuelta a vuelta para karts de alquiler.
// La diferencia con una simulación simple es el "tapón": en alquiler, alcanzar a alguien no es pasarlo.
// Si llegas a menos de ~0,35 s y eres más rápido, tienes una probabilidad de adelantar por vuelta;
// mientras no lo consigues, vas a su ritmo (tren de karts). Eso cambia mucho las predicciones reales.
const { mulberry, randn } = require('./predictor');

const DEF = {
  laps: 12,
  gridCost: 1.5,       // s por puesto de parrilla: en sprint de alquiler adelantar es difícil (calibrado con las Open Sprint Osona 2026)
  raceSd: 0.6,         // ruido propio de la carrera (incidentes, tráfico) en s de resultado
  lapSd: 0.22,         // variación de una vuelta a otra
  passGap: 0.35,       // a menos de esto vas "pegado": hay que adelantar
  passBase: 0.35,      // prob. de adelantar por vuelta yendo algo más rápido
  passPerTenth: 0.28,  // cuánto sube esa prob. por cada 0,1 s/vuelta de ventaja
  paceScale: 0.6,      // cuánto se cree la diferencia de ritmo estimada entre pilotos (calibrado con carreras reales)
  sims: 1200,
  seed: 11,
};

// entries: [{key, name, kart, pace:{mean,sd}, grid, gapNow}]  (gapNow = s respecto al líder, si la carrera ya ha empezado)
// Devuelve, por piloto: expPos, probs[], y el tiempo medio final relativo.
function simulateRace(entries, opts) {
  const o = Object.assign({}, DEF, opts || {});
  const n = entries.length;
  if (!n) return [];
  const started = entries.some(e => e.gapNow != null);
  const rng = mulberry(o.seed);
  const posSum = new Float64Array(n), dist = entries.map(() => new Float64Array(n)), endSum = new Float64Array(n);
  const t = new Float64Array(n), pace = new Float64Array(n);
  const idx = [...Array(n).keys()];
  const laps = Math.max(1, Math.round(o.laps));
  for (let s = 0; s < o.sims; s++) {
    for (let i = 0; i < n; i++) {
      const e = entries[i];
      pace[i] = (e.pace.mean + e.pace.sd * randn(rng)) * o.paceScale;
      t[i] = started
        ? (e.gapNow || 0)
        : (e.grid ? (e.grid - 1) * o.gridCost : (n / 2) * o.gridCost) + 0.25 * o.raceSd * randn(rng);
    }
    for (let l = 0; l < laps; l++) {
      // orden actual en pista
      idx.sort((a, b) => t[a] - t[b]);
      const lapT = new Float64Array(n);
      for (let i = 0; i < n; i++) lapT[i] = pace[i] + o.lapSd * randn(rng);
      for (let r = 1; r < n; r++) {
        const me = idx[r], ahead = idx[r - 1];
        const gap = t[me] - t[ahead];
        if (gap > o.passGap) continue;                      // aire libre
        const adv = lapT[ahead] - lapT[me];                 // s/vuelta más rápido que el de delante
        if (adv <= 0) continue;                             // no eres más rápido: no hay problema
        const pPass = Math.min(0.95, o.passBase + adv * 10 * o.passPerTenth);
        if (rng() < pPass) continue;                        // adelanta limpio
        lapT[me] = lapT[ahead] + Math.min(0.08, gap > 0 ? gap * 0.3 : 0.05);  // se queda pegado detrás
      }
      for (let i = 0; i < n; i++) t[i] += lapT[i];
      // pequeño incidente aleatorio (trompo, toque)
      for (let i = 0; i < n; i++) if (rng() < 0.004) t[i] += 1.5 + 2.5 * rng();
    }
    idx.sort((a, b) => t[a] - t[b]);
    const t0 = t[idx[0]];
    for (let r = 0; r < n; r++) { posSum[idx[r]] += r + 1; dist[idx[r]][r] += 1; endSum[idx[r]] += t[idx[r]] - t0; }
  }
  return entries.map((e, i) => ({
    ...e,
    expPos: posSum[i] / o.sims,
    probs: Array.from(dist[i], v => v / o.sims),
    endGap: endSum[i] / o.sims,
  })).sort((a, b) => a.expPos - b.expPos || a.pace.mean - b.pace.mean);
}

// A quién cazas y quién te caza, con la carrera en marcha.
// list: resultado de simulateRace (o de simulate) con gapNow y pace; me: clave del piloto
function chaseList(list, me, lapsLeft) {
  const mine = list.find(x => x.key === me);
  if (!mine || mine.gapNow == null) return null;
  const out = { catching: [], threat: [] };
  for (const r of list) {
    if (r.key === me || r.gapNow == null) continue;
    const gap = +(r.gapNow - mine.gapNow).toFixed(3);       // < 0 = va por delante de ti
    const delta = r.pace.mean - mine.pace.mean;             // > 0 = más lento que tú (le recortas)
    const absGap = Math.abs(gap);
    if (gap < 0 && delta > 0.01) {                          // va delante y es más lento: lo cazas
      const lapsTo = absGap / delta;
      if (lapsTo <= lapsLeft * 1.35) out.catching.push({ key: r.key, name: r.name, kart: r.kart, gap, delta, laps: lapsTo, pos: r.rank });
    } else if (gap > 0 && delta < -0.01) {                  // va detrás y es más rápido: te caza
      const lapsTo = absGap / -delta;
      if (lapsTo <= lapsLeft * 1.35) out.threat.push({ key: r.key, name: r.name, kart: r.kart, gap, delta, laps: lapsTo, pos: r.rank });
    }
  }
  out.catching.sort((a, b) => a.laps - b.laps);
  out.threat.sort((a, b) => a.laps - b.laps);
  return out;
}

module.exports = { simulateRace, chaseList, DEF };

};
mods["calibrate"] = function (module, exports, require) {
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
  const gridCost = Math.min(3, Math.max(0.03, (num + p.lam * p.gridCost) / (den + p.lam)));   // mínimos cuadrados con el valor de siempre como prior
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

};
mods["apexParser"] = function (module, exports, require) {
// Parser del protocolo de Apex Timing (live-data.apex-timing.com).
// Mensajes de texto: líneas "comando|tipo|valor". Ver notas en README.
'use strict';
const EventEmitter = require('events');
const { clean: decodeHtml, parseTime, parseGap, parseKart } = require('./parse');

// Parsea el HTML de la parrilla. Devuelve {cols:{cN:type}, colNames, rows:{rid:{pos, cells:{cN:{cls,val}}}}}
function parseGrid(html) {
  const cols = {}, colNames = {};
  const head = html.match(/<tr[^>]*class="head"[^>]*>([\s\S]*?)<\/tr>/);
  if (head) {
    const re = /<td[^>]*data-id="(c\d+)"[^>]*data-type="([^"]*)"[^>]*>([\s\S]*?)<\/td>/g;
    let m;
    while ((m = re.exec(head[1]))) {
      const name = decodeHtml(m[3]);
      cols[m[1]] = m[2] || typeFromName(name); colNames[m[1]] = name;
    }
  }
  const rows = {};
  const rre = /<tr[^>]*data-id="(r\d+)"(?:[^>]*data-pos="(\d+)")?[^>]*>([\s\S]*?)<\/tr>/g;
  let r;
  while ((r = rre.exec(html))) {
    if (r[1] === 'r0') continue;
    const rid = r[1], body = r[3], cells = {};
    // celdas con data-id="r123c4" en td, p o div
    const cre = new RegExp('<(td|p|div)[^>]*data-id="' + rid + '(c\\d+)"(?:[^>]*class="([^"]*)")?[^>]*>([\\s\\S]*?)</\\1>', 'g');
    let c;
    while ((c = cre.exec(body))) cells[c[2]] = { cls: c[3] || '', val: decodeHtml(c[4]) };
    rows[rid] = { pos: r[2] ? +r[2] : null, cells };
  }
  return { cols, colNames, rows };
}

const TYPE_KEYS = { no: 'kart', dr: 'driver', llp: 'last', blp: 'best', tlp: 'laps', rk: 'rank', gap: 'gap', int: 'int', otr: 'ontrack', pit: 'pits', sta: 'status', grp: 'group', s1: 's1', s2: 's2', s3: 's3', nat: 'nat' };

// Algunos circuitos (p. ej. raktrack) dejan data-type vacío en "Best lap" / "Last lap".
// Entonces el tipo se deduce del título de la columna.
function typeFromName(name) {
  const n = String(name || '').trim();
  if (/^(best( lap)?|mejor( vuelta)?|millor( volta)?|meilleur( tour)?|mv)$/i.test(n)) return 'blp';
  if (/^(last( lap)?|[uú]ltima( vuelta)?|darrera( volta)?|dernier( tour)?)$/i.test(n)) return 'llp';
  if (/^(laps?|vueltas?|voltes?|tours?)$/i.test(n)) return 'tlp';
  return '';
}

class ApexState extends EventEmitter {
  constructor() {
    super();
    this.reset();
  }
  reset() {
    this.mode = 'n';        // r = carrera, p = mejor tiempo, n = sin sesión
    this.titles = {};       // title1, title2
    this.track = '';
    this.countdown = null;  // {ms, at}
    this.light = '';
    this.cols = {}; this.colNames = {};
    this.colByType = {};
    this.rows = {};         // rid -> {kart, driver, last, best, laps, rank, ...}
    this.sessionKey = null;
    this.comments = '';
    this.msg = '';
  }
  // Devuelve una vista simple de la fila
  view(rid) {
    const r = this.rows[rid]; if (!r) return null;
    return Object.assign({ rid }, r.data);
  }
  standings() {
    return Object.keys(this.rows).map(rid => this.view(rid))
      .sort((a, b) => (a.rank || 999) - (b.rank || 999));
  }
  _rowData(cells) {
    const d = {};
    for (const [cid, cell] of Object.entries(cells)) {
      const t = this.cols[cid]; const name = this.colNames[cid] || '';
      let k = TYPE_KEYS[t];
      if (!k) {
        if (/^(first ?name|nom|nombre)$/i.test(name)) k = 'first';
        else if (/^(last ?name|apellido|cognom)$/i.test(name)) k = 'lastname';
        else if (/cat/i.test(name)) k = 'category';
        else continue;
      }
      d[k] = cell.val;
    }

    if (d.kart != null) d.kart = parseKart(d.kart);
    if (d.rank != null) d.rank = parseInt(d.rank, 10) || null;
    if (d.laps != null) d.laps = parseInt(d.laps, 10) || 0;
    if (d.pits != null) d.pits = parseInt(d.pits, 10) || 0;
    d.lastT = parseTime(d.last); d.bestT = parseTime(d.best);
    d.gapS = parseGap(d.gap); d.intS = parseGap(d.int);
    for (const k of ['s1', 's2', 's3']) if (d[k] != null) d[k + 'T'] = parseTime(d[k]);
    // nombre completo si el live timing separa nombre y apellidos
    if (d.first || d.lastname) {
      const full = [d.first, d.lastname].filter(Boolean).join(' ');
      if (full) d.fullname = full;
    }
    return d;
  }
  handleMessage(text, ts) {
    ts = ts || Date.now();
    const lines = String(text).split('\n');
    this._pending = [];
    for (const line of lines) {
      if (!line) continue;
      const p = line.split('|');
      const cmd = p[0], typ = p[1] || '', val = p.slice(2).join('|');
      this._line(cmd, typ, val, ts);
    }
    for (const p of this._pending) {
      const row = this.rows[p.rid]; if (!row) continue;
      const sec = [row.data.s1T, row.data.s2T, row.data.s3T].filter(x => x != null);
      this.emit('lap', { rid: p.rid, kart: row.data.kart, driver: this.driverName(row.data), time: p.time, lap: row.data.laps, cls: p.cls, ts: p.ts, sessionKey: this.sessionKey, sectors: sec.length ? sec : null, rank: row.data.rank, pits: row.data.pits || 0 });
    }
    this._pending = [];
    this.emit('update', ts);
  }
  _line(cmd, typ, val, ts) {
    if (cmd === 'init') {
      this.mode = typ; this.titles = {}; this.countdown = null;
      this.emit('init', typ, ts);
      return;
    }
    if (cmd === 'grid') { this._grid(val, ts); return; }
    if (cmd === 'title1' || cmd === 'title2') { this.titles[cmd] = decodeHtml(val); this.emit('title', ts); return; }
    if (cmd === 'track') { this.track = decodeHtml(val); return; }
    if (cmd === 'light') { this.light = typ; this.emit('light', typ, ts); return; }
    if (cmd === 'dyn1' || cmd === 'dyn2') {
      if (typ === 'countdown' || typ === 'count') this.countdown = { ms: +val, at: ts, type: typ };
      else if (typ === 'text') this.countdown = val ? { text: decodeHtml(val), at: ts } : this.countdown;
      return;
    }
    if (cmd === 'com') { this.comments = val; return; }
    if (cmd === 'msg') { this.msg = decodeHtml(val); return; }
    if (cmd === 'css' || cmd === 'best' || cmd === 'effects' || cmd === 'comments' || cmd === 'gmt' || /^wth\d/.test(cmd)) return;
    // Actualizaciones de celda: r123c4|cls|valor   /   fila: r123|#|pos, r123|*|...
    let m = cmd.match(/^(r\d+)(c\d+)$/);
    if (m) {
      const [, rid, cid] = m; const row = this.rows[rid];
      if (!row) return;
      const type = this.cols[cid]; const key = TYPE_KEYS[type];
      row.cells[cid] = { cls: typ, val: decodeHtml(val) };
      const prev = row.data[key];
      row.data = this._withLap(row, this._rowData(row.cells));
      if (type === 'llp') {
        const t = parseTime(val);
        if (t != null) this._pushLap(rid, t, typ, ts);
      }
      if (type === 'rk' && prev !== row.data.rank) this.emit('rank', rid, ts);
      return;
    }
    m = cmd.match(/^(r\d+)$/);
    if (m) {
      const row = this.rows[m[1]]; if (!row) return;
      if (typ === '#') { row.pos = +val; row.data.rank = +val || row.data.rank; }
      // r123|*|57427|  -> vuelta completada (ms). Solo se usa si la parrilla NO tiene columna
      // de última vuelta (p. ej. raktrack). Donde la hay (Osona, Vendrell…) manda la columna:
      // en carreras de resistencia este valor no coincide con la vuelta y la falsearía.
      else if (typ === '*' && !this.colByType.llp) {
        const ms = parseInt(val, 10);
        if (ms > 0) {
          const t = ms / 1000;
          row.lap = row.lap || {};
          row.lap.last = t;
          if (row.lap.best == null || t < row.lap.best) row.lap.best = t;
          row.data = this._withLap(row, row.data);
          this._pushLap(m[1], t, '', ts);
        }
      }
      return;
    }
  }
  // Si la parrilla no trae última/mejor vuelta, se rellenan con las vueltas de "r|*|ms".
  _withLap(row, d) {
    const L = row.lap;
    if (L) {
      if (d.lastT == null && L.last != null) { d.lastT = L.last; d.last = L.last.toFixed(3); }
      if (d.bestT == null && L.best != null) { d.bestT = L.best; d.best = L.best.toFixed(3); }
    }
    return d;
  }
  // Una sola vuelta por fila y mensaje: la columna "última" y "r|*|" llegan juntas en Osona.
  _pushLap(rid, time, cls, ts) {
    const prev = this._pending.find(p => p.rid === rid && Math.abs(p.time - time) < 0.002);
    if (prev) { if (cls && !prev.cls) prev.cls = cls; return; }
    // también entre mensajes distintos (llegan con milisegundos de diferencia)
    const row = this.rows[rid], lp = row && row.lastPush;
    if (lp && Math.abs(lp.time - time) < 0.002 && Math.abs(ts - lp.ts) < 3000) return;
    if (row) row.lastPush = { time, ts };
    this._pending.push({ rid, time, cls, ts });
  }
  driverName(d) {
    if (!d) return '';
    const a = (d.driver || '').trim(), f = (d.fullname || '').trim();
    // si "Driver" es un alias (sin espacios) y hay nombre completo, mejor el nombre completo
    if (f && (!a || !/\s/.test(a))) return f;
    return a || f;
  }
  _grid(html, ts) {
    const g = parseGrid(html);
    const oldIds = Object.keys(this.rows).sort().join(',');
    if (Object.keys(g.cols).length) { this.cols = g.cols; this.colNames = g.colNames; }
    this.colByType = {}; for (const [c, t] of Object.entries(this.cols)) if (t) this.colByType[t] = c;
    const rows = {};
    for (const [rid, r] of Object.entries(g.rows)) {
      rows[rid] = { pos: r.pos, cells: r.cells, data: null };
      rows[rid].data = this._rowData(r.cells);
      if (rows[rid].data.rank == null && r.pos) rows[rid].data.rank = r.pos;
    }
    const oldSet = new Set(Object.keys(this.rows)), newKeys = Object.keys(rows);
    const shared = newKeys.filter(k => oldSet.has(k)).length;
    const tkey = (this.titles.title1 || '') + '|' + (this.titles.title2 || '');
    // misma sesión si coinciden los títulos y la mayoría de filas (reconexión o piloto que se añade tarde)
    const same = !!oldIds && tkey === this._tkey && shared >= Math.min(oldSet.size, newKeys.length) * 0.6 && shared > 0;
    this._tkey = tkey;
    if (same) for (const rid of newKeys) {
      const old = this.rows[rid];
      if (old && old.lap) { rows[rid].lap = old.lap; rows[rid].lastPush = old.lastPush; rows[rid].data = this._withLap(rows[rid], rows[rid].data); }
    }
    this.rows = rows;
    if (!same) {
      this.sessionKey = 'S' + ts + ':' + (this.titles.title2 || this.titles.title1 || '');
      this.emit('session', { key: this.sessionKey, mode: this.mode, titles: Object.assign({}, this.titles), ts, track: this.track });
    }
    this.emit('grid', ts);
  }
}

module.exports = { ApexState, parseGrid, parseTime, decodeHtml };

};
mods["apexurl"] = function (module, exports, require) {
'use strict';
// Enlaces de live timing de Apex Timing. Hay dos formas y las dos sirven igual (config.js + WebSocket):
//   https://live.apex-timing.com/<circuito>/                       (Osona, Vendrell…)
//   https://www.apex-timing.com/live-timing/<circuito>/index.html   (Ariza…)
// Se acepta el enlace tal como lo copias del navegador (con index.html, ?…, #… o sin https) y se deja en la
// carpeta del circuito, que es donde está javascript/config.js.
const RX = [
  /^(?:https?:\/\/)?(live\.apex-timing\.com)\/([a-z0-9_.-]+)/i,
  /^(?:https?:\/\/)?((?:www\.)?apex-timing\.com)\/live-timing\/([a-z0-9_.-]+)/i,
];

function parseLiveUrl(input) {
  const u = String(input || '').trim().replace(/[#?].*$/, '');
  for (const rx of RX) {
    const m = u.match(rx);
    if (m && !/\.html?$/i.test(m[2])) {
      const host = m[1].toLowerCase();
      const slug = m[2].toLowerCase();
      const base = host === 'live.apex-timing.com'
        ? `https://live.apex-timing.com/${slug}/`
        : `https://www.apex-timing.com/live-timing/${slug}/`;
      return { slug, base };
    }
  }
  return null;
}

// Carpeta base para pedir config.js. Si no es un enlace de Apex conocido, se usa tal cual (sin el fichero final).
function liveBase(input) {
  const p = parseLiveUrl(input);
  if (p) return p.base;
  let u = String(input || '').trim().replace(/[#?].*$/, '');
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  u = u.replace(/\/[^/]*\.html?$/i, '/');
  return u.endsWith('/') ? u : u + '/';
}

module.exports = { parseLiveUrl, liveBase };

};
mods["event"] = function (module, exports, require) {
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

};
mods["sim"] = function (module, exports, require) {
'use strict';
// Simulador de un evento Open Sprint Osona que emite mensajes con el mismo formato que Apex Timing.
// Sirve para probar la app sin sesiones reales (modo Demo).
const { mulberry, randn } = require('./predictor');

function fmtLap(t) {
  const m = Math.floor(t / 60), s = t - m * 60;
  return (m ? m + ':' + (s < 10 ? '0' : '') : '') + s.toFixed(3);
}
function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }

function gridHtml(rows) {
  const head = '<tr data-id="r0" class="head" data-pos="0"><td data-id="c1" data-type="sta"></td><td data-id="c2" data-type="rk">Pos</td><td data-id="c3" data-type="no">Kart</td><td data-id="c4" data-type="dr">Pilot</td><td data-id="c5" data-type="llp">Última</td><td data-id="c6" data-type="blp">Millor</td><td data-id="c7" data-type="gap">Dif.</td><td data-id="c8" data-type="tlp">Voltes</td><td data-id="c9" data-type="s1">S1</td><td data-id="c10" data-type="s2">S2</td><td data-id="c11" data-type="s3">S3</td></tr>';
  const body = rows.map((r, i) => `<tr data-id="${r.rid}" data-pos="${i + 1}"><td data-id="${r.rid}c1" class="in"></td><td class="rk"><div><p data-id="${r.rid}c2" class="">${i + 1}</p></div></td><td class="no"><div data-id="${r.rid}c3" class="no1">${r.kart}</div></td><td data-id="${r.rid}c4" class="dr">${esc(r.name)}</td><td data-id="${r.rid}c5" class="tn"></td><td data-id="${r.rid}c6" class="in"></td><td data-id="${r.rid}c7" class="in"></td><td data-id="${r.rid}c8" class="in">0</td><td data-id="${r.rid}c9" class="in"></td><td data-id="${r.rid}c10" class="in"></td><td data-id="${r.rid}c11" class="in"></td></tr>`).join('');
  return '<tbody>' + head + body + '</tbody>';
}

// pilots: [{name, lvl}] (lvl en % de vuelta, como la clasificación)
function buildEvent(pilots, opts) {
  opts = Object.assign({ seed: 42, nKarts: 16, base: 61.2, me: 'JORDI CASTILLO ESTEBAN', laps: 12, qualyMin: 8 }, opts || {});
  const rng = mulberry(opts.seed);
  const karts = [...Array(opts.nKarts).keys()].map(i => i + 1);
  const kartTrue = {}; karts.forEach(k => kartTrue[k] = 0.28 * randn(rng));
  // algunos karts claramente buenos/malos
  kartTrue[karts[3]] = -0.45; kartTrue[karts[9]] = 0.55;
  const drv = pilots.map(p => ({ name: p.name.toUpperCase(), true: (p.lvl || 0) / 100 * opts.base + 0.10 * randn(rng) }));
  const shuffled = drv.slice().sort(() => rng() - 0.5);
  const half = Math.ceil(shuffled.length / 2);
  const groups = [shuffled.slice(0, half), shuffled.slice(half)];
  const draw = g => { const ks = karts.slice().sort(() => rng() - 0.5); g.forEach((d, i) => d.kart = ks[i % ks.length]); };
  groups.forEach(draw);
  const msgs = []; let clock = 0; let rid = 100;
  const sessions = [];
  const runSession = (title2, mode, entrants, gridOrder, laps, evo) => {
    const rows = gridOrder.map(d => ({ rid: 'r' + (rid++), kart: d.kart, name: d.name, d }));
    msgs.push([clock, `init|${mode}|\ntitle1||6è SPRINT OSONA 2026\ntitle2||${title2}\ntrack||Circuit Osona\ndyn1|text|\ngrid||${gridHtml(rows)}\n`]);
    clock += 60;
    msgs.push([clock - 1, 'light|lg|\n']);
    // tiempos por vuelta
    const evts = [];
    for (const [i, r] of rows.entries()) {
      let t = clock + (mode === 'r' ? i * 0.4 : i * 4);
      const nLaps = mode === 'r' ? laps : Math.floor(opts.qualyMin * 60 / opts.base) - 1;
      for (let l = 1; l <= nLaps; l++) {
        let lt = opts.base + evo + r.d.true + kartTrue[r.kart] + 0.22 * randn(rng) + Math.max(0, 0.35 * randn(rng));
        if (l === 1) lt += mode === 'r' ? 2.5 + i * 0.25 : 4;
        let hit = 0;
        if (mode === 'r' && rng() < 0.04) { hit = 1.5 + 2 * rng(); lt += hit; }   // incidente/tráfico
        t += lt; evts.push({ t, r, l, lt, hit });
      }
    }
    evts.sort((a, b) => a.t - b.t);
    const best = {}, total = {}, done = {};
    for (const e of evts) {
      best[e.r.rid] = Math.min(best[e.r.rid] || 999, e.lt); total[e.r.rid] = e.t; done[e.r.rid] = e.l;
      const cls = best[e.r.rid] === e.lt ? 'ti' : 'tn';
      // parciales: tres sectores que suman la vuelta; si hubo un incidente, se pierde en UN sector (como en la realidad)
      const clean = e.lt - (e.hit || 0);
      const sh = [0.34, 0.33, 0.33].map(f => clean * f + 0.03 * randn(rng));
      sh[2] += clean - sh.reduce((a, b) => a + b, 0);
      if (e.hit) sh[Math.floor(rng() * 3)] += e.hit;      // el tiempo perdido se pierde en UN sector
      const [s1, s2, s3] = sh;
      let m = `${e.r.rid}c5|${cls}|${fmtLap(e.lt)}\n${e.r.rid}c8|in|${e.l}\n`
        + `${e.r.rid}c9|tn|${s1.toFixed(3)}\n${e.r.rid}c10|tn|${s2.toFixed(3)}\n${e.r.rid}c11|tn|${s3.toFixed(3)}\n`;
      if (cls === 'ti') m += `${e.r.rid}c6|ib|${fmtLap(e.lt)}\n`;
      // diferencia con el líder (como la manda el live timing)
      if (mode === 'r') {
        const ld = rows.slice().sort((a, b) => (done[b.rid] || 0) - (done[a.rid] || 0) || (total[a.rid] || 0) - (total[b.rid] || 0))[0];
        if (ld && ld.rid !== e.r.rid) {
          const dl = (done[ld.rid] || 0) - e.l;
          m += `${e.r.rid}c7|in|${dl > 0 ? dl + ' Lap' : '+' + (e.t - (total[ld.rid] || e.t)).toFixed(3)}\n`;
        } else if (ld) m += `${e.r.rid}c7|in|\n`;
      }
      msgs.push([e.t, m]);
      // reordenar posiciones
      const order = rows.slice().sort((a, b) => mode === 'r'
        ? (evts.filter(x => x.r === b && x.t <= e.t).length - evts.filter(x => x.r === a && x.t <= e.t).length) || ((total[a.rid] || 0) - (total[b.rid] || 0))
        : (best[a.rid] || 999) - (best[b.rid] || 999));
      msgs.push([e.t + 0.01, order.map((r, i) => `${r.rid}c2||${i + 1}\n${r.rid}|#|${i + 1}`).join('\n') + '\n']);
    }
    const tEnd = evts.length ? evts[evts.length - 1].t + 2 : clock + 300;
    msgs.push([tEnd, 'light|lf|\n']);
    clock = tEnd + 120;
    const res = rows.slice().sort((a, b) => mode === 'r' ? (total[a.rid] - total[b.rid]) : (best[a.rid] - best[b.rid])).map(r => r.d);
    sessions.push({ title2, res });
    return res;
  };
  const q = groups.map((g, i) => runSession(`SENIOR GRUP ${i + 1} - ENTRENAMENTS`, 'p', g, g, 0, 0.05 - 0.03 * i));
  const pf = groups.map((g, i) => runSession(`SENIOR GRUP ${i + 1} - PREFINAL`, 'r', g, q[i], opts.laps, -0.05 - 0.02 * i));
  const gold = [], silver = [];
  pf.forEach(r => { const c = Math.ceil(r.length / 2); gold.push(...r.slice(0, c)); silver.push(...r.slice(c)); });
  // nuevo sorteo de karts para las finales
  [gold, silver].forEach(draw);
  const inter = (arr) => { const a = pf.map(r => r.filter(d => arr.includes(d))); const out = []; for (let i = 0; i < 20; i++) a.forEach(x => x[i] && out.push(x[i])); return out; };
  const f1g = runSession('SENIOR GOLD - FINAL 1', 'r', gold, inter(gold), opts.laps, -0.10);
  const f1s = runSession('SENIOR SILVER - FINAL 1', 'r', silver, inter(silver), opts.laps, -0.11);
  // Final 2: kart correlativo
  [gold, silver].forEach(g => g.forEach(d => d.kart = (d.kart % opts.nKarts) + 1));
  runSession('SENIOR GOLD - FINAL 2', 'r', gold, f1g, opts.laps, -0.12);
  runSession('SENIOR SILVER - FINAL 2', 'r', silver, f1s, opts.laps, -0.12);
  msgs.sort((a, b) => a[0] - b[0]);
  return { msgs, kartTrue, groups, sessions };
}

module.exports = { buildEvent, fmtLap, gridHtml };

};
mods["endurance"] = function (module, exports, require) {
'use strict';
// Modo resistencia: los dorsales son de los equipos y van cambiando de kart en cada parada.
//
// 1) Ritmo de cada stint. Cada vez que un equipo sale del box empieza un stint con un kart que no sabemos
//    cuál es. Vuelta = pista(franja de 10 min) + piloto + kart del stint + ruido. La franja recoge que la
//    pista se engoma, la noche, el cambio de sentido…; el piloto sale del nombre que da el live timing.
//    Lo que se rueda en mojado va aparte: ni un piloto ni un kart valen lo mismo que en seco.
// 2) Qué kart físico es cada uno. La cola del box se modela tal como funciona: N columnas, el equipo que
//    entra sortea una columna, se lleva el primer kart de esa columna y deja el suyo al final de ella
//    (también por turno o con bombo único, según el reglamento). Como no se sabe qué columna le tocó, se
//    siguen muchas historias posibles a la vez (partículas) y se les da más peso a las que explican mejor
//    los ritmos: si un kart físico pasa por varios equipos, sus stints deberían parecerse. Lo que
//    identifiques a mano («el 29 lleva el kart 12», «el 29 sacó la columna B») manda sobre el cálculo.
// 3) Con eso se sabe, en cada momento, qué karts buenos y malos hay en pista y en cada hueco del box.
// 4) Previsión: se simula cómo va a cambiar el box con las paradas que vienen, y sale el mejor momento
//    para parar dentro de lo que deja el reglamento.
const { cholesky, cholSolve, invDiag } = require('./linalg');
const { held } = require('./steady');
const { normCdf, quantile } = require('./model');

const DEF = {
  nKarts: 0,            // karts en total (con los de reserva). 0 = equipos + columnas
  cols: 3,              // columnas del box (las que se sortean)
  rows: 1,              // karts esperando en cada columna al empezar
  assign: 'draw',       // cómo toca el kart: 'draw' sorteo de columna · 'turn' columnas por turno · 'pool' bombo único
  noRepeat: false,      // el reglamento no deja repetir un kart que ya llevó el equipo
  pitMin: 90,           // s, parada mínima (pit-in → pit-out)
  longStops: 0,         // paradas largas obligatorias (p. ej. cambio de sentido), incluidas en «stops»
  longSec: 300,         // s, duración de la parada larga
  pitClosed: null,      // [desde, hasta] en minutos de carrera con el box cerrado, o una lista de ventanas
  stintMin: 15 * 60,    // s, sin contar el tiempo en box
  stintMax: 45 * 60,
  stops: 5,             // paradas obligatorias
  raceSec: 0,           // duración de la carrera (0 = la que diga la cuenta atrás del live timing)
  binSec: 600,          // franjas de pista
  kartSd: 0.30,         // s/vuelta a 60 s (como en sprint)
  driverSd: 0.60,       // nivel de un piloto de un equipo cualquiera
  teamShare: 0.5,       // parte de ese nivel que comparten los pilotos de un mismo equipo
  driftHour: 0.03,      // s/vuelta que puede cambiar un kart en una hora (en una de 24 h importa)
  wetKartSd: 0.20,      // un kart en mojado no rinde igual que en seco
  wetDrvSd: 0.30,       // y hay pilotos mejores o peores en mojado
  wetPct: 1.05,         // franja en mojado: un 5 % más lenta que la pista en seco
  thr: 0.15,            // s/vuelta para avión / pote
  confThr: 0.75,        // prob. mínima para marcarlo (como en sprint)
  maxLabel: 5,          // nunca más de 5 aviones ni 5 potes
  obsInfl: 1.25,        // un stint es algo menos fiable de lo que dice el ajuste (el piloto se repite de un stint a otro)
  particles: 600,
  freezeSec: 8 * 3600,  // los stints acabados hace más de esto ya no se recalculan (carreras de 12 y 24 h)
  seed: 12345,
};

function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function gauss(r) { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }

// mínimos cuadrados y ≈ c0 + c1·x + c2·z + c3·x²
function ols(x, z, y) {
  const A = new Float64Array(16), b = new Float64Array(4), n = x.length;
  for (let i = 0; i < n; i++) { const f = [1, x[i], z[i], x[i] * x[i]]; for (let p = 0; p < 4; p++) { b[p] += f[p] * y[i]; for (let q = 0; q < 4; q++) A[p * 4 + q] += f[p] * f[q]; } }
  for (let p = 0; p < 4; p++) A[p * 5] += 1e-6 * n;
  return cholSolve(cholesky(A, 4), 4, b);
}

class EnduranceEngine {
  constructor(opts) {
    this.o = Object.assign({}, DEF, opts || {});
    this.rand = mulberry(this.o.seed);
    this.teams = {};        // id -> {id, name, inPit, pitInTs, pitOutTs, stint, stops, laps, …}
    this.stints = [];       // {i, team, start, end, laps:[{t, ts, driver}]}
    this.events = [];       // historial del box en orden (paradas y stints)
    this.manual = { kart: [], column: [], printedEff: {}, wet: [] };
    this.predictions = [];  // lo que se esperaba en cada parada, para medir después si acertó
    this.started = false;
    this.P = null;          // partículas
    this.fitCache = null;
    this.frozen = {};       // stint -> lectura ya cerrada (carreras largas)
    this.lapRef = null;
    this.bulk = false;      // recuperando una grabación: no se apuntan predicciones
    this.rev = 0;           // sube con cada cambio del box o dato a mano
  }
  set(opts) { Object.assign(this.o, opts); this._rebuild(); }
  team(id, name) {
    id = String(id);
    if (!this.teams[id]) this.teams[id] = { id, name: name || id, inPit: false, pitInTs: null, pitOutTs: null, stint: null, stops: 0, base: 0, pass: 0, pitTimes: [], lastLapTs: null, laps: 0, crossings: [] };
    if (name) this.teams[id].name = name;
    return this.teams[id];
  }
  // Paradas hechas: las vistas o las que marca el live timing, la que sea mayor. El contador del live timing
  // también suma los pasos por el pit lane que no son paradas: se descuentan.
  stopsOf(tm) { return Math.max(tm.stops || 0, (tm.stopsApex || 0) - (tm.pass || 0)); }
  // Paradas cuyo tiempo aún no sale en el gap: el live timing no lo actualiza hasta que el equipo vuelve a pasar
  // por meta. Mientras tanto, para igualar paradas esa cuenta como pendiente (si no, entrar en box te pondría primero).
  unpaid(tm) { return this.stopsOf(tm) > tm.base && (tm.inPit || (tm.pitInTs && (tm.crossings[tm.crossings.length - 1] || 0) < (tm.pitOutTs || 0))) ? 1 : 0; }
  // Salida de la carrera: cada equipo arranca con su kart (el de la qualy).
  start(ts, teamList) {
    if (teamList) for (const t of teamList) this.team(t.id, t.name);
    if (!(ts > 1e11)) ts = Date.now();
    this.started = true; this.t0 = ts;
    for (const tm of Object.values(this.teams)) if (tm.stint == null) this._newStint(tm, ts, true);
    this._rebuild();
  }
  // Conectarse con la carrera ya empezada: las paradas que ya lleva cada equipo cuentan, pero no se sabe
  // con qué karts, así que el box se empieza a seguir desde aquí.
  setBaseStops(teamId, n) {
    const tm = this.team(teamId);
    if (tm.stops || !(n > 0)) return;
    tm.stops = n; tm.base = n; this.rev++;
  }
  // Hora de salida de la carrera: la primera vuelta de los stints de carrera menos su tiempo
  raceStart() {
    if (this.raceStartFixed) return this.raceStartFixed;
    let t = Infinity;
    for (const s of this.stints) if ((s.phase || (s.first && !this.hadPhase)) && s.laps[0]) t = Math.min(t, s.laps[0].ts - (s.laps[0].t || 0) * 1000);
    return isFinite(t) ? t : null;
  }
  longDone(tm) { return tm.pitTimes.filter(x => x >= this.o.longSec * 800).length; }
  closedWindows() { const pc = this.o.pitClosed; return !pc || !pc.length ? [] : Array.isArray(pc[0]) ? pc : [pc]; }
  // ¿Está cerrado el box en este momento? (minutos de carrera)
  pitClosedNow(now) {
    const rs = this.raceStart(), w = this.closedWindows();
    if (!w.length || rs == null || !now) return false;
    const m = (now - rs) / 60000; return w.some(([a, b]) => m >= a && m < b);
  }
  // Empieza la carrera después de la clasificación: mismo kart, pero stint, paradas y tiempos desde cero.
  newPhase(ts) {
    if (!this.started) return;
    if (!(ts > 1e11)) ts = Date.now();
    this.hadPhase = true;
    for (const tm of Object.values(this.teams)) {
      const s = this.stints[tm.stint]; if (s && s.end == null) s.end = ts;
      tm.inPit = false; tm.stops = 0; tm.base = 0; tm.pass = 0; tm.stopsApex = 0; tm.pitTimes = []; tm.crossings = []; tm.laps = 0;
      // la hora de inicio la pone la primera vuelta (la sesión de carrera se carga antes de la salida)
      const ns = this._newStint(tm, ts, false); ns.phase = true; ns.start = 0;
      this.events.push({ type: 'stint', team: tm.id, ts, stint: ns.i, phase: true });
    }
    this.predictions = [];
    this._rebuild();
  }
  _newStint(tm, ts, first) {
    const s = { i: this.stints.length, team: tm.id, start: ts, end: null, laps: [], first: !!first };
    this.stints.push(s); tm.stint = s.i; tm.pitOutTs = ts;
    return s;
  }
  // inicio del stint: si no hay hora buena (p. ej. el live timing se cargó sin hora), la primera vuelta
  _stintStart(st) { return st && st.start > 1e11 ? st.start : st && st.laps[0] ? st.laps[0].ts - (st.laps[0].t || 0) * 1000 : null; }
  lap(teamId, t, ts, driver) {
    const tm = this.team(teamId);
    if (!this.started) this.start(ts);
    else if (tm.stint == null) this._newStint(tm, ts, true);      // equipo que aparece con la carrera en marcha
    // vueltas imposibles (p. ej. 3,5 s al pasar por la línea del pit lane) no cuentan como paso por meta
    const ref = this.lapRef;
    if (ref && t > 0 && t < 0.6 * ref) return;
    tm.laps++; tm.crossings.push(ts); tm.lastLapTs = ts;
    if (tm.inPit) return;                       // vuelta con la parada dentro
    const s = this.stints[tm.stint]; if (!s) return;
    s.laps.push({ t, ts, driver: driver || null });
    this.fitCache = null;
  }
  pitIn(teamId, ts) {
    const tm = this.team(teamId);
    if (!this.started || tm.inPit) return;
    // antes de la parada: lo que el modelo espera que le toque (primer kart de una columna al azar)
    if (this.o.track !== false && !this.bulk) {
      try {
        const fresh = this._last && ts - this._last.ts >= 0 && ts - this._last.ts < 60e3 && this._last.rev === this.rev;
        const a = fresh ? this._last.a : this.analyze(ts);
        const nx = a && this.nextKart(a, tm.id);
        if (nx) this.predictions.push({ team: tm.id, ts, stopNo: tm.stops + 1, exp: nx.eff, pAvion: nx.pAvion, pPote: nx.pPote });
      } catch (e) {}
    }
    tm.inPit = true; tm.pitInTs = ts; tm.stops++; this.rev++;
    const s = this.stints[tm.stint]; if (s) { s.end = ts; s.inLapDrop = true; }
    this._event({ type: 'swap', team: tm.id, ts, stopNo: tm.stops });
  }
  _event(e) {      // en orden de hora: una parada recuperada puede llegar tarde
    let i = this.events.length;
    if (e.late) while (i > 0 && this.events[i - 1].ts > e.ts) i--;
    this.events.splice(i, 0, e);
  }
  pitOut(teamId, ts) {
    const tm = this.team(teamId);
    if (!tm.inPit) return;
    const dur = ts - tm.pitInTs;
    // entrar y salir en mucho menos que la parada mínima no es una parada (paso por el pit lane, error del
    // live timing): se deshace y el stint sigue
    if (dur < 0.5 * this.o.pitMin * 1000 && !tm.pitApprox) {
      tm.inPit = false; tm.stops = Math.max(tm.base, tm.stops - 1); tm.pass++; this.rev++;
      for (let i = this.events.length - 1; i >= 0; i--) if (this.events[i].type === 'swap' && this.events[i].team === tm.id) { this.events.splice(i, 1); break; }
      const s = this.stints[tm.stint]; if (s) { s.end = null; s.inLapDrop = false; }
      for (let i = this.predictions.length - 1; i >= 0; i--) if (this.predictions[i].team === tm.id) { this.predictions.splice(i, 1); break; }
      this._rebuild();
      return;
    }
    // una «parada» de más de 15 min no es una parada (coche retirado, corte del live timing…): no cuenta para el coste
    tm.inPit = false; this.rev++; if (dur < 15 * 60e3) tm.pitTimes.push(tm.pitApprox ? Math.max(dur, this.o.pitMin * 1000) : dur);
    tm.pitApprox = false;
    const s = this._newStint(tm, ts, false); s.outLapDrop = true;
    this._event({ type: 'stint', team: tm.id, ts, stint: s.i });
  }
  // ----- paradas que no se vieron (corte de conexión) -----
  // El live timing dice que el equipo lleva más paradas de las que hemos visto: se añade el cambio de kart,
  // con la hora aproximada (o la exacta, si se sabe cuánto lleva en pista). list: [{team, n, outTs?, inPit?}]
  addMissedStops(list, ts) {
    let added = 0;
    const todo = [];
    for (const x of list) {
      const tm = this.team(x.team);
      if (!this.started || tm.stint == null) continue;
      if (tm.inPit) {                              // entró antes del corte y ya está fuera
        if (x.inPit) continue;
        const out = Math.max(tm.pitInTs + this.o.pitMin * 1000, Math.min(ts, x.outTs || (tm.pitInTs + this.o.pitMin * 1000)));
        this.pitOut(tm.id, out); if (x.n <= 0) continue;
      }
      const from = Math.max(tm.lastLapTs || 0, tm.pitOutTs || 0, this._stintStart(this.stints[tm.stint]) || 0) || ts - 60e3;
      for (let k = 0; k < x.n; k++) {
        const last = k === x.n - 1;
        const span = (ts - from) / (x.n + (x.inPit ? 0.5 : 1));
        let out = last && x.outTs ? x.outTs : from + span * (k + 1);
        let inn = Math.max(from, out - this.o.pitMin * 1000 * 1.1);
        if (last && x.inPit) { inn = Math.max(from, x.inTs || ts); out = null; }
        todo.push({ tm, inn, out });
      }
    }
    todo.sort((a, b) => a.inn - b.inn);
    for (const x of todo) {
      const { tm } = x;
      const s = this.stints[tm.stint]; if (s) { s.end = x.inn; s.inLapDrop = true; }
      tm.stops++; added++;
      this._event({ type: 'swap', team: tm.id, ts: x.inn, stopNo: tm.stops, late: true, missed: true });
      if (x.out == null) { tm.inPit = true; tm.pitInTs = x.inn; tm.pitApprox = true; continue; }     // sigue en box: no se sabe desde cuándo
      const ns = this._newStint(tm, x.out, false); ns.outLapDrop = true; ns.missed = true;
      this._event({ type: 'stint', team: tm.id, ts: x.out, stint: ns.i, late: true });
    }
    if (added || todo.length) { this.rev++; this.fitCache = null; }
    return added;
  }
  // ----- lo que se ve en el box -----
  _put(list, v, val) {             // un dato por parada: apuntarlo otra vez lo corrige
    const i = list.findIndex(m => m.team === v.team && m.stopNo === v.stopNo);
    if (i >= 0) list.splice(i, 1);
    if (val != null && val !== '') list.push(v);
    this.rev++; this._rebuild();
  }
  // El kart que lleva AHORA el equipo es el que tiene este número pintado (vacío = borrar el dato)
  setKart(teamId, printed, ts, stopNo) { const tm = this.team(teamId); const v = { team: tm.id, printed: String(printed == null ? '' : printed).trim(), stopNo: stopNo == null ? tm.stops : stopNo, ts }; this._put(this.manual.kart, v, v.printed); return v; }
  // En su parada n.º stopNo (por defecto la última) el equipo sacó la columna col (0..cols-1; null = borrar)
  setColumn(teamId, col, stopNo) { const tm = this.team(teamId); const v = { team: tm.id, col: col == null || col === '' ? null : +col, stopNo: stopNo == null ? tm.stops : stopNo }; this._put(this.manual.column, v, v.col); return v; }
  // Pista mojada o seca desde ahora, puesto a mano ('auto' = que lo decida el cálculo)
  setWet(mode, ts) { this.manual.wet.push({ ts, mode }); this.rev++; this.frozen = {}; this._rebuild(); }
  // Lo que vale el kart con este número pintado, visto en los entrenos
  setPrintedEffect(printed, eff, sd) {
    const k = String(printed), old = this.manual.printedEff[k];
    if (old && Math.abs(old.eff - eff) < 1e-4 && Math.abs(old.sd - (sd || 0.12)) < 1e-4) return;
    this.manual.printedEff[k] = { eff, sd: sd || 0.12 }; this.fitCache = null;
  }
  clearManual() { this.manual = { kart: [], column: [], printedEff: this.manual.printedEff, wet: [] }; this._rebuild(); }
  // Las últimas entradas a box, con lo que se ha apuntado de cada una
  stopLog(n) {
    const out = []; let seq = this.events.reduce((a, e) => a + (e.type === 'swap' ? 1 : 0), 0);   // número de orden de cada parada
    for (let i = this.events.length - 1; i >= 0 && out.length < (n || 12); i--) {
      const e = this.events[i]; if (e.type !== 'swap') continue; seq--;
      const c = this.manual.column.find(m => m.team === e.team && m.stopNo === e.stopNo), k = this.manual.kart.find(m => m.team === e.team && m.stopNo === e.stopNo);
      const tm = this.teams[e.team];
      out.push({ n: seq, team: e.team, name: tm && tm.name, stopNo: e.stopNo, ts: e.ts, col: c ? c.col : null, printed: k ? k.printed : null, missed: !!e.missed, inPit: !!(tm && tm.inPit && tm.stops === e.stopNo) });
    }
    return out;
  }

  // karts en total: los que diga el usuario; si no, equipos + los que caben esperando en el box
  nKarts() { const T = Object.keys(this.teams).length; return this.o.nKarts ? Math.max(this.o.nKarts, T + 1) : T + Math.max(1, this.o.cols * this.o.rows); }
  // columnas que se siguen por separado (en bombo único todo el box es un solo montón)
  nCols() { return this.o.assign === 'pool' ? 1 : Math.max(1, this.o.cols); }

  // ----- mojado -----
  _wetManual(ts) { let m = null; for (const w of this.manual.wet) if (w.ts <= ts) m = w.mode; return m === 'wet' ? true : m === 'dry' ? false : null; }

  // ¿da el live timing el nombre de quien conduce?
  _named() { const s = this.stints.filter(x => x.laps.length >= 2); return !s.length || s.filter(x => x.laps.some(l => l.driver)).length >= s.length * 0.5; }
  // clave de un piloto. Si el live timing no da su nombre, cada stint es un piloto distinto (en una resistencia
  // cambian en cada parada): si no, el cambio de piloto se le cargaría al kart
  _dk(team, name, stint) { return 'D:' + team + ':' + (name || '#' + stint); }
  // Lo que se sabe de un piloto; sin nombre, la media de los stints del equipo
  _drv(fit, team, name, stint) {
    const d = fit.driver[this._dk(team, name, stint)]; if (d) return d;
    let a = 0, n = 0, v = 0, r = 0, rn = 0;
    for (const q of Object.values(fit.driver)) if (q.team === String(team) && q.n) { a += q.eff * q.n; v += q.sd * q.sd * q.n; n += q.n; if (q.reg != null) { r += q.reg * q.reg * q.n; rn += q.n; } }
    return n ? { eff: a / n, sd: Math.sqrt(v / n), n, team: String(team), name: null, reg: rn ? Math.sqrt(r / rn) : null, wet: 0 } : null;
  }
  // Cuánto se diferencian de verdad las vueltas, los pilotos de un equipo y los equipos en ESTA carrera: una de
  // aficionados no se parece a una de equipos buenos. Con pocos datos manda lo habitual.
  _spread(laps, kMed, scale) {
    const o = this.o, sq = x => x * x, g = {}, st = {}, lim = 0.08 * 60 * scale;
    for (const l of laps) { if (l.w) continue; const r = Math.max(-lim, Math.min(lim, l.t - kMed[l.b])); const S = st[l.s] = st[l.s] || []; S.push(r); (g[l.team] = g[l.team] || {})[l.d] = (g[l.team][l.d] || new Set()).add(l.s); }
    const pL = sq(0.35 * scale), pD = Math.max(1e-4, sq(o.driverSd * scale) * (1 - o.teamShare)), pT = Math.max(1e-4, sq(o.driverSd * scale) * o.teamShare), vK = sq(o.kartSd * scale);
    const mean = {}; let ss = 0, df = 0;
    for (const [k, r] of Object.entries(st)) { const m = r.reduce((a, b) => a + b, 0) / r.length; mean[k] = m; if (r.length >= 4) { for (const q of r) ss += sq(q - m); df += r.length - 1; } }
    const lap = Math.max(0.5 * pL, (60 * pL + ss) / (60 + df));
    // entre pilotos de un mismo equipo: lo que varía de uno a otro menos el ruido de las vueltas y el del kart
    let sw = 0, dw = 0, nz = 0; const tm = [];
    for (const ds of Object.values(g)) {
      const a = []; for (const S of Object.values(ds)) { let m = 0, n = 0, z = 0; for (const k of S) if (st[k].length >= 4) { m += mean[k]; z += lap / st[k].length + vK; n++; } if (n) a.push({ m: m / n, z: z / n / n }); }
      if (!a.length) continue;
      const m = a.reduce((x, y) => x + y.m, 0) / a.length; tm.push({ m, n: a.length, z: a.reduce((x, y) => x + y.z, 0) / a.length });
      if (a.length > 1) { for (const q of a) { sw += sq(q.m - m); nz += q.z * (1 - 1 / a.length); } dw += a.length - 1; }
    }
    const D = Math.min(sq(2 * scale), Math.max(0.5 * pD, (8 * pD + Math.max(0, sw - nz)) / (8 + dw)));
    let T = pT;
    if (tm.length >= 4) { const m = tm.reduce((a, q) => a + q.m, 0) / tm.length; let e = 0; for (const q of tm) e += sq(q.m - m) - (D + q.z) / q.n; T = Math.min(sq(3 * scale), Math.max(0.5 * pT, (6 * pT + Math.max(0, e)) / (6 + tm.length - 1))); }
    return { lap, D, T };
  }

  // ----- 1) ritmo de cada stint -----
  fit() {
    if (this.fitCache) return this.fitCache;
    const o = this.o, t0 = this.t0 || 0;
    // en una carrera larga, los stints de hace muchas horas ya no se recalculan
    let lastTs = 0; for (const s of this.stints) { const l = s.laps[s.laps.length - 1]; if (l && l.ts > lastTs) lastTs = l.ts; }
    const limit = lastTs - o.freezeSec * 1000;
    const act = this.stints.filter(s => !this.frozen[s.i]);
    const allT = [];
    for (const s of act) for (let i = s.outLapDrop ? 1 : 0; i < s.laps.length; i++) allT.push(s.laps[i].t);
    const med0 = quantile(allT, 0.5) || this.lapRef || 60;
    // mediana por franja para quitar vueltas raras (tráfico, trompos, banderas) y ver si la pista está mojada
    const bin0 = l => Math.floor((l.ts - t0) / 1000 / o.binSec);
    const byBin = {};
    for (const s of act) for (const l of s.laps) (byBin[bin0(l)] = byBin[bin0(l)] || []).push(l.t);
    const med35 = {}; for (const [b, ts] of Object.entries(byBin)) med35[b] = quantile(ts, 0.35);
    const refs = Object.entries(med35).filter(([b]) => byBin[b].length >= 8).map(([, v]) => v);
    const dryRef = Math.min(this.dryRef || Infinity, refs.length ? quantile(refs, 0.2) : Infinity);
    // mojado: franja claramente más lenta que la pista en seco, con vueltas de casi todos y que no sea un tramo suelto
    // (un coche de seguridad o un corte del live timing también dan unas vueltas lentas)
    const nT = new Set(act.filter(s => s.laps.length).map(s => s.team)).size, slow = b => !!byBin[b] && byBin[b].length >= Math.max(8, 0.8 * nT) && med35[b] > dryRef * o.wetPct, wetB = {};
    for (const b of Object.keys(byBin)) wetB[b] = isFinite(dryRef) && slow(b) && (slow(+b - 1) || slow(+b + 1) || byBin[b].length >= 3 * nT);
    const wetOf = l => { const m = this._wetManual(l.ts); return m != null ? m : wetB[bin0(l)]; };
    // en mojado la pista cambia más deprisa: franjas de la mitad
    const key = (l, w) => w ? 'w' + Math.floor((l.ts - t0) / 1000 / (o.binSec / 2)) : 'd' + bin0(l);
    const byKey = {}, all = [];
    for (const s of act) {
      // si el nombre del piloto llega a media tanda, vale para toda ella
      let drv = null; for (const l of s.laps) if (l.driver) { drv = l.driver; break; }
      for (let i = s.outLapDrop ? 1 : 0; i < s.laps.length; i++) {
        const l = s.laps[i], w = wetOf(l), k = key(l, w), name = l.driver || drv;
        (byKey[k] = byKey[k] || []).push(l.t);
        all.push({ s: s.i, team: s.team, b: k, w, d: this._dk(s.team, name, s.i), name, t: l.t, ts: l.ts });
      }
    }
    const kMed = {}; for (const [k, ts] of Object.entries(byKey)) kMed[k] = quantile(ts, 0.35);
    // vueltas raras (tráfico, trompos, banderas): se miran contra el ritmo del propio stint, no contra el de la
    // pista, para no tirar las de un equipo lento
    const rat = {}; for (const l of all) (rat[l.s] = rat[l.s] || []).push(l.t / kMed[l.b]);
    const own = {}; for (const [k, r] of Object.entries(rat)) { const q = quantile(r, 0.4), u = r.length / (r.length + 2); own[k] = Math.min(1.15, Math.max(0.9, u * q + (1 - u))); }
    const laps = all.filter(l => { const r = l.t / kMed[l.b] / own[l.s]; return r <= (l.w ? 1.06 : 1.03) && r >= (l.w ? 0.93 : 0.955); });
    const dryT = laps.filter(l => !l.w).map(l => l.t);
    const med = dryT.length >= 20 ? quantile(dryT, 0.5) : med0;
    this.lapRef = med;
    const scale = med / 60, sq = x => x * x;
    let last = null; for (const l of all) if (!last || l.ts > last.ts) last = l;
    const mNow = last ? this._wetManual(Infinity) : null;
    const wetNow = mNow != null ? mNow : !!(last && last.w);
    const V = this._spread(laps, kMed, scale), vK = sq(o.kartSd * scale), vKw = vK + sq(o.wetKartSd * scale);
    const res = { med, scale, stint: Object.assign({}, this.frozen), driver: {}, wetNow, anyWet: all.some(l => l.w), base: null, clean: {}, spread: { lap: Math.sqrt(V.lap) / scale, driver: Math.sqrt(V.D) / scale, team: Math.sqrt(V.T) / scale } };
    for (const [k, v] of Object.entries(this.drvOld || {})) res.driver[k] = Object.assign({}, v);
    // parámetros: pista (una línea quebrada: va cambiando, no a saltos), equipos, pilotos y stints (en seco y en
    // mojado por separado). Si no se sabe quién conduce, piloto y kart de ese stint van juntos y se reparten después.
    const ix = {}; let n = 0;
    const id = k => ix[k] == null ? (ix[k] = n++) : ix[k];
    for (const l of laps) {
      const u = (l.ts - t0) / 1000 / (l.w ? o.binSec / 2 : o.binSec), k0 = Math.floor(u), f = u - k0, c = l.w ? 'w' : 'd';
      l.i = [id('b' + c + k0), id('b' + c + (k0 + 1)), id('t' + l.team), id((l.w ? 'x' : 's') + l.s)]; l.c = [1 - f, f, 1, 1];
      if (l.name) { l.i.push(id(l.d)); l.c.push(1); if (l.w) { l.i.push(id('m' + l.d)); l.c.push(1); } }
    }
    if (!n) { this.fitCache = res; return res; }
    const A = new Float64Array(n * n), y = new Float64Array(n);
    for (const l of laps) { const v = l.w ? V.lap * 2.2 : V.lap, K = l.i.length; for (let p = 0; p < K; p++) { const a = l.i[p], ca = l.c[p] / v; y[a] += l.t * ca; for (let q = 0; q < K; q++) A[a * n + l.i[q]] += ca * l.c[q]; } }
    // a priori: la pista cambia poco de una franja a la siguiente; pilotos y karts centrados en 0
    const old = this.drvOld || {}, noName = {}; for (const l of laps) if (!l.name) noName[l.s] = 1;
    const prior = (k, m, v) => { A[k * n + k] += 1 / v; y[k] += m / v; };
    // lo que ya se sabía de cada piloto por los stints cerrados
    const lvl = {}, ln = {}; for (const p of Object.values(old)) { lvl[p.team] = (lvl[p.team] || 0) + p.eff; ln[p.team] = (ln[p.team] || 0) + 1; } for (const k of Object.keys(lvl)) lvl[k] /= ln[k];
    for (const [k, i] of Object.entries(ix)) {
      if (k[0] === 'b') {
        prior(i, med, 900);
        const nx = ix[k.slice(0, 2) + (+k.slice(2) + 1)];
        if (nx != null) { const g = 1 / sq(0.012 * med * (k[1] === 'w' ? 2 : 1)); A[i * n + i] += g; A[nx * n + nx] += g; A[i * n + nx] -= g; A[nx * n + i] -= g; }
      }
      else if (k[0] === 't') { const tl = lvl[k.slice(1)]; prior(i, tl != null ? tl : 0, tl != null ? sq(0.1 * scale) : V.T); }
      else if (k[0] === 'D') { const p = old[k], tl = lvl[k.split(':')[1]]; if (p) prior(i, p.eff - tl, Math.max(sq(0.1 * scale), p.sd * p.sd)); else prior(i, 0, V.D); }
      else if (k[0] === 's') prior(i, 0, vK + (noName[k.slice(1)] ? V.D : 0));
      else if (k[0] === 'x') prior(i, 0, vKw + (noName[k.slice(1)] ? V.D + sq(o.wetDrvSd * scale) : 0));
      else if (k[0] === 'm') prior(i, 0, sq(o.wetDrvSd * scale));
    }
    const L = cholesky(A, n), x = cholSolve(L, n, y);
    const sKeys = Object.keys(ix).filter(k => k[0] === 's' || k[0] === 'x'), v = invDiag(L, n, sKeys.map(k => ix[k]));
    const cnt = {}, firstOf = {}; for (const l of laps) { const k = (l.w ? 'x' : 's') + l.s; cnt[k] = (cnt[k] || 0) + 1; firstOf[l.s] = firstOf[l.s] || l; }
    // el efecto de cada stint quitando lo que ya pone el a priori: se usa como "observación" del kart
    const byStint = {};   // stints sin nombre de piloto: lo que se lleva el piloto
    for (const k of sKeys) {
      const si = +k.slice(1), wet = k[0] === 'x', un = !!noName[si], vk = wet ? vKw : vK, vd = un ? V.D + (wet ? sq(o.wetDrvSd * scale) : 0) : 0, pv = vk + vd, post = Math.max(v[ix[k]], 1e-6), m = x[ix[k]];
      // de posterior N(m, post) con prior N(0, pv) a observación N(e, w): 1/w = 1/post - 1/pv
      const w0 = 1 / Math.max(1 / post - 1 / pv, 1e-3), e = m * w0 / post, w = w0 * o.obsInfl + vd, sh = vk / pv;
      const eff = m * sh, sd = Math.sqrt(sh * sh * post + sh * vd);
      if (un) { const r = byStint[si] = byStint[si] || { d: 0, v: 0, n: 0 }; if (cnt[k] > r.n) Object.assign(r, { d: m - eff, v: (1 - sh) * (1 - sh) * post + sh * vd, n: cnt[k] }); }
      const r = res.stint[si] = res.stint[si] || { eff: 0, sd: Math.sqrt(vk), obs: 0, obsVar: 1e3, n: 0, parts: [] };
      r.parts.push({ e, w, wet, n: cnt[k] });
      // resumen (lo que se enseña y con lo que se mide si acertamos): las condiciones con más vueltas
      if (cnt[k] > r.n) Object.assign(r, { eff, sd, obs: e, obsVar: w, n: cnt[k] });
    }
    // pilotos: nivel sin contar el kart (equipo + piloto), regularidad y vueltas limpias
    const byD = {};
    for (const l of laps) { let r = l.t; for (let p = 0; p < l.i.length; p++) r -= x[l.i[p]] * l.c[p]; l.r = r; const d = byD[l.d] = byD[l.d] || { r: [], n: 0, team: l.team, name: l.name, s: l.s }; d.n++; if (!l.w) d.r.push(r); (res.clean[l.s] = res.clean[l.s] || []).push(l); }
    for (const [k, d] of Object.entries(byD)) {
      const e = new Float64Array(n), un = !d.name, ti = ix['t' + d.team], u = un ? byStint[d.s] : null; e[ti] = 1; if (!un) e[ix[k]] = 1; const z = cholSolve(L, n, e);
      const sdv = d.r.length >= 5 ? Math.sqrt(d.r.reduce((a, q) => a + q * q, 0) / d.r.length) : null;
      const vv = un ? z[ti] + u.v : z[ix[k]] + z[ti];
      res.driver[k] = { eff: x[ti] + (un ? u.d : x[ix[k]]), sd: Math.sqrt(Math.max(0, vv)), n: d.n, team: d.team, name: d.name, reg: sdv, wet: !un && ix['m' + k] != null ? x[ix['m' + k]] : 0 };
    }
    // vuelta de un piloto y un kart medios en la pista de ahora
    let lb = null; for (const l of laps) if (!lb || l.ts > lb.ts) lb = l;
    if (lb) res.base = x[lb.i[0]] * lb.c[0] + x[lb.i[1]] * lb.c[1];
    // carreras largas: lo terminado hace horas se cierra (de hora en hora, para no hacerlo a cada vuelta)
    if (limit > t0) {
      const oldS = act.filter(s => s.end != null && s.end < limit && res.stint[s.i]);
      if (oldS.length && (!this._frozeAt || lastTs - this._frozeAt > 3600e3)) {
        for (const s of oldS) this.frozen[s.i] = res.stint[s.i];
        for (const s of act) if (s.end != null && s.end < limit && !res.stint[s.i]) this.frozen[s.i] = { eff: 0, sd: o.kartSd * scale, obs: 0, obsVar: 1e3, n: 0, parts: [] };
        this.drvOld = Object.assign({}, this.drvOld, res.driver); this.dryRef = dryRef; this._frozeAt = lastTs;
      }
    }
    this.fitCache = res;
    return res;
  }

  // ----- 2) qué kart físico lleva cada uno: filtro de partículas -----
  // Se recorre la carrera en orden. Cada partícula es un box posible: qué kart físico hay en cada hueco y qué
  // se sabe de cada kart (media y varianza de su efecto, en seco y lo que cambia en mojado). En cada parada el
  // kart que entra se queda con lo que se sabe de él (sus stints), y para el que sale se prueban los karts que
  // le podían tocar: pesa más el que explica mejor los tiempos del stint siguiente. Si el que "debía" ser bueno
  // no aparece rápido en pista, las partículas que lo dejan en el box ganan peso. Con una sola columna no hay
  // nada que adivinar.
  _q(P, k, wet) { return wet ? { m: P.m0[k] + P.m1[k], v: P.a[k] + 2 * P.b[k] + P.c[k] } : { m: P.m0[k], v: P.a[k] }; }
  _upd(P, k, e, w, wet, ts, drift) {
    if (drift && P.t[k] && ts > P.t[k]) P.a[k] += drift * (ts - P.t[k]) / 3600e3;
    if (ts) P.t[k] = ts;
    const h = wet ? 1 : 0, s0 = P.a[k] + h * P.b[k], s1 = P.b[k] + h * P.c[k], S = s0 + h * s1 + w, d = e - P.m0[k] - h * P.m1[k];
    const g0 = s0 / S, g1 = s1 / S;
    P.m0[k] += g0 * d; P.m1[k] += g1 * d;
    P.a[k] -= g0 * s0; P.b[k] -= g0 * s1; P.c[k] -= g1 * s1;
  }
  // karts que le pueden tocar a un equipo: [columna, hueco]
  _cands(queues, driven, fc) {
    const o = this.o, C = queues.length, ok = k => !driven || !driven[k], first = q => { if (!driven) return 0; const r = q.findIndex(ok); return r < 0 ? 0 : r; };
    if (o.assign === 'pool') { const q = queues[0], a = []; q.forEach((k, r) => { if (ok(k)) a.push([0, r]); }); return a.length ? a : q.map((k, r) => [0, r]); }
    if (C === 1) return queues[0].length ? [[0, first(queues[0])]] : [];
    if (fc != null && queues[fc] && queues[fc].length) return [[fc, 0]];
    const all = [], good = [];
    for (let j = 0; j < C; j++) if (queues[j].length) { all.push([j, 0]); if (ok(queues[j][0])) good.push([j, 0]); }
    return good.length ? good : all;
  }
  // columna de cada parada, si se sabe: apuntada a mano o por el turno del reglamento
  _forced() {
    const f = [], C = this.nCols(); let turn = -1;
    for (const e of this.events) {
      if (e.type !== 'swap') continue;
      const m = this.manual.column.find(q => q.team === e.team && q.stopNo === e.stopNo);
      let c = m && m.col < C ? m.col : null;
      if (this.o.assign === 'turn') { turn = c != null ? c : (turn + 1) % C; c = turn; }
      f.push(c);
    }
    this._nextTurn = this.o.assign === 'turn' ? (turn + 1) % C : null;
    return f;
  }
  _search() {
    const o = this.o, ids = Object.keys(this.teams).sort((a, b) => (+a || 0) - (+b || 0) || a.localeCompare(b));
    const T = ids.length, N = this.nKarts(), C = this.nCols(), tix = {}; ids.forEach((id, i) => { tix[id] = i; });
    const fit = this.fit(), sc2 = fit.scale * fit.scale, tau2 = o.kartSd * o.kartSd * sc2, wk2 = o.wetKartSd * o.wetKartSd * sc2, drift = o.driftHour * o.driftHour * sc2;
    const forced = this._forced();
    const nSw = forced.length, nP = nSw > 250 ? Math.min(o.particles, 400) : o.particles;
    const obsOf = si => { const f = fit.stint[si]; return f && f.parts && f.n >= 3 ? f.parts.filter(p => p.n >= 3) : null; };
    const lab = (P, k, pr) => {
      if (P.label[k] != null && P.label[k] !== pr) return false;
      if (P.byLabel[pr] != null && P.byLabel[pr] !== k) return false;
      if (P.label[k] == null) {
        P.label = Object.assign({}, P.label, { [k]: pr }); P.byLabel = Object.assign({}, P.byLabel, { [pr]: k });
        const pe = this.manual.printedEff[pr]; if (pe) this._upd(P, k, pe.eff * fit.scale, Math.pow(pe.sd * fit.scale, 2), false, 0, 0);
      }
      return true;
    };
    const manualAt = {}; for (const m of this.manual.kart) (manualAt[m.team + '|' + m.stopNo] = manualAt[m.team + '|' + m.stopNo] || []).push(m.printed);
    // primer stint de cada equipo y stint que sigue a cada parada
    const firstStint = {}; for (const s of this.stints) if (s.first && firstStint[s.team] == null) firstStint[s.team] = s.i;
    const nextStint = []; { const pend = {}; let si = 0;
      for (const e of this.events) { if (e.type === 'swap') pend[e.team] = si++; else if (e.type === 'stint' && pend[e.team] != null) { nextStint[pend[e.team]] = e.stint; delete pend[e.team]; } } }
    // estado inicial
    const q0 = Array.from({ length: C }, () => []);
    for (let k = T, j = 0; k < N; k++, j++) q0[j % C].push(k);
    const f64 = (n, v) => { const a = new Float64Array(n); if (v) a.fill(v); return a; };
    let Ps = [];
    for (let n = 0; n < nP; n++) {
      const P = { kartOf: Int16Array.from(ids, (_, i) => i), queues: q0.map(q => q.slice()), m0: f64(N), m1: f64(N), a: f64(N, tau2), b: f64(N), c: f64(N, wk2), t: f64(N),
        from: new Int16Array(N).fill(-1), fts: f64(N), driven: o.noRepeat ? new Uint8Array(N * T) : null, label: {}, byLabel: {}, lw: 0 };
      for (let i = 0; i < T; i++) {
        if (P.driven) P.driven[i * N + i] = 1;
        const f = obsOf(firstStint[ids[i]]), st = this.stints[firstStint[ids[i]]];
        if (f) for (const p of f) this._upd(P, i, p.e, p.w, p.wet, st.end || 0, 0);
      }
      let okP = true; for (const id of ids) for (const pr of manualAt[id + '|' + this.teams[id].base] || []) okP = lab(P, P.kartOf[tix[id]], pr) && okP;
      if (!okP) P.lw = -Infinity;
      Ps.push(P);
    }
    const clone = P => ({ kartOf: P.kartOf.slice(), queues: P.queues.map(q => q.slice()), m0: P.m0.slice(), m1: P.m1.slice(), a: P.a.slice(), b: P.b.slice(), c: P.c.slice(), t: P.t.slice(),
      from: P.from.slice(), fts: P.fts.slice(), driven: P.driven && P.driven.slice(), label: P.label, byLabel: P.byLabel, lw: 0 });
    const resample = () => {
      let mx = -Infinity; for (const P of Ps) if (P.lw > mx) mx = P.lw;
      if (!isFinite(mx)) { for (const P of Ps) P.lw = 0; return; }
      let z = 0, z2 = 0; const w = Ps.map(P => { const q = Math.exp(P.lw - mx); z += q; z2 += q * q; return q; });
      if (z * z / z2 > nP / 2) return;
      const out = [], u = this.rand() * z / nP, used = new Uint8Array(nP); let c = w[0], i = 0;
      for (let n = 0; n < nP; n++) { const t = u + n * z / nP; while (t > c && i < nP - 1) c += w[++i]; if (used[i]) out.push(clone(Ps[i])); else { used[i] = 1; out.push(Ps[i]); } }
      for (const P of out) P.lw = 0;
      Ps = out;
    };
    let si = 0;
    for (const e of this.events) {
      const ti = tix[e.team];
      if (e.type === 'stint' && e.phase) {   // nueva fase (clasificación → carrera): mismo kart, más datos de él
        const f = obsOf(e.stint), st = this.stints[e.stint];
        if (f) for (const P of Ps) if (P.lw !== -Infinity) for (const p of f) this._upd(P, P.kartOf[ti], p.e, p.w, p.wet, st.end || 0, drift);
        const lb = manualAt[e.team + '|0'];
        if (lb) for (const P of Ps) for (const pr of lb) if (!lab(P, P.kartOf[ti], pr)) P.lw = -Infinity;
        continue;
      }
      if (e.type !== 'swap') continue;
      const ns = nextStint[si], f = ns != null ? obsOf(ns) : null, fc = forced[si], st = ns != null ? this.stints[ns] : null, tEnd = st ? st.end || (st.laps.length ? st.laps[st.laps.length - 1].ts : e.ts) : 0;
      const lb = manualAt[e.team + '|' + e.stopNo];
      for (const P of Ps) {
        if (P.lw === -Infinity) continue;
        const cs = this._cands(P.queues, P.driven && P.driven.subarray(ti * N, ti * N + N), fc);
        if (!cs.length) continue;
        let x = 0;
        if (cs.length > 1) {
          let mx = -Infinity; const ls = cs.map(([j, r]) => {
            const k = P.queues[j][r]; let l = 0;
            if (lb && ((P.label[k] != null && !lb.includes(P.label[k])) || lb.some(pr => P.byLabel[pr] != null && P.byLabel[pr] !== k))) l = -30;
            // verosimilitud del stint siguiente si sale con el kart k
            if (f) for (const p of f) { const q = this._q(P, k, p.wet), s = q.v + p.w; l += -0.5 * Math.log(s) - 0.5 * (p.e - q.m) * (p.e - q.m) / s; }
            if (l > mx) mx = l; return l;
          });
          let z = 0; const ps = ls.map(l => { const q = Math.exp(l - mx); z += q; return q; });
          let u = this.rand() * z; while (u > ps[x] && x < ps.length - 1) { u -= ps[x]; x++; }
          // peso: media de las verosimilitudes de los karts posibles (elección guiada)
          P.lw += mx + Math.log(z / cs.length);
        } else if (f) { const k = P.queues[cs[0][0]][cs[0][1]]; for (const p of f) { const q = this._q(P, k, p.wet), s = q.v + p.w; P.lw += -0.5 * Math.log(s) - 0.5 * (p.e - q.m) * (p.e - q.m) / s; } }
        const [j, r] = cs[x], out = P.queues[j].splice(r, 1)[0], mine = P.kartOf[ti];
        P.queues[j].push(mine); P.from[mine] = ti; P.fts[mine] = e.ts; P.kartOf[ti] = out;
        if (P.driven) P.driven[ti * N + out] = 1;
        if (f) for (const p of f) this._upd(P, out, p.e, p.w, p.wet, tEnd, drift);
        if (lb) for (const pr of lb) if (!lab(P, out, pr)) P.lw = -Infinity;
      }
      si++;
      resample();
    }
    let mx = -Infinity; for (const P of Ps) if (P.lw > mx) mx = P.lw;
    let z = 0; const w = Ps.map(P => { const q = isFinite(mx) ? Math.exp(P.lw - mx) : 1; z += q; return q; });
    Ps.forEach((P, i) => { P.w = w[i] / z; });
    this.P = Ps; this.ids = ids; this.tix = tix;
    this._searchedAt = this._infoMark();
  }
  _infoMark() { let n = 0; for (const s of this.stints) n += s.laps.length; return this.rev + ':' + this.events.length + ':' + n; }
  _rebuild() { this.fitCache = null; this._searchedAt = null; }

  // ----- 3) lo que se enseña -----
  analyze(now, myTeam) {
    if (!this.started) return null;
    if (!this.P || this._searchedAt !== this._infoMark()) this._search();
    const fit = this.fit(), o = this.o, thr = o.thr * fit.scale, C = this.nCols(), wet = fit.wetNow, ids = this.ids;
    const acc = () => ({ m: 0, pA: 0, pP: 0, w: 0 });
    const add = (a, q, w) => { const sd = Math.sqrt(Math.max(1e-9, q.v)); a.m += w * q.m; a.pA += w * normCdf((-thr - q.m) / sd); a.pP += w * normCdf((q.m - thr) / sd); a.w += w; };
    const teamQ = {}, slotQ = Array.from({ length: C }, () => []), labels = {}, tFrom = {};
    const bump = (o2, k, w) => { o2[k] = (o2[k] || 0) + w; };
    for (const P of this.P) {
      if (!P.w) continue;
      for (let i = 0; i < ids.length; i++) {
        const tid = ids[i], k = P.kartOf[i];
        add(teamQ[tid] = teamQ[tid] || acc(), this._q(P, k, wet), P.w);
        if (P.label[k]) bump(labels[tid] = labels[tid] || {}, P.label[k], P.w);
        if (P.from[k] >= 0) bump(tFrom[tid] = tFrom[tid] || {}, P.from[k], P.w);
      }
      for (let j = 0; j < C; j++) P.queues[j].forEach((k, r) => {
        const s = slotQ[j][r] = slotQ[j][r] || Object.assign(acc(), { id: {}, from: {}, lab: {} });
        add(s, this._q(P, k, wet), P.w); bump(s.id, k, P.w); bump(s.from, P.from[k] + '|' + P.fts[k], P.w); if (P.label[k]) bump(s.lab, P.label[k], P.w);
      });
    }
    const top = m => { let b = null, bw = 0; for (const [k, w] of Object.entries(m || {})) if (w > bw) { b = k; bw = w; } return [b, bw]; };
    const fin = a => ({ eff: a.w ? a.m / a.w / fit.scale : 0, pAvion: a.w ? a.pA / a.w : 0, pPote: a.w ? a.pP / a.w : 0 });
    const was = this._was || {}, cat = (q, k) => q.pAvion + held(was, k, 'avion') >= o.confThr ? 'avion' : q.pPote + held(was, k, 'pote') >= o.confThr ? 'pote' : 'neutro';
    const teams = Object.values(this.teams).map(tm => {
      const q = fin(teamQ[tm.id] || acc()), st = this.stints[tm.stint], s0 = this._stintStart(st), lb = top(labels[tm.id]);
      const lastL = st && st.laps.length ? st.laps[st.laps.length - 1] : null;
      const prevD = !lastL && this.stints.filter(s => s.team === tm.id && s.laps.length).pop();
      const driver = (lastL && lastL.driver) || null;
      const cl = (fit.clean[tm.stint] || []).slice(-6), dr = this._drv(fit, tm.id, driver, tm.stint);
      const dEff = dr ? (dr.eff + (wet ? dr.wet : 0)) / fit.scale : 0;
      return Object.assign({ id: tm.id, name: tm.name, inPit: tm.inPit, driver, prevDriver: prevD ? prevD.laps[prevD.laps.length - 1].driver : null, laps: tm.laps, stops: this.stopsOf(tm), s0, pitInTs: tm.pitInTs,
        cat: cat(q, 's' + tm.stint), hk: 's' + tm.stint, printed: lb[1] > 0.5 ? lb[0] : null, stintLaps: st ? st.laps.length : 0,
        driverEff: dEff, driverSd: dr ? dr.sd / fit.scale : o.driverSd,
        // vuelta que debería hacer este piloto con este kart en la pista de ahora, y cómo va en sus últimas vueltas
        target: fit.base != null ? fit.base + (dEff + q.eff) * fit.scale : null,
        recent: cl.length >= 4 ? cl.reduce((a, l) => a + l.t, 0) / cl.length : null }, q);
    });
    const box = slotQ.map(col => col.map(s => {
      const q = fin(s), [fk, fw] = top(s.from), [lb, lw] = top(s.lab), idP = top(s.id)[1];
      const [fi, fts] = fk ? fk.split('|') : [-1, 0];
      const hk = +fi >= 0 && fw > 0.5 ? 'b' + fi + '|' + fts : null;
      return Object.assign({ cat: cat(q, hk), hk, known: idP, from: +fi >= 0 && fw > 0.5 ? ids[+fi] : null, spare: +fi < 0 && fw > 0.5, fromTs: +fi >= 0 && fw > 0.5 ? +fts : null, printed: lw > 0.5 ? lb : null }, q);
    }));
    // como mucho 5 aviones y 5 potes entre pista y box (los más seguros); el resto, normales
    const flat = [].concat(...box), every = teams.concat(flat);
    for (const side of ['avion', 'pote']) {
      const key = side === 'avion' ? 'pAvion' : 'pPote';
      every.filter(t => t.cat === side).sort((a, b) => b[key] + held(was, b.hk, side) - a[key] - held(was, a.hk, side)).slice(o.maxLabel).forEach(t => { t.cat = 'neutro'; });
    }
    this._was = {}; for (const z of every) { if (z.hk && z.cat !== 'neutro') this._was[z.hk] = z.cat; delete z.hk; }
    // los mismos karts que salen marcados en pantalla: lo que no está claro cuenta como normal
    const count = list => ({ avion: list.filter(q => q.cat === 'avion').length, pote: list.filter(q => q.cat === 'pote').length, total: list.length });
    const nSw = this.events.filter(e => e.type === 'swap').length;
    const out = { teams, box, onTrack: count(teams.filter(t => !t.inPit)), inBox: count(flat), lapRef: fit.med, stintFit: fit.stint, wet, anyWet: fit.anyWet, base: fit.base, named: this._named(), pool: o.assign === 'pool', nextTurn: this._nextTurn,
      // de cuántos huecos se sabe qué kart hay, y cuántas columnas hay apuntadas
      boxKnown: flat.length ? flat.reduce((a, s) => a + s.known, 0) / flat.length : 1,
      noted: { n: this.manual.column.filter(m => this.events.some(e => e.type === 'swap' && e.team === m.team && e.stopNo === m.stopNo)).length, of: C > 1 && o.assign === 'draw' ? nSw : 0 } };
    this.clock(out, now);
    this._last = { a: out, ts: now || 0, rev: this.rev };
    if (myTeam != null && this.teams[String(myTeam)]) out.advice = this.advice(String(myTeam), out, now);
    return out;
  }
  // Lo que cambia con el reloj, sin recalcular nada: tiempo de stint y de box
  clock(a, now) {
    for (const x of a.teams) {
      const tm = this.teams[x.id];
      x.inPit = tm.inPit;
      x.stintSec = tm.inPit || !x.s0 ? 0 : Math.max(0, ((now || tm.lastLapTs || x.s0) - x.s0) / 1000);
      x.pitSec = tm.inPit && tm.pitInTs && now ? Math.max(0, (now - tm.pitInTs) / 1000) : 0; x.pitApprox = !!(tm.inPit && tm.pitApprox);
    }
    return a;
  }

  // Lo que le tocaría a un equipo si entrara ahora: media de los karts que le pueden salir
  nextKart(a, tid) {
    if (!this.P) return null;
    const ti = this.tix[String(tid)], N = this.nKarts(), fit = this.fit(), thr = this.o.thr * fit.scale, fc = this.o.assign === 'turn' ? this._nextTurn : null;
    let m = 0, pA = 0, pP = 0, w = 0;
    for (const P of this.P) {
      if (!P.w) continue;
      const cs = this._cands(P.queues, P.driven && ti != null ? P.driven.subarray(ti * N, ti * N + N) : null, fc);
      for (const [j, r] of cs) { const q = this._q(P, P.queues[j][r], fit.wetNow), sd = Math.sqrt(Math.max(1e-9, q.v)), u = P.w / cs.length; m += u * q.m; pA += u * normCdf((-thr - q.m) / sd); pP += u * normCdf((q.m - thr) / sd); w += u; }
    }
    return w ? { eff: m / w / fit.scale, pAvion: pA / w, pPote: pP / w } : null;
  }

  // ----- 4) previsión: ¿cuándo conviene parar? -----
  // Tiempo que queda de carrera si no lo dice el live timing
  _remaining(now, rem) {
    if (rem != null) return rem;
    const rs = this.raceStart();
    return this.o.raceSec && rs != null && now ? Math.max(0, this.o.raceSec - (now - rs) / 1000) : null;
  }
  // Ventana en la que el reglamento deja parar, en segundos desde ahora
  stopWindow(me, tm, now, rem) {
    const o = this.o, st = me.stintSec, left = Math.max(0, o.stops - this.stopsOf(tm)), longLeft = Math.max(0, o.longStops - this.longDone(tm)), L = this.lapRef || 60;
    const lo0 = Math.max(0, o.stintMin - st), hi0 = Math.max(0, o.stintMax - st - L);
    let lo = lo0, hi = hi0, by = 'stint';
    if (rem != null && left > 0) {
      const pits = left * o.pitMin + longLeft * Math.max(0, o.longSec - o.pitMin);
      const latest = rem - pits - left * o.stintMin, earliest = rem - pits - left * o.stintMax;
      if (latest < hi) { hi = Math.max(0, latest); by = 'stops'; }
      if (earliest > lo) lo = Math.min(earliest, hi);
    } else if (rem != null && rem < hi) { hi = rem; by = 'end'; }
    if (lo > hi) lo = hi;
    return { lo, hi, lo0, hi0, by, left, longLeft };
  }
  // Se simulan muchos futuros del box y se decide como en la carrera: a cada minuto se puede entrar o seguir
  // esperando, viendo qué kart hay entonces en primera fila. Eso vale más que elegir ahora un minuto fijo:
  // esperar tiene premio si aún puede aparecer algo mejor (parada óptima por regresión, Longstaff-Schwartz).
  forecast(tid, a, now, remIn, opt) {
    const o = this.o, tm = this.teams[tid], me = a.teams.find(t => t.id === tid); if (!me || !tm || !this.P) return null;
    const rem = this._remaining(now, remIn), W = this.stopWindow(me, tm, now, rem), L = this.lapRef || 60, fit = this.fit(), sc = fit.scale, thr = o.thr * sc, wet = fit.wetNow;
    if (opt && opt.hi != null) { W.hi = Math.min(W.hi0, opt.hi); W.lo = Math.min(W.lo0, W.hi); }      // para las pruebas: ventana fija
    const N = this.nKarts(), ti = this.tix[tid], step = Math.max(60, Math.ceil(W.hi / 45 / 30) * 30), G = Math.floor(W.hi / step) + 1;
    const mid = (o.stintMin + o.stintMax) / 2, closed = this.closedWindows(), rs = this.raceStart();
    const shut = t => rs != null && closed.some(([x, y]) => { const m = (now + t * 1000 - rs) / 60000; return m >= x && m < y; });
    const eff = new Float64Array(G), pA = new Float64Array(G), pP = new Float64Array(G), M = 300, r = mulberry(777);
    const F = Array.from({ length: G }, () => new Float64Array(M)), S2 = Array.from({ length: G }, () => new Float64Array(M));   // primera y segunda fila en cada futuro
    // cuándo puede parar cada equipo: reparte lo que le queda entre las paradas que le faltan, con margen
    const others = a.teams.filter(t => t.id !== tid && !t.inPit).map(t => ({ ti: this.tix[t.id], st: t.stintSec, left: Math.max(0, o.stops - this.stopsOf(this.teams[t.id])) })).filter(t => t.ti != null);
    // Mientras se espera, los karts que están en pista se van conociendo mejor: cuando lleguen al box, su lectura
    // será otra. Cuánto puede cambiar sale de lo que falta por saber de cada uno (varianza de hoy − la de entonces).
    const full = Object.values(fit.stint).filter(f => f.n >= 15).map(f => f.obsVar * f.n), wLap = full.length ? quantile(full, 0.5) : Math.pow(0.6 * sc, 2) * 20;
    const cum = []; let z = 0; for (const P of this.P) { z += P.w; cum.push(z); }
    let nStops = 0;
    for (let m = 0; m < M; m++) {
      const u = (m + 0.5) / M * z; let lo = 0, hiI = cum.length - 1; while (lo < hiI) { const c = (lo + hiI) >> 1; if (cum[c] < u) lo = c + 1; else hiI = c; }
      const P = this.P[lo], Q = P.queues.map(q => q.slice()), K = P.kartOf.slice(), drv = P.driven ? P.driven.subarray(ti * N, ti * N + N) : null;
      const ev = [], sh = new Float64Array(N);
      const learn = (k, sec) => { const v = P.a[k], w = wLap / Math.max(1, sec / L); sh[k] = Math.sqrt(Math.max(0, v - v * w / (v + w))) * gauss(r); };
      for (const t of others) {
        let left = t.left, st = t.st, at = 0;
        let one = true;
        while (left > 0) {
          let len = rem != null ? Math.max(o.stintMin, (rem - at - left * o.pitMin + st) / (left + 1)) : mid;
          // cuánto le queda al stint, sabiendo que ya ha llegado hasta aquí
          let d = -1; for (let q = 0; q < 6 && d < 0; q++) d = Math.min(o.stintMax, Math.max(o.stintMin, len * (1 + 0.18 * gauss(r)))) - st;
          if (d < 0) d = Math.max(60, o.stintMax - st) * r();
          at += d; if (one) { learn(K[t.ti], Math.min(at, W.hi)); one = false; } if (at > W.hi) break;
          if (shut(at)) { const c = closed.map(([, y]) => (rs + y * 60000 - now) / 1000).filter(x => x > at)[0]; if (c != null) at = c + 30 * r(); }
          ev.push([at, t.ti]); at += o.pitMin; st = 0; left--;
        }
      }
      ev.sort((x, y) => x[0] - y[0]); nStops += ev.length;
      let i = 0, turn = this._nextTurn;
      for (let g = 0; g < G; g++) {
        while (i < ev.length && ev[i][0] <= g * step) {
          const t2 = ev[i][1], cs = this._cands(Q, P.driven ? P.driven.subarray(t2 * N, t2 * N + N) : null, o.assign === 'turn' ? turn : null);
          if (cs.length) { const [j, row] = cs[Math.floor(r() * cs.length)], k = Q[j].splice(row, 1)[0]; Q[j].push(K[t2]); K[t2] = k; if (turn != null) turn = (j + 1) % Q.length; }
          i++;
        }
        const cs = this._cands(Q, drv, o.assign === 'turn' ? turn : null); if (!cs.length) continue;
        let e = 0, x = 0, y = 0;
        for (const [j, row] of cs) { const q = this._q(P, Q[j][row], wet), sd = Math.sqrt(Math.max(1e-9, q.v)); q.m += sh[Q[j][row]]; e += q.m; x += normCdf((-thr - q.m) / sd); y += normCdf((q.m - thr) / sd); }
        eff[g] += e / cs.length / M; pA[g] += x / cs.length / M; pP[g] += y / cs.length / M;
        F[g][m] = e / cs.length;
        let e2 = 0, n2 = 0; if (o.assign !== 'pool') for (const [j, row] of cs) if (Q[j].length > row + 1) { e2 += this._q(P, Q[j][row + 1], wet).m + sh[Q[j][row + 1]]; n2++; }
        S2[g][m] = n2 ? e2 / n2 : F[g][m];
      }
    }
    // Coste de parar en cada momento: hasta entonces ruedas con tu kart; después, con el que te toque.
    // Se cuenta hasta el final del stint siguiente, así que alargar un kart bueno también suma.
    const after = rem != null && W.left > 0 ? Math.min(o.stintMax, Math.max(o.stintMin, (rem - W.hi - W.left * o.pitMin) / W.left)) : mid, H = W.hi + after;
    const pts = [];
    for (let g = 0; g < G; g++) { const t = g * step; pts.push({ t, eff: eff[g] / sc, pAvion: pA[g], pPote: pP[g], cost: (me.eff * sc * t + eff[g] * (H - t)) / L, ok: t >= W.lo - 1 && !shut(t) }); }
    const can = pts.filter(p => p.ok), pool = can.length ? can : [pts[pts.length - 1]];
    let fixed = pool[0]; for (const p of pool) if (p.cost < fixed.cost - 0.25) fixed = p;       // el mejor minuto elegido de antemano
    const first = pool[0], lastP = pool[pool.length - 1];
    // Decidiendo sobre la marcha: hacia atrás, ¿entrar en este minuto o seguir? cost(m, g) = lo que cuesta entrar en g
    const cost = (m, g) => (me.eff * sc * g * step + F[g][m] * (H - g * step)) / L;
    const gs = pool.map(p => Math.round(p.t / step)), V = new Float64Array(M), at = new Int32Array(M);
    for (let m = 0; m < M; m++) { const g = gs[gs.length - 1]; V[m] = cost(m, g); at[m] = g; }
    for (let i = gs.length - 2; i >= 1; i--) {
      const g = gs[i], c = ols(F[g], S2[g], V);
      for (let m = 0; m < M; m++) { const now2 = cost(m, g), go = c[0] + c[1] * F[g][m] + c[2] * S2[g][m] + c[3] * F[g][m] * F[g][m]; if (now2 <= go) { V[m] = now2; at[m] = g; } }
    }
    // Lo que de verdad se va a saber mientras se espera: con una fila, por turno o con bombo, todo; con sorteo,
    // solo si se apuntan las columnas. Lo que no se ve no sirve para decidir mejor.
    const see = o.assign !== 'draw' || this.nCols() === 1 ? 1 : a.noted && a.noted.of ? Math.min(1, a.noted.n / a.noted.of) : 0;
    let live = 0; for (let m = 0; m < M; m++) live += V[m] / M;
    const wait = gs.length > 1 ? see * Math.min(live, fixed.cost) + (1 - see) * fixed.cost : first.cost;
    const times = Array.from(at).sort((x, y) => x - y), med = times[M >> 1] * step;
    const best = wait < first.cost - 0.25 ? (see > 0.5 ? pts[Math.min(G - 1, Math.round(med / step))] : fixed) : first;
    return { pts, step, best, first, last: lastP, window: W, rem, gainWait: first.cost - wait, gainStop: Math.min(lastP.cost, first.cost + 60) - first.cost, stopsAhead: nStops / M, see,
      range: see > 0.5 ? [times[Math.floor(M * 0.2)] * step, times[Math.floor(M * 0.8)] * step] : null };
  }
  // ¿Paro ahora, espero o da igual? Con la previsión y la ventana del stint.
  advice(tid, a, now, remIn) {
    tid = String(tid);
    const me = a.teams.find(t => t.id === tid); if (!me) return null;
    const o = this.o, tm = this.teams[tid], rem = this._remaining(now, remIn), nx = this.nextKart(a, tid) || { eff: 0, pAvion: 0, pPote: 0 };
    const st = me.stintSec, left = Math.max(0, o.stops - this.stopsOf(tm)), longLeft = Math.max(0, o.longStops - this.longDone(tm)), closed = this.pitClosedNow(now);
    const f = me.inPit ? null : this.forecast(tid, a, now, remIn), W = f ? f.window : null;
    const out = { closed, longLeft, pitSec: me.pitSec, pitMin: o.pitMin, longSec: o.longSec, gain: nx.eff - me.eff, expEff: nx.eff, pAvion: nx.pAvion, pPote: nx.pPote, stintSec: st, stintMin: o.stintMin, stintMax: o.stintMax,
      stopsLeft: left, minLeft: Math.max(0, o.stintMin - st), maxLeft: Math.max(0, o.stintMax - st), forecast: f, window: W, remaining: rem };
    if (rem != null && left > 0) {
      const need = Math.max(0, o.stintMin - st) + left * (o.pitMin + o.stintMin) + longLeft * (o.longSec - o.pitMin);
      out.slack = rem - need; out.tight = out.slack < 10 * 60;
    }
    const min = 1.5;       // s: por debajo de esto no hay diferencia que valga
    let verdict = 'neutral';
    if (me.inPit) verdict = 'in_pit';
    else if (W.hi <= 90 && (left > 0 || rem == null || rem > W.hi0 + 60)) verdict = 'must_stop';
    else if (left <= 0 && rem != null && rem <= W.hi0 + 60) verdict = 'done';            // ya no hay que parar más
    else if (closed) verdict = 'pit_closed';
    else if (W.lo > 45) verdict = 'too_early';
    else if (f.best.t > 60 && f.gainWait > min) verdict = 'wait';
    else if (f.gainStop > min) verdict = 'stop';
    out.verdict = verdict;
    if (f) {
      out.bestIn = f.best.t; out.gainSec = verdict === 'stop' ? f.gainStop : f.gainWait;
      out.why = this._why(a, me, f, nx);
    }
    return out;
  }
  // El motivo, en datos (el texto lo pone la pantalla)
  _why(a, me, f, nx) {
    const best = f.best, C = a.box.length;
    if (best.t <= 60) return nx.eff < me.eff - 0.08 ? { k: 'better_now' } : null;
    // un avión que va avanzando en su columna: ¿cuántas paradas faltan para que llegue arriba?
    if (best.eff < f.first.eff - 0.04) {
      let hit = null;
      if (!a.pool) for (let j = 0; j < C; j++) for (let r = 1; r < a.box[j].length; r++) { const s = a.box[j][r]; if (s.pAvion >= 0.5 && (!hit || r < hit.stops)) hit = { k: 'avion_queue', stops: r, col: j, from: s.from, one: C === 1 }; }
      if (hit) return hit;
      if (!a.pool && C === 1 && a.box[0][0] && a.box[0][0].pPote >= 0.5) return { k: 'pote_front', from: a.box[0][0].from };
      const soon = a.teams.filter(t => !t.inPit && t.id !== me.id && t.pAvion >= 0.6).sort((p, q) => q.stintSec - p.stintSec)[0];
      if (soon) return { k: 'avion_track', team: soon.id };
      return { k: 'box_better' };
    }
    if (me.eff < best.eff - 0.05) return { k: 'keep_kart' };
    return { k: 'box_same' };
  }

  // ----- pilotos -----
  // Cada piloto sin contar el kart: cuánto vale, su regularidad, sus stints y su tiempo al volante
  drivers(now) {
    const fit = this.fit(), out = {};
    for (const s of this.stints) {
      if (this.hadPhase && !s.phase && !this.events.some(e => e.type === 'stint' && e.stint === s.i)) continue;   // la clasificación no cuenta
      let prev = null;
      for (const l of s.laps) {
        const k = 'D:' + s.team + ':' + (l.driver || ''), tm = this.teams[s.team];
        const d = out[k] = out[k] || { key: k, team: s.team, teamName: tm && tm.name, name: l.driver || '', laps: 0, sec: 0, stints: 0, best: null, times: [], cur: false };
        d.laps++; d.sec += l.t; d.times.push(l.t); if (d.best == null || l.t < d.best) d.best = l.t;
        if (prev !== k) { d.stints++; prev = k; }
      }
      const lastL = s.laps[s.laps.length - 1], tm = this.teams[s.team];
      if (lastL && tm.stint === s.i && !tm.inPit) { const d = out['D:' + s.team + ':' + (lastL.driver || '')]; d.cur = true; if (now) d.sec += Math.min(180, Math.max(0, (now - lastL.ts) / 1000)); }
    }
    for (const d of Object.values(out)) {
      const f = this._drv(fit, d.team, d.name); d.med = quantile(d.times, 0.5); delete d.times;
      if (f) { d.eff = f.eff / fit.scale; d.sd = f.sd / fit.scale; d.reg = f.reg; d.n = f.n; }
    }
    return Object.values(out).sort((a, b) => (a.eff == null) - (b.eff == null) || a.eff - b.eff);
  }
  // Nivel medio de los pilotos de un equipo (sin karts): para saber cómo acabará la carrera
  teamLevel(id) {
    const fit = this.fit(); let a = 0, n = 0;
    for (const d of Object.values(fit.driver)) if (d.team === String(id) && d.n) { a += d.eff * d.n; n += d.n; }
    return n ? a / n / fit.scale : 0;
  }

  // ¿Acierta el modelo? En cada parada se apunta lo que esperaba que le tocara al equipo; cuando el stint
  // siguiente lleva suficientes vueltas, se compara con lo que ha valido de verdad ese kart.
  // Solo cuenta lo que no se sabía: el ritmo del stint nuevo no entra en la predicción, que se hizo antes.
  score(minLaps) {
    minLaps = minLaps || 8;
    const fit = this.fit(), out = [];
    for (const p of this.predictions) {
      const s = this.stints.find(x => x.team === p.team && x.start >= p.ts);
      const f = s && fit.stint[s.i];
      if (!f || f.n < minLaps) continue;
      const obs = f.eff / fit.scale, thr = this.o.thr;
      const realCat = obs < -thr ? 'avion' : obs > thr ? 'pote' : 'neutro';
      const predCat = p.pAvion > 0.5 ? 'avion' : p.pPote > 0.5 ? 'pote' : p.exp < -thr / 2 ? 'avion' : p.exp > thr / 2 ? 'pote' : 'neutro';
      out.push({ team: p.team, ts: p.ts, exp: p.exp, obs, err: obs - p.exp, predCat, realCat, hit: predCat === realCat });
    }
    const n = out.length;
    const mae = n ? out.reduce((a, x) => a + Math.abs(x.err), 0) / n : null;
    // comparado con no saber nada (esperar siempre un kart normal, 0)
    const mae0 = n ? out.reduce((a, x) => a + Math.abs(x.obs), 0) / n : null;
    return { n, hits: out.filter(x => x.hit).length, mae, mae0, list: out };
  }

  // ----- pit equalizer -----
  // Coste de una parada: lo que se pierde en la vuelta de entrada + la de salida frente a una vuelta normal.
  stopCost() {
    const costs = [], lastOf = {};
    for (const s of this.stints) {
      const prev = lastOf[s.team]; lastOf[s.team] = s;
      if (!s.outLapDrop || s.missed) continue;      // de una parada recuperada no se sabe lo que duró
      const tm = this.teams[s.team];
      if (!prev || !prev.laps.length || !s.laps.length) continue;
      const ref = quantile(prev.laps.map(l => l.t), 0.3);
      // vuelta de la parada: la que cruza meta justo después de salir del box
      const idx = tm.crossings.findIndex(ts => ts > s.start);
      const before = tm.crossings.filter(ts => ts <= prev.end).pop();
      if (idx < 0 || before == null) continue;
      const span = (tm.crossings[idx] - before) / 1000;
      if (span > ref) costs.push(span - ref);
    }
    return costs.length ? quantile(costs, 0.5) : this.o.pitMin + 20;
  }
  // Distancia real a igualdad de paradas entre dos equipos (s). >0: a va por delante de b.
  // gapA / gapB: distancia de cada uno al líder en segundos (del live timing). Sin ellas, por los pasos por meta.
  equalizedGap(a, b, gapA, gapB) {
    const A = this.teams[String(a)], B = this.teams[String(b)];
    if (!A || !B) return null;
    let gap;
    if (gapA != null && gapB != null) gap = gapB - gapA;
    else {
      if (!A.crossings.length || !B.crossings.length) return null;
      const la = A.crossings.length, lb = B.crossings.length;
      gap = la >= lb ? (B.crossings[lb - 1] - A.crossings[lb - 1]) / 1000 : -((A.crossings[la - 1] - B.crossings[la - 1]) / 1000);
    }
    const cost = this.stopCost();
    const sA = this.stopsOf(A), sB = this.stopsOf(B);
    const leftA = Math.max(0, this.o.stops - sA) + this.unpaid(A), leftB = Math.max(0, this.o.stops - sB) + this.unpaid(B);
    return { raw: gap, equalized: gap - (leftA - leftB) * cost, stopsLeftDiff: leftB - leftA, stopsA: sA, stopsB: sB, stopCost: cost, lapRef: this.lapRef || 60 };
  }
}

module.exports = { EnduranceEngine, ENDURANCE_DEFAULTS: DEF };

};
mods["enduranceLive"] = function (module, exports, require) {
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

};
mods["endsim"] = function (module, exports, require) {
'use strict';
// Simulador de una resistencia para las pruebas del modo resistencia: karts con un efecto real oculto,
// equipos de 3 pilotos, stints de duración variable y el box tal como funciona (se sortea columna, sales
// con el primero de esa columna y dejas el tuyo al final). Devuelve los sucesos y la verdad para comparar.
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function simulateEndurance(o) {
  o = Object.assign({ seed: 1, teams: 15, karts: 20, cols: 3, hours: 4, lap: 45, kartSd: 0.25, driverSd: 0.35, noise: 0.25, stops: 5, stintMin: 15, stintMax: 45, pit: 90,
    teamSd: 0, assign: 'draw', noRepeat: false, rain: null, wetKartSd: 0.2, wetDrvSd: 0.3 }, o || {});   // rain: [hora inicio, hora fin]
  const r = rng(o.seed);
  const g = () => { const u = r() || 1e-9, v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const q = Array.from({ length: o.karts }, () => o.kartSd * g());
  const qw = q.map(x => x + (o.rain ? o.wetKartSd * g() : 0));            // en mojado cada kart cambia
  const C = o.assign === 'pool' ? 1 : o.cols;
  const queues = Array.from({ length: C }, () => []);
  for (let k = o.teams, j = 0; k < o.karts; k++, j++) queues[j % C].push(k);
  let turn = 0; const driven = Array.from({ length: o.teams }, (_, i) => new Set([i]));
  const t0 = 1e12, end = t0 + o.hours * 3600e3;
  const tl = Array.from({ length: o.teams }, () => o.teamSd ? o.teamSd * g() : 0);
  const teams = Array.from({ length: o.teams }, (_, i) => ({
    id: String(i + 1), kart: i, d: 0, drv: [0, 1, 2].map(n => ({ name: `PILOTO ${i + 1}-${n + 1}`, lvl: tl[i] + o.driverSd * g(), wet: o.rain ? o.wetDrvSd * g() : 0 })),
    next: t0 + (o.lap + 2) * 1000, stintStart: t0, stintLen: 0, state: 'track', stops: 0, draws: [],
  }));
  const span = (o.hours * 60 - 10) / (o.stops + 1);   // minutos por stint de media para cumplir las paradas
  for (const tm of teams) tm.stintLen = Math.min(o.stintMax, Math.max(o.stintMin, span * (0.7 + 0.6 * r()))) * 60e3;
  const ev = [], truth = { stintKart: [] };
  ev.push({ type: 'start', ts: t0, teams: teams.map(t => ({ id: t.id, name: 'EQUIPO ' + t.id })) });
  for (;;) {
    let tm = null; for (const x of teams) if (!tm || x.next < tm.next) tm = x;
    if (tm.next > end) break;
    const ts = tm.next;
    if (tm.state === 'track') {
      const evo = 0.15 * Math.sin((ts - t0) / 3600e3 * 1.3);
      const h = (ts - t0) / 3600e3, wet = !!(o.rain && h >= o.rain[0] && h < o.rain[1]);
      const D = tm.drv[tm.d];
      const t = (wet ? o.lap * 1.12 + 0.6 * Math.sin((h - o.rain[0]) * 4) + D.wet + qw[tm.kart] : o.lap + evo + q[tm.kart]) + D.lvl + o.noise * (wet ? 1.8 : 1) * Math.abs(g()) + (r() < 0.05 ? 1 + 2 * r() : 0);
      ev.push({ type: 'lap', ts, team: tm.id, t, driver: tm.drv[tm.d].name, kart: tm.kart });
      const left = o.stops - tm.stops;
      if (ts - tm.stintStart > tm.stintLen && left > 0 && ts + 60e3 * o.stintMin < end) {
        tm.state = 'enter'; tm.next = ts + o.lap * 400;   // entra en box al final del pit lane
      } else tm.next = ts + t * 1000;
    } else if (tm.state === 'enter') {
      // sorteo de columna: sale con el primero de esa columna y deja el suyo al final
      ev.push({ type: 'pitIn', ts, team: tm.id });
      let j = o.assign === 'turn' ? turn : Math.floor(r() * C), row = 0;
      if (o.assign === 'turn') turn = (turn + 1) % C;
      const mine = driven[+tm.id - 1], ok = k => !o.noRepeat || !mine.has(k);
      if (o.assign === 'pool') { const c = queues[0].map((k, i) => i).filter(i => ok(queues[0][i])); row = c.length ? c[Math.floor(r() * c.length)] : 0; }
      else if (C === 1) { const i = queues[0].findIndex(ok); row = i < 0 ? 0 : i; }
      else if (o.assign !== 'turn' && !ok(queues[j][0])) { const c = queues.map((x, i) => i).filter(i => queues[i].length && ok(queues[i][0])); if (c.length) j = c[Math.floor(r() * c.length)]; }
      const out = queues[j].splice(row, 1)[0]; queues[j].push(tm.kart); tm.kart = out; mine.add(out); tm.draws.push(j);
      ev[ev.length - 1].col = j; ev[ev.length - 1].out = out;
      tm.state = 'pit'; tm.next = ts + (o.pit + 5 * r()) * 1000; tm.stops++;
    } else {
      ev.push({ type: 'pitOut', ts, team: tm.id });
      tm.d = (tm.d + 1) % 3; tm.state = 'track'; tm.stintStart = ts;
      tm.stintLen = Math.min(o.stintMax, Math.max(o.stintMin, span * (0.7 + 0.6 * r()))) * 60e3;
      tm.next = ts + (o.lap + 15) * 1000;
    }
  }
  ev.sort((a, b) => a.ts - b.ts);
  return { ev, q, qw, teams, queues, t0, end, o };
}

// Pasa los sucesos de la simulación al motor
function feedEngine(E, sim, upto) {
  for (const e of sim.ev) {
    if (upto && e.ts > upto) break;
    if (e.type === 'start') E.start(e.ts, e.teams);
    else if (e.type === 'lap') E.lap(e.team, e.t, e.ts, e.driver);
    else if (e.type === 'pitIn') E.pitIn(e.team, e.ts);
    else if (e.type === 'pitOut') E.pitOut(e.team, e.ts);
  }
}

module.exports = { simulateEndurance, feedEngine };

};
mods["endmsgs"] = function (module, exports, require) {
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

};
mods["regulation"] = function (module, exports, require) {
'use strict';
// Lee el texto de un reglamento de resistencia y propone la configuración: horas, paradas, parada mínima,
// stints, box cerrado, karts y columnas. Solo reglas de texto (castellano, catalán, inglés y francés): nada se
// aplica sin que lo revises, y de cada dato se enseña la frase de donde sale.
const WORDS = { un: 1, una: 1, uno: 1, dos: 2, dues: 2, tres: 3, cuatro: 4, quatre: 4, cinco: 5, cinc: 5, seis: 6, sis: 6, siete: 7, set: 7, ocho: 8, vuit: 8, nueve: 9, nou: 9, diez: 10, deu: 10, once: 11, onze: 11, doce: 12, dotze: 12, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, deux: 2, trois: 3, cinq: 5, sept: 7, huit: 8, neuf: 9, dix: 10 };
const NUM = '(\\d+(?:[.,]\\d+)?|' + Object.keys(WORDS).join('|') + ')';
const num = x => { const w = WORDS[String(x).toLowerCase()]; return w != null ? w : parseFloat(String(x).replace(',', '.')); };
const plain = s => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// "2:30", "2 min 30 s", "2'30''", "2 minutos y medio", "150 segundos", "3 min" → segundos
const TIME = '(?:(\\d{1,2}):(\\d{2})(?!\\d)(?:\\s*(?:min|m)\\b)?|' + NUM + '\\s*(?:minutos?|minuts?|minutes?|min\\b|m\\b|\'|´|’)(?:\\s*(?:y|i|and|et)?\\s*(medio|mig|half|demie?|\\d{1,2})\\s*(?:segundos?|segons?|seconds?|secondes?|seg\\b|s\\b|\'\'|"|”)?)?|' + NUM + '\\s*(?:segundos?|segons?|seconds?|secondes?|seg\\b|s\\b|\'\'|"|”))';
function secs(m, i) {
  if (m[i] != null) return +m[i] * 60 + +m[i + 1];
  if (m[i + 2] != null) return num(m[i + 2]) * 60 + (m[i + 3] == null ? 0 : /^\d/.test(m[i + 3]) ? +m[i + 3] : 30);
  if (m[i + 4] != null) return num(m[i + 4]);
  return null;
}
const first = (t, res) => { for (const r of res) { const m = t.match(r); if (m) return m; } return null; };

function parseRegulation(text) {
  const out = {}, put = (k, v, q) => { if (out[k] == null && v != null && !isNaN(v)) out[k] = { value: v, quote: q.trim().replace(/\s+/g, ' ').slice(0, 160) }; };
  const raw = String(text || '').replace(/\r/g, '');
  // frases: por línea y por punto seguido de espacio y mayúscula (para no cortar «1.30» ni «art. 5»)
  const parts = raw.split(/\n+|(?<=[.;])\s+(?=[A-ZÁÉÍÓÚÀÈÒ¿•·-])/).map(s => s.trim()).filter(Boolean);
  const T = new RegExp(TIME), G = '[^.\\n]{0,70}?';
  const LONG = /parada larga|parada llarga|cambio de sentido|canvi de sentit|long stop|arret long/;
  for (const q of parts) {
    const t = plain(q); let m;
    // duración
    if ((m = t.match(new RegExp(NUM + '\\s*(?:h\\b|hs\\b|horas?|hores?|hora|hours?|heures?)(?!\\s*(?:y|i)?\\s*antes)'))) && /resist|carrera|cursa|race|course|duraci|durada|duration|endur/.test(t) && !/antes|abans|before|inscrip|briefing|llegada|apertura/.test(t)) { const h = num(m[1]); if (h >= 1 && h <= 36) put('hours', h, q); }
    // box cerrado
    if (/cerrad|tancat|closed|ferme|no se podra|no es podra|no se puede|no podran|no esta permitid|prohibid|not allowed|interdit/.test(t) && /box|pit|parad|entrar|relev|canvi|cambio|stop/.test(t)) {
      if ((m = t.match(new RegExp('primer(?:os|s|es)?\\s+' + NUM + '\\s*(?:min|\'|´)'))) || (m = t.match(new RegExp('(?:first|premieres?)\\s+' + NUM + '\\s*(?:min|\')')))) put('closedStart', num(m[1]), q);
      if ((m = t.match(new RegExp('(?:ultimos?|ultims?|last|dernieres?)\\s+' + NUM + '\\s*(?:min|\'|´)')))) put('closedEnd', num(m[1]), q);
    }
    // parada larga
    if (LONG.test(t)) { if ((m = t.match(T))) { const s = secs(m, 1); if (s >= 120 && s <= 1800) put('longSec', s, q); } put('longStops', (m = t.match(new RegExp(NUM + '\\s*(?:paradas? largas?|parades? llargues?|long stops?)'))) ? num(m[1]) : 1, q); }
    // stint
    const st = '(?:stints?|relevos?|relleus?|tandas?|turnos? de conduccion|torns?|relais|conduccion|conduir|driving|al volante|en pista)';
    const mx = '(?:maxim[oa]?s?|max\\b|como mucho|superar|exceder|sobrepasar|rebasar|mas de|mes de|exceed|maximum)', mn = '(?:minim[oa]?s?|min\\b|al menos|como minimo|almenys|menos de|menys de|inferior a|less than|minimum)';
    if (new RegExp(st).test(t) && !/total|por piloto|per pilot|each driver|cada piloto|acumulad/.test(t)) {
      m = first(t, [new RegExp(mx + G + TIME), new RegExp(TIME + '[^.\\n,;]{0,25}?' + mx)]); if (m) { const s = secs(m, 1); if (s >= 600 && s <= 5400) put('stintMax', s / 60, q); }
      m = first(t, [new RegExp(mn + G + TIME), new RegExp(TIME + '[^.\\n,;]{0,25}?' + mn)]); if (m) { const s = secs(m, 1); if (s >= 180 && s <= 3600) put('stintMin', s / 60, q); }
      if ((m = t.match(new RegExp('entre\\s+(?:los\\s+|els\\s+)?' + NUM + '\\s*(?:min\\w*|\')?\\s*(?:y|i|and|et|a)\\s+(?:los\\s+|els\\s+)?' + NUM + '\\s*(?:min|\')')))) { put('stintMin', num(m[1]), q); put('stintMax', num(m[2]), q); }
    }
    // parada mínima
    if (/parad|box|pit|stop|arret|aturad/.test(t) && !LONG.test(t) && !new RegExp('stints?|relevos? (?:max|min)|conduccion').test(t)) {
      m = first(t, [new RegExp('(?:tiempo|temps|time|duracion|durada|parada|stop|minim\\w*)' + G + mn + G + TIME), new RegExp(mn + G + '(?:parad|box|pit|stop|arret)' + G + TIME), new RegExp(mn + G + TIME), new RegExp(TIME + '[^.\\n,;]{0,25}?' + mn), new RegExp('(?:tiempo|temps|time|duracion) (?:de|d\'|of|en|in)[^.\\n]{0,20}(?:parada|box|pit|stop|arret)' + G + TIME)]);
      if (m) { const s = secs(m, 1); if (s >= 20 && s <= 600) put('pitMin', s, q); }
    }
    // paradas obligatorias
    const stopsW = '(?:paradas?|parades?|aturades?|cambios? de (?:kart|piloto)|canvis? de (?:kart|pilot)|pit ?stops?|relevos?|relleus?|stops?|arrets?)';
    m = first(t, [new RegExp(NUM + '\\s*(?:\\([^)]*\\)\\s*)?' + stopsW), new RegExp(stopsW + '[^.\\n\\d]{0,40}?(?::|de|es de|seran|sera de|=)\\s*' + NUM + '(?!\\s*(?:min|seg|s\\b|\'|:|h))')]);
    if (m && /obligat|minim|mandator|debera|hauran|realizar|efectuar|fer |tendra|must|numero|nombre/.test(t)) { const n = num(m[1]); if (n >= 1 && n <= 60) put('stops', n, q); }
    // karts, equipos y box
    if ((m = t.match(new RegExp(NUM + '\\s*karts?\\b'))) && !/^\s*(?:de reserva|de recanvi|spare)|por equipo|per equip/.test(t.slice(m.index + m[0].length))) { const n = num(m[1]); if (n >= 6 && n <= 80) put('nKarts', n, q); }
    if ((m = t.match(new RegExp(NUM + '\\s*(?:karts?\\s*)?(?:de reserva|de recanvi|spare)')))) put('spare', num(m[1]), q);
    if ((m = t.match(new RegExp('(?:maximo de|maxim de|maximum of|hasta|up to)?\\s*' + NUM + '\\s*(?:equipos|equips|teams|equipes)\\b')))) { const n = num(m[1]); if (n >= 3 && n <= 60) put('teams', n, q); }
    if (/fila unica|una sola fila|single (?:queue|lane|file)|file unique/.test(t)) put('cols', 1, q);
    else if ((m = t.match(new RegExp(NUM + '\\s*(?:columnas?|columnes|filas?|files|carriles?|colas?|lanes?|rows?|bolas?|boles)\\b')))) { const n = num(m[1]); if (n >= 1 && n <= 8) put('cols', n, q); }
    if (/no (?:se )?(?:podra|puede|podran|pueden|es pot|podra)[^.\n]{0,30}repetir[^.\n]{0,25}kart|kart[^.\n]{0,30}no[^.\n]{0,15}repetir|mismo kart dos veces|not[^.\n]{0,20}same kart twice/.test(t)) put('noRepeat', 1, q);
    if (/bombo|cualquier kart del box/.test(t) && /kart/.test(t) && !/columna|fila/.test(t)) put('assign', 2, q);
    else if (/por turno|por orden|rotaci|rotativ|per torns|en orden/.test(t) && /columna|fila|carril|kart/.test(t)) put('assign', 1, q);
  }
  return out;
}
// De lo encontrado a los ajustes de la app
function toConfig(r) {
  const c = {}, v = k => r[k] && r[k].value;
  if (v('nKarts')) c.nKarts = v('nKarts'); else if (v('teams') && v('spare')) c.nKarts = v('teams') + v('spare');
  if (v('cols')) c.cols = v('cols');
  if (v('pitMin')) c.pitMin = v('pitMin');
  if (v('stintMin')) c.stintMinMin = v('stintMin');
  if (v('stintMax')) c.stintMaxMin = v('stintMax');
  if (v('stops')) c.stops = v('stops');
  if (v('longStops')) c.longStops = v('longStops');
  if (v('longSec')) c.longSec = v('longSec');
  if (v('hours')) c.raceMin = v('hours') * 60;
  if (v('noRepeat')) c.noRepeat = true;
  if (v('assign')) c.assign = v('assign') === 2 ? 'pool' : 'turn';
  const w = [];
  if (v('closedStart')) w.push([0, v('closedStart')]);
  if (v('closedEnd') && c.raceMin) w.push([c.raceMin - v('closedEnd'), c.raceMin]);
  if (w.length) c.pitClosed = w;
  return c;
}
module.exports = { parseRegulation, toConfig };

};
mods["endView"] = function (module, exports, require) {
'use strict';
// Pantallas del modo resistencia. El ordenador, los móviles del box (QR) y el iPhone pintan con esto: una foto
// de los datos (snapshot) → HTML. Aquí no se calcula nada; todo sale de endurance.js y enduranceLive.js.
const { t, lang } = require('./i18n');
const { fmtLap } = require('./parse');
const { titleCase } = require('./names');

// ---------- formato ----------
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dec = x => lang() === 'en' ? x : x.replace('.', ',');
const n1 = (v, d) => v == null || isNaN(v) ? '—' : dec(Math.abs(v).toFixed(d == null ? 1 : d));
const sgn = (v, d) => v == null || isNaN(v) ? '—' : (Math.abs(v) < 0.5 * Math.pow(10, -(d == null ? 2 : d)) ? '±' : v < 0 ? '−' : '+') + dec(Math.abs(v).toFixed(d == null ? 2 : d));
const mmss = s => { if (s == null || isNaN(s)) return '—'; s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const hmm = s => { if (s == null || isNaN(s)) return '—'; s = Math.max(0, Math.round(s)); return Math.floor(s / 3600) + ':' + String(Math.floor(s % 3600 / 60)).padStart(2, '0'); };
const pct = x => Math.round((x || 0) * 100) + ' %';
const clock = ts => { const d = new Date(ts); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
const letter = j => String.fromCharCode(65 + j);
const colName = (j, names) => (names && names[j]) || letter(j);
const person = s => titleCase(String(s || '').trim());
const catName = c => t({ avion: 'cat_avion', pote: 'cat_pote', neutro: 'cat_neutro' }[c] || 'cat_neutro');
const gapStr = s => s == null ? '—' : Math.abs(s) >= 90 ? mmss(Math.abs(s)) : n1(s, 1) + ' s';

// ---------- foto de los datos ----------
// Solo lo que se pinta, sin objetos internos: es lo que viaja a los móviles.
const r3 = x => x == null || isNaN(x) ? null : Math.round(x * 1000) / 1000;
function snapshot(v, x) {
  x = x || {};
  const mine = new Set((x.myTeams || []).map(String)), riv = new Set((x.rivals || []).map(String));
  const base = { started: !!v.started, now: x.now || v.lastTs || 0, circuit: x.circuit || '', title: x.title || '', kind: v.cur && v.cur.kind, status: x.status || '', stale: Math.round(v.staleSec || 0), names: x.colNames || null, canPick: x.canPick !== false,
    alerts: (v.alerts || []).slice(0, 8).map(a => ({ id: a.id, kind: a.kind, type: a.type, ts: a.ts, text: alertText(a, x.colNames) })) };
  const live = (v.live || []).map((r, i) => ({ pos: r.rank || i + 1, id: String(r.kart == null ? '' : r.kart), name: String(r.driver || '').replace(/<[^>]*>/g, ''), last: r.last || '', best: r.best || '', gap: r.gap || '', laps: r.laps || '' }));
  const practice = (v.practice || []).map(k => ({ kart: k.kart, eff: r3(k.eff), label: k.label || '', n: k.nLaps }));
  if (!v.started) return Object.assign(base, { teams: live, practice, mine: [], rivals: [], drivers: [], log: [], box: [] });
  const by = {}; v.teams.forEach(z => { by[z.id] = z; });
  const q = z => ({ cat: z.cat, eff: r3(z.eff), pA: r3(z.pAvion), pP: r3(z.pPote) });
  const teams = (live.length ? live : v.teams.map((z, i) => ({ pos: i + 1, id: z.id, name: z.name, last: '', best: '', gap: '', laps: z.laps }))).map(r => {
    const z = by[r.id], e = v.eqAll && v.eqAll[r.id];
    return Object.assign({}, r, z ? Object.assign({ name: String(z.name).replace(/<[^>]*>/g, ''), driver: z.driver || z.prevDriver || '', stops: z.stops, inPit: z.inPit, stintSec: Math.round(z.stintSec), pitSec: Math.round(z.pitSec), printed: z.printed }, q(z)) : {}, e ? { eqPos: e.pos, eqGap: r3(e.gap), left: e.left, longLeft: e.longLeft } : {}, { tag: mine.has(r.id) ? 'mine' : riv.has(r.id) ? 'rival' : '' });
  });
  const mineA = (v.advices || []).map(ad => {
    const z = by[ad.id]; if (!z) return null;
    const f = ad.forecast, e = v.eqAll && v.eqAll[ad.id];
    return Object.assign({ id: ad.id, name: String(z.name).replace(/<[^>]*>/g, ''), driver: z.driver || '', printed: z.printed, stops: z.stops, inPit: z.inPit, pitSec: Math.round(z.pitSec), pitApprox: z.pitApprox, stintSec: Math.round(z.stintSec), stintLaps: z.stintLaps,
      verdict: ad.verdict, stintMin: ad.stintMin, stintMax: ad.stintMax, pitMin: ad.pitMin, longSec: ad.longSec, longLeft: ad.longLeft, left: ad.stopsLeft, minLeft: ad.minLeft, maxLeft: ad.maxLeft, bestLeft: ad.bestLeft, range: f && f.range, gainSec: r3(ad.gainSec), why: ad.why,
      next: { eff: r3(ad.expEff), pA: r3(ad.pAvion), pP: r3(ad.pPote), gain: r3(ad.gain) }, tight: ad.tight, slack: ad.slack, target: r3(z.target), recent: r3(z.recent), pos: e && e.pos, rejoin: ad.rejoin, proj: ad.proj,
      win: ad.window && { lo: Math.max(0, ad.window.lo - (x.now && v.computedAt ? (x.now - v.computedAt) / 1000 : 0)), hi: ad.window.hi, by: ad.window.by }, pts: f && f.pts.map(p => [p.t, r3(p.eff), r3(p.pAvion), p.ok ? 1 : 0]) }, q(z));
  }).filter(Boolean);
  return Object.assign(base, {
    elapsed: v.raceStart && base.now ? (base.now - v.raceStart) / 1000 : null, remaining: v.remaining, closed: !!v.pitClosed, wet: !!v.wet, wetMode: x.wetMode || 'auto', anyWet: !!v.anyWet, cols: v.box.length, pool: !!v.pool, assign: v.cfg && v.cfg.assign, nextTurn: v.nextTurn,
    box: v.box.map(c => c.map(z => Object.assign({ from: z.from, spare: z.spare, ts: z.fromTs, printed: z.printed, known: r3(z.known) }, q(z)))), boxKnown: r3(v.boxKnown), noted: v.noted, named: v.named !== false, log: (v.log || []).map(l => Object.assign({}, l, { name: String(l.name || '').replace(/<[^>]*>/g, '') })),
    onTrack: v.onTrack, inBox: v.inBox, teams, practice, mine: mineA, refTeam: v.refTeam, stopCost: r3(v.stopCost), eqOn: !!x.eqOn, score: v.score && { n: v.score.n, hits: v.score.hits, mae: r3(v.score.mae), mae0: r3(v.score.mae0) },
    rivals: (v.rivals || []).map(z => ({ id: z.id, name: String(z.name).replace(/<[^>]*>/g, ''), driver: z.driver, mine: z.mine, auto: z.auto, pos: z.pos, cat: z.cat, stops: z.stops, left: z.left, inPit: z.inPit, gap: r3(z.gap), closing: r3(z.closing), laps: z.laps == null ? null : Math.round(z.laps), inTime: z.inTime, end: r3(z.end), endSd: r3(z.endSd) })),
    drivers: (v.drivers || []).filter(d => mine.size || riv.size ? mine.has(d.team) || riv.has(d.team) : true).slice(0, 40).map(d => ({ team: d.team, teamName: String(d.teamName || '').replace(/<[^>]*>/g, ''), name: d.name, laps: d.laps, sec: Math.round(d.sec), stints: d.stints, best: r3(d.best), med: r3(d.med), eff: r3(d.eff), sd: r3(d.sd), reg: r3(d.reg), cur: d.cur, mine: mine.has(d.team) })),
    lapRef: r3(v.lapRef), config: v.cfg && { stops: v.cfg.stops, stintMin: v.cfg.stintMin, stintMax: v.cfg.stintMax, pitMin: v.cfg.pitMin, longStops: v.cfg.longStops },
  });
}

// ---------- textos ----------
function alertText(a, names) {
  const v = Object.assign({}, a.vars || {});
  if (v.e != null) v.e = sgn(v.e, 2);
  if (a.type === 'front') return (v.team || '') + (v.one ? t('end_al_front_one') : t('end_al_front', { c: colName(v.c.charCodeAt(0) - 65, names) })) + (v.from ? ' ' + t('end_left_by', { n: v.from }) : '');
  return (v.team || '') + t('end_al_' + a.type, v);
}
// El titular de cada equipo: qué hacer ahora. {txt, sub, tone}
function verdict(m) {
  const min = s => Math.max(1, Math.round(s / 60));
  switch (m.verdict) {
    case 'in_pit': {
      const need = m.longLeft > 0 && m.pitSec > m.pitMin + 20 ? m.longSec : m.pitMin, left = need - m.pitSec;
      return left > 0 ? { txt: t('end_h_pit', { l: mmss(left) }), sub: t('end_h_pit_sub', { t: mmss(m.pitSec), n: mmss(need) }), tone: 'hold', big: true } : { txt: t('end_h_go'), sub: t('end_h_pit_sub', { t: mmss(m.pitSec), n: mmss(need) }), tone: 'go' };
    }
    case 'must_stop': return { txt: t('end_h_must'), sub: t(m.win && m.win.by === 'stops' ? 'end_h_must_stops' : 'end_h_must_sub', { m: mmss(m.maxLeft) }), tone: 'alarm' };
    case 'pit_closed': return { txt: t('end_h_closed'), sub: '', tone: 'hold' };
    case 'too_early': return { txt: t('end_h_early', { m: mmss(Math.max(m.minLeft, m.win ? m.win.lo : 0)) }), sub: m.win && m.win.lo > m.minLeft + 45 ? t('end_h_early_rem') + (m.bestLeft > m.win.lo + 90 ? '. ' + t('end_h_early_best', { m: min(m.bestLeft) }) : '') : m.bestLeft > Math.max(m.minLeft, m.win ? m.win.lo : 0) + 90 ? t('end_h_early_best', { m: min(m.bestLeft) }) : t('end_h_early_then'), tone: 'hold' };
    case 'wait': return { txt: t('end_h_wait', { m: min(m.bestLeft) }), sub: m.gainSec > 0.5 ? t('end_h_gain', { s: n1(m.gainSec, 0) }) : '', tone: 'wait' };
    case 'stop': return { txt: t('end_h_stop'), sub: m.gainSec > 0.5 ? t('end_h_gain_stop', { s: n1(m.gainSec, 0) }) : '', tone: 'go' };
    case 'done': return { txt: t('end_h_done'), sub: t('end_h_done_sub'), tone: 'mid' };
    default: return { txt: t('end_h_neutral'), sub: t('end_h_neutral_sub', { m: mmss(m.win ? m.win.hi : m.maxLeft) }), tone: 'mid' };
  }
}
function why(m, S) {
  const w = m.why; if (!w || ['in_pit', 'pit_closed', 'done'].includes(m.verdict)) return '';
  const by = w.from ? ' ' + t('end_left_by', { n: esc(w.from) }) : '';
  if (w.k === 'avion_queue') return t(w.one ? 'end_w_queue_one' : 'end_w_queue', { n: w.stops, p: w.stops + 1, c: esc(colName(w.col, S.names)) }) + by;
  if (w.k === 'pote_front') return t('end_w_pote') + by;
  if (w.k === 'avion_track') return t('end_w_track', { n: esc(w.team) });
  if (w.k === 'box_same' && m.verdict !== 'neutral') return '';
  return t('end_w_' + w.k);
}

// ---------- piezas ----------
const tag = (c, x) => `<span class="q ${c}">${x == null ? catName(c) : x}</span>`;
const meter = m => {                      // stint: mínimo, máximo y dónde estás
  const max = m.stintMax || 1, p = Math.min(1, m.stintSec / max), lo = Math.min(1, m.stintMin / max), st = m.inPit ? '' : m.stintSec < m.stintMin ? 'early' : m.maxLeft <= 300 ? 'late' : 'ok';
  return `<div class="meter ${st}"><div class="mt-h"><span>${t('end_stint')}</span><b>${m.inPit ? t('end_in_pit') : mmss(m.stintSec)}</b></div><div class="mt-b"><i style="width:${(m.inPit ? 0 : p * 100).toFixed(1)}%"></i><u style="left:${(lo * 100).toFixed(1)}%"></u></div><div class="mt-l"><span>${t('end_min', { m: Math.round(m.stintMin / 60) + '′' })}</span><span>${t('end_max', { m: Math.round(max / 60) + '′' })}</span></div></div>`;
};
// Cabecera: qué hacer, qué kart te tocaría y a qué ritmo hay que ir
function hero(S) {
  if (!S.started) return '';
  if (!S.mine.length) return `<div class="hero none"><div>${t('end_pick_team')}</div></div>`;
  const many = S.mine.length > 1;
  return `<div class="heroes n${Math.min(3, S.mine.length)}">` + S.mine.map(m => {
    const v = verdict(m), w = why(m, S), nx = m.next, d = nx.gain, cl = d < -0.05 ? 'avion' : d > 0.05 ? 'pote' : 'neutro';
    const dr = m.recent != null && m.target != null ? m.recent - m.target : null;
    return `<section class="hero tone-${v.tone}" data-key="h${esc(m.id)}">
      <div class="h-what"><div class="h-team"><b>${esc(m.id)}</b><span>${esc(m.name)}</span>${m.driver ? `<em>${esc(person(m.driver))}</em>` : ''}</div>
        <div class="h-v">${esc(v.txt)}</div><div class="h-s">${[esc(v.sub), w].filter(Boolean).join('. ').replace(/\.\. /g, '. ')}</div>
        ${m.tight && m.left > 0 ? `<div class="h-warn">${t('end_tight', { s: mmss(Math.max(0, m.slack)) })}</div>` : ''}</div>
      <div class="h-cell"><div class="h-l">${t('end_h_next')}</div><div class="h-n ${m.inPit ? '' : cl}">${sgn(nx.eff, 2)}<small>s/v</small></div>
        <div class="odds" title="${esc(t('end_slot_tip', { a: pct(nx.pA), p: pct(nx.pP) }))}"><i class="avion" style="width:${(nx.pA * 100).toFixed(0)}%"></i><i class="neutro" style="width:${(Math.max(0, 1 - nx.pA - nx.pP) * 100).toFixed(0)}%"></i><i class="pote" style="width:${(nx.pP * 100).toFixed(0)}%"></i></div>
        <div class="h-x">${t('end_h_odds', { a: pct(nx.pA), p: pct(nx.pP) })}</div></div>
      <div class="h-cell"><div class="h-l">${t('end_my_kart')}</div><div class="h-n ${m.cat}">${sgn(m.eff, 2)}<small>s/v</small></div><div class="h-x">${tag(m.cat)}${m.printed ? ` ${t('end_printed', { n: esc(m.printed) })}` : ''}</div></div>
      <div class="h-cell"><div class="h-l">${t('end_h_pace')}</div><div class="h-n">${m.target != null ? fmtLap(m.target).slice(0, -1) : '—'}</div>
        <div class="h-x">${dr == null ? t('end_h_pace_wait') : Math.abs(dr) < 0.1 ? t('end_h_pace_ok') : t(dr > 0 ? 'end_h_pace_slow' : 'end_h_pace_fast', { s: n1(dr, 2) })}</div></div>
      <div class="h-stint">${meter(m)}<div class="h-row"><span>${t('end_stops')} <b>${m.stops}</b></span><span>${t('end_stops_left', { n: m.left })}</span>${m.longLeft > 0 ? `<span class="warn">${t('end_long_left', { n: m.longLeft, m: mmss(m.longSec) })}</span>` : ''}</div></div>
    </section>`;
  }).join('') + '</div>' + (many ? '' : '');
}
// Un hueco del box
function slot(z, r, S, j) {
  if (!z) return '<div class="slot none"></div>';
  const who = z.from ? t('end_left_by_s', { n: esc(z.from) }) + (z.ts ? ' · ' + clock(z.ts) : '') : t(z.spare ? 'end_slot_start' : 'end_slot_unk');
  return `<div class="slot ${z.cat} ${r === 0 && !S.pool ? 'front' : ''} ${z.known < 0.5 ? 'dim' : ''}" data-key="s${j}-${r}" title="${esc(t('end_slot_tip', { a: pct(z.pA), p: pct(z.pP) }))}">
    <div class="sl-v">${sgn(z.eff, 2)}</div><div class="sl-c">${catName(z.cat)}${z.printed ? ' · ' + t('end_printed', { n: esc(z.printed) }) : ''}</div><div class="sl-w">${who}</div></div>`;
}
function boxGrid(S) {
  if (!S.box.length) return '';
  let h = '';
  if (S.pool) h = `<div class="boxg pool">${S.box[0].slice().map((z, i) => [z, i]).sort((a, b) => a[0].eff - b[0].eff).map(([z, i]) => slot(z, i, S, 0)).join('')}</div>`;
  else {
    const rows = Math.max(1, ...S.box.map(c => c.length)), C = S.box.length;
    if (C === 1) h = `<div class="boxg line"><div class="arrow">${t('end_exit')}</div>${S.box[0].map((z, r) => slot(z, r, S, 0)).join('')}</div>`;
    else {
      h = `<div class="boxg cols" style="--c:${C}">` + S.box.map((c, j) => `<div class="bcol ${S.nextTurn === j ? 'turn' : ''}"><div class="bc-h">${esc(colName(j, S.names))}${S.nextTurn === j ? `<em>${t('end_next_turn')}</em>` : ''}</div>${Array.from({ length: rows }, (_, r) => slot(c[r], r, S, j)).join('')}</div>`).join('') + '</div>';
    }
  }
  const need = S.assign === 'draw' && S.cols > 1, k = S.boxKnown;
  h += `<div class="known ${k >= 0.8 ? 'good' : k >= 0.5 ? 'mid' : 'bad'}"><div class="kn-b"><i style="width:${(k * 100).toFixed(0)}%"></i></div><span>${t(k >= 0.8 ? 'end_known_good' : k >= 0.5 ? 'end_known_mid' : 'end_known_bad', { p: pct(k) })}${need && S.noted ? ' ' + t('end_noted', { n: S.noted.n, of: S.noted.of }) : ''}</span></div>${S.named === false ? `<p class="nonames">${t('end_nonames')}</p>` : ''}`;
  return h;
}
// Pista y box de un vistazo
function counts(S) {
  if (!S.onTrack) return '';
  const bar = (o, l) => { const a = Math.round(o.avion), p = Math.round(o.pote), n = Math.max(0, o.total - a - p); return `<div class="cnt"><span>${l}</span><div class="cn-b"><i class="avion" style="flex:${a || 0.001}">${a || ''}</i><i class="neutro" style="flex:${n || 0.001}">${n || ''}</i><i class="pote" style="flex:${p || 0.001}">${p || ''}</i></div></div>`; };
  return `<div class="cnts">${bar(S.onTrack, t('end_on_track'))}${bar(S.inBox, t('end_in_box'))}</div>`;
}
// Últimas entradas a box: aquí se apunta de qué columna sale cada uno
// n: cuántas se enseñan. ring: cuántas caben sin mover la lista; esas son las que tienen casilla fija, para que la
// última siempre se vea. Las más viejas van debajo.
function stopLog(S, edit, n, ring) {
  // Cada parada tiene su casilla y no se mueve de ella: la nueva ocupa la de la más vieja. Así, al ir a tocar una
  // columna, la fila no se escapa del dedo porque entre otro equipo.
  const need = S.assign === 'draw' && S.cols > 1, N = n || 8, R = Math.max(1, Math.min(N, ring || N)), L = []; S.log.slice(0, R).forEach(l => { L[l.n % R] = l; });
  const newest = S.log[0]; for (let i = 0; i < Math.min(R, S.log.length); i++) if (!L[i]) L[i] = null;
  L.push(...S.log.slice(R, N));
  if (!S.log.length) return `<div class="empty small">${t('end_log_none')}</div>`;
  return `<div class="log">` + L.map((l, i) => {
    if (!l) return `<div class="lg void"></div>`;
    const ago = S.now ? (S.now - l.ts) / 1000 : null, k = `${esc(l.team)}|${l.stopNo}`;
    const btns = need ? `<div class="cb">${Array.from({ length: S.cols }, (_, j) => `<button class="colb ${l.col === j ? 'on' : ''}" ${edit ? '' : 'disabled'} data-col="${j}" data-k="${k}" aria-pressed="${l.col === j}">${esc(colName(j, S.names))}</button>`).join('')}</div>` : S.cols > 1 && l.col != null ? `<div class="cb"><span class="q">${esc(colName(l.col, S.names))}</span></div>` : '';
    return `<div class="lg ${need && l.col == null ? 'todo' : ''} ${l === newest ? 'last' : ''}"><div class="lg-t"><b>${esc(l.team)}</b><span>${esc(l.name)}</span></div><div class="lg-s">${ago == null ? '' : (ago < 3600 ? t('end_ago', { t: mmss(ago) }) : clock(l.ts))}<span class="stn"> · ${t('end_log_stop', { n: l.stopNo })}</span>${l.missed ? ` · ${t('end_log_missed')}` : ''}${l.inPit ? ` · <em>${t('end_in_pit')}</em>` : ''}</div>${btns}<button class="kno ${l.printed ? 'on' : ''}" ${edit ? '' : 'disabled'} data-kart="${k}" title="${esc(t('end_printed_now'))}">${l.printed ? '#' + esc(l.printed) : '#'}</button></div>`;
  }).join('') + '</div>';
}
// Gráfico: qué kart te tocaría según cuándo pares, comparado con el tuyo
function forecast(m, S) {
  if (!m || !m.pts || m.pts.length < 2) return `<div class="empty small">${m && m.inPit ? t('end_fc_pit') : m && m.verdict === 'must_stop' ? t('end_fc_must') : m && m.verdict === 'done' ? t('end_h_done_sub') : t(S.started && !S.mine.length ? 'end_fc_pick' : 'end_fc_none')}</div>`;
  const W = 560, H = 196, x0 = 8, x1 = W - 8, y0 = 20, y1 = H - 30, P = m.pts, tm = Math.max(P[P.length - 1][0], 300), R = Math.max(0.3, ...P.map(p => Math.abs(p[1])), Math.abs(m.eff)) * 1.15;
  const X = s => x0 + s / tm * (x1 - x0), Y = e => (y0 + y1) / 2 + e / R * (y1 - y0) / 2, my = Y(m.eff);     // arriba = más rápido
  const line = P.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join(''), last = P[P.length - 1];
  const area = `${line}L${X(last[0]).toFixed(1)} ${my.toFixed(1)}L${X(0).toFixed(1)} ${my.toFixed(1)}Z`;
  const lo = m.win ? Math.min(m.win.lo, tm) : 0, step = tm > 2400 ? 600 : tm > 1200 ? 300 : tm > 600 ? 180 : 60, ticks = []; for (let s = 0; s <= tm + 1; s += step) ticks.push(s);
  const best = m.bestLeft != null && ['wait', 'too_early'].includes(m.verdict) ? Math.min(tm, m.bestLeft) : null, bp = best != null ? P.reduce((a, b) => Math.abs(b[0] - best) < Math.abs(a[0] - best) ? b : a) : null;
  // rótulos donde no pisen la curva ni el eje
  const at = s => Y(P.reduce((a, b) => Math.abs(b[0] - s) < Math.abs(a[0] - s) ? b : a)[1]), free = (ys, s, w) => ys.map(y => [Math.min(Math.abs(y - 4 - my), ...[-w, 0, w].map(d => Math.abs(y - 4 - at(s + d)))), y]).sort((a, b) => b[0] - a[0])[0][1];
  const yE = free([y0 + 13, y1 - 7], lo / 2, tm * 0.08), ym = [my - 7, my + 15].filter(y => y > y0 + 8 && y < y1 - 2), yM = ym.length > 1 ? (Math.abs(ym[0] - 4 - at(tm * 0.95)) >= Math.abs(ym[1] - 4 - at(tm * 0.95)) ? ym[0] : ym[1]) : ym[0] || my - 7;
  const u = 'c' + esc(m.id).replace(/\W/g, '');
  const tl = best != null ? t('end_fc_best', { m: Math.max(1, Math.round(best / 60)) }) : '';
  return `<svg class="fc" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t('end_fc_title'))}">
    <defs><clipPath id="${u}a"><rect x="${x0}" y="0" width="${x1 - x0}" height="${my.toFixed(1)}"/></clipPath><clipPath id="${u}b"><rect x="${x0}" y="${my.toFixed(1)}" width="${x1 - x0}" height="${H}"/></clipPath></defs>
    ${ticks.map(s => `<line class="gr" x1="${X(s)}" x2="${X(s)}" y1="${y0}" y2="${y1}"/><text class="ax" x="${X(s)}" y="${H - 10}" text-anchor="${s ? X(s) > x1 - 16 ? 'end' : 'middle' : 'start'}">${s ? Math.round(s / 60) + '′' : t('end_fc_now')}</text>`).join('')}
    <text class="ax hl" x="${x0 + 6}" y="${y0 + 13}">${t('end_fc_fast')}</text><text class="ax hl" x="${x0 + 6}" y="${y1 - 7}">${t('end_fc_slow')}</text>
    <path class="up" d="${area}" clip-path="url(#${u}a)"/><path class="dn" d="${area}" clip-path="url(#${u}b)"/>
    ${lo > 30 ? `<rect class="shut" x="${x0}" y="${y0}" width="${(X(lo) - x0).toFixed(1)}" height="${y1 - y0}"/><text class="ax" x="${(x0 + X(lo)) / 2}" y="${yE.toFixed(1)}" text-anchor="middle">${X(lo) - x0 > 190 ? t('end_fc_early') : ''}</text>` : ''}
    <line class="me" x1="${x0}" x2="${x1}" y1="${my.toFixed(1)}" y2="${my.toFixed(1)}"/><text class="mel" x="${x1}" y="${yM.toFixed(1)}" text-anchor="end">${t('end_fc_mine')}</text>
    <path class="ln" d="${line}"/>
    ${bp ? `<line class="bs" x1="${X(bp[0]).toFixed(1)}" x2="${X(bp[0]).toFixed(1)}" y1="${y0}" y2="${y1}"/><circle class="bd" cx="${X(bp[0]).toFixed(1)}" cy="${Y(bp[1]).toFixed(1)}" r="5"/><text class="bl" x="${Math.min(x1, Math.max(x0 + 40, X(bp[0]))).toFixed(1)}" y="${y0 - 7}" text-anchor="${X(bp[0]) > x1 - 60 ? 'end' : 'middle'}">${tl}</text>` : `<circle class="bd" cx="${X(P[0][0]).toFixed(1)}" cy="${Y(P[0][1]).toFixed(1)}" r="5"/>`}
  </svg>`;
}
// Si paras ahora: puesto y con quién sales
function rejoin(m) {
  const r = m && m.rejoin; if (!r) return '';
  const bits = [`<b>P${r.pos}</b>`];
  if (r.ahead) bits.push(t('end_rj_ahead', { n: esc(r.ahead.id), g: gapStr(r.ahead.gap) }));
  if (r.behind) bits.push(t('end_rj_behind', { n: esc(r.behind.id), g: gapStr(r.behind.gap) }));
  const tr = r.traffic && r.traffic.gap < 5 ? `<div class="rj-t ${r.traffic.slower > 0.15 ? 'warn' : ''}">${t(r.traffic.slower > 0.15 ? 'end_rj_slow' : 'end_rj_traffic', { n: esc(r.traffic.id), g: n1(r.traffic.gap, 1) })}</div>` : `<div class="rj-t good">${t('end_rj_clear')}</div>`;
  return `<div class="rj"><div class="rj-l">${t('end_rj_title')}</div><div>${bits.join('<i>·</i>')}</div>${tr}</div>`;
}
function rivals(S) {
  if (!S.rivals.length) return `<div class="empty small">${t('end_rv_none')}</div>`;
  const me = S.mine[0];
  const pj = me && me.proj ? `<div class="pj">${t('end_pj', { a: me.proj.now, b: Math.max(1, Math.round(me.proj.pos)) })}</div>` : '';
  return pj + `<div class="rvs">` + S.rivals.map(r => {
    const ahead = r.gap < 0, good = r.closing > 0.03, bad = r.closing < -0.03;
    let msg = '';
    if (r.inPit) msg = t('end_rv_inpit');
    else if (!good && !bad) msg = t('end_rv_same');
    else if (ahead && good) msg = r.laps != null && r.inTime !== false ? t(r.laps < 1.5 ? 'end_rv_catch1' : 'end_rv_catch', { n: r.laps }) : t('end_rv_nocatch');
    else if (ahead) msg = t('end_rv_away');
    else if (good) msg = t('end_rv_safe');
    else msg = r.laps != null && r.inTime !== false ? t(r.laps < 1.5 ? 'end_rv_caught1' : 'end_rv_caught', { n: r.laps }) : t('end_rv_nocaught');
    return `<div class="rv ${good ? 'good' : bad ? 'bad' : ''}" data-key="r${esc(r.id)}"><div class="rv-p">P${r.pos}</div><div class="rv-n"><b>${esc(r.id)}</b> ${esc(r.name)}<small>${msg}</small></div><div class="rv-g">${ahead ? '−' : '+'}${gapStr(r.gap)}<small>${sgn(-r.closing, 2)} s/v</small></div><div class="rv-e" title="${esc(t('end_rv_end_tip'))}">${r.end == null ? '' : (r.end < 0 ? '−' : '+') + gapStr(r.end) + `<small>±${gapStr(r.endSd)}</small>`}</div></div>`;
  }).join('') + `</div><div class="note">${t(S.rivals[0].auto ? 'end_rv_auto' : 'end_rv_note', { n: esc(S.refTeam) })}</div>`;
}
function standings(S, o) {
  o = o || {};
  let rows = S.teams.slice(); const st = S.started, eq = st && S.eqOn && rows.some(r => r.eqPos);
  if (o.only) rows = rows.filter(r => r.tag);
  if (eq) rows.sort((a, b) => (a.eqPos || 999) - (b.eqPos || 999));
  if (!rows.length) return `<div class="empty small">${t('end_no_live')}</div>`;
  const cls = { end_th_pos_s: 'w-p', end_th_last: 'w-t', end_th_gap: 'w-g', end_th_stops: 'w-n', end_th_kart: 'w-k', end_th_stint: 'w-s', end_th_laps: 'w-n' }, th = (k, f, c) => `<th class="${c || ''} ${cls[k] || ''}" title="${esc(t(f || k))}">${t(k)}</th>`;
  return `<table class="tb ${o.compact ? 'compact' : ''}"><thead><tr>${th('end_th_pos_s', 'end_th_pos')}${th(st ? 'end_th_team' : 'end_th_driver', null, 'l')}${o.compact ? '' : th('end_th_last') + th('end_th_best', null, 'bst w-t')}${th('end_th_gap')}${st ? th('end_th_stops') + th('end_th_kart') + th('end_th_stint') : th('end_th_laps')}${o.edit && st ? '<th class="w-a"></th>' : ''}</tr></thead><tbody>` + rows.map((r, i) => {
    const gap = eq ? (r.eqPos === 1 ? '—' : '+' + gapStr(r.eqGap)) : esc(r.gap);
    return `<tr class="${r.tag || ''} ${r.inPit ? 'inpit' : ''}"><td class="p">${esc(eq ? r.eqPos || '' : r.pos)}</td><td class="l"><b class="no">${esc(r.id)}</b><span class="nm">${esc(st ? r.name : person(r.name))}${st && r.driver ? `<small>${esc(person(r.driver))}</small>` : ''}</span></td>${o.compact ? '' : `<td>${esc(r.last)}</td><td class="bst">${esc(r.best)}</td>`}<td class="${eq ? 'eq' : ''}">${gap}</td>` +
      (st ? `<td>${r.stops == null ? '' : r.stops}${r.left != null ? `<small>/${r.stops + r.left}</small>` : ''}</td><td>${r.cat ? `<span class="q ${r.cat}">${sgn(r.eff, 2)}</span>` : ''}</td><td>${r.inPit ? `<span class="q pit">${t('end_in_pit')} ${mmss(r.pitSec)}</span>` : r.stintSec ? mmss(r.stintSec) : ''}</td>` : `<td>${esc(r.laps)}</td>`) +
      (o.edit && st ? `<td class="act"><button class="ib ${r.tag === 'mine' ? 'on mine' : ''}" data-mark="mine" data-t="${esc(r.id)}" title="${esc(t('end_mark_mine'))}">${t('end_mine_short')}</button><button class="ib ${r.tag === 'rival' ? 'on rival' : ''}" data-mark="rival" data-t="${esc(r.id)}" title="${esc(t('end_mark_rival'))}">${t('end_rival_short')}</button></td>` : '') + '</tr>';
  }).join('') + '</tbody></table>';
}
function drivers(S) {
  if (!S.drivers.length) return `<div class="empty small">${t('end_dr_none')}</div>`;
  const by = {}; S.drivers.forEach(d => { (by[d.team] = by[d.team] || []).push(d); });
  const keys = Object.keys(by).sort((a, b) => by[b][0].mine - by[a][0].mine || Math.min(...by[a].map(d => d.eff == null ? 9 : d.eff)) - Math.min(...by[b].map(d => d.eff == null ? 9 : d.eff)));
  const R = Math.max(0.4, ...S.drivers.map(d => Math.abs(d.eff || 0)));
  return keys.map(k => `<div class="dt" data-key="d${esc(k)}"><div class="dt-h"><b>${esc(k)}</b> ${esc(by[k][0].teamName)}</div>` + by[k].map(d => {
    const w = d.eff == null ? 0 : Math.min(50, Math.abs(d.eff) / R * 50);
    return `<div class="dr ${d.cur ? 'cur' : ''}" data-key="d${esc(k)}${esc(d.name)}"><span class="dr-n">${esc(d.name ? person(d.name) : t('end_dr_unknown'))}</span><span class="dr-b"><i class="${d.eff < -0.08 ? 'avion' : d.eff > 0.08 ? 'pote' : ''}" style="${d.eff < 0 ? 'right' : 'left'}:50%;width:${w.toFixed(1)}%"></i></span><span class="dr-e">${sgn(d.eff, 2)}</span><span class="dr-r" title="${esc(t('end_dr_reg_tip'))}">${d.reg == null ? '' : '±' + n1(d.reg, 2)}</span><span class="dr-t">${hmm(d.sec)}<small>${t(d.stints === 1 ? 'end_dr_stint1' : 'end_dr_stints', { n: d.stints })}</small></span></div>`;
  }).join('') + '</div>').join('') + `<div class="note">${t('end_dr_note')}</div>`;
}
function practice(S) {
  if (!S.practice.length) return `<div class="empty small">${t('end_no_practice')}</div>`;
  return `<div class="pk">${S.practice.map(k => `<span class="pkk ${k.label || ''}"><b>${esc(k.kart)}</b>${sgn(k.eff, 2)}</span>`).join('')}</div><div class="note">${t('end_practice_note')}</div>`;
}
function score(S) {
  const s = S.score; return s && s.n >= 5 ? `<div class="note">${t('end_score', { h: s.hits, n: s.n, e: n1(s.mae, 2), e0: n1(s.mae0, 2) })}</div>` : '';
}
function raceClock(S) {
  if (S.elapsed == null && S.remaining == null) return '';
  const tot = S.elapsed != null && S.remaining != null ? S.elapsed + S.remaining : null;
  return `<div class="rclock"><b>${hmm(S.remaining)}</b><span>${t('end_left')}</span>${tot ? `<div class="rc-b"><i style="width:${Math.min(100, S.elapsed / tot * 100).toFixed(1)}%"></i></div>` : ''}${S.closed ? `<em>${t('end_pit_closed')}</em>` : ''}${S.wet ? `<em class="wet">${t('end_wet')}</em>` : ''}</div>`;
}

// ---------- repintar sin parpadeos ----------
// Cambia solo lo que ha cambiado: los botones no se mueven bajo el dedo, el scroll se queda donde estaba y las
// barras se animan. (Los datos llegan cada segundo; volver a crear toda la página se notaba.)
function patch(el, html) {
  if (!el || el.__h === html) return; el.__h = html;
  const tpl = document.createElement('template'); tpl.innerHTML = html; kids(el, tpl.content);
}
function kids(a, b) {
  const key = n => n.nodeType === 1 && n.dataset ? n.dataset.key : null, map = new Map();
  for (let n = a.firstChild; n; n = n.nextSibling) { const k = key(n); if (k) map.set(k, n); }
  let cur = a.firstChild;
  for (const n of Array.from(b.childNodes)) {
    const k = key(n); let m = null;
    if (k) { const q = map.get(k); if (q && q.nodeName === n.nodeName) { m = q; map.delete(k); } }
    else if (cur && !key(cur) && cur.nodeType === n.nodeType && cur.nodeName === n.nodeName) m = cur;
    if (!m) { a.insertBefore(document.importNode(n, true), cur); continue; }
    if (m === cur) cur = cur.nextSibling; else a.insertBefore(m, cur);
    same(m, n);
  }
  while (cur) { const x = cur.nextSibling; a.removeChild(cur); cur = x; }
}
function same(a, b) {
  if (a.nodeType !== 1) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  for (const x of Array.from(a.attributes)) if (!b.hasAttribute(x.name)) a.removeAttribute(x.name);
  for (const x of Array.from(b.attributes)) if (a.getAttribute(x.name) !== x.value) a.setAttribute(x.name, x.value);
  kids(a, b);
}

// Cuántas filas de paradas caben desde donde empieza la lista hasta el borde de abajo. Se mide una vez por tamaño de
// ventana (key): si cambiara a cada momento, las casillas también.
function ringSize(mem, key, el, bottom) {
  if (mem.key === key && mem.n) return mem.n;
  const row = el.querySelector('.lg:not(.void)'); if (!row) return mem.n || 6;
  const h = row.getBoundingClientRect().height, top = el.getBoundingClientRect().top; if (!h || !(bottom > 0)) return mem.n || 6;
  mem.key = key; mem.n = Math.max(3, Math.min(10, Math.floor((bottom - top) / h))); return mem.n;
}
module.exports = { ringSize, snapshot, hero, boxGrid, counts, stopLog, forecast, rejoin, rivals, standings, drivers, practice, score, raceClock, alertText, verdict, why, patch, esc, mmss, hmm, sgn, n1, colName, letter, person, clock };

};
mods["endForm"] = function (module, exports, require) {
'use strict';
// Formularios de la resistencia (carrera, box, equipos, reglamento y carreras guardadas), iguales en el ordenador
// y en el iPhone.
const { t } = require('./i18n');
const V = require('./endView');
const { formatsOf, endFormat, fmtName, FORMATS } = require('./formats');
const { parseRegulation, toConfig } = require('./regulation');

const DEFAULTS = { cols: 3, rows: 1, assign: 'draw', noRepeat: false, pitMin: 90, stintMinMin: 15, stintMaxMin: 45, stops: 5, raceMin: 0, longStops: 0, longSec: 300, pitClosed: null, colNames: null, myTeams: [], rivals: [] };
// qué avisos hay y a qué grupo pertenecen (cada grupo tiene su interruptor)
const GROUPS = { stop: ['can_stop', 'stop_now'], max: ['max5'], front: ['front'], rival: ['rival_in'], leave: ['leave_soon', 'leave'], kart: ['kart_fast', 'kart_slow'], pit: ['pit_closing', 'pit_open'], data: ['stale', 'missed', 'wet', 'dry'] };
const groupOf = type => Object.keys(GROUPS).find(g => GROUPS[g].includes(type));

// ---------- formulario ----------
const winStr = w => !w || !w.length ? '' : (Array.isArray(w[0]) ? w : [w]).map(x => x.join('-')).join(', ');
const mm = s => s % 60 ? V.mmss(s) : s >= 60 ? V.mmss(s) : String(s);
function enduranceForm(end, esc) {
  const v = (k, d) => end[k] != null ? end[k] : d != null ? d : DEFAULTS[k], fm = endFormat(end), one = fm === 'resistencia_fila';
  return `<label>${t('format')}</label><select id="eF">${formatsOf('endurance').map(f => `<option value="${f.id}" ${f.id === fm ? 'selected' : ''}>${fmtName(f.id)}</option>`).join('')}</select>
    <label></label><div class="help">${t('fmd_' + fm)}</div>
    <div class="sec">${t('end_f_sec_race')}</div>
    <label>${t('end_f_stops')}</label><input id="eN" type="number" min="0" value="${esc(v('stops'))}">
    <label>${t('end_f_pit')}</label><input id="eP" value="${esc(mm(v('pitMin')))}">
    <label>${t('end_stint')}</label><div class="two"><span>${t('end_min', { m: '' })}</span><input id="eS1" type="number" value="${esc(v('stintMinMin'))}"><span>${t('end_max', { m: '' })}</span><input id="eS2" type="number" value="${esc(v('stintMaxMin'))}"><span>min</span></div>
    <label>${t('end_f_closed2')}</label><input id="eX" value="${esc(winStr(end.pitClosed))}" placeholder="${t('end_f_closed2_ph')}">
    <label>${t('end_f_long')}</label><div class="two"><input id="eL" type="number" min="0" value="${esc(v('longStops'))}"><span>${t('end_f_longsec')}</span><input id="eLs" value="${esc(mm(v('longSec')))}"></div>
    <label>${t('end_f_len')}</label><input id="eD" type="number" min="0" value="${esc(end.raceMin || '')}" placeholder="${t('end_f_len_ph')}">
    <div class="sec">${t('end_f_sec_box')}</div>
    <label>${t('end_f_karts')}</label><input id="eK" type="number" min="2" value="${esc(end.nKarts || '')}" placeholder="${t('end_f_karts_ph')}">
    <label>${t(one ? 'end_f_rows' : 'end_f_cols')}</label><div class="two"><input id="eC" type="${one ? 'hidden' : 'number'}" min="1" max="8" value="${esc(v('cols'))}">${one ? '' : `<span>${t('end_f_rows')}</span>`}<input id="eR" type="number" min="1" max="12" value="${esc(v('rows'))}"></div>
    <label>${t('end_f_names')}</label><input id="eNm" value="${esc((end.colNames || []).join(', '))}" placeholder="${t('end_f_names_ph')}">
    <label></label><label class="switch"><input type="checkbox" id="eRp" ${end.noRepeat ? 'checked' : ''}> ${t('end_f_norep')}</label>
    <div class="sec">${t('end_f_sec_teams')}</div>
    <label>${t('end_f_mine')}</label><input id="eM" value="${esc((end.myTeams || []).join(', '))}" placeholder="${t('end_f_mine_ph')}">
    <label>${t('end_f_rivals')}</label><input id="eV" value="${esc((end.rivals || []).join(', '))}" placeholder="${t('end_f_rivals_ph')}">
    <label></label><div class="help">${t('end_f_help')}</div>`;
}
const secs = (s, d) => { s = String(s).trim(); if (/:/.test(s)) return s.split(':').reduce((a, x) => a * 60 + (+x || 0), 0); const x = parseFloat(s.replace(',', '.')); return isNaN(x) ? d : x; };
function readEnduranceForm(b) {
  const val = id => String(b.querySelector(id).value), num = (id, d) => { const x = parseFloat(val(id).replace(',', '.')); return isNaN(x) ? d : x; };
  const list = id => val(id).split(/[\s,;]+/).map(s => s.trim()).filter(Boolean);
  const w = [...val('#eX').matchAll(/(\d+(?:\.\d+)?)\s*[-–a]\s*(\d+(?:\.\d+)?)/g)].map(m => [+m[1], +m[2]]).filter(([x, y]) => y > x), names = val('#eNm').split(/[,;]/).map(s => s.trim().slice(0, 14)).filter(Boolean);
  const lo = Math.max(0, num('#eS1', 15)), F = Object.assign({ assign: 'draw' }, (FORMATS.find(f => f.id === val('#eF')) || {}).end);
  const cols = F.cols || Math.min(8, Math.max(val('#eF') === 'resistencia' ? 2 : 1, Math.round(num('#eC', 3))));
  return {
    stops: Math.max(0, Math.round(num('#eN', 5))), pitMin: Math.max(10, secs(val('#eP'), 90)), stintMinMin: lo, stintMaxMin: Math.max(lo + 1, num('#eS2', 45)), pitClosed: w.length ? w : null, longStops: Math.max(0, Math.round(num('#eL', 0))), longSec: secs(val('#eLs'), 300), raceMin: Math.max(0, num('#eD', 0)),
    nKarts: Math.max(0, Math.round(num('#eK', 0))), assign: F.assign, cols, rows: Math.max(1, Math.round(num('#eR', 1))), colNames: names.length ? names : null, noRepeat: b.querySelector('#eRp').checked,
    myTeams: list('#eM'), rivals: list('#eV'),
  };
}
function engineOpts(end) {
  const e = Object.assign({}, DEFAULTS, end);
  return { nKarts: e.nKarts || 0, cols: e.cols || 3, rows: e.rows || 1, assign: e.assign || 'draw', noRepeat: !!e.noRepeat, pitMin: e.pitMin || 90, stintMin: (e.stintMinMin || 0) * 60, stintMax: (e.stintMaxMin || 45) * 60, stops: e.stops != null ? e.stops : 5, longStops: e.longStops || 0, longSec: e.longSec || 300, pitClosed: e.pitClosed || null, raceSec: (e.raceMin || 0) * 60 };
}

// ---------- reglamento y carreras guardadas ----------
const LABEL = { hours: ['end_f_len', v => v + ' h'], stops: ['end_f_stops', v => v], pitMin: ['end_f_pit', v => V.mmss(v)], stintMin: ['end_f_smin', v => v], stintMax: ['end_f_smax', v => v], closedStart: ['end_f_closed2', v => '0-' + v], closedEnd: ['end_f_closed2', v => '−' + v], longStops: ['end_f_long', v => v], longSec: ['end_f_longsec', v => V.mmss(v)], nKarts: ['end_f_karts', v => v], teams: ['end_teams_title', v => v], spare: ['end_slot_start', v => v], cols: ['end_f_cols', v => v], noRepeat: ['end_f_norep', () => '✓'], assign: ['end_f_assign', v => t(v === 2 ? 'end_f_as_pool' : 'end_f_as_turn')] };
function toolsHtml(presets, esc) {
  return `<details class="rg"><summary>${t('end_rg_title')}</summary><p class="help">${t('end_rg_help')}</p><textarea id="rgT" placeholder="${t('end_rg_ph')}"></textarea><div class="btns"><button class="btn" id="rgGo">${t('end_rg_read')}</button></div><div id="rgOut"></div></details>
  <details class="rg"><summary>${t('end_pr_title')}${presets.length ? ` (${presets.length})` : ''}</summary><div class="clist">${presets.map((p, i) => `<div class="citem" style="grid-template-columns:1fr auto"><div class="t">${esc(p.name)}</div><div class="btns" style="margin:0"><button class="btn" data-pr="${i}">${t('end_pr_use')}</button><button class="btn ghost" data-prx="${i}">${t('delete')}</button></div></div>`).join('')}</div><div class="form" style="grid-template-columns:1fr auto;margin-top:.6rem"><input id="prN" placeholder="${t('end_pr_name')}"><button class="btn" id="prS">${t('end_pr_save')}</button></div></details>`;
}
// b: la ventana. api: {presets(), savePresets(list), end(), reopen(end nuevo)}
function wireTools(b, api, esc) {
  b.querySelector('#eF').onchange = () => { const e = readEnduranceForm(b); if (b.querySelector('#eF').value !== 'resistencia_fila' && e.cols < 2) e.cols = 3; api.reopen(e); };
  b.querySelector('#rgGo').onclick = () => {
    const r = parseRegulation(b.querySelector('#rgT').value), ks = Object.keys(r), out = b.querySelector('#rgOut');
    if (!ks.length) { out.innerHTML = `<p class="help">${t('end_rg_none')}</p>`; return; }
    out.innerHTML = `<div class="rgl">${ks.map(k => `<label><input type="checkbox" data-rk="${k}" checked><span>${t(LABEL[k][0])}</span><b>${esc(LABEL[k][1](r[k].value))}</b><small>«${esc(r[k].quote)}»</small></label>`).join('')}</div><div class="btns"><button class="btn primary" id="rgUse">${t('end_rg_use')}</button></div>`;
    out.querySelector('#rgUse').onclick = () => { const s = {}; out.querySelectorAll('[data-rk]').forEach(x => { if (x.checked) s[x.dataset.rk] = r[x.dataset.rk]; }); api.reopen(Object.assign({}, readEnduranceForm(b), toConfig(s))); };
  };
  b.querySelector('#prS').onclick = () => {
    const f = readEnduranceForm(b), name = b.querySelector('#prN').value.trim(); if (!name) return b.querySelector('#prN').focus();
    delete f.myTeams; delete f.rivals;      // los dorsales cambian de una carrera a otra
    api.savePresets(api.presets().filter(p => p.name !== name).concat([{ name, end: f }])); api.reopen(readEnduranceForm(b));
  };
  b.querySelectorAll('[data-pr]').forEach(x => x.onclick = () => { const f = readEnduranceForm(b); api.reopen(Object.assign({}, f, api.presets()[+x.dataset.pr].end)); });
  b.querySelectorAll('[data-prx]').forEach(x => x.onclick = () => { api.savePresets(api.presets().filter((p, i) => i !== +x.dataset.prx)); api.reopen(readEnduranceForm(b)); });
}
function kartForm(k, team, esc) {
  return `<h3>${t('bx_kart_q', { n: esc(team) })}</h3><p class="help">${t('end_identify_help')}</p><div class="form" style="grid-template-columns:1fr"><input id="iK" inputmode="numeric" maxlength="4" value="${esc(k || '')}" placeholder="${t('end_printed_ph')}"></div><div class="btns"><button class="btn primary" id="iSave">${t('save')}</button><button class="btn ghost" id="iDel">${t('delete')}</button></div>`;
}
module.exports = { enduranceForm, readEnduranceForm, engineOpts, toolsHtml, wireTools, kartForm, GROUPS, groupOf, DEFAULTS };

};
const api = { require: req };
for (const n of ["parse","names","linalg","ranking","formats","i18n","themes","steady","model","standings","cloud","predictor","projection","calibrate","apexParser","apexurl","event","sim","endurance","enduranceLive","endsim","endmsgs","regulation","endView","endForm"]) Object.assign(api, {}, { [n]: req(n) });
Object.assign(api, req('event'), req('formats'), req('i18n'));
if (typeof window !== 'undefined') window.SRK = api;
if (typeof module !== 'undefined') module.exports = api;
})();