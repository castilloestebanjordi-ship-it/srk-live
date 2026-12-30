'use strict';
// Interfaz de SRK Live. Todo el cálculo está en src/core; aquí solo se pinta y se recogen los ajustes.
const { ipcRenderer } = require('electron');
const fs = require('fs');
const path = require('path');
// Esto va antes que el resto: si la app corre desde una actualización, las librerías siguen estando
// en la carpeta del programa instalado y hay que saber dónde está.
const P = ipcRenderer.sendSync('paths');
if (P.bundledDir) process.env.SRK_BUNDLED = P.bundledDir;
const { CloudRanking } = require('../core/cloud');
const ST = require('../core/steady');
const { parseLiveUrl } = require('../core/apexurl');
const { EventController } = require('../core/event');
const { EnduranceController } = require('../core/enduranceLive');
const EUI = require('./endurance-ui');
const V = require('../core/endView');
const { BoxServer, addresses } = require('../core/boxServer');
const qrcode = require('../core/qrcode');
const { ApexClient } = require('../core/apexClient');
const { FORMATS, sessionLabel, formatsOf, fmtName } = require('../core/formats');
const TH = require('../core/themes');
const { buildEvent } = require('../core/sim');
const { driverKey, titleCase } = require('../core/names');
const { t, setLang, lang, LANGS } = require('../core/i18n');
const { fmtLap } = require('../core/parse');

const DATA = P.userData;
const dirs = { rec: path.join(DATA, 'recordings'), img: path.join(DATA, 'images'), exp: path.join(P.downloads, 'SRK Live') };
Object.values(dirs).forEach(d => { try { fs.mkdirSync(d, { recursive: true }); } catch (e) {} });
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const asset = f => path.join(P.appDir, 'assets', f);
if (P.platform === 'darwin') document.body.classList.add('mac');

// ---------- ajustes guardados ----------
function readJSON(f, def) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return def; } }
function writeJSON(f, v) { try { fs.writeFileSync(f + '.tmp', JSON.stringify(v, null, 1)); fs.renameSync(f + '.tmp', f); } catch (e) { console.error('no se pudo guardar', f, e.message); } }
const CFG_F = path.join(DATA, 'config.json');
const DEFAULT_CIRCUITS = [
  { id: 'osona', name: "Circuit d'Osona", url: 'https://live.apex-timing.com/circuitosona/', image: '@osona_track.png', format: 'osona_sprint' },
  { id: 'vendrell', name: 'Karting Vendrell', url: 'https://live.apex-timing.com/karting-vendrell/', image: '', format: 'osona_sprint' },
];
let saveCfgLater = false, boxSrv = null;
let cfg = Object.assign({
  circuits: DEFAULT_CIRCUITS, circuitId: 'osona', myName: 'Jordi Castillo Esteban', format: 'osona_sprint',
  myKarts: { Q: '', F1: '', F2: '' }, autoConnect: true,
  lang: null, look: 'dark', notify: true, endAl: {}, endSound: true, boxOn: false, keepAwake: true, autoUpdate: true, helpSeen: false,
}, readJSON(CFG_F, {}));
// La primera vez se usa el idioma del ordenador: castellano, català o english (se puede cambiar en Ajustes).
if (process.env.SRK_LANG) cfg.lang = process.env.SRK_LANG;
if (!cfg.lang) {
  const sys = (navigator.language || 'es').toLowerCase();
  cfg.lang = sys.startsWith('ca') ? 'ca' : sys.startsWith('es') ? 'es' : sys.startsWith('en') ? 'en' : 'es';
  saveCfgLater = true;
}
if (!Array.isArray(cfg.circuits) || !cfg.circuits.length) cfg.circuits = DEFAULT_CIRCUITS;
const saveCfg = () => writeJSON(CFG_F, cfg);
function applyLook() { const id = TH.applyTheme(document.body, cfg.look, cfg.cvd); document.querySelector('.logo').src = asset(TH.isLight(id) ? 'srk_logo.png' : 'srk_logo_dark.png').replace(/^/, 'file:///').replace(/\\/g, '/').replace(/^file:\/{4,}/, 'file:///'); if (boxSrv) boxSrv.hello(); }
// Clasificación común: la que trae la app más todas las carreras que han mandado las demás copias (core/cloud.js).
const RK_BASE = readJSON(path.join(P.appDir, 'data', 'ranking_base.json')) || readJSON(path.join(P.bundledDir, 'data', 'ranking_base.json'));
const CLOUD_F = path.join(DATA, 'clasificacion.json');
const cloudCfg = readJSON(path.join(P.appDir, 'data', 'cloud.json'), {}) || {};
const cloud = new CloudRanking({ url: process.env.SRK_CLOUD || cloudCfg.url, base: RK_BASE || { events: {}, pilots: [] }, share: cfg.share !== false, ver: P.version, fetch: (u, o) => fetch(u, o), load: () => readJSON(CLOUD_F, null), save: st => writeJSON(CLOUD_F, st) });
cloud.restore(readJSON(CLOUD_F, null));
let ranking = cloud.ranking();
cloud.on('change', () => { ranking = cloud.ranking(); if (ctl && !ctl.endurance) ctl.rkNow = ranking; dirty = true; paintCloud(); });
cloud.on('sync', () => { dirty = true; paintCloud(); });
setLang(cfg.lang);
if (saveCfgLater) saveCfg();
applyLook();
document.documentElement.lang = lang();

// ---------- estado ----------
let eventNow = null, ctl = null, client = null, mode = 'idle', status = 'idle', recFile = null, playTimer = null, dirty = true, lastMsgAt = 0;
let replayManual = [], simNow = 0, audio = null, demoEnd = null;
let recStream = null, dismissed = new Set(), notified = new Set(), upd = null, updBusy = false;
const circuit = () => cfg.circuits.find(c => c.id === cfg.circuitId) || cfg.circuits[0];
const today = () => new Date().toISOString().slice(0, 10);
const formatAvailable = () => (FORMATS.find(f => f.id === cfg.format) || {}).available;
const isEndurance = () => cfg.format === 'resistencia';
const cfgEnd = () => (cfg.end = cfg.end || JSON.parse(JSON.stringify(EUI.DEFAULTS)));

// en la demo, la carrera inventada trae su propia configuración: la tuya no se toca
const endNow = () => mode === 'demo' && demoEnd ? demoEnd : cfgEnd();
function newController() {
  document.body.classList.toggle('mode-end', isEndurance());
  if (isEndurance()) {
    const e = endNow();
    ctl = new EnduranceController({ myTeams: e.myTeams, rivals: e.rivals, engine: EUI.engineOpts(e) });
    ctl.endurance = true;
    ctl.on('session', () => { dirty = true; });
    dirty = true;
    return;
  }
  // el evento de hoy no se usa para juzgarse a sí mismo: el cálculo parte de la clasificación de antes de empezar
  ctl = new EventController(cloud.ranking(eventNow), { myName: cfg.myName, format: cfg.format, myKarts: cfg.myKarts });
  ctl.rkNow = ranking;
  ctl.on('session', () => { dirty = true; setTimeout(shareNow, 1500); });
  ctl.on('alert', () => { dirty = true; });
  dirty = true;
}

// ---------- conexión en directo ----------
class WebClient extends require('events') {       // plan B: la web oficial en una ventana oculta
  constructor(url) { super(); this.url = url; this.status = 'idle'; }
  start() {
    this._m = (e, m, ts) => this.emit('message', m, ts);
    this._s = (e, st) => { this.status = st; this.emit('status', st); };
    ipcRenderer.on('apexweb-msg', this._m); ipcRenderer.on('apexweb-status', this._s);
    this.status = 'connecting'; this.emit('status', 'connecting');
    ipcRenderer.invoke('apexweb-start', this.url);
  }
  stop() { ipcRenderer.removeListener('apexweb-msg', this._m); ipcRenderer.removeListener('apexweb-status', this._s); ipcRenderer.invoke('apexweb-stop'); }
}
let fallbackTimer = null;
function stopAll() {
  clearTimeout(fallbackTimer);
  if (client) { const c0 = client; client = null; c0.stop(); }
  if (playTimer) { clearTimeout(playTimer); playTimer = null; }
  if (recStream) { try { recStream.end(); } catch (e) {} recStream = null; }
  ipcRenderer.invoke('keep-awake', false);
}
function connectLive() {
  stopAll(); mode = 'live'; demoEnd = null; const c = circuit(); eventNow = eventId(today(), c); newController();
  recFile = path.join(dirs.rec, `${today()}_${c.id}.jsonl`);
  if (fs.existsSync(recFile)) {   // la app se cerró a mitad de evento: se recupera lo de hoy
    const lines = fs.readFileSync(recFile, 'utf8').split('\n').filter(Boolean);
    if (ctl.endurance) ctl.recovering(true);
    for (const l of lines) { try { const [ts, m] = JSON.parse(l); ctl.feed(m, ts); } catch (e) {} }
    if (lines.length) toast(t('recovered', { n: lines.length }));
    const ov = (cfg.overrides || {})[path.basename(recFile)] || {};
    for (const [k, p] of Object.entries(ov)) ctl.setSessionOverride(k, p);
    if (ctl.endurance) { ctl.applyManual(((cfg.endManual || {})[path.basename(recFile)]) || []); ctl.recovering(false); }
  }
  recStream = fs.createWriteStream(recFile, { flags: 'a' });
  recStream.on('error', e => console.error('grabación:', e.message));
  if (cfg.keepAwake) ipcRenderer.invoke('keep-awake', true);
  const attach = cl => {
    cl.on('status', s => { if (cl !== client) return; status = s; dirty = true; });
    cl.on('message', (m, ts) => {
      if (cl !== client) return;
      lastMsgAt = ts;
      if (m.trim() && recStream) recStream.write(JSON.stringify([ts, m]) + '\n');
      ctl.feed(m, ts); dirty = true;
    });
    cl.start();
  };
  if (cfg.connMode === 'web') { client = new WebClient(c.url); client.kind = 'web'; attach(client); }
  else {
    client = new ApexClient(c.url); client.kind = 'ws'; client.busy = sessionOn; attach(client);
    fallbackTimer = setTimeout(() => {
      if (client && client.kind === 'ws' && client.status !== 'connected') {
        client.stop(); client = new WebClient(c.url); client.kind = 'web'; attach(client); toast(t('fallback_web'), 6000);
      }
    }, 25000);
  }
  dirty = true;
}

// ¿Hay una sesión en marcha? (entonces el live timing tiene que estar mandando datos)
function sessionOn() { return !!ctl && ctl.apex.mode !== 'n' && ctl.apex.light === 'lg' && !(ctl.endurance && ctl._raceOver(Date.now())); }
const staleSec = () => mode === 'live' && lastMsgAt && sessionOn() ? (Date.now() - lastMsgAt) / 1000 : 0;

