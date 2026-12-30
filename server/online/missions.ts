// Tablón de misiones. Cada piloto tiene su propio tablón, generado según su reputación.
// Una misión se acepta y se cobra atracado; el progreso se registra desde la simulación
// (onKill, …) o se calcula de la bodega (entregas).

const crypto = require("crypto");
const CFG = require("../config");
const { notifyPlayer } = require("../net/broadcast.ts");
const { ZONES } = require("./zones.ts");
const { rankOf } = require("./catalog.ts");
const { rank, addRep, addXp, cargoUsed } = require("./profile.ts");
const { nextChapter } = require("./story.ts");
const { bestPrice } = require("./market.ts");

const MAX_ACTIVE = 3;
const BOARD_SIZE = 9;
const TARGETS = ["Kess Varr", "Dray Holt", "Mirek Sol", "Nox Adair", "Silas Crane", "Ria Thorne", "Juno Black", "Cade Rusk"];

const pickOne = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)];
const between = (a: number, b: number): number => Math.round(a + Math.random() * (b - a));
const stationZones = (): string[] => Object.keys(ZONES).filter(z => ZONES[z].station);
// El Veil queda fuera de los encargos corrientes: es para pilotos con nivel
const lawless = (): string[] => Object.keys(ZONES).filter(z => ZONES[z].pirates && !ZONES[z].minLevel);

type Draft = Omit<Mission, "id" | "faction" | "tier" | "have" | "rep" | "xp">;

// Un generador por tipo de encargo. `tier` va de 1 a 3.
const GENERATORS: Record<string, { faction: string; make: (tier: number, from: string) => Draft }> = {
  deliver: {
    faction: "deepcore",
    make(tier) {
      const ore = pickOne([["ferrite", "silica"], ["cobalt", "titanite"], ["heliox", "umbrite"]][tier - 1]);
      const need = between(12, 24);
      return { type: "deliver", item: ore, need, credits: Math.round(need * bestPrice(ore) * 1.35 + 120 * tier) };
    },
  },
  explore: {
    faction: "drifters",
    make(tier) {
      const need = tier + 1;
      return { type: "explore", need, credits: need * 380 };
    },
  },
  boss: {
    faction: "watch",
    make: () => ({ type: "boss", need: 1, zone: "veil", target: "Varga the Hollow", credits: 5000 }),
  },
  salvage: {
    faction: "drifters",
    make(tier) {
      const item = tier === 3 ? "parts" : "scrap";
      const need = [between(10, 16), between(22, 34), between(8, 12)][tier - 1];
      return { type: "salvage", item, need, credits: Math.round(need * bestPrice(item) * 1.35 + 120 * tier) };
    },
  },
  haul: {
    faction: "deepcore",
    make(tier, from) {
      const need = [between(12, 20), between(28, 38), between(60, 90)][tier - 1];
      return { type: "haul", need, from, to: pickOne(stationZones().filter(z => z !== from)), credits: 280 + need * 13 };
    },
  },
  hunt: {
    faction: "watch",
    make(tier) {
      const need = [2, 4, 7][tier - 1];
      return { type: "hunt", need, zone: pickOne(lawless()), credits: need * 210 };
    },
  },
  assault: {
    faction: "watch",
    make(tier) {
      const zone = pickOne(lawless());
      const spot = pickOne(ZONES[zone].fields) as { x: number; y: number };
      return { type: "assault", need: tier + 1, zone, credits: [1300, 2400, 4200][tier - 1], x: Math.round(spot.x), y: Math.round(spot.y) };
    },
  },
  bounty: {
    faction: "watch",
    make(tier) {
      const zone = pickOne(lawless());
      const spot = pickOne(ZONES[zone].fields) as { x: number; y: number; r: number };
      return {
        type: "bounty", need: 1, zone, target: pickOne(TARGETS), credits: [900, 1700, 3000][tier - 1],
        x: Math.round(spot.x), y: Math.round(spot.y),
      };
    },
  },
};

function makeMission(p: Player, type: string, from: string): Mission {
  const { faction, make } = GENERATORS[type];
  const r = rank(p, faction);
  // Cuanto mejor te conocen, más difíciles y mejor pagados los encargos
  const tier = Math.max(1, Math.min(3, r + 1 - (Math.random() < 0.4 ? 1 : 0)));
  const draft = make(tier, from);
  return {
    ...draft, id: crypto.randomUUID().slice(0, 8), faction, tier, have: 0,
    credits: Math.round(draft.credits * (1 + r * 0.05) / 10) * 10,
    rep: [25, 40, 65][tier - 1], xp: [70, 130, 230][tier - 1],
  };
}

