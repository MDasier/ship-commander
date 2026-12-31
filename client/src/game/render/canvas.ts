// ── Canvas compartido + helpers de proyección ────────────────────────
// El <canvas id="c"> y su contexto 2D los comparten todos los módulos de
// render (mundo, entidades, HUD, loop) y también game.ts (input necesita el
// tamaño del canvas). Vive aquí para tener una única fuente de verdad.

import { S } from "../state";

export const canvas = document.getElementById("c") as HTMLCanvasElement;
export const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;

canvas.width = innerWidth;
canvas.height = innerHeight;

addEventListener("resize", () => {
  canvas.width = innerWidth;
  canvas.height = innerHeight;
});

// Jugador local (atajo sobre el estado interpolado).
export function getMe(): any {
  return S.players[S.myId as string];
}

// Zoom de la vista cenital (render/flight.ts lo mueve; fuera del Online es siempre 1).
// `world` es true mientras se dibuja dentro de worldLayer, donde ya escala el contexto.
export const view = { zoom: 1, world: false };

// Convierte coordenadas de mundo a pantalla según la cámara.
export function worldToScreen(x: number, y: number, camX: number, camY: number) {
  const k = view.world ? 1 : view.zoom;
  return {
    x: (x - camX) * k + canvas.width / 2,
    y: (y - camY) * k + canvas.height / 2,
  };
}

// Dibuja el mundo con el zoom aplicado alrededor del centro de la pantalla.
export function worldLayer(draw: () => void) {
  const cx = canvas.width / 2, cy = canvas.height / 2;
  ctx.save();
  ctx.translate(cx, cy); ctx.scale(view.zoom, view.zoom); ctx.translate(-cx, -cy);
  view.world = true;
  try { draw(); } finally { view.world = false; ctx.restore(); }
}

// Punto de worldToScreen fuera de la vista, con `r` de margen.
export function outOfView(pos: { x: number; y: number }, r: number): boolean {
  const k = view.world ? (1 / view.zoom - 1) / 2 : 0, mx = canvas.width * k + r, my = canvas.height * k + r;
  return pos.x < -mx || pos.y < -my || pos.x > canvas.width + mx || pos.y > canvas.height + my;
}
