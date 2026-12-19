#!/bin/bash
# Publica la versión que pone en app/VERSION en GitHub. Todas las copias instaladas (Mac y Windows)
# la ven y se actualizan solas: descargan el paquete, comprueban la firma y lo dejan listo.
#
#   bash publish-update.sh --setup           una sola vez: crea el proyecto de GitHub
#   bash publish-update.sh "Qué hay nuevo"   cada versión (sube antes el número de app/VERSION)
#
# Con FULL=1 delante también sube los instaladores de Mac y Windows (hace falta cuando cambia
# el arranque, las librerías o el propio Electron; para cambios normales de código no).
#
# SRK Live tiene DOS dueños y DOS sitios de actualización (app/update_sources.json). Cada uno publica
# desde el suyo y firma con su propia clave; la app mira los dos y coge la versión más nueva.
#   SRK_SOURCE=orges  bash publish-update.sh "…"    (por defecto)
#   SRK_SOURCE=socio  bash publish-update.sh "…"    el otro dueño; ver SEGUNDA-FUENTE.md
set -e
cd "$(dirname "$0")"
GH="$(command -v gh || ls -d "$HOME"/TenderRadar/tools/gh_*/bin/gh 2>/dev/null | head -1)"
[ -x "$GH" ] || { echo "Falta gh (GitHub CLI)."; exit 1; }
"$GH" auth status >/dev/null 2>&1 || { echo "Entra en GitHub primero:  gh auth login --web -h github.com -p https"; exit 1; }
SRC="${SRK_SOURCE:-orges}"
# Clave con la que se firma esta publicación (cada dueño tiene la suya)
if [ "$SRC" = "orges" ]; then KEY="${SRK_KEY:-$HOME/TenderRadar/update-signing/private.pem}"
else KEY="${SRK_KEY:-$HOME/.srk-live-signing/private.pem}"; fi
[ -f "$KEY" ] || { echo "Falta la clave de firma de «$SRC» ($KEY). Mira SEGUNDA-FUENTE.md"; exit 1; }

OWNER="$("$GH" api user --jq .login)"
REPO="${SRK_REPO:-$(node -e '
const fs = require("fs");
const j = JSON.parse(fs.readFileSync("app/update_sources.json", "utf8"));
const s = (j.sources || []).find(x => x.id === process.env.SRC);
process.stdout.write((s && s.repo) || "");
' SRC="$SRC")}"
[ -n "$REPO" ] || REPO="$OWNER/srk-live"
if ! "$GH" repo view "$REPO" >/dev/null 2>&1; then
  echo "Creando el proyecto $REPO…"
  "$GH" repo create "$REPO" --public --add-readme --description "SRK Live · pit wall en directo para karting de alquiler (Apex Timing)" >/dev/null
fi

# Deja la fuente apuntando a este proyecto (y la clave pública, si es la segunda)
node -e '
const fs = require("fs");
const f = "app/update_sources.json";
const j = JSON.parse(fs.readFileSync(f, "utf8"));
const id = process.env.SRC, repo = process.env.REPO;
let s = (j.sources || []).find(x => x.id === id);
if (!s) { s = { id, name: id, repo: "", publicKey: "", token: "", enabled: true }; j.sources.push(s); }
s.repo = repo; s.enabled = true;
if (!s.name) s.name = repo.split("/")[0];
if (!s.publicKey) {
  const { execSync } = require("child_process");
  s.publicKey = execSync("openssl rsa -in \"" + process.env.KEY + "\" -pubout 2>/dev/null").toString().trim();
}
fs.writeFileSync(f, JSON.stringify(j, null, 2) + "\n");
' SRC="$SRC" REPO="$REPO" KEY="$KEY"
[ "$SRC" = "orges" ] && echo "$REPO" > app/update_repo.txt

if [ "$1" = "--setup" ]; then
  echo "✓ Listo. La fuente «$SRC» publica en $REPO y firma con $KEY."
  echo "  Publica con:  SRK_SOURCE=$SRC bash publish-update.sh \"Qué hay nuevo\""
  exit 0
fi

V="$(cat app/VERSION)"; NOTES="${1:-SRK Live $V}"
grep -q "\"version\": \"$V\"" app/package.json || { echo "app/package.json y app/VERSION no dicen lo mismo."; exit 1; }
if "$GH" release view "v$V" --repo "$REPO" >/dev/null 2>&1; then
  echo "La versión $V ya está publicada. Sube el número en app/VERSION (y en package.json)."; exit 1
fi

echo "· Pruebas…"
node tools/build-phone.mjs >/dev/null
(cd app && node test/run.js) | tail -1

D="dist/v$V"; rm -rf "$D"; mkdir -p "$D"
echo "· Paquete de la app…"
(cd app && zip -qr -X "../$D/app-$V.zip" src assets data VERSION package.json update_repo.txt update_sources.json -x "*.DS_Store")
SHA="$(shasum -a 256 "$D/app-$V.zip" | cut -d' ' -f1)"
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
node -e '
const fs = require("fs"), crypto = require("crypto");
const d = fs.readFileSync(process.argv[1]);
fs.writeFileSync(process.argv[1] + ".sig", crypto.sign("sha256", d, fs.readFileSync(process.argv[2])));
' "$D/update.json" "$KEY"
echo "· Firmado."

FILES=("$D/update.json" "$D/update.json.sig" "$D/app-$V.zip")
if [ -n "$FULL" ]; then
  echo "· Instaladores (Mac y Windows)…"
  bash build-mac.sh >/dev/null
  bash build-windows.sh >/dev/null
  cp "$HOME/Downloads/SRK-Live-Mac.dmg" "$D/SRK-Live-$V-Mac.dmg"
  cp "$HOME/Downloads/SRK-Live-Windows.zip" "$D/SRK-Live-$V-Windows.zip"
  FILES+=("$D/SRK-Live-$V-Mac.dmg" "$D/SRK-Live-$V-Windows.zip")
fi

echo "· Publicando v$V en $REPO (fuente: $SRC)…"
"$GH" release create "v$V" "${FILES[@]}" --repo "$REPO" --title "SRK Live $V" --notes "$NOTES" >/dev/null
echo "✓ Publicada: https://github.com/$REPO/releases/tag/v$V"
echo "  Las copias instaladas se actualizarán solas (o en Ajustes ⚙ → Buscar ahora)."
