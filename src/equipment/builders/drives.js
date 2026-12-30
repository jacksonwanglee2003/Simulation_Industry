// 3D models of the motors and gearboxes (round 9): an AC induction motor (IEC frame, foot B3, flange B5 or face B14)
// or a stepper motor (NEMA), and a planetary, worm, helical or bevel-helical gearbox. Sizes from drive-geo.js.
//
// Every model lies along X with its input / mounting face at x = 0 (as the servo): a motor's body towards −X and its
// shaft towards +X, a gearbox's body towards +X from its input face. Front (nameplate) side −Y, origin on the bottom.
// mov.shaft is a Group whose local X is the output shaft's axis (a right-angle gearbox: the pivot holding the 90° turn
// is its parent); world.js turns it (rotation.x) while the part drives a conveyor, axis or table, never otherwise.
// The pickable meshes come first in a fixed order whatever the params (mates store mesh indices); the one whose
// presence depends on the params (an AC motor's foot plate or flange) comes last. Shared M() materials, low poly.
import * as THREE from 'three';
import { C, M, box, cylX, cylY, dbox, dcylX, dcylY, dcylZ, deco, geo } from '../parts.js';
import { AC_R, acAxis, acDims, gearDims, ports, stepDims } from '../drive-geo.js';

const K = { chrome: '#e3e7eb', alu: '#b8bec5', label: '#c7ccd1', cast: '#2f343a' };
const own = m => { m.userData.own = 1; return m; };
const grp = (g, x, y, z) => { const t = new THREE.Group(); t.position.set(x, y, z); g.add(t); return t; };
// several boxes of one material as one instanced mesh (deco): each [sx, sy, sz, x, y, z, rx?]
function boxes(g, list, mat) {
  const im = new THREE.InstancedMesh(geo('box1', () => new THREE.BoxGeometry(1, 1, 1)), mat, list.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
  list.forEach((b, i) => { s.set(Math.max(b[0], 0.1), Math.max(b[1], 0.1), Math.max(b[2], 0.1)); p.set(b[3], b[4], b[5]); q.setFromEuler(e.set(b[6] || 0, 0, 0)); im.setMatrixAt(i, m4.compose(p, q, s)); });
  im.instanceMatrix.needsUpdate = true; deco(im); g.add(im); return im;
}
// small round marks facing +X (mounting holes on a flange face)
function xholes(g, pts, r, mat) {
  const im = new THREE.InstancedMesh(geo('discX8', () => { const c = new THREE.CircleGeometry(1, 8); c.rotateY(Math.PI / 2); return c; }), mat, pts.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(r, r, r), p = new THREE.Vector3();
  pts.forEach((a, i) => { p.set(a[0], a[1], a[2]); im.setMatrixAt(i, m4.compose(p, q, s)); });
  im.instanceMatrix.needsUpdate = true; deco(im); g.add(im); return im;
}
// The output shaft: a Group at the out port (a pivot turned 90° about Z first for a right-angle output) holding the
// shaft d × E from the port outwards, and its key on top.
function shaftAt(g, port, d, E, key = true) {
  const piv = grp(g, ...port.pos);
  piv.rotation.set(port.rot[0] * Math.PI / 180, port.rot[1] * Math.PI / 180, port.rot[2] * Math.PI / 180, 'ZYX');
  const sh = grp(piv, 0, 0, 0); sh.userData.spin = 1;
  own(cylX(sh, d / 2, E, E / 2, 0, 0, M(K.chrome, 'roller'), 12));
  if (key) dbox(sh, 0.8 * E, 0.3 * d, 0.25 * d, E * 0.5, 0, d / 2, M(C.zinc, 'steel'));
  return sh;
}

// ---------------------------------------------------------------- motors
export function buildMotor(it) {
  return it.p.kind === 'step' ? buildStepper(it) : buildAc(it);
}
// AC induction motor: finned body, drive-end shield, fan cover, terminal box, shaft with its key; then feet (B3), a
// flange (B5) or a face (B14).
function buildAc(it) {
  const p = it.p, g = new THREE.Group(), f = acDims(p), za = acAxis(p), L = f.L, AC = f.AC, mnt = ['B5', 'B14'].includes(p.mnt) ? p.mnt : 'B3';
  const body = M(it.color, { roughness: 0.5, metalness: 0.3 }), dark = M(C.black, 'black'), steel = M(C.zinc, 'steel');
  own(cylX(g, 0.45 * AC, 0.75 * L, -0.475 * L, 0, za, body, 24));
  // a flange or face ends at x = 0 itself, so the shield stops just short of it (no coplanar faces)
  const xe = mnt === 'B3' ? 0 : -0.5;
  own(cylX(g, 0.42 * AC, 0.1 * L + xe, (-0.1 * L + xe) / 2, 0, za, body, 24));
  own(cylX(g, AC_R * AC, 0.15 * L, -0.925 * L, 0, za, dark, 24)); // the widest part: B14 stands on it (drive-geo acAxis)
  const tz = za + 0.43 * AC + 0.11 * AC;
  own(box(g, 0.3 * L, 0.5 * AC, 0.22 * AC, -0.45 * L, 0, tz, body));
  const shaft = shaftAt(g, ports(it).out, f.D, f.E);
  // mounting (last: which one depends on mnt)
  if (mnt === 'B3') {
    const ft = 0.12 * f.H, xf = -0.47 * L;
    own(box(g, f.B + 40, f.A + 30, ft, xf, 0, ft / 2, body));
    const wz0 = ft, wz1 = za - 0.3 * AC;
    boxes(g, [-1, 1].map(s => [f.B + 30, 14, Math.max(1, wz1 - wz0), xf, s * (f.A / 2 - 4), (wz0 + wz1) / 2]), body);
  } else if (mnt === 'B5') {
    own(cylX(g, f.P5 / 2, 0.04 * f.P5, -0.02 * f.P5, 0, za, body, 24));
    xholes(g, [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => [0.1, a * 0.3 * f.P5, za + b * 0.3 * f.P5]), 0.035 * f.P5, M(C.slot, 'black'));
  } else own(cylX(g, f.P14 / 2, 6, -3, 0, za, body, 24));
  // details: cooling fins round the body (one instanced mesh), fan grille, nameplate, cable gland
  // (every 30°, but none into the feet or under the floor)
  const rf = 0.45 * AC + 0.03 * AC, zmin = mnt === 'B3' ? 0.12 * f.H : 0;
  boxes(g, Array.from({ length: 12 }, (_, k) => k * Math.PI / 6).filter(a => za + Math.cos(a) * rf - 0.03 * AC >= zmin)
    .map(a => [0.7 * L, 2, 0.06 * AC, -0.475 * L, -Math.sin(a) * rf, za + Math.cos(a) * rf, a]), body);
  dcylX(g, 0.4 * AC, 1, -L - 0.5, 0, za, M('#0c0d0f', 'black'), 24);
  dbox(g, 0.16 * L, 1, 0.14 * AC, -0.3 * L, -(0.45 * AC + 0.065 * AC), za, M(K.label, 'alu'));
  dcylY(g, 0.035 * AC, 0.06 * AC, -0.45 * L, -0.25 * AC - 0.03 * AC, tz, dark, 10);
  return { g, mounts: {}, mov: { shaft } };
}
// Stepper (NEMA): aluminium front and rear caps, the stack in the item colour (black on the presets), shaft with a D-flat (NEMA 17 / 23) or a key (NEMA 34).
function buildStepper(it) {
  const p = it.p, g = new THREE.Group(), s = stepDims(p), S = s.S, L = s.L, za = S / 2;
  const alu = M(K.alu, 'alu'), dark = M(C.black, 'black'), stack = M(it.color, 'black');
  own(box(g, 0.18 * L, S, S, -0.09 * L, 0, za, alu));
  own(box(g, 0.64 * L, 0.97 * S, 0.97 * S, -0.5 * L, 0, za, stack));
  own(box(g, 0.18 * L, S, S, -0.91 * L, 0, za, alu));
  const big = S > 80, shaft = shaftAt(g, ports(it).out, s.d, s.E, big);
  if (!big) dbox(shaft, 0.8 * s.E, 0.8 * s.d, 0.2 * s.d, 0.55 * s.E, 0, 0.42 * s.d, M('#3a3f45', 'steel'));
  // details: pilot, the 4 mounting holes, the connector at the back
  dcylX(g, s.pilot / 2, 2, 1, 0, za, alu, 20);
  xholes(g, [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => [0.1, a * 0.37 * S, za + b * 0.37 * S]), 0.05 * S, M(C.slot, 'black'));
  dbox(g, 0.16 * L, 0.36 * S, 0.12 * S, -0.9 * L, 0, S + 0.06 * S, dark);
  return { g, mounts: {}, mov: { shaft } };
}

// ---------------------------------------------------------------- gearboxes
// Planetary (inline, as the servo's): square input adapter, round housing, square output flange, shaft with a key.
// Worm (right angle): input flange high on the box, square housing, round wheel covers, output shaft along +Y.
// Helical (inline): input flange, housing on a foot plate, output boss and shaft. Bevel-helical: the same, longer,
// with its output along +Y and a cover on −Y.
export function buildGearbox(it) {
  const g = new THREE.Group(), d = gearDims(it.p), pt = ports(it), col = M(it.color, { roughness: 0.45, metalness: 0.35 }), alu = M(K.alu, 'alu');
  const dark = M(C.black, 'black');
  let shaft;
  if (d.kind === 'pl') {
    const F = d.F, la = 0.3 * d.Lg, lh = 0.55 * d.Lg, lo = 0.15 * d.Lg, za = d.za;
    own(box(g, la, F * 0.96, F * 0.96, la / 2, 0, za, alu));
    own(cylX(g, F * 0.47, lh, la + lh / 2, 0, za, col, 20));
    own(box(g, lo, F, F, la + lh + lo / 2, 0, za, alu));
    shaft = shaftAt(g, pt.out, d.d, d.E);
    dcylX(g, F * 0.49, lh * 0.18, la + lh * 0.12, 0, za, col, 20);
    dcylX(g, F * 0.36, 3, d.Lg + 1.5, 0, za, alu, 20);
    xholes(g, [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => [d.Lg + 0.1, a * 0.38 * F, za + b * 0.38 * F]), 0.05 * F, M(C.slot, 'black'));
  } else if (d.kind === 'worm') {
    const a = d.a, K2 = d.K, tf = d.tf, xw = tf + K2 / 2;
    own(cylX(g, 0.9 * a, tf, tf / 2, 0, d.zin, alu, 20));
    own(box(g, K2, 0.75 * K2, K2, tf + K2 / 2, 0, K2 / 2, col));
    shaft = shaftAt(g, pt.out, d.d, d.E);
    for (const s of [-1, 1]) dcylY(g, 0.48 * K2, 4, xw, s * (0.375 * K2 + 2), d.za, col, 24);
    dcylY(g, 0.2 * K2, 3, xw, 0.375 * K2 + 4 + 1.5, d.za, alu, 16);
    dcylZ(g, 0.06 * K2, 0.08 * K2, xw - 0.25 * K2, 0, K2 + 0.04 * K2, M('#c9a34a', 'bolt'), 6);
    dbox(g, 0.3 * K2, 1, 0.16 * K2, xw, -(0.375 * K2 + 0.5), 0.8 * K2, M(K.label, 'alu'));
  } else {
    const bev = d.kind === 'bevel', Lb = (bev ? 1.1 : 1) * d.Lh, Wh = d.Wh, Hh = d.Hh, z0 = 0.1 * d.Hc, tf = d.tf;
    // inline: the housing stops short of the output face, where the output boss is
    const Lx = bev ? Lb : 0.94 * d.Lh;
    own(cylX(g, 0.45 * Wh, tf, tf / 2, 0, d.Hc, alu, 20));
    own(box(g, Lx, Wh, Hh, tf + Lx / 2, 0, z0 + Hh / 2, col));
    own(box(g, Lb, 1.2 * Wh, z0, tf + Lb / 2, 0, z0 / 2, col));
    shaft = shaftAt(g, pt.out, d.d, d.E);
    if (bev) {
      const xo = tf + 0.6 * d.Lh;
      dcylY(g, 0.35 * Wh, 6, xo, Wh / 2 - 2, d.Hc, col, 20);
      dcylY(g, 0.32 * Wh, 4, xo, -Wh / 2 - 2, d.Hc, col, 20);
    } else dcylX(g, 0.35 * Wh, 0.06 * d.Lh, tf + 0.97 * d.Lh, 0, d.Hc, col, 20);
    // foot bolt holes, a breather plug and the nameplate
    boxes(g, [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([sx, sy]) => [0.08 * Lb, 0.08 * Wh, 1, tf + Lb / 2 + sx * 0.38 * Lb, sy * 0.52 * Wh, z0 + 0.4]), dark);
    dcylZ(g, 0.04 * Wh, 0.06 * Wh, tf + 0.3 * Lb, 0, z0 + Hh + 0.03 * Wh, M('#c9a34a', 'bolt'), 6);
    dbox(g, 0.3 * Lb, 1, 0.16 * Hh, tf + 0.45 * Lb, -(Wh / 2 + 0.5), z0 + 0.62 * Hh, M(K.label, 'alu'));
  }
  return { g, mounts: {}, mov: { shaft } };
}
