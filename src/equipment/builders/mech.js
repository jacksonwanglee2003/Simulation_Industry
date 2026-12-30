// 3D models of the Mechanical library: aluminium profiles, corner brackets, levelling feet, casters, fence panels,
// linear guides, ball screws, servo motors (with a planetary gearbox), couplings, pillow block bearings, timing belt
// drives, air cylinders, parallel grippers and vacuum cups. Static parametric models: to move one, mount it on a Linear
// Axis, a Pneumatic Cylinder or a Rotary Table; the air cylinder's rod and the gripper's jaws move when a program
// switches their valve (round 10, simulation/actuators.js).
//
// Origin on the bottom face (they stand on the floor or on a mount, z = 0), except the gripper and the vacuum cup,
// which hang from their top mounting face with the body along −Z (hangLen() says how far down they reach).
// Low poly: shared M() materials, 6–24 segments, one ExtrudeGeometry for a profile, details as deco().
// The pickable meshes come first and keep their order whatever the parameters (mates store mesh indices); a mesh
// whose count depends on a parameter (a second guide block) comes last.
import * as THREE from 'three';
import { C, M, box, cylX, cylY, cylZ, dbox, dcylX, dcylY, dcylZ, deco, extrudeZ, geo, mesh } from '../parts.js';
import { BORES, cylIso, nearBore } from '../kinds.js';

