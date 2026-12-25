// sim.run: the Motion Study: play, pause, step, run for a time, reset, the clock and speed, where everything
// is, the state of axes, tables, conveyors and cameras, and the events of the run.
import * as THREE from 'three';
import { S } from '../core/state.js';
import { $ } from '../core/util.js';
import { advance, play, resetSim, stepOnce } from '../document/playback.js';
import { item } from '../document/query.js';
import { linearPos, rotaryAngle } from '../simulation/kinematics.js';
import { ui } from '../ui/ribbon.js';
import { repane } from '../ui/properties.js';
import { world } from '../viewport/scene.js';
import { refreshGizmo } from '../viewport/selection.js';
import { def, fail, listen, round, worldPose } from './core.js';
import { need } from './items.js';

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

R('poses', {
  summary: 'Where every component is now (during a run: where the run took it): world position (mm) and ZYX rotation (degrees). Products a feeder made are included (spawned).',
  params: [{ name: 'opts', type: 'object' }, { name: 'opts.ids', type: 'string[]', desc: 'Only these components' }],
  returns: '[{ id, name, type, pos, rot, spawned? }]',
  example: 'sim.run.poses({ ids: [box.id] })[0].pos',
}, (o = {}) => {
  if (o.ids) for (const id of o.ids) need('sim.run.poses', id);
  return S.doc.items.filter(i => !o.ids || o.ids.includes(i.id)).map(i => { const w = worldPose(i.id) || { pos: null, rot: null }; return { id: i.id, name: i.name, type: i.type, pos: w.pos, rot: w.rot, ...(i.spawned ? { spawned: true } : {}) }; });
});

// Products a camera sees: the product's centre inside the field of view rectangle in front of the lens.
function inView(cam) {
  const r = world.rt.get(cam.id); if (!r) return [];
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
R('sensors', {
  summary: 'The state of the moving equipment and cameras at the current time: linear axes (carriage position mm), rotary tables (angle °), conveyors (running, speed mm/s, direction), cameras (products whose centre is inside the field of view), and Library motions (driven parts). In Layout this is the line; in Assembly and Library the parts with motions.',
  params: [], returns: '{ time, axes: [{ id, name, position }], tables: [{ id, name, angle }], conveyors: [{ id, name, running, speed, direction, products }], cameras: [{ id, name, inView: [ids] }], motions: [{ id, part, kind, value }] }',
  example: 'sim.run.advance(3); sim.run.sensors().cameras[0].inView',
}, () => {
  const t = world.t, its = S.doc.items;
  const out = { time: round(t, 1000), axes: [], tables: [], conveyors: [], cameras: [], motions: [] };
  for (const it of its) {
    if (it.type === 'linear') out.axes.push({ id: it.id, name: it.name, position: round(linearPos(it.p, t), 1000) });
    else if (it.type === 'rotary') out.tables.push({ id: it.id, name: it.name, angle: round(rotaryAngle(it.p, t), 1000) });
    else if (it.type === 'conveyor') out.conveyors.push({ id: it.id, name: it.name, running: !!+it.p.run, speed: +it.p.v, direction: +it.p.dir || 1, products: its.filter(x => x.type === 'product' && x.parent && x.parent.id === it.id).map(x => x.id) });
    else if (it.type === 'camera') out.cameras.push({ id: it.id, name: it.name, inView: inView(it) });
  }
  for (const d of S.doc.drivers || []) {
    const p = item(d.part); if (!p) continue;
    const w = worldPose(d.part);
    out.motions.push({ id: d.id, part: d.part, name: p.name, kind: d.k === 'lin' ? 'linear' : 'rotary', mode: d.mode, pose: w });
  }
  return out;
});
R('events', {
  summary: "What happened in the run so far: products passed from one conveyor or table to another ('transfer'), removed at a belt end ('remove'), unloaded by a table ('unload'), with the time.",
  params: [{ name: 'opts', type: 'object' }, { name: 'opts.since', type: 'number', desc: 'Only events after this time (s)' }],
  returns: '[{ t, kind, id, from?, to? }]', example: 'sim.run.events({ since: 1 })',
}, (o = {}) => (world.events || []).filter(e => o.since == null || e.t > o.since).map(e => ({ ...e, t: round(e.t, 1000) })));
