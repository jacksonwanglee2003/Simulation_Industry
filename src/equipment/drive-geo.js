// Geometry of the drive parts (round 9): the sizes the motor and gearbox models are drawn with, their shaft ports, the
// point where a drive chain meets a conveyor, linear axis or rotary table (drivePoint), and the snap of one part onto
// another (snapPose, seatPose). Pure: no THREE, no DOM, so Node tests use it as the app does.
//
// A port is { pos: [x, y, z], rot: [rx, ry, rz] } (degrees, ZYX as an item's rot) in the part's own frame, its +X
// along the shaft, pointing downstream: out of a motor's or gearbox's output, into a gearbox's input. Every model lies
// along X with its input / mounting face at x = 0 (motor body towards −X, shaft towards +X; gearbox body towards +X).
//
// The tables are typical catalogue values (IEC 60072 frames of IE3 TEFC motors, NEMA hybrid steppers, Neugart / Apex
// style planetaries, NMRV style worms, SEW R / K style helical and bevel-helical units). The speeds, torques and
// efficiencies are in src/equipment/drives.js; the frame of an AC motor (AC_FRAME_OF) and the planetary stages must
// agree with it.

const num = (v, d) => { const x = typeof v === 'string' && v.trim() === '' ? NaN : +v; return Number.isFinite(x) ? x : d; };
const near = (list, v) => { v = num(v, list[0]); let b = list[0]; for (const x of list) if (Math.abs(x - v) < Math.abs(b - v)) b = x; return b; };

// ---------------------------------------------------------------- dimensions
// IEC frames (mm): H shaft height, D × E shaft, AC body diameter over the fins, L shaft shoulder to fan cover end,
// P5 B5 flange outer Ø, P14 B14 face Ø, A × B foot hole spacing (A across, B along the shaft).
export const AC_FRAME = {
  63: { H: 63, D: 11, E: 23, AC: 125, L: 215, P5: 140, P14: 90, A: 100, B: 80 },
  71: { H: 71, D: 14, E: 30, AC: 140, L: 245, P5: 160, P14: 105, A: 112, B: 90 },
  80: { H: 80, D: 19, E: 40, AC: 160, L: 275, P5: 200, P14: 120, A: 125, B: 100 },
  '90S': { H: 90, D: 24, E: 50, AC: 180, L: 300, P5: 200, P14: 140, A: 140, B: 100 },
  '90L': { H: 90, D: 24, E: 50, AC: 180, L: 325, P5: 200, P14: 140, A: 140, B: 125 },
  '100L': { H: 100, D: 28, E: 60, AC: 200, L: 370, P5: 250, P14: 160, A: 160, B: 140 },
  '112M': { H: 112, D: 28, E: 60, AC: 225, L: 390, P5: 250, P14: 160, A: 190, B: 140 },
  '132S': { H: 132, D: 38, E: 80, AC: 265, L: 455, P5: 300, P14: 200, A: 216, B: 140 },
  '132M': { H: 132, D: 38, E: 80, AC: 265, L: 495, P5: 300, P14: 200, A: 216, B: 178 },
};
// The frame of an AC motor by poles and rated power (kW), as drives.js AC_TABLE gives it.
export const AC_POWERS = [0.18, 0.25, 0.37, 0.55, 0.75, 1.1, 1.5, 2.2, 3, 4, 5.5];
export const AC_FRAME_OF = {
  2: ['63', '63', '71', '71', '80', '80', '90S', '90L', '100L', '112M', '132S'],
  4: ['63', '71', '71', '80', '80', '90S', '90L', '100L', '100L', '112M', '132S'],
  6: ['71', '71', '80', '80', '90S', '90L', '100L', '112M', '132S', '132M', '132M'],
};
// the frame key of an AC motor's params (a power or pole count not in the table: the defaults 0.75 kW, 4 poles)
export function acFrame(p) {
  const poles = [2, 4, 6].includes(+p.poles) ? +p.poles : 4, i = AC_POWERS.indexOf(+p.P);
  return AC_FRAME_OF[poles][i < 0 ? AC_POWERS.indexOf(0.75) : i];
}
export const acDims = p => AC_FRAME[acFrame(p)];
// The shaft axis height of an AC motor by its mounting: on its feet (B3) the frame height H; on a flange (B5) or a face
// (B14) it is drawn standing on the lowest point of its flange / body.
export function acAxis(p) {
  const f = acDims(p), m = p.mnt;
  return m === 'B5' ? Math.max(f.P5, f.AC) / 2 : m === 'B14' ? f.AC / 2 : f.H;
}

