// @ts-nocheck
// Interior de la cabina: salpicadero, montantes, mandos y tres pantallas. Cuelga de la
// cámara, así que recibe la misma luz del sol que el exterior al girar la nave.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

const GOLD = 0xffc619;

function screen(w, h, px) {
  const canvas = document.createElement("canvas");
  canvas.width = px; canvas.height = Math.round((px * h) / w);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4;
  const group = new THREE.Group();
  const bezel = new THREE.Mesh(new RoundedBoxGeometry(w + 0.05, h + 0.05, 0.03, 3, 0.012), new THREE.MeshStandardMaterial({ color: 0x0b0d11, metalness: 0.6, roughness: 0.35 }));
  bezel.position.z = -0.018;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: texture, color: 0xd2d2d2, toneMapped: false }));
  group.add(bezel, face);
  return { group, canvas, ctx: canvas.getContext("2d"), texture };
}

function tube(points, radius, material, segments = 40) {
  return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), segments, radius, 10), material);
}

export function buildInterior(turret, scale) {
  const root = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ color: 0x353c48, metalness: 0.45, roughness: 0.52 });
  const frame = new THREE.MeshStandardMaterial({ color: 0x5a6474, metalness: 0.75, roughness: 0.38 });
  const pad = new THREE.MeshStandardMaterial({ color: 0x1a1e25, metalness: 0.1, roughness: 0.85 });
  const strip = new THREE.MeshBasicMaterial({ color: new THREE.Color(GOLD).multiplyScalar(0.5) });
  const add = (mesh, x = 0, y = 0, z = 0) => { mesh.position.set(x, y, z); root.add(mesh); return mesh; };

  // ── Salpicadero: perfil extruido de lado a lado, con visera acolchada
  const profile = new THREE.Shape();
  // x crece hacia el morro: baja hacia el piloto, sube tras las pantallas y acaba en la visera
  profile.moveTo(-0.45, -1.3); profile.lineTo(-0.45, -0.96); profile.lineTo(0.02, -0.78); profile.lineTo(0.15, -0.52);
  profile.quadraticCurveTo(0.17, -0.42, 0.26, -0.42); profile.lineTo(0.72, -0.44); profile.lineTo(0.72, -1.3);
  const dash = new THREE.Mesh(new THREE.ExtrudeGeometry(profile, { depth: 4.4, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2, curveSegments: 14 }), shell);
  dash.rotation.y = Math.PI / 2; add(dash, -2.2, turret ? -0.1 : 0.06, -0.86);
  add(new THREE.Mesh(new RoundedBoxGeometry(4.2, 0.045, 0.34, 4, 0.02), pad), 0, turret ? -0.5 : -0.345, -1.24);
  add(new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.005, 0.006), strip), 0, turret ? -0.528 : -0.374, -1.066);

  // ── Pantallas, giradas hacia los ojos
  const y = turret ? -0.55 : -0.415;
  const left = screen(0.4, 0.2, 720), mid = screen(0.43, 0.235, 840), right = screen(0.4, 0.2, 720);
  mid.group.position.set(0, y + 0.004, -0.9); mid.group.rotation.x = -0.34;
  left.group.position.set(-0.485, y + 0.004, -0.86); left.group.rotation.set(-0.34, 0.26, 0.06);
  right.group.position.set(0.485, y + 0.004, -0.86); right.group.rotation.set(-0.34, -0.26, -0.06);
  root.add(left.group, mid.group, right.group);
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new RoundedBoxGeometry(0.035, 0.2, 0.12, 3, 0.012), frame); arm.rotation.x = -0.34; add(arm, s * 0.252, y - 0.01, -0.93);
  }

  // ── Botoneras a los lados
  const keys = new THREE.InstancedMesh(new RoundedBoxGeometry(0.022, 0.008, 0.014, 2, 0.002), new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.35 }), 96);
  const o = new THREE.Object3D(), c = new THREE.Color(), tones = [0x2a303a, 0x2a303a, 0x3a4250, 0x2a303a, 0x3a4250, 0x2a303a, 0x2a303a, 0x9a7414, 0x2a303a, 0x3a4250, 0x1f7a56, 0x2a303a, 0x2a303a];
  for (let i = 0; i < 96; i++) {
    const s = i < 48 ? -1 : 1, k = i % 48, col = k % 8, row = Math.floor(k / 8);
    o.position.set(s * (0.755 + col * 0.034), y - 0.085 + row * 0.028, -0.82 - row * 0.024); o.rotation.set(0.48, 0, 0); o.updateMatrix();
    keys.setMatrixAt(i, o.matrix); keys.setColorAt(i, c.setHex(tones[(i * 7 + row * 3) % tones.length]));
  }
  root.add(keys);

  // ── Cúpula: montantes curvos, arco y riel
  if (turret) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.036, 12, 90), frame); add(hoop, 0, 0.02, -1.15);
    add(new THREE.Mesh(new THREE.TorusGeometry(0.985, 0.005, 8, 90), strip), 0, 0.02, -1.13);
    for (const s of [-1, 1]) {
      root.add(tube([[s * 0.72, 0.74, -1.15], [s * 1.0, 0.75, -0.6], [s * 1.2, 0.6, 0.1]], 0.03, frame), tube([[s * 0.72, -0.7, -1.15], [s * 1.05, -0.72, -0.6], [s * 1.2, -0.6, 0.1]], 0.03, frame));
    }
  } else {
    for (const s of [-1, 1]) {
      root.add(tube([[s * 1.42, -0.5, -1.38], [s * 1.24, 0.12, -1.24], [s * 0.86, 0.66, -0.94], [s * 0.42, 0.93, -0.5], [s * 0.3, 1.0, 0]], 0.034, frame, 60));
      root.add(tube([[s * 1.385, -0.48, -1.35], [s * 1.205, 0.12, -1.21], [s * 0.83, 0.645, -0.915], [s * 0.4, 0.905, -0.48]], 0.0022, strip, 60));
      root.add(tube([[s * 1.42, -0.5, -1.38], [s * 1.62, -0.36, -0.8], [s * 1.7, -0.3, 0]], 0.05, frame));
      const wall = new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.5, 1.6, 4, 0.05), shell); wall.rotation.z = s * -0.25; add(wall, s * 1.72, -0.66, -0.5);
    }
    root.add(tube([[-0.86, 0.66, -0.94], [-0.4, 0.755, -1.03], [0, 0.775, -1.05], [0.4, 0.755, -1.03], [0.86, 0.66, -0.94]], 0.022, frame));
    // Consola de techo
    add(new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.05, 0.2, 3, 0.02), shell), 0, 0.775, -0.93);
    for (let i = 0; i < 5; i++) add(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.012, 0.012), i === 2 ? strip : new THREE.MeshBasicMaterial({ color: i % 2 ? 0x2bd98a : 0x4a90ff })), (i - 2) * 0.075, 0.748, -0.835);
  }

  // ── Mandos: palanca que sigue al ratón y acelerador
  const stick = new THREE.Group();
  if (!turret) {
    stick.add(new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 0.2, 12), frame));
    const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.075, 6, 14), pad); grip.position.y = 0.13; stick.add(grip);
    const button = new THREE.Mesh(new THREE.SphereGeometry(0.009, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff4040 })); button.position.set(0, 0.185, 0.012); stick.add(button);
    stick.position.set(0.26, y - 0.2, -0.62); root.add(stick);
  }

  // ── Cañones de la torreta
  const guns = new THREE.Group();
  if (turret) {
    for (const s of [-1, 1]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 1.9, 18), frame); barrel.rotation.x = Math.PI / 2 - 0.02; barrel.position.set(s * 0.52, -0.42, -1.9);
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.7, 18), shell); sleeve.rotation.x = Math.PI / 2; sleeve.position.set(s * 0.52, -0.42, -1.25);
      const muzzle = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.012, 8, 20), strip); muzzle.position.set(s * 0.52, -0.402, -2.84);
      guns.add(barrel, sleeve, muzzle);
    }
    root.add(guns);
  }

  // Luz propia: resplandor de las pantallas y un piloto cálido arriba
  const reach = Math.pow(scale, 1.6);
  const glow = new THREE.PointLight(0x7fb8ff, 0.55 * reach, 2.4 * scale, 1.6); glow.position.set(0, -0.28, -0.62);
  const lamp = new THREE.PointLight(0xffd9a0, 0.6 * reach, 3 * scale, 1.6); lamp.position.set(0, 0.62, -0.45);
  root.add(glow, lamp);
  // Más reflejo que en el exterior, y sin la niebla del espacio
  root.traverse((o) => { if (o.material) { o.material.fog = false; if ("envMapIntensity" in o.material) o.material.envMapIntensity = 1.4; } });

  return { root, stick, guns, screens: { left, mid, right }, y };
}
