// Agent C (tester), round 10: performance of a programmed line in the page (spec §10.4, §14 ui208):
// - a 3-station line (infeed to a rotary table, inspection with NG reject, a stop station) and a pick and place, 4
//   charts from the templates, the dock open on the Sequences tab, refreshed 4 times per simulated second as the
//   render loop does: 600 s simulated within the ui95 budget (240 s), the machine still cycling with no alarm;
// - the live refresh makes the dock's HTML again only when what it shows changes: the run start (locked) and nothing
//   after (innerHTML writes counted in the dock over 2400 refreshes), the I/O tab likewise while values change;
// - the shared M() materials do not grow in a second run of the same line (engine, its document from the page).
import * as THREE from 'three';
import { simPage } from './lib/sim-page.mjs';
import { gripDims } from '../src/equipment/builders/mech.js';
import { World } from '../src/simulation/world.js';
import { matCount } from '../src/equipment/parts.js';
import { seqState } from '../src/simulation/seq.js';

const P = await simPage(), { ok, sim, S, A, d, w } = P;
const J = x => JSON.stringify(x);
const wpos = id => { const g = A.world.rt.get(id).g; g.updateMatrixWorld(true); return new THREE.Vector3().setFromMatrixPosition(g.matrixWorld); };

sim.app.new({ title: 'r10 perf' });
// station 1: infeed → table
const cv1 = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 1500, W: 300, H: 750, v: 150, feed: 4, end: 'stop' } });
const pe1 = sim.line.add({ preset: 'eye', on: cv1.id, pos: [550, 0, 0] });
const pu1 = sim.line.add({ preset: 'pusher', on: cv1.id, pos: [550, -150, 0], params: { S: 400 } });
const rt = sim.line.add({ preset: 'rot', pos: [550, 450, 0], params: { D: 500, H: 750, mode: 'trig', step: 90, out: 180 } });
// station 2: inspection, NG reject
const cv2 = sim.line.add({ preset: 'conv', pos: [0, 3000, 0], params: { L: 2500, W: 300, H: 750, v: 150, feed: 3, end: 'remove', ngEvery: 3 } });
const pe2 = sim.line.add({ preset: 'eye', on: cv2.id, pos: [0, 0, 0] });
const cam = sim.line.add({ preset: 'cam', pos: [-60, 3000, 1230], params: { trig: 'logic' } });
const pu2 = sim.line.add({ preset: 'pusher', on: cv2.id, pos: [0, -150, 0], params: { S: 400 } });
// station 3: pick and place
const ax = sim.line.add({ preset: 'linX', pos: [0, 6000, 1500], params: { mode: 'trig', L: 1600, A: -500, B: 500 } });
const cyl = sim.line.add({ preset: 'cylIso50', on: ax.id, rot: [0, 90, 0], params: { S: 150, v: 300 } });
const gr = sim.line.add({ preset: 'grip16', on: cyl.id, params: { fo: 70 } });
const G = wpos(gr.id), g = gripDims(S.doc.items.find(i => i.id === gr.id).p);
const c5 = sim.line.add({ preset: 'conv', pos: [G.x - 600 + 33, G.y, 0], params: { L: 1200, W: 300, H: 750, v: 150, feed: 4, end: 'stop', fL: 66, fW: 66, fH: 50 } });
const pe5 = sim.line.add({ preset: 'eye', on: c5.id, pos: [600 - 33, 0, 0] });
sim.line.add({ preset: 'conv', pos: [G.x + 1000, G.y, 0], params: { L: 800, W: 300, H: 750, v: 150, feed: 0, end: 'remove' } });
sim.line.update(ax.id, { pos: [0, 6000, 1500 + (750 + 10) - (G.z - 150 - g.s.h - g.Lf)] });
// station 4: a stop station
const cv6 = sim.line.add({ preset: 'conv', pos: [0, 9000, 0], params: { L: 2500, v: 200, feed: 3, end: 'remove' } });
const pe6 = sim.line.add({ preset: 'eye', on: cv6.id, pos: [0, 0, 0] });
sim.seq.fromTemplate('index-push', { sensor: pe1.id, conveyor: cv1.id, pusher: pu1.id, table: rt.id });
sim.seq.fromTemplate('inspect-reject', { sensor: pe2.id, camera: cam.id, pusher: pu2.id });
sim.seq.fromTemplate('pick-place', { sensor: pe5.id, axis: ax.id, cylinder: cyl.id, tool: gr.id });
sim.seq.fromTemplate('conveyor-stop', { sensor: pe6.id, conveyor: cv6.id }, { wait: 1 });
ok(sim.seq.list().length === 4 && sim.seq.check().every(c => c.problems.every(p => p.level !== 'error')), '4 sequences from the templates on a 4-station line, no error');

// count the HTML writes inside the dock
let writes = 0;
const desc = Object.getOwnPropertyDescriptor(w.Element.prototype, 'innerHTML');
Object.defineProperty(w.Element.prototype, 'innerHTML', { configurable: true, get() { return desc.get.call(this); }, set(v) { const dk = d.getElementById('dock'); if (dk && (this === dk || dk.contains(this))) writes++; desc.set.call(this, v); } });

d.querySelector('#bProg').click();
const t0 = Date.now();
sim.run.advance(0.25); A.progDock.refreshProg();
const w0 = writes;
for (let k = 1; k < 2400; k++) { sim.run.advance(0.25); A.progDock.refreshProg(); }
const ms = Date.now() - t0, st = sim.seq.state();
const cyc = st.charts.map(c => c.cycles.n);
ok(ms < 240000, `600 s simulated with the dock open and 2400 live refreshes in ${ms} ms (ui95 budget 240 s)`);
ok(st.state === 'run' && !sim.run.events({ kind: 'alarm' }).length && cyc.every(n => n >= 20), `the machine still runs after 600 s, no alarm; cycles per sequence ${cyc.join(' / ')}`);
ok(writes - w0 === 0, `the live refresh made no HTML in the dock after the run started (${writes - w0} innerHTML writes in 2399 refreshes; ${w0} at the start)`);
ok(d.querySelector('#stepTbl tr.act') && d.querySelector('#sfc g.act'), 'the live classes are there (tr.act, g.act)');
d.querySelector('#dock [data-dtab="io"]').click();
const w1 = writes;
for (let k = 0; k < 40; k++) { sim.run.advance(0.25); A.progDock.refreshProg(); }
ok(writes - w1 === 0 && d.querySelector('#ioTbl .lamp.on'), `the I/O tab: values and lamps change without making the HTML again (${writes - w1} writes in 40 refreshes)`);
Object.defineProperty(w.Element.prototype, 'innerHTML', desc);
const doc = sim.app.getDocument();
sim.run.reset();

// ======== M() materials: no growth in a second run (engine, the same document)
{
  const wd = new World(new THREE.Scene()); wd.doc = JSON.parse(J({ items: doc.items, logic: doc.logic || [], mates: doc.mates || [], prog: doc.prog })); wd.rebuild();
  for (let k = 0; k < 1800; k++) wd.step(1 / 60);
  wd.doc.items = wd.doc.items.filter(i => !i.spawned); wd.resetSim(); wd.rebuild();
  const n0 = matCount();
  for (let k = 0; k < 1800; k++) wd.step(1 / 60);
  const n1 = matCount(), s = seqState(wd);
  ok(n1 === n0 && s.charts.every(c => c.cycles.n >= 1), `engine: M() makes no new shared material in a second 30 s run of the programmed line (${n0} → ${n1}); cycles ${s.charts.map(c => c.cycles.n).join(' / ')}`);
}
P.end();
