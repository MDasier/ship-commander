// @ts-nocheck
// ── Render del modo Online: estación, puertas, láser de minado y su HUD ──
// Solo dibuja: posiciones, calor y carga llegan del servidor (server/online/).
import { S } from "../state";
import { canvas, ctx, getMe, worldToScreen } from "./canvas";
import { bindingText } from "../controls";
import { buildShipPath } from "../shapes";
import { i18nt } from "../../i18n.js";
import { cockpitPoint, drawCockpitWaypoint } from "./cockpit";
import { missionStatus, missionTitle } from "../missions";
import { spawnOreSpark } from "../../particles.js";
import { setMiningSound } from "../../sounds.js";

export const ORE_COLORS = {
  ferrite: "#e08a4a", silica: "#a8f0ff", cobalt: "#5aa2ff", titanite: "#ff6fae", heliox: "#ffe066", umbrite: "#b06bff",
  scrap: "#9aa7b5", parts: "#6ff0d0", crate: "#c9a26b",
  ferrite_r: "#ffb277", silica_r: "#dcfaff", cobalt_r: "#96c6ff", titanite_r: "#ffa8cf", heliox_r: "#fff2ad", umbrite_r: "#d3a8ff",
  rations: "#b5d46a", meds: "#ff8a8a", chips: "#55e0c0", contraband: "#ff5a4a",
};
const SALVAGE = ["scrap", "parts"];
const FONT = "'Courier New', monospace";
const TAU = Math.PI * 2;

const offscreen = (pos, r) =>
  pos.x < -r || pos.y < -r || pos.x > canvas.width + r || pos.y > canvas.height + r;

// ── Estación y puertas (debajo de las naves) ─────────────────
export function drawZoneStructures(camX, camY) {
  if (!S.online) return;
  const { station, gates } = S.online.zone;
  if (station) drawStation(worldToScreen(station.x, station.y, camX, camY));
  gates.forEach(g => drawGate(worldToScreen(g.x, g.y, camX, camY)));
  S.wrecks.forEach(w => drawWreck(w, worldToScreen(w.x, w.y, camX, camY)));
}

// Señales reveladas por el escáner y progreso al investigarlas.
export function drawSignals(camX, camY) {
  const me = getMe();
  if (!S.online || !me?.signals) return;
  const now = performance.now();
  for (const s of me.signals) {
    const pos = worldToScreen(s.x, s.y, camX, camY);
    if (offscreen(pos, 200)) continue;
    paintSignal(pos.x, pos.y, 1, now);
  }
}

