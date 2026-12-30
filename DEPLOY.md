# Ship Commander — Guía de despliegue

## Arquitectura

```
server/server.js   puerto 8080 — HTTP (sirve dist/) + WebSocket del juego (path /ws)
server/server.js   puerto 8081 — HTTP (panel admin → dist/admin.html + API /config)
```

El cliente se empaqueta con **Vite** (`npm run build` → `dist/`). En producción el propio `server.js` sirve `dist/` en el puerto 8080; no hace falta ningún servidor web separado. La URL del WebSocket en el cliente es dinámica (`location.host` + `/ws`), por lo que funciona en local, en producción y vía túnel sin cambiar ningún archivo.

El estado de las partidas vive en memoria y se pierde al reiniciar el proceso (comportamiento esperado). Lo único que se guarda es el progreso del modo Online de quien entra con cuenta (ver «Cuentas»).

---

## Build con Vite — el patrón híbrido

El cliente se empaqueta con **Vite 8** (bundler Rolldown), pero **solo como paso de build del frontend**: el servidor WebSocket con estado sigue siendo el mismo proceso Node de siempre. Es el patrón híbrido:

- **Desarrollo:** Vite dev server con HMR (`:5173`) + `node server/server.js` (`:8080`/`:8081`) en dos terminales. Vite hace de proxy de `/ws` → `:8080` y de `/config` → `:8081`, así que el cliente no cambia entre dev y prod.
- **Producción:** `npm run build` genera `dist/` (HTML + JS/CSS hasheados) y `server.js` lo sirve. **El deploy sigue siendo "arranca `server.js`"**, solo que precedido de un `npm run build`.

Por qué Vite no toca el servidor: las partidas viven en memoria y requieren un proceso Node de larga duración con conexiones WS persistentes → eso no es "estático puro" ni serverless, y una herramienta de frontend no lo empaqueta. Vite aporta al **cliente**: HMR, ES modules (`game.js` importa `i18n`/`particles`/`sounds`), minificado y tree-shaking.

> **El servidor es TypeScript pero NO se compila.** Sus módulos son `.ts` que **Node 24 ejecuta directamente** con *type stripping* nativo (borra los tipos en runtime). No hay paso de build para el server: el comando de arranque sigue siendo `node server/server.js` y el entry resuelve los `.ts` por sí solo. Por eso es imprescindible **Node ≥ 24.16**. El chequeo de tipos (`pnpm run typecheck` → `tsc -b`, cubre cliente y server) es opcional en CI; no genera artefactos (todos los proyectos usan `noEmit`).

> Para un contenedor reproducible: un **Dockerfile** que instale deps de raíz + `server/`, ejecute `npm run build` y arranque `node server/server.js` (copiando `dist/` + `server/`).

---

## Variables de entorno

| Variable | Default | Descripción |
|---|---|---|
| `PORT` | `8080` | Puerto del servidor de juego + cliente |
| `ADMIN_ACCESS` | — | Contraseña del panel admin. Imprescindible si el servidor es público |
| `SESSION_SECRET` | aleatorio en cada arranque | Clave con la que se firman las sesiones. Sin ella, cada reinicio cierra las sesiones |
| `DATABASE_URL` | — | Postgres donde se guarda el progreso. En local, sin ella, se guarda en `.data/` |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | — | Acceso con Discord. Sin ellas no se ofrece |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | — | Acceso con Google. Sin ellas no se ofrece |
| `PUBLIC_URL` | la de Render, o la de la petición | Dirección pública, solo si se usa un dominio propio |

El puerto del panel admin es siempre `PORT + 1` (o `8081` si `PORT` no está definido). Ajústalo en `server.js` si la plataforma no lo permite.

---

## Cuentas

El acceso es solo con Discord o Google. Se guardan el identificador que da el proveedor y la partida; ni correo, ni nombre, ni contraseña. Todo es opcional: sin configurar nada, se juega como invitado y el progreso se pierde al salir. Basta con configurar uno de los dos proveedores.

En las direcciones de retorno, `PROVEEDOR` es `discord` o `google`. Tienen que coincidir letra por letra:

```
https://ship-commander.onrender.com/auth/PROVEEDOR/callback
http://localhost:8080/auth/PROVEEDOR/callback     (pnpm start)
http://localhost:5173/auth/PROVEEDOR/callback     (desarrollo con Vite)
```

### 1. Base de datos (Neon)

1. Crear una cuenta en <https://neon.com> y un proyecto con el plan gratuito, en una región cercana a la del servicio de Render.
2. Pulsar **Connect** y copiar la cadena `postgresql://…`. Es `DATABASE_URL`. La tabla se crea sola.

### 2. Discord

