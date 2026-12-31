// Asistente de vuelo del modo Online. Actúa con la inercia amortiguada (DAMP), que es lo
// normal; quien la apaga con su tecla vuela a mano. Hace dos cosas:
//  · agarre: al acelerar, la nave va hacia donde apunta en vez de derrapar de lado
//  · freno: si el rumbo acaba en una roca, reduce la velocidad contra ella lo justo para no
//    recibir daño. La velocidad de lado se conserva, así que la nave la rodea.

const CFG = require("../config");

function flightAssist(p: Player, room: Room): void {
  const i: PlayerInput = p.input || {};
  if (p.empDisabled || i.inertiaDamp === false) return;
  grip(p, i);
  avoidRocks(p, room);
}

function grip(p: Player, i: PlayerInput): void {
  if (!i.thrust) return;
  const pitch = i.fp ? p.pitch ?? 0 : 0, vz = i.fp ? p.vz ?? 0 : 0;
  const nx = Math.cos(p.angle) * Math.cos(pitch), ny = Math.sin(p.angle) * Math.cos(pitch), nz = Math.sin(pitch);
  const speed = Math.hypot(p.vx, p.vy, vz);
  if (speed < 0.5) return;
  const { GRIP, KEEP } = CFG.ONLINE.ASSIST;
  // Las naves ágiles agarran más; con A/D pulsadas el movimiento lateral es a propósito
  const agility = Math.max(0.5, Math.min(1.25, (p.turnRateVal ?? CFG.TURN_RATE) / CFG.TURN_RATE));
  const k = GRIP * agility * (i.strafeLeft || i.strafeRight || i.up || i.down ? 0.25 : 1);
  const along = p.vx * nx + p.vy * ny + vz * nz;
  let x = p.vx - (p.vx - along * nx) * k, y = p.vy - (p.vy - along * ny) * k, z = vz - (vz - along * nz) * k;
  // Parte de lo que se pierde de lado pasa a ser avance: girar no deja la nave parada
  const gain = along > 0 ? (speed - Math.hypot(x, y, z)) * KEEP : 0;
  x += nx * gain; y += ny * gain; z += nz * gain;
  p.vx = x; p.vy = y;
  if (i.fp) p.vz = z;
}

function avoidRocks(p: Player, room: Room): void {
  const { BRAKE, MARGIN } = CFG.ONLINE.ASSIST, soft = CFG.ASTEROID_IMPACT_MIN * 0.7;
  for (const a of room.asteroids) {
    // Mismas reglas que collisions.ts: en el plano se choca en 2D; fuera de él, en 3D
    const flat = a.z === 0 && Math.abs(p.z ?? 0) <= 30;
    const dx = a.x - p.x, dy = a.y - p.y, dz = flat ? 0 : (a.h ?? 0) - (p.z ?? 0), vz = flat ? 0 : p.vz ?? 0;
    const min = (flat ? a.r : a.r * 0.95) + 14, dist = Math.hypot(dx, dy, dz) || 1;
    if (dist - min > 520) continue;
    const closing = (p.vx * dx + p.vy * dy + vz * dz) / dist;
    const safe = soft + Math.sqrt(2 * BRAKE * Math.max(0, dist - min - 4));    // 4: lo que avanza en un tick
    if (closing <= safe) continue;
    // Solo si de verdad va a dar: distancia a la que pasaría del centro de la roca
    const miss = Math.sqrt(Math.max(0, 1 - (closing / Math.hypot(p.vx, p.vy, vz)) ** 2)) * dist;
    if (miss > min + MARGIN) continue;
    const cut = closing - safe;
    p.vx -= (dx / dist) * cut; p.vy -= (dy / dist) * cut;
    if (!flat) p.vz = vz - (dz / dist) * cut;
  }
}

module.exports = { flightAssist };