// NEMA hybrid steppers: S square flange, L body length, Th holding torque (Nm), shaft d × E, pilot Ø, nc corner speed.
export const STEPPER = {
  '17S': { S: 42.3, L: 34, Th: 0.26, d: 5, E: 24, pilot: 22, nc: 300 },
  '17M': { S: 42.3, L: 40, Th: 0.42, d: 5, E: 24, pilot: 22, nc: 300 },
  '17L': { S: 42.3, L: 48, Th: 0.55, d: 5, E: 24, pilot: 22, nc: 300 },
  '23S': { S: 56.4, L: 56, Th: 1.26, d: 6.35, E: 21, pilot: 38.1, nc: 250 },
  '23L': { S: 56.4, L: 76, Th: 1.89, d: 8, E: 21, pilot: 38.1, nc: 250 },
  '34S': { S: 86, L: 80, Th: 4.5, d: 14, E: 32, pilot: 73, nc: 150 },
  '34L': { S: 86, L: 118, Th: 8.5, d: 14, E: 32, pilot: 73, nc: 150 },
};
export const stepDims = p => STEPPER[p.st] || STEPPER['23L'];

// Gearboxes. Planetary by flange size F: output shaft d × E. Worm by centre distance a: output shaft d × E (housing
// K = 2.4·a). Helical and bevel-helical by size: Hc shaft height, Lh × Wh × Hh housing, output shaft d × E.
export const PL = { 42: { d: 10, E: 25 }, 60: { d: 14, E: 30 }, 90: { d: 22, E: 36 }, 115: { d: 32, E: 58 }, 142: { d: 40, E: 82 } };
export const WORM = { 30: { d: 14, E: 30 }, 40: { d: 18, E: 40 }, 50: { d: 25, E: 50 }, 63: { d: 25, E: 50 }, 75: { d: 28, E: 60 }, 90: { d: 35, E: 80 }, 110: { d: 42, E: 80 } };
export const HEL = {
  1: { Hc: 75, Lh: 150, Wh: 110, Hh: 140, d: 20, E: 40 }, 2: { Hc: 100, Lh: 190, Wh: 135, Hh: 180, d: 25, E: 50 },
  3: { Hc: 115, Lh: 230, Wh: 160, Hh: 215, d: 35, E: 70 }, 4: { Hc: 130, Lh: 275, Wh: 190, Hh: 250, d: 40, E: 80 },
  5: { Hc: 165, Lh: 330, Wh: 230, Hh: 310, d: 50, E: 100 },
};
// the planetary stages for a ratio (as drives.js: i ≤ 10 one stage, ≤ 100 two, else three)
export const plStages = i => { i = num(i, 10); return i <= 10 ? 1 : i <= 100 ? 2 : 3; };
const GB_KINDS = ['pl', 'worm', 'helical', 'bevel'];
export const gbKind = p => GB_KINDS.includes(p.kind) ? p.kind : 'pl';
// Everything a gearbox model is drawn with, from its params.
export function gearDims(p) {
  const kind = gbKind(p);
  if (kind === 'pl') {
    const F = near([42, 60, 90, 115, 142], p.F), Lg = Math.round(1.25 * F * [1, 1.4, 1.8][plStages(p.ratio) - 1]);
    return { kind, F, Lg, za: F / 2, ...PL[F] };
  }
  if (kind === 'worm') {
    const a = near([30, 40, 50, 63, 75, 90, 110], p.a), K = 2.4 * a;
    return { kind, a, K, tf: 0.3 * a, zin: K / 2 + a, za: K / 2, ...WORM[a] };
  }
  const sz = near([1, 2, 3, 4, 5], p.sz), h = HEL[sz];
  return { kind, sz, tf: 0.12 * h.Lh, za: h.Hc, ...h };
}