const K = {
  gold: '#c9a34a', orange: '#e8742a', rubber: '#25282c', amber: '#e8b000', mesh: '#2a2e33', chrome: '#e3e7eb',
  cast: '#7d858d', red: '#b8322a', blue: '#2f6fd1',
};
const num = (v, d) => Number.isFinite(+v) ? +v : d;
// index of v in list (the nearest when it is not one of them), so a hand-edited size still draws
const near = (list, v) => { v = num(v, list[0]); let b = 0; for (let i = 1; i < list.length; i++) if (Math.abs(list[i] - v) < Math.abs(list[b] - v)) b = i; return b; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const top = (g, x = 0, y = 0, z = 0) => { const t = new THREE.Group(); t.position.set(x, y, z); g.add(t); return t; };
const own = m => { m.userData.own = 1; return m; };
// small round marks (bolt holes, counterbores) as one instanced disc facing +Z: one draw call for any number of them
function holes(g, pts, r, mat, seg = 10) {
  if (!pts.length) return null;
  const im = new THREE.InstancedMesh(geo('disc' + seg, () => new THREE.CircleGeometry(1, seg)), mat, pts.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(r, r, 1), p = new THREE.Vector3();
  pts.forEach((a, i) => { p.set(a[0], a[1], a[2]); im.setMatrixAt(i, m4.compose(p, q, s)); });
  im.instanceMatrix.needsUpdate = true; deco(im); g.add(im); return im;
}
// several boxes of one material as one instanced mesh (deco): each [sx, sy, sz, x, y, z]
function boxes(g, list, mat) {
  if (!list.length) return null;
  const im = new THREE.InstancedMesh(geo('box1', () => new THREE.BoxGeometry(1, 1, 1)), mat, list.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  list.forEach((b, i) => { s.set(Math.max(b[0], 0.1), Math.max(b[1], 0.1), Math.max(b[2], 0.1)); p.set(b[3], b[4], b[5]); im.setMatrixAt(i, m4.compose(p, q, s)); });
  im.instanceMatrix.needsUpdate = true; deco(im); g.add(im); return im;
}

// ---------------------------------------------------------------- Frame and Profiles
// Aluminium profile series: section a × b (a along the section's X), slot opening w, wall t over the slot, slot
// undercut width wi and depth dd, centre bore r (8-series on 40, 10-series on 45, as Bosch Rexroth / Misumi).
export const PROFILES = {
  2020: { a: 20, b: 20, w: 6, t: 1.8, wi: 11, dd: 6, r: 2.1 },
  3030: { a: 30, b: 30, w: 8, t: 2.2, wi: 16, dd: 9, r: 3.4 },
  4040: { a: 40, b: 40, w: 8, t: 4.3, wi: 20, dd: 12, r: 3.4 },
  4545: { a: 45, b: 45, w: 10, t: 4.5, wi: 22, dd: 13, r: 4.1 },
  4080: { a: 80, b: 40, w: 8, t: 4.3, wi: 20, dd: 12, r: 3.4 },
};
// The section: a square (or 40 × 80) with a T-slot in the middle of every 40 (20, 30, 45) of each side and a bore
// per module. Corner points go round counterclockwise; each slot adds 8 points.
function profileShape(s) {
  const { a, b, w, t, wi, dd } = s, mod = Math.min(a, b), pts = [];
  // one side from P to Q (unit direction u, inward normal n), with slots at the module centres
  const side = (px, py, ux, uy, len) => {
    const nx = -uy, ny = ux, n = Math.round(len / mod);
    pts.push([px, py]);
    for (let k = 0; k < n; k++) {
      const c = (k + 0.5) * len / n, P = (s0, d) => [px + ux * s0 + nx * d, py + uy * s0 + ny * d];
      pts.push(P(c - w / 2, 0), P(c - w / 2, t), P(c - wi / 2, t + 0.3 * (wi - w) / 2), P(c - wi / 2 * 0.55, dd), P(c + wi / 2 * 0.55, dd), P(c + wi / 2, t + 0.3 * (wi - w) / 2), P(c + w / 2, t), P(c + w / 2, 0));
    }
  };
  side(-a / 2, -b / 2, 1, 0, a); side(a / 2, -b / 2, 0, 1, b); side(a / 2, b / 2, -1, 0, a); side(-a / 2, b / 2, 0, -1, b);
  const sh = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
  for (let k = 0; k < Math.round(a / mod); k++) {
    const h = new THREE.Path(), cx = -a / 2 + (k + 0.5) * a / Math.round(a / mod);
    h.absarc(cx, 0, s.r, 0, Math.PI * 2, true); sh.holes.push(h);
  }
  return sh;
}
// One mesh: the section extruded L, standing (orient 'z'), or lying along X / Y with the section's long side up.
export function buildProfile(it) {
  const p = it.p, g = new THREE.Group(), ser = PROFILES[p.ser] ? String(p.ser) : '4040', s = PROFILES[ser];
  const L = Math.max(1, num(p.L, 1000)), o = ['x', 'y'].includes(p.orient) ? p.orient : 'z';
  const gm = geo(`prof:${ser}:${L}:${o}`, () => {
    const e = extrudeZ(profileShape(s), L, 2);
    if (o === 'z') return e;
    e.rotateY(Math.PI / 2); e.translate(-L / 2, 0, s.a / 2);
    if (o === 'y') e.rotateZ(Math.PI / 2);
    return e;
  });
  own(mesh(g, gm, M(it.color, 'alu')));
  return { g, mounts: { top: top(g, 0, 0, o === 'z' ? L : s.a) }, mov: {} };
}

// Die-cast corner bracket for an S profile: two S × S legs S wide, side walls (gussets), a slotted hole in each leg.
export function buildAngle(it) {
  const g = new THREE.Group(), S = [20, 30, 40, 45][near([20, 30, 40, 45], it.p.S)], t = 0.1 * S + 1, mat = M(it.color, 'alu');
  const L = geo('angL' + S, () => {
    const e = extrudeZ(new THREE.Shape([[0, 0], [S, 0], [S, t], [t, t], [t, S], [0, S]].map(q => new THREE.Vector2(...q))), S);
    e.rotateX(Math.PI / 2); e.translate(-S / 2, S / 2, 0); return e;
  });
  const W = geo('angW' + S, () => {
    const e = extrudeZ(new THREE.Shape([[t, t], [S - 0.5, t], [t, S - 0.5]].map(q => new THREE.Vector2(...q))), t);
    e.rotateX(Math.PI / 2); e.translate(-S / 2, t / 2, 0); return e;
  });
  own(mesh(g, L, mat));
  for (const sy of [-1, 1]) mesh(g, W, mat, 0, sy * (S / 2 - t / 2), 0);
  const dark = M(C.slot, 'black'), hl = 0.42 * S, hw = 0.2 * S + 1.5;
  dbox(g, hw, hl, 0.6, -S / 2 + t + (S - t) / 2 + 0.05 * S, 0, t + 0.3, dark);
  dbox(g, 0.6, hl, hw, -S / 2 + t + 0.3, 0, t + (S - t) / 2 + 0.05 * S, dark);
  return { g, mounts: {}, mov: {} };
}

// Levelling foot: rubber pad, steel base disc with a ball joint, threaded stud with a hex nut (M12 / M16 / M20).
export const FOOT = { 12: { D: 50, Ls: 60 }, 16: { D: 80, Ls: 80 }, 20: { D: 100, Ls: 100 } };
export function buildFoot(it) {
  const g = new THREE.Group(), m = [12, 16, 20][near([12, 16, 20], it.p.M)], { D, Ls } = FOOT[m];
  const steel = M(C.zinc, 'steel'), hb = Math.round(0.14 * D), z0 = 4 + hb;
  cylZ(g, D / 2, 4, 0, 0, 2, M(K.rubber, 'rubber'), 20);
  own(cylZ(g, D / 2 - 2, hb, 0, 0, 4 + hb / 2, M(it.color, { roughness: 0.4, metalness: 0.5 }), 20));
  const ball = new THREE.Mesh(geo('footBall', () => new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2)), steel);
  ball.rotation.x = Math.PI / 2; ball.scale.set(m * 0.9, m * 0.9, m * 0.9); ball.position.z = z0; deco(ball, true); g.add(ball);
  cylZ(g, m / 2, Ls, 0, 0, z0 + Ls / 2, steel, 12);
  cylZ(g, m * 0.92, m * 0.8, 0, 0, z0 + m * 0.8 / 2 + m * 0.6, M(C.bolt, 'bolt'), 6);
  dcylZ(g, m * 0.92, m * 0.8, 0, 0, z0 + Ls * 0.55, M(C.bolt, 'bolt'), 6);
  return { g, mounts: { top: top(g, 0, 0, z0 + Ls) }, mov: {} };
}

// Swivel caster: rubber wheel in a steel fork under a top plate (Ø75 / 100 / 125).
export const CASTER = { 75: { H: 100, pl: [72, 62] }, 100: { H: 128, pl: [100, 85] }, 125: { H: 155, pl: [100, 85] } };
export function buildCaster(it) {
  const g = new THREE.Group(), D = [75, 100, 125][near([75, 100, 125], it.p.D)], { H, pl } = CASTER[D];
  const steel = M(C.zinc, 'steel'), wb = Math.round(0.3 * D), off = 0.25 * D;
  own(box(g, pl[0], pl[1], 4, 0, 0, H - 2, steel));
  cylZ(g, pl[1] * 0.36, 8, 0, 0, H - 8, steel, 16);
  // fork: two side plates from the swivel down to the axle, behind the swivel by off, and the bridge under the bearing
  box(g, D * 0.5, wb + 8, 5, -off / 2, 0, H - 14.5, steel);
  const fz0 = D / 2, fz1 = H - 17, fl = Math.hypot(off / 2, fz1 - fz0);
  for (const sy of [-1, 1]) box(g, D * 0.42, 3, fl + 6, -off * 0.75, sy * (wb / 2 + 3), (fz0 + fz1) / 2, steel).rotation.y = Math.atan2(off / 2, fz1 - fz0);
  cylY(g, D / 2, wb, -off, 0, D / 2, M(it.color, 'rubber'), 20);
  dcylY(g, D * 0.3, wb + 1, -off, 0, D / 2, M('#d9dde1', 'paint'), 16);
  dcylY(g, 5, wb + 14, -off, 0, D / 2, M(C.bolt, 'bolt'), 6);
  holes(g, [[pl[0] / 2 - 8, pl[1] / 2 - 8], [-pl[0] / 2 + 8, pl[1] / 2 - 8], [pl[0] / 2 - 8, -pl[1] / 2 + 8], [-pl[0] / 2 + 8, -pl[1] / 2 + 8]].map(q => [q[0], q[1], H + 0.1]), 4, M(C.slot, 'black'), 8);
  return { g, mounts: { top: top(g, 0, 0, H) }, mov: {} };
}

// Safety fence panel: two 60 × 40 posts with foot plates and a welded mesh (20 × 100 wire look) in a frame, the
// mesh from clear above the floor to the top. The mesh is one plane with a shared alpha texture.
let meshTex = null;
function fenceTex() {
  if (meshTex) return meshTex;
  const N = 64, d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const v = (x % 16 < 3 || y < 3) ? 255 : 0, i = (y * N + x) * 4;
    d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
  }
  meshTex = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  meshTex.wrapS = meshTex.wrapT = THREE.RepeatWrapping; meshTex.magFilter = THREE.LinearFilter;
  meshTex.minFilter = THREE.LinearMipmapLinearFilter; meshTex.generateMipmaps = true; meshTex.needsUpdate = true;
  return meshTex;
}
let meshMat = null;
const fenceMat = () => meshMat || (meshMat = new THREE.MeshStandardMaterial({ color: K.mesh, roughness: 0.5, metalness: 0.4, alphaMap: fenceTex(), transparent: true, side: THREE.DoubleSide, depthWrite: false }));
export function buildFence(it) {
  const p = it.p, g = new THREE.Group(), W = Math.max(100, num(p.W, 1000)), H = Math.max(100, num(p.H, 2000)), cl = clamp(num(p.clear, 100), 0, H - 50);
  const post = M(it.color, 'powder'), frame = M(K.mesh, 'powder'), px = W / 2 - 20;
  for (const sx of [-1, 1]) own(box(g, 40, 60, H, sx * px, 0, H / 2, post));
  for (const sx of [-1, 1]) { dbox(g, 120, 120, 6, sx * px, 0, 3, post).castShadow = true; dcylZ(g, 9, 12, sx * px, 0, H + 6, M(C.black, 'black'), 10); }
  const iw = Math.max(10, W - 80), z0 = cl + 10, z1 = H - 30, ih = Math.max(10, z1 - z0);
  // frame: top and bottom tubes 20 × 20, side tubes along the posts
  box(g, iw, 20, 20, 0, 0, z1 + 10, frame); box(g, iw, 20, 20, 0, 0, z0 - 10, frame);
  for (const sx of [-1, 1]) dbox(g, 20, 20, ih, sx * (iw / 2 - 10), 0, z0 + ih / 2, frame);
  const pg = new THREE.PlaneGeometry(iw - 40, ih), uv = pg.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (iw - 40) / 100, uv.getY(i) * ih / 100);
  const pane = new THREE.Mesh(pg, fenceMat());
  pane.rotation.x = Math.PI / 2; pane.position.set(0, 0, z0 + ih / 2); pane.userData.nopick = 1; deco(pane); pane.renderOrder = 1; g.add(pane);
  return { g, mounts: {}, mov: {} };
}

