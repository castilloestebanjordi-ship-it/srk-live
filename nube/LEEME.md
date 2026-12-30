# La clasificación en la nube

Cada app manda las sesiones sprint terminadas a una base de datos y se baja las de los demás. La base de datos solo
guarda; la clasificación la calcula cada dispositivo (`app/src/core/standings.js`), y a todos les sale la misma.

## Encenderla (una vez, unos 5 minutos)
1. En <https://console.firebase.google.com>, con la cuenta de Google del dueño: **Crear un proyecto** (sin Analytics).
2. **Realtime Database → Crear base de datos**, ubicación **Bélgica (europe-west1)**, en modo bloqueado.
3. Pestaña **Reglas**: pegar `nube/reglas.json` y **Publicar**.
4. Copiar la dirección (`https://…europe-west1.firebasedatabase.app`) y comprobarla:
   `node tools/probar-nube.mjs https://….firebasedatabase.app/v1`
5. Ponerla en `app/data/cloud.json`: `{ "url": "https://….firebasedatabase.app/v1" }`, pasar
   `node tools/build-phone.mjs`, subir el número de versión y publicar.

El plan gratuito (Spark) sobra: una sesión ocupa menos de 1 KB y cada app solo se baja lo nuevo.

## Quitar una carrera para todos
En la base de datos, bajo `v1/x`, añadir una clave con el identificador de la sesión (el de `v1/s`) y valor `true`.
Desaparece de todas las apps en cuanto se actualizan. Nadie puede hacerlo desde la app: solo el dueño del proyecto.

## Qué permite
Cualquiera puede leer y añadir; nadie puede cambiar ni borrar lo que ya está. Lo que llega se comprueba en cada app
antes de contarlo: formato, tiempos posibles, 3 pilotos conocidos y un orden que no contradiga lo que ya se sabe.
