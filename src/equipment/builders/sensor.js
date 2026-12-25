// 3D models of the line's sensors and actuators: the photo eye (an emitter, a reflector and the beam between
// them) and the reject pusher (a pneumatic cylinder with a paddle that pushes along local +Y).
import * as THREE from 'three';
import { C, M, box, cylY, dbox, dcylY, dcylZ, deco } from '../parts.js';

// Beam colours: clear (nothing in the beam) and blocked (a product breaks it).
export const BEAM = { clear: 0x2bd46a, blocked: 0xff3b30 };

// Photo eye. Origin: the surface it stands on (a belt, the floor); the beam runs from -L/2 to +L/2 along local Y
// (or X) at height h. The emitter sits past the -L/2 end, the reflector past the +L/2 end.
export function buildSensor(it) {
  const p = it.p, g = new THREE.Group(), L = +p.L, h = +p.h;
  const b = new THREE.Group(); g.add(b);
  if (p.dir === 'x') b.rotation.z = -Math.PI / 2; // local Y of the model onto X
  const body = M(it.color, { roughness: 0.45, metalness: 0.2 }), dark = M(C.black, 'black');
  // emitter / receiver housing and the reflector, each on a bracket down to the surface (so its bottom face, which a
  // SmartMate puts on the belt, is the origin)
  box(b, 26, 28, h + 23, 0, -L / 2 - 16, (h + 23) / 2, body).userData.own = 1;
  box(b, 24, 6, h + 20, 0, L / 2 + 5, (h + 20) / 2, M(C.zinc, 'alu'));
  // details: lens, LED, cable gland, brackets down to the surface
  dcylY(b, 7, 3, 0, -L / 2 - 1.5, h, M('#1d2833', { metalness: 0.3, roughness: 0.06 }), 20);
  dbox(b, 6, 1, 4, 7, -L / 2 - 2, h + 17, M('#30d158', { emissive: '#30d158', emissiveIntensity: 0.6 }));
  dcylZ(b, 4, 10, 0, -L / 2 - 16, h - 28, dark, 12);
  dbox(b, 20, 3, 40, 0, L / 2 + 1.5, h, M('#d33', { roughness: 0.3 })); // red reflector face
  dbox(b, 27, 29, 2, 0, -L / 2 - 16, h - 24, M(C.black, 'black'));    // housing / bracket joint
  // the beam: a thin glowing rod, never picked
  const mat = new THREE.MeshBasicMaterial({ color: BEAM.clear, transparent: true, opacity: 0.85, toneMapped: false, depthWrite: false });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, L, 8), mat);
  beam.position.set(0, 0, h); deco(beam); beam.userData.nopick = 1; beam.raycast = () => { };
  b.add(beam);
  beam.visible = !!+p.show;
  return { g, mounts: {}, mov: { beam } };
}

// Beam ends in the sensor's own frame: [a, b] as [x, y, z].
export function beamEnds(p) {
  const L = +p.L, h = +p.h;
  return p.dir === 'x' ? [[-L / 2, 0, h], [L / 2, 0, h]] : [[0, -L / 2, h], [0, L / 2, h]];
}

// Reject pusher. Origin: the surface it stands on; the paddle face is at y = 0 when retracted and moves to y = S.
// The paddle's bottom is 5 mm above H (H: paddle above the origin, the belt height when it stands on the floor).
export function buildPusher(it) {
  const p = it.p, g = new THREE.Group(), S = +p.S, Wp = +p.Wp, Hp = +p.Hp, H = +p.H;
  const zc = H + 5 + Hp / 2, alu = M(it.color, 'alu'), dark = M(C.black, 'black'), steel = M(C.steel, 'steel');
  const bl = Math.max(80, S + 50), y1 = -30, y0 = y1 - bl; // barrel from y0 to y1
  box(g, 64, Math.min(bl, 120), 5, 0, y0 + Math.min(bl, 120) / 2, 2.5, M(C.zinc, 'alu')).userData.own = 1; // mounting foot (its bottom is the origin)
  cylY(g, 24, bl, 0, (y0 + y1) / 2, zc, alu, 32);                              // cylinder barrel
  box(g, 60, 20, 60, 0, y0 - 10, zc, dark);                                    // rear cap and mounting block
  box(g, 56, 14, 56, 0, y1 + 7, zc, dark);                                     // front head
  if (H > 30) box(g, 50, 50, Math.max(1, zc - 30), 0, y0 + 40, (zc - 30) / 2, M(C.zinc, 'alu')); // stand
  // details: ports, tie rods
  for (const yy of [y0 + 18, y1 - 14]) dcylZ(g, 4, 10, 18, yy, zc + 22, M(C.zinc, 'steel'), 12);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) dcylY(g, 2.5, bl, sx * 22, (y0 + y1) / 2, zc + sz * 22, steel, 8);
  // the moving rod and paddle
  const rod = new THREE.Group(); rod.name = 'rod'; g.add(rod);
  box(rod, Wp, 8, Hp, 0, -4, zc, M('#e8eaed', { roughness: 0.4, metalness: 0.1 }));   // paddle
  dcylY(rod, 9, bl, 0, -8 - bl / 2, zc, steel, 20);                                      // piston rod
  dbox(rod, Wp - 10, 1.5, Hp - 10, 0, 0.75, zc, M('#2c3035', { roughness: 0.9 }));       // rubber face
  return { g, mounts: { rod }, mov: { rod } };
}
