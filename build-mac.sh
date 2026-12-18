#!/bin/bash
# Construye "SRK Live.app" para Mac (Intel y Apple Silicon en el mismo programa),
# la deja en ~/Applications y empaqueta un .zip y un .dmg en ~/Downloads.
set -e
cd "$(dirname "$0")"
V="$(cat app/VERSION)"
echo "SRK Live $V · Mac"

echo "· Pruebas…"
node tools/build-phone.mjs >/dev/null   # el motor del móvil, siempre al día
(cd app && node test/run.js >/dev/null) || { echo "Las pruebas fallan: no se construye nada."; exit 1; }

[ -f app/assets/AppIcon.icns ] || bash tools/make-icns.sh
OUT="$PWD/dist/mac"; rm -rf "$OUT"; mkdir -p "$OUT"
ARCH="${SRK_ARCH:-universal}"

echo "· Empaquetando (${ARCH})…"
cd app
A="$ARCH" OUT="$OUT" V="$V" node -e "
const { packager } = require('@electron/packager');
packager({
  dir: __dirname, name: 'SRK Live', platform: 'darwin', arch: process.env.A, out: process.env.OUT,
  overwrite: true, asar: true, appVersion: process.env.V, buildVersion: process.env.V,
  appBundleId: 'com.soulracingkart.srklive',
  appCategoryType: 'public.app-category.sports',
  icon: 'assets/AppIcon.icns',
  ignore: [/^\/dist/, /^\/test/, /^\/build\.js\$/, /^\/eb\.json\$/, /^\/CLAUDE\.md\$/, /^\/tools_ranking\.py\$/, /^\/node_modules\/(?!ws(\/|\$))/],
  osxSign: false, prune: true,
}).then(r => { console.log('   ' + r[0]); }).catch(e => { console.error(e); process.exit(1); });
"
cd ..

APP="$(ls -d "$OUT"/*/*.app | head -1)"
[ -d "$APP" ] || { echo "No se construyó la app"; exit 1; }
# el icono del casco (electron-packager no siempre lo pone)
cp app/assets/AppIcon.icns "$APP/Contents/Resources/AppIcon.icns"
plutil -replace CFBundleIconFile -string AppIcon "$APP/Contents/Info.plist"
plutil -replace NSHumanReadableCopyright -string "SRK Live · Soul Racing Kart · Jordi Castillo Esteban" "$APP/Contents/Info.plist"
rm -f "$APP/Contents/Resources/electron.icns"
codesign --force --deep -s - "$APP" >/dev/null 2>&1 || true

DEST="$HOME/Applications/SRK Live.app"
mkdir -p "$HOME/Applications"; rm -rf "$DEST"; cp -R "$APP" "$DEST"; touch "$DEST"
echo "· Instalada en $DEST"

ZIP="$HOME/Downloads/SRK-Live-Mac.zip"; rm -f "$ZIP"
TMP="$(mktemp -d)"; cp -R "$APP" "$TMP/"; cp "Leeme-Mac.txt" "$TMP/Leeme.txt" 2>/dev/null || true
(cd "$TMP" && ditto -c -k --sequesterRsrc . "$ZIP"); rm -rf "$TMP"
echo "· $ZIP"

DMG="$HOME/Downloads/SRK-Live-Mac.dmg"; rm -f "$DMG"
TMPD="$(mktemp -d)/SRK Live"; mkdir -p "$TMPD"
cp -R "$APP" "$TMPD/"; ln -s /Applications "$TMPD/Applications"
cp "Leeme-Mac.txt" "$TMPD/Leeme.txt" 2>/dev/null || true
hdiutil create -quiet -volname "SRK Live" -srcfolder "$TMPD" -ov -format UDZO "$DMG"
rm -rf "$(dirname "$TMPD")"
echo "· $DMG"
echo "Listo."
