// 3D model of a product (box or cylinder) carried by the line. A box of a metal (p.mat 'steel' or 'alu') is bare metal;
// every other material draws as a taped carton.
import * as THREE from 'three';
import { C, M, box, cylZ, dbox, dcylZ } from '../parts.js';

export function buildProduct(it) {
  const p = it.p, g = new THREE.Group(), L = +p.L, W = +p.W, H = +p.H;
  if (p.shape === 'cyl') {
    cylZ(g, L / 2, H, 0, 0, H / 2, M(it.color, { roughness: 0.32, metalness: 0.6 }), 36).userData.own = 1;
    dcylZ(g, L / 2 + 0.3, H * 0.5, 0, 0, H * 0.45, M('#2f3a44'), 40);
    dcylZ(g, L / 2 * 0.86, 1, 0, 0, H + 0.5, M(C.zinc, 'steel'), 40);
  } else if (p.mat === 'steel' || p.mat === 'alu') {
    // a metal box (Material steel / aluminium, spec r8 §2.2): a bare metal finish, no tape and no label
    box(g, L, W, H, 0, 0, H / 2, M(it.color, p.mat)).userData.own = 1;
  } else {
    box(g, L, W, H, 0, 0, H / 2, M(it.color, 'card')).userData.own = 1;
    // packing tape over the top flaps and down both ends, the flap seam, and a shipping label on the side
    const tw = Math.min(48, W * 0.36), tape = M(C.tape, { roughness: 0.38, metalness: 0 });
    dbox(g, L + 0.6, tw, 0.8, 0, 0, H + 0.4, tape);
    for (const s of [-1, 1]) dbox(g, 0.8, tw, H * 0.3, s * (L / 2 + 0.4), 0, H * 0.85, tape);
    dbox(g, L * 0.98, 0.6, 0.6, 0, 0, H + 0.85, M('#7a5a37', 'card'));
    if (L > 60 && H > 40) {
      const lw = L * 0.34, lh = H * 0.3;
      dbox(g, lw, 0.6, lh, -L * 0.22, -(W / 2 + 0.3), H * 0.45, M('#f4f2ec', 'card'));
      for (let k = 0; k < 3; k++) dbox(g, lw * (k ? 0.55 : 0.8), 0.7, Math.max(0.6, lh * 0.07), -L * 0.22 - lw * (k ? 0.12 : 0.05), -(W / 2 + 0.35), H * 0.45 + lh * (0.28 - k * 0.2), M('#3a3a3a', 'black'));
    }
  }
  // a defective product (q NG) carries a red label on top and on its side, for the eye and for the camera
  if (p.q === 'NG') {
    const red = M('#e5484d', { roughness: 0.5 }), s = Math.min(L, p.shape === 'cyl' ? L : W) * 0.42;
    dbox(g, s, s, 1.2, p.shape === 'cyl' ? 0 : L * 0.18, 0, H + 1.4, red);
    dbox(g, Math.min(L * 0.3, 40), 1.2, Math.min(H * 0.4, 30), p.shape === 'cyl' ? 0 : L * 0.2, -(p.shape === 'cyl' ? L / 2 : W / 2) - 0.8, H * 0.55, red);
  }
  return { g, mounts: {}, mov: {} };
}
