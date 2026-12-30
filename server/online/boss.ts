// Jefe del Veil: una nave capital con tres fases y mecánicas a las que hay que responder:
//   marca        el marcado se aleja de los demás antes de que estalle
//   canalización se cura mientras no reciba bastante daño; si se corta, queda expuesto
//   pilones      es inmune hasta que caen los tres
//   nova         golpea a todo el que no esté dentro de una burbuja
//   rayo         avisa con una franja roja; hay que salir de ella
// Si se queda sin rivales, se recompone.

const CFG = require("../config");
const { FPS } = require("../constants.ts");
const { makeBot } = require("../ai/ai.ts");
const { fireCapitalBeam } = require("../sim/weapons.ts");
const { broadcastRoom, notifyPlayer } = require("../net/broadcast.ts");
const { applyDamage, killPlayer } = require("../entities/player.ts");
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

// ── Mecánicas ────────────────────────────────────────────────

const banner = (room: Room, key: string, tone = "danger"): void => broadcastRoom(room, { type: "banner", key, tone });
const pylonsOf = (b: Player, room: Room): Player[] => Object.values(room.players).filter(p => p.pylonOf === b.id && !p.dead);

function raisePylons(b: Player, room: Room): void {
  for (let i = 0; i < 3; i++) {
    const p: Player = makeBot(room, "pylon");
    p.name = "PYLON";
    p.pylonOf = b.id;
    p.minion = true;
    p.fixedZ = true;
    p.maxHp = p.hp = CFG.ONLINE.BOSS.PYLON_HP;
    p.orbit = (i / 3) * Math.PI * 2;
    // Giran despacio alrededor del jefe
    p.brain = (me: Player, r: Room) => {
      const boss = r.players[me.pylonOf!];
      if (!boss) return;
      me.orbit! += 0.0035;
      me.x = boss.x + Math.cos(me.orbit!) * 460; me.y = boss.y + Math.sin(me.orbit!) * 460;
      me.vx = 0; me.vy = 0; me.input = {};
    };
    p.brain(p, room);
  }
  b.immune = true;
  banner(room, "boss.pylons");
}

// Lo que el jefe prepara ahora mismo. Devuelve true mientras dure.
function stepCast(b: Player, room: Room, rivals: Player[]): boolean {
  const B = CFG.ONLINE.BOSS, c = b.cast;
  if (!c) return false;
  c.t--;

  if (c.kind === "siphon") {
    b.hp = Math.min(b.maxHp, b.hp + b.maxHp * B.SIPHON_HEAL / FPS);
    if (c.left! <= 0) {
      b.cast = null;
      b.exposed = B.STUN * FPS;
      banner(room, "boss.broken", "good");
      return true;
    }
  }
  if (c.t > 0) return true;

  if (c.kind === "nova") {
    const bubbles = (room.hazards ?? []).filter(h => h.kind === "bubble");
    for (const q of rivals) {
      if (Math.hypot(q.x - b.x, q.y - b.y) > B.NOVA_RADIUS || bubbles.some(h => Math.hypot(q.x - h.x, q.y - h.y) < h.r)) continue;
      applyDamage(room, q, B.NOVA_DAMAGE, b, Math.atan2(b.y - q.y, b.x - q.x));
      if (q.hp <= 0) killPlayer(q, b, "beam", room);
    }
    room.hazards = (room.hazards ?? []).filter(h => h.kind !== "bubble");
    room.empPulses.push({ id: Date.now() + Math.random(), x: b.x, y: b.y, r: 1500, team: "red", life: 40, maxLife: 40, blast: true });
  }
  b.cast = null;
  return true;
}

function castNova(b: Player, room: Room): void {
  const B = CFG.ONLINE.BOSS;
  b.cast = { kind: "nova", t: B.NOVA_CAST * FPS, max: B.NOVA_CAST * FPS };
  const a = Math.random() * Math.PI * 2;
  room.hazards = [...(room.hazards ?? []), ...[0, 2.4].map(o => ({
    kind: "bubble" as const, r: B.BUBBLE_R, t: B.NOVA_CAST * FPS + 1, max: B.NOVA_CAST * FPS,
    x: b.x + Math.cos(a + o) * 620, y: b.y + Math.sin(a + o) * 620,
  }))];
  banner(room, "boss.nova");
}

