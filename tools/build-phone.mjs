// Junta el motor de SRK Live (app/src/core) en un solo fichero para el móvil.
// El móvil usa EXACTAMENTE el mismo cálculo que el ordenador: aquí no se copia lógica, se empaqueta.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CORE = join(ROOT, 'app', 'src', 'core');
// Solo los módulos de cálculo puro: nada de ficheros, red ni ventanas.
const MODS = ['parse', 'names', 'linalg', 'ranking', 'formats', 'i18n', 'themes', 'steady', 'model', 'standings', 'cloud', 'predictor', 'projection', 'calibrate', 'apexParser', 'apexurl', 'event', 'sim', 'endurance', 'enduranceLive', 'endsim', 'endmsgs', 'regulation', 'endView', 'endForm'];

const EVENTS = `
// 'events' de Node, lo justo para el navegador
function EventEmitter() { this._ev = {}; }
EventEmitter.prototype.on = function (k, f) { (this._ev[k] = this._ev[k] || []).push(f); return this; };
EventEmitter.prototype.once = function (k, f) { const g = (...a) => { this.off(k, g); f(...a); }; return this.on(k, g); };
EventEmitter.prototype.off = function (k, f) { this._ev[k] = (this._ev[k] || []).filter(x => x !== f); return this; };
EventEmitter.prototype.removeAllListeners = function (k) { if (k) delete this._ev[k]; else this._ev = {}; return this; };
EventEmitter.prototype.emit = function (k, ...a) { (this._ev[k] || []).slice().forEach(f => { try { f(...a); } catch (e) { console.error(e); } }); return this; };
module.exports = EventEmitter;
module.exports.EventEmitter = EventEmitter;
`;

const parts = [];
parts.push(`'use strict';\n// SRK Live — motor compartido (generado por tools/build-phone.mjs; no se edita a mano).\n(function () {\nconst mods = {}, cache = {};\nfunction req(name) {\n  const key = String(name).replace(/^\\.\\//, '').replace(/\\.js$/, '');\n  if (cache[key]) return cache[key].exports;\n  const mk = mods[key];\n  if (!mk) throw new Error('módulo desconocido: ' + name);\n  const m = { exports: {} };\n  cache[key] = m;\n  mk(m, m.exports, req);\n  return m.exports;\n}`);
parts.push(`mods['events'] = function (module, exports, require) {${EVENTS}};`);
for (const name of MODS) {
  const src = readFileSync(join(CORE, name + '.js'), 'utf8');
  parts.push(`mods[${JSON.stringify(name)}] = function (module, exports, require) {\n${src}\n};`);
}
parts.push(`const api = { require: req };
for (const n of ${JSON.stringify(MODS)}) Object.assign(api, {}, { [n]: req(n) });
Object.assign(api, req('event'), req('formats'), req('i18n'));
if (typeof window !== 'undefined') window.SRK = api;
if (typeof module !== 'undefined') module.exports = api;
})();`);

mkdirSync(join(ROOT, 'phone'), { recursive: true });
// pantallas de resistencia y colores: los mismos ficheros que el ordenador y el box por QR
const SRC = join(ROOT, 'app', 'src');
writeFileSync(join(ROOT, 'phone', 'shared.css'), '/* generado por tools/build-phone.mjs: no se edita a mano */\n' + ['ui/theme.css', 'ui/endurance.css', 'box/box.css'].map(f => readFileSync(join(SRC, f), 'utf8')).join('\n').replace(/@font-face \{[^}]*\}\s*/g, ''));
copyFileSync(join(SRC, 'box', 'box.js'), join(ROOT, 'phone', 'box.js'));
writeFileSync(join(ROOT, 'phone', 'core.js'), parts.join('\n'));
copyFileSync(join(ROOT, 'app', 'data', 'ranking_base.json'), join(ROOT, 'phone', 'ranking_base.json'));
copyFileSync(join(ROOT, 'app', 'data', 'cloud.json'), join(ROOT, 'phone', 'cloud.json'));
copyFileSync(join(ROOT, 'app', 'VERSION'), join(ROOT, 'phone', 'VERSION'));
console.log('· phone/core.js', (readFileSync(join(ROOT, 'phone', 'core.js')).length / 1024).toFixed(0) + ' KB');
