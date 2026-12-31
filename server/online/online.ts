// Modo Online: entrada al mundo, saltos entre zonas, muerte y mensajes del cliente.
// Lo que se hace atracado está en station.ts y los enemigos en pirates.ts.
// stepOnline corre una vez por tick tras la física común (sim/loop.ts).

const CFG = require("../config");
const { FPS } = require("../constants.ts");
const { clients } = require("../state.ts") as { clients: Map<string, any> };
const { send, notifyPlayer } = require("../net/broadcast.ts");
const { removeFromRoom } = require("../rooms/rooms.ts");
const { ZONES, START_ZONE, getZoneRoom } = require("./zones.ts");
const { stepTool, regrowOre } = require("./tools.ts");
const { wreckShip, stepWrecks } = require("./wrecks.ts");
const { judgeKill, stepLaw, settleFine } = require("./law.ts");
const { sendSnapshots } = require("./snapshot.ts");
const { crewOf, unseat } = require("./crew.ts");
const { wingsOf, setWingsDocked, placeWing, stepWings } = require("./wings.ts");
const { useAbility, stepTimers } = require("./abilities.ts");
const { stepBoss } = require("./boss.ts");
const { scan, stepExplore } = require("./explore.ts");
const { stepEvents } = require("./events.ts");
const { stepMarket, inspect } = require("./market.ts");
const { stepJobs } = require("./refinery.ts");
const { loseModules } = require("./modules.ts");
const { stepAltitude } = require("./altitude.ts");
const { flightAssist } = require("./assist.ts");
const groups = require("./groups.ts");
const { stepPirates } = require("./pirates.ts");
const { stationAction } = require("./station.ts");
const { onCargoLost } = require("./missions.ts");
const { FACTIONS, RANKS, TALENTS, xpToNext, MAX_LEVEL } = require("./catalog.ts");
const accounts = require("../auth/accounts.ts");
const { ensureProfile, restoreProfile, applyOnlineStats, talentBonus } = require("./profile.ts");

const hasHumans = (room: Room): boolean => Object.values(room.players).some(p => !p.isBot);

// ── Zonas ────────────────────────────────────────────────────

function enterZone(p: Player, zoneId: string, x: number, y: number): void {
  const def = ZONES[zoneId];
  const next: Room = getZoneRoom(zoneId);
  const from: Room | undefined = (Object.keys(ZONES).map(getZoneRoom) as Room[]).find(r => r.players[p.id]);
  const crew: Player[] = from ? crewOf(p, from) : [];
  const wings: Player[] = from ? wingsOf(p, from) : [];

  for (const id of Object.keys(ZONES)) delete getZoneRoom(id).players[p.id];
  next.players[p.id] = p;
  p.roomId = next.id;
  p.team = "green";
  p.x = x; p.y = y;
  p.vx = 0; p.vy = 0;
  p.z = 0; p.vz = 0; p.pitch = 0;
  p.jumpTicks = 0;
  p.mineHeat = 0;
  p.mineBeam = null;
  p.mining = false;
  p.probe = 0;
  p.profileSent = undefined;          // el cliente parte de cero en cada zona

  const O = CFG.ONLINE;
  send(clients.get(p.id) ?? {}, {
    type: "zone",
    zone: { id: zoneId, safe: def.safe, ores: Object.keys(def.ores), station: def.station, lair: def.lair ?? null, gates: def.gates.map((g: ZoneGate) => ({ ...g, min: ZONES[g.to].minLevel ?? 1 })) },
    world: { width: next.worldW, height: next.worldH },
    asteroids: next.asteroids,
    catalog: {
      ores: O.ORES, upgrades: O.UPGRADES, shipPrices: O.SHIP_PRICES,
      dockRange: O.DOCK_RANGE, gateRange: O.GATE_RANGE, jumpTicks: O.JUMP_TICKS,
      safeRadius: O.SAFE_RADIUS, bulletSpeed: CFG.BULLET_SPEED, turretSpeed: CFG.TURRET_BULLET_SPEED,
      factions: FACTIONS, ranks: RANKS, talents: TALENTS, maxLevel: MAX_LEVEL,
      xpToNext: Array.from({ length: MAX_LEVEL + 1 }, (_, l) => xpToNext(l)),
    },
  });

  crew.forEach(g => enterZone(g, zoneId, x, y));   // la tripulación viaja con la nave
  wings.forEach((b, i) => {
    delete from!.players[b.id];
    next.players[b.id] = b;
    b.roomId = next.id;
    b.docked = p.docked;
    placeWing(b, p, i);
  });
}

