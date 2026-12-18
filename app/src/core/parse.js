'use strict';
// Un único sitio para leer los tiempos que manda Apex Timing.
// El live timing no siempre usa el mismo formato: "1:01.234", "1:01.23", "61.234", "61,23", "+0.350", "1 Lap", "5 Volta".
function clean(s) {
  return String(s == null ? '' : s).replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/\u00a0/g, ' ').trim();
}
// Tiempo de vuelta en segundos (null si no es un tiempo)
function parseTime(s) {
  s = clean(s).replace(/^\+/, '');
  if (!s) return null;
  const m = s.match(/^(?:(\d{1,2}):)?(\d{1,3})[.,](\d{1,3})$/);
  if (!m) return null;
  const dec = (m[3] + '00').slice(0, 3);
  const t = (m[1] ? +m[1] * 60 : 0) + +m[2] + +dec / 1000;
  return t > 0 && t < 3600 ? t : null;
}
// Diferencia con el de delante: null si son vueltas ("1 Lap", "2 voltes") o no hay dato
function parseGap(s) {
  const t = clean(s);
  if (!t || t === '-' || t === '--') return null;
  if (/vuelta|vueltas|lap|laps|tour|volta|voltes|runde/i.test(t)) return null;
  if (/^\d{1,2}$/.test(t)) return null;              // "1" suelto suele ser una vuelta de diferencia
  return parseTime(t);
}
// Número de kart (puede venir con letras en algunos circuitos)
function parseKart(v) {
  const t = clean(v);
  if (!t) return null;
  const n = parseInt(t, 10);
  return isNaN(n) ? t : n;
}
function fmtLap(t, dec) {
  if (t == null || isNaN(t)) return '';
  const d = dec == null ? 3 : dec;
  const m = Math.floor(t / 60), s = t - m * 60;
  return (m ? m + ':' + (s < 10 ? '0' : '') : '') + s.toFixed(d);
}
module.exports = { clean, parseTime, parseGap, parseKart, fmtLap };
