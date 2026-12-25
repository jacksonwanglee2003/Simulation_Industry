// 3D models of the vision parts: camera and ring light.
import * as THREE from 'three';
import { C, M, box, cylZ, dbox, dcylY, dcylZ, deco } from '../parts.js';

// Field of view colours: at rest, and for 0.2 s after the camera fires (whole product seen OK, NG, or a missed image).
export const FOVC = { line: 0x5aa2ff, plane: 0x4c9aff, ok: 0x30d158, ng: 0xff3b30, miss: 0xffa31a };

export function buildCamera(it) {
  const p = it.p, g = new THREE.Group();
  box(g, 50, 50, 55, 0, 0, -27.5, M(it.color, { roughness: 0.5, metalness: 0.35 })).userData.own = 1;
  box(g, 40, 6, 20, 0, -28, -27.5, M(C.label, 'alu'));
  cylZ(g, 17, 45, 0, 0, -55 - 22.5, M(C.black, 'black'), 32);
  cylZ(g, 13, 2, 0, 0, -101, M('#1d2833', { metalness: 0.3, roughness: 0.06 }), 32);
  // details: cooling ribs, connectors, focus ring
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) dbox(g, 2.5, 42, 3, s * 26, 0, -10 - k * 11, M(it.color, { roughness: 0.5, metalness: 0.35 }));
  for (const x of [-10, 10]) dcylY(g, x < 0 ? 6 : 5, 12, x, 31, -14, M(C.zinc, 'steel'), 16);
  dcylZ(g, 18.5, 9, 0, 0, -66, M('#111315', { roughness: 0.75, metalness: 0.1 }), 40);
  for (let k = 0; k < 3; k++) dcylZ(g, 18.8, 1.2, 0, 0, -63 - k * 3, M('#2a2d31', 'black'), 40);
  dcylZ(g, 14, 1.5, 0, 0, -99.6, M(C.zinc, 'steel'), 32);
  const fov = new THREE.Group(); fov.userData.fov = 1; g.add(fov);
  const z0 = -100, z1 = -100 - (+p.wd), hw = +p.fw / 2, hh = +p.fh / 2;
  const pts = [];
  for (const [x, y] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]) pts.push(0, 0, z0, x, y, z1);
  pts.push(-hw, -hh, z1, hw, -hh, z1, hw, -hh, z1, hw, hh, z1, hw, hh, z1, -hw, hh, z1, -hw, hh, z1, -hw, -hh, z1);
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const lm = new THREE.LineBasicMaterial({ color: FOVC.line, transparent: true, opacity: 0.8 });
  fov.add(new THREE.LineSegments(lg, lm));
  const pm = new THREE.MeshBasicMaterial({ color: FOVC.plane, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false });
  const pl = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, hh * 2), pm);
  pl.position.z = z1; fov.add(pl);
  fov.traverse(o => { o.userData.nopick = 1; });
  fov.visible = !!+p.show;
  return { g, mounts: {}, mov: { fov, fovMats: [lm, pm] } };
}


export function buildLight(it) {
  const p = it.p, g = new THREE.Group(), D = +p.D;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(D * 0.38, D * 0.12, 16, 48), M(it.color, { roughness: 0.45, metalness: 0.4 }));
  ring.position.z = -D * 0.12; ring.castShadow = true; ring.receiveShadow = true; ring.userData.own = 1; g.add(ring);
  // diffuser on the underside, glowing
  const dif = new THREE.Mesh(new THREE.RingGeometry(D * 0.29, D * 0.47, 64), new THREE.MeshStandardMaterial({ color: '#eef3f8', emissive: '#e8f0ff', emissiveIntensity: 1.1, roughness: 0.4, side: THREE.DoubleSide }));
  dif.position.z = -D * 0.215; deco(dif); g.add(dif);
  dcylZ(g, D * 0.04, D * 0.08, D * 0.38, 0, D * 0.02, M(C.black, 'black'), 16);
  return { g, mounts: {}, mov: {} };
}
