// @ts-nocheck
// ── Ayudas de vuelo del modo Online, en las dos vistas ────────────────
// Roca en el rumbo, punto al que disparar y enemigos que quedan fuera de la pantalla.
import { S } from "../state";
import { ctx, getMe, outOfView, view, worldToScreen } from "./canvas";
import { closestFoes, leadPoint, myShip, rockAhead } from "./flight";
import { cockpitPoint, cockpitScale } from "./cockpit";
import { drawWaypoint } from "./online";
import { i18nt } from "../../i18n.js";

const TAU = Math.PI * 2;
const FONT = "bold 16px 'Nunito Sans', system-ui, sans-serif";

export function drawFlightAids(camX, camY) {
  const me = getMe();
  if (!S.online || !me || me.dead || me.docked) return;
  // Punto del mundo → pantalla en la vista activa; null si no se ve
  const at = (x, y, z) => {
    if (S.cockpitOn) return cockpitPoint(x, y, z);
    const p = worldToScreen(x, y, camX, camY);
    return outOfView(p, 0) ? null : p;
  };
  const scale = p => (S.cockpitOn ? cockpitScale(p.depth) : view.zoom);
  ctx.save();
  if (!me.pilotingFor) drawRock(me, at, scale, camX, camY);
  drawLead(me, at);
  for (const p of closestFoes(me)) {
    if (!at(p.x, p.y, p.z ?? 0)) drawWaypoint({ x: p.x, y: p.y, h: p.z ?? 0 }, p.name || "Pilot", "#ff6a64", me, camX, camY);
  }
  ctx.restore();
  ctx.textAlign = "left";
}

function drawRock(me, at, scale, camX, camY) {
  const hit = rockAhead(myShip(me));
  if (!hit) return;
  const { a, t } = hit, p = at(a.x, a.y, a.h ?? 0);
  // Con el asistente, la nave frenará sola: ámbar. Sin él, rojo.
  const rgb = S.inertiaDampActive ? "255,190,60" : "255,70,70", near = 1 - Math.min(1, t / 1.9), str = `${i18nt("flight.rock")} ${t.toFixed(1)} s`;
  if (!p) { drawWaypoint({ x: a.x, y: a.y, h: a.h ?? 0 }, str, `rgb(${rgb})`, me, camX, camY); return; }
  const r = a.r * scale(p) + 10, spin = performance.now() / 700;
  ctx.strokeStyle = `rgba(${rgb},${0.45 + near * 0.55})`; ctx.lineWidth = 2 + near * 3;
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(p.x, p.y, r, spin + i * TAU / 4, spin + i * TAU / 4 + 0.9); ctx.stroke(); }
  ctx.font = FONT; ctx.textAlign = "center"; ctx.fillStyle = `rgb(${rgb})`;
  ctx.fillText(str, p.x, p.y - r - 10);
}

// Mira adelantada: apuntando al círculo, el disparo llega a donde estará el enemigo.
function drawLead(me, at) {
  const lead = leadPoint(me);
  if (!lead) return;
  const p = at(lead.x, lead.y, lead.z), t = at(lead.target.x, lead.target.y, lead.target.z ?? 0);
  if (!p) return;
  const col = lead.onAim ? "#5cf0a5" : "#ffc619";
  if (t) { ctx.strokeStyle = "rgba(255,198,25,0.35)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(t.x, t.y); ctx.lineTo(p.x, p.y); ctx.stroke(); }
  ctx.strokeStyle = col; ctx.lineWidth = lead.onAim ? 3 : 2;
  ctx.beginPath(); ctx.arc(p.x, p.y, 13, 0, TAU); ctx.stroke();
  ctx.fillStyle = col; ctx.beginPath(); ctx.arc(p.x, p.y, 2.5, 0, TAU); ctx.fill();
}
