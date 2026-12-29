'use strict';
const { liveBase } = require('./apexurl');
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
  const u = liveBase(liveUrl);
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
    ws.on('open', () => { opened = true; this.nMsg = 0; this.retry = 0; this._set('connected', url); });
    ws.on('message', data => { const n = Date.now(); if (this.nMsg > 3) this.silent = 0; this.nMsg = (this.nMsg || 0) + 1; this.lastMsg = n; this.emit('message', data.toString('utf8'), Date.now()); });
    ws.on('error', err => { this.emit('log', 'ws error ' + err.message); });
    ws.on('close', () => {
      if (this.stopped) return;
      this._set('reconnecting');
      const next = !opened && !plain ? () => this._connect(true) : () => this._connect(plain);
      setTimeout(next, Math.min(15000, 2000 * (++this.retry)));
    });
    // vigilancia: con una sesión en marcha llegan mensajes sin parar, así que 45 s de silencio es un corte:
    // se reconecta (y el live timing manda la parrilla entera, con las paradas de cada uno). Si después sigue
    // callado, el problema es del circuito: se vuelve a probar cada vez más espaciado, hasta 5 min.
    // Sin sesión en marcha el silencio es normal: 5 min.
    clearInterval(this.watch);
    this.lastMsg = Date.now();
    this.watch = setInterval(() => {
      if (this.ws !== ws || !opened) return;
      const quiet = Date.now() - (this.lastMsg || 0), limit = this.busy && this.busy() ? Math.min(300000, 45000 * Math.pow(2, this.silent || 0)) : 300000;
      if (quiet > limit) { this.silent = (this.silent || 0) + 1; try { ws.terminate(); } catch (e) {} }
    }, 5000);
  }
  stop() { this.stopped = true; clearInterval(this.watch); if (this.ws) try { this.ws.close(); } catch (e) {} this._set('idle'); }
}

module.exports = { ApexClient, resolveConfig, WebSocket };
