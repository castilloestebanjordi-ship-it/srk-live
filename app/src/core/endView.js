'use strict';
// Pantallas del modo resistencia. El ordenador, los móviles del box (QR) y el iPhone pintan con esto: una foto
// de los datos (snapshot) → HTML. Aquí no se calcula nada; todo sale de endurance.js y enduranceLive.js.
const { t, lang } = require('./i18n');
const { fmtLap } = require('./parse');
const { titleCase } = require('./names');

// ---------- formato ----------
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dec = x => lang() === 'en' ? x : x.replace('.', ',');
const n1 = (v, d) => v == null || isNaN(v) ? '—' : dec(Math.abs(v).toFixed(d == null ? 1 : d));
const sgn = (v, d) => v == null || isNaN(v) ? '—' : (Math.abs(v) < 0.5 * Math.pow(10, -(d == null ? 2 : d)) ? '±' : v < 0 ? '−' : '+') + dec(Math.abs(v).toFixed(d == null ? 2 : d));
const mmss = s => { if (s == null || isNaN(s)) return '—'; s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const hmm = s => { if (s == null || isNaN(s)) return '—'; s = Math.max(0, Math.round(s)); return Math.floor(s / 3600) + ':' + String(Math.floor(s % 3600 / 60)).padStart(2, '0'); };
const pct = x => Math.round((x || 0) * 100) + ' %';
const clock = ts => { const d = new Date(ts); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
const letter = j => String.fromCharCode(65 + j);
const colName = (j, names) => (names && names[j]) || letter(j);
const person = s => titleCase(String(s || '').trim());
const catName = c => t({ avion: 'cat_avion', pote: 'cat_pote', neutro: 'cat_neutro' }[c] || 'cat_neutro');
const gapStr = s => s == null ? '—' : Math.abs(s) >= 90 ? mmss(Math.abs(s)) : n1(s, 1) + ' s';

// ---------- foto de los datos ----------
// Solo lo que se pinta, sin objetos internos: es lo que viaja a los móviles.
const r3 = x => x == null || isNaN(x) ? null : Math.round(x * 1000) / 1000;
function snapshot(v, x) {
  x = x || {};
  const mine = new Set((x.myTeams || []).map(String)), riv = new Set((x.rivals || []).map(String));
  const base = { started: !!v.started, now: x.now || v.lastTs || 0, circuit: x.circuit || '', title: x.title || '', kind: v.cur && v.cur.kind, status: x.status || '', stale: Math.round(v.staleSec || 0), names: x.colNames || null, canPick: x.canPick !== false,
    alerts: (v.alerts || []).slice(0, 8).map(a => ({ id: a.id, kind: a.kind, type: a.type, ts: a.ts, text: alertText(a, x.colNames) })) };
  const live = (v.live || []).map((r, i) => ({ pos: r.rank || i + 1, id: String(r.kart == null ? '' : r.kart), name: String(r.driver || '').replace(/<[^>]*>/g, ''), last: r.last || '', best: r.best || '', gap: r.gap || '', laps: r.laps || '' }));
  const practice = (v.practice || []).map(k => ({ kart: k.kart, eff: r3(k.eff), label: k.label || '', n: k.nLaps }));
  if (!v.started) return Object.assign(base, { teams: live, practice, mine: [], rivals: [], drivers: [], log: [], box: [] });
  const by = {}; v.teams.forEach(z => { by[z.id] = z; });
  const q = z => ({ cat: z.cat, eff: r3(z.eff), pA: r3(z.pAvion), pP: r3(z.pPote) });
  const teams = (live.length ? live : v.teams.map((z, i) => ({ pos: i + 1, id: z.id, name: z.name, last: '', best: '', gap: '', laps: z.laps }))).map(r => {
    const z = by[r.id], e = v.eqAll && v.eqAll[r.id];
    return Object.assign({}, r, z ? Object.assign({ name: String(z.name).replace(/<[^>]*>/g, ''), driver: z.driver || z.prevDriver || '', stops: z.stops, inPit: z.inPit, stintSec: Math.round(z.stintSec), pitSec: Math.round(z.pitSec), printed: z.printed }, q(z)) : {}, e ? { eqPos: e.pos, eqGap: r3(e.gap), left: e.left, longLeft: e.longLeft } : {}, { tag: mine.has(r.id) ? 'mine' : riv.has(r.id) ? 'rival' : '' });
  });
  const mineA = (v.advices || []).map(ad => {
    const z = by[ad.id]; if (!z) return null;
    const f = ad.forecast, e = v.eqAll && v.eqAll[ad.id];
    return Object.assign({ id: ad.id, name: String(z.name).replace(/<[^>]*>/g, ''), driver: z.driver || '', printed: z.printed, stops: z.stops, inPit: z.inPit, pitSec: Math.round(z.pitSec), pitApprox: z.pitApprox, stintSec: Math.round(z.stintSec), stintLaps: z.stintLaps,
      verdict: ad.verdict, stintMin: ad.stintMin, stintMax: ad.stintMax, pitMin: ad.pitMin, longSec: ad.longSec, longLeft: ad.longLeft, left: ad.stopsLeft, minLeft: ad.minLeft, maxLeft: ad.maxLeft, bestLeft: ad.bestLeft, range: f && f.range, gainSec: r3(ad.gainSec), why: ad.why,
      next: { eff: r3(ad.expEff), pA: r3(ad.pAvion), pP: r3(ad.pPote), gain: r3(ad.gain) }, tight: ad.tight, slack: ad.slack, target: r3(z.target), recent: r3(z.recent), pos: e && e.pos, rejoin: ad.rejoin, proj: ad.proj,
      win: ad.window && { lo: Math.max(0, ad.window.lo - (x.now && v.computedAt ? (x.now - v.computedAt) / 1000 : 0)), hi: ad.window.hi, by: ad.window.by }, pts: f && f.pts.map(p => [p.t, r3(p.eff), r3(p.pAvion), p.ok ? 1 : 0]) }, q(z));
  }).filter(Boolean);
  return Object.assign(base, {
    elapsed: v.raceStart && base.now ? (base.now - v.raceStart) / 1000 : null, remaining: v.remaining, closed: !!v.pitClosed, wet: !!v.wet, wetMode: x.wetMode || 'auto', anyWet: !!v.anyWet, cols: v.box.length, pool: !!v.pool, assign: v.cfg && v.cfg.assign, nextTurn: v.nextTurn,
    box: v.box.map(c => c.map(z => Object.assign({ from: z.from, spare: z.spare, ts: z.fromTs, printed: z.printed, known: r3(z.known) }, q(z)))), boxKnown: r3(v.boxKnown), noted: v.noted, named: v.named !== false, log: (v.log || []).map(l => Object.assign({}, l, { name: String(l.name || '').replace(/<[^>]*>/g, '') })),
    onTrack: v.onTrack, inBox: v.inBox, teams, practice, mine: mineA, refTeam: v.refTeam, stopCost: r3(v.stopCost), eqOn: !!x.eqOn, score: v.score && { n: v.score.n, hits: v.score.hits, mae: r3(v.score.mae), mae0: r3(v.score.mae0) },
    rivals: (v.rivals || []).map(z => ({ id: z.id, name: String(z.name).replace(/<[^>]*>/g, ''), driver: z.driver, mine: z.mine, auto: z.auto, pos: z.pos, cat: z.cat, stops: z.stops, left: z.left, inPit: z.inPit, gap: r3(z.gap), closing: r3(z.closing), laps: z.laps == null ? null : Math.round(z.laps), inTime: z.inTime, end: r3(z.end), endSd: r3(z.endSd) })),
    drivers: (v.drivers || []).filter(d => mine.size || riv.size ? mine.has(d.team) || riv.has(d.team) : true).slice(0, 40).map(d => ({ team: d.team, teamName: String(d.teamName || '').replace(/<[^>]*>/g, ''), name: d.name, laps: d.laps, sec: Math.round(d.sec), stints: d.stints, best: r3(d.best), med: r3(d.med), eff: r3(d.eff), sd: r3(d.sd), reg: r3(d.reg), cur: d.cur, mine: mine.has(d.team) })),
    lapRef: r3(v.lapRef), config: v.cfg && { stops: v.cfg.stops, stintMin: v.cfg.stintMin, stintMax: v.cfg.stintMax, pitMin: v.cfg.pitMin, longStops: v.cfg.longStops },
  });
}

// ---------- textos ----------
function alertText(a, names) {
  const v = Object.assign({}, a.vars || {});
  if (v.e != null) v.e = sgn(v.e, 2);
  if (a.type === 'front') return (v.team || '') + (v.one ? t('end_al_front_one') : t('end_al_front', { c: colName(v.c.charCodeAt(0) - 65, names) })) + (v.from ? ' ' + t('end_left_by', { n: v.from }) : '');
  return (v.team || '') + t('end_al_' + a.type, v);
}
// El titular de cada equipo: qué hacer ahora. {txt, sub, tone}
function verdict(m) {
  const min = s => Math.max(1, Math.round(s / 60));
  switch (m.verdict) {
    case 'in_pit': {
      const need = m.longLeft > 0 && m.pitSec > m.pitMin + 20 ? m.longSec : m.pitMin, left = need - m.pitSec;
      return left > 0 ? { txt: t('end_h_pit', { l: mmss(left) }), sub: t('end_h_pit_sub', { t: mmss(m.pitSec), n: mmss(need) }), tone: 'hold', big: true } : { txt: t('end_h_go'), sub: t('end_h_pit_sub', { t: mmss(m.pitSec), n: mmss(need) }), tone: 'go' };
    }
    case 'must_stop': return { txt: t('end_h_must'), sub: t(m.win && m.win.by === 'stops' ? 'end_h_must_stops' : 'end_h_must_sub', { m: mmss(m.maxLeft) }), tone: 'alarm' };
    case 'pit_closed': return { txt: t('end_h_closed'), sub: '', tone: 'hold' };
    case 'too_early': return { txt: t('end_h_early', { m: mmss(Math.max(m.minLeft, m.win ? m.win.lo : 0)) }), sub: m.win && m.win.lo > m.minLeft + 45 ? t('end_h_early_rem') + (m.bestLeft > m.win.lo + 90 ? '. ' + t('end_h_early_best', { m: min(m.bestLeft) }) : '') : m.bestLeft > Math.max(m.minLeft, m.win ? m.win.lo : 0) + 90 ? t('end_h_early_best', { m: min(m.bestLeft) }) : t('end_h_early_then'), tone: 'hold' };
    case 'wait': return { txt: t('end_h_wait', { m: min(m.bestLeft) }), sub: m.gainSec > 0.5 ? t('end_h_gain', { s: n1(m.gainSec, 0) }) : '', tone: 'wait' };
    case 'stop': return { txt: t('end_h_stop'), sub: m.gainSec > 0.5 ? t('end_h_gain_stop', { s: n1(m.gainSec, 0) }) : '', tone: 'go' };
    case 'done': return { txt: t('end_h_done'), sub: t('end_h_done_sub'), tone: 'mid' };
    default: return { txt: t('end_h_neutral'), sub: t('end_h_neutral_sub', { m: mmss(m.win ? m.win.hi : m.maxLeft) }), tone: 'mid' };
  }
}
function why(m, S) {
  const w = m.why; if (!w || ['in_pit', 'pit_closed', 'done'].includes(m.verdict)) return '';
  const by = w.from ? ' ' + t('end_left_by', { n: esc(w.from) }) : '';
  if (w.k === 'avion_queue') return t(w.one ? 'end_w_queue_one' : 'end_w_queue', { n: w.stops, p: w.stops + 1, c: esc(colName(w.col, S.names)) }) + by;
  if (w.k === 'pote_front') return t('end_w_pote') + by;
  if (w.k === 'avion_track') return t('end_w_track', { n: esc(w.team) });
  if (w.k === 'box_same' && m.verdict !== 'neutral') return '';
  return t('end_w_' + w.k);
}

// ---------- piezas ----------
const tag = (c, x) => `<span class="q ${c}">${x == null ? catName(c) : x}</span>`;
const meter = m => {                      // stint: mínimo, máximo y dónde estás
  const max = m.stintMax || 1, p = Math.min(1, m.stintSec / max), lo = Math.min(1, m.stintMin / max), st = m.inPit ? '' : m.stintSec < m.stintMin ? 'early' : m.maxLeft <= 300 ? 'late' : 'ok';
  return `<div class="meter ${st}"><div class="mt-h"><span>${t('end_stint')}</span><b>${m.inPit ? t('end_in_pit') : mmss(m.stintSec)}</b></div><div class="mt-b"><i style="width:${(m.inPit ? 0 : p * 100).toFixed(1)}%"></i><u style="left:${(lo * 100).toFixed(1)}%"></u></div><div class="mt-l"><span>${t('end_min', { m: Math.round(m.stintMin / 60) + '′' })}</span><span>${t('end_max', { m: Math.round(max / 60) + '′' })}</span></div></div>`;
};
// Cabecera: qué hacer, qué kart te tocaría y a qué ritmo hay que ir
function hero(S) {
  if (!S.started) return '';
  if (!S.mine.length) return `<div class="hero none"><div>${t('end_pick_team')}</div></div>`;
  const many = S.mine.length > 1;
  return `<div class="heroes n${Math.min(3, S.mine.length)}">` + S.mine.map(m => {
    const v = verdict(m), w = why(m, S), nx = m.next, d = nx.gain, cl = d < -0.05 ? 'avion' : d > 0.05 ? 'pote' : 'neutro';
    const dr = m.recent != null && m.target != null ? m.recent - m.target : null;
    return `<section class="hero tone-${v.tone}" data-key="h${esc(m.id)}">
      <div class="h-what"><div class="h-team"><b>${esc(m.id)}</b><span>${esc(m.name)}</span>${m.driver ? `<em>${esc(person(m.driver))}</em>` : ''}</div>
        <div class="h-v">${esc(v.txt)}</div><div class="h-s">${[esc(v.sub), w].filter(Boolean).join('. ').replace(/\.\. /g, '. ')}</div>
        ${m.tight && m.left > 0 ? `<div class="h-warn">${t('end_tight', { s: mmss(Math.max(0, m.slack)) })}</div>` : ''}</div>
      <div class="h-cell"><div class="h-l">${t('end_h_next')}</div><div class="h-n ${m.inPit ? '' : cl}">${sgn(nx.eff, 2)}<small>s/v</small></div>
        <div class="odds" title="${esc(t('end_slot_tip', { a: pct(nx.pA), p: pct(nx.pP) }))}"><i class="avion" style="width:${(nx.pA * 100).toFixed(0)}%"></i><i class="neutro" style="width:${(Math.max(0, 1 - nx.pA - nx.pP) * 100).toFixed(0)}%"></i><i class="pote" style="width:${(nx.pP * 100).toFixed(0)}%"></i></div>
        <div class="h-x">${t('end_h_odds', { a: pct(nx.pA), p: pct(nx.pP) })}</div></div>
      <div class="h-cell"><div class="h-l">${t('end_my_kart')}</div><div class="h-n ${m.cat}">${sgn(m.eff, 2)}<small>s/v</small></div><div class="h-x">${tag(m.cat)}${m.printed ? ` ${t('end_printed', { n: esc(m.printed) })}` : ''}</div></div>
      <div class="h-cell"><div class="h-l">${t('end_h_pace')}</div><div class="h-n">${m.target != null ? fmtLap(m.target).slice(0, -1) : '—'}</div>
        <div class="h-x">${dr == null ? t('end_h_pace_wait') : Math.abs(dr) < 0.1 ? t('end_h_pace_ok') : t(dr > 0 ? 'end_h_pace_slow' : 'end_h_pace_fast', { s: n1(dr, 2) })}</div></div>
      <div class="h-stint">${meter(m)}<div class="h-row"><span>${t('end_stops')} <b>${m.stops}</b></span><span>${t('end_stops_left', { n: m.left })}</span>${m.longLeft > 0 ? `<span class="warn">${t('end_long_left', { n: m.longLeft, m: mmss(m.longSec) })}</span>` : ''}</div></div>
    </section>`;
  }).join('') + '</div>' + (many ? '' : '');
}
// Un hueco del box
function slot(z, r, S, j) {
  if (!z) return '<div class="slot none"></div>';
  const who = z.from ? t('end_left_by_s', { n: esc(z.from) }) + (z.ts ? ' · ' + clock(z.ts) : '') : t(z.spare ? 'end_slot_start' : 'end_slot_unk');
  return `<div class="slot ${z.cat} ${r === 0 && !S.pool ? 'front' : ''} ${z.known < 0.5 ? 'dim' : ''}" data-key="s${j}-${r}" title="${esc(t('end_slot_tip', { a: pct(z.pA), p: pct(z.pP) }))}">
    <div class="sl-v">${sgn(z.eff, 2)}</div><div class="sl-c">${catName(z.cat)}${z.printed ? ' · ' + t('end_printed', { n: esc(z.printed) }) : ''}</div><div class="sl-w">${who}</div></div>`;
}
function boxGrid(S) {
  if (!S.box.length) return '';
  let h = '';
  if (S.pool) h = `<div class="boxg pool">${S.box[0].slice().map((z, i) => [z, i]).sort((a, b) => a[0].eff - b[0].eff).map(([z, i]) => slot(z, i, S, 0)).join('')}</div>`;
  else {
    const rows = Math.max(1, ...S.box.map(c => c.length)), C = S.box.length;
    if (C === 1) h = `<div class="boxg line"><div class="arrow">${t('end_exit')}</div>${S.box[0].map((z, r) => slot(z, r, S, 0)).join('')}</div>`;
    else {
      h = `<div class="boxg cols" style="--c:${C}">` + S.box.map((c, j) => `<div class="bcol ${S.nextTurn === j ? 'turn' : ''}"><div class="bc-h">${esc(colName(j, S.names))}${S.nextTurn === j ? `<em>${t('end_next_turn')}</em>` : ''}</div>${Array.from({ length: rows }, (_, r) => slot(c[r], r, S, j)).join('')}</div>`).join('') + '</div>';
    }
  }
  const need = S.assign === 'draw' && S.cols > 1, k = S.boxKnown;
  h += `<div class="known ${k >= 0.8 ? 'good' : k >= 0.5 ? 'mid' : 'bad'}"><div class="kn-b"><i style="width:${(k * 100).toFixed(0)}%"></i></div><span>${t(k >= 0.8 ? 'end_known_good' : k >= 0.5 ? 'end_known_mid' : 'end_known_bad', { p: pct(k) })}${need && S.noted ? ' ' + t('end_noted', { n: S.noted.n, of: S.noted.of }) : ''}</span></div>${S.named === false ? `<p class="nonames">${t('end_nonames')}</p>` : ''}`;
  return h;
}
// Pista y box de un vistazo
function counts(S) {
  if (!S.onTrack) return '';
  const bar = (o, l) => { const a = Math.round(o.avion), p = Math.round(o.pote), n = Math.max(0, o.total - a - p); return `<div class="cnt"><span>${l}</span><div class="cn-b"><i class="avion" style="flex:${a || 0.001}">${a || ''}</i><i class="neutro" style="flex:${n || 0.001}">${n || ''}</i><i class="pote" style="flex:${p || 0.001}">${p || ''}</i></div></div>`; };
  return `<div class="cnts">${bar(S.onTrack, t('end_on_track'))}${bar(S.inBox, t('end_in_box'))}</div>`;
}
// Últimas entradas a box: aquí se apunta de qué columna sale cada uno
// n: cuántas se enseñan. ring: cuántas caben sin mover la lista; esas son las que tienen casilla fija, para que la
// última siempre se vea. Las más viejas van debajo.
function stopLog(S, edit, n, ring) {
  // Cada parada tiene su casilla y no se mueve de ella: la nueva ocupa la de la más vieja. Así, al ir a tocar una
  // columna, la fila no se escapa del dedo porque entre otro equipo.
  const need = S.assign === 'draw' && S.cols > 1, N = n || 8, R = Math.max(1, Math.min(N, ring || N)), L = []; S.log.slice(0, R).forEach(l => { L[l.n % R] = l; });
  const newest = S.log[0]; for (let i = 0; i < Math.min(R, S.log.length); i++) if (!L[i]) L[i] = null;
  L.push(...S.log.slice(R, N));
  if (!S.log.length) return `<div class="empty small">${t('end_log_none')}</div>`;
  return `<div class="log">` + L.map((l, i) => {
    if (!l) return `<div class="lg void"></div>`;
    const ago = S.now ? (S.now - l.ts) / 1000 : null, k = `${esc(l.team)}|${l.stopNo}`;
    const btns = need ? `<div class="cb">${Array.from({ length: S.cols }, (_, j) => `<button class="colb ${l.col === j ? 'on' : ''}" ${edit ? '' : 'disabled'} data-col="${j}" data-k="${k}" aria-pressed="${l.col === j}">${esc(colName(j, S.names))}</button>`).join('')}</div>` : S.cols > 1 && l.col != null ? `<div class="cb"><span class="q">${esc(colName(l.col, S.names))}</span></div>` : '';
    return `<div class="lg ${need && l.col == null ? 'todo' : ''} ${l === newest ? 'last' : ''}"><div class="lg-t"><b>${esc(l.team)}</b><span>${esc(l.name)}</span></div><div class="lg-s">${ago == null ? '' : (ago < 3600 ? t('end_ago', { t: mmss(ago) }) : clock(l.ts))}<span class="stn"> · ${t('end_log_stop', { n: l.stopNo })}</span>${l.missed ? ` · ${t('end_log_missed')}` : ''}${l.inPit ? ` · <em>${t('end_in_pit')}</em>` : ''}</div>${btns}<button class="kno ${l.printed ? 'on' : ''}" ${edit ? '' : 'disabled'} data-kart="${k}" title="${esc(t('end_printed_now'))}">${l.printed ? '#' + esc(l.printed) : '#'}</button></div>`;
  }).join('') + '</div>';
}
// Gráfico: qué kart te tocaría según cuándo pares, comparado con el tuyo
function forecast(m, S) {
  if (!m || !m.pts || m.pts.length < 2) return `<div class="empty small">${m && m.inPit ? t('end_fc_pit') : m && m.verdict === 'must_stop' ? t('end_fc_must') : m && m.verdict === 'done' ? t('end_h_done_sub') : t(S.started && !S.mine.length ? 'end_fc_pick' : 'end_fc_none')}</div>`;
  const W = 560, H = 196, x0 = 8, x1 = W - 8, y0 = 20, y1 = H - 30, P = m.pts, tm = Math.max(P[P.length - 1][0], 300), R = Math.max(0.3, ...P.map(p => Math.abs(p[1])), Math.abs(m.eff)) * 1.15;
  const X = s => x0 + s / tm * (x1 - x0), Y = e => (y0 + y1) / 2 + e / R * (y1 - y0) / 2, my = Y(m.eff);     // arriba = más rápido
  const line = P.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join(''), last = P[P.length - 1];
  const area = `${line}L${X(last[0]).toFixed(1)} ${my.toFixed(1)}L${X(0).toFixed(1)} ${my.toFixed(1)}Z`;
  const lo = m.win ? Math.min(m.win.lo, tm) : 0, step = tm > 2400 ? 600 : tm > 1200 ? 300 : tm > 600 ? 180 : 60, ticks = []; for (let s = 0; s <= tm + 1; s += step) ticks.push(s);
  const best = m.bestLeft != null && ['wait', 'too_early'].includes(m.verdict) ? Math.min(tm, m.bestLeft) : null, bp = best != null ? P.reduce((a, b) => Math.abs(b[0] - best) < Math.abs(a[0] - best) ? b : a) : null;
  // rótulos donde no pisen la curva ni el eje
  const at = s => Y(P.reduce((a, b) => Math.abs(b[0] - s) < Math.abs(a[0] - s) ? b : a)[1]), free = (ys, s, w) => ys.map(y => [Math.min(Math.abs(y - 4 - my), ...[-w, 0, w].map(d => Math.abs(y - 4 - at(s + d)))), y]).sort((a, b) => b[0] - a[0])[0][1];
  const yE = free([y0 + 13, y1 - 7], lo / 2, tm * 0.08), ym = [my - 7, my + 15].filter(y => y > y0 + 8 && y < y1 - 2), yM = ym.length > 1 ? (Math.abs(ym[0] - 4 - at(tm * 0.95)) >= Math.abs(ym[1] - 4 - at(tm * 0.95)) ? ym[0] : ym[1]) : ym[0] || my - 7;
  const u = 'c' + esc(m.id).replace(/\W/g, '');
  const tl = best != null ? t('end_fc_best', { m: Math.max(1, Math.round(best / 60)) }) : '';
  return `<svg class="fc" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t('end_fc_title'))}">
    <defs><clipPath id="${u}a"><rect x="${x0}" y="0" width="${x1 - x0}" height="${my.toFixed(1)}"/></clipPath><clipPath id="${u}b"><rect x="${x0}" y="${my.toFixed(1)}" width="${x1 - x0}" height="${H}"/></clipPath></defs>
    ${ticks.map(s => `<line class="gr" x1="${X(s)}" x2="${X(s)}" y1="${y0}" y2="${y1}"/><text class="ax" x="${X(s)}" y="${H - 10}" text-anchor="${s ? X(s) > x1 - 16 ? 'end' : 'middle' : 'start'}">${s ? Math.round(s / 60) + '′' : t('end_fc_now')}</text>`).join('')}
    <text class="ax hl" x="${x0 + 6}" y="${y0 + 13}">${t('end_fc_fast')}</text><text class="ax hl" x="${x0 + 6}" y="${y1 - 7}">${t('end_fc_slow')}</text>
    <path class="up" d="${area}" clip-path="url(#${u}a)"/><path class="dn" d="${area}" clip-path="url(#${u}b)"/>
    ${lo > 30 ? `<rect class="shut" x="${x0}" y="${y0}" width="${(X(lo) - x0).toFixed(1)}" height="${y1 - y0}"/><text class="ax" x="${(x0 + X(lo)) / 2}" y="${yE.toFixed(1)}" text-anchor="middle">${X(lo) - x0 > 190 ? t('end_fc_early') : ''}</text>` : ''}
    <line class="me" x1="${x0}" x2="${x1}" y1="${my.toFixed(1)}" y2="${my.toFixed(1)}"/><text class="mel" x="${x1}" y="${yM.toFixed(1)}" text-anchor="end">${t('end_fc_mine')}</text>
    <path class="ln" d="${line}"/>
    ${bp ? `<line class="bs" x1="${X(bp[0]).toFixed(1)}" x2="${X(bp[0]).toFixed(1)}" y1="${y0}" y2="${y1}"/><circle class="bd" cx="${X(bp[0]).toFixed(1)}" cy="${Y(bp[1]).toFixed(1)}" r="5"/><text class="bl" x="${Math.min(x1, Math.max(x0 + 40, X(bp[0]))).toFixed(1)}" y="${y0 - 7}" text-anchor="${X(bp[0]) > x1 - 60 ? 'end' : 'middle'}">${tl}</text>` : `<circle class="bd" cx="${X(P[0][0]).toFixed(1)}" cy="${Y(P[0][1]).toFixed(1)}" r="5"/>`}
  </svg>`;
}
// Si paras ahora: puesto y con quién sales
function rejoin(m) {
  const r = m && m.rejoin; if (!r) return '';
  const bits = [`<b>P${r.pos}</b>`];
  if (r.ahead) bits.push(t('end_rj_ahead', { n: esc(r.ahead.id), g: gapStr(r.ahead.gap) }));
  if (r.behind) bits.push(t('end_rj_behind', { n: esc(r.behind.id), g: gapStr(r.behind.gap) }));
  const tr = r.traffic && r.traffic.gap < 5 ? `<div class="rj-t ${r.traffic.slower > 0.15 ? 'warn' : ''}">${t(r.traffic.slower > 0.15 ? 'end_rj_slow' : 'end_rj_traffic', { n: esc(r.traffic.id), g: n1(r.traffic.gap, 1) })}</div>` : `<div class="rj-t good">${t('end_rj_clear')}</div>`;
  return `<div class="rj"><div class="rj-l">${t('end_rj_title')}</div><div>${bits.join('<i>·</i>')}</div>${tr}</div>`;
}
function rivals(S) {
  if (!S.rivals.length) return `<div class="empty small">${t('end_rv_none')}</div>`;
  const me = S.mine[0];
  const pj = me && me.proj ? `<div class="pj">${t('end_pj', { a: me.proj.now, b: Math.max(1, Math.round(me.proj.pos)) })}</div>` : '';
  return pj + `<div class="rvs">` + S.rivals.map(r => {
    const ahead = r.gap < 0, good = r.closing > 0.03, bad = r.closing < -0.03;
    let msg = '';
    if (r.inPit) msg = t('end_rv_inpit');
    else if (!good && !bad) msg = t('end_rv_same');
    else if (ahead && good) msg = r.laps != null && r.inTime !== false ? t(r.laps < 1.5 ? 'end_rv_catch1' : 'end_rv_catch', { n: r.laps }) : t('end_rv_nocatch');
    else if (ahead) msg = t('end_rv_away');
    else if (good) msg = t('end_rv_safe');
    else msg = r.laps != null && r.inTime !== false ? t(r.laps < 1.5 ? 'end_rv_caught1' : 'end_rv_caught', { n: r.laps }) : t('end_rv_nocaught');
    return `<div class="rv ${good ? 'good' : bad ? 'bad' : ''}" data-key="r${esc(r.id)}"><div class="rv-p">P${r.pos}</div><div class="rv-n"><b>${esc(r.id)}</b> ${esc(r.name)}<small>${msg}</small></div><div class="rv-g">${ahead ? '−' : '+'}${gapStr(r.gap)}<small>${sgn(-r.closing, 2)} s/v</small></div><div class="rv-e" title="${esc(t('end_rv_end_tip'))}">${r.end == null ? '' : (r.end < 0 ? '−' : '+') + gapStr(r.end) + `<small>±${gapStr(r.endSd)}</small>`}</div></div>`;
  }).join('') + `</div><div class="note">${t(S.rivals[0].auto ? 'end_rv_auto' : 'end_rv_note', { n: esc(S.refTeam) })}</div>`;
}
function standings(S, o) {
  o = o || {};
  let rows = S.teams.slice(); const st = S.started, eq = st && S.eqOn && rows.some(r => r.eqPos);
  if (o.only) rows = rows.filter(r => r.tag);
  if (eq) rows.sort((a, b) => (a.eqPos || 999) - (b.eqPos || 999));
  if (!rows.length) return `<div class="empty small">${t('end_no_live')}</div>`;
  const cls = { end_th_pos_s: 'w-p', end_th_last: 'w-t', end_th_gap: 'w-g', end_th_stops: 'w-n', end_th_kart: 'w-k', end_th_stint: 'w-s', end_th_laps: 'w-n' }, th = (k, f, c) => `<th class="${c || ''} ${cls[k] || ''}" title="${esc(t(f || k))}">${t(k)}</th>`;
  return `<table class="tb ${o.compact ? 'compact' : ''}"><thead><tr>${th('end_th_pos_s', 'end_th_pos')}${th(st ? 'end_th_team' : 'end_th_driver', null, 'l')}${o.compact ? '' : th('end_th_last') + th('end_th_best', null, 'bst w-t')}${th('end_th_gap')}${st ? th('end_th_stops') + th('end_th_kart') + th('end_th_stint') : th('end_th_laps')}${o.edit && st ? '<th class="w-a"></th>' : ''}</tr></thead><tbody>` + rows.map((r, i) => {
    const gap = eq ? (r.eqPos === 1 ? '—' : '+' + gapStr(r.eqGap)) : esc(r.gap);
    return `<tr class="${r.tag || ''} ${r.inPit ? 'inpit' : ''}"><td class="p">${esc(eq ? r.eqPos || '' : r.pos)}</td><td class="l"><b class="no">${esc(r.id)}</b><span class="nm">${esc(st ? r.name : person(r.name))}${st && r.driver ? `<small>${esc(person(r.driver))}</small>` : ''}</span></td>${o.compact ? '' : `<td>${esc(r.last)}</td><td class="bst">${esc(r.best)}</td>`}<td class="${eq ? 'eq' : ''}">${gap}</td>` +
      (st ? `<td>${r.stops == null ? '' : r.stops}${r.left != null ? `<small>/${r.stops + r.left}</small>` : ''}</td><td>${r.cat ? `<span class="q ${r.cat}">${sgn(r.eff, 2)}</span>` : ''}</td><td>${r.inPit ? `<span class="q pit">${t('end_in_pit')} ${mmss(r.pitSec)}</span>` : r.stintSec ? mmss(r.stintSec) : ''}</td>` : `<td>${esc(r.laps)}</td>`) +
      (o.edit && st ? `<td class="act"><button class="ib ${r.tag === 'mine' ? 'on mine' : ''}" data-mark="mine" data-t="${esc(r.id)}" title="${esc(t('end_mark_mine'))}">${t('end_mine_short')}</button><button class="ib ${r.tag === 'rival' ? 'on rival' : ''}" data-mark="rival" data-t="${esc(r.id)}" title="${esc(t('end_mark_rival'))}">${t('end_rival_short')}</button></td>` : '') + '</tr>';
  }).join('') + '</tbody></table>';
}
function drivers(S) {
  if (!S.drivers.length) return `<div class="empty small">${t('end_dr_none')}</div>`;
  const by = {}; S.drivers.forEach(d => { (by[d.team] = by[d.team] || []).push(d); });
  const keys = Object.keys(by).sort((a, b) => by[b][0].mine - by[a][0].mine || Math.min(...by[a].map(d => d.eff == null ? 9 : d.eff)) - Math.min(...by[b].map(d => d.eff == null ? 9 : d.eff)));
  const R = Math.max(0.4, ...S.drivers.map(d => Math.abs(d.eff || 0)));
  return keys.map(k => `<div class="dt" data-key="d${esc(k)}"><div class="dt-h"><b>${esc(k)}</b> ${esc(by[k][0].teamName)}</div>` + by[k].map(d => {
    const w = d.eff == null ? 0 : Math.min(50, Math.abs(d.eff) / R * 50);
    return `<div class="dr ${d.cur ? 'cur' : ''}" data-key="d${esc(k)}${esc(d.name)}"><span class="dr-n">${esc(d.name ? person(d.name) : t('end_dr_unknown'))}</span><span class="dr-b"><i class="${d.eff < -0.08 ? 'avion' : d.eff > 0.08 ? 'pote' : ''}" style="${d.eff < 0 ? 'right' : 'left'}:50%;width:${w.toFixed(1)}%"></i></span><span class="dr-e">${sgn(d.eff, 2)}</span><span class="dr-r" title="${esc(t('end_dr_reg_tip'))}">${d.reg == null ? '' : '±' + n1(d.reg, 2)}</span><span class="dr-t">${hmm(d.sec)}<small>${t(d.stints === 1 ? 'end_dr_stint1' : 'end_dr_stints', { n: d.stints })}</small></span></div>`;
  }).join('') + '</div>').join('') + `<div class="note">${t('end_dr_note')}</div>`;
}
function practice(S) {
  if (!S.practice.length) return `<div class="empty small">${t('end_no_practice')}</div>`;
  return `<div class="pk">${S.practice.map(k => `<span class="pkk ${k.label || ''}"><b>${esc(k.kart)}</b>${sgn(k.eff, 2)}</span>`).join('')}</div><div class="note">${t('end_practice_note')}</div>`;
}
function score(S) {
  const s = S.score; return s && s.n >= 5 ? `<div class="note">${t('end_score', { h: s.hits, n: s.n, e: n1(s.mae, 2), e0: n1(s.mae0, 2) })}</div>` : '';
}
function raceClock(S) {
  if (S.elapsed == null && S.remaining == null) return '';
  const tot = S.elapsed != null && S.remaining != null ? S.elapsed + S.remaining : null;
  return `<div class="rclock"><b>${hmm(S.remaining)}</b><span>${t('end_left')}</span>${tot ? `<div class="rc-b"><i style="width:${Math.min(100, S.elapsed / tot * 100).toFixed(1)}%"></i></div>` : ''}${S.closed ? `<em>${t('end_pit_closed')}</em>` : ''}${S.wet ? `<em class="wet">${t('end_wet')}</em>` : ''}</div>`;
}

// ---------- repintar sin parpadeos ----------
// Cambia solo lo que ha cambiado: los botones no se mueven bajo el dedo, el scroll se queda donde estaba y las
// barras se animan. (Los datos llegan cada segundo; volver a crear toda la página se notaba.)
function patch(el, html) {
  if (!el || el.__h === html) return; el.__h = html;
  const tpl = document.createElement('template'); tpl.innerHTML = html; kids(el, tpl.content);
}
function kids(a, b) {
  const key = n => n.nodeType === 1 && n.dataset ? n.dataset.key : null, map = new Map();
  for (let n = a.firstChild; n; n = n.nextSibling) { const k = key(n); if (k) map.set(k, n); }
  let cur = a.firstChild;
  for (const n of Array.from(b.childNodes)) {
    const k = key(n); let m = null;
    if (k) { const q = map.get(k); if (q && q.nodeName === n.nodeName) { m = q; map.delete(k); } }
    else if (cur && !key(cur) && cur.nodeType === n.nodeType && cur.nodeName === n.nodeName) m = cur;
    if (!m) { a.insertBefore(document.importNode(n, true), cur); continue; }
    if (m === cur) cur = cur.nextSibling; else a.insertBefore(m, cur);
    same(m, n);
  }
  while (cur) { const x = cur.nextSibling; a.removeChild(cur); cur = x; }
}
function same(a, b) {
  if (a.nodeType !== 1) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  for (const x of Array.from(a.attributes)) if (!b.hasAttribute(x.name)) a.removeAttribute(x.name);
  for (const x of Array.from(b.attributes)) if (a.getAttribute(x.name) !== x.value) a.setAttribute(x.name, x.value);
  kids(a, b);
}

// Cuántas filas de paradas caben desde donde empieza la lista hasta el borde de abajo. Se mide una vez por tamaño de
// ventana (key): si cambiara a cada momento, las casillas también.
function ringSize(mem, key, el, bottom) {
  if (mem.key === key && mem.n) return mem.n;
  const row = el.querySelector('.lg:not(.void)'); if (!row) return mem.n || 6;
  const h = row.getBoundingClientRect().height, top = el.getBoundingClientRect().top; if (!h || !(bottom > 0)) return mem.n || 6;
  mem.key = key; mem.n = Math.max(3, Math.min(10, Math.floor((bottom - top) / h))); return mem.n;
}
module.exports = { ringSize, snapshot, hero, boxGrid, counts, stopLog, forecast, rejoin, rivals, standings, drivers, practice, score, raceClock, alertText, verdict, why, patch, esc, mmss, hmm, sgn, n1, colName, letter, person, clock };
