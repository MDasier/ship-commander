// Minería: mientras el piloto mantiene el láser, se busca el asteroide que tiene delante
// y se extrae mineral. El láser se calienta: en la franja óptima rinde mucho más y si se
// pasa hay una sobrecarga que daña la nave y destruye parte del mineral.

const CFG = require("../config");
const { applyDamage, killPlayer } = require("../entities/player.ts");
const { broadcastRoom, notifyPlayer } = require("../net/broadcast.ts");
const { FPS } = require("../constants.ts");
const { cargoUsed, addXp } = require("./profile.ts");

// Primer asteroide sólido que corta el rayo desde la proa. Devuelve el punto de impacto.
function raycast(p: Player, room: Room, range: number): { ast: Asteroid; x: number; y: number } | null {
  const cos = Math.cos(p.angle), sin = Math.sin(p.angle);
  let best: { ast: Asteroid; x: number; y: number } | null = null, bestT = range;

  for (const ast of room.asteroids) {
    if (ast.z !== 0) continue;
    const dx = ast.x - p.x, dy = ast.y - p.y;
    const along = dx * cos + dy * sin;
    const r = ast.r * 0.8;                       // la roca dibujada es algo menor que su radio
    const off2 = dx * dx + dy * dy - along * along;
    if (along < 0 || off2 > r * r) continue;
    const t = Math.max(0, along - Math.sqrt(r * r - off2));
    if (t < bestT) { bestT = t; best = { ast, x: p.x + cos * t, y: p.y + sin * t }; }
  }
  return best;
}

function sendOre(room: Room, ast: Asteroid): void {
  broadcastRoom(room, { type: "ore", id: ast.id, left: ast.oreLeft });
}

function stepMining(p: Player, room: Room): void {
  const O = CFG.ONLINE;
  const heat = p.mineHeat ?? 0;
  p.mineBeam = null;
  if ((p.mineLock ?? 0) > 0) p.mineLock!--;

  const canFire = p.mining && !p.empDisabled && (p.mineLock ?? 0) <= 0 && CFG.SHIP_TYPES[p.shipType]?.mining;
  const hit = canFire ? raycast(p, room, O.MINING_RANGE) : null;

  if (canFire) {
    p.mineBeam = hit
      ? { x: hit.x, y: hit.y, hit: true }
      : { x: p.x + Math.cos(p.angle) * O.MINING_RANGE, y: p.y + Math.sin(p.angle) * O.MINING_RANGE, hit: false };
  }

  const ast = hit?.ast;
  if (!ast || !ast.ore || (ast.oreLeft ?? 0) <= 0) {
    p.mineHeat = Math.max(0, heat - O.MINING_COOL / FPS);
    return;
  }

  p.mineHeat = heat + O.MINING_HEAT * (p.heatMult ?? 1) / FPS;

  if (p.mineHeat >= 1) {
    p.mineHeat = 0;
    p.mineLock = 2 * FPS;
    ast.oreLeft = Math.floor(ast.oreLeft! * 0.7);
    if (ast.oreLeft <= 0) ast.oreRespawnAt = Date.now() + O.ORE_RESPAWN_MS;
    sendOre(room, ast);
    applyDamage(room, p, O.MINING_OVERLOAD_DAMAGE, null, Math.atan2(hit!.y - p.y, hit!.x - p.x));
    if (p.hp <= 0) killPlayer(p, null, "asteroid", room);
    notifyPlayer(p.id, "online.overload");
    return;
  }

  if (cargoUsed(p) >= (p.cargoMax ?? 0)) {
    if (!p.cargoFullWarned) { p.cargoFullWarned = true; notifyPlayer(p.id, "online.cargoFull"); }
    return;
  }

  const sweet = p.mineHeat >= O.MINING_SWEET[0] && p.mineHeat <= O.MINING_SWEET[1];
  p.mineProgress = (p.mineProgress ?? 0) + (p.mineRate ?? O.MINING_RATE) * (sweet ? O.MINING_SWEET_MULT : 1) / FPS;

  if (p.mineProgress >= 1) {
    p.mineProgress -= 1;
    const cargo = p.online!.cargo;
    cargo[ast.ore] = (cargo[ast.ore] ?? 0) + 1;
    ast.oreLeft!--;
    addXp(p, O.ORES[ast.ore].price / 9);
    if (ast.oreLeft! <= 0) ast.oreRespawnAt = Date.now() + O.ORE_RESPAWN_MS;
    sendOre(room, ast);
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

module.exports = { stepMining, regrowOre };