// ---------- la clasificación común ----------
const slugOf = c => { const p = parseLiveUrl(c.url); return p ? p.slug : ''; };
const eventId = (d, c) => 'ev_' + d + '_' + slugOf(c);
// Al acabar cada sesión se apunta y se manda sola. La que aún corre se salta; con la bandera a cuadros y un minuto
// sin vueltas ya está cerrada.
function shareNow() {
  // lo grabado en modo resistencia no es para esta clasificación: se apunta para no repasarlo luego
  if (mode === 'live' && ctl && ctl.endurance && recFile) { const f = path.basename(recFile); if (cloud.st.done[f] !== -1) { cloud.st.done[f] = -1; cloud._save(); } return; }
  if (mode !== 'live' || !ctl || ctl.endurance) return;
  const cur = ctl.model.sessions[ctl.current], over = cur && cur.finished && Date.now() - lastMsgAt > 0 && Date.now() - Math.max(0, ...cur.laps.slice(-5).map(l => l.ts || 0)) > 60e3;
  if (cloud.addEvent(ctl.model, slugOf(circuit()), over ? null : ctl.current)) cloud.sync();
}
// Carreras grabadas en este ordenador que no llegaron a salir (se cerró la app, no había red…): se repasan al abrir
async function shareRecordings() {
  let fsn = []; try { fsn = fs.readdirSync(dirs.rec).filter(f => /^\d{4}-\d\d-\d\d_.+\.jsonl$/.test(f)).sort().reverse(); } catch (e) {}
  const from = new Date(Date.now() - 45 * 864e5).toISOString().slice(0, 10); let n = 0;
  for (const f of fsn) {
    if (f.slice(0, 10) < from || (recFile && path.basename(recFile) === f)) continue;
    const p = path.join(dirs.rec, f), c = cfg.circuits.find(x => x.id === f.slice(11, -6)); let size = 0; try { size = fs.statSync(p).size; } catch (e) {}
    if (!c || !size || cloud.st.done[f] === size || cloud.st.done[f] === -1) continue;
    await new Promise(r => setTimeout(r, 400));
    try {
      const x = new EventController(cloud.ranking(eventId(f.slice(0, 10), c)), { myName: cfg.myName, format: 'osona_sprint' });
      for (const l of fs.readFileSync(p, 'utf8').split('\n')) { if (!l) continue; try { const [ts, m] = JSON.parse(l); x.feed(m, ts); } catch (e) {} }
      for (const [k, q] of Object.entries((cfg.overrides || {})[f] || {})) x.setSessionOverride(k, q);
      n += cloud.addEvent(x.model, slugOf(c), null);
    } catch (e) { console.error('grabación', f, e.message); }
    cloud.st.done[f] = size;
  }
  if (fsn.length) cloud._save();
  if (n) cloud.sync();
}
function cloudText() {
  const s = cloud.status(), ago = s.last ? Math.round((Date.now() - s.last) / 60000) : null;
  if (!s.on) return s.pending ? t('cl_off_n', { n: s.pending }) : t('cl_off');
  if (s.error) return (s.last ? t('cl_err', { t: new Date(s.last).toLocaleString(lang(), { dateStyle: 'short', timeStyle: 'short' }) }) : t('cl_err0')) + (s.pending ? ' ' + t('cl_pending', { n: s.pending }) : '');
  if (ago == null) return t('cl_wait');
  return (ago < 1 ? t('cl_now') : t('cl_ago', { n: ago })) + (s.pending ? ' ' + t('cl_pending', { n: s.pending }) : '');
}
function paintCloud() { const el = $('#cloudTxt'); if (el) el.textContent = cloudText(); }

// ---------- cambiar de modo desde la cabecera ----------
let lastDemo = null, replayFile = null;
function setMode(m) {
  if ((m === 'endurance') === isEndurance()) return;
  cfg.fmtOf = cfg.fmtOf || {}; cfg.fmtOf[isEndurance() ? 'endurance' : 'sprint'] = cfg.format;
  cfg.format = cfg.fmtOf[m] || (m === 'endurance' ? 'resistencia' : 'osona_sprint'); saveCfg(); closeModal();
  if (mode === 'live') connectLive();
  else if (mode === 'demo' && lastDemo) startDemo(lastDemo[0]);
  else if (mode === 'replay' && replayFile) startReplay(replayFile[0], 0);
  else { stopAll(); mode = 'idle'; demoEnd = null; newController(); }
  paintMode(); render();
}
function paintMode() { const E = isEndurance(); $('#mSprint').classList.toggle('on', !E); $('#mEnd').classList.toggle('on', E); $('#mSprint').setAttribute('aria-pressed', !E); $('#mEnd').setAttribute('aria-pressed', E); }
$('#modes').onclick = e => { const b = e.target.closest('[data-mode]'); if (b) setMode(b.dataset.mode); };

// ---------- demo y repeticiones ----------
// en una repetición manda el circuito que se grabó, no el elegido ahora
const circuitName = () => { const k = mode === 'replay' && ctl && ctl.apex && String(ctl.apex.track || '').replace(/\s*\(.*?\)\s*$/, '').trim(); return k ? titleCase(k) : circuit().name; };
// base: lo que hay que sumar a la hora de los mensajes (las grabaciones ya la llevan de verdad)
function playMessages(msgs, speed, label, upto, base) {
  stopAll(); mode = label === 'demo' ? 'demo' : 'replay'; if (mode !== 'demo') { demoEnd = null; lastDemo = null; } else { eventNow = null; replayFile = null; } newController(); status = label || 'demo';
  base = base == null ? 1e12 : base;
  const at = k => base + msgs[k][0] * 1000;
  let i = 0;
  if (upto) { const T = msgs[0][0] + (msgs[msgs.length - 1][0] - msgs[0][0]) * upto; if (ctl.endurance) ctl.recovering(true); for (; i < msgs.length && msgs[i][0] < T; i++) ctl.feed(msgs[i][1], at(i)); if (ctl.endurance) ctl.recovering(false); }
  const t0 = msgs.length ? msgs[Math.min(i, msgs.length - 1)][0] : 0, start = Date.now();
  const step = () => {
    const now = Date.now();
    while (i < msgs.length && (speed === 0 || (msgs[i][0] - t0) * 1000 / speed <= now - start)) { ctl.feed(msgs[i][1], at(i)); i++; }
    simNow = i < msgs.length ? base + (t0 + (now - start) / 1000 * speed) * 1000 : at(msgs.length - 1);
    dirty = true;
    if (i < msgs.length) playTimer = setTimeout(step, 120); else { status = mode === 'replay' ? 'replay-end' : 'demo-end'; dirty = true; }
  };
  step();
}
// Resistencia inventada de 4 horas; empieza a mitad de carrera, con las columnas ya apuntadas
function startEndDemo(speed, upto) {
  const { buildEndurance } = require('../core/endmsgs');
  const d = buildEndurance({ seed: 1 + Math.floor(Math.random() * 500) }), c = d.cfg;
  demoEnd = Object.assign({}, EUI.DEFAULTS, { nKarts: c.nKarts, cols: c.cols, rows: c.rows, pitMin: c.pitMin, stintMinMin: c.stintMin, stintMaxMin: c.stintMax, stops: c.stops, myTeams: [d.teams[0].id], rivals: [d.teams[2].id, d.teams[4].id], eqOn: true, tab: 'table' });
  playMessages(d.msgs.map(([ts, m]) => [ts / 1000, m]), speed, 'demo', upto == null ? 0.62 : upto, Date.now() - d.t0 - 2.4 * 3600e3);
  const n = {}, id = {}; d.teams.forEach(x => { id[x.simId] = x.id; });
  const known = d.sim.ev.filter(e => e.type === 'pitIn').map(e => ({ team: id[e.team], stopNo: n[e.team] = (n[e.team] || 0) + 1, col: e.col }));
  for (const k of known) if (ctl.engine.teams[k.team] && k.stopNo <= ctl.engine.teams[k.team].stops) ctl.apply({ type: 'column', v: k });
  const log = ctl.engine.stopLog(1); for (const l of log) ctl.apply({ type: 'column', v: { team: l.team, stopNo: l.stopNo, col: null } });
  dirty = true;
}
function startDemo(speed, upto) {
  lastDemo = [speed];
  if (isEndurance()) return startEndDemo(speed, upto);
  const ps = ranking.data.pilots, me = driverKey(cfg.myName);
  const j = Math.max(0, ps.findIndex(p => p.key === me));
  const pick = ps.slice(Math.max(0, j - 18), j + 12).map(p => ({ name: p.piloto, lvl: p.lvl - ps[0].lvl }));
  if (!pick.find(p => driverKey(p.name) === me)) pick.push({ name: cfg.myName, lvl: 0.9 });
  playMessages(buildEvent(pick, { seed: Math.floor(Math.random() * 1e6) }).msgs, speed, 'demo', upto);
}
function startReplay(file, speed) {
  const msgs = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean)
    .map(l => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean)
    .map(([ts, m]) => [ts / 1000, m]);
  const m = path.basename(file).match(/^(\d{4}-\d\d-\d\d)_(.+)\.jsonl$/), cc = m && cfg.circuits.find(c => c.id === m[2]); eventNow = m && cc ? eventId(m[1], cc) : null;
  replayFile = [file, speed];
  if (msgs.length) playMessages(msgs, speed, 'replay', 0, 0);
  if (ctl && ctl.endurance) replayManual = ((cfg.endManual || {})[path.basename(file)] || []).slice();
}

// ---------- formato ----------
const n2 = (v, d = 3) => (v == null || isNaN(v)) ? '—' : v.toFixed(d).replace('.', lang() === 'en' ? '.' : ',');
const sgn = (v, d = 3) => (v == null || isNaN(v)) ? '—' : (Math.abs(v) < 0.0005 ? '±0' + (lang() === 'en' ? '.' : ',') + '0'.repeat(d) : (v < 0 ? '−' : '+') + Math.abs(v).toFixed(d).replace('.', lang() === 'en' ? '.' : ','));
const lapStr = x => fmtLap(x);
const prettyName = s => titleCase(String(s || '').trim());
function toast(x, ms) { const el = $('#toast'); el.textContent = x; el.classList.remove('hidden'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.add('hidden'), ms || 3500); }

// ---------- textos fijos ----------
function applyStatic() {
  const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
  set('#navCircuit', t('nav_circuit')); set('#navEvent', t('nav_event')); set('#navRanking', t('nav_ranking'));
  set('#mSprint', t('mode_sprint')); set('#mEnd', t('mode_end')); paintMode();
  const kb = document.querySelectorAll('#kartSort button'); kb[0].textContent = t('ks_num'); kb[1].textContent = t('ks_pace');
  set('#navDemo', t('nav_demo')); $('#btnWeb').title = t('nav_web'); set('#navBox', t('qr_nav'));
  $('#navSettings').title = t('nav_settings'); $('#navHelp').title = t('nav_help'); $('#btnFull').title = t('nav_full');
  set('#kartsTitle', t('karts_title')); $('#kartsTitle').title = t('karts_legend').replace(/<[^>]*>/g, '');
  set('#distTitle', t('where_finish')); set('#gsTitle', t('gold_silver')); set('#ptsTitle', t('event_points')); set('#myKartsTitle', t('your_karts'));
  set('#chaseTitle', t('chase_title')); set('#liveTitle', t('live_title')); set('#sessionsTitle', t('sessions_title')); set('#sessionsSub', t('click_fix'));
  set('#thPos', t('th_pos')); set('#thKart', t('th_kart')); set('#thDriver', t('th_driver'));
  set('#thLast', t('th_last')); set('#thBest', t('th_best')); set('#thLaps', t('th_laps'));
  document.documentElement.lang = lang();
}

