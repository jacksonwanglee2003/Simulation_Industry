// Agent C (tester), round 9: the window.sim API of motors, gearboxes, PLC and IPC (spec sections 1, 5, 6, 7).
// - types(): the fields, kinds, options, min / max and defaults of section 1 (motor, gearbox, plc, ipc; conveyor /
//   linear / rotary Drive fields; servo rpm).
// - BAD_ARG matrix (section 7) on update and add, a refused patch changes nothing; kind-specific keys for another kind;
//   a kind switch keeps the other kind's values.
// - get → update round trip of every new preset; drive / io / ports JSON shapes and the worked numbers.
// - run.equipment(): motors / gearboxes while running, at a dwell and after Reset; conveyors[].speed effective.
// - attach: snap by default (shaft to shaft, onto equipment), snap: false keeps the pose, one Undo step; add({ on })
//   a drive part without pos snaps, with pos / rot not; old pairs (servo on a Drive 'set' conveyor, sensor on a
//   conveyor) as before; a motor on a PLC is refused.
import * as THREE from 'three';
import { simPage } from './lib/sim-page.mjs';
import * as G from '../src/equipment/drive-geo.js';

const P = await simPage(), { ok, sim, d, w, S, A } = P;
const J = x => JSON.stringify(x);
const E = async f => { try { await f(); return 'none'; } catch (e) { return `${e.code} ${e.message}`; } };
const D2R = Math.PI / 180;
const near = (a, b, e) => Number.isFinite(a) && Math.abs(a - b) <= e;
const portW = (id, q) => { const g = A.world.rt.get(id).g; g.updateMatrixWorld(true); return g.matrixWorld.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(...q.pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...q.rot.map(a => a * D2R), 'ZYX')), new THREE.Vector3(1, 1, 1))); };
const pos = m => new THREE.Vector3().setFromMatrixPosition(m), xax = m => new THREE.Vector3().setFromMatrixColumn(m, 0).normalize();
const same = (a, b) => pos(a).distanceTo(pos(b)) < 1e-3 && xax(a).dot(xax(b)) > 0.999999;
const item = id => S.doc.items.find(i => i.id === id);
const outOn = (child, kind, parent, pk) => same(portW(child, G.ports(item(child))[kind]), portW(parent, G.ports(item(parent))[pk]));
const atDrive = (part, E) => same(portW(part, G.ports(item(part)).out), portW(E, G.drivePoint(item(E))));