// ---------------------------------------------------------------- Linear Motion
// Profile rail guide (HGR / HGH-CA style): rail W × H, block W × L × total height (rail bottom to block top).
export const GUIDE = { 15: { rw: 15, rh: 15, bw: 34, bl: 61.4, bh: 28 }, 20: { rw: 20, rh: 17.5, bw: 44, bl: 77.5, bh: 30 }, 25: { rw: 23, rh: 22, bw: 48, bl: 84, bh: 40 }, 30: { rw: 28, rh: 26, bw: 60, bl: 97.4, bh: 45 } };
// where the blocks are: the centre x (clamped so they stay on the rail) and each block's centre
export function guideBlocks(p) {
  const s = GUIDE[[15, 20, 25, 30][near([15, 20, 25, 30], p.size)]], L = Math.max(10, num(p.L, 600)), n = +p.blocks === 2 ? 2 : 1;
  const span = n * s.bl + (n - 1) * 20, lim = Math.max(0, (L - span) / 2), x = clamp(num(p.x, 0), -lim, lim);
  return { s, L, x, xs: n === 1 ? [x] : [x - (s.bl + 20) / 2, x + (s.bl + 20) / 2] };
}
export function buildGuide(it) {
  const g = new THREE.Group(), { s, L, x, xs } = guideBlocks(it.p), steel = M(C.steel, 'steel'), dark = M(C.slot, 'black');
  own(box(g, L, s.rw, s.rh, 0, 0, s.rh / 2, steel));
  // the ball grooves along both sides of the rail
  for (const sy of [-1, 1]) dbox(g, L - 0.5, 1, s.rh * 0.22, 0, sy * (s.rw / 2 + 0.2), s.rh * 0.62, dark);
  // counterbored mounting holes every 60 mm
  const n = Math.min(100, Math.max(1, Math.floor((L - 20) / 60) + 1)), x0 = -((n - 1) * 60) / 2;
  holes(g, Array.from({ length: n }, (_, i) => [x0 + i * 60, 0, s.rh + 0.1]), s.rw * 0.24, dark);
  const blk = M(it.color, 'steel'), cap = M('#3a3f45', 'black'), seal = M(C.black, 'rubber'), lb = s.bl * 0.72, lc = (s.bl - lb) / 2, z0 = s.bh * 0.15;
  // each block: steel body, plastic end caps and black end seals (one instanced mesh each), grease nipple, 4 screws
  const bodies = [], screws = [], caps = [], seals = [], nip = [];
  for (const bx of xs) {
    bodies.push(box(g, lb, s.bw, s.bh - z0, bx, 0, z0 + (s.bh - z0) / 2, blk));
    for (const sx of [-1, 1]) {
      caps.push([lc * 0.75, s.bw * 0.94, (s.bh - z0) * 0.88, bx + sx * (lb / 2 + lc * 0.375), 0, z0 + (s.bh - z0) * 0.46]);
      seals.push([lc * 0.25, s.bw * 0.9, (s.bh - z0) * 0.8, bx + sx * (lb / 2 + lc * 0.875), 0, z0 + (s.bh - z0) * 0.42]);
      for (const sy of [-1, 1]) screws.push([bx + sx * lb * 0.3, sy * s.bw * 0.36, s.bh + 0.1]);
    }
    nip.push([lc * 1.6, 3.6, 3.6, bx - s.bl / 2 - lc * 0.3, 0, s.bh * 0.55]);
  }
  boxes(g, caps, cap); boxes(g, seals, seal); boxes(g, nip, M(C.bolt, 'bolt'));
  holes(g, screws, s.bw * 0.07 + 1, dark, 8);
  own(bodies[0]);
  return { g, mounts: { top: top(g, x, 0, s.bh) }, mov: {} };
}

