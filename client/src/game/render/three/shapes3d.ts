// @ts-nocheck
// Geometría 3D de la vista de cabina: rocas, naves a partir de su silueta 2D, estación
// y puerta. Todo se genera por código; no hay modelos ni texturas que descargar.
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { getShapeDef } from "../../shapes";

// ── Ruido ────────────────────────────────────────────────────

const fract = (x) => x - Math.floor(x);
const hash = (x, y, z) => fract(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453);
const smooth = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;

function noise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const u = smooth(x - xi), v = smooth(y - yi), w = smooth(z - zi);
  const c = (i, j, k) => hash(xi + i, yi + j, zi + k);
  return mix(
    mix(mix(c(0, 0, 0), c(1, 0, 0), u), mix(c(0, 1, 0), c(1, 1, 0), u), v),
    mix(mix(c(0, 0, 1), c(1, 0, 1), u), mix(c(0, 1, 1), c(1, 1, 1), u), v), w);
}

// ── Rocas ────────────────────────────────────────────────────

export const ROCK_VARIANTS = 6;

// Radio de la roca `variant` en una dirección: bultos, estrías finas y algún cráter.
export function rockRadius(variant, x, y, z) {
  const s = variant * 17.3;
  const big = noise(x * 1.1 + s, y * 1.1, z * 1.1) * 0.52;
  const mid = noise(x * 2.7 + s, y * 2.7 + 9, z * 2.7) * 0.25;
  const ridge = Math.abs(noise(x * 5.5, y * 5.5 + s, z * 5.5) - 0.5) * 0.2;
  let r = 0.62 + big + mid + ridge;
  for (let i = 0; i < 4; i++) {
    const a = hash(variant, i, 1) * 6.283, b = Math.acos(hash(variant, i, 2) * 2 - 1);
    const d = Math.hypot(x - Math.sin(b) * Math.cos(a), y - Math.cos(b), z - Math.sin(b) * Math.sin(a));
    const size = 0.28 + hash(variant, i, 3) * 0.3;
    if (d < size) r -= Math.cos((d / size) * 1.571) * 0.17;
    else if (d < size * 1.25) r += 0.03;
  }
  return r;
}

