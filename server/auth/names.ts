// Nombre de Discord para usarlo de TAG: el general o el apodo en uno de los servidores.
// Es aparte del acceso porque necesita más permisos. La lista de servidores y el permiso
// viven en memoria unos minutos, hasta que se elige; no se guardan en ningún sitio.

const crypto = require("crypto");
const { PROVIDERS, DISCORD } = require("./providers.ts");
const { sign, verify, cookies, sameOrigin } = require("./session.ts");
const { cleanName } = require("../entities/player.ts");

const SCOPE = "identify guilds guilds.members.read";
const MINUTES = 10;

interface Pending { token: string; own: string; guilds: { id: string; name: string }[]; nicks: Map<string, string | null>; timer: any }
const pending = new Map<string, Pending>();

async function ask(url: string, token: string): Promise<any> {
  const r = await fetch(url, { headers: DISCORD.headers(token), signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`discord ${r.status}`);
  return r.json();
}

// Tras dar permiso: lee nombre y servidores. Devuelve el valor de la cookie `sc_names`.
async function openNames(token: string): Promise<string> {
  const [me, guilds] = await Promise.all([ask(DISCORD.user, token), ask(`${DISCORD.user}/guilds`, token)]);
  const key = crypto.randomBytes(24).toString("base64url");
  pending.set(key, {
    token, own: cleanName(me.global_name) || cleanName(me.username),
    guilds: guilds.map((g: any) => ({ id: String(g.id), name: String(g.name) })).sort((a: any, b: any) => a.name.localeCompare(b.name)),
    nicks: new Map(), timer: setTimeout(() => closeNames(key), MINUTES * 60000).unref(),
  });
  return sign({ k: key }, MINUTES * 60);
}

// Olvida la lista y retira el permiso en Discord.
function closeNames(key: string): void {
  const s = pending.get(key);
  if (!s) return;
  pending.delete(key);
  clearTimeout(s.timer);
  const p = PROVIDERS.discord;
  fetch(DISCORD.revoke, {
    method: "POST", body: new URLSearchParams({ token: s.token, client_id: p.clientId!, client_secret: p.clientSecret! }),
    signal: AbortSignal.timeout(10000),
  }).catch(() => { /* caduca solo */ });
}

// GET /auth/names → nombre general y servidores · GET /auth/names/<servidor> → apodo en él
// (null si no tiene uno que sirva de TAG) · POST /auth/names → terminar
async function handleNames(req: any, res: any, guild: string | undefined): Promise<void> {
  const reply = (code: number, data?: unknown) => {
    res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(data === undefined ? undefined : JSON.stringify(data));
  };
  const key = verify(cookies(req).sc_names)?.k, s = key && pending.get(key);
  if (req.method === "POST") {
    if (!sameOrigin(req)) return reply(403);
    if (s) closeNames(key);
    return reply(204);
  }
  if (req.method !== "GET" || !s) return reply(404);
  if (!guild) return reply(200, { own: s.own, guilds: s.guilds });
  if (!s.guilds.some((g: any) => g.id === guild)) return reply(404);
  try {
    if (!s.nicks.has(guild)) s.nicks.set(guild, cleanName((await ask(`${DISCORD.user}/guilds/${guild}/member`, s.token)).nick) || null);
    reply(200, { nick: s.nicks.get(guild) });
  } catch { reply(502); }
}

module.exports = { SCOPE, MINUTES, openNames, handleNames };
