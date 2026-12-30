// Building blocks for the equipment builders: surface finishes, colour constants, primitive meshes,
// deco() detail meshes (not pickable, not counted in mate indices) and the belt texture.
import * as THREE from 'three';

// Surface finishes. Colours stay user-editable; the finish decides how the surface reacts to light. The metal ones
// carry a faint brushed grain. Values after the materials of Open Industry Project (MIT): powder-coated frames,
// galvanised legs, sheet-steel guards, bright bolts and polished rollers.
const FIN = {
  paint: { roughness: 0.58, metalness: 0.08 },
  powder: { roughness: 0.45, metalness: 0.35, brushed: 1 },
  alu: { roughness: 0.42, metalness: 0.4, brushed: 1 },
  galv: { roughness: 0.62, metalness: 0.4, brushed: 1 },
  sheet: { roughness: 0.4, metalness: 0.5, brushed: 1 },
  steel: { roughness: 0.32, metalness: 0.55, brushed: 1 },
  roller: { roughness: 0.34, metalness: 0.8, brushed: 1 },
  bolt: { roughness: 0.28, metalness: 0.85 },
  black: { roughness: 0.55, metalness: 0.15 },
  rubber: { roughness: 0.92, metalness: 0 },
  fabric: { roughness: 0.88, metalness: 0 },
  card: { roughness: 0.86, metalness: 0 },
  wood: { roughness: 0.8, metalness: 0 },
};
// Brushed metal: fine streaks along U, near white so the colour shows through. Made once, shared by every metal.
let brushTex = null;
export function brushed() {
  if (brushTex) return brushTex;
  const N = 256, d = new Uint8Array(N * N * 4);
  let s = 12345; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const row = new Float32Array(N); for (let y = 0; y < N; y++) row[y] = rnd();
  for (let y = 0; y < N; y++) {
    const r = 0.6 * row[y] + 0.25 * row[(y + 1) % N] + 0.15 * row[(y + N - 1) % N];
    for (let x = 0; x < N; x++) {
      const v = 232 + r * 18 + rnd() * 5, i = (y * N + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = Math.min(255, v); d[i + 3] = 255;
    }
  }
  brushTex = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  brushTex.wrapS = brushTex.wrapT = THREE.RepeatWrapping; brushTex.colorSpace = THREE.SRGBColorSpace;
  brushTex.magFilter = THREE.LinearFilter; brushTex.minFilter = THREE.LinearMipmapLinearFilter; brushTex.generateMipmaps = true; brushTex.needsUpdate = true;
  return brushTex;
}
const matCache = new Map();
export function M(color, o = {}) {
  const f = typeof o === 'string' ? FIN[o] : { ...FIN.paint, ...o };
  const key = color + JSON.stringify(f);
  if (!matCache.has(key)) {
    const { brushed: b, ...p } = f;
    matCache.set(key, new THREE.MeshStandardMaterial({ color, ...p, ...(b ? { map: brushed() } : {}) }));
  }
  return matCache.get(key);
}
// how many shared materials M() has made (a test checks that building or running makes no new one)
export const matCount = () => matCache.size;
export function box(g, x, y, z, cx, cy, cz, mat) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(Math.max(x, 0.1), Math.max(y, 0.1), Math.max(z, 0.1)), mat);
  m.position.set(cx, cy, cz); m.castShadow = m.receiveShadow = true; g.add(m); return m;
}
// cylinder along Z
export function cylZ(g, r, h, cx, cy, cz, mat, seg = 40) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, Math.max(h, 0.1), seg), mat);
  m.rotation.x = Math.PI / 2; m.position.set(cx, cy, cz); m.castShadow = m.receiveShadow = true; g.add(m); return m;
}
export function cylY(g, r, h, cx, cy, cz, mat, seg = 32) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, Math.max(h, 0.1), seg), mat);
  m.position.set(cx, cy, cz); m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
}
export function cylX(g, r, h, cx, cy, cz, mat, seg = 32) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, Math.max(h, 0.1), seg), mat);
  m.rotation.z = Math.PI / 2; m.position.set(cx, cy, cz); m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
}
// Detail meshes: visual only. They are never part of a component's pickable faces, so mates keep their indices.
export const deco = (m, shadow = false) => { m.userData.deco = 1; m.castShadow = shadow; return m; };
export const dbox = (g, ...a) => deco(box(g, ...a));
export const dcylZ = (g, ...a) => deco(cylZ(g, ...a));
export const dcylY = (g, ...a) => deco(cylY(g, ...a));
export const dcylX = (g, ...a) => deco(cylX(g, ...a));

