// Herramientas del clic izquierdo en las naves de oficio: láser de minado y de desguace.
// Mientras se mantiene, se busca lo que hay delante y se extrae a la bodega. El láser se
// calienta: en la franja óptima rinde mucho más y si se pasa hay una sobrecarga que daña
// la nave y destruye parte del botín.

const CFG = require("../config");
const { applyDamage, killPlayer } = require("../entities/player.ts");
const { broadcastRoom, notifyPlayer } = require("../net/broadcast.ts");
const { FPS } = require("../constants.ts");
const { cargoUsed, addXp } = require("./profile.ts");
const { harvestWreck, wreckLeft } = require("./wrecks.ts");
const { heal, isAlly } = require("./abilities.ts");

// Fuente de material alcanzada por el láser. `item` es null si está agotada.
interface Source {
  x: number;
  y: number;
  item: string | null;
  take(): string;            // extrae una unidad y devuelve qué era
  spoil(): void;             // la sobrecarga estropea parte de lo que queda
}

function sendOre(room: Room, ast: Asteroid): void {
  broadcastRoom(room, { type: "ore", id: ast.id, left: ast.oreLeft });
}

function setOre(room: Room, ast: Asteroid, left: number): void {
  ast.oreLeft = left;
  if (left <= 0) ast.oreRespawnAt = Date.now() + CFG.ONLINE.ORE_RESPAWN_MS;
  sendOre(room, ast);
}

// Primer objeto circular que corta el rayo desde la proa, y a qué distancia.
function raycast<T extends Vec2>(p: Player, list: T[], radius: (o: T) => number, range: number): { hit: T; t: number } | null {
  const cos = Math.cos(p.angle), sin = Math.sin(p.angle);
  let best: { hit: T; t: number } | null = null;
  for (const o of list) {
    const dx = o.x - p.x, dy = o.y - p.y;
    const along = dx * cos + dy * sin, r = radius(o);
    const off2 = dx * dx + dy * dy - along * along;
    if (along < 0 || off2 > r * r) continue;
    const t = Math.max(0, along - Math.sqrt(r * r - off2));
    if (t < (best?.t ?? range)) best = { hit: o, t };
  }
  return best;
}

function aimAt(p: Player, room: Room, tool: string): Source | null {
  const range = CFG.ONLINE.MINING_RANGE;
  const rock = raycast(p, room.asteroids.filter(a => a.z === 0), a => a.r * 0.8, range);
  const at = (t: number) => ({ x: p.x + Math.cos(p.angle) * t, y: p.y + Math.sin(p.angle) * t });

  if (tool === "salvage") {
    const w = raycast(p, room.wrecks ?? [], () => 34, range);
    if (w && (!rock || w.t < rock.t)) {
      return {
        ...at(w.t),
        item: wreckLeft(w.hit) > 0 ? "scrap" : null,
        take: () => harvestWreck(w.hit),
        spoil: () => { for (const k of Object.keys(w.hit.loot)) w.hit.loot[k] = Math.floor(w.hit.loot[k] * 0.7); },
      };
    }
    return rock ? { ...at(rock.t), item: null, take: () => "", spoil: () => {} } : null;
  }

  if (!rock) return null;
  const ast = rock.hit;
  return {
    ...at(rock.t),
    item: (ast.oreLeft ?? 0) > 0 ? ast.ore! : null,
    take: () => { setOre(room, ast, ast.oreLeft! - 1); return ast.ore!; },
    spoil: () => setOre(room, ast, Math.floor(ast.oreLeft! * 0.7)),
  };
}

// Rayo de reparación: cura al aliado que haya delante. No se calienta ni gasta nada.
function stepRepair(p: Player, room: Room): void {
  p.mineBeam = null;
  if (!p.mining || p.empDisabled) return;
  const range = CFG.ONLINE.REPAIR_RANGE * (p.reachMult ?? 1);
  const allies = Object.values(room.players).filter(q => q !== p && isAlly(p, q));
  const hit = raycast(p, allies, () => 55, range);
  const t = hit ? hit.t + 30 : range;
  p.mineBeam = { x: p.x + Math.cos(p.angle) * t, y: p.y + Math.sin(p.angle) * t, hit: !!hit, kind: "repair" };
  if (!hit) return;
  const done = heal(p, hit.hit, CFG.ONLINE.REPAIR_RATE * (p.repairMult ?? 1) / FPS, room);
  if ((p.overcharge ?? 0) > 0) { hit.hit.boostTicks = 2 * FPS; hit.hit.boostMult = 1 + p.overcharge!; }
  if (!p.online) return;
  p.healXp = (p.healXp ?? 0) + done / 30;
  if (p.healXp >= 1) { addXp(p, Math.floor(p.healXp)); p.healXp %= 1; }
}

function stepTool(p: Player, room: Room): void {
  const O = CFG.ONLINE;
  const tool = CFG.SHIP_TYPES[p.shipType]?.tool;
  if (tool === "repair") { stepRepair(p, room); return; }
  const heat = p.mineHeat ?? 0;
  p.mineBeam = null;
  if (tool !== "mine" && tool !== "salvage") return;
  if ((p.mineLock ?? 0) > 0) p.mineLock!--;

  const firing = p.mining && !p.empDisabled && (p.mineLock ?? 0) <= 0;
  const src = firing ? aimAt(p, room, tool) : null;
  if (firing) {
    p.mineBeam = src
      ? { x: src.x, y: src.y, hit: true }
      : { x: p.x + Math.cos(p.angle) * O.MINING_RANGE, y: p.y + Math.sin(p.angle) * O.MINING_RANGE, hit: false };
  }

  if (!src?.item) {
    p.mineHeat = Math.max(0, heat - O.MINING_COOL / FPS);
    return;
  }

  p.mineHeat = heat + O.MINING_HEAT * (p.heatMult ?? 1) / FPS;

  if (p.mineHeat >= 1) {
    p.mineHeat = 0;
    p.mineLock = 2 * FPS;
    src.spoil();
    applyDamage(room, p, O.MINING_OVERLOAD_DAMAGE, null, Math.atan2(src.y - p.y, src.x - p.x));
    if (p.hp <= 0) killPlayer(p, null, "asteroid", room);
    notifyPlayer(p.id, "online.overload");
    return;
  }

  if (cargoUsed(p) >= (p.cargoMax ?? 0)) {
    if (!p.cargoFullWarned) { p.cargoFullWarned = true; notifyPlayer(p.id, "online.cargoFull"); }
    return;
  }

  const sweet = p.mineHeat >= O.MINING_SWEET[0] && p.mineHeat <= O.MINING_SWEET[1];
  p.mineProgress = (p.mineProgress ?? 0) + (p.mineRate ?? O.MINING_RATE) * (sweet ? O.MINING_SWEET_MULT : 1)
    * (room.event?.kind === "storm" ? 2 : 1) / FPS;

  if (p.mineProgress >= 1) {
    p.mineProgress -= 1;
    const item = src.take();
    const cargo = p.online!.cargo;
    cargo[item] = (cargo[item] ?? 0) + 1;
    addXp(p, (O.ORES[item]?.price ?? 9) / 9);
  }
}

// El mineral agotado vuelve pasado un tiempo, para que la zona nunca quede vacía.
function regrowOre(room: Room): void {
  const now = Date.now();
  for (const ast of room.asteroids) {
    if (ast.oreRespawnAt && now > ast.oreRespawnAt) {
      ast.oreRespawnAt = undefined;
      ast.oreLeft = ast.oreMax;
      sendOre(room, ast);
    }
  }
}

module.exports = { stepTool, regrowOre };
