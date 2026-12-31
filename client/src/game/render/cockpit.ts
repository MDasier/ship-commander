// @ts-nocheck
// ── Vista de cabina ───────────────────────────────────────────────────
// Controla cuándo está activa, hacia dónde se mira y el HUD que va encima. El mundo y el
// interior son 3D (carpeta three/) y se descargan la primera vez que se usa.
//
// El ratón hace de mando: cuanto más lejos del centro, más rápido gira y cabecea. El
// servidor recibe targetAngle y, en el modo Online, también pitch, up y down.
import { S } from "../state";
import { canvas, ctx, getMe } from "./canvas";
import { buildShipPath, getShapeDef } from "../shapes";
import { bindingText, getBindings } from "../controls";
import { i18nt } from "../../i18n.js";
import { ORE_COLORS, cargoUsed } from "./online";
import { detectRange } from "./sensors";
import { speedOf } from "./flight";
import { keys } from "../input";

const TAU = Math.PI * 2;
const UI = "'Nunito Sans', system-ui, sans-serif";
const DEAD_ZONE = 0.05;
const TURN = { pilot: 1.7, turret: 2.6 };          // rad/s con el ratón en el borde
const MAX_PITCH = 1.15;

const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// ── Activación ───────────────────────────────────────────────

let view = null, loading = false;

function cockpitKind(me) {
  if (!me || me.dead || me.docked || S.winner) return null;
  if (me.pilotingFor) return S.players[me.pilotingFor] ? "turret" : null;
  return S.online ? "pilot" : null;
}

export function toggleCockpit() {
  if (!cockpitKind(getMe())) return;
  S.cockpit = !S.cockpit;
  if (!S.cockpit || view || loading) return;
  loading = true;
  import("./three/scene")
    .then(m => { view = m.createView(canvas); })
    .catch(() => {
      S.cockpit = false;
      window.dispatchEvent(new CustomEvent("game-notice", { detail: { key: "cockpit.unavailable" } }));
    })
    .finally(() => { loading = false; });
}

let kind = null, lastFrame = 0, roll = 0;
const stick = { x: 0, y: 0 };
const turn = { x: 0, y: 0 };                       // rad/s: la nave tarda un poco en coger el giro
let push = 0;                                       // 0..1, empuje de los motores

// Se llama una vez por frame: decide si la vista está activa y actualiza la mirada.
export function updateCockpit() {
  const me = getMe();
  const next = S.cockpit && view ? cockpitKind(me) : null;
  const now = performance.now();
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;

  if (next !== kind) {
    if (next) { S.heading = startHeading(me, next); S.pitch = 0; roll = turn.x = turn.y = push = 0; }
    kind = next;
    S.cockpitOn = !!next;
    canvas.style.cursor = next ? "none" : "";
    view.show(S.cockpitOn);
    window.dispatchEvent(new CustomEvent("cockpit", { detail: S.cockpitOn }));
  }
  if (!kind) return false;

  const axis = (pos, size) => {
    const off = clamp((pos - size / 2) / (size / 2), -1, 1);
    return Math.sign(off) * Math.pow(Math.max(0, Math.abs(off) - DEAD_ZONE) / (1 - DEAD_ZONE), 1.45);
  };
  stick.x = axis(S.mouseX, canvas.width); stick.y = axis(S.mouseY, canvas.height);
  const ease = Math.min(1, dt * (kind === "pilot" ? 9 : 16));
  turn.x += (stick.x * TURN[kind] - turn.x) * ease;
  turn.y += (stick.y * TURN[kind] * 0.75 - turn.y) * ease;
  S.heading = wrap(S.heading + turn.x * dt);
  S.pitch = clamp(S.pitch - turn.y * dt, -MAX_PITCH, MAX_PITCH);
  if (kind === "pilot") {
    // Las naves lentas no giran tan deprisa como la mirada: no se les deja adelantarse mucho
    const lead = wrap(S.heading - me.angle);
    if (Math.abs(lead) > 0.35) S.heading = wrap(me.angle + Math.sign(lead) * 0.35);
  }
  // Se inclina en los giros, y también al desplazarse de lado
  const b = getBindings(), on = a => (b[a] && keys[b[a]] ? 1 : 0), pilot = kind === "pilot";
  const bank = pilot ? -stick.x * 0.52 + (on("strafeLeft") - on("strafeRight")) * 0.16 : -stick.x * 0.06;
  roll += (bank - roll) * Math.min(1, dt * 4.5);
  push += ((pilot && me.fuel > 0 && !me.empDisabled ? on("thrust") - on("reverse") * 0.5 : 0) - push) * Math.min(1, dt * 5);
  return true;
}

