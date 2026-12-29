// Arranca la app, lanza la demo y guarda capturas
const { app, BrowserWindow } = require('electron');
const path = require('path'); const fs = require('fs');
const out = process.env.SHOT_DIR || '/tmp/shots';
fs.mkdirSync(out, { recursive: true });
if (process.env.SRK_DEMO === 'off') delete process.env.SRK_DEMO; else process.env.SRK_DEMO = process.env.SRK_DEMO || '0';
require('../src/main.js');
app.on('browser-window-created', (e, w) => {
  w.webContents.on('console-message', (ev, level, msg, line, src) => { if (level >= 2) console.log('CONSOLE', level, msg, src + ':' + line); });
  w.webContents.on('did-finish-load', async () => {
    if (process.env.SHOT_SIZE) { const [a, b] = process.env.SHOT_SIZE.split('x').map(Number); w.unmaximize(); w.setContentSize(a, b); await new Promise(r => setTimeout(r, 400)); }
    const times = (process.env.SHOT_TIMES || '4000').split(',').map(Number);
    let t0 = 0;
    for (const [i, t] of times.entries()) {
      await new Promise(r => setTimeout(r, t - t0)); t0 = t;
      if (process.env.SHOT_JS) { const r = await w.webContents.executeJavaScript(process.env.SHOT_JS.split('||')[i] || '0').catch(e => 'js err ' + e.message); console.log('JS:', r); }
      await new Promise(r => setTimeout(r, 900));
      const img = await w.webContents.capturePage();
      fs.writeFileSync(path.join(out, `shot${i}.png`), img.toPNG());
      console.log('shot', i);
    }
    app.quit();
  });
});
