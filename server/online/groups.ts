// Grupos de pilotos: comparten recompensas y progreso de caza, y no se pueden dañar.
// El grupo es solo un identificador común; no hay que estar en la misma zona.

const crypto = require("crypto");
const { rooms } = require("../state.ts") as { rooms: Record<string, Room> };
const { notifyPlayer } = require("../net/broadcast.ts");

const MAX_GROUP = 4;

const pilots = (): Player[] =>
  Object.values(rooms).filter(r => r.online).flatMap(r => Object.values(r.players).filter(p => !p.isBot));

const members = (p: Player): Player[] =>
  p.groupId ? pilots().filter(o => o.groupId === p.groupId) : [p];

function invite(p: Player, id: string): void {
  const target = pilots().find(o => o.id === id);
  if (!target || target === p || (p.groupId && target.groupId === p.groupId)) return;
  if (members(p).length >= MAX_GROUP) { notifyPlayer(p.id, "group.full"); return; }
  target.groupInvite = { from: p.id, name: p.name };
  notifyPlayer(target.id, "group.invited", { name: p.name });
}

function accept(p: Player): void {
  const from = pilots().find(o => o.id === p.groupInvite?.from);
  p.groupInvite = null;
  if (!from) return;
  if (members(from).length >= MAX_GROUP) { notifyPlayer(p.id, "group.full"); return; }
  leave(p);
  from.groupId ??= crypto.randomUUID() as string;
  p.groupId = from.groupId;
  members(p).forEach(o => { if (o !== p) notifyPlayer(o.id, "group.joined", { name: p.name }); });
}

function leave(p: Player): void {
  const rest = members(p).filter(o => o !== p);
  p.groupId = null;
  if (rest.length === 1) rest[0].groupId = null;     // un grupo de uno no es un grupo
}

module.exports = { pilots, members, invite, accept, leave };
