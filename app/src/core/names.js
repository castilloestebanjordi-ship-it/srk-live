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
