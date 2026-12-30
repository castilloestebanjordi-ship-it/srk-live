'use strict';
// Imita lo justo de Firebase Realtime Database, con las reglas de nube/reglas.json, para probar sin internet.
const http = require('http');
module.exports = function mock() {
  const db = { s: {}, x: {} }, st = { fail: 0, drop: 0, down: false, puts: 0, clock: () => Date.now() };
  const srv = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x'), p = u.pathname.replace(/^\/v1\//, '').replace(/\.json$/, '').split('/');
    const send = (c, j) => { r.writeHead(c, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); r.end(JSON.stringify(j)); };
    let b = ''; q.on('data', d => b += d); q.on('end', () => {
      if (q.method === 'OPTIONS') { r.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, PUT', 'access-control-allow-headers': '*' }); return r.end(); }
      if (st.down) return q.socket.destroy();
      if (st.fail > 0) { st.fail--; return send(503, { error: 'x' }); }
      const now = st.clock();
      if (q.method === 'PUT' && p[0] === 's' && p.length === 2) {
        st.puts++; let j; try { j = JSON.parse(b); } catch (e) { return send(400, { error: 'json' }); }
        const okk = !db.s[p[1]] && /^[0-9a-f]{16}$/.test(p[1]) && j && typeof j.c === 'string' && /^[a-z0-9_.-]{2,60}$/.test(j.c) && typeof j.a === 'number' && j.a > now - 5184e6 && j.a < now + 864e5 && typeof j.d === 'string' && j.d.length > 60 && j.d.length < 9000 && j.at && j.at['.sv'] === 'timestamp' && Object.keys(j).every(k => ['c', 'a', 'd', 'at'].includes(k));
        if (!okk) return send(401, { error: 'Permission denied' });
        db.s[p[1]] = Object.assign({}, j, { at: now });
        if (st.drop > 0) { st.drop--; return q.socket.destroy(); }       // guardado, pero la respuesta se pierde
        return send(200, db.s[p[1]]);
      }
      if (q.method !== 'GET') return send(401, { error: 'Permission denied' });
      if (p[0] === 's' && p.length === 1) { const f = +u.searchParams.get('startAt') || 0; if (u.searchParams.get('orderBy') !== '"at"') return send(400, {}); return send(200, Object.fromEntries(Object.entries(db.s).filter(([, x]) => x.at >= f))); }
      let v = db; for (const k of p) v = v == null ? null : v[k]; send(200, v === undefined ? null : v);
    });
  });
  return new Promise(ok => srv.listen(0, '127.0.0.1', () => ok({ url: 'http://127.0.0.1:' + srv.address().port + '/v1', db, st, close: () => srv.close() })));
};
