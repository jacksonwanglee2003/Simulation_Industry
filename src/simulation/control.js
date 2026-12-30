// Control systems report (round 9): what a PLC offers against what the line needs, and an industrial PC's GigE
// ports against the line's cameras. Pure (no THREE, no DOM): sim.line.get (api/items.js: io, ports) and the
// Properties panel (ui/properties.js: calc rows) read it. PLCs and IPCs do not change the simulation.
//
// The line's I/O demand counts one signal per thing a PLC would wire (typical machine practice):
//   di  1 per switching sensor (every kind but the encoder and the ultrasonic / laser distance sensors), 1 per camera
//       that inspects (trigger not off: its result)
//   ai  1 per ultrasonic or laser distance sensor (its analog value)
//   hs  1 per encoder, 1 per stepper or servo that drives equipment (its pulse train)
//   dq  1 per conveyor (its motor contactor or inverter run), 1 per reject pusher (its valve), 2 per linear axis that
//       moves (to A / to B), 1 per rotary table that moves, 1 per camera triggered by Line Logic (its trigger),
//       1 per air cylinder or gripper on a single solenoid valve (coil 14) and 2 on a double solenoid valve (coils 14
//       and 12, as the I/O Tags list them), 1 per vacuum cup (its vacuum valve)
//   aq  1 per AC motor on an inverter that drives equipment (its speed reference)
import { sKind } from '../equipment/kinds.js';
import { partStatus } from './drive.js';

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
    const p = it.p || {};
    switch (it.type) {
      case 'sensor': { const k = sKind(p); if (k === 'encoder') d.hs++; else if (k === 'ultra' || k === 'laser') d.ai++; else d.di++; break; }
      case 'camera': { const t = p.trig || 'off'; if (t !== 'off') d.di++; if (t === 'logic') d.dq++; break; }
      case 'conveyor': d.dq++; break;
      case 'pusher': d.dq++; break;
      case 'aircyl': case 'gripper': d.dq += p.valve === 'bi' ? 2 : 1; break;
      case 'cup': d.dq++; break;
      case 'linear': if (p.mode !== 'stop') d.dq += 2; break;
      case 'rotary': if (p.mode !== 'stop') d.dq++; break;
      case 'servo': if (partStatus(items, it) === 'driving') d.hs++; break;
      case 'motor':
        if (p.kind === 'step') { if (partStatus(items, it) === 'driving') d.hs++; }
        else if (+p.vfd === 1 && partStatus(items, it) === 'driving') d.aq++;
        break;
      default: break;
    }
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
