// 3D models of the structural parts: base plate, post and arm.
import * as THREE from 'three';
import { ALL4, C, M, box, dbox, dcylZ, screw, slots } from '../parts.js';

export function buildBase(it) {
  const p = it.p, g = new THREE.Group(), L = +p.L, W = +p.W, H = +p.H, f = M(it.color, 'alu'), t = Math.min(30, H / 3);
  box(g, L, W, t, 0, 0, H - t / 2, M('#c4cacf', 'alu')).userData.own = 1;
  const s = Math.min(40, L / 4, W / 4);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    box(g, s, s, H - t, sx * (L / 2 - s / 2), sy * (W / 2 - s / 2), (H - t) / 2, f);
    box(g, s + 30, s + 30, 8, sx * (L / 2 - s / 2), sy * (W / 2 - s / 2), 4, M(C.black, 'black'));
  }
  if (H > 200) {
    for (const sy of [-1, 1]) box(g, L - 2 * s, s, s, 0, sy * (W / 2 - s / 2), 150, f);
    for (const sx of [-1, 1]) box(g, s, W - 2 * s, s, sx * (L / 2 - s / 2), 0, 150, f);
  }
  // details
  const sw = Math.max(2, s * 0.16);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const x = sx * (L / 2 - s / 2), y = sy * (W / 2 - s / 2);
    slots(g, s, s, H - t, x, y, (H - t) / 2, 'z', ALL4('z'), sw);
    dcylZ(g, s * 0.55, 10, x, y, 13, M(C.zinc, 'steel'), 6);
    screw(g, Math.max(2.5, s * 0.14), x, y, H);
  }
  if (H > 200) {
    for (const sy of [-1, 1]) slots(g, L - 2 * s, s, s, 0, sy * (W / 2 - s / 2), 150, 'x', [['y', sy]], sw);
    for (const sx of [-1, 1]) slots(g, s, W - 2 * s, s, sx * (L / 2 - s / 2), 0, 150, 'y', [['x', sx]], sw);
  }
  const top = new THREE.Group(); top.position.z = H; g.add(top);
  return { g, mounts: { top }, mov: {} };
}


export function buildPost(it) {
  const p = it.p, g = new THREE.Group(), S = +p.S, H = +p.H;
  box(g, S * 2.5, S * 2.5, 12, 0, 0, 6, M(C.black, 'black'));
  box(g, S, S, H - 12, 0, 0, 12 + (H - 12) / 2, M(it.color, 'alu')).userData.own = 1;
  slots(g, S, S, H - 12, 0, 0, 12 + (H - 12) / 2, 'z', ALL4('z'), Math.max(2, S * 0.15));
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) screw(g, Math.max(3, S * 0.08), sx * S * 0.95, sy * S * 0.95, 12);
  // corner gusset brackets at the foot
  for (const [ax, sg] of [['x', -1], ['x', 1], ['y', -1], ['y', 1]]) {
    const gw = S * 0.5, gl = S * 0.45, gh = S * 0.45;
    const m = ax === 'x' ? dbox(g, gl, gw, gh, sg * (S / 2 + gl / 2), 0, 12 + gh / 2, M(C.zinc, 'alu'))
      : dbox(g, gw, gl, gh, 0, sg * (S / 2 + gl / 2), 12 + gh / 2, M(C.zinc, 'alu'));
    m.castShadow = true;
  }
  const top = new THREE.Group(); top.position.z = H; g.add(top);
  return { g, mounts: { top }, mov: {} };
}


export function buildArm(it) {
  const p = it.p, g = new THREE.Group(), L = +p.L, W = +p.W, Hh = +p.H;
  box(g, L, W, Hh, 0, 0, Hh / 2, M(it.color, 'alu')).userData.own = 1;
  const sl = M(C.slot, 'black');
  for (const s of [-1, 1]) dbox(g, Math.max(1, L * 0.22), Math.max(1, W * 0.22), 0.8, 0, s * W * 0.3, Hh + 0.4, sl);
  const top = new THREE.Group(); top.position.z = Hh; g.add(top);
  return { g, mounts: { top }, mov: {} };
}
