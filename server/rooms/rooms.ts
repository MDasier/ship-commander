// Gestión de salas y de la tripulación (crew): alta/baja de salas, listado
// público, y vínculos piloto↔artillero. broadcast se requiere por namespace
// (no destructurado) porque rooms↔broadcast forman un ciclo: así la resolución
// ocurre en tiempo de llamada, no de carga.

const crypto = require("crypto");
const CFG = require("../config");
const { WORLD_PRESETS } = require("../constants.ts");
const { rooms } = require("../state.ts") as { rooms: Record<string, Room> };
const { createAsteroids } = require("../entities/spawn.ts");
const broadcast = require("../net/broadcast.ts");

// Desvincula a un artillero de su nave, liberando la plaza en el piloto.
function detachGunner(room: Room, gunner: Player): void {
  if (!gunner || !gunner.pilotingFor) return;
  const pilot = room.players[gunner.pilotingFor];
  if (pilot) {
    if (pilot.gunnerIds) {
      const idx = pilot.gunnerIds.indexOf(gunner.id);
      if (idx !== -1) pilot.gunnerIds[idx] = null;
    }
    if (pilot.gunnerId === gunner.id) pilot.gunnerId = null;
    if (pilot.turretAngles) delete pilot.turretAngles[gunner.id];
  }
  gunner.pilotingFor = null;
  gunner.turretIndex = undefined;
}

// Libera todas las plazas de una nave y desvincula a su tripulación
// (al destruirse la nave o al salir/desconectarse el piloto).
function clearCrewSeats(room: Room, pilot: Player): void {
  const crewIds = pilot.gunnerIds ? pilot.gunnerIds.filter(Boolean) : (pilot.gunnerId ? [pilot.gunnerId] : []);
  for (const gid of crewIds) {
    const g = room.players[gid as string];
    if (g) { g.pilotingFor = null; g.turretIndex = undefined; }
  }
  if (pilot.gunnerIds) pilot.gunnerIds = [null, null, null];
  pilot.gunnerId = null;
  if (pilot.turretAngles) pilot.turretAngles = {};
}

function createRoom(ownerId: string, ownerName: string): Room {
  const id     = crypto.randomUUID();
  const preset = WORLD_PRESETS.medium;
  const W = preset.w, H = preset.h;
  rooms[id] = {
    id,
    status: "waiting",
    ownerId,
    name: ownerName ? `Sala de ${ownerName}`.slice(0, 28) : "Nueva sala",
    enforceBalance: false,
    worldSize: "medium",
    worldW: W,
    worldH: H,
    players: {},
    bullets: [],
    missiles: [],
    beams: [],
    empPulses: [],
    mines: [],
    flare: [],
    asteroids: createAsteroids(preset.asteroids, W, H),
    winner:  null,
    killFeed: [],
    timeLeft: 0,
    allowJoinMidGame: true,
  };
  return rooms[id];
}

function joinRoom(player: Player, room: Room): void {
  player.roomId = room.id;
  room.players[player.id] = player;
  // Equipo por defecto al entrar: verde (co-op: todos juntos vs IA; PvP: arranca
  // en verde y puede cambiar). Antes quedaba null en PvP, así que el primer
  // "Cambiar equipo" hacía null→verde (sin cambio visible) y solo el segundo
  // clic cambiaba de verdad.
  player.team = "green";
}

function removeFromRoom(player: Player): void {
  if (!player.roomId) return;
  const room = rooms[player.roomId];
  if (!room) return;

  // Zona Online: es permanente y no tiene tripulación ni lobby al que avisar
  // (los tripulantes de una nave que se va los recoge stepOnline)
  if (room.online) {
    detachGunner(room, player);
    player.gunnerId = null;
    player.gunnerIds = undefined;
    player.ridingWith = null;
    player.sheltered = false;
    player.weaponsFree = false;
    player.profileSent = undefined;
    player.z = 0;
    player.pitch = 0;
    player.wanted = 0;
    player.groupId = null;
    player.groupInvite = null;
    player.threatMult = undefined;
    player.guardTicks = 0;
    player.boostTicks = 0;
    player.damageMult = undefined;     // los talentos solo cuentan en el Online
    player.missileMult = undefined;
    delete room.players[player.id];
    player.roomId = null;
    player.docked = false;
    player.mining = false;
    player.mineBeam = null;
    player.jumpTicks = 0;
    if (CFG.SHIP_TYPES[player.shipType]?.onlineOnly) player.shipType = "fighter";
    return;
  }

  // Limpiar vínculos de tripulación (artillero y/o piloto, Gunship y Capital)
  detachGunner(room, player);     // si era artillero, libera su plaza
  // Si pilotaba una nave con torretas y la partida está en curso, su tripulación
  // muere con la nave (desaparece al irse/desconectar el piloto) y debe elegir
  // nave para reaparecer (panel de muerte). En lobby solo se desvinculan.
  if (room.status === "playing") {
    const crewIds = player.gunnerIds ? player.gunnerIds.filter(Boolean) : (player.gunnerId ? [player.gunnerId] : []);
    for (const gid of crewIds) {
      const g = room.players[gid as string];
      if (g && !g.dead) {
        const now = Date.now();
        g.hp = 0; g.dead = true; g.deaths++; g.deadAt = now;
        g.respawnReadyAt = now + ((CFG.RESPAWN_DELAY ?? 5) * 1000);
      }
      broadcast.notifyPlayer(gid as string, "notice.carrierLost");
    }
  }
  clearCrewSeats(room, player);   // si pilotaba, desvincula a sus artilleros

  delete room.players[player.id];
  player.roomId = null;

  // Los bots NUNCA mantienen viva una sala: en cuanto no queda ningún jugador
  // real (humano), la sala se elimina (junto con los NPC que aún contenga). Si
  // contáramos a los bots, una co-op en solitario dejaría salas zombi al
  // desconectarse/refrescar el único humano.
  const humansLeft = Object.values(room.players).filter(p => !p.isBot).length;
  if (humansLeft === 0) {
    delete rooms[room.id];
  } else {
    broadcast.broadcastRoom(room, { type: "roomUpdate", room });
  }
}

function roomList(): any[] {
  return Object.values(rooms).filter(r => !r.solo && !r.online).map(r => ({
    id:               r.id,
    name:             r.name || "Nueva sala",
    players:          Object.keys(r.players).length,
    status:           r.status,
    allowJoinMidGame: r.allowJoinMidGame,
    enforceBalance:   r.enforceBalance,
    worldSize:        r.worldSize || "medium",
  }));
}

module.exports = {
  detachGunner,
  clearCrewSeats,
  createRoom,
  joinRoom,
  removeFromRoom,
  roomList,
};
