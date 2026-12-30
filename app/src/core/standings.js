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
