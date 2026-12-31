// Control systems report (round 9): what a PLC offers against what the line needs, and an industrial PC's GigE
// ports against the line's cameras. Pure (no THREE, no DOM): sim.line.get (api/items.js: io, ports) and the
// Properties panel (ui/properties.js: calc rows) read it. PLCs and IPCs do not change the simulation.
//
// The line's I/O demand counts what a PLC wires, as the I/O Tags table of the Program lists it (round 10 fix 3: the
// PLC's "line needs" and Assign all of the I/O Tags tab count the same signals):
//   di, dq, ai, aq  1 per signal with that PLC class (SignalDef phys, simulation/mech-io.js) of every component with
//       a tag: e.g. di a switching sensor's ON, a cylinder's AT_EXT / AT_RET (its reed switches), a gripper's CLOSED /
//       OPENED, a cup's HOLD, a table's INPOS, an axis's AT_A / AT_B, a camera's DONE / OK / NG; dq a conveyor's RUN,
//       a pusher's EXT, an axis's GO_A / GO_B, a table's INDEX, a camera's TRIG, a valve coil (EXT / CLOSE, and RET /
//       OPEN on a double solenoid valve only), a cup's VAC; ai a distance sensor's VALUE; aq a conveyor's SPEED only
//       when an AC motor on an inverter drives it (the inverter's speed reference; round 10 fix 4: with Drive = Set
//       speed SPEED is a simulation setpoint, a direct-on-line motor runs on a contactor (RUN), a servo or a stepper
//       on a pulse train (hs): mech-io.js physOf)
//   hs  1 per encoder, 1 per stepper or servo that drives equipment (its pulse train): no address class, so Assign
//       gives them none
// Suppressed equipment and products made by a feeder are not counted.
import { sKind } from '../equipment/kinds.js';
import { partStatus } from './drive.js';
import { hasSig, physOf, signalsOf, tagPrefix } from './mech-io.js';

export const IO_KEYS = ['di', 'dq', 'ai', 'aq', 'hs'];
const IO_LABEL = { di: 'Digital inputs', dq: 'Digital outputs', ai: 'Analog inputs', aq: 'Analog outputs', hs: 'High-speed counters' };
const n0 = v => { const x = +v; return Number.isFinite(x) ? x : 0; };
// the items of the line: not made by a feeder during a run, not suppressed
const lineItems = items => items.filter(i => i && !i.spawned && !i.sup);

// What one PLC offers: its built-in I/O plus its modules (a high-speed counter module has 2 channels).
export function ioCapacity(p) {
  return {
    di: n0(p.di) + n0(p.nDI) * n0(p.cDI), dq: n0(p.dq) + n0(p.nDQ) * n0(p.cDQ),
    ai: n0(p.ai) + n0(p.nAI) * n0(p.cAI), aq: n0(p.aq) + n0(p.nAQ) * n0(p.cAQ), hs: n0(p.hs) + 2 * n0(p.nHS),
  };
}

// What the line needs (see the table at the top of this file).
export function ioDemand(items) {
  const d = { di: 0, dq: 0, ai: 0, aq: 0, hs: 0 }, all = lineItems(items);
  for (const it of all) {
    if (tagPrefix(it)) for (const g of signalsOf(it)) { const c = physOf(items, it, g); if (c && c in d && hasSig(it, g)) d[c]++; }
    if (it.type === 'sensor' && sKind(it.p || {}) === 'encoder') d.hs++;
    else if ((it.type === 'servo' || (it.type === 'motor' && (it.p || {}).kind === 'step')) && partStatus(items, it) === 'driving') d.hs++;
  }
  return d;
}

// sim.line.get(plc).io: { capacity, line, total (every PLC of the line), ok, short (the signals the line needs more of) }
export function plcIO(items, it) {
  const capacity = ioCapacity(it.p || {}), line = ioDemand(items), total = { di: 0, dq: 0, ai: 0, aq: 0, hs: 0 };
  for (const q of lineItems(items)) if (q.type === 'plc') { const c = ioCapacity(q.p || {}); for (const k of IO_KEYS) total[k] += c[k]; }
  const short = IO_KEYS.filter(k => line[k] > total[k]);
  return { capacity, line, total, ok: !short.length, short };
}
// sim.line.get(ipc).ports: { lan, cameras (camera items of the line), total (GigE ports of every IPC of the line), ok }
export function ipcPorts(items, it) {
  const all = lineItems(items), lan = n0((it.p || {}).lan);
  const cameras = all.filter(i => i.type === 'camera').length, total = all.filter(i => i.type === 'ipc').reduce((s, i) => s + n0((i.p || {}).lan), 0);
  return { lan, cameras, total, ok: cameras <= total };
}

// The keys a control item adds to sim.line.get (itemJSON): { io } for a PLC, { ports } for an IPC, null for any other
// type (so it can be spread: { ...controlJSON(items, it) }).
export function controlJSON(items, it) {
  if (!it) return null;
  if (it.type === 'plc') return { io: plcIO(items, it) };
  if (it.type === 'ipc') return { ports: ipcPorts(items, it) };
  return null;
}

// The Properties calc rows ([label, value] pairs) of a PLC or an IPC; [] for any other type. ⚠ marks a signal the
// line needs more of than its PLCs offer (or more cameras than GigE ports).
export function controlRows(items, it) {
  if (!it || (it.type !== 'plc' && it.type !== 'ipc')) return [];
  const rows = [];
  if (it.type === 'plc') {
    const p = it.p || {}, io = plcIO(items, it), many = lineItems(items).filter(i => i.type === 'plc').length > 1;
    const built = { di: n0(p.di), dq: n0(p.dq), ai: n0(p.ai), aq: n0(p.aq), hs: n0(p.hs) };
    for (const k of IO_KEYS) {
      const b = built[k], m = io.capacity[k] - b, have = b && m ? `${b} built in + ${m} = ${io.capacity[k]}` : m ? `${m} in modules` : `${b} built in`;
      rows.push([IO_LABEL[k], `${io.short.includes(k) ? '⚠ ' : ''}${have}${many ? ` (all PLCs ${io.total[k]})` : ''} · line needs ${io.line[k]}`]);
    }
    rows.push(['I/O check', io.ok ? 'The line\'s I/O fits' : `⚠ Short of ${io.short.map(k => IO_LABEL[k].toLowerCase()).join(', ')}: add modules or a PLC`]);
  } else {
    const o = ipcPorts(items, it), many = lineItems(items).filter(i => i.type === 'ipc').length > 1;
    rows.push(['GigE ports', `${o.ok ? '' : '⚠ '}${o.lan}${many ? ` (all IPCs ${o.total})` : ''} · cameras in the line ${o.cameras}`]);
  }
  return rows;
}
