'use strict';
// SRK Live para iPhone — la pantalla. Todo el cálculo es el mismo motor del ordenador (core.js).
const S = window.SRK;
const { EventController } = S.event;
const { Ranking } = S.ranking;
const { buildEvent } = S.sim;
const { driverKey, titleCase } = S.names;
const { sessionLabel } = S.formats;
const { t, setLang } = S.i18n;
const V = S.endView, EF = S.endForm, { EnduranceController } = S.enduranceLive;
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const IOS = !!window.SRK_IOS;

// ---------- el iPhone (o el navegador, para probar) ----------
const bridge = {
  async get(name) {
    if (!IOS) { try { return JSON.parse(localStorage.getItem('srk:' + name)); } catch (e) { return null; } }
    try { const r = await fetch('/__data/' + name); return r.ok ? await r.json() : null; } catch (e) { return null; }
  },
  async set(name, value) {
    if (!IOS) { try { localStorage.setItem('srk:' + name, JSON.stringify(value)); } catch (e) {} return; }
    try { await fetch('/__data/' + name, { method: 'PUT', body: JSON.stringify(value) }); } catch (e) {}
  },
  async setRaw(name, text) {
    if (!IOS) { try { localStorage.setItem('srk:' + name, text); } catch (e) {} return; }
    try { await fetch('/__data/' + name, { method: 'PUT', body: text }); } catch (e) {}
  },
  // Leer una página de Apex: el iPhone la pide por su cuenta (el navegador no puede, por las reglas de origen).
  async text(url) {
    if (!IOS) { const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.text(); }
    const r = await fetch('/__net', { method: 'POST', body: JSON.stringify([{ url, timeout: 15 }]) });
    const [one] = await r.json();
    if (!one || one.error) throw new Error((one && one.error) || 'sin respuesta');
    if (one.status !== 200) throw new Error('HTTP ' + one.status);
    return decodeURIComponent(escape(atob(one.body || '')));
  },
  notify(title, text) { if (IOS && cfg.notify) fetch('/__notify', { method: 'POST', body: JSON.stringify({ title, text }) }).catch(() => {}); },
  haptic(kind) { if (IOS && cfg.haptic) try { webkit.messageHandlers.haptic.postMessage(kind); } catch (e) {} },
  awake(on) { if (IOS) fetch('/__awake?on=' + (on ? 1 : 0)).catch(() => {}); },
  async info() { if (!IOS) return { app: 'dev', shell: 'dev' }; try { return await (await fetch('/__info')).json(); } catch (e) { return {}; } },
};

// ---------- ajustes ----------
const CIRCUITS = [
  { id: 'osona', name: "Circuit d'Osona", url: 'https://live.apex-timing.com/circuitosona/' },
  { id: 'vendrell', name: 'Karting Vendrell', url: 'https://live.apex-timing.com/karting-vendrell/' },
];
let cfg = { myName: 'JORDI CASTILLO ESTEBAN', circuitId: 'osona', lang: '', awake: true, notify: true, haptic: true, myKarts: {}, circuits: [], format: 'osona_sprint', end: null, endPresets: [], endManual: {}, endAl: {} };
let boxUi = null, demoCfg = null, demoAt = null, demoFrom = 0;
let ranking = null, ctl = null, mode = 'off', client = null, dirty = true, lastPos = null, demoTimer = null;

function allCircuits() { return CIRCUITS.concat((cfg.circuits || []).filter(c => c && c.id && c.url)); }
function circuit() { return allCircuits().find(c => c.id === cfg.circuitId) || CIRCUITS[0]; }
function lang() { return cfg.lang || 'es'; }
function saveCfg() { bridge.set('config.json', cfg); }
const isEnd = () => cfg.format === 'resistencia';
const cfgEnd = () => (cfg.end = cfg.end || JSON.parse(JSON.stringify(EF.DEFAULTS)));
const endNow = () => mode === 'demo' && demoCfg ? demoCfg : cfgEnd();

// ---------- formato ----------
const n2 = (v, d = 3) => (v == null || isNaN(v)) ? '—' : v.toFixed(d).replace('.', lang() === 'en' ? '.' : ',');
const sgn = (v, d = 3) => (v == null || isNaN(v)) ? '—' : (Math.abs(v) < 0.0005 ? '±0' : (v < 0 ? '−' : '+') + Math.abs(v).toFixed(d).replace('.', lang() === 'en' ? '.' : ','));
const pretty = s => titleCase(String(s || '').trim());
function lapStr(x) {
  if (x == null || !isFinite(x)) return '—';
  const m = Math.floor(x / 60), s = x - m * 60;
  return (m ? m + ':' + (s < 10 ? '0' : '') : '') + s.toFixed(3);
}

