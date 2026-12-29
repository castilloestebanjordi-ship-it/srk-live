#!/bin/bash
# Construye SRK Live para Windows (desde el Mac, sin wine) y deja SRK-Live-Windows.zip en ~/Downloads.
# Dentro del zip hay una carpeta con "SRK Live.exe": se descomprime y se ejecuta, no hace falta instalar nada.
set -e
cd "$(dirname "$0")"
V="$(cat app/VERSION)"
echo "SRK Live $V · Windows"

echo "· Pruebas…"
node tools/build-phone.mjs >/dev/null   # el motor del móvil, siempre al día
(cd app && node test/run.js >/dev/null) || { echo "Las pruebas fallan: no se construye nada."; exit 1; }

OUT="$PWD/dist/win"; rm -rf "$OUT"; mkdir -p "$OUT"
cd app
OUT="$OUT" V="$V" node -e "
const { packager } = require('@electron/packager');
const fs = require('fs'), path = require('path');
(async () => {
  const r = await packager({
    dir: __dirname, name: 'SRK Live', platform: 'win32', arch: 'x64', out: process.env.OUT,
    overwrite: true, asar: true, appVersion: process.env.V, buildVersion: process.env.V,
    ignore: [/^\/dist/, /^\/test/, /\.tmp\.js\$/, /^\/build\.js\$/, /^\/eb\.json\$/, /^\/CLAUDE\.md\$/, /^\/tools_ranking\.py\$/, /^\/node_modules\/(?!ws(\/|\$))/],
    prune: true,
  });
  const dir = r[0], exe = path.join(dir, 'SRK Live.exe');
  // icono y datos del .exe (resedit: no hace falta wine)
  const ResEdit = await import('resedit'); const PE = await import('pe-library');
  const RE = ResEdit.default || ResEdit, P = PE.default || PE;
  const exeObj = P.NtExecutable.from(fs.readFileSync(exe), { ignoreCert: true });
  const res = P.NtExecutableResource.from(exeObj);
  const icon = RE.Data.IconFile.from(fs.readFileSync(path.join(__dirname, 'assets', 'icon.ico')));
  RE.Resource.IconGroupEntry.replaceIconsForResource(res.entries, 1, 1033, icon.icons.map(i => i.data));
  const vi = RE.Resource.VersionInfo.fromEntries(res.entries)[0];
  if (vi) {
    vi.setStringValues({ lang: 1033, codepage: 1200 }, { ProductName: 'SRK Live', FileDescription: 'SRK Live · pit wall para karting', CompanyName: 'Soul Racing Kart', LegalCopyright: 'SRK Live · Soul Racing Kart · Jordi Castillo Esteban' });
    vi.setFileVersion(...process.env.V.split('.').map(Number).concat([0,0,0,0]).slice(0,4));
    vi.outputToResourceEntries(res.entries);
  }
  res.outputResource(exeObj);
  fs.writeFileSync(exe, Buffer.from(exeObj.generate()));
  console.log('   ' + dir);
})().catch(e => { console.error(e); process.exit(1); });
"
cd ..

DIR="$(ls -d "$OUT"/* | head -1)"
[ -d "$DIR" ] || { echo "No se construyó nada"; exit 1; }
mv "$DIR" "$OUT/SRK Live"; DIR="$OUT/SRK Live"
cp "Leeme-Windows.txt" "$DIR/Leeme.txt" 2>/dev/null || true
ZIP="$HOME/Downloads/SRK-Live-Windows.zip"; rm -f "$ZIP"
(cd "$OUT" && zip -qr "$ZIP" "SRK Live")
echo "· $ZIP"
echo "Listo."