export function rockGeometry(variant, detail) {
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute("uv"); g.deleteAttribute("normal");
  g = mergeVertices(g);
  const p = g.attributes.position, colors = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), l = Math.hypot(x, y, z);
    const nx = x / l, ny = y / l, nz = z / l, r = rockRadius(variant, nx, ny, nz);
    p.setXYZ(i, nx * r, ny * r, nz * r);
    // Hondonadas más oscuras y vetas de color para que no parezca plastilina
    const grain = noise(nx * 13 + variant, ny * 13, nz * 13), k = Math.max(0.05, 0.13 + (r - 0.78) * 0.5 + grain * 0.13);
    const warm = noise(nx * 2 + 40, ny * 2, nz * 2 + variant);
    colors.set([k * (0.95 + warm * 0.12), k * 0.94, k * (1.02 - warm * 0.16)], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

// ── Naves ────────────────────────────────────────────────────

const HULL = { green: 0x5d7d74, red: 0x7a3a42, dead: 0x34373d };
const TRIM = { green: 0x37ffb0, red: 0xff4a62, dead: 0x101113 };
const materials = new Map();

function shipMaterials(team) {
  if (!materials.has(team)) {
    materials.set(team, {
      hull: new THREE.MeshStandardMaterial({ color: HULL[team], metalness: 0.6, roughness: 0.42, emissive: HULL[team], emissiveIntensity: team === "dead" ? 0 : 0.14 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x2b313b, metalness: 0.65, roughness: 0.5 }),
      trim: new THREE.LineBasicMaterial({ color: TRIM[team], transparent: true, opacity: team === "dead" ? 0.15 : 0.55 }),
      glass: new THREE.MeshStandardMaterial({ color: 0x0a1a24, metalness: 1, roughness: 0.08, emissive: TRIM[team], emissiveIntensity: team === "dead" ? 0 : 0.35 }),
      engine: new THREE.MeshBasicMaterial({ color: team === "dead" ? 0x111111 : 0xffa04d }),
    });
  }
  return materials.get(team);
}

// Placa con el contorno de la nave, escalada y con canto biselado, acostada sobre el plano.
function plate(body, scale, thick, bevel, y) {
  const shape = new THREE.Shape(body.map(([px, py]) => new THREE.Vector2(px * scale, py * scale)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, steps: 1 });
  g.rotateX(Math.PI / 2);
  g.translate(0, y + thick / 2, 0);
  return g;
}

const hulls = new Map();
function hullParts(type) {
  if (hulls.has(type)) return hulls.get(type);
  const def = getShapeDef(type), body = def.body;
  const halfW = Math.max(...body.map((b) => Math.abs(b[1]))), t = Math.max(3.2, Math.min(24, halfW * (type === "capital" ? 0.42 : 0.27)));
  const main = plate(body, 1, t, t * 0.32, 0);
  const deck = mergeGeometries([plate(body, 0.66, t * 0.8, t * 0.3, t * 0.75), plate(body, 0.36, t * 0.7, t * 0.25, t * 1.35)]);
  const keel = plate(body, 0.58, t * 0.7, t * 0.3, -t * 0.72);
  const parts = { main, deck, keel, edges: new THREE.EdgesGeometry(main, 32), t, halfW, def };
  hulls.set(type, parts);
  return parts;
}

export function buildShip(type, team) {
  const { main, deck, keel, edges, t, def } = hullParts(type), m = shipMaterials(team), g = new THREE.Group();
  g.add(new THREE.Mesh(main, m.hull), new THREE.Mesh(deck, m.dark), new THREE.Mesh(keel, m.dark), new THREE.LineSegments(edges, m.trim));
  if (def.cockpit) {
    const [cx, cy, rx, ry] = def.cockpit;
    const glass = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), m.glass);
    glass.scale.set(rx * 1.1, t * 0.75, ry * 1.15);
    glass.position.set(cx, t * 1.15, cy);
    g.add(glass);
  }
  // Toberas a ambos lados de la popa
  const [e0, , e2] = def.engine;
  for (const [ex, ey] of [e0, e2]) {
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(t * 0.5, t * 0.68, t * 1.3, 14, 1, true), m.dark);
    nozzle.rotation.z = Math.PI / 2; nozzle.position.set(ex * 0.96, 0, ey * 0.62);
    const fire = new THREE.Mesh(new THREE.CircleGeometry(t * 0.46, 14), m.engine);
    fire.rotation.y = -Math.PI / 2; fire.position.set(ex * 0.96 - t * 0.4, 0, ey * 0.62);
    g.add(nozzle, fire);
  }
  for (const [hx, hy] of def.turretHardpoints ?? (type === "gunship" ? [[0, 0]] : [])) {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(8, 10, 7, 16), m.dark);
    base.position.set(hx, t * 1.5, hy);
    const gun = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.9, 26, 8), m.dark);
    gun.rotation.z = Math.PI / 2; gun.position.set(hx + 14, t * 1.75, hy);
    g.add(base, gun);
  }
  g.userData.tail = new THREE.Vector3((e0[0] + e2[0]) / 2 - t, 0, 0);
  return g;
}

export function buildPylon() {
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(17), new THREE.MeshBasicMaterial({ color: 0xff5a7a }));
  const cage = new THREE.Mesh(new THREE.IcosahedronGeometry(30, 0), new THREE.MeshStandardMaterial({ color: 0x3a2028, metalness: 0.9, roughness: 0.3, wireframe: true, emissive: 0xff2850, emissiveIntensity: 0.8 }));
  g.add(core, cage);
  g.userData.spin = [core, cage];
  return g;
}

// ── Estación y puerta ────────────────────────────────────────

