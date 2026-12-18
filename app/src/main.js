'use strict';
// Arranque. Esta parte casi nunca cambia: solo decide qué carpeta de la app se carga —la que vino dentro
// del programa o una actualización firmada que ya esté comprobada— y le pasa el mando a src/boot.js.
const { app } = require('electron');
const path = require('path');
const fs = require('fs');

// El nombre va antes que nada: decide la carpeta de datos (y así es la misma corriendo desde el código
// o desde el programa instalado).
app.setName('SRK Live');

const BUNDLED = path.join(__dirname, '..');
const VERSION = (() => { try { return fs.readFileSync(path.join(BUNDLED, 'VERSION'), 'utf8').trim(); } catch (e) { return '0.0.0'; } })();

process.env.SRK_BUNDLED = BUNDLED;   // para que una actualización encuentre las librerías del programa

let pick = { dir: BUNDLED, version: VERSION, source: 'bundled' };
try {
  const { Updater } = require(path.join(BUNDLED, 'src', 'core', 'updater.js'));
  pick = Updater.resolveAppDir(BUNDLED, app.getPath('userData'), VERSION);
} catch (e) { console.error('actualizaciones:', e.message); }

let boot;
try {
  boot = require(path.join(pick.dir, 'src', 'boot.js'));
} catch (e) {
  console.error('la actualización no arranca, se usa la versión del programa:', e.message);
  pick = { dir: BUNDLED, version: VERSION, source: 'bundled' };
  boot = require(path.join(BUNDLED, 'src', 'boot.js'));
}
boot({ appDir: pick.dir, bundledDir: BUNDLED, version: pick.version, bundledVersion: VERSION, source: pick.source });
