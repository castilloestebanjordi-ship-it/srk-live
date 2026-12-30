'use strict';
// Formularios de la resistencia (carrera, box, equipos, reglamento y carreras guardadas), iguales en el ordenador
// y en el iPhone.
const { t } = require('./i18n');
const V = require('./endView');
const { formatsOf, endFormat, fmtName, FORMATS } = require('./formats');
const { parseRegulation, toConfig } = require('./regulation');

const DEFAULTS = { cols: 3, rows: 1, assign: 'draw', noRepeat: false, pitMin: 90, stintMinMin: 15, stintMaxMin: 45, stops: 5, raceMin: 0, longStops: 0, longSec: 300, pitClosed: null, colNames: null, myTeams: [], rivals: [] };
// qué avisos hay y a qué grupo pertenecen (cada grupo tiene su interruptor)
const GROUPS = { stop: ['can_stop', 'stop_now'], max: ['max5'], front: ['front'], rival: ['rival_in'], leave: ['leave_soon', 'leave'], kart: ['kart_fast', 'kart_slow'], pit: ['pit_closing', 'pit_open'], data: ['stale', 'missed', 'wet', 'dry'] };
const groupOf = type => Object.keys(GROUPS).find(g => GROUPS[g].includes(type));

// ---------- formulario ----------
const winStr = w => !w || !w.length ? '' : (Array.isArray(w[0]) ? w : [w]).map(x => x.join('-')).join(', ');
const mm = s => s % 60 ? V.mmss(s) : s >= 60 ? V.mmss(s) : String(s);
function enduranceForm(end, esc) {
  const v = (k, d) => end[k] != null ? end[k] : d != null ? d : DEFAULTS[k], fm = endFormat(end), one = fm === 'resistencia_fila';
  return `<label>${t('format')}</label><select id="eF">${formatsOf('endurance').map(f => `<option value="${f.id}" ${f.id === fm ? 'selected' : ''}>${fmtName(f.id)}</option>`).join('')}</select>
    <label></label><div class="help">${t('fmd_' + fm)}</div>
    <div class="sec">${t('end_f_sec_race')}</div>
    <label>${t('end_f_stops')}</label><input id="eN" type="number" min="0" value="${esc(v('stops'))}">
    <label>${t('end_f_pit')}</label><input id="eP" value="${esc(mm(v('pitMin')))}">
    <label>${t('end_stint')}</label><div class="two"><span>${t('end_min', { m: '' })}</span><input id="eS1" type="number" value="${esc(v('stintMinMin'))}"><span>${t('end_max', { m: '' })}</span><input id="eS2" type="number" value="${esc(v('stintMaxMin'))}"><span>min</span></div>
    <label>${t('end_f_closed2')}</label><input id="eX" value="${esc(winStr(end.pitClosed))}" placeholder="${t('end_f_closed2_ph')}">
    <label>${t('end_f_long')}</label><div class="two"><input id="eL" type="number" min="0" value="${esc(v('longStops'))}"><span>${t('end_f_longsec')}</span><input id="eLs" value="${esc(mm(v('longSec')))}"></div>
    <label>${t('end_f_len')}</label><input id="eD" type="number" min="0" value="${esc(end.raceMin || '')}" placeholder="${t('end_f_len_ph')}">
    <div class="sec">${t('end_f_sec_box')}</div>
    <label>${t('end_f_karts')}</label><input id="eK" type="number" min="2" value="${esc(end.nKarts || '')}" placeholder="${t('end_f_karts_ph')}">
    <label>${t(one ? 'end_f_rows' : 'end_f_cols')}</label><div class="two"><input id="eC" type="${one ? 'hidden' : 'number'}" min="1" max="8" value="${esc(v('cols'))}">${one ? '' : `<span>${t('end_f_rows')}</span>`}<input id="eR" type="number" min="1" max="12" value="${esc(v('rows'))}"></div>
    <label>${t('end_f_names')}</label><input id="eNm" value="${esc((end.colNames || []).join(', '))}" placeholder="${t('end_f_names_ph')}">
    <label></label><label class="switch"><input type="checkbox" id="eRp" ${end.noRepeat ? 'checked' : ''}> ${t('end_f_norep')}</label>
    <div class="sec">${t('end_f_sec_teams')}</div>
    <label>${t('end_f_mine')}</label><input id="eM" value="${esc((end.myTeams || []).join(', '))}" placeholder="${t('end_f_mine_ph')}">
    <label>${t('end_f_rivals')}</label><input id="eV" value="${esc((end.rivals || []).join(', '))}" placeholder="${t('end_f_rivals_ph')}">
    <label></label><div class="help">${t('end_f_help')}</div>`;
}
const secs = (s, d) => { s = String(s).trim(); if (/:/.test(s)) return s.split(':').reduce((a, x) => a * 60 + (+x || 0), 0); const x = parseFloat(s.replace(',', '.')); return isNaN(x) ? d : x; };
function readEnduranceForm(b) {
  const val = id => String(b.querySelector(id).value), num = (id, d) => { const x = parseFloat(val(id).replace(',', '.')); return isNaN(x) ? d : x; };
  const list = id => val(id).split(/[\s,;]+/).map(s => s.trim()).filter(Boolean);
  const w = [...val('#eX').matchAll(/(\d+(?:\.\d+)?)\s*[-–a]\s*(\d+(?:\.\d+)?)/g)].map(m => [+m[1], +m[2]]).filter(([x, y]) => y > x), names = val('#eNm').split(/[,;]/).map(s => s.trim().slice(0, 14)).filter(Boolean);
  const lo = Math.max(0, num('#eS1', 15)), F = Object.assign({ assign: 'draw' }, (FORMATS.find(f => f.id === val('#eF')) || {}).end);
  const cols = F.cols || Math.min(8, Math.max(val('#eF') === 'resistencia' ? 2 : 1, Math.round(num('#eC', 3))));
  return {
    stops: Math.max(0, Math.round(num('#eN', 5))), pitMin: Math.max(10, secs(val('#eP'), 90)), stintMinMin: lo, stintMaxMin: Math.max(lo + 1, num('#eS2', 45)), pitClosed: w.length ? w : null, longStops: Math.max(0, Math.round(num('#eL', 0))), longSec: secs(val('#eLs'), 300), raceMin: Math.max(0, num('#eD', 0)),
    nKarts: Math.max(0, Math.round(num('#eK', 0))), assign: F.assign, cols, rows: Math.max(1, Math.round(num('#eR', 1))), colNames: names.length ? names : null, noRepeat: b.querySelector('#eRp').checked,
    myTeams: list('#eM'), rivals: list('#eV'),
  };
}
function engineOpts(end) {
  const e = Object.assign({}, DEFAULTS, end);
  return { nKarts: e.nKarts || 0, cols: e.cols || 3, rows: e.rows || 1, assign: e.assign || 'draw', noRepeat: !!e.noRepeat, pitMin: e.pitMin || 90, stintMin: (e.stintMinMin || 0) * 60, stintMax: (e.stintMaxMin || 45) * 60, stops: e.stops != null ? e.stops : 5, longStops: e.longStops || 0, longSec: e.longSec || 300, pitClosed: e.pitClosed || null, raceSec: (e.raceMin || 0) * 60 };
}

