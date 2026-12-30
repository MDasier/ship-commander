// Progreso del piloto en el modo Online: créditos, naves, mejoras, bodega, reputación,
// nivel y talentos. Vive en memoria mientras se juega; con cuenta, auth/accounts.ts lo
// guarda y lo recupera. Sin cuenta se pierde al desconectar.

const CFG = require("../config");
const { applyShipStats } = require("../entities/player.ts");
const { notifyPlayer } = require("../net/broadcast.ts");
const { moduleBonus } = require("./modules.ts");
const { FACTIONS, rankOf, TALENTS, MAX_LEVEL, xpToNext } = require("./catalog.ts");

const STARTER_SHIPS = ["miner", "fighter"];

// No enumerable: en las partidas se difunde el objeto Player entero a la sala, y el
// progreso de cada uno no pinta nada ahí.
function setProfile(p: Player, profile: OnlineProfile): void {
  Object.defineProperty(p, "online", { value: profile, writable: true, configurable: true, enumerable: false });
}

function newProfile(): OnlineProfile {
  return {
    // Las variables de entorno sirven para probar sin tener que progresar antes
    credits: Number(process.env.ONLINE_START_CREDITS) || CFG.ONLINE.START_CREDITS,
    ship: STARTER_SHIPS[0],
    owned: [...STARTER_SHIPS],
    upgrades: {},
    lost: {},
    cargo: {},
    rep: Object.fromEntries(Object.keys(FACTIONS).map(f => [f, 0])),
    level: Number(process.env.ONLINE_START_LEVEL) || 1,
    xp: 0,
    talents: {},
    missions: [],
    board: null,
    modules: [],
    jobs: [],
    story: 0,
    logs: [],
    wanted: 0,
    wantedUntil: 0,
  };
}

function ensureProfile(p: Player): OnlineProfile {
  if (!p.online) setProfile(p, newProfile());
  return p.online!;
}

// Perfil guardado → perfil jugable. Rellena lo que no existía cuando se guardó y quita lo
// que ya no exista en el juego (naves, mercancías, talentos).
function restoreProfile(p: Player, saved: any): void {
  const base = newProfile();
  if (!saved || typeof saved !== "object") { setProfile(p, base); return; }
  const prof: OnlineProfile = { ...base, ...saved, rep: { ...base.rep, ...saved.rep } };
  const keep = <T>(o: Record<string, T>, ok: (k: string) => boolean): Record<string, T> =>
    Object.fromEntries(Object.entries(o ?? {}).filter(([k]) => ok(k)));
  prof.owned = [...new Set([...STARTER_SHIPS, ...prof.owned])].filter(s => CFG.SHIP_TYPES[s]);
  if (!prof.owned.includes(prof.ship)) prof.ship = STARTER_SHIPS[0];
  prof.cargo = keep(prof.cargo, k => k === "crate" || !!CFG.ONLINE.ORES[k]);
  prof.jobs = prof.jobs.filter(j => CFG.ONLINE.ORES[j.item]);
  prof.talents = keep(prof.talents, k => !!TALENTS[k]);
  for (const list of [prof.upgrades, prof.lost]) for (const s of Object.keys(list)) list[s] = keep(list[s], k => !!CFG.ONLINE.UPGRADES[k]);
  prof.board = null;
  setProfile(p, prof);
}

// ── Reputación, nivel y talentos ─────────────────────────────

const rank = (p: Player, faction: string): number => rankOf(p.online?.rep[faction] ?? 0);

// Ventaja acumulada con una facción (0.03 por rango, 0.10 en reparaciones…).
const perk = (p: Player, faction: string): number => rank(p, faction) * FACTIONS[faction].perk;

function addRep(p: Player, faction: string, amount: number): void {
  const prof = ensureProfile(p);
  const before = rank(p, faction);
  prof.rep[faction] = Math.max(0, prof.rep[faction] + amount);
  if (rank(p, faction) > before) notifyPlayer(p.id, "online.rankUp", { faction });
}

function addXp(p: Player, amount: number): void {
  const prof = ensureProfile(p);
  if (prof.level >= MAX_LEVEL) return;
  prof.xp += Math.round(amount);
  let up = false;
  while (prof.level < MAX_LEVEL && prof.xp >= xpToNext(prof.level)) {
    prof.xp -= xpToNext(prof.level);
    prof.level++;
    up = true;
  }
  if (up) notifyPlayer(p.id, "online.levelUp", { n: prof.level });
}

const talentRank = (p: Player, id: string): number => p.online?.talents[id] ?? 0;
const talentBonus = (p: Player, id: string): number => talentRank(p, id) * TALENTS[id].step;

const pointsInTree = (p: Player, tree: string): number =>
  Object.keys(TALENTS).filter(id => TALENTS[id].tree === tree).reduce((s, id) => s + talentRank(p, id), 0);

