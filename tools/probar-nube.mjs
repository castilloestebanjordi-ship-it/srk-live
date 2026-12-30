// Comprueba que la base de datos de la clasificación está bien puesta: node tools/probar-nube.mjs <dirección>/v1
// Deja una sesión de prueba que las apps ignoran (no tiene pilotos).
import { randomBytes } from 'crypto';
const url = String(process.argv[2] || '').replace(/\/+$/, '');
if (!/^https?:\/\/.+\/v1$/.test(url)) { console.error('Uso: node tools/probar-nube.mjs https://….firebasedatabase.app/v1'); process.exit(2); }
let bad = 0; const ok = (c, t) => { console.log((c ? '  ok    ' : '  FALLA ') + t); if (!c) bad++; };
const req = async (p, method = 'GET', body) => { const r = await fetch(url + p, { method, body: body === undefined ? undefined : JSON.stringify(body) }); let j = null; try { j = await r.json(); } catch (e) {} return { s: r.status, j }; };
const id = randomBytes(8).toString('hex'), now = Date.now(), doc = o => Object.assign({ c: 'prueba', a: now, d: JSON.stringify({ prueba: true, nota: 'sesion de prueba, las apps la ignoran por no tener pilotos' }), at: { '.sv': 'timestamp' } }, o);
ok((await req('/s/' + id + '.json', 'PUT', doc())).s === 200, 'se puede añadir una sesión');
const g = await req('/s/' + id + '.json'); ok(g.s === 200 && g.j && typeof g.j.at === 'number', 'se puede leer, con su hora');
ok(Object.keys((await req('/s.json?orderBy=' + encodeURIComponent('"at"') + '&startAt=' + (now - 6e5))).j || {}).includes(id), 'se pueden pedir solo las nuevas');
ok((await req('/s/' + id + '.json', 'PUT', doc({ a: now - 5 }))).s === 401, 'no se puede cambiar una que ya está');
ok((await req('/s/' + id + '.json', 'DELETE')).s === 401, 'no se puede borrar');
ok((await req('/s/abc.json', 'PUT', doc())).s === 401, 'no se admite un identificador raro');
ok((await req('/s/' + randomBytes(8).toString('hex') + '.json', 'PUT', doc({ at: 5 }))).s === 401, 'no se admite una hora inventada');
ok((await req('/s/' + randomBytes(8).toString('hex') + '.json', 'PUT', doc({ d: 'x'.repeat(9500) }))).s === 401, 'no se admite algo enorme');
ok((await req('/x/' + id + '.json', 'PUT', true)).s === 401, 'nadie puede anular carreras desde fuera');
ok((await req('/x.json')).s === 200, 'la lista de anuladas se puede leer');
console.log(bad ? `\n${bad} comprobaciones fallan: revisa las reglas (nube/reglas.json).` : '\nTodo correcto. Pon esta dirección en app/data/cloud.json.');
process.exit(bad ? 1 : 0);
