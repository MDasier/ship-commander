// @ts-nocheck
// ── Vista de cabina en primera persona ────────────────────────────────
// El juego es 2D: aquí se proyecta ese mismo plano visto desde dentro de la nave.
// Solo cambia el dibujo y la forma de apuntar (el ratón actúa como mando: cuanto más
// lejos del centro, más rápido gira). El servidor recibe el mismo targetAngle de siempre.
//
// Disponible en la minera (modo Online) y en las torretas de Gunship y Capital.
import { S } from "../state";
import { canvas, ctx, getMe } from "./canvas";
import { getShapeDef } from "../shapes";
import { bindingText } from "../controls";
import { i18nt } from "../../i18n.js";
import { forEachParticle } from "../../particles.js";
import { getAsteroidProps } from "./world";
import { ORE_COLORS, beamColor, cargoUsed, drawOreVeins, eachChunk, paintGate, paintSignal, paintStation } from "./online";

const TAU = Math.PI * 2;
const FONT = "'Courier New', monospace";
const NEAR = 12, FAR = 2600;
const DEAD_ZONE = 0.05;
const TURN_SPEED = { miner: 1.9, turret: 2.8 };   // rad/s con el ratón en el borde

const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// ── Activación ───────────────────────────────────────────────

function cockpitKind(me) {
  if (!me || me.dead || me.docked || S.winner) return null;
  if (me.pilotingFor) return S.players[me.pilotingFor] ? "turret" : null;
  return S.online && S.shipMeta?.[me.shipType]?.tool ? "miner" : null;
}

export function toggleCockpit() {
  if (cockpitKind(getMe())) S.cockpit = !S.cockpit;
}

// Se llama una vez por frame: decide si la vista está activa y actualiza el rumbo.
let kind = null, lastFrame = 0;
export function updateCockpit() {
  const me = getMe();
  const next = S.cockpit ? cockpitKind(me) : null;
  const now = performance.now();
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;

  if (next !== kind) {
    if (next) S.heading = startHeading(me, next);
    kind = next;
    S.cockpitOn = !!next;
    canvas.style.cursor = next ? "none" : "";
    window.dispatchEvent(new CustomEvent("cockpit", { detail: S.cockpitOn }));
  }
  if (!kind) return false;

  const off = clamp((S.mouseX - canvas.width / 2) / (canvas.width / 2), -1, 1);
  const pull = Math.max(0, Math.abs(off) - DEAD_ZONE) / (1 - DEAD_ZONE);
  S.heading = wrap(S.heading + Math.sign(off) * Math.pow(pull, 1.4) * TURN_SPEED[kind] * dt);
  return true;
}

function startHeading(me, k) {
  if (k === "miner") return me.angle;
  const ship = S.players[me.pilotingFor];
  return (ship.shipType === "capital" ? ship.turretAngles?.[me.id] : ship.turretAngle) ?? ship.angle;
}

// ── Cámara ───────────────────────────────────────────────────

const cam = { x: 0, y: 0, cos: 1, sin: 0, cx: 0, cy: 0, f: 1 };

function placeCamera(me) {
  const ship = me.pilotingFor ? S.players[me.pilotingFor] : me;
  cam.x = ship.x; cam.y = ship.y;
  if (kind === "turret" && ship.shipType === "capital") {
    const hp = getShapeDef("capital").turretHardpoints[(ship.gunnerIds || []).indexOf(me.id)];
    if (hp) {
      const c = Math.cos(ship.angle), s = Math.sin(ship.angle);
      cam.x += hp[0] * c - hp[1] * s; cam.y += hp[0] * s + hp[1] * c;
    }
  }
  cam.cos = Math.cos(S.heading); cam.sin = Math.sin(S.heading);
  cam.f = canvas.width / 2;                      // campo de visión de 90°
  const shake = S.shakeMag;
  cam.cx = canvas.width / 2 + (Math.random() - 0.5) * shake * 2;
  cam.cy = canvas.height * 0.44 + (Math.random() - 0.5) * shake * 2;
  return ship;
}

// Punto del mundo (con altura z sobre el plano) → pantalla. null si queda detrás.
function project(x, y, z = 0) {
  const dx = x - cam.x, dy = y - cam.y;
  const depth = dx * cam.cos + dy * cam.sin;
  if (depth < NEAR) return null;
  const k = cam.f / depth;
  return { x: cam.cx + (dy * cam.cos - dx * cam.sin) * k, y: cam.cy - z * k, k, depth };
}