function startHeading(me, k) {
  if (k === "pilot") return me.angle;
  const ship = S.players[me.pilotingFor];
  return (ship.shipType === "capital" ? ship.turretAngles?.[me.id] : ship.turretAngle) ?? ship.angle;
}

function eyePoint(me, ship) {
  const eye = { x: ship.x, y: ship.y, z: ship.z ?? 0 };
  if (kind === "turret" && ship.shipType === "capital") {
    const hp = getShapeDef("capital").turretHardpoints[(ship.gunnerIds || []).indexOf(me.id)];
    if (hp) {
      const c = Math.cos(ship.angle), s = Math.sin(ship.angle);
      eye.x += hp[0] * c - hp[1] * s; eye.y += hp[0] * s + hp[1] * c; eye.z += 26;
    }
  }
  return eye;
}

// ── Frame ────────────────────────────────────────────────────

let screenTick = 0;
export function drawCockpitView() {
  const me = getMe();
  const ship = (me.pilotingFor && S.players[me.pilotingFor]) || me;
  if (screenTick++ % 5 === 0 && screenTick > 1) drawScreens(me, ship);
  view.render({ me, ship, kind, eye: eyePoint(me, ship), heading: S.heading, pitch: S.pitch, roll, stick, turn, push });

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  markers[-1] = markers[1] = 0;
  const vig = ctx.createRadialGradient(canvas.width / 2, canvas.height / 2, canvas.height * 0.45, canvas.width / 2, canvas.height / 2, canvas.width * 0.62);
  vig.addColorStop(0, "rgba(0,0,0,0)"); vig.addColorStop(1, "rgba(0,0,0,0.45)");
  ctx.fillStyle = vig; ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawTargets(me, ship);
  drawReticle(me);
  if (kind === "pilot") drawFlow(me);
  ctx.restore();
  ctx.textAlign = "left";
}

// Para que otros módulos sitúen etiquetas en esta vista. Fuera de campo → null.
export function cockpitPoint(x, y, z = 0) {
  const p = view.project(x, y, z);
  return p.front && p.x > 0 && p.x < canvas.width && p.y > 0 && p.y < canvas.height ? p : null;
}

// Píxeles por unidad del mundo a esa profundidad.
export const cockpitScale = depth => view.scaleAt(depth);

function label(str, x, y, color, size = 14, align = "center", weight = 700, c = ctx) {
  c.textAlign = align; c.font = `${weight} ${size}px ${UI}`; c.fillStyle = color;
  c.fillText(str, x, y);
}

