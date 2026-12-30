// Habilidades de rol del modo Online (tecla especial): provocar con la Gunship y pulso
// de reparación con la Mender. La amenaza decide a quién atacan los enemigos (ai.ts).

const CFG = require("../config");
const { FPS } = require("../constants.ts");

function addThreat(bot: Player, id: string, amount: number): void {
  (bot.threat ??= {})[id] = (bot.threat[id] ?? 0) + amount;
}

const enemiesNear = (p: Player, room: Room, range: number): Player[] =>
  Object.values(room.players).filter(q => q.isBot && !q.dead && q.team !== p.team && Math.hypot(q.x - p.x, q.y - p.y) < range);

function pulse(p: Player, room: Room, r: number, heal: boolean): void {
  room.empPulses.push({
    id: Date.now() + Math.random(), x: p.x, y: p.y, r, team: p.team as Team,
    life: CFG.EMP_PULSE_LIFE, maxLife: CFG.EMP_PULSE_LIFE, kind: heal ? "heal" : "taunt",
  });
}

// Tanque: los enemigos cercanos van a por él y recibe la mitad de daño un rato.
function provoke(p: Player, room: Room): void {
  p.abilityCd = CFG.ONLINE.PROVOKE_COOLDOWN;
  p.guardTicks = CFG.ONLINE.PROVOKE_TICKS;
  for (const bot of enemiesNear(p, room, CFG.ONLINE.PROVOKE_RANGE)) {
    bot.tauntedBy = p.id;
    bot.tauntTicks = CFG.ONLINE.PROVOKE_TICKS;
    addThreat(bot, p.id, 200 * (p.threatMult ?? 1));
  }
  pulse(p, room, CFG.ONLINE.PROVOKE_RANGE, false);
}

// Reparar genera algo de amenaza: el sanador también corre peligro.
function heal(from: Player, target: Player, amount: number, room: Room): number {
  const hull = Math.min(amount, target.maxHp - target.hp);
  target.hp += hull;
  const shield = Math.min(amount - hull, (target.maxShield ?? 0) - (target.shield ?? 0));
  target.shield = (target.shield ?? 0) + shield;
  const done = hull + shield;
  if (done > 0) for (const bot of enemiesNear(target, room, 1500)) addThreat(bot, from.id, done * 0.4);
  return done;
}

const isAlly = (p: Player, q: Player): boolean => !q.dead && !q.docked && !q.pilotingFor && q.team === p.team;

function repairPulse(p: Player, room: Room): void {
  p.abilityCd = CFG.ONLINE.PULSE_COOLDOWN;
  for (const q of Object.values(room.players)) {
    if (isAlly(p, q) && Math.hypot(q.x - p.x, q.y - p.y) < CFG.ONLINE.PULSE_RANGE) {
      heal(p, q, CFG.ONLINE.PULSE_HEAL * (p.repairMult ?? 1), room);
    }
  }
  pulse(p, room, CFG.ONLINE.PULSE_RANGE, true);
}

const ABILITIES: Record<string, (p: Player, room: Room) => void> = { gunship: provoke, medic: repairPulse };

// Devuelve true si la nave tiene habilidad de rol (y por tanto el mensaje queda resuelto).
function useAbility(p: Player, room: Room): boolean {
  const use = ABILITIES[p.shipType];
  if (!use) return false;
  if (!((p.abilityCd ?? 0) > 0) && !p.empDisabled) use(p, room);
  return true;
}

function stepTimers(p: Player): void {
  if ((p.abilityCd ?? 0) > 0) p.abilityCd!--;
  if ((p.guardTicks ?? 0) > 0) p.guardTicks!--;
  if ((p.boostTicks ?? 0) > 0) p.boostTicks!--;
  if ((p.tauntTicks ?? 0) > 0) p.tauntTicks!--;
  if (p.threat && Math.random() < 1 / FPS) for (const id of Object.keys(p.threat)) p.threat[id] *= 0.95;
}

module.exports = { provoke, heal, isAlly, useAbility, stepTimers };
