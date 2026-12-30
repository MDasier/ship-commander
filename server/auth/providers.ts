// Discord y Google. De cada uno se pide lo mínimo y solo se usa el identificador del
// usuario: ni correo, ni nombre, ni foto. Un proveedor sin credenciales no se ofrece.

interface Provider {
  authorize: string;
  token: string;
  scope: string;
  clientId?: string;
  clientSecret?: string;
  userId(token: any): Promise<string>;
}

const PROVIDERS: Record<string, Provider> = {
  discord: {
    authorize: "https://discord.com/oauth2/authorize",
    token: "https://discord.com/api/oauth2/token",
    scope: "identify",                     // no incluye el correo
    clientId: process.env.DISCORD_CLIENT_ID,
    clientSecret: process.env.DISCORD_CLIENT_SECRET,
    async userId(token) {
      const r = await fetch(DISCORD.user, { headers: DISCORD.headers(token.access_token), signal: AbortSignal.timeout(10000) });
      if (!r.ok) throw new Error(`discord user ${r.status}`);
      return (await r.json() as any).id;
    },
  },
  google: {
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    scope: "openid profile",               // Google no acepta "openid" a solas; el perfil se descarta
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    async userId(token) {
      // El id_token llega directo de Google por HTTPS: no hace falta comprobar su firma,
      // pero sí que sea para nosotros
      const claims = JSON.parse(Buffer.from(String(token.id_token).split(".")[1], "base64url").toString("utf8"));
      if (!["https://accounts.google.com", "accounts.google.com"].includes(claims.iss)) throw new Error("google iss");
      if (claims.aud !== PROVIDERS.google.clientId) throw new Error("google aud");
      return claims.sub;
    },
  },
};

const DISCORD = {
  user: "https://discord.com/api/users/@me",
  revoke: "https://discord.com/api/oauth2/token/revoke",
  // Discord exige este formato de User-Agent; sin él puede bloquear la petición
  headers: (token: string) => ({ Authorization: `Bearer ${token}`, "User-Agent": `DiscordBot (https://nodejs.org, ${process.versions.node})` }),
};

const enabled = (): string[] => Object.keys(PROVIDERS).filter(k => PROVIDERS[k].clientId && PROVIDERS[k].clientSecret);

module.exports = { PROVIDERS, DISCORD, enabled };
