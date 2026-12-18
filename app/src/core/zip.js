'use strict';
// Lector de .zip mínimo (sin librerías): lo justo para abrir el paquete de una actualización.
const zlib = require('zlib');

function u16(b, o) { return b.readUInt16LE(o); }
function u32(b, o) { return b.readUInt32LE(o); }

// Devuelve [{name, data}] con los ficheros del zip (sin carpetas)
function unzip(buf) {
  // fin del directorio central
  let eo = -1;
  for (let i = buf.length - 22; i >= 0 && i > buf.length - 66000; i--) if (u32(buf, i) === 0x06054b50) { eo = i; break; }
  if (eo < 0) throw new Error('zip ilegible');
  let n = u16(buf, eo + 10), off = u32(buf, eo + 16);
  // zip64
  if (n === 0xffff || off === 0xffffffff) {
    for (let i = eo - 20; i >= 0; i--) if (u32(buf, i) === 0x07064b50) { const z = Number(buf.readBigUInt64LE(i + 8)); n = Number(buf.readBigUInt64LE(z + 32)); off = Number(buf.readBigUInt64LE(z + 48)); break; }
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    if (u32(buf, off) !== 0x02014b50) throw new Error('zip corrupto');
    const method = u16(buf, off + 10), csize = u32(buf, off + 20), usize = u32(buf, off + 24);
    const nameLen = u16(buf, off + 28), extraLen = u16(buf, off + 30), cmtLen = u16(buf, off + 32);
    const lho = u32(buf, off + 42);
    const name = buf.slice(off + 46, off + 46 + nameLen).toString('utf8');
    off += 46 + nameLen + extraLen + cmtLen;
    if (name.endsWith('/')) continue;
    if (/(^|[\\/])\.\.([\\/]|$)/.test(name) || name.startsWith('/') || /^[a-zA-Z]:/.test(name)) throw new Error('nombre peligroso en el zip: ' + name);
    const lNameLen = u16(buf, lho + 26), lExtraLen = u16(buf, lho + 28);
    const start = lho + 30 + lNameLen + lExtraLen;
    const raw = buf.slice(start, start + (csize || usize));
    let data;
    if (method === 0) data = raw;
    else if (method === 8) data = zlib.inflateRawSync(raw);
    else throw new Error('compresión no soportada (' + method + ')');
    out.push({ name, data });
  }
  return out;
}
module.exports = { unzip };
