#!/bin/bash
# Empaqueta y firma la versión de app/VERSION, igual que publish-update.sh pero sin publicar.
# Lo usa la publicación desde GitHub Actions (fuente «socio»): la clave llega en SRK_SIGNING_KEY.
#   KEYFILE=<pem> bash tools/package-update.sh "Qué hay nuevo"   → dist/v<version>/
set -e
cd "$(dirname "$0")/.."
[ -f "$KEYFILE" ] || { echo "Falta la clave (KEYFILE)."; exit 1; }
V="$(cat app/VERSION)"; NOTES="${1:-SRK Live $V}"
grep -q "\"version\": \"$V\"" app/package.json || { echo "app/package.json y app/VERSION no dicen lo mismo."; exit 1; }
node tools/build-phone.mjs >/dev/null
(cd app && node test/run.js) | tail -1
D="dist/v$V"; rm -rf "$D"; mkdir -p "$D"
(cd app && zip -qr -X "../$D/app-$V.zip" src assets data VERSION package.json update_repo.txt update_sources.json -x "*.DS_Store")
SHA="$(sha256sum "$D/app-$V.zip" | cut -d' ' -f1)"
SIZE="$(wc -c < "$D/app-$V.zip" | tr -d ' ')"
cat > "$D/update.json" <<JSON
{
  "version": "$V",
  "bootApi": 2,
  "notes": $(NOTES="$NOTES" node -e 'process.stdout.write(JSON.stringify(process.env.NOTES || ""))'),
  "date": "$(date +%Y-%m-%d)",
  "app": { "name": "app-$V.zip", "sha256": "$SHA", "size": $SIZE }
}
JSON
node -e 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"))' "$D/update.json" || { echo "update.json no es JSON válido: no se firma."; exit 1; }
node -e '
const fs = require("fs"), crypto = require("crypto");
const d = fs.readFileSync(process.argv[1]);
fs.writeFileSync(process.argv[1] + ".sig", crypto.sign("sha256", d, fs.readFileSync(process.argv[2])));
' "$D/update.json" "$KEYFILE"
echo "dist=$D"
