// Exploración: señales ocultas por las zonas. El escáner [C] revela al piloto las que
// tiene cerca; hay que acercarse y aguantar unos segundos para descubrir qué son.

const CFG = require("../config");
const { FPS } = require("../constants.ts");
const { clients } = require("../state.ts") as { clients: Map<string, any> };
const { send, notifyPlayer } = require("../net/broadcast.ts");
const { ZONES } = require("./zones.ts");
const { addXp, addRep, cargoUsed } = require("./profile.ts");
const { advanceType } = require("./missions.ts");
const { addWreck } = require("./wrecks.ts");
const { spawnPirate } = require("./pirates.ts");

const LOGS = 8;       // entradas de la bitácora (textos log.0 … log.7 en el cliente)
const rnd = (a: number, b: number): number => Math.round(a + Math.random() * (b - a));

function spawnSignal(room: Room): void {
  const def = ZONES[room.zoneId!];
  const kinds = def.safe ? ["cache", "log"] : ["cache", "log", "log", "derelict", "ambush"];
  for (let i = 0; i < 20; i++) {
    const x = rnd(900, def.size - 900), y = rnd(900, def.size - 900);
    const clear = [...def.gates, def.station, def.lair].filter(Boolean) as Vec2[];
    if (clear.some(o => Math.hypot(o.x - x, o.y - y) < 1800)) continue;
    room.signals!.push({ id: Math.random().toString(36).slice(2, 9), x, y, kind: kinds[rnd(0, kinds.length - 1)] });
    return;
  }
}

function scan(p: Player, room: Room): void {
  if (Date.now() < (p.nextScanAt ?? 0)) return;
  p.nextScanAt = Date.now() + 2800;
  const known = (p.knownSignals ??= []);
  const fresh = (room.signals ?? []).filter(s =>
    !known.includes(s.id) && Math.hypot(s.x - p.x, s.y - p.y) < CFG.ONLINE.SCAN_RANGE);
  known.push(...fresh.map(s => s.id));
  if (fresh.length) notifyPlayer(p.id, "explore.found", { n: fresh.length });
}

function discover(p: Player, room: Room, s: Signal): void {
  const prof = p.online!;
  const ws = clients.get(p.id) ?? {};
  let credits = rnd(150, 350);

  if (s.kind === "cache") {
    credits = rnd(400, 800);
    const parts = Math.min(rnd(1, 3), (p.cargoMax ?? 0) - cargoUsed(p));
    if (parts > 0) prof.cargo.parts = (prof.cargo.parts ?? 0) + parts;
  }
  if (s.kind === "derelict") addWreck(room, s.x + 120, s.y + 60, "capital", { scrap: 24, parts: rnd(5, 9) }, false, 1, 0.8);
  if (s.kind === "ambush") {
    credits = rnd(500, 900);
    for (let i = 0; i < 2; i++) { const b = spawnPirate(room, "interceptor", { x: s.x + 500, y: s.y }); b.minion = true; }
  }
  if (s.kind === "log") {
    const left = Array.from({ length: LOGS }, (_, i) => i).filter(i => !prof.logs.includes(i));
    if (left.length) {
      const n = left[0];
      prof.logs.push(n);
      send(ws, { type: "banner", key: `log.${n}`, tone: "info" });
    }
  }

  prof.credits += credits;
  addXp(p, 80);
  addRep(p, "drifters", 12);
  advanceType(p, "explore");
  if (s.kind !== "log") send(ws, { type: "banner", key: `explore.${s.kind}`, vars: { n: credits }, tone: s.kind === "ambush" ? "danger" : "good" });
}

function stepExplore(room: Room): void {
  const want = ZONES[room.zoneId!].safe ? 2 : 5;
  room.signals ??= [];
  if (room.signals.length < want) spawnSignal(room);

  for (const p of Object.values(room.players)) {
    if (p.isBot || p.dead || p.docked || p.pilotingFor) continue;
    const s = room.signals.find(o => p.knownSignals?.includes(o.id) && Math.hypot(o.x - p.x, o.y - p.y) < CFG.ONLINE.SIGNAL_RANGE);
    p.probe = s ? (p.probe ?? 0) + 1 / (CFG.ONLINE.PROBE_SECONDS * FPS) : 0;
    if (s && p.probe >= 1) {
      p.probe = 0;
      room.signals = room.signals.filter(o => o !== s);
      discover(p, room, s);
    }
  }
}

const signalsFor = (p: Player, room: Room): Vec2[] =>
  (room.signals ?? []).filter(s => p.knownSignals?.includes(s.id)).map(s => ({ x: s.x, y: s.y }));

module.exports = { scan, stepExplore, signalsFor, LOGS };