// Ball screw (SFU style): shaft d × L, flanged nut, fixed (BK) and supported (BF) end blocks; axis at 1.5·d + 12.
export const SCREW = { 12: { dn: 22, df: 42, ln: 35 }, 16: { dn: 28, df: 48, ln: 42 }, 20: { dn: 36, df: 58, ln: 44 }, 25: { dn: 40, df: 62, ln: 45 } };
export function screwLayout(p) {
  const d = [12, 16, 20, 25][near([12, 16, 20, 25], p.d)], s = SCREW[d], L = Math.max(20, num(p.L, 500)), za = 1.5 * d + 12;
  const tb = 1.4 * d + 6, xb = L / 2 - tb / 2 - 4, lim = Math.max(0, xb - tb / 2 - s.ln / 2 - 2), x = clamp(num(p.x, 0), -lim, lim);
  return { d, s, L, za, tb, xb, x };
}
export function buildScrew(it) {
  const g = new THREE.Group(), { d, s, L, za, tb, xb, x } = screwLayout(it.p);
  const shaft = M(K.chrome, 'roller'), blk = M(it.color, { roughness: 0.5, metalness: 0.3 }), steel = M(C.zinc, 'steel'), dark = M(C.slot, 'black');
  own(cylX(g, d / 2, L, 0, 0, za, shaft, 12));
  own(cylX(g, s.dn / 2, s.ln - 10, x + 5, 0, za, steel, 16));
  // the flange, with two flats (top and bottom) as an SFU nut has
  const fl = mesh(g, geo('sfuFl' + d, () => { const c = new THREE.CylinderGeometry(s.df / 2, s.df / 2, 10, 16); const b = c.attributes.position; for (let i = 0; i < b.count; i++) b.setZ(i, clamp(b.getZ(i), -s.df * 0.4, s.df * 0.4)); c.computeVertexNormals(); return c; }), steel, x - s.ln / 2 + 5, 0, za);
  fl.rotation.z = Math.PI / 2;
  const bw = 3.6 * d + 2, bh = za + 0.75 * d;
  for (const sx of [-1, 1]) {
    own(box(g, tb, bw, bh, sx * xb, 0, bh / 2, blk));
    dcylX(g, d * 0.95, 1, sx * (xb + tb / 2 + 0.5), 0, za, dark, 16);
  }
  dcylX(g, d * 0.72, 8, -xb - tb / 2 - 4, 0, za, M(C.black, 'black'), 6);
  // thread look: dark rings every lead along the shaft (one instanced ring)
  // (at most 40 rings: one per lead, or further apart on a long screw)
  const lead = +it.p.lead === 10 ? 10 : 5, pitch = Math.max(lead, (2 * xb - tb) / 40), n = Math.max(0, Math.floor((2 * xb - tb) / pitch) - 1);
  if (n > 0) {
    const im = new THREE.InstancedMesh(geo('thr' + d, () => { const c = new THREE.CylinderGeometry(d * 0.53, d * 0.53, 0.9, 8, 1, true); c.rotateZ(Math.PI / 2); return c; }), dark, n);
    const m4 = new THREE.Matrix4(); for (let i = 0; i < n; i++) im.setMatrixAt(i, m4.makeTranslation(-xb + tb / 2 + (i + 1) * pitch, 0, za));
    im.instanceMatrix.needsUpdate = true; deco(im); g.add(im);
  }
  return { g, mounts: { top: top(g, x, 0, za + s.df / 2) }, mov: {} };
}

