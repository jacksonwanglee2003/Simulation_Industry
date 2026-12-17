// Building blocks for the equipment builders: surface finishes, colour constants, primitive meshes,
// deco() detail meshes (not pickable, not counted in mate indices) and the belt texture.
import * as THREE from 'three';

// Surface finishes. Colours stay user-editable; the finish decides how the surface reacts to light.
const FIN = {
  paint: { roughness: 0.58, metalness: 0.08 },
  alu: { roughness: 0.42, metalness: 0.4 },
  steel: { roughness: 0.32, metalness: 0.55 },
  black: { roughness: 0.55, metalness: 0.15 },
  rubber: { roughness: 0.92, metalness: 0 },
  card: { roughness: 0.86, metalness: 0 },
};
const matCache = new Map();
export function M(color, o = {}) {
  const f = typeof o === 'string' ? FIN[o] : { ...FIN.paint, ...o };
  const key = color + JSON.stringify(f);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, ...f }));
  return matCache.get(key);
}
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
function cylX(g, r, h, cx, cy, cz, mat, seg = 32) {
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
  black: '#1f2225', dark: '#2c3035', steel: '#b7bdc3', zinc: '#9ea5ab', motor: '#5b646d', gear: '#454c54',
  housing: '#4b5259', yellow: '#d4a21b', label: '#c7ccd1', body: '#aab1b8', slot: '#26292d',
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

// Conveyor belt: dark rubber with a fine weave and a lighter chevron every 100 mm so travel is visible.
export function beltTexture() {
  const N = 64, d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const weave = (((x >> 1) + (y >> 1)) & 1) ? 3 : 0;
    const noise = (x * 7 + y * 13 + ((x * y) % 7)) % 4;
    const cx = 22 + Math.abs(y - 31.5) * 0.55, ch = Math.abs(x - cx) < 3 ? 14 : 0;
    const v = 30 + weave + noise + ch, i = (y * N + x) * 4;
    d[i] = v; d[i + 1] = v + 2; d[i + 2] = v + 4; d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
