// Agent C (tester), round 9: the control systems report (spec section 6; src/simulation/control.js).
// - ioCapacity of every PLC preset (plcC 14/10/2/0/6, plcC32 16/16/2/1/8, plcCx 46/26/6/0/6, plcM 64/32/8/4/0) and of
//   high-speed counter modules (2 channels each).
// - ioDemand on the sample line and on a hand-built line: each sensor kind, cameras by trigger, pushers, axes and
//   tables by mode, conveyors, driving stepper / servo / VFD motor (and the same parts idle, free or broken: 0),
//   spawned and suppressed items not counted.
// - plcIO total / ok / short with one and two PLCs (a suppressed PLC adds nothing); IPC ports vs cameras.
// - controlRows text (⚠ when short) and controlJSON keys.
import { ioCapacity, ioDemand, plcIO, ipcPorts, controlJSON, controlRows } from '../src/simulation/control.js';
import { PRESETS, newItem } from '../src/equipment/catalog.js';
import { demoDoc } from '../src/equipment/sample-line.js';

const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const J = x => JSON.stringify(x);
let n = 0;
const mk = (type, p = {}, parent = null, extra = {}) => { const it = newItem(type, { p }); it.id = type + (++n); it.name = it.id; if (parent) it.parent = { id: parent.id, mount: 'body' }; return Object.assign(it, extra); };
const preset = id => { const pr = PRESETS.find(p => p.id === id); return mk(pr.type, pr.p || {}); };
const cap = c => [c.di, c.dq, c.ai, c.aq, c.hs];