sim.app.new({ title: 'r9 api' });
// ======== types()
{
  const T = Object.fromEntries(sim.line.types().map(t => [t.type, t])), f = (t, k) => T[t].params.find(p => p.key === k);
  const opts = (t, k) => f(t, k).options.map(o => o.value);
  const bad = [];
  const chk = (c, m) => { if (!c) bad.push(m); };
  chk(J(T.motor.params.map(p => p.key)) === J(['kind', 'P', 'poles', 'mnt', 'st', 'step', 'hz', 'vfd', 'fo', 'ms', 'fp']), 'motor keys ' + T.motor.params.map(p => p.key));
  chk(J(opts('motor', 'kind')) === J(['ac', 'step']) && J(opts('motor', 'P')) === J([0.18, 0.25, 0.37, 0.55, 0.75, 1.1, 1.5, 2.2, 3, 4, 5.5]) && J(opts('motor', 'poles')) === J([2, 4, 6]) && J(opts('motor', 'mnt')) === J(['B3', 'B5', 'B14']), 'motor options');
  chk(J(opts('motor', 'st')) === J(['17S', '17M', '17L', '23S', '23L', '34S', '34L']) && J(opts('motor', 'step')) === J([1.8, 0.9]) && J(opts('motor', 'hz')) === J([50, 60]) && J(opts('motor', 'vfd')) === J([0, 1]) && J(opts('motor', 'ms')) === J([1, 2, 4, 8, 16, 32, 64, 128, 256]), 'motor options 2');
  chk(J(f('motor', 'P').kinds) === '["ac"]' && J(f('motor', 'poles').kinds) === '["ac"]' && J(f('motor', 'mnt').kinds) === '["ac"]' && J(f('motor', 'hz').kinds) === '["ac"]' && J(f('motor', 'vfd').kinds) === '["ac"]' && J(f('motor', 'fo').kinds) === '["ac"]' && J(f('motor', 'st').kinds) === '["step"]' && J(f('motor', 'step').kinds) === '["step"]' && J(f('motor', 'ms').kinds) === '["step"]' && J(f('motor', 'fp').kinds) === '["step"]' && !f('motor', 'kind').kinds, 'motor kinds');
  chk(f('motor', 'fo').min === 1 && f('motor', 'fo').max === 120 && f('motor', 'fo').unit === 'Hz' && f('motor', 'fp').min === 0 && f('motor', 'fp').max === 500 && f('motor', 'fp').unit === 'kHz' && f('motor', 'P').unit === 'kW', 'motor fo / fp ranges, units');
  chk(J(T.motor.params.map(p => p.default)) === J(['ac', 0.75, 4, 'B3', '23L', 1.8, 50, 0, 50, 8, 8]), 'motor defaults ' + J(T.motor.params.map(p => p.default)));
  chk(J(T.gearbox.params.map(p => p.key)) === J(['kind', 'ratio', 'eff', 'F', 'a', 'sz']) && J(opts('gearbox', 'kind')) === J(['pl', 'worm', 'helical', 'bevel']) && f('gearbox', 'ratio').min === 1 && f('gearbox', 'ratio').max === 1000 && f('gearbox', 'eff').min === 0 && f('gearbox', 'eff').max === 100 && f('gearbox', 'eff').unit === '%', 'gearbox keys / ratio / eff');
  chk(J(opts('gearbox', 'F')) === J([42, 60, 90, 115, 142]) && J(opts('gearbox', 'a')) === J([30, 40, 50, 63, 75, 90, 110]) && J(opts('gearbox', 'sz')) === J([1, 2, 3, 4, 5]) && J(f('gearbox', 'F').kinds) === '["pl"]' && J(f('gearbox', 'a').kinds) === '["worm"]' && J(f('gearbox', 'sz').kinds) === '["helical","bevel"]' && !f('gearbox', 'ratio').kinds && !f('gearbox', 'eff').kinds, 'gearbox sizes and kinds');
  chk(J(T.gearbox.params.map(p => p.default)) === J(['pl', 10, 0, 60, 50, 2]), 'gearbox defaults');
  const plcKeys = ['kind', 'cw', 'H', 'Dp', 'mw', 'di', 'dq', 'ai', 'aq', 'hs', 'nDI', 'cDI', 'nDQ', 'cDQ', 'nAI', 'cAI', 'nAQ', 'cAQ', 'nHS', 'nCM', 'psu'];
  chk(J(T.plc.params.map(p => p.key).sort()) === J(plcKeys.slice().sort()) && T.plc.params.every(p => !p.kinds), 'plc keys, no kinds ' + T.plc.params.map(p => p.key));
  chk(['di', 'dq', 'ai', 'aq'].every(k => f('plc', k).int && f('plc', k).min === 0 && f('plc', k).max === 256) && f('plc', 'hs').max === 16 && ['nDI', 'nDQ', 'nAI', 'nAQ'].every(k => f('plc', k).int && f('plc', k).max === 16) && f('plc', 'nHS').max === 8 && f('plc', 'nCM').max === 8, 'plc counts int, ranges');
  chk(J(opts('plc', 'cDI')) === J([8, 16, 32]) && J(opts('plc', 'cDQ')) === J([8, 16, 32]) && J(opts('plc', 'cAI')) === J([2, 4, 8]) && J(opts('plc', 'cAQ')) === J([2, 4]) && J(opts('plc', 'psu')) === J([0, 1]) && J(opts('plc', 'kind')) === J(['compact', 'modular']) && f('plc', 'cw').min === 20 && f('plc', 'H').min === 40 && f('plc', 'Dp').min === 30 && f('plc', 'mw').min === 10, 'plc options and sizes');
  chk(J(T.ipc.params.map(p => p.key)) === J(['kind', 'cls', 'scr', 'U', 'cpu', 'lan', 'gpu']) && J(opts('ipc', 'kind')) === J(['box', 'panel', 'rack', 'din']) && J(opts('ipc', 'cls')) === J(['S', 'M', 'L']) && J(opts('ipc', 'scr')) === J([7, 10.1, 12.1, 15.6, 18.5, 21.5]) && J(opts('ipc', 'U')) === J([1, 2, 4]) && J(opts('ipc', 'cpu')) === J(['atom', 'i3', 'i5', 'i7', 'i9']) && J(opts('ipc', 'gpu')) === J([0, 1]), 'ipc keys / options');
  chk(J(f('ipc', 'cls').kinds) === '["box"]' && J(f('ipc', 'scr').kinds) === '["panel"]' && J(f('ipc', 'U').kinds) === '["rack"]' && !f('ipc', 'cpu').kinds && !f('ipc', 'lan').kinds && f('ipc', 'lan').int && f('ipc', 'lan').max === 16, 'ipc kinds');
  for (const t of ['conveyor', 'linear', 'rotary']) chk(J(opts(t, 'drive')) === J(['set', 'motor']) && f(t, 'drive').default === 'set', t + ' drive');
  chk(f('conveyor', 'drum').min === 10 && f('conveyor', 'drum').default === 100 && f('conveyor', 'drum').unit === 'mm' && f('linear', 'lead').min === 0.1 && f('linear', 'lead').default === 10 && f('rotary', 'itab').min === 1 && f('rotary', 'itab').default === 1, 'drum / lead / itab');
  // Drive is the first motion field; the transmission field right after it
  const mk = t => { const ks = T[t].params.map(p => p.key); return ks.indexOf('drive'); };
  chk(['conveyor', 'linear', 'rotary'].every(t => { const ks = T[t].params.map(p => p.key), i = ks.indexOf('drive'); return ks[i + 1] === { conveyor: 'drum', linear: 'lead', rotary: 'itab' }[t]; }), 'transmission field right after drive');
  chk(f('servo', 'rpm').min === 0 && f('servo', 'rpm').max === 6000 && f('servo', 'rpm').default === 3000 && f('servo', 'rpm').unit === 'rpm', 'servo rpm');
  ok(!bad.length, 'types(): fields, options, kinds, min / max, units and defaults of motor, gearbox, PLC, IPC and the Drive fields as section 1 · ' + bad.join(' | '));
}

