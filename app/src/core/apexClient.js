'use strict';
// Conexión en directo con Apex Timing.
// 1) De la URL del live timing (p. ej. https://live.apex-timing.com/circuitosona/) se lee javascript/config.js
//    para saber el host de datos y el puerto (configHost, configPort).
// 2) Se abre el WebSocket wss://<host>:<puerto+3>/ (o ws://<host>:<puerto+2>/ si falla) y se reciben los mensajes.
const EventEmitter = require('events');
const path = require('path');
const https = require('https');
const http = require('http');
const WebSocket = (() => {
  // Una actualización firmada trae solo el código; las librerías siguen siendo las del programa instalado.
  try { return require('ws'); } catch (e) {}
  const bases = [process.env.SRK_BUNDLED, path.join(__dirname, '..', '..')].filter(Boolean);
  for (const b of bases) { try { return require(path.join(b, 'node_modules', 'ws')); } catch (e) {} }
  throw new Error('No encuentro la librería ws');
})();

function getText(url) {
  return new Promise((res, rej) => {
    const req = (url.startsWith('http:') ? http : https).get(url, { headers: { 'User-Agent': 'Mozilla/5.0 SRK-Live', 'Referer': url } }, r => {
      if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location) return getText(new URL(r.headers.location, url).href).then(res, rej);
      if (r.statusCode !== 200) return rej(new Error('HTTP ' + r.statusCode));
      let d = ''; r.setEncoding('utf8'); r.on('data', c => d += c); r.on('end', () => res(d));
    });
    req.on('error', rej); req.setTimeout(15000, () => req.destroy(new Error('timeout')));
  });
}

async function resolveConfig(liveUrl) {
  let u = String(liveUrl || '').trim();
  if (!/^https?:\/\//.test(u)) u = 'https://' + u;
  u = u.replace(/#.*$/, '').replace(/\?.*$/, '');
  if (!u.endsWith('/')) u += '/';
  const js = await getText(u + 'javascript/config.js');
  const host = (js.match(/configHost\s*=\s*["']([^"']+)/) || [])[1] || 'live-data.apex-timing.com';
  const port = +((js.match(/configPort\s*=\s*(\d+)/) || [])[1] || 0);
  if (!port) throw new Error('No encuentro el puerto en config.js');
  return { host, port, base: u };
}

class ApexClient extends EventEmitter {
  constructor(liveUrl) { super(); this.url = liveUrl; this.ws = null; this.stopped = false; this.retry = 0; this.status = 'idle'; }
  _set(s, info) { this.status = s; this.emit('status', s, info); }
  async start() {
    this.stopped = false;
    try {
      this._set('resolving');
      this.cfg = await resolveConfig(this.url);
      this._connect();
    } catch (e) {
      this._set('error', e.message);
      if (!this.stopped) setTimeout(() => this.start(), 10000);
    }
  }
  _connect(plain) {
    if (this.stopped) return;
    const { host, port, base } = this.cfg;
    const url = plain ? `ws://${host}:${port + 2}/` : `wss://${host}:${port + 3}/`;
    this.lastUrl = url;
    this._set('connecting', url);
    const origin = new URL(base).origin;
    const ws = new WebSocket(url, { headers: { Origin: origin, 'User-Agent': 'Mozilla/5.0 SRK-Live' }, handshakeTimeout: 15000 });
    this.ws = ws;
    let opened = false;
    ws.on('open', () => { opened = true; this.retry = 0; this._set('connected', url); });
    ws.on('message', data => { this.lastMsg = Date.now(); this.emit('message', data.toString('utf8'), Date.now()); });
    ws.on('error', err => { this.emit('log', 'ws error ' + err.message); });
    ws.on('close', () => {
      if (this.stopped) return;
      this._set('reconnecting');
      const next = !opened && !plain ? () => this._connect(true) : () => this._connect(plain);
      setTimeout(next, Math.min(15000, 2000 * (++this.retry)));
    });
    // vigilancia: si no llega nada en 5 min, reconectar
    clearInterval(this.watch);
    this.watch = setInterval(() => { if (this.ws === ws && opened && Date.now() - (this.lastMsg || 0) > 300000) { try { ws.terminate(); } catch (e) {} } }, 30000);
  }
  stop() { this.stopped = true; clearInterval(this.watch); if (this.ws) try { this.ws.close(); } catch (e) {} this._set('idle'); }
}

module.exports = { ApexClient, resolveConfig };