// Deja al piloto atracado en la estación con la nave activa a punto.
function spawnAtStation(p: Player): void {
  const { x, y } = ZONES[START_ZONE].station;
  p.shipType = ensureProfile(p).ship;
  p.pilotingFor = null;
  p.ridingWith = null;
  p.dead = false;
  p.deadAt = null;
  p.docked = true;
  p.mining = false;
  p.deathSettled = false;
  p.wanted = p.online!.wanted;
  p.angle = 0;
  p.input = {};
  applyOnlineStats(p);
  enterZone(p, START_ZONE, x, y);
}

// Entrada con cuenta: antes de aparecer hay que tener su partida cargada.
async function openAndJoin(p: Player): Promise<void> {
  if (p.joining) return;
  p.joining = true;
  try {
    await accounts.open(p, restoreProfile, (old: Player) => {
      notifyPlayer(old.id, "account.elsewhere");
      removeFromRoom(old);
      clients.get(old.id)?.close(4001);
    });
    if (clients.has(p.id)) joinOnline(p);
  } catch (e: any) {
    console.warn(`No se ha podido cargar una partida: ${e?.message}`);
    notifyPlayer(p.id, "account.loadError");
  } finally {
    p.joining = false;
  }
}

function joinOnline(p: Player): void {
  if (p.roomId) removeFromRoom(p);
  p.pilotingFor = null;
  p.kills = 0; p.deaths = 0; p.assists = 0; p.damageDealt = 0;
  spawnAtStation(p);
}

// ── Muerte: se pierde la carga, se cobra la reparación y las mejoras de esa nave
//    quedan pendientes de recuperar (pago opcional en la estación).
function settleDeath(p: Player): void {
  const prof = ensureProfile(p);
  p.deathSettled = true;
  p.respawnReadyAt = Date.now() + CFG.ONLINE.RESPAWN_MS;
  // Tripulante: la nave perdida no era suya, así que no paga ni pierde nada
  if (p.ridingWith) { notifyPlayer(p.id, "online.crewShipLost"); return; }
  const room = getZoneRoom(p.roomId!.split(":")[1]);
  judgeKill(p, room);
  wreckShip(p, room, prof.cargo);
  p.mining = false;
  p.mineBeam = null;
  p.jumpTicks = 0;
  prof.cargo = {};
  onCargoLost(p);
  prof.credits -= Math.min(prof.credits, Math.ceil(p.maxHp * CFG.ONLINE.REPAIR_COST_PER_HP));

  loseModules(p);
  const mounted = prof.upgrades[p.shipType];
  if (mounted && Object.keys(mounted).length) {
    // Si ya había mejoras sin recuperar, se queda el nivel más alto de cada una
    const lost = prof.lost[p.shipType] ?? {};
    for (const [id, lvl] of Object.entries(mounted) as Array<[string, number]>) lost[id] = Math.max(lost[id] ?? 0, lvl);
    prof.lost[p.shipType] = lost;
    delete prof.upgrades[p.shipType];
  }
}

// ── Tick ─────────────────────────────────────────────────────

function capSpeed(p: Player): void {
  const max = p.maxSpeed ?? CFG.ONLINE.MAX_SPEED;
  const v = Math.hypot(p.vx, p.vy);
  if (v > max) { p.vx *= max / v; p.vy *= max / v; }
}

// Alrededor de una estación nadie puede dañar ni ser dañado.
function inSafeRadius(p: Player, room: Room): boolean {
  const st = ZONES[room.zoneId!].station;
  return !!st && Math.hypot(st.x - p.x, st.y - p.y) < CFG.ONLINE.SAFE_RADIUS;
}