// ---------- reglamento y carreras guardadas ----------
const LABEL = { hours: ['end_f_len', v => v + ' h'], stops: ['end_f_stops', v => v], pitMin: ['end_f_pit', v => V.mmss(v)], stintMin: ['end_f_smin', v => v], stintMax: ['end_f_smax', v => v], closedStart: ['end_f_closed2', v => '0-' + v], closedEnd: ['end_f_closed2', v => '−' + v], longStops: ['end_f_long', v => v], longSec: ['end_f_longsec', v => V.mmss(v)], nKarts: ['end_f_karts', v => v], teams: ['end_teams_title', v => v], spare: ['end_slot_start', v => v], cols: ['end_f_cols', v => v], noRepeat: ['end_f_norep', () => '✓'], assign: ['end_f_assign', v => t(v === 2 ? 'end_f_as_pool' : 'end_f_as_turn')] };
function toolsHtml(presets, esc) {
  return `<details class="rg"><summary>${t('end_rg_title')}</summary><p class="help">${t('end_rg_help')}</p><textarea id="rgT" placeholder="${t('end_rg_ph')}"></textarea><div class="btns"><button class="btn" id="rgGo">${t('end_rg_read')}</button></div><div id="rgOut"></div></details>
  <details class="rg"><summary>${t('end_pr_title')}${presets.length ? ` (${presets.length})` : ''}</summary><div class="clist">${presets.map((p, i) => `<div class="citem" style="grid-template-columns:1fr auto"><div class="t">${esc(p.name)}</div><div class="btns" style="margin:0"><button class="btn" data-pr="${i}">${t('end_pr_use')}</button><button class="btn ghost" data-prx="${i}">${t('delete')}</button></div></div>`).join('')}</div><div class="form" style="grid-template-columns:1fr auto;margin-top:.6rem"><input id="prN" placeholder="${t('end_pr_name')}"><button class="btn" id="prS">${t('end_pr_save')}</button></div></details>`;
}
// b: la ventana. api: {presets(), savePresets(list), end(), reopen(end nuevo)}
function wireTools(b, api, esc) {
  b.querySelector('#eF').onchange = () => { const e = readEnduranceForm(b); if (b.querySelector('#eF').value !== 'resistencia_fila' && e.cols < 2) e.cols = 3; api.reopen(e); };
  b.querySelector('#rgGo').onclick = () => {
    const r = parseRegulation(b.querySelector('#rgT').value), ks = Object.keys(r), out = b.querySelector('#rgOut');
    if (!ks.length) { out.innerHTML = `<p class="help">${t('end_rg_none')}</p>`; return; }
    out.innerHTML = `<div class="rgl">${ks.map(k => `<label><input type="checkbox" data-rk="${k}" checked><span>${t(LABEL[k][0])}</span><b>${esc(LABEL[k][1](r[k].value))}</b><small>«${esc(r[k].quote)}»</small></label>`).join('')}</div><div class="btns"><button class="btn primary" id="rgUse">${t('end_rg_use')}</button></div>`;
    out.querySelector('#rgUse').onclick = () => { const s = {}; out.querySelectorAll('[data-rk]').forEach(x => { if (x.checked) s[x.dataset.rk] = r[x.dataset.rk]; }); api.reopen(Object.assign({}, readEnduranceForm(b), toConfig(s))); };
  };
  b.querySelector('#prS').onclick = () => {
    const f = readEnduranceForm(b), name = b.querySelector('#prN').value.trim(); if (!name) return b.querySelector('#prN').focus();
    delete f.myTeams; delete f.rivals;      // los dorsales cambian de una carrera a otra
    api.savePresets(api.presets().filter(p => p.name !== name).concat([{ name, end: f }])); api.reopen(readEnduranceForm(b));
  };
  b.querySelectorAll('[data-pr]').forEach(x => x.onclick = () => { const f = readEnduranceForm(b); api.reopen(Object.assign({}, f, api.presets()[+x.dataset.pr].end)); });
  b.querySelectorAll('[data-prx]').forEach(x => x.onclick = () => { api.savePresets(api.presets().filter((p, i) => i !== +x.dataset.prx)); api.reopen(readEnduranceForm(b)); });
}
function kartForm(k, team, esc) {
  return `<h3>${t('bx_kart_q', { n: esc(team) })}</h3><p class="help">${t('end_identify_help')}</p><div class="form" style="grid-template-columns:1fr"><input id="iK" inputmode="numeric" maxlength="4" value="${esc(k || '')}" placeholder="${t('end_printed_ph')}"></div><div class="btns"><button class="btn primary" id="iSave">${t('save')}</button><button class="btn ghost" id="iDel">${t('delete')}</button></div>`;
}
module.exports = { enduranceForm, readEnduranceForm, engineOpts, toolsHtml, wireTools, kartForm, GROUPS, groupOf, DEFAULTS };
