// Zonas del modo Online. Cada zona es una Room permanente (`online: true`): no tiene
// temporizador ni ganador, no se lista en el lobby y no se borra al quedarse vacía.
// Aquí vive la definición del sistema y la generación de asteroides con mineral.

const { rooms } = require("../state.ts") as { rooms: Record<string, Room> };

interface ZoneDef {
  size: number;
  safe: boolean;
  station: Vec2 | null;
  gates: ZoneGate[];
  fields: Array<{ x: number; y: number; r: number; count: number }>;
  ores: Record<string, number>;   // mineral → peso en el reparto
  sells?: string[];               // mercancías de comercio que vende su estación
  market: Record<string, number>; // multiplicador de lo que paga aquí la estación
  oreMult: number;
  pirates: boolean;
  pirateShips: string[];
  pirateHp?: number;
  minLevel?: number;              // nivel de piloto para poder entrar
  lair?: Vec2;                    // guarida del jefe
}

const START_ZONE = "haven";

const ZONES: Record<string, ZoneDef> = {
  haven: {
    size: 14000,
    safe: true,
    station: { x: 7000, y: 7000 },
    gates: [{ x: 10800, y: 7000, to: "rift" }],
    fields: [
      { x: 5000, y: 5000, r: 1300, count: 20 },
      { x: 5600, y: 10200, r: 1500, count: 20 },
      { x: 9800, y: 3600, r: 1500, count: 18 },
    ],
    ores: { ferrite: 6, silica: 5 },
    market: { titanite: 1.1, heliox: 1.05, umbrite: 1.15, rations: 0.72, meds: 0.76, chips: 1.28, contraband: 1.65 },
    sells: ["rations", "meds"],
    oreMult: 1,
    pirates: false,
    pirateShips: [],
  },
  rift: {
    size: 18000,
    safe: false,
    station: { x: 9800, y: 5200 },     // Last Light, el puesto de los Drifters
    gates: [{ x: 2600, y: 9000, to: "haven" }, { x: 15800, y: 9400, to: "veil" }],
    fields: [
      { x: 5800, y: 6000, r: 1700, count: 24 },
      { x: 6200, y: 12600, r: 1800, count: 24 },
      { x: 11000, y: 9200, r: 2000, count: 28 },
      { x: 14200, y: 4200, r: 1700, count: 20 },
      { x: 14400, y: 14200, r: 1700, count: 20 },
    ],
    ores: { cobalt: 5, titanite: 4, heliox: 1 },
    market: { ferrite: 1.35, silica: 1.3, titanite: 0.9, scrap: 1.2, rations: 1.32, meds: 1.27, chips: 0.76, contraband: 0.72 },
    sells: ["chips", "contraband"],
    oreMult: 1.4,
    pirates: true,
    pirateShips: ["fighter", "fighter", "interceptor"],
  },
  veil: {
    size: 15000,
    safe: false,
    station: null,
    minLevel: 4,
    gates: [{ x: 2400, y: 7500, to: "rift" }],
    fields: [
      { x: 5200, y: 3400, r: 1500, count: 20 },
      { x: 5600, y: 11800, r: 1500, count: 20 },
      { x: 12600, y: 3000, r: 1300, count: 16 },
      { x: 12800, y: 12200, r: 1300, count: 16 },
    ],
    ores: { heliox: 5, umbrite: 3 },
    market: {},
    oreMult: 1.8,
    pirates: true,
    pirateShips: ["fighter", "interceptor", "bomber"],
    pirateHp: 1.4,
    lair: { x: 11000, y: 7500 },
  },
};

const roomIdOf = (zoneId: string): string => `online:${zoneId}`;

function pickOre(weights: Record<string, number>): string {
  const entries = Object.entries(weights);
  let roll = Math.random() * entries.reduce((s, [, w]) => s + w, 0);
  for (const [ore, w] of entries) { roll -= w; if (roll <= 0) return ore; }
  return entries[0][0];
}

// Asteroides agrupados en campos y repartidos en altura. Los de z=0 cruzan el plano y son
// los que se chocan y se minan desde arriba; los de encima y debajo (z=±1) solo se
// alcanzan volando en cabina, y a cambio son más ricos. Se deja libre el entorno de
// estación, puertas y guarida.
function createFields(def: ZoneDef): Asteroid[] {
  const clear = [...def.gates.map(g => ({ x: g.x, y: g.y, r: 700 }))];
  if (def.lair) clear.push({ ...def.lair, r: 1300 });
  if (def.station) clear.push({ ...def.station, r: 1000 });

  const list: Asteroid[] = [];
  for (const f of def.fields) {
    for (let i = 0; i < f.count * 1.6; i++) {
      for (let attempt = 0; attempt < 20; attempt++) {
        const a = Math.random() * Math.PI * 2;
        const d = Math.sqrt(Math.random()) * f.r;
        const r = 45 + Math.random() * 85;
        const x = Math.round(f.x + Math.cos(a) * d), y = Math.round(f.y + Math.sin(a) * d);
        if (clear.some(c => Math.hypot(c.x - x, c.y - y) < c.r + r)) continue;
        const roll = Math.random();
        const z: -1 | 0 | 1 = roll < 0.52 ? 0 : roll < 0.88 ? -1 : 1;
        const h = Math.round(z === 0 ? (Math.random() - 0.5) * r * 0.7 : z * (r + 110 + Math.random() * 340));
        if (list.some(o => Math.hypot(o.x - x, o.y - y, (o.h ?? 0) - h) < o.r + r + 90)) continue;

        const ast: Asteroid = { id: list.length, x, y, r: Math.round(r), z, h };
        if (z === 0 || Math.random() < 0.6) {
          ast.ore = pickOre(def.ores);
          ast.oreMax = Math.round(r * 0.35 * def.oreMult * (z === 0 ? 1 : 1.4));
          ast.oreLeft = ast.oreMax;
          // Una de cada tres rocas lleva además una veta de otro mineral de la zona
          const other = pickOre(def.ores);
          if (other !== ast.ore && Math.random() < 0.7) { ast.ore2 = other; ast.mix = 0.2 + Math.random() * 0.25; }
          // Las grandes necesitan más potencia que las pequeñas
          ast.mass = 0.8 + 0.45 * (r - 45) / 85;
        }
        list.push(ast);
        break;
      }
    }
  }
  return list;
}

function getZoneRoom(zoneId: string): Room {
  const id = roomIdOf(zoneId);
  if (rooms[id]) return rooms[id];

  const def = ZONES[zoneId];
  rooms[id] = {
    id, status: "playing", ownerId: "", name: zoneId, enforceBalance: false,
    worldSize: "online", worldW: def.size, worldH: def.size,
    players: {}, bullets: [], missiles: [], beams: [], empPulses: [], mines: [], flare: [],
    asteroids: createFields(def),
    winner: null, killFeed: [], timeLeft: 0, allowJoinMidGame: false,
    online: true, zoneId, pvp: !def.safe, wrecks: [], ticksSinceSnapshot: 0, nextPirateAt: 0,
  };
  return rooms[id];
}

module.exports = { ZONES, START_ZONE, getZoneRoom };