// ======== BAD_ARG matrix
{
  const m = sim.line.add({ preset: 'acm075', pos: [0, 0, 0] }), st = sim.line.add({ preset: 'step23', pos: [600, 0, 0] }), g = sim.line.add({ preset: 'gbPl10', pos: [1200, 0, 0] });
  const sv = sim.line.add({ preset: 'servo400', pos: [1800, 0, 0] }), L = sim.line.add({ preset: 'axisX' in {} ? 'axisX' : sim.line.presets().find(p => p.type === 'linear').id, pos: [0, 2000, 0] });
  const R = sim.line.add({ preset: sim.line.presets().find(p => p.type === 'rotary').id, pos: [2000, 2000, 0] }), C = sim.line.add({ preset: 'conv', pos: [0, 4000, 0] });
  const pc = sim.line.add({ preset: 'ipcBox', pos: [3000, 0, 0] }), pl = sim.line.add({ preset: 'plcC', pos: [3600, 0, 0] });
  const cases = [
    [g, { ratio: 0.5 }], [g, { ratio: 1001 }], [g, { eff: 101 }], [g, { eff: -1 }], [m, { fo: 200 }], [m, { fo: 0.5 }], [sv, { rpm: 7000 }], [sv, { rpm: -1 }], [L, { lead: 0 }], [R, { itab: 0.5 }], [C, { drum: 5 }],
    [pc, { lan: 2.5 }], [pc, { lan: 17 }], [pl, { di: 1.5 }], [pl, { nDI: 17 }], [pl, { cDI: 12 }], [pl, { psu: 2 }],
    [m, { kind: 'dc' }], [m, { P: 0.2 }], [m, { poles: 8 }], [m, { mnt: 'B35' }], [st, { st: '42' }], [st, { ms: 3 }], [st, { fp: 600 }], [C, { drive: 'yes' }], [L, { drive: true }], [g, { kind: 'spur' }], [g, { F: 70 }], [pc, { kind: 'tablet' }], [pc, { scr: 14 }],
    [m, { speed: 1 }], [g, { foo: 1 }], [pl, { lan: 1 }], [pc, { di: 1 }], [m, { ratio: 10 }], [g, { rpm: 100 }],
    [m, { fp: 10 }], [m, { st: '17S' }], [m, { ms: 16 }], [st, { P: 1.5 }], [st, { vfd: 1 }], [st, { hz: 60 }], [g, { a: 40 }], [g, { sz: 3 }], [pc, { scr: 7 }], [pc, { U: 2 }],
    [m, { kind: 'ac', fp: 10 }], [g, { kind: 'worm', F: 90 }], [st, { kind: 'ac', st: '34S' }],
    [m, { fo: '50' }], [g, { ratio: '10' }], [g, { ratio: NaN }],
  ];
  const bad = [];
  for (const [it, params] of cases) {
    const before = J(sim.line.get(it.id).params), r = await E(() => sim.line.update(it.id, { params }));
    if (!r.startsWith('BAD_ARG')) bad.push(`${it.name} ${J(params)}: ${r}`);
    if (J(sim.line.get(it.id).params) !== before) bad.push(`${it.name} ${J(params)} changed params`);
  }
  ok(!bad.length, `BAD_ARG for every out-of-range value, bad option, unknown key and kind-specific key of another kind (${cases.length} patches); a refused patch changes nothing · ` + bad.slice(0, 6).join(' | '));
  const fpErr = await E(() => sim.line.update(m.id, { params: { fp: 10 } })), gErr = await E(() => sim.line.update(g.id, { params: { a: 40 } }));
  ok(/'?step'?/.test(fpErr) && /'?worm'?/.test(gErr), `the BAD_ARG for a kind-specific key names its kind (fp → step, a → worm) · ${fpErr.slice(0, 140)} · ${gErr.slice(0, 140)}`);
  // add with bad params is refused and adds nothing
  const n0 = S.doc.items.length, a1 = await E(() => sim.line.add({ preset: 'gbPl10', params: { ratio: 0 } })), a2 = await E(() => sim.line.add({ type: 'motor', params: { kind: 'ac', fp: 10 } })), a3 = await E(() => sim.line.add({ preset: 'plcC', params: { nDI: 2.5 } }));
  ok(a1.startsWith('BAD_ARG') && a2.startsWith('BAD_ARG') && a3.startsWith('BAD_ARG') && S.doc.items.length === n0, 'add with ratio 0 / an AC motor given fp / nDI 2.5: BAD_ARG, nothing added');
  // accepted: the kind and its keys in one patch; a kind switch keeps the other kind's values
  const ok1 = await E(() => sim.line.update(m.id, { params: { kind: 'step', st: '17S', fp: 10 } }));
  const p1 = sim.line.get(m.id).params;
  ok(ok1 === 'none' && p1.kind === 'step' && p1.st === '17S' && p1.fp === 10 && p1.P === 0.75 && p1.poles === 4 && p1.mnt === 'B3', 'kind and its keys in one patch: accepted; the AC values (P, poles, mnt) are kept for a switch back · ' + J(p1));
  await E(() => sim.line.update(m.id, { params: { kind: 'ac' } }));
  const p2 = sim.line.get(m.id).params, d2 = sim.line.get(m.id).drive;
  ok(p2.kind === 'ac' && p2.st === '17S' && d2.kind === 'ac' && d2.rpm === 1440, 'switched back to AC: 1440 rpm again, the stepper size kept hidden');
  ok((await E(() => sim.line.update(g.id, { params: { kind: 'worm', a: 63, ratio: 40 } }))) === 'none' && sim.line.get(g.id).drive.kind === 'worm' && sim.line.get(g.id).drive.efficiency === 0.67 && sim.line.get(g.id).params.F === 60, 'gearbox pl → worm with a and ratio: accepted, η 0.67, F kept');
  ok((await E(() => sim.line.update(g.id, { params: { ratio: 17.33 } }))) === 'none' && sim.line.get(g.id).params.ratio === 17.33, 'a catalogue ratio 17.33 is accepted as typed');
  ok((await E(() => sim.line.update(sv.id, { params: { rpm: 6000 } }))) === 'none' && (await E(() => sim.line.update(sv.id, { params: { rpm: 0 } }))) === 'none', 'servo rpm 6000 and 0 accepted');
  for (const id of [m, st, g, sv, L, R, C, pc, pl].map(x => x.id)) sim.line.remove(id);
}

