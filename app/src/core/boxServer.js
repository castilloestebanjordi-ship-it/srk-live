'use strict';
// El box en el móvil: el ordenador sirve una página a los móviles de la misma red (wifi del circuito o punto de
// acceso de un móvil). Se abre con un código QR, sin instalar nada ni pasar por internet.
// - Dos enlaces: uno para apuntar (columnas, números de kart, pista mojada) y otro solo para mirar. Cada uno lleva
//   una clave al azar; sin ella el servidor no contesta nada.
// - Los móviles solo pueden mandar esos datos, y cada uno se comprueba antes de usarlo.
const http = require('http');
const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const EventEmitter = require('events');

const newKey = () => { const A = 'abcdefghjkmnpqrstuvwxyz23456789'; return Array.from(crypto.randomBytes(12), b => A[b % A.length]).join(''); };
const sameKey = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// Direcciones de este ordenador en la red, la más probable primero (fuera las de máquinas virtuales y VPN)
function addresses(ifs) {
  const out = [];
  for (const [name, list] of Object.entries(ifs || os.networkInterfaces())) for (const a of list || []) {
    if (a.internal || !(a.family === 'IPv4' || a.family === 4) || /^169\.254\./.test(a.address)) continue;
    let p = /^192\.168\./.test(a.address) ? 0 : /^172\.(1[6-9]|2\d|3[01])\./.test(a.address) ? 1 : /^10\./.test(a.address) ? 1 : 3;
    if (/^192\.168\.56\./.test(a.address) || /virtual|vmware|vbox|vethernet|wsl|hyper-v|docker|tailscale|zerotier|vpn|tun|tap|utun|bridge|loopback/i.test(name)) p += 10;
    if (/wi-?fi|wlan|en0|inal/i.test(name)) p -= 0.5;
    out.push({ name, address: a.address, p });
  }
  return out.sort((x, y) => x.p - y.p);
}

// La página del móvil: los mismos módulos que usa el ordenador, juntos en un fichero
function bundle(coreDir, boxDir) {
  const rd = f => fs.readFileSync(f, 'utf8');
  const mods = ['i18n', 'parse', 'names', 'themes', 'endView'].map(n => `mods[${JSON.stringify(n)}]=function(module,exports,require){\n${rd(path.join(coreDir, n + '.js'))}\n};`).join('\n');
  return `(function(){const mods={},cache={};function req(n){const k=String(n).replace(/^\\.\\//,'').replace(/\\.js$/,'');if(cache[k])return cache[k].exports;const m={exports:{}};cache[k]=m;mods[k](m,m.exports,req);return m.exports;}\n${mods}\nwindow.SRKBOX=req;})();\n${rd(path.join(boxDir, 'box.js'))}`;
}

