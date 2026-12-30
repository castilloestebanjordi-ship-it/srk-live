'use strict';
// Proceso principal de SRK Live. src/main.js solo elige qué carpeta cargar (la del programa o una
// actualización firmada) y llama aquí. Así una actualización puede cambiar toda la app sin reinstalar nada.
const { app, BrowserWindow, ipcMain, shell, dialog, Menu, nativeImage, powerSaveBlocker, Notification } = require('electron');
const path = require('path');
const fs = require('fs');

module.exports = function boot(ctx) {
  const APPDIR = ctx.appDir;                       // carpeta con src/, assets/, data/ (puede ser una actualización)
  const BUNDLED = ctx.bundledDir;                  // la que vino dentro del programa
  const isMac = process.platform === 'darwin';
  let win = null, liveWin = null, psb = 0;
  const DATA = app.getPath('userData');
  const stateFile = path.join(DATA, 'window.json');

  // una sola copia abierta: dos copias grabarían el mismo evento dos veces
  if (!app.requestSingleInstanceLock()) { app.quit(); return; }
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

  const readState = () => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch (e) { return {}; } };
  const saveState = () => {
    if (!win || win.isDestroyed()) return;
    try {
      const b = win.getNormalBounds ? win.getNormalBounds() : win.getBounds();
      fs.writeFileSync(stateFile, JSON.stringify({ bounds: b, max: win.isMaximized(), full: win.isFullScreen() }));
    } catch (e) { /* no pasa nada */ }
  };

  function iconPath() {
    const f = isMac ? 'icon.png' : (process.platform === 'win32' ? 'icon.ico' : 'icon.png');
    const p = path.join(APPDIR, 'assets', f);
    return fs.existsSync(p) ? p : path.join(BUNDLED, 'assets', f);
  }

  function createWindow() {
    const st = readState();
    win = new BrowserWindow(Object.assign({
      width: 1600, height: 950, minWidth: 980, minHeight: 620,
      backgroundColor: '#0d0f12',
      title: 'SRK Live',
      icon: iconPath(),
      show: false,
      titleBarStyle: isMac ? 'hiddenInset' : 'default',
      trafficLightPosition: isMac ? { x: 14, y: 16 } : undefined,
      webPreferences: { nodeIntegration: true, contextIsolation: false, backgroundThrottling: false, spellcheck: false },
    }, st.bounds && st.bounds.width > 600 ? { x: st.bounds.x, y: st.bounds.y, width: st.bounds.width, height: st.bounds.height } : {}));
    win.loadFile(path.join(APPDIR, 'src', 'renderer', 'index.html'));
    win.once('ready-to-show', () => {
      if (st.full) win.setFullScreen(true); else if (st.max !== false && !st.bounds) win.maximize();
      else if (st.max) win.maximize();
      win.show();
    });
    ['resize', 'move', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen'].forEach(ev => win.on(ev, () => clearTimeout(saveState.t) || (saveState.t = setTimeout(saveState, 400))));
    win.on('close', saveState);
    win.on('closed', () => { win = null; });
    win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
    win.webContents.on('before-input-event', (e, input) => {
      if (input.type !== 'keyDown') return;
      if (input.key === 'F11' || (isMac && input.meta && input.control && input.key.toLowerCase() === 'f')) { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
      if (input.key === 'Escape' && win.isFullScreen()) win.setFullScreen(false);
      if (input.key === 'F12' || (input.key.toLowerCase() === 'i' && (input.control || input.meta) && input.shift)) win.webContents.toggleDevTools();
      if (input.key === 'F5' || (input.key.toLowerCase() === 'r' && (input.control || input.meta))) win.webContents.reload();
    });
  }

  function send(ch, ...args) { if (win && !win.isDestroyed()) win.webContents.send(ch, ...args); }

  function buildMenu() {
    if (!isMac) { Menu.setApplicationMenu(null); return; }
    // En Mac hace falta un menú de verdad: sin él no funcionan ⌘C/⌘V, ⌘Q ni pantalla completa.
    const tpl = [
      { label: 'SRK Live', submenu: [
        { label: 'Acerca de SRK Live', click: () => app.showAboutPanel() },
        { label: 'Buscar actualizaciones…', click: () => send('menu', 'update') },
        { type: 'separator' },
        { label: 'Ajustes…', accelerator: 'Cmd+,', click: () => send('menu', 'settings') },
        { type: 'separator' },
        { role: 'hide', label: 'Ocultar SRK Live' }, { role: 'hideOthers', label: 'Ocultar los demás' }, { role: 'unhide', label: 'Mostrar todo' },
        { type: 'separator' },
        { role: 'quit', label: 'Salir de SRK Live' },
      ] },
      { label: 'Evento', submenu: [
        { label: 'Circuitos…', click: () => send('menu', 'circuits') },
        { label: 'Evento…', click: () => send('menu', 'event') },
        { label: 'Clasificación de Cataluña…', click: () => send('menu', 'ranking') },
        { label: 'Demo y repeticiones…', click: () => send('menu', 'demo') },
        { type: 'separator' },
        { label: 'Volver al directo', accelerator: 'Cmd+L', click: () => send('menu', 'live') },
        { label: 'Exportar resultados (CSV)', click: () => send('menu', 'csv') },
        { label: 'Informe del evento (HTML)', click: () => send('menu', 'report') },
      ] },
      { role: 'editMenu', label: 'Edición' },
      { label: 'Ver', submenu: [
        { label: 'Pantalla completa', accelerator: 'Cmd+Ctrl+F', click: () => win && win.setFullScreen(!win.isFullScreen()) },
        { label: 'Modo sprint', click: () => send('menu', 'sprint') },
        { label: 'Modo resistencia', click: () => send('menu', 'endurance') },
        { label: 'Tema sol (más contraste)', click: () => send('menu', 'sun') },
        { type: 'separator' },
        { role: 'reload', label: 'Recargar' }, { role: 'toggleDevTools', label: 'Herramientas de desarrollo' },
      ] },
      { role: 'windowMenu', label: 'Ventana' },
      { label: 'Ayuda', submenu: [
        { label: 'Cómo se usa', accelerator: 'Cmd+/', click: () => send('menu', 'help') },
        { label: 'Web oficial del live timing', click: () => send('menu', 'web') },
      ] },
    ];
    Menu.setApplicationMenu(Menu.buildFromTemplate(tpl));
  }

  // ---------- IPC ----------
  ipcMain.on('paths', e => {
    e.returnValue = {
      userData: DATA, downloads: app.getPath('downloads'), appDir: APPDIR, bundledDir: BUNDLED,
      version: ctx.version, bundledVersion: ctx.bundledVersion, source: ctx.source,
      platform: process.platform, electron: process.versions.electron,
    };
  });
  ipcMain.handle('open-path', (e, p) => shell.openPath(p));
  ipcMain.handle('open-external', (e, u) => { if (/^https?:\/\//.test(u)) shell.openExternal(u); return true; });
  ipcMain.handle('pick-file', async (e, opts) => { const r = await dialog.showOpenDialog(win, opts || {}); return r.canceled ? null : r.filePaths[0]; });
  ipcMain.handle('save-file', async (e, opts) => { const r = await dialog.showSaveDialog(win, opts || {}); return r.canceled ? null : r.filePath; });
  ipcMain.handle('fullscreen', (e, v) => { if (!win) return false; if (v === undefined) v = !win.isFullScreen(); win.setFullScreen(v); return v; });
  ipcMain.handle('quit', () => app.quit());
  ipcMain.handle('relaunch', () => { app.relaunch(); app.exit(0); });
  ipcMain.handle('open-web', (e, url) => {
    const w = new BrowserWindow({ width: 1400, height: 900, title: 'Live timing', autoHideMenuBar: true, backgroundColor: '#111' });
    w.loadURL(url); return true;
  });
  ipcMain.handle('notify', (e, title, body) => {
    try { if (Notification.isSupported()) new Notification({ title, body, silent: false }).show(); } catch (err) {}
    return true;
  });
  // que el ordenador no se duerma mientras se sigue un evento en directo
  ipcMain.handle('keep-awake', (e, on) => {
    try {
      if (on && !powerSaveBlocker.isStarted(psb)) psb = powerSaveBlocker.start('prevent-display-sleep');
      if (!on && powerSaveBlocker.isStarted(psb)) powerSaveBlocker.stop(psb);
    } catch (err) {}
    return true;
  });

  // Plan B: leer la web oficial del live timing en una ventana oculta
  ipcMain.handle('apexweb-start', (e, url) => {
    if (liveWin) { try { liveWin.destroy(); } catch (err) {} }
    liveWin = new BrowserWindow({ show: false, width: 1200, height: 800, webPreferences: { preload: path.join(APPDIR, 'src', 'apexPreload.js'), contextIsolation: false, nodeIntegration: false, sandbox: false, backgroundThrottling: false } });
    liveWin.loadURL(url);
    liveWin.webContents.on('did-fail-load', () => setTimeout(() => { if (liveWin && !liveWin.isDestroyed()) liveWin.loadURL(url); }, 10000));
    return true;
  });
  ipcMain.handle('apexweb-stop', () => { if (liveWin) { try { liveWin.destroy(); } catch (err) {} liveWin = null; } return true; });
  ipcMain.on('apexweb-msg', (e, m, ts) => send('apexweb-msg', m, ts));
  ipcMain.on('apexweb-status', (e, s, u) => send('apexweb-status', s, u));

  // ---------- actualizaciones ----------
  const { Updater, readSources } = require(path.join(BUNDLED, 'src', 'core', 'updater.js'));
  // Las dos fuentes (la de cada dueño de la app). Si una actualización trae una lista nueva, manda esa.
  const SOURCES = readSources(APPDIR).length ? readSources(APPDIR) : readSources(BUNDLED);
  const REPO = SOURCES.map(s => s.repo).join(', ');
  const up = new Updater({ sources: SOURCES, dataDir: DATA, version: ctx.version });
  let pending = null;
  ipcMain.handle('update-check', async () => {
    if (!SOURCES.length) return { repo: '', off: true, sources: [] };
    try {
      const info = await up.check();
      pending = info;
      return {
        repo: REPO, version: info.version, current: ctx.version, available: info.available,
        needsInstaller: info.needsInstaller, notes: info.notes, size: info.size,
        from: (info.source && (info.source.name || info.source.repo)) || '',
        checked: info.checked || [], warnings: info.errors || [],
      };
    } catch (e) {
      return { repo: REPO, error: e.message };
    }
  });
  ipcMain.handle('update-install', async () => {
    if (!pending || !pending.available) return { error: 'no hay ninguna actualización comprobada' };
    try {
      const r = await up.install(pending, p => send('update-progress', p));
      return { ok: true, version: r.version };
    } catch (e) { return { error: e.message }; }
  });

  app.whenReady().then(() => {
    app.setName('SRK Live');
    try {
      app.setAboutPanelOptions({
        applicationName: 'SRK Live',
        applicationVersion: ctx.version,
        version: 'Electron ' + process.versions.electron,
        copyright: 'SRK Live · Soul Racing Kart · Jordi Castillo Esteban',
        iconPath: iconPath(),
      });
    } catch (e) {}
    if (isMac) { try { app.dock.setIcon(nativeImage.createFromPath(iconPath())); } catch (e) {} }
    buildMenu();
    createWindow();
    app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
  });
  app.on('window-all-closed', () => { if (!isMac) app.quit(); });
  app.on('before-quit', saveState);
};
