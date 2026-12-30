// Motors and gearboxes as data (round 9): the speed and torque of an AC induction motor, a stepper motor and an AC
// servo, and the stages, efficiency and rated torque of a gearbox, from typical catalogue values. Pure (no THREE, no
// DOM): the simulation (simulation/drive.js), the Properties panel, the API and the tests use it.
//
// The tables are typical catalogue values, not one maker's: IE3 TEFC 3-phase motors at 50 Hz (IEC 60072 frames),
// NEMA hybrid steppers, Neugart / Apex-style planetary gearboxes, NMRV-style worm gearboxes, SEW R / K-style helical
// and bevel-helical gearboxes.

// The nearest of a list of sizes (a servo's flange size, a value a hand-edited file gives off the list).
const nearest = (list, v) => list.reduce((b, x) => Math.abs(x - v) < Math.abs(b - v) ? x : b, list[0]);

// ---------------------------------------------------------------- AC induction motor
// IEC 60072 frames (mm): H shaft height, D × E shaft, AC body diameter over the fins, L shaft shoulder to the fan-cover
// end, P5 B5 flange outer Ø, P14 B14 face Ø, A × B foot hole spacing.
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
// The rated powers (kW) and, for each number of poles, [frame, rated speed at 50 Hz (rpm)] of each power.
export const AC_P = [0.18, 0.25, 0.37, 0.55, 0.75, 1.1, 1.5, 2.2, 3, 4, 5.5];
const row = (...a) => Object.fromEntries(AC_P.map((P, k) => [P, a[k]]));
export const AC_TABLE = {
  2: row(['63', 2720], ['63', 2740], ['71', 2780], ['71', 2800], ['80', 2830], ['80', 2840], ['90S', 2860], ['90L', 2870], ['100L', 2880], ['112M', 2900], ['132S', 2910]),
  4: row(['63', 1370], ['71', 1380], ['71', 1390], ['80', 1410], ['80', 1440], ['90S', 1445], ['90L', 1445], ['100L', 1450], ['100L', 1450], ['112M', 1460], ['132S', 1465]),
  6: row(['71', 880], ['71', 900], ['80', 910], ['80', 920], ['90S', 930], ['90L', 940], ['100L', 945], ['112M', 950], ['132S', 960], ['132M', 960], ['132M', 965]),
};
// Speed and torque of an AC motor (p: a motor item's params). The slip (rpm) stays what it is at 50 Hz and rated
// load at every frequency (V/f control at rated load); the torque is constant up to the motor's rated (base, mains)
// frequency and falls as base / f above it (field weakening). An inverter (vfd 1) sets the frequency fo.
export function acData(p) {
  const poles = AC_TABLE[+p.poles] ? +p.poles : 4, P = AC_TABLE[poles][+p.P] ? +p.P : 0.75, [frame, nr50] = AC_TABLE[poles][P];
  const hz = +p.hz === 60 ? 60 : 50, f = +p.vfd === 1 ? Math.max(0, +p.fo || 0) : hz;
  const ns50 = 6000 / poles, slip = ns50 - nr50, syncRpm = 120 * f / poles, rpm = Math.max(0, syncRpm - slip);
  const ratedRpm = 120 * hz / poles - slip, ratedTorque = 9550 * P / ratedRpm;
  return { kind: 'ac', rpm, torque: f > 0 ? ratedTorque * Math.min(1, hz / f) : ratedTorque, ratedTorque, ratedRpm, power: P, frame, syncRpm, slip, f };
}

// ---------------------------------------------------------------- Stepper motor
// NEMA hybrid steppers: S square flange (mm), L body length, Th holding torque (Nm), shaft d × E, pilot Ø, nc corner
// speed (rpm: up to it the pull-out torque is about 90 % of holding, above it falls as nc / n).
export const STEPPER = {
  '17S': { S: 42.3, L: 34, Th: 0.26, d: 5, E: 24, pilot: 22, nc: 300 },
  '17M': { S: 42.3, L: 40, Th: 0.42, d: 5, E: 24, pilot: 22, nc: 300 },
  '17L': { S: 42.3, L: 48, Th: 0.55, d: 5, E: 24, pilot: 22, nc: 300 },
  '23S': { S: 56.4, L: 56, Th: 1.26, d: 6.35, E: 21, pilot: 38.1, nc: 250 },
  '23L': { S: 56.4, L: 76, Th: 1.89, d: 8, E: 21, pilot: 38.1, nc: 250 },
  '34S': { S: 86, L: 80, Th: 4.5, d: 14, E: 32, pilot: 73, nc: 150 },
  '34L': { S: 86, L: 118, Th: 8.5, d: 14, E: 32, pilot: 73, nc: 150 },
};
// Speed of a stepper: 60 × pulses per second ÷ (steps per revolution × microsteps); torque the pull-out torque at that
// speed; maxRpm: past it (4.5 × the corner speed) the pull-out torque is under 20 % of holding.
export function stepData(p) {
  const s = STEPPER[p.st] || STEPPER['23L'], spr = Math.round(360 / (+p.step === 0.9 ? 0.9 : 1.8)), ms = Math.max(1, +p.ms || 1);
  const ppr = spr * ms, rpm = 60 * 1000 * Math.max(0, +p.fp || 0) / ppr, Th = s.Th;
  return { kind: 'step', rpm, torque: rpm === 0 ? Th : rpm <= s.nc ? 0.9 * Th : 0.9 * Th * s.nc / rpm, ratedTorque: Th, ratedRpm: s.nc, power: null, stepsPerRev: spr, ppr, maxRpm: 4.5 * s.nc };
}