// ---------- pintar ----------
// Dos ritmos: lo que es un dato (tiempos, reloj, avisos) sale al momento; lo que es un cálculo (karts, posición
// esperada, previsión) se repinta cada 4 segundos, para poder leerlo sin que baile. Lo que tocas tú, al instante.
let slowAt = 0, slowKey = '';
function render(auto) {
  if (!ctl) return;
  paintStale();
  const k = ctl.endurance ? 'e' + (ctl.cur ? ctl.cur.key || ctl.cur.kind : '') : 's' + ctl.current + ctl.model.order.length, slow = auto !== true || k !== slowKey || Date.now() - slowAt >= 4000;
  if (slow) { slowAt = Date.now(); slowKey = k; }
  if (ctl.endurance) return renderEnd(slow);
  const v = ctl.view();
  renderHeader(v); renderAlerts(v); renderLive(v);
  if (slow) { renderKarts(v); renderFocus(v); renderChase(v); renderSectors(v); renderSessions(v); } else dirty = true;
}
// Casillas fijas para los avisos: uno nuevo ocupa un hueco libre o el del más viejo; los demás no se mueven
const slotMem = [null, null, null, null, null];
function slotAlerts(list) {
  ST.slots(slotMem, list);
  V.patch($('#alerts'), slotMem.map(a => a ? `<div class="alert k-${esc(a.kind)}" data-id="${esc(a.id)}" title="${esc(a.text)}"><span class="tx">${esc(a.text)}</span><span class="x">✕</span></div>` : '<div class="alert void"></div>').join(''));
}
function paintStale() {
  const x = staleSec(), el = $('#stale');
  el.classList.toggle('hidden', x < 25); if (x >= 25) el.textContent = t('end_stale', { t: V.mmss(x) });
}
// ---------- modo resistencia ----------
const wetMode = () => { const w = ctl.engine.manual.wet; return w.length ? w[w.length - 1].mode : 'auto'; };
function endSnap() {
  const now = mode === 'live' ? Date.now() : simNow || undefined, v = ctl.view(now), e = endNow(), c = circuit();
  return V.snapshot(v, { now: now || 0, myTeams: e.myTeams, rivals: e.rivals, colNames: e.colNames, eqOn: e.eqOn, wetMode: wetMode(), status, circuit: mode === 'demo' ? t('demo_endur') : circuitName(),
    title: v.cur ? [ctl.apex.titles.title1, v.cur.label || t({ practice: 'end_kind_practice', qualy: 'end_kind_qualy', race: 'end_kind_race' }[v.cur.kind])].filter(Boolean).join(' · ') : '' });
}
function renderEnd(slow) {
  while (replayManual.length) { const m = replayManual[0], tm = m.v && m.v.team != null && ctl.engine.teams[m.v.team]; if (m.type !== 'wet' && !(tm && tm.stops >= m.v.stopNo)) break; ctl.applyManual([replayManual.shift()]); }
  const S = endSnap(), e = endNow();
  $('#meName').textContent = prettyName(cfg.myName);
  V.patch($('#meRank'), e.myTeams && e.myTeams.length ? t('end_my_teams', { list: esc(e.myTeams.join(', ')) }) : t('end_no_teams'));
  $('#circuitName').textContent = S.circuit;
  $('#sessTitle').textContent = S.title || (mode === 'live' ? t('waiting_session') : t('choose_circuit'));
  const chip = $('#statusChip'), map = { connected: [t('st_live'), 'live'], connecting: [t('st_connecting'), 'wait'], resolving: [t('st_connecting'), 'wait'], reconnecting: [t('st_reconnecting'), 'wait'], demo: [t('st_demo'), 'demo'], replay: [t('st_replay'), 'demo'], 'demo-end': [t('st_demo_end'), 'demo'], 'replay-end': [t('st_replay_end'), 'demo'] };
  const [txt, cls] = map[status] || [t('st_offline'), '']; chip.textContent = txt; chip.className = 'chip ' + cls;
  $('#sessFlag').className = 'flag ' + ({ lg: 'green', ly: 'yellow', lr: 'red', lf: 'chequered' }[ctl.apex.light] || '');
  $('#calibChip').classList.add('hidden');
  S.alerts = (ctl.alerts || []).filter(alertOn).slice(0, 8).map(a => ({ id: a.id, kind: a.kind, type: a.type, ts: a.ts, text: V.alertText(a, e.colNames) }));
  endAlerts(S);
  EUI.renderEndurance(S, { $, end: e, slow });
  if (boxSrv && boxSrv.running) boxSrv.push(S);
  $('#navBox').classList.toggle('on', !!(boxSrv && boxSrv.count()));
}
const alertOn = a => cfg.endAl[EUI.groupOf(a.type)] !== false;
function endAlerts(S) {
  const list = S.alerts.filter(a => !dismissed.has(a.id) && (!S.now || S.now - a.ts < 15 * 60e3)).slice(0, 5);
  slotAlerts(list);
  const fresh = S.alerts.filter(a => !notified.has(a.id)); fresh.forEach(a => notified.add(a.id));
  const now = fresh.filter(a => !S.now || S.now - a.ts < 20000 * (mode === 'live' ? 1 : 60));
  if (!now.length) return;
  if (cfg.endSound) beep(now.find(a => a.kind === 'good') ? 'good' : now[0].kind);
  if (cfg.notify && mode === 'live') ipcRenderer.invoke('notify', 'SRK Live', now[0].text);
}
// Avisos con sonido: dos notas que suben = bueno, que bajan = malo, repetida = atención
function beep(kind) {
  try {
    audio = audio || new AudioContext(); if (audio.state === 'suspended') audio.resume();
    let at = audio.currentTime + 0.02;
    for (const f of { good: [660, 880], bad: [440, 330], warn: [740, 740] }[kind] || [587]) {
      const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.28, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.2);
      o.connect(g).connect(audio.destination); o.start(at); o.stop(at + 0.22); at += 0.2;
    }
  } catch (e) {}
}
// Un dato puesto a mano, desde aquí o desde un móvil: se aplica y se guarda con la grabación de hoy
function endApply(m) {
  if (!ctl || !ctl.endurance) return null;
  if (m.type === 'wet' && mode !== 'live') m.v.ts = simNow || Date.now();
  const r = ctl.apply(m); if (!r) return null;
  if (mode === 'live' && recFile) {
    cfg.endManual = cfg.endManual || {}; const f = path.basename(recFile);
    cfg.endManual[f] = (cfg.endManual[f] || []).filter(x => !(x.type === r.type && r.type !== 'wet' && x.v.team === r.v.team && x.v.stopNo === r.v.stopNo)).concat([{ type: r.type, v: r.v }]);
    const ks = Object.keys(cfg.endManual).sort(); while (ks.length > 12) delete cfg.endManual[ks.shift()];
    saveCfg();
  }
  dirty = true; return r;
}
document.addEventListener('click', ev => {
  const hit = q => ev.target.closest(q);
  if (hit('#endSetupBtn')) return MODALS.event();
  if (!ctl || !ctl.endurance) return;
  const e = endNow(), keep = () => { if (e === cfg.end) saveCfg(); dirty = true; render(); };
  let b;
  if ((b = hit('#endGrid [data-eq]'))) { e.eqOn = b.dataset.eq === '1'; return keep(); }
  if ((b = hit('#endGrid [data-only]'))) { e.onlyMarked = b.dataset.only === '1'; return keep(); }
  if ((b = hit('#endGrid [data-tab]'))) { e.tab = b.dataset.tab; $('#endPane').scrollTop = 0; return keep(); }
  if ((b = hit('#endGrid [data-fc]'))) { e.fcTeam = b.dataset.fc; return keep(); }
  if (hit('#endWet')) { endApply({ type: 'wet', v: { mode: { auto: 'wet', wet: 'dry', dry: 'auto' }[wetMode()] } }); return render(); }
  // de qué columna ha salido un equipo (tocar otra vez la misma lo borra)
  if ((b = hit('#endGrid [data-col]'))) { const [team, n] = b.dataset.k.split('|'), l = ctl.engine.stopLog(40).find(x => x.team === team && x.stopNo === +n), j = +b.dataset.col; endApply({ type: 'column', v: { team, stopNo: +n, col: l && l.col === j ? null : j } }); return render(); }
  if ((b = hit('#endGrid [data-kart]'))) {
    const [team, n] = b.dataset.kart.split('|'), l = ctl.engine.stopLog(40).find(x => x.team === team && x.stopNo === +n);
    return openModal(EUI.kartForm(l && l.printed, team, esc), m => {
      const i = m.querySelector('#iK'), go = v => { endApply({ type: 'kart', v: { team, stopNo: +n, printed: v } }); closeModal(); render(); };
      m.querySelector('#iSave').onclick = () => go(i.value.trim()); m.querySelector('#iDel').onclick = () => go(''); i.onkeydown = k => { if (k.key === 'Enter') go(i.value.trim()); }; i.focus();
    });
  }
  // marcar un equipo como tuyo o rival desde la tabla
  if ((b = hit('[data-mark]'))) {
    const id = b.dataset.t, key = b.dataset.mark === 'mine' ? 'myTeams' : 'rivals', other = key === 'myTeams' ? 'rivals' : 'myTeams';
    e[key] = (e[key] || []).map(String); e[other] = (e[other] || []).map(String).filter(x => x !== id);
    e[key] = e[key].includes(id) ? e[key].filter(x => x !== id) : e[key].concat([id]);
    ctl.setTeams(e.myTeams, e.rivals); keep();
  }
});