// ---------------------------------------------------------------- Drives and Transmission
// AC servo motor by flange size: rated power, body length (flange face to the back), shaft diameter.
export const SERVO = { 40: { w: 100, L: 78, d: 8 }, 60: { w: 400, L: 105, d: 14 }, 80: { w: 750, L: 138, d: 19 }, 130: { w: 1500, L: 165, d: 22 } };
// gearbox length (0 without one): ×1.4 for a 2-stage ratio (20, 50)
const FRAMES = [40, 60, 80, 130];
export const gearLen = p => p.gb === 'pl' ? Math.round(1.25 * FRAMES[near(FRAMES, p.F)] * ([20, 50].includes(+p.ratio) ? 1.4 : 1)) : 0;
export function buildServo(it) {
  const p = it.p, g = new THREE.Group(), F = FRAMES[near(FRAMES, p.F)], s = SERVO[F], za = F / 2;
  const body = M(it.color, { roughness: 0.5, metalness: 0.3 }), steel = M(C.zinc, 'steel'), alu = M('#b8bec5', 'alu'), dark = M(C.black, 'black'), tf = Math.round(0.12 * F);
  // flange (front, x −tf…0), body, encoder cap at the back
  own(box(g, tf, F, F, -tf / 2, 0, za, alu));
  own(box(g, s.L * 0.78 - tf, F * 0.92, F * 0.92, -tf - (s.L * 0.78 - tf) / 2, 0, za, body));
  box(g, s.L * 0.22, F * 0.84, F * 0.84, -s.L * 0.78 - s.L * 0.11, 0, za, M('#1c1f23', 'black'));
  // power and encoder connectors on top near the back
  for (const [k, w] of [[0, 0.28], [1, 0.22]]) dbox(g, F * w, F * w * 0.8, F * 0.16, -s.L * (0.7 - k * 0.2), (k ? -1 : 1) * F * 0.18, F * 0.92 / 2 + za + F * 0.08, dark);
  dbox(g, s.L * 0.3, 0.6, F * 0.28, -s.L * 0.45, -F * 0.46 - 0.3, za, M(C.label, 'paint'));
  const gl = gearLen(p);
  // the shafts sit in Groups whose local X is their axis (mov.shaft, mov.gbShaft): world.js turns them while the servo
  // drives a conveyor, axis or table (round 9); at rotation 0 every mesh is where it always was
  const shaft = new THREE.Group(); shaft.position.set(0, 0, za); shaft.userData.spin = 1;
  let gbShaft = null;
  if (!gl) {
    // pilot, shaft with its key, the flange's 4 mounting holes
    dcylX(g, F * 0.42, 3, 1.5, 0, za, alu, 20);
    g.add(shaft);
    own(cylX(shaft, s.d / 2, s.d * 2.2, 3 + s.d * 1.1, 0, 0, M(K.chrome, 'roller'), 12));
    dbox(shaft, s.d * 1.6, s.d * 0.3, s.d * 0.25, 3 + s.d * 1.2, 0, s.d / 2, steel);
    const im = new THREE.InstancedMesh(geo('srvH', () => { const c = new THREE.CircleGeometry(1, 8); c.rotateY(Math.PI / 2); return c; }), M(C.slot, 'black'), 4);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(F * 0.06, F * 0.06, F * 0.06);
    [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([a, b], i) => im.setMatrixAt(i, m4.compose(new THREE.Vector3(0.1, a * F * 0.38, za + b * F * 0.38), q, sc)));
    im.instanceMatrix.needsUpdate = true; deco(im); g.add(im);
  } else {
    // planetary gearbox: square input adapter, round housing (stepped), square output flange, output shaft
    const la = 0.3 * gl, lh = 0.55 * gl, lo = 0.15 * gl, gbm = M('#2f343a', { roughness: 0.45, metalness: 0.35 });
    own(box(g, la, F * 0.96, F * 0.96, la / 2, 0, za, alu));
    own(cylX(g, F * 0.47, lh, la + lh / 2, 0, za, gbm, 20));
    dcylX(g, F * 0.49, lh * 0.18, la + lh * 0.12, 0, za, gbm, 20);
    own(box(g, lo, F, F, la + lh + lo / 2, 0, za, alu));
    dcylX(g, F * 0.36, 3, la + lh + lo + 1.5, 0, za, alu, 20);
    gbShaft = new THREE.Group(); gbShaft.position.set(la + lh + lo, 0, za); gbShaft.userData.spin = 1; g.add(gbShaft);
    own(cylX(gbShaft, s.d * 0.65, s.d * 2.4, 3 + s.d * 1.2, 0, 0, M(K.chrome, 'roller'), 12));
    // the motor's own shaft is inside the gearbox: its Group stays empty
    g.add(shaft);
  }
  return { g, mounts: { top: top(g, -s.L * 0.4, 0, za + F * 0.46) }, mov: gbShaft ? { shaft, gbShaft } : { shaft } };
}