// Marcos sobre las naves a la vista, con nombre, distancia y casco.
function drawTargets(me, ship) {
  for (const p of Object.values(S.players)) {
    if (p.id === me.id || p.id === ship.id || p.pilotingFor || p.dead) continue;
    const c = cockpitPoint(p.x, p.y, p.z ?? 0);
    if (!c) continue;
    const enemy = p.team !== me.team;
    if (enemy && !p.boss && c.depth > detectRange(p) * 1.6) continue;
    const size = p.shipType === "capital" ? 130 : p.shipType === "pylon" ? 34 : 46;
    const r = clamp(size * view.scaleAt(c.depth), 13, 165), q = r * 0.3;
    const col = p.id === S.targetId ? "#ffc619" : p.wanted ? "#ff8a3a" : enemy ? "#ff5a6a" : "#4fe0a0";
    ctx.strokeStyle = col; ctx.lineWidth = p.id === S.targetId ? 2.5 : 1.5; ctx.globalAlpha = 0.9;
    ctx.beginPath();
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      ctx.moveTo(c.x + sx * r, c.y + sy * (r - q)); ctx.lineTo(c.x + sx * r, c.y + sy * r); ctx.lineTo(c.x + sx * (r - q), c.y + sy * r);
    }
    ctx.stroke();
    label(p.name || "Pilot", c.x, c.y - r - 22, col, 14);
    label(`${Math.round(c.depth)} m`, c.x, c.y + r + 18, "#cfd8e6", 13, "center", 600);
    ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.fillRect(c.x - 28, c.y - r - 15, 56, 5);
    ctx.fillStyle = col; ctx.fillRect(c.x - 28, c.y - r - 15, 56 * clamp(p.hp / (p.maxHp || 100), 0, 1), 5);
    ctx.globalAlpha = 1;
  }
  for (const w of S.wrecks) {
    const c = cockpitPoint(w.x, w.y, w.z ?? 0);
    if (c && c.depth < 1600) label(`${i18nt("online.wreck")} · ${w.left}`, c.x, c.y - clamp(46 * view.scaleAt(c.depth), 14, 200) - 8, "#b9c4d2", 13);
  }
}

function arc(cx, cy, r, from, to, width, color) {
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.arc(cx, cy, r, from, to); ctx.stroke();
}

function drawReticle(me) {
  const cx = canvas.width / 2, cy = canvas.height / 2, now = performance.now();
  ctx.lineCap = "butt";
  // Mira
  ctx.strokeStyle = "rgba(255,236,190,0.95)"; ctx.lineWidth = 2;
  ctx.beginPath();
  for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(cx + x * 7, cy + y * 7); ctx.lineTo(cx + x * 15, cy + y * 15); }
  ctx.stroke();
  ctx.fillStyle = "#fff"; ctx.fillRect(cx - 1, cy - 1, 2, 2);

  // Mando
  const mx = S.mouseX, my = S.mouseY, d = Math.hypot(mx - cx, my - cy);
  if (d > 30) {
    const a = Math.atan2(my - cy, mx - cx);
    ctx.strokeStyle = "rgba(255,255,255,0.13)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 26, cy + Math.sin(a) * 26); ctx.lineTo(mx, my); ctx.stroke();
  }
  ctx.strokeStyle = "rgba(255,255,255,0.75)"; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(mx, my, 5, 0, TAU); ctx.stroke();

  // Escala de cabeceo a la izquierda y altura a la derecha
  if (kind === "pilot") {
    const h = 150, lx = cx - 300, rx = cx + 300, top = S.online ? 620 : 1;
    ctx.fillStyle = "rgba(255,255,255,0.16)"; ctx.fillRect(lx, cy - h, 1, h * 2); ctx.fillRect(rx, cy - h, 1, h * 2);
    for (let i = -4; i <= 4; i++) { ctx.fillRect(lx, cy + (i * h) / 4, i % 2 ? 5 : 10, 1); ctx.fillRect(rx - (i % 2 ? 5 : 10), cy + (i * h) / 4, i % 2 ? 5 : 10, 1); }
    const py = cy - (S.pitch / MAX_PITCH) * h, zy = cy - ((me.z ?? 0) / top) * h;
    ctx.fillStyle = "#ffc619";
    ctx.beginPath(); ctx.moveTo(lx - 3, py); ctx.lineTo(lx - 12, py - 6); ctx.lineTo(lx - 12, py + 6); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(rx + 3, zy); ctx.lineTo(rx + 12, zy - 6); ctx.lineTo(rx + 12, zy + 6); ctx.closePath(); ctx.fill();
    label(`${Math.round((S.pitch * 180) / Math.PI)}°`, lx - 18, py + 5, "#ffe9b0", 14, "right");
    label(`${Math.round(me.z ?? 0)} m`, rx + 18, zy + 5, "#ffe9b0", 14, "left");
  }

  const tool = S.online && !me.pilotingFor && S.shipMeta?.[me.shipType]?.tool;
  if (tool === "mine" || tool === "salvage") drawMiningArcs(me, cx, cy, now);
  else if (S.weaponHeat > 0) arc(cx, cy, 46, Math.PI * 0.75, Math.PI * (0.75 + 0.5 * (S.weaponHeat / 100)), 4, S.weaponOverheated ? "#ff4455" : "#ffb347");
}

