// sim.run: the Motion Study: play, pause, step, run for a time, reset, the clock and speed, where everything
// is, the state of axes, tables, conveyors and cameras, and the events of the run.
import * as THREE from 'three';
import { S } from '../core/state.js';
import { $ } from '../core/util.js';
import { advance, play, resetSim, stepOnce } from '../document/playback.js';
import { item } from '../document/query.js';
import { eventRow, eventsCsv, lineStats } from '../simulation/stats.js';
import { inspect, scanLine } from '../simulation/vision.js';
import { exportCsv } from '../ui/stats.js';
import { slug } from '../ui/dialogs.js';
import { ui } from '../ui/ribbon.js';
import { repane } from '../ui/properties.js';
import { world } from '../viewport/scene.js';
import { refreshGizmo } from '../viewport/selection.js';
import { driverValue } from '../simulation/mechanism.js';
import { clone, def, fail, listen, oneOf, round, worldPose } from './core.js';
import { need } from './items.js';
import { SENSOR_KINDS, sKind } from '../equipment/kinds.js';
import { sensorHost } from '../simulation/sensors.js';
import { hostOf, isGear, isMotor, partStatus } from '../simulation/drive.js';
import { motorData } from '../equipment/drives.js';

const R = (name, meta, fn) => def('run', name, { modes: ['line', 'assembly', 'library'], ...meta }, fn);
const timeOf = () => ({ time: round(world.t, 1000), state: S.play ? 'running' : world.t > 0 ? 'paused' : 'ready', rate: S.rate });
const noItems = full => { if (!S.doc.items.length) fail('REFUSED', `${full}: add components before running the simulation`); };

R('play', {
  summary: 'Start or resume the simulation in real time (Play, Space). The design is kept, so sim.run.reset() puts everything back. A Mate PropertyManager left open is closed (its mate made if complete), as Play does.',
  params: [], returns: '{ time, state, rate }', example: 'sim.run.play()',
}, () => { noItems('sim.run.play'); if (!S.play) listen(() => play()); return timeOf(); });
R('pause', {
  summary: 'Pause a running simulation (Pause, Space). The parts stay where the run took them.',
  params: [], returns: '{ time, state, rate }', example: 'sim.run.pause()',
}, () => { if (S.play) play(); return timeOf(); });
R('step', {
  summary: 'Advance the simulation by n steps of 0.1 s each and pause (Step, the . key).',
  params: [{ name: 'n', type: 'number', default: 1, desc: 'Number of 0.1 s steps (1 to 10000)' }],
  returns: '{ time, state, rate }', example: 'sim.run.step(10) // one second',
}, (n = 1) => {
  if (!Number.isInteger(n) || n < 1 || n > 10000) fail('BAD_ARG', 'sim.run.step: n must be a whole number from 1 to 10000');
  noItems('sim.run.step');
  for (let i = 0; i < n; i++) stepOnce();
  return timeOf();
});
R('advance', {
  summary: 'Run the simulation for a number of simulated seconds as fast as possible, then pause: the same physics as Play (60 sub-steps per second), whatever the playback speed. Deterministic, so an agent can run, then read poses.',
  params: [{ name: 'seconds', type: 'number', required: true, desc: 'Simulated time to add (s, up to 3600)' }],
  returns: '{ time, state, rate }', example: 'sim.run.advance(2); sim.run.poses()',
}, s => {
  if (!(s > 0 && s <= 3600)) fail('BAD_ARG', 'sim.run.advance: seconds must be above 0 and at most 3600');
  noItems('sim.run.advance');
  if (S.play) play(); // pause first
  stepOnce(); // starts the run as Step does (the design kept for Reset, couplers, followers)
  const rest = s - 0.1; if (rest > 1e-9) advance(rest);
  refreshGizmo(); ui(); repane();
  return timeOf();
});
R('reset', {
  summary: 'Stop and put the design back where it was before the run (Reset, Home). Products a feeder made are gone.',
  params: [], returns: '{ time, state, rate }', example: 'sim.run.reset()',
}, () => { resetSim(); return timeOf(); });
R('time', {
  summary: "The simulation clock and state: time (s), state ('ready', 'running', 'paused') and the playback rate.",
  params: [], returns: '{ time, state, rate }', example: 'sim.run.time().time',
}, timeOf);
R('setRate', {
  summary: 'Playback speed of Play (the Speed box): 0.25, 0.5, 1, 2 or 4 times real time.',
  params: [{ name: 'rate', type: 'number', required: true, desc: '0.25, 0.5, 1, 2 or 4' }],
  returns: '{ time, state, rate }', example: 'sim.run.setRate(2)',
}, rate => {
  if (![0.25, 0.5, 1, 2, 4].includes(rate)) fail('BAD_ARG', 'sim.run.setRate: rate must be 0.25, 0.5, 1, 2 or 4');
  const el = $('#rate'); el.value = String(rate); el.dispatchEvent(new Event('change')); return timeOf();
});