// Jaw coupling: two steel hubs and the orange elastomer spider between them; axis along X at D / 2.
export const COUPLING = { 20: 30, 25: 34, 32: 40, 40: 50 };
export function buildCoupling(it) {
  const g = new THREE.Group(), D = [20, 25, 32, 40][near([20, 25, 32, 40], it.p.D)], L = COUPLING[D], r = D / 2, ls = 0.14 * L, lh = (L - ls) / 2;
  const hub = M(it.color, 'steel'), dark = M(C.slot, 'black');
  for (const sx of [-1, 1]) own(cylX(g, r, lh, sx * (ls / 2 + lh / 2), 0, r, hub, 20));
  cylX(g, r * 0.97, ls, 0, 0, r, M(K.orange, 'rubber'), 20);
  // jaws reaching into the spider, bores, set screws
  for (const sx of [-1, 1]) {
    dbox(g, ls * 1.1, r * 0.5, r * 0.5, 0, sx * r * 0.45, r + sx * r * 0.45, hub);
    dcylX(g, r * 0.4, 0.6, sx * (L / 2 + 0.3), 0, r, dark, 12);
    dcylZ(g, r * 0.14, 0.8, sx * (ls / 2 + lh / 2), 0, D + 0.1, dark, 8);
  }
  return { g, mounts: {}, mov: {} };
}

// Pillow block (UCP204…207): cast housing on a base with two bolt slots, the bearing insert with its bore along Y.
export const UCP = { 20: { h: 33.3, L: 127, A: 38, J: 95 }, 25: { h: 36.5, L: 140, A: 38, J: 105 }, 30: { h: 42.9, L: 165, A: 48, J: 121 }, 35: { h: 47.6, L: 167, A: 48, J: 127 } };
export function buildBearing(it) {
  const g = new THREE.Group(), d = [20, 25, 30, 35][near([20, 25, 30, 35], it.p.d)], u = UCP[d], cast = M(it.color, 'paint');
  const R = u.h * 0.92, hb = u.h * 0.42;
  own(box(g, u.L, u.A, hb, 0, 0, hb / 2, cast));
  own(cylY(g, R, u.A * 0.9, 0, 0, u.h, cast, 20));
  // web from the base up to the housing
  box(g, R * 1.5, u.A * 0.9, u.h - hb, 0, 0, hb + (u.h - hb) / 2, cast);
  dcylY(g, R * 0.74, u.A * 0.9 + 1, 0, 0, u.h, M(C.zinc, 'steel'), 20);
  dcylY(g, d / 2 + d * 0.22, u.A * 0.9 + 9, 0, 3.5, u.h, M(K.chrome, 'roller'), 16);
  dcylY(g, d / 2, u.A * 0.9 + 9.5, 0, 3.5, u.h, M(C.black, 'black'), 16);
  dcylZ(g, 2.5, 6, 0, 0, u.h + R + 2, M(K.gold, 'bolt'), 6);
  for (const sx of [-1, 1]) dbox(g, u.L * 0.12, 13, 0.6, sx * u.J / 2, 0, hb + 0.3, M(C.slot, 'black'));
  return { g, mounts: {}, mov: {} };
}

// Timing belt drive (HTD 5M): pulleys of z1 and z2 teeth (pitch diameter z·5/π) C apart along X, axes along Y,
// the open belt around them: two straight runs and two arcs.
export function beltLayout(p) {
  const z1 = clamp(Math.round(num(p.z1, 20)), 10, 200), z2 = clamp(Math.round(num(p.z2, 40)), 10, 200), r1 = z1 * 5 / Math.PI / 2, r2 = z2 * 5 / Math.PI / 2;
  const C0 = Math.max(num(p.C, 300), r1 + r2 + 10), bw = Math.max(3, num(p.bw, 15)), zc = Math.max(r1, r2) + 2.2;
  return { z1, z2, r1, r2, C: C0, bw, zc, a: Math.asin(clamp((r2 - r1) / C0, -0.99, 0.99)) };
}
export function buildBelt(it) {
  const g = new THREE.Group(), { r1, r2, C: Cd, bw, zc, a } = beltLayout(it.p);
  const pul = M(it.color, 'alu'), steel = M(C.zinc, 'steel'), rub = M(K.rubber, 'rubber'), dark = M(C.black, 'black'), t = 3.6;
  const x1 = -Cd / 2, x2 = Cd / 2;
  own(cylY(g, r1 - 0.6, bw + 2, x1, 0, zc, pul, 24));
  own(cylY(g, r2 - 0.6, bw + 2, x2, 0, zc, pul, 24));
  // belt arcs: open cylinder bands (θ measured from +Z toward +X)
  const band = (r, x, t0, tl) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r + t * 0.6, r + t * 0.6, bw, 20, 1, true, t0, tl), rub); m.position.set(x, 0, zc); deco(m, true); g.add(m); };
  band(r1, x1, a - Math.PI, Math.PI - 2 * a); band(r2, x2, -a, Math.PI + 2 * a);
  for (const sz of [1, -1]) {
    const nx = -Math.sin(a), nz = sz * Math.cos(a), ro = t * 0.6 - t / 2;
    const p1 = [x1 + (r1 + ro) * nx, zc + (r1 + ro) * nz], p2 = [x2 + (r2 + ro) * nx, zc + (r2 + ro) * nz];
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), b = dbox(g, len, bw, t, (p1[0] + p2[0]) / 2, 0, (p1[1] + p2[1]) / 2, rub);
    b.rotation.y = -Math.atan2(p2[1] - p1[1], p2[0] - p1[0]); b.castShadow = true;
  }
  // flanges on the small pulley, hubs and bores
  for (const sy of [-1, 1]) dcylY(g, r1 + 3, 1.5, x1, sy * (bw / 2 + 1.75), zc, steel, 24);
  for (const [x, r] of [[x1, r1], [x2, r2]]) {
    dcylY(g, Math.min(r * 0.6, r - 3), 10, x, bw / 2 + 6, zc, pul, 16);
    dcylY(g, Math.max(2, r * 0.22), bw + 24, x, 2, zc, dark, 12);
  }
  return { g, mounts: {}, mov: {} };
}

