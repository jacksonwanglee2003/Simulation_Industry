// 3D model of a linear axis with its carriage.
import * as THREE from 'three';
import { C, M, box, dbox, dcylX, dcylY, dcylZ, screw, slots } from '../parts.js';

// Drive 'motor' (round 9): the attached motor (and gearboxes) drive it, so its own servo motor is not drawn; the
// chain's output meets the end block (drive-geo.js drivePoint). Drive 'set': the model as it always was.
export function buildLinear(it) {
  const p = it.p, g = new THREE.Group(), L = +p.L, Lc = Math.min(+p.Lc, L), W = +p.W, Hb = +p.Hb, byMotor = p.drive === 'motor';
  const alu = M(C.body, 'alu'), dark = M(C.black, 'black'), steel = M(C.steel, 'steel'), car = new THREE.Group(), cm = M(it.color, 'alu');
  const srv = M(C.dark, { roughness: 0.42, metalness: 0.25 }), m0 = new THREE.Group(), holes = M('#15181b', 'black');
  if (p.orient === 'v') {
    box(g, W + 80, Hb + 80, 15, 0, 0, 7.5, dark);
    box(g, W, Hb, L, 0, 0, 15 + L / 2, alu).userData.own = 1;
    for (const s of [-1, 1]) box(g, 10, 6, L - 20, s * W / 4, -Hb / 2 - 3, 15 + L / 2, steel);
    box(g, W + 10, Hb + 10, 12, 0, 0, 15 + L + 6, dark);
    if (!byMotor) box(g, 80, 80, 100, 0, 0, 15 + L + 12 + 50, srv);
    car.position.z = 15 + L / 2; g.add(car);
    box(car, W + 16, 30, Lc, 0, -Hb / 2 - 6 - 15, 0, cm);
    // details
    slots(g, W, Hb, L, 0, 0, 15 + L / 2, 'z', [['x', -1], ['x', 1], ['y', 1]], Math.min(6, W * 0.08));
    dbox(g, W / 2 - 14, 1.5, L - 30, 0, -Hb / 2 - 0.75, 15 + L / 2, M(C.slot, 'black'));
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) screw(g, 4, sx * (W / 2 + 28), sy * (Hb / 2 + 28), 15);
    if (!byMotor) {
      dbox(g, 40, 30, 22, 0, 0, 15 + L + 12 + 100 + 11, srv);
      dcylY(g, 6, 14, 12, 22, 15 + L + 12 + 100 + 11, M(C.zinc, 'steel'), 12);
      dbox(g, 82, 82, 6, 0, 0, 15 + L + 12 + 3, M(C.zinc, 'alu'));
    }
    for (const e of [-1, 1]) dbox(car, W + 16, 26, 4, 0, -Hb / 2 - 6 - 15 - 2, e * (Lc / 2 + 2), dark);
    for (const hx of [-1, 1]) for (const hz of [-1, 0, 1]) dcylY(car, 3.5, 1, hx * (W / 2 - 6), -Hb / 2 - 36 - 0.4, hz * (Lc / 2 - 20), holes, 12);
    m0.position.set(0, -Hb / 2 - 36, 0); car.add(m0);
    return { g, mounts: { car: m0 }, mov: { car, axis: 'z', z0: 15 + L / 2 } };
  }
  box(g, L, W, Hb, 0, 0, Hb / 2, alu).userData.own = 1;
  for (const s of [-1, 1]) box(g, L - 20, 10, 6, 0, s * W / 4, Hb + 3, steel);
  for (const s of [-1, 1]) box(g, 14, W + 10, Hb + 10, s * (L / 2 + 7), 0, (Hb + 10) / 2, dark);
  const mot = Math.min(90, Math.max(W, Hb)), mx = -(L / 2 + 14 + (mot + 20) / 2), mz = Math.max(mot, Hb) / 2;
  if (!byMotor) box(g, mot + 20, mot, mot, mx, 0, mz, srv);
  g.add(car);
  box(car, Lc, W + 16, 28, 0, 0, Hb + 6 + 14, cm);
  // details
  const sw = Math.min(6, Hb * 0.09);
  for (const s of [-1, 1]) for (const f of [0.3, 0.7]) dbox(g, L - 30, 1.2, sw, 0, s * (W / 2 + 0.2), Hb * f, M(C.slot, 'black'));
  dbox(g, L - 34, W / 2 - 14, 1.5, 0, 0, Hb + 0.75, M(C.slot, 'black'));                   // dust cover band
  if (!byMotor) {
    dbox(g, 8, mot + 6, mot + 6, mx + (mot + 20) / 2 - 4, 0, mz, M(C.zinc, 'alu'));             // motor flange
    dbox(g, (mot + 20) * 0.4, mot * 0.45, mot * 0.22, mx - (mot + 20) * 0.15, 0, mz + mot / 2 + mot * 0.11, srv);
    dcylX(g, mot * 0.07, mot * 0.16, mx - (mot + 20) * 0.15 - (mot + 20) * 0.2 - mot * 0.08, 0, mz + mot / 2 + mot * 0.11, M(C.zinc, 'steel'), 12);
    dbox(g, 4, mot - 8, mot - 8, mx - (mot + 20) / 2 - 2, 0, mz, dark);                         // rear cap
  }
  for (const e of [-1, 1]) dbox(car, 4, W + 12, 24, e * (Lc / 2 + 2), 0, Hb + 6 + 14, dark);  // wiper seals
  const nx = Lc >= 120 ? [-1, 0, 1] : [-1, 1];
  for (const hx of nx) for (const hy of [-1, 1]) dcylZ(car, 3.5, 1, hx * (Lc / 2 - 18), hy * (W / 2 - 4), Hb + 34 + 0.4, holes, 12);
  m0.position.set(0, 0, Hb + 34); car.add(m0);
  return { g, mounts: { car: m0 }, mov: { car, axis: 'x', z0: 0 } };
}
