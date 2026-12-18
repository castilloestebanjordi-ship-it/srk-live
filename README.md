# SRK Live

Pit wall en directo para karting de alquiler (Apex Timing). Mac y Windows.

- La app está en [`app/`](app) — ahí está el [README técnico](app/README.md).
- Qué ha cambiado: [CHANGELOG.md](CHANGELOG.md).

```bash
cd app && npm install
npm test                      # 100 pruebas (motor, pantalla y móvil)
npm run demo                  # un Open Sprint entero simulado

bash ../build-mac.sh          # ~/Applications/SRK Live.app + zip y dmg
bash ../build-windows.sh      # SRK-Live-Windows.zip
bash ../publish-update.sh "Qué hay nuevo"
```

### iPhone

    bash build-iphone.sh          # construye e instala SRK Live en el iPhone conectado

Las pantallas del móvil están en `phone/` y usan el mismo motor que el ordenador (`tools/build-phone.mjs`
empaqueta `app/src/core` en `phone/core.js`); el marco de iOS está en `ios/` (Swift + WKWebView).
Pasos y requisitos: [Leeme-iPhone.txt](Leeme-iPhone.txt).

La app se actualiza sola desde **dos** sitios de GitHub, uno por dueño: ver [SEGUNDA-FUENTE.md](SEGUNDA-FUENTE.md)
para dar de alta el segundo.

Idiomas: castellano, català, english.

SRK Live es de Jordi Castillo Esteban (Soul Racing Kart). Versión 2.0 (Mac, actualizaciones y
predicción en carrera) hecha con Claude Code.