// Pose of an object of the 3D view in the frame of the line (or assembly): mm and ZYX degrees.
const D = 180 / Math.PI;
function poseOfObj(g) {
  g.updateWorldMatrix(true, false);
  const p = new THREE.Vector3(), q = new THREE.Quaternion(); g.matrixWorld.decompose(p, q, new THREE.Vector3());
  const root = new THREE.Quaternion(); world.root.getWorldQuaternion(root);
  const e = new THREE.Euler().setFromQuaternion(root.invert().multiply(q), 'ZYX');
  const rp = world.root.worldToLocal(p.clone());
  return { pos: [round(rp.x), round(rp.y), round(rp.z)], rot: [round(e.x * D, 1e3), round(e.y * D, 1e3), round(e.z * D, 1e3)] };
}
// The parts inside a library component placed in the line (its own small world, moved by its motions).
function partsOf(it) {
  const r = it.type === 'custom' && world.rt.get(it.id), sub = r && r.mov && r.mov.sub; if (!sub) return [];
  return sub.doc.items.map(p => ({ p, g: sub.rt.get(p.id) && sub.rt.get(p.id).g })).filter(x => x.g);
}
R('poses', {
  summary: "Where every component is now (during a run: where the run took it): world position (mm) and ZYX rotation (degrees). Products a feeder made are included (spawned). In Layout the parts inside each library component come after it (type 'part', id '<component id>/<part id>', of: the component, part: the part id inside it), so the motion of a slide or a turning plate can be read; opts.parts: false leaves them out.",
  params: [{ name: 'opts', type: 'object' }, { name: 'opts.ids', type: 'string[]', desc: 'Only these components (and the parts inside them)' }, { name: 'opts.parts', type: 'boolean', default: true, desc: 'Include the parts inside library components' }],
  returns: '[{ id, name, type, pos, rot, spawned, of?, part? }] (of and part: the parts inside library components)',
  example: 'sim.run.poses({ ids: [box.id] })[0].pos',
}, (o = {}) => {
  if (o.ids) for (const id of o.ids) need('sim.run.poses', id);
  const out = [];
  for (const i of S.doc.items.filter(i => !o.ids || o.ids.includes(i.id))) {
    const w = worldPose(i.id) || { pos: null, rot: null };
    out.push({ id: i.id, name: i.name, type: i.type, pos: w.pos, rot: w.rot, spawned: !!i.spawned });
    if (o.parts !== false) for (const { p, g } of partsOf(i)) out.push({ id: `${i.id}/${p.id}`, name: `${i.name} / ${p.name}`, type: 'part', ...poseOfObj(g), spawned: false, of: i.id, part: p.id });
  }
  return out;
});

