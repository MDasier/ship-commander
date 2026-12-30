// Punto de entrada del servidor (composition root). Arranca los dos servidores
// HTTP (juego en PORT, panel admin en PORT+1) y el game loop a 60 fps. Toda la
// lógica vive en los módulos de net/ rooms/ sim/ entities/ ai/ admin/.
//
// Servidor autoritativo: toda la física, colisiones, cooldowns, puntuación y
// condición de victoria viven aquí (no en el cliente). El cliente solo envía
// inputs, interpola el estado recibido y dibuja.

// Variables de entorno desde .env, si existe (en Render se ponen en su panel)
try { process.loadEnvFile(require("path").join(__dirname, "../.env")); } catch { /* sin .env */ }

const { startAdminServer } = require("./admin/adminServer.ts");
const { startGameServer }  = require("./net/wsServer.ts");
const { startLoop }        = require("./sim/loop.ts");
const { startSaving }      = require("./auth/accounts.ts");

const PORT       = parseInt(process.env.PORT) || 8080;
const ADMIN_PORT = PORT + 1;

startAdminServer(ADMIN_PORT);
startGameServer(PORT);
startLoop();
startSaving();
