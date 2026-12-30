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
