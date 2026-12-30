// Restos de naves: los deja cualquier nave destruida (con su carga) y además siempre hay
// algunos pecios a la deriva en las zonas sin ley. Se desguazan con la Magpie.

const CFG = require("../config");
const { ZONES } = require("./zones.ts");

const HULLS = ["fighter", "bomber", "gunship", "interceptor", "hauler"];
const rnd = (a: number, b: number): number => Math.round(a + Math.random() * (b - a));

const wreckLeft = (w: Wreck): number => Object.values(w.loot).reduce((s, n) => s + n, 0);

function addWreck(room: Room, x: number, y: number, shipType: string, loot: Record<string, number>, derelict = false): Wreck {
  const list = (room.wrecks ??= []);
  const w: Wreck = {
    id: Date.now() + Math.random(), x: Math.round(x), y: Math.round(y), angle: Math.random() * 6.28, shipType, loot,
    max: 0, until: derelict ? Infinity : Date.now() + CFG.ONLINE.WRECK_LIFE_MS, derelict,
  };
  w.max = wreckLeft(w);
  list.push(w);
  if (list.length > 30) list.splice(list.findIndex(o => !o.derelict), 1);
  return w;
}

// Restos de una nave recién destruida: chatarra según su tamaño, piezas y lo que llevara.
function wreckShip(p: Player, room: Room, cargo: Record<string, number> = {}): void {
  const size = Math.min(16, 4 + Math.round(p.maxHp / 60));
  const loot: Record<string, number> = { ...cargo, scrap: (cargo.scrap ?? 0) + size };
  delete loot.crate;
  const parts = Math.random() < 0.5 ? rnd(1, 2) : 0;
  if (parts) loot.parts = (loot.parts ?? 0) + parts;
  addWreck(room, p.x, p.y, p.shipType, loot).z = Math.round(p.z ?? 0);
}

function harvestWreck(w: Wreck): string {
  let roll = Math.random() * wreckLeft(w);
  for (const [item, n] of Object.entries(w.loot)) {
    roll -= n;
    if (roll > 0) continue;
    if (n <= 1) delete w.loot[item]; else w.loot[item] = n - 1;
    return item;
  }
  return "scrap";
}

function stepWrecks(room: Room): void {
  const now = Date.now();
  room.wrecks = (room.wrecks ?? []).filter(w => now < w.until && wreckLeft(w) > 0);
  const def = ZONES[room.zoneId!];
  if (!def.safe && room.wrecks.filter(w => w.derelict).length < CFG.ONLINE.DERELICTS) {
    const f = def.fields[Math.floor(Math.random() * def.fields.length)];
    const a = Math.random() * 6.28, d = f.r * (0.9 + Math.random() * 0.6);
    addWreck(room, f.x + Math.cos(a) * d, f.y + Math.sin(a) * d, HULLS[rnd(0, HULLS.length - 1)], { scrap: rnd(14, 26), parts: rnd(1, 4) }, true);
  }
}

module.exports = { wreckLeft, wreckShip, addWreck, harvestWreck, stepWrecks };
