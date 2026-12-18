# La segunda fuente de actualizaciones

SRK Live es de dos personas. Para que **cada una pueda publicar actualizaciones desde su propio GitHub**,
la app mira **dos** sitios (`app/update_sources.json`), cada uno con su propia clave de firma:

| id | dueño | proyecto de GitHub | clave privada (en su ordenador) |
|----|-------|--------------------|---------------------------------|
| `orges` | Orges Cara | `org-car/srk-live` | `~/TenderRadar/update-signing/private.pem` |
| `socio` | *(el otro dueño: pendiente)* | *(pendiente)* | `~/.srk-live-signing/private.pem` |

La app se queda siempre con la **versión más nueva** de las dos, y solo si la firma de esa fuente es válida.
Una fuente vacía o apagada se ignora. Nadie puede publicar en nombre del otro: cada firma se comprueba
contra la clave pública de su fuente.

---

## Para el Claude del segundo dueño — pasos exactos

Todo esto se hace **en el ordenador del segundo dueño**, una sola vez. Al final, esa persona podrá publicar
actualizaciones que llegarán a todas las copias instaladas (las suyas y las del otro dueño).

### 1. Crear su clave de firma (solo suya, no se comparte)
```bash
mkdir -p ~/.srk-live-signing && chmod 700 ~/.srk-live-signing
openssl genrsa -out ~/.srk-live-signing/private.pem 3072
chmod 600 ~/.srk-live-signing/private.pem
openssl rsa -in ~/.srk-live-signing/private.pem -pubout -out ~/.srk-live-signing/public.pem
```
La clave **privada** no sale nunca de ese ordenador y no se sube a GitHub. La **pública** sí: va dentro de la app.

### 2. Entrar en GitHub con su cuenta
```bash
gh auth login --web -h github.com -p https
```

### 3. Crear su proyecto y dejarlo escrito en la app
```bash
cd ~/SRKLive
SRK_SOURCE=socio bash publish-update.sh --setup
```
Esto crea el proyecto `<su-usuario>/srk-live` (público) y rellena solo, en `app/update_sources.json`,
la fuente `socio`: su `repo`, su `publicKey` (la pública del paso 1) y `enabled: true`.
Conviene poner a mano el `name` (lo que verá la gente en Ajustes, por ejemplo `"name": "Jordi Castillo"`).

### 4. Si prefiere que su proyecto sea PRIVADO (hace falta un token de lectura)
Un proyecto público no necesita nada más. Si lo quiere privado:
1. `gh repo edit <su-usuario>/srk-live --visibility private --accept-visibility-change-consequences`
2. Crear un token de solo lectura: https://github.com/settings/personal-access-tokens/new
   - Nombre: `SRK Live updates` · Caducidad: la más larga que ofrezca (apuntar la fecha)
   - Repository access: **Only select repositories** → `<su-usuario>/srk-live`
   - Permissions → Repository permissions → **Contents: Read-only** (nada más)
3. Pegar el token en `app/update_sources.json`, en la fuente `socio`, campo `"token"`.
   Ese token va dentro de la app instalada: por eso tiene que ser **solo de lectura y solo de ese proyecto**.
4. Antes de que caduque: hacer uno nuevo, cambiarlo en el fichero y publicar una versión, para que las
   copias instaladas reciban el token nuevo a tiempo. **Nunca** regenerar el viejo: eso corta las
   actualizaciones de golpe.

### 5. Publicar una versión
```bash
cd ~/SRKLive
# subir el número en app/VERSION y en app/package.json (los dos tienen que decir lo mismo)
SRK_SOURCE=socio bash publish-update.sh "Qué hay nuevo en esta versión"
# la primera vez, o cuando cambien Electron/las librerías/src/main.js:
SRK_SOURCE=socio FULL=1 bash publish-update.sh "…"
```
`publish-update.sh` pasa las 65 pruebas antes de publicar nada; si alguna falla, no publica.

### 6. Comprobar que funciona
En la app: **Ajustes ⚙ → Actualizaciones → Buscar ahora**. Debajo salen las dos fuentes con la versión
que tiene cada una, y la actualización dice quién la ha publicado.

---

## Cosas que conviene saber

- **Las dos fuentes publican la misma app.** Si los dos tocan el código, hay que pasarse los cambios
  (lo más fácil: el mismo repositorio de código, y que cada uno publique su release). Si cada uno publica
  una versión distinta con el mismo número, la gente se queda con la primera que vea: **que no se repitan
  números de versión**. Lo práctico es acordar quién sube el número.
- Una actualización trae solo el código (`src`, `assets`, `data`): las librerías y Electron son los del
  programa instalado. Si una versión necesita una librería nueva o cambia `src/main.js`, hay que publicar
  también los instaladores (`FULL=1`) y la gente los instala a mano una vez.
- `bootApi` en `update.json` dice qué arranque necesita la actualización. Si se cambia la forma en que
  `src/main.js` llama a `src/boot.js`, hay que subir `BOOT_API` en `src/core/updater.js` y publicar
  instaladores nuevos: las copias viejas verán "necesita el instalador nuevo" en vez de romperse.
- La clave privada de cada dueño es lo único que da derecho a publicar. Si se pierde: se crea otra,
  se cambia la pública en `update_sources.json` y se publica desde la otra fuente (por eso hay dos).