1. En <https://discord.com/developers/applications>, **New Application**.
2. En **OAuth2**, añadir las tres direcciones de retorno en **Redirects** y guardar.
3. Copiar **Client ID** y **Client Secret** (con **Reset Secret**). El botón «Usar mi nombre de Discord» no necesita ninguna configuración más.

### 3. Google

1. En <https://console.cloud.google.com>, crear un proyecto y abrir **Google Auth Platform**. Rellenar el nombre de la aplicación y el correo de contacto, con público **Externo**.
2. En **Clientes**, crear uno de tipo **Aplicación web** y añadir las tres direcciones en **URIs de redireccionamiento autorizados**.
3. Copiar **ID de cliente** y **Secreto del cliente**.
4. En **Público**, pulsar **Publicar aplicación** para que pueda entrar cualquiera.

### 4. Render

En el servicio, **Environment**, añadir `DATABASE_URL`, `SESSION_SECRET` y las claves de cada proveedor. Al guardar, Render vuelve a desplegar. `SESSION_SECRET` es cualquier texto largo y aleatorio:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

En Render, sin `DATABASE_URL` no se ofrece el acceso, porque su disco se borra en cada despliegue.

Para probar en local, copiar `.env.example` como `.env` y rellenarlo. Las claves van solo en `.env` y en Render: nunca en el repositorio ni en un chat.

---

## Ejecutar en local

Requiere **Node 24.16+ (LTS)** y **pnpm** (un único `package.json` en la raíz cubre cliente y servidor).

```bash
pnpm install        # cliente (vite) + servidor (ws)
pnpm run build      # → dist/
pnpm start          # node server/server.js
# → Game:        http://localhost:8080
# → Panel admin: http://localhost:8081
```

Para desarrollo con HMR usa dos terminales (`pnpm run dev:server` + `pnpm run dev:client`, → `:5173`); ver `README.md`.

---

## Plataformas PaaS (opción más rápida)

### Railway · Render · Fly.io

Cualquiera de las tres detecta Node.js automáticamente. Ahora hay un paso de build (Vite empaqueta el cliente), así que el **root directory es la raíz del repo**, no `server/`:

1. Subir el repositorio a GitHub
2. Conectar el repositorio en la plataforma elegida
3. **Root directory:** raíz del repo
4. **Build command:** `pnpm install && pnpm run build` (instala deps y genera `dist/`)
5. **Start command:** `node server/server.js`
6. La plataforma asigna `PORT` automáticamente — el servidor ya lo lee con `process.env.PORT || 8080`

> Asegúrate de que la plataforma use Node **24.16+** (lo declara `engines` en `package.json`).

**Panel admin en producción:** se sirve también en el puerto del juego, en `/admin`, porque estas plataformas solo exponen uno. Define `ADMIN_ACCESS`: es la contraseña que se pide para entrar (el usuario puede ser cualquiera). **Sin ella, cualquiera puede cambiar la configuración del juego.**

---

## VPS (nginx + pm2)

### nginx

```nginx
# /etc/nginx/sites-available/shipcommander
server {
    listen 80;
    server_name tu-dominio.com;

    # Juego + cliente (HTTP y WebSocket en el mismo puerto)
    location / {
        proxy_pass         http://localhost:8080;
        proxy_http_version 1.1;
        proxy_set_header   Upgrade    $http_upgrade;
        proxy_set_header   Connection "upgrade";
        proxy_set_header   Host       $host;
        proxy_set_header   X-Real-IP  $remote_addr;
    }
}
```

Para TLS (necesario si quieres `wss://`): Certbot/Let's Encrypt.

```bash
certbot --nginx -d tu-dominio.com
```

### pm2

```bash
pnpm install && pnpm run build    # genera dist/ (en la raíz del repo)
pm2 start server/server.js --name shipcommander
pm2 save
pm2 startup   # para que arranque con el sistema
```

---

## Verificación post-despliegue

1. Abrir el dominio — debe aparecer el lobby de Ship Commander
2. Abrir una segunda pestaña con la misma URL — el jugador debe aparecer en la lista
3. Ambas pestañas pueden entrar en partida y verse mutuamente
4. La consola del navegador no debe mostrar errores de WebSocket

Si hay problemas de WS detrás de un proxy: asegurarse de que se pasan las cabeceras `Upgrade` y `Connection` (el bloque nginx de arriba ya lo hace).

---

## Notas

- **Acceso abierto.** Cualquiera con la URL puede jugar; la cuenta solo sirve para guardar el progreso del Online. Para acceso restringido, un proxy con basic auth es suficiente en esta fase.
- **Panel admin** (`/admin` y puerto `PORT + 1`): protégelo con `ADMIN_ACCESS` siempre que el servidor sea público.
- **Sin límite** de salas o jugadores más allá de la RAM disponible. Para grupos pequeños no es un problema.
- El estado de las salas se pierde al reiniciar el proceso. Es el comportamiento esperado.
