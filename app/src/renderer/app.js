'use strict';
// Interfaz de SRK Live. Todo el cálculo está en src/core; aquí solo se pinta y se recogen los ajustes.
const { ipcRenderer } = require('electron');
const fs = require('fs');
const path = require('path');
// Esto va antes que el resto: si la app corre desde una actualización, las librerías siguen estando
// en la carpeta del programa instalado y hay que saber dónde está.
const P = ipcRenderer.sendSync('paths');
if (P.bundledDir) process.env.SRK_BUNDLED = P.bundledDir;
const { Ranking, pickRankingData } = require('../core/ranking');
const { EventController } = require('../core/event');
const { EnduranceController } = require('../core/enduranceLive');
const EUI = require('./endurance-ui');
const { ApexClient } = require('../core/apexClient');
const { FORMATS, sessionLabel } = require('../core/formats');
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
const CFG_F = path.join(DATA, 'config.json'), RK_F = path.join(DATA, 'ranking.json');
const DEFAULT_CIRCUITS = [
  { id: 'osona', name: "Circuit d'Osona", url: 'https://live.apex-timing.com/circuitosona/', image: '@osona_track.png', format: 'osona_sprint' },
  { id: 'vendrell', name: 'Karting Vendrell', url: 'https://live.apex-timing.com/karting-vendrell/', image: '', format: 'osona_sprint' },
];
let saveCfgLater = false;
let cfg = Object.assign({
  circuits: DEFAULT_CIRCUITS, circuitId: 'osona', myName: 'Jordi Castillo Esteban', format: 'osona_sprint',
  myKarts: { Q: '', F1: '', F2: '' }, autoConnect: true,
  lang: null, look: 'dark', notify: true, keepAwake: true, autoUpdate: true, helpSeen: false,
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
// Clasificación: la oficial que trae esta versión, salvo que la de este ordenador salga de esa misma oficial
// (y tenga encima eventos cerrados aquí). Cuando llega una oficial más nueva, sustituye a la local.
const RK_BASE = readJSON(path.join(P.appDir, 'data', 'ranking_base.json')) || readJSON(path.join(P.bundledDir, 'data', 'ranking_base.json'));
let ranking = new Ranking(JSON.parse(JSON.stringify(pickRankingData(readJSON(RK_F, null), RK_BASE) || { events: {}, pilots: [] })));
const saveRanking = () => { const d = ranking.toJSON(); if (RK_BASE && RK_BASE.generated && !d.baseGenerated) d.baseGenerated = RK_BASE.generated; writeJSON(RK_F, d); };
setLang(cfg.lang);
if (saveCfgLater) saveCfg();
document.body.classList.toggle('sun', cfg.look === 'sun');
document.documentElement.lang = lang();

// ---------- estado ----------
let ctl = null, client = null, mode = 'idle', status = 'idle', recFile = null, playTimer = null, dirty = true, lastMsgAt = 0;
let recStream = null, dismissed = new Set(), notified = new Set(), upd = null, updBusy = false;
const circuit = () => cfg.circuits.find(c => c.id === cfg.circuitId) || cfg.circuits[0];
const today = () => new Date().toISOString().slice(0, 10);
const formatAvailable = () => (FORMATS.find(f => f.id === cfg.format) || {}).available;
const isEndurance = () => cfg.format === 'resistencia';
const cfgEnd = () => (cfg.end = cfg.end || { cols: 3, rows: 1, pitMin: 90, stintMinMin: 15, stintMaxMin: 45, stops: 5, myTeams: [], rivals: [] });

function newController() {
  document.body.classList.toggle('mode-end', isEndurance());
  if (isEndurance()) {
    const e = cfgEnd();
    ctl = new EnduranceController({ myTeams: e.myTeams, rivals: e.rivals, engine: EUI.engineOpts(e) });
    ctl.endurance = true;
    ctl.on('session', () => { dirty = true; });
    dirty = true;
    return;
  }
  ctl = new EventController(ranking, { myName: cfg.myName, format: cfg.format, myKarts: cfg.myKarts });
  ctl.on('session', () => { dirty = true; });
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
  stopAll(); newController(); mode = 'live';
  const c = circuit();
  recFile = path.join(dirs.rec, `${today()}_${c.id}.jsonl`);
  if (fs.existsSync(recFile)) {   // la app se cerró a mitad de evento: se recupera lo de hoy
    const lines = fs.readFileSync(recFile, 'utf8').split('\n').filter(Boolean);
    for (const l of lines) { try { const [ts, m] = JSON.parse(l); ctl.feed(m, ts); } catch (e) {} }
    if (lines.length) toast(t('recovered', { n: lines.length }));
    const ov = (cfg.overrides || {})[path.basename(recFile)] || {};
    for (const [k, p] of Object.entries(ov)) ctl.setSessionOverride(k, p);
    if (ctl.endurance) ctl.applyManual(((cfg.endManual || {})[path.basename(recFile)]) || []);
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
    client = new ApexClient(c.url); client.kind = 'ws'; attach(client);
    fallbackTimer = setTimeout(() => {
      if (client && client.kind === 'ws' && client.status !== 'connected') {
        client.stop(); client = new WebClient(c.url); client.kind = 'web'; attach(client); toast(t('fallback_web'), 6000);
      }
    }, 25000);
  }
  dirty = true;
}

// ---------- demo y repeticiones ----------
function playMessages(msgs, speed, label, upto) {
  stopAll(); newController(); mode = 'demo'; status = label || 'demo';
  let i = 0;
  if (upto) { const n = Math.floor(msgs.length * upto); for (; i < n; i++) ctl.feed(msgs[i][1], 1e12 + msgs[i][0] * 1000); }
  const t0 = msgs.length ? msgs[Math.min(i, msgs.length - 1)][0] : 0, start = Date.now();
  const step = () => {
    const now = Date.now();
    while (i < msgs.length && (speed === 0 || (msgs[i][0] - t0) * 1000 / speed <= now - start)) { ctl.feed(msgs[i][1], 1e12 + msgs[i][0] * 1000); i++; }
    dirty = true;
    if (i < msgs.length) playTimer = setTimeout(step, 120); else { status = 'demo-end'; dirty = true; }
  };
  step();
}
function startDemo(speed, upto) {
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
  playMessages(msgs, speed, 'replay');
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
  set('#navDemo', t('nav_demo')); set('#btnWeb', t('nav_web'));
  $('#navSettings').title = t('nav_settings'); $('#navHelp').title = t('nav_help'); $('#btnFull').title = t('nav_full');
  set('#kartsTitle', t('karts_title')); $('#kartsLegend').innerHTML = t('karts_legend');
  set('#distTitle', t('where_finish')); set('#gsTitle', t('gold_silver')); set('#ptsTitle', t('event_points')); set('#myKartsTitle', t('your_karts'));
  set('#chaseTitle', t('chase_title')); set('#liveTitle', t('live_title')); set('#sessionsTitle', t('sessions_title')); set('#sessionsSub', t('click_fix'));
  set('#thPos', t('th_pos')); set('#thKart', t('th_kart')); set('#thDriver', t('th_driver'));
  set('#thLast', t('th_last')); set('#thBest', t('th_best')); set('#thLaps', t('th_laps'));
  document.documentElement.lang = lang();
}

// ---------- pintar ----------
function render() {
  if (!ctl) return;
  if (ctl.endurance) return renderEnd();
  const v = ctl.view();
  renderHeader(v); renderAlerts(v); renderKarts(v); renderFocus(v); renderChase(v); renderLive(v); renderSectors(v); renderSessions(v);
}
// ---------- modo resistencia ----------
function renderEnd() {
  const v = ctl.view(mode === 'live' ? Date.now() : (lastMsgAt || undefined));
  $('#meName').textContent = String(cfg.myName).toUpperCase();
  const e = cfgEnd();
  $('#meRank').textContent = e.myTeams && e.myTeams.length ? t('end_my_teams', { list: e.myTeams.join(', ') }) : t('end_no_teams');
  const c = circuit();
  $('#circuitName').textContent = [c.name, ctl.apex.titles.title1, ctl.apex.titles.title2].filter(Boolean).join(' · ');
  $('#sessTitle').textContent = v.cur ? t({ practice: 'end_kind_practice', qualy: 'end_kind_qualy', race: 'end_kind_race' }[v.cur.kind] || 'end_kind_race') + (v.cur.label ? ' · ' + v.cur.label : '') : (mode === 'live' ? t('waiting_session') : t('choose_circuit'));
  const chip = $('#statusChip');
  const map = { connected: [t('st_live'), 'live'], connecting: [t('st_connecting'), 'wait'], resolving: [t('st_connecting'), 'wait'], reconnecting: [t('st_reconnecting'), 'wait'], demo: [t('st_demo'), 'demo'], replay: [t('st_replay'), 'demo'], 'demo-end': [t('st_demo_end'), 'demo'] };
  const [txt, cls] = map[status] || [t('st_offline'), ''];
  chip.textContent = txt; chip.className = 'chip ' + cls;
  $('#sessFlag').className = 'flag ' + ({ lg: 'green', ly: 'yellow', lr: 'red', lf: 'chequered' }[ctl.apex.light] || '');
  const cd = ctl.apex.countdown;
  if (cd && cd.ms != null) { const s = Math.round(Math.max(0, cd.ms - (mode === 'live' ? Date.now() - cd.at : 0)) / 1000); $('#sessClock').textContent = t('time_left', { m: Math.floor(s / 60), s: String(s % 60).padStart(2, '0') }); }
  else $('#sessClock').textContent = '';
  $('#calibChip').classList.add('hidden');
  $('#endBoxTitle').textContent = t('end_box_title'); $('#endBoxSub').textContent = e.nKarts ? t('end_box_sub', { k: e.nKarts, c: e.cols, r: e.rows }) : '';
  $('#endPracticeTitle').textContent = t('end_practice_title');
  $('#endMeTitle').textContent = t('end_me_title'); $('#endTeamsTitle').textContent = t('end_teams_title'); $('#endTeamsSub').textContent = t('end_teams_sub');
  EUI.renderEndurance(v, { $, esc, sgn, n2, cfgEnd });
}
document.addEventListener('click', ev => {
  if (ev.target.closest('#endSetupBtn')) return MODALS.event();
  // marcar un equipo como tuyo o rival desde la tabla
  const eqb = ev.target.closest('[data-eq]');
  if (eqb && ctl && ctl.endurance) { cfgEnd().eqOn = eqb.dataset.eq === '1'; saveCfg(); dirty = true; return; }
  const on = ev.target.closest('[data-only]');
  if (on && ctl && ctl.endurance) { cfgEnd().onlyMarked = on.dataset.only === '1'; saveCfg(); dirty = true; return; }
  const mk = ev.target.closest('[data-mark]');
  if (mk && ctl && ctl.endurance) {
    const e = cfgEnd(), id = mk.dataset.t, key = mk.dataset.mark === 'mine' ? 'myTeams' : 'rivals', other = key === 'myTeams' ? 'rivals' : 'myTeams';
    e[key] = (e[key] || []).map(String); e[other] = (e[other] || []).map(String).filter(x => x !== id);
    e[key] = e[key].includes(id) ? e[key].filter(x => x !== id) : e[key].concat([id]);
    saveCfg(); ctl.setTeams(e.myTeams, e.rivals); dirty = true; return;
  }
  const b = ev.target.closest('[data-id-team]'); if (!b || !ctl || !ctl.endurance) return;
  const tm = ctl.engine.teams[b.dataset.idTeam]; if (!tm) return;
  openModal(EUI.identifyForm(tm, cfgEnd().cols || 3, esc) + `<div class="btns"><button class="btn primary" id="iSave">${t('save')}</button></div>`, m => {
    m.querySelector('#iSave').onclick = () => {
      const add = ctl.identify(tm.id, m.querySelector('#iK').value.trim(), m.querySelector('#iC').value);
      if (recFile && add.length) { cfg.endManual = cfg.endManual || {}; const f = path.basename(recFile); cfg.endManual[f] = (cfg.endManual[f] || []).concat(add); saveCfg(); }
      closeModal(); dirty = true; toast(t('saved'));
    };
  });
});
function renderHeader(v) {
  $('#meName').textContent = String(cfg.myName).toUpperCase();
  const rk = v.rk;
  $('#meRank').innerHTML = rk
    ? `${t('you_are_top', { n: rk.puesto })} <span class="pill">${t('of_total', { n: rk.total })}</span><br>` +
      (rk.prev ? t('next_up', { name: esc(rk.prev.name), pos: rk.prev.puesto, pct: n2(rk.prev.gap, 3), s: n2(rk.prev.gap * 0.6, 3) }) : t('you_are_first'))
    : t('not_ranked');
  const c = circuit(), cur = ctl.model.sessions[ctl.current];
  $('#circuitName').textContent = [c.name, cur && cur.titles && cur.titles.title1, cur && cur.titles && cur.titles.title2].filter(Boolean).join(' · ');
  $('#sessTitle').textContent = cur ? cur.label : (mode === 'live' ? t('waiting_session') : t('choose_circuit'));
  const chip = $('#statusChip');
  const map = {
    connected: [t('st_live'), 'live'], connecting: [t('st_connecting'), 'wait'], resolving: [t('st_connecting'), 'wait'],
    reconnecting: [t('st_reconnecting'), 'wait'], error: [t('st_offline'), ''], idle: [t('st_offline'), ''],
    demo: [t('st_demo'), 'demo'], replay: [t('st_replay'), 'demo'], 'demo-end': [t('st_demo_end'), 'demo'],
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
  const el = $('#alerts');
  const list = (v.alerts || []).filter(a => !dismissed.has(a.id)).slice(0, 6);
  if (!list.length) { el.classList.add('hidden'); el.innerHTML = ''; return; }
  el.classList.remove('hidden');
  el.innerHTML = list.map(a => `<div class="alert k-${esc(a.kind)}" data-id="${esc(a.id)}"><span>${esc(a.text)}</span><span class="x">✕</span></div>`).join('');
  if (cfg.notify && mode === 'live') for (const a of list) {
    if (notified.has(a.id) || Date.now() - a.ts > 20000) { notified.add(a.id); continue; }
    notified.add(a.id);
    if (['good', 'bad'].includes(a.kind)) ipcRenderer.invoke('notify', 'SRK Live', a.text);
  }
}
$('#kartSummary').addEventListener('click', e => {
  const c = e.target.closest('.chip'); if (!c) return;
  const row = [...$('#kartList').querySelectorAll('.krow')].find(r => r.dataset.kart === c.dataset.kart);
  if (!row) return;
  row.scrollIntoView({ block: 'center' });
  row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash');
});
$('#alerts').addEventListener('click', e => {
  const row = e.target.closest('.alert'); if (!row) return;
  dismissed.add(row.dataset.id); dirty = true;
});
// un kart que ha cambiado mucho desde la primera vez que se vio (cae o mejora)
function trendTxt(k) { return k.nSes > 1 && k.trend >= 0.15 ? ` · <span class="pote">${t('kart_trend_down')}</span>` : k.nSes > 1 && k.trend <= -0.15 ? ` · <span class="avion">${t('kart_trend_up')}</span>` : ''; }
function renderKarts(v) {
  const ks = v.fit.karts, el = $('#kartList');
  const myK = new Set([...v.myKartsSeen.map(x => String(x.kart)), ...v.myKartsKnown.map(x => String(x.kart))]);
  if (!ks.length) { el.innerHTML = `<div class="empty">${t('karts_empty')}</div>`; $('#kartsSub').textContent = t('karts_none'); $('#kartAdvice').classList.add('hidden'); $('#kartSummary').classList.add('hidden'); return; }
  const sc = v.fit.sc || 1, R = 0.8 * sc;
  const nA = ks.filter(k => k.label === 'avion').length, nP = ks.filter(k => k.label === 'pote').length;
  const solid = ks.reduce((a, k) => a + k.solidez, 0) / ks.length;
  $('#kartsSub').innerHTML = t('karts_sub', { n: ks.length, a: nA, p: nP, s: Math.round(solid * 100) }) + (v.fit.wetNow ? ' · <b>' + t('karts_wet_now') + '</b>' : '');
  // Resumen arriba: aviones del más rápido al menos rápido, potes del más lento al menos lento
  const chip = (k, cls) => `<button class="chip ${cls} ${myK.has(String(k.kart)) ? 'mine' : ''}" data-kart="${esc(k.kart)}" title="${esc(t('sum_jump', { k: k.kart }))}">${esc(k.kart)}</button>`;
  const fast = ks.filter(k => k.label === 'avion').sort((a, b) => a.eff - b.eff);
  const slow = ks.filter(k => k.label === 'pote').sort((a, b) => b.eff - a.eff);
  const none = `<span class="none">${t('sum_none')}</span>`;
  const sumEl = $('#kartSummary');
  sumEl.classList.remove('hidden');
  sumEl.innerHTML = `<div class="lab avion">${t('sum_fast')}</div><div class="chips">${fast.length ? fast.map(k => chip(k, 'avion')).join('') : none}</div>
    <div class="lab pote">${t('sum_slow')}</div><div class="chips">${slow.length ? slow.map(k => chip(k, 'pote')).join('') : none}</div>`;
  // Lista completa con scroll libre (se conserva la posición entre refrescos)
  const scroll = el.scrollTop;
  el.innerHTML = ks.map(k => {
    const x = Math.max(-R, Math.min(R, k.eff)) / R * 50;
    const lo = Math.max(-R, k.eff - 1.64 * k.sd) / R * 50, hi = Math.min(R, k.eff + 1.64 * k.sd) / R * 50;
    const cls = k.label === 'avion' ? 'fast' : k.label === 'pote' ? 'slow' : 'neutral';
    const left = x < 0 ? 50 + x : 50, width = Math.abs(x);
    const tag = k.label === 'avion' ? `<div class="ktag avion">${t('tag_fast')}</div>` : k.label === 'pote' ? `<div class="ktag pote">${t('tag_slow')}</div>` : '<div class="ktag none">—</div>';
    return `<div class="krow ${myK.has(String(k.kart)) ? 'mine' : ''}" data-kart="${esc(k.kart)}" title="${esc(k.drivers.join(', '))}">
      <div class="knum">${esc(k.kart)}</div>
      <div><div class="kbar"><div class="axis"></div><div class="ci" style="left:${50 + lo}%;width:${Math.max(0.5, hi - lo)}%"></div><div class="bar ${cls}" style="left:${left}%;width:${Math.max(0.6, width)}%"></div></div>
      <div class="solid"><i style="width:${Math.round(k.solidez * 100)}%"></i></div></div>
      <div class="kval">${k.nSes ? sgn(k.eff, 2) + ' s' : '—'}<small>${k.nSes ? `${k.nSes} ${t('karts_ses')} · ${k.nLaps} ${t('karts_laps')}` : t('kart_no_data_s')}${trendTxt(k)}</small></div>
      ${tag}</div>`;
  }).join('');
  el.scrollTop = scroll;
  const ad = v.advice, adEl = $('#kartAdvice');
  if (ad && ad.best.length) {
    adEl.classList.remove('hidden');
    adEl.innerHTML = t('advice', { best: ad.best.map(k => k.kart).join(', '), worst: ad.worst.map(k => k.kart).join(', ') });
  } else adEl.classList.add('hidden');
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
    distWrap.style.display = 'none';
    $('#expPos').textContent = 'P' + f.last.pos;
    const kk = v.fit.kartMap[String(f.last.kart)];
    $('#expKart').innerHTML = t('of_n_kart', { n: f.last.of, k: esc(f.last.kart), eff: kk ? '(' + sgn(kk.eff, 2) + ' s)' : '' }) + '<br>' + t('best_lap', { t: lapStr(f.last.best) });
    $('#win5').innerHTML = mySessionRows(v);
    $('#dist').innerHTML = ''; $('#focusNote').textContent = t('next_session_hint');
  } else if (!tg || !f.mine) {
    $('#expLabel').textContent = t('exp_pos');
    $('#expPos').innerHTML = '<span style="color:#3a404d">P–</span>';
    distWrap.style.display = 'none';
    $('#expKart').innerHTML = ctl.current ? t('waiting_you', { name: esc(cfg.myName) }) : (mode === 'live' ? t('waiting_start') : t('connect_or_demo'));
    $('#win5').innerHTML = ''; $('#dist').innerHTML = ''; $('#focusNote').textContent = '';
  } else {
    $('#expLabel').textContent = t('exp_pos');
    distWrap.style.display = '';
    $('#expPos').textContent = 'P' + f.expPos;
    const k = f.mine.kart, kk = k != null ? v.fit.kartMap[String(k)] : null;
    const pr = f.mine.probs, top3 = pr.slice(0, 3).reduce((a, b) => a + b, 0);
    const note = kk ? `(${sgn(kk.eff, 2)} s · ${kk.label === 'avion' ? t('tag_fast') : kk.label === 'pote' ? t('tag_slow') : t('normal')})` : t('kart_none_yet');
    $('#expKart').innerHTML = (k != null ? t('kart_is', { k: esc(k), note }) : t('kart_to_draw')) +
      '<br>' + t('podium_win', { p: Math.round(top3 * 100), w: Math.round(pr[0] * 100) });
    $('#win5').innerHTML = f.win.map(w => {
      const me = w.key === v.meKey, d = me ? 0 : w.delta;
      const cls = me ? 'zero' : d < 0 ? 'neg' : 'pos';
      return `<div class="wrow ${me ? 'me' : ''}"><div class="wpos">P${w.ord}</div><div class="wname">${esc(prettyName(w.name))}</div><div class="wkart">${w.kart != null ? esc(w.kart) : '?'}</div><div class="wdelta ${cls}">${me ? t('you_word') : sgn(d)}</div></div>`;
    }).join('');
    const mx = Math.max(...pr);
    $('#dist').innerHTML = pr.map((q, i) => `<div class="b ${i + 1 === f.expPos ? 'exp' : (i < 3 ? 'top' : '')}">${q >= 0.04 ? `<em>${Math.round(q * 100)}%</em>` : ''}<i style="height:${Math.max(1, q / mx * 82)}%"></i><span>${i + 1}</span></div>`).join('');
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
  if (!ch || (!ch.catching.length && !ch.threat.length)) {
    sub.textContent = '';
    el.innerHTML = `<div class="empty2">${t(ch ? 'chase_nobody' : 'chase_none')}</div>`;
    return;
  }
  const lapsLeft = (f.target && f.target.laps) || 1;
  sub.textContent = t('laps_word', { n: Math.round(lapsLeft) });
  const row = (c, up) => {
    const late = c.laps > lapsLeft;
    return `<div class="crow ${up ? 'up' : 'down'} ${late ? 'late' : ''}">
      <div class="ar">${up ? '▲' : '▼'}</div>
      <div class="nm">${esc(prettyName(c.name))}${c.kart != null ? ` <span class="gp">#${esc(c.kart)}</span>` : ''}</div>
      <div class="gp">${sgn(c.gap, 1)} s</div>
      <div class="lp">${late ? t('not_in_time') : t('in_laps', { n: c.laps.toFixed(1) })}</div></div>`;
  };
  let html = '';
  if (ch.catching.length) html += `<div class="sh" style="font-size:.68rem;letter-spacing:.14em;text-transform:uppercase;color:var(--dim)">${t('you_catch')}</div>` + ch.catching.slice(0, 4).map(c => row(c, true)).join('');
  if (ch.threat.length) html += `<div class="sh" style="font-size:.68rem;letter-spacing:.14em;text-transform:uppercase;color:var(--dim);margin-top:.4rem">${t('catches_you')}</div>` + ch.threat.slice(0, 4).map(c => row(c, false)).join('');
  el.innerHTML = html;
}
function renderSectors(v) {
  const s = v.sectors, el = $('#sectors');
  if (!s || !s.rows.length || s.rows.every(r => r.loss <= 0.0005)) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  const mx = Math.max(0.05, ...s.rows.map(r => r.loss));
  el.innerHTML = `<div class="sh">${t('sectors_title')} · ${esc(s.session)}</div>` + s.rows.map(r => `
    <div class="srw"><span>${t('sector_n', { n: r.sector })}</span>
      <span class="bar"><i style="width:${Math.max(2, r.loss / mx * 100)}%"></i></span>
      <span class="v">${sgn(r.loss, 3)}</span></div>`).join('') +
    `<div class="tot">${t('sector_total', { s: n2(s.totalLoss, 3) })}</div>`;
}
function renderLive(v) {
  const cur = ctl.model.sessions[ctl.current], tb = $('#liveTable tbody');
  if (!cur) { tb.innerHTML = ''; $('#liveSub').textContent = ''; return; }
  const km = v.fit.kartMap;
  const bestAll = Math.min(...cur.results.map(r => r.best || 999));
  $('#liveSub').textContent = t('n_drivers', { n: cur.results.length });
  tb.innerHTML = cur.results.slice(0, 24).map(r => {
    const k = km[String(r.kart)];
    return `<tr class="${r.key === v.meKey ? 'isme' : ''}"><td>${r.rank || ''}</td><td><span class="kb ${k ? k.label : ''}">${esc(r.kart)}</span></td><td class="nm">${esc(prettyName(r.name))}</td><td>${lapStr(r.last)}</td><td class="${r.best === bestAll ? 'best' : ''}">${lapStr(r.best)}</td><td>${r.laps || ''}</td></tr>`;
  }).join('');
}
function renderSessions(v) {
  $('#sessList').innerHTML = v.sessions.slice().reverse().map(s => {
    const me = s.results && s.results.find(r => r.key === v.meKey);
    return `<div class="srow ${s.key === v.current ? 'cur' : ''} ${s.excluded ? 'ex' : ''}" data-key="${esc(s.key)}"><span>${esc(s.label)} <span class="muted">${esc(s.title || '')}</span></span><span class="${me ? 'mine' : 'muted'}">${me ? 'P' + (s.results.indexOf(me) + 1) + ' · kart ' + esc(me.kart) : '—'}</span><span class="muted">${s.wet ? t('wet') : ''}${s.excluded ? t('excluded') : ''}${s.laps.length} ${t('karts_laps')}</span></div>`;
  }).join('') || `<div class="empty" style="font-size:.85rem">${t('sessions_empty')}</div>`;
}

// ---------- ventanas de ajustes ----------
function openModal(html, onMount) { $('#modalBody').innerHTML = html; $('#modal').classList.remove('hidden'); if (onMount) onMount($('#modalBody')); }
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
      b.querySelectorAll('[data-use]').forEach(x => x.onclick = () => { cfg.circuitId = x.dataset.use; const c = circuit(); if (c.format) cfg.format = c.format; saveCfg(); applyTrackImage(); closeModal(); connectLive(); });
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
  event() {
    const fopts = FORMATS.map(f => `<option value="${f.id}" ${f.id === cfg.format ? 'selected' : ''} ${f.available ? '' : 'disabled'}>${esc(f.name)}${f.available ? '' : ' (' + t('format_na') + ')'}</option>`).join('');
    const f = FORMATS.find(x => x.id === cfg.format) || FORMATS[0];
    openModal(`<h3>${t('nav_event')}</h3>
      <div class="form">
        <label>${t('format')}</label><select id="fFmt">${fopts}</select>
        <label></label><div class="help">${esc(f.desc || '')}</div>
        <label>${t('your_name')}</label><div style="display:flex;gap:.5rem"><input id="fName" value="${esc(cfg.myName)}"><button class="btn" id="pickMe">${t('pick_from_grid')}</button></div>
        ${isEndurance() ? EUI.enduranceForm(cfgEnd(), esc) : `<label>${t('kart_q')}</label><input id="kQ" placeholder="${t('if_known')}" value="${esc(cfg.myKarts.Q || '')}">
        <label>${t('stage_f1')}</label><input id="kF1" placeholder="${t('optional')}" value="${esc(cfg.myKarts.F1 || '')}">
        <label>${t('stage_f2')}</label><input id="kF2" placeholder="${t('optional')}" value="${esc(cfg.myKarts.F2 || '')}">`}
      </div>
      <div class="btns"><button class="btn primary" id="saveEv">${t('save')}</button></div>
      <h4>${t('after_event')}</h4>
      <p class="help">${t('close_event_help')}</p>
      <div class="form"><label>${t('event_name')}</label><input id="evName" value="${esc(circuit().name + ' ' + today())}"></div>
      <div class="btns"><button class="btn primary" id="closeEv">${t('close_event')}</button><button class="btn" id="expEv">${t('export_csv')}</button><button class="btn" id="expRep">${t('export_report')}</button><button class="btn ghost" id="openRec">${t('data_folder')}</button></div>`, b => {
      b.querySelector('#fFmt').onchange = () => {
        // cambiar entre sprint y resistencia cambia el formulario: se guarda el formato y se vuelve a abrir
        cfg.format = b.querySelector('#fFmt').value; const c = circuit(); c.format = cfg.format; saveCfg();
        if (mode === 'live') connectLive(); else newController();
        MODALS.event();
      };
      b.querySelector('#saveEv').onclick = () => {
        const was = cfg.format;
        cfg.format = b.querySelector('#fFmt').value;
        cfg.myName = b.querySelector('#fName').value.trim() || cfg.myName;
        if (isEndurance()) {
          cfg.end = Object.assign(cfgEnd(), EUI.readEnduranceForm(b));
          const c = circuit(); c.format = cfg.format; saveCfg();
          if (ctl && ctl.endurance && was === cfg.format) { ctl.setTeams(cfg.end.myTeams, cfg.end.rivals); ctl.setConfig(EUI.engineOpts(cfg.end)); }
          else if (mode === 'live') connectLive(); else newController();
          closeModal(); dirty = true; toast(t('saved')); return;
        }
        cfg.myKarts = { Q: b.querySelector('#kQ').value.trim(), F1: b.querySelector('#kF1').value.trim(), F2: b.querySelector('#kF2').value.trim() };
        const c = circuit(); c.format = cfg.format; saveCfg();
        if (ctl && !ctl.endurance && was === cfg.format) { ctl.cfg.myKarts = cfg.myKarts; ctl.cfg.format = cfg.format; ctl.setMe(cfg.myName); }
        else if (mode === 'live') connectLive(); else newController();
        closeModal(); dirty = true; toast(t('saved'));
      };
      b.querySelector('#pickMe').onclick = () => pickDriver(name => { b.querySelector('#fName').value = name; });
      b.querySelector('#closeEv').onclick = () => closeEvent(b.querySelector('#evName').value.trim());
      b.querySelector('#expEv').onclick = exportCSV;
      b.querySelector('#expRep').onclick = exportReport;
      b.querySelector('#openRec').onclick = () => ipcRenderer.invoke('open-path', DATA);
    });
  },
  ranking() {
    const me = ctl ? ctl.meKey : driverKey(cfg.myName);
    const evs = Object.keys(ranking.data.events), meta = ranking.data.eventMeta || {};
    const rows = ranking.data.pilots.map(p => `<tr class="${p.key === me ? 'isme' : ''}" data-q="${esc((p.piloto || '').toLowerCase())}"><td>${p.puesto}</td><td>${esc(p.piloto)}</td><td>+${n2(p.gap_pct, 2)} %</td><td>${p.carreras}</td>${evs.map(e => `<td>${p[e] != null ? n2(p[e], 2) + ' %' : ''}</td>`).join('')}</tr>`).join('');
    openModal(`<h3>${t('ranking_title')}</h3>
      <p class="help">${t('ranking_help', { n: ranking.size(), evs: evs.map(e => esc((meta[e] && meta[e].name) || e) + ' (' + esc(ranking.data.events[e]) + ')').join(', ') })}</p>
      <input id="rkq" placeholder="${t('search_driver')}" style="margin-bottom:.6rem">
      <table class="rk"><thead><tr><th>#</th><th>${t('th_driver')}</th><th>${t('th_gap')}</th><th>${t('th_races')}</th>${evs.map(e => `<th>${esc((meta[e] && meta[e].name) || e)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`, b => {
      const q = b.querySelector('#rkq');
      q.oninput = () => { const s = q.value.toLowerCase(); b.querySelectorAll('tbody tr').forEach(tr => tr.style.display = !s || tr.dataset.q.includes(s) ? '' : 'none'); };
      const meRow = b.querySelector('tr.isme'); if (meRow) setTimeout(() => meRow.scrollIntoView({ block: 'center' }), 50);
    });
  },
  demo() {
    let recs = [];
    try { recs = fs.readdirSync(dirs.rec).filter(f => f.endsWith('.jsonl')).sort().reverse(); } catch (e) {}
    openModal(`<h3>${t('demo_title')}</h3>
      <p class="help">${t('demo_help')}</p>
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
        <label>${t('look')}</label><select id="sLook"><option value="dark" ${cfg.look === 'dark' ? 'selected' : ''}>${t('look_dark')}</option><option value="sun" ${cfg.look === 'sun' ? 'selected' : ''}>${t('look_sun')}</option></select>
        <label>${t('autoconnect')}</label><span class="switch"><input type="checkbox" id="sAuto" ${cfg.autoConnect ? 'checked' : ''}></span>
        <label>${t('notifications')}</label><span class="switch"><input type="checkbox" id="sNotify" ${cfg.notify ? 'checked' : ''}></span>
        <label>${t('keep_awake')}</label><span class="switch"><input type="checkbox" id="sAwake" ${cfg.keepAwake ? 'checked' : ''}></span>
      </div>
      <h4>${t('updates')}</h4>
      <div class="updbox" id="updBox"><span class="help" id="updTxt">${t('version_label', { v: P.version, src: P.source === 'update' ? t('from_update') : '' })}</span>
        <div class="btns"><button class="btn" id="updCheck">${t('check_now')}</button><button class="btn primary hidden" id="updGo">${t('install_now')}</button><button class="btn primary hidden" id="updRestart">${t('restart')}</button></div>
        <div id="updSources" style="margin-top:.6rem"></div></div>
      <div class="setrow" style="margin-top:.6rem"><label>${t('updates')}</label><span class="switch"><input type="checkbox" id="sAutoUp" ${cfg.autoUpdate ? 'checked' : ''}> <span class="help">${t('check_now')} (auto)</span></span></div>
      <div class="btns"><button class="btn ghost" id="openData">${t('data_folder')}</button></div>
      <div class="verline">SRK Live ${esc(P.version)} · Electron ${esc(P.electron)} · ${esc(P.platform)}</div>`, b => {
      b.querySelector('#sLang').onchange = e => {
        cfg.lang = setLang(e.target.value); saveCfg(); applyStatic();
        // los nombres de las sesiones ya creadas se vuelven a poner en el idioma nuevo
        if (ctl && ctl.model) for (const ss of Object.values(ctl.model.sessions)) if (ss && ss.cls) ss.label = sessionLabel(ss.cls);
        dirty = true; closeModal(); MODALS.settings();
      };
      b.querySelector('#sLook').onchange = e => { cfg.look = e.target.value; document.body.classList.toggle('sun', cfg.look === 'sun'); saveCfg(); };
      b.querySelector('#sAuto').onchange = e => { cfg.autoConnect = e.target.checked; saveCfg(); };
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
    openModal(`<h3>${t('help_title')}</h3><div class="help-body">${t('help_body')}</div>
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

// ---------- cerrar evento y exportar ----------
function closeEvent(name) {
  if (ctl && ctl.endurance) { exportCSV(); return toast(t('end_no_ranking'), 6000); }
  if (!ctl || !ctl.model.order.length) return toast(t('no_event_data'));
  const rows = ctl.model.eventOnlyLevels().filter(r => r.n >= 1);
  if (rows.length < 5) return toast(t('too_few'));
  const before = ranking.position(ctl.meKey);
  const id = 'ev_' + today() + '_' + circuit().id;
  ranking.data.eventMeta = ranking.data.eventMeta || {};
  ranking.data.eventMeta[id] = { name: name || id };
  ranking.addEvent(id, today(), rows); saveRanking();
  const after = ranking.position(ctl.meKey);
  exportCSV();
  dirty = true; closeModal();
  const extra = after ? t('now_top', { n: after.puesto, before: before ? t('before_top', { n: before.puesto }) : '' }) : '';
  toast(t('rk_updated', { n: rows.length, extra }), 8000);
}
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
  const E = ctl.engine, f0 = E.fit(), v = ctl.view(lastMsgAt || Date.now());
  const iso = ts => ts ? new Date(ts).toISOString().replace('T', ' ').slice(0, 19) : '';
  const lines = ['dorsal;equipo;stint;inicio;fin;vueltas;mejor_vuelta;efecto_kart_s;pilotos'];
  for (const s of E.stints) {
    const tm = E.teams[s.team], fs_ = f0.stint[s.i];
    const best = s.laps.length ? Math.min(...s.laps.map(l => l.t)) : null;
    lines.push([s.team, tm ? tm.name : '', s.i, iso(s.start), iso(s.end), s.laps.length, best != null ? best.toFixed(3).replace('.', ',') : '', fs_ ? fs_.eff.toFixed(3).replace('.', ',') : '', [...new Set(s.laps.map(l => l.driver).filter(Boolean))].join(' / ')].join(';'));
  }
  lines.push('', 'dorsal;equipo;paradas;tiempos_parada_s');
  for (const tm of Object.values(E.teams)) lines.push([tm.id, tm.name, Math.max(tm.stops, tm.stopsApex || 0), tm.pitTimes.map(x => Math.round(x / 1000)).join(' ')].join(';'));
  if (v && v.practice && v.practice.length) { lines.push('', 'kart_entrenos;efecto_s;margen_s'); for (const k of v.practice) lines.push([k.kart, k.eff.toFixed(3).replace('.', ','), k.sd.toFixed(3).replace('.', ',')].join(';')); }
  const f = path.join(dirs.exp, `${today()}_${circuit().id}_resistencia.csv`);
  fs.writeFileSync(f, '\ufeff' + lines.join('\r\n'));
  toast(t('exported', { f }), 6000);
}
function exportReport() {
  if (!ctl) return;
  if (ctl.endurance) return exportEnduranceCSV();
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
  if (what === 'sun') { cfg.look = cfg.look === 'sun' ? 'dark' : 'sun'; document.body.classList.toggle('sun', cfg.look === 'sun'); saveCfg(); }
});

// ---------- arranque ----------
applyStatic();
applyTrackImage();
newController();
if (cfg.autoConnect) connectLive();
setInterval(() => { if (dirty || mode === 'live') { dirty = false; try { render(); } catch (e) { console.error(e); } } }, 700);
if (!cfg.helpSeen && !process.env.SRK_DEMO) setTimeout(() => MODALS.help(), 1200);
if (cfg.autoUpdate) setTimeout(() => checkUpdates(false), 6000);
setInterval(() => { if (cfg.autoUpdate && !updBusy && (!upd || ['current', 'error'].includes(upd.state))) checkUpdates(false); }, 6 * 3600 * 1000);
window.__srk = { get ctl() { return ctl; }, startDemo, startReplay, connectLive, cfg, MODALS, checkUpdates };
if (process.env.SRK_DEMO) setTimeout(() => startDemo(+process.env.SRK_DEMO, +(process.env.SRK_UPTO || 0)), 300);
// para las capturas de prueba (test/shot.js): acceso a la interfaz desde fuera
if (process.env.SRK_SHOT) window.SRK_DEBUG = { get cfg() { return cfg; }, playMessages, newController, render: () => { dirty = true; } };
