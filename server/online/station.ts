// Todo lo que se puede hacer atracado: vender, reparar, comprar, mejorar, tripulación,
// misiones y talentos. `stationInfo` es lo que necesita la interfaz de la estación.

const CFG = require("../config");
const { notifyPlayer } = require("../net/broadcast.ts");
const { ZONES } = require("./zones.ts");
const { crewOf, canBoard, board, unseat, crewInfo } = require("./crew.ts");
const { wantedList } = require("./law.ts");
const { ROLES, wingsOf, hire, dismiss, setWingsDocked } = require("./wings.ts");
const { pilots, members } = require("./groups.ts");
const { nextChapter, CHAPTERS } = require("./story.ts");
const { LOGS } = require("./explore.ts");
const { ensureBoard, acceptMission, dropMission, claimMission, missionInfo } = require("./missions.ts");
const {
  ensureProfile, applyOnlineStats, upgradeLevel, upgradePrice, shipPrice, recoverPrice, repairPrice,
  learnTalent, freePoints,
} = require("./profile.ts");
const { valueOf, sellTo, buy, shopFor } = require("./market.ts");
const { toggleModule, sellModule, lostModules, restoreModules, restorePrice } = require("./modules.ts");
const { startJob, collectJob, refineryInfo } = require("./refinery.ts");

function pay(prof: OnlineProfile, price: number): boolean {
  if (!(price >= 0) || prof.credits < price) return false;
  prof.credits -= price;
  return true;
}

// Reaplica stats tras un cambio sin regalar la reparación del casco.
function refit(p: Player): void {
  const missing = p.maxHp - p.hp;
  applyOnlineStats(p);
  p.hp = Math.max(1, p.maxHp - missing);
}

function sell(p: Player, zoneId: string, only: string): void {
  const prof = ensureProfile(p);
  for (const [item, n] of Object.entries(prof.cargo) as Array<[string, number]>) {
    if (item === "crate" || (only && item !== only)) continue;   // los contenedores son de una misión
    prof.credits += sellTo(p, zoneId, item, n);
    delete prof.cargo[item];
  }
}

function stationAction(p: Player, room: Room, msg: any): void {
  const O = CFG.ONLINE;
  const prof = ensureProfile(p);
  const zoneId = room.zoneId!;
  const id = String(msg.id ?? "");

  switch (msg.action) {
    case "undock":
      p.docked = false;
      p.cargoFullWarned = false;
      p.y += 170;
      crewOf(p, room).forEach((g: Player) => { g.docked = false; });
      setWingsDocked(p, room, false);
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

    case "hire":
      if (prof.credits < O.WING_PRICE) return;
      if (hire(p, room, id)) prof.credits -= O.WING_PRICE;
      return;

    case "dismiss":
      dismiss(p, room, id);
      return;

    case "sell":
      sell(p, zoneId, id);
      return;

    case "buy": buy(p, zoneId, id, Number(msg.n)); return;
    case "refine": startJob(p, zoneId, id, String(msg.method ?? "")); return;
    case "collect": collectJob(p, zoneId, id); return;

    case "repair":
      if (pay(prof, repairPrice(p))) p.hp = p.maxHp;
      return;

    case "buyShip":
      if (prof.owned.includes(id) || !Object.hasOwn(O.SHIP_PRICES, id)) return;
      if (pay(prof, shipPrice(p, id))) prof.owned.push(id);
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
      if (!pay(prof, upgradePrice(p, id, level))) return;
      (prof.upgrades[p.shipType] ??= {})[id] = level + 1;
      refit(p);
      return;
    }

    case "recover": {
      const lost = prof.lost[p.shipType] ?? {};
      if (!Object.keys(lost).length && !lostModules(p).length) return;
      if (!pay(prof, recoverPrice(p, lost) + restorePrice(p))) return;
      restoreModules(p);
      const mounted = (prof.upgrades[p.shipType] ??= {});
      for (const [u, lvl] of Object.entries(lost) as Array<[string, number]>) mounted[u] = Math.max(mounted[u] ?? 0, lvl);
      delete prof.lost[p.shipType];
      refit(p);
      return;
    }

    case "module":
      if (toggleModule(p, id)) refit(p);
      return;

    case "sellModule": sellModule(p, id); return;

    case "talent":
      if (learnTalent(p, id)) refit(p);
      return;

    case "respec":
      if (!Object.keys(prof.talents).length || !pay(prof, O.RESPEC_PRICE)) return;
      prof.talents = {};
      refit(p);
      return;

    case "missionAccept": acceptMission(p, id); return;
    case "missionDrop":   dropMission(p, id); return;
    case "missionClaim":  claimMission(p, id, zoneId); return;
  }
}

function stationInfo(p: Player, room: Room): Record<string, unknown> {
  const O = CFG.ONLINE;
  const zoneId = room.zoneId!;
  const lost = p.online!.lost[p.shipType];
  if (!p.pilotingFor) ensureBoard(p, zoneId);
  return {
    ...crewInfo(p, room),
    missions: missionInfo(p, zoneId),
    story: { next: nextChapter(p), total: CHAPTERS.length },
    logs: LOGS,
    wanted: wantedList(),
    wings: wingsOf(p, room).map((b: Player) => ({ id: b.id, name: b.name, role: b.role, shipType: b.shipType })),
    hire: { roles: Object.keys(ROLES), price: O.WING_PRICE, max: O.MAX_WINGS },
    group: members(p).filter((m: Player) => m !== p).map((m: Player) => ({ id: m.id, name: m.name })),
    invite: p.groupInvite?.name ?? null,
    pilots: pilots().filter((o: Player) => o !== p && !(p.groupId && o.groupId === p.groupId)).slice(0, 20)
      .map((o: Player) => ({ id: o.id, name: o.name, level: o.online?.level ?? 1 })),
    points: freePoints(p),
    respec: O.RESPEC_PRICE,
    repair: repairPrice(p),
    recover: recoverPrice(p, lost) + restorePrice(p),
    modules: { slots: O.MODULES.SLOTS, bonus: O.MODULES.BONUS, sell: O.MODULES.SELL },
    // Lo que daría la estación por todo lo que se lleva de cada cosa
    cargoValue: Object.fromEntries((Object.entries(p.online!.cargo) as Array<[string, number]>)
      .filter(([item]) => item !== "crate").map(([item, n]) => [item, valueOf(p, zoneId, item, n)])),
    shop: shopFor(p, zoneId),
    refinery: refineryInfo(p),
    sources: Object.fromEntries(Object.keys(ZONES).map(z => [z, Object.keys(ZONES[z].ores)])),
    ships: Object.fromEntries(Object.keys(O.SHIP_PRICES).map(s => [s, shipPrice(p, s)])),
    upgrades: Object.fromEntries(Object.keys(O.UPGRADES).map(u => [u, upgradePrice(p, u, upgradeLevel(p, u))])),
  };
}

module.exports = { stationAction, stationInfo };
