// Studio look: environment lighting, shadows, the concrete floor (Layout only) and the graphics-area background.
// Light rig and sky colours after Open Industry Project (MIT): a cool sky hemisphere over a warm ground, a high warm
// key light with soft shadows and a cool fill, over a blue-gray sky.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

// Seeded value noise in [0,1], tileable over n.
function noise2(n, seed) {
  let s = seed >>> 0; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const g = new Float32Array(n * n); for (let i = 0; i < g.length; i++) g[i] = rnd();
  return (x, y) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const at = (a, b) => g[((b % n + n) % n) * n + ((a % n + n) % n)];
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx, b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
    return a + (b - a) * sy;
  };
}

// Polished concrete: soft mottling, fine grain and a few saw cuts. Returns RGBA bytes, size x size.
function concrete(size) {
  const n1 = noise2(8, 7), n2 = noise2(32, 11), n3 = noise2(128, 23);
  const d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    let t = 0.55 * n1(u * 8, v * 8) + 0.3 * n2(u * 32, v * 32) + 0.15 * n3(u * 128, v * 128);
    t = 0.86 + (t - 0.5) * 0.22;
    if (x < 2 || y < 2) t *= 0.9; // saw cut along the tile edge
    const i = (y * size + x) * 4, c = Math.max(0, Math.min(255, t * 255));
    d[i] = c; d[i + 1] = c; d[i + 2] = c * 1.01; d[i + 3] = 255;
  }
  return d;
}

export function makeLook(renderer, scene) {
  if (renderer.isWebGLRenderer) {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    try {
      const pm = new THREE.PMREMGenerator(renderer);
      scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
      pm.dispose();
    } catch (_) { /* no float textures: plain lighting still works */ }
  }
  scene.environmentIntensity = 0.45;

  const hemi = new THREE.HemisphereLight(0xc4cfdc, 0x9a948a, 1.15); hemi.position.set(0, 0, 1); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff3e0, 2.1);
  sun.position.set(1500, -1300, 5500); sun.castShadow = true; // about 70° above the floor
  sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 3; // 1024 keeps the GPU light sun.shadow.bias = -0.0003; sun.shadow.normalBias = 1.2; 
  Object.assign(sun.shadow.camera, { left: -3500, right: 3500, top: 3500, bottom: -3500, near: 10, far: 15000 });
  scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight(0xdde6f2, 1.0); fill.position.set(-3000, 2500, 1800); scene.add(fill);

  // Shop floor: 1 m concrete slabs that fade out at the edge of a 40 m hall.
  const S = 256, tex = new THREE.DataTexture(concrete(S), S, S, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(40, 40);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 2; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;
  const A = 128, ad = new Uint8Array(A * A * 4);
  for (let y = 0; y < A; y++) for (let x = 0; x < A; x++) {
    const r = Math.hypot(x / (A - 1) - 0.5, y / (A - 1) - 0.5) * 2, a = Math.max(0, Math.min(1, (1 - r) / 0.45));
    const i = (y * A + x) * 4, v = Math.round(255 * a * a * (3 - 2 * a)); ad[i] = ad[i + 1] = ad[i + 2] = v; ad[i + 3] = 255;
  }
  const alpha = new THREE.DataTexture(ad, A, A, THREE.RGBAFormat); alpha.magFilter = THREE.LinearFilter; alpha.needsUpdate = true;
  const floorMat = new THREE.MeshStandardMaterial({ color: 0xb4b1ac, map: tex, alphaMap: alpha, transparent: true, roughness: 0.82, metalness: 0, depthWrite: true });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000), floorMat);
  floor.receiveShadow = true; floor.renderOrder = -1; floor.userData.nopick = 1;
  scene.add(floor);

  // Graphics-area background: a soft blue-gray sky, darker above and hazy toward the horizon.
  function gradient(top, bot) {
    const a = new THREE.Color(top), b = new THREE.Color(bot), H = 256, d = new Uint8Array(2 * H * 4);
    for (let y = 0; y < H; y++) {
      const c = {}; b.clone().lerp(a, y / (H - 1)).getRGB(c, THREE.SRGBColorSpace); // row 0 is the bottom of the texture
      for (let x = 0; x < 2; x++) { const i = (y * 2 + x) * 4; d[i] = Math.round(c.r * 255); d[i + 1] = Math.round(c.g * 255); d[i + 2] = Math.round(c.b * 255); d[i + 3] = 255; }
    }
    const t = new THREE.DataTexture(d, 2, H, THREE.RGBAFormat);
    t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    return t;
  }
  let bgTex = null;
  // plain: Part, Assembly and Library, which show a flat background with no floor, as SolidWorks does.
  function setTheme(dark, plain) {
    const top = dark ? '#5f6f80' : '#9fb1c4', bot = dark ? '#98a8b8' : '#dbe2e9';
    if (bgTex) bgTex.dispose();
    floor.visible = !plain;
    if (plain) { bgTex = null; const c = dark ? '#33373d' : '#ffffff'; scene.background = new THREE.Color(c); hemi.intensity = dark ? 1.0 : 1.15; return c; }
    const bg = `linear-gradient(${top},${bot})`;
    scene.background = bgTex = gradient(top, bot);
    floorMat.color.set(dark ? 0x9a9792 : 0xb4b1ac);
    hemi.intensity = dark ? 1.0 : 1.15;
    return bg;
  }
  // fade = true: the floor fades out towards its edge (open studio). false: solid floor (inside the hall).
  function setFloorEdge(fade) {
    floorMat.alphaMap = fade ? alpha : null; floorMat.transparent = fade; floorMat.needsUpdate = true;
  }
  return { hemi, sun, fill, floor, setTheme, setFloorEdge };
}
