'use strict';
// Actualizaciones automáticas desde GitHub.
// SRK Live es de dos personas y tiene DOS sitios de actualización (update_sources.json): cada una publica
// desde su propio proyecto de GitHub y firma con su propia clave. La app mira los dos, se queda con la
// versión más nueva que tenga una firma válida de SU fuente, y nunca usa nada sin firma.
// De cada fuente lee update.json y update.json.sig, comprueba la FIRMA,
// descarga app-<version>.zip, comprueba su SHA-256 y lo deja en <datos>/updates/<version>/app.
// Al arrancar, src/main.js usa la carpeta más nueva que pase esas comprobaciones; si algo no cuadra, usa la
// versión que venía dentro del programa. Una actualización no firmada NUNCA se usa.
const fs = require('fs');
const path = require('path');
const https = require('https');
const crypto = require('crypto');
const { unzip } = require('./zip');

const PUBLIC_PEM = `-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEA4EitRW45ImWXt3fLEq8A
/yqTmIDpMpRyEXRBN3jSvDjno0b6/u5JMWfwKwwk/B8486lQXqDwFMMOlCMr3G3i
tJ9+dR9wpUJlC/5qjkxqHa80mmymZxpPsW1UT0rkw+o2aBMFSVOGIr5RiwipkzYJ
T9/O3O0oL/ycsgC5bOMWqGpsRLiJaoROUhbo3Zky8LgnJdAnPBLvmnOPZVK99mHh
2Lbe0RstoeezzBgIMxutMKwRCys6JPAfUaDzJ9BJOatkkEA8/GfPB/nyAmoT/nz7
YLurmywTpxQGVuZpPtJFmz5wpzAF0Ysv/5f8Q8Cv531TLIe03ZG0WlWinVknxe51
nu8M7hNtysE0SXVux+EoIrtoe/8RykLQ+ETiQxBottYWMu4TcE9mHy1vxhbKQ8Kh
VNf4eZvulCk9MjXznNUgC4MVQmn+s5Sq35pSgVER3Yr9bNWtP6ykcdPw4ekB0vXs
FLD40Z/K+SJ+dOZCV7WVDhrIGZ6s7zMSYwMPHkyzIr5PAgMBAAE=
-----END PUBLIC KEY-----`;

const BOOT_API = 2;              // lo que sabe arrancar este programa; una actualización que pida más necesita instalador nuevo
const UA = 'SRK-Live-Updater';

function vt(v) { return String(v || '0').split(/[^\d]+/).filter(x => x !== '').map(Number).concat([0, 0, 0, 0]).slice(0, 4); }
function newer(a, b) { const x = vt(a), y = vt(b); for (let i = 0; i < 4; i++) { if (x[i] !== y[i]) return x[i] > y[i]; } return false; }
function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }
function verifySig(data, sig, pem) {
  try { return crypto.verify('sha256', data, pem || PUBLIC_PEM, sig); } catch (e) { return false; }
}
// ¿La firma vale para alguna de las fuentes configuradas?
function verifyAny(data, sig, sources) {
  for (const s of keysOf(sources)) if (verifySig(data, sig, s)) return true;
  return false;
}
function keyOf(src) {
  if (!src) return PUBLIC_PEM;
  const k = (src.publicKey || '').trim();
  if (!k || k === 'builtin') return PUBLIC_PEM;
  return k.includes('BEGIN PUBLIC KEY') ? k : null;
}
function keysOf(sources) {
  const out = [];
  for (const s of (sources && sources.length ? sources : [{ publicKey: 'builtin' }])) { const k = keyOf(s); if (k) out.push(k); }
  if (!out.length) out.push(PUBLIC_PEM);
  return out;
}
// Lee update_sources.json (las dos fuentes). Si no está, se usa la de siempre con update_repo.txt.
function readSources(dir) {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(dir, 'update_sources.json'), 'utf8'));
    const list = (j.sources || []).filter(s => s && s.enabled !== false && s.repo && keyOf(s));
    if (list.length) return list;
  } catch (e) { /* sin fichero: se mira update_repo.txt */ }
  try {
    const repo = fs.readFileSync(path.join(dir, 'update_repo.txt'), 'utf8').trim();
    if (repo) return [{ id: 'orges', name: 'Orges Cara', repo, publicKey: 'builtin' }];
  } catch (e) {}
  return [];
}

