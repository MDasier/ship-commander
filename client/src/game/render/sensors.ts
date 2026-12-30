// ── Sensores / objetivo ───────────────────────────────────────────────
// Lógica de cobertura (asteroides), línea de visión y selección de objetivo.
// Replica las reglas del servidor en cliente para decidir qué enemigos son
// visibles en el radar y cuál se puede fijar. Solo lee/escribe `S`.

import { S } from "../state";
import { ptSegDist } from "../math";

// Distancia a la que se detecta y se puede fijar una nave. En el Online los enemigos de la
// IA se ven siempre a una distancia útil: con su firma, un Interceptor pirata solo se podría
// fijar pegado a él. El sigilo sigue contando entre pilotos.
const BOT_RANGE = 1100;
export function detectRange(p: any): number {
  const signature = p.radarSignature || 450;
  return S.online && p.isBot ? Math.max(signature, BOT_RANGE) : signature;
}

// Nave "cubierta": dentro del radio de un asteroide flotante (z=1, sobre las naves).
export function isSheltered(px: number, py: number): boolean {
  return S.asteroids.some(a => a.z === 1 && Math.hypot(px - a.x, py - a.y) < a.r);
}

// Línea de visión bloqueada: algún asteroide de colisión (z=0) corta el segmento.
export function losBlocked(ax: number, ay: number, bx: number, by: number): boolean {
  const z = S.players[S.myId as string]?.z ?? 0;       // volando por encima, las rocas no estorban
  return S.asteroids.some(a => a.z === 0 && Math.abs((a.h ?? 0) - z) < a.r && ptSegDist(a.x, a.y, ax, ay, bx, by) < a.r);
}

// Enemigos visibles en radar: firma de radar, cobertura de asteroide y LOS.
export function radarVisibleEnemies(): any[] {
  const me = S.players[S.myId as string];
  if (!me) return [];
  return Object.values(S.players).filter((p: any) => {
    if (p.dead || p.team === me.team || p.pilotingFor) return false;
    if (Math.hypot(p.x - me.x, p.y - me.y) > detectRange(p)) return false;
    if (isSheltered(p.x, p.y)) return false;       // bajo asteroide flotante → oculto
    if (losBlocked(me.x, me.y, p.x, p.y)) return false; // asteroide sólido entre medias
    return true;
  });
}

// Cicla el objetivo entre enemigos visibles (al pasar del último → deslockear).
export function cycleTarget() {
  const enemies = radarVisibleEnemies();
  if (enemies.length === 0) { S.targetId = null; return; }
  if (!S.targetId) { S.targetId = enemies[0].id; return; }
  const idx = enemies.findIndex((e: any) => e.id === S.targetId);
  if (idx === -1) { S.targetId = enemies[0].id; return; }
  if (idx === enemies.length - 1) { S.targetId = null; return; }
  S.targetId = enemies[idx + 1].id;
}

// Fija el enemigo visible más cercano a la mira (misil sin objetivo previo).
export function lockNearestAim(): boolean {
  const me = S.players[S.myId as string];
  const off = (p: any) => {
    const a = Math.atan2(p.y - me.y, p.x - me.x) - me.angle;
    return Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
  };
  const best = radarVisibleEnemies().sort((a, b) => off(a) - off(b))[0];
  if (best) S.targetId = best.id;
  return !!best;
}

// Variante para la tecla de fijar (mismo comportamiento de ciclado).
export function cycleTargetByRadar() {
  const enemies = radarVisibleEnemies();
  if (enemies.length === 0) { S.targetId = null; return; }
  if (!S.targetId) { S.targetId = enemies[0].id; return; }
  const idx = enemies.findIndex((e: any) => e.id === S.targetId);
  if (idx === -1) { S.targetId = enemies[0].id; return; }
  // Al llegar al último → deslockear (null); siguiente click vuelve al primero
  S.targetId = idx === enemies.length - 1 ? null : enemies[idx + 1].id;
}