// Servo (catalog.js servo, builders/mech.js buildServo): the frame nearest F, the built-in gearbox's length (as mech.js
// gearLen: 0 without one) and the body length (mech.js SERVO).
const SERVO_FRAMES = [40, 60, 80, 130], SERVO_L = { 40: 78, 60: 105, 80: 138, 130: 165 };
const servoGl = p => p.gb === 'pl' ? Math.round(1.25 * near(SERVO_FRAMES, p.F) * ([20, 50].includes(+p.ratio) ? 1.4 : 1)) : 0;

// ---------------------------------------------------------------- ports
const P = (pos, rot = [0, 0, 0]) => ({ pos, rot });
// { in?, out } of a motor, servo or gearbox; null for anything else.
export function ports(it) {
  const p = it.p || {};
  if (it.type === 'servo') { const F = near(SERVO_FRAMES, p.F); return { out: P([servoGl(p), 0, F / 2]) }; }
  if (it.type === 'motor') return { out: P([0, 0, p.kind === 'step' ? stepDims(p).S / 2 : acAxis(p)]) };
  if (it.type !== 'gearbox') return null;
  const g = gearDims(p);
  if (g.kind === 'pl') return { in: P([0, 0, g.za]), out: P([g.Lg, 0, g.za]) };
  if (g.kind === 'worm') return { in: P([0, 0, g.zin]), out: P([g.tf + g.K / 2, 0.375 * g.K, g.za], [0, 0, 90]) };
  if (g.kind === 'helical') return { in: P([0, 0, g.Hc]), out: P([g.tf + g.Lh, 0, g.Hc]) };
  return { in: P([0, 0, g.Hc]), out: P([g.tf + 0.6 * g.Lh, g.Wh / 2, g.Hc], [0, 0, 90]) };
}

// The frame a drive chain's output meets on a conveyor (the head drum's axis, on the outside of the near side frame,
// +X into the frame), a linear axis (the end block where its built-in motor was; a vertical axis: on top, pointing
// down) or a rotary table (its side input); in the equipment's own (body) frame. null for other types.
export const drumR = p => Math.max(15, Math.min(0.4 * num(p.H, 750), num(p.drum, 100) / 2));
export function drivePoint(E) {
  const p = E.p || {};
  if (E.type === 'conveyor') {
    const sd = p.dir < 0 ? -1 : 1, L = num(p.L, 1500), W = num(p.W, 300), H = num(p.H, 750), r = drumR(p);
    return P([sd * (L / 2 - r), -(W / 2 + 30), H - 6 - r], [0, 0, 90]);
  }
  if (E.type === 'linear') {
    const L = num(p.L, 800), W = num(p.W, 100), Hb = num(p.Hb, 70);
    if (p.orient === 'v') return P([0, 0, 15 + L + 12], [0, 90, 0]);
    const mot = Math.min(90, Math.max(W, Hb));
    return P([-(L / 2 + 14), 0, Math.max(mot, Hb) / 2]);
  }
  if (E.type === 'rotary') { const D = num(p.D, 500), H = num(p.H, 180); return P([-0.42 * D, 0, 0.45 * (H - Math.min(40, 0.3 * H))]); }
  return null;
}