function get(url, opts) {
  opts = opts || {};
  return new Promise((res, rej) => {
    const req = https.get(url, { headers: Object.assign({ 'User-Agent': UA, 'Accept': opts.accept || 'application/vnd.github+json' }, opts.headers || {}) }, r => {
      if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location) {
        r.resume();
        if ((opts.hops || 0) > 4) return rej(new Error('demasiados redirecciones'));
        return get(new URL(r.headers.location, url).href, Object.assign({}, opts, { hops: (opts.hops || 0) + 1, headers: {} })).then(res, rej);
      }
      if (r.statusCode !== 200) { r.resume(); return rej(new Error('HTTP ' + r.statusCode)); }
      const chunks = []; let n = 0;
      r.on('data', c => { n += c.length; if (n > (opts.max || 80e6)) { req.destroy(new Error('demasiado grande')); return; } chunks.push(c); });
      r.on('end', () => res(Buffer.concat(chunks)));
      r.on('error', rej);
    });
    req.on('error', rej);
    req.setTimeout(opts.timeout || 30000, () => req.destroy(new Error('sin respuesta')));
  });
}

class Updater {
  // sources: [{id, name, repo, publicKey, token}]; dataDir: carpeta de datos; version: la que está corriendo
  constructor({ sources, repo, dataDir, version }) {
    this.sources = (sources && sources.length ? sources : (repo ? [{ id: 'orges', name: 'Orges Cara', repo, publicKey: 'builtin' }] : []));
    this.dataDir = dataDir; this.version = version;
    this.dir = path.join(dataDir, 'updates');
  }
  get repo() { return this.sources.length ? this.sources.map(s => s.repo).join(', ') : ''; }
  // Mira UNA fuente. Devuelve su información o lanza un error.
  async checkSource(src) {
    const headers = src.token ? { Authorization: 'Bearer ' + String(src.token).trim() } : {};
    const rel = JSON.parse((await get(`https://api.github.com/repos/${src.repo}/releases/latest`, { headers })).toString('utf8'));
    const assets = {};
    for (const a of rel.assets || []) assets[a.name] = a.browser_download_url;
    if (!assets['update.json'] || !assets['update.json.sig']) throw new Error('la versión publicada no trae update.json firmado');
    const raw = await get(assets['update.json'], { accept: 'application/octet-stream' });
    const sig = await get(assets['update.json.sig'], { accept: 'application/octet-stream' });
    if (!verifySig(raw, sig, keyOf(src))) throw new Error('firma incorrecta: no es una actualización de ' + (src.name || src.repo));
    const m = JSON.parse(raw.toString('utf8'));
    if (!m.version || !m.app || !m.app.sha256 || !m.app.name) throw new Error('update.json incompleto');
    const out = { manifest: m, raw, sig, assets, source: src, version: m.version, notes: m.notes || '', bootApi: m.bootApi || 1, size: m.app.size || 0 };
    out.available = newer(m.version, this.version) && (m.bootApi || 1) <= BOOT_API;
    out.needsInstaller = newer(m.version, this.version) && (m.bootApi || 1) > BOOT_API;
    out.installers = m.installers || {};
    return out;
  }
  // Mira las dos fuentes y se queda con la versión más nueva. Si una falla, se usa la otra.
  async check() {
    if (!this.sources.length) return null;
    const results = [], errors = [];
    for (const src of this.sources) {
      try { results.push(await this.checkSource(src)); }
      catch (e) { errors.push((src.name || src.repo) + ': ' + e.message); }
    }
    if (!results.length) throw new Error(errors.join(' · ') || 'no hay ninguna fuente de actualizaciones');
    results.sort((a, b) => (newer(a.version, b.version) ? -1 : 1));
    const best = results[0];
    best.checked = results.map(r => ({ id: r.source.id, name: r.source.name || r.source.repo, version: r.version }));
    best.errors = errors;
    return best;
  }
  // Descarga e instala la actualización comprobada. onProgress(0..1)
  async install(info, onProgress) {
    const m = info.manifest;
    const headers = info.source && info.source.token ? { Authorization: 'Bearer ' + String(info.source.token).trim() } : {};
    const url = info.assets[m.app.name];
    if (!url) throw new Error('falta ' + m.app.name + ' en la versión publicada');
    if (onProgress) onProgress(0.05);
    const zipBuf = await get(url, { accept: 'application/octet-stream', max: 200e6, timeout: 120000, headers });
    if (sha256(zipBuf) !== m.app.sha256) throw new Error('el paquete descargado no coincide con la firma');
    if (onProgress) onProgress(0.6);
    const dest = path.join(this.dir, m.version);
    const tmp = dest + '.tmp';
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(path.join(tmp, 'app'), { recursive: true });
    for (const f of unzip(zipBuf)) {
      const p = path.join(tmp, 'app', f.name);
      if (!path.resolve(p).startsWith(path.resolve(path.join(tmp, 'app')))) throw new Error('ruta peligrosa');
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, f.data);
    }
    fs.writeFileSync(path.join(tmp, 'update.json'), info.raw);
    fs.writeFileSync(path.join(tmp, 'update.json.sig'), info.sig);
    fs.writeFileSync(path.join(tmp, 'app.zip'), zipBuf);
    fs.rmSync(dest, { recursive: true, force: true });
    fs.renameSync(tmp, dest);
    if (onProgress) onProgress(0.95);
    const ok = Updater.verifyFolder(dest, m.version, this.sources);
    if (!ok.ok) { fs.rmSync(dest, { recursive: true, force: true }); throw new Error('la copia instalada no pasó la comprobación: ' + ok.why); }
    if (onProgress) onProgress(1);
    return { version: m.version, dir: dest };
  }
  // Comprueba una carpeta ya instalada: firma + hash del zip + que los ficheros sueltos sean los del zip
  static verifyFolder(dir, expectVersion, sources) {
    try {
      const raw = fs.readFileSync(path.join(dir, 'update.json'));
      const sig = fs.readFileSync(path.join(dir, 'update.json.sig'));
      if (!verifyAny(raw, sig, sources)) return { ok: false, why: 'firma incorrecta' };
      const m = JSON.parse(raw.toString('utf8'));
      if (expectVersion && m.version !== expectVersion) return { ok: false, why: 'versión distinta' };
      if ((m.bootApi || 1) > BOOT_API) return { ok: false, why: 'necesita un instalador nuevo' };
      const zipBuf = fs.readFileSync(path.join(dir, 'app.zip'));
      if (sha256(zipBuf) !== m.app.sha256) return { ok: false, why: 'paquete cambiado' };
      const files = unzip(zipBuf);
      for (const f of files) {
        const p = path.join(dir, 'app', f.name);
        if (!fs.existsSync(p) || sha256(fs.readFileSync(p)) !== sha256(f.data)) return { ok: false, why: 'fichero cambiado: ' + f.name };
      }
      if (!fs.existsSync(path.join(dir, 'app', 'src', 'boot.js'))) return { ok: false, why: 'la actualización no trae src/boot.js' };
      return { ok: true, version: m.version, manifest: m, files: files.length };
    } catch (e) {
      return { ok: false, why: e.message };
    }
  }
  // La carpeta de app que debe usarse al arrancar: la actualización válida más nueva, o la del programa
  static resolveAppDir(bundledDir, dataDir, bundledVersion) {
    try {
      const sources = readSources(bundledDir);
      const base = path.join(dataDir, 'updates');
      if (!fs.existsSync(base)) return { dir: bundledDir, version: bundledVersion, source: 'bundled' };
      const names = fs.readdirSync(base).filter(n => /^\d/.test(n)).sort((a, b) => (newer(a, b) ? -1 : 1));
      for (const n of names) {
        if (!newer(n, bundledVersion)) break;
        const v = Updater.verifyFolder(path.join(base, n), n, sources);
        if (v.ok) return { dir: path.join(base, n, 'app'), version: n, source: 'update' };
      }
    } catch (e) { /* si algo falla, la versión del programa */ }
    return { dir: bundledDir, version: bundledVersion, source: 'bundled' };
  }
}

module.exports = { Updater, verifySig, verifyAny, keyOf, readSources, sha256, newer, vt, BOOT_API, PUBLIC_PEM };
