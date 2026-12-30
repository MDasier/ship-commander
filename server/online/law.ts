// Ley en las zonas sin control: se puede atacar a otros pilotos, pero matar a uno sin
// delitos pone precio a tu cabeza. Quien elimina a un criminal cobra esa recompensa.

const CFG = require("../config");
const { notifyPlayer } = require("../net/broadcast.ts");
const { addRep } = require("./profile.ts");
const { rooms } = require("../state.ts") as { rooms: Record<string, Room> };

// Se llama cuando muere un piloto humano, antes de que reaparezca.
function judgeKill(victim: Player, room: Room): void {
  const by = victim.killedBy ? room.players[victim.killedBy] : null;
  const killer = by?.pilotingFor ? room.players[by.pilotingFor] ?? by : by;
  if (!killer?.online || killer.isBot || killer.id === victim.id) return;

  const prey = victim.online!, hunter = killer.online;
  if (prey.wanted > 0) {
    hunter.credits += prey.wanted;
    addRep(killer, "watch", 40);
    notifyPlayer(killer.id, "law.collected", { n: prey.wanted, name: victim.name });
    clearCrime(victim);
    return;
  }
  hunter.wanted += CFG.ONLINE.CRIME_BOUNTY;
  hunter.wantedUntil = Date.now() + CFG.ONLINE.CRIME_MS;
  killer.wanted = hunter.wanted;
  addRep(killer, "watch", -60);
  notifyPlayer(killer.id, "law.criminal", { n: hunter.wanted });
}

function clearCrime(p: Player): void {
  p.online!.wanted = 0;
  p.wanted = 0;
}

// Con el tiempo, y sin nuevos delitos, la recompensa caduca.
function stepLaw(p: Player): void {
  if (p.online!.wanted > 0 && Date.now() > p.online!.wantedUntil) {
    clearCrime(p);
    notifyPlayer(p.id, "law.expired");
  }
}

// En puerto seguro hay que pagar la multa para atracar. Devuelve si puede entrar.
function settleFine(p: Player): boolean {
  const prof = p.online!;
  if (prof.wanted <= 0) return true;
  if (prof.credits < prof.wanted) { notifyPlayer(p.id, "law.cannotPay", { n: prof.wanted }); return false; }
  prof.credits -= prof.wanted;
  notifyPlayer(p.id, "law.finePaid", { n: prof.wanted });
  clearCrime(p);
  return true;
}

const wantedList = (): Array<Record<string, unknown>> =>
  Object.values(rooms).filter(r => r.online).flatMap(r =>
    Object.values(r.players).filter(p => !p.isBot && (p.online?.wanted ?? 0) > 0)
      .map(p => ({ id: p.id, name: p.name, zone: r.zoneId, n: p.online!.wanted })));

module.exports = { judgeKill, stepLaw, settleFine, wantedList };
