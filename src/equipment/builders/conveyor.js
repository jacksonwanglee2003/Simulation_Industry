// 3D model of a belt conveyor.
import * as THREE from 'three';
import { ALL4, C, M, beltTexture, box, brushed, cylY, dbox, dcylX, dcylY, dcylZ, deco, slots } from '../parts.js';
import { drumR } from '../drive-geo.js';

// Turns every roller of a roller conveyor to angle a (radians), as the belt would carry a product.
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _y = new THREE.Vector3(0, 1, 0);
export function setRollers(rm, a) {
  const u = rm.userData; _q.setFromAxisAngle(_y, a);
  for (let i = 0; i < u.n; i++) { _p.set(u.x0 + i * u.pitch, 0, u.z); rm.setMatrixAt(i, _m.compose(_p, _q, _s)); }
  rm.instanceMatrix.needsUpdate = true;
}

// Each builder returns { g (root group), mounts:{name:Group}, mov:{...} }. Origin = bottom centre.
// The order and size of the pickable meshes is part of the file format (mates store mesh indices), so
// new detail is only ever added with deco().
// Drive 'motor' (round 9): the attached motor and gearboxes drive it, so its own gear motor is not drawn and the
// head drum (discharge end) has the Drive drum diameter, its axis where the chain's output meets it (drive-geo.js
// drivePoint). Drive 'set' (every conveyor before round 9): the model as it always was.
export function buildConveyor(it) {
  const p = it.p, g = new THREE.Group(), L = +p.L, W = +p.W, H = +p.H, roller = p.style === 'roller', byMotor = p.drive === 'motor';
  // powder-coated side frames in the item colour, galvanised legs, polished rollers (Open Industry Project palette)
  const frame = M(it.color, 'powder'), legs = M(C.steel, 'galv'), dark = M(C.black, 'black'), steel = M(C.roller, 'roller');
  const tex = beltTexture();
  tex.repeat.set((p.dir < 0 ? -1 : 1) * L / 100, Math.max(1, Math.round(W / 160)));
  // The belt mesh is the conveying surface either way. On a roller conveyor it draws nothing but stays pickable,
  // so mates and drops still find the top of the rollers.
  const beltMat = roller ? new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })
    : new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88, metalness: 0 });
  const belt = box(g, L, W, 12, 0, 0, H - 6, beltMat); belt.userData.own = 1; belt.userData.belt = 1;
  if (roller) belt.castShadow = belt.receiveShadow = false;
  // side rails (powder-coated profiles)
  for (const s of [-1, 1]) box(g, L, 30, 70, 0, s * (W / 2 + 15), H - 20, frame);
  // end rollers (driven by a motor: the head drum at the discharge end)
  const sd = p.dir < 0 ? -1 : 1, rd = drumR(p);
  for (const s of [-1, 1]) {
    if (byMotor && s === sd) cylY(g, rd, W, s * (L / 2 - rd), 0, H - 6 - rd, steel);
    else cylY(g, 24, W, s * (L / 2 - 4), 0, H - 30, steel);
  }
  // legs
  const lx = L > 500 ? L / 2 - 90 : L / 4;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) box(g, 40, 40, H - 55, sx * lx, sy * (W / 2 + 15), (H - 55) / 2, legs);
    box(g, 40, W + 30, 30, sx * lx, 0, 160, legs);
    for (const sy of [-1, 1]) box(g, 70, 70, 10, sx * lx, sy * (W / 2 + 15), 5, dark);
  }
  if (L > 500) for (const sy of [-1, 1]) box(g, 2 * lx, 30, 30, 0, sy * (W / 2 + 15), 160, legs);
  // gear motor at the discharge end: motor outside, gearbox against the frame
  const ex = sd * (L / 2 - 50), yo = -(W / 2 + 30), mz = H - 45;
  if (!byMotor) {
    cylY(g, 42, 130, ex, yo - 60 - 65, mz, M(C.motor, { roughness: 0.42, metalness: 0.3 }));
    box(g, 90, 60, 90, ex, yo - 30, mz, M(C.gear, { roughness: 0.45, metalness: 0.3 }));
  }

  // --- rollers (roller conveyor): one instanced mesh, turned by world.update as the line runs ---
  let rollers = null;
  if (roller) {
    const R = 24, pitch = 75, n = Math.max(2, Math.floor((L - 30) / pitch) + 1), x0 = -((n - 1) * pitch) / 2;
    const rt = brushed().clone(); rt.center.set(0.5, 0.5); rt.rotation = Math.PI / 2; rt.repeat.set(1, 3); rt.needsUpdate = true;
    const rm = new THREE.MeshStandardMaterial({ color: C.roller, roughness: 0.34, metalness: 0.8, map: rt });
    const geo = new THREE.CylinderGeometry(R, R, W - 6, 24);
    rollers = deco(new THREE.InstancedMesh(geo, rm, n), true); rollers.receiveShadow = true;
    rollers.userData.n = n; rollers.userData.x0 = x0; rollers.userData.pitch = pitch; rollers.userData.R = R; rollers.userData.z = H - R; rollers.userData.dir = p.dir < 0 ? -1 : 1;
    setRollers(rollers, 0); g.add(rollers);
    // axle ends in the side frames
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) dcylY(g, 6, 3, x0 + i * pitch, s * (W / 2 + 31.5), H - R, M(C.bolt, 'bolt'), 6);
  }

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
  if (!byMotor) {
    for (let k = 1; k <= 6; k++) dcylY(g, 45, 4, ex, my0 - k * 16, mz, M(C.motor), 32);
    dcylY(g, 41, 24, ex, my1 - 12, mz, M(C.black, 'black'), 32);
    for (let k = -2; k <= 2; k++) dbox(g, 62 - Math.abs(k) * 10, 1.2, 3, ex, my1 - 24.6, mz + k * 12, M('#0c0d0f', 'black'));
    dbox(g, 48, 56, 30, ex, my0 - 52, mz + 42 + 13, M(C.motor));
    dcylX(g, 6, 12, ex + sd * 30, my0 - 52, mz + 42 + 13, M(C.dark, 'black'), 12);
    dbox(g, 100, 6, 100, ex, yo - 60 - 3, mz, M(C.gear));
    // nameplate on the gearbox
    dbox(g, 40, 1, 22, ex, yo - 60.6 - 6, mz + 20, M(C.label, 'alu'));
  }
  // white sheet-steel guard on top of each side frame, and bright bolt heads along the frames
  for (const s of [-1, 1]) {
    dbox(g, L - 4, 3, 24, 0, s * (W / 2 + 15), H + 15 + 12, M(C.guard, 'sheet'));
    dbox(g, L - 4, 12, 3, 0, s * (W / 2 + 21), H + 15 + 1.5, M(C.guard, 'sheet'));
    const nb = Math.min(40, Math.max(2, Math.round(L / 250)));
    for (let k = 0; k < nb; k++) dcylY(g, 5, 3, -L / 2 + (k + 0.5) * L / nb, s * (W / 2 + 31.5), H - 4, M(C.bolt, 'bolt'), 6);
  }
  const belt0 = new THREE.Group(); belt0.position.set(0, 0, H); g.add(belt0);
  return { g, mounts: { belt: belt0 }, mov: roller ? { rollers } : { tex } };
}
