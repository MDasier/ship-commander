// Módulos: piezas únicas que se sacan del núcleo de los restos. Cada nave lleva hasta dos
// distintos, y dan una mejora permanente mientras estén montados. Al morir se pierden los
// montados, pero se recuperan pagando, igual que las mejoras.

const crypto = require("crypto");
const CFG = require("../config");
const { notifyPlayer } = require("../net/broadcast.ts");

const KINDS = ["core", "drive", "cannon", "armor"];

// Módulo de un resto, según lo bueno que sea: `luck` 0 = pirata corriente, 1 = nave capital.
function rollModule(luck: number): { kind: string; tier: number } {
  const r = Math.random() + luck * 0.45;
  return { kind: KINDS[Math.floor(Math.random() * KINDS.length)], tier: r > 1.15 ? 3 : r > 0.78 ? 2 : 1 };
}

const fitted = (p: Player): ShipModule[] =>
  (p.online?.modules ?? []).filter(m => m.ship === p.shipType && !m.lost);

const moduleBonus = (p: Player, kind: string): number =>
  fitted(p).filter(m => m.kind === kind).reduce((s, m) => s + CFG.ONLINE.MODULES.BONUS[m.tier], 0);

function giveModule(p: Player, kind: string, tier: number): boolean {
  const list = p.online!.modules;
  if (list.length >= CFG.ONLINE.MODULES.MAX) { notifyPlayer(p.id, "module.full"); return false; }
  list.push({ id: crypto.randomUUID().slice(0, 8), kind, tier });
  notifyPlayer(p.id, "module.found", { module: kind, n: tier });
  return true;
}

// Monta o desmonta. Dos huecos por nave y nunca dos del mismo tipo.
function toggleModule(p: Player, id: string): boolean {
  const m = p.online!.modules.find(o => o.id === id);
  if (!m || m.lost) return false;
  if (m.ship === p.shipType) { delete m.ship; return true; }
  const now = fitted(p);
  if (now.length >= CFG.ONLINE.MODULES.SLOTS || now.some(o => o.kind === m.kind)) return false;
  m.ship = p.shipType;
  return true;
}

function sellModule(p: Player, id: string): void {
  const prof = p.online!, m = prof.modules.find(o => o.id === id);
  if (!m || m.ship || m.lost) return;
  prof.credits += CFG.ONLINE.MODULES.SELL[m.tier];
  prof.modules = prof.modules.filter(o => o !== m);
}

const lostModules = (p: Player): ShipModule[] =>
  p.online!.modules.filter(m => m.lost && m.ship === p.shipType);

const loseModules = (p: Player): void => fitted(p).forEach(m => { m.lost = true; });
const restoreModules = (p: Player): void => lostModules(p).forEach(m => { delete m.lost; });
const restorePrice = (p: Player): number =>
  Math.round(lostModules(p).reduce((s, m) => s + CFG.ONLINE.MODULES.SELL[m.tier], 0) * CFG.ONLINE.RECOVER_FRACTION);

module.exports = {
  rollModule, moduleBonus, giveModule, toggleModule, sellModule,
  lostModules, loseModules, restoreModules, restorePrice,
};