// ---------------------------------------------------------------- poses as matrices
// A rigid transform { R: 3 × 3 rows, t: [x, y, z] }; rotations in degrees about X, Y, Z applied in ZYX order, as
// world.place does (R = Rz · Ry · Rx).
const D2R = Math.PI / 180;
export function poseMat(pos, rot) {
  const [a, b, c] = rot.map(x => num(x, 0) * D2R), ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
  return { R: [[cc * cb, cc * sb * sa - sc * ca, cc * sb * ca + sc * sa], [sc * cb, sc * sb * sa + cc * ca, sc * sb * ca - cc * sa], [-sb, cb * sa, cb * ca]], t: pos.map(x => num(x, 0)) };
}
export const portMat = q => poseMat(q.pos, q.rot);
export function mmul(A, B) {
  const R = [0, 1, 2].map(i => [0, 1, 2].map(j => A.R[i][0] * B.R[0][j] + A.R[i][1] * B.R[1][j] + A.R[i][2] * B.R[2][j]));
  return { R, t: [0, 1, 2].map(i => A.R[i][0] * B.t[0] + A.R[i][1] * B.t[1] + A.R[i][2] * B.t[2] + A.t[i]) };
}
export function minv(A) {
  const R = [0, 1, 2].map(i => [0, 1, 2].map(j => A.R[j][i]));
  return { R, t: [0, 1, 2].map(i => -(R[i][0] * A.t[0] + R[i][1] * A.t[1] + R[i][2] * A.t[2])) };
}
export const apply = (A, v) => [0, 1, 2].map(i => A.R[i][0] * v[0] + A.R[i][1] * v[1] + A.R[i][2] * v[2] + A.t[i]);
const rnd = (x, q) => { const v = Math.round(x * q) / q; return Math.abs(v) < 1e-12 ? 0 : v; };
// back to an item's pos / rot (ZYX degrees, as THREE.Euler.setFromRotationMatrix with order ZYX): positions to
// 0.001 mm, angles to 1e-6°
export function matPose(A) {
  const m = A.R, y = Math.asin(-Math.max(-1, Math.min(1, m[2][0])));
  let x, z;
  if (Math.abs(m[2][0]) < 0.9999999) { x = Math.atan2(m[2][1], m[2][2]); z = Math.atan2(m[1][0], m[0][0]); }
  else { x = 0; z = Math.atan2(-m[0][1], m[1][1]); }
  return { pos: A.t.map(v => rnd(v, 1000)), rot: [x, y, z].map(a => rnd(a / D2R, 1e6)) };
}

// ---------------------------------------------------------------- chains and snapping
export const DRIVEN_TYPES = ['conveyor', 'linear', 'rotary'];
export const isMotorPart = it => !!it && (it.type === 'motor' || it.type === 'servo');
export const isGearPart = it => !!it && it.type === 'gearbox';
export const isDrivePart = it => isMotorPart(it) || isGearPart(it);

// How a child snaps onto a parent (section 5 of the round 9 spec): 'gear' (a gearbox on a motor, servo or gearbox: its
// input on the parent's output), 'motor' (a motor or servo behind a gearbox: its output on the gearbox's input), 'host'
// (a motor or gearbox, or a servo on equipment driven by a motor, under a conveyor / linear axis / rotary table at
// its drive point), or null (no snap: the pose is kept as before round 9). With items: a gearbox on a gearbox of a
// chain that grows from equipment towards its motor (the gearboxes hang from the conveyor, axis or table with no motor
// above them) goes behind it instead, 'behind' (its output on the parent's input), so that the chain stays one line of
// shafts from the motor to the equipment whichever way its tree is built.
export function snapRole(child, parent, items = null) {
  if (!child || !parent || child.id === parent.id) return null;
  if (isGearPart(child) && isDrivePart(parent)) return isGearPart(parent) && items && towardsMotor(items, parent) ? 'behind' : 'gear';
  if (isMotorPart(child) && isGearPart(parent)) return 'motor';
  if (DRIVEN_TYPES.includes(parent.type) && (child.type === 'motor' || child.type === 'gearbox' || (child.type === 'servo' && parent.p.drive === 'motor'))) return 'host';
  return null;
}
// Does the chain above this gearbox reach a conveyor, axis or table through gearboxes only (no motor above it)?
function towardsMotor(items, part) {
  let c = part;
  for (let n = 0; c && n < 1000; n++) {
    const up = c.parent && items.find(i => i.id === c.parent.id);
    if (!up) return false;
    if (isMotorPart(up)) return false;
    if (!isGearPart(up)) return DRIVEN_TYPES.includes(up.type);
    c = up;
  }
  return false;
}
// The pose of child in parent's body frame for a 'gear', 'behind' or 'motor' snap; null otherwise.
export function snapPose(child, parent, items = null) {
  const role = snapRole(child, parent, items), pc = ports(child), pp = ports(parent);
  if (role === 'gear' && pc.in && pp.out) return matPose(mmul(portMat(pp.out), minv(portMat(pc.in))));
  if ((role === 'motor' || role === 'behind') && pc.out && pp.in) return matPose(mmul(portMat(pp.in), minv(portMat(pc.out))));
  return null;
}
// The frame of an item's mount in its own frame: identity for its body; a servo's top (builders/mech.js buildServo),
// the only drive part with a mount.
function mountMat(it, mount) {
  if (mount === 'body' || it.type !== 'servo') return poseMat([0, 0, 0], [0, 0, 0]);
  const F = near(SERVO_FRAMES, it.p.F);
  return poseMat([-SERVO_L[F] * 0.4, 0, F / 2 + F * 0.46], [0, 0, 0]);
}
const kids = (items, id) => items.filter(i => i.parent && i.parent.id === id && !i.sup && isDrivePart(i));
// The drive parts from root down (each with one drive-part child at most), or null when they branch.
export function drivePath(items, root) {
  const path = [root];
  for (let c = root; ;) {
    const k = kids(items, c.id);
    if (k.length > 1) return null;
    if (!k.length) return path;
    c = k[0]; path.push(c);
  }
}
// The pose a chain's top part (root) takes under E so that the chain's output sits on E's drive point: the end of the
// path opposite the motor (root a motor: the last part; else root itself) has its out port on drivePoint(E). null when
// E has no drive point or the parts under root branch.
export function seatPose(items, root, E) {
  const dp = drivePoint(E), path = dp && drivePath(items, root);
  if (!path) return null;
  const D = isMotorPart(root) ? path[path.length - 1] : root;
  let X = poseMat([0, 0, 0], [0, 0, 0]);
  if (D !== root) for (let k = 1; k < path.length; k++) {
    const c = path[k], up = path[k - 1];
    X = mmul(mmul(X, mountMat(up, c.parent.mount)), poseMat(c.pos, c.rot));
  }
  const out = ports(D).out;
  return matPose(mmul(portMat(dp), minv(mmul(X, portMat(out)))));
}
// The conveyor, linear axis or rotary table a drive part's chain hangs from: walk up through drive parts; the first
// other ancestor if it is one of those, else null.
export function driveHost(items, part) {
  const byId = id => items.find(i => i.id === id);
  let c = part;
  for (let n = 0; c && c.parent && n < 1000; n++) {
    const up = byId(c.parent.id);
    if (!up) return null;
    if (!isDrivePart(up)) return DRIVEN_TYPES.includes(up.type) ? up : null;
    c = up;
  }
  return null;
}
// Re-seat (after a snap in a chain hanging from E, and after a snap onto E): E's single drive-part child goes where its
// chain's output meets E's drive point. { id, pos, rot } for that child, or null (no single child, a branch).
export function reseat(items, E) {
  const tops = kids(items, E.id);
  if (tops.length !== 1) return null;
  const s = seatPose(items, tops[0], E);
  return s && { id: tops[0].id, ...s };
}
