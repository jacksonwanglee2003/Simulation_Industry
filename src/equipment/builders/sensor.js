// 3D models of the line's sensors and actuators: a sensor of every kind (kinds.js SENSOR_KINDS: photoelectric,
// proximity, distance, light curtain, encoder, cylinder switch, limit switch) and the reject pusher (a pneumatic
// cylinder with a paddle that pushes along local +Y).
import * as THREE from 'three';
import { C, M, box, cylY, cylZ, dbox, dcylX, dcylY, dcylZ, deco, geo } from '../parts.js';
import { sBarrel, sDir, sKind } from '../kinds.js';

// Beam colours: clear (nothing in the beam) and blocked (a product breaks it).
export const BEAM = { clear: 0x2bd46a, blocked: 0xff3b30 };
// The housing LED of a sensor (r.mov.led) shows its output: the simulation swaps these two shared materials (made
// once here, never per frame).
export const LED_ON = new THREE.MeshStandardMaterial({ color: '#ffb020', emissive: '#ffb020', emissiveIntensity: 0.9, roughness: 0.4, metalness: 0 });
export const LED_OFF = new THREE.MeshStandardMaterial({ color: '#4a3a10', roughness: 0.5, metalness: 0 });
// the laser's red spot where its beam hits (r.mov.spot)
const SPOT = new THREE.MeshBasicMaterial({ color: 0xff2a1a, toneMapped: false });
const LASER_RED = 0xff2a1a;

// Rated sensing distance (mm) of a proximity sensor's zone, [flush, non-flush] by barrel size (IEC 60947-5-2 for
// inductive, steel Fe 360; capacitive typical); the same tables as src/simulation/sensors.js SN_IND / SN_CAP.
const SN = { ind: { 8: [1.5, 2.5], 12: [2, 4], 18: [5, 8], 30: [10, 15] }, cap: { 12: [4, 8], 18: [8, 12], 30: [15, 25] } };
// barrel length (mm, without the connector) by kind and barrel size
const BLEN = { ind: { 8: 40, 12: 50, 18: 60, 30: 65 }, cap: { 12: 55, 18: 70, 30: 80 }, ultra: { 18: 80, 30: 100 } };
const FACE = { ind: '#3a6ea5', cap: '#d9cfb4', ultra: '#d8d3c4' };
const TAN6 = Math.tan(6 * Math.PI / 180);

// a parameter as a number, its default when missing or not a number (an item of an older file, a kind switched)
const num = (v, d) => { const x = typeof v === 'string' && v.trim() === '' ? NaN : +v; return Number.isFinite(x) ? x : d; };
// what shows state (beam, zone, curtain lines): never picked, never in a mate, made per item (its colour changes)
const ghost = o => { deco(o); o.userData.nopick = 1; o.raycast = () => { }; return o; };
const beamMat = (opacity = 0.85, color = BEAM.clear) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, toneMapped: false, depthWrite: false, side: THREE.DoubleSide });
// a rod along Y from y0, len long, at height z (in the group it is added to)
function rod(g, r, len, y0, z, mat, seg = 8) {
  const m = ghost(new THREE.Mesh(new THREE.CylinderGeometry(r, r, Math.max(len, 0.1), seg), mat));
  m.position.set(0, y0 + Math.max(len, 0.1) / 2, z); g.add(m); return m;
}
const led = (g, x, y, z, sx, sy, sz) => { const m = dbox(g, sx, sy, sz, x, y, z, LED_OFF); return m; };

export function buildSensor(it) {
  const k = sKind(it.p);
  return k === 'retro' ? buildRetro(it) : KIND[k](it, k);
}