class BoxServer extends EventEmitter {
  // opts: {WebSocket, coreDir, boxDir, uiDir, keys:{edit, view}, port, onAction(m, who) → resultado | null, lang()}
  constructor(opts) { super(); this.o = opts; this.keys = opts.keys && opts.keys.edit && opts.keys.view ? opts.keys : { edit: newKey(), view: newKey() }; this.clients = new Set(); this.last = null; this.srv = null; this.n = 0; }
  get running() { return !!this.srv; }
  start() {
    if (this.srv) return Promise.resolve(this.port);
    const { WebSocketServer } = this.o.WebSocket.WebSocketServer ? this.o.WebSocket : { WebSocketServer: this.o.WebSocket.Server };
    const srv = http.createServer((q, r) => this._http(q, r));
    const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
    srv.on('upgrade', (q, sock, head) => {
      const role = this._role(q.url); if (!role || !/\/ws$/.test(q.url.split('?')[0]) || this.clients.size > 40) { sock.destroy(); return; }
      wss.handleUpgrade(q, sock, head, ws => this._client(ws, role, q));
    });
    const listen = port => new Promise((res, rej) => { const e = err => { srv.removeListener('listening', l); rej(err); }, l = () => { srv.removeListener('error', e); res(srv.address().port); }; srv.once('error', e); srv.once('listening', l); srv.listen(port, '0.0.0.0'); });
    // el mismo puerto de siempre, para que los códigos QR ya escaneados sigan valiendo; si está ocupado, otro
    return listen(this.o.port || 4717).catch(e => { if (e.code !== 'EADDRINUSE' && e.code !== 'EACCES') throw e; return listen(0); }).then(p => {
      this.srv = srv; this.wss = wss; this.port = p; srv.on('error', () => {});
      this.beat = setInterval(() => { for (const c of this.clients) { if (!c.alive) { c.ws.terminate(); continue; } c.alive = false; try { c.ws.ping(); } catch (e) {} } }, 15000);
      return p;
    });
  }
  stop() { clearInterval(this.beat); for (const c of this.clients) try { c.ws.terminate(); } catch (e) {} this.clients.clear(); if (this.srv) { try { this.wss.close(); } catch (e) {} this.srv.close(); this.srv = null; } this.emit('clients', 0); }
  newKeys() { this.keys = { edit: newKey(), view: newKey() }; for (const c of this.clients) { try { c.ws.close(4001, 'key'); } catch (e) {} } return this.keys; }
  url(role, address) { return `http://${address}:${this.port}/${role === 'edit' ? 'b' : 'v'}/${this.keys[role]}`; }
  count() { return this.clients.size; }
  _role(url) {
    const m = String(url || '').split('?')[0].match(/^\/([bv])\/([a-z0-9]{6,40})(?:\/.*)?$/); if (!m) return null;
    const role = m[1] === 'b' ? 'edit' : 'view'; return sameKey(m[2], this.keys[role]) ? role : null;
  }
  _http(q, r) {
    const send = (code, type, body) => { r.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' ws:; base-uri 'none'; form-action 'none'" }); r.end(body); };
    if (q.method !== 'GET') return send(405, 'text/plain', '');
    const p = String(q.url).split('?')[0];
    if (!this._role(p)) return send(404, 'text/html; charset=utf-8', '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font:17px system-ui;background:#0c0e12;color:#e9ecf0;padding:2rem">' + this.o.t('bx_bad') + '</body>');
    const base = p.replace(/^(\/[bv]\/[a-z0-9]+)\/?/, ''), file = base === p ? '' : base;
    try {
      if (file === '') { if (!/\/$/.test(p)) { r.writeHead(302, { Location: p + '/' }); return r.end(); } return send(200, 'text/html; charset=utf-8', fs.readFileSync(path.join(this.o.boxDir, 'index.html'))); }
      if (file === 'box.js') return send(200, 'text/javascript; charset=utf-8', this._js || (this._js = bundle(this.o.coreDir, this.o.boxDir)));
      if (file === 'box.css') return send(200, 'text/css; charset=utf-8', ['theme.css', 'endurance.css'].map(f => fs.readFileSync(path.join(this.o.uiDir, f), 'utf8')).join('\n') + fs.readFileSync(path.join(this.o.boxDir, 'box.css'), 'utf8'));
      if (/^inter-(400|500|600|700|800)\.otf$/.test(file)) return send(200, 'font/otf', fs.readFileSync(path.join(this.o.fontDir, { 400: 'Inter-Regular', 500: 'Inter-Medium', 600: 'Inter-SemiBold', 700: 'Inter-Bold', 800: 'Inter-ExtraBold' }[file.slice(6, 9)] + '.otf')));
      if (file === 'icon.png') return send(200, 'image/png', fs.readFileSync(this.o.icon));
    } catch (e) { return send(500, 'text/plain', ''); }
    return send(404, 'text/plain', '');
  }
  _client(ws, role, q) {
    const c = { ws, role, alive: true, id: ++this.n, ip: q.socket.remoteAddress, hits: [], sent: '' };
    this.clients.add(c); this.emit('clients', this.clients.size);
    ws.on('pong', () => { c.alive = true; });
    const bye = () => { if (this.clients.delete(c)) this.emit('clients', this.clients.size); };
    ws.on('close', bye); ws.on('error', bye);
    ws.on('message', d => {
      c.alive = true;
      let m = null; try { m = JSON.parse(String(d)); } catch (e) { return; }
      if (!m || typeof m !== 'object' || role !== 'edit') return;
      const now = Date.now(); c.hits = c.hits.filter(x => now - x < 10000); if (c.hits.length > 40) return; c.hits.push(now);
      const v = m.v && typeof m.v === 'object' ? m.v : {}, s = x => x == null ? null : String(x).slice(0, 12), id = s(m.id);
      let a = null;
      if (m.t === 'column') a = { type: 'column', v: { team: s(v.team), stopNo: Number(v.stopNo), col: v.col == null ? null : Number(v.col) } };
      else if (m.t === 'kart') a = { type: 'kart', v: { team: s(v.team), stopNo: Number(v.stopNo), printed: s(v.printed) || '' } };
      else if (m.t === 'wet') a = { type: 'wet', v: { mode: s(v.mode) } };
      if (!a || (a.v.stopNo !== undefined && !Number.isInteger(a.v.stopNo)) || (a.v.col != null && !Number.isInteger(a.v.col))) return this._send(c, { t: 'ack', id, ok: false });
      let r = null; try { r = this.o.onAction(a, 'm' + c.id); } catch (e) { r = null; }
      this._send(c, { t: 'ack', id, ok: !!r, type: a.type, v: r && r.v, prev: r && r.prev });
    });
    this._send(c, this._hi(role));
    if (this.last) this._send(c, this.last);
  }
  _hi(role) { return { t: 'hi', role, lang: this.o.lang(), look: this.o.look ? this.o.look() : 'dark', cvd: this.o.cvd ? this.o.cvd() : false }; }
  // el idioma o el tema han cambiado en el ordenador
  hello() { for (const c of this.clients) this._send(c, this._hi(c.role)); }
  _send(c, o) { try { if (c.ws.readyState === 1 && c.ws.bufferedAmount < 1e6) c.ws.send(typeof o === 'string' ? o : JSON.stringify(o)); } catch (e) {} }
  // Manda la foto de los datos a todos (la pantalla llama a esto cada segundo, como mucho)
  push(snap) {
    if (!this.srv) return;
    const s = JSON.stringify({ t: 's', s: snap }); this.last = s;
    for (const c of this.clients) if (c.sent !== s) { c.sent = s; this._send(c, s); }
  }
}
module.exports = { BoxServer, addresses, bundle, newKey };
