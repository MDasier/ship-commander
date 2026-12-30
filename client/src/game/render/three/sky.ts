// @ts-nocheck
// Cielo de cada zona: nebulosa horneada en un cubo (también ilumina los metales),
// estrellas, sol y un planeta lejano. Es lo que da la escala del sistema.
import * as THREE from "three";

const NOISE = `
  float h(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7)))*43758.5453); }
  float n(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
    return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
  float fbm(vec3 p){ float v=0.0, a=0.5; for(int i=0;i<6;i++){ v+=a*n(p); p=p*2.03+7.1; a*=0.5; } return v; }`;

// Colores por zona: dos tonos de nebulosa, sol, niebla y planeta
export const ZONE_SKY = {
  haven: { a: [0.05, 0.2, 0.34], b: [0.42, 0.24, 0.12], density: 0.75, sun: 0xfff0d8, sunDir: [0.62, 0.26, -0.74], fog: 0x0b1420,
    planet: { dir: [-0.72, -0.2, 0.62], r: 11500, dist: 46000, c1: [0.1, 0.27, 0.42], c2: [0.75, 0.82, 0.84], bands: 0.35, ring: true, air: 0x6fb6ff } },
  rift: { a: [0.36, 0.09, 0.07], b: [0.08, 0.13, 0.27], density: 0.95, sun: 0xffc79a, sunDir: [-0.5, 0.18, -0.85], fog: 0x180d10,
    planet: { dir: [0.8, 0.12, 0.55], r: 7600, dist: 40000, c1: [0.3, 0.13, 0.09], c2: [0.75, 0.42, 0.24], bands: 0.05, ring: false, air: 0xff8a5a } },
  veil: { a: [0.27, 0.09, 0.44], b: [0.06, 0.3, 0.4], density: 1.5, sun: 0xd9c4ff, sunDir: [0.2, 0.3, 0.93], fog: 0x150c26,
    planet: { dir: [-0.6, 0.24, -0.76], r: 13500, dist: 50000, c1: [0.09, 0.05, 0.16], c2: [0.46, 0.26, 0.66], bands: 0.6, ring: true, air: 0xb07cff } },
};

function radialTexture(stops) {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const x = c.getContext("2d"), g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [o, col] of stops) g.addColorStop(o, col);
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}
export const glowTexture = radialTexture([[0, "rgba(255,255,255,1)"], [0.18, "rgba(255,255,255,0.75)"], [0.45, "rgba(255,255,255,0.16)"], [1, "rgba(255,255,255,0)"]]);

// Superficie del planeta en una textura equirrectangular, calculada una sola vez.
function bakePlanet(renderer, pl) {
  const rt = new THREE.WebGLRenderTarget(2048, 1024, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, type: THREE.HalfFloatType });
  rt.texture.wrapS = THREE.RepeatWrapping; rt.texture.anisotropy = 8;
  const scene = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false, uniforms: { a: { value: new THREE.Vector3(...pl.c1) }, b: { value: new THREE.Vector3(...pl.c2) }, bands: { value: pl.bands } },
    vertexShader: "varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.0,1.0); }",
    fragmentShader: `varying vec2 u; uniform vec3 a,b; uniform float bands; ${NOISE}
      void main(){ float t=(u.y-0.5)*3.14159, p=(u.x-0.5)*6.28318; vec3 o=vec3(cos(t)*cos(p),sin(t),cos(t)*sin(p));
        float q=fbm(o*3.2+fbm(o*5.0)); float s=sin(o.y*22.0+q*6.0)*0.5+0.5;
        float land=mix(smoothstep(0.38,0.66,q),s*0.7+q*0.4,bands); float cl=smoothstep(0.52,0.78,fbm(o*4.6+21.0));
        vec3 c=mix(a,b,land); gl_FragColor=vec4(mix(c,vec3(0.92),cl*0.45*(1.0-bands)),1.0); }`,
  }));
  scene.add(quad);
  renderer.setRenderTarget(rt); renderer.render(scene, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)); renderer.setRenderTarget(null);
  quad.material.dispose();
  return rt;
}