// What every model but the retro-reflective one starts from: the group, a sub-group built along local Y (turned
// −90° about Z for Beam direction 'x'), whether it looks down (dir 'z', kinds that may), and the shared materials.
function frame(it) {
  const p = it.p, g = new THREE.Group(), b = new THREE.Group(), dir = sDir(p); g.add(b);
  if (dir === 'x') b.rotation.z = -Math.PI / 2; // local Y of the model onto X
  return { p, g, b, down: dir === 'z', h: Math.max(0, num(p.h, 40)), off: Math.max(0, num(p.off, 55)), show: p.show == null ? true : !!+p.show,
    body: M(it.color, { roughness: 0.45, metalness: 0.2 }), dark: M(C.black, 'black'), glass: M('#1d2833', { metalness: 0.3, roughness: 0.06 }), zinc: M(C.zinc, 'alu') };
}

// Through-beam: emitter and receiver housings facing each other past ±L/2, the beam between them.
function buildThru(it) {
  const { g, b, body, dark, glass, h, show, p } = frame(it), L = Math.max(10, num(p.L, 400));
  box(b, 26, 28, h + 23, 0, -L / 2 - 16, (h + 23) / 2, body).userData.own = 1; // emitter (its bottom on the surface)
  box(b, 26, 28, h + 23, 0, L / 2 + 16, (h + 23) / 2, body);                  // receiver
  for (const s of [-1, 1]) {
    dcylY(b, 7, 3, 0, s * (L / 2 + 1.5), h, glass, 20);                       // lenses
    dcylY(b, 4, 10, 0, s * (L / 2 + 35), Math.max(6, h - 6), dark, 12);       // cable glands at the back
  }
  dbox(b, 6, 1, 4, 7, -L / 2 - 2, h + 17, M('#30d158', { emissive: '#30d158', emissiveIntensity: 0.6 })); // emitter power LED
  const l = led(b, -7, L / 2 + 2, h + 17, 6, 1, 4);                          // receiver output LED
  const beam = rod(b, 1.6, L, -L / 2, h, beamMat()); beam.visible = show;
  return { g, mounts: {}, mov: { beam, led: l } };
}

// Fibre-optic: an amplifier on a DIN-rail stub behind the −L/2 end, two M6 fibre heads facing each other at ±L/2 on
// small brackets, a fibre from each head to the amplifier.
function buildFiber(it) {
  const { g, b, dark, zinc, h, show, p } = frame(it), L = Math.max(10, num(p.L, 100)), steel = M(C.steel, 'steel');
  const yA = -L / 2 - 60, yF = yA + 35; // amplifier centre and front face
  box(b, 60, 35, 7.5, 0, yA, 3.75, zinc).userData.own = 1;                                     // DIN rail stub
  box(b, 10, 70, 32, 0, yA, 23.5, M(it.color, { roughness: 0.5, metalness: 0.1 }));             // amplifier
  dbox(b, 8, 26, 0.8, 0, yA + 8, 39.9, M('#101418', { metalness: 0.2, roughness: 0.1 }));       // display
  const l = led(b, 0, yA - 18, 40, 5, 4, 1);
  for (const s of [-1, 1]) {
    dcylY(b, 3, 15, 0, s * (L / 2 + 7.5), h, steel, 16);                                        // heads, faces at ±L/2
    dbox(b, 12, 3, Math.max(1, h - 3), 0, s * (L / 2 + 10), Math.max(1, h - 3) / 2, zinc);      // their brackets
  }
  const tube = pts => { const c = new THREE.CatmullRomCurve3(pts.map(q => new THREE.Vector3(...q)), false, 'catmullrom', 0.2);
    const m = deco(new THREE.Mesh(new THREE.TubeGeometry(c, 24, 1.1, 6), dark)); b.add(m); return m; };
  const zA = 23.5;
  tube([[0, -L / 2 - 15, h], [0, -L / 2 - 19, h], [0, (-L / 2 - 19 + yF) / 2, (h + zA) / 2], [0, yF - 1, zA]]);
  tube([[0, L / 2 + 15, h], [0, L / 2 + 20, h], [0, L / 2 + 24, Math.max(4, h / 2)], [-14, L / 2 + 18, 3], [-14, yF + 6, 3], [-3, yF - 4, 3], [0, yF - 6, 9]]);
  const beam = rod(b, 1.0, L, -L / 2, h, beamMat()); beam.visible = show;
  return { g, mounts: {}, mov: { beam, led: l } };
}

