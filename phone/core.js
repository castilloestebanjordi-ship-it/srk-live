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
function norm(s) {
  return String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
    .replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
}
const ALIAS = { 'ERIC GARCIA': 'ERIC GARCIA SANCHEZ', 'NOE TORELLO': 'NOE TORELLO MOREL', 'IAN REVERTE': 'IAN REVERTE BARCELO', 'LLAN SZEKELY': 'ILAN SZEKELY' };
// clave de piloto: nombre + primer apellido, sin acentos
function driverKey(name) {
  let n = norm(name);
  n = ALIAS[n] || n;
  const t = n.split(' ');
  return t.length >= 2 ? t[0] + ' ' + t[1] : n;
}
// nombres genéricos de alquiler ("KART 12", "PILOTO 3") no identifican a nadie
function isGeneric(name) {
  return /^(KART|PILOT|PILOTO|DRIVER|EQUIPE|TEAM)\s*\d+$/i.test(String(name || '').trim()) || !String(name || '').trim();
}
function titleCase(s) {
  return String(s || '').toLowerCase().replace(/(^|[\s\-'])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
}
// Resolver de claves: reconoce "CASTILLO ESTEBAN, JORDI" o "Jordi Castillo" como el mismo piloto de la clasificación
function makeKeyResolver(ranking) {
  const idx = [];
  if (ranking) for (const p of ranking.data.pilots) idx.push({ key: p.key, toks: p.key.split(' ') });
  const cache = {};
  return function keyOf(name) {
    if (isGeneric(name)) return null;
    const n = norm(name); if (cache[n]) return cache[n];
    let k = driverKey(n);
    if (!ranking || !ranking.byKey[k]) {
      const toks = new Set(n.split(' '));
      const hits = idx.filter(e => e.toks.every(t => toks.has(t)));
      if (hits.length === 1) k = hits[0].key;
      else if (toks.size >= 2) { // orden apellido(s) + nombre
        const arr = n.split(' '); const alt = driverKey(arr[arr.length - 1] + ' ' + arr[0]);
        if (ranking && ranking.byKey[alt]) k = alt;
      }
    }
    cache[n] = k; return k;
  };
}
module.exports = { norm, driverKey, isGeneric, titleCase, makeKeyResolver };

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
    P.sort((a, b) => a.lvl - b.lvl);
    const best = P.length ? P[0].lvl : 0;
    P.forEach((p, i) => { p.puesto = i + 1; p.gap_pct = +(p.lvl - best).toFixed(3); });
    this._index();
  }
  toJSON() { return this.data; }
}

// Qué clasificación usar al arrancar: la local (con los eventos cerrados en este ordenador) o la oficial que
// llega con cada versión (data/ranking_base.json). La oficial manda en cuanto es más nueva que la que sirvió
// de base a la local: así todos los ordenadores acaban con los mismos números y no se separan.
// La local guarda en baseGenerated de qué oficial salió; las copias antiguas no lo tienen y se comparan por generated.
function pickRankingData(local, base) {
  if (!base) return local || null;
  if (!local) return base;
  const from = local.baseGenerated || local.generated || '';
  return String(base.generated || '') > String(from) ? base : local;
}

module.exports = { Ranking, pickRankingData };

};
mods["formats"] = function (module, exports, require) {
'use strict';
// Formatos de carrera. Solo "Open Sprint Osona" está implementado; el resto se muestra como (No disponible).
const OSONA_POINTS = [40, 36, 33, 31, 30, 29, 28, 27, 26, 25, 24, 23, 22, 21, 20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];

const FORMATS = [
  {
    id: 'osona_sprint', name: 'Open Sprint Osona (normativa 2026)', available: true,
    desc: 'Entrenos cronometrados (8 min) → Prefinal → Final 1 → Final 2. Con 2 grupos: tras la Prefinal, Gold = mitad de arriba de cada grupo, Silver = el resto (nuevo sorteo de karts). Entrenos y Prefinal con el mismo kart. Puntos 40-36-33-31-30… en Prefinal, Final 1 y Final 2; desempate por la Final 2.',
    stages: ['Q', 'PF', 'F1', 'F2'],
    points: OSONA_POINTS,
    raceLaps: { PF: 12, F1: 12, F2: 12 },
  },
  { id: 'skc', name: 'SKC (2 qualys puntuables, 2 carreras con parrilla invertida y final por puntos)', available: false },
  { id: 'sprint_clasico', name: 'Sprint convencional (qualy + carrera con parrilla de qualy + 1 o 2 finales)', available: false },
  { id: 'sprint_qualys_mixtas', name: 'Sprint con qualys que puntúan y qualys que no', available: false },
  {
    id: 'resistencia', name: 'Resistencia por equipos', available: true, endurance: true,
    desc: 'Entrenos libres (sale el número pintado del kart), clasificación y carrera (sale el dorsal del equipo). En cada parada se cambia de kart: se sortea columna y sales con el primero de esa columna. La app sigue qué kart lleva cada equipo y qué hay en el box, y te dice cuándo conviene parar.',
  },
];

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

const { t } = require('./i18n');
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

module.exports = { FORMATS, OSONA_POINTS, classifySession, sessionLabel, stageName, goldCount, pointsFor, interleaveGrid, STAGE_NAMES };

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
  demo_end: ['DEMO FIN', 'DEMO FI', 'DEMO ENDED'],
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
  look: ['Aspecto', 'Aspecte', 'Look'],
  look_dark: ['Oscuro (por defecto)', 'Fosc (per defecte)', 'Dark (default)'],
  look_sun: ['Modo sol (más contraste)', 'Mode sol (més contrast)', 'Sun mode (high contrast)'],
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
  close_event_help: ['Añade el ritmo de cada piloto de este evento a la clasificación de Cataluña (se recalcula entera, con más peso a lo reciente). Los karts NO se guardan: en cada evento empiezan de cero.', 'Afegeix el ritme de cada pilot d\'aquest esdeveniment a la classificació de Catalunya (es recalcula sencera, amb més pes al que és recent). Els karts NO es guarden: cada esdeveniment comencen de zero.', 'Adds every driver\'s pace from this event to the Catalonia ranking (recomputed in full, recent events count more). Karts are NOT stored: every event starts them from zero.'],
  event_name: ['Nombre del evento', 'Nom de l\'esdeveniment', 'Event name'],
  close_event: ['Cerrar evento y actualizar clasificación', 'Tancar l\'esdeveniment i actualitzar la classificació', 'Close the event and update the ranking'],
  export_csv: ['Exportar resultados (CSV)', 'Exportar resultats (CSV)', 'Export results (CSV)'],
  export_report: ['Informe del evento (HTML)', 'Informe de l\'esdeveniment (HTML)', 'Event report (HTML)'],
  ranking_title: ['Clasificación de ritmo · Cataluña', 'Classificació de ritme · Catalunya', 'Pace ranking · Catalonia'],
  ranking_help: ['{n} pilotos. Ritmo puro (corregido por kart y sesión) en % de vuelta respecto al más rápido. Eventos: {evs}.', '{n} pilots. Ritme pur (corregit per kart i sessió) en % de volta respecte al més ràpid. Esdeveniments: {evs}.', '{n} drivers. Pure pace (corrected for kart and session) as % of a lap behind the fastest. Events: {evs}.'],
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
    '<p>La app lee el live timing del circuito y, con cada vuelta, calcula dos cosas: <b>qué karts van bien o mal hoy</b> y <b>dónde vas a acabar tú</b>.</p><ul><li><b>Aviones y potes</b>: cada kart frente a la media del evento, en segundos por vuelta. La barra fina es el margen de error: se estrecha según hay más vueltas. Los karts nunca se arrastran de un evento a otro.</li><li><b>Tu próxima carrera</b>: posición esperada, rivales directos (diferencia en s/vuelta) y dónde puedes acabar.</li><li><b>A quién cazas</b>: con la carrera en marcha, a quién alcanzas y quién te alcanza, y en cuántas vueltas.</li><li><b>Sesiones</b>: si el live timing pone un nombre raro, haz clic en la sesión y corrige el tipo.</li></ul><p><b>Teclas:</b> F11 pantalla completa · F5 recargar · Esc cerrar ventanas.</p>',
    '<p>L\'app llegeix el live timing del circuit i, a cada volta, calcula dues coses: <b>quins karts van bé o malament avui</b> i <b>on acabaràs tu</b>.</p><ul><li><b>Avions i pots</b>: cada kart respecte a la mitjana de l\'esdeveniment, en segons per volta. La barra fina és el marge d\'error: s\'estreny a mesura que hi ha més voltes. Els karts mai s\'arrosseguen d\'un esdeveniment a un altre.</li><li><b>La teva pròxima cursa</b>: posició esperada, rivals directes (diferència en s/volta) i on pots acabar.</li><li><b>A qui caces</b>: amb la cursa en marxa, a qui atrapes i qui t\'atrapa, i en quantes voltes.</li><li><b>Sessions</b>: si el live timing hi posa un nom estrany, fes clic a la sessió i corregeix-ne el tipus.</li></ul><p><b>Tecles:</b> F11 pantalla completa · F5 recarregar · Esc tancar finestres.</p>',
    '<p>The app reads the circuit\'s live timing and, with every lap, works out two things: <b>which karts are good or bad today</b> and <b>where you will finish</b>.</p><ul><li><b>Fast and slow karts</b>: each kart against the event average, in seconds per lap. The thin bar is the margin of error: it narrows as laps pile up. Karts are never carried over between events.</li><li><b>Your next race</b>: expected position, direct rivals (gap in s/lap) and where you can finish.</li><li><b>Who you catch</b>: with the race running, who you reach and who reaches you, and in how many laps.</li><li><b>Sessions</b>: if the live timing uses an odd name, click the session and fix its type.</li></ul><p><b>Keys:</b> F11 full screen · F5 reload · Esc close dialogs.</p>'],
  // toasts
  recovered: ['Recuperadas {n} actualizaciones de hoy', 'Recuperades {n} actualitzacions d\'avui', 'Recovered {n} updates from today'],
  fallback_web: ['Conexión directa fallida: leyendo la web oficial del live timing en segundo plano', 'Connexió directa fallida: llegint la web oficial del live timing en segon pla', 'Direct connection failed: reading the official live timing site in the background'],
  exported: ['Exportado: {f}', 'Exportat: {f}', 'Exported: {f}'],
  no_event_data: ['No hay datos de este evento', 'No hi ha dades d\'aquest esdeveniment', 'No data for this event'],
  too_few: ['Muy pocos pilotos para actualizar la clasificación', 'Massa pocs pilots per actualitzar la classificació', 'Too few drivers to update the ranking'],
  rk_updated: ['Clasificación actualizada con {n} pilotos.{extra}', 'Classificació actualitzada amb {n} pilots.{extra}', 'Ranking updated with {n} drivers.{extra}'],
  now_top: [' Ahora eres el top {n}{before}', ' Ara ets el top {n}{before}', ' You are now top {n}{before}'],
  before_top: [' (antes {n})', ' (abans {n})', ' (was {n})'],
  one_circuit: ['Tiene que quedar al menos un circuito', 'Hi ha d\'haver almenys un circuit', 'At least one circuit must stay'],
  update_ready_toast: ['Hay una versión nueva ({v}). Ábrela en Ajustes.', 'Hi ha una versió nova ({v}). Obre-la als Ajustos.', 'A new version is out ({v}). Open Settings to get it.'],
  end_col_n: ['Columna {n}', 'Columna {n}', 'Column {n}'],
  cat_avion: ['Avión', 'Avió', 'Fast'],
  cat_pote: ['Pote', 'Pot', 'Slow'],
  cat_neutro: ['Normal', 'Normal', 'Average'],
  end_kind_practice: ['Entrenos libres', 'Entrenaments lliures', 'Free practice'],
  end_kind_qualy: ['Clasificación', 'Classificació', 'Qualifying'],
  end_kind_race: ['Carrera', 'Cursa', 'Race'],
  end_setup_needed: ['Resistencia: dime cuántos karts hay en total y cómo es el box para seguir los karts.', 'Resistència: digues quants karts hi ha en total i com és el box per seguir els karts.', 'Endurance: tell me how many karts there are and how the pit queue is laid out.'],
  end_setup: ['Configurar', 'Configurar', 'Set up'],
  end_waiting: ['Esperando a la clasificación o a la carrera. En entrenos se miden los karts por su número pintado.', 'Esperant la classificació o la cursa. Als entrenaments es mesuren els karts pel número pintat.', 'Waiting for qualifying or the race. Practice measures karts by their painted number.'],
  end_box_title: ['Pista y box', 'Pista i box', 'Track and pit'],
  end_box_sub: ['{k} karts · box {c}×{r}', '{k} karts · box {c}×{r}', '{k} karts · pit {c}×{r}'],
  end_on_track: ['En pista', 'A pista', 'On track'],
  end_in_box: ['En el box', 'Al box', 'In the pit'],
  end_box_layout: ['Karts esperando (el de arriba de cada columna es el que se lleva quien saque esa columna)', 'Karts esperant (el de dalt de cada columna és el que s\'emporta qui tregui aquesta columna)', 'Waiting karts (the top one in each column goes to whoever draws that column)'],
  end_slot_tip: ['Avión {a} · pote {p}', 'Avió {a} · pot {p}', 'Fast {a} · slow {p}'],
  end_box_note: ['Efecto en s/vuelta (negativo = rápido) y probabilidad de avión · pote. Con varias columnas, cuantas más columnas apuntes (botón Identificar), más fino.', 'Efecte en s/volta (negatiu = ràpid) i probabilitat d\'avió · pot. Amb diverses columnes, com més columnes apuntis (botó Identificar), més fi.', 'Effect in s/lap (negative = fast) and chance of fast · slow. With several columns, the more columns you log (Identify), the sharper it gets.'],
  end_practice_title: ['Karts en entrenos (número pintado)', 'Karts als entrenaments (número pintat)', 'Karts in practice (painted number)'],
  end_no_practice: ['Sin entrenos todavía.', 'Encara sense entrenaments.', 'No practice yet.'],
  end_me_title: ['Tu stint', 'El teu stint', 'Your stint'],
  end_pick_team: ['Pon tu dorsal en Evento (equipos propios) para ver tu stint y el semáforo de parar.', 'Posa el teu dorsal a Esdeveniment (equips propis) per veure el teu stint i el semàfor.', 'Set your number in Event (own teams) to see your stint and the stop light.'],
  end_v_stop: ['PARA AHORA: hay buenos karts esperando', 'PARA ARA: hi ha bons karts esperant', 'STOP NOW: good karts are waiting'],
  end_v_wait: ['ESPERA: en el box hay peores karts que el tuyo', 'ESPERA: al box hi ha karts pitjors que el teu', 'WAIT: the pit has worse karts than yours'],
  end_v_neutral: ['Da igual parar ahora o después', 'Tant fa parar ara o després', 'No gain either way right now'],
  end_v_early: ['Aún no puedes parar (stint mínimo)', 'Encara no pots parar (stint mínim)', 'Too early to stop (minimum stint)'],
  end_v_must: ['PARA YA: llegas al stint máximo', 'PARA JA: arribes al stint màxim', 'STOP NOW: maximum stint reached'],
  end_v_pit: ['En box', 'Al box', 'In the pit'],
  end_stint: ['Stint ', 'Stint ', 'Stint '],
  end_min: ['mín. {m}', 'mín. {m}', 'min {m}'],
  end_max: ['máx. {m}', 'màx. {m}', 'max {m}'],
  end_my_kart: ['Tu kart', 'El teu kart', 'Your kart'],
  end_printed: ['nº {n}', 'núm. {n}', 'no. {n}'],
  end_if_stop: ['Si paras ahora', 'Si pares ara', 'If you stop now'],
  end_if_stop_sub: ['avión {a} · pote {p}', 'avió {a} · pot {p}', 'fast {a} · slow {p}'],
  end_stops: ['Paradas', 'Parades', 'Stops'],
  end_stops_left: ['faltan {n}', 'en falten {n}', '{n} left'],
  end_gain_note: ['«Si paras ahora»: lo que te tocaría (primer kart de una columna al azar) menos lo que llevas, en s/vuelta. Negativo = ganas.', '«Si pares ara»: el que et tocaria (primer kart d\'una columna a l\'atzar) menys el que portes, en s/volta. Negatiu = guanyes.', '"If you stop now": what you would get (top kart of a random column) minus yours, in s/lap. Negative = gain.'],
  end_teams_title: ['Equipos', 'Equips', 'Teams'],
  end_teams_sub: ['tuyos arriba, luego rivales', 'els teus a dalt, després rivals', 'yours first, then rivals'],
  end_th_no: ['Dorsal', 'Dorsal', 'No.'],
  end_th_team: ['Equipo', 'Equip', 'Team'],
  end_th_kart: ['Kart', 'Kart', 'Kart'],
  end_th_stint: ['Stint', 'Stint', 'Stint'],
  end_th_stops: ['Paradas', 'Parades', 'Stops'],
  end_th_eq: ['Igualado', 'Igualat', 'Equalised'],
  end_in_pit: ['BOX', 'BOX', 'PIT'],
  end_identify: ['Identificar', 'Identificar', 'Identify'],
  end_eq_note: ['Igualado: distancia real con el primero de tus equipos a igualdad de paradas (positivo = vas por delante). Cada parada cuesta {s} s, medido hoy.', 'Igualat: distància real amb el primer dels teus equips a igualtat de parades (positiu = vas per davant). Cada parada costa {s} s, mesurat avui.', 'Equalised: real gap to your first team with equal stops (positive = you are ahead). Each stop costs {s} s, measured today.'],
  end_identify_help: ['Si ves qué kart se lleva un equipo (el número pintado) o de qué columna lo sacó en su última parada, apúntalo: manda sobre el cálculo.', 'Si veus quin kart s\'emporta un equip (el número pintat) o de quina columna l\'ha tret a l\'última parada, apunta-ho: mana sobre el càlcul.', 'If you see which kart a team takes (painted number) or which column it took it from at its last stop, log it: it overrides the estimate.'],
  end_printed_now: ['Número pintado del kart que lleva ahora', 'Número pintat del kart que porta ara', 'Painted number of the kart it has now'],
  end_printed_ph: ['p. ej. 12', 'p. ex. 12', 'e.g. 12'],
  end_col_drawn: ['Columna de su última parada', 'Columna de l\'última parada', 'Column at its last stop'],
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
  end_f_eq: ['Pit equalizer', 'Pit equalizer', 'Pit equalizer'],
  end_f_eq_help: ['mostrar la distancia real a igualdad de paradas', 'mostrar la distància real a igualtat de parades', 'show the real gap with equal stops'],
  end_score: ['El modelo, en las paradas de hoy: acertó si el kart nuevo era avión, normal o pote en {h} de {n}. Error medio {e} s/vuelta (sin modelo, {e0}).', 'El model, a les parades d\'avui: ha encertat si el kart nou era avió, normal o pot en {h} de {n}. Error mitjà {e} s/volta (sense model, {e0}).', 'The model at today\'s stops: guessed fast/average/slow for the new kart in {h} of {n}. Mean error {e} s/lap (no model: {e0}).'],
  end_score_none: ['El acierto del modelo se mide en cada parada en cuanto el stint siguiente tiene unas cuantas vueltas.', 'L\'encert del model es mesura a cada parada quan el stint següent té unes quantes voltes.', 'Model accuracy is measured at each stop once the next stint has a few laps.'],
  end_eq_title: ['Pit equalizer', 'Pit equalizer', 'Pit equalizer'],
  end_eq_vs: ['contra {n}', 'contra {n}', 'vs {n}'],
  end_eq_empty: ['Marca tu equipo con «Mío» y los rivales con «Rival» en la tabla de equipos: aquí salen solo esos.', 'Marca el teu equip amb «Meu» i els rivals amb «Rival» a la taula d\'equips: aquí només surten aquests.', 'Mark your team with "Mine" and rivals with "Rival" in the teams table: only those show here.'],
  end_eq_raw: ['live timing {s} s · paradas de más que le faltan {p}', 'live timing {s} s · parades de més que li falten {p}', 'live timing {s} s · extra stops left {p}'],
  end_show_all: ['Todos', 'Tots', 'All'],
  end_show_marked: ['Solo tuyos y rivales', 'Només teus i rivals', 'Only yours and rivals'],
  end_th_pos: ['Pos.', 'Pos.', 'Pos.'],
  end_th_kartno: ['Kart', 'Kart', 'Kart'],
  end_th_driver: ['Piloto', 'Pilot', 'Driver'],
  end_th_last: ['Última', 'Última', 'Last'],
  end_th_best: ['Mejor', 'Millor', 'Best'],
  end_th_gap: ['Gap', 'Gap', 'Gap'],
  end_th_laps: ['Vueltas', 'Voltes', 'Laps'],
  end_no_live: ['Esperando al live timing.', 'Esperant el live timing.', 'Waiting for live timing.'],
  end_th_no_s: ['Nº', 'Nº', 'No.'],
  end_th_last_s: ['Últ.', 'Últ.', 'Last'],
  end_th_best_s: ['Mej.', 'Mill.', 'Best'],
  end_th_laps_s: ['Vtas', 'Vlt.', 'Laps'],
  end_th_stops_s: ['Par.', 'Par.', 'Pits'],
  end_mine_icon: ['M', 'M', 'M'],
  end_rival_icon: ['R', 'R', 'R'],
  end_pit_s: ['PIT', 'PIT', 'PIT'],
  end_th_pos_s: ['P', 'P', 'P'],
  end_on: ['SÍ', 'SÍ', 'ON'],
  end_off: ['NO', 'NO', 'OFF'],
  end_eq_tip: ['live timing: {g} · le faltan {n} paradas', 'live timing: {g} · li falten {n} parades', 'live timing: {g} · {n} stops left'],
  end_eq_note2: ['Pit equalizer activado: posición y gap como si todos hubieran hecho ya todas sus paradas (cada parada cuesta {s} s, medido hoy). Pasa el ratón por el gap para ver el del live timing.', 'Pit equalizer activat: posició i gap com si tothom ja hagués fet totes les parades (cada parada costa {s} s, mesurat avui). Passa el ratolí pel gap per veure el del live timing.', 'Pit equalizer on: position and gap as if everyone had already made all their stops (each stop costs {s} s, measured today). Hover the gap to see the live timing one.'],
  end_f_long: ['Paradas largas (p. ej. cambio de sentido, incluidas arriba)', 'Parades llargues (p. ex. canvi de sentit, incloses a dalt)', 'Long stops (e.g. direction change, included above)'],
  end_f_longsec: ['Duración de la parada larga (s o m:ss)', 'Durada de la parada llarga (s o m:ss)', 'Long stop length (s or m:ss)'],
  end_f_closed: ['Box cerrado (minutos de carrera)', 'Box tancat (minuts de cursa)', 'Pit closed (race minutes)'],
  end_f_closed_ph: ['p. ej. 110-130', 'p. ex. 110-130', 'e.g. 110-130'],
  end_v_closed: ['Box cerrado ahora', 'Box tancat ara', 'Pit closed now'],
  end_v_pit_t: ['En box {t} · faltan {l} para el mínimo', 'Al box {t} · falten {l} pel mínim', 'In pit {t} · {l} to the minimum'],
  end_v_pit_go: ['En box {t} · ya puede salir', 'Al box {t} · ja pot sortir', 'In pit {t} · can leave now'],
  end_driver_now: ['Piloto: {n}', 'Pilot: {n}', 'Driver: {n}'],
  end_tight: ['Vas justo para las paradas que faltan (margen {s})', 'Vas just per a les parades que falten (marge {s})', 'Tight for the remaining stops (margin {s})'],
  end_long_left: ['Falta {n} parada larga de {m}', 'Falta {n} parada llarga de {m}', '{n} long stop of {m} left'],
  end_race_clock: ['Carrera {e} · quedan {r}', 'Cursa {e} · queden {r}', 'Race {e} · {r} left'],
  end_pit_closed: ['BOX CERRADO', 'BOX TANCAT', 'PIT CLOSED'],
  end_eq_tip_long: ['le falta la parada larga ({n})', 'li falta la parada llarga ({n})', 'long stop pending ({n})'],
  kart_no_data_s: ['sin datos', 'sense dades', 'no data'],
  karts_wet_now: ['lectura en mojado', 'lectura en moll', 'wet reading'],
  kart_trend_down: ['va a peor', 'va a pitjor', 'getting worse'],
  kart_trend_up: ['va a mejor', 'va a millor', 'getting better'],
  chase_nobody: ['Nadie a tiro en las vueltas que quedan: ni cazas ni te cazan.', 'Ningú a tir en les voltes que queden: ni atrapes ni t\'atrapen.', 'Nobody within reach in the laps left: you catch no one and no one catches you.'],
  lap_left_1: ['queda 1 vuelta', 'queda 1 volta', '1 lap left'],
  laps_left_n: ['quedan {n} vueltas', 'queden {n} voltes', '{n} laps left'],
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
mods["model"] = function (module, exports, require) {
'use strict';
// Modelo del evento: ritmo(piloto, sesión) = pista(sesión) + piloto + kart + ruido
// - Los karts empiezan SIEMPRE en 0 (sin memoria de otros eventos: las caretas cambian).
// - Los pilotos parten de su nivel en la clasificación de Cataluña (si están) con incertidumbre.
// - Todo se re-estima con cada vuelta: cuantas más sesiones, más sólida la lectura.
const { cholesky, cholSolve, invDiag } = require('./linalg');
const { driverKey, isGeneric, makeKeyResolver } = require('./names');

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
  observations() {
    const obs = [];
    // sesiones en mojado: mediana de vuelta >10 % más lenta que la mediana del evento
    // Mojado: se compara cada sesión con las demás DESCONTANDO quién corre en ella (un grupo Silver es más
    // lento por pilotos, no por la pista). Mejor vuelta de cada piloto, piloto y sesión por mínimos cuadrados.
    const meds = {}, bestOf = [];
    for (const sk of this.order) {
      const s = this.sessions[sk]; if (s.laps.length < 3 || s.excluded) continue;
      const by = {};
      for (const l of s.laps) by[l.key] = Math.min(by[l.key] || 1e9, l.t);
      const m = quantile(Object.values(by), 0.5);
      for (const [key, t] of Object.entries(by)) if (t < m * 1.15) bestOf.push({ sk, key, t });
      meds[sk] = m;
    }
    const sEff = {}, dEff = {};
    for (const sk of Object.keys(meds)) sEff[sk] = meds[sk];
    for (let it = 0; it < 12; it++) {
      const dd = {}, ss = {};
      for (const b of bestOf) (dd[b.key] = dd[b.key] || []).push(b.t - sEff[b.sk]);
      for (const [k, a] of Object.entries(dd)) dEff[k] = quantile(a, 0.5);
      for (const b of bestOf) (ss[b.sk] = ss[b.sk] || []).push(b.t - dEff[b.key]);
      for (const [k, a] of Object.entries(ss)) sEff[k] = quantile(a, 0.5);
    }
    const ref = Math.min(...Object.values(sEff));
    for (const sk of this.order) { const s = this.sessions[sk]; s.wet = s.wetManual != null ? !!s.wetManual : !!(sEff[sk] != null && isFinite(ref) && sEff[sk] > ref * this.o.wetPct); }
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
    const av = karts.filter(k => k.pAvion >= o.confThr).sort((a, b) => b.pAvion - a.pAvion || a.eff - b.eff).slice(0, o.maxLabel);
    const po = karts.filter(k => k.pPote >= o.confThr).sort((a, b) => b.pPote - a.pPote || b.eff - a.eff).slice(0, o.maxLabel);
    av.forEach(k => k.label = 'avion'); po.forEach(k => k.label = 'pote');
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
  eventOnlyLevels() {
    const saved = this.ranking; this.ranking = null; this.dirty = true;
    const r = this.fit();
    this.ranking = saved; this.dirty = true;
    const best = Math.min(...r.drivers.map(d => d.eff));
    const counts = {}; for (const ob of r.obs) counts[ob.key] = (counts[ob.key] || 0) + 1;
    const out = r.drivers.filter(d => !d.key.startsWith('K#')).map(d => ({ key: d.key, name: d.name, pct: (d.eff - best) / r.L * 100, n: counts[d.key] || 0 }));
    this.fit();
    return out;
  }
  toJSON() { return { sessions: this.sessions, order: this.order, names: this.names }; }
  load(j) { this.sessions = j.sessions || {}; this.order = j.order || []; this.names = j.names || {}; this.dirty = true; }
}

module.exports = { EventModel, normCdf, quantile };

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
const { driverKey, isGeneric } = require('./names');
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
    const rk = this.ranking ? this.ranking.position(this.meKey) : null;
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
      for (const c of f.chase.catching.slice(0, 2)) if (c.laps <= (f.target.laps || 1)) this._alert('chase:' + this.current + ':' + c.key, 'good', t('al_chase', { name: c.name, n: c.laps.toFixed(1) }));
      for (const c of f.chase.threat.slice(0, 2)) if (c.laps <= (f.target.laps || 1)) this._alert('threat:' + this.current + ':' + c.key, 'bad', t('al_threat', { name: c.name, n: c.laps.toFixed(1) }));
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
const api = { require: req };
for (const n of ["parse","names","linalg","ranking","formats","i18n","model","predictor","projection","calibrate","apexParser","apexurl","event","sim"]) Object.assign(api, {}, { [n]: req(n) });
Object.assign(api, req('event'), req('formats'), req('i18n'));
if (typeof window !== 'undefined') window.SRK = api;
if (typeof module !== 'undefined') module.exports = api;
})();