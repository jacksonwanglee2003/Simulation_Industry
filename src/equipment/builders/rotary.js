// 3D model of a rotary (indexing) table.
import * as THREE from 'three';
import { C, M, box, cylZ, dbox, dcylX, dcylZ, screw } from '../parts.js';

export function buildRotary(it) {
  const p = it.p, g = new THREE.Group(), D = +p.D, H = +p.H, tp = Math.min(40, H * 0.3), hb = H - tp;
  cylZ(g, D * 0.42, hb, 0, 0, hb / 2, M(C.housing), 48);
  cylZ(g, D * 0.47, 12, 0, 0, 6, M(C.black, 'black'), 48);
  // fixed index pointer
  box(g, 18, 14, 14, D * 0.42 + 6, 0, hb - 10, M(C.yellow));
  const rot = new THREE.Group(); g.add(rot);
  const plate = cylZ(rot, D / 2, tp, 0, 0, H - tp / 2, M(it.color, 'steel'), 64);
  plate.userData.own = 1;

  // --- details (fixed part) ---
  dcylZ(g, D * 0.44, 6, 0, 0, hb - 3, M(C.steel, 'steel'), 64);           // bearing ring
  for (let k = 0; k < 8; k++) {
    const a = (k + 0.5) * Math.PI / 4;
    screw(g, Math.max(2.5, D * 0.012), Math.cos(a) * D * 0.445, Math.sin(a) * D * 0.445, 12);
  }
  const gz = hb * 0.45;
  dcylX(g, D * 0.035, D * 0.05, -(D * 0.42 + D * 0.02), 0, gz, M(C.black, 'black'), 20);  // cable gland
  dcylX(g, D * 0.022, D * 0.03, -(D * 0.42 + D * 0.055), 0, gz, M(C.zinc, 'steel'), 6);
  dbox(g, D * 0.16, 1.2, Math.min(28, hb * 0.28), 0, -(D * 0.42 - 0.6), hb * 0.55, M(C.label, 'alu'));
  // --- details (turning plate) ---
  const ds = M(C.slot, 'black');
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2;
    const m = dbox(rot, D * 0.3, D * 0.03, 1.2, Math.cos(a) * D * 0.27, Math.sin(a) * D * 0.27, H + 0.4, ds);
    m.rotation.z = a;
  }
  const mk = dbox(rot, D * 0.06, D * 0.022, 1.4, D * 0.455, 0, H + 0.5, M(C.yellow)); mk.userData.mark = 1;
  for (let k = 0; k < 8; k++) {
    const a = (k + 0.5) * Math.PI / 4;
    dcylZ(rot, Math.max(2, D * 0.011), 1, Math.cos(a) * D * 0.4, Math.sin(a) * D * 0.4, H + 0.3, M('#15181b', 'black'), 16);
    if (k % 2 === 0) dcylZ(rot, Math.max(2, D * 0.011), 1, Math.cos(a) * D * 0.16, Math.sin(a) * D * 0.16, H + 0.3, M('#15181b', 'black'), 16);
  }
  dcylZ(rot, D * 0.065, 1.6, 0, 0, H + 0.6, M(C.black, 'black'), 32);
  dcylZ(rot, D * 0.03, 2, 0, 0, H + 1, M(C.steel, 'steel'), 24);
  const plate0 = new THREE.Group(); plate0.position.set(0, 0, H); rot.add(plate0);
  return { g, mounts: { plate: plate0 }, mov: { rot } };
}