// Fork (slot) sensor: a U whose two arms hold emitter and receiver across the slot, the beam at h.
function buildFork(it) {
  const { g, b, body, dark, glass, h, show, p } = frame(it), gap = Math.max(2, num(p.gap, 50)), H = h + 15;
  box(b, 20, gap + 24, 10, 0, 0, 5, body).userData.own = 1;                 // base of the U on the surface
  for (const s of [-1, 1]) {
    box(b, 20, 12, H, 0, s * (gap / 2 + 6), H / 2, body);                    // arms
    dcylY(b, 2.5, 1, 0, s * (gap / 2 - 0.4), h, glass, 16);                  // lens dots on the inner faces
  }
  const l = led(b, 0, gap / 2 + 6, H + 0.5, 5, 4, 1);
  dcylY(b, 4, 10, 0, -gap / 2 - 17, 5, dark, 12);                            // cable gland
  const beam = rod(b, 1.2, gap, -gap / 2, h, beamMat()); beam.visible = show;
  return { g, mounts: {}, mov: { beam, led: l } };
}

// One-sided kinds (diffuse, colour, inductive, capacitive, ultrasonic, laser). The head is built in its lens frame:
// origin on the lens (0, −off, h), +Y the sensing direction (−Z when looking down; then +Z of the head is world +Y).
// head: d0 = where the bracket holds it (mm behind the lens), hw / hz = half its size across / in its own Z, T = the
// bracket's thickness, build(f, frame) → mov. Across or along: an L plate from the surface (the picked "own" face)
// behind the head; looking down: a post that stands off beside the lens and an arm over to the head.
function oneSided(it, head) {
  const F = frame(it), { b, down, h, off, zinc } = F, W = Math.max(18, 2 * head.hw + 4), T = head.T;
  if (!down) {
    const y = -off - head.d0, top = Math.max(4, h + head.hz);
    box(b, W, T, top, 0, y, top / 2, zinc).userData.own = 1;
    dbox(b, W, 22, 3, 0, y - T / 2 - 11, 1.5, zinc);                         // the L's foot on the surface
  } else {
    const ya = head.hz + 4, yp = -Math.max(off, head.hz + 12), top = h + head.d0 + T / 2;
    box(b, 20, 20, top, 0, yp, top / 2, zinc).userData.own = 1;              // post beside the lens
    dbox(b, W, ya - yp + 10, T, 0, (ya + yp - 10) / 2, h + head.d0, zinc);  // arm over to the head
  }
  const f = new THREE.Group(); b.add(f);
  if (down) { f.position.set(0, 0, h); f.rotation.x = -Math.PI / 2; } else f.position.set(0, -off, h);
  return { g: F.g, mounts: {}, mov: head.build(f, F) };
}

// Diffuse (background suppression) and colour sensor: a compact housing, lens face on the lens frame's origin.
const buildPhoto = (it, k) => oneSided(it, { d0: 36.5, hw: 8, hz: 22, T: 3, build(f, { body, dark, glass, p, show, down, h }) {
  box(f, 16, 35, 44, 0, -18.5, 0, body);
  if (k === 'color') { dcylY(f, 8, 0.6, 0, -0.7, 0, M('#f4f4f2', { roughness: 0.4 }), 24); dcylY(f, 5, 1, 0, -0.5, 0, glass, 20); } // white lens ring
  else for (const z of [7, -7]) dcylY(f, 4.5, 1, 0, -0.5, z, glass, 20);   // emitter and receiver lenses
  const l = led(f, 0, -30, 22.5, 5, 4, 1);
  dcylZ(f, 2.5, 2, 0, -14, 22.5, dark, 12);                                   // teach / sensitivity button
  dcylZ(f, 5, 10, 0, -26, -27, dark, 12);                                     // M8 connector under the housing
  const Sn = Math.max(1, num(p.Sn, k === 'color' ? 20 : 150)), len = down ? Math.min(Sn, h) : Sn;
  const beam = rod(f, k === 'color' ? 2 : 1.2, len, 0, 0, beamMat()); beam.visible = show;
  return { beam, led: l };
} });

