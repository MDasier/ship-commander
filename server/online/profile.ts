// Progreso del piloto en el modo Online: créditos, naves, mejoras y bodega. De momento
// vive en memoria, ligado a la conexión (la persistencia llega con las cuentas).

const CFG = require("../config");
const { applyShipStats } = require("../entities/player.ts");

const STARTER_SHIPS = ["miner", "fighter"];

function ensureProfile(p: Player): OnlineProfile {
  if (!p.online) {
    p.online = {
      // La variable de entorno sirve para probar sin tener que ganar los créditos antes
      credits: Number(process.env.ONLINE_START_CREDITS) || CFG.ONLINE.START_CREDITS,
      ship: STARTER_SHIPS[0],
      owned: [...STARTER_SHIPS],
      upgrades: {},
      lost: {},
      cargo: {},
    };
  }
  return p.online;
}

const upgradeLevel = (p: Player, id: string): number =>
  p.online?.upgrades[p.shipType]?.[id] ?? 0;

const cargoUsed = (p: Player): number =>
  Object.values(p.online?.cargo ?? {}).reduce((s, n) => s + n, 0);

// Mejora multiplicativa: nivel 2 con step 0.3 → ×1.6
const upgradeMult = (p: Player, id: string): number =>
  1 + upgradeLevel(p, id) * (CFG.ONLINE.UPGRADES[id]?.step ?? 0);

// Stats base de la nave + mejoras del piloto. Deja la nave reparada y sin cooldowns.
function applyOnlineStats(p: Player): void {
  applyShipStats(p);
  const ship = CFG.SHIP_TYPES[p.shipType];
  p.maxShield  = Math.round((p.maxShield ?? 0) * upgradeMult(p, "shield"));
  p.shield     = p.maxShield;
  p.thrustVal  = (p.thrustVal ?? 0) * upgradeMult(p, "engine");
  p.cargoMax   = Math.round((ship.cargo ?? 0) * upgradeMult(p, "cargo"));
  p.mineRate   = CFG.ONLINE.MINING_RATE * upgradeMult(p, "laser");
  p.fuel       = 100;
  p.missileCooldown = 0;
  p.bulletCooldown  = 0;
}

const upgradePrice = (id: string, level: number): number =>
  Math.round(CFG.ONLINE.UPGRADES[id].price * Math.pow(2, level));

// Coste de recuperar las mejoras perdidas de una nave: una fracción de lo que costaron.
function recoverPrice(lost: Record<string, number> | undefined): number {
  let total = 0;
  for (const [id, levels] of Object.entries(lost ?? {})) {
    for (let l = 0; l < levels; l++) total += upgradePrice(id, l);
  }
  return Math.round(total * CFG.ONLINE.RECOVER_FRACTION);
}

const repairPrice = (p: Player): number =>
  Math.ceil(Math.max(0, p.maxHp - p.hp) * CFG.ONLINE.REPAIR_COST_PER_HP);

module.exports = {
  ensureProfile, applyOnlineStats, cargoUsed, upgradeLevel, upgradePrice, recoverPrice, repairPrice,
};
