// Herramientas del clic izquierdo en las naves de oficio: láser de minado y de desguace.
// El clic lo enciende o lo apaga y la rueda regula la potencia. El calor del blanco tiende
// a un valor que depende de la potencia y de lo dura que sea la roca, y oscila según lo
// inestable que sea el mineral. Dentro de su franja óptima rinde mucho más. En la zona roja
// rinde todavía algo más, pero la roca se agrieta y acaba explotando: el daño depende de
// lo grande e inestable que sea.

const CFG = require("../config");
const { applyDamage, killPlayer } = require("../entities/player.ts");
const { broadcastRoom, notifyPlayer } = require("../net/broadcast.ts");
const { FPS } = require("../constants.ts");
const { cargoUsed, addXp } = require("./profile.ts");
const { harvestWreck, hullLeft, bayLeft } = require("./wrecks.ts");
const { giveModule } = require("./modules.ts");
const { heal, isAlly } = require("./abilities.ts");

// Fuente de material alcanzada por el láser. `item` es null si está agotada.
interface Source {
  x: number;
  y: number;
  z: number;
  item: string | null;
  traits: { unstable: number; sweet: [number, number]; rate?: number };
  weightless?: boolean;      // no ocupa bodega (módulos)
  resist: number;            // potencia que pide: a más resistencia, menos calienta
  seed: number;              // desfasa la oscilación de cada blanco
  body: { crack?: number };  // quien se agrieta (la roca o el resto de nave)
  blast: number;             // daño si explota
  take(): string;            // extrae una unidad y devuelve qué era ("" si no va a la bodega)
  burst(): void;             // explota: se pierde lo que quedaba
}

function sendOre(room: Room, ast: Asteroid): void {
  broadcastRoom(room, { type: "ore", id: ast.id, left: ast.oreLeft });
}

function setOre(room: Room, ast: Asteroid, left: number): void {
  ast.oreLeft = left;
  if (left <= 0) ast.oreRespawnAt = Date.now() + CFG.ONLINE.ORE_RESPAWN_MS;
  sendOre(room, ast);
}

// Hacia dónde apunta la proa. En la vista cenital, siempre en el plano.
function aimDir(p: Player): { x: number; y: number; z: number } {
  const pitch = p.input?.fp ? p.pitch ?? 0 : 0;
  return { x: Math.cos(p.angle) * Math.cos(pitch), y: Math.sin(p.angle) * Math.cos(pitch), z: Math.sin(pitch) };
}

const pointAt = (p: Player, t: number): { x: number; y: number; z: number } => {
  const d = aimDir(p);
  return { x: p.x + d.x * t, y: p.y + d.y * t, z: (p.z ?? 0) + d.z * t };
};

// Primer objeto esférico que corta el rayo desde la proa, y a qué distancia.
function raycast<T extends Vec2>(p: Player, list: T[], radius: (o: T) => number, height: (o: T) => number, range: number): { hit: T; t: number } | null {
  const d = aimDir(p), fp = !!p.input?.fp;
  let best: { hit: T; t: number } | null = null;
  for (const o of list) {
    const dx = o.x - p.x, dy = o.y - p.y, dz = fp ? height(o) - (p.z ?? 0) : 0;
    const along = dx * d.x + dy * d.y + dz * d.z, r = radius(o);
    const off2 = dx * dx + dy * dy + dz * dz - along * along;
    if (along < 0 || off2 > r * r) continue;
    const t = Math.max(0, along - Math.sqrt(r * r - off2));
    if (t < (best?.t ?? range)) best = { hit: o, t };
  }
  return best;
}

function aimAt(p: Player, room: Room, tool: string): Source | null {
  const range = CFG.ONLINE.MINING_RANGE;
  // Desde arriba solo se alcanzan las rocas del plano; en cabina, todas
  const rocks = p.input?.fp ? room.asteroids : room.asteroids.filter(a => a.z === 0);
  const rock = raycast(p, rocks, a => a.r * (p.input?.fp ? 0.95 : 0.8), a => a.h ?? 0, range);
  const at = (t: number) => pointAt(p, t);

  if (tool === "salvage") {
    const w = raycast(p, room.wrecks ?? [], () => 40, o => o.z ?? 0, range);
    if (w && (!rock || w.t < rock.t)) {
      const part = p.section ?? "hull", s = CFG.ONLINE.SECTIONS[part], core = w.hit.core;
      const there = part === "core" ? !!core : (part === "bay" ? bayLeft : hullLeft)(w.hit) > 0;
      return {
        ...at(w.t),
        item: there ? "scrap" : null,
        traits: s,
        weightless: part === "core",
        resist: s.hard * Math.min(1.2, 0.8 + w.hit.max / 90),
        seed: w.hit.x,
        body: w.hit,
        blast: CFG.ONLINE.BLAST_DAMAGE * (part === "core" ? 2.4 : 1.1),
        take: () => {
          if (part !== "core") return harvestWreck(w.hit, part);
          if (++core!.work >= CFG.ONLINE.MODULES.CORE_WORK && giveModule(p, core!.kind, core!.tier)) { w.hit.core = null; addXp(p, 60 * core!.tier); }
          return "";
        },
        burst: () => { room.wrecks = room.wrecks!.filter(o => o !== w.hit); },
      };
    }
    return rock ? { ...at(rock.t), item: null, traits: CFG.ONLINE.SECTIONS.hull, resist: 1, seed: 0, body: {}, blast: 0, take: () => "", burst: () => {} } : null;
  }

  if (!rock) return null;
  const ast = rock.hit;
  return {
    ...at(rock.t),
    item: (ast.oreLeft ?? 0) > 0 ? ast.ore! : null,
    traits: CFG.ONLINE.ORES[ast.ore ?? "ferrite"],
    resist: (CFG.ONLINE.ORES[ast.ore ?? "ferrite"].hard) * (ast.mass ?? 1),
    seed: ast.id ?? 0,
    take: () => { setOre(room, ast, ast.oreLeft! - 1); return ast.ore2 && Math.random() < ast.mix! ? ast.ore2 : ast.ore!; },
    body: ast,
    blast: CFG.ONLINE.BLAST_DAMAGE * Math.pow(ast.mass ?? 1, 2) * (1 + CFG.ONLINE.ORES[ast.ore ?? "ferrite"].unstable * 7),
    burst: () => { ast.crack = 0; setOre(room, ast, 0); },
  };
}

