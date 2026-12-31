// Compresión de lo que se envía a cada jugador. Se hace aquí y no con la opción del propio
// WebSocket (permessage-deflate) porque el proxy de Render la descarta.
//
// Cada conexión tiene un único flujo comprimido: dos estados seguidos son casi iguales, así
// que cada uno cuesta poco más que sus diferencias. Los mensajes van separados por saltos de
// línea (JSON.stringify nunca los produce) y el cliente los recompone en game/net.ts.

const zlib = require("zlib");

function compressSocket(ws: any): void {
  const raw = ws.send.bind(ws);
  const z = zlib.createDeflateRaw({ level: 3, memLevel: 8, flush: zlib.constants.Z_SYNC_FLUSH });
  z.on("data", (chunk: any) => { if (ws.readyState === 1) raw(chunk, { binary: true }); });
  z.on("error", () => ws.terminate());
  ws.send = (text: string) => { if (!z.destroyed) z.write(text + "\n"); };
  ws.on("close", () => z.destroy());
}

module.exports = { compressSocket };
