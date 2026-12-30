'use strict';
// Resistencia en el ordenador: coloca las piezas de core/endView.js en la ventana. Aquí no se calcula nada.
const { t } = require('../core/i18n');
const V = require('../core/endView');

const ringMem = {};
function renderEndurance(S, h) {
  const { $, end } = h, P = V.patch, slow = h.slow !== false;
  const need = !end.nKarts;
  $('#endSetup').classList.toggle('hidden', !need);
  if (need) P($('#endSetup'), `<span>${t('end_setup_needed')}</span><button class="btn primary" id="endSetupBtn">${t('end_setup')}</button>`);
  P($('#endHero'), S.started ? V.hero(S) : '');
  P($('#endClock'), V.raceClock(S));
  $('#endBoxTitle').textContent = t('end_in_box');
  const wb = $('#endWet'); wb.textContent = t('wet_' + (S.wetMode || 'auto')); wb.className = 'ib' + (S.wetMode === 'wet' ? ' on wet' : S.wetMode === 'dry' ? ' on' : ''); wb.style.visibility = S.started ? '' : 'hidden';
  if (slow) P($('#endBox'), S.started ? V.boxGrid(S) : `<div class="empty">${t('end_waiting')}</div>`);
  if (slow) P($('#endCounts'), V.counts(S));
  $('#endLogTitle').textContent = t('end_log_title'); $('#endLogSub').textContent = S.assign === 'draw' && S.cols > 1 ? t('end_log_sub') : '';
  P($('#endLog'), S.started ? V.stopLog(S, true, 14, V.ringSize(ringMem, innerWidth + 'x' + innerHeight + S.cols + S.box.length + (S.box[0] || []).length, $('#endLog'), ($('#endLog').closest('.scroll') || document.body).getBoundingClientRect().bottom)) : '');
  // previsión y rivales
  const ids = S.mine.map(m => m.id), cur = ids.includes(end.fcTeam) ? end.fcTeam : ids[0], m = S.mine.find(x => x.id === cur);
  $('#endFcTitle').textContent = t('end_fc_title'); $('#endFcSub').textContent = m && m.pts ? t('end_fc_sub') : '';
  P($('#endFcTeams'), ids.length > 1 ? ids.map(id => `<button class="${id === cur ? 'on' : ''}" data-fc="${V.esc(id)}">${V.esc(id)}</button>`).join('') : '');
  if (slow) { P($('#endFc'), V.forecast(m, S)); P($('#endRj'), V.rejoin(m)); }
  $('#endRvTitle').textContent = t('end_rv_title'); $('#endRvSub').textContent = t('end_rv_sub');
  if (slow) P($('#endRv'), V.rivals(S));
  // pestañas de la derecha
  const tab = S.started ? end.tab || 'table' : 'table', T = [['table', 'end_tab_table']].concat(S.started ? [['drivers', 'end_dr_title']] : [], S.practice.length ? [['practice', 'end_tab_practice']] : []);
  P($('#endTabs'), T.map(([k, n]) => `<button class="${k === tab ? 'on' : ''}" data-tab="${k}">${t(n)}</button>`).join(''));
  const marked = S.teams.some(x => x.tag);
  P($('#endOpts'), tab === 'table' && S.started ? (marked ? `<button class="sw ${end.onlyMarked ? 'on' : ''}" data-only="${end.onlyMarked ? 0 : 1}">${t('end_show_marked')}</button>` : '') + `<button class="sw ${end.eqOn ? 'on' : ''}" data-eq="${end.eqOn ? 0 : 1}" title="${V.esc(t('end_eq_note2', { s: V.n1(S.stopCost, 0) }))}">${t('end_eq_short')}</button>` : '');
  P($('#endPane'), tab === 'drivers' ? V.drivers(S) : tab === 'practice' ? V.practice(S) : V.standings(S, { edit: true, only: end.onlyMarked && marked }) + V.score(S));
}

module.exports = Object.assign({ renderEndurance }, require('../core/endForm'));
