// 3D model of a product (box or cylinder) carried by the line.
import * as THREE from 'three';
import { C, M, box, cylZ, dbox, dcylZ } from '../parts.js';

export function buildProduct(it) {
  const p = it.p, g = new THREE.Group(), L = +p.L, W = +p.W, H = +p.H;
  if (p.shape === 'cyl') {
    cylZ(g, L / 2, H, 0, 0, H / 2, M(it.color, { roughness: 0.32, metalness: 0.6 }), 36).userData.own = 1;
    dcylZ(g, L / 2 + 0.3, H * 0.5, 0, 0, H * 0.45, M('#2f3a44'), 40);
    dcylZ(g, L / 2 * 0.86, 1, 0, 0, H + 0.5, M(C.zinc, 'steel'), 40);
  } else {
    box(g, L, W, H, 0, 0, H / 2, M(it.color, 'card')).userData.own = 1;
    const tw = Math.min(48, W * 0.36), tape = M('#d4c095', { roughness: 0.45, metalness: 0 });
    dbox(g, L + 0.6, tw, 0.8, 0, 0, H + 0.4, tape);
    for (const s of [-1, 1]) dbox(g, 0.8, tw, H * 0.3, s * (L / 2 + 0.4), 0, H * 0.85, tape);
  }
  return { g, mounts: {}, mov: {} };
}