// Las marcas siguen a su portador y al acabar dañan a todos los que haya alrededor.
function stepHazards(b: Player, room: Room, rivals: Player[]): void {
  const B = CFG.ONLINE.BOSS;
  room.hazards = (room.hazards ?? []).filter(h => {
    h.t--;
    if (h.kind !== "mark") return h.t > 0;
    const m = room.players[h.target!];
    if (!m || m.dead || m.docked) return false;
    h.x = m.x; h.y = m.y;
    if (h.t > 0) return true;
    for (const q of rivals) {
      // A solas, el marcado apenas lo nota; con gente cerca, lo sufren todos
      const others = rivals.filter(o => o !== m && Math.hypot(o.x - m.x, o.y - m.y) < B.MARK_RADIUS).length;
      if (Math.hypot(q.x - m.x, q.y - m.y) > B.MARK_RADIUS) continue;
      applyDamage(room, q, q === m && !others ? B.MARK_DAMAGE * 0.35 : B.MARK_DAMAGE, b, 0);
      if (q.hp <= 0) killPlayer(q, b, "mine", room);
    }
    room.empPulses.push({ id: Date.now() + Math.random(), x: m.x, y: m.y, r: B.MARK_RADIUS, team: "red", life: 20, maxLife: 20, blast: true });
    return false;
  });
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
    b.cast = null;
    b.immune = false;
    room.hazards = [];
    for (const p of pylonsOf(b, room)) delete room.players[p.id];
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
    b.windup = 0;
    b.cast = null;
    if (phase === 2) raisePylons(b, room);
    else banner(room, "boss.phase3");
    for (let i = 0; i < (phase === 3 ? 2 : 0); i++) {
      const add: Player = makeBot(room, i ? "interceptor" : "fighter");
      add.name = "HOLLOW GUARD"; add.minion = true;
      add.x = b.x + (i ? 260 : -260); add.y = b.y + 160;
      add.home = { ...b.home! };
      add.threat = { ...b.threat };       // van a por el mismo que el jefe
    }
  }

  // ── Mecánicas
  stepHazards(b, room, rivals);
  if (b.immune && !pylonsOf(b, room).length) {
    b.immune = false;
    b.exposed = CFG.ONLINE.BOSS.STUN * FPS;
    banner(room, "boss.pylonsDown", "good");
  }
  if ((b.exposed ?? 0) > 0) {            // expuesto: ni se mueve ni dispara
    b.exposed!--;
    b.input = { inertiaDamp: true };
    return;
  }
  if (stepCast(b, room, rivals)) {
    b.input = { inertiaDamp: true };
    return;
  }

  // ── Rayo cargado (fase 3): fija el rumbo, avisa y dispara por donde apuntaba
  if (b.windup) {
    b.input = { targetAngle: b.windupAngle, inertiaDamp: true };
    if (--b.windup === 0) fireCapitalBeam(b, room);
    return;
  }

  b.input = { targetAngle: Math.atan2(dy, dx), thrust: dist > 520, reverse: dist < 260, inertiaDamp: true };

  if (every(b, "mark", phase === 1 ? 17 : 21)) {
    const m = rivals[Math.floor(Math.random() * rivals.length)];
    room.hazards!.push({ kind: "mark", target: m.id, x: m.x, y: m.y, r: B.MARK_RADIUS, t: B.MARK_TIME * FPS, max: B.MARK_TIME * FPS });
    if (!m.isBot) notifyPlayer(m.id, "boss.marked");
  }
  if (phase !== 2 && b.hp < b.maxHp * 0.97 && every(b, "siphon", phase === 1 ? 26 : 34)) {
    b.cast = { kind: "siphon", t: B.SIPHON_CAST * FPS, max: B.SIPHON_CAST * FPS, left: B.SIPHON_BREAK };
    banner(room, "boss.siphon");
    return;
  }
  if (phase >= 2 && every(b, "nova", phase === 3 ? 27 : 24)) { castNova(b, room); return; }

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
  room.hazards = [];
  addWreck(room, b.x, b.y, "capital", { scrap: 20, parts: 12, heliox: 15 }, false, 1, 1);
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
  for (const p of Object.values(room.players)) if (p.pylonOf && (p.dead || b.dead)) delete room.players[p.id];
  if (b.dead && b.deadAt && now - b.deadAt > 1500) delete room.players[b.id];
}

module.exports = { stepBoss, bossOf };