export function buildStation() {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x77808f, metalness: 0.5, roughness: 0.5, emissive: 0x141c2a });
  const dark = new THREE.MeshStandardMaterial({ color: 0x3a414e, metalness: 0.5, roughness: 0.55, emissive: 0x0c1018 });
  const lit = new THREE.MeshBasicMaterial({ color: 0xffd890 }), gold = new THREE.MeshBasicMaterial({ color: 0x8a6a12 });

  const wheel = new THREE.Group();
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(265, 21, 14, 72), metal));
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(265, 24, 6, 72, Math.PI * 2), dark).rotateZ(0.04));
  const windows = new THREE.InstancedMesh(new THREE.BoxGeometry(9, 3.2, 1.5), lit, 180), o = new THREE.Object3D();
  for (let i = 0; i < 180; i++) {
    const a = (i / 180) * Math.PI * 2, side = i % 2 ? 1 : -1;
    o.position.set(Math.cos(a) * 265, Math.sin(a) * 265, side * 23.5);
    o.rotation.set(0, 0, a + Math.PI / 2); o.scale.setScalar(hash(i, 1, 1) > 0.35 ? 1 : 0.001);
    o.updateMatrix(); windows.setMatrixAt(i, o.matrix);
  }
  wheel.add(windows);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(7, 9, 215, 10), metal);
    spoke.position.set(Math.cos(a) * 150, Math.sin(a) * 150, 0); spoke.rotation.z = a - Math.PI / 2;
    const pod = new THREE.Mesh(new THREE.BoxGeometry(70, 50, 62), dark);
    pod.position.set(Math.cos(a) * 265, Math.sin(a) * 265, 0); pod.rotation.z = a;
    wheel.add(spoke, pod);
  }
  g.add(wheel);

  const core = new THREE.Mesh(new THREE.CylinderGeometry(46, 46, 330, 26), metal);
  core.rotation.x = Math.PI / 2;
  g.add(core);
  for (const z of [-120, -40, 40, 120]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(47.5, 3, 8, 40), z % 80 ? gold : dark);
    band.position.z = z; g.add(band);
  }
  for (const s of [-1, 1]) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(46, 26, 14), dark); cap.position.z = s * 165; cap.scale.z = 0.6;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(2, 3.5, 150, 8), metal); mast.rotation.x = Math.PI / 2; mast.position.z = s * 250;
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(5, 10, 8), new THREE.MeshBasicMaterial({ color: 0x6dffa8 })); beacon.position.z = s * 326;
    g.add(cap, mast, beacon);
    // Paneles solares
    const panel = new THREE.Mesh(new THREE.BoxGeometry(250, 74, 3), new THREE.MeshStandardMaterial({ color: 0x132a5a, metalness: 0.9, roughness: 0.25, emissive: 0x0a1c48, emissiveIntensity: 0.6 }));
    panel.position.set(0, 0, s * 205); panel.rotation.x = 0.35;
    g.add(panel);
  }
  wheel.position.z = 120;              // por encima del plano de vuelo
  g.userData.wheel = wheel;
  return g;
}

export function buildGate() {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x5b667c, metalness: 0.85, roughness: 0.35 });
  g.add(new THREE.Mesh(new THREE.TorusGeometry(205, 15, 12, 72), metal));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const block = new THREE.Mesh(new THREE.BoxGeometry(50, 32, 46), metal); block.position.set(Math.cos(a) * 211, Math.sin(a) * 211, 0); block.rotation.z = a;
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(6, 26, 50), new THREE.MeshBasicMaterial({ color: 0x7db4ff })); lamp.position.set(Math.cos(a) * 187, Math.sin(a) * 187, 0); lamp.rotation.z = a;
    g.add(block, lamp);
  }
  const swirl = new THREE.Mesh(new THREE.CircleGeometry(192, 64), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { t: { value: 0 }, charge: { value: 0 } },
    vertexShader: "varying vec2 p; void main(){ p = position.xy/192.0; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
    fragmentShader: `varying vec2 p; uniform float t, charge;
      void main(){ float r = length(p), a = atan(p.y,p.x);
        float arms = sin(a*3.0 - r*9.0 + t*(1.2+charge*7.0))*0.5+0.5;
        float fine = sin(a*7.0 + r*18.0 - t*2.3)*0.5+0.5;
        float v = pow(arms,2.0)*0.55 + fine*0.16 + pow(1.0-r,2.5)*(0.7+charge*2.2);
        vec3 c = mix(vec3(0.12,0.3,1.0), vec3(0.75,0.92,1.0), clamp(v,0.0,1.0));
        gl_FragColor = vec4(c*v*(0.75+charge), smoothstep(1.0,0.86,r)); }`,
  }));
  g.add(swirl);
  g.userData.swirl = swirl.material;
  return g;
}
