// 3D model of a belt conveyor.
import * as THREE from 'three';
import { ALL4, C, M, beltTexture, box, cylY, dbox, dcylX, dcylY, dcylZ, slots } from '../parts.js';

// Each builder returns { g (root group), mounts:{name:Group}, mov:{...} }. Origin = bottom centre.
// The order and size of the pickable meshes is part of the file format (mates store mesh indices), so
// new detail is only ever added with deco().
export function buildConveyor(it) {
  const p = it.p, g = new THREE.Group(), L = +p.L, W = +p.W, H = +p.H;
  const frame = M(it.color, 'alu'), dark = M(C.black, 'black'), steel = M(C.steel, 'steel');
  const tex = beltTexture();
  tex.repeat.set((p.dir < 0 ? -1 : 1) * L / 100, Math.max(1, Math.round(W / 160)));
  const beltMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82, metalness: 0 });
  const belt = box(g, L, W, 12, 0, 0, H - 6, beltMat); belt.userData.own = 1; belt.userData.belt = 1;
  // side rails (aluminium profiles)
  for (const s of [-1, 1]) box(g, L, 30, 70, 0, s * (W / 2 + 15), H - 20, frame);
  // end rollers
  for (const s of [-1, 1]) cylY(g, 24, W, s * (L / 2 - 4), 0, H - 30, steel);
  // legs
  const lx = L > 500 ? L / 2 - 90 : L / 4;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) box(g, 40, 40, H - 55, sx * lx, sy * (W / 2 + 15), (H - 55) / 2, frame);
    box(g, 40, W + 30, 30, sx * lx, 0, 160, frame);
    for (const sy of [-1, 1]) box(g, 70, 70, 10, sx * lx, sy * (W / 2 + 15), 5, dark);
  }
  if (L > 500) for (const sy of [-1, 1]) box(g, 2 * lx, 30, 30, 0, sy * (W / 2 + 15), 160, frame);
  // gear motor at the discharge end: motor outside, gearbox against the frame
  const sd = p.dir < 0 ? -1 : 1, ex = sd * (L / 2 - 50), yo = -(W / 2 + 30), mz = H - 45;
  cylY(g, 42, 130, ex, yo - 60 - 65, mz, M(C.motor));
  box(g, 90, 60, 90, ex, yo - 30, mz, M(C.gear));

  // --- details ---
  for (const s of [-1, 1]) {
    const y = s * (W / 2 + 15);
    slots(g, L, 30, 70, 0, y, H - 20, 'x', [['y', s]], 7);
    // second groove lower on the profile
    dbox(g, L - 6, 1.2, 7, 0, s * (W / 2 + 30 + 0.2), H - 42, M(C.slot, 'black'));
    // roller bearing blocks and axle caps at both ends
    for (const e of [-1, 1]) {
      dbox(g, 46, 12, 40, e * (L / 2 - 8), s * (W / 2 + 36), H - 30, dark);
      dcylY(g, 9, 4, e * (L / 2 - 8), s * (W / 2 + 44), H - 30, steel, 6);
    }
    // end plates closing the rail profile
    for (const e of [-1, 1]) dbox(g, 3, 30, 70, e * (L / 2 + 1.5), y, H - 20, dark);
  }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    slots(g, 40, 40, H - 55, sx * lx, sy * (W / 2 + 15), (H - 55) / 2, 'z', ALL4('z'), 6);
    // levelling foot boss
    dcylZ(g, 24, 12, sx * lx, sy * (W / 2 + 15), 16, M(C.zinc, 'steel'), 6);
  }
  // motor cooling fins, fan cover and terminal box
  const my0 = yo - 60, my1 = yo - 190;
  for (let k = 1; k <= 6; k++) dcylY(g, 45, 4, ex, my0 - k * 16, mz, M(C.motor), 32);
  dcylY(g, 41, 24, ex, my1 - 12, mz, M(C.black, 'black'), 32);
  for (let k = -2; k <= 2; k++) dbox(g, 62 - Math.abs(k) * 10, 1.2, 3, ex, my1 - 24.6, mz + k * 12, M('#0c0d0f', 'black'));
  dbox(g, 48, 56, 30, ex, my0 - 52, mz + 42 + 13, M(C.motor));
  dcylX(g, 6, 12, ex + sd * 30, my0 - 52, mz + 42 + 13, M(C.dark, 'black'), 12);
  dbox(g, 100, 6, 100, ex, yo - 60 - 3, mz, M(C.gear));
  // nameplate on the gearbox
  dbox(g, 40, 1, 22, ex, yo - 60.6 - 6, mz + 20, M(C.label, 'alu'));
  const belt0 = new THREE.Group(); belt0.position.set(0, 0, H); g.add(belt0);
  return { g, mounts: { belt: belt0 }, mov: { tex } };
}
