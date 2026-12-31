// The signals of each mechanism (round 10): what a program (simulation/seq.js) reads and writes on the line's
// equipment, one fixed set per type (and per kind for sensors), as a PLC programmer sees them: outputs are commands
// (CV1.RUN, RT1.INDEX, CYL1.EXT, GR1.CLOSE, VC1.VAC), inputs are status (PE1.ON, RT1.INPOS, CYL1.AT_EXT, CAM1.NG).
// Pure (no THREE, no DOM): reads and writes go through the World's own maps and methods (world.js, actuators.js),
// so the tag tables, the problems and the API can use it without a scene.
//
// SignalDef: { sig, dir: 'in' | 'out', type: 'BOOL' | 'INT' | 'REAL', mode: 'level' | 'pulse' | 'setpoint' | null
//   (inputs: null), unit: '' | 'mm' | 'mm/s' | 's' | 'rpm', phys: 'di' | 'dq' | 'ai' | 'aq' | null (what a PLC wires:
//   the address classes, prog.js assignAddrs), desc, kinds? (sensors: the kinds it is for), bi? (1: only a double
//   solenoid valve has this coil), vfd? (1: the signal has its PLC class only when an inverter drives the equipment:
//   physOf), short (a few words for the Command lists: the desc is the tooltip) }.
//   level: follows the value (a valve coil, a motor contactor); pulse: acts on the rising edge (index the table, fire
//   the pusher, trigger the camera); setpoint: a number (target position, speed, station).
// BOOL values are 0 / 1 numbers here. readSig returns NaN when a value is not available (a distance sensor that
// measures nothing); an item with no runtime yet (before the first step) reads as at rest.
import { sKind } from '../equipment/kinds.js';
import { chainOf, hostOf, vfdChain, vfdTop } from './drive.js';

const D = (sig, dir, type, mode, phys, unit, desc, o) => Object.freeze({ sig, dir, type, mode: dir === 'in' ? null : mode, unit, phys, desc, ...(o || {}) });
const IN = (sig, type, phys, unit, desc, o) => D(sig, 'in', type, null, phys, unit, desc, o);
const OUT = (sig, type, mode, phys, unit, desc, o) => D(sig, 'out', type, mode, phys, unit, desc, o);

// Sensor kinds (kinds.js SENSOR_KINDS) and their tag prefixes: photoelectric PE, colour CS, proximity PX, distance DS,
// light curtain LC, encoder ENC, cylinder switch RS (reed), limit switch LS.
const SPRE = { retro: 'PE', thru: 'PE', diffuse: 'PE', fiber: 'PE', fork: 'PE', color: 'CS', ind: 'PX', cap: 'PX', ultra: 'DS', laser: 'DS', curtain: 'LC', encoder: 'ENC', cylsw: 'RS', limit: 'LS' };
const ALLK = Object.keys(SPRE), NOENC = ALLK.filter(k => k !== 'encoder'), PROD = ALLK.filter(k => k !== 'encoder' && k !== 'cylsw');
const PRE = { conveyor: 'CV', rotary: 'RT', linear: 'AX', aircyl: 'CYL', pusher: 'PU', gripper: 'GR', cup: 'VC', camera: 'CAM', motor: 'M', servo: 'SV' };