export function buildSky(renderer, zoneId) {
  const cfg = ZONE_SKY[zoneId] ?? ZONE_SKY.haven, group = new THREE.Group();

  // Nebulosa → cubo. Se calcula una sola vez al entrar en la zona
  const bake = new THREE.Scene();
  bake.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { a: { value: new THREE.Vector3(...cfg.a) }, b: { value: new THREE.Vector3(...cfg.b) }, k: { value: cfg.density } },
    vertexShader: "varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
    fragmentShader: `varying vec3 d; uniform vec3 a,b; uniform float k; ${NOISE}
      void main(){ vec3 p = normalize(d)*2.1; float w = fbm(p + fbm(p*1.7)*1.4);
        float cloud = pow(smoothstep(0.38,0.86,w),1.6), dust = smoothstep(0.45,0.75,fbm(p*2.6+3.0));
        vec3 c = mix(a,b,smoothstep(0.35,0.7,fbm(p*0.9+11.0)))*cloud*k*1.25;
        c *= 1.0 - dust*0.72; c += vec3(0.0035,0.005,0.0105);
        c += a*pow(smoothstep(0.62,0.95,w),3.0)*0.9; gl_FragColor = vec4(c,1.0); }`,
  })));
  const cube = new THREE.WebGLCubeRenderTarget(1024, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  new THREE.CubeCamera(0.1, 100, cube).update(renderer, bake);
  const pmrem = new THREE.PMREMGenerator(renderer), environment = pmrem.fromCubemap(cube.texture).texture;

  // Estrellas: pocas brillantes, muchas tenues
  const N = 5200, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), size = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const u = Math.random() * 2 - 1, t = Math.random() * 6.283, s = Math.sqrt(1 - u * u), m = Math.pow(Math.random(), 7);
    pos.set([s * Math.cos(t) * 60000, u * 60000, s * Math.sin(t) * 60000], i * 3);
    const warm = Math.random(), l = 0.3 + m * 1.7;
    col.set([l * (0.8 + warm * 0.25), l * 0.9, l * (1.12 - warm * 0.3)], i * 3); size[i] = 1.1 + m * 2.6;
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute("position", new THREE.BufferAttribute(pos, 3)); sg.setAttribute("color", new THREE.BufferAttribute(col, 3)); sg.setAttribute("size", new THREE.BufferAttribute(size, 1));
  const stars = new THREE.Points(sg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true, uniforms: { px: { value: renderer.getPixelRatio() } },
    vertexShader: "attribute float size; varying vec3 c; uniform float px; void main(){ c=color; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_PointSize=size*px; }",
    fragmentShader: "varying vec3 c; void main(){ float d=length(gl_PointCoord-0.5); gl_FragColor=vec4(c*smoothstep(0.5,0.05,d),1.0); }",
  }));
  stars.frustumCulled = false;
  group.add(stars);

  const sunDir = new THREE.Vector3(...cfg.sunDir).normalize();
  for (const [s, o] of [[5200, 1], [17000, 0.42], [42000, 0.12]]) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: cfg.sun, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    sprite.scale.setScalar(s); sprite.position.copy(sunDir).multiplyScalar(56000); group.add(sprite);
  }

  const pl = cfg.planet, planet = new THREE.Group(), surface = bakePlanet(renderer, pl);
  planet.position.set(...pl.dir).normalize().multiplyScalar(pl.dist);
  planet.add(new THREE.Mesh(new THREE.SphereGeometry(pl.r, 72, 48), new THREE.ShaderMaterial({
    uniforms: { map: { value: surface.texture }, sun: { value: sunDir }, air: { value: new THREE.Color(pl.air) } },
    vertexShader: "varying vec3 o,w,v; varying vec2 u; void main(){ u=uv; o=normalize(position); vec4 m=modelMatrix*vec4(position,1.0); w=normalize(mat3(modelMatrix)*normal); v=normalize(cameraPosition-m.xyz); gl_Position=projectionMatrix*viewMatrix*m; }",
    fragmentShader: `varying vec3 o,w,v; varying vec2 u; uniform vec3 sun,air; uniform sampler2D map;
      void main(){ vec3 c=texture2D(map,u).rgb;
        float l=dot(normalize(w),sun), day=smoothstep(-0.12,0.35,l); float rim=pow(1.0-max(dot(w,v),0.0),3.2);
        gl_FragColor=vec4(c*day*1.05 + air*rim*(day*1.1+0.05),1.0); }`,
  })));
  const halo = new THREE.Mesh(new THREE.SphereGeometry(pl.r * 1.045, 64, 40), new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { sun: { value: sunDir }, air: { value: new THREE.Color(pl.air) } },
    vertexShader: "varying vec3 w,v; void main(){ vec4 m=modelMatrix*vec4(position,1.0); w=normalize(position); v=normalize(cameraPosition-m.xyz); gl_Position=projectionMatrix*viewMatrix*m; }",
    fragmentShader: "varying vec3 w,v; uniform vec3 sun,air; void main(){ float e=pow(clamp(-dot(w,v)*3.2,0.0,1.0),2.0); gl_FragColor=vec4(air*e*smoothstep(-0.25,0.5,dot(w,sun)),e*0.8); }",
  }));
  planet.add(halo);
  if (pl.ring) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(pl.r * 1.35, pl.r * 2.25, 128, 1), new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, depthWrite: false, uniforms: { r: { value: pl.r }, air: { value: new THREE.Color(pl.air) } },
      vertexShader: "varying float d; uniform float r; void main(){ d=length(position.xy)/r; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
      fragmentShader: `varying float d; uniform vec3 air; float h(float x){return fract(sin(x*91.7)*4373.5);}
        void main(){ float x=(d-1.35)/0.9; float b=mix(h(floor(x*46.0)),h(floor(x*46.0)+1.0),fract(x*46.0));
        float e=smoothstep(0.0,0.06,x)*smoothstep(1.0,0.8,x); gl_FragColor=vec4(mix(vec3(0.75),air,0.35)*(0.35+b*0.6),b*e*0.62); }`,
    }));
    ring.rotation.set(1.25, 0.25, 0); planet.add(ring);
  }
  group.add(planet);

  return { group, background: cube.texture, environment, cfg, sunDir, dispose() { cube.dispose(); surface.dispose(); pmrem.dispose(); environment.dispose(); group.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); }); } };
}
