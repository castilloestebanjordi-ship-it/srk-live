'use strict';
// Lee el texto de un reglamento de resistencia y propone la configuración: horas, paradas, parada mínima,
// stints, box cerrado, karts y columnas. Solo reglas de texto (castellano, catalán, inglés y francés): nada se
// aplica sin que lo revises, y de cada dato se enseña la frase de donde sale.
const WORDS = { un: 1, una: 1, uno: 1, dos: 2, dues: 2, tres: 3, cuatro: 4, quatre: 4, cinco: 5, cinc: 5, seis: 6, sis: 6, siete: 7, set: 7, ocho: 8, vuit: 8, nueve: 9, nou: 9, diez: 10, deu: 10, once: 11, onze: 11, doce: 12, dotze: 12, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, deux: 2, trois: 3, cinq: 5, sept: 7, huit: 8, neuf: 9, dix: 10 };
const NUM = '(\\d+(?:[.,]\\d+)?|' + Object.keys(WORDS).join('|') + ')';
const num = x => { const w = WORDS[String(x).toLowerCase()]; return w != null ? w : parseFloat(String(x).replace(',', '.')); };
const plain = s => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// "2:30", "2 min 30 s", "2'30''", "2 minutos y medio", "150 segundos", "3 min" → segundos
const TIME = '(?:(\\d{1,2}):(\\d{2})(?!\\d)(?:\\s*(?:min|m)\\b)?|' + NUM + '\\s*(?:minutos?|minuts?|minutes?|min\\b|m\\b|\'|´|’)(?:\\s*(?:y|i|and|et)?\\s*(medio|mig|half|demie?|\\d{1,2})\\s*(?:segundos?|segons?|seconds?|secondes?|seg\\b|s\\b|\'\'|"|”)?)?|' + NUM + '\\s*(?:segundos?|segons?|seconds?|secondes?|seg\\b|s\\b|\'\'|"|”))';
function secs(m, i) {
  if (m[i] != null) return +m[i] * 60 + +m[i + 1];
  if (m[i + 2] != null) return num(m[i + 2]) * 60 + (m[i + 3] == null ? 0 : /^\d/.test(m[i + 3]) ? +m[i + 3] : 30);
  if (m[i + 4] != null) return num(m[i + 4]);
  return null;
}
const first = (t, res) => { for (const r of res) { const m = t.match(r); if (m) return m; } return null; };