// The per-type table (spec §3.2), in table order.
export const SIG_TYPES = Object.freeze({
  conveyor: Object.freeze([
    OUT('RUN', 'BOOL', 'level', 'dq', '', 'TRUE: the belt runs (its feeder too); FALSE: it stops', { short: 'run the belt' }),
    OUT('SPEED', 'REAL', 'setpoint', 'aq', 'mm/s', 'Belt speed while it runs (0 to 5000 mm/s), at once. An analog output (the inverter\'s speed reference) only when an AC motor on an inverter drives the belt; Drive = Set speed: a simulation setpoint, no PLC output; a direct-on-line motor, a servo or a stepper: ignored', { vfd: 1, short: 'belt speed' }),
    IN('RUNNING', 'BOOL', null, '', 'The belt moves (running and speed above 0)', { short: 'belt moving' }),
  ]),
  rotary: Object.freeze([
    OUT('INDEX', 'BOOL', 'pulse', 'dq', '', 'Turn one index angle (queued while it turns)', { short: 'turn one index' }),
    OUT('GOTO', 'BOOL', 'pulse', null, '', 'Turn forward to station STATION_SP', { short: 'turn to station STATION_SP' }),
    OUT('STATION_SP', 'INT', 'setpoint', null, '', 'The station GOTO turns to: 0 to N − 1 (N = 360 / index angle)', { short: 'station to turn to' }),
    OUT('HOME', 'BOOL', 'pulse', null, '', 'Turn forward to station 0', { short: 'turn to station 0' }),
    IN('INPOS', 'BOOL', 'di', '', 'At rest at a station (no index running or queued)', { short: 'at rest at a station' }),
    IN('BUSY', 'BOOL', null, '', 'Turning or an index queued (NOT INPOS)', { short: 'turning' }),
    IN('STATION', 'INT', null, '', 'The station it is at: indexes completed since the run started, modulo N', { short: 'station now' }),
  ]),
  linear: Object.freeze([
    OUT('GO_A', 'BOOL', 'pulse', 'dq', '', 'Move to position A', { short: 'move to A' }),
    OUT('GO_B', 'BOOL', 'pulse', 'dq', '', 'Move to position B', { short: 'move to B' }),
    OUT('TARGET', 'REAL', 'setpoint', null, 'mm', 'The position GO moves to (within ±(L − Lc)/2)', { short: 'target position' }),
    OUT('GO', 'BOOL', 'pulse', null, '', 'Move to TARGET (the speed and acceleration of the axis)', { short: 'move to TARGET' }),
    IN('AT_A', 'BOOL', 'di', '', 'The carriage is at position A (±0.5 mm)', { short: 'at A' }),
    IN('AT_B', 'BOOL', 'di', '', 'The carriage is at position B (±0.5 mm)', { short: 'at B' }),
    IN('INPOS', 'BOOL', null, '', 'Not moving: the last move finished', { short: 'move finished' }),
    IN('BUSY', 'BOOL', null, '', 'Moving (NOT INPOS)', { short: 'moving' }),
    IN('POS', 'REAL', null, 'mm', 'Carriage position from the body centre', { short: 'position' }),
  ]),
  aircyl: Object.freeze([
    OUT('EXT', 'BOOL', 'level', 'dq', '', 'Valve coil 14. Single solenoid: extend while TRUE, the spring returns it when FALSE. Double solenoid: a rising edge extends (it stays)', { short: 'extend, coil 14' }),
    OUT('RET', 'BOOL', 'level', 'dq', '', 'Valve coil 12, double solenoid only: a rising edge retracts', { bi: 1, short: 'retract, coil 12' }),
    IN('AT_EXT', 'BOOL', 'di', '', 'Rod extended: within 1 mm of the full stroke (built-in reed switch)', { short: 'rod extended' }),
    IN('AT_RET', 'BOOL', 'di', '', 'Rod retracted: within 1 mm of the start', { short: 'rod retracted' }),
    IN('POS', 'REAL', null, 'mm', 'Rod travel, 0 to the stroke', { short: 'rod travel' }),
    IN('BUSY', 'BOOL', null, '', 'The rod moves', { short: 'rod moving' }),
  ]),
  pusher: Object.freeze([
    OUT('FIRE', 'BOOL', 'pulse', null, '', 'A full automatic cycle: extend, dwell, retract (as the Line Logic action)', { short: 'full push cycle' }),
    OUT('EXT', 'BOOL', 'level', 'dq', '', 'Valve: extend while TRUE and hold at full stroke, retract when FALSE', { short: 'extend and hold' }),
    IN('AT_EXT', 'BOOL', null, '', 'The paddle is at full stroke', { short: 'paddle out' }),
    IN('AT_RET', 'BOOL', null, '', 'The paddle is retracted', { short: 'paddle in' }),
    IN('BUSY', 'BOOL', null, '', 'Out or moving', { short: 'out or moving' }),
  ]),
  gripper: Object.freeze([
    OUT('CLOSE', 'BOOL', 'level', 'dq', '', 'Valve coil 14. Single solenoid: close while TRUE, open when FALSE. Double solenoid: a rising edge closes', { short: 'close, coil 14' }),
    OUT('OPEN', 'BOOL', 'level', 'dq', '', 'Valve coil 12, double solenoid only: a rising edge opens', { bi: 1, short: 'open, coil 12' }),
    IN('CLOSED', 'BOOL', 'di', '', 'Jaws closed (fully, or stopped on a held part) and still', { short: 'jaws closed' }),
    IN('OPENED', 'BOOL', 'di', '', 'Jaws fully open and still', { short: 'jaws open' }),
    IN('HOLD', 'BOOL', null, '', 'Holds a product', { short: 'holds a product' }),
  ]),
  cup: Object.freeze([
    OUT('VAC', 'BOOL', 'level', 'dq', '', 'Vacuum on while TRUE (picks a product its lip touches); FALSE releases it', { short: 'vacuum on' }),
    IN('HOLD', 'BOOL', 'di', '', 'Vacuum switch: a product is held (0.1 s after the lip seals)', { short: 'holds a product' }),
  ]),
  sensor: Object.freeze([
    IN('ON', 'BOOL', 'di', '', 'The output (after NO / NC and the on / off delays)', { kinds: NOENC, short: 'output on' }),
    IN('ON', 'BOOL', null, '', 'The output: one short pulse every outEvery mm of belt travel', { kinds: ['encoder'], short: 'one pulse per outEvery mm' }),
    IN('VALUE', 'REAL', 'ai', 'mm', 'The measured distance (none: NaN, never equal to anything)', { kinds: ['ultra', 'laser'], short: 'measured distance' }),
    IN('VALUE', 'REAL', null, 'mm', 'The height of the highest beam blocked (none: NaN)', { kinds: ['curtain'], short: 'height of the beam blocked' }),
    IN('VALUE', 'INT', null, '', 'Pulses counted since the run started', { kinds: ['encoder'], short: 'pulses counted' }),
    IN('NG', 'BOOL', null, '', 'ON, and the product it detects was inspected NG', { kinds: PROD, short: 'detects an NG product' }),
    IN('OK', 'BOOL', null, '', 'ON, and the product it detects was inspected OK', { kinds: PROD, short: 'detects an OK product' }),
    IN('COUNT', 'INT', null, '', 'Detections since the run started', { kinds: ALLK, short: 'detections' }),
  ]),
  camera: Object.freeze([
    OUT('TRIG', 'BOOL', 'pulse', 'dq', '', 'Inspect now (a line-scan camera: arm it for the next product)', { short: 'inspect now' }),
    IN('DONE', 'BOOL', 'di', '', 'A result came at or after the last TRIG', { short: 'result came' }),
    IN('OK', 'BOOL', 'di', '', 'The last result was OK', { short: 'last result OK' }),
    IN('NG', 'BOOL', 'di', '', 'The last result was NG', { short: 'last result NG' }),
    IN('COUNT', 'INT', null, '', 'Inspections so far', { short: 'inspections' }),
  ]),
  motor: Object.freeze([IN('RPM', 'REAL', null, 'rpm', 'Motor speed now (0 when it drives nothing or stands still)', { short: 'motor speed' })]),
  servo: Object.freeze([IN('RPM', 'REAL', null, 'rpm', 'Motor speed now (0 when it drives nothing or stands still)', { short: 'motor speed' })]),
});
// a sensor's signals per kind (shared arrays: signalsOf never allocates)
const SENS = Object.freeze(Object.fromEntries(ALLK.map(k => [k, Object.freeze(SIG_TYPES.sensor.filter(d => d.kinds.includes(k)))])));
const NONE = Object.freeze([]);