// Para que otros módulos sitúen etiquetas en esta vista. Fuera de campo → null.
export function cockpitPoint(x, y) {
  const p = project(x, y);
  return p && p.x > 0 && p.x < canvas.width ? p : null;
}

const fog = depth => clamp(1.15 - depth / FAR, 0.4, 1);

function line3(x1, y1, z1, x2, y2, z2, width, color) {
  // Recorta contra el plano cercano para que un rayo que nos cruza no desaparezca
  const d1 = (x1 - cam.x) * cam.cos + (y1 - cam.y) * cam.sin;
  const d2 = (x2 - cam.x) * cam.cos + (y2 - cam.y) * cam.sin;
  if (d1 < NEAR && d2 < NEAR) return;
  const cut = (ax, ay, az, da, bx, by, bz, db) => {
    if (da >= NEAR) return project(ax, ay, az);
    const t = (NEAR + 0.01 - da) / (db - da);
    return project(ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t);
  };
  const a = cut(x1, y1, z1, d1, x2, y2, z2, d2), b = cut(x2, y2, z2, d2, x1, y1, z1, d1);
  if (!a || !b) return;
  ctx.strokeStyle = color;
  ctx.lineWidth = clamp(width * Math.max(a.k, b.k), 1, 14);
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
}

function glow(p, radius, color, alpha = 1, maxR = 260) {
  const r = clamp(radius * p.k, 1.5, maxR);
  if (p.x < -r || p.x > canvas.width + r) return;
  const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
  g.addColorStop(0, "#ffffff"); g.addColorStop(0.3, color); g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill();
  ctx.globalAlpha = 1;
}

// ── Fondo ────────────────────────────────────────────────────

const SKY = Array.from({ length: 900 }, () => ({
  az: Math.random() * TAU, el: (Math.random() - 0.5) * 1.5, s: Math.random() * 1.5 + 0.4, a: Math.random() * 0.7 + 0.25,
}));
const NEBULAE = [
  { az: 0.4, el: 0.18, r: 0.75, c: "70,60,190" }, { az: 2.2, el: -0.12, r: 0.6, c: "160,60,120" },
  { az: 3.9, el: 0.22, r: 0.85, c: "30,110,150" }, { az: 5.3, el: 0.02, r: 0.5, c: "190,120,40" },
];