export function paintSignal(x, y, k, now) {
  ctx.save();
  ctx.translate(x, y); ctx.scale(k, k);
  for (let i = 0; i < 3; i++) {
    const f = (now / 1800 + i / 3) % 1;
    ctx.strokeStyle = `rgba(180,140,255,${0.7 * (1 - f)})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, 10 + f * 90, 0, TAU); ctx.stroke();
  }
  ctx.rotate(now / 1400);
  ctx.fillStyle = "#cdb5ff"; ctx.shadowColor = "#b48cff"; ctx.shadowBlur = 16;
  ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(9, 0); ctx.lineTo(0, 13); ctx.lineTo(-9, 0); ctx.closePath(); ctx.fill();
  ctx.restore();
}

// Tormenta solar: velo anaranjado con descargas.
function drawStorm() {
  if (S.event?.kind !== "storm") return;
  const now = performance.now();
  ctx.fillStyle = `rgba(255,120,30,${0.07 + 0.03 * Math.sin(now / 700)})`;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (Math.random() < 0.03) { ctx.fillStyle = "rgba(255,210,150,0.16)"; ctx.fillRect(0, 0, canvas.width, canvas.height); }
}

// Restos de una nave: silueta oscura con chispazos y lo que le queda dentro.
function drawWreck(w, pos) {
  if (offscreen(pos, 120)) return;
  ctx.save();
  ctx.translate(pos.x, pos.y); ctx.rotate(w.angle);
  ctx.beginPath(); buildShipPath(ctx, w.shipType);
  ctx.fillStyle = "#23262d"; ctx.fill();
  ctx.strokeStyle = "#565d69"; ctx.lineWidth = 1.5; ctx.stroke();
  if (Math.random() < 0.05) {
    ctx.strokeStyle = "#ffd98a"; ctx.lineWidth = 1.5;
    const x = (Math.random() - 0.5) * 40, y = (Math.random() - 0.5) * 24;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (Math.random() - 0.5) * 22, y + (Math.random() - 0.5) * 22); ctx.stroke();
  }
  ctx.restore();
  text(`${i18nt("online.wreck")} · ${w.left}`, pos.x, pos.y + 48, "#9aa7b5", `13px ${FONT}`);
}

function drawStation(pos) {
  if (offscreen(pos, 340)) return;
  ctx.save();
  ctx.translate(pos.x, pos.y);
  // Alcance de atraque
  ctx.strokeStyle = "rgba(255,198,25,0.16)";
  ctx.setLineDash([6, 14]);
  ctx.beginPath(); ctx.arc(0, 0, S.online.catalog.dockRange, 0, TAU); ctx.stroke();
  ctx.setLineDash([]);
  paintStation();
  ctx.restore();
}

// paintStation / paintGate pintan en el origen: las usan la vista cenital y la de cabina.
export function paintStation() {
  const now = performance.now();
  ctx.save();

  // Anillo habitable giratorio
  ctx.save();
  ctx.rotate(now / 22000);
  ctx.lineWidth = 26; ctx.strokeStyle = "#1c2230";
  ctx.beginPath(); ctx.arc(0, 0, 150, 0, TAU); ctx.stroke();
  ctx.lineWidth = 2; ctx.strokeStyle = "#46526b";
  for (const r of [137, 163]) { ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke(); }
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.rotate((i / 6) * TAU);
    ctx.fillStyle = "#232b3b"; ctx.fillRect(48, -7, 90, 14);
    ctx.strokeStyle = "#3d485e"; ctx.strokeRect(48, -7, 90, 14);
    ctx.fillStyle = "#2c3547"; ctx.fillRect(134, -24, 32, 48);
    ctx.strokeRect(134, -24, 32, 48);
    // Ventanas
    for (let w = -16; w <= 16; w += 8) {
      ctx.fillStyle = (i * 7 + w) % 3 === 0 ? "#ffd977" : "#ffc61955";
      ctx.fillRect(148, w - 1.5, 5, 3);
    }
    ctx.restore();
  }
  ctx.restore();

  // Núcleo
  const g = ctx.createRadialGradient(-14, -16, 4, 0, 0, 56);
  g.addColorStop(0, "#6b7a96"); g.addColorStop(0.55, "#2f394c"); g.addColorStop(1, "#141925");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, 54, 0, TAU); ctx.fill();
  ctx.strokeStyle = "#5b6a86"; ctx.lineWidth = 2; ctx.stroke();
  const glow = 0.55 + 0.45 * Math.sin(now / 600);
  ctx.strokeStyle = `rgba(255,198,25,${0.35 + 0.4 * glow})`;
  ctx.beginPath(); ctx.arc(0, 0, 32, 0, TAU); ctx.stroke();

  // Balizas
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    const on = Math.floor(now / 400) % 4 === i;
    ctx.fillStyle = on ? "#7dffb0" : "#1d5a3a";
    ctx.beginPath(); ctx.arc(Math.cos(a) * 190, Math.sin(a) * 190, on ? 5 : 3, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

function drawGate(pos) {
  if (offscreen(pos, 200)) return;
  ctx.save();
  ctx.translate(pos.x, pos.y);
  paintGate();
  ctx.restore();
}

// Nave en la que va el jugador: la suya o, de tripulante, la del piloto.
const myShip = () => {
  const me = getMe();
  return (me?.pilotingFor && S.players[me.pilotingFor]) || me;
};

export function paintGate() {
  const now = performance.now();
  const me = myShip();
  const charge = me?.jumpTicks ? 1 - me.jumpTicks / S.online.catalog.jumpTicks : 0;
  ctx.save();

  const g = ctx.createRadialGradient(0, 0, 10, 0, 0, 118);
  g.addColorStop(0, `rgba(190,225,255,${0.35 + charge * 0.6})`);
  g.addColorStop(0.5, `rgba(70,130,255,${0.22 + charge * 0.4})`);
  g.addColorStop(1, "rgba(40,60,200,0)");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, 118, 0, TAU); ctx.fill();

  // Espiral de energía
  ctx.strokeStyle = `rgba(150,200,255,${0.3 + charge * 0.6})`;
  ctx.lineWidth = 2;
  for (let k = 0; k < 3; k++) {
    ctx.beginPath();
    for (let i = 0; i <= 28; i++) {
      const f = i / 28;
      const a = (k / 3) * TAU + f * 3.4 - now / (900 - charge * 650);
      ctx.lineTo(Math.cos(a) * 104 * f, Math.sin(a) * 104 * f);
    }
    ctx.stroke();
  }

  // Aro exterior
  ctx.rotate(now / 9000);
  ctx.lineWidth = 14; ctx.strokeStyle = "#222b3d";
  ctx.beginPath(); ctx.arc(0, 0, 120, 0, TAU); ctx.stroke();
  ctx.lineWidth = 3; ctx.strokeStyle = "#6fa8ff";
  for (let i = 0; i < 8; i++) {
    ctx.beginPath(); ctx.arc(0, 0, 120, (i / 8) * TAU, (i / 8) * TAU + 0.35); ctx.stroke();
  }
  ctx.restore();
}

// ── Vetas de mineral sobre un asteroide (contexto ya trasladado a su centro) ──
export function drawOreVeins(ast) {
  // Las rocas de encima o de debajo del plano solo se minan volando en cabina
  if (!ast.ore || !(ast.oreLeft > 0) || ast.z === 1) return;
  const reach = ast.z === 0 ? 1 : 0.35;
  const color = ORE_COLORS[ast.ore] || "#fff";
  const rich = ast.oreLeft / ast.oreMax;
  const n = Math.max(2, Math.ceil(9 * rich));
  ctx.save();
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 10;
  for (let i = 0; i < n; i++) {
    // Posición estable por asteroide: ángulo áureo + su id
    const a = i * 2.399 + ast.id;
    const d = ast.r * 0.5 * Math.sqrt((i + 0.5) / 9);
    const s = 3 + ((ast.id * 7 + i * 5) % 5);
    ctx.globalAlpha = reach * (0.65 + 0.35 * Math.sin(performance.now() / 700 + i + ast.id));
    ctx.save();
    ctx.translate(Math.cos(a) * d, Math.sin(a) * d);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(s * 1.5, 0); ctx.lineTo(0, s * 0.7); ctx.lineTo(-s, 0); ctx.lineTo(0, -s * 0.7);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

// ── Láser de minado (de cualquier piloto) + fragmentos hacia la bodega ──
const chunks = [];
let lastCargo = 0;

export const cargoUsed = me => Object.values(me?.online?.cargo ?? {}).reduce((s, n) => s + n, 0);

// Color del rayo: naranja que enrojece con el calor, o verde si repara.
export const beamColor = (beam, heat) =>
  beam.kind === "repair" ? "70,255,160" : `255,${Math.round(190 - heat * 130)},${Math.round(90 - heat * 60)}`;

function targetOre(x, y) {
  if (S.wrecks.some(w => Math.hypot(w.x - x, w.y - y) < 44)) return ORE_COLORS.scrap;
  const a = S.asteroids.find(o => o.z === 0 && Math.hypot(o.x - x, o.y - y) < o.r + 6);
  return a && a.oreLeft > 0 ? ORE_COLORS[a.ore] : null;
}

// Recorre los fragmentos en vuelo (t = 0..1) y descarta los que ya han llegado.
export function eachChunk(now, fn) {
  for (let i = chunks.length - 1; i >= 0; i--) {
    const t = (now - chunks[i].t0) / 450;
    if (t >= 1) chunks.splice(i, 1);
    else fn(chunks[i], t);
  }
}

// Efectos comunes a las dos vistas: esquirlas, fragmentos extraídos y sonido.
export function updateMining() {
  if (!S.online) return;
  const now = performance.now();
  const me = getMe();
  for (const p of Object.values(S.players)) {
    if (p.dead || !p.mineBeam?.hit || p.mineBeam.kind === "repair" || Math.random() > 0.7) continue;
    spawnOreSpark(p.mineBeam.x, p.mineBeam.y, p.angle + Math.PI, targetOre(p.mineBeam.x, p.mineBeam.y) || "#8a8f99", p.mineBeam.z ?? 0);
  }
  // Cada unidad extraída es un fragmento que viaja del impacto a la nave
  const used = cargoUsed(me);
  if (me?.mineBeam?.hit && used > lastCargo) {
    chunks.push({ x: me.mineBeam.x, y: me.mineBeam.y, t0: now, color: targetOre(me.mineBeam.x, me.mineBeam.y) || "#ffc619" });
  }
  lastCargo = used;
  setMiningSound(me?.mineBeam && !me.dead ? (me.mineBeam.hit ? 0.3 + (me.mineHeat ?? 0) * 0.7 : 0.15) : 0);
}

export function drawMining(camX, camY) {
  if (!S.online) return;
  const now = performance.now();
  const me = getMe();

  for (const p of Object.values(S.players)) {
    if (!p.mineBeam || p.dead) continue;
    const heat = p.id === S.myId ? (p.mineHeat ?? 0) : 0.5;
    const from = worldToScreen(p.x + Math.cos(p.angle) * 34, p.y + Math.sin(p.angle) * 34, camX, camY);
    const to = worldToScreen(p.mineBeam.x, p.mineBeam.y, camX, camY);
    const hot = beamColor(p.mineBeam, heat);
    const flick = (0.75 + 0.25 * Math.sin(now / 28)) * (p.id === S.myId && p.mineBeam.kind !== "repair" ? 0.45 + S.toolPower * 0.55 : 1);

    ctx.save();
    ctx.lineCap = "round";
    ctx.globalCompositeOperation = "lighter";
    for (const [w, a] of [[13 + heat * 9, 0.14], [6 + heat * 3, 0.4], [2, 1]]) {
      ctx.strokeStyle = w === 2 ? `rgba(255,245,220,${flick})` : `rgba(${hot},${a * flick})`;
      ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y); ctx.stroke();
    }
    if (p.mineBeam.hit) {
      const R = 16 + heat * 16 + 4 * Math.sin(now / 40);
      const g = ctx.createRadialGradient(to.x, to.y, 0, to.x, to.y, R);
      g.addColorStop(0, "rgba(255,255,255,0.95)");
      g.addColorStop(0.35, `rgba(${hot},0.7)`);
      g.addColorStop(1, `rgba(${hot},0)`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(to.x, to.y, R, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  if (me) eachChunk(now, (c, f) => {
    const e = f * f;
    const pos = worldToScreen(c.x + (me.x - c.x) * e, c.y + (me.y - c.y) * e, camX, camY);
    ctx.save();
    ctx.translate(pos.x, pos.y); ctx.rotate(now / 120);
    ctx.fillStyle = c.color; ctx.shadowColor = c.color; ctx.shadowBlur = 12;
    ctx.fillRect(-4, -4, 8, 8);
    ctx.restore();
  });
}

// ── HUD ──────────────────────────────────────────────────────

function text(str, x, y, color, font = `14px ${FONT}`, align = "center") {
  // En cabina, la misma letra que el resto de su HUD
  ctx.textAlign = align; ctx.font = S.cockpitOn ? font.replace(FONT, "'Nunito Sans', sans-serif") : font; ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

// Flecha en el borde de la pantalla hacia un punto lejano, con su distancia.
function drawWaypoint(target, label, color, me, camX, camY) {
  if (S.cockpitOn) { drawCockpitWaypoint(target, label, color); return; }
  const pos = worldToScreen(target.x, target.y, camX, camY);
  // Margen lateral amplio: a los lados están la telemetría y la leyenda de controles
  const mx = Math.min(340, canvas.width * 0.24), m = 90;
  if (pos.x > 0 && pos.x < canvas.width && pos.y > 0 && pos.y < canvas.height) return;
  const cx = canvas.width / 2, cy = canvas.height / 2;
  const a = Math.atan2(pos.y - cy, pos.x - cx);
  const k = Math.min((cx - mx) / Math.abs(Math.cos(a) || 1e-6), (cy - m) / Math.abs(Math.sin(a) || 1e-6));
  const x = cx + Math.cos(a) * k, y = cy + Math.sin(a) * k;
  ctx.save();
  ctx.translate(x, y); ctx.rotate(a);
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-7, 8); ctx.lineTo(-3, 0); ctx.lineTo(-7, -8); ctx.closePath(); ctx.fill();
  ctx.restore();
  const km = (Math.hypot(target.x - me.x, target.y - me.y) / 1000).toFixed(1);
  text(`${label} ${km} km`, Math.max(100, Math.min(canvas.width - 100, x)), y + (y > cy ? -16 : 28), color, `13px ${FONT}`);
}

// Medidor de calor junto a la nave, con la franja óptima marcada.
function drawHeatGauge(me) {
  if (S.cockpitOn) return;                // en cabina va alrededor de la mira
  if (S.shipMeta?.[me.shipType]?.tool === "repair") return;
  const heat = Math.min(1, me.mineHeat ?? 0);
  if (heat <= 0.01 && !me.mineBeam && !me.mineLock) return;
  const [lo, hi] = me.mineSweet ?? [0.5, 0.82];
  const h = 130, w = 12, x = canvas.width / 2 + 74, top = canvas.height / 2 - h / 2;
  const inSweet = heat >= lo && heat <= hi;
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(x - 3, top - 3, w + 6, h + 6);
  ctx.fillStyle = "rgba(255,60,60,0.28)"; ctx.fillRect(x, top, w, h * (1 - hi));
  ctx.fillStyle = "rgba(41,204,122,0.38)"; ctx.fillRect(x, top + h * (1 - hi), w, h * (hi - lo));
  ctx.fillStyle = heat > hi ? "#ff4455" : inSweet ? "#29cc7a" : "#ffb347";
  ctx.fillRect(x + 3, top + h * (1 - heat), w - 6, h * heat);
  ctx.fillStyle = "#fff"; ctx.fillRect(x - 5, top + h * (1 - heat) - 1, w + 10, 2);
  // Triángulo: dónde acabará el calor si no se toca la potencia
  if (me.mineGoal != null) {
    const gy = top + h * (1 - Math.min(1.06, me.mineGoal));
    ctx.fillStyle = me.mineGoal >= 1 ? "#ff4455" : me.mineGoal >= lo && me.mineGoal <= hi ? "#29cc7a" : "#ffb347";
    ctx.beginPath(); ctx.moveTo(x - 6, gy); ctx.lineTo(x - 17, gy - 7); ctx.lineTo(x - 17, gy + 7); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  const label = me.mineLock ? "online.locked" : heat > hi ? "online.danger" : inSweet ? "online.sweet" : null;
  const crack = me.mineCrack ?? 0;
  if (crack > 0.03) {
    ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(x + 22, top + h + 6, 132, 10);
    ctx.fillStyle = "#ff3a30"; ctx.fillRect(x + 22, top + h + 6, 132 * Math.min(1, crack), 10);
    text(i18nt("online.cracking", { n: Math.round(crack * 100) }), x + 22, top + h + 32, "#ff7a6a", `bold 14px ${FONT}`, "left");
  }
  if (label) text(i18nt(label), x + 24, top + h * (1 - heat) + 5, me.mineLock || heat > hi ? "#ff6a64" : "#29cc7a", `bold 14px ${FONT}`, "left");
}

// Estado del láser y potencia, siempre a la vista en las naves de oficio.
function drawPower(me, y) {
  const tool = S.shipMeta?.[me.shipType]?.tool;
  if (!tool) return;
  const cx = canvas.width / 2, on = S.toolOn;
  const state = i18nt(on ? "online.toolOn" : "online.toolOff");
  if (tool === "repair") { text(state, cx, y, on ? "#46ffa0" : "#8f96a6", `14px ${FONT}`); return; }
  const w = 160, x = cx - w / 2;
  text(`${state} · ${i18nt("online.power")} ${Math.round(S.toolPower * 100)}%`, cx, y, on ? "#ffb347" : "#8f96a6", `14px ${FONT}`);
  ctx.fillStyle = "rgba(255,255,255,0.14)"; ctx.fillRect(x, y + 7, w, 4);
  ctx.fillStyle = on ? "#ffb347" : "#8f96a6"; ctx.fillRect(x, y + 7, w * S.toolPower, 4);
}

// Mejor precio conocido de una mercancía: { price, station, hot }.
function bestQuote(item) {
  let best = null;
  for (const [station, items] of Object.entries(S.profile?.market ?? {})) {
    const q = items[item];
    if (q && q.price > (best?.price ?? 0)) best = { price: q.price, station, hot: q.hot };
  }
  return best ?? { price: S.online.catalog.ores[item]?.price ?? 0, station: null };
}

// Dureza de una roca en palabras: cuánta potencia va a pedir.
function resistLabel(a) {
  const r = (S.online.catalog.ores[a.ore]?.hard ?? 0.5) * (a.mass ?? 1);
  return i18nt(r < 0.5 ? "rock.soft" : r < 0.85 ? "rock.medium" : "rock.hard");
}

// Asteroide con mineral que interesa ahora: el que se tiene delante o, si no, el más cercano.
function focusedOre(me) {
  let best = null, bestScore = Infinity;
  for (const a of S.asteroids) {
    if (!(a.oreLeft > 0) || (a.z !== 0 && !S.cockpitOn)) continue;
    const dx = a.x - me.x, dy = a.y - me.y, gap = Math.hypot(dx, dy) - a.r;
    if (gap > 900) continue;
    const off = Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - me.angle), Math.cos(Math.atan2(dy, dx) - me.angle)));
    const lift = S.cockpitOn ? Math.abs(Math.atan2((a.h ?? 0) - (me.z ?? 0), Math.hypot(dx, dy)) - S.pitch) : 0;
    const score = gap + (off + lift) * 700;
    if (score < bestScore) { bestScore = score; best = a; }
  }
  return best;
}

// Ficha de un resto para la Magpie: sus tres partes, cuál se está desguazando y qué hay.
const TIER_COLORS = [null, "#7dc8ff", "#c08bff", "#ffb347"];
function drawWreckInfo(me, camX, camY) {
  const near = S.wrecks.map(w => ({ w, d: Math.hypot(w.x - me.x, w.y - me.y) })).filter(o => o.d < 800).sort((a, b) => a.d - b.d)[0];
  if (!near) return;
  const w = near.w, pos = S.cockpitOn ? cockpitPoint(w.x, w.y, w.z ?? 0) : worldToScreen(w.x, w.y, camX, camY);
  if (!pos) return;
  // Al lado del resto, hacia fuera, para no tapar ni la nave ni el radar
  const width = 300, side = pos.x < canvas.width / 2 ? -1 : 1;
  const x = S.cockpitOn ? canvas.width / 2 : Math.max(width / 2 + 20, Math.min(canvas.width - width / 2 - 20, pos.x + side * (width / 2 + 70)));
  const y = S.cockpitOn ? canvas.height * 0.13 : pos.y - 28;
  const picked = me.section ?? "hull";
  ctx.fillStyle = "rgba(10,8,18,0.82)"; ctx.fillRect(x - width / 2, y - 20, width, 98);
  const rows = [["hull", w.hull ? `${w.hull}` : "—", "#c3ccd8"], ["bay", w.bay ? `${w.bay}` : "—", "#6ff0d0"],
    ["core", w.core ? `${i18nt(`module.${w.core.kind}`)} ${"★".repeat(w.core.tier)}` : "—", w.core ? TIER_COLORS[w.core.tier] : "#7c8596"]];
  rows.forEach(([id, value, color], i) => {
    const ry = y + i * 23, on = id === picked;
    if (on) { ctx.fillStyle = "rgba(255,198,25,0.2)"; ctx.fillRect(x - width / 2, ry - 16, width, 22); }
    if (id === "core" && w.core?.f) { ctx.fillStyle = "rgba(255,179,71,0.35)"; ctx.fillRect(x - width / 2, ry - 16, width * w.core.f, 22); }
    text(i18nt(`section.${id}`), x - width / 2 + 12, ry, on ? "#ffc619" : "#d9d9d9", `${on ? "bold " : ""}14px ${FONT}`, "left");
    text(value, x + width / 2 - 12, ry, color, `bold 14px ${FONT}`, "right");
  });
  text(`[${bindingText("section")}] ${i18nt("section.change")}`, x, y + 71, "#9aa3b2", `13px ${FONT}`);
}

// Ficha de la roca: mineral, precio por unidad y lo que vale lo que le queda.
function drawOreInfo(me, camX, camY) {
  const a = focusedOre(me);
  if (!a) return;
  const main = bestQuote(a.ore), mix = a.ore2 ? a.mix : 0;
  const unit = main.price * (1 - mix) + (a.ore2 ? bestQuote(a.ore2).price * mix : 0);
  const unstable = (S.online.catalog.ores[a.ore]?.unstable ?? 0) > 0.1;
  const pos = S.cockpitOn ? cockpitPoint(a.x, a.y, a.h ?? 0) : worldToScreen(a.x, a.y, camX, camY);
  if (!pos) return;
  // La ficha va al lado contrario de la nave, para no taparla (en cabina, sin salirse al borde)
  const edge = S.cockpitOn ? canvas.width * 0.27 : 130;
  const x = Math.max(edge, Math.min(canvas.width - edge, pos.x));
  const y = S.cockpitOn ? canvas.height * 0.14
    : a.y < me.y ? Math.max(120, pos.y - a.r - 66) : pos.y + a.r + 26;
  ctx.fillStyle = "rgba(10,8,18,0.78)"; ctx.fillRect(x - 122, y - 18, 244, a.ore2 ? 80 : 62);
  text(`${i18nt(`ore.${a.ore}`)} · ${main.price} cr`, x, y, ORE_COLORS[a.ore] || "#fff", `bold 15px ${FONT}`);
  let ly = y;
  if (a.ore2) text(i18nt("rock.mix", { p: Math.round(mix * 100), item: i18nt(`ore.${a.ore2}`) }), x, ly += 18, ORE_COLORS[a.ore2], `13px ${FONT}`);
  text(i18nt("online.rockValue", { n: a.oreLeft, value: Math.round(a.oreLeft * unit).toLocaleString() }), x, ly += 18, "#d9d9d9", `13px ${FONT}`);
  text(`${resistLabel(a)}${unstable ? ` · ${i18nt("rock.unstable")}` : ""}`, x, ly += 18, unstable ? "#ffb347" : "#b9bbbe", `13px ${FONT}`);
}

// Tabla de precios, del más valioso al menos.
function drawOrePrices() {
  const x = 24;
  const salvager = S.shipMeta?.[getMe().shipType]?.tool === "salvage";
  let y = 276;
  text(i18nt("online.orePrices"), x, y, "#74767d", `13px ${FONT}`, "left");
  // Solo lo que se puede sacar en esta zona, con la estación que mejor lo paga ahora
  const items = salvager ? SALVAGE : S.online.zone.ores;
  for (const [ore, q] of items.map(o => [o, bestQuote(o)]).sort((a, b) => b[1].price - a[1].price)) {
    y += 22;
    ctx.fillStyle = ORE_COLORS[ore] || "#fff"; ctx.fillRect(x, y - 9, 9, 9);
    text(i18nt(`ore.${ore}`), x + 18, y, "#d9d9d9", `14px ${FONT}`, "left");
    text(`${q.price} cr`, x + 150, y, q.hot ? "#5cf0a5" : "#ffc619", `${q.hot ? "bold " : ""}14px ${FONT}`, "right");
    if (q.station) text(i18nt(`station.${q.station}`), x + 162, y, "#8f96a6", `13px ${FONT}`, "left");
  }
}

// ── Grupo, jefe y avisos ─────────────────────────────────────

// Marcos de vida de compañeros contratados y del grupo (lo que mira un sanador).
function drawParty(me, top) {
  let y = top;
  const x = 24, w = 190;
  for (const m of me.party ?? []) {
    const frac = Math.max(0, m.hp / m.maxHp);
    ctx.globalAlpha = m.away ? 0.45 : 1;
    ctx.fillStyle = "rgba(8,10,18,0.7)"; ctx.fillRect(x - 6, y - 15, w + 12, 40);
    text(m.name, x, y, m.dead ? "#ff5a5a" : "#e8e8ee", `bold 13px ${FONT}`, "left");
    text(m.away ? i18nt("group.away") : m.dead ? "✕" : `${m.hp}`, x + w, y, "#b9bbbe", `13px ${FONT}`, "right");
    ctx.fillStyle = "#aaddff"; ctx.fillRect(x, y + 6, w * (m.maxShield ? m.shield / m.maxShield : 0), 4);
    ctx.fillStyle = "#1b2230"; ctx.fillRect(x, y + 12, w, 7);
    ctx.fillStyle = frac > 0.5 ? "#29cc7a" : frac > 0.25 ? "#ffaa00" : "#ff3355"; ctx.fillRect(x, y + 12, w * frac, 7);
    ctx.globalAlpha = 1;
    y += 48;
  }
}

function drawBossBar() {
  const b = Object.values(S.players).find(p => p.boss && !p.dead);
  if (!b) return;
  const w = Math.min(620, canvas.width * 0.42), x = canvas.width / 2 - w / 2, y = 112;
  text(b.name, canvas.width / 2, y - 8, "#ff8a94", `bold 17px ${FONT}`);
  ctx.fillStyle = "rgba(0,0,0,0.7)"; ctx.fillRect(x - 3, y - 1, w + 6, 22);
  ctx.fillStyle = "#aaddff"; ctx.fillRect(x, y + 1, w * Math.max(0, (b.shield || 0) / (b.maxShield || 1)), 4);
  const g = ctx.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, "#8e1530"); g.addColorStop(1, "#ff4560");
  ctx.fillStyle = g; ctx.fillRect(x, y + 7, w * Math.max(0, b.hp / b.maxHp), 11);
  // Marcas de cambio de fase
  ctx.fillStyle = "#fff";
  for (const f of [0.33, 0.66]) ctx.fillRect(x + w * f - 1, y + 5, 2, 15);
  // Qué hay que hacer ahora mismo
  const c = b.cast;
  if (c) {
    const siphon = c.kind === "siphon", f = siphon ? Math.max(0, c.left / 380) : 1 - c.t / c.max;
    ctx.fillStyle = "rgba(0,0,0,0.7)"; ctx.fillRect(x + w * 0.2, y + 28, w * 0.6, 12);
    ctx.fillStyle = siphon ? "#46ff9a" : "#ff9a48"; ctx.fillRect(x + w * 0.2, y + 28, w * 0.6 * f, 12);
    text(i18nt(siphon ? "boss.doBreak" : "boss.doHide", { n: Math.ceil(c.t / 60) }), canvas.width / 2, y + 58, siphon ? "#7dffb8" : "#ffc08a", `bold 15px ${FONT}`);
  } else if (b.immune) text(i18nt("boss.doPylons"), canvas.width / 2, y + 40, "#ff8aac", `bold 15px ${FONT}`);
  else if (b.exposed > 0) text(i18nt("boss.doBurst"), canvas.width / 2, y + 40, "#7dffb8", `bold 15px ${FONT}`);
  if (S.hazards.some(h => h.kind === "mark" && h.target === S.myId)) text(i18nt("boss.marked"), canvas.width / 2, canvas.height / 2 - 120, "#ff5a6a", `bold 22px ${FONT}`);
}

// Aviso grande y breve para toda la zona (fases del jefe, eventos).
function drawBanner() {
  const b = S.banner;
  const t = b ? performance.now() - b.at : Infinity;
  if (t > 4500) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, t / 250, (4500 - t) / 700);
  const color = b.tone === "good" ? "#5cf0a5" : b.tone === "danger" ? "#ff5a6a" : "#ffc619";
  ctx.shadowColor = color; ctx.shadowBlur = 22;
  text(i18nt(b.key, b.vars), canvas.width / 2, canvas.height * 0.27, color, `bold 32px ${FONT}`);
  ctx.shadowBlur = 0;
  if (i18nt(`${b.key}.sub`) !== `${b.key}.sub`) text(i18nt(`${b.key}.sub`, b.vars), canvas.width / 2, canvas.height * 0.27 + 30, "#e8e8ee", `16px ${FONT}`);
  ctx.restore();
}

// Marcas sobre el mapa: escudo del tanque, y las mecánicas del jefe (burbujas, marcas,
// pilones, canalizaciones y el rayo que prepara).
export function drawRoleMarks(camX, camY) {
  if (!S.online) return;
  const now = performance.now();
  for (const h of S.hazards) {
    const pos = worldToScreen(h.x, h.y, camX, camY), left = Math.max(0, h.t / h.max), safe = h.kind === "bubble";
    const rgb = safe ? "70,255,170" : "255,60,80";
    const g = ctx.createRadialGradient(pos.x, pos.y, h.r * 0.4, pos.x, pos.y, h.r);
    g.addColorStop(0, `rgba(${rgb},0.05)`); g.addColorStop(1, `rgba(${rgb},${safe ? 0.3 : 0.16 + 0.14 * Math.sin(now / 90)})`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(pos.x, pos.y, h.r, 0, TAU); ctx.fill();
    ctx.strokeStyle = `rgba(${rgb},0.95)`; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(pos.x, pos.y, h.r, -Math.PI / 2, -Math.PI / 2 + TAU * left); ctx.stroke();
  }
  const boss = Object.values(S.players).find(p => p.boss && !p.dead);
  if (boss) {
    const b = worldToScreen(boss.x, boss.y, camX, camY);
    for (const p of Object.values(S.players)) {
      if (p.shipType !== "pylon" || p.dead) continue;
      const a = worldToScreen(p.x, p.y, camX, camY);
      ctx.strokeStyle = `rgba(255,80,130,${0.55 + 0.3 * Math.sin(now / 70)})`; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    const ring = boss.immune ? "255,80,130" : boss.exposed > 0 ? "92,240,165" : boss.cast ? "255,150,60" : null;
    if (ring) { ctx.strokeStyle = `rgba(${ring},0.85)`; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(b.x, b.y, 165 + 6 * Math.sin(now / 120), 0, TAU); ctx.stroke(); }
  }
  for (const p of Object.values(S.players)) {
    if (p.dead) continue;
    const pos = worldToScreen(p.x, p.y, camX, camY);
    if (p.guardTicks > 0) {
      ctx.strokeStyle = `rgba(255,198,25,${0.5 + 0.3 * Math.sin(now / 90)})`; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(pos.x, pos.y, 58, 0, TAU); ctx.stroke();
    }
    if (p.windup > 0) {
      const f = 1 - p.windup / 96, len = 950;
      ctx.save();
      ctx.translate(pos.x, pos.y); ctx.rotate(p.windupAngle);
      ctx.fillStyle = `rgba(255,50,80,${0.12 + f * 0.25})`; ctx.fillRect(90, -26, len, 52);
      ctx.fillStyle = `rgba(255,120,140,${0.4 + f * 0.5})`; ctx.fillRect(90, -26 * (1 - f), len, 52 * (1 - f) + 2);
      ctx.restore();
    }
  }
}

// Niebla del Veil.
export function drawZoneFog(camX, camY) {
  if (S.online?.zone.id !== "veil") return;
  const now = performance.now();
  for (let i = 0; i < 5; i++) {
    const x = canvas.width * (0.5 + 0.55 * Math.sin(i * 2.1 + now / 40000)) - (camX * 0.12) % 300;
    const y = canvas.height * (0.5 + 0.5 * Math.cos(i * 1.7 + now / 52000)) - (camY * 0.12) % 300;
    const r = canvas.width * 0.42;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, i % 2 ? "rgba(120,50,170,0.16)" : "rgba(40,90,160,0.14)"); g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

// Nivel del piloto y misiones en curso, bajo los créditos.
function drawTracker(me) {
  const prof = me.online;
  if (!prof?.level) return;
  const x = canvas.width - 28;
  let y = S.cockpitOn ? 96 : 92;
  const w = 210, need = S.online.catalog.xpToNext[prof.level] || 1;
  text(i18nt("pilot.level", { n: prof.level }), x, y, "#d9d9d9", `13px ${FONT}`, "right");
  ctx.fillStyle = "rgba(255,255,255,0.12)"; ctx.fillRect(x - w, y + 8, w, 4);
  ctx.fillStyle = "#ffc619"; ctx.fillRect(x - w, y + 8, w * Math.min(1, prof.xp / need), 4);
  y += 40;
  for (const m of prof.missions) {
    const have = m.item ? Math.min(m.need, prof.cargo[m.item] || 0) : m.have;
    const done = m.type !== "haul" && have >= m.need;
    text(missionTitle(m), x, y, done ? "#29cc7a" : "#e8e8ee", `bold 14px ${FONT}`, "right");
    text(missionStatus(m, have), x, y + 18, done ? "#29cc7a" : "#b9bbbe", `13px ${FONT}`, "right");
    y += 46;
  }
}

// Puntos del mapa a los que mandan las misiones en curso.
function drawMissionWaypoints(me, camX, camY) {
  const { zone } = S.online;
  for (const m of me.online?.missions ?? []) {
    if (m.x != null && m.zone === zone.id && m.have < m.need) {
      drawWaypoint(m, m.target || i18nt("mission.target"), "#ff6a64", me, camX, camY);
    }
  }
}

// En zona sin ley: estado del seguro y precio de tu cabeza.
function drawLaw(me) {
  if (S.online.zone.safe) return;
  const y = 78, cx = canvas.width / 2;
  if (me.wanted) text(i18nt("law.wanted", { n: me.wanted }), cx, y, "#ff5a5a", `bold 14px ${FONT}`);
  else if (me.weaponsFree) text(`[${bindingText("weapons")}] ${i18nt("law.weaponsFree")}`, cx, y, "#ffb347", `13px ${FONT}`);
}

function drawCargo(me) {
  if (!me.cargoMax) return;
  const used = cargoUsed(me), w = 220, x = canvas.width / 2 - w / 2, y = canvas.height - 62;
  ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.fillRect(x - 2, y - 2, w + 4, 14);
  let cx = x;
  for (const [ore, n] of Object.entries(me.online.cargo)) {
    const seg = (n / me.cargoMax) * w;
    ctx.fillStyle = ORE_COLORS[ore] || "#fff"; ctx.fillRect(cx, y, seg, 10);
    cx += seg;
  }
  text(`${i18nt("online.cargo")} ${used}/${me.cargoMax}`, canvas.width / 2, y + 28, used >= me.cargoMax ? "#ffc619" : "#b9bbbe");
}

export function drawOnlineHud(camX, camY) {
  if (!S.online) return;
  const me = getMe();
  const { zone, catalog } = S.online;
  const cx = canvas.width / 2;
  ctx.save();

  drawJumpEffects(myShip());
  if (!me) { ctx.restore(); return; }

  drawStorm();
  drawBossBar();
  drawBanner();
  text(i18nt(`zone.${zone.id}`).toUpperCase(), cx, 36, "#d9d9d9", `bold 18px ${FONT}`);
  text(i18nt(zone.safe ? "online.safe" : "online.lawless"), cx, 56, zone.safe ? "#29cc7a" : "#ff5a5a", `13px ${FONT}`);
  text(`${(me.online?.credits ?? 0).toLocaleString()} cr`, canvas.width - 28, 36, "#ffc619", `bold 18px ${FONT}`, "right");

  if (me.dead) {
    text(i18nt("online.destroyed"), cx, canvas.height / 2 - 20, "#ff5a5a", `bold 40px ${FONT}`);
    text(i18nt("online.towing"), cx, canvas.height / 2 + 16, "#d9d9d9", `16px ${FONT}`);
    ctx.restore();
    return;
  }

  const dist = o => Math.hypot(o.x - me.x, o.y - me.y);
  if (!me.docked) {
    if (zone.station) drawWaypoint(zone.station, i18nt(`station.${zone.id}`), "#ffc619", me, camX, camY);
    drawMissionWaypoints(me, camX, camY);
    drawTracker(me);
    zone.gates.forEach(g => drawWaypoint(g, i18nt(`zone.${g.to}`), "#6fa8ff", me, camX, camY));
    if (zone.lair && dist(zone.lair) > 1600) drawWaypoint(zone.lair, "Varga", "#ff5a6a", me, camX, camY);
    const showsPrices = !S.cockpitOn && !me.pilotingFor && ["mine", "salvage"].includes(S.shipMeta?.[me.shipType]?.tool);
    for (const s of me.signals ?? []) drawWaypoint(s, i18nt("explore.signal"), "#b48cff", me, camX, camY);
    if (S.event?.x != null) drawWaypoint(S.event, i18nt(`event.${S.event.kind}.mark`), S.event.kind === "raid" ? "#ff5a6a" : "#7dffb0", me, camX, camY);
    if (S.event) text(i18nt(`event.${S.event.kind}.now`), cx, 98, "#ffb347", `13px ${FONT}`);
    if (me.probe > 0) {
      const w = 220, y = canvas.height / 2 + 92;
      ctx.fillStyle = "rgba(0,0,0,0.65)"; ctx.fillRect(cx - w / 2 - 3, y - 3, w + 6, 14);
      ctx.fillStyle = "#b48cff"; ctx.fillRect(cx - w / 2, y, w * me.probe, 8);
      text(i18nt("explore.probing"), cx, y + 28, "#cdb5ff", `14px ${FONT}`);
    }
    drawParty(me, showsPrices ? 384 : S.cockpitOn ? 120 : 290);

    const key = bindingText("interact");
    const gate = zone.gates.find(g => dist(g) < catalog.gateRange);
    let prompt = null;
    if (myShip().jumpTicks) prompt = i18nt("online.jumping");
    else if (me.pilotingFor) prompt = null;      // atracar y saltar lo decide el piloto
    else if (zone.station && dist(zone.station) < catalog.dockRange) prompt = `[${key}] ${i18nt("online.dock")}`;
    else if (gate && (me.online?.level ?? 1) < gate.min) prompt = i18nt("online.gateLocked", { n: gate.min });
    else if (gate) prompt = `[${key}] ${i18nt("online.jumpTo", { zone: i18nt(`zone.${gate.to}`) })}`;
    if (prompt) {
      const y = canvas.height / 2 + 120;
      ctx.font = `bold 18px ${FONT}`;
      const w = ctx.measureText(prompt).width + 36;
      ctx.fillStyle = "rgba(10,8,18,0.88)"; ctx.fillRect(cx - w / 2, y - 25, w, 38);
      ctx.strokeStyle = "rgba(255,198,25,0.5)"; ctx.lineWidth = 1; ctx.strokeRect(cx - w / 2, y - 25, w, 38);
      text(prompt, cx, y, "#ffc619", `bold 18px ${FONT}`);
    }

    if (me.pilotingFor) {
      if (!S.cockpitOn) text(i18nt("online.ridingHint", { name: myShip().name || "" }), cx, canvas.height - 48, "#d9d9d9");
      ctx.restore();
      return;
    }

    const tool = S.shipMeta?.[me.shipType]?.tool;
    if (tool === "mine") drawOreInfo(me, camX, camY);
    if (tool === "salvage") drawWreckInfo(me, camX, camY);
    drawLaw(me);
    drawHeatGauge(me);
    if (!S.cockpitOn) {                   // en cabina, láser y bodega van en el salpicadero
      drawPower(me, canvas.height - 84);
      drawCargo(me);
      if (tool === "mine" || tool === "salvage") drawOrePrices();
    }
  }
  ctx.restore();
}

// Estelas mientras carga el salto; destello y rótulo de la zona al llegar.
function drawJumpEffects(me) {
  const now = performance.now();
  const cx = canvas.width / 2, cy = canvas.height / 2;
  if (me?.jumpTicks) {
    const f = 1 - me.jumpTicks / S.online.catalog.jumpTicks;
    const R = Math.hypot(cx, cy);
    ctx.save();
    ctx.strokeStyle = `rgba(150,200,255,${0.15 + f * 0.6})`;
    ctx.lineWidth = 1 + f * 2;
    ctx.beginPath();
    for (let i = 0; i < 90; i++) {
      const a = i * 2.399;
      const r = 120 + ((i * 97 + now * (0.4 + f * 2.2)) % R);
      const len = 10 + f * f * 260;
      ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      ctx.lineTo(cx + Math.cos(a) * (r + len), cy + Math.sin(a) * (r + len));
    }
    ctx.stroke();
    ctx.restore();
  }
  const t = now - S.zoneAt;
  if (t < 600) {
    ctx.fillStyle = `rgba(205,228,255,${0.9 * (1 - t / 600)})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  if (t < 3200 && !me?.docked) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, t / 400, (3200 - t) / 700);
    text(i18nt(`zone.${S.online.zone.id}`).toUpperCase(), cx, canvas.height * 0.28, "#fff", `bold 44px ${FONT}`);
    text(i18nt(`zone.${S.online.zone.id}.sub`), cx, canvas.height * 0.28 + 30, "#b9bbbe", `16px ${FONT}`);
    ctx.restore();
  }
}

// Estación, puertas y rocas en el radar.
export function drawOnlineRadar(x, y, size) {
  if (!S.online) return;
  const at = o => [x + (o.x / S.world.width - 0.5) * size, y + (o.y / S.world.height - 0.5) * size];
  for (const a of S.asteroids) {
    if (a.z !== 0) continue;
    const [px, py] = at(a);
    ctx.fillStyle = a.oreLeft > 0 ? ORE_COLORS[a.ore] + "aa" : "#555";
    ctx.fillRect(px - 0.75, py - 0.75, 1.5, 1.5);
  }
  if (S.online.zone.station) {
    const [px, py] = at(S.online.zone.station);
    ctx.strokeStyle = "#ffc619"; ctx.lineWidth = 1.5;
    ctx.strokeRect(px - 3, py - 3, 6, 6);
  }
  S.online.zone.gates.forEach(g => {
    const [px, py] = at(g);
    ctx.strokeStyle = "#6fa8ff"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(px, py, 3.5, 0, TAU); ctx.stroke();
  });
}