// Rayo de reparación: cura al aliado que haya delante. No se calienta ni gasta nada.
function stepRepair(p: Player, room: Room): void {
  p.mineBeam = null;
  if (!p.mining || p.empDisabled) return;
  const range = CFG.ONLINE.REPAIR_RANGE * (p.reachMult ?? 1);
  const allies = Object.values(room.players).filter(q => q !== p && isAlly(p, q));
  const hit = raycast(p, allies, () => 55, q => q.z ?? 0, range);
  const t = hit ? hit.t + 30 : range;
  p.mineBeam = { ...pointAt(p, t), hit: !!hit, kind: "repair" };
  if (!hit) return;
  const done = heal(p, hit.hit, CFG.ONLINE.REPAIR_RATE * (p.repairMult ?? 1) / FPS, room);
  if ((p.overcharge ?? 0) > 0) { hit.hit.boostTicks = 2 * FPS; hit.hit.boostMult = 1 + p.overcharge!; }
  if (!p.online) return;
  p.healXp = (p.healXp ?? 0) + done / 30;
  if (p.healXp >= 1) { addXp(p, Math.floor(p.healXp)); p.healXp %= 1; }
}

// La roca revienta: daño a quien la minaba y a los enemigos cercanos, y empujón hacia atrás.
function explode(p: Player, room: Room, src: Source): void {
  p.mineHeat = 0;
  p.mineCrack = undefined;
  p.mineLock = 2 * FPS;
  p.mining = false;
  src.burst();
  broadcastRoom(room, { type: "burst", x: src.x, y: src.y, z: src.z, power: src.blast / CFG.ONLINE.BLAST_DAMAGE });
  const dx = p.x - src.x, dy = p.y - src.y, d = Math.hypot(dx, dy) || 1, kick = 4 + src.blast / 12;
  p.vx += (dx / d) * kick; p.vy += (dy / d) * kick;
  for (const q of Object.values(room.players)) {
    if (q.dead || q.docked || q.pilotingFor) continue;
    const near = Math.hypot(q.x - src.x, q.y - src.y) < 260;
    if (q !== p && !(near && q.isBot && q.team !== p.team)) continue;
    applyDamage(room, q, Math.round(src.blast), q === p ? null : p, Math.atan2(src.y - q.y, src.x - q.x));
    if (q.hp <= 0) killPlayer(q, q === p ? null : p, "asteroid", room);
  }
  notifyPlayer(p.id, "online.rockBurst", { n: Math.round(src.blast) });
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
      ? { x: src.x, y: src.y, z: src.z, hit: true }
      : { ...pointAt(p, O.MINING_RANGE), hit: false };
  }

  if (!src?.item) {
    p.mineHeat = Math.max(0, heat - O.MINING_COOL / FPS);
    p.mineGoal = undefined;
    p.mineCrack = undefined;
    p.mineSweet = undefined;
    return;
  }

  // El calor persigue a `goal`. El talento Refrigerante lo hace más lento y más estable.
  const ore = src.traits, calm = p.heatMult ?? 1, t = Date.now() / 1000;
  const wobble = ore.unstable * calm * (Math.sin(t * 1.7 + src.seed) + 0.6 * Math.sin(t * 3.1 + src.seed * 2));
  const goal = (p.minePower ?? O.MINING_POWER) / src.resist + wobble;
  p.mineGoal = Math.max(0, goal);
  p.mineSweet = ore.sweet;
  p.mineHeat = Math.min(1.15, Math.max(0, heat + (goal - heat) * O.MINING_SPEED * calm / FPS));

  // Zona roja: se agrieta, más deprisa cuanto más calor y más inestable. Fuera de ella
  // la grieta se va cerrando poco a poco.
  const red = (p.mineHeat - ore.sweet[1]) / (1 - ore.sweet[1]);
  const body = src.body;
  body.crack = Math.max(0, (body.crack ?? 0) + (red > 0 ? 0.1 + red * 0.42 + ore.unstable * 0.9 : -0.1) / FPS);
  p.mineCrack = body.crack;
  if (body.crack >= 1) { explode(p, room, src); return; }

  if (!src.weightless && cargoUsed(p) >= (p.cargoMax ?? 0)) {
    if (!p.cargoFullWarned) { p.cargoFullWarned = true; notifyPlayer(p.id, "online.cargoFull"); }
    return;
  }

  const sweet = p.mineHeat >= ore.sweet[0] && p.mineHeat <= ore.sweet[1];
  p.mineProgress = (p.mineProgress ?? 0) + (p.mineRate ?? O.MINING_RATE) * (sweet ? O.MINING_SWEET_MULT : red > 0 ? O.MINING_RED_MULT : 1)
    * (ore.rate ?? 1) * (room.event?.kind === "storm" ? 2 : 1) / FPS;

  if (p.mineProgress >= 1) {
    p.mineProgress -= 1;
    const item = src.take();
    if (!item) return;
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
