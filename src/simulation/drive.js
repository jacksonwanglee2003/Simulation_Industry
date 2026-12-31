// Drive chains (round 9): a motor (AC, stepper or servo) and its gearboxes joined through the attach tree (Moves
// with: each part mounted on the next), and the conveyor, linear axis or rotary table they drive when its Drive is
// 'motor': its speed from the motor speed, the gear ratios and its transmission (drum diameter, lead, table ratio).
// Pure (no THREE, no DOM): the World, the API, the Properties panel, Line Logic and the tests use it.
//
// A chain hangs from its root: a drive part whose parent is not a drive part. Down from the root through drive-part
// children, the parts must form one path with one motor at one end; downstream (from the motor to the output) the
// gear ratios multiply (i), the efficiencies multiply (η), the speed is divided by i and the torque multiplied by i·η.
// Suppressed parts are in no chain (as if absent); hidden ones are. A link is a parent link with any mount.
import { GEAR, acData, gearData, motorData, servoGear } from '../equipment/drives.js';

export const DRIVEN = ['conveyor', 'linear', 'rotary'];
export const isMotor = it => !!it && (it.type === 'motor' || it.type === 'servo');
export const isGear = it => !!it && it.type === 'gearbox';
export const isDrivePart = it => isMotor(it) || isGear(it);

const MSG = {
  none: 'No motor in the chain', two: 'More than one motor in the chain', order: 'The motor must be at one end of the chain',
  branch: 'Its drive parts do not form one chain',
};
const byId = (items, id) => items.find(i => i.id === id);
// The drive parts mounted directly on id (not suppressed).
const driveKids = (items, id) => items.filter(c => c.parent && c.parent.id === id && !c.sup && isDrivePart(c));
// A number in a warning: up to 1 decimal.
const n1 = x => String(Math.round(x * 10) / 10);
const BAD = { i: 0, eta: 0, motorRpm: 0, outRpm: 0, motorTorque: 0, outTorque: 0 };

// The chain whose root is the drive part root: { status: 'ok' | 'branch' | 'none' | 'two' | 'order', message, motor,
// gears (the gearbox items, downstream order), path (root first), stages (every gearbox downstream with the servo's
// built-in one first: { id, it, data, builtin }), i, eta, motorRpm, outRpm, motorTorque, outTorque,
// perGear: [{ id, builtin?, inRpm, outRpm, outTorque }] }. A chain that is not ok has no motor speed: its numbers are 0.
export function chainAt(items, root) {
  const path = [root], seen = new Set([root.id]);
  let branch = false;
  for (let c = root; ;) {
    const k = driveKids(items, c.id);
    if (k.length > 1) { branch = true; break; }
    if (!k.length || seen.has(k[0].id)) break;
    seen.add(k[0].id); path.push(c = k[0]);
  }
  const motors = path.filter(isMotor), motor = motors.length === 1 ? motors[0] : null;
  const status = branch ? 'branch' : !motors.length ? 'none' : motors.length > 1 ? 'two' : motor !== path[0] && motor !== path[path.length - 1] ? 'order' : 'ok';
  if (status !== 'ok') return { status, message: MSG[status], motor, gears: path.filter(isGear), path, stages: [], ...BAD, perGear: [] };
  const gears = motor === path[0] ? path.slice(1) : path.slice(0, -1).reverse();
  const sg = motor.type === 'servo' && servoGear(motor.p);
  const stages = [...(sg ? [{ id: motor.id, it: motor, data: sg, builtin: true }] : []), ...gears.map(g => ({ id: g.id, it: g, data: gearData(g), builtin: false }))];
  const md = motorData(motor), motorRpm = md.rpm, motorTorque = md.torque;
  let i = 1, eta = 1, ie = 1;
  const perGear = stages.map(s => {
    const inRpm = motorRpm / i;
    i *= s.data.ratio; eta *= s.data.efficiency; ie *= s.data.ratio * s.data.efficiency;
    return { id: s.id, ...(s.builtin ? { builtin: true } : {}), inRpm, outRpm: inRpm / s.data.ratio, outTorque: motorTorque * ie };
  });
  return { status, message: '', motor, gears, path, stages, i, eta, motorRpm, outRpm: motorRpm / i, motorTorque, outTorque: motorTorque * i * eta, perGear };
}
// The chain that drives the equipment E: the one hanging from its single drive-part child.
export function chainOf(items, E) {
  const tops = driveKids(items, E.id);
  if (tops.length === 1) return chainAt(items, tops[0]);
  const message = tops.length ? `${tops.length} drive parts are attached directly to it: attach one chain` : 'No motor drives it: attach a motor (and its gearboxes) to it';
  return { status: tops.length ? 'branch' : 'none', message, motor: null, gears: [], path: [], stages: [], ...BAD, perGear: [] };
}

