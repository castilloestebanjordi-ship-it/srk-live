# SRK Live · cambios

## 2.4.0 — 30/12/2026
- Sprint o Resistencia se elige arriba, sin entrar en menús. Cada modo solo enseña sus formatos.
- La pantalla ya no se mueve: karts por número, avisos y paradas con sitio fijo, columnas de ancho fijo y sin
  animaciones. Los tiempos salen al momento; los cálculos se repintan cada 4 segundos.
- Clasificación automática: cada carrera sprint entra sola al terminar. Si varias personas graban la misma, cuenta
  una vez. Se han juntado los pilotos que salían repetidos por una errata.
- Temas: oscuro, azul noche, claro, papel y sol. También azul y naranja en vez de verde y rojo.
- El iPhone tiene lo mismo, y ahora enseña tu puesto y la clasificación entera.

## 2.3.0 — 29/12/2026
- Diseño nuevo en ordenador, iPhone y box: menos ruido, números grandes para lo que se decide en marcha.
- Resistencia: previsión de qué kart te tocaría según cuándo pares, dónde sales a pista, y rivales con ritmo y
  diferencia prevista al final.
- Box en el móvil: quien está en el box escanea un código y apunta las columnas desde su teléfono (misma wifi).
- Avisos con sonido en resistencia: ya puedes parar, te quedan 5 minutos, ya puedes salir, el rival entra…
- Pilotos: nivel sin contar el kart, regularidad y tiempo al volante. Ritmo objetivo por vuelta.
- Más reglamentos: columnas por turno, bombo único, sin repetir kart, varias ventanas de box cerrado. El
  reglamento se puede pegar (castellano, catalán, inglés o francés) y las carreras se guardan.
- El iPhone ya tiene el modo resistencia.
- Lectura de karts corregida con la Vendrell 4H real: si el live timing no da el nombre del piloto, el cambio de
  piloto ya no se le carga al kart. Marca muchos menos, pero con razón.
- Las paradas hechas durante un corte de conexión se recuperan; si el live timing se queda mudo, reconecta.
- Distancias calculadas con la hora de paso por meta: ya no saltan cuando la tabla deja la casilla vacía.

## 2.2.0 — 21/12/2026
- Lectura de karts nueva, calibrada con las 6 Open Sprint Osona 2026 reales: solo marca aviones/potes
  cuando está razonablemente segura (máx. 5 por lado); en las carreras reales acierta el lado el 89 %
  de las veces (antes 73 %, con hasta 9 por lado).
- Mojado aparte (detectado descontando a los pilotos) y karts que cambian a lo largo del evento
  («va a peor / va a mejor»). La clasificación de otros circuitos pesa menos.
- Posición esperada recalibrada con 19 carreras reales: en Osona adelantar cuesta, la parrilla pesa más.
- Resistencia: mismo criterio de aviones/potes; no cuenta entradas al box tras la bandera ni pasos de
  segundos por el pit lane.
- Móvil: todos los karts en Antes (también sin datos), carpeta visible en Archivos, mensajes más claros.

## 2.1.4 — 19/12/2026
- Pit equalizer: el gap del live timing va por grupos de vueltas (los segundos son con el primer doblado de
  su grupo, no con el líder). Antes podía poner delante a un equipo que iba detrás con las mismas paradas.
- Reloj de carrera y ventana de box cerrado con la hora de salida sacada de la cuenta atrás.

## 2.1.3 — 19/12/2026
- Resistencia: al empezar la carrera los stints y las paradas vuelven a cero (antes seguían desde la
  clasificación y podía salir un «PARA YA» falso).
- Una ficha por cada equipo tuyo, con piloto actual, cronómetro en box y aviso si vas justo de paradas.
- Pit equalizer como botón SÍ/NO para toda la tabla (todos o solo tuyos y rivales).
- Parada larga (cambio de sentido) y ventana de box cerrado en Evento; reloj de carrera.
- Gaps sin huecos cuando el live timing vacía la casilla; vueltas falsas del pit lane descartadas.

