// Modo Online: entrada al mundo, estación, saltos entre zonas, muerte y piratas.
// stepOnline corre una vez por tick tras la física común (sim/loop.ts).

const CFG = require("../config");
const { FPS } = require("../constants.ts");
const { clients } = require("../state.ts") as { clients: Map<string, any> };
const { send, notifyPlayer } = require("../net/broadcast.ts");
const { removeFromRoom } = require("../rooms/rooms.ts");
const { makeBot } = require("../ai/ai.ts");
const { ZONES, START_ZONE, getZoneRoom } = require("./zones.ts");
const { stepMining, regrowOre } = require("./mining.ts");
const { sendSnapshots } = require("./snapshot.ts");
const { crewOf, canBoard, board, unseat, shipmates } = require("./crew.ts");
const {
  ensureProfile, applyOnlineStats, upgradeLevel, upgradePrice, recoverPrice, repairPrice,
} = require("./profile.ts");

const hasHumans = (room: Room): boolean => Object.values(room.players).some(p => !p.isBot);

// ── Zonas ────────────────────────────────────────────────────

function enterZone(p: Player, zoneId: string, x: number, y: number): void {
  const def = ZONES[zoneId];
  const next: Room = getZoneRoom(zoneId);
  const from: Room | undefined = (Object.keys(ZONES).map(getZoneRoom) as Room[]).find(r => r.players[p.id]);
  const crew: Player[] = from ? crewOf(p, from) : [];

  for (const id of Object.keys(ZONES)) delete getZoneRoom(id).players[p.id];
  next.players[p.id] = p;
  p.roomId = next.id;
  p.team = "green";
  p.x = x; p.y = y;
  p.vx = 0; p.vy = 0;
  p.jumpTicks = 0;
  p.mineHeat = 0;
  p.mineBeam = null;

  const O = CFG.ONLINE;
  send(clients.get(p.id) ?? {}, {
    type: "zone",
    zone: { id: zoneId, safe: def.safe, station: def.station, gates: def.gates },
    world: { width: next.worldW, height: next.worldH },
    asteroids: next.asteroids,
    catalog: {
      ores: O.ORES, upgrades: O.UPGRADES, shipPrices: O.SHIP_PRICES,
      dockRange: O.DOCK_RANGE, gateRange: O.GATE_RANGE, jumpTicks: O.JUMP_TICKS,
      sweet: O.MINING_SWEET, repairPerHp: O.REPAIR_COST_PER_HP, recoverFraction: O.RECOVER_FRACTION,
    },
  });

  crew.forEach(g => enterZone(g, zoneId, x, y));   // la tripulación viaja con la nave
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
  p.angle = 0;
  p.input = {};
  applyOnlineStats(p);
  enterZone(p, START_ZONE, x, y);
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
  p.mining = false;
  p.mineBeam = null;
  p.jumpTicks = 0;
  prof.cargo = {};
  prof.credits -= Math.min(prof.credits, Math.ceil(p.maxHp * CFG.ONLINE.REPAIR_COST_PER_HP));

  const mounted = prof.upgrades[p.shipType];
  if (mounted && Object.keys(mounted).length) {
    // Si ya había mejoras sin recuperar, se queda el nivel más alto de cada una
    const lost = prof.lost[p.shipType] ?? {};
    for (const [id, lvl] of Object.entries(mounted) as Array<[string, number]>) lost[id] = Math.max(lost[id] ?? 0, lvl);
    prof.lost[p.shipType] = lost;
    delete prof.upgrades[p.shipType];
  }
}

// ── Piratas ──────────────────────────────────────────────────

function stepPirates(room: Room): void {
  const now = Date.now();
  let alive = 0;

  for (const b of Object.values(room.players)) {
    if (!b.isBot) continue;
    if (!b.dead) { alive++; continue; }
    if (!b.bountyPaid) {
      b.bountyPaid = true;
      const killer = b.killedBy ? room.players[b.killedBy] : null;
      if (killer?.online) {
        const team: Player[] = shipmates(killer, room);
        for (const mate of team) {
          mate.online!.credits += Math.ceil(CFG.ONLINE.PIRATE_BOUNTY / team.length);
          notifyPlayer(mate.id, team.length > 1 ? "online.bountyShared" : "online.bounty");
        }
      }
      room.nextPirateAt = now + CFG.ONLINE.PIRATE_RESPAWN_MS;
    }
    if (b.deadAt && now - b.deadAt > 1500) delete room.players[b.id];
  }

  if (alive >= CFG.ONLINE.PIRATES || now < (room.nextPirateAt ?? 0)) return;

  const bot: Player = makeBot(room, Math.random() < 0.6 ? "fighter" : "interceptor");
  bot.name = "PIRATE";
  // Nunca encima de una puerta: se podría morir nada más saltar
  const gates = ZONES[room.zoneId!].gates;
  const people = Object.values(room.players).filter(p => !p.isBot);
  for (let i = 0; i < 30; i++) {
    bot.x = room.worldW * (0.1 + Math.random() * 0.8);
    bot.y = room.worldH * (0.1 + Math.random() * 0.8);
    if ([...gates, ...people].every((o: Vec2) => Math.hypot(o.x - bot.x, o.y - bot.y) > 3000)) break;
  }
}

// ── Tick ─────────────────────────────────────────────────────