// ======== get → update round trips; JSON shapes
{
  sim.app.new({ title: 'r9 round trip' });
  const NEW = ['acm075', 'acm037f', 'acm22vfd', 'step17', 'step23', 'step34', 'gbPl10', 'gbPl50', 'gbWorm30', 'gbHel20', 'gbBev20', 'plcC', 'plcC32', 'plcCx', 'plcM', 'ipcBox', 'ipcVis', 'ipcPanel', 'hmi7', 'ipcRack', 'ipcDin', 'servo400', 'servoGb', 'conv', 'convRoll'];
  const bad = [];
  let x = 0;
  for (const id of NEW) {
    const it = sim.line.add({ preset: id, pos: [x, 0, 0] }); x += 800;
    const g = sim.line.get(it.id), r = await E(() => sim.line.update(it.id, { params: g.params, pos: g.pos, rot: g.rot, name: g.name, color: g.color }));
    if (r !== 'none') bad.push(`${id}: ${r}`);
    else if (J(sim.line.get(it.id)) !== J(g)) bad.push(`${id}: changed`);
  }
  ok(!bad.length, `get → update round trip of ${NEW.length} presets (every new one, servos, conveyors): accepted, nothing changes · ` + bad.slice(0, 4).join(' | '));
  const g = sim.line.get(S.doc.items.find(i => i.type === 'gearbox').id).drive, m = sim.line.get(S.doc.items.find(i => i.type === 'motor').id).drive, sv = sim.line.get(S.doc.items.find(i => i.type === 'servo').id).drive;
  ok(J(Object.keys(m).sort()) === J(['drives', 'efficiency', 'frame', 'gearboxes', 'kind', 'message', 'outRpm', 'outTorque', 'power', 'ratedRpm', 'ratedTorque', 'ratio', 'rpm', 'slip', 'status', 'syncRpm', 'torque', 'warnings'].sort()), 'motor drive keys (AC): kind, rpm, ratedRpm, ratedTorque, torque, power, frame, syncRpm, slip, status, message, drives, gearboxes, ratio, efficiency, outRpm, outTorque, warnings · ' + Object.keys(m));
  const st = sim.line.get(S.doc.items.find(i => i.type === 'motor' && i.p.kind === 'step').id).drive;
  ok('stepsPerRev' in st && 'maxRpm' in st && !('syncRpm' in st) && st.power === null && st.kind === 'step', 'stepper drive: stepsPerRev, maxRpm, power null, no syncRpm');
  ok(J(Object.keys(g).sort()) === J(['drives', 'efficiency', 'inRange', 'inRpm', 'kind', 'message', 'motor', 'outRpm', 'outTorque', 'ratedTorque', 'ratio', 'selfLocking', 'stages', 'status', 'typicalEfficiency', 'warnings'].sort()) && g.inRpm === null && g.motor === null, 'gearbox drive keys; a lone gearbox: inRpm / motor null');
  ok(sv.kind === 'servo' && sv.maxRpm === 6000 && sv.status === 'free', 'servo drive: kind servo, maxRpm, free');
  const c = sim.line.get(S.doc.items.find(i => i.type === 'conveyor').id);
  ok(!('drive' in c) && c.params.drive === 'set' && c.params.drum === 100, 'a Drive \'set\' conveyor has no drive key; params gain drive and drum');
  const pl = sim.line.get(S.doc.items.find(i => i.type === 'plc').id), pc = sim.line.get(S.doc.items.find(i => i.type === 'ipc').id);
  ok(J(Object.keys(pl.io).sort()) === J(['capacity', 'line', 'ok', 'short', 'total']) && J(Object.keys(pc.ports).sort()) === J(['cameras', 'lan', 'ok', 'total']) && pl.io.total.di === 14 + 16 + 46 + 64, 'plc io { capacity, line, total, ok, short } (total over the 4 PLCs), ipc ports { lan, cameras, total, ok }');
}

