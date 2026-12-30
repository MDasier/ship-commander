// Progreso guardado de cada cuenta. Lo único que se almacena es el identificador que da
// Discord o Google y el perfil de juego. Con DATABASE_URL va a Postgres; en local, a
// ficheros en .data/.
//
// Mientras alguien juega, manda la copia en memoria: se guarda cada poco si ha cambiado,
// al desconectar y al apagar el servidor. Las operaciones de una misma cuenta van en cola
// para que una lectura nunca adelante a la escritura anterior.

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { clients } = require("../state.ts") as { clients: Map<string, any> };

interface Backend {
  load(id: string): Promise<any>;
  save(id: string, json: string): Promise<void>;
  remove(id: string): Promise<void>;
}

const SAVE_EVERY_MS = 20000;

// ── Almacenes ────────────────────────────────────────────────

function sqlBackend(query: (sql: string, args?: unknown[]) => Promise<any>): Backend {
  let ready: Promise<any> | null = null;
  const run = async (sql: string, args: unknown[]) => {
    ready ??= query("CREATE TABLE IF NOT EXISTS accounts (id text PRIMARY KEY, profile jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())");
    try { await ready; } catch (e) { ready = null; throw e; }
    return query(sql, args);
  };
  return {
    async load(id) { return (await run("SELECT profile FROM accounts WHERE id = $1", [id])).rows[0]?.profile ?? null; },
    async save(id, json) { await run("INSERT INTO accounts (id, profile) VALUES ($1, $2::jsonb) ON CONFLICT (id) DO UPDATE SET profile = EXCLUDED.profile, updated_at = now()", [id, json]); },
    async remove(id) { await run("DELETE FROM accounts WHERE id = $1", [id]); },
  };
}

function postgres(url: string): Backend {
  const { Pool } = require("pg");
  const pool = new Pool({ connectionString: url, max: 3, connectionTimeoutMillis: 10000, idleTimeoutMillis: 30000 });
  pool.on("error", (e: any) => console.warn(`Base de datos: ${e.message}`));   // una conexión inactiva que se corta no tumba el servidor
  return sqlBackend((sql, args) => pool.query(sql, args));
}

function files(dir: string): Backend {
  const file = (id: string) => path.join(dir, crypto.createHash("sha256").update(id).digest("hex") + ".json");
  return {
    async load(id) { try { return JSON.parse(await fs.promises.readFile(file(id), "utf8")); } catch (e: any) { if (e.code === "ENOENT") return null; throw e; } },
    async save(id, json) {
      await fs.promises.mkdir(dir, { recursive: true });
      await fs.promises.writeFile(file(id) + ".tmp", json);
      await fs.promises.rename(file(id) + ".tmp", file(id));
    },
    async remove(id) { await fs.promises.rm(file(id), { force: true }); },
  };
}

// En Render el disco se borra en cada despliegue: sin base de datos no se ofrecen cuentas.
let backend: Backend | null = process.env.DATABASE_URL
  ? postgres(process.env.DATABASE_URL)
  : process.env.RENDER ? null : files(path.join(__dirname, "../../.data/accounts"));

const available = (): boolean => !!backend;

// ── Sesiones de juego ────────────────────────────────────────

// La cuenta NO se guarda en el objeto Player: en las partidas ese objeto se difunde entero
// a toda la sala.
const accountByPlayer = new Map<string, string>();            // id de jugador → cuenta
const live = new Map<string, { player: Player; saved: string }>();
const stash = new Map<string, string>();                       // guardados que fallaron, pendientes de repetir
const queues = new Map<string, Promise<unknown>>();

function queue<T>(id: string, job: () => Promise<T>): Promise<T> {
  const next = (queues.get(id) ?? Promise.resolve()).then(job, job);
  const tail = next.catch(() => {}).finally(() => { if (queues.get(id) === tail) queues.delete(id); });
  queues.set(id, tail);
  return next;
}

const identify = (p: Player, id: string | null): void => { if (id && backend) accountByPlayer.set(p.id, id); };
const hasAccount = (p: Player): boolean => accountByPlayer.has(p.id);

async function write(id: string, json: string): Promise<void> {
  stash.set(id, json);
  await backend!.save(id, json);
  if (stash.get(id) === json) stash.delete(id);
}

// Prepara el perfil de quien entra al Online. `kick` echa a la sesión anterior de la misma
// cuenta, cuyo progreso continúa aquí. Lanza un error si no se puede leer: es mejor no
// dejar entrar que empezar de cero y pisar lo guardado.
function open(p: Player, restore: (p: Player, saved: any) => void, kick: (old: Player) => void): Promise<void> {
  const id = accountByPlayer.get(p.id);
  if (!id) return Promise.resolve();
  return queue(id, async () => {
    const other = live.get(id);
    if (other?.player === p) return;
    const pending = stash.get(id);
    const saved = other ? JSON.parse(JSON.stringify(other.player.online)) : pending ? JSON.parse(pending) : await backend!.load(id);
    if (!clients.has(p.id)) return;                            // se fue mientras se leía
    if (other) {
      live.delete(id);
      accountByPlayer.delete(other.player.id);
      kick(other.player);
    }
    restore(p, saved);
    live.set(id, { player: p, saved: "" });
  });
}

function saveNow(id: string): Promise<void> {
  const s = live.get(id);
  if (!s) return Promise.resolve();
  const json = JSON.stringify(s.player.online);
  if (json === s.saved) return Promise.resolve();
  return queue(id, async () => { await write(id, json); s.saved = json; });
}

// Al desconectar: último guardado y fuera de memoria.
function close(p: Player): void {
  const id = accountByPlayer.get(p.id);
  accountByPlayer.delete(p.id);
  if (!id || live.get(id)?.player !== p) return;
  const json = JSON.stringify(p.online);
  live.delete(id);
  queue(id, () => write(id, json)).catch(warn);
}

async function remove(id: string): Promise<void> {
  const s = live.get(id);
  if (s) { live.delete(id); accountByPlayer.delete(s.player.id); }
  for (const [player, account] of accountByPlayer) if (account === id) accountByPlayer.delete(player);
  await queue(id, async () => { stash.delete(id); await backend!.remove(id); });
}

const warn = (e: any): void => console.warn(`No se ha podido guardar una partida: ${e?.message}`);

async function saveAll(): Promise<void> {
  const retry = [...stash].filter(([id]) => !live.has(id) && !queues.has(id)).map(([id, json]) => queue(id, () => write(id, json)));
  await Promise.all([...[...live.keys()].map(saveNow), ...retry].map(j => j.catch(warn)));
}

function startSaving(): void {
  if (!backend) return;
  setInterval(saveAll, SAVE_EVERY_MS).unref();
  // Render avisa con SIGTERM antes de cada despliegue: se guarda todo antes de salir
  const quit = () => {
    Promise.race([saveAll().then(() => Promise.all([...queues.values()])), new Promise(r => setTimeout(r, 8000))]).finally(() => process.exit(0));
  };
  process.once("SIGTERM", quit);
  process.once("SIGINT", quit);
}

const useBackend = (b: Backend | null): void => { backend = b; };      // para las pruebas

module.exports = { available, identify, hasAccount, open, close, remove, saveAll, startSaving, sqlBackend, files, useBackend };
