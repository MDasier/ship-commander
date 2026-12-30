// Altura en el modo Online. El juego sigue siendo un plano visto desde arriba, pero desde
// la cabina (input.fp) se puede subir, bajar y apuntar en vertical. En la vista cenital la
// nave vuelve sola a la altura 0, y los bots se ponen a la de su objetivo o su jefe.

const CFG = require("../config");

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

function stepAltitude(p: Player, room: Room): void {
  let z = p.z ?? 0, vz = p.vz ?? 0;
  const i: PlayerInput = p.empDisabled ? {} : p.input || {};

  if (p.isBot) {
    const lead = room.players[(p.wingOf ?? p.currentTargetId) as string];
    vz = p.fixedZ ? 0 : clamp(((lead?.z ?? 0) - z) * 0.05, -5, 5);
  } else if (i.fp) {
    const turn = p.turnRateVal ?? CFG.TURN_RATE;
    p.pitch = (p.pitch ?? 0) + clamp(clamp(i.pitch ?? 0, -1.2, 1.2) - (p.pitch ?? 0), -turn, turn);
    const push = p.thrustVal ?? CFG.THRUST, tilt = Math.sin(p.pitch);
    if (p.fuel > 0) {
      if (i.thrust) vz += tilt * push;
      else if (i.reverse) vz -= tilt * (p.reverseThrustVal ?? CFG.REVERSE_THRUST);
      if (i.up) vz += push * 0.6;
      if (i.down) vz -= push * 0.6;
    }
    if (!(i.thrust || i.reverse || i.up || i.down) && i.inertiaDamp !== false) vz *= 0.94;
    const max = (p.maxSpeed ?? CFG.ONLINE.MAX_SPEED) * 0.7;
    vz = clamp(vz, -max, max);
  } else {
    p.pitch = (p.pitch ?? 0) * 0.85;
    vz = clamp(-z * 0.06, -7, 7);
  }

  z += vz;
  const top = CFG.ONLINE.CEILING;
  if (Math.abs(z) > top) { z = Math.sign(z) * top; vz = 0; }
  p.z = z;
  p.vz = vz;
}

module.exports = { stepAltitude };
