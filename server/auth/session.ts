// Sesión en una cookie firmada: el servidor no guarda sesiones. Lleva solo el
// identificador de la cuenta y cuándo caduca.

const crypto = require("crypto");

const SECRET: string = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
if (!process.env.SESSION_SECRET && process.env.RENDER) {
  console.warn("Falta SESSION_SECRET: las sesiones se cerrarán en cada reinicio.");
}

const mac = (body: string): string => crypto.createHmac("sha256", SECRET).update(body).digest("base64url");

function sign(data: Record<string, unknown>, seconds: number): string {
  const body = Buffer.from(JSON.stringify({ ...data, exp: Date.now() + seconds * 1000 })).toString("base64url");
  return `${body}.${mac(body)}`;
}

// Devuelve los datos si la firma es buena y no ha caducado; si no, null.
function verify(token: string | undefined): any {
  const [body, sig] = String(token ?? "").split(".");
  if (!body || !sig) return null;
  const a = Buffer.from(sig), b = Buffer.from(mac(body));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    return data.exp > Date.now() ? data : null;
  } catch { return null; }
}

function cookies(req: any): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of String(req.headers.cookie ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

const cookie = (name: string, value: string, seconds: number, secure: boolean): string =>
  `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure ? "; Secure" : ""}`;

// ¿La petición sale de nuestra propia página? Evita que otra web use la cookie.
function sameOrigin(req: any): boolean {
  try { return new URL(req.headers.origin).host === req.headers.host; } catch { return false; }
}

module.exports = { sign, verify, cookies, cookie, sameOrigin };