// ---------------------------------------------------------------- Pneumatics and Handling
// Air cylinder lying along +X, origin under its rear end: compact (CQ2 style) or ISO 15552 (bore 32–63; a smaller bore
// is drawn compact: kinds.js cylIso, which the icons use too). Rod diameters from the standard tables (ISO 15552:
// 32→12, 40→16, 50→20, 63→20; CQ2 compact: 12→6, 16→8, 20→10, 25→12, 32→16, 40→16, 50→20, 63→20); the rod is
// retracted or extended by the stroke S.
export { BORES };
const SQC = [25, 29, 36, 40, 45, 52, 64, 77], SQI = { 32: [45, 94], 40: [54, 105], 50: [64, 106], 63: [75, 121] };
const ROD_ISO = { 32: 12, 40: 16, 50: 20, 63: 20 }, ROD_C = { 12: 6, 16: 8, 20: 10, 25: 12, 32: 16, 40: 16, 50: 20, 63: 20 };
export function aircylLayout(p) {
  const bore = nearBore(p.bore), S = Math.max(1, num(p.S, 200)), iso = cylIso(p);
  const sq = iso ? SQI[bore][0] : SQC[BORES.indexOf(bore)], Lb = iso ? SQI[bore][1] + S : Math.round(0.8 * bore + 10) + S;
  const rr = (iso ? ROD_ISO : ROD_C)[bore] / 2, rod0 = Math.round(0.6 * bore + 12), out = rod0 + (+p.ext === 1 ? S : 0);
  return { bore, S, iso: !!iso, sq, Lb, rr, rod0, out };
}
// The rod, its nut and the rod-end mount are in mov.rod, a group that slides along X by the rod travel (0 … S): the
// rod is rod0 + S long, its outer end at x = Lb + rod0 in the group, so its inner part stays in the barrel. Built at
// the travel the Rod field gives (Extended: S), so a model looks as it always did; a program moves it in a run
// (simulation/actuators.js).
export function buildAircyl(it) {
  const g = new THREE.Group(), { bore, iso, sq, Lb, rr, rod0, S } = aircylLayout(it.p), za = sq / 2;
  const body = M(it.color, 'alu'), cap = M(C.zinc, 'alu'), dark = M(C.slot, 'black'), rod = M(K.chrome, 'roller');
  if (iso) {
    const lc = Math.round(0.42 * sq);
    // round barrel between square end caps, held by 4 tie rods at the corners
    own(cylX(g, sq * 0.4, Lb - 2 * lc, Lb / 2, 0, za, body, 20));
    for (const x of [lc / 2, Lb - lc / 2]) own(box(g, lc, sq, sq, x, 0, za, cap));
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) dcylX(g, sq * 0.045, Lb - 2 * lc + 6, Lb / 2, a * sq * 0.38, za + b * sq * 0.38, M(C.bolt, 'bolt'), 6);
    for (const x of [lc / 2, Lb - lc / 2]) dcylZ(g, bore * 0.1 + 2, 1, x, 0, sq + 0.5, dark, 10);
  } else {
    own(box(g, Lb, sq, sq, Lb / 2, 0, za, body));
    dbox(g, 3, sq * 0.96, sq * 0.96, Lb - 1.5, 0, za, cap);
    for (const x of [Lb * 0.18, Lb * 0.82]) dcylZ(g, bore * 0.08 + 2, 1, x, 0, sq + 0.5, dark, 10);
  }
  const rg = new THREE.Group(); rg.name = 'rod'; g.add(rg);
  own(cylX(rg, rr, rod0 + S, Lb + rod0 - (rod0 + S) / 2, 0, za, rod, 12));
  dcylX(rg, rr * 1.7, rr * 1.1, Lb + rod0 - rr * 0.55 - 4, 0, za, M(C.bolt, 'bolt'), 6);
  const mt = top(rg, Lb + rod0, 0, za);
  rg.position.x = +it.p.ext === 1 ? S : 0;
  return { g, mounts: { top: mt }, mov: { rod: rg } };
}