// ======== the worked chain through the API; run.equipment
{
  sim.app.new({ title: 'r9 worked' });
  const C = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 4000, drive: 'motor', drum: 100 } });
  const m = sim.line.add({ preset: 'acm075', on: C.id }), g = sim.line.add({ preset: 'gbPl50', on: m.id, params: { ratio: 20 } });
  const d = sim.line.get(C.id).drive;
  ok(d && d.status === 'ok' && d.motor === m.id && J(d.gearboxes) === J([g.id]) && d.motorRpm === 1440 && d.ratio === 20 && d.efficiency === 0.94 && d.outRpm === 72 && d.speed === 376.991 && d.outTorque === 93.51 && d.unit === 'mm/s' && d.drum === 100 && J(d.warnings) === '[]', 'conveyor drive (rounded 1e-3): 1440 rpm, i 20, η 0.94, 72 rpm, 376.991 mm/s, 93.51 Nm · ' + J(d));
  ok(J(Object.keys(d)) === J(['status', 'message', 'motor', 'gearboxes', 'motorRpm', 'ratio', 'efficiency', 'outRpm', 'motorTorque', 'outTorque', 'speed', 'unit', 'drum', 'warnings']), 'conveyor drive keys as section 7 · ' + Object.keys(d));
  const md = sim.line.get(m.id).drive, gd = sim.line.get(g.id).drive;
  ok(md.status === 'driving' && md.drives === C.id && md.outRpm === 72 && gd.status === 'driving' && gd.inRpm === 1440 && gd.outRpm === 72 && gd.outTorque === 93.51 && gd.motor === m.id, 'motor and gearbox reports: driving, drives the conveyor, 1440 → 72 rpm');
  // run.equipment before, while running, after Reset
  const e0 = sim.run.equipment(), mo0 = e0.motors.find(x => x.id === m.id);
  ok(mo0 && mo0.running === false && mo0.rpm === 0 && e0.conveyors.find(x => x.id === C.id).speed === 376.991, 'before the run: motor not running (rpm 0); conveyor speed 376.991 (effective)');
  sim.run.advance(2);
  const e1 = sim.run.equipment(), mo = e1.motors.find(x => x.id === m.id), go = e1.gearboxes.find(x => x.id === g.id);
  ok(J(Object.keys(mo)) === J(['id', 'name', 'type', 'kind', 'drives', 'running', 'rpm', 'outRpm']) && mo.running && mo.rpm === 1440 && mo.outRpm === 72 && mo.type === 'motor' && mo.kind === 'ac' && mo.drives === C.id, 'running: motors [{ id, name, type, kind, drives, running, rpm 1440, outRpm 72 }] · ' + J(mo));
  ok(J(Object.keys(go)) === J(['id', 'name', 'drives', 'inRpm', 'outRpm']) && go.inRpm === 1440 && go.outRpm === 72 && go.drives === C.id, 'gearboxes [{ id, name, drives, inRpm 1440, outRpm 72 }]');
  ok(near(sim.run.poses().find(p => p.id === C.id) ? 1 : 1, 1, 0) && near(A.world.belt.get(C.id), 2 * 376.99111843, 0.01), 'belt travel after 2 s = 2 × 376.991 mm');
  sim.run.reset();
  const e2 = sim.run.equipment();
  ok(e2.motors.find(x => x.id === m.id).rpm === 0 && !e2.motors.find(x => x.id === m.id).running && e2.gearboxes.find(x => x.id === g.id).outRpm === 0 && A.world.rt.get(m.id).mov.shaft.rotation.x === 0, 'after Reset: rpm 0, not running, shaft angle 0');
  // a stepper on a reciprocating axis: rpm at the plateau, 0 at the dwell
  const L = sim.line.add({ type: 'linear', pos: [0, 2000, 0], params: { drive: 'motor', lead: 10, mode: 'recip', A: -250, B: 250, acc: 1000, dA: 1, dB: 1 } });
  const s = sim.line.add({ preset: 'step23', on: L.id });
  sim.run.advance(5);
  const ms = sim.run.equipment().motors.find(x => x.id === s.id);
  ok(ms.running && near(ms.rpm, 300, 0.01) && near(ms.outRpm, 300, 0.01) && ms.kind === 'step', `stepper on an axis at the plateau: running, 300 rpm · ${J(ms)}`);
  sim.run.advance(5.05 + 0.5);
  const ms2 = sim.run.equipment().motors.find(x => x.id === s.id);
  ok(!ms2.running && ms2.rpm === 0, 'at the dwell at B: not running, 0 rpm · ' + J(ms2));
  ok(near(sim.run.equipment().axes.find(a => a.id === L.id).position, 250, 1e-6), 'the axis reached B (250) in 10.05 s');
  sim.run.reset();
  // a free motor and an idle one are listed, never running
  const fm = sim.line.add({ preset: 'acm037f', pos: [0, -2000, 0] }), C2 = sim.line.add({ preset: 'conv', pos: [0, 5000, 0] }), im = sim.line.add({ preset: 'acm075', on: C2.id });
  sim.run.advance(1);
  const e3 = sim.run.equipment(), f3 = e3.motors.find(x => x.id === fm.id), i3 = e3.motors.find(x => x.id === im.id);
  ok(f3 && !f3.running && f3.rpm === 0 && f3.drives === null && i3 && !i3.running && i3.rpm === 0 && i3.drives === C2.id && e3.conveyors.find(x => x.id === C2.id).speed === 150, 'a free motor (drives null) and an idle one on a Drive \'set\' conveyor (speed 150): listed, never running');
  sim.run.reset();
}

