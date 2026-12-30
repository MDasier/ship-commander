// Estado que recibe cada piloto en el modo Online. A diferencia de las partidas
// normales (toda la sala a todos, 60/s), aquí cada uno recibe solo lo que tiene cerca,
// a menor frecuencia y con los campos que el cliente usa. Los asteroides se envían una
// vez al entrar en la zona y después solo los cambios de mineral.

const CFG = require("../config");
const { clients } = require("../state.ts") as { clients: Map<string, any> };
const { stationInfo } = require("./station.ts");
const { wreckLeft, hullLeft, bayLeft } = require("./wrecks.ts");
const { wingsOf } = require("./wings.ts");
const { members } = require("./groups.ts");
const { signalsFor } = require("./explore.ts");
const { marketFor } = require("./market.ts");

const PUBLIC_FIELDS = [
  "id", "name", "team", "dead", "hp", "maxHp", "shield", "maxShield", "fuel", "x", "y", "z", "vx", "vy", "vz", "pitch",
  "angle", "shipType", "radarSignature", "hitFlash", "shieldFlash", "shieldHitAngle", "beamHit",
  "beamCharge", "emp", "empDisabled", "isBot", "docked", "mineBeam", "jumpTicks",
  "kills", "deaths", "assists", "damageDealt",
  "wanted", "wingOf", "boss", "immune", "exposed", "cast", "bossPhase", "windup", "windupAngle", "guardTicks", "pilotingFor", "gunnerId", "gunnerIds", "turretAngle", "turretAngles",
] as const;

const OWN_FIELDS = [
  "missileCooldown", "maxMissiles", "flaresLeft", "maxFlares", "lockedOnMe", "lockedByMissile",
  "empCooldown", "mineCooldown", "cargoMax", "mineHeat", "mineCrack", "mineGoal", "mineSweet", "minePower", "mining", "mineLock", "weaponsFree", "abilityCd", "probe", "section",
] as const;

const round = (v: unknown): unknown =>
  typeof v === "number" && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v;

function pick(p: Player, fields: readonly string[], out: Record<string, unknown> = {}): Record<string, unknown> {
  for (const f of fields) {
    const v = (p as any)[f];
    if (v !== undefined && v !== null) out[f] = round(v);
  }
  return out;
}

// Compañeros contratados y resto del grupo, estén donde estén: marcos de vida del HUD.
function partyOf(me: Player, room: Room): unknown[] {
  return [...members(me).filter((m: Player) => m !== me), ...wingsOf(me, room)].map((m: Player) => ({
    id: m.id, name: m.name, dead: m.dead, hp: Math.ceil(m.hp), maxHp: m.maxHp,
    shield: Math.ceil(m.shield ?? 0), maxShield: m.maxShield ?? 0, away: m.roomId !== me.roomId,
  }));
}

function sendSnapshots(room: Room, step: number): void {
  const all = Object.values(room.players);
  const range = CFG.ONLINE.VIEW_RANGE;

  for (const me of all) {
    if (me.isBot) continue;
    const ws = clients.get(me.id);
    if (!ws || ws.readyState !== 1) continue;
    // Cliente que no da abasto: se salta este envío en vez de acumular memoria
    if (ws.bufferedAmount > 256 * 1024) continue;

    const near = <T extends Vec2>(list: T[]): T[] =>
      list.filter(o => Math.abs(o.x - me.x) < range && Math.abs(o.y - me.y) < range);

    const players: Record<string, unknown> = {};
    for (const p of near(all)) if (!p.docked || p === me) players[p.id] = pick(p, PUBLIC_FIELDS);
    players[me.id] = pick(me, OWN_FIELDS, pick(me, PUBLIC_FIELDS));
    const party = partyOf(me, room);
    if (party.length) (players[me.id] as any).party = party;

    const signals = signalsFor(me, room);
    if (signals.length) (players[me.id] as any).signals = signals;

    // El perfil (misiones, reputación, bodega…) solo viaja cuando cambia
    const profile = JSON.stringify({ type: "profile", online: me.online, market: marketFor(me, !!me.docked), station: me.docked ? stationInfo(me, room) : null });
    if (profile !== me.profileSent) {
      me.profileSent = profile;
      ws.send(profile);
    }

    ws.send(JSON.stringify({
      type: "state",
      step,                       // ticks de simulación entre envíos (para interpolar)
      players,
      bullets: near(room.bullets).map(b => ({ x: round(b.x), y: round(b.y), z: round(b.z ?? room.players[b.ownerId]?.z ?? 0), vx: round(b.vx), vy: round(b.vy), vz: round(b.vz ?? 0), team: b.team })),
      missiles: near(room.missiles),
      beams: room.beams.filter(b => Math.hypot(b.x1 - me.x, b.y1 - me.y) < range),
      empPulses: near(room.empPulses),
      mines: near(room.mines),
      flare: near(room.flare),
      wrecks: near(room.wrecks ?? []).map(w => ({ id: w.id, x: w.x, y: w.y, z: w.z ?? 0, angle: round(w.angle), shipType: w.shipType, left: wreckLeft(w), hull: hullLeft(w), bay: bayLeft(w), core: w.core ? { kind: w.core.kind, tier: w.core.tier, f: round(w.core.work / CFG.ONLINE.MODULES.CORE_WORK) } : null })),
      event: room.event ? { kind: room.event.kind, x: round(room.event.x), y: round(room.event.y) } : null,
      hazards: room.hazards ?? [],
      killFeed: room.killFeed,
      mineMax: CFG.MINE_MAX_ACTIVE,
      winner: null,
      timeLeft: null,
    }));
  }
}

module.exports = { sendSnapshots };