// Proximity (inductive, capacitive) and ultrasonic: a threaded barrel with two hex nuts on the bracket, the sensing
// face on the lens frame's origin (non-flush: a face cap 0.4·M long, 0.9·M wide), an LED ring and an M12 connector at
// the rear. Zone: proximity a translucent cylinder as long as the rated Sn; ultrasonic an open cone ±6° from the
// near to the far end of its measuring range.
function buildBarrel(it, k) {
  const p = it.p, Mb = sBarrel(p), R = Mb / 2, len = BLEN[k][Mb] || 60, nf = k !== 'ultra' && p.face === 'nonflush';
  const capL = nf ? 0.4 * Mb : 0, d0 = capL + (len - capL) * 0.45, nut = Mb <= 12 ? 4 : 5, T = 3;
  return oneSided(it, { d0, hw: 0.8 * Mb, hz: 0.8 * Mb, T, build(f, { dark, show, down, h }) {
    const steel = M(C.steel, 'steel'), face = M(FACE[k], { roughness: k === 'ultra' ? 0.95 : 0.5, metalness: 0 });
    cylY(f, R, len - capL, 0, -capL - (len - capL) / 2, 0, steel, 32);
    if (nf) dcylY(f, 0.45 * Mb, capL, 0, -capL / 2, 0, face, 28); else dcylY(f, R + 0.2, 2, 0, -1, 0, face, 28);
    for (const s of [-1, 1]) dcylY(f, 0.8 * Mb, nut, 0, -(d0 + s * (T / 2 + nut / 2 + 0.2)), 0, steel, 6); // hex nuts
    const l = dcylY(f, R + 0.4, 3, 0, -(len - 2), 0, LED_OFF, 24);                                       // LED ring
    dcylY(f, Math.min(7.5, R + 2), 14, 0, -(len + 7), 0, dark, 16);                                       // connector
    let beam;
    if (k === 'ultra') {
      const n = Math.max(0, num(p.rMin, 30)), far0 = Math.max(n + 1, num(p.rMax, 300)), far = down ? Math.max(n + 1, Math.min(far0, h)) : far0;
      beam = ghost(new THREE.Mesh(new THREE.CylinderGeometry(Math.max(0.5, far * TAN6), Math.max(0.5, n * TAN6), far - n, 16, 1, true), beamMat(0.15)));
      beam.position.y = (n + far) / 2;
    } else {
      const sn = (SN[k][Mb] || SN[k][18])[nf ? 1 : 0];
      beam = ghost(new THREE.Mesh(new THREE.CylinderGeometry(R, R, sn, 24), beamMat(0.25)));
      beam.position.y = sn / 2;
    }
    f.add(beam); beam.visible = show;
    return { beam, led: l };
  } });
}

// Laser distance / displacement: a housing with a red-tinted emitter window and a receiver window, the red beam (a
// rod of length 1 scaled along the lens frame's Y: scale.y = its length) and the red spot where it hits (r.mov.spot,
// moved along the lens frame's Y to the measured distance).
const buildLaser = it => oneSided(it, { d0: 46.5, hw: 10, hz: 27.5, T: 3, build(f, { body, dark, p, show, down, h }) {
  box(f, 20, 44, 55, 0, -23, 0, body);
  dbox(f, 12, 1, 12, 0, -0.5, 0, M('#8a1c1c', { metalness: 0.3, roughness: 0.06 }));   // emitter window
  dbox(f, 14, 1, 14, 0, -0.5, -18, M('#1d2833', { metalness: 0.3, roughness: 0.06 }));  // receiver window
  const l = led(f, 5, -36, 28, 4, 4, 1);
  dbox(f, 8, 6, 1, -4, -20, 28, M('#101418', { metalness: 0.2, roughness: 0.1 }));      // display
  dcylZ(f, 5, 10, 0, -34, -32.5, dark, 12);                                              // connector
  const n = Math.max(0, num(p.rMin, 50)), far = Math.max(1, num(p.rMax, 300)), len = Math.max(0.1, down ? Math.min(far, h) : far);
  const beam = ghost(new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 1, 8), beamMat(0.9, LASER_RED)));
  beam.scale.y = len; beam.position.y = len / 2; f.add(beam); beam.visible = show;
  const spot = ghost(new THREE.Mesh(geo('sensorSpot', () => new THREE.CylinderGeometry(2.5, 2.5, 0.6, 20)), SPOT));
  spot.position.y = len - 0.4; f.add(spot); spot.visible = show && down && h >= n && h <= far;
  return { beam, led: l, spot };
} });