// The speed of E from its chain's output speed (rpm): a conveyor's belt (mm/s) from its drive drum, a linear axis
// (mm/s) from its travel per revolution, a rotary table (°/s) from its own reduction ratio. 0 when the chain is not ok.
export function speedOf(E, ch) {
  if (ch.status !== 'ok') return 0;
  const p = E.p;
  if (E.type === 'conveyor') return ch.outRpm * Math.PI * (+p.drum || 100) / 60;
  if (E.type === 'linear') return ch.outRpm * (+p.lead || 10) / 60;
  return 6 * ch.outRpm / Math.max(1, +p.itab || 1);
}
// Round 10 fix 4 (R10-16): a chain whose speed a PLC varies through an analog speed reference: an AC motor (kind
// 'ac') on an inverter (vfd 1). A direct-on-line AC motor runs at one speed; a stepper or a servo takes a pulse train
// (a high-speed output, not an analog one) and runs at the speed set on it.
export const vfdChain = ch => !!(ch && ch.status === 'ok' && ch.motor && ch.motor.type === 'motor' && (ch.motor.p || {}).kind !== 'step' && +(ch.motor.p || {}).vfd === 1);
// The top speed of E on an inverter chain: its speed with the inverter at 120 Hz (the highest output frequency the
// motor's Properties take). 0 when the chain is not an inverter chain.
export const VFD_MAX_HZ = 120;
export function vfdTop(E, ch) {
  if (!vfdChain(ch)) return 0;
  return speedOf(E, { ...ch, outRpm: acData({ ...ch.motor.p, fo: VFD_MAX_HZ }).rpm / ch.i });
}
// The parameters E moves by: E.p itself (the same object) with Drive 'set'; with Drive 'motor' a copy whose speed
// (conveyor and linear v, rotary w) comes from the chain (0, standing still, when the chain is not ok).
export function effP(items, E, ch) {
  if (!E.p || E.p.drive !== 'motor' || !DRIVEN.includes(E.type)) return E.p;
  const s = speedOf(E, ch || chainOf(items, E));
  return E.type === 'rotary' ? { ...E.p, w: s } : { ...E.p, v: s };
}

// Warnings of a chain (report only): a gearbox's output torque above its rated one, a ratio outside its kind's usual
// range, a stepper past the speed where it may stall, a servo above its maximum speed.
export function chainWarnings(ch) {
  const out = [];
  for (const m of ch.path.filter(isMotor)) {
    const d = motorData(m);
    if (d.kind === 'step' && d.rpm > d.maxRpm) out.push(`${m.name} runs at ${n1(d.rpm)} rpm, past about ${n1(d.maxRpm)} rpm its torque is under 20 % of holding: it may stall`);
    if (d.kind === 'servo' && d.rpm > d.maxRpm) out.push(`${m.name} runs at ${n1(d.rpm)} rpm, above its maximum ${n1(d.maxRpm)} rpm`);
  }
  const named = s => s.builtin ? `${s.it.name} gearbox` : s.it.name;
  if (ch.status === 'ok') ch.stages.forEach((s, k) => { if (ch.perGear[k].outTorque > s.data.ratedTorque) out.push(`${named(s)}: up to ${n1(ch.perGear[k].outTorque)} Nm at its output, above its rated ${n1(s.data.ratedTorque)} Nm (a bigger size or a smaller motor)`); });
  for (const g of ch.path.filter(isGear)) {
    const d = gearData(g), G = GEAR[d.kind];
    if (!d.inRange) out.push(`${g.name}: ratio ${n1(d.ratio)} is outside the usual range of a ${G.label} gearbox (${G.range[0]} to ${G.range[1]})`);
  }
  return out;
}

