// Servidor HTTP del juego (sirve el build de dist/ en producción) y servidor
// WebSocket en el path /ws. El path es necesario para no chocar con el socket de
// HMR de Vite en desarrollo. Gestiona el ciclo de vida de cada conexión y delega
// los mensajes en handlers.handleMessage.

const WebSocket = require("ws");
const crypto    = require("crypto");
const http      = require("http");
const fs        = require("fs");
const path      = require("path");
const CFG       = require("../config");
const { WORLD_PRESETS } = require("../constants.ts");
const { clients } = require("../state.ts");
const { send, broadcastRoomList } = require("./broadcast.ts");
const { createPlayer } = require("../entities/player.ts");
const { removeFromRoom, roomList } = require("../rooms/rooms.ts");
const { handleMessage } = require("./handlers.ts");
const { handleConfigRequest, adminAuthorized } = require("../admin/adminServer.ts");
const { handleAuthRequest, accountOf, loginProviders } = require("../auth/routes.ts");
const { sameOrigin } = require("../auth/session.ts");
const accounts = require("../auth/accounts.ts");

// dist/ está dos niveles por encima de server/net/
const clientDir = path.join(__dirname, "../../dist");
const MIME_TYPES: Record<string, string> = {
  ".html":  "text/html; charset=utf-8",
  ".js":    "application/javascript; charset=utf-8",
  ".css":   "text/css; charset=utf-8",
  ".json":  "application/json; charset=utf-8",
  ".map":   "application/json; charset=utf-8",
  ".svg":   "image/svg+xml",
  ".png":   "image/png",
  ".ico":   "image/x-icon",
  ".woff2": "font/woff2",
};

function startGameServer(port: number): any {
  const gameHttpServer = http.createServer((req: any, res: any) => {
    // Panel admin servido desde el MISMO puerto (en Render solo se expone uno):
    // la API /config y el alias /admin → admin.html. La protección por ADMIN_ACCESS
    // (Basic Auth) la aplica el módulo admin; /admin.html también queda protegido.
    if (handleConfigRequest(req, res)) return;
    if (handleAuthRequest(req, res)) return;       // acceso con Discord y Google

    const rawPath  = req.url === "/" ? "/index.html" : req.url.split("?")[0];
    const reqPath  = rawPath === "/admin" ? "/admin.html" : rawPath;
    const safePath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, "");
    const fullPath = path.join(clientDir, safePath);

    if (!fullPath.startsWith(clientDir)) {
      res.writeHead(403); res.end(); return;
    }

    if (safePath === "/admin.html" && !adminAuthorized(req, res)) return;

    // Rutas de React Router (/solo, /lobby, /game…): no son ficheros, se sirve
    // index.html para que refrescar o reconectar no devuelva un 404.
    const filePath = path.extname(fullPath) ? fullPath : path.join(clientDir, "index.html");

    fs.readFile(filePath, (err: any, data: any) => {
      if (err) { res.writeHead(404); res.end("Not found"); return; }
      const mime = MIME_TYPES[path.extname(filePath)] || "application/octet-stream";
      res.writeHead(200, { "Content-Type": mime });
      res.end(data);
    });
  });

  // Compresión con memoria entre mensajes: dos estados seguidos son casi iguales, así que el
  // tráfico baja varias veces. El plan gratuito de Render solo incluye 5 GB al mes.
  const wss = new WebSocket.Server({
    server: gameHttpServer, path: "/ws",
    perMessageDeflate: {
      threshold: 200, concurrencyLimit: 4,
      zlibDeflateOptions: { level: 3, memLevel: 7 },
      serverMaxWindowBits: 14, clientNoContextTakeover: true,
    },
  });

  gameHttpServer.listen(port, () =>
    console.log(`Game:         http://localhost:${port}`)
  );

  wss.on("connection", (ws: any, req: any) => {
    const id     = crypto.randomUUID();
    const player = createPlayer(id);
    ws.player    = player;
    clients.set(id, ws);

    // La cookie de sesión solo vale si la conexión sale de nuestra propia página
    const account = sameOrigin(req) ? accountOf(req) : null;
    accounts.identify(player, account);
    send(ws, {
      type: "init", id, ships: CFG.SHIP_TYPES, worldPresets: WORLD_PRESETS,
      login: loginProviders(), account: accounts.hasAccount(player) ? account!.split(":")[0] : null,
    });
    send(ws, { type: "rooms", rooms: roomList() });

    ws.on("message", (raw: any) => {
      let msg;
      try { msg = JSON.parse(raw); } catch (e) { return; }
      handleMessage(ws, player, msg);
    });

    ws.on("close", () => {
      removeFromRoom(player);
      clients.delete(id);
      accounts.close(player);
      broadcastRoomList();
    });
  });

  return { gameHttpServer, wss };
}

module.exports = { startGameServer };