{
  const want = { plcC: [14, 10, 2, 0, 6], plcC32: [16, 16, 2, 1, 8], plcCx: [14 + 32, 10 + 16, 2 + 4, 0, 6], plcM: [64, 32, 8, 4, 0] };
  const bad = Object.entries(want).filter(([id, v]) => J(cap(ioCapacity(preset(id).p))) !== J(v)).map(([id]) => `${id}: ${J(cap(ioCapacity(preset(id).p)))}`);
  ok(!bad.length, 'PLC preset capacities: plcC 14/10/2/0/6, plcC32 16/16/2/1/8, plcCx 46/26/6/0/6, plcM 64/32/8/4/0 (DI/DQ/AI/AQ/HS) · ' + bad.join(' | '));
  ok(preset('plcM').p.psu === 1 && preset('plcM').p.kind === 'modular', 'plcM has a power supply module and is modular');
  ok(J(cap(ioCapacity({ ...newItem('plc').p, nHS: 3 }))) === J([14, 10, 2, 0, 12]), 'high-speed counter modules: 2 channels each (6 + 3·2 = 12)');
  ok(J(cap(ioCapacity({ di: 'x', nDI: 2, cDI: 'y' }))) === J([0, 0, 0, 0, 0]), 'odd params (a hand-edited file): 0, no NaN');
  // the nCM and psu do not add I/O
  ok(J(ioCapacity({ ...newItem('plc').p, nCM: 4, psu: 1 })) === J(ioCapacity(newItem('plc').p)), 'communication modules and the PSU add no I/O');
}
{
  // the sample line: 2 conveyors (2 DQ), a rotary table indexing (1 DQ), two axes reciprocating (4 DQ), a camera with Trigger off (0)
  const d = demoDoc();
  ok(J(ioDemand(d.items)) === J({ di: 0, dq: 7, ai: 0, aq: 0, hs: 0 }), 'sample line demand: DQ 7 (2 conveyors, 1 table, 2 axes × 2), nothing else · ' + J(ioDemand(d.items)));
}
{
  // a hand-built line
  const conv = mk('conveyor', { drive: 'motor' }), conv2 = mk('conveyor', { drive: 'set' });
  const items = [conv, conv2];
  const S = k => mk('sensor', { kind: k }, conv);
  const kinds = ['retro', 'thru', 'diffuse', 'fiber', 'fork', 'color', 'ind', 'cap', 'ultra', 'laser', 'curtain', 'encoder', 'cylsw', 'limit'];
  items.push(...kinds.map(S)); // di: 14 − encoder − ultra − laser = 11; ai 2; hs 1
  items.push(mk('camera', { kind: 'area', trig: 'off' }), mk('camera', { kind: 'area', trig: 'logic' }), mk('camera', { kind: 'area', trig: 'every' }), mk('camera', { kind: 'line', trig: 'pass' }), mk('camera', { kind: 'line', trig: 'logic' }));
  // cameras: di 4 (not off), dq 2 (logic)
  items.push(mk('pusher', {}, conv), mk('pusher', {}, conv)); // dq 2
  items.push(mk('linear', { mode: 'recip' }), mk('linear', { mode: 'stop' }), mk('linear', { mode: 'trig' }), mk('linear', { mode: 'once' })); // dq 6
  items.push(mk('rotary', { mode: 'index' }), mk('rotary', { mode: 'stop' }), mk('rotary', { mode: 'cont' }), mk('rotary', { mode: 'trig' })); // dq 3
  // conveyors: dq 2
  const step = mk('motor', { kind: 'step' }, conv); items.push(step);                  // driving stepper → hs 1
  const R = mk('rotary', { mode: 'stop', drive: 'motor' }); items.push(R);           // a table in mode stop: dq 0
  const sv = mk('servo', {}, R); items.push(sv);                                     // driving servo (table stop, still 'driving') → hs 1
  const L = mk('linear', { mode: 'stop', drive: 'motor' }); items.push(L);
  const vfd = mk('motor', { kind: 'ac', vfd: 1 }, L); items.push(vfd);               // driving VFD motor → aq 1
  items.push(mk('motor', { kind: 'ac', vfd: 1 }, conv2));                             // idle VFD motor (Drive set) → 0
  items.push(mk('motor', { kind: 'step' }), mk('servo', {}), mk('motor', { kind: 'ac', vfd: 1 })); // free → 0
  const conv3 = mk('conveyor', { drive: 'motor' }), m3a = mk('motor', { kind: 'step' }, conv3), m3b = mk('motor', { kind: 'step' }, m3a); items.push(conv3, m3a, m3b); // two motors: broken → 0 (dq +1 for the conveyor)
  items.push(mk('motor', { kind: 'ac', vfd: 0 }, mk('conveyor'))); // a DOL motor never asks an AQ (its parent is not in the list: free)
  items.push(mk('sensor', { kind: 'retro' }, conv, { spawned: true }), mk('conveyor', {}, null, { sup: true }), mk('camera', { trig: 'logic' }, null, { sup: true })); // not counted
  items.push(mk('ipc'), mk('gearbox', {}, step)); // nothing
  ok(J(ioDemand([mk('plc'), mk('ipc'), mk('gearbox')])) === J({ di: 0, dq: 0, ai: 0, aq: 0, hs: 0 }), 'PLCs, IPCs and gearboxes ask no I/O');
  const want = { di: 11 + 4, dq: 2 + 1 + 2 + 2 + 6 + 3, ai: 2, aq: 1, hs: 1 + 1 + 1 };
  const got = ioDemand(items);
  ok(J(got) === J(want), `hand-built line demand: DI 15 (11 switching sensors + 4 inspecting cameras), DQ 16 (3 conveyors, 2 logic cameras, 2 pushers, 3 moving axes × 2, 3 moving tables), AI 2 (ultra, laser), AQ 1 (driving VFD motor), HS 3 (encoder, driving stepper, driving servo) · got ${J(got)} want ${J(want)}`);
  // sensor kinds one by one
  const one = k => ioDemand([conv, mk('sensor', { kind: k }, conv)]);
  const bad = kinds.filter(k => { const d = one(k), e = { di: 0, dq: 1, ai: 0, aq: 0, hs: 0 }; e[k === 'encoder' ? 'hs' : k === 'ultra' || k === 'laser' ? 'ai' : 'di']++; return J(d) !== J(e); });
  ok(!bad.length, 'each sensor kind alone: encoder → HS, ultra / laser → AI, the 11 others → DI · ' + bad.join(','));
  // two PLCs: totals add, ok / short; a suppressed PLC adds nothing
  const p1 = preset('plcC'), p2 = preset('plcCx'), line = [...items, p1];
  const io1 = plcIO(line, p1);
  ok(J(io1.total) === J(ioCapacity(p1.p)) && J(io1.line) === J(want) && io1.ok === false && J(io1.short) === J(['di', 'dq', 'aq']), `one plcC: short of DI (15 > 14), DQ (16 > 10), AQ (1 > 0) · ${J(io1.short)}`);
  const io2 = plcIO([...line, p2], p1);
  ok(J(io2.total) === J({ di: 14 + 46, dq: 10 + 26, ai: 2 + 6, aq: 0, hs: 12 }) && J(io2.short) === J(['aq']) && J(io2.capacity) === J(ioCapacity(p1.p)), `plcC + plcCx: totals add (DI 60, DQ 36, HS 12), short of AQ only · ${J(io2.short)}`);
  const p3 = preset('plcM'), io3 = plcIO([...line, p2, p3], p2);
  ok(io3.ok && io3.short.length === 0, 'plcC + plcCx + plcM: the line fits');
  const io4 = plcIO([...line, p2, { ...p3, sup: true }], p1);
  ok(J(io4.short) === J(['aq']), 'a suppressed modular PLC adds nothing to the total');
  // controlRows text
  const rows = controlRows([...line, p2], p1);
  ok(rows.length === 6 && rows[0][0] === 'Digital inputs' && rows[0][1] === '14 built in (all PLCs 60) · line needs 15' && rows[3][1].startsWith('⚠ 0 built in (all PLCs 0) · line needs 1') && rows[5][1].startsWith('⚠ Short of analog outputs'), 'Properties rows: "14 built in (all PLCs 60) · line needs 15", ⚠ on Analog outputs, the I/O check row · ' + J(rows));
  const r2 = controlRows([conv, p2], p2);
  ok(r2[0][1] === '14 built in + 32 = 46 · line needs 0' && r2[5][1] === 'The line\'s I/O fits', 'a single plcCx: "14 built in + 32 = 46 · line needs 0", the I/O fits (spec 6 wording)');
  const r3 = controlRows([conv, p3], p3);
  ok(r3[0][1] === '64 in modules · line needs 0', 'plcM: "64 in modules"');
  ok(controlRows(items, conv) === undefined || J(controlRows(items, conv)) === '[]', 'no control rows for a conveyor');
}
{
  // IPC ports vs cameras
  const cams = [mk('camera', { trig: 'off' }), mk('camera', { kind: 'line' }), mk('camera', { kind: 'smart' }), mk('camera', {}, null, { sup: true }), mk('camera', {}, null, { spawned: true })];
  const a = preset('ipcBox'), b = preset('hmi7'), c = preset('ipcVis');
  const p1 = ipcPorts([...cams, a], a);
  ok(J(p1) === J({ lan: 4, cameras: 3, total: 4, ok: true }), 'ipcBox (4 GigE) with 3 cameras (a suppressed one not counted): ok · ' + J(p1));
  const p2 = ipcPorts([...cams, b], b);
  ok(J(p2) === J({ lan: 1, cameras: 3, total: 1, ok: false }), 'HMI 7" (1 port) with 3 cameras: short · ' + J(p2));
  const p3 = ipcPorts([...cams, b, c], b);
  ok(J(p3) === J({ lan: 1, cameras: 3, total: 9, ok: true }), 'HMI + vision IPC (8): total 9 · ' + J(p3));
  ok(J(controlRows([...cams, b], b)) === J([['GigE ports', '⚠ 1 · cameras in the line 3']]) && J(controlRows([...cams, b, c], b)) === J([['GigE ports', '1 (all IPCs 9) · cameras in the line 3']]), 'IPC Properties row: "⚠ 1 · cameras in the line 3"; with two IPCs "(all IPCs 9)"');
  ok(J(Object.keys(controlJSON(cams, a))) === '["ports"]' && J(Object.keys(controlJSON(cams, preset('plcC')))) === '["io"]' && controlJSON(cams, cams[0]) === null && controlJSON(cams, null) === null, 'controlJSON: { ports } / { io } / null');
  const lanPresets = { ipcBox: 4, ipcVis: 8, ipcPanel: 2, hmi7: 1, ipcRack: 4, ipcDin: 2 };
  ok(Object.entries(lanPresets).every(([id, l]) => ipcPorts([], preset(id)).lan === l), 'IPC presets: LAN ports 4 / 8 / 2 / 1 / 4 / 2');
}
