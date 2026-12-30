// Tripulación en el modo Online: subir a la nave de otro piloto y ocupar una torreta.
// Usa los mismos vínculos piloto↔artillero que el co-op (pilotingFor, gunnerId,
// gunnerIds), así que el disparo, la puntería y el dibujo de torretas son los de siempre.
// Se sube y se elige nave en la estación; bajar se puede en cualquier momento.

const CFG = require("../config");
const { detachGunner } = require("../rooms/rooms.ts");
const { applyOnlineStats } = require("./profile.ts");

// Plazas de torreta de cada tipo de nave.
const seatCount = (shipType: string): number =>
  shipType === "gunship" ? 1 : shipType === "capital" ? 3 : 0;

function crewOf(pilot: Player, room: Room): Player[] {
  const ids = pilot.shipType === "capital" ? (pilot.gunnerIds ?? []) : [pilot.gunnerId];
  return ids.map(id => (id ? room.players[id] : null)).filter((g): g is Player => !!g);
}

const freeSeats = (pilot: Player, room: Room): number =>
  seatCount(pilot.shipType) - crewOf(pilot, room).length;

function canBoard(p: Player, pilot: Player | undefined, room: Room): boolean {
  return !!pilot && pilot !== p && !pilot.isBot && !!pilot.docked && !!p.docked &&
    !pilot.pilotingFor && !p.pilotingFor && crewOf(p, room).length === 0 && freeSeats(pilot, room) > 0;
}

function board(p: Player, pilot: Player, room: Room): void {
  if (pilot.shipType === "capital") {
    pilot.gunnerIds ??= [null, null, null];
    const slot = pilot.gunnerIds.findIndex(id => !id || !room.players[id]);
    pilot.gunnerIds[slot] = p.id;
    pilot.turretAngles ??= {};
    p.turretIndex = slot;
  } else {
    pilot.gunnerId = p.id;
  }
  p.pilotingFor = pilot.id;
  p.ridingWith = pilot.id;
  // La nave propia se queda aparcada: se recuerda su casco para no regalar la reparación
  p.parkedHp = p.hp;
  p.hp = 1; p.maxHp = 1;
  p.shield = 0; p.maxShield = 0;
  p.maxMissiles = CFG.GUNNER_MISSILES;
  p.missileCooldownBase = CFG.GUNNER_MISSILE_COOLDOWN;
  p.missileCooldown = 0;
  p.turretCooldown = 0;
}

// Baja de la torreta estando en la estación y vuelve a su propia nave.
function unseat(p: Player, room: Room): void {
  detachGunner(room, p);
  p.ridingWith = null;
  applyOnlineStats(p);
  p.hp = Math.min(p.parkedHp ?? p.maxHp, p.maxHp);
}

// Quienes comparten nave con `p` (él incluido): entre ellos se reparte la recompensa.
function shipmates(p: Player, room: Room): Player[] {
  const pilot = p.pilotingFor ? room.players[p.pilotingFor] : p;
  return pilot ? [pilot, ...crewOf(pilot, room)] : [p];
}

// Para la interfaz de la estación: mi tripulación, con quién voy y naves con plaza libre.
function crewInfo(p: Player, room: Room): Record<string, unknown> {
  const pilot = p.pilotingFor ? room.players[p.pilotingFor] : null;
  return {
    seats: seatCount(p.shipType),
    crew: pilot ? [] : crewOf(p, room).map(g => ({ id: g.id, name: g.name })),
    pilot: pilot ? { name: pilot.name, shipType: pilot.shipType } : null,
    boardable: Object.values(room.players)
      .filter(o => canBoard(p, o, room))
      .map(o => ({ id: o.id, name: o.name, shipType: o.shipType, free: freeSeats(o, room) })),
  };
}

module.exports = { crewOf, canBoard, board, unseat, shipmates, crewInfo };
