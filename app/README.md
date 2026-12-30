# SRK Live 2.0

Pit wall en directo para karting de alquiler. Lee el live timing de Apex Timing durante un evento y,
con cada vuelta, calcula dos cosas:

- **Qué karts van bien y cuáles no hoy** (aviones y potes), separando el kart del piloto que lo lleva.
- **Dónde vas a acabar tú**: posición esperada, rivales directos, Gold/Silver, puntos, y —con la carrera
  en marcha— a quién cazas y quién te caza, y en cuántas vueltas.

Funciona en **Mac** (Intel y Apple Silicon) y en **Windows**, y se actualiza sola desde GitHub.

## Novedades de la 2.0
- **Mac**: app universal con su menú, ventana que recuerda tamaño y sitio, icono propio y modo pantalla completa.
- **Actualizaciones automáticas firmadas, desde dos sitios**: la app es de dos personas y cada una publica
  desde su propio GitHub, con su propia clave (`app/update_sources.json`). La app mira los dos, se queda con
  la versión más nueva y comprueba la firma antes de usar nada. Instrucciones para dar de alta la segunda:
  [SEGUNDA-FUENTE.md](../SEGUNDA-FUENTE.md).
- **A quién cazas**: simulación vuelta a vuelta con "tapón" (en alquiler alcanzar no es adelantar), con las
  vueltas que faltan para alcanzar a cada rival o para que te alcancen.
- **Calibración del propio evento**: cuánto cuesta de verdad salir una posición más atrás en este circuito y
  cuánto ruido tiene una carrera, aprendido de las carreras del día (antes eran números fijos).
- **Dónde pierdes tiempo**: tus mejores parciales frente a los mejores de la sesión.
- **Consejo de karts**: cuáles pedir y cuáles evitar, con lo que se sabe hasta ese momento.
- **Avisos**: tu kart es un avión/pote, entras o sales del corte de Gold, te cazan, nueva mejor vuelta…
  (también como aviso del sistema).
- **También en el iPhone**: la misma app, con el mismo motor, en el bolsillo (`phone/` + `ios/`);
  se instala con `bash build-iphone.sh` y se explica en `Leeme-iPhone.txt`.
- **Tres idiomas**: castellano, català y **english** (todo: pantalla, avisos, nombres de sesión e informe).
  La primera vez coge el idioma del ordenador; se cambia en Ajustes ⚙.
- **Modo sol**: más contraste para ver la pantalla a pleno sol en el box.
- **Elegir piloto de la lista** del live timing en vez de escribir el nombre.
- **Informe del evento** en una página que se puede imprimir o mandar, además del CSV.
- Lectura de tiempos más tolerante (antes se perdían los tiempos con dos decimales), vueltas estropeadas por
  tráfico detectadas con los parciales, grabación más segura y una sola copia abierta a la vez.
- **65 pruebas automáticas** que se pasan antes de construir o publicar nada.

## Uso diario
1. Abre la app: se conecta sola al circuito elegido (⚙ Circuito para cambiarlo).
2. En ⚙ Evento pon tu nombre (o elígete de la lista) y, si los sabes, tus karts.
3. Mira la pantalla: izquierda los karts, centro tú, derecha la pista y las sesiones.
4. Al acabar no hay que hacer nada: cada sesión entra sola en la clasificación común (core/standings.js, core/cloud.js).

## Desarrollo
```bash
cd app && npm install        # una vez
npm start                    # abrir la app
npm run demo                 # demo de un Open Sprint completo (×40)
npm test                     # las 65 pruebas
```

Construir e instalar:
```bash
bash build-mac.sh            # ~/Applications/SRK Live.app + .zip y .dmg en ~/Downloads
bash build-windows.sh        # SRK-Live-Windows.zip en ~/Downloads (sin wine)
bash publish-update.sh "Qué hay nuevo"     # publica en GitHub; las copias instaladas se actualizan solas
FULL=1 bash publish-update.sh "…"          # además sube los instaladores
SRK_SOURCE=socio bash publish-update.sh "…"  # publica el otro dueño (ver SEGUNDA-FUENTE.md)
```

## Cómo está hecho
- `src/main.js` — arranque: elige si corre el código del programa o una actualización firmada.
- `src/boot.js` — proceso principal: ventanas, menú de Mac, avisos, actualizaciones.
- `src/core/apexClient.js` — conexión con Apex Timing: lee `javascript/config.js` y abre
  `wss://<host>:<puerto+3>/` (o `ws://<host>:<puerto+2>/`). El servidor manda los datos solo; no hay que pedir nada.
- `src/apexPreload.js` — plan B: abre la web oficial en una ventana oculta y copia sus mensajes.
- `src/core/apexParser.js` — protocolo `comando|tipo|valor`: `init`, `title1/2`, `light`, `grid` (la tabla en HTML),
  `rXcY` (celdas; cada `llp` es una vuelta terminada) y `rX|#|pos`.
- `src/core/parse.js` — lectura de tiempos, diferencias y karts (un solo sitio).
- `src/core/model.js` — ritmo(piloto, sesión) = pista + piloto + kart, por mínimos cuadrados con priors y
  pesos de Huber. Los karts **siempre** empiezan a 0 en cada evento. Media de las 3 mejores vueltas válidas;
  los parciales sirven para tirar las vueltas estropeadas por tráfico.
- `src/core/projection.js` — carrera vuelta a vuelta con tapón, y a quién cazas.
- `src/core/predictor.js` — simulación de entrenos y utilidades (ventana de 5 pilotos, probabilidades).
- `src/core/calibrate.js` — coste de parrilla y ruido de carrera aprendidos del evento.
- `src/core/event.js` — une todo: sesiones, tu próxima carrera, Gold/Silver, puntos, avisos, parciales.
- `src/core/formats.js` — reglas del Open Sprint Osona (lo único implementado).
- `src/core/ranking.js` — clasificación de ritmo de Cataluña (los eventos se enlazan por los pilotos comunes;
  lo reciente pesa más, con media vida de 3 meses).
- `src/core/updater.js` + `zip.js` — actualizaciones firmadas desde GitHub (dos fuentes, una por dueño).
- `update_sources.json` — de dónde se bajan las actualizaciones y con qué clave se comprueba cada una.
- `src/core/i18n.js` — los textos en castellano, català e english.
- `src/renderer/` — la pantalla.
- `data/ranking_base.json` — clasificación de partida (207 pilotos de 3 eventos).

## Dónde se guardan tus datos
- Mac: `~/Library/Application Support/SRK Live`
- Windows: `%APPDATA%\SRK Live`

`config.json` (circuitos, nombre, karts, idioma), `ranking.json` (clasificación actualizada),
`recordings/*.jsonl` (todo lo que llegó del live timing, se puede volver a ver en Demo) y
`updates/` (actualizaciones comprobadas).

## Lo que falta
- Probarlo en una sesión real de Osona de principio a fin. La conexión directa con
  `live-data.apex-timing.com` está comprobada; el parser, con datos reales de otros circuitos y con el simulador.
- Confirmar que Gold = mitad de arriba de cada grupo (sacado de la 4.ª prueba de 2026).
- Otros formatos (SKC, sprint convencional, resistencia) siguen como "(No disponible)": hacen falta sus
  reglas de verdad para que las predicciones sirvan de algo.