// Talento "selfRepair": el casco se recompone solo tras un rato sin recibir daño.
function selfRepair(p: Player): void {
  const rate = talentBonus(p, "selfRepair");
  if (rate > 0 && p.hp < p.maxHp && (p.shieldHitTimer ?? 0) > 5 * FPS - 1 && (p.shield ?? 0) >= (p.maxShield ?? 0)) {
    p.hp = Math.min(p.maxHp, p.hp + p.maxHp * rate / FPS);
  }
}

function stepJump(p: Player, room: Room): void {
  if (!p.jumpTicks) return;
  const gate: ZoneGate | undefined = ZONES[room.zoneId!].gates
    .find((g: ZoneGate) => Math.hypot(g.x - p.x, g.y - p.y) < CFG.ONLINE.GATE_RANGE);
  if (!gate) { p.jumpTicks = 0; notifyPlayer(p.id, "online.jumpCancelled"); return; }
  if (--p.jumpTicks > 0) return;

  // Se aparece junto a la puerta de vuelta, mirando hacia el centro de la zona
  const back: ZoneGate = ZONES[gate.to].gates.find((g: ZoneGate) => g.to === room.zoneId);
  const mid = ZONES[gate.to].size / 2;
  const ang = Math.atan2(mid - back.y, mid - back.x);
  p.angle = ang;
  enterZone(p, gate.to, back.x + Math.cos(ang) * 60, back.y + Math.sin(ang) * 60);
}

function stepOnline(room: Room): void {
  for (const p of Object.values(room.players)) {
    if (!room.players[p.id]) continue;       // acaba de saltar con su piloto en este mismo tick
    if (!p.docked) stepTimers(p);
    // La guarida del jefe es suya: los piratas corrientes no se meten en esa pelea
    const lair = ZONES[room.zoneId!].lair;
    p.inLair = !!lair && Math.hypot(lair.x - p.x, lair.y - p.y) < CFG.ONLINE.BOSS.LEASH;
    if (!p.dead && !p.docked && !p.pilotingFor) stepAltitude(p, room);
    if (p.isBot) {
      capSpeed(p);
      if (p.wingOf && !p.dead && !p.docked) stepTool(p, room);
      continue;
    }
    if (p.dead) {
      if (!p.deathSettled) settleDeath(p);
      else if (Date.now() > (p.respawnReadyAt ?? 0)) spawnAtStation(p);
      continue;
    }
    stepJobs(p);
    if (p.pilotingFor) {
      // El piloto se ha desconectado: el tripulante vuelve a la estación
      p.z = room.players[p.pilotingFor]?.z;
      if (!room.players[p.pilotingFor]) { spawnAtStation(p); notifyPlayer(p.id, "online.pilotLeft"); }
      continue;
    }
    if (p.docked) continue;
    capSpeed(p);
    flightAssist(p, room);
    p.sheltered = inSafeRadius(p, room);
    selfRepair(p);
    stepTool(p, room);
    stepLaw(p);
    if (!p.dead) stepJump(p, room);
  }

  stepPirates(room);
  stepWings(room);
  stepBoss(room);
  stepExplore(room);
  stepEvents(room);
  stepMarket();
  regrowOre(room);
  stepWrecks(room);
  if (room.killFeed.length) room.killFeed = room.killFeed.filter(k => Date.now() - k.time < 8000);
}

// Envía el estado cada SNAPSHOT_TICKS ticks. `broadcast` es false en los ticks de
// recuperación del loop: esos solo cuentan para el siguiente envío.
function broadcastOnline(room: Room, broadcast: boolean): void {
  room.ticksSinceSnapshot = (room.ticksSinceSnapshot ?? 0) + 1;
  if (!broadcast || room.ticksSinceSnapshot < CFG.ONLINE.SNAPSHOT_TICKS) return;
  sendSnapshots(room, room.ticksSinceSnapshot);
  room.ticksSinceSnapshot = 0;
}

// ── Mensajes ─────────────────────────────────────────────────

