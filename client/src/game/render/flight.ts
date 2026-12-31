// @ts-nocheck
// ── Vuelo en el modo Online: cámara cenital y cálculos de ayuda ───────
// La cámara se aleja con la velocidad y con los enemigos cerca, y se adelanta hacia donde
// se apunta. Los cálculos (roca en el rumbo, punto al que disparar) los usan las dos vistas.
import { S } from "../state";
import { canvas, getMe, view } from "./canvas";
import { detectRange, radarVisibleEnemies } from "./sensors";

const TOP_SPEED = 16;                  // px/tick (ONLINE.MAX_SPEED)
const MIN_ZOOM = 0.58;
const LEAD = 0.27;                     // cuánto se adelanta, en alturas de pantalla
const SERVER_VIEW = 2450;              // más allá, el servidor no envía naves

export const speedOf = o => Math.hypot(o.vx || 0, o.vy || 0, o.vz || 0);
export const myShip = me => (me?.pilotingFor && S.players[me.pilotingFor]) || me;

// ── Cámara cenital ───────────────────────────────────────────
let last = 0, ox = 0, oy = 0;

// Devuelve el desplazamiento de la cámara respecto a la nave y deja el zoom en `view`.
export function updateCamera(me) {
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!S.online || !me || me.dead || me.docked) {
    ox = oy = 0; view.zoom = 1;
    return { ox, oy };
  }
  const ship = myShip(me), f = Math.min(1, speedOf(ship) / TOP_SPEED), W = canvas.width, H = canvas.height;
  let zoom = 1 - (1 - MIN_ZOOM) * f;
  const foe = nearestFoe(me);
  if (foe) {
    // Que el enemigo quepa en pantalla: dispara desde más lejos de lo que se vería
    zoom = Math.min(zoom, 0.4 * W / Math.abs(foe.x - ship.x), 0.4 * H / Math.abs(foe.y - ship.y));
  }
  zoom = Math.min(1, Math.max(zoom, MIN_ZOOM, W / 2 / SERVER_VIEW));
  // Se aleja deprisa y se acerca despacio, para que no vaya y venga
  view.zoom += (zoom - view.zoom) * Math.min(1, dt * (zoom < view.zoom ? 2.6 : 0.9));

  const mx = S.mouseX - W / 2, my = S.mouseY - H / 2, d = Math.hypot(mx, my) || 1, v = Math.hypot(ship.vx || 0, ship.vy || 0) || 1;
  // Sobre todo hacia el ratón: así el rumbo no cambia al moverse la cámara
  const reach = (LEAD * H * f) / view.zoom, aim = me.pilotingFor ? 0 : Math.min(1, d / 120) * 0.65, k = Math.min(1, dt * 2.4);
  ox += (reach * (mx / d * aim + (ship.vx || 0) / v * (1 - aim)) - ox) * k;
  oy += (reach * (my / d * aim + (ship.vy || 0) / v * (1 - aim)) - oy) * k;
  return { ox, oy };
}

function nearestFoe(me) {
  const ship = myShip(me), dist = p => Math.hypot(p.x - ship.x, p.y - ship.y);
  const target = S.players[S.targetId];
  if (target && !target.dead && dist(target) < 1400) return target;
  let best = null;
  for (const p of Object.values(S.players)) {
    if (p.dead || p.docked || p.pilotingFor || p.team === me.team || dist(p) > Math.min(1100, detectRange(p))) continue;
    if (!best || dist(p) < dist(best)) best = p;
  }
  return best;
}

// Dónde queda la nave propia en la pantalla (la cámara no está centrada en ella).
export function shipOnScreen() {
  return { x: canvas.width / 2 - ox * view.zoom, y: canvas.height / 2 - oy * view.zoom };
}

// ── Roca en el rumbo ─────────────────────────────────────────
// La primera con la que se chocaría y en cuántos segundos. Mismas reglas que collisions.ts.
export function rockAhead(ship, horizon = 1.9) {
  const speed = speedOf(ship);
  if (!S.online || speed < 4) return null;
  const pz = ship.z ?? 0;
  let best = null;
  for (const a of S.asteroids) {
    const flat = a.z === 0 && Math.abs(pz) <= 30;
    const dx = a.x - ship.x, dy = a.y - ship.y, dz = flat ? 0 : (a.h ?? 0) - pz, vz = flat ? 0 : ship.vz || 0;
    const min = (flat ? a.r : a.r * 0.95) + 14, v2 = ship.vx ** 2 + ship.vy ** 2 + vz ** 2, dot = dx * ship.vx + dy * ship.vy + dz * vz;
    if (dot <= 0 || v2 < 1) continue;
    const inside = min * min - (dx * dx + dy * dy + dz * dz - dot * dot / v2);
    if (inside <= 0) continue;
    const t = Math.max(0, dot / v2 - Math.sqrt(inside / v2)) / 60;
    if (t < horizon && (!best || t < best.t)) best = { a, t };
  }
  return best;
}

// ── Punto al que disparar ────────────────────────────────────
// Las balas heredan la velocidad de quien dispara: cuenta la velocidad relativa.
export function leadPoint(me) {
  const ship = myShip(me), cat = S.online?.catalog, gunner = !!me.pilotingFor;
  if (!cat?.bulletSpeed || S.shipMeta?.[ship.shipType]?.tool && !gunner || (ship.shipType === "capital" && !gunner)) return null;
  const aim = gunner ? (S.cockpitOn ? S.heading : Math.atan2(S.mouseY - shipOnScreen().y, S.mouseX - shipOnScreen().x)) : S.cockpitOn ? S.heading : ship.angle;
  const off = p => { const a = Math.atan2(p.y - ship.y, p.x - ship.x) - aim; return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); };
  let t = S.players[S.targetId];
  if (!t || t.dead) t = radarVisibleEnemies().filter(p => off(p) < 0.7).sort((a, b) => off(a) - off(b))[0];
  if (!t) return null;
  const s = gunner ? cat.turretSpeed : cat.bulletSpeed;
  const d = [t.x - ship.x, t.y - ship.y, (t.z ?? 0) - (ship.z ?? 0)], v = [(t.vx || 0) - (ship.vx || 0), (t.vy || 0) - (ship.vy || 0), (t.vz || 0) - (ship.vz || 0)];
  const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const a = dot(v, v) - s * s, b = 2 * dot(d, v), c = dot(d, d);
  let time;
  if (Math.abs(a) < 1e-3) time = -c / b;
  else {
    const q = b * b - 4 * a * c;
    if (q < 0) return null;
    const r = [(-b - Math.sqrt(q)) / (2 * a), (-b + Math.sqrt(q)) / (2 * a)].filter(n => n > 0);
    time = Math.min(...r);
  }
  if (!(time > 0 && time < 110)) return null;
  const p = { x: t.x + v[0] * time, y: t.y + v[1] * time, z: (t.z ?? 0) + v[2] * time, target: t };
  // ¿Daría un disparo ahora?
  p.onAim = off(p) < Math.atan2(26, Math.hypot(p.x - ship.x, p.y - ship.y));
  return p;
}

// Enemigos detectados más cercanos, para señalar los que quedan fuera de la vista.
export function closestFoes(me, n = 3) {
  const ship = myShip(me), dist = p => Math.hypot(p.x - ship.x, p.y - ship.y);
  return radarVisibleEnemies().sort((a, b) => dist(a) - dist(b)).slice(0, n);
}
