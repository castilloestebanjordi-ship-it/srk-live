#!/bin/bash
# Construye SRK Live para iPhone y lo instala en tu iPhone.
#
# Con un Apple ID gratis la app vale 7 días: vuelve a ejecutar esto (el iPhone en el mismo wifi) para renovarla.
# Hace falta: Xcode (App Store), tu Apple ID en Xcode > Ajustes > Cuentas, y el iPhone conectado una vez por cable
# con el Modo de desarrollador puesto (iPhone: Ajustes > Privacidad y seguridad > Modo de desarrollador).
set -e
cd "$(dirname "$0")"
echo "Pruebas…"
node app/test/run.js | tail -1
node tools/build-phone.mjs
cd ios
SUPPORT="$HOME/Library/Application Support/SRK Live"
LOG="$SUPPORT/ios-install.log"
mkdir -p "$SUPPORT"
exec > >(tee "$LOG") 2>&1

[ -d /Applications/Xcode.app ] || { echo "FALTA_XCODE: instala Xcode desde la App Store."; exit 2; }
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer

# Tu equipo de desarrollo (gratis), sacado de las cuentas de Xcode o de tu certificado
TEAM="${TR_TEAM:-}"
if [ -z "$TEAM" ]; then
  TEAM="$(defaults export com.apple.dt.Xcode - 2>/dev/null | python3 -c '
import plistlib, sys, re
try:
    d = plistlib.loads(sys.stdin.buffer.read())
except Exception:
    sys.exit()
found = []
def walk(x):
    if isinstance(x, dict):
        for k, v in x.items():
            if k.lower() in ("teamid", "teamidentifier") and isinstance(v, str) and re.fullmatch(r"[A-Z0-9]{10}", v):
                found.append(v)
            walk(v)
    elif isinstance(x, list):
        for v in x:
            walk(v)
walk(d)
print(found[0] if found else "")' || true)"
fi
if [ -z "$TEAM" ]; then  # elegido en Xcode: proyecto > SRK Live > Signing & Capabilities > Team
  TEAM="$(grep -o 'DEVELOPMENT_TEAM = [A-Z0-9]\{10\}' SRKLive.xcodeproj/project.pbxproj | head -1 | grep -o '[A-Z0-9]\{10\}$' || true)"
fi
if [ -z "$TEAM" ]; then
  TEAM="$(security find-certificate -a -c "Apple Development" -p 2>/dev/null | openssl x509 -noout -subject 2>/dev/null \
          | grep -o 'OU *= *[A-Z0-9]\{10\}' | head -1 | grep -o '[A-Z0-9]\{10\}$' || true)"
fi
[ -n "$TEAM" ] || { echo "FALTA_CUENTA: abre Xcode > Ajustes > Cuentas > + > Apple ID, entra con tu Apple ID y vuelve a ejecutar esto."; exit 3; }
BUNDLE="al.oc.srklive.$(echo "$TEAM" | tr 'A-Z' 'a-z')"
echo "Equipo $TEAM, identificador $BUNDLE"

# el iPhone (por cable, o en el mismo wifi después de la primera vez por cable)
xcrun devicectl list devices --json-output /tmp/srk-devices.json >/dev/null 2>&1 || true
DEVICE="$(python3 - <<'PY'
import json
try:
    d = json.load(open("/tmp/srk-devices.json"))
except Exception:
    print(""); raise SystemExit
best = ""
for dev in d.get("result", {}).get("devices", []):
    hw = dev.get("hardwareProperties", {})
    cp = dev.get("connectionProperties", {})
    if hw.get("platform") != "iOS" or cp.get("pairingState") != "paired":
        continue
    if cp.get("tunnelState") in ("connected", "disconnected") or cp.get("transportType"):
        best = dev.get("identifier", "")
        if cp.get("tunnelState") == "connected":
            break
print(best)
PY
)"
[ -n "$DEVICE" ] || { echo "FALTA_IPHONE: conecta el iPhone por cable (desbloquéalo y toca Confiar) y vuelve a ejecutar esto."; exit 4; }

echo "Construyendo…"
UDID="$(python3 -c "
import json
d = json.load(open('/tmp/srk-devices.json'))
print(next((x['hardwareProperties'].get('udid', '') for x in d['result']['devices'] if x.get('identifier') == '$DEVICE'), ''))")"
# construir para este iPhone lo da de alta en el equipo gratuito, para que Apple emita el perfil de firma
xcodebuild -project SRKLive.xcodeproj -scheme SRKLive -configuration Release -destination "id=$UDID" \
  -allowProvisioningUpdates -allowProvisioningDeviceRegistration DEVELOPMENT_TEAM="$TEAM" \
  PRODUCT_BUNDLE_IDENTIFIER="$BUNDLE" CODE_SIGN_STYLE=Automatic MARKETING_VERSION="$(cat ../app/VERSION)" SYMROOT="$PWD/build" build | grep -E "error|warning: .*deprecated|BUILD (SUCCEEDED|FAILED)|Signing" || true
APP="$PWD/build/Release-iphoneos/SRKLive.app"
[ -d "$APP" ] || { echo "NO_SE_PUDO_CONSTRUIR: mira $LOG"; exit 5; }

echo "Instalando en el iPhone…"
xcrun devicectl device install app --device "$DEVICE" "$APP"
xcrun devicectl device process launch --device "$DEVICE" "$BUNDLE" >/dev/null 2>&1 || true
python3 -c "import json,datetime; json.dump({'at': datetime.datetime.now().isoformat(timespec='minutes'), 'bundle': '$BUNDLE'}, open('$SUPPORT/ios_installed.json','w'))"
echo "INSTALADA: SRK Live ya está en tu iPhone. La primera vez: iPhone > Ajustes > General > VPN y gestión de dispositivos > tu Apple ID > Confiar."