// Light curtain: two bars at ±(L/2 + 15) from h − 20 to h + Hc + 20 with a dark front strip, every beam in one
// LineSegments (h, h + pitch, ... up to h + Hc, at most 400).
function buildCurtain(it) {
  const { g, b, body, dark, zinc, glass, h, show, p } = frame(it), L = Math.max(10, num(p.L, 400)), Hc = Math.max(10, num(p.Hc, 300));
  const pitch = Math.max(1, num(p.pitch, 10)), n = Math.min(400, Math.floor(Hc / pitch + 1e-9) + 1), z0 = h - 20, z1 = h + Hc + 20;
  let l;
  for (const s of [-1, 1]) {
    const y = s * (L / 2 + 15), fy = z0 >= 4 ? y : s * (L / 2 + 50);
    const foot = box(b, 50, 40, 4, 0, fy, 2, zinc); if (s < 0) foot.userData.own = 1;   // foot plate on the surface
    if (z0 > 4) dbox(b, 20, 20, z0 - 4, 0, y, 4 + (z0 - 4) / 2, zinc);                   // stand up to the bar
    box(b, 30, 30, z1 - z0, 0, y, (z0 + z1) / 2, body);                                     // bar
    dbox(b, 14, 1, Hc + 10, 0, s * (L / 2 - 0.4), h + Hc / 2, glass);                       // front strip
    for (const z of [z0 + 2, z1 - 2]) dbox(b, 32, 32, 6, 0, y, z, dark);                    // end caps
    if (s > 0) l = led(b, 0, y, z1 + 1.5, 6, 6, 1);
  }
  const pos = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) { const z = h + i * pitch; pos.set([0, -L / 2, z, 0, L / 2, z], i * 6); }
  const gm = new THREE.BufferGeometry(); gm.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const beam = ghost(new THREE.LineSegments(gm, new THREE.LineBasicMaterial({ color: BEAM.clear, transparent: true, opacity: 0.85, toneMapped: false, depthWrite: false })));
  b.add(beam); beam.visible = show;
  return { g, mounts: {}, mov: { beam, led: l } };
}

// Rotary encoder on a measuring wheel: the wheel (r = circumference / 2π, axis along local Y, touching the surface it
// stands on) turns in r.mov.wheel about its Y (userData.R: its radius); the Ø58 encoder on the wheel's axis; a swing
// arm from the hub to a pivot block (the picked "own" box) at x = −(r + 60).
function buildEncoder(it) {
  const p = it.p, g = new THREE.Group(), body = M(it.color, { roughness: 0.45, metalness: 0.2 }), dark = M(C.black, 'black');
  const steel = M(C.steel, 'steel'), zinc = M(C.zinc, 'alu'), r = Math.max(5, num(p.wheel, 200) / (2 * Math.PI)), xP = -(r + 60);
  box(g, 40, 40, 40, xP, -16, 20, zinc).userData.own = 1;                                    // pivot block
  const ax = -xP, az = r - 36, aL = Math.hypot(ax, az);
  box(g, aL, 5, 14, xP / 2, -16, (36 + r) / 2, zinc).rotation.y = -Math.atan2(az, ax);       // swing arm
  cylY(g, 29, 45, 0, -41, r, body, 32);                                                     // encoder Ø58 × 45
  dcylY(g, 5, 12, 0, -69.5, r, dark, 12);                                                    // cable gland
  const wheel = new THREE.Group(); wheel.position.set(0, 0, r); wheel.userData.R = r; wheel.userData.axis = 'y'; g.add(wheel);
  cylY(wheel, r, 25, 0, 0, 0, M('#2a2d31', 'rubber'), 40);                                   // rubber tread
  dcylY(wheel, r * 0.45, 27, 0, 0, 0, steel, 24);                                            // hub
  dbox(wheel, 3, 1, r * 0.45, 0, 13, r * 0.7, M('#e8eaed', { roughness: 0.5 }));             // a mark that shows it turn
  return { g, mounts: {}, mov: { wheel } };
}