// ======== attach and add({ on }) snapping
{
  sim.app.new({ title: 'r9 snap' });
  const m = sim.line.add({ preset: 'acm075', pos: [100, 200, 0], rot: [0, 0, 30] }), g = sim.line.add({ preset: 'gbPl10', pos: [1500, 1500, 0] });
  const u0 = S.undo ? S.undo.length : null;
  const r = sim.line.attach(g.id, { to: m.id });
  ok(r.parent.id === m.id && r.parent.mount === 'body' && outOn(g.id, 'in', m.id, 'out'), 'attach a gearbox to a motor: snaps (its input on the motor shaft), mount body');
  ok(u0 === null || S.undo.length === u0 + 1, 'one Undo step');
  sim.app.undo();
  ok(J(sim.line.get(g.id).pos) === J([1500, 1500, 0]) && sim.line.get(g.id).parent === null, 'Undo: the gearbox back where it was, on the ground');
  sim.app.redo();
  ok(outOn(g.id, 'in', m.id, 'out'), 'Redo: snapped again');
  sim.line.detach(g.id);
  const before = sim.line.get(g.id).world;
  const r2 = sim.line.attach(g.id, { to: m.id, snap: false });
  ok(r2.parent.id === m.id && near(r2.world.pos[0], before.pos[0], 1e-3) && near(r2.world.pos[1], before.pos[1], 1e-3) && near(r2.world.pos[2], before.pos[2], 1e-3), 'snap: false keeps where it is');
  // add on a motor without pos snaps, with pos does not
  const g2 = sim.line.add({ preset: 'gbWorm30', on: sim.line.add({ preset: 'step34', pos: [3000, 0, 0] }).id });
  const st = item(g2.id).parent.id;
  ok(outOn(g2.id, 'in', st, 'out'), 'add({ preset: gbWorm30, on: a stepper }) without pos snaps to its shaft');
  const g3 = sim.line.add({ preset: 'gbHel20', on: st, pos: [500, 0, 0] });
  ok(J(g3.pos) === J([500, 0, 0]) && g3.parent.id === st && g3.parent.mount === 'body', 'with opts.pos: placed as given in the host\'s body frame, no snap · ' + J(g3.pos) + J(g3.parent));
  const g4 = sim.line.add({ preset: 'gbHel20', on: st, rot: [0, 0, 45] });
  ok(J(g4.rot) === J([0, 0, 45]) && !outOn(g4.id, 'in', st, 'out'), 'with opts.rot only: no snap');
  // a motor behind a gearbox (add on a gearbox)
  const gb = sim.line.add({ preset: 'gbBev20', pos: [-3000, 0, 0] }), mb = sim.line.add({ preset: 'acm037f', on: gb.id });
  ok(outOn(mb.id, 'out', gb.id, 'in'), 'a motor added on a gearbox: its output on the gearbox input');
  // onto equipment: a motor on a Drive 'motor' conveyor goes to the drive point
  const C = sim.line.add({ preset: 'conv', pos: [0, 3000, 0], params: { drive: 'motor' } }), mc = sim.line.add({ preset: 'acm075', on: C.id });
  ok(item(mc.id).parent.mount === 'body' && atDrive(mc.id, C.id), 'a motor added on a Drive \'motor\' conveyor: at its drive point, mount body');
  const gc = sim.line.add({ preset: 'gbPl50', on: mc.id });
  ok(atDrive(gc.id, C.id) && outOn(gc.id, 'in', mc.id, 'out') && sim.line.get(C.id).drive.status === 'ok', 'a gearbox added on that motor: re-seated, its output on the drive point; the chain is ok');
  // old pairs unchanged: a servo on a Drive 'set' conveyor (mounted on the belt as before), a sensor on a conveyor
  const Cs = sim.line.add({ preset: 'conv', pos: [0, 6000, 0] }), svs = sim.line.add({ preset: 'servo400', on: Cs.id });
  ok(svs.parent.mount === 'belt' && J(svs.pos.slice(0, 2)) === J([0, 0]), 'a servo on a Drive \'set\' conveyor: mounted on its belt as before (no snap) · ' + J(svs.parent) + J(svs.pos));
  const sen = sim.line.add({ preset: sim.line.presets().find(p => p.type === 'sensor').id, on: Cs.id });
  ok(sen.parent.mount === 'belt', 'a sensor on a conveyor: on its belt as before');
  const svm = sim.line.add({ preset: 'servo750', on: C.id === null ? Cs.id : sim.line.add({ preset: 'conv', pos: [0, 9000, 0], params: { drive: 'motor' } }).id });
  ok(item(svm.id).parent.mount === 'body' && atDrive(svm.id, item(svm.id).parent.id), 'a servo on a Drive \'motor\' conveyor: at the drive point');
  const sv2 = sim.line.add({ preset: 'servo400', pos: [5000, 5000, 0] }), w0 = sim.line.get(sv2.id).world;
  const ra = sim.line.attach(sv2.id, { to: Cs.id });
  ok(near(ra.world.pos[0], w0.pos[0], 1e-3) && near(ra.world.pos[1], w0.pos[1], 1e-3) && ra.parent.mount === 'belt', 'attach a servo to a Drive \'set\' conveyor: pose kept as before (no snap)');
  // refused: a motor on a PLC (no mount), a sensor on a motor
  const pl = sim.line.add({ preset: 'plcC', pos: [7000, 0, 0] });
  const e1 = await E(() => sim.line.add({ preset: 'acm075', on: pl.id })), e2 = await E(() => sim.line.add({ preset: sim.line.presets().find(p => p.type === 'sensor').id, on: mc.id }));
  ok(e1.startsWith('BAD_ARG') && e2.startsWith('BAD_ARG'), 'a motor on a PLC / a sensor on a motor: BAD_ARG (no mount) · ' + e1.slice(0, 80) + ' · ' + e2.slice(0, 80));
  // attach in a run is refused
  sim.run.advance(0.5);
  const e3 = await E(() => sim.line.attach(g3.id, { to: m.id }));
  ok(!e3.startsWith('none') && !e3.startsWith('TypeError'), 'attach during a run: refused · ' + e3.slice(0, 80));
  sim.run.reset();
}
P.end();