function capSpeed(p: Player): void {
  const max = CFG.SHIP_TYPES[p.shipType]?.onlineSpeed ?? CFG.ONLINE.MAX_SPEED;
  const v = Math.hypot(p.vx, p.vy);
  if (v > max) { p.vx *= max / v; p.vy *= max / v; }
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
    if (p.isBot) { capSpeed(p); continue; }
    if (p.dead) {
      if (!p.deathSettled) settleDeath(p);
      else if (Date.now() > (p.respawnReadyAt ?? 0)) spawnAtStation(p);
      continue;
    }
    if (p.pilotingFor) {
      // El piloto se ha desconectado: el tripulante vuelve a la estación
      if (!room.players[p.pilotingFor]) { spawnAtStation(p); notifyPlayer(p.id, "online.pilotLeft"); }
      continue;
    }
    if (p.docked) continue;
    capSpeed(p);
    stepMining(p, room);
    if (!p.dead) stepJump(p, room);
  }

  if (ZONES[room.zoneId!].pirates) stepPirates(room);
  regrowOre(room);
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

function pay(prof: OnlineProfile, price: number): boolean {
  if (price < 0 || prof.credits < price) return false;
  prof.credits -= price;
  return true;
}

function stationAction(p: Player, room: Room, msg: any): void {
  const O = CFG.ONLINE;
  const prof = ensureProfile(p);
  const id = String(msg.id ?? "");

  switch (msg.action) {
    case "undock":
      p.docked = false;
      p.cargoFullWarned = false;
      p.y += 170;
      crewOf(p, room).forEach((g: Player) => { g.docked = false; });
      return;

    case "board": {
      const pilot = Object.hasOwn(room.players, id) ? room.players[id] : undefined;
      if (!canBoard(p, pilot, room)) { notifyPlayer(p.id, "online.boardFailed"); return; }
      board(p, pilot, room);
      notifyPlayer(pilot!.id, "online.crewJoined");
      return;
    }

    case "kick": {
      const g = crewOf(p, room).find((c: Player) => c.id === id);
      if (g) { unseat(g, room); notifyPlayer(g.id, "online.kicked"); }
      return;
    }

    case "sell":
      for (const [ore, n] of Object.entries(prof.cargo) as Array<[string, number]>) prof.credits += n * (O.ORES[ore]?.price ?? 0);
      prof.cargo = {};
      return;

    case "repair":
      if (pay(prof, repairPrice(p))) p.hp = p.maxHp;
      return;

    case "buyShip":
      if (prof.owned.includes(id) || !Object.hasOwn(O.SHIP_PRICES, id)) return;
      if (pay(prof, O.SHIP_PRICES[id])) prof.owned.push(id);
      return;

    case "selectShip":
      // Con carga o daños no se cambia de nave: evitaría pagar la reparación
      if (!prof.owned.includes(id) || id === p.shipType) return;
      if (Object.keys(prof.cargo).length || repairPrice(p) > 0) { notifyPlayer(p.id, "online.swapBlocked"); return; }
      crewOf(p, room).forEach((g: Player) => { unseat(g, room); notifyPlayer(g.id, "online.kicked"); });
      prof.ship = id;
      p.shipType = id;
      applyOnlineStats(p);
      return;

    case "upgrade": {
      const up = Object.hasOwn(O.UPGRADES, id) ? O.UPGRADES[id] : null;
      const level = upgradeLevel(p, id);
      if (!up || level >= up.max || (up.ships && !up.ships.includes(p.shipType))) return;
      if (!pay(prof, upgradePrice(id, level))) return;
      (prof.upgrades[p.shipType] ??= {})[id] = level + 1;
      refit(p);
      return;
    }

    case "recover": {
      const lost = prof.lost[p.shipType];
      if (!lost || !pay(prof, recoverPrice(lost))) return;
      const mounted = (prof.upgrades[p.shipType] ??= {});
      for (const [u, lvl] of Object.entries(lost) as Array<[string, number]>) mounted[u] = Math.max(mounted[u] ?? 0, lvl);
      delete prof.lost[p.shipType];
      refit(p);
      return;
    }
  }
}

// Reaplica stats tras montar mejoras sin regalar la reparación del casco.
function refit(p: Player): void {
  const hp = p.hp;
  applyOnlineStats(p);
  p.hp = Math.min(hp, p.maxHp);
}

function interact(p: Player, room: Room): void {
  const def = ZONES[room.zoneId!];
  if (def.station && Math.hypot(def.station.x - p.x, def.station.y - p.y) < CFG.ONLINE.DOCK_RANGE) {
    p.docked = true;
    p.mining = false;
    p.mineBeam = null;
    p.x = def.station.x; p.y = def.station.y;
    p.vx = 0; p.vy = 0;
    p.fuel = 100;
    p.flaresLeft = p.maxFlares;
    crewOf(p, room).forEach((g: Player) => { g.docked = true; });
    return;
  }
  const atGate = def.gates.some((g: ZoneGate) => Math.hypot(g.x - p.x, g.y - p.y) < CFG.ONLINE.GATE_RANGE);
  if (atGate && !p.jumpTicks) p.jumpTicks = CFG.ONLINE.JUMP_TICKS;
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
    if (!room?.online) joinOnline(p);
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
    if (msg.action === "mine") p.mining = !!msg.on && !p.docked;
    else if (msg.action === "interact") { if (!p.docked) interact(p, room); }
    else if (p.docked) stationAction(p, room, msg);
    return true;
  }

  if (ROOM_ONLY.has(msg.type)) return true;
  if (p.docked && SHIP_CONTROLS.has(msg.type)) return true;
  if (msg.type === "shoot" && CFG.SHIP_TYPES[p.shipType]?.noGun) return true;
  return false;
}

module.exports = { hasHumans, stepOnline, broadcastOnline, handleOnlineMessage };