// Cylinder position switch: a small dark body in the cylinder's slot, its LED, the cable trailing −X.
function buildCylsw(it) {
  const g = new THREE.Group(), dark = M(C.black, 'black');
  box(g, 22, 4, 4.5, 0, 0, 2.25, M(it.color, { roughness: 0.5, metalness: 0.1 })).userData.own = 1;
  const l = led(g, 6, 0, 4.8, 3, 2.5, 0.6);
  dcylZ(g, 1.2, 0.8, -6, 0, 4.9, M(C.steel, 'steel'), 10);                                   // fixing screw
  dcylX(g, 1.4, 60, -41, 0, 2.25, dark, 8);                                                  // cable
  return { g, mounts: {}, mov: { led: l } };
}

// Limit switch with a roller lever: housing on the surface, a dark head with the lever's pivot, the lever (r.mov.lever,
// turned about its X by userData.turn, rad, while pressed) to a roller whose front is at y = −off, height h.
function buildLimit(it) {
  const { g, b, dark, h, off, show } = frame(it), yR = -off - 8.75, yF = -off - 38.75, yC = yF - 21, yP = yF + 2, zP = 79;
  box(b, 40, 42, 70, 0, yC, 35, M(it.color, { roughness: 0.4, metalness: 0.45 })).userData.own = 1; // housing
  box(b, 40, 42, 18, 0, yC, zP, dark);                                                         // head
  dcylX(b, 6, 46, 0, yP - 4, zP, M(C.steel, 'steel'), 16);                                     // pivot shaft
  const l = led(b, 12, yC, 88.5, 5, 4, 1);
  dcylY(b, 5, 10, 0, yC - 26, 12, dark, 12);                                                    // cable gland
  const lever = new THREE.Group(); lever.position.set(0, yP, zP); b.add(lever);
  const dy = yR - yP, dz = h - zP, ll = Math.max(1, Math.hypot(dy, dz));
  box(lever, 4, ll, 6, 0, dy / 2, dz / 2, M(C.steel, 'steel')).rotation.x = Math.atan2(dz, dy);
  cylZ(lever, 8.75, 7, 0, dy, dz, dark, 24);                                                     // roller
  dcylZ(lever, 3, 9, 0, dy, dz, M(C.steel, 'steel'), 12);                                        // roller axle
  lever.userData.turn = (dz > 0 ? 1 : -1) * 12 * Math.PI / 180;
  const beam = ghost(new THREE.Mesh(new THREE.BoxGeometry(16, 6, 16), beamMat(0.25))); beam.position.set(0, -off + 3, h); b.add(beam); beam.visible = show;
  return { g, mounts: {}, mov: { beam, led: l, lever } };
}

const KIND = { thru: buildThru, diffuse: buildPhoto, color: buildPhoto, fiber: buildFiber, fork: buildFork, ind: buildBarrel, cap: buildBarrel,
  ultra: buildBarrel, laser: buildLaser, curtain: buildCurtain, encoder: buildEncoder, cylsw: buildCylsw, limit: buildLimit };

// Photo eye (retro-reflective, the kind every sensor of an older file is). Origin: the surface it stands on (a belt,
// the floor); the beam runs from -L/2 to +L/2 along local Y (or X) at height h. The emitter sits past the -L/2 end,
// the reflector past the +L/2 end.
function buildRetro(it) {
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