// Hacia dónde se mueve de verdad la nave (no siempre es hacia donde mira) y a qué velocidad.
function drawFlow(me) {
  const v = speedOf(me), cx = canvas.width / 2, cy = canvas.height / 2, lx = cx - 372, y = cy + 140;
  label(`${Math.round(v * 10)}`, lx - 6, y, "#fff", 26, "right", 800); label("m/s", lx, y, "#aab6c6", 14, "left", 600);
  ctx.fillStyle = "rgba(255,255,255,0.16)"; ctx.fillRect(lx - 52, y + 9, 92, 4);
  ctx.fillStyle = "#7cc8ff"; ctx.fillRect(lx - 52, y + 9, 92 * clamp(v / 16, 0, 1), 4);
  if (v < 2) return;
  const p = cockpitPoint(me.x + (me.vx / v) * 3000, me.y + (me.vy / v) * 3000, (me.z ?? 0) + ((me.vz || 0) / v) * 3000);
  if (!p) return;
  ctx.strokeStyle = "rgba(124,200,255,0.95)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, 8, 0, TAU);
  for (const [x, y2] of [[-1, 0], [1, 0], [0, -1]]) { ctx.moveTo(p.x + x * 8, p.y + y2 * 8); ctx.lineTo(p.x + x * 16, p.y + y2 * 16); }
  ctx.stroke();
}

// Minado: a la izquierda la potencia (la rueda), a la derecha el calor con su franja
// óptima, y alrededor la grieta de la roca cuando se pasa.
function drawMiningArcs(me, cx, cy, now) {
  const R = 74, span = 1.9, heat = clamp((me.mineHeat ?? 0) / 1.15, 0, 1), [lo, hi] = me.mineSweet ?? [0.5, 0.82];
  const at = f => span / 2 - f * span;                         // 0 abajo, 1 arriba, lado derecho
  const right = (a, b, w, c) => arc(cx, cy, R, at(b), at(a), w, c);
  const left = (a, b, w, c) => arc(cx, cy, R, Math.PI - at(a), Math.PI - at(b), w, c);
  left(0, 1, 9, "rgba(8,12,20,0.6)"); left(0, S.toolPower, 5, S.toolOn ? "#ffb347" : "#7c8596");
  label(`${Math.round(S.toolPower * 100)}%`, cx - R - 14, cy + 5, S.toolOn ? "#ffd59a" : "#aab2c0", 16, "right", 800);
  label(i18nt(S.toolOn ? "online.toolOn" : "online.toolOff"), cx - R - 14, cy + 23, S.toolOn ? "#ffb347" : "#8f96a6", 12, "right", 600);
  right(0, 1, 9, "rgba(8,12,20,0.6)"); right(lo / 1.15, hi / 1.15, 9, "rgba(41,204,122,0.42)"); right(hi / 1.15, 1, 9, "rgba(255,60,60,0.35)");
  const raw = me.mineHeat ?? 0, state = me.mineLock ? "locked" : raw > hi ? "danger" : raw >= lo ? "sweet" : null;
  right(0, heat, 5, raw > hi ? "#ff4455" : raw >= lo ? "#29cc7a" : "#ffb347");
  if (me.mineGoal != null) {
    const a = at(clamp(me.mineGoal / 1.15, 0, 1)), x = cx + Math.cos(a) * (R + 9), y = cy + Math.sin(a) * (R + 9);
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.moveTo(-3, 0); ctx.lineTo(8, -6); ctx.lineTo(8, 6); ctx.closePath(); ctx.fill(); ctx.restore();
  }
  if (state) label(i18nt(`online.${state}`), cx + R + 22, cy + 5, state === "sweet" ? "#5cf0a5" : "#ff7a74", 16, "left", 800);
  const crack = me.mineCrack ?? 0;
  if (crack > 0.03) {
    ctx.globalAlpha = 0.65 + 0.35 * Math.sin(now / (120 - crack * 80));
    arc(cx, cy, R + 24, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, crack), 6, "#ff3a30");
    label(i18nt("online.cracking", { n: Math.round(crack * 100) }), cx, cy - R - 42, "#ff7a6a", 18, "center", 800);
    ctx.globalAlpha = 1;
  }
}

