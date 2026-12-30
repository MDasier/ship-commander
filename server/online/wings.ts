// Compañeros contratados: pilotos de la IA que vuelan con quien los paga y cubren el rol
// que falte (tanque, daño o reparación). Permiten jugar la trinidad sin más gente.

const CFG = require("../config");
const { makeBot, fight, steerTo } = require("../ai/ai.ts");
const { applyShipStats } = require("../entities/player.ts");
const { notifyPlayer } = require("../net/broadcast.ts");
const { provoke } = require("./abilities.ts");

const ROLES: Record<string, { ship: string; name: string }> = {
  tank:   { ship: "gunship", name: "Bastion" },
  dps:    { ship: "fighter", name: "Vex" },
  healer: { ship: "medic",   name: "Halo" },
};

const wingsOf = (p: Player, room: Room): Player[] =>
  Object.values(room.players).filter(b => b.wingOf === p.id && !b.dead);

function hire(p: Player, room: Room, role: string): boolean {
  if (!Object.hasOwn(ROLES, role) || wingsOf(p, room).length >= CFG.ONLINE.MAX_WINGS) return false;
  const { ship, name } = ROLES[role];
  const b: Player = makeBot(room, ship);
  applyShipStats(b);                         // sin las rebajas de los bots enemigos
  b.name = name;
  b.team = "green";
  b.wingOf = p.id;
  b.role = role;
  b.threatMult = role === "tank" ? 6 : 1;
  b.maxSpeed = CFG.ONLINE.MAX_SPEED + 2;     // para no quedarse atrás
  if (role === "tank") { b.thrustVal = (b.thrustVal ?? 0) * 1.8; b.turnRateVal = (b.turnRateVal ?? 0) * 2; }
  b.brain = wingBrain;
  b.docked = true;
  b.x = p.x; b.y = p.y;
  return true;
}

function dismiss(p: Player, room: Room, id: string): void {
  if (room.players[id]?.wingOf === p.id) delete room.players[id];
}

// Al atracar esperan dentro, reparados; al salir aparecen alrededor de su jefe.
function setWingsDocked(p: Player, room: Room, docked: boolean): void {
  wingsOf(p, room).forEach((b, i) => {
    b.docked = docked;
    b.mineBeam = null;
    if (docked) { b.hp = b.maxHp; b.shield = b.maxShield; b.fuel = 100; b.flaresLeft = b.maxFlares; return; }
    placeWing(b, p, i);
  });
}

function placeWing(b: Player, p: Player, i: number): void {
  const a = p.angle + Math.PI + (i ? -0.7 : 0.7);
  b.x = p.x + Math.cos(a) * 170; b.y = p.y + Math.sin(a) * 170;
  b.vx = 0; b.vy = 0; b.angle = p.angle;
}

const hurt = (p: Player): number =>
  1 - (p.hp + (p.shield ?? 0) * 0.5) / (p.maxHp + (p.maxShield ?? 0) * 0.5);

function follow(b: Player, owner: Player, room: Room): void {
  const i = wingsOf(owner, room).indexOf(b);
  const a = owner.angle + Math.PI + (i ? -0.7 : 0.7);
  steerTo(b, owner.x + Math.cos(a) * 170 + (owner.vx || 0) * 12, owner.y + Math.sin(a) * 170 + (owner.vy || 0) * 12, owner);
}

function wingBrain(b: Player, room: Room): void {
  const owner = room.players[b.wingOf!];
  b.mining = false;
  if (!owner || owner.dead || owner.docked || b.empDisabled) { b.input = { inertiaDamp: true }; return; }
  b.fuel = 100;

  // Mecánicas del jefe: refugiarse de la nova y separarse de quien lleve la marca
  const hazards = room.hazards ?? [];
  const bubble = hazards.filter(h => h.kind === "bubble").sort((x, y) => Math.hypot(x.x - b.x, x.y - b.y) - Math.hypot(y.x - b.x, y.y - b.y))[0];
  if (bubble) { steerTo(b, bubble.x, bubble.y); return; }
  const mark = hazards.find(h => h.kind === "mark" && Math.hypot(h.x - b.x, h.y - b.y) < h.r + 120);
  if (mark) {
    const from = mark.target === b.id ? owner : mark;
    const a = Math.atan2(b.y - from.y, b.x - from.x);
    steerTo(b, b.x + Math.cos(a) * 500, b.y + Math.sin(a) * 500);
    return;
  }

  const foes = Object.values(room.players).filter(q => q.team !== b.team && !q.dead && !q.immune && Math.hypot(q.x - owner.x, q.y - owner.y) < 1500);
  const nearest = foes.sort((x, y) => Math.hypot(x.x - b.x, x.y - b.y) - Math.hypot(y.x - b.x, y.y - b.y))[0];

  if (b.role === "healer") {
    const patient = [owner, ...wingsOf(owner, room)].filter(q => q !== b && hurt(q) > 0.03).sort((x, y) => hurt(y) - hurt(x))[0];
    if (!patient) { follow(b, owner, room); return; }
    const d = Math.hypot(patient.x - b.x, patient.y - b.y);
    const ang = Math.atan2(patient.y - b.y, patient.x - b.x);
    b.input = { targetAngle: ang, thrust: d > 330, reverse: d < 140, inertiaDamp: true };
    b.mining = d < CFG.ONLINE.REPAIR_RANGE;
    return;
  }

  // Lejos del jefe, primero volver con él
  if (!nearest || Math.hypot(owner.x - b.x, owner.y - b.y) > 1700) { follow(b, owner, room); return; }
  if (b.role === "tank" && !(b.abilityCd! > 0) && Math.hypot(nearest.x - b.x, nearest.y - b.y) < 900) provoke(b, room);
  fight(b, nearest, room, Infinity);
}

// Limpia bajas y compañeros cuyo jefe ya no está.
function stepWings(room: Room): void {
  for (const b of Object.values(room.players)) {
    if (!b.wingOf) continue;
    const owner = room.players[b.wingOf];
    if (b.dead && !b.bountyPaid) { b.bountyPaid = true; if (owner) notifyPlayer(owner.id, "wing.lost", { name: b.name }); }
    if (!owner || (b.dead && b.deadAt && Date.now() - b.deadAt > 1500)) delete room.players[b.id];
  }
}

module.exports = { ROLES, wingsOf, hire, dismiss, setWingsDocked, placeWing, stepWings };