function drawSky() {
  ctx.fillStyle = "#04040a";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (const n of NEBULAE) {
    const da = wrap(n.az - S.heading);
    if (Math.abs(da) > 1.25) continue;
    const x = cam.cx + Math.tan(da) * cam.f, y = cam.cy - n.el * cam.f, r = n.r * cam.f;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${n.c},0.2)`); g.addColorStop(1, `rgba(${n.c},0)`);
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.fillStyle = "#fff";
  for (const s of SKY) {
    const da = wrap(s.az - S.heading);
    if (Math.abs(da) > 0.82) continue;
    ctx.globalAlpha = s.a;
    ctx.fillRect(cam.cx + Math.tan(da) * cam.f, cam.cy - (Math.tan(s.el) * cam.f) / Math.cos(da), s.s, s.s);
  }
  ctx.globalAlpha = 1;
}

// Polvo fijo en el mundo: es lo que da sensación de velocidad.
function drawDust(ship) {
  const CELL = 150, R = 6;
  const gx = Math.floor(cam.x / CELL), gy = Math.floor(cam.y / CELL);
  const vx = (ship.vx || 0) * 2, vy = (ship.vy || 0) * 2;
  ctx.lineCap = "round";
  for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) {
    const h = Math.abs(Math.sin((gx + i) * 127.1 + (gy + j) * 311.7) * 43758.5453);
    const u = h % 1, v = (h * 7.31) % 1, w = (h * 13.7) % 1;
    const x = (gx + i + u) * CELL, y = (gy + j + v) * CELL, z = (w - 0.5) * 260;
    const p = project(x, y, z);
    if (!p || p.depth > 900) continue;
    ctx.globalAlpha = 0.5 * (1 - p.depth / 900);
    line3(x, y, z, x + vx + 0.4, y + vy, z, 0.7, "#a9b8d8");
  }
  ctx.globalAlpha = 1;
}

// ── Objetos ──────────────────────────────────────────────────

// Roca facetada: anillo exterior + interior, cada cara con su luz.
function drawAsteroid(a) {
  const dx = a.x - cam.x, dy = a.y - cam.y, d = Math.hypot(dx, dy);
  const bearing = wrap(Math.atan2(dy, dx) - S.heading);
  // Tamaño angular real: una roca pegada a la nave llena la vista sin deformarse
  const half = Math.asin(Math.min(0.97, (a.r * 0.9) / d));
  const left = clamp(bearing - half, -1.5, 1.5), right = clamp(bearing + half, -1.5, 1.5);
  if (right < -0.95 || left > 0.95 || right - left < 0.002) return;
  const x1 = Math.tan(left) * cam.f, x2 = Math.tan(right) * cam.f;
  const k = (x2 - x1) / 2 / a.r;
  // Las rocas sólidas están casi en el plano; las de fondo/cobertura, por debajo/encima
  const height = a.z === 0 ? Math.sin(a.x) * a.r * 0.18 : a.z * (a.r + 90);
  const light = fog(d) * (a.z === -1 ? 0.55 : 1);
  const { pts, colorIdx } = getAsteroidProps(a);
  const base = 74 + colorIdx * 13;
  const tone = s => {
    const v = clamp(base * (0.75 + s) * light, 0, 235);
    return `rgb(${v | 0},${(v * 0.95) | 0},${(v * 0.9) | 0})`;
  };

  ctx.save();
  ctx.translate(cam.cx + (x1 + x2) / 2, cam.cy - height * k);
  ctx.scale(k, k);
  const n = pts.length;
  const inner = pts.map(([x, y], i) => [x * (0.5 + 0.12 * Math.sin(i * 5 + a.r)) - a.r * 0.08, y * (0.5 + 0.12 * Math.cos(i * 3 + a.r)) - a.r * 0.1]);
  ctx.lineWidth = 0.7; ctx.lineJoin = "round";
  const face = (poly, shade) => {
    ctx.beginPath();
    poly.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = ctx.strokeStyle = tone(shade);
    ctx.fill(); ctx.stroke();
  };
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const mid = Math.atan2(pts[i][1] + pts[j][1], pts[i][0] + pts[j][0]);
    face([pts[i], pts[j], inner[j]], Math.cos(mid + 2.2) * 0.55);
    face([pts[i], inner[j], inner[i]], Math.cos(mid + 2.0) * 0.42 + 0.08);
    face([inner[i], inner[j], [-a.r * 0.1, -a.r * 0.12]], Math.cos(mid + 2.2) * 0.2 + 0.4);
  }
  if (d < 1700) drawOreVeins(a);
  ctx.restore();
}

// Casco 3D a partir de la silueta 2D: cada borde sube y baja hacia una quilla central.
const meshes = new Map();
function shipMesh(type) {
  if (meshes.has(type)) return meshes.get(type);
  const body = getShapeDef(type).body;
  const halfW = Math.max(...body.map(p => Math.abs(p[1])));
  const h = clamp(halfW * 0.42, 6, 26);
  const mesh = { body, inner: body.map(([x, y]) => [x * 0.55, y * 0.32]), h, size: Math.max(halfW, body[0][0]) };
  meshes.set(type, mesh);
  return mesh;
}

function drawShip3d(p, me) {
  const c = project(p.x, p.y);
  if (!c || c.depth > FAR || Math.abs(c.x - cam.cx) > canvas.width) return;
  const { body, inner, h, size } = shipMesh(p.shipType);
  const cos = Math.cos(p.angle), sin = Math.sin(p.angle);
  const at = ([x, y], z) => project(p.x + x * cos - y * sin, p.y + x * sin + y * cos, z);
  const base = p.dead ? [70, 70, 70] : p.team === "green" ? [38, 178, 112] : [205, 62, 82];
  const light = fog(c.depth);

  const faces = [];
  for (let i = 0; i < body.length; i++) {
    const j = (i + 1) % body.length;
    for (const side of [1, -1]) {
      const quad = [at(body[i], 0), at(body[j], 0), at(inner[j], h * side), at(inner[i], h * side)];
      if (quad.some(q => !q)) continue;
      const facing = Math.atan2(body[j][1] + body[i][1], body[j][0] + body[i][0]) + p.angle - S.heading;
      faces.push({ quad, depth: quad.reduce((s, q) => s + q.depth, 0), shade: (side > 0 ? 0.95 : 0.45) + 0.3 * Math.sin(facing) });
    }
  }
  faces.sort((a, b) => b.depth - a.depth);
  for (const { quad, shade } of faces) {
    const m = clamp(shade * light, 0.08, 1.25);
    ctx.fillStyle = ctx.strokeStyle = p.hitFlash > 0 ? "#ffffff" : `rgb(${base.map(v => (v * m) | 0).join(",")})`;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    quad.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  if (p.dead) return;

  ctx.globalCompositeOperation = "lighter";
  const tail = at(getShapeDef(p.shipType).engine[1], 0);
  if (tail && Math.hypot(p.vx, p.vy) > 1.5) glow(tail, 13 + Math.random() * 4, "#ff9a3d", 0.8 * light);
  if ((p.shieldFlash ?? 0) > 0) glow(c, size * 1.7, "#7fc4ff", (p.shieldFlash / 12) * 0.5);
  ctx.globalCompositeOperation = "source-over";

  // Marco con nombre, distancia y casco
  const enemy = p.team !== me.team;
  if (enemy && c.depth > (p.radarSignature || 450)) return;
  const r = Math.max(16, size * c.k * 1.25), q = r * 0.35;
  const col = p.id === S.targetId ? "#ffc619" : enemy ? "#ff5a6a" : "#4fe0a0";
  ctx.strokeStyle = col; ctx.lineWidth = p.id === S.targetId ? 2.5 : 1.5;
  ctx.beginPath();
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    ctx.moveTo(c.x + sx * r, c.y + sy * (r - q)); ctx.lineTo(c.x + sx * r, c.y + sy * r); ctx.lineTo(c.x + sx * (r - q), c.y + sy * r);
  }
  ctx.stroke();
  label(`${p.name || "Pilot"}  ${Math.round(c.depth)} m`, c.x, c.y - r - 14, col, 13);
  ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(c.x - 24, c.y - r - 9, 48, 4);
  ctx.fillStyle = col; ctx.fillRect(c.x - 24, c.y - r - 9, 48 * clamp(p.hp / (p.maxHp || 100), 0, 1), 4);
}

function drawWreck3d(w, me) {
  drawShip3d({ ...w, dead: true }, me);
  const p = project(w.x, w.y);
  if (p && p.depth < 1200) label(`${i18nt("online.wreck")}  ${w.left}`, p.x, p.y - 46 * p.k - 8, "#b9c4d2", 13);
}

function label(str, x, y, color, size = 14, align = "center", bold = false) {
  ctx.textAlign = align; ctx.font = `${bold ? "bold " : ""}${size}px ${FONT}`; ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function billboard(o, radius, paint) {
  const p = project(o.x, o.y);
  if (!p || p.depth > FAR * 3 || Math.abs(p.x - cam.cx) > canvas.width + radius * p.k) return;
  ctx.save();
  ctx.translate(p.x, p.y); ctx.scale(p.k, p.k);
  ctx.globalAlpha = clamp(1.25 - p.depth / (FAR * 2.4), 0.25, 1);
  paint();
  ctx.restore();
}

function drawProjectiles() {
  const teamCol = t => (t === "green" ? "#46ffa6" : "#ff5570");
  ctx.globalCompositeOperation = "lighter";
  for (const b of S.bullets) {
    const p = project(b.x, b.y);
    if (!p || p.depth > FAR) continue;
    line3(b.x, b.y, 0, b.x - b.vx * 1.6, b.y - b.vy * 1.6, 0, 3.2, teamCol(b.team));
    // Tope pequeño: los disparos propios salen pegados a la cámara y taparían el blanco
    glow(p, 7, teamCol(b.team), 0.9, 22);
  }
  for (const m of S.missiles) {
    const p = project(m.x, m.y);
    if (!p || p.depth > FAR) continue;
    line3(m.x, m.y, 0, m.x - m.vx * 6, m.y - m.vy * 6, 0, 3, "rgba(255,170,80,0.5)");
    glow(p, m.torpedo ? 24 : 14, "#ffb04d", 1, 60);
  }
  for (const f of S.flares) { const p = project(f.x, f.y); if (p) glow(p, 26, "#ffe08a"); }
  for (const b of S.beams) {
    line3(b.x1, b.y1, 0, b.x2, b.y2, 0, 26, `${teamCol(b.team)}55`);
    line3(b.x1, b.y1, 0, b.x2, b.y2, 0, 8, "#ffffff");
  }
  for (const m of S.mines) { const p = project(m.x, m.y); if (p) glow(p, 12, teamCol(m.team), 0.6 + 0.4 * Math.sin(performance.now() / 120)); }
  for (const e of S.empPulses) {
    const p = project(e.x, e.y);
    if (p) glow(p, e.r * (1 - e.life / e.maxLife), e.kind === "heal" ? "#3dffa0" : e.kind === "taunt" ? "#ffc619" : e.blast ? "#ffaa55" : "#ff5566", 0.6 * (e.life / e.maxLife));
  }
  forEachParticle(pt => {
    pt.h ??= Math.random() * 2 - 1;              // altura propia para que la nube tenga volumen
    const p = project(pt.x, pt.y, pt.h * (1 - pt.life) * 70);
    if (!p || p.depth > FAR) return;
    ctx.globalAlpha = clamp(pt.life, 0, 1); ctx.fillStyle = pt.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, clamp(pt.size * p.k * 0.5, 0.8, 5), 0, TAU); ctx.fill();
  });
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}

// Láser de minado de otros pilotos (el nuestro sale de los emisores de la cabina).
function drawOtherLasers() {
  ctx.globalCompositeOperation = "lighter";
  for (const p of Object.values(S.players)) {
    if (!p.mineBeam || p.id === S.myId || p.dead) continue;
    line3(p.x, p.y, 0, p.mineBeam.x, p.mineBeam.y, 0, 4, `rgba(${beamColor(p.mineBeam, 0.4)},0.8)`);
  }
  // Rayo que prepara el jefe: la franja roja es por donde va a pasar
  for (const p of Object.values(S.players)) {
    if (p.windup > 0) line3(p.x, p.y, 0, p.x + Math.cos(p.windupAngle) * 950, p.y + Math.sin(p.windupAngle) * 950, 0, 40, "rgba(255,50,80,0.45)");
  }
  ctx.globalCompositeOperation = "source-over";
}

function drawOwnLaser(me) {
  if (!me.mineBeam) return;
  const now = performance.now(), heat = me.mineHeat ?? 0;
  // El impacto siempre está en la línea de tiro: se dibuja en la mira, a su distancia
  const depth = Math.max(40, Math.hypot(me.mineBeam.x - cam.x, me.mineBeam.y - cam.y));
  const tx = cam.cx, ty = cam.cy, hot = beamColor(me.mineBeam, heat);
  ctx.save();
  ctx.globalCompositeOperation = "lighter"; ctx.lineCap = "round";
  for (const side of [-1, 1]) {
    const sx = canvas.width / 2 + side * canvas.width * 0.2, sy = canvas.height - 150;
    const force = me.mineBeam.kind === "repair" ? 1 : 0.5 + S.toolPower;     // la potencia se ve en el grosor
    for (const [w00, a] of [[34, 0.12], [15, 0.35], [5, 0.95]]) {
      const w0 = w00 * force;
      // Más grueso junto a la nave que en el punto de impacto
      const w1 = Math.max(1, w0 * 0.22), flick = 0.8 + 0.2 * Math.sin(now / 24 + side);
      ctx.fillStyle = w00 === 5 ? `rgba(255,245,220,${flick})` : `rgba(${hot},${a * flick})`;
      ctx.beginPath();
      ctx.moveTo(sx - w0 / 2, sy); ctx.lineTo(sx + w0 / 2, sy); ctx.lineTo(tx + w1 / 2, ty); ctx.lineTo(tx - w1 / 2, ty);
      ctx.closePath(); ctx.fill();
    }
  }
  if (me.mineBeam.hit) glow({ x: tx, y: ty, k: cam.f / depth }, 12 + heat * 12 + 3 * Math.sin(now / 40), `rgb(${hot})`);
  ctx.restore();

  // Fragmentos de mineral que entran en la bodega, bajo la consola
  eachChunk(now, (c, t) => {
    const e = t * t, s = 6 + e * 26;
    ctx.save();
    ctx.translate(tx + Math.sin(c.t0) * 160 * t, ty + (canvas.height - ty) * e);
    ctx.rotate(now / 150 + c.t0);
    ctx.fillStyle = c.color; ctx.shadowColor = c.color; ctx.shadowBlur = 14;
    ctx.fillRect(-s / 2, -s / 2, s, s);
    ctx.restore();
  });
}

// ── Interior ─────────────────────────────────────────────────

function poly(points, fill, stroke) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
}

function gauge(x, y, w, name, value, max, color) {
  label(name, x, y, "#8f96a6", 13, "left");
  label(max ? `${Math.floor(value)}/${max}` : "—", x + w, y, "#e4e7ee", 14, "right", true);
  ctx.fillStyle = "#05070c"; ctx.fillRect(x, y + 7, w, 8);
  ctx.fillStyle = color; ctx.fillRect(x, y + 7, w * clamp(max ? value / max : 0, 0, 1), 8);
}

function drawInterior(me, ship) {
  const W = canvas.width, H = canvas.height, cx = W / 2;
  const turret = kind === "turret";
  const metal = ctx.createLinearGradient(0, H - 270, 0, H);
  metal.addColorStop(0, "#2a3140"); metal.addColorStop(0.35, "#171c27"); metal.addColorStop(1, "#0a0d14");
  const edge = "#424d63";

  // Montantes de la cúpula
  const strut = turret ? 0.17 : 0.1;
  for (const s of [0, 1]) {
    const X = v => (s ? W - v : v);
    poly([[X(0), 0], [X(W * strut), 0], [X(W * 0.02), H - 150], [X(0), H - 150]], "#0e121b", edge);
    poly([[X(W * (strut + 0.2)), 0], [X(W * (strut + 0.215)), 0], [X(W * (strut + 0.05)), H - 160], [X(W * (strut + 0.03)), H - 160]], "#121722", edge);
  }
  poly([[0, 0], [W, 0], [W, 16], [W * 0.62, 24], [W * 0.38, 24], [0, 16]], "#0e121b", edge);

  // Cañones de la torreta, con retroceso al disparar
  if (turret) {
    const kick = Math.max(0, 1 - (performance.now() - S.lastShotAt) / 110) * 22;
    for (const s of [-1, 1]) {
      const bx = cx + s * 210;
      poly([[bx - 24, H], [bx + 24, H], [bx - s * 62 + 9, cam.cy + 150 + kick], [bx - s * 62 - 9, cam.cy + 150 + kick]], "#1d2431", edge);
      if (kick > 8) glow({ x: bx - s * 62, y: cam.cy + 148, k: 1 }, 34, "#ffce70");
    }
  }

  // Consola: deja un hueco alto en el centro para el radar
  poly([
    [0, H], [0, H - 140], [W * 0.2, H - 165], [cx - 185, H - 165], [cx - 118, H - 256],
    [cx + 118, H - 256], [cx + 185, H - 165], [W * 0.8, H - 165], [W, H - 140], [W, H],
  ], metal, edge);

  const w = Math.min(270, cx - 230);
  if (w > 110) {
    const lx = cx - 210 - w, rx = cx + 210;
    gauge(lx, H - 128, w, i18nt("cockpit.shield"), ship.shield ?? 0, ship.maxShield, "#aaddff");
    gauge(lx, H - 88, w, i18nt("cockpit.hull"), ship.hp, ship.maxHp, ship.hp / ship.maxHp > 0.35 ? "#29cc7a" : "#ff4455");
    gauge(lx, H - 48, w, i18nt("cockpit.fuel"), ship.fuel, 100, "#3f9dff");
    if (turret) {
      gauge(rx, H - 128, w, i18nt("cockpit.cannon"), S.weaponHeat, 100, S.weaponOverheated ? "#ff4455" : "#ffb347");
      label(i18nt("cockpit.missile"), rx, H - 80, "#8f96a6", 13, "left");
      label(me.missileCooldown > 0 ? `${Math.ceil(me.missileCooldown / 60)} s` : i18nt("common.ready"), rx + w, H - 80, "#e4e7ee", 14, "right", true);
    } else {
      gauge(rx, H - 128, w, i18nt("online.cargo"), cargoUsed(me), me.cargoMax, "#ffc619");
      let y = H - 90;
      for (const [ore, n] of Object.entries(me.online?.cargo ?? {})) {
        ctx.fillStyle = ORE_COLORS[ore] || "#fff"; ctx.fillRect(rx, y - 9, 9, 9);
        label(`${i18nt(`ore.${ore}`)}  ${n}`, rx + 18, y, "#cfd4df", 14, "left");
        y += 21;
      }
    }
    label(`${Math.round(Math.hypot(ship.vx || 0, ship.vy || 0) * 60)} m/s`, cx - 210, H - 18, "#e4e7ee", 14, "right", true);
  }
  label(`[${bindingText("cockpit")}] ${i18nt("cockpit.exit")}`, cx + 210, H - 18, "#8f96a6", 13, "left");
}

function drawReticle() {
  const { cx, cy } = cam;
  const mx = S.mouseX, my = clamp(S.mouseY, 30, canvas.height - 180);
  ctx.strokeStyle = "rgba(255,198,25,0.9)"; ctx.lineWidth = 2;
  ctx.beginPath();
  for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(cx + x * 9, cy + y * 9); ctx.lineTo(cx + x * 20, cy + y * 20); }
  ctx.stroke();
  // Mando: la distancia del punto al centro marca la velocidad de giro
  ctx.strokeStyle = "rgba(255,255,255,0.16)"; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(mx, my); ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.8)"; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(mx, my, 6, 0, TAU); ctx.stroke();
}

// ── Frame completo (sustituye al dibujo cenital) ─────────────

export function drawCockpitView() {
  const me = getMe();
  const ship = placeCamera(me);
  sideMarkers[-1] = sideMarkers[1] = 0;
  ctx.save();
  drawSky();

  // Lo lejano primero
  const items = [];
  const add = (o, draw) => items.push({ d: Math.hypot(o.x - cam.x, o.y - cam.y), draw });
  if (S.online) {
    const { station, gates } = S.online.zone;
    if (station) add(station, () => billboard(station, 200, paintStation));
    gates.forEach(g => add(g, () => billboard(g, 130, paintGate)));
  }
  for (const a of S.asteroids) if (Math.hypot(a.x - cam.x, a.y - cam.y) < FAR) add(a, () => drawAsteroid(a));
  for (const p of Object.values(S.players)) {
    if (p.id !== me.id && p.id !== ship.id && !p.pilotingFor) add(p, () => drawShip3d(p, me));
  }
  for (const s of me.signals ?? []) add(s, () => { const p = project(s.x, s.y); if (p) paintSignal(p.x, p.y, clamp(p.k, 0.15, 3), performance.now()); });
  for (const w of S.wrecks) add(w, () => drawWreck3d(w, me));
  items.sort((a, b) => b.d - a.d).forEach(i => i.draw());

  drawDust(ship);
  drawOtherLasers();
  drawProjectiles();
  if (kind === "miner") drawOwnLaser(me);
  drawInterior(me, ship);
  drawReticle();
  ctx.restore();
  ctx.textAlign = "left";
}

// Aviso para el torretero de que existe la vista (en el Online sale en la leyenda).
export function drawCockpitHint() {
  if (S.cockpitOn || cockpitKind(getMe()) !== "turret") return;
  label(`[${bindingText("cockpit")}] ${i18nt("cockpit.enterTurret")}`, canvas.width / 2, canvas.height - 24, "#ffc619", 14);
  ctx.textAlign = "left";
}

// Marcador de navegación: sobre el horizonte si está delante, o al lado hacia el que girar.
const sideMarkers = { [-1]: 0, 1: 0 };          // cuántos hay ya a cada lado, para apilarlos
export function drawCockpitWaypoint(target, text, color) {
  const d = Math.hypot(target.x - cam.x, target.y - cam.y);
  const bearing = wrap(Math.atan2(target.y - cam.y, target.x - cam.x) - S.heading);
  const str = `${text} ${(d / 1000).toFixed(1)} km`;
  let y = cam.cy - 150;
  if (Math.abs(bearing) < 0.7) {
    const x = cam.cx + Math.tan(bearing) * cam.f;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(x, y + 18); ctx.lineTo(x - 7, y + 7); ctx.lineTo(x + 7, y + 7); ctx.closePath(); ctx.fill();
    label(str, x, y, color, 14);
  } else {
    const s = bearing < 0 ? -1 : 1, x = cam.cx + s * canvas.width * 0.33;
    y += 28 * sideMarkers[s]++;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(x + s * 14, y - 5); ctx.lineTo(x, y - 13); ctx.lineTo(x, y + 3); ctx.closePath(); ctx.fill();
    label(str, x - s * 10, y, color, 14, s > 0 ? "right" : "left");
  }
}