const freePoints = (p: Player): number =>
  (p.online?.level ?? 1) - 1 - Object.values(p.online?.talents ?? {}).reduce((s, n) => s + n, 0);

function learnTalent(p: Player, id: string): boolean {
  const t = Object.hasOwn(TALENTS, id) ? TALENTS[id] : null;
  if (!t || freePoints(p) <= 0 || talentRank(p, id) >= t.max || pointsInTree(p, t.tree) < t.gate) return false;
  p.online!.talents[id] = talentRank(p, id) + 1;
  return true;
}

// ── Nave ─────────────────────────────────────────────────────

const upgradeLevel = (p: Player, id: string): number =>
  p.online?.upgrades[p.shipType]?.[id] ?? 0;

const cargoUsed = (p: Player): number =>
  Object.values(p.online?.cargo ?? {}).reduce((s, n) => s + n, 0);

// Mejora multiplicativa: nivel 2 con step 0.3 → ×1.6
const upgradeMult = (p: Player, id: string): number =>
  1 + upgradeLevel(p, id) * (CFG.ONLINE.UPGRADES[id]?.step ?? 0);

// Stats base de la nave + mejoras montadas + talentos. Deja la nave reparada.
function applyOnlineStats(p: Player): void {
  applyShipStats(p);
  const ship = CFG.SHIP_TYPES[p.shipType];
  const t = (id: string): number => 1 + talentBonus(p, id);
  const mod = (kind: string): number => 1 + moduleBonus(p, kind);

  p.maxHp      = Math.round(p.maxHp * t("plating") * mod("armor"));
  p.hp         = p.maxHp;
  p.maxShield  = Math.round((p.maxShield ?? 0) * upgradeMult(p, "shield") * t("capacitor") * mod("core"));
  p.shield     = p.maxShield;
  p.shieldRegenPerTick = (p.shieldRegenPerTick ?? 0) * t("recharge") * mod("core");
  p.thrustVal  = (p.thrustVal ?? 0) * upgradeMult(p, "engine") * t("afterburner") * mod("drive");
  p.maxSpeed   = (ship.onlineSpeed ?? CFG.ONLINE.MAX_SPEED) * t("afterburner") * mod("drive");

  p.damageMult   = t("gunnery") * mod("cannon");
  p.missileMult  = t("payload") * mod("cannon");
  p.bulletDamage = Math.round((p.bulletDamage ?? CFG.BULLET_DAMAGE) * p.damageMult);
  p.missileCooldownBase = Math.round((p.missileCooldownBase ?? 0) * (1 - talentBonus(p, "loader")));
  p.threatMult   = t("presence");
  p.repairMult   = t("nanites");
  p.reachMult    = t("reach");
  p.overcharge   = talentBonus(p, "overcharge");

  p.cargoMax   = Math.round((ship.cargo ?? 0) * upgradeMult(p, "cargo") * t("hold"));
  p.mineRate   = CFG.ONLINE.MINING_RATE * upgradeMult(p, "laser") * t("drill");
  p.heatMult   = 1 - talentBonus(p, "coolant");

  p.fuel       = 100;
  p.missileCooldown = 0;
  p.bulletCooldown  = 0;
}

// ── Precios ──────────────────────────────────────────────────

const discount = (p: Player): number => 1 - perk(p, "drifters");

const upgradePrice = (p: Player, id: string, level: number): number =>
  Math.round(CFG.ONLINE.UPGRADES[id].price * Math.pow(2, level) * discount(p));

const shipPrice = (p: Player, id: string): number =>
  Math.round(CFG.ONLINE.SHIP_PRICES[id] * discount(p));

// Coste de recuperar las mejoras perdidas de una nave: una fracción de lo que costaron.
function recoverPrice(p: Player, lost: Record<string, number> | undefined): number {
  let total = 0;
  for (const [id, levels] of Object.entries(lost ?? {})) {
    for (let l = 0; l < levels; l++) total += upgradePrice(p, id, l);
  }
  return Math.round(total * CFG.ONLINE.RECOVER_FRACTION);
}

const repairPrice = (p: Player): number =>
  Math.ceil(Math.max(0, p.maxHp - p.hp) * CFG.ONLINE.REPAIR_COST_PER_HP * (1 - perk(p, "watch")));

// Lo que mejora al vender por reputación y talentos (el precio base lo pone market.ts).
const sellBonus = (p: Player): number => 1 + perk(p, "deepcore") + talentBonus(p, "haggler");

module.exports = {
  ensureProfile, restoreProfile, applyOnlineStats, cargoUsed, upgradeLevel, rank, perk, addRep, addXp,
  talentBonus, freePoints, learnTalent,
  upgradePrice, shipPrice, recoverPrice, repairPrice, sellBonus,
};
