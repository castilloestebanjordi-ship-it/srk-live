'use strict';
// El box en el móvil. Recibe la foto de los datos y manda lo que se apunta. Los datos vienen del ordenador (página
// del código QR) o, en la app del iPhone, del propio teléfono (window.SRKBOX_LOCAL). Si se corta la conexión con
// el ordenador, lo apuntado espera en el móvil y sale al volver.
(function () {
  const LOCAL = window.SRKBOX_LOCAL || null;
  const V = window.SRKBOX('endView'), I = window.SRKBOX('i18n'), TH = window.SRKBOX('themes'), t = I.t, $ = s => document.querySelector(s);
  const BASE = location.pathname.replace(/\/?$/, '/'), store = { get(k) { try { return JSON.parse(sessionStorage.getItem('srk:' + k)); } catch (e) { return null; } }, set(k, v) { try { sessionStorage.setItem('srk:' + k, JSON.stringify(v)); } catch (e) {} } };
  let ws = null, S = null, role = 'view', retry = 0, tab = store.get('tab') || 'Box', queue = store.get('queue') || [], undo = null, seq = 0, lastMsg = 0, sound = false, ac = null, seen = null, off = 0, kartOf = null, dead = false;
  const TABS = [['Box', 'bx_box', 'M4 5h16v14H4zM12 5v14M4 12h16'], ['Stint', 'bx_stint', 'M12 7v5l3 2M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z'], ['Race', 'bx_race', 'M5 20V10M12 20V4M19 20v-7'], ['Drivers', 'bx_drivers', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20c1-4 4-6 8-6s7 2 8 6']];
  if (LOCAL) TABS.push(['Set', 'tab_settings', 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM9 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4z']);
  const ico = d => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;

  function texts() {
    document.documentElement.lang = I.lang(); if (LOCAL && tab === 'Set') tab = 'Box';
    const set = (id, k) => { $(id).textContent = t(k); };
    set('#hLog', 'end_log_title'); set('#hBox', 'end_in_box'); set('#hFc', 'end_fc_title'); set('#hRv', 'end_rv_title'); set('#sRv', 'end_rv_sub'); set('#hTb', 'end_tab_table'); set('#hDr', 'end_dr_title'); set('#bUndo', 'bx_undo'); set('#bsOk', 'bx_ok'); set('#bsDel', 'bx_del');
    $('#bTabs').innerHTML = TABS.map(([k, n, d]) => `<button data-p="${k}" class="${k === tab ? 'on' : ''}">${ico(d)}<span>${t(n)}</span></button>`).join('');
    paintSound(); show(tab);
  }
  function show(k) { tab = k; store.set('tab', k); if (LOCAL) LOCAL.settings(k === 'Set'); TABS.forEach(([n]) => { const p = $('#p' + n); if (p) p.classList.toggle('hidden', n !== k); }); document.querySelectorAll('#bTabs button').forEach(b => b.classList.toggle('on', b.dataset.p === k)); }
  $('#bTabs').onclick = e => { const b = e.target.closest('button'); if (b) { show(b.dataset.p); window.scrollTo(0, 0); } };

  // ---------- conexión ----------
  function net(txt, bad) { const n = $('#bNet'); n.textContent = txt || ''; n.className = 'bnet' + (txt ? ' on' : '') + (bad ? ' bad' : ''); }
  function take(s) { lastMsg = Date.now(); S = s; off = S.now ? S.now - Date.now() : 0; paint(); alerts(); }
  function connect() {
    if (LOCAL) { role = 'edit'; LOCAL.start({ take, texts, reset() { S = null; seen = null; queue = []; } }); return; }
    if (dead) return;
    net(t(S ? 'bx_lost' : 'bx_conn'), !!S);
    ws = new WebSocket('ws://' + location.host + BASE + 'ws');
    const me = ws;
    ws.onopen = () => { retry = 0; lastMsg = Date.now(); net(''); queue.slice().forEach(send); };
    ws.onmessage = ev => { lastMsg = Date.now(); let m; try { m = JSON.parse(ev.data); } catch (e) { return; } if (m.t === 'hi') { role = m.role; I.setLang(m.lang); TH.applyTheme(document.body, m.look, m.cvd); texts(); paint(); } else if (m.t === 's') take(m.s); else if (m.t === 'ack') ack(m); };
    ws.onclose = ev => { if (me !== ws) return; if (ev.code === 4001) { dead = true; net(t('bx_bad'), true); return; } net(t(S ? 'bx_lost' : 'bx_conn'), !!S); setTimeout(connect, Math.min(5000, 700 * (++retry))); };
    ws.onerror = () => {};
  }
  const send = m => { if (LOCAL) { const r = LOCAL.act({ type: m.t, v: m.v }); return ack({ id: m.id, ok: !!r, type: m.t, v: r && r.v, prev: r && r.prev }); } if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); };
  setInterval(() => { if (ws && ws.readyState === 1 && lastMsg && Date.now() - lastMsg > 12000) { try { ws.close(); } catch (e) {} } }, 3000);
  document.addEventListener('visibilitychange', () => { if (!LOCAL && !document.hidden && !dead && (!ws || ws.readyState > 1)) connect(); });

  // ---------- apuntar ----------
  function act(type, v, silent) {
    const m = { t: type, v, id: 'a' + Date.now().toString(36) + (++seq), silent };
    if (type !== 'wet') queue = queue.filter(q => !(q.t === type && q.v.team === v.team && q.v.stopNo === v.stopNo));
    queue.push(m); store.set('queue', queue); send(m);
    if (S && type === 'column') { const l = S.log.find(x => x.team === v.team && x.stopNo === v.stopNo); if (l) l.col = v.col; }       // se ve al momento
    if (S && type === 'kart') { const l = S.log.find(x => x.team === v.team && x.stopNo === v.stopNo); if (l) l.printed = v.printed || null; }
    if (LOCAL) LOCAL.haptic('selection'); else if (navigator.vibrate) navigator.vibrate(12);
    paint();
  }
  function ack(m) {
    const q = queue.find(x => x.id === m.id); queue = queue.filter(x => x.id !== m.id); store.set('queue', queue);
    if (!q || !m.ok || q.silent || m.type === 'wet') return;
    undo = { type: m.type, v: Object.assign({}, m.v, m.prev) };
    toast(m.type === 'column' ? (m.v.col == null ? t('bx_done_del', { n: m.v.team }) : t('bx_done_col', { n: m.v.team, c: V.colName(m.v.col, S && S.names) })) : t('bx_done_kart', { n: m.v.team, k: m.v.printed || '—' }));
  }
  let tt = null; function toast(x) { $('#bToast span').textContent = x; $('#bToast').classList.remove('hidden'); clearTimeout(tt); tt = setTimeout(() => $('#bToast').classList.add('hidden'), 6000); }
  $('#bUndo').onclick = () => { if (undo) act(undo.type, undo.v, true); undo = null; $('#bToast').classList.add('hidden'); };
  document.addEventListener('click', e => {
    const c = e.target.closest('[data-col]');
    if (c && role === 'edit') { const [team, n] = c.dataset.k.split('|'), l = S.log.find(x => x.team === team && x.stopNo === +n), j = +c.dataset.col; return act('column', { team, stopNo: +n, col: l && l.col === j ? null : j }); }
    const k = e.target.closest('[data-kart]');
    if (k && role === 'edit') { const [team, n] = k.dataset.kart.split('|'), l = S.log.find(x => x.team === team && x.stopNo === +n); kartOf = { team, stopNo: +n }; $('#bsQ').textContent = t('bx_kart_q', { n: team }); $('#bsN').value = (l && l.printed) || ''; $('#bSheet').classList.remove('hidden'); $('#bsN').focus(); }
  });
  $('#bSheet').onclick = e => { if (e.target.id === 'bSheet') $('#bSheet').classList.add('hidden'); };
  $('#bsOk').onclick = () => { const x = $('#bsN').value.trim(); if (kartOf && x) act('kart', Object.assign({ printed: x }, kartOf)); $('#bSheet').classList.add('hidden'); };
  $('#bsDel').onclick = () => { if (kartOf) act('kart', Object.assign({ printed: '' }, kartOf)); $('#bSheet').classList.add('hidden'); };
  $('#bsN').onkeydown = e => { if (e.key === 'Enter') $('#bsOk').onclick(); };
  $('#bWet').onclick = () => { if (role === 'edit' && S) act('wet', { mode: { auto: 'wet', wet: 'dry', dry: 'auto' }[S.wetMode] || 'wet' }); };

  // ---------- avisos con sonido ----------
  function paintSound() { const b = $('#bSound'); b.innerHTML = ico(sound ? 'M4 10v4h4l5 4V6L8 10zM17 9c1 2 1 4 0 6M19.500 6.500c2.500 3.500 2.500 7.500 0 11' : 'M4 10v4h4l5 4V6L8 10zM17 10l4 4M21 10l-4 4'); b.setAttribute('aria-pressed', sound); b.title = t('bx_sound'); }
  function beep(kind) {
    if (!sound) return; try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume();
      const notes = { good: [660, 880], bad: [440, 330], warn: [740, 740], info: [587] }[kind] || [587]; let at = ac.currentTime + 0.02;
      for (const f of notes) { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.35, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.2); o.connect(g).connect(ac.destination); o.start(at); o.stop(at + 0.22); at += 0.2; }
    } catch (e) {}
  }
  $('#bSound').onclick = () => { sound = !sound; paintSound(); beep('good'); };
  function alerts() {
    const L = S.alerts || []; if (!seen) { seen = new Set(L.map(a => a.id)); return; }
    const nw = L.filter(a => !seen.has(a.id)); nw.forEach(a => seen.add(a.id)); if (!nw.length) return;
    const a = nw[0], el = $('#bAlert'); el.innerHTML = `<span>${V.esc(a.text)}</span>`; el.className = 'balert k-' + a.kind; el.onclick = () => el.classList.add('hidden'); clearTimeout(alerts.h); alerts.h = setTimeout(() => el.classList.add('hidden'), 12000);
    beep(a.kind); if (!LOCAL && navigator.vibrate) navigator.vibrate(a.kind === 'info' ? 40 : [90, 60, 90]);
  }

  // ---------- pintar ----------
  const ring = {};
  function mini() {       // en la pestaña del box, el titular de cada equipo tuyo en una línea
    return S.mine.map(m => { const v = V.verdict(m); return `<div class="mini1 tone-${v.tone}" data-key="m${V.esc(m.id)}"><b>${V.esc(m.id)}</b><strong>${V.esc(v.txt)}</strong><span>${m.inPit ? '' : V.mmss(m.stintSec)}</span></div>`; }).join('');
  }
  function paint() {
    if (!S) return;
    const edit = role === 'edit', dt = lastMsg ? Math.max(0, Math.min(5, (Date.now() + off - S.now) / 1000)) : 0;
    if (dt > 0.9 && S.started) { S.now += dt * 1000; for (const m of S.mine) { if (m.inPit) m.pitSec += dt; else { m.stintSec += dt; m.minLeft = Math.max(0, m.minLeft - dt); m.maxLeft = Math.max(0, m.maxLeft - dt); if (m.bestLeft != null) m.bestLeft = Math.max(0, m.bestLeft - dt); } } for (const x of S.teams) { if (x.inPit) x.pitSec += dt; else if (x.stintSec) x.stintSec += dt; } if (S.remaining != null) S.remaining = Math.max(0, S.remaining - dt); if (S.elapsed != null) S.elapsed += dt; }
    $('#bCirc').textContent = S.circuit; $('#bTitle').textContent = S.title;
    V.patch($('#bClock'), V.raceClock(S));
    if (LOCAL || (ws && ws.readyState === 1)) net(S.stale > 25 ? t('end_stale', { t: V.mmss(S.stale) }) : '', S.stale > 25);
    $('#sLog').textContent = !edit ? t('bx_view') : S.assign === 'draw' && S.cols > 1 ? t('end_log_sub') : '';
    $('#bWet').textContent = t('wet_' + (S.wetMode || 'auto')); $('#bWet').disabled = !edit; $('#bWet').className = 'ib' + (S.wetMode === 'wet' ? ' on wet' : '');
    V.patch($('#xMine'), mini()); V.patch($('#xLog'), S.started ? V.stopLog(S, edit, 10, V.ringSize(ring, innerWidth + 'x' + innerHeight + S.mine.length, $('#xLog'), scrollY > 4 ? 0 : innerHeight - 76)) : `<div class="empty small">${t('bx_wait')}</div>`);
    V.patch($('#xBox'), V.boxGrid(S)); V.patch($('#xCnt'), V.counts(S));
    V.patch($('#xHero'), V.hero(S)); const m = S.mine[0]; V.patch($('#xFc'), V.forecast(m, S)); V.patch($('#xRj'), V.rejoin(m));
    V.patch($('#xRv'), V.rivals(S)); V.patch($('#xTb'), V.standings(S, { compact: true })); V.patch($('#xDr'), V.drivers(S));
  }
  setInterval(paint, 1000);
  texts(); connect();
})();