// Products a camera sees: the product's centre inside the field of view rectangle in front of the lens.
function inView(cam) {
  const r = world.rt.get(cam.id); if (!r) return [];
  if (cam.p.kind === 'line') return scanLine(world, cam).map(e => e.id); // a line-scan camera: the products on its line
  r.g.updateWorldMatrix(true, false);
  const inv = r.g.matrixWorld.clone().invert(), p = cam.p, out = [];
  for (const it of S.doc.items) {
    if (it.type !== 'product' || it.sup) continue;
    const q = world.rt.get(it.id); if (!q) continue;
    const c = new THREE.Box3().setFromObject(q.g).getCenter(new THREE.Vector3()).applyMatrix4(inv);
    // in front of the lens, and no further than 300 mm beyond the working distance
    if (Math.abs(c.x) <= +p.fw / 2 && Math.abs(c.y) <= +p.fh / 2 && c.z < -100 && c.z >= -100 - (+p.wd) - 300) out.push(it.id);
  }
  return out;
}
R('equipment', {
  summary: 'The state of the equipment at this moment (sim.run.stats() gives the counts since the run started instead): linear axes (carriage position mm), rotary tables (angle °), conveyors (running, speed mm/s, direction; running follows Line Logic Run/Stop), photo eyes (the photoelectric sensors: ON while a product breaks the beam, count of products seen), sensors (every sensor of any kind: its output on, count, the product it detects, its value and unit), reject pushers (paddle position mm, times fired), cameras (products whose centre is inside the field of view; a line-scan camera: the products on its scan line), inspections (one row per camera, by its id: triggers, products seen whole / partly, missed triggers, OK, NG, the last result), motors (every motor and servo: the equipment it is mounted on to drive, whether it turns now, its shaft speed and the speed at the end of its chain now, rpm: 0 unless it drives a conveyor, axis or table with Drive \'motor\' that moves now, so 0 before a run and after Reset; an axis or table accelerates and dwells, so these follow its motion; sim.line.get(id).drive gives the speeds the chain is set to), gearboxes (every gearbox: input and output speed now, rpm) and Library motions (driven parts: value = mm along or degrees about the motion axis driven now, kind linear or rotary). In Layout this is the line, and motions lists the motions of the library components placed in it (item: the component, part: the part inside it); in the Library environment the motions being made.',
  params: [], returns: '{ time, axes: [{ id, name, position }], tables: [{ id, name, angle }], conveyors: [{ id, name, running, speed, direction, products }] (speed: mm/s now: a program\'s SPEED when it sets the belt speed (Drive \'set\', or a motor on an inverter), else from the motor with Drive \'motor\'), photoEyes: [{ id, name, on, count, product }] (photoelectric kinds: retro, thru, diffuse, fiber, fork), sensors: [{ id, name, kind, on, count, product, value, unit }] (every sensor; product: the product it detects now, as sim.run.sensor(id), whether its output is NO or NC (photoEyes: the product while the output is ON); value: mm (ultra, laser, curtain), a colour #rrggbb (color), pulses (encoder), else null; unit: \'mm\' | \'colour\' | \'pulses\' | null), pushers: [{ id, name, position, fired }], cameras: [{ id, name, inView: [ids] }], inspections: [{ id, name, triggers, full, partial, missed, ok, ng, last }], motions: [{ id, part, name, kind, value, item? }], motors: [{ id, name, type, kind, drives, running, rpm, outRpm }] (type motor | servo, kind ac | step | servo; drives: an equipment id or null), gearboxes: [{ id, name, drives, inRpm, outRpm }] }',
  example: 'sim.run.advance(3); sim.run.equipment().cameras[0].inView',
}, () => {
  const t = world.t, its = S.doc.items;
  const out = { time: round(t, 1000), axes: [], tables: [], conveyors: [], photoEyes: [], sensors: [], pushers: [], cameras: [], inspections: [], motions: [], motors: [], gearboxes: [] };
  // a drive part's speeds now: its chain's motor speed now ÷ the ratios up to it (0 unless it drives moving equipment)
  const now = it => {
    const E = hostOf(its, it), ch = E && world.drv(E).ch;
    if (!E || partStatus(its, it, ch) !== 'driving') return { E, rpm: 0, inRpm: 0, outRpm: 0 };
    const m = world.drvNow(E).motorRpm, k = ch.stages.findIndex(s => s.id === it.id && !(isMotor(it) && s.builtin));
    if (isMotor(it)) return { E, rpm: m, outRpm: m / ch.i };
    let q = 1; for (let j = 0; j < k; j++) q *= ch.stages[j].data.ratio;
    return { E, inRpm: m / q, outRpm: m / (q * ch.stages[k].data.ratio) };
  };
  const mot = (d, name, extra) => ({ id: d.id, part: d.part, name, kind: d.k === 'lin' ? 'linear' : 'rotary', value: round(t > 0 ? driverValue(d, t) : +d.A || 0, 1000), ...extra });
  for (const it of its) {
    if (it.type === 'linear') out.axes.push({ id: it.id, name: it.name, position: round(world.linPos(it), 1000) });
    else if (it.type === 'rotary') out.tables.push({ id: it.id, name: it.name, angle: round(world.rotAngle(it), 1000) });
    else if (it.type === 'conveyor') out.conveyors.push({ id: it.id, name: it.name, running: !!(world.cmdRun.has(it.id) ? world.cmdRun.get(it.id) : +it.p.run), speed: world.cmdV.has(it.id) ? round(+world.cmdV.get(it.id), 1000) : it.p.drive === 'motor' ? round(+world.ep(it).v, 1000) : +it.p.v, direction: +it.p.dir || 1, products: its.filter(x => x.type === 'product' && x.parent && x.parent.id === it.id).map(x => x.id) });
    else if (it.type === 'sensor') {
      const st = world.sens.get(it.id), k = sKind(it.p), base = { id: it.id, name: it.name, on: !!(st && st.on), count: st ? st.n : 0, product: st && st.on ? st.product : null };
      if (SENSOR_KINDS[k].photo) out.photoEyes.push(base);
      out.sensors.push({ id: it.id, name: it.name, kind: k, on: base.on, count: base.count, product: st ? st.cur || null : null, value: st ? st.value ?? null : null, unit: SENSOR_KINDS[k].unit || null });
    }
    else if (it.type === 'pusher') out.pushers.push({ id: it.id, name: it.name, position: round(world.pushY(it), 1000), fired: world.pushN.get(it.id) || 0 });
    else if (it.type === 'camera') {
      const st = world.cams.get(it.id), ins = { id: it.id, name: it.name, triggers: st ? st.n : 0, full: st ? st.full : 0, partial: st ? st.partial : 0, missed: st ? st.missed : 0, ok: st ? st.ok : 0, ng: st ? st.ng : 0, last: st && st.n ? st.result : null };
      out.cameras.push({ id: it.id, name: it.name, inView: inView(it) }); out.inspections.push(ins);
    }
    else if (isMotor(it)) { const n = now(it); out.motors.push({ id: it.id, name: it.name, type: it.type, kind: motorData(it).kind, drives: n.E ? n.E.id : null, running: n.rpm > 0, rpm: round(n.rpm, 1000), outRpm: round(n.outRpm, 1000) }); }
    else if (isGear(it)) { const n = now(it); out.gearboxes.push({ id: it.id, name: it.name, drives: n.E ? n.E.id : null, inRpm: round(n.inRpm, 1000), outRpm: round(n.outRpm, 1000) }); }
    else if (it.type === 'custom') { const sub = world.rt.get(it.id)?.mov?.sub; if (sub) for (const d of sub.doc.drivers || []) { const p = sub.item(d.part); if (p && !p.fixed) out.motions.push(mot(d, `${it.name} / ${p.name}`, { item: it.id })); } }
  }
  for (const d of S.doc.drivers || []) { const p = item(d.part); if (p && !p.fixed) out.motions.push(mot(d, p.name)); }
  return out;
});
// the Program (round 10): a sequence step activated, a cycle counted, an alarm, a LOG line, the operator state, a force,
// a gripper or vacuum cup picking / placing a product
const KINDS = ['transfer', 'remove', 'unload', 'sensor', 'inspect', 'reject', 'rule', 'step', 'cycle', 'alarm', 'log', 'prog', 'force', 'pick', 'place'];
R('events', {
  summary: "What happened in the run so far, oldest first, with the time (s): a product passed from one conveyor or table to another ('transfer': id = product = the product, from, to), left the line at a belt end ('remove': id = product = the product, from), unloaded by a table ('unload': id = product = the product, from), a sensor's output turned ON or OFF ('sensor': id sensor, on, product (the product it detected; null for an encoder or cylinder switch), dur = how long it was ON (on the OFF row), value: what a measuring sensor read at that edge: mm (ultrasonic, laser, light curtain: the height of the highest beam blocked, with beams = how many), a colour #rrggbb (colour sensor), pulses (encoder)), a camera fired ('inspect': id camera, result 'OK'|'NG'|'none', products: [{ id, name, full, focus, result }]; a line-scan camera's image of one product that crossed its line has scan: true and per product lines (lines in the image) and aspect (pixel length along the scan ÷ across: 1 square, > 1 squeezed, < 1 stretched; null when the image is not complete)), a pusher pushed a product off ('reject': id pusher, product, from, to = the carrier it went to or null), a Line Logic rule fired ('rule': id rule, name; its actions may come later: a wait delays them); the Program (sim.seq): a sequence step became active ('step': id = the sequence id, step, name), a cycle was counted ('cycle': id, n, dur s), an alarm ('alarm': id, step (null: the sequence has errors and does not run), msg), a LOG line ('log': id, step, msg), the operator state changed ('prog': id null, state 'run' | 'stop' | 'idle' | 'fault'), a force was set or removed ('force': id null, key, value, null when removed), a gripper or vacuum cup picked or placed a product ('pick': id = the tool, product; 'place': id, product, to = the carrier or null). A product that left the line (remove, unload, or a reject with to: null) is gone until Reset: sim.run.poses() no longer lists it and sim.line.get(its id) is NOT_FOUND. product: the product id, on every event about a product (transfer, remove, unload, sensor, reject; on transfer, remove and unload it equals id, kept for compatibility), so e.product === pid follows one product. opts.names adds the names (as the event log shows them).",
  params: [{ name: 'opts', type: 'object' }, { name: 'opts.since', type: 'number', desc: 'Only events after this time (s)' },
    { name: 'opts.kind', type: 'string|string[]', desc: `Only these kinds: ${KINDS.join(', ')}` }, { name: 'opts.names', type: 'boolean', default: false, desc: 'Add row: { item, product, from, to, state, result, detail } with names, as the event log shows' }],
  returns: '[{ t, kind, id, from?, to?, on?, product?, dur?, value?, beams?, result?, products?, scan?, name?, step?, n?, msg?, state?, key?, row? }] (product: transfer, remove, unload, sensor, reject, pick, place; from, to: transfer, remove, unload, reject, place; on, dur (s, on the OFF row), value (sensors with a unit: color, ultra, laser, curtain, encoder), beams (curtain): sensor; result, products, scan?: inspect; name: rule; id = the sequence id, step, name: step; n, dur: cycle; step, msg: alarm, log; state: prog; key, value: force; row: with opts.names)', example: "sim.run.events({ since: 1, kind: ['sensor', 'reject'] })",
}, (o = {}) => {
  const ks = o.kind == null ? null : [].concat(o.kind); if (ks) for (const k of ks) oneOf('sim.run.events', 'opts.kind', k, KINDS);
  return (world.events || []).filter(e => (o.since == null || e.t > o.since) && (!ks || ks.includes(e.kind))).map(e => ({ ...clone(e), t: round(e.t, 1000), ...(e.dur != null ? { dur: round(e.dur, 1e6) } : {}), ...(o.names ? { row: eventRow(world, e) } : {}) }));
});
R('stats', {
  summary: 'Production statistics of the run so far (counts since the run started), as the Statistics panel shows them: run time, products fed (OK / NG), in the line, passed on, left the line (removed at belt ends, unloaded from tables), rejected (and how many of those were NG), throughput (products per minute leaving the line), inspectionTotals (all cameras added up: triggers, whole, partly, missed, OK, NG), photoEyes (the photoelectric sensors: count, mean interval between products = cycle time), sensors (every sensor, with its kind and current value), cameras (per camera: its Trigger setting and the same counts), pushers, rules (times fired). Reset clears them. sim.run.equipment() is the state at this moment instead.',
  modes: ['line'], params: [],
  returns: '{ time, fed, fedOK, fedNG, inLine, transferred, removed, unloaded, rejected, rejectedNG, throughput, rejectRate, inspectionTotals: { triggers, full, partial, missed, ok, ng }, photoEyes: [{ id, name, on, count, cycle }], sensors: [{ id, name, kind, on, count, cycle, value }], cameras: [{ id, name, trigger, triggers, full, partial, missed, ok, ng, last }], pushers: [{ id, name, fired, rejected }], rules: [{ id, name, enabled, fired, text }], events, seq?: [{ id, name, tag, cycles, last, min, avg, max, state }] } (seq: only for a line with a Program: each sequence\'s cycles, last / min / avg / max cycle time in s, null before the first, and state)',
  example: 'sim.run.advance(60); const s = sim.run.stats(); s.throughput // products/min',
}, () => {
  const { inspections, sensors, ...rest } = clone(lineStats(world)), out = {};
  const photoEyes = sensors.filter(x => SENSOR_KINDS[x.kind].photo).map(x => ({ id: x.id, name: x.name, on: x.on, count: x.count, cycle: x.cycle }));
  for (const [k, v] of Object.entries(rest)) { if (k === 'cameras') { out.inspectionTotals = inspections; out.photoEyes = photoEyes; out.sensors = sensors; } out[k] = k === 'rules' ? v.map(({ on, ...r }) => ({ id: r.id, name: r.name, enabled: on, fired: r.fired, text: r.text })) : v; }
  return out;
});
R('exportCsv', {
  summary: 'The event log of the run as CSV text (what Export CSV in the Statistics panel saves): a header t,kind,item,product,from,to,state,result,detail and one row per event, with names. opts.download also saves the file, as the button does.',
  modes: ['line'], params: [{ name: 'opts', type: 'object' }, { name: 'opts.download', type: 'boolean', default: false, desc: 'Also download the .csv file' }],
  returns: '{ name, text, rows }', example: "const { text } = sim.run.exportCsv(); text.split('\\n')[0] // → 't,kind,item,...'",
}, (o = {}) => {
  if (o.download) { const r = listen(() => exportCsv()); if (!r) fail('REFUSED', 'sim.run.exportCsv: no events yet: run the simulation first'); return { ...r, rows: world.events.length }; }
  return { name: slug() + '-events.csv', text: eventsCsv(world), rows: world.events.length };
});
const needType = (full, id, type, label) => { const it = need(full, id); if (it.type !== type) fail('BAD_ARG', `${full}: ${it.name} is not a ${label} (it is a ${it.type})`); return it; };
R('inspect', {
  summary: "What a camera would see if it fired now, without firing it (no event, no counts): each product in its field of view, whether it is whole inside (full) and in focus (its top within working distance ± depth of field / 2), and its quality; result 'NG' when a product seen whole and in focus is NG, 'OK' when all those are OK, 'none' when no product is seen whole and in focus. A line-scan camera (kind 'line') builds its image while a product crosses its scan line, so here it gives the products on the line now (full false: the image is not complete; across: the product is inside the line's width fw; focus) and result 'none'; its images come as 'inspect' events (scan: true) once a product has crossed the whole line.",
  modes: ['line'], params: [{ name: 'id', type: 'string', required: true, desc: 'Camera id' }],
  returns: "{ result: 'OK'|'NG'|'none', products: [{ id, name, full, focus, result, across? }] } (across: line-scan cameras only)", example: 'sim.run.inspect(cam.id).products',
}, id => clone(inspect(world, needType('sim.run.inspect', id, 'camera', 'camera'))));
R('sensor', {
  summary: "What a sensor reads at the last step of the run (any kind): its output (on, after NO / NC and the delays), whether it detects now (detected), detections so far (count; an encoder: its output pulses), the product it detects now, and for a measuring sensor its value: ultrasonic / laser the distance from the lens to the nearest target (mm; looking down with nothing under it, the surface it stands over at its Beam height; null with a target, or looking down the surface, nearer than the near limit rMin, the blind zone, where nothing is measured: it hides whatever is farther), light curtain the height of the highest beam blocked (mm, and beams = how many are blocked), colour sensor the colour of the nearest product in front of it (#rrggbb; it detects only when that colour is within the tolerance of the taught one), encoder the pulses counted (and position = belt travel in mm). A cylinder switch and an encoder also give host: the id of the cylinder or conveyor they read (null: none, so a cylinder switch is never ON and an encoder never counts). Before a run everything is OFF and 0.",
  modes: ['line'], params: [{ name: 'id', type: 'string', required: true, desc: 'Sensor id' }],
  returns: "{ id, name, kind, on, detected, count, product, value, unit, beams?, pulses?, position?, host? } (value: mm, a colour #rrggbb, pulses or null; unit: 'mm' | 'colour' | 'pulses' | null; beams: curtain; pulses, position (mm): encoder; host: encoder, cylsw)",
  example: 'sim.run.advance(5); sim.run.sensor(eye.id).on // a laser\'s .value: mm from the lens to the product top',
}, id => {
  const s = needType('sim.run.sensor', id, 'sensor', 'sensor'), st = world.sens.get(s.id), k = sKind(s.p), unit = SENSOR_KINDS[k].unit || null;
  const o = { id: s.id, name: s.name, kind: k, on: !!(st && st.on), detected: !!(st && st.det), count: st ? st.n : 0, product: st ? st.cur || null : null, value: st ? st.value ?? null : null, unit };
  if (k === 'curtain') o.beams = st ? st.beams || 0 : 0;
  if (k === 'encoder') { o.pulses = st ? st.pulses || 0 : 0; o.position = st ? st.position || 0 : 0; }
  if (k === 'encoder' || k === 'cylsw') { const h = sensorHost(S.doc.items, s); o.host = h ? h.id : null; }
  return o;
});
const running = full => { if (!(world.t > 0)) fail('REFUSED', `${full}: start the run first (sim.run.step() or sim.run.advance(seconds)), then fire; Reset puts everything back`); };
R('trigger', {
  summary: "Fire a camera now, during a run, as a Line Logic Camera Trigger does: it inspects (event 'inspect', counts, its field of view flashes) and the rules on its result run at the next step. Its Trigger must not be Off. A line-scan camera (kind 'line', Trigger 'logic') is armed instead: the next product that reaches its scan line is imaged once it has crossed it (arms queue; the result comes as an 'inspect' event with scan: true), and this returns { result: 'none', products: [], armed: true }; one whose Trigger is 'pass' images every product by itself (REFUSED).",
  modes: ['line'], params: [{ name: 'id', type: 'string', required: true, desc: 'Camera id' }],
  returns: "{ result: 'OK'|'NG'|'none', products: [{ id, name, full, focus, result }], armed? } (armed: true for a line-scan camera, which is armed rather than fired)", example: 'sim.run.step(); sim.run.trigger(cam.id)',
}, id => {
  const cam = needType('sim.run.trigger', id, 'camera', 'camera'); running('sim.run.trigger');
  if (cam.p.trig === 'off') fail('REFUSED', `sim.run.trigger: the Trigger of ${cam.name} is Off. Set it with sim.line.update(id, { params: { trig: 'logic' } }) before the run`);
  if (cam.p.kind === 'line') {
    if (cam.p.trig !== 'logic') fail('REFUSED', `sim.run.trigger: ${cam.name} is a line-scan camera whose Trigger is '${cam.p.trig}': it images each product that crosses its line by itself. Set its Trigger to 'logic' (sim.line.update(id, { params: { trig: 'logic' } }) before the run) to arm it from a script or Line Logic`);
    world.armScan(cam); return { result: 'none', products: [], armed: true };
  }
  const sig = world.triggerCamera(cam); world.extSig.push(sig); world.poseSignals(); repane();
  const e = world.events[world.events.length - 1]; return clone({ result: e.result, products: e.products });
});
R('fire', {
  summary: 'Fire a reject pusher now, during a run, as a Line Logic Pusher Fire does: the paddle extends at its speed, takes the product in front of it off the belt (event reject) and returns. Ignored (false) while it is still out.',
  modes: ['line'], params: [{ name: 'id', type: 'string', required: true, desc: 'Reject pusher id' }],
  returns: 'boolean: whether it fired', example: 'sim.run.step(); sim.run.fire(pusher.id); sim.run.advance(1)',
}, id => { const p = needType('sim.run.fire', id, 'pusher', 'reject pusher'); running('sim.run.fire'); return world.firePusher(p); });
