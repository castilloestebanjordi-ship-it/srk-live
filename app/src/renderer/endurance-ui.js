'use strict';
// Pantalla del modo resistencia. Todo el cálculo está en core/endurance*.js; aquí solo se pinta.
// Tres columnas: el box y la pista (lo más visual), tu stint con el semáforo de parar, y los equipos
// (tuyos, rivales y pit equalizer) con los karts medidos en entrenos.
const { t } = require('../core/i18n');

// Columnas del box por letra (A, B, C…), sin colores: el verde y el rojo ya significan avión y pote.
function colName(j) { return t('end_col_n', { n: String.fromCharCode(65 + j) }); }
function colColor() { return 'var(--line2)'; }
const pct = x => Math.round((x || 0) * 100) + ' %';
const mmss = s => { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

function catOf(q) { return q.pAvion > 0.5 ? 'avion' : q.pPote > 0.5 ? 'pote' : 'neutro'; }

function renderEndurance(v, h) {
  const { $, esc, sgn, n2 } = h;
  const end = h.cfgEnd();
  const mine = new Set((end.myTeams || []).map(String)), riv = new Set((end.rivals || []).map(String));
  // ----- avisos de configuración -----
  const need = !end.nKarts;
  $('#endSetup').classList.toggle('hidden', !need);
  if (need) $('#endSetup').innerHTML = `<span>${t('end_setup_needed')}</span><button class="btn primary" id="endSetupBtn">${t('end_setup')}</button>`;
  if (!v || !v.started) {
    $('#endBox').innerHTML = `<div class="empty">${t('end_waiting')}</div>`;
    $('#endMe').innerHTML = '';
    renderTeams(v, h, end, mine, riv, '');
    renderPractice(v, h);
    return;
  }
  // ----- 1) pista y box -----
  const C = (v.cfg && v.cfg.cols) || v.box.length || 1;
  const cnt = (o, k) => Math.round(o[k]);
  const neu = o => Math.max(0, o.total - cnt(o, 'avion') - cnt(o, 'pote'));
  const bar = (o, label) => `<div class="ebar"><div class="ebar-h">${label}<span>${o.total}</span></div>
    <div class="ebar-row"><span class="eb avion" style="flex:${cnt(o, 'avion') || 0.001}">${cnt(o, 'avion')}</span><span class="eb neutro" style="flex:${neu(o) || 0.001}">${neu(o)}</span><span class="eb pote" style="flex:${cnt(o, 'pote') || 0.001}">${cnt(o, 'pote')}</span></div></div>`;
  const maxRows = Math.max(1, ...v.box.map(c => c.length));
  let grid = `<div class="egrid" style="grid-template-columns:repeat(${C},1fr)">`;
  for (let j = 0; j < C; j++) grid += `<div class="ecolh" style="border-color:${colColor(j, C)}">${esc(colName(j, C))}</div>`;
  for (let r = 0; r < maxRows; r++) for (let j = 0; j < C; j++) {
    const q = v.box[j] && v.box[j][r];
    grid += q ? `<div class="eslot ${q.cat} ${r === 0 ? 'front' : ''}" title="${t('end_slot_tip', { a: pct(q.pAvion), p: pct(q.pPote) })}">
        <div class="es-v">${sgn(q.eff, 2)}</div><div class="es-p"><span class="fast">${pct(q.pAvion)}</span> · <span class="slow">${pct(q.pPote)}</span></div></div>`
      : `<div class="eslot empty"></div>`;
  }
  grid += '</div>';
  $('#endBox').innerHTML = bar(v.onTrack, t('end_on_track')) + bar(v.inBox, t('end_in_box')) +
    `<div class="mini-h" style="margin-top:.9rem">${t('end_box_layout')}</div>` + grid +
    `<div class="note">${t('end_box_note')}</div>` +
    (v.score && v.score.n ? `<div class="escore">${t('end_score', { h: v.score.hits, n: v.score.n, e: n2(v.score.mae, 2), e0: n2(v.score.mae0, 2) })}</div>` : `<div class="escore dim">${t('end_score_none')}</div>`);
  // ----- 2) tu stint -----
  const my = (end.myTeams || [])[0];
  const me = my != null && v.teams.find(x => x.id === String(my));
  const a = v.advice;
  if (!me) $('#endMe').innerHTML = `<div class="empty">${t('end_pick_team')}</div>`;
  else {
    const V = a ? a.verdict : 'neutral';
    const vt = { stop: t('end_v_stop'), wait: t('end_v_wait'), neutral: t('end_v_neutral'), too_early: t('end_v_early'), must_stop: t('end_v_must'), in_pit: t('end_v_pit') }[V];
    const col = { stop: 'go', must_stop: 'go', wait: 'hold', too_early: 'hold', neutral: 'mid', in_pit: 'mid' }[V];
    const span = a ? a.stintMax : 1, pos = a ? Math.min(1, a.stintSec / span) : 0, minP = a ? a.stintMin / span : 0;
    $('#endMe').innerHTML = `
      <div class="eteam">#${esc(me.id)} · ${esc(me.name)}</div>
      <div class="light ${col}">${esc(vt)}</div>
      <div class="estint"><div class="es-h">${t('end_stint')}<b>${mmss(a && a.stintSec)}</b></div>
        <div class="es-bar"><div class="es-min" style="left:${minP * 100}%"></div><div class="es-now" style="width:${pos * 100}%"></div></div>
        <div class="es-l"><span>${t('end_min', { m: mmss(a && a.stintMin) })}</span><span>${t('end_max', { m: mmss(a && a.stintMax) })}</span></div></div>
      <div class="row2">
        <div class="mini"><div class="mini-h">${t('end_my_kart')}</div><div class="mini-v ${me.cat}">${sgn(me.eff, 2)}</div><div class="mini-s">${t({ avion: 'cat_avion', pote: 'cat_pote', neutro: 'cat_neutro' }[me.cat])}${me.printed ? ' · ' + t('end_printed', { n: esc(me.printed) }) : ''}</div></div>
        <div class="mini"><div class="mini-h">${t('end_if_stop')}</div><div class="mini-v ${a && a.gain < -0.05 ? 'avion' : a && a.gain > 0.05 ? 'pote' : ''}">${sgn(a && a.gain, 2)}</div><div class="mini-s">${t('end_if_stop_sub', { a: pct(a && a.pAvion), p: pct(a && a.pPote) })}</div></div>
        <div class="mini"><div class="mini-h">${t('end_stops')}</div><div class="mini-v">${me.stops}</div><div class="mini-s">${t('end_stops_left', { n: a ? a.stopsLeft : '—' })}</div></div>
      </div>
      <div class="note">${t('end_gain_note')}</div>`;
  }
  // ----- 3) equipos -----
  const showEq = end.showEq !== false;
  // pit equalizer: solo tus otros equipos y los rivales, contra el primero de los tuyos
  const ref = v.teams.find(x => mine.has(x.id) && String(x.id) === String((end.myTeams || [])[0]));
  const eqRows = (v.equalizer || []).filter(e => e.equalized != null || e.raw != null).map(e => Object.assign({ tm: v.teams.find(x => x.id === e.team) }, e)).filter(e => e.tm);
  const eqHtml = !showEq ? '' : `<div class="eqbox"><div class="mini-h">${t('end_eq_title')}${ref ? ' · ' + t('end_eq_vs', { n: esc(ref.name) }) : ''}</div>` +
    (!ref || !eqRows.length ? `<div class="empty small">${t('end_eq_empty')}</div>` :
      `<table class="etable"><tbody>` + eqRows.sort((a, b) => (b.equalized || 0) - (a.equalized || 0)).map(e => `<tr class="${e.mine ? 'mine' : 'rival'}">
        <td>${esc(e.team)}</td><td class="nm">${esc(e.tm.name)}</td>
        <td>${e.equalized != null ? `<b class="${e.equalized >= 0 ? 'avion' : 'pote'}">${sgn(e.equalized, 1)} s</b>` : '—'}</td>
        <td><small>${t('end_eq_raw', { s: e.raw != null ? sgn(e.raw, 1) : '—', p: e.stopsLeftDiff != null ? sgn(e.stopsLeftDiff, 0) : '—' })}</small></td></tr>`).join('') + `</tbody></table>`) +
    `<div class="note">${t('end_eq_note', { s: n2(v.stopCost, 0) })}</div></div>`;
  renderTeams(v, h, end, mine, riv, eqHtml);
  renderPractice(v, h);
}

// Tabla de la derecha: el live timing completo (por defecto) o solo tus equipos y rivales.
// En clasificación y carrera cada fila lleva además lo que calcula la app (kart, stint) y los botones.
function renderTeams(v, h, end, mine, riv, eqHtml) {
  const { $, esc, sgn } = h;
  const started = !!(v && v.started);
  const marked = mine.size + riv.size > 0;
  const only = started && marked && end.onlyMarked;
  const byId = {}; for (const x of (started ? v.teams : [])) byId[String(x.id)] = x;
  let rows = ((v && v.live) || []).slice();
  if (!rows.length && started) rows = v.teams.map(x => ({ kart: x.id, driver: x.name }));
  if (only) rows = rows.filter(r => mine.has(String(r.kart)) || riv.has(String(r.kart)));
  const tog = started && marked ? `<div class="seg"><button class="btn tiny ${only ? '' : 'on'}" data-only="0">${t('end_show_all')}</button><button class="btn tiny ${only ? 'on' : ''}" data-only="1">${t('end_show_marked')}</button></div>` : '';
  // anchos fijos para que quepa sin barra horizontal: el nombre se lleva lo que sobra y se corta con «…»
  const cols = ['pos', 'no', 'nm', 'lap', 'lap', 'gap', 'n'].concat(started ? ['n', 'k', 'st', 'tb'] : []);
  const cg = '<colgroup>' + cols.map(c => `<col class="c-${c}">`).join('') + '</colgroup>';
  const th = (k, full) => `<th title="${t(full)}">${t(k)}</th>`;
  const head = `<tr>${th('end_th_pos_s', 'end_th_pos')}${th(started ? 'end_th_no_s' : 'end_th_kartno', started ? 'end_th_no' : 'end_th_kartno')}${th(started ? 'end_th_team' : 'end_th_driver', started ? 'end_th_team' : 'end_th_driver')}${th('end_th_last_s', 'end_th_last')}${th('end_th_best_s', 'end_th_best')}${th('end_th_gap', 'end_th_gap')}${th('end_th_laps_s', 'end_th_laps')}` +
    (started ? `${th('end_th_stops_s', 'end_th_stops')}${th('end_th_kart', 'end_th_kart')}${th('end_th_stint', 'end_th_stint')}<th></th>` : '') + '</tr>';
  const body = rows.map((r, i) => {
    const id = String(r.kart == null ? '' : r.kart), x = byId[id];
    const tag = mine.has(id) ? 'mine' : riv.has(id) ? 'rival' : '';
    const name = x ? x.name : (r.driver || '');
    const nm = String(name).replace(/<[^>]*>/g, '');
    let tr = `<tr class="${tag} ${x && x.inPit ? 'inpit' : ''}"><td>${esc(r.rank || i + 1)}</td><td>${esc(id)}</td><td class="nm" title="${esc(nm)}">${x && x.inPit ? `<span class="pill">${t('end_pit_s')}</span> ` : ''}${esc(nm)}</td>` +
      `<td>${esc(r.last || '')}</td><td>${esc(r.best || '')}</td><td class="gp" title="${esc(r.gap || '')}">${esc(r.gap || '')}</td><td>${esc(r.laps || '')}</td>`;
    if (started) tr += x ? `<td>${x.stops}</td><td class="${x.cat}">${sgn(x.eff, 2)}${x.printed ? ` <small>#${esc(x.printed)}</small>` : ''}</td><td>${x.inPit ? '—' : mmss(x.stintSec)}</td>
        <td class="tb"><button class="btn mini ${tag === 'mine' ? 'on mine' : ''}" data-mark="mine" data-t="${esc(id)}" title="${t('end_mark_mine')}">${t('end_mine_icon')}</button><button class="btn mini ${tag === 'rival' ? 'on rival' : ''}" data-mark="rival" data-t="${esc(id)}" title="${t('end_mark_rival')}">${t('end_rival_icon')}</button><button class="btn mini" data-id-team="${esc(id)}" title="${t('end_identify')}">#</button></td>` : '<td></td><td></td><td></td><td></td>';
    return tr + '</tr>';
  }).join('');
  $('#endTeams').innerHTML = (eqHtml || '') + tog + (rows.length ? `<table class="etable live">${cg}<thead>${head}</thead><tbody>${body}</tbody></table>` : `<div class="empty small">${t('end_no_live')}</div>`);
}

function renderPractice(v, h) {
  const { $, esc, sgn } = h;
  const ks = (v && v.practice) || [];
  $('#endPractice').innerHTML = ks.length
    ? `<div class="pk">${ks.map(k => `<span class="pkk ${k.label || ''}">#${esc(k.kart)} <b>${sgn(k.eff, 2)}</b></span>`).join('')}</div>`
    : `<div class="empty small">${t('end_no_practice')}</div>`;
}

// Formulario de la resistencia (karts, box, paradas, stints, equipos)
function enduranceForm(end, esc) {
  const v = (k, d) => end[k] != null ? end[k] : d;
  return `<label>${t('end_f_karts')}</label><input id="eK" type="number" min="2" value="${esc(v('nKarts', ''))}" placeholder="${t('end_f_karts_ph')}">
    <label>${t('end_f_cols')}</label><input id="eC" type="number" min="1" max="8" value="${esc(v('cols', 3))}">
    <label>${t('end_f_rows')}</label><input id="eR" type="number" min="1" max="8" value="${esc(v('rows', 1))}">
    <label>${t('end_f_pit')}</label><input id="eP" value="${esc(v('pitMin', 90))}">
    <label>${t('end_f_smin')}</label><input id="eS1" type="number" value="${esc(v('stintMinMin', 15))}">
    <label>${t('end_f_smax')}</label><input id="eS2" type="number" value="${esc(v('stintMaxMin', 45))}">
    <label>${t('end_f_stops')}</label><input id="eN" type="number" value="${esc(v('stops', 5))}">
    <label>${t('end_f_mine')}</label><input id="eM" value="${esc((end.myTeams || []).join(', '))}" placeholder="${t('end_f_mine_ph')}">
    <label>${t('end_f_rivals')}</label><input id="eV" value="${esc((end.rivals || []).join(', '))}" placeholder="${t('end_f_rivals_ph')}">
    <label>${t('end_f_eq')}</label><label class="chk"><input type="checkbox" id="eQ" ${end.showEq !== false ? 'checked' : ''}> ${t('end_f_eq_help')}</label>
    <label></label><div class="help">${t('end_f_help')}</div>`;
}
function readEnduranceForm(b) {
  const num = (id, d) => { const x = parseFloat(String(b.querySelector(id).value).replace(',', '.')); return isNaN(x) ? d : x; };
  const list = id => String(b.querySelector(id).value).split(/[\s,;]+/).map(s => s.trim()).filter(Boolean);
  const pit = String(b.querySelector('#eP').value).trim();
  const pitS = /:/.test(pit) ? pit.split(':').reduce((a, x) => a * 60 + (+x || 0), 0) : (parseFloat(pit) || 90);
  return {
    nKarts: num('#eK', 0) || 0, cols: Math.max(1, Math.round(num('#eC', 3))), rows: Math.max(1, Math.round(num('#eR', 1))),
    pitMin: pitS, stintMinMin: num('#eS1', 15), stintMaxMin: num('#eS2', 45), stops: Math.round(num('#eN', 5)),
    myTeams: list('#eM'), rivals: list('#eV'), showEq: b.querySelector('#eQ').checked,
  };
}
function engineOpts(end) {
  return { nKarts: end.nKarts || 0, cols: end.cols || 3, rows: end.rows || 1, pitMin: end.pitMin || 90,
    stintMin: (end.stintMinMin || 15) * 60, stintMax: (end.stintMaxMin || 45) * 60, stops: end.stops != null ? end.stops : 5 };
}
// Identificar a mano el kart de un equipo o la columna que sacó
function identifyForm(team, C, esc) {
  const opts = Array.from({ length: C }, (_, j) => `<option value="${j}">${esc(colName(j, C))}</option>`).join('');
  return `<h3>${t('end_identify')} · #${esc(team.id)} ${esc(team.name)}</h3>
    <p class="help">${t('end_identify_help')}</p>
    <div class="form">
      <label>${t('end_printed_now')}</label><input id="iK" placeholder="${t('end_printed_ph')}">
      <label>${t('end_col_drawn')}</label><select id="iC"><option value="">—</option>${opts}</select>
    </div>`;
}

module.exports = { renderEndurance, enduranceForm, readEnduranceForm, engineOpts, identifyForm, colName };