## 2.1.2 — 19/12/2026
- Resistencia: la tabla de la derecha cabe a lo ancho sin desplazarse (columnas estrechas, nombre con «…»,
  botones M / R / #).
- Resistencia: el tiempo de stint ya no sale disparado (29961771:00) cuando el live timing llega sin hora.

## 2.1.1 — 19/12/2026
- Resistencia: la columna de la derecha enseña siempre el live timing completo (también en entrenos), con
  lo que calcula la app en cada fila. Botones «Todos» / «Solo tuyos y rivales» para filtrar. El pit
  equalizer sigue saliendo solo con tus equipos y rivales.

## 2.1.0 — 19/12/2026
- Modo resistencia (formato «Resistencia por equipos»), en el ordenador (el móvil, más adelante):
  - Entrenos libres: mide cada kart por su número pintado.
  - Clasificación y carrera: stints por dorsal, paradas leídas del live timing (entrada/salida de box y
    contador de paradas) y piloto de cada vuelta.
  - Sigue qué kart físico lleva cada equipo y qué hay en cada hueco del box, con el sorteo de columna
    (sales con el primero de la columna que te toca y dejas el tuyo al final).
  - Pantalla: aviones/normales/potes en pista y en box, el box dibujado por columnas, tu stint con mínimo
    y máximo, semáforo de parar, equipos propios y rivales, y pit equalizer.
  - Columnas del box por letra (A, B, C…). El box se calcula con muchas versiones posibles a la vez que
    se puntúan con los tiempos de cada stint.
  - Botones Mío / Rival en la tabla de equipos. Pit equalizer en su propio recuadro, solo con tus
    equipos y rivales, y opcional.
  - Identificar a mano: número pintado del kart de un equipo y columna de su última parada.
  - Acierto del modelo: en cada parada apunta lo que esperaba que le tocara y lo compara con lo que rindió.
  - Exporta los stints y paradas en CSV.
- Ritmo: una vuelta absurda (p. ej. 4 s por un corte de cronometraje) ya no se toma como la mejor de la sesión.

## 2.0.6 — 19/12/2026
- Igual que la 2.0.5 (enlaces de Ariza). La 2.0.5 salió con las notas vacías y su update.json no era JSON
  válido, así que las apps no la podían ver. Arreglado: las notas se pasan sin riesgo y, antes de firmar,
  se comprueba que update.json se puede leer.

## 2.0.5 — 19/12/2026
- Circuitos con enlace de Apex Timing de la forma www.apex-timing.com/live-timing/<circuito>/index.html
  (por ejemplo Ariza): ahora se aceptan en el ordenador y en el móvil. El enlace se puede pegar tal cual
  lo copias del navegador, con index.html, ?… o #….

## 2.0.4 — 18/12/2026
- Clasificación de Cataluña: la oficial que llega con cada versión sustituye a la copia local en cuanto es más
  nueva. Antes, después de «Cerrar evento» el ordenador guardaba su propia copia y ya no recibía nunca la
  oficial, así que cada ordenador acababa con números distintos.
- iPhone: primera pestaña «Antes» (tu próximo kart, su puesto entre los karts del día y lo que le saca el mejor;
  debajo, aviones y potes) y pestaña «Carrera» (posición esperada, a quién cazas, parciales, Gold/Silver, puntos).
- iPhone: el evento del día se guarda en el teléfono y se recupera si iOS cierra la app.
- iPhone: se pueden añadir circuitos (cualquier live.apex-timing.com/…).
- iPhone: arreglado el texto con «<br><span…>» de la primera pantalla y un fallo que congelaba la pantalla en
  cuanto había 4 karts con datos.
- package-lock.json: deshecho el cambio de versión que se coló en tres librerías al subir de versión.

## 2.0.3 — 18/12/2026
- Los avisos de la sesión y el de nueva versión van en una franja de altura fija encima de los paneles:
  los tres paneles ya no cambian de tamaño cuando aparece o se cierra un aviso.

## 2.0.2 — 18/12/2026
- Aviones y potes: arriba, un resumen siempre a la vista con los números de los aviones (del más rápido al
  menos) y de los potes (del más lento al menos). Tus karts van marcados. Pulsando un número salta a su fila.
- Debajo, la lista completa de todos los karts con scroll libre (antes, con muchos karts, se cortaba la parte
  del medio y los potes quedaban fuera de la pantalla). La posición del scroll se mantiene mientras se actualiza.

## 2.0.1 — 18/12/2026
- Circuitos cuyo live timing no tiene columna de última vuelta (p. ej. raktrack): las vueltas ahora se leen
  del aviso de vuelta completada de Apex, así que llegan última vuelta, mejor vuelta, aviones/potes y
  posición esperada en directo. Antes solo se actualizaba el número de vueltas.
- Las columnas sin tipo se reconocen por su título («Best lap», «Mejor vuelta», «Millor»…).
- Donde sí hay columna de última vuelta (Osona, Vendrell…) todo sigue igual que en la 2.0.0.

## 2.0.0 — 17/12/2026
Primera versión para **Mac** además de Windows, y con actualizaciones automáticas.

**Mac**
- App universal (Intel y Apple Silicon) con menú propio, ⌘C/⌘V/⌘Q, pantalla completa (⌘⌃F), icono del casco
  y ventana que recuerda dónde y de qué tamaño estaba.
- Una sola copia abierta a la vez (dos copias grababan el mismo evento dos veces).
- La pantalla no se apaga mientras sigues un evento en directo.

**iPhone**
- SRK Live también en el iPhone: pestañas Tú / Directo / Karts / Ajustes, posición y kart en grande, el hueco
  con el de delante y el de atrás, a quién cazas y en cuántas vueltas, parciales, Gold/Silver y puntos.
- Es el **mismo motor** que el ordenador: `tools/build-phone.mjs` empaqueta `app/src/core` en `phone/core.js`,
  así que lo que se mejora en el cálculo lo tienen los dos a la vez (una prueba comprueba que no se separan).
- Marco nativo en Swift (`ios/`): pantalla siempre encendida, avisos del iPhone, vibración, y lectura de las
  páginas de Apex Timing desde el propio iPhone (el navegador no puede leer otra web).
- Se instala con `bash build-iphone.sh` (Apple ID gratis: 7 días, se renueva volviendo a ejecutarlo).

**Actualizaciones**
- La app mira si hay versión nueva en GitHub, comprueba la firma digital y el SHA-256 del paquete, y se
  actualiza con un clic. Lo que no esté firmado no se usa nunca.
- **Dos sitios de actualización, uno por dueño**: cada uno publica desde su propio GitHub y firma con su
  propia clave; la app mira los dos y coge la versión más nueva. En Ajustes se ve qué tiene cada fuente y
  quién ha publicado la actualización. Pasos para dar de alta la segunda: SEGUNDA-FUENTE.md.
- Aviso arriba cuando hay versión nueva; también en Ajustes ⚙ → Actualizaciones.

**Lo que calcula**
- Carrera simulada vuelta a vuelta con tapón: alcanzar a alguien no es adelantarlo (karting de alquiler).
- "A quién cazas": a quién alcanzas y quién te alcanza, y en cuántas vueltas.
- Coste real de la parrilla y ruido de carrera aprendidos de las carreras del propio evento.
- Las vueltas estropeadas por tráfico se detectan con los parciales y se tiran.
- "Dónde pierdes tiempo": tus mejores parciales frente a los mejores de la sesión.
- Consejo de karts: cuáles pedir y cuáles evitar.

**Pantalla**
- Avisos (tu kart es un avión/pote, corte de Gold, te cazan, nueva mejor vuelta), también del sistema.
- Castellano, català e english, hasta el último detalle (avisos, nombres de sesión, notas e informe).
  La primera vez se usa el idioma del ordenador.
- Modo sol, con más contraste para el box a pleno sol.
- Se escala bien en cualquier ventana o pantalla, no solo a 1920×1080.
- Elegirte de la lista del live timing en vez de escribir tu nombre.
- Informe del evento en HTML, además del CSV.

**Arreglos**
- Los tiempos con dos decimales (`1:02.45`) se perdían: ahora se leen todos los formatos del live timing.
- Las sesiones vacías de una reconexión ya no ensucian la lista.
- La grabación del evento ya no puede entremezclarse consigo misma.
- La clave del piloto se calcula igual en toda la app (antes podía no cuadrar al cerrar el evento).

**Por dentro**
- `src/main.js` arranca y elige entre el código del programa o una actualización firmada; `src/boot.js` es el
  proceso principal de verdad.
- 100 pruebas automáticas (`npm test`) que se pasan antes de construir o publicar, móvil incluido.