// ---------------------------------------------------------------- AC servo
// By flange size (as builders/mech.js buildServo: the nearest of 40 / 60 / 80 / 130): rated power (kW), rated and
// maximum speed (rpm). Above the rated speed the torque falls as rated speed / n (constant power).
export const SERVO_DRIVE = { 40: { P: 0.1, n: 3000, nMax: 6000 }, 60: { P: 0.4, n: 3000, nMax: 6000 }, 80: { P: 0.75, n: 3000, nMax: 6000 }, 130: { P: 1.5, n: 2000, nMax: 3000 } };
// The rated output torque (Nm) of the servo's built-in planetary gearbox, by flange size.
const SERVO_GB_TN = { 40: 15, 60: 40, 80: 120, 130: 550 };
export const servoFrame = p => nearest([40, 60, 80, 130], +p.F || 60);
export function servoData(p) {
  const F = servoFrame(p), s = SERVO_DRIVE[F], rpm = Math.max(0, +p.rpm || 0), ratedTorque = 9550 * s.P / s.n;
  return { kind: 'servo', rpm, torque: rpm <= s.n ? ratedTorque : ratedTorque * s.n / rpm, ratedTorque, ratedRpm: s.n, power: s.P, frame: F, maxRpm: s.nMax };
}
// The servo's built-in gearbox (gb 'pl') as a gearbox of its chain (the first one), or null without one.
export function servoGear(p) {
  if (p.gb !== 'pl') return null;
  const ratio = Math.max(1, +p.ratio || 1), stages = ratio <= 10 ? 1 : 2, eff = stages === 1 ? 0.97 : 0.94;
  return { kind: 'pl', ratio, stages, efficiency: eff, typicalEfficiency: eff, ratedTorque: SERVO_GB_TN[servoFrame(p)], selfLocking: false, inRange: ratio >= GEAR.pl.range[0] && ratio <= GEAR.pl.range[1] };
}

// A motor item (type motor or servo) as data: { kind: 'ac' | 'step' | 'servo', rpm (the speed it runs at), torque (it
// gives at that speed, Nm), ratedTorque, ratedRpm, power (kW; null for a stepper), frame?, syncRpm?, slip?, f?,
// stepsPerRev?, ppr?, maxRpm? }; null for anything else.
export function motorData(it) {
  if (!it) return null;
  if (it.type === 'servo') return servoData(it.p);
  if (it.type !== 'motor') return null;
  return it.p.kind === 'step' ? stepData(it.p) : acData(it.p);
}

// ---------------------------------------------------------------- Gearboxes
// Per kind: its label (in warnings), the usual ratio range, the stages a ratio needs, the typical efficiency by
// stages and the rated output torque (Nm) by size (the size key: F flange, a centre distance, sz size).
export const GEAR = {
  pl: { label: 'planetary', range: [3, 1000], stages: i => i <= 10 ? 1 : i <= 100 ? 2 : 3, eta: [0.97, 0.94, 0.91], size: 'F', tn: { 42: 15, 60: 40, 90: 120, 115: 280, 142: 550 } },
  worm: { label: 'worm', range: [5, 100], stages: () => 1, eta: null, size: 'a', tn: { 30: 20, 40: 45, 50: 85, 63: 150, 75: 250, 90: 400, 110: 700 } },
  helical: { label: 'helical', range: [2, 300], stages: i => i <= 8 ? 1 : i <= 60 ? 2 : 3, eta: [0.98, 0.96, 0.94], size: 'sz', tn: { 1: 85, 2: 200, 3: 400, 4: 820, 5: 1550 } },
  bevel: { label: 'bevel-helical', range: [5, 200], stages: i => i <= 20 ? 2 : 3, eta: [0.98, 0.96, 0.94], size: 'sz', tn: { 1: 85, 2: 200, 3: 400, 4: 820, 5: 1550 } },
};
// Typical efficiency of a single-stage worm gearbox by ratio: linear between the points, .87 below 5, .48 above 100.
export const WORM_ETA = [[5, 0.87], [7.5, 0.85], [10, 0.84], [15, 0.80], [20, 0.77], [25, 0.74], [30, 0.71], [40, 0.67], [50, 0.62], [60, 0.59], [80, 0.53], [100, 0.48]];
export function wormEta(i) {
  const W = WORM_ETA;
  if (i <= W[0][0]) return W[0][1];
  for (let k = 1; k < W.length; k++) if (i <= W[k][0]) { const [a, ea] = W[k - 1], [b, eb] = W[k]; return ea + (eb - ea) * (i - a) / (b - a); }
  return W[W.length - 1][1];
}
// A gearbox item as data: { kind, ratio, stages, efficiency (eff % when set, else the typical one), typicalEfficiency,
// ratedTorque (output, Nm), selfLocking (a worm from 60:1: statically irreversible; reported only), inRange (the ratio
// is within the kind's usual range) }.
export function gearData(it) {
  const p = it.p, kind = GEAR[p.kind] ? p.kind : 'pl', G = GEAR[kind], ratio = Math.max(1, +p.ratio || 1), stages = G.stages(ratio);
  const typ = kind === 'worm' ? wormEta(ratio) : G.eta[stages - 1], eff = +p.eff > 0 ? Math.min(100, +p.eff) / 100 : typ;
  const tn = G.tn[+p[G.size]] ?? G.tn[{ F: 60, a: 50, sz: 2 }[G.size]];
  return { kind, ratio, stages, efficiency: eff, typicalEfficiency: typ, ratedTorque: tn, selfLocking: kind === 'worm' && ratio >= 60, inRange: ratio >= G.range[0] && ratio <= G.range[1] };
}
