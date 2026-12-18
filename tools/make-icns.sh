#!/bin/bash
# Hace el icono de Mac (AppIcon.icns) a partir de assets/icon.png (el casco de Jordi).
set -e
cd "$(dirname "$0")/.."
SRC="app/assets/icon.png"
OUT="app/assets/AppIcon.icns"
TMP="$(mktemp -d)/AppIcon.iconset"
mkdir -p "$TMP"
for s in 16 32 64 128 256 512; do
  sips -z $s $s "$SRC" --out "$TMP/icon_${s}x${s}.png" >/dev/null
  d=$((s*2))
  sips -z $d $d "$SRC" --out "$TMP/icon_${s}x${s}@2x.png" >/dev/null
done
mv "$TMP/icon_512x512@2x.png" "$TMP/icon_1024x1024.png" 2>/dev/null || true
iconutil -c icns "$TMP" -o "$OUT"
rm -rf "$(dirname "$TMP")"
echo "Icono: $OUT"