// Colours of the parts that are not user-coloured
export const C = {
  black: '#1f2225', dark: '#2c3035', steel: '#bcc1c7', zinc: '#a9afb6', motor: '#3d4652', gear: '#2f353d',
  housing: '#4b5259', yellow: '#e0b020', label: '#c7ccd1', body: '#aab1b8', slot: '#26292d',
  frame: '#56a7c8', guard: '#eef1f5', bolt: '#eceef2', roller: '#e9ecef', deck: '#9a9ea3', belt: '#3b3f44',
  card: '#b98b5e', tape: '#c8b48a', wood: '#b08a5a',
};

// T-slot grooves on the faces of a square extrusion. axis: the long direction ('x', 'y' or 'z').
// faces: which faces get a groove, as a list of [axis, sign].
export function slots(g, sx, sy, sz, cx, cy, cz, axis, faces, w) {
  const mat = M(C.slot, 'black'), d = 1.2;
  const len = { x: sx, y: sy, z: sz }[axis] - 6;
  for (const [fa, s] of faces) {
    const size = { x: 0, y: 0, z: 0 }, pos = { x: cx, y: cy, z: cz };
    size[axis] = len; size[fa] = d;
    const other = ['x', 'y', 'z'].find(k => k !== axis && k !== fa);
    size[other] = w;
    pos[fa] += s * ({ x: sx, y: sy, z: sz }[fa] / 2 + d / 2 - 0.4);
    dbox(g, size.x, size.y, size.z, pos.x, pos.y, pos.z, mat);
  }
}
export const ALL4 = axis => ['x', 'y', 'z'].filter(k => k !== axis).flatMap(k => [[k, -1], [k, 1]]);

// Small cap screw head (hex socket look) standing on a face that points up
export function screw(g, r, x, y, z) {
  dcylZ(g, r, r * 0.9, x, y, z + r * 0.45, M(C.dark, 'black'), 14);
  dcylZ(g, r * 0.45, 0.6, x, y, z + r * 0.9 + 0.3, M('#0f1113', 'black'), 6);
}

// Conveyor belt: gray fabric with a fine weave and a lighter chevron every 100 mm so travel is visible.
export function beltTexture() {
  const N = 64, d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const weave = (((x >> 1) + (y >> 1)) & 1) ? 3 : 0;
    const noise = (x * 7 + y * 13 + ((x * y) % 7)) % 4;
    const cx = 22 + Math.abs(y - 31.5) * 0.55, ch = Math.abs(x - cx) < 3 ? 14 : 0;
    const v = 64 + weave * 2 + noise + ch, i = (y * N + x) * 4; // gray fabric belt
    d[i] = v; d[i + 1] = v + 2; d[i + 2] = v + 4; d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

// Geometry made once and shared by every component that needs the same shape (profile sections, fence mesh, bands):
// make() runs only the first time a key is asked for. World.disposeAll disposes geometries, which is harmless for a
// shared one: three.js uploads it again the next time it draws. At most GEO_MAX shapes are kept; the oldest goes
// first (meshes that use it keep it).
const geoCache = new Map(), GEO_MAX = 300;
export function geo(key, make) {
  let g = geoCache.get(key);
  if (!g) { g = make(); geoCache.set(key, g); if (geoCache.size > GEO_MAX) geoCache.delete(geoCache.keys().next().value); }
  return g;
}
// A flat shape (in its X/Y plane) pushed len along +Z, without bevels.
export function extrudeZ(shape, len, curveSegments = 4) {
  return new THREE.ExtrudeGeometry(shape, { depth: Math.max(len, 0.1), bevelEnabled: false, curveSegments });
}
// A mesh of a ready geometry at (x, y, z), casting and receiving shadows.
export function mesh(g, geometry, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); return m;
}
