// Rutas de acceso: /auth/<proveedor> manda al proveedor, /auth/<proveedor>/callback
// recibe la vuelta y abre la sesión, y /auth/logout y /auth/delete la cierran o borran
// la cuenta. Flujo OAuth con código, state y PKCE. /auth/discord/names repite el viaje con
// más permisos, solo para elegir el nombre (names.ts): no abre sesión.

const crypto = require("crypto");
const { PROVIDERS, enabled } = require("./providers.ts");
const { sign, verify, cookies, cookie, sameOrigin } = require("./session.ts");
const accounts = require("./accounts.ts");
const names = require("./names.ts");

const SESSION_DAYS = 30;

// Dirección pública del juego. Render la da en RENDER_EXTERNAL_URL.
function baseUrl(req: any): string {
  const fixed = process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL;
  return (fixed || `http://${req.headers.host}`).replace(/\/$/, "");
}

const loginProviders = (): string[] => (accounts.available() ? enabled() : []);

// Cuenta de quien hace la petición, según su cookie. null si juega como invitado.
const accountOf = (req: any): string | null => verify(cookies(req).sc_session)?.a ?? null;

function redirect(res: any, to: string, setCookies: string[] = []): void {
  res.writeHead(302, { Location: to, "Cache-Control": "no-store", ...(setCookies.length && { "Set-Cookie": setCookies }) });
  res.end();
}

function start(req: any, res: any, name: string, forNames = false): void {
  const base = baseUrl(req), p = PROVIDERS[name];
  const state = crypto.randomBytes(24).toString("base64url"), verifier = crypto.randomBytes(48).toString("base64url");
  const q = new URLSearchParams({
    client_id: p.clientId!, response_type: "code", scope: forNames ? names.SCOPE : p.scope, state,
    redirect_uri: `${base}/auth/${name}/callback`,
    code_challenge: crypto.createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
  });
  redirect(res, `${p.authorize}?${q}`, [cookie("sc_oauth", sign({ name, state, verifier, forNames }, 600), 600, base.startsWith("https"))]);
}

async function callback(req: any, res: any, name: string, query: URLSearchParams): Promise<void> {
  const base = baseUrl(req), secure = base.startsWith("https"), p = PROVIDERS[name];
  const clear = cookie("sc_oauth", "", 0, secure);
  const saved = verify(cookies(req).sc_oauth);
  const back = saved?.forNames ? "/?names=" : "/?login=";
  try {
    if (!saved || saved.name !== name || saved.state !== query.get("state")) throw new Error("state");
    if (!query.get("code")) { redirect(res, `${back}cancelled`, [clear]); return; }

    const r = await fetch(p.token, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code", code: query.get("code")!, redirect_uri: `${base}/auth/${name}/callback`,
        client_id: p.clientId!, client_secret: p.clientSecret!, code_verifier: saved.verifier,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) throw new Error(`token ${r.status}`);
    const token: any = await r.json();
    if (saved.forNames) {
      redirect(res, `${back}ok`, [clear, cookie("sc_names", await names.openNames(token.access_token), names.MINUTES * 60, secure)]);
      return;
    }
    const userId = await p.userId(token);
    if (!/^[\w-]{1,255}$/.test(String(userId))) throw new Error("user id");

    const days = SESSION_DAYS * 86400;
    redirect(res, "/?login=ok", [clear, cookie("sc_session", sign({ a: `${name}:${userId}` }, days), days, secure)]);
  } catch (e: any) {
    console.warn(`Acceso con ${name} fallido: ${e?.message}`);      // sin datos del usuario
    redirect(res, `${back}error`, [clear]);
  }
}

// Devuelve true si la petición era de estas rutas.
function handleAuthRequest(req: any, res: any): boolean {
  const [path, search] = String(req.url ?? "").split("?");
  if (!path.startsWith("/auth/")) return false;
  const [, , name, step] = path.split("/");

  if (req.method === "POST" && (name === "logout" || name === "delete")) {
    if (!sameOrigin(req)) { res.writeHead(403); res.end(); return true; }
    const id = accountOf(req);
    const done = (code: number) => {
      res.writeHead(code, code === 204 ? { "Set-Cookie": cookie("sc_session", "", 0, baseUrl(req).startsWith("https")) } : {});
      res.end();
    };
    if (name === "delete" && id) accounts.remove(id).then(() => done(204), () => done(503));
    else done(204);
    return true;
  }

  if (name === "names") { void names.handleNames(req, res, step); return true; }
  if (req.method !== "GET" || !loginProviders().includes(name)) { res.writeHead(404); res.end("Not found"); return true; }
  if (step === "callback") void callback(req, res, name, new URLSearchParams(search));
  else start(req, res, name, name === "discord" && step === "names");
  return true;
}

module.exports = { handleAuthRequest, accountOf, loginProviders };
