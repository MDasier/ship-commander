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
  market: Record<string, number>; // multiplicador de lo que paga aquí la estación
  oreMult: number;
  pirates: boolean;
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
    ores: { ferrite: 8, cobalt: 1 },
    market: {},
    oreMult: 1,
    pirates: false,
  },
  rift: {
    size: 18000,
    safe: false,
    station: { x: 9800, y: 5200 },     // Last Light, el puesto de los Drifters
    gates: [{ x: 2600, y: 9000, to: "haven" }],
    fields: [
      { x: 5800, y: 6000, r: 1700, count: 24 },
      { x: 6200, y: 12600, r: 1800, count: 24 },
      { x: 11000, y: 9200, r: 2000, count: 28 },
      { x: 14200, y: 4200, r: 1700, count: 20 },
      { x: 14400, y: 14200, r: 1700, count: 20 },
    ],
    ores: { ferrite: 3, cobalt: 5, heliox: 2 },
    market: { ferrite: 1.35, cobalt: 1.1, heliox: 0.85, scrap: 1.2 },
    oreMult: 1.4,
    pirates: true,
  },
};

const roomIdOf = (zoneId: string): string => `online:${zoneId}`;

function pickOre(weights: Record<string, number>): string {
  const entries = Object.entries(weights);
  let roll = Math.random() * entries.reduce((s, [, w]) => s + w, 0);
  for (const [ore, w] of entries) { roll -= w; if (roll <= 0) return ore; }
  return entries[0][0];
}

// Asteroides agrupados en campos. Los sólidos (z=0) llevan mineral; el resto es
// decorado de fondo o cobertura. Se deja libre el entorno de estación y puertas.
function createFields(def: ZoneDef): Asteroid[] {
  const clear = [...def.gates.map(g => ({ x: g.x, y: g.y, r: 700 }))];
  if (def.station) clear.push({ ...def.station, r: 1000 });

  const list: Asteroid[] = [];
  for (const f of def.fields) {
    for (let i = 0; i < f.count; i++) {
      for (let attempt = 0; attempt < 20; attempt++) {
        const a = Math.random() * Math.PI * 2;
        const d = Math.sqrt(Math.random()) * f.r;
        const r = 45 + Math.random() * 85;
        const x = Math.round(f.x + Math.cos(a) * d), y = Math.round(f.y + Math.sin(a) * d);
        if (clear.some(c => Math.hypot(c.x - x, c.y - y) < c.r + r)) continue;
        if (list.some(o => Math.hypot(o.x - x, o.y - y) < o.r + r + 90)) continue;

        const roll = Math.random();
        const z: -1 | 0 | 1 = roll < 0.75 ? 0 : roll < 0.92 ? -1 : 1;
        const ast: Asteroid = { id: list.length, x, y, r: Math.round(r), z };
        if (z === 0) {
          ast.ore = pickOre(def.ores);
          ast.oreMax = Math.round(r * 0.35 * def.oreMult);
          ast.oreLeft = ast.oreMax;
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
