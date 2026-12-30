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
