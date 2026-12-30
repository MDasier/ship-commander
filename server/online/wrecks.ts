// Restos de naves: los deja cualquier nave destruida (con su carga) y además siempre hay
// algunos pecios a la deriva en las zonas sin ley. Se desguazan con la Magpie, por partes:
//   casco    chatarra, fácil y seguro
//   bodega   piezas y la carga que llevara
//   núcleo   un módulo, si lo hay: difícil, y si explota se pierde el resto entero

const CFG = require("../config");
const { ZONES } = require("./zones.ts");
const { rollModule } = require("./modules.ts");

const HULLS = ["fighter", "bomber", "gunship", "interceptor", "hauler"];
const rnd = (a: number, b: number): number => Math.round(a + Math.random() * (b - a));

const hullLeft = (w: Wreck): number => w.loot.scrap ?? 0;
const bayLeft = (w: Wreck): number => Object.entries(w.loot).reduce((s, [k, n]) => s + (k === "scrap" ? 0 : n), 0);
const wreckLeft = (w: Wreck): number => hullLeft(w) + bayLeft(w) + (w.core ? 1 : 0);

// `coreChance` y `luck`: si lleva módulo y cómo de bueno puede ser.
function addWreck(room: Room, x: number, y: number, shipType: string, loot: Record<string, number>, derelict = false, coreChance = 0, luck = 0): Wreck {
  const list = (room.wrecks ??= []);
  const w: Wreck = {
    id: Date.now() + Math.random(), x: Math.round(x), y: Math.round(y), angle: Math.random() * 6.28, shipType, loot,
    core: Math.random() < coreChance ? { ...rollModule(luck), work: 0 } : null,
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
  // Los objetivos con nombre llevan mejor equipo que un pirata cualquiera
  const named = !!p.missionId;
  addWreck(room, p.x, p.y, p.shipType, loot, false, named ? 1 : 0.28, named ? 0.6 : 0).z = Math.round(p.z ?? 0);
}

// Saca una unidad del casco o de la bodega.
function harvestWreck(w: Wreck, section: string): string {
  const items = Object.entries(w.loot).filter(([k]) => (k === "scrap") === (section === "hull"));
  let roll = Math.random() * items.reduce((s, [, n]) => s + n, 0);
  for (const [item, n] of items) {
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
    addWreck(room, f.x + Math.cos(a) * d, f.y + Math.sin(a) * d, HULLS[rnd(0, HULLS.length - 1)], { scrap: rnd(14, 26), parts: rnd(1, 4) }, true, 0.65, 0.55);
  }
}

module.exports = { wreckLeft, hullLeft, bayLeft, wreckShip, addWreck, harvestWreck, stepWrecks };
