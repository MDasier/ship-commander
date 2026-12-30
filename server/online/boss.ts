// Jefe del Veil: una nave capital con tres fases. Avisa de sus ataques fuertes (windup)
// para que se puedan esquivar; si se queda sin rivales, se recompone.

const CFG = require("../config");
const { FPS } = require("../constants.ts");
const { makeBot } = require("../ai/ai.ts");
const { fireCapitalBeam } = require("../sim/weapons.ts");
const { broadcastRoom, notifyPlayer } = require("../net/broadcast.ts");
const { ZONES } = require("./zones.ts");
const { addXp, addRep } = require("./profile.ts");
const { advanceType } = require("./missions.ts");
const { addWreck } = require("./wrecks.ts");
const { members } = require("./groups.ts");

const NAME = "VARGA THE HOLLOW";

function spawnBoss(room: Room): void {
  const B = CFG.ONLINE.BOSS, lair = ZONES[room.zoneId!].lair as Vec2;
  const b: Player = makeBot(room, "capital");
  b.name = NAME;
  b.boss = true;
  b.brain = bossBrain;
  b.x = lair.x; b.y = lair.y;
  b.home = { ...lair };
  b.maxHp = b.hp = B.HP;
  b.maxShield = b.shield = B.SHIELD;
  b.shieldRegenPerTick = 0;
  b.thrustVal = 0.05;
  b.turnRateVal = 0.012;
  b.maxSpeed = 3;
  b.bossPhase = 1;
  b.bossClock = {};
}

const bossOf = (room: Room): Player | undefined => Object.values(room.players).find(p => p.boss);

// Cuenta atrás con nombre: devuelve true cada vez que se cumple y la rearma.
function every(b: Player, key: string, seconds: number): boolean {
  const c = b.bossClock!;
  c[key] = (c[key] ?? seconds * FPS * 0.6) - 1;
  if (c[key] > 0) return false;
  c[key] = seconds * FPS;
  return true;
}

function shoot(b: Player, room: Room, angle: number, speed: number, damage: number): void {
  room.bullets.push({
    x: b.x + Math.cos(angle) * 60, y: b.y + Math.sin(angle) * 60,
    vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
    team: "red", ownerId: b.id, damage,
  });
}

function bossBrain(b: Player, room: Room): void {
  const B = CFG.ONLINE.BOSS;
  const rivals = Object.values(room.players).filter(q =>
    q.team !== b.team && !q.dead && !q.pilotingFor && !q.docked && Math.hypot(q.x - b.home!.x, q.y - b.home!.y) < B.LEASH);

  if (!rivals.length) {
    b.input = { inertiaDamp: true };
    b.windup = 0;
    if (b.hp < b.maxHp && every(b, "reset", 12)) {
      b.hp = b.maxHp; b.shield = b.maxShield; b.bossPhase = 1; b.threat = {};
    }
    return;
  }

  const taunter = (b.tauntTicks ?? 0) > 0 ? rivals.find(q => q.id === b.tauntedBy) : null;
  const target = taunter ?? rivals.sort((x, y) => (b.threat?.[y.id] ?? 0) - (b.threat?.[x.id] ?? 0)
    || Math.hypot(x.x - b.x, x.y - b.y) - Math.hypot(y.x - b.x, y.y - b.y))[0];
  b.currentTargetId = target.id;
  const dx = target.x - b.x, dy = target.y - b.y, dist = Math.hypot(dx, dy);
  const lead = dist / B.BULLET_SPEED;
  const aim = Math.atan2(dy + target.vy * lead, dx + target.vx * lead);

  // ── Fases
  const frac = b.hp / b.maxHp;
  const phase = frac < 0.33 ? 3 : frac < 0.66 ? 2 : 1;
  if (phase > b.bossPhase!) {
    b.bossPhase = phase;
    broadcastRoom(room, { type: "banner", key: `boss.phase${phase}`, tone: "danger" });
    for (let i = 0; i < 2; i++) {
      const add: Player = makeBot(room, i ? "interceptor" : "fighter");
      add.name = "HOLLOW GUARD"; add.minion = true;
      add.x = b.x + (i ? 260 : -260); add.y = b.y + 160;
      add.home = { ...b.home! };
      add.threat = { ...b.threat };       // van a por el mismo que el jefe
    }
  }

  // ── Rayo cargado (fase 3): fija el rumbo, avisa y dispara por donde apuntaba
  if (b.windup) {
    b.input = { targetAngle: b.windupAngle, inertiaDamp: true };
    if (--b.windup === 0) fireCapitalBeam(b, room);
    return;
  }

  b.input = { targetAngle: Math.atan2(dy, dx), thrust: dist > 520, reverse: dist < 260, inertiaDamp: true };

  if (every(b, "volley", [1.5, 1.3, 1.1][phase - 1])) {
    const n = phase + 1;
    for (let i = 0; i < n; i++) shoot(b, room, aim + (i - (n - 1) / 2) * 0.12, B.BULLET_SPEED, B.BULLET_DAMAGE);
  }
  if (phase >= 2 && every(b, "ring", phase === 3 ? 4.5 : 6)) {
    const off = Math.random();
    for (let i = 0; i < 22; i++) shoot(b, room, ((i + off) / 22) * Math.PI * 2, B.BULLET_SPEED * 0.55, B.BULLET_DAMAGE * 0.7);
  }
  if (every(b, "missile", 7)) {
    room.missiles.push({
      id: Date.now() + Math.random(), x: b.x, y: b.y,
      vx: Math.cos(aim) * CFG.MISSILE_SPEED_INIT, vy: Math.sin(aim) * CFG.MISSILE_SPEED_INIT,
      team: "red", targetId: rivals[Math.floor(Math.random() * rivals.length)].id, ownerId: b.id, life: 150, torpedo: false,
    });
  }
  if (phase === 3 && every(b, "beam", 9)) { b.windup = Math.round(1.6 * FPS); b.windupAngle = b.angle; }
}

// Premio para todo el que haya peleado (daño o reparaciones) y su grupo, si están cerca.
function payBoss(b: Player, room: Room): void {
  const B = CFG.ONLINE.BOSS;
  const winners = new Set<Player>();
  for (const id of Object.keys(b.threat ?? {})) {
    const q = room.players[id];
    const human = q?.wingOf ? room.players[q.wingOf] : q;
    if (!human || human.isBot) continue;
    for (const m of [human, ...Object.values(room.players).filter(g => g.pilotingFor === human.id), ...members(human)] as Player[]) {
      if (m.roomId === room.id) winners.add(m);
    }
  }
  for (const p of winners) {
    p.online!.credits += B.CREDITS;
    addXp(p, B.XP);
    addRep(p, "watch", B.REP);
    advanceType(p, "boss");
    notifyPlayer(p.id, "boss.reward", { n: B.CREDITS });
  }
  addWreck(room, b.x, b.y, "capital", { scrap: 20, parts: 12, heliox: 15 });
  broadcastRoom(room, { type: "banner", key: "boss.down", tone: "good" });
}

function stepBoss(room: Room): void {
  if (!ZONES[room.zoneId!].lair) return;
  const now = Date.now(), b = bossOf(room);
  if (!b) {
    if (now >= (room.nextBossAt ?? 0)) spawnBoss(room);
    return;
  }
  if (b.dead && !b.bountyPaid) {
    b.bountyPaid = true;
    payBoss(b, room);
    room.nextBossAt = now + CFG.ONLINE.BOSS.RESPAWN_MS;
  }
  if (b.dead && b.deadAt && now - b.deadAt > 1500) delete room.players[b.id];
}

module.exports = { stepBoss, bossOf };