// ---------- el box en el móvil ----------
function boxServer() {
  if (boxSrv) return boxSrv;
  const dir = path.join(P.appDir, 'src');
  boxSrv = new BoxServer({ WebSocket: require('../core/apexClient').WebSocket, coreDir: path.join(dir, 'core'), boxDir: path.join(dir, 'box'), uiDir: path.join(dir, 'ui'), fontDir: asset('fonts'), icon: asset('icon.png'), keys: cfg.boxKeys, lang: () => cfg.lang, look: () => cfg.look, cvd: () => !!cfg.cvd, t, onAction: m => { const r = endApply(m); if (r) setTimeout(render, 30); return r; } });
  boxSrv.on('clients', () => { dirty = true; paintBox(); });
  return boxSrv;
}
async function boxStart() { const b = boxServer(); await b.start(); cfg.boxKeys = b.keys; cfg.boxOn = true; saveCfg(); dirty = true; }
function paintBox() {
  const el = $('#qrStat'); if (!el || !boxSrv) return; const n = boxSrv.count();
  el.textContent = n === 0 ? t('qr_conn0') : n === 1 ? t('qr_conn1') : t('qr_conn', { n }); el.className = 'qstat' + (n ? ' on' : '');
}
const qrSvg = txt => { const q = qrcode(0, 'M'); q.addData(txt); q.make(); const n = q.getModuleCount(); let d = ''; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`; return `<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img" aria-label="QR"><path fill="#000" d="${d}"/></svg>`; };
function renderHeader(v) {
  $('#meName').textContent = prettyName(cfg.myName);
  const rk = v.rk;
  V.patch($('#meRank'), rk
    ? `${t('you_are_top', { n: rk.puesto })} <span class="pill">${t('of_total', { n: rk.total })}</span><br>` +
      (rk.prev ? t('next_up', { name: esc(rk.prev.name), pos: rk.prev.puesto, pct: n2(rk.prev.gap, 3), s: n2(rk.prev.gap * 0.6, 3) }) : t('you_are_first'))
    : t('not_ranked'));
  const c = circuit(), cur = ctl.model.sessions[ctl.current];
  $('#circuitName').textContent = [circuitName(), cur && cur.titles && cur.titles.title1, cur && cur.titles && cur.titles.title2].filter(Boolean).join(' · ');
  $('#sessTitle').textContent = cur ? cur.label : (mode === 'live' ? t('waiting_session') : t('choose_circuit'));
  const chip = $('#statusChip');
  const map = {
    connected: [t('st_live'), 'live'], connecting: [t('st_connecting'), 'wait'], resolving: [t('st_connecting'), 'wait'],
    reconnecting: [t('st_reconnecting'), 'wait'], error: [t('st_offline'), ''], idle: [t('st_offline'), ''],
    demo: [t('st_demo'), 'demo'], replay: [t('st_replay'), 'demo'], 'demo-end': [t('st_demo_end'), 'demo'], 'replay-end': [t('st_replay_end'), 'demo'],
  };
  let [txt, cls] = map[status] || [status, ''];
  if (status === 'connected' && ctl.apex.mode === 'n') { txt = t('st_no_session'); cls = 'wait'; }
  chip.textContent = txt; chip.className = 'chip ' + cls;
  const fl = $('#sessFlag');
  fl.className = 'flag ' + ({ lg: 'green', ly: 'yellow', lr: 'red', lf: 'chequered' }[ctl.apex.light] || '');
  const cd = ctl.apex.countdown;
  if (cd && cd.ms != null) {
    const left = Math.max(0, cd.ms - (mode === 'live' ? Date.now() - cd.at : 0)), s = Math.round(left / 1000);
    $('#sessClock').textContent = t('time_left', { m: Math.floor(s / 60), s: String(s % 60).padStart(2, '0') });
  } else if (cd && cd.text) $('#sessClock').textContent = cd.text;
  else $('#sessClock').textContent = cur && cur.nLapsMax ? t('lap_n', { n: cur.nLapsMax }) : '';
  // coste real de la parrilla, aprendido hoy
  const cal = v.calib, cp = $('#calibChip');
  if (cal && cal.fromData) { cp.classList.remove('hidden'); cp.textContent = t('grid_cost', { s: n2(cal.gridCost, 2) }); cp.title = t('grid_cost_tip', { n: cal.races }); }
  else cp.classList.add('hidden');
}
function renderAlerts(v) {
  const list = (v.alerts || []).filter(a => !dismissed.has(a.id)).slice(0, slotMem.length);
  slotAlerts(list);
  if (cfg.notify && mode === 'live') for (const a of list) {
    if (notified.has(a.id) || Date.now() - a.ts > 20000) { notified.add(a.id); continue; }
    notified.add(a.id);
    if (['good', 'bad'].includes(a.kind)) ipcRenderer.invoke('notify', 'SRK Live', a.text);
  }
}
$('#kartSummary').addEventListener('click', e => {
  const c = e.target.closest('.kc'); if (!c) return;
  const row = [...$('#kartList').querySelectorAll('.krow')].find(r => r.dataset.kart === c.dataset.kart);
  if (!row) return;
  row.scrollIntoView({ block: 'center' });
  row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash');
});
$('#alerts').addEventListener('click', e => {
  const row = e.target.closest('.alert[data-id]'); if (!row) return;
  dismissed.add(row.dataset.id); dirty = true;
});
// un kart que ha cambiado mucho desde la primera vez que se vio (cae o mejora)
function trendTxt(k) { return k.nSes > 1 && k.trend >= 0.15 ? ` <span class="pote" title="${esc(t('kart_trend_down'))}">↓</span>` : k.nSes > 1 && k.trend <= -0.15 ? ` <span class="avion" title="${esc(t('kart_trend_up'))}">↑</span>` : ''; }
const sumHtml = (fast, slow) => { const none = `<span class="none">${t('sum_none')}</span>`; return `<div class="avion"><div class="lab">${t('sum_fast')}</div><div class="chips">${fast.join('') || none}</div></div><div class="pote"><div class="lab">${t('sum_slow')}</div><div class="chips">${slow.join('') || none}</div></div>`; };
const kartOrd = new ST.KartOrder();
$('#kartSort').onclick = e => { const b = e.target.closest('[data-ks]'); if (!b) return; cfg.kartSort = b.dataset.ks; kartOrd.reset(); saveCfg(); render(); };
function renderKarts(v) {
  document.querySelectorAll('#kartSort button').forEach(b => b.classList.toggle('on', b.dataset.ks === (cfg.kartSort || 'num')));
  const ks = kartOrd.sort(v.fit.karts, cfg.kartSort, ST.stampOf(v) + ctl.model.order.length), el = $('#kartList');
  const myK = new Set([...v.myKartsSeen.map(x => String(x.kart)), ...v.myKartsKnown.map(x => String(x.kart))]);
  if (!ks.length) { V.patch(el, `<div class="empty">${t('karts_empty')}</div>`); $('#kartsSub').textContent = t('karts_none'); $('#kartAdvice').textContent = ''; V.patch($('#kartSummary'), sumHtml([], [])); return; }
  const sc = v.fit.sc || 1, R = 0.8 * sc;
  const solid = ks.reduce((a, k) => a + k.solidez, 0) / ks.length;
  $('#kartsSub').innerHTML = t('karts_sub2', { n: ks.length, s: Math.round(solid * 100) }) + (v.fit.wetNow ? ' · <b>' + t('karts_wet_now') + '</b>' : '');
  // Resumen arriba: aviones del más rápido al menos rápido, potes del más lento al menos lento
  const chip = (k, cls) => `<button class="kc ${myK.has(String(k.kart)) ? 'mine' : ''}" data-kart="${esc(k.kart)}" title="${esc(t('sum_jump', { k: k.kart }))}">${esc(k.kart)}</button>`;
  const fast = ks.filter(k => k.label === 'avion').sort((a, b) => a.eff - b.eff);
  const slow = ks.filter(k => k.label === 'pote').sort((a, b) => b.eff - a.eff);
  V.patch($('#kartSummary'), sumHtml(fast.map(k => chip(k)), slow.map(k => chip(k))));
  // Lista completa con scroll libre (se conserva la posición entre refrescos)
  V.patch(el, ks.map(k => {
    const x = Math.max(-R, Math.min(R, k.eff)) / R * 50;
    const lo = Math.max(-R, k.eff - 1.64 * k.sd) / R * 50, hi = Math.min(R, k.eff + 1.64 * k.sd) / R * 50;
    const cls = k.label === 'avion' ? 'fast' : k.label === 'pote' ? 'slow' : 'neutral';
    const left = x < 0 ? 50 + x : 50, width = Math.abs(x);
    const tag = k.label === 'avion' ? `<div class="ktag avion">${t('tag_fast')}</div>` : k.label === 'pote' ? `<div class="ktag pote">${t('tag_slow')}</div>` : '<div class="ktag none"></div>';
    return `<div class="krow ${myK.has(String(k.kart)) ? 'mine' : ''}" data-key="k${esc(k.kart)}" data-kart="${esc(k.kart)}" title="${esc(k.drivers.join(', '))}">
      <div class="knum">${esc(k.kart)}</div>
      <div><div class="kbar"><div class="axis"></div><div class="ci" style="left:${50 + lo}%;width:${Math.max(0.5, hi - lo)}%"></div><div class="bar ${cls}" style="left:${left}%;width:${Math.max(0.6, width)}%"></div></div></div>
      <div class="kval">${k.nSes ? sgn(k.eff, 2) + ' s' : '—'}<small>${k.nSes ? `${k.nSes} ${t('karts_ses')} · ${k.nLaps} ${t('karts_laps')}` : t('kart_no_data_s')}${trendTxt(k)}</small></div>
      ${tag}</div>`;
  }).join(''));
  const ad = v.advice, adEl = $('#kartAdvice');
  if (ad && ad.best.length) {
    adEl.innerHTML = t('advice', { best: ad.best.map(k => k.kart).join(', '), worst: ad.worst.map(k => k.kart).join(', ') });
  } else adEl.textContent = '';
}
function renderFocus(v) {
  const f = v.focus, tg = f.target;
  $('#focusTitle').textContent = tg ? (tg.live ? t('on_track') : t('next_race')) : t('your_race');
  $('#focusSub').textContent = tg ? tg.label + (tg.type === 'R' ? ' · ' + t('laps_word', { n: tg.laps }) : '') : '';
  const distWrap = document.querySelector('.dist-wrap');
  if (!tg && f.last) {
    $('#focusTitle').textContent = t('last_race');
    $('#focusSub').textContent = f.last.label;
    $('#expLabel').textContent = t('result');
    distWrap.style.visibility = 'hidden';
    $('#expPos').textContent = 'P' + f.last.pos;
    const kk = v.fit.kartMap[String(f.last.kart)];
    $('#expKart').innerHTML = t('of_n_kart', { n: f.last.of, k: esc(f.last.kart), eff: kk ? '(' + sgn(kk.eff, 2) + ' s)' : '' }) + '<br>' + t('best_lap', { t: lapStr(f.last.best) });
    V.patch($('#win5'), mySessionRows(v));
    V.patch($('#dist'), ''); $('#focusNote').textContent = t('next_session_hint');
  } else if (!tg || !f.mine) {
    $('#expLabel').textContent = t('exp_pos');
    $('#expPos').innerHTML = '<span class="off">P–</span>';
    distWrap.style.visibility = 'hidden';
    $('#expKart').innerHTML = ctl.current ? t('waiting_you', { name: esc(cfg.myName) }) : (mode === 'live' ? t('waiting_start') : t('connect_or_demo'));
    V.patch($('#win5'), ''); V.patch($('#dist'), ''); $('#focusNote').textContent = '';
  } else {
    $('#expLabel').textContent = t('exp_pos');
    distWrap.style.visibility = '';
    $('#expPos').textContent = 'P' + f.expPos;
    const k = f.mine.kart, kk = k != null ? v.fit.kartMap[String(k)] : null;
    const pr = f.mine.probs, top3 = pr.slice(0, 3).reduce((a, b) => a + b, 0);
    const note = kk ? `(${sgn(kk.eff, 2)} s · ${kk.label === 'avion' ? t('tag_fast') : kk.label === 'pote' ? t('tag_slow') : t('normal')})` : t('kart_none_yet');
    $('#expKart').innerHTML = (k != null ? t('kart_is', { k: esc(k), note }) : t('kart_to_draw')) +
      '<br>' + t('podium_win', { p: Math.round(top3 * 100), w: Math.round(pr[0] * 100) });
    V.patch($('#win5'), f.win.map(w => {
      const me = w.key === v.meKey, d = me ? 0 : w.delta;
      const cls = me ? 'zero' : d < 0 ? 'neg' : 'pos';
      return `<div class="wrow ${me ? 'me' : ''}"><div class="wpos">P${w.ord}</div><div class="wname">${esc(prettyName(w.name))}</div><div class="wkart">${w.kart != null ? esc(w.kart) : '?'}</div><div class="wdelta ${cls}">${me ? t('you_word') : sgn(d)}</div></div>`;
    }).join(''));
    const mx = Math.max(...pr);
    V.patch($('#dist'), pr.map((q, i) => `<div class="b ${i + 1 === f.expPos ? 'exp' : (i < 3 ? 'top' : '')}"><em>${q >= 0.04 ? Math.round(q * 100) + '%' : ''}</em><i style="--h:${Math.max(1, q / mx * 100).toFixed(1)}%"></i><span>${i + 1}</span></div>`).join(''));
    $('#focusNote').textContent = (tg.note ? tg.note + ' ' : '') + t('gap_note');
  }
  // Gold / Silver
  const gs = f.gs || {};
  const gv = $('#gsVal'), gsub = $('#gsSub');
  if (gs.single) { gv.textContent = t('not_apply'); gv.className = 'mini-v'; gsub.textContent = t('single_group'); }
  else if (gs.final) { gv.textContent = gs.final.tier === 'gold' ? 'GOLD' : 'SILVER'; gv.className = 'mini-v ' + gs.final.tier; gsub.textContent = t('confirmed_pf'); }
  else if (gs.pGold != null) { gv.textContent = Math.round(gs.pGold * 100) + ' %'; gv.className = 'mini-v ' + (gs.pGold >= 0.5 ? 'gold' : 'silver'); gsub.textContent = t('prob_gold', { c: gs.cut, n: gs.groupSize }); }
  else { gv.textContent = '—'; gv.className = 'mini-v'; gsub.textContent = formatAvailable() ? t('after_practice') : t('format_na'); }
  const pts = f.pts || { rows: [], total: 0 };
  $('#ptsVal').textContent = pts.total;
  $('#ptsSub').innerHTML = pts.rows.length
    ? pts.rows.map(r => t('points_row', { label: esc(r.label.replace(/ · (Grupo|Grup|Group) \d/, '')), pos: r.pos, pts: r.pts, prov: r.provisional ? t('provisional') : '' })).join('<br>')
    : t('points_note');
  const rows = [];
  const stName = { Q: t('stage_q'), F1: t('stage_f1'), F2: t('stage_f2') };
  for (const k of v.myKartsKnown) { const kk = v.fit.kartMap[String(k.kart)]; rows.push(`<div class="mk"><span>${esc(stName[k.session] || k.session)}</span><span><b>${esc(k.kart)}</b> ${kk ? sgn(kk.eff, 2) : ''}</span></div>`); }
  for (const k of v.myKartsSeen) { const kk = v.fit.kartMap[String(k.kart)]; rows.push(`<div class="mk"><span>${esc(k.session)}</span><span><b>${esc(k.kart)}</b> ${kk ? sgn(kk.eff, 2) : ''}</span></div>`); }
  $('#myKarts').innerHTML = rows.length ? rows.slice(-4).join('') : `<span class="mini-s">${t('karts_src')}</span>`;
}
// Resumen de tus sesiones del día (cuando no hay carrera que predecir, el hueco cuenta tu evento)
function mySessionRows(v) {
  const rows = v.sessions.filter(s => s.results && s.results.find(r => r.key === v.meKey));
  if (!rows.length) return '';
  return rows.map(s => {
    const me = s.results.find(r => r.key === v.meKey);
    const pos = s.results.indexOf(me) + 1;
    const kk = v.fit.kartMap[String(me.kart)];
    return `<div class="wrow"><div class="wpos">P${pos}</div><div class="wname">${esc(s.label)}</div><div class="wkart">${esc(me.kart)}</div><div class="wdelta ${kk && kk.eff < 0 ? 'neg' : kk ? 'pos' : 'zero'}">${lapStr(me.best) || '—'}</div></div>`;
  }).join('');
}
function renderChase(v) {
  const f = v.focus, el = $('#chase'), sub = $('#chaseSub');
  const ch = f.chase;
  const lapsLeft = (f.target && f.target.laps) || 1;
  sub.textContent = ch ? t('laps_word', { n: Math.round(lapsLeft) }) : '';
  const row = (c, up) => {
    if (!c) return `<div class="crow void"><div class="ar"></div><div class="nm">—</div><div class="gp"></div><div class="lp"></div></div>`;
    const late = c.laps > lapsLeft;
    return `<div class="crow ${up ? 'up' : 'down'} ${late ? 'late' : ''}">
      <div class="ar">${up ? '▲' : '▼'}</div>
      <div class="nm">${esc(prettyName(c.name))}${c.kart != null ? ` <span class="gp">#${esc(c.kart)}</span>` : ''}</div>
      <div class="gp">${sgn(c.gap, 1)} s</div>
      <div class="lp">${late ? t('not_in_time') : t('in_laps', { n: c.laps.toFixed(1) })}</div></div>`;
  };
  // siempre los mismos huecos: dos por delante y dos por detrás
  V.patch(el, ch ? `<div class="sh">${t('you_catch')}</div>${[0, 1].map(i => row(ch.catching[i], true)).join('')}<div class="sh">${t('catches_you')}</div>${[0, 1].map(i => row(ch.threat[i], false)).join('')}` : `<div class="empty2">${t('chase_none')}</div>`);
}
function renderSectors(v) {
  const s = v.sectors, el = $('#sectors');
  if (!s || !s.rows.length || s.rows.every(r => r.loss <= 0.0005)) { V.patch(el, `<div class="sh">${t('sectors_title')}</div>` + [1, 2, 3].map(n => `<div class="srw"><span>${t('sector_n', { n })}</span><span class="bar"></span><span class="v">—</span></div>`).join('') + '<div class="tot">&nbsp;</div>'); return; }
  const mx = Math.max(0.05, ...s.rows.map(r => r.loss));
  V.patch(el, `<div class="sh">${t('sectors_title')} · ${esc(s.session)}</div>` + s.rows.map(r => `
    <div class="srw"><span>${t('sector_n', { n: r.sector })}</span>
      <span class="bar"><i style="width:${Math.max(2, r.loss / mx * 100)}%"></i></span>
      <span class="v">${sgn(r.loss, 3)}</span></div>`).join('') +
    `<div class="tot">${t('sector_total', { s: n2(s.totalLoss, 3) })}</div>`);
}
function renderLive(v) {
  const cur = ctl.model.sessions[ctl.current], tb = $('#liveTable tbody');
  if (!cur) { V.patch(tb, ''); $('#liveSub').textContent = ''; return; }
  const km = v.fit.kartMap;
  const bestAll = Math.min(...cur.results.map(r => r.best || 999));
  $('#liveSub').textContent = t('n_drivers', { n: cur.results.length });
  V.patch(tb, cur.results.slice(0, 60).map(r => {
    const k = km[String(r.kart)];
    return `<tr class="${r.key === v.meKey ? 'isme' : ''}"><td>${r.rank || ''}</td><td><span class="kb ${k ? k.label : ''}">${esc(r.kart)}</span></td><td class="nm">${esc(prettyName(r.name))}</td><td>${lapStr(r.last)}</td><td class="${r.best === bestAll ? 'best' : ''}">${lapStr(r.best)}</td><td>${r.laps || ''}</td></tr>`;
  }).join(''));
}
function renderSessions(v) {
  // en orden: la nueva se añade abajo y las de antes no se mueven
  const sl = $('#sessList'), nS = v.sessions.length;
  V.patch(sl, v.sessions.map(s => {
    const me = s.results && s.results.find(r => r.key === v.meKey);
    return `<div class="srow ${s.key === v.current ? 'cur' : ''} ${s.excluded ? 'ex' : ''}" data-key="${esc(s.key)}"><span>${esc(s.label)} <span class="muted">${esc(s.title || '')}</span></span><span class="${me ? 'mine' : 'muted'}">${me ? 'P' + (s.results.indexOf(me) + 1) + ' · kart ' + esc(me.kart) : '—'}</span><span class="muted">${s.wet ? t('wet') : ''}${s.excluded ? t('excluded') : ''}${s.laps.length} ${t('karts_laps')}</span></div>`;
  }).join('') || `<div class="empty small">${t('sessions_empty')}</div>`);
  if (sl.__n !== nS) { sl.__n = nS; sl.scrollTop = 1e6; }
}

// ---------- ventanas de ajustes ----------
function openModal(html, onMount) { $('#modalBody').innerHTML = html; $('#modal').classList.remove('hidden'); $('.modal-box').scrollTop = 0; if (onMount) onMount($('#modalBody')); }
function closeModal() { $('#modal').classList.add('hidden'); }
$('#modalClose').onclick = closeModal;
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

function imgSrc(c) { return !c.image ? '' : (c.image.startsWith('@') ? asset(c.image.slice(1)) : c.image); }
function applyTrackImage() {
  const s = imgSrc(circuit()), im = $('#trackImg');
  if (s && fs.existsSync(s)) { im.src = 'file:///' + s.replace(/\\/g, '/'); im.parentElement.style.display = ''; }
  else im.parentElement.style.display = 'none';
}

const MODALS = {
  circuits() {
    const items = cfg.circuits.map(c => `<div class="citem ${c.id === cfg.circuitId ? 'sel' : ''}">
      ${imgSrc(c) ? `<img src="file:///${esc(imgSrc(c).replace(/\\/g, '/'))}">` : `<div class="help" style="text-align:center">${t('none_f')}</div>`}
      <div><div class="t">${esc(c.name)}</div><div class="u">${esc(c.url)}</div></div>
      <div class="btns" style="margin:0"><button class="btn primary" data-use="${esc(c.id)}">${t('connect')}</button><button class="btn" data-edit="${esc(c.id)}">${t('edit')}</button><button class="btn ghost" data-del="${esc(c.id)}">${t('delete')}</button></div></div>`).join('');
    openModal(`<h3>${t('circuits')}</h3><div class="clist">${items}</div><div class="btns"><button class="btn" id="addC">${t('add_circuit')}</button></div>
      <p class="help">${t('circuit_help')}</p>`, b => {
      b.querySelectorAll('[data-use]').forEach(x => x.onclick = () => { cfg.circuitId = x.dataset.use; saveCfg(); applyTrackImage(); closeModal(); connectLive(); });
      b.querySelectorAll('[data-edit]').forEach(x => x.onclick = () => editCircuit(cfg.circuits.find(c => c.id === x.dataset.edit)));
      b.querySelectorAll('[data-del]').forEach(x => x.onclick = () => {
        if (cfg.circuits.length < 2) return toast(t('one_circuit'));
        cfg.circuits = cfg.circuits.filter(c => c.id !== x.dataset.del);
        if (cfg.circuitId === x.dataset.del) cfg.circuitId = cfg.circuits[0].id;
        saveCfg(); MODALS.circuits();
      });
      b.querySelector('#addC').onclick = () => editCircuit(null);
    });
  },
  event(draft) {
    const E = isEndurance(), end = Object.assign({}, cfgEnd(), draft && draft.nKarts !== undefined ? draft : {});
    const f = FORMATS.find(x => x.id === cfg.format) || FORMATS[0];
    const fopts = formatsOf('sprint').map(x => `<option value="${x.id}" ${x.id === f.id ? 'selected' : ''} ${x.available ? '' : 'disabled'}>${esc(fmtName(x.id))}${x.available ? '' : ' (' + t('fmt_no') + ')'}</option>`).join('');
    openModal(`<h3>${t(E ? 'ev_title_end' : 'ev_title_sprint')}</h3>
      ${E ? EUI.toolsHtml(cfg.endPresets || [], esc) : ''}
      <div class="form">
        ${E ? '' : `<label>${t('format')}</label><select id="fFmt">${fopts}</select><label></label><div class="help">${t('fmd_' + f.id)}</div>`}
        ${E ? EUI.enduranceForm(end, esc) : ''}
        ${E ? `<div class="sec">${t('ev_you')}</div>` : ''}
        <label>${t('your_name')}</label><div class="two"><input id="fName" value="${esc(cfg.myName)}">${E ? '' : `<button class="btn" id="pickMe" style="white-space:nowrap">${t('pick_from_grid')}</button>`}</div>
        ${E ? '' : `<label>${t('kart_q')}</label><input id="kQ" placeholder="${t('if_known')}" value="${esc(cfg.myKarts.Q || '')}">
        <label>${t('stage_f1')}</label><input id="kF1" placeholder="${t('optional')}" value="${esc(cfg.myKarts.F1 || '')}">
        <label>${t('stage_f2')}</label><input id="kF2" placeholder="${t('optional')}" value="${esc(cfg.myKarts.F2 || '')}">`}
      </div>
      <div class="btns"><button class="btn primary" id="saveEv">${t('save')}</button></div>
      <h4>${t('after_event')}</h4>
      ${E ? '' : `<p class="help">${t('cl_auto')}</p>`}
      <div class="btns"><button class="btn" id="expRep">${t('export_report')}</button><button class="btn" id="expEv">${t('export_csv')}</button><button class="btn ghost" id="openRec">${t('data_folder')}</button></div>`, b => {
      if (E) EUI.wireTools(b, { presets: () => cfg.endPresets || [], savePresets: l => { cfg.endPresets = l; saveCfg(); }, reopen: d => { const y = $('.modal-box').scrollTop; MODALS.event(d); $('.modal-box').scrollTop = y; } }, esc);
      b.querySelector('#saveEv').onclick = () => {
        cfg.myName = b.querySelector('#fName').value.trim() || cfg.myName;
        if (E) {
          Object.assign(cfgEnd(), EUI.readEnduranceForm(b)); saveCfg();
          if (mode !== 'demo') { if (ctl && ctl.endurance) { ctl.setTeams(cfg.end.myTeams, cfg.end.rivals); ctl.setConfig(EUI.engineOpts(cfg.end)); } else if (mode === 'live') connectLive(); else newController(); }
          closeModal(); dirty = true; toast(t('saved')); return;
        }
        const was = cfg.format; cfg.format = b.querySelector('#fFmt').value;
        cfg.myKarts = { Q: b.querySelector('#kQ').value.trim(), F1: b.querySelector('#kF1').value.trim(), F2: b.querySelector('#kF2').value.trim() };
        saveCfg();
        if (ctl && !ctl.endurance && was === cfg.format) { ctl.cfg.myKarts = cfg.myKarts; ctl.setMe(cfg.myName); }
        else if (mode === 'live') connectLive(); else newController();
        closeModal(); dirty = true; toast(t('saved'));
      };
      const on = (id, fn) => { const el = b.querySelector(id); if (el) el.onclick = fn; };
      on('#pickMe', () => pickDriver(name => { b.querySelector('#fName').value = name; }));
      on('#expEv', exportCSV); on('#expRep', exportReport); on('#openRec', () => ipcRenderer.invoke('open-path', DATA));
    });
  },
  box() {
    if (!isEndurance()) return toast(t('qr_only_end'), 6000);
    const b = boxServer(), ips = addresses(), sel = ips.find(x => x.address === cfg.boxIp) || ips[0];
    if (!b.running) {
      return openModal(`<h3>${t('qr_title')}</h3><p class="help">${t('qr_help')}</p><p class="help">${t('qr_fw')}</p><div class="btns"><button class="btn primary" id="qOn">${t('qr_on')}</button></div>`, m => {
        m.querySelector('#qOn').onclick = async () => { try { await boxStart(); MODALS.box(); } catch (e) { toast(t('qr_err', { e: e.message }), 8000); } };
      });
    }
    const card = (role, a, c) => `<div class="qr"><div class="img">${qrSvg(b.url(role, sel.address))}</div><b>${t(a)}</b><div class="help">${t(c)}</div><div class="u">${esc(b.url(role, sel.address))}</div></div>`;
    openModal(`<h3>${t('qr_title')}</h3><p class="help">${t(sel ? 'qr_help' : 'qr_none')}</p>
      ${sel ? `<div class="qrs">${card('edit', 'qr_edit', 'qr_edit_s')}${card('view', 'qr_view', 'qr_view_s')}</div>` : ''}
      ${ips.length > 1 ? `<div class="form"><label>${t('qr_net')}</label><select id="qIp">${ips.map(x => `<option value="${esc(x.address)}" ${x === sel ? 'selected' : ''}>${esc(x.name)} · ${esc(x.address)}</option>`).join('')}</select></div>` : ''}
      <div class="btns" style="align-items:center"><span class="qstat" id="qrStat"></span><span style="flex:1"></span><button class="btn ghost" id="qNew" title="${esc(t('qr_new_help'))}">${t('qr_new')}</button><button class="btn" id="qOff">${t('qr_off')}</button></div>
      <p class="help" style="margin-top:1.1rem">${t('qr_fw')}</p>`, m => {
      paintBox();
      const ip = m.querySelector('#qIp'); if (ip) ip.onchange = () => { cfg.boxIp = ip.value; saveCfg(); MODALS.box(); };
      m.querySelector('#qNew').onclick = () => { cfg.boxKeys = b.newKeys(); saveCfg(); MODALS.box(); toast(t('qr_new_help')); };
      m.querySelector('#qOff').onclick = () => { b.stop(); cfg.boxOn = false; saveCfg(); dirty = true; closeModal(); };
    });
  },
  ranking() {
    const me = ctl && ctl.meKey ? ctl.meKey : (ranking.get(cfg.myName) || {}).key, D = ranking.data, meta = D.eventMeta || {};
    const evs = Object.keys(D.events).sort((a, b) => D.events[a] < D.events[b] ? 1 : -1), show = evs.slice(0, 5);
    const nm = e => (meta[e] && meta[e].name) || e, day = e => String(D.events[e]).split('-').reverse().slice(0, 2).join('/');
    const rows = D.pilots.map(p => `<tr class="${p.key === me ? 'isme' : ''}" data-q="${esc((p.piloto || '').toLowerCase())}"><td>${p.puesto}</td><td>${esc(p.piloto)}</td><td>+${n2(p.gap_pct, 2)} %</td><td>${p.carreras}</td>${show.map(e => `<td>${p[e] != null ? n2(p[e], 2) + ' %' : ''}</td>`).join('')}</tr>`).join('');
    openModal(`<h3>${t('ranking_title')}</h3>
      <div class="cloudbar"><span id="cloudTxt"></span><button class="btn" id="cloudGo">${t('cl_go')}</button></div>
      <p class="help">${t('ranking_help2', { n: ranking.size(), e: evs.length })}</p>
      <input id="rkq" placeholder="${t('search_driver')}" style="margin-bottom:.6rem">
      <table class="rk"><thead><tr><th>#</th><th>${t('th_driver')}</th><th>${t('th_gap')}</th><th>${t('th_races')}</th>${show.map(e => `<th title="${esc(nm(e))}">${esc(nm(e).slice(0, 18))}<br><small>${esc(day(e))}</small></th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`, b => {
      paintCloud(); b.querySelector('#cloudGo').onclick = async () => { $('#cloudTxt').textContent = t('cl_wait'); await cloud.sync(); if ($('#cloudGo')) { const y = $('.modal-box').scrollTop; MODALS.ranking(); $('.modal-box').scrollTop = y; } };
      const q = b.querySelector('#rkq');
      q.oninput = () => { const s = q.value.toLowerCase(); b.querySelectorAll('tbody tr').forEach(tr => tr.style.display = !s || tr.dataset.q.includes(s) ? '' : 'none'); };
      const meRow = b.querySelector('tr.isme'); if (meRow) setTimeout(() => meRow.scrollIntoView({ block: 'center' }), 50);
    });
  },
  demo() {
    let recs = [];
    try { recs = fs.readdirSync(dirs.rec).filter(f => f.endsWith('.jsonl')).sort().reverse(); } catch (e) {}
    openModal(`<h3>${t('demo_title')}</h3>
      <p class="help">${t(isEndurance() ? 'demo_endur_help' : 'demo_help')}</p>
      <div class="btns"><button class="btn primary" data-demo="40">${t('demo_fast')}</button><button class="btn" data-demo="10">${t('demo_10')}</button><button class="btn" data-demo="0">${t('demo_instant')}</button></div>
      <h4>${t('recordings')}</h4><p class="help">${t('rec_help')}</p>
      <div class="clist">${recs.map(f => `<div class="citem" style="grid-template-columns:1fr auto"><div class="t">${esc(f.replace('.jsonl', ''))}</div><div class="btns" style="margin:0"><button class="btn" data-rec="${esc(f)}" data-sp="20">▶ ×20</button><button class="btn" data-rec="${esc(f)}" data-sp="0">${t('demo_instant')}</button></div></div>`).join('') || `<div class="help">${t('no_recordings')}</div>`}</div>
      <div class="btns"><button class="btn" id="backLive">${t('back_live')}</button></div>`, b => {
      b.querySelectorAll('[data-demo]').forEach(x => x.onclick = () => { closeModal(); startDemo(+x.dataset.demo); });
      b.querySelectorAll('[data-rec]').forEach(x => x.onclick = () => { closeModal(); startReplay(path.join(dirs.rec, x.dataset.rec), +x.dataset.sp); });
      b.querySelector('#backLive').onclick = () => { closeModal(); connectLive(); };
    });
  },
  settings() {
    const langOpts = LANGS.map(([c, n]) => `<option value="${c}" ${cfg.lang === c ? 'selected' : ''}>${n}</option>`).join('');
    openModal(`<h3>${t('settings')}</h3>
      <div class="setrow">
        <label>${t('language')}</label><select id="sLang">${langOpts}</select>
        <label>${t('look')}</label><div class="ths" id="sLook">${TH.swatches(cfg.look, esc)}</div>
        <label></label><label class="switch"><input type="checkbox" id="sCvd" ${cfg.cvd ? 'checked' : ''}> ${t('th_cvd')}</label>
        <label>${t('autoconnect')}</label><span class="switch"><input type="checkbox" id="sAuto" ${cfg.autoConnect ? 'checked' : ''}></span>
        <label>${t('notifications')}</label><span class="switch"><input type="checkbox" id="sNotify" ${cfg.notify ? 'checked' : ''}></span>
        <label>${t('keep_awake')}</label><span class="switch"><input type="checkbox" id="sAwake" ${cfg.keepAwake ? 'checked' : ''}></span>
      </div>
      <h4>${t('al_set_title')}</h4>
      <div class="chks">${Object.keys(EUI.GROUPS).map(g => `<label><input type="checkbox" data-al="${g}" ${cfg.endAl[g] !== false ? 'checked' : ''}> ${t('al_g_' + g)}</label>`).join('')}<label><input type="checkbox" id="sSound" ${cfg.endSound ? 'checked' : ''}> ${t('al_sound')}</label></div>
      <div class="btns" style="margin-top:.7rem"><button class="btn" id="sTry">${t('al_try')}</button></div>
      <h4>${t('cl_set')}</h4>
      <div class="chks" style="grid-template-columns:1fr"><label><input type="checkbox" id="sShare" ${cfg.share !== false ? 'checked' : ''}> ${t('cl_share')}</label></div>
      <p class="help" style="margin-top:.5rem">${t('cl_share_help')}</p>
      <h4>${t('updates')}</h4>
      <div class="updbox" id="updBox"><span class="help" id="updTxt">${t('version_label', { v: P.version, src: P.source === 'update' ? t('from_update') : '' })}</span>
        <div class="btns"><button class="btn" id="updCheck">${t('check_now')}</button><button class="btn primary hidden" id="updGo">${t('install_now')}</button><button class="btn primary hidden" id="updRestart">${t('restart')}</button></div>
        <div id="updSources" style="margin-top:.6rem"></div></div>
      <div class="chks" style="margin-top:.8rem"><label><input type="checkbox" id="sAutoUp" ${cfg.autoUpdate ? 'checked' : ''}> ${t('upd_auto')}</label></div>
      <div class="btns"><button class="btn ghost" id="openData">${t('data_folder')}</button></div>
      <div class="verline">SRK Live ${esc(P.version)} · Electron ${esc(P.electron)} · ${esc(P.platform)}</div>`, b => {
      b.querySelector('#sLang').onchange = e => {
        cfg.lang = setLang(e.target.value); saveCfg(); applyStatic();
        // los nombres de las sesiones ya creadas se vuelven a poner en el idioma nuevo
        if (ctl && ctl.model) for (const ss of Object.values(ctl.model.sessions)) if (ss && ss.cls) ss.label = sessionLabel(ss.cls);
        dirty = true; closeModal(); MODALS.settings();
      };
      b.querySelector('#sLook').onclick = e => { const x = e.target.closest('[data-th]'); if (!x) return; cfg.look = x.dataset.th; applyLook(); saveCfg(); b.querySelector('#sLook').innerHTML = TH.swatches(cfg.look, esc); };
      b.querySelector('#sCvd').onchange = e => { cfg.cvd = e.target.checked; applyLook(); saveCfg(); };
      b.querySelector('#sShare').onchange = e => { cfg.share = cloud.o.share = e.target.checked; saveCfg(); if (cfg.share) cloud.sync(); };
      b.querySelector('#sAuto').onchange = e => { cfg.autoConnect = e.target.checked; saveCfg(); };
      b.querySelectorAll('[data-al]').forEach(x => x.onchange = () => { cfg.endAl[x.dataset.al] = x.checked; saveCfg(); dirty = true; });
      b.querySelector('#sSound').onchange = e => { cfg.endSound = e.target.checked; saveCfg(); };
      b.querySelector('#sTry').onclick = () => beep('good');
      b.querySelector('#sNotify').onchange = e => { cfg.notify = e.target.checked; saveCfg(); };
      b.querySelector('#sAwake').onchange = e => { cfg.keepAwake = e.target.checked; saveCfg(); ipcRenderer.invoke('keep-awake', cfg.keepAwake && mode === 'live'); };
      b.querySelector('#sAutoUp').onchange = e => { cfg.autoUpdate = e.target.checked; saveCfg(); };
      b.querySelector('#openData').onclick = () => ipcRenderer.invoke('open-path', DATA);
      b.querySelector('#updCheck').onclick = () => checkUpdates(true);
      b.querySelector('#updGo').onclick = () => installUpdate();
      b.querySelector('#updRestart').onclick = () => ipcRenderer.invoke('relaunch');
      paintUpdate();
    });
  },
  help() {
    openModal(`<h3>${t('help_title')}</h3><div class="help-body">${isEndurance() ? t('help_end') : ''}${t('help_body')}</div>
      <div class="btns"><button class="btn primary" id="hOk">${t('got_it')}</button></div>`, b => {
      b.querySelector('#hOk').onclick = () => { cfg.helpSeen = true; saveCfg(); closeModal(); };
    });
  },
};