// Parallel gripper (pneumatic, 2 jaws): hangs from its top face; body W (jaw direction X) × D × H, fingers Lf long,
// open or closed by the jaw stroke. Each finger is in a jaw group (mov.jawL, mov.jawR), built at the closed gap and
// moved out by half the gap beyond it (a program moves them in a run: simulation/actuators.js; userData.gd: the gaps).
// Finger opening fo > 0: custom fingers that far apart when open, each joined to its jaw by a plate.
export const GRIP = { 10: { w: 22, d: 18, h: 40, s: 4 }, 16: { w: 30, d: 24, h: 52, s: 6 }, 20: { w: 38, d: 30, h: 62, s: 10 }, 25: { w: 46, d: 36, h: 74, s: 14 } };
const gripOf = p => GRIP[[10, 16, 20, 25][near([10, 16, 20, 25], p.bore)]];
// A gripper's jaw gaps (round 10): open gO (Finger opening fo > 0: the custom fingers this far apart, else the standard
// fingers' gap), closed gC = gO − the jaw stroke (at least 0); s: the size row, Lf: the finger length.
export function gripDims(p) {
  const s = gripOf(p), fo = Math.max(0, num(p.fo, 0)), gO = fo > 0 ? fo : s.w * 0.16 + s.s;
  return { s, Lf: Math.max(1, num(p.Lf, 30)), gO, gC: Math.max(0, gO - s.s) };
}
export function buildGripper(it) {
  const p = it.p, g = new THREE.Group(), s = gripOf(p), Lf = Math.max(1, num(p.Lf, 30)), dark = M(C.slot, 'black');
  own(box(g, s.w, s.d, s.h, 0, 0, -s.h / 2, M(it.color, 'alu')));
  const gd = gripDims(p), fw = s.w * 0.26, fx = gd.gC / 2 + fw / 2, gold = M(K.gold, 'steel'), d = ((+p.open === 0 ? gd.gC : gd.gO) - gd.gC) / 2;
  const jaws = [-1, 1].map(sx => {
    const j = new THREE.Group(); j.name = sx < 0 ? 'jawL' : 'jawR'; g.add(j);
    own(box(j, fw, s.d * 0.62, Lf + 4, sx * fx, 0, -s.h - Lf / 2 + 2, gold));
    // custom fingers: a plate from where the standard finger sits to the custom one
    const xs = s.w * 0.08 + fw / 2; if (+p.fo > 0 && Math.abs(fx - xs) > 0.5) dbox(j, Math.abs(fx - xs) + fw, s.d * 0.62, 6, sx * (fx + xs) / 2, 0, -s.h - 3, gold);
    j.position.x = sx * d; return j;
  });
  jaws[0].userData.gd = gd;
  dbox(g, s.w * 0.96, s.d * 0.3, 3, 0, 0, -s.h - 1, dark);
  for (const z of [-s.h * 0.3, -s.h * 0.6]) dcylY(g, s.w * 0.07 + 1, 1, s.w * 0.25, -s.d / 2 - 0.5, z, dark, 10);
  dbox(g, s.w * 0.6, 0.6, s.h * 0.25, -s.w * 0.08, s.d / 2 + 0.3, -s.h * 0.45, M(C.label, 'paint'));
  return { g, mounts: {}, mov: { jawL: jaws[0], jawR: jaws[1] } };
}

// Vacuum cup: hex fitting and threaded holder (M5 up to Ø30, M8 above), the rubber cup flat or 1.5 bellows.
export function cupDims(p) {
  const D = [10, 20, 30, 40, 50][near([10, 20, 30, 40, 50], p.D)], hl = Math.max(1, num(p.hl, 40)), bel = p.style === 'bellows';
  return { D, hl, bel, m: D > 30 ? 8 : 5, hc: bel ? 0.75 * D : 0.3 * D + 2 };
}
export function buildCup(it) {
  const g = new THREE.Group(), { D, hl, bel, m, hc } = cupDims(it.p), steel = M(C.zinc, 'steel'), hx = m * 1.1;
  own(cylZ(g, hx, m * 1.2, 0, 0, -m * 0.6, steel, 6));
  own(cylZ(g, m / 2, hl, 0, 0, -m * 1.2 - hl / 2, M(C.bolt, 'bolt'), 12));
  dcylZ(g, m * 0.7, m * 1.2, 0, 0, -m * 1.2 - hl + m * 0.6, steel, 12);
  const z0 = -m * 1.2 - hl, R = D / 2, nk = Math.max(m * 0.7, D * 0.18);
  // the cup's profile (radius, height), turned about the axis: neck, (bellows,) skirt down to the lip
  const prof = bel
    ? [[0.1, 0], [nk, 0], [nk, -0.12 * hc], [R * 0.72, -0.26 * hc], [nk * 1.15, -0.42 * hc], [R * 0.86, -0.6 * hc], [nk * 1.25, -0.74 * hc], [R, -hc], [R * 0.9, -hc], [0.1, -0.86 * hc]]
    : [[0.1, 0], [nk, 0], [nk, -0.3 * hc], [R * 0.96, -0.85 * hc], [R, -hc], [R * 0.9, -hc], [0.1, -0.55 * hc]];
  const lg = geo(`cup:${D}:${bel ? 1 : 0}`, () => { const l = new THREE.LatheGeometry(prof.map(([r, h]) => new THREE.Vector2(r, h)), 16); l.rotateX(Math.PI / 2); return l; });
  own(mesh(g, lg, M(it.color, 'rubber'), 0, 0, z0));
  return { g, mounts: {}, mov: {} };
}
// The types that hang from their top face (sim.line.add and the library place them as cameras: under a bracket, or
// with the tip 10 mm above the mount surface, or 1000 mm above the floor).
export const HANGS = new Set(['gripper', 'cup']);
// How far a hanging part reaches below its origin (body and fingers, or holder and cup).
export function hangLen(it) {
  if (it.type === 'gripper') { const s = gripOf(it.p); return s.h + Math.max(1, num(it.p.Lf, 30)) + 2; }
  if (it.type === 'cup') { const c = cupDims(it.p); return c.m * 1.2 + c.hl + c.hc; }
  return 0;
}