// ── Pantallas del salpicadero ────────────────────────────────

function begin(screen) {
  const { ctx: c, canvas: cv } = screen, w = cv.width, h = cv.height;
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#0a1826"); g.addColorStop(1, "#050b13");
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  return [c, w, h];
}
function end(screen, c, w, h) {
  c.fillStyle = "rgba(0,0,0,0.16)";
  for (let y = 0; y < h; y += 4) c.fillRect(0, y, w, 1.5);
  screen.texture.needsUpdate = true;
}
function bar(c, x, y, w, name, value, max, color) {
  label(name, x, y, "#9fb3c8", 25, "left", 600, c);
  label(max ? `${Math.floor(value)}` : "—", x + w, y, "#f2f7ff", 29, "right", 800, c);
  c.fillStyle = "#13263a"; c.fillRect(x, y + 11, w, 13);
  c.fillStyle = color; c.fillRect(x, y + 11, w * clamp(max ? value / max : 0, 0, 1), 13);
}

function drawScreens(me, ship) {
  const { left, mid, right } = view.screens();
  drawStatus(left, ship); drawRadar3d(mid, me, ship); drawWork(right, me);
}

function drawStatus(screen, ship) {
  const [c, w, h] = begin(screen), shape = getShapeDef(ship.shipType), hull = ship.hp / ship.maxHp;
  const size = Math.max(...shape.body.map(p => Math.hypot(p[0], p[1]))), k = (h * 0.31) / size;
  c.save(); c.translate(w * 0.24, h * 0.5); c.rotate(-Math.PI / 2);
  c.lineWidth = 7; c.strokeStyle = `rgba(110,200,255,${0.12 + 0.8 * (ship.maxShield ? ship.shield / ship.maxShield : 0)})`;
  c.beginPath(); c.arc(0, 0, h * 0.4, 0, TAU); c.stroke();
  c.scale(k, k); c.beginPath(); buildShipPath(c, ship.shipType);
  c.fillStyle = hull > 0.5 ? "#1d6b4a" : hull > 0.25 ? "#8a6414" : "#8e2233"; c.fill();
  c.lineWidth = 2.5 / k; c.strokeStyle = hull > 0.5 ? "#5cf0a5" : hull > 0.25 ? "#ffc619" : "#ff5a6a"; c.stroke();
  c.restore();
  const x = w * 0.5, bw = w * 0.44;
  bar(c, x, h * 0.21, bw, i18nt("cockpit.shield"), ship.shield ?? 0, ship.maxShield, "#7cc8ff");
  bar(c, x, h * 0.47, bw, i18nt("cockpit.hull"), ship.hp, ship.maxHp, hull > 0.35 ? "#29cc7a" : "#ff4455");
  bar(c, x, h * 0.73, bw, i18nt("cockpit.fuel"), ship.fuel ?? 0, 100, "#ffb347");
  end(screen, c, w, h);
}

