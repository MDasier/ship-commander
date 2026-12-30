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

export const ORE_COLORS = { ferrite: "#e08a4a", cobalt: "#5aa2ff", heliox: "#ffe066", scrap: "#9aa7b5", parts: "#6ff0d0", crate: "#c9a26b" };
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
  if (!ast.ore || !(ast.oreLeft > 0)) return;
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
    ctx.globalAlpha = 0.65 + 0.35 * Math.sin(performance.now() / 700 + i + ast.id);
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
    if (p.dead || !p.mineBeam?.hit || Math.random() > 0.7) continue;
    spawnOreSpark(p.mineBeam.x, p.mineBeam.y, p.angle + Math.PI, targetOre(p.mineBeam.x, p.mineBeam.y) || "#8a8f99");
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
    const hot = `255,${Math.round(190 - heat * 130)},${Math.round(90 - heat * 60)}`;
    const flick = 0.75 + 0.25 * Math.sin(now / 28);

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
  ctx.textAlign = align; ctx.font = font; ctx.fillStyle = color;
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
  const heat = Math.min(1, me.mineHeat ?? 0);
  if (heat <= 0.01 && !me.mineBeam && !me.mineLock) return;
  const [lo, hi] = S.online.catalog.sweet;
  const h = 130, w = 12, x = canvas.width / 2 + (S.cockpitOn ? 190 : 74), top = canvas.height / 2 - h / 2;
  const inSweet = heat >= lo && heat <= hi;
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(x - 3, top - 3, w + 6, h + 6);
  ctx.fillStyle = "rgba(255,60,60,0.28)"; ctx.fillRect(x, top, w, h * (1 - hi));
  ctx.fillStyle = "rgba(41,204,122,0.38)"; ctx.fillRect(x, top + h * (1 - hi), w, h * (hi - lo));
  ctx.fillStyle = heat > hi ? "#ff4455" : inSweet ? "#29cc7a" : "#ffb347";
  ctx.fillRect(x + 3, top + h * (1 - heat), w - 6, h * heat);
  ctx.fillStyle = "#fff"; ctx.fillRect(x - 5, top + h * (1 - heat) - 1, w + 10, 2);
  ctx.restore();
  const label = me.mineLock ? "online.locked" : heat > hi ? "online.danger" : inSweet ? "online.sweet" : null;
  if (label) text(i18nt(label), x + 24, top + h * (1 - heat) + 5, me.mineLock || heat > hi ? "#ff6a64" : "#29cc7a", `bold 14px ${FONT}`, "left");
}

// Asteroide con mineral que interesa ahora: el que se tiene delante o, si no, el más cercano.
function focusedOre(me) {
  let best = null, bestScore = Infinity;
  for (const a of S.asteroids) {
    if (!(a.oreLeft > 0)) continue;
    const dx = a.x - me.x, dy = a.y - me.y, gap = Math.hypot(dx, dy) - a.r;
    if (gap > 900) continue;
    const off = Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - me.angle), Math.cos(Math.atan2(dy, dx) - me.angle)));
    const score = gap + off * 700;
    if (score < bestScore) { bestScore = score; best = a; }
  }
  return best;
}

// Ficha de la roca: mineral, precio por unidad y lo que vale lo que le queda.
function drawOreInfo(me, camX, camY) {
  const a = focusedOre(me);
  if (!a) return;
  const price = S.online.catalog.ores[a.ore]?.price ?? 0;
  const pos = S.cockpitOn ? cockpitPoint(a.x, a.y) : worldToScreen(a.x, a.y, camX, camY);
  if (!pos) return;
  const x = Math.max(120, Math.min(canvas.width - 120, pos.x));
  const y = S.cockpitOn ? canvas.height * 0.2 : pos.y + a.r + 26;
  ctx.fillStyle = "rgba(10,8,18,0.78)"; ctx.fillRect(x - 104, y - 18, 208, 44);
  text(`${i18nt(`ore.${a.ore}`)} · ${price} cr`, x, y, ORE_COLORS[a.ore] || "#fff", `bold 15px ${FONT}`);
  text(i18nt("online.rockValue", { n: a.oreLeft, value: (a.oreLeft * price).toLocaleString() }), x, y + 18, "#d9d9d9", `13px ${FONT}`);
}

// Tabla de precios, del más valioso al menos.
function drawOrePrices() {
  const x = 24;
  const salvager = S.shipMeta?.[getMe().shipType]?.tool === "salvage";
  let y = 276;
  text(i18nt("online.orePrices"), x, y, "#74767d", `13px ${FONT}`, "left");
  for (const [ore, { price }] of Object.entries(S.online.catalog.ores).filter(([o]) => SALVAGE.includes(o) === salvager).sort((a, b) => b[1].price - a[1].price)) {
    y += 22;
    ctx.fillStyle = ORE_COLORS[ore] || "#fff"; ctx.fillRect(x, y - 9, 9, 9);
    text(i18nt(`ore.${ore}`), x + 18, y, "#d9d9d9", `14px ${FONT}`, "left");
    text(`${price} cr`, x + 150, y, "#ffc619", `14px ${FONT}`, "right");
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

  text(i18nt(`zone.${zone.id}`).toUpperCase(), cx, 36, "#d9d9d9", `bold 18px ${FONT}`);
  text(i18nt(zone.safe ? "online.safe" : "online.lawless"), cx, 56, zone.safe ? "#29cc7a" : "#ff5a5a", `13px ${FONT}`);
  text(`${(me.online?.credits ?? 0).toLocaleString()} cr`, canvas.width - 28, 36, "#ffc619", `bold 18px ${FONT}`, "right");

  if (me.dead) {
    text(i18nt("online.destroyed"), cx, canvas.height / 2 - 20, "#ff5a5a", `bold 40px ${FONT}`);
    text(i18nt("online.towing"), cx, canvas.height / 2 + 16, "#d9d9d9", `16px ${FONT}`);
    ctx.restore();
    return;
  }

  if (!me.docked) {
    if (zone.station) drawWaypoint(zone.station, i18nt(`station.${zone.id}`), "#ffc619", me, camX, camY);
    drawMissionWaypoints(me, camX, camY);
    drawTracker(me);
    zone.gates.forEach(g => drawWaypoint(g, i18nt(`zone.${g.to}`), "#6fa8ff", me, camX, camY));

    const key = bindingText("interact");
    const dist = o => Math.hypot(o.x - me.x, o.y - me.y);
    const gate = zone.gates.find(g => dist(g) < catalog.gateRange);
    let prompt = null;
    if (myShip().jumpTicks) prompt = i18nt("online.jumping");
    else if (me.pilotingFor) prompt = null;      // atracar y saltar lo decide el piloto
    else if (zone.station && dist(zone.station) < catalog.dockRange) prompt = `[${key}] ${i18nt("online.dock")}`;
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
    drawLaw(me);
    drawHeatGauge(me);
    if (!S.cockpitOn) {                   // en cabina la bodega va en la consola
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