// ---------- conexión en directo ----------
async function startLive() {
  mode = 'live'; demoCfg = null;
  newController();
  if (ctl.endurance) ctl.recovering(true);
  const n = await evlog.open(cfg.circuitId);
  if (ctl.endurance) { ctl.applyManual(cfg.endManual[evlog.key] || []); ctl.recovering(false); }
  if (n) { const k = ctl.endurance ? ctl.sessions.length : ctl.model.order.length; if (k) showToast(t('event_kept', { n: k })); }
  dirty = true;
  connect();
}
async function connect() {
  stopDemo();
  if (client) { client.stop = true; try { client.ws.close(); } catch (e) {} }
  const c = { stop: false, ws: null, retry: 0 };
  client = c;
  setChip('wait', t('connecting'));
  try {
    const base = S.apexurl.liveBase(circuit().url);
    const js = await bridge.text(base + 'javascript/config.js');
    const host = (js.match(/configHost\s*=\s*["']([^"']+)/) || [])[1] || 'live-data.apex-timing.com';
    const port = +((js.match(/configPort\s*=\s*(\d+)/) || [])[1] || 0);
    if (!port) throw new Error('config.js');
    c.cfg = { host, port };
    await bridge.set('lastConfig.json', { id: cfg.circuitId, host, port });
  } catch (e) {
    const saved = await bridge.get('lastConfig.json');       // sin internet para config.js: el último que funcionó
    if (saved && saved.id === cfg.circuitId) c.cfg = saved;
    else { setChip('off', t('no_connection')); $('#connInfo').textContent = e.message; return retry(c); }
  }
  open(c, false);
}
function retry(c) {
  if (c.stop) return;
  setTimeout(() => { if (!c.stop && client === c) connect(); }, Math.min(20000, 3000 * (++c.retry)));
}
function open(c, plain) {
  if (c.stop) return;
  const { host, port } = c.cfg;
  const url = plain ? `ws://${host}:${port + 2}/` : `wss://${host}:${port + 3}/`;
  $('#connInfo').textContent = url;
  let opened = false;
  const ws = new WebSocket(url);
  c.ws = ws;
  ws.onopen = () => { opened = true; c.retry = 0; mode = 'live'; setChip('live', t('live_word')); };
  ws.onmessage = ev => { feed(String(ev.data)); };
  ws.onclose = () => {
    if (c.stop || client !== c) return;
    setChip('wait', t('reconnecting'));
    if (!opened && !plain) return setTimeout(() => open(c, true), 800);
    setTimeout(() => open(c, plain), Math.min(20000, 2000 * (++c.retry)));
  };
  ws.onerror = () => {};
}
function feed(msg) {
  if (!ctl) return;
  const ts = Date.now() / 1000;
  ctl.feed(msg, ctl.endurance ? (mode === 'demo' ? demoAt : ts * 1000) : ts);
  if (mode === 'live') evlog.add(ts, msg);
  dirty = true;
}

// ---------- el evento de hoy, guardado en el iPhone ----------
// iOS puede cerrar la app en segundo plano a mitad de evento: sin esto se perderían las sesiones anteriores
// (los karts aprendidos, Gold/Silver, los puntos). Se guarda todo lo que llega, en trozos, y al volver a
// abrir la app se vuelve a pasar por el motor, igual que hace el ordenador con su grabación.
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const evlog = {
  key: null, idx: 0, buf: [], bytes: 0, changed: false, sessions: 0,
  dir() { return 'events/' + this.key + '/'; },
  async open(circuitId) {
    await this.flush();
    this.key = today() + '_' + circuitId;
    const meta = await bridge.get(this.dir() + 'meta.json');
    this.idx = meta && meta.chunks ? meta.chunks : 0;
    this.buf = []; this.bytes = 0; this.changed = false;
    let n = 0;
    for (let i = 0; i < this.idx; i++) {
      const part = await bridge.get(this.dir() + 'c' + i + '.json');
      if (Array.isArray(part)) for (const [ts, m] of part) { try { ctl.feed(m, ctl.endurance ? ts * 1000 : ts); n++; } catch (e) {} }
    }
    return n;
  },
  add(ts, m) {
    if (!this.key || !String(m).trim()) return;
    this.buf.push([ts, m]); this.bytes += m.length; this.changed = true;
  },
  async flush() {
    if (!this.key || !this.changed) return;
    this.changed = false;
    const i = this.idx, dir = this.dir(), body = JSON.stringify(this.buf);
    if (this.bytes > 250000) { this.idx = i + 1; this.buf = []; this.bytes = 0; }   // trozo lleno: lo nuevo va a otro
    await bridge.setRaw(dir + 'c' + i + '.json', body);
    await bridge.set(dir + 'meta.json', { chunks: i + 1, circuit: cfg.circuitId, date: today() });
  },
  async clear() {
    if (!this.key) return;
    await bridge.set(this.dir() + 'meta.json', { chunks: 0, circuit: cfg.circuitId, date: today() });
    this.idx = 0; this.buf = []; this.bytes = 0; this.changed = false;
  },
};
setInterval(() => { evlog.flush(); }, 3000);

// ---------- demo ----------
function stopDemo() { if (demoTimer) { clearTimeout(demoTimer); demoTimer = null; } }
function startDemo() {
  if (client) { client.stop = true; try { client.ws.close(); } catch (e) {} client = null; }
  stopDemo();
  evlog.flush(); evlog.key = null;
  mode = 'demo'; demoCfg = null;
  if (isEnd()) return startEndDemo();
  newController();
  setChip('demo', 'DEMO');
  const ps = ranking.data.pilots, me = driverKey(cfg.myName);
  const j = Math.max(0, ps.findIndex(p => p.key === me));
  const pick = ps.slice(Math.max(0, j - 18), j + 12).map(p => ({ name: p.piloto, lvl: p.lvl - ps[0].lvl }));
  if (!pick.find(p => driverKey(p.name) === me)) pick.push({ name: cfg.myName, lvl: 0.9 });
  const msgs = buildEvent(pick, { seed: Math.floor(Math.random() * 1e6) }).msgs;
  let i = 0;
  const t0 = msgs[0][0];
  const step = () => {
    const until = (Date.now() / 1000 - start) * 90 + t0;          // 90× más rápido que de verdad
    while (i < msgs.length && msgs[i][0] <= until) { feed(msgs[i][1]); i++; }
    if (i < msgs.length) demoTimer = setTimeout(step, 60);
    else { demoTimer = null; setChip('demo', t('demo_end')); }
  };
  const start = Date.now() / 1000;
  step();
}

// Resistencia inventada: empieza a mitad de carrera, con las columnas apuntadas
function startEndDemo() {
  const d = S.endmsgs.buildEndurance({ seed: 1 + Math.floor(Math.random() * 500) }), c = d.cfg, SP = 10;
  demoCfg = Object.assign({}, EF.DEFAULTS, { nKarts: c.nKarts, cols: c.cols, rows: c.rows, pitMin: c.pitMin, stintMinMin: c.stintMin, stintMaxMin: c.stintMax, stops: c.stops, myTeams: [d.teams[0].id], rivals: [d.teams[2].id, d.teams[4].id], eqOn: true });
  newController(); setChip('demo', 'DEMO');
  const M = d.msgs, T = d.t0 + (d.end - d.t0) * 0.55, shift = Date.now() - T; let i = 0;
  ctl.recovering(true); while (i < M.length && M[i][0] < T) { ctl.feed(M[i][1], M[i][0] + shift); i++; }
  const id = {}, n = {}; d.teams.forEach(x => { id[x.simId] = x.id; });
  for (const e of d.sim.ev) if (e.type === 'pitIn' && e.ts < T) ctl.apply({ type: 'column', v: { team: id[e.team], stopNo: n[e.team] = (n[e.team] || 0) + 1, col: e.col } });
  for (const l of ctl.engine.stopLog(1)) ctl.apply({ type: 'column', v: { team: l.team, stopNo: l.stopNo, col: null } });
  ctl.recovering(false);
  const start = Date.now(), step = () => { demoAt = start + (Date.now() - start) * SP; while (i < M.length && M[i][0] + shift <= demoAt) { ctl.feed(M[i][1], M[i][0] + shift); i++; } dirty = true; if (i < M.length) demoTimer = setTimeout(step, 150); else setChip('demo', t('demo_end')); };
  step();
}
// Foto de los datos para la pantalla de resistencia (la misma que manda el ordenador a los móviles)
function endSnap() {
  const now = mode === 'demo' ? demoAt : Date.now(), v = ctl.view(now), e = endNow(), w = ctl.engine.manual.wet;
  const snap = V.snapshot(v, { now, myTeams: e.myTeams, rivals: e.rivals, colNames: e.colNames, eqOn: true, wetMode: w.length ? w[w.length - 1].mode : 'auto', circuit: mode === 'demo' ? t('demo_endur') : circuit().name, title: v.cur ? [ctl.apex.titles.title1, v.cur.label].filter(Boolean).join(' · ') : t('no_session') });
  snap.alerts = (ctl.alerts || []).filter(a => cfg.endAl[EF.groupOf(a.type)] !== false).slice(0, 8).map(a => ({ id: a.id, kind: a.kind, type: a.type, ts: a.ts, text: V.alertText(a, e.colNames) }));
  return snap;
}
function endApply(m) {
  if (!ctl || !ctl.endurance) return null;
  if (m.type === 'wet' && mode === 'demo') m.v.ts = demoAt;
  const r = ctl.apply(m); if (!r) return null;
  if (mode === 'live' && evlog.key) {
    cfg.endManual[evlog.key] = (cfg.endManual[evlog.key] || []).filter(x => !(x.type === r.type && r.type !== 'wet' && x.v.team === r.v.team && x.v.stopNo === r.v.stopNo)).concat([{ type: r.type, v: r.v }]);
    const ks = Object.keys(cfg.endManual).sort(); while (ks.length > 8) delete cfg.endManual[ks.shift()];
    saveCfg();
  }
  dirty = true; return r;
}
// La pantalla de resistencia se carga la primera vez que hace falta
window.SRKBOX = S.require;
window.SRKBOX_LOCAL = { start(api) { boxUi = api; dirty = true; }, act: endApply, haptic: k => bridge.haptic(k), settings(on) { document.body.classList.toggle('show-set', on); if (on) showPane('Set'); } };
function layout() {
  const on = isEnd(); document.body.classList.toggle('mode-end', on); $('#endApp').classList.toggle('hidden', !on);
  $('#btnEndCfg').classList.toggle('hidden', !on); $('#myFormat').textContent = on ? t('fmt_end') : 'Open Sprint Osona';
  if (!on) document.body.classList.remove('show-set');
  if (on && !boxUi) { const s = document.createElement('script'); s.src = 'box.js'; document.body.appendChild(s); } else if (on) { boxUi.reset(); boxUi.texts(); }
}

// ---------- pantalla ----------
function setChip(kind, text) {
  const el = $('#chip');
  el.className = 'chip ' + kind;
  el.textContent = text;
}
function newController() {
  if (isEnd()) {
    const e = endNow();
    ctl = new EnduranceController({ myTeams: e.myTeams, rivals: e.rivals, engine: Object.assign(EF.engineOpts(e), { particles: 350 }) });
    ctl.endurance = true;
    ctl.on('alert', a => {
      if (cfg.endAl[EF.groupOf(a.type)] === false) return;
      bridge.haptic(a.kind === 'good' ? 'success' : a.kind === 'info' ? 'selection' : 'warning');
      if (mode === 'live') bridge.notify('SRK Live', V.alertText(a, endNow().colNames));
    });
    dirty = true; return;
  }
  ctl = new EventController(ranking, { myName: cfg.myName, format: 'osona_sprint', myKarts: cfg.myKarts });
  ctl.on('alert', a => {
    if (a.kind === 'bad' || a.kind === 'red') bridge.haptic('warning');
    else if (a.kind === 'good') bridge.haptic('success');
    bridge.notify('SRK Live', a.text);
  });
  dirty = true;
}

function render() {
  if (!ctl) return;
  if (ctl.endurance) { V.patch($('#alerts'), ''); $('#circuit').textContent = circuit().name; $('#sessTitle').textContent = ctl.cur ? ctl.cur.label || t('end_kind_race') : t('no_session'); $('#eventInfo').textContent = mode === 'demo' ? 'DEMO' : t('ph_event_info', { n: ctl.sessions.length }); if (boxUi) boxUi.take(endSnap()); return; }
  const v = ctl.view();
  renderHead(v); renderAlerts(v); renderPre(v); renderYou(v); renderLive(v); renderKarts(v); renderEventInfo(v);
}
function renderHead(v) {
  const cur = ctl.model.sessions[ctl.current];
  $('#circuit').textContent = circuit().name;
  $('#sessTitle').textContent = cur ? cur.label : (mode === 'off' ? 'SRK Live' : t('no_session'));
}
function renderAlerts(v) {
  V.patch($('#alerts'), v.alerts.slice(0, 6).map(a => `<div class="alert k-${esc(a.kind)}" data-key="${esc(a.id)}">${esc(a.text)}</div>`).join(''));
}
function renderYou(v) {
  const f = v.focus, tg = f.target, cur = ctl.model.sessions[ctl.current];
  const live = tg && tg.live;
  const me = cur && cur.results && cur.results.find(r => r.key === v.meKey);
  $('#youLbl').textContent = live ? t('on_track') : tg ? t('next_race') : f.last ? t('last_race') : t('your_race');
  // posición grande
  let pos = null, kartTxt = '—', note = '';
  if (live && me) { pos = me.rank || (cur.results.indexOf(me) + 1); }
  else if (tg && f.mine) pos = f.expPos;
  else if (!tg && f.last) pos = f.last.pos;
  $('#youPos').textContent = pos ? 'P' + pos : 'P–';
  const kNum = me ? me.kart : (f.mine && f.mine.kart != null ? f.mine.kart : (f.last ? f.last.kart : null));
  const kk = kNum != null ? v.fit.kartMap[String(kNum)] : null;
  kartTxt = kNum != null ? t('kart_word') + ' ' + kNum + (kk ? ' · ' + sgn(kk.eff, 2) + ' s' : '') : t('kart_to_draw');
  if (live && me) note = `${t('last_word')} ${lapStr(me.last)} · ${t('best_word')} ${lapStr(me.best)}`;
  else if (tg && f.mine) { const pr = f.mine.probs, top3 = pr.slice(0, 3).reduce((a, b) => a + b, 0); note = t('podium_win', { p: Math.round(top3 * 100), w: Math.round(pr[0] * 100) }); }
  else if (f.last) note = t('best_lap', { t: lapStr(f.last.best) });
  else note = mode === 'off' ? t('connect_or_demo') : t('waiting_plain');
  $('#youKart').textContent = kartTxt;
  $('#youNote').textContent = note;
  if (pos && pos !== lastPos && live) { bridge.haptic('selection'); }
  if (live) lastPos = pos;
  // huecos con el de delante y el de atrás
  const gaps = $('#youGaps');
  if (live && me && cur) {
    const list = cur.results;
    const i = list.indexOf(me);
    // En carrera el hueco real; en entrenos, la diferencia de la mejor vuelta (que es lo que se puede comparar).
    const box = (r, up) => {
      if (!r) return '';
      let val = '—', cls = '';
      if (r.gapS != null && me.gapS != null) val = n2(Math.abs(r.gapS - me.gapS), 1) + ' s';   // lo que te separa en pista
      else if (r.best && me.best) { const d = r.best - me.best; val = 'Δ ' + sgn(d, 2); cls = d < 0 ? 'neg' : 'pos'; }
      return `<div><div class="who">${up ? '▲' : '▼'} ${esc(pretty(r.name))}</div><div class="gv ${cls}">${val}</div></div>`;
    };
    gaps.innerHTML = box(list[i - 1], true) + box(list[i + 1], false);
  } else gaps.innerHTML = '';
  // dónde puedes acabar
  const dist = $('#youDist');
  if (tg && f.mine && !live) {
    const pr = f.mine.probs, mx = Math.max(...pr);
    dist.innerHTML = pr.map((q, i) => `<div class="b ${i + 1 === f.expPos ? 'exp' : (i < 3 ? 'top' : '')}"><i style="height:${Math.max(2, q / mx * 100)}%"></i><span>${i + 1}</span></div>`).join('');
  } else dist.innerHTML = '';
  // a quién cazas
  const ch = f.chase;
  $('#chaseSub').textContent = tg && tg.live && tg.laps ? t(Math.round(tg.laps) === 1 ? 'lap_left_1' : 'laps_left_n', { n: Math.round(tg.laps) }) : '';
  const row = (c, up) => {
    const late = tg && tg.laps && c.laps > tg.laps;
    return `<div class="crow ${up ? 'up' : 'down'} ${late ? 'late' : ''}"><div class="ar">${up ? '▲' : '▼'}</div>
      <div class="nm">${esc(pretty(c.name))}${c.kart != null ? ` <span class="gp">#${esc(c.kart)}</span>` : ''}</div>
      <div class="gp">${sgn(c.gap, 1)}</div><div class="lp">${late ? t('not_in_time') : t('in_laps', { n: c.laps.toFixed(1) })}</div></div>`;
  };
  let html = '';
  if (ch && ch.catching.length) html += `<div class="sh">${t('you_catch')}</div>` + ch.catching.slice(0, 4).map(c => row(c, true)).join('');
  if (ch && ch.threat.length) html += `<div class="sh">${t('catches_you')}</div>` + ch.threat.slice(0, 4).map(c => row(c, false)).join('');
  $('#chase').innerHTML = html || `<div class="empty">${t(ch ? 'chase_nobody' : 'chase_none')}</div>`;
  // parciales
  const s = v.sectors;
  const secCard = $('#secCard');
  if (!s || !s.rows.length || s.rows.every(r => r.loss <= 0.0005)) secCard.classList.add('hidden');
  else {
    secCard.classList.remove('hidden');
    $('#secLbl').innerHTML = `${t('sectors_title')} <span class="sub">${esc(s.session)}</span>`;
    const mx = Math.max(0.05, ...s.rows.map(r => r.loss));
    $('#sectors').innerHTML = s.rows.map(r => `<div class="srw"><span>${t('sector_n', { n: r.sector })}</span>
      <span class="bar"><i style="width:${Math.max(2, r.loss / mx * 100)}%"></i></span><span class="v">${sgn(r.loss, 2)}</span></div>`).join('');
  }
  // gold/silver y puntos
  const gs = f.gs || {}, gv = $('#gsVal');
  if (gs.single) { gv.textContent = t('not_apply'); gv.className = 'v'; $('#gsSub').textContent = t('single_group'); }
  else if (gs.final) { gv.textContent = gs.final.tier === 'gold' ? 'GOLD' : 'SILVER'; gv.className = 'v ' + gs.final.tier; $('#gsSub').textContent = t('confirmed_pf'); }
  else if (gs.pGold != null) { gv.textContent = Math.round(gs.pGold * 100) + ' %'; gv.className = 'v ' + (gs.pGold >= 0.5 ? 'gold' : 'silver'); $('#gsSub').textContent = t('prob_gold', { c: gs.cut, n: gs.groupSize }); }
  else { gv.textContent = '—'; gv.className = 'v'; $('#gsSub').textContent = t('after_practice'); }
  const pts = f.pts || { rows: [], total: 0 };
  $('#ptsVal').textContent = pts.total;
  $('#ptsSub').textContent = pts.rows.length ? pts.rows.map(r => `${r.pos}º · ${r.pts}`).join(' · ') : t('points_note');
}
// Lo que hace falta ANTES de subirte: tu próximo kart frente al mejor, y la lista de karts.
function renderPre(v) {
  const f = v.focus || {}, tg = f.target, cur = ctl.model.sessions[ctl.current];
  const live = tg && tg.live;
  const me = cur && cur.results && cur.results.find(r => r.key === v.meKey);
  let k = null, sess = '';
  if (live && me) { k = me.kart; sess = cur.label; }
  else if (tg && f.mine) { k = f.mine.kart; sess = tg.label; }
  $('#nkLbl').textContent = live && me ? t('kart_now_lbl') : t('next_kart_lbl');
  $('#nkSess').textContent = sess;
  const seen = (v.fit.karts || []).filter(x => x.nSes > 0).slice().sort((a, b) => a.eff - b.eff);
  const kk = k != null ? seen.find(x => String(x.kart) === String(k)) : null;
  $('#nkNum').textContent = k != null ? '#' + k : '#–';
  const rank = $('#nkRank'), best = $('#nkBest');
  if (k == null) { rank.textContent = t('kart_to_draw'); best.textContent = t('kart_next_hint'); return; }
  if (!kk) { rank.textContent = t('kart_no_data'); best.textContent = ''; return; }
  const pos = seen.indexOf(kk) + 1;
  rank.innerHTML = `${esc(t('kart_rank', { n: pos, t: seen.length }))} · <span class="${kk.label === 'avion' ? 'fast' : kk.label === 'pote' ? 'slow' : ''}">${sgn(kk.eff, 2)} s</span>`;
  const top = seen[0];
  best.innerHTML = top === kk ? esc(t('is_best')) : t('to_best', { k: esc(top.kart), d: n2(kk.eff - top.eff, 2) });
}
function renderEventInfo(v) {
  $('#eventInfo').textContent = mode === 'demo' ? 'DEMO' : t('ph_event_info', { n: v.sessions.length });
}
let toastTimer = null;
function showToast(text) {
  const el = $('#toast');
  el.textContent = text; el.classList.remove('hidden');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.add('hidden'), 5000);
}
function renderLive(v) {
  const cur = ctl.model.sessions[ctl.current];
  if (!cur || !cur.results.length) { $('#liveRows').innerHTML = `<div class="empty">${t('waiting_start')}</div>`; $('#liveSub').textContent = ''; }
  else {
    const km = v.fit.kartMap, bestAll = Math.min(...cur.results.map(r => r.best || 999));
    $('#liveSub').textContent = t('n_drivers', { n: cur.results.length });
    $('#liveRows').innerHTML = cur.results.map((r, i) => {
      const k = km[String(r.kart)];
      return `<div class="lrow ${r.key === v.meKey ? 'isme' : ''}"><span class="p">${r.rank || i + 1}</span>
        <span class="kb ${k ? k.label : ''}">${esc(r.kart)}</span>
        <span class="nm">${esc(pretty(r.name))}</span>
        <span class="tm ${r.best === bestAll ? 'best' : ''}">${lapStr(r.last)}</span></div>`;
    }).join('');
  }
  const rows = v.sessions.slice().reverse();
  $('#sessCard').classList.toggle('hidden', !rows.length);
  $('#sessRows').innerHTML = rows.map(s => {
    const me = s.results && s.results.find(r => r.key === v.meKey);
    const pos = me ? s.results.indexOf(me) + 1 : null;
    return `<div class="srow"><span class="n">${esc(s.label)}</span><span class="r">${pos ? 'P' + pos + (me.kart != null ? ' · ' + t('kart_word').toLowerCase() + ' ' + me.kart : '') : '—'}</span></div>`;
  }).join('');
}
function renderKarts(v) {
  const ks = v.fit.karts, el = $('#kartRows');
  if (!ks.length) { el.innerHTML = `<div class="empty">${t('karts_empty')}</div>`; $('#kartSub').textContent = ''; $('#kartAdvice').textContent = ''; return; }
  const mine = new Set(v.myKartsSeen.map(k => String(k.kart)).concat(v.myKartsKnown.map(k => String(k.kart))));
  const R = Math.max(0.35, ...ks.map(k => Math.abs(k.eff) + k.sd));
  const solid = ks.reduce((a, k) => a + k.solidez, 0) / ks.length;
  if (v.fit.wetNow) $('#kartSub').dataset.wet = '1'; else delete $('#kartSub').dataset.wet;
  $('#kartSub').innerHTML = t('karts_sub', { n: ks.length, a: ks.filter(k => k.label === 'avion').length, p: ks.filter(k => k.label === 'pote').length, s: Math.round(solid * 100) }) + (v.fit.wetNow ? ' · <b>' + t('karts_wet_now') + '</b>' : '');
  el.innerHTML = ks.map(k => {
    const mid = 50, w = Math.abs(k.eff) / R * 50, left = k.eff < 0 ? mid - w : mid;
    const lo = (k.eff - k.sd) / R * 50 + mid, hi = (k.eff + k.sd) / R * 50 + mid;
    if (!k.nSes) return `<div class="krow nodata ${mine.has(String(k.kart)) ? 'isme' : ''}"><span class="n">${esc(k.kart)}</span><span class="bar"></span><span class="v">—</span><span class="tg">${t('kart_no_data_s')}</span></div>`;
    return `<div class="krow ${mine.has(String(k.kart)) ? 'isme' : ''}"><span class="n">${esc(k.kart)}</span>
      <span class="bar"><u style="left:${Math.max(0, lo)}%;width:${Math.max(1, hi - lo)}%"></u><i class="${k.label === 'avion' ? 'fast' : k.label === 'pote' ? 'slow' : ''}" style="left:${left}%;width:${Math.max(1.5, w)}%"></i></span>
      <span class="v">${sgn(k.eff, 2)}${k.nSes > 1 && k.trend >= 0.15 ? '<small class="slow">↓</small>' : k.nSes > 1 && k.trend <= -0.15 ? '<small class="fast">↑</small>' : ''}</span><span class="tg ${k.label === 'avion' ? 'fast' : k.label === 'pote' ? 'slow' : ''}">${k.label === 'avion' ? t('tag_fast') : k.label === 'pote' ? t('tag_slow') : ''}</span></div>`;
  }).join('');
  const ad = v.advice;
  $('#kartAdvice').innerHTML = ad && ad.best && ad.best.length ? t('advice_pick', { good: '<b>' + ad.best.map(k => esc(k.kart)).join(', ') + '</b>', bad: '<b>' + ad.worst.map(k => esc(k.kart)).join(', ') + '</b>' }) : '';
}

// ---------- textos fijos ----------
function applyStatic() {
  const set = (id, k) => { const el = $(id); if (el) el.textContent = t(k); };
  set('#tabPre', 'tab_pre'); set('#tabRace', 'tab_race'); set('#tabLive', 'tab_live'); set('#tabSet', 'tab_settings');
  set('#lblAddCircuit', 'ph_add_circuit'); set('#lblEndCfg', 'ph_end_cfg'); set('#lblEvent', 'nav_event'); if (isEnd()) set('#myFormat', 'fmt_end'); set('#btnNewEvent', 'ph_new_event');
  set('#setWho', 'ph_driver'); set('#lblAwake', 'ph_awake'); set('#lblNotify', 'ph_notify'); set('#lblHaptic', 'ph_haptic');
  set('#lblLang', 'language'); set('#lblConn', 'ph_connection'); set('#btnReconnect', 'ph_reconnect'); set('#btnDemo', 'nav_demo');
  set('#sheetClose', 'close');
  set('#chaseLbl', 'you_catch_title'); set('#ptsLbl', 'points_title'); set('#liveLbl', 'on_track');
  set('#sessLbl', 'sessions_title'); set('#kartLbl', 'karts_title');
  $('#myName').textContent = pretty(cfg.myName);
  $('#myCircuit').textContent = circuit().name;
  document.documentElement.lang = lang();
  for (const b of document.querySelectorAll('#langSegs button')) b.classList.toggle('on', b.dataset.l === lang());
}

// ---------- hoja de abajo ----------
function sheet(title, html, onPick) {
  $('#sheetTtl').textContent = title;
  $('#sheetBody').innerHTML = html;
  $('#sheet').classList.remove('hidden');
  $('#sheetBody').onclick = e => {
    const b = e.target.closest('.pick');
    if (!b) return;
    onPick(b.dataset.v);
    $('#sheet').classList.add('hidden');
  };
}
$('#sheetClose').onclick = () => $('#sheet').classList.add('hidden');
$('#sheet').onclick = e => { if (e.target.id === 'sheet') $('#sheet').classList.add('hidden'); };

$('#btnName').onclick = () => {
  const cur = ctl && ctl.model && ctl.model.sessions[ctl.current];
  const names = cur && cur.results ? cur.results.map(r => r.name) : [];
  const all = names.length ? names : (ranking ? ranking.data.pilots.slice(0, 60).map(p => p.piloto) : []);
  sheet(t('ph_driver'), all.map(n => `<button class="pick ${driverKey(n) === driverKey(cfg.myName) ? 'on' : ''}" data-v="${esc(n)}">${esc(pretty(n))}</button>`).join(''), v => {
    cfg.myName = v; saveCfg(); if (ctl && ctl.setMe) ctl.setMe(v); applyStatic(); dirty = true;
  });
};
$('#btnCircuit').onclick = () => {
  const own = new Set((cfg.circuits || []).map(c => c.id));
  sheet(t('ph_circuit'), allCircuits().map(c => `<div class="pickrow"><button class="pick ${c.id === cfg.circuitId ? 'on' : ''}" data-v="${esc(c.id)}">${esc(c.name)}<small>${esc(c.url)}</small></button>${own.has(c.id) ? `<button class="btn rm" data-rm="${esc(c.id)}">${esc(t('ph_remove'))}</button>` : ''}</div>`).join(''), v => {
    cfg.circuitId = v; saveCfg(); applyStatic(); startLive();
  });
  $('#sheetBody').addEventListener('click', e => {
    const b = e.target.closest('[data-rm]'); if (!b) return;
    e.stopPropagation();
    cfg.circuits = (cfg.circuits || []).filter(c => c.id !== b.dataset.rm);
    if (cfg.circuitId === b.dataset.rm) { cfg.circuitId = CIRCUITS[0].id; startLive(); }
    saveCfg(); applyStatic(); $('#sheet').classList.add('hidden');
  }, { once: true, capture: true });
};
// Un circuito nuevo: basta con el enlace de su live timing (live.apex-timing.com/<nombre>/ o www.apex-timing.com/live-timing/<nombre>/)
$('#btnAddCircuit').onclick = () => {
  sheet(t('ph_add_circuit'), `<label class="fld"><span>${esc(t('ph_circuit_name'))}</span><input data-f="name" autocomplete="off"></label>
    <label class="fld"><span>${esc(t('ph_circuit_url'))}</span><input data-f="url" autocomplete="off" autocapitalize="off" inputmode="url" placeholder="Enlace de Apex Timing"></label>
    <div class="s err" data-f="err"></div>
    <button class="btn wide primary" data-f="add">${esc(t('ph_add'))}</button>`, () => {});
  const F = k => $('#sheetBody').querySelector(`[data-f="${k}"]`);
  F('add').onclick = () => {
    const name = F('name').value.trim();
    const p = S.apexurl.parseLiveUrl(F('url').value);
    if (!p) { F('err').textContent = t('ph_bad_url'); return; }
    const slug = p.slug;
    const c = { id: 'u_' + slug, name: name || slug, url: p.base };
    cfg.circuits = (cfg.circuits || []).filter(x => x.id !== c.id).concat([c]);
    cfg.circuitId = c.id; saveCfg(); applyStatic(); $('#sheet').classList.add('hidden'); startLive();
  };
};
$('#btnNewEvent').onclick = async () => { if (evlog.key) { delete cfg.endManual[evlog.key]; saveCfg(); } await evlog.clear(); startLive(); };
$('#swAwake').onchange = e => { cfg.awake = e.target.checked; saveCfg(); bridge.awake(cfg.awake); };
$('#swNotify').onchange = e => { cfg.notify = e.target.checked; saveCfg(); };
$('#swHaptic').onchange = e => { cfg.haptic = e.target.checked; saveCfg(); };
$('#btnReconnect').onclick = () => { startLive(); };
$('#btnDemo').onclick = () => startDemo();
$('#langSegs').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  cfg.lang = setLang(b.dataset.l); saveCfg(); applyStatic();
  if (ctl && !ctl.endurance) for (const ss of Object.values(ctl.model.sessions)) if (ss && ss.cls) ss.label = sessionLabel(ss.cls);
  if (boxUi && isEnd()) { boxUi.texts(); }
  dirty = true;
};
function showPane(k) {
  for (const x of document.querySelectorAll('#tabs button')) x.classList.toggle('on', x.dataset.p === k);
  for (const p of document.querySelectorAll('.pane')) p.classList.add('hidden');
  $('#pane' + k).classList.remove('hidden');
  $('#panes').scrollTop = 0;
}
$('#btnFormat').onclick = () => sheet(t('format'), [['osona_sprint', 'Open Sprint Osona'], ['resistencia', t('fmt_end')]].map(([k, n]) => `<button class="pick ${cfg.format === k ? 'on' : ''}" data-v="${k}">${n}</button>`).join(''), v => {
  if (v === cfg.format) return; cfg.format = v; saveCfg(); if (v !== 'resistencia') showPane('Pre'); layout(); startLive();
});
$('#btnEndCfg').onclick = () => endForm();
function endForm(draft) {
  const end = Object.assign({}, cfgEnd(), draft || {});
  sheet(t('nav_event'), EF.toolsHtml(cfg.endPresets || [], esc) + `<div class="form">${EF.enduranceForm(end, esc)}</div><div class="chks">${Object.keys(EF.GROUPS).map(g => `<label><input type="checkbox" data-al="${g}" ${cfg.endAl[g] !== false ? 'checked' : ''}> ${t('al_g_' + g)}</label>`).join('')}</div><button class="btn wide primary" id="endSave">${t('save')}</button>`, () => {});
  const b = $('#sheetBody');
  EF.wireTools(b, { presets: () => cfg.endPresets || [], savePresets: l => { cfg.endPresets = l; saveCfg(); }, reopen: d => endForm(d) }, esc);
  b.querySelector('#endSave').onclick = () => {
    Object.assign(cfgEnd(), EF.readEnduranceForm(b)); b.querySelectorAll('[data-al]').forEach(x => { cfg.endAl[x.dataset.al] = x.checked; }); saveCfg();
    if (ctl && ctl.endurance && mode === 'live') { ctl.setTeams(cfg.end.myTeams, cfg.end.rivals); ctl.setConfig(Object.assign(EF.engineOpts(cfg.end), { particles: 350 })); }
    $('#sheet').classList.add('hidden'); dirty = true;
  };
}
$('#tabs').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  showPane(b.dataset.p);
  bridge.haptic('selection');
};

// ---------- arranque ----------
async function boot() {
  const saved = await bridge.get('config.json');
  if (saved) cfg = Object.assign(cfg, saved);
  if (!cfg.lang) {
    const sys = (navigator.language || 'es').toLowerCase();
    cfg.lang = sys.startsWith('ca') ? 'ca' : sys.startsWith('en') ? 'en' : 'es';
    saveCfg();
  }
  setLang(cfg.lang);
  $('#swAwake').checked = cfg.awake; $('#swNotify').checked = cfg.notify; $('#swHaptic').checked = cfg.haptic;
  const rk = await (await fetch('ranking_base.json')).json().catch(() => null);
  ranking = new Ranking(rk);
  applyStatic();
  const info = await bridge.info();
  $('#verInfo').textContent = 'v' + (info.app || '—') + (info.shell && info.shell !== info.app ? ' · ' + t('ph_shell', { v: info.shell }) : '');
  bridge.awake(cfg.awake);
  if (IOS && cfg.notify) setTimeout(() => fetch('/__notify-ask').catch(() => {}), 1200);
  layout();
  await startLive();
  setInterval(() => { if (dirty || (ctl && ctl.endurance)) { dirty = false; render(); } }, 700);
  render();
  if (IOS) fetch('/__booted').catch(() => {});
}
window.SRK_resumed = () => { dirty = true; if (mode === 'live' && (!client || !client.ws || client.ws.readyState > 1)) connect(); };
boot().catch(e => {
  document.body.innerHTML = '<pre style="color:#e8a7ab;padding:1rem;font-size:.8rem">' + esc(e.stack || e.message) + '</pre>';
  if (IOS) fetch('/__bootfail', { method: 'POST', body: String(e && e.stack || e) }).catch(() => {});
});

document.addEventListener('visibilitychange', () => { if (document.hidden) evlog.flush(); });
window.addEventListener('pagehide', () => { evlog.flush(); });