// Radar en perspectiva: el disco es el plano y los palos, la altura respecto a la nave.
const RANGE = 3600;
function drawRadar3d(screen, me, ship) {
  const [c, w, h] = begin(screen), cx = w / 2, cy = h * 0.54, rx = w * 0.44, ry = h * 0.36;
  const cos = Math.cos(S.heading), sin = Math.sin(S.heading);
  c.lineWidth = 2;
  for (const f of [1, 0.66, 0.33]) { c.strokeStyle = `rgba(90,190,255,${f === 1 ? 0.6 : 0.25})`; c.beginPath(); c.ellipse(cx, cy, rx * f, ry * f, 0, 0, TAU); c.stroke(); }
  c.strokeStyle = "rgba(90,190,255,0.2)"; c.beginPath(); c.moveTo(cx - rx, cy); c.lineTo(cx + rx, cy); c.moveTo(cx, cy - ry); c.lineTo(cx, cy + ry); c.stroke();
  c.fillStyle = "rgba(120,210,255,0.1)"; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx - rx * 0.62, cy - ry * 0.78); c.quadraticCurveTo(cx, cy - ry * 1.22, cx + rx * 0.62, cy - ry * 0.78); c.closePath(); c.fill();

  if (S.event?.kind === "storm") {
    for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(255,170,90,${Math.random()})`; c.fillRect(Math.random() * w, Math.random() * h, 5, 3); }
  } else {
    const put = (o, z, draw, far = false) => {
      const dx = o.x - ship.x, dy = o.y - ship.y;
      let f = (dx * cos + dy * sin) / RANGE, r = (-dx * sin + dy * cos) / RANGE;
      const d = Math.hypot(f, r);
      if (d > 1) { if (!far) return; f /= d; r /= d; }
      const x = cx + r * rx, y = cy - f * ry, up = d > 1 ? 0 : clamp((z - (ship.z ?? 0)) / 620, -1.2, 1.2) * h * 0.17;
      if (Math.abs(up) > 4) { c.strokeStyle = "rgba(160,205,240,0.4)"; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - up); c.stroke(); }
      draw(x, y - up);
    };
    const dot = (color, s) => (x, y) => { c.fillStyle = color; c.beginPath(); c.arc(x, y, s, 0, TAU); c.fill(); };
    for (const a of S.asteroids) put(a, a.h ?? 0, dot(a.oreLeft > 0 ? ORE_COLORS[a.ore] : "#4a5a6c", a.oreLeft > 0 ? 4.5 : 3));
    for (const s of S.wrecks) put(s, s.z ?? 0, dot("#c3ccd8", 5));
    for (const s of me.signals ?? []) put(s, 0, dot("#c9a6ff", 7), true);
    const zone = S.online?.zone;
    if (zone?.station) put(zone.station, 0, (x, y) => { c.strokeStyle = "#ffc619"; c.lineWidth = 4; c.strokeRect(x - 9, y - 9, 18, 18); }, true);
    for (const g of zone?.gates ?? []) put(g, 0, (x, y) => { c.strokeStyle = "#7db4ff"; c.lineWidth = 4; c.beginPath(); c.arc(x, y, 10, 0, TAU); c.stroke(); }, true);
    for (const p of Object.values(S.players)) {
      if (p.id === me.id || p.id === ship.id || p.dead || p.pilotingFor) continue;
      put(p, p.z ?? 0, dot(p.team === me.team ? "#4fe0a0" : "#ff4a5e", p.boss ? 13 : 8), !!p.boss);
    }
  }
  c.fillStyle = "#fff"; c.beginPath(); c.moveTo(cx, cy - 12); c.lineTo(cx + 8, cy + 9); c.lineTo(cx - 8, cy + 9); c.closePath(); c.fill();
  const v = Math.hypot(ship.vx || 0, ship.vy || 0, ship.vz || 0) * 10;
  label(`${Math.round(v)}`, 24, h - 22, "#f2f7ff", 46, "left", 800, c); label("m/s", 34 + Math.max(1, String(Math.round(v)).length) * 27, h - 22, "#9fb3c8", 24, "left", 600, c);
  label(`${(RANGE / 1000).toFixed(1)} km`, w - 24, h - 22, "#9fb3c8", 24, "right", 600, c);
  end(screen, c, w, h);
}

// Pantalla derecha: bodega en las naves de oficio, armas en las de combate.
function drawWork(screen, me) {
  const [c, w, h] = begin(screen), x = w * 0.07, bw = w * 0.86;
  if (!me.pilotingFor && me.cargoMax) {
    bar(c, x, h * 0.19, bw, i18nt("online.cargo"), cargoUsed(me), me.cargoMax, "#ffc619");
    Object.entries(me.online?.cargo ?? {}).slice(0, 6).forEach(([item, n], i) => {
      const cx = x + (i % 2) * bw * 0.52, y = h * 0.47 + Math.floor(i / 2) * 58;
      c.save(); c.translate(cx + 11, y - 9); c.rotate(Math.PI / 4); c.fillStyle = ORE_COLORS[item] || "#fff"; c.fillRect(-9, -9, 18, 18); c.restore();
      label(i18nt(`ore.${item}`), cx + 32, y, "#d7e2ee", 25, "left", 600, c);
      label(String(n), cx + bw * 0.44, y, "#fff", 28, "right", 800, c);
    });
    label(`${me.online?.credits?.toLocaleString?.() ?? 0} cr`, x + bw, h * 0.88, "#ffc619", 28, "right", 800, c);
  } else {
    bar(c, x, h * 0.2, bw, i18nt("cockpit.cannon"), S.weaponHeat, 100, S.weaponOverheated ? "#ff4455" : "#ffb347");
    const cd = me.missileCooldown ?? 0;
    label(i18nt("cockpit.missile"), x, h * 0.52, "#9fb3c8", 25, "left", 600, c);
    label(cd > 0 ? `${Math.ceil(cd / 60)} s` : i18nt("common.ready"), x + bw, h * 0.52, cd > 0 ? "#ffb347" : "#5cf0a5", 29, "right", 800, c);
    if (me.maxFlares) { label(i18nt("hud.flares"), x, h * 0.7, "#9fb3c8", 25, "left", 600, c); label(`${me.flaresLeft ?? 0}/${me.maxFlares}`, x + bw, h * 0.7, "#f2f7ff", 29, "right", 800, c); }
    const t = S.players[S.targetId];
    label(t ? t.name : i18nt("cockpit.noTarget"), x, h * 0.88, t ? "#ffc619" : "#6f8196", 26, "left", 800, c);
  }
  end(screen, c, w, h);
}

// Aviso para el torretero de que existe la vista (en el Online sale en la leyenda).
export function drawCockpitHint() {
  if (loading) label(i18nt("cockpit.loading"), canvas.width / 2, canvas.height / 2 + 60, "#ffc619", 17);
  else if (!S.cockpitOn && cockpitKind(getMe()) === "turret") label(`[${bindingText("cockpit")}] ${i18nt("cockpit.enterTurret")}`, canvas.width / 2, canvas.height - 24, "#ffc619", 15);
  ctx.textAlign = "left";
}

// Marcador de navegación: sobre su punto si está delante, o al lado hacia el que girar.
const markers = { [-1]: 0, 1: 0 };                  // cuántos hay ya a cada lado, para apilarlos
export function drawCockpitWaypoint(target, text, color) {
  const p = view.project(target.x, target.y, target.h ?? 0), str = `${text} · ${(Math.hypot(p.depth, p.dx, p.dy) / 1000).toFixed(1)} km`;
  if (p.front && p.x > 60 && p.x < canvas.width - 60) {
    const y = clamp(p.y, 130, canvas.height * 0.58);
    ctx.strokeStyle = color; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(p.x, y - 8); ctx.lineTo(p.x + 8, y); ctx.lineTo(p.x, y + 8); ctx.lineTo(p.x - 8, y); ctx.closePath(); ctx.stroke();
    label(str, p.x, y - 17, color, 14);
  } else {
    const s = p.dx < 0 ? -1 : 1, x = canvas.width / 2 + s * canvas.width * 0.36, y = canvas.height * 0.36 + 30 * markers[s]++;
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(x + s * 16, y - 5); ctx.lineTo(x + s * 4, y - 13); ctx.lineTo(x + s * 4, y + 3); ctx.closePath(); ctx.fill();
    label(str, x - s * 4, y, color, 14, s > 0 ? "right" : "left");
  }
}
