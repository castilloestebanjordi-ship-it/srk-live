'use strict';
// Temas de color. Aquí solo está la lista: los colores de cada uno están en ui/theme.css (los mismos en el
// ordenador, el box por QR y el iPhone). El verde y el rojo significan rápido y lento en todos; quien no los
// distinga puede cambiarlos por azul y naranja sin cambiar de tema.
const { t } = require('./i18n');
const THEMES = ['dark', 'night', 'light', 'paper', 'sun'];
const isLight = id => id === 'light' || id === 'paper';
const themeOf = id => THEMES.includes(id) ? id : 'dark';
// muestras para elegir: cada una se pinta con sus propios colores
const swatches = (cur, esc) => THEMES.map(k => `<button type="button" data-th="${k}" class="${themeOf(cur) === k ? 'on' : ''}" aria-pressed="${themeOf(cur) === k}"><u data-theme="${k}"><i class="f"></i><i></i><i class="s"></i></u><span>${esc(t('th_' + k))}</span></button>`).join('');
function applyTheme(body, id, cvd) {
  id = themeOf(id); body.dataset.theme = id; body.classList.toggle('light', isLight(id)); body.classList.toggle('cvd', !!cvd);
  const m = body.ownerDocument && body.ownerDocument.querySelector('meta[name=theme-color]'); if (m) m.content = BG[id];
  return id;
}
const BG = { dark: '#0b0d10', night: '#0a1020', light: '#eef0f3', paper: '#f1ece2', sun: '#000000' };
module.exports = { THEMES, themeOf, isLight, swatches, applyTheme, BG };