// The report of driven equipment E with Drive 'motor' (sim.line.get(id).drive, unrounded); null with Drive 'set'.
// motor: the motor id; gearboxes: the gearbox ids downstream (the servo's built-in gearbox is in ratio and efficiency);
// speed: mm/s (conveyor, linear) or °/s (rotary); with a chain that is not ok every number is 0 and message says why.
export function driveOf(items, E, ch) {
  if (!E || !E.p || E.p.drive !== 'motor' || !DRIVEN.includes(E.type)) return null;
  const c = ch || chainOf(items, E), ok = c.status === 'ok', key = E.type === 'conveyor' ? 'drum' : E.type === 'linear' ? 'lead' : 'itab';
  return { status: c.status, message: c.message, motor: ok ? c.motor.id : null, gearboxes: ok ? c.gears.map(g => g.id) : [], motorRpm: c.motorRpm, ratio: c.i, efficiency: c.eta,
    outRpm: c.outRpm, motorTorque: c.motorTorque, outTorque: c.outTorque, speed: speedOf(E, c), unit: E.type === 'rotary' ? '°/s' : 'mm/s', [key]: +E.p[key], warnings: ok ? chainWarnings(c) : [] };
}

// The driven equipment a drive part is mounted on (through drive parts), else null (a free part, or one above a
// suppressed drive part, which breaks the chain).
export function hostOf(items, part) {
  if (!part || part.sup) return null;
  for (let c = part, n = 0; c.parent && n < 1000; n++) {
    const up = byId(items, c.parent.id); if (!up) return null;
    if (!isDrivePart(up)) return DRIVEN.includes(up.type) ? up : null;
    if (up.sup) return null;
    c = up;
  }
  return null;
}
// The topmost drive part above part (through drive parts that are not suppressed): its chain's root.
function topOf(items, part) {
  let c = part;
  for (let n = 0; c.parent && n < 1000; n++) { const up = byId(items, c.parent.id); if (!up || !isDrivePart(up) || up.sup) break; c = up; }
  return c;
}
// The chain a drive part is in: its equipment's chain when it drives one, else the chain from its topmost drive part
// (so a free gear motor still shows its output speed); null for a suppressed part.
export function partChain(items, part) {
  if (!part || part.sup) return null;
  const E = hostOf(items, part);
  return E ? chainOf(items, E) : chainAt(items, topOf(items, part));
}
// 'driving' (on equipment with Drive 'motor' and the chain ok), 'idle' (on equipment with Drive 'set'), the chain's
// error status (on equipment, a chain that is not ok), 'free' (on no driven equipment: it never turns).
export function partStatus(items, part, ch) {
  const E = hostOf(items, part); if (!E) return 'free';
  const c = ch || chainOf(items, E);
  return c.status !== 'ok' ? c.status : E.p.drive === 'motor' ? 'driving' : 'idle';
}
// The report of a motor (type motor or servo) or a gearbox (sim.line.get(id).drive, unrounded); null for anything
// else. Motor: its data, status, drives (the equipment it is mounted on to drive, or null), the chain's gearboxes,
// ratio, efficiency, output speed and torque (null when its chain is not ok). Gearbox: its data, status, drives,
// motor (the chain's motor id), input / output speed and output torque (null with no motor in its chain).
export function partReport(items, part) {
  if (!isDrivePart(part)) return null;
  const E = hostOf(items, part), ch = partChain(items, part), ok = !!ch && ch.status === 'ok' && ch.path.includes(part);
  const base = { status: ch ? partStatus(items, part, E ? ch : undefined) : 'free', drives: E ? E.id : null };
  const message = ch && !ok ? ch.message : '', warnings = ch && ch.path.includes(part) ? chainWarnings(ch) : [];
  if (isMotor(part)) {
    const d = motorData(part), { ppr, f, ...md } = d;
    return { ...md, ...base, message, gearboxes: ok ? ch.gears.map(g => g.id) : [], ratio: ok ? ch.i : null, efficiency: ok ? ch.eta : null,
      outRpm: ok ? ch.outRpm : null, outTorque: ok ? ch.outTorque : null, warnings };
  }
  const g = gearData(part), k = ok ? ch.stages.findIndex(s => s.id === part.id) : -1, pg = k >= 0 ? ch.perGear[k] : null;
  return { ...g, ...base, message, motor: ok ? ch.motor.id : null, inRpm: pg ? pg.inRpm : null, outRpm: pg ? pg.outRpm : null, outTorque: pg ? pg.outTorque : null, warnings };
}