function refreshBoard(p: Player, zoneId: string): void {
  // La Watch solo encarga al jefe a quien ya conoce
  const types = Object.keys(GENERATORS).filter(t => t !== "boss" || rank(p, "watch") >= 1);
  // Uno de cada tipo y el resto al azar, sin pasar de dos iguales
  const list = [...types];
  while (list.length < BOARD_SIZE) {
    const t = pickOne(types);
    if (list.filter(x => x === t).length < 2) list.push(t);
  }
  p.online!.board = { zone: zoneId, at: Date.now(), offers: list.map(t => makeMission(p, t, zoneId)) };
}

function ensureBoard(p: Player, zoneId: string): void {
  const b = p.online!.board;
  if (!b || b.zone !== zoneId || !b.offers.length || Date.now() - b.at > CFG.ONLINE.BOARD_REFRESH_MS) refreshBoard(p, zoneId);
}

const progressOf = (p: Player, m: Mission): number =>
  m.item ? Math.min(m.need, p.online!.cargo[m.item] ?? 0) : m.have;

function canClaim(p: Player, m: Mission, zoneId: string): boolean {
  if (m.type === "haul") return m.to === zoneId && (p.online!.cargo.crate ?? 0) >= m.need;
  return progressOf(p, m) >= m.need;
}

function takeCargo(p: Player, item: string, n: number): void {
  const cargo = p.online!.cargo;
  cargo[item] = (cargo[item] ?? 0) - n;
  if (cargo[item] <= 0) delete cargo[item];
}

function acceptMission(p: Player, id: string): void {
  const prof = p.online!;
  const chapter = nextChapter(p);
  const m = chapter?.mission.id === id ? chapter!.mission : prof.board?.offers.find(o => o.id === id);
  if (!m) return;
  if (prof.missions.length >= MAX_ACTIVE) { notifyPlayer(p.id, "mission.tooMany", { n: MAX_ACTIVE }); return; }
  if (m.type === "haul") {
    if ((p.cargoMax ?? 0) - cargoUsed(p) < m.need) { notifyPlayer(p.id, "mission.noSpace", { n: m.need }); return; }
    prof.cargo.crate = (prof.cargo.crate ?? 0) + m.need;
  }
  if (prof.board) prof.board.offers = prof.board.offers.filter(o => o !== m);
  prof.missions.push(m);
}

function dropMission(p: Player, id: string): void {
  const prof = p.online!;
  const m = prof.missions.find(o => o.id === id);
  if (!m) return;
  if (m.type === "haul") takeCargo(p, "crate", m.need);
  prof.missions = prof.missions.filter(o => o !== m);
}

function claimMission(p: Player, id: string, zoneId: string): void {
  const prof = p.online!;
  const m = prof.missions.find(o => o.id === id);
  if (!m || !canClaim(p, m, zoneId)) return;
  if (m.item) takeCargo(p, m.item, m.need);
  if (m.type === "haul") takeCargo(p, "crate", m.need);
  prof.missions = prof.missions.filter(o => o !== m);
  prof.credits += m.credits;
  addRep(p, m.faction, m.rep);
  addXp(p, m.xp);
  if (m.story != null) prof.story = m.story + 1;
  notifyPlayer(p.id, "mission.paid", { n: m.credits });
}

function advance(p: Player, m: Mission, n: number = 1): void {
  if (m.have >= m.need) return;
  m.have = Math.min(m.need, m.have + n);
  if (m.have >= m.need) notifyPlayer(p.id, "mission.ready");
}

// Un enemigo ha caído a manos de `p` o de su grupo.
function onKill(p: Player, bot: Player, zoneId: string): void {
  for (const m of p.online?.missions ?? []) {
    if (m.type === "hunt" && m.zone === zoneId) advance(p, m);
    if (m.type === "bounty" && bot.missionId === m.id) advance(p, m);
  }
}

// Avanza las misiones de un tipo (señales exploradas, jefe derribado).
function advanceType(p: Player, type: string): void {
  for (const m of p.online?.missions ?? []) if (m.type === type) advance(p, m);
}

// La carga se pierde al morir: los transportes en curso fracasan.
function onCargoLost(p: Player): void {
  const prof = p.online!;
  if (!prof.missions.some(m => m.type === "haul")) return;
  prof.missions = prof.missions.filter(m => m.type !== "haul");
  notifyPlayer(p.id, "mission.haulLost");
}

const missionInfo = (p: Player, zoneId: string) => p.online!.missions.map(m => ({
  id: m.id, have: m.type === "haul" ? 0 : progressOf(p, m), claimable: canClaim(p, m, zoneId),
}));

module.exports = {
  ensureBoard, acceptMission, dropMission, claimMission, onKill, advanceType, advance, onCargoLost, missionInfo, rankOf,
};