// The tag prefix of an item ('PE', 'CV'…), or null when it has no signals (no tag).
export function tagPrefix(it) {
  if (!it) return null;
  if (it.type === 'sensor') return SPRE[sKind(it.p)];
  return PRE[it.type] || null;
}
// The signals of an item in table order (a sensor's for its kind); [] for an item with no signals. Shared arrays:
// do not change them.
export function signalsOf(it) {
  if (!it) return NONE;
  if (it.type === 'sensor') return SENS[sKind(it.p)];
  return SIG_TYPES[it.type] || NONE;
}
// Item it has signal d (one of signalsOf(it)): a single solenoid valve has no RET / OPEN coil (d.bi). The tag table,
// the Command lists and the PLC's "line needs" (control.js ioDemand) go by it.
export const hasSig = (it, d) => !d.bi || !!(it && it.p && it.p.valve === 'bi');
// Round 10 fix 4 (R10-16): the conveyor E is driven (Drive 'motor') by a chain whose speed a PLC varies through an
// analog reference: an AC motor on an inverter (drive.js vfdChain). items: the document's items.
export const vfdDriven = (items, E) => !!(E && E.type === 'conveyor' && E.p && E.p.drive === 'motor' && vfdChain(chainOf(items || [], E)));
// The PLC class (di, dq, ai, aq) signal d of item it is wired to, or null (no address class: not counted in the line
// needs, not addressed by Assign). d.phys, except that a conveyor's SPEED is an analog output only on an inverter
// (vfdDriven): with Drive = Set speed it is a simulation setpoint, and a direct-on-line motor (a contactor: RUN), a
// servo or a stepper (a pulse train: a high-speed output, counted with the motor) takes no speed reference.
export function physOf(items, it, d) {
  if (!d || !d.phys) return null;
  if (d.vfd && !vfdDriven(items, it)) return null;
  return d.phys;
}
// The SignalDef of sig on item it (sig upper case), or null.
export function sigDef(it, sig) {
  const l = signalsOf(it);
  for (let i = 0; i < l.length; i++) if (l[i].sig === sig) return l[i];
  return null;
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const B = c => (c ? 1 : 0);
// A rotary table's stations: N = max(1, round(360 / index angle)).
export const rotStations = p => Math.max(1, Math.round(360 / Math.max(1e-6, Math.abs(+p.step || 0))));
// A linear axis's travel limit ±(L − Lc)/2 and a position clamped to it.
const axLim = p => Math.max(0, (+p.L - +p.Lc) / 2);
const axClamp = (p, x) => { const lim = axLim(p); return clamp(+x || 0, -lim, lim); };
// Setpoints written by a program: w.sp Map id → { TARGET, STATION_SP, SPEED } (cleared by World.resetSim).
export function spGet(w, it, sig) { const o = w.sp && w.sp.get(it.id); return o && o[sig] !== undefined ? o[sig] : undefined; }
function spSet(w, it, sig, v) { let o = w.sp.get(it.id); if (!o) w.sp.set(it.id, o = {}); o[sig] = v; }

// The value of signal sig of item it now (a number; BOOL 0 / 1). An output reads the state of the equipment (what it
// does now); the engine keeps the image of what it last wrote (w.outImg). Unknown sig: NaN.
export function readSig(w, it, sig) {
  const p = it.p, id = it.id;
  switch (it.type) {
    case 'conveyor': {
      const run = w.cmdRun.has(id) ? w.cmdRun.get(id) : +p.run, v = w.cmdV.has(id) ? w.cmdV.get(id) : +w.ep(it).v;
      if (sig === 'RUN') return B(run);
      if (sig === 'SPEED') return v;
      if (sig === 'RUNNING') return B(w.t > 0 && run && v > 0);
      break;
    }
    case 'rotary': {
      if (sig === 'INDEX' || sig === 'GOTO' || sig === 'HOME') return 0;
      if (sig === 'STATION_SP') { const s = spGet(w, it, sig); return s === undefined ? 0 : s; }
      if (sig === 'INPOS') return B(w.rotaryIdle(it));
      if (sig === 'BUSY') return B(!w.rotaryIdle(it));
      if (sig === 'STATION') return w.rotStation(it);
      break;
    }
    case 'linear': {
      if (sig === 'GO_A' || sig === 'GO_B' || sig === 'GO') return 0;
      if (sig === 'TARGET') { const s = spGet(w, it, sig); return s === undefined ? axClamp(p, p.A) : s; }
      if (sig === 'POS') return w.linPos(it);
      if (sig === 'AT_A' || sig === 'AT_B') return B(Math.abs(w.linPos(it) - axClamp(p, sig === 'AT_A' ? p.A : p.B)) <= 0.5 + 1e-9);
      if (sig === 'INPOS') return B(w.axisInPos(it));
      if (sig === 'BUSY') return B(!w.axisInPos(it));
      break;
    }
    case 'aircyl': case 'gripper': case 'cup': return w.actRead(it, sig);
    case 'pusher': {
      if (sig === 'FIRE') return 0;
      const st = w.push.get(id), y = w.pushY(it), S = +p.S;
      if (sig === 'EXT') return B(st && st.hold && st.tr == null);
      if (sig === 'AT_EXT') return B(y >= S - 1e-6);
      if (sig === 'AT_RET') return B(y <= 1e-6);
      if (sig === 'BUSY') return B(st);
      break;
    }
    case 'sensor': {
      const st = w.sens.get(id);
      if (sig === 'ON') return B(st && st.on);
      if (sig === 'COUNT') return st ? st.n : 0;
      if (sig === 'VALUE') return st && st.value != null && Number.isFinite(+st.value) ? +st.value : NaN;
      if (sig === 'NG' || sig === 'OK') {
        if (!st || !st.on || !st.product) return 0;
        const pr = w.item(st.product);
        return B(pr && pr.insp === sig);
      }
      break;
    }
    case 'camera': {
      const st = w.cams.get(id);
      if (sig === 'TRIG') return 0;
      if (sig === 'COUNT') return st ? st.n : 0;
      if (!st || !st.n) return 0;
      if (sig === 'DONE') return B(!w.camTrig.has(id) || st.t >= w.camTrig.get(id) - 1e-9);
      if (sig === 'OK' || sig === 'NG') return B(st.result === sig);
      break;
    }
    case 'motor': case 'servo': {
      if (sig !== 'RPM') break;
      const E = hostOf(w.doc.items, it), d = E && w.drvNow(E);
      return d ? d.motorRpm : 0;
    }
    default: break;
  }
  return NaN;
}

// Write signal sig of item it. level: v 0 | 1 (called on change); pulse: called only with 1 on a rising edge;
// setpoint: a number; v === null: release (a program reset: spec §5.8): a conveyor's RUN / SPEED go back to its
// State / speed, a single solenoid valve drops (cylinder retracts, gripper opens), a double one holds, a cup's vacuum
// goes off, a pusher held out retracts; pulses and setpoints do nothing. Unknown sig: nothing.
export function writeSig(w, it, sig, v) {
  const p = it.p, id = it.id, rel = v === null || v === undefined;
  switch (it.type) {
    case 'conveyor':
      if (sig === 'RUN') { if (rel) w.cmdRun.delete(id); else w.cmdRun.set(id, v ? 1 : 0); }
      else if (sig === 'SPEED') {
        if (rel) { w.cmdV.delete(id); if (w.sp.has(id)) delete w.sp.get(id).SPEED; }
        else {
          // Drive = Set speed: the belt runs at SPEED (a simulation setpoint). Driven by a motor: on an inverter the
          // speed reference (up to the belt speed at 120 Hz); a direct-on-line motor, a servo or a stepper runs at its
          // own speed (the belt does not change and SPEED reads the belt speed: sigProblemsIn warns).
          let x = clamp(+v || 0, 0, 5000);
          if (p.drive === 'motor') { const ch = w.drv(it).ch; if (vfdChain(ch)) x = Math.min(x, vfdTop(it, ch)); else { spSet(w, it, 'SPEED', x); return; } }
          spSet(w, it, 'SPEED', x); w.cmdV.set(id, x);
        }
      }
      return;
    case 'rotary':
      if (rel) return;
      if (sig === 'INDEX') { if (v) w.cmdRotary(it); }
      else if (sig === 'GOTO') { if (v) { const s = spGet(w, it, 'STATION_SP'); w.rotGoto(it, s === undefined ? 0 : s); } }
      else if (sig === 'HOME') { if (v) w.rotGoto(it, 0); }
      else if (sig === 'STATION_SP') spSet(w, it, sig, clamp(Math.trunc(+v || 0), 0, rotStations(p) - 1));
      return;
    case 'linear':
      if (rel) return;
      if (sig === 'GO_A' || sig === 'GO_B') { if (v) w.cmdAxis(it, sig === 'GO_A' ? 'A' : 'B'); }
      else if (sig === 'TARGET') spSet(w, it, sig, axClamp(p, v));
      else if (sig === 'GO') { if (v) { const s = spGet(w, it, 'TARGET'); w.cmdAxisTo(it, s === undefined ? w.linPos(it) : s); } }
      return;
    case 'aircyl': case 'gripper': case 'cup': w.actCmd(it, sig, rel ? null : v ? 1 : 0); return;
    case 'pusher':
      if (sig === 'FIRE') { if (!rel && v) w.firePusher(it); }
      else if (sig === 'EXT') w.pushExt(it, !rel && !!v);
      return;
    case 'camera':
      if (sig === 'TRIG' && !rel && v) {
        w.camTrig.set(id, w.t);
        // the result is a signal for the rules of the next step (as sim.run.trigger gives it)
        const s = w.act({ do: 'camera', id });
        if (s) w.extSig.push(s);
      }
      return;
    default: return;
  }
}

// What is wrong with an output sig of item it used by a program: [{ level: 'warn' | 'error', msg }] (B1's progProblems
// prefixes the step and action). tag: the item's tag, for the messages (default: its name). Only the item itself is
// read; sigProblemsIn also checks a motor drive chain against the document's items.
export function sigProblems(it, sig, tag) {
  const out = [], def = it && sigDef(it, sig);
  if (!def || def.dir !== 'out') return out;
  const p = it.p || {}, nm = tag || it.name;
  if ((it.type === 'rotary' || it.type === 'linear') && p.mode !== 'trig') out.push({ level: 'warn', msg: `${nm} is not in Triggered mode (Motion type), so it does not move` });
  if (it.type === 'aircyl' && sig === 'RET' && p.valve !== 'bi') out.push({ level: 'error', msg: `${nm} has a single solenoid valve: no RET coil (use R / FALSE on EXT)` });
  if (it.type === 'gripper' && sig === 'OPEN' && p.valve !== 'bi') out.push({ level: 'error', msg: `${nm} has a single solenoid valve: no OPEN coil (use R / FALSE on CLOSE)` });
  if (it.type === 'camera' && sig === 'TRIG') {
    if (p.trig === 'off' || !p.trig) out.push({ level: 'warn', msg: `the Trigger of ${nm} is Off, so it does not inspect` });
    else if (p.kind === 'line' && p.trig !== 'logic') out.push({ level: 'warn', msg: `${nm} is a line-scan camera that images each product passing by itself: set its Trigger to By Line Logic to arm it with TRIG` });
  }
  return out;
}
// The same, with the drive chain checked in the document's items (a motor-driven conveyor, axis or table whose chain
// is broken stands still).
export function sigProblemsIn(items, it, sig, tag) {
  const out = sigProblems(it, sig, tag), p = it && it.p;
  // a conveyor's SPEED on a motor that takes no speed reference (R10-16)
  if (it && it.type === 'conveyor' && sig === 'SPEED' && p && p.drive === 'motor') {
    const ch = chainOf(items || [], it), nm = tag || it.name, m = ch.motor;
    if (ch.status === 'ok' && !vfdChain(ch)) {
      const why = m.type === 'servo' ? 'a servo runs at the speed set on it (a pulse train, not a speed reference)'
        : (m.p || {}).kind === 'step' ? 'a stepper runs at the pulse rate set on it (not a speed reference)'
          : 'its AC motor runs direct on line, at one speed (set the motor\'s Speed control to Inverter (VFD) to vary it)';
      out.push({ level: 'warn', msg: `${nm}: SPEED is ignored: ${why}` });
    }
  }
  if (p && p.drive === 'motor' && (it.type === 'conveyor' || it.type === 'linear' || it.type === 'rotary') && sigDef(it, sig) && sigDef(it, sig).dir === 'out') {
    const ch = chainOf(items || [], it);
    if (ch.status !== 'ok') out.push({ level: 'warn', msg: `${tag || it.name} is set to be driven by a motor, but it stands still: ${ch.message}` });
  }
  return out;
}