// quién eres tú: elegir de la lista del live timing en vez de escribir el nombre
function pickDriver(cb) {
  const cur = ctl && ctl.model && ctl.model.sessions[ctl.current];
  const rows = cur && cur.results ? cur.results : [];
  if (!rows.length) return toast(t('no_grid_yet'));
  openModal(`<h3>${t('pick_driver')}</h3><div class="dlist">${rows.map(r => `<div class="ditem" data-n="${esc(r.name)}"><div class="k">${esc(r.kart)}</div><div>${esc(prettyName(r.name))}</div><div class="help">${lapStr(r.best)}</div></div>`).join('')}</div>`, b => {
    b.querySelectorAll('.ditem').forEach(x => x.onclick = () => {
      const name = x.dataset.n;
      cfg.myName = name; saveCfg();
      if (ctl) ctl.setMe(name);
      dirty = true; closeModal();
      if (cb) cb(name); else toast(t('saved'));
    });
  });
}

function editCircuit(c) {
  const isNew = !c;
  c = c || { id: 'c' + Date.now(), name: '', url: '', image: '', format: 'osona_sprint' };
  openModal(`<h3>${isNew ? t('add_circuit') : t('edit')}</h3>
    <div class="form"><label>${t('name_word')}</label><input id="cn" value="${esc(c.name)}">
    <label>${t('live_link')}</label><input id="cu" value="${esc(c.url)}" placeholder="https://live.apex-timing.com/…/">
    <label>${t('track_image')}</label><div style="display:flex;gap:.6rem;align-items:center"><button class="btn" id="ci">${t('pick_image')}</button><span class="help" id="cil">${esc(c.image ? (c.image.startsWith('@') ? t('included_image') : path.basename(c.image)) : t('none_f'))}</span></div></div>
    <div class="btns"><button class="btn primary" id="cs">${t('save')}</button><button class="btn ghost" id="cc">${t('cancel')}</button></div>`, b => {
    let img = c.image;
    b.querySelector('#ci').onclick = async () => {
      const f = await ipcRenderer.invoke('pick-file', { filters: [{ name: t('images'), extensions: ['png', 'jpg', 'jpeg', 'webp', 'svg'] }] });
      if (f) { const dst = path.join(dirs.img, c.id + path.extname(f)); fs.copyFileSync(f, dst); img = dst; b.querySelector('#cil').textContent = path.basename(f); }
    };
    b.querySelector('#cs').onclick = () => {
      c.name = b.querySelector('#cn').value.trim() || t('name_word');
      c.url = b.querySelector('#cu').value.trim(); c.image = img;
      if (isNew) cfg.circuits.push(c);
      saveCfg(); applyTrackImage(); MODALS.circuits();
    };
    b.querySelector('#cc').onclick = () => MODALS.circuits();
  });
}
function sessionMenu(key) {
  const s = ctl.model.sessions[key]; if (!s) return;
  const c = s.cls;
  const types = [['Q', t('t_q')], ['PF', t('t_pf')], ['F1', t('stage_f1')], ['F2', t('stage_f2')], ['R', t('t_r')]];
  openModal(`<h3>${t('session_word')}</h3><p class="help">${esc(s.title)} · ${t('laps_recorded', { n: s.laps.length })}</p>
    <div class="form"><label>${t('type_word')}</label><select id="st">${types.map(([k, n]) => `<option value="${k}" ${c.type === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
    <label>${t('group_word')}</label><select id="sg"><option value="">—</option><option value="1" ${c.group === '1' ? 'selected' : ''}>${t('group_word')} 1</option><option value="2" ${c.group === '2' ? 'selected' : ''}>${t('group_word')} 2</option></select>
    <label>${t('final_word')}</label><select id="sr"><option value="">—</option><option value="gold" ${c.tier === 'gold' ? 'selected' : ''}>Gold</option><option value="silver" ${c.tier === 'silver' ? 'selected' : ''}>Silver</option></select>
    <label>${t('use_in_model')}</label><select id="sx"><option value="0" ${!s.excluded ? 'selected' : ''}>${t('yes')}</option><option value="1" ${s.excluded ? 'selected' : ''}>${t('no_wet')}</option></select></div>
    <div class="btns"><button class="btn primary" id="ss">${t('save')}</button></div>`, b => {
    b.querySelector('#ss').onclick = () => {
      const patch = { type: b.querySelector('#st').value, group: b.querySelector('#sg').value || null, tier: b.querySelector('#sr').value || null, excluded: b.querySelector('#sx').value === '1' };
      ctl.setSessionOverride(key, patch);
      if (mode === 'live' && recFile) { cfg.overrides = cfg.overrides || {}; const f = path.basename(recFile); (cfg.overrides[f] = cfg.overrides[f] || {})[key] = patch; saveCfg(); }
      closeModal(); dirty = true;
    };
  });
}
$('#sessList').addEventListener('click', e => { const r = e.target.closest('.srow'); if (r) sessionMenu(r.dataset.key); });
document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => MODALS[b.dataset.open]());
$('#btnFull').onclick = () => ipcRenderer.invoke('fullscreen');
$('#btnWeb').onclick = () => ipcRenderer.invoke('open-web', circuit().url);
$('#meName').onclick = () => pickDriver();

// ---------- exportar ----------
function exportCSV() {
  if (!ctl) return;
  if (ctl.endurance) return exportEnduranceCSV();
  const v = ctl.view(), lines = ['tipo;sesion;pos;kart;piloto;mejor_vuelta;vueltas'];
  for (const s of v.sessions) for (const [i, r] of s.results.entries()) lines.push([s.cls.type, s.label, i + 1, r.kart, r.name, r.best != null ? r.best.toFixed(3).replace('.', ',') : '', r.laps].join(';'));
  lines.push('', 'kart;efecto_s;margen_s;etiqueta;sesiones;vueltas');
  for (const k of v.fit.karts) lines.push([k.kart, k.eff.toFixed(3).replace('.', ','), k.sd.toFixed(3).replace('.', ','), k.label, k.nSes, k.nLaps].join(';'));
  const f = path.join(dirs.exp, `${today()}_${circuit().id}.csv`);
  fs.writeFileSync(f, '\ufeff' + lines.join('\r\n'));
  toast(t('exported', { f }), 6000);
}
// Informe del evento en una página que se puede abrir, imprimir o mandar por WhatsApp
// Resistencia: cada stint (equipo, piloto, inicio, fin, vueltas, ritmo) y las paradas, para compararlo con el oficial
function exportEnduranceCSV() {
  const E = ctl.engine, f0 = E.fit(), v = ctl.view(mode === 'live' ? Date.now() : simNow || Date.now());
  const iso = ts => ts ? new Date(ts).toISOString().replace('T', ' ').slice(0, 19) : '';
  const lines = ['dorsal;equipo;stint;inicio;fin;vueltas;mejor_vuelta;efecto_kart_s;pilotos'];
  for (const s of E.stints) {
    const tm = E.teams[s.team], fs_ = f0.stint[s.i];
    const best = s.laps.length ? Math.min(...s.laps.map(l => l.t)) : null;
    lines.push([s.team, tm ? tm.name : '', s.i, iso(s.start), iso(s.end), s.laps.length, best != null ? best.toFixed(3).replace('.', ',') : '', fs_ ? fs_.eff.toFixed(3).replace('.', ',') : '', [...new Set(s.laps.map(l => l.driver).filter(Boolean))].join(' / ')].join(';'));
  }
  lines.push('', 'dorsal;equipo;paradas;tiempos_parada_s');
  for (const tm of Object.values(E.teams)) lines.push([tm.id, tm.name, E.stopsOf(tm), tm.pitTimes.map(x => Math.round(x / 1000)).join(' ')].join(';'));
  if (v && v.practice && v.practice.length) { lines.push('', 'kart_entrenos;efecto_s;margen_s'); for (const k of v.practice) lines.push([k.kart, k.eff.toFixed(3).replace('.', ','), k.sd.toFixed(3).replace('.', ',')].join(';')); }
  const f = path.join(dirs.exp, `${today()}_${circuit().id}_resistencia.csv`);
  fs.writeFileSync(f, '\ufeff' + lines.join('\r\n'));
  toast(t('exported', { f }), 6000);
}
// Informe de la resistencia: tus equipos stint a stint, los pilotos sin contar el kart y la clasificación
function exportEnduranceReport() {
  if (!ctl.engine.started) return toast(t('no_event_data'));
  const E = ctl.engine, S = endSnap(), f0 = E.fit(), e = endNow(), ids = (e.myTeams || []).map(String).filter(id => E.teams[id]), show = ids.length ? ids : S.teams.slice(0, 3).map(x => x.id);
  const teamHtml = id => { const tm = E.teams[id]; return `<h3>${esc(id)} · ${esc(tm.name)}</h3><table><tr><th>${t('end_stint')}</th><th>${t('end_th_driver')}</th><th>${t('end_th_laps')}</th><th>${t('end_th_best')}</th><th>${t('end_h_pace')}</th><th>${t('end_th_kart')}</th></tr>` +
    E.stints.filter(s => s.team === id && s.laps.length > 1).map((s, i) => { const f = f0.stint[s.i], ts = s.laps.map(l => l.t).sort((a, b) => a - b), who = [...new Set(s.laps.map(l => l.driver).filter(Boolean))].map(prettyName).join(' / '); return `<tr><td>${i + 1} · ${V.clock(s.laps[0].ts)}</td><td>${esc(who)}</td><td>${s.laps.length}</td><td>${lapStr(ts[0])}</td><td>${lapStr(ts[ts.length >> 1])}</td><td class="${f && f.eff < -0.15 ? 'a' : f && f.eff > 0.15 ? 'p' : ''}">${f && f.n >= 5 ? sgn(f.eff / f0.scale, 2) : ''}</td></tr>`; }).join('') + '</table>'; };
  const dr = E.drivers().filter(d => show.includes(d.team));
  const html = `<!DOCTYPE html><html lang="${lang()}"><head><meta charset="utf-8"><title>SRK Live · ${esc(S.circuit)} ${today()}</title><style>body{font:15px/1.5 -apple-system,'Segoe UI',sans-serif;max-width:56rem;margin:2rem auto;padding:0 1rem;color:#16191d}h1{font-size:1.6rem;margin-bottom:0}h2{margin-top:2.2rem;font-size:1.2rem}h3{font-size:1rem;margin:1.3rem 0 .3rem}table{border-collapse:collapse;width:100%;font-size:.9rem;font-variant-numeric:tabular-nums}th{color:#69707a;font-weight:500}th,td{text-align:left;padding:.3rem .5rem;border-bottom:1px solid #e8eaed}.a{color:#12804f;font-weight:600}.p{color:#c0323a;font-weight:600}.s,small{color:#69707a}</style></head><body>
    <h1>${esc(S.circuit)}</h1><p class="s">${esc(S.title)} · ${today()}</p><h2>${t('end_my_teams', { list: esc(show.join(', ')) })}</h2>${show.map(teamHtml).join('')}
    <h2>${t('end_dr_title')}</h2><p class="s">${t('end_dr_note')}</p><table>${dr.map(d => `<tr><td>${esc(d.team)}</td><td>${esc(prettyName(d.name))}</td><td>${sgn(d.eff, 2)}</td><td>${d.reg == null ? '' : '±' + n2(d.reg, 2)}</td><td>${V.hmm(d.sec)}</td><td>${d.laps} ${t('karts_laps')}</td></tr>`).join('')}</table>
    <h2>${t('end_tab_table')}</h2><table>${S.teams.map(x => `<tr><td>${x.pos}</td><td>${esc(x.id)}</td><td>${esc(x.name)}</td><td>${esc(x.laps)}</td><td>${esc(x.gap)}</td><td>${x.stops == null ? '' : x.stops}</td></tr>`).join('')}</table>
    <p class="s" style="margin-top:2rem">${t('rep_foot', { v: esc(P.version) })}</p></body></html>`;
  const f = path.join(dirs.exp, `${today()}_${circuit().id}_resistencia.html`);
  fs.writeFileSync(f, html); ipcRenderer.invoke('open-path', f); toast(t('exported', { f }), 6000);
}
function exportReport() {
  if (!ctl) return;
  if (ctl.endurance) return exportEnduranceReport();
  const v = ctl.view(), me = v.meKey;
  const kart = k => { const kk = v.fit.kartMap[String(k)]; return kk ? `${k} (${sgn(kk.eff, 2)} s${kk.label ? ' ' + kk.label : ''})` : k; };
  const ses = v.sessions.map(s => {
    const mine = s.results.find(r => r.key === me);
    return `<h3>${esc(s.label)} <small>${esc(s.title || '')}</small></h3>
      <table><tr><th>${t('th_pos')}</th><th>${t('th_kart')}</th><th>${t('th_driver')}</th><th>${t('th_best')}</th><th>${t('th_laps')}</th></tr>
      ${s.results.map((r, i) => `<tr class="${r.key === me ? 'me' : ''}"><td>${i + 1}</td><td>${esc(r.kart)}</td><td>${esc(prettyName(r.name))}</td><td>${lapStr(r.best)}</td><td>${r.laps || ''}</td></tr>`).join('')}</table>
      ${mine ? `<p class="mine">${t('rep_you', { pos: s.results.indexOf(mine) + 1, n: s.results.length, k: kart(mine.kart) })}</p>` : ''}`;
  }).join('');
  const html = `<!DOCTYPE html><html lang="${lang()}"><head><meta charset="utf-8"><title>SRK Live · ${esc(circuit().name)} ${today()}</title>
    <style>body{font:14px/1.5 -apple-system,Segoe UI,sans-serif;max-width:50rem;margin:2rem auto;padding:0 1rem;color:#111}
    h1{font-size:1.5rem}h2{margin-top:2rem;font-size:1.1rem;border-bottom:1px solid #ddd;padding-bottom:.3rem}h3{font-size:.95rem;margin:1.2rem 0 .3rem}
    table{border-collapse:collapse;width:100%;font-size:.85rem}th,td{text-align:left;padding:.25rem .4rem;border-bottom:1px solid #eee}
    tr.me td{background:#ffecec;font-weight:600}.mine{font-size:.85rem;color:#444}small{color:#888;font-weight:400}
    .kl{columns:2;font-size:.85rem}.kl div{break-inside:avoid}</style></head><body>
    <h1>${esc(circuit().name)} · ${today()}</h1>
    <p>${esc(cfg.myName)} · ${v.rk ? t('rep_top', { n: v.rk.puesto, total: v.rk.total }) : t('rep_norank')} · ${t('rep_points')}: <b>${v.focus.pts ? v.focus.pts.total : 0}</b></p>
    <h2>${t('rep_karts')}</h2>
    <div class="kl">${v.fit.karts.map(k => `<div>${esc(k.kart)}: ${sgn(k.eff, 2)} s ±${n2(k.sd, 2)} ${k.label ? '<b>' + k.label + '</b>' : ''} · ${k.nSes} ses · ${k.nLaps} v</div>`).join('')}</div>
    <h2>${t('sessions_title')}</h2>${ses}
    <p style="margin-top:2rem;color:#888;font-size:.8rem">${t('rep_foot', { v: esc(P.version) })}</p>
    </body></html>`;
  const f = path.join(dirs.exp, `${today()}_${circuit().id}.html`);
  fs.writeFileSync(f, html);
  ipcRenderer.invoke('open-path', f);
  toast(t('exported', { f }), 6000);
}

// ---------- actualizaciones ----------
function paintUpdate() {
  const box = $('#updBox'); if (!box) return;
  const txt = $('#updTxt'), go = $('#updGo'), rs = $('#updRestart');
  go.classList.add('hidden'); rs.classList.add('hidden');
  if (!upd) { txt.innerHTML = t('version_label', { v: P.version, src: P.source === 'update' ? t('from_update') : '' }); return; }
  if (upd.state === 'checking') txt.textContent = t('checking');
  else if (upd.state === 'error') txt.textContent = t('update_err', { e: upd.error });
  else if (upd.state === 'off') txt.textContent = t('updates_off');
  else if (upd.state === 'installing') txt.textContent = t('installing', { p: Math.round((upd.progress || 0) * 100) });
  else if (upd.state === 'done') { txt.textContent = t('installed_restart', { v: upd.version }); rs.classList.remove('hidden'); }
  else if (upd.state === 'available') {
    txt.innerHTML = t('new_version', { v: esc(upd.version) }) + (upd.from ? ' · ' + t('source_from', { name: esc(upd.from) }) : '') + (upd.notes ? ' — ' + esc(upd.notes).slice(0, 300) : '');
    go.classList.remove('hidden');
  }
  else if (upd.state === 'installer') txt.textContent = t('needs_installer', { v: upd.version });
  else txt.textContent = t('up_to_date', { v: P.version });
  // las dos fuentes y qué versión tiene cada una
  const srcEl = $('#updSources');
  if (srcEl) {
    const rows = (upd && upd.checked) || [];
    srcEl.innerHTML = rows.length
      ? `<div class="mini-h">${t('sources_title')}</div>` + rows.map(r => `<div class="help">${t('source_line', { name: esc(r.name), v: esc(r.version) })}</div>`).join('')
        + ((upd.warnings || []).map(w => `<div class="help" style="color:var(--slow)">${t('source_warn', { e: esc(w) })}</div>`).join(''))
      : '';
  }
}
function paintUpdBar() {
  const bar = $('#updBar');
  if (upd && upd.state === 'available') {
    bar.classList.remove('hidden');
    bar.innerHTML = `<span>${t('new_version', { v: esc(upd.version) })}</span><button class="btn primary" id="barGo">${t('install_now')}</button><button class="btn" id="barX">✕</button>`;
    $('#barGo').onclick = () => { closeModal(); MODALS.settings(); installUpdate(); };
    $('#barX').onclick = () => bar.classList.add('hidden');
  } else if (upd && upd.state === 'done') {
    bar.classList.remove('hidden');
    bar.innerHTML = `<span>${t('installed_restart', { v: esc(upd.version) })}</span><button class="btn primary" id="barR">${t('restart')}</button>`;
    $('#barR').onclick = () => ipcRenderer.invoke('relaunch');
  } else bar.classList.add('hidden');
}
async function checkUpdates(loud) {
  if (updBusy) return;
  updBusy = true; upd = { state: 'checking' }; paintUpdate();
  const r = await ipcRenderer.invoke('update-check');
  updBusy = false;
  if (r.off) upd = { state: 'off' };
  else if (r.error) upd = { state: 'error', error: r.error };
  else if (r.available) upd = { state: 'available', version: r.version, notes: r.notes, from: r.from, checked: r.checked, warnings: r.warnings };
  else if (r.needsInstaller) upd = { state: 'installer', version: r.version, checked: r.checked, warnings: r.warnings };
  else upd = { state: 'current', checked: r.checked, warnings: r.warnings };
  paintUpdate(); paintUpdBar();
  if (loud && upd.state === 'current') toast(t('up_to_date', { v: P.version }));
  if (!loud && upd.state === 'available') toast(t('update_ready_toast', { v: upd.version }), 8000);
}
async function installUpdate() {
  if (!upd || upd.state !== 'available' || updBusy) return;
  updBusy = true;
  const version = upd.version;
  upd = { state: 'installing', progress: 0, version }; paintUpdate();
  const r = await ipcRenderer.invoke('update-install');
  updBusy = false;
  upd = r && r.ok ? { state: 'done', version: r.version } : { state: 'error', error: (r && r.error) || '?' };
  paintUpdate(); paintUpdBar();
}
ipcRenderer.on('update-progress', (e, p) => { if (upd && upd.state === 'installing') { upd.progress = p; paintUpdate(); } });

// ---------- menú de Mac ----------
ipcRenderer.on('menu', (e, what) => {
  if (MODALS[what]) return MODALS[what]();
  if (what === 'update') { MODALS.settings(); checkUpdates(true); }
  if (what === 'live') connectLive();
  if (what === 'csv') exportCSV();
  if (what === 'report') exportReport();
  if (what === 'web') ipcRenderer.invoke('open-web', circuit().url);
  if (what === 'sun') { cfg.look = cfg.look === 'sun' ? 'dark' : 'sun'; applyLook(); saveCfg(); }
  if (what === 'sprint' || what === 'endurance') setMode(what);
});

// ---------- arranque ----------
applyStatic();
applyTrackImage();
newController();
if (cfg.autoConnect) connectLive();
if (cfg.boxOn) boxStart().catch(e => console.error('box:', e.message));
window.addEventListener('beforeunload', () => { if (boxSrv) boxSrv.stop(); });
// clasificación común: al abrir, cada pocos minutos, al volver a la ventana y en cuanto acaba una sesión
if (!process.env.SRK_SHOT || process.env.SRK_CLOUD) {
  cloud.sync(); setInterval(() => cloud.sync(), 4 * 60e3);
  window.addEventListener('focus', () => { if (Date.now() - cloud.st.last > 60e3) cloud.sync(); });
  setInterval(shareNow, 20e3); setTimeout(shareRecordings, 9000);
}
setInterval(() => { if (dirty || mode === 'live' || (ctl && ctl.pending)) { dirty = false; try { render(true); } catch (e) { console.error(e); } } }, 700);
if (!cfg.helpSeen && !process.env.SRK_DEMO) setTimeout(() => MODALS.help(), 1200);
if (cfg.autoUpdate) setTimeout(() => checkUpdates(false), 6000);
setInterval(() => { if (cfg.autoUpdate && !updBusy && (!upd || ['current', 'error'].includes(upd.state))) checkUpdates(false); }, 6 * 3600 * 1000);
window.__srk = { get ctl() { return ctl; }, get ranking() { return ranking; }, cloud, setMode, shareNow, shareRecordings, applyLook, get box() { return boxSrv; }, endSnap, render, startDemo, startEndDemo, boxStart, startReplay, connectLive, cfg, MODALS, checkUpdates };
if (process.env.SRK_DEMO) setTimeout(() => startDemo(+process.env.SRK_DEMO, +(process.env.SRK_UPTO || 0)), 300);
// para las capturas de prueba (test/shot.js): acceso a la interfaz desde fuera
if (process.env.SRK_SHOT) window.SRK_DEBUG = { get cfg() { return cfg; }, playMessages, newController, render: () => { dirty = true; } };
