// Vida propia del sistema: tráfico civil en la zona segura y, en The Rift, eventos cada
// pocos minutos (convoy que escoltar, tormenta solar y asalto pirata).

const CFG = require("../config");
const { FPS } = require("../constants.ts");
const { makeBot, steerTo } = require("../ai/ai.ts");
const { applyShipStats } = require("../entities/player.ts");
const { broadcastRoom, notifyPlayer } = require("../net/broadcast.ts");
const { ZONES } = require("./zones.ts");
const { spawnPirate } = require("./pirates.ts");
const { addXp, addRep } = require("./profile.ts");

const banner = (room: Room, key: string, tone: string): void => broadcastRoom(room, { type: "banner", key, tone });
const humans = (room: Room): Player[] => Object.values(room.players).filter(p => !p.isBot && !p.docked && !p.dead);

// Nave neutral de la IA que va de un punto a otro y no pelea.
function civilian(room: Room, ship: string, name: string, from: Vec2, to: Vec2, speed: number): Player {
  const b: Player = makeBot(room, ship);
  applyShipStats(b);
  b.name = name;
  b.team = "green";
  b.civilian = true;
  b.maxSpeed = speed;
  b.x = from.x; b.y = from.y;
  b.angle = Math.atan2(to.y - from.y, to.x - from.x);
  b.route = { x: to.x, y: to.y };
  b.brain = (bot: Player) => { bot.fuel = 100; steerTo(bot, bot.route!.x, bot.route!.y); };
  return b;
}

// ── Tráfico de la zona segura: cargueros y cazas que entran y salen ──
function stepTraffic(room: Room): void {
  const def = ZONES[room.zoneId!];
  const list = Object.values(room.players).filter(p => p.civilian);
  for (const b of list) if (Math.hypot(b.route!.x - b.x, b.route!.y - b.y) < 160) delete room.players[b.id];
  if (list.length >= CFG.ONLINE.TRAFFIC || Math.random() > 1 / (2 * FPS)) return;
  const [a, z] = Math.random() < 0.5 ? [def.station, def.gates[0]] : [def.gates[0], def.station];
  const ship = ["hauler", "hauler", "salvager", "interceptor"][Math.floor(Math.random() * 4)];
  civilian(room, ship, `${ship === "hauler" ? "MULE" : "DH"}-${100 + Math.floor(Math.random() * 900)}`, a, z, 2.5 + Math.random() * 2);
}

// ── Eventos ──────────────────────────────────────────────────

const EVENTS: Record<string, { start(room: Room): void; step(room: Room): boolean }> = {
  // Escoltar un carguero desde la puerta hasta Last Light
  convoy: {
    start(room) {
      const def = ZONES[room.zoneId!];
      const c = civilian(room, "hauler", "CONVOY", { x: def.gates[0].x + 300, y: def.gates[0].y }, def.station, 2.2);
      c.maxHp = c.hp = 900;
      room.event!.shipId = c.id;
      room.event!.helpers = [];
      banner(room, "event.convoy", "info");
    },
    step(room) {
      const e = room.event!, c = room.players[e.shipId!];
      if (!c || c.dead) { banner(room, "event.convoyLost", "danger"); return true; }
      e.x = c.x; e.y = c.y;
      for (const p of humans(room)) {
        if (Math.hypot(p.x - c.x, p.y - c.y) < 1800 && !e.helpers!.includes(p.id)) e.helpers!.push(p.id);
      }
      // Dos emboscadas por el camino
      const age = (Date.now() - e.at) / 1000;
      if ((e.waves ?? 0) < 2 && age > 14 + (e.waves ?? 0) * 22) {
        e.waves = (e.waves ?? 0) + 1;
        for (let i = 0; i < 2 + e.waves; i++) {
          const b: Player = spawnPirate(room, i % 2 ? "interceptor" : "fighter", { x: c.x + 1100, y: c.y + (i - 1) * 300 });
          b.minion = true;
          b.threat = { [c.id]: 60 };
        }
      }
      const st = ZONES[room.zoneId!].station as Vec2;
      if (Math.hypot(st.x - c.x, st.y - c.y) > 260) return false;
      delete room.players[c.id];
      banner(room, "event.convoySafe", "good");
      for (const id of e.helpers!) {
        const p = room.players[id];
        if (!p?.online) continue;
        p.online.credits += CFG.ONLINE.CONVOY_REWARD;
        addXp(p, 160);
        addRep(p, "deepcore", 30);
        notifyPlayer(p.id, "event.convoyPaid", { n: CFG.ONLINE.CONVOY_REWARD });
      }
      return true;
    },
  },
  // Sin recarga de escudos ni radar, pero el mineral sale el doble de rápido
  storm: {
    start(room) { banner(room, "event.storm", "danger"); },
    step(room) {
      for (const p of Object.values(room.players)) if (!p.docked && !p.sheltered) p.shieldHitTimer = 0;
      return Date.now() - room.event!.at > CFG.ONLINE.STORM_MS;
    },
  },
  // Muchos piratas a la vez, con recompensa doble
  raid: {
    start(room) {
      const f = ZONES[room.zoneId!].fields[2];
      room.event!.x = f.x; room.event!.y = f.y;
      for (let i = 0; i < 5; i++) {
        const b: Player = spawnPirate(room, ["fighter", "interceptor", "bomber"][i % 3], { x: f.x, y: f.y });
        b.minion = true; b.raider = true; b.bountyMult = 2;
      }
      banner(room, "event.raid", "danger");
    },
    step(room) {
      if (Object.values(room.players).some(p => p.raider && !p.dead) && Date.now() - room.event!.at < 180000) return false;
      banner(room, "event.raidOver", "good");
      return true;
    },
  },
};

function startEvent(room: Room, kind: string): void {
  room.event = { kind, at: Date.now() };
  EVENTS[kind].start(room);
}

function stepEvents(room: Room): void {
  const def = ZONES[room.zoneId!];
  if (def.safe) { stepTraffic(room); return; }
  if (!def.station) return;                       // los eventos son cosa de The Rift
  const now = Date.now();
  for (const b of Object.values(room.players)) if (b.civilian && b.dead && now - (b.deadAt ?? 0) > 1500) delete room.players[b.id];

  if (room.event) {
    if (EVENTS[room.event.kind].step(room)) {
      room.event = null;
      room.nextEventAt = now + CFG.ONLINE.EVENT_EVERY_MS;
    }
    return;
  }
  room.nextEventAt ??= now + CFG.ONLINE.EVENT_FIRST_MS;
  if (now < room.nextEventAt || !humans(room).length) return;
  const kinds = Object.keys(EVENTS).filter(k => k !== room.lastEvent);
  room.lastEvent = kinds[Math.floor(Math.random() * kinds.length)];
  startEvent(room, room.lastEvent);
}

module.exports = { stepEvents, startEvent };
