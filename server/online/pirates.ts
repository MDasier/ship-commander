// Enemigos del modo Online: población de piratas de cada zona, objetivos de las misiones
// de caza y reparto de la recompensa cuando caen.

const CFG = require("../config");
const { notifyPlayer } = require("../net/broadcast.ts");
const { makeBot } = require("../ai/ai.ts");
const { ZONES } = require("./zones.ts");
const { shipmates } = require("./crew.ts");
const { addXp } = require("./profile.ts");
const { onKill, advance } = require("./missions.ts");
const { wreckShip } = require("./wrecks.ts");
const { members } = require("./groups.ts");

function spawnPirate(room: Room, shipType: string, at?: Vec2): Player {
  const bot: Player = makeBot(room, shipType);
  bot.name = "PIRATE";
  if (at) {
    bot.x = at.x + (Math.random() - 0.5) * 300;
    bot.y = at.y + (Math.random() - 0.5) * 300;
    bot.home = { x: at.x, y: at.y };
    return bot;
  }
  // Nunca encima de una puerta, de la estación ni de un piloto
  const def = ZONES[room.zoneId!];
  const avoid: Vec2[] = [...def.gates, ...(def.station ? [def.station] : []), ...Object.values(room.players).filter(p => !p.isBot)];
  for (let i = 0; i < 30; i++) {
    bot.x = room.worldW * (0.1 + Math.random() * 0.8);
    bot.y = room.worldH * (0.1 + Math.random() * 0.8);
    if (avoid.every(o => Math.hypot(o.x - bot.x, o.y - bot.y) > 3000)) break;
  }
  return bot;
}

// Objetivo con nombre de una misión: más duro que un pirata corriente y con guarida fija.
function spawnTarget(room: Room, m: Mission): void {
  const bot = spawnPirate(room, ["fighter", "bomber", "gunship"][m.tier - 1], { x: m.x!, y: m.y! });
  bot.name = m.target!;
  bot.missionId = m.id;
  bot.maxHp = Math.round(bot.maxHp * 2);
  bot.hp = bot.maxHp;
  bot.maxShield = Math.round((bot.maxShield ?? 0) * 1.8);
  bot.shield = bot.maxShield;
  bot.thrustVal = (bot.thrustVal ?? 0) * 1.4;
}

// Asalto a una guarida: cada oleada sale cuando cae la anterior y es algo mayor.
function nextWave(p: Player, room: Room, m: Mission): void {
  if (m.wave) advance(p, m);
  if (m.have >= m.need) return;
  m.wave = (m.wave ?? 0) + 1;
  const ships = ["fighter", "interceptor", "fighter", "bomber", "fighter", "gunship"].slice(0, 1 + m.wave + (m.tier - 1));
  for (const s of ships) {
    const b = spawnPirate(room, s, { x: m.x!, y: m.y! });
    b.missionId = m.id;
  }
  notifyPlayer(p.id, "mission.wave", { n: m.wave, total: m.need });
}

// Reparte recompensa, experiencia y progreso de misión entre quienes iban en la nave.
function payKill(bot: Player, room: Room): void {
  let killer: Player | null = bot.killedBy ? room.players[bot.killedBy] : null;
  if (killer?.wingOf) killer = room.players[killer.wingOf];      // lo que cae a manos de un contratado es del jefe
  if (!killer?.online) return;
  // La nave que lo derribó y el resto del grupo que esté por la zona
  const team = [...new Set((members(killer) as Player[])
    .filter(m => m.roomId === room.id && !m.dead && Math.hypot(m.x - bot.x, m.y - bot.y) < CFG.ONLINE.SHARE_RANGE || m === killer)
    .flatMap(m => shipmates(m, room) as Player[]))];
  const bounty = Math.ceil(CFG.ONLINE.PIRATE_BOUNTY * (bot.bountyMult ?? 1) / team.length);
  for (const mate of team) {
    mate.online!.credits += bounty;
    addXp(mate, CFG.ONLINE.PIRATE_XP);
    notifyPlayer(mate.id, team.length > 1 ? "online.bountyShared" : "online.bounty", { n: bounty });
    onKill(mate, bot, room.zoneId!);
  }
}

function stepPirates(room: Room): void {
  const now = Date.now();
  const def = ZONES[room.zoneId!];
  let patrol = 0;
  const alive = new Set<string>();

  for (const b of Object.values(room.players)) {
    if (!b.isBot || b.wingOf || b.boss || b.civilian || b.pylonOf) continue;
    if (!b.dead) {
      // Los refuerzos sueltos que nadie ha encontrado en un buen rato se van
      b.bornAt ??= now;
      if (b.minion && now - b.bornAt > 300000 && Object.values(room.players).every(p => p.isBot || Math.hypot(p.x - b.x, p.y - b.y) > 2800)) {
        delete room.players[b.id];
        continue;
      }
      if (b.missionId) alive.add(b.missionId); else if (!b.minion) patrol++;
      continue;
    }
    if (!b.bountyPaid) {
      b.bountyPaid = true;
      payKill(b, room);
      wreckShip(b, room);
      if (!b.missionId && !b.minion) room.nextPirateAt = now + CFG.ONLINE.PIRATE_RESPAWN_MS;
    }
    if (b.deadAt && now - b.deadAt > 1500) delete room.players[b.id];
  }

  if (!def.pirates) return;
  if (patrol < CFG.ONLINE.PIRATES && now >= (room.nextPirateAt ?? 0)) {
    const bot = spawnPirate(room, def.pirateShips[Math.floor(Math.random() * def.pirateShips.length)]);
    bot.maxHp = Math.round(bot.maxHp * (def.pirateHp ?? 1));
    bot.hp = bot.maxHp;
  }

  // Los objetivos aparecen mientras quien aceptó la caza esté en la zona
  const wanted = new Set<string>();
  for (const p of Object.values(room.players)) {
    for (const m of (!p.isBot && p.online?.missions) || []) {
      if (m.zone !== room.zoneId || m.have >= m.need) continue;
      if (m.type === "bounty") {
        wanted.add(m.id);
        if (!alive.has(m.id)) spawnTarget(room, m);
      }
      if (m.type === "assault") {
        wanted.add(m.id);
        if (!alive.has(m.id) && !p.dead && Math.hypot(p.x - m.x!, p.y - m.y!) < 1500) nextWave(p, room, m);
      }
    }
  }
  for (const b of Object.values(room.players)) {
    if (b.missionId && !b.dead && !wanted.has(b.missionId)) delete room.players[b.id];
  }
}

module.exports = { spawnPirate, stepPirates };
