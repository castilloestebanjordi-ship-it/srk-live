'use strict';
// Nombres de piloto: quién es quién.
// Un mismo piloto sale escrito de muchas formas («CASTILLO ESTEBAN, JORDI», «Jordi Castillo», una errata) y dos
// pilotos distintos pueden parecerse mucho («Jordi García Sandoval» y «Jordi García López»). Confundirlos estropea la
// clasificación, así que ante la duda NO se juntan.
const seen = new Map();
function norm(s) {
  s = String(s || ''); let r = seen.get(s); if (r === undefined) { if (seen.size > 4000) seen.clear(); seen.set(s, r = norm0(s)); } return r;
}
function norm0(s) {
  return s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
    .replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
}
const ALIAS = { 'ERIC GARCIA': 'ERIC GARCIA SANCHEZ', 'NOE TORELLO': 'NOE TORELLO MOREL', 'IAN REVERTE': 'IAN REVERTE BARCELO', 'LLAN SZEKELY': 'ILAN SZEKELY' };
// segundos nombres de pila: «Juan Carlos Rodríguez» no es «Juan Carlos» a secas
const SECOND = new Set('LUIS CARLOS MIGUEL ANGEL MANUEL ANTONIO JOSE JUAN JOAN MARIA PAU MARC DAVID ALEJANDRO VICENTE FELIPE JAVIER RAMON IGNACIO PABLO FRANCISCO ENRIQUE ALBERTO EDUARD JOSEP JORDI JUNIOR JESUS ANDRES DANIEL FERNANDO RAFAEL PEDRO SANTIAGO LLUIS CARLES MIQUEL XAVIER'.split(' '));
const PART = new Set(['DE', 'DEL', 'LA', 'LAS', 'LOS', 'DA', 'DI', 'DOS', 'VAN', 'VON', 'EL', 'I', 'Y']);
const strip = toks => toks.filter(t => !PART.has(t));
// clave de piloto: nombre + primer apellido, sin acentos
function driverKey(name) {
  let n = norm(name);
  n = ALIAS[n] || n;
  const t = n.split(' ');
  if (t.length < 2) return n;
  let k = 2;
  if (t.length >= 3 && SECOND.has(t[1])) k = 3;
  while (k < t.length && PART.has(t[k - 1])) k++;
  return t.slice(0, k).join(' ');
}
// nombres genéricos de alquiler ("KART 12", "PILOTO 3") no identifican a nadie
function isGeneric(name) {
  return /^(KART|PILOT|PILOTO|DRIVER|EQUIPE|TEAM)\s*\d+$/i.test(String(name || '').trim()) || !String(name || '').trim();
}
function titleCase(s) {
  return String(s || '').toLowerCase().replace(/(^|[\s\-'])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
}
// ¿se diferencian en una sola letra (una de más, de menos, cambiada o dos cruzadas)?
function oneOff(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  let x = a.length - 1, y = b.length - 1; while (x >= i && y >= i && a[x] === b[y]) { x--; y--; }
  if (x - i <= 0 && y - i <= 0) return true;                                                   // cambiada, sobra o falta
  return a.length === b.length && x - i === 1 && y - i === 1 && a[i] === b[y] && a[x] === b[i];   // cruzadas
}
const letters = s => s.split('').sort().join('');
// nombres de pila habituales: para saber si «GARCIA RAUL» va al revés
const GIVEN = new Set(('AARON ADAM ADRIA ADRIAN AGUSTI AIMAR AITOR ALAN ALBA ALBERT ALBERTO ALEIX ALEJANDRO ALEX ALFONSO ALFRED ALICIA ALVARO AMADOR ANDREA ANDRES ANDREU ANGEL ANGELO ANNA ANTONI ANTONIO ARNAU ARON ARTUR AXEL BERNARDO BERNAT BIEL BLAI BORJA BRU BRUNO CARLES CARLOS CARLA CESAR CHRISTIAN CLAUDIA CRISTIAN CRISTINA CRISTOBAL DANI DANIEL DAVI DAVID DELFIN DENIS DENNIS DIDAC DIEGO EDGAR EDU EDUARD EDUARDO ELOI EMILIO ENRIC ENRICO ENRIQUE ERIC ERIK ESTEVE EVA EZEQUIEL FELIPE FELIX FERNANDO FERRAN FRAN FRANCESC FRANCISCO GABRIEL GAEL GERARD GERMAN GONZALO GORKA GUERAU GUILLEM GUILLERMO GUSTAVO HECTOR HUC HUGO IAN IGNACIO IGNASI IKER ILAN ILAI IMAD ISAAC ISMAEL IU IVAN IZAN JAIME JAN JAUME JAVI JAVIER JEREMY JESUS JOAN JOAQUIN JOEL JOHN JONATHAN JORDI JORGE JOSE JOSEP JUAN JUANPE JUDIT JULI JULIA JULIAN JULIO KEVIN KILIAN LAIA LAURA LEO LEONEL LLUC LLUIS LOLO LUCAS LUIS MAGI MANEL MANU MANUEL MARC MARCAL MARCEL MARCO MARCOS MARIA MARINA MARIO MARK MARTA MATEU MAX MAXI MIGUEL MIQUEL MIREIA NACHO NEIL NICO NICOLAS NIL NOA NOAH NOE NURIA OCTAVI ORGES ORIOL OSCAR OT PABLO PACO PAOLA PAU PAUL PAULA PEDRO PEP PERE PETER PLACIDO POL QUIM RAFA RAFAEL RAMON RAUL RICARD RICARDO ROBERT ROBERTO ROC ROGER RUBEN SALVADOR SAMUEL SANTI SANTIAGO SARA SEBAS SEBASTIAN SERGI SERGIO SILVIA SONIA TONI TXEMA UNAI VALERIO VICENTE VICTOR VICTORIA XAVI XAVIER YAEL YERAY').split(' '));
// apellidos corrientes: si los dos lo son, una letra de diferencia no es una errata (González y Gonzálvez)
const COMMON = new Set(('ALONSO ALVAREZ ARAGON BLANCO BOSCH CABALLERO CANO CASTILLO CASTRO COMAS CORTES CRUZ DELGADO DIAZ DIEZ DOMINGO DOMINGUEZ ESTEBAN ESTEVE FERNANDEZ FERRER FERRE FLORES FONT GALLEGO GALLEGOS GARCIA GARRIDO GIMENEZ GOMEZ GONZALEZ GONZALVEZ GUERRERO GUTIERREZ HERNANDEZ HERNANDO HERRERA HERRERO IBANEZ IBARRA IGLESIAS JIMENEZ LEON LOPEZ LORENTE LLORENTE LOZANO MARIN MARTI MARTIN MARTINEZ MARTINES MEDINA MENDEZ MENDOZA MOLINA MOLINER MONTERO MORALES MORAN MORENO MUNOZ NAVARRO NUNEZ ORTEGA ORTIZ PARRA PASCUAL PASTOR PENA PEREZ PEREIRA PERERA PRIETO PUIG RAMIREZ RAMOS RAMON REYES RIBAS RIVAS RIBERA RIVERA RODRIGUEZ ROCA ROMERO ROSELL ROSSELL RUBIO RUIZ RUEDA SALAS SALA SANCHEZ SANCHIS SANTANA SANTIAGO SANTOS SANZ SERRANO SERRANO SERRA SOLER SOLE SUAREZ TOMAS TORRES TORRE VALLS VARGAS VAZQUEZ VEGA VELASCO VIDAL VILA VILLA').split(' '));
// las dos formas de leer un nombre: «Jordi Castillo Esteban» y «Castillo Esteban Jordi»
function orders(t) {
  const out = [t], L = t[t.length - 1];
  if (GIVEN.has(L) && !(GIVEN.has(t[0]) && !SECOND.has(L) && t.length === 2)) {
    out.push([L].concat(t.slice(0, -1)));
    if (t.length >= 3 && SECOND.has(L) && GIVEN.has(t[t.length - 2])) out.push(t.slice(-2).concat(t.slice(0, -2)));
  }
  return out;
}
const starts = (s, l) => s.every((x, i) => l[i] === x);
// Cuánto se parecen dos nombres: 3 = los mismos, 2 = uno es el otro sin el segundo apellido, 1 = errata clara, 0 = otra persona
function sameName(A, B) {
  const a = strip(A), b = strip(B);
  if (a.length < 2 || b.length < 2) return 0;
  const sa = new Set(a), sb = new Set(b);
  if (a.length === b.length && a.every(t => sb.has(t)) && b.every(t => sa.has(t))) return 3;
  const [s, l] = a.length <= b.length ? [a, b] : [b, a], os = orders(s), ol = orders(l);
  // «Raúl García» no es «Raúl Asensio García»: tiene que llevar el PRIMER apellido
  if (s.length < l.length) for (const x of os) for (const y of ol) if (starts(x, y)) return 2;
  let best = 0;
  for (const x of os) for (const y of ol) {
    const bad = []; for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) bad.push(i);
    if (bad.length !== 1) continue;
    const i = bad[0], m = x[i], t = y[i];
    if (i > 0 && (m.length === 1 || t.length === 1)) { if (m[0] === t[0]) best = 1; continue; }        // «Ignat K»
    const near = oneOff(m, t) || (m.length >= 6 && m.length === t.length && letters(m) === letters(t));
    if (!near) continue;
    // en un apellido basta que coincida todo lo demás; en el nombre de pila hacen falta los dos apellidos iguales
    // y que no sean dos nombres de verdad (Sergi y Sergio, Eric y Erik son personas distintas)
    if (i === 0 ? x.length >= 3 && m.length >= 4 && !(GIVEN.has(m) && GIVEN.has(t)) : Math.min(m.length, t.length) >= 6 && !(COMMON.has(m) && COMMON.has(t))) best = 1;
  }
  return best;
}
// Busca a un piloto en una lista [{key, toks}]. Devuelve {key} o {ambiguous:true} o null.
// clash(key): true si no puede ser él (p. ej. ya ha corrido esa misma sesión con otro nombre)
function findPerson(name, idx, clash) {
  const toks = norm(name).split(' ').filter(Boolean); let best = 0, hits = [];
  for (const e of idx) {
    const v = sameName(toks, e.toks); if (!v || (clash && clash(e.key))) continue;
    if (v > best) { best = v; hits = [e]; } else if (v === best) hits.push(e);
  }
  const keys = [...new Set(hits.map(h => h.key))];
  return keys.length === 1 ? { key: keys[0], level: best } : keys.length ? { ambiguous: true, level: best } : null;
}
// Resolver de claves: reconoce "CASTILLO ESTEBAN, JORDI" o "Jordi Castillo" como el mismo piloto de la clasificación
function makeKeyResolver(ranking) {
  const idx = [];
  if (ranking) for (const p of ranking.data.pilots) for (const n of [p.piloto || p.key].concat(p.alias || [])) idx.push({ key: p.key, toks: norm(n).split(' ') });
  const cache = {};
  return function keyOf(name) {
    if (isGeneric(name)) return null;
    const n = norm(name); if (cache[n]) return cache[n];
    const f = findPerson(ALIAS[n] || n, idx);
    let k = f && f.key;
    // no está: su clave es la suya, sin pisar la de otro que se llame casi igual
    if (!k) { k = driverKey(n); if (ranking && ranking.byKey[k]) k = n; }
    cache[n] = k; return k;
  };
}
module.exports = { norm, driverKey, isGeneric, titleCase, makeKeyResolver, sameName, findPerson, oneOff };