function parseRegulation(text) {
  const out = {}, put = (k, v, q) => { if (out[k] == null && v != null && !isNaN(v)) out[k] = { value: v, quote: q.trim().replace(/\s+/g, ' ').slice(0, 160) }; };
  const raw = String(text || '').replace(/\r/g, '');
  // frases: por línea y por punto seguido de espacio y mayúscula (para no cortar «1.30» ni «art. 5»)
  const parts = raw.split(/\n+|(?<=[.;])\s+(?=[A-ZÁÉÍÓÚÀÈÒ¿•·-])/).map(s => s.trim()).filter(Boolean);
  const T = new RegExp(TIME), G = '[^.\\n]{0,70}?';
  const LONG = /parada larga|parada llarga|cambio de sentido|canvi de sentit|long stop|arret long/;
  for (const q of parts) {
    const t = plain(q); let m;
    // duración
    if ((m = t.match(new RegExp(NUM + '\\s*(?:h\\b|hs\\b|horas?|hores?|hora|hours?|heures?)(?!\\s*(?:y|i)?\\s*antes)'))) && /resist|carrera|cursa|race|course|duraci|durada|duration|endur/.test(t) && !/antes|abans|before|inscrip|briefing|llegada|apertura/.test(t)) { const h = num(m[1]); if (h >= 1 && h <= 36) put('hours', h, q); }
    // box cerrado
    if (/cerrad|tancat|closed|ferme|no se podra|no es podra|no se puede|no podran|no esta permitid|prohibid|not allowed|interdit/.test(t) && /box|pit|parad|entrar|relev|canvi|cambio|stop/.test(t)) {
      if ((m = t.match(new RegExp('primer(?:os|s|es)?\\s+' + NUM + '\\s*(?:min|\'|´)'))) || (m = t.match(new RegExp('(?:first|premieres?)\\s+' + NUM + '\\s*(?:min|\')')))) put('closedStart', num(m[1]), q);
      if ((m = t.match(new RegExp('(?:ultimos?|ultims?|last|dernieres?)\\s+' + NUM + '\\s*(?:min|\'|´)')))) put('closedEnd', num(m[1]), q);
    }
    // parada larga
    if (LONG.test(t)) { if ((m = t.match(T))) { const s = secs(m, 1); if (s >= 120 && s <= 1800) put('longSec', s, q); } put('longStops', (m = t.match(new RegExp(NUM + '\\s*(?:paradas? largas?|parades? llargues?|long stops?)'))) ? num(m[1]) : 1, q); }
    // stint
    const st = '(?:stints?|relevos?|relleus?|tandas?|turnos? de conduccion|torns?|relais|conduccion|conduir|driving|al volante|en pista)';
    const mx = '(?:maxim[oa]?s?|max\\b|como mucho|superar|exceder|sobrepasar|rebasar|mas de|mes de|exceed|maximum)', mn = '(?:minim[oa]?s?|min\\b|al menos|como minimo|almenys|menos de|menys de|inferior a|less than|minimum)';
    if (new RegExp(st).test(t) && !/total|por piloto|per pilot|each driver|cada piloto|acumulad/.test(t)) {
      m = first(t, [new RegExp(mx + G + TIME), new RegExp(TIME + '[^.\\n,;]{0,25}?' + mx)]); if (m) { const s = secs(m, 1); if (s >= 600 && s <= 5400) put('stintMax', s / 60, q); }
      m = first(t, [new RegExp(mn + G + TIME), new RegExp(TIME + '[^.\\n,;]{0,25}?' + mn)]); if (m) { const s = secs(m, 1); if (s >= 180 && s <= 3600) put('stintMin', s / 60, q); }
      if ((m = t.match(new RegExp('entre\\s+(?:los\\s+|els\\s+)?' + NUM + '\\s*(?:min\\w*|\')?\\s*(?:y|i|and|et|a)\\s+(?:los\\s+|els\\s+)?' + NUM + '\\s*(?:min|\')')))) { put('stintMin', num(m[1]), q); put('stintMax', num(m[2]), q); }
    }
    // parada mínima
    if (/parad|box|pit|stop|arret|aturad/.test(t) && !LONG.test(t) && !new RegExp('stints?|relevos? (?:max|min)|conduccion').test(t)) {
      m = first(t, [new RegExp('(?:tiempo|temps|time|duracion|durada|parada|stop|minim\\w*)' + G + mn + G + TIME), new RegExp(mn + G + '(?:parad|box|pit|stop|arret)' + G + TIME), new RegExp(mn + G + TIME), new RegExp(TIME + '[^.\\n,;]{0,25}?' + mn), new RegExp('(?:tiempo|temps|time|duracion) (?:de|d\'|of|en|in)[^.\\n]{0,20}(?:parada|box|pit|stop|arret)' + G + TIME)]);
      if (m) { const s = secs(m, 1); if (s >= 20 && s <= 600) put('pitMin', s, q); }
    }
    // paradas obligatorias
    const stopsW = '(?:paradas?|parades?|aturades?|cambios? de (?:kart|piloto)|canvis? de (?:kart|pilot)|pit ?stops?|relevos?|relleus?|stops?|arrets?)';
    m = first(t, [new RegExp(NUM + '\\s*(?:\\([^)]*\\)\\s*)?' + stopsW), new RegExp(stopsW + '[^.\\n\\d]{0,40}?(?::|de|es de|seran|sera de|=)\\s*' + NUM + '(?!\\s*(?:min|seg|s\\b|\'|:|h))')]);
    if (m && /obligat|minim|mandator|debera|hauran|realizar|efectuar|fer |tendra|must|numero|nombre/.test(t)) { const n = num(m[1]); if (n >= 1 && n <= 60) put('stops', n, q); }
    // karts, equipos y box
    if ((m = t.match(new RegExp(NUM + '\\s*karts?\\b'))) && !/^\s*(?:de reserva|de recanvi|spare)|por equipo|per equip/.test(t.slice(m.index + m[0].length))) { const n = num(m[1]); if (n >= 6 && n <= 80) put('nKarts', n, q); }
    if ((m = t.match(new RegExp(NUM + '\\s*(?:karts?\\s*)?(?:de reserva|de recanvi|spare)')))) put('spare', num(m[1]), q);
    if ((m = t.match(new RegExp('(?:maximo de|maxim de|maximum of|hasta|up to)?\\s*' + NUM + '\\s*(?:equipos|equips|teams|equipes)\\b')))) { const n = num(m[1]); if (n >= 3 && n <= 60) put('teams', n, q); }
    if (/fila unica|una sola fila|single (?:queue|lane|file)|file unique/.test(t)) put('cols', 1, q);
    else if ((m = t.match(new RegExp(NUM + '\\s*(?:columnas?|columnes|filas?|files|carriles?|colas?|lanes?|rows?|bolas?|boles)\\b')))) { const n = num(m[1]); if (n >= 1 && n <= 8) put('cols', n, q); }
    if (/no (?:se )?(?:podra|puede|podran|pueden|es pot|podra)[^.\n]{0,30}repetir[^.\n]{0,25}kart|kart[^.\n]{0,30}no[^.\n]{0,15}repetir|mismo kart dos veces|not[^.\n]{0,20}same kart twice/.test(t)) put('noRepeat', 1, q);
    if (/bombo|cualquier kart del box/.test(t) && /kart/.test(t) && !/columna|fila/.test(t)) put('assign', 2, q);
    else if (/por turno|por orden|rotaci|rotativ|per torns|en orden/.test(t) && /columna|fila|carril|kart/.test(t)) put('assign', 1, q);
  }
  return out;
}
// De lo encontrado a los ajustes de la app
function toConfig(r) {
  const c = {}, v = k => r[k] && r[k].value;
  if (v('nKarts')) c.nKarts = v('nKarts'); else if (v('teams') && v('spare')) c.nKarts = v('teams') + v('spare');
  if (v('cols')) c.cols = v('cols');
  if (v('pitMin')) c.pitMin = v('pitMin');
  if (v('stintMin')) c.stintMinMin = v('stintMin');
  if (v('stintMax')) c.stintMaxMin = v('stintMax');
  if (v('stops')) c.stops = v('stops');
  if (v('longStops')) c.longStops = v('longStops');
  if (v('longSec')) c.longSec = v('longSec');
  if (v('hours')) c.raceMin = v('hours') * 60;
  if (v('noRepeat')) c.noRepeat = true;
  if (v('assign')) c.assign = v('assign') === 2 ? 'pool' : 'turn';
  const w = [];
  if (v('closedStart')) w.push([0, v('closedStart')]);
  if (v('closedEnd') && c.raceMin) w.push([c.raceMin - v('closedEnd'), c.raceMin]);
  if (w.length) c.pitClosed = w;
  return c;
}
module.exports = { parseRegulation, toConfig };
