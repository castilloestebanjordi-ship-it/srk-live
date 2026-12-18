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
    while ((m = re.exec(head[1]))) { cols[m[1]] = m[2]; colNames[m[1]] = decodeHtml(m[3]); }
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
      row.data = this._rowData(row.cells);
      if (type === 'llp') {
        const t = parseTime(val);
        if (t != null) this._pending.push({ rid, time: t, cls: typ, ts });
      }
      if (type === 'rk' && prev !== row.data.rank) this.emit('rank', rid, ts);
      return;
    }
    m = cmd.match(/^(r\d+)$/);
    if (m) {
      const row = this.rows[m[1]]; if (!row) return;
      if (typ === '#') { row.pos = +val; row.data.rank = +val || row.data.rank; }
      return;
    }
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
    this.rows = rows;
    // misma sesión si coinciden los títulos y la mayoría de filas (reconexión o piloto que se añade tarde)
    const same = !!oldIds && tkey === this._tkey && shared >= Math.min(oldSet.size, newKeys.length) * 0.6 && shared > 0;
    this._tkey = tkey;
    if (!same) {
      this.sessionKey = 'S' + ts + ':' + (this.titles.title2 || this.titles.title1 || '');
      this.emit('session', { key: this.sessionKey, mode: this.mode, titles: Object.assign({}, this.titles), ts, track: this.track });
    }
    this.emit('grid', ts);
  }
}

module.exports = { ApexState, parseGrid, parseTime, decodeHtml };