function interact(p: Player, room: Room): void {
  const def = ZONES[room.zoneId!];
  if (def.station && Math.hypot(def.station.x - p.x, def.station.y - p.y) < CFG.ONLINE.DOCK_RANGE) {
    if (def.safe && !settleFine(p)) return;
    p.docked = true;
    p.mining = false;
    p.mineBeam = null;
    p.x = def.station.x; p.y = def.station.y;
    p.vx = 0; p.vy = 0;
    p.z = 0; p.vz = 0; p.pitch = 0;
    p.fuel = 100;
    p.flaresLeft = p.maxFlares;
    inspect(p, room.zoneId!);
    crewOf(p, room).forEach((g: Player) => { g.docked = true; });
    setWingsDocked(p, room, true);
    return;
  }
  const gate: ZoneGate | undefined = def.gates.find((g: ZoneGate) => Math.hypot(g.x - p.x, g.y - p.y) < CFG.ONLINE.GATE_RANGE);
  const minLevel = gate ? ZONES[gate.to].minLevel ?? 1 : 1;
  if (p.online!.level < minLevel) { notifyPlayer(p.id, "online.gateLocked", { n: minLevel }); return; }
  if (gate && !p.jumpTicks) p.jumpTicks = CFG.ONLINE.JUMP_TICKS;
}

// Dejar la nave de otro. En la estación se vuelve a la nave propia; en vuelo, una
// cápsula lleva al tripulante de vuelta a la estación.
function leaveCrew(p: Player, room: Room): void {
  if (!p.pilotingFor) return;
  const docked = p.docked;
  unseat(p, room);
  if (docked) return;
  const hp = p.hp;
  spawnAtStation(p);
  p.hp = hp;
}

// Mensajes de sala que no aplican en el mundo abierto (equipos, reaparición, naves…)
const ROOM_ONLY = new Set([
  "ready", "switchTeam", "selectShip", "boardShip", "leaveShip", "respawn", "restartGame", "suicide",
  "toggleMidGameJoin", "toggleCoop", "setWorldSize", "setRoomName", "toggleEnforceBalance",
  "createRoom", "joinRoom", "startSolo",
]);
const SHIP_CONTROLS = new Set(["shoot", "missile", "flare", "special", "beamCharge", "selfDestruct"]);

// Devuelve true si el mensaje queda resuelto (o descartado) aquí.
function handleOnlineMessage(p: Player, room: Room | undefined, msg: any): boolean {
  if (msg.type === "joinOnline") {
    if (room?.online) return true;
    if (accounts.hasAccount(p)) void openAndJoin(p);
    else joinOnline(p);
    return true;
  }
  if (!room?.online) return msg.type === "online";

  if (p.pilotingFor && !p.dead) {
    // Tripulante: solo apunta, dispara la torreta o se baja (Supr = "suicide" en co-op)
    if (msg.type === "suicide" || (msg.type === "online" && msg.action === "leaveCrew")) { leaveCrew(p, room); return true; }
    if (["online", "flare", "special", "selfDestruct"].includes(msg.type) || ROOM_ONLY.has(msg.type)) return true;
    return !!p.docked && SHIP_CONTROLS.has(msg.type);
  }

  if (msg.type === "online") {
    if (p.dead) return true;
    if (msg.action === "groupInvite") groups.invite(p, String(msg.id));
    else if (msg.action === "groupAccept") groups.accept(p);
    else if (msg.action === "groupLeave") groups.leave(p);
    else if (msg.action === "mine") p.mining = !!msg.on && !p.docked;
    else if (msg.action === "section") { if (Object.hasOwn(CFG.ONLINE.SECTIONS, String(msg.id))) p.section = String(msg.id); }
    else if (msg.action === "power") p.minePower = Math.max(0.05, Math.min(1, Number(msg.value) || CFG.ONLINE.MINING_POWER));
    else if (msg.action === "scan") { if (!p.docked) scan(p, room); }
    else if (msg.action === "weapons") p.weaponsFree = !!msg.on;
    else if (msg.action === "interact") { if (!p.docked) interact(p, room); }
    else if (p.docked) stationAction(p, room, msg);
    return true;
  }

  if (ROOM_ONLY.has(msg.type)) return true;
  if (p.docked && SHIP_CONTROLS.has(msg.type)) return true;
  if (msg.type === "special" && useAbility(p, room)) return true;
  if (msg.type === "shoot" && CFG.SHIP_TYPES[p.shipType]?.noGun) return true;
  return false;
}

module.exports = { hasHumans, stepOnline, broadcastOnline, handleOnlineMessage };
