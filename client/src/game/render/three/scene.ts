// @ts-nocheck
// Escena 3D de la vista de cabina. Lee el mismo estado `S` que la vista cenital y no decide
// nada del juego. Ejes: x del mundo → X, altura → Y, y del mundo → Z.
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { S } from "../../state";
import { forEachParticle } from "../../../particles.js";
import { ORE_COLORS } from "../online";
import { ROCK_VARIANTS, buildGate, buildPylon, buildShip, buildStation, rockGeometry, rockRadius } from "./shapes3d";
import { buildSky, glowTexture } from "./sky";
import { buildInterior } from "./interior";

const CABIN = 5;                      // metros de cabina → unidades del mundo
const UP = new THREE.Vector3(0, 1, 0);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion(), m1 = new THREE.Matrix4();
const obj = new THREE.Object3D(), tint = new THREE.Color();
const rand = (a, b) => { const x = Math.sin(a * 91.7 + b * 47.3) * 43758.5; return x - Math.floor(x); };

export function createView(before) {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  // Como mucho ~3 millones de píxeles: en pantallas grandes se dibuja algo por debajo de su
  // resolución, que apenas se nota y cuesta mucho menos
  const idealRatio = () => Math.min(1.5, devicePixelRatio || 1, Math.sqrt(3e6 / (innerWidth * innerHeight)));
  let ratio = idealRatio();
  renderer.setPixelRatio(ratio);
  const el = renderer.domElement;
  Object.assign(el.style, { position: "fixed", inset: "0", display: "none" });
  before.parentNode.insertBefore(el, before);

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, 2, 90000);
  // El interior cuelga de la cámara, ampliado para que quede por delante del plano cercano
  const cabin = new THREE.Group(); cabin.scale.setScalar(CABIN); camera.add(cabin); scene.add(camera);
  const sun = new THREE.DirectionalLight(0xffffff, 2.7);
  scene.add(sun, sun.target, new THREE.HemisphereLight(0x8fb0e0, 0x3a2c20, 0.3));
  // Faros de la nave: sin ellos, las rocas a contraluz son manchas negras
  const lamp = new THREE.SpotLight(0xdce8ff, 950, 1700, 0.62, 0.85, 1);
  lamp.position.set(0, -3, -14); lamp.target.position.set(0, -3, -400); camera.add(lamp, lamp.target);
  const muzzleLight = new THREE.PointLight(0xffa050, 0, 900, 1.4);
  scene.add(muzzleLight);

  const target = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  const bloom = new UnrealBloomPass(new THREE.Vector2(2, 2), 0.42, 0.5, 0.95);
  composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloom); composer.addPass(new OutputPass());

  // ── Dibujo inmediato: resplandores, rayos y esferas que se piden en cada frame ──
  const pool = (make) => {
    const list = []; let n = 0;
    return { next() { if (n === list.length) { const o = make(); list.push(o); scene.add(o); } const o = list[n++]; o.visible = true; return o; }, end() { for (let i = n; i < list.length; i++) list[i].visible = false; n = 0; } };
  };
  const glows = pool(() => new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
  const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true);
  const beams = pool(() => new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
  const ballGeo = new THREE.SphereGeometry(1, 40, 28);
  const balls = pool(() => new THREE.Mesh(ballGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color() }, o: { value: 1 }, t: { value: 0 } },
    vertexShader: "varying vec3 n,v,p; void main(){ p=position; vec4 m=modelViewMatrix*vec4(position,1.0); n=normalize(normalMatrix*normal); v=normalize(-m.xyz); gl_Position=projectionMatrix*m; }",
    fragmentShader: "varying vec3 n,v,p; uniform vec3 c; uniform float o,t; void main(){ float f=pow(1.0-abs(dot(n,v)),2.2); float g=smoothstep(0.92,1.0,sin(p.y*26.0+t*2.0))*0.09; gl_FragColor=vec4(c*(f*1.6+g+0.06),(f+g+0.05)*o); }",
  })));
  const fx = {
    glow(x, y, z, size, color, op = 1, k = 1) { const s = glows.next(); s.position.set(x, z, y); s.scale.setScalar(size); s.material.color.set(color).multiplyScalar(k); s.material.opacity = op; },
    beam(a, b, r, color, op = 1, k = 1) { const m = beams.next(); v1.subVectors(b, a); const len = v1.length() || 1; m.position.copy(a).addScaledVector(v1, 0.5); m.quaternion.setFromUnitVectors(UP, v1.divideScalar(len)); m.scale.set(r, len, r); m.material.color.set(color).multiplyScalar(k); m.material.opacity = op; },
    ball(x, y, z, r, color, op) { const m = balls.next(); m.position.set(x, z, y); m.scale.setScalar(r); m.material.uniforms.c.value.set(color); m.material.uniforms.o.value = op; m.material.uniforms.t.value = performance.now() / 1000; },
  };
  const at = (x, y, z = 0) => new THREE.Vector3(x, z, y);

  // ── Zona: cielo, rocas, cristales y grava ────────────────────
  let sky = null, zoneKey = null, rocks = null;
  const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0.04 });
  const crystalMat = new THREE.MeshStandardMaterial({ roughness: 0.18, metalness: 0.25, flatShading: true });
  crystalMat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += diffuseColor.rgb * 0.75;"); };
  const rockGeo = Array.from({ length: ROCK_VARIANTS }, (_, i) => ({ near: rockGeometry(i, 14), far: rockGeometry(i, 5) }));
  const pebbleGeo = rockGeometry(2, 1);
  const crystalGeo = new THREE.OctahedronGeometry(1, 0); crystalGeo.scale(0.42, 1.25, 0.42); crystalGeo.translate(0, 0.55, 0);

  function rockPose(a) {
    const id = a.id ?? a.x;
    q1.setFromEuler(new THREE.Euler(rand(id, 1) * 6.28, rand(id, 2) * 6.28, rand(id, 3) * 6.28));
    return { variant: Math.floor(rand(id, 4) * ROCK_VARIANTS), quat: q1.clone(), scale: a.r * 0.98 };
  }

  function buildZone() {
    sky?.dispose(); if (sky) scene.remove(sky.group);
    if (rocks) { rocks.group.traverse((o) => o.isInstancedMesh && o.dispose()); scene.remove(rocks.group); }
    sky = buildSky(renderer, S.online?.zone.id ?? "rift");
    scene.add(sky.group);
    scene.background = sky.background; scene.environment = sky.environment; scene.environmentIntensity = 0.8;
    scene.fog = new THREE.FogExp2(sky.cfg.fog, 0.000085);
    sun.color.set(sky.cfg.sun);

    const list = S.asteroids.map((a) => ({ a, ...rockPose(a) })), group = new THREE.Group();
    const meshes = rockGeo.map((g) => ["near", "far"].map((k) => { const m = new THREE.InstancedMesh(g[k], rockMat, Math.max(1, list.length)); m.frustumCulled = false; m.count = 0; group.add(m); return m; }));
    const crystals = new THREE.InstancedMesh(crystalGeo, crystalMat, Math.max(1, list.length * 14)); crystals.frustumCulled = false; crystals.count = 0; group.add(crystals);

    // Grava decorativa alrededor de las rocas: da profundidad y sensación de campo denso
    const per = 14, pebbles = new THREE.InstancedMesh(pebbleGeo, rockMat, Math.max(1, list.length * per)); pebbles.frustumCulled = false;
    let n = 0;
    list.forEach(({ a }, i) => {
      for (let k = 0; k < per; k++) {
        const t = rand(i, k) * 6.28, d = a.r * 1.5 + rand(k, i) * 620, s = 2 + Math.pow(rand(i + 9, k), 3) * 13;
        obj.position.set(a.x + Math.cos(t) * d, (a.h ?? 0) + (rand(i, k + 50) - 0.5) * 760, a.y + Math.sin(t) * d);
        obj.rotation.set(t * 3, t * 5, k); obj.scale.setScalar(s); obj.updateMatrix(); pebbles.setMatrixAt(n++, obj.matrix);
      }
    });
    group.add(pebbles);
    scene.add(group);
    rocks = { list, group, meshes, crystals, oreKey: "", tick: 0 };

    for (const s of [stationMesh, ...gateMeshes]) if (s) scene.remove(s);
    stationMesh = null; gateMeshes = [];
    const zone = S.online?.zone;
    if (zone?.station) { stationMesh = buildStation(); stationMesh.position.set(zone.station.x, 0, zone.station.y); stationMesh.rotation.x = -Math.PI / 2;   // eje vertical: se atraca bajo la rueda
      scene.add(stationMesh); }
    for (const g of zone?.gates ?? []) {
      const m = buildGate(); m.position.set(g.x, 0, g.y);
      m.lookAt(S.world.width / 2, 0, S.world.height / 2); scene.add(m); gateMeshes.push(m);
    }
  }
  let stationMesh = null, gateMeshes = [];

  function updateRocks() {
    if (rocks.tick++ % 12) return;
    const counts = rocks.meshes.map(() => [0, 0]);
    for (const { a, variant, quat, scale } of rocks.list) {
      const d = Math.hypot(a.x - camera.position.x, a.y - camera.position.z), lod = d < 1500 ? 0 : 1;
      m1.compose(v1.set(a.x, a.h ?? 0, a.y), quat, v2.setScalar(scale));
      rocks.meshes[variant][lod].setMatrixAt(counts[variant][lod]++, m1);
    }
    rocks.meshes.forEach((pair, i) => pair.forEach((m, k) => { m.count = counts[i][k]; m.instanceMatrix.needsUpdate = true; }));

    // Cristales: se rehacen solo cuando cambia el mineral que queda
    const key = rocks.list.map(({ a }) => Math.ceil(((a.oreLeft ?? 0) / (a.oreMax || 1)) * 7)).join("");
    if (key === rocks.oreKey) return;
    rocks.oreKey = key;
    let n = 0;
    for (const { a, variant, quat, scale } of rocks.list) {
      if (!(a.oreLeft > 0)) continue;
      const clusters = Math.ceil((a.oreLeft / a.oreMax) * 7);
      for (let c = 0; c < clusters; c++) {
        const u = rand(a.id, c + 10) * 2 - 1, t = rand(a.id, c + 30) * 6.28, s = Math.sqrt(1 - u * u);
        const col = a.ore2 && rand(a.id, c + 70) < a.mix ? a.ore2 : a.ore;
        for (let k = 0; k < 2; k++) {
          v1.set(s * Math.cos(t) + k * 0.13, u + k * 0.09, s * Math.sin(t) - k * 0.1).normalize();
          const r = rockRadius(variant, v1.x, v1.y, v1.z) * 0.95;
          obj.position.copy(v1).multiplyScalar(r).applyQuaternion(quat).multiplyScalar(scale).add(v2.set(a.x, a.h ?? 0, a.y));
          obj.quaternion.setFromUnitVectors(UP, v1.applyQuaternion(quat)); obj.scale.setScalar((k ? 4.5 : 8) + rand(a.id, c) * 6);
          obj.updateMatrix(); rocks.crystals.setMatrixAt(n, obj.matrix); rocks.crystals.setColorAt(n, tint.set(ORE_COLORS[col] ?? "#fff")); n++;
        }
      }
    }
    rocks.crystals.count = n; rocks.crystals.instanceMatrix.needsUpdate = true;
    if (rocks.crystals.instanceColor) rocks.crystals.instanceColor.needsUpdate = true;
  }

  // ── Polvo y chispas ──────────────────────────────────────────
  const DUST = 950, BOX = 1000, dust = Array.from({ length: DUST }, () => [Math.random() * BOX, Math.random() * BOX, Math.random() * BOX]);
  const dustPos = new Float32Array(DUST * 6), dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
  // Cada mota es una estela que se apaga hacia la cola
  const dustCol = new Float32Array(DUST * 6); for (let i = 0; i < DUST; i++) dustCol.set([0.72, 0.83, 1], i * 6);
  dustGeo.setAttribute("color", new THREE.BufferAttribute(dustCol, 3));
  const dustMesh = new THREE.LineSegments(dustGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  dustMesh.frustumCulled = false; scene.add(dustMesh);
  const SPARKS = 1400, sparkPos = new Float32Array(SPARKS * 3), sparkCol = new Float32Array(SPARKS * 3), sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3)); sparkGeo.setAttribute("color", new THREE.BufferAttribute(sparkCol, 3));
  const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ size: 5, map: glowTexture, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  sparks.frustumCulled = false; scene.add(sparks);

  function updateDust(ship) {
    // Con la velocidad, las motas se estiran y brillan más
    const p = camera.position, fast = Math.min(1, Math.hypot(ship.vx || 0, ship.vy || 0, ship.vz || 0) / 16), k = 1.6 + fast * 3.6;
    const sx = (ship.vx || 0) * k, sy = (ship.vz || 0) * k, sz = (ship.vy || 0) * k;
    dustMesh.material.opacity = 0.45 + fast * 0.4;
    for (let i = 0; i < DUST; i++) {
      const w = (v, c) => { const d = (((v - c) % BOX) + BOX) % BOX; return c + d - BOX / 2; };
      const x = w(dust[i][0], p.x), y = w(dust[i][1], p.y), z = w(dust[i][2], p.z);
      dustPos.set([x, y, z, x + sx + 0.7, y + sy, z + sz], i * 6);
    }
    dustGeo.attributes.position.needsUpdate = true;
    let n = 0;
    forEachParticle((pt) => {
      if (n >= SPARKS) return;
      pt.h ??= Math.random() * 2 - 1;
      sparkPos.set([pt.x, (pt.z ?? 0) + pt.h * (1 - pt.life) * 70, pt.y], n * 3);
      tint.set(pt.color).multiplyScalar(Math.max(0, pt.life) * 1.8); sparkCol.set([tint.r, tint.g, tint.b], n * 3); n++;
    });
    sparkGeo.setDrawRange(0, n); sparkGeo.attributes.position.needsUpdate = true; sparkGeo.attributes.color.needsUpdate = true;
  }

  // ── Naves y restos ───────────────────────────────────────────
  const ships = new Map();
  function place(id, key, make) {
    let s = ships.get(id);
    if (!s || s.key !== key) { if (s) scene.remove(s.mesh); s = { key, mesh: make(), roll: 0, angle: null }; ships.set(id, s); scene.add(s.mesh); }
    s.seen = true;
    return s;
  }

  function updateShips(skip, now) {
    for (const s of ships.values()) s.seen = false;
    const list = Object.values(S.players);
    for (const p of list) {
      if (skip.has(p.id) || p.pilotingFor || p.dead) continue;
      const z = p.z ?? 0;
      if (p.shipType === "pylon") {
        const s = place(p.id, "pylon", buildPylon); s.mesh.position.set(p.x, z, p.y); s.mesh.rotation.y = now / 700;
        const boss = list.find((b) => b.boss); if (boss) fx.beam(at(p.x, p.y, z), at(boss.x, boss.y, boss.z ?? 0), 2.2 + Math.sin(now / 60), "#ff4a78", 0.75, 2.2);
        fx.glow(p.x, p.y, z, 130, "#ff3a60", 0.55); continue;
      }
      const s = place(p.id, `${p.shipType}:${p.team}`, () => buildShip(p.shipType, p.team === "red" ? "red" : "green"));
      const turn = s.angle == null ? 0 : Math.atan2(Math.sin(p.angle - s.angle), Math.cos(p.angle - s.angle));
      s.angle = p.angle; s.roll += (Math.max(-0.8, Math.min(0.8, turn * 14)) - s.roll) * 0.08;
      s.mesh.position.set(p.x, z, p.y); s.mesh.rotation.set(0, 0, 0);
      s.mesh.rotateY(-p.angle); s.mesh.rotateZ(p.pitch ?? 0); s.mesh.rotateX(s.roll);
      const speed = Math.hypot(p.vx || 0, p.vy || 0);
      if (speed > 0.8) {
        v1.copy(s.mesh.userData.tail).applyMatrix4(s.mesh.matrixWorld.compose(s.mesh.position, s.mesh.quaternion, s.mesh.scale));
        const f = Math.min(1, speed / 12);
        fx.glow(v1.x, v1.z, v1.y, 34 + f * 46 + Math.random() * 8, p.team === "red" ? "#ff7040" : "#66b8ff", 0.5 + f * 0.4, 1.6);
        fx.beam(v1.clone(), v1.clone().add(v2.set(-Math.cos(p.angle), 0, -Math.sin(p.angle)).multiplyScalar(26 + f * 95)), 3.4, p.team === "red" ? "#ff6a30" : "#4aa0ff", 0.35, 1.5);
      }
      const size = p.shipType === "capital" ? 150 : 58;
      if ((p.shieldFlash ?? 0) > 0) fx.ball(p.x, p.y, z, size, "#6fc4ff", p.shieldFlash / 12);
      if (p.guardTicks > 0) fx.ball(p.x, p.y, z, size * 1.1, "#ffc619", 0.55);
      if (p.immune) fx.ball(p.x, p.y, z, 175, "#ff4a78", 0.75);
      if (p.exposed > 0) fx.glow(p.x, p.y, z, 420, "#5cf0a5", 0.35);
      if (p.cast?.kind === "nova") fx.ball(p.x, p.y, z, 180 + (1 - p.cast.t / p.cast.max) * 520, "#ff8a3a", 0.85);
      if (p.cast?.kind === "siphon") fx.ball(p.x, p.y, z, 190 + Math.sin(now / 90) * 14, "#46ff9a", 0.9);
      if (p.windup > 0) fx.beam(at(p.x, p.y, z), at(p.x + Math.cos(p.windupAngle) * 950, p.y + Math.sin(p.windupAngle) * 950, z), 26, "#ff2848", 0.22 + 0.25 * (1 - p.windup / 96));
      if (p.mineBeam && !skip.has(p.id)) laser(at(p.x, p.y, z), at(p.mineBeam.x, p.mineBeam.y, p.mineBeam.z ?? 0), p.mineBeam, 0.4, 0.7);
    }
    for (const w of S.wrecks) {
      const s = place(`w${w.id}`, w.shipType, () => buildShip(w.shipType, "dead"));
      s.mesh.position.set(w.x, w.z ?? 0, w.y); s.mesh.rotation.set(0.5 + now / 26000, w.angle + now / 40000, 0.35);
      if (Math.random() < 0.04) fx.glow(w.x + Math.random() * 40 - 20, w.y + Math.random() * 40 - 20, w.z ?? 0, 60, "#ffd08a", 0.9, 2);
    }
    for (const [id, s] of ships) if (!s.seen) { scene.remove(s.mesh); ships.delete(id); }
  }

  function laser(a, b, beam, heat, power) {
    const repair = beam.kind === "repair", col = repair ? "#46ffa0" : tint.setHSL(0.085 - heat * 0.075, 1, 0.55).getStyle(), f = 0.85 + Math.random() * 0.3;
    fx.beam(a, b, 0.14 + power * 0.2, "#fff4e0", 0.9, 1.5 * f); fx.beam(a, b, 0.42 + power * 0.75, col, 0.4, 1.1 * f);
  }

  // ── Disparos, efectos y mecánicas ────────────────────────────
  function updateEffects(now) {
    const teamCol = (t) => (t === "green" ? "#46ffa6" : "#ff4a68");
    for (const b of S.bullets) {
      const z = b.z ?? 0, k = 1.7;
      fx.beam(at(b.x - b.vx * k, b.y - b.vy * k, z - (b.vz ?? 0) * k), at(b.x, b.y, z), 0.9, teamCol(b.team), 0.95, 2.4);
      fx.glow(b.x, b.y, z, 17, teamCol(b.team), 0.6, 1.3);
    }
    for (const m of S.missiles) { const z = S.players[m.targetId]?.z ?? 0; fx.glow(m.x, m.y, z, 70, "#ffb04d", 1, 2); fx.beam(at(m.x - m.vx * 9, m.y - m.vy * 9, z), at(m.x, m.y, z), 3, "#ff8a3a", 0.4, 1.5); }
    for (const f of S.flares) fx.glow(f.x, f.y, 0, 150, "#ffe08a", 1, 2.4);
    for (const b of S.beams) { fx.beam(at(b.x1, b.y1), at(b.x2, b.y2), 4, "#ffffff", 1, 4); fx.beam(at(b.x1, b.y1), at(b.x2, b.y2), 13, teamCol(b.team), 0.5, 2); }
    for (const m of S.mines) fx.glow(m.x, m.y, 0, 60 + Math.sin(now / 110) * 14, teamCol(m.team), 0.8, 1.6);
    for (const e of S.empPulses) { const f = 1 - e.life / e.maxLife; fx.ball(e.x, e.y, 0, Math.max(4, e.r * f), e.kind === "heal" ? "#3dffa0" : e.kind === "taunt" ? "#ffc619" : e.blast ? "#ff9a48" : "#ff4a66", 1 - f); }
    for (const h of S.hazards) {
      if (h.kind === "bubble") fx.ball(h.x, h.y, 0, h.r, "#58ffb4", 1);
      else { fx.ball(h.x, h.y, 0, h.r, "#ff3a52", 0.45 + 0.4 * Math.abs(Math.sin(now / (60 + (h.t / h.max) * 220)))); }
    }
    for (const s of S.players[S.myId]?.signals ?? []) { fx.glow(s.x, s.y, 0, 150, "#b48cff", 0.9, 1.6); fx.ball(s.x, s.y, 0, 40 + ((now / 14) % 130), "#b48cff", 1 - ((now / 14) % 130) / 130); }
    S.bursts = S.bursts.filter((b) => now - b.at < 900);
    for (const b of S.bursts) { const f = (now - b.at) / 900, k = 0.7 + b.power * 0.5; fx.ball(b.x, b.y, b.z, 30 + f * 420 * k, "#ff9a48", 1 - f); fx.glow(b.x, b.y, b.z, 900 * k * (1 - f), "#ffc07a", 1 - f, 3); }
  }

  // ── Interior ─────────────────────────────────────────────────
  let inside = null, insideKind = null;
  function setKind(kind) {
    if (kind === insideKind) return;
    if (inside) cabin.remove(inside.root);
    inside = buildInterior(kind === "turret", CABIN); insideKind = kind; cabin.add(inside.root);
  }

  let W = 0, H = 0, slow = 0, frames = 0, last = 0;
  function resize() {
    if (W === innerWidth && H === innerHeight) return;
    W = innerWidth; H = innerHeight;
    ratio = Math.min(ratio, idealRatio()); renderer.setPixelRatio(ratio);
    renderer.setSize(W, H); composer.setPixelRatio(ratio); composer.setSize(W, H);
    camera.aspect = W / H; camera.updateProjectionMatrix();
  }
  // Si el equipo no llega a ~35 fps, se baja calidad por pasos: resolución y después brillo
  function adapt(now) {
    const dt = now - last; last = now;
    if (dt > 250) return;
    frames++; if (dt > 28) slow++;
    if (frames < 120) return;
    if (slow > 70) { if (ratio > 0.8) ratio = Math.max(0.8, ratio * 0.8); else if (bloom.enabled) bloom.enabled = false; else ratio = Math.max(0.5, ratio * 0.8); renderer.setPixelRatio(ratio); W = 0; }
    frames = slow = 0;
  }

  const sway = { x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0 }, clamp = (v, m) => Math.max(-m, Math.min(m, v));
  return {
    el, screens: () => inside.screens,
    show(on) { el.style.display = on ? "block" : "none"; },
    // Punto del mundo → pantalla. `front` es false si queda a la espalda.
    project(x, y, z = 0) {
      v1.set(x, z, y).applyMatrix4(camera.matrixWorldInverse);
      const depth = -v1.z, dx = v1.x, dy = v1.y;
      v1.applyMatrix4(camera.projectionMatrix);
      return { x: (v1.x * 0.5 + 0.5) * W, y: (-v1.y * 0.5 + 0.5) * H, depth, front: depth > 4, dx, dy };
    },
    scaleAt: (depth) => H / (2 * Math.tan((camera.fov * Math.PI) / 360) * depth),
    render({ ship, me, kind, eye, heading, pitch, roll, stick, turn, push }) {
      const now = performance.now();
      resize(); adapt(now);
      const key = `${S.online?.zone.id}|${S.asteroids.length}|${S.asteroids[0]?.x}`;
      if (key !== zoneKey) { zoneKey = key; buildZone(); }
      setKind(kind);

      // Vibración: impactos, y un temblor leve de los motores a fondo
      const shake = S.shakeMag * 0.35 + Math.max(0, push) * 0.16, j = () => (Math.random() - 0.5) * shake;
      camera.position.set(eye.x + j(), eye.z + 7 + j(), eye.y + j());
      v1.set(Math.cos(heading) * Math.cos(pitch), Math.sin(pitch), Math.sin(heading) * Math.cos(pitch)).add(camera.position);
      camera.up.set(0, 1, 0); camera.lookAt(v1); camera.rotateZ(roll);
      const speed = Math.hypot(ship.vx || 0, ship.vy || 0, ship.vz || 0), jump = ship.jumpTicks ? 1 - ship.jumpTicks / (S.online?.catalog.jumpTicks || 120) : 0;
      const fov = 62 + Math.min(17, speed * 0.95) + push * 5 + jump * 34;
      if (Math.abs(fov - camera.fov) > 0.05) { camera.fov += (fov - camera.fov) * 0.09; camera.updateProjectionMatrix(); }
      camera.updateMatrixWorld();

      sky.group.position.copy(camera.position);
      sun.position.copy(camera.position).addScaledVector(sky.sunDir, 4000); sun.target.position.copy(camera.position);

      updateRocks(); updateShips(new Set([me.id, ship.id]), now); updateEffects(now); updateDust(ship);
      if (stationMesh) stationMesh.userData.wheel.rotation.z = now / 14000;
      for (const g of gateMeshes) { g.userData.swirl.uniforms.t.value = now / 1000; g.userData.swirl.uniforms.charge.value = jump; }

      // Láser propio, desde los dos emisores del morro hasta el punto de impacto
      muzzleLight.intensity = 0;
      if (me.mineBeam) {
        const b = me.mineBeam, heat = Math.min(1, me.mineHeat ?? 0), hit = at(b.x, b.y, b.z ?? 0);
        for (const s of [-1, 1]) laser(camera.localToWorld(new THREE.Vector3(s * 13, -8.4, -17)), hit, b, heat, b.kind === "repair" ? 0.4 : S.toolPower);
        if (b.hit) {
          const crack = me.mineCrack ?? 0, col = b.kind === "repair" ? "#46ffa0" : heat > 0.8 ? "#ff5a30" : "#ffa050";
          fx.glow(b.x, b.y, b.z ?? 0, 34 + heat * 52 + Math.random() * 12, col, 0.8, 1.2); fx.glow(b.x, b.y, b.z ?? 0, 13, "#ffffff", 1, 1.6);
          if (crack > 0.05) fx.glow(b.x, b.y, b.z ?? 0, 90 + crack * 260 * (0.8 + Math.random() * 0.4), "#ff2a18", 0.2 + crack * 0.55, 1.1);
          muzzleLight.color.set(col); muzzleLight.position.copy(hit).lerp(camera.position, 0.22); muzzleLight.intensity = 1500 * (0.4 + heat);
        }
      }
      for (const p of [glows, beams, balls]) p.end();

      // La cabina se retrasa un poco con las aceleraciones, como si tuviera peso
      const lx = v1.set(ship.vx || 0, ship.vz || 0, ship.vy || 0).applyQuaternion(q1.copy(camera.quaternion).invert());
      const ax = lx.x - sway.px, ay = lx.y - sway.py, az = lx.z - sway.pz; sway.px = lx.x; sway.py = lx.y; sway.pz = lx.z;
      const give = (a, now) => (clamp(-a * 0.09, 0.05) - now) * 0.1;
      sway.x += give(ax, sway.x); sway.y += give(ay, sway.y); sway.z += give(az, sway.z);
      inside.root.position.set(sway.x + stick.x * -0.012 + j() * 0.004, sway.y + stick.y * 0.01 + j() * 0.004, sway.z - push * 0.025);
      // Al girar, el morro va por delante de la cabeza del piloto
      inside.root.rotation.set(-turn.y * 0.022, -turn.x * 0.026, -roll * 0.14);
      inside.stick.rotation.set(-stick.y * 0.35, 0, -stick.x * 0.45);
      inside.guns.position.z = Math.max(0, 1 - (now - S.lastShotAt) / 120) * 0.16;
      composer.render();
    },
  };
}
