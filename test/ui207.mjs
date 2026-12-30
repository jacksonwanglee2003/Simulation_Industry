// Agent C (tester), round 10: compatibility with b2fefd2 and the integration of the Program with the line:
// - the hand-made old file, an old line of air cylinders / grippers / cups with a reed switch and Line Logic rules, the
//   sample line and the two fixture lines (none has a program): the same events over 20 s, poses and run.equipment()
//   at 3.7 / 11.3 / 20 s and CSV as b2fefd2 (test/fixtures/r10-base-b2fefd2.json); saved after opening identical but
//   the documented new defaults (aircyl valve / v, gripper valve / tj / fo); no prog key; the old actuators stay still;
// - the models at rest identical (t60 checks the same in Node);
// - Line Logic and a sequence together: the rules run first in a scan (a sequence sees what a rule did in the same scan);
// - sim.run.stats().seq only with a program; the Statistics pane's Sequences section; the event log rows and CSV of
//   step / cycle / alarm / log / prog / force / pick / place;
// - the six templates, each on a line built for it, run as machine cycles with the right counts and no alarm
//   (conveyor-stop, index-push, inspect-reject with OK / NG parts, pick-place with a gripper on a cylinder on an axis
//   moving parts from one conveyor to another, cylinder-cycle single and double solenoid, table-index).
import fs from 'fs';
import * as THREE from 'three';
import { simPage } from './lib/sim-page.mjs';
import { r10Record } from './lib/r10-base.mjs';
import { gripDims } from '../src/equipment/builders/mech.js';

const P = await simPage(), { ok, sim, S, A, d } = P;
const J = x => JSON.stringify(x);
const G = JSON.parse(fs.readFileSync('test/fixtures/r10-base-b2fefd2.json', 'utf8'));
const ev = kind => sim.run.events().filter(e => e.kind === kind);
const wpos = id => { const g = A.world.rt.get(id).g; g.updateMatrixWorld(true); return new THREE.Vector3().setFromMatrixPosition(g.matrixWorld); };

// ======== lines without a program: as b2fefd2
{
  const now = await r10Record(P, G.docs);
  const NEW = { aircyl: ['valve', 'v'], gripper: ['valve', 'tj', 'fo'] };
  const strip = s => { const o = JSON.parse(s); for (const it of o.items || []) for (const k of NEW[it.type] || []) delete it.p[k]; return J(o); };
  const bad = [], saved = [], defs = [];
  for (const n of Object.keys(G.runs)) {
    const a = G.runs[n], b = now.runs[n];
    if (J(a.events) !== J(b.events)) bad.push(`${n}: events (${a.events.length} vs ${b.events.length})`);
    for (const t of Object.keys(a.at)) { if (J(a.at[t].poses) !== J(b.at[t].poses)) bad.push(`${n}: poses at ${t}`); if (J(a.at[t].eq) !== J(b.at[t].eq)) bad.push(`${n}: equipment at ${t}`); }
    if (a.csv !== b.csv) bad.push(`${n}: CSV`);
    if (strip(a.saved) !== strip(b.saved)) saved.push(n);
    if ('prog' in JSON.parse(b.saved)) saved.push(n + ' has prog');
    for (const it of JSON.parse(b.saved).items) if (NEW[it.type]) { const want = it.type === 'aircyl' ? { valve: 'mono', v: 300 } : { valve: 'mono', tj: 0.2, fo: 0 }; if (Object.entries(want).some(([k, v]) => it.p[k] !== v)) defs.push(`${it.id} ${J(it.p)}`); }
  }
  ok(!bad.length, `${Object.keys(G.runs).length} lines without a program (old hand-made, old actuators + rules, sample, two fixtures): events of 20 s, poses and equipment at 3.7 / 11.3 / 20 s, CSV as b2fefd2 · ` + bad.join(' | '));
  ok(!saved.length, 'saved after opening: identical to b2fefd2 but the documented new defaults; no prog key · ' + saved.join(', '));
  ok(!defs.length && G.runs.act.events.length > 20, 'old air cylinders / grippers open with valve mono, v 300 / tj 0.2, fo 0 · ' + defs.join(' | '));
  ok(now.models.length === G.models.length && now.models.every((m, i) => J(m) === J(G.models[i])), 'the models at rest of 26 cylinders, grippers and cups: mesh count and box as b2fefd2');
  await sim.app.loadDocument(JSON.parse(J(G.docs.act)));
  const p0 = sim.run.poses().filter(p => ['cy1', 'cy2', 'gr', 'gr2', 'vc'].includes(p.id));
  sim.run.advance(10);
  const p1 = sim.run.poses().filter(p => ['cy1', 'cy2', 'gr', 'gr2', 'vc'].includes(p.id));
  ok(J(p0) === J(p1) && !A.world.cyl.size && !A.world.grip.size && !A.world.vac.size && sim.io.read('CYL1.AT_EXT') === true && sim.io.read('GR2.CLOSED') === true, 'the old actuators stay still in a run (no program): poses unchanged, nothing in the actuator maps; CYL1 reads extended, GR2 closed as built');
  ok(!ev('pick').length && !ev('prog').length && sim.run.stats().seq === undefined, 'no pick, no program event, no stats.seq');
  sim.run.reset();
}

// ======== rules first, then sequences
{
  sim.app.new({ title: 'rules + seq' });
  const cv = sim.line.add({ preset: 'conv', params: { L: 2000, feed: 0 } });
  const pu = sim.line.add({ preset: 'pusher', on: cv.id, pos: [0, -150, 0] });
  sim.logic.add({ name: 'fire', when: { type: 'timer', every: 1 }, then: [{ do: 'pusher', id: pu.id }] });
  sim.seq.add({ name: 'Watch', steps: [{ name: 'wait', next: 'PU1.BUSY' }, { name: 'busy', next: 'NOT PU1.BUSY' }] });
  sim.run.advance(1.5);
  const rf = ev('rule')[0], st = ev('step').find(e => e.step === 'S1');
  ok(rf && st && Math.abs(st.t - rf.t) < 1e-9, `a rule fires the pusher at ${rf && rf.t.toFixed(4)} s; the sequence sees PU1.BUSY in the same scan (S1 at ${st && st.t.toFixed(4)} s): rules run first`);
  const s = sim.run.stats();
  ok(Array.isArray(s.seq) && s.seq.length === 1 && J(Object.keys(s.seq[0])) === J(['id', 'name', 'tag', 'cycles', 'last', 'min', 'avg', 'max', 'state']) && s.seq[0].state === 'run', 'sim.run.stats().seq with a program: { id, name, tag, cycles, last, min, avg, max, state }');
  d.querySelector('#bStats').click(); await P.sleep(20);
  ok(/Sequences/.test(d.querySelector('#statsBody') ? d.querySelector('#statsBody').textContent : '') && d.querySelector('#statsBody [data-seq]'), 'the Statistics pane has the Sequences section');
  d.querySelector('#bStats').click();
  sim.run.reset();
}

// ======== event rows and CSV of the new kinds
{
  sim.app.new({ title: 'rows' });
  const b = sim.line.add({ type: 'base', pos: [0, 0, 0] });
  const cy = sim.line.add({ preset: 'cylIso50', on: b.id, params: { S: 100, v: 500 } });
  sim.seq.setText(`PROGRAM AUTO
SEQUENCE SEQ1 "Rows" FAULT WARN
  STEP S0 INITIAL "Out"
    N CYL1.EXT
    LOG "rod out"
  TRANSITION T0 FROM S0 TO S1 WHEN CYL1.AT_EXT
  STEP S1 "In" TIMEOUT 0.1s
  TRANSITION T1 FROM S1 TO S0 WHEN CYL1.AT_RET
END_SEQUENCE
`);
  sim.run.advance(0.2); sim.io.force('CYL1.EXT', true); sim.run.advance(0.3); sim.io.unforce('CYL1.EXT'); sim.run.advance(1);
  const rows = sim.run.events({ names: true }).map(e => e.row).filter(r => ['step', 'cycle', 'alarm', 'log', 'prog', 'force'].includes(r && r.kind));
  const by = k => rows.filter(r => r.kind === k);
  ok(by('step')[0] && by('step')[0].item === 'Rows' && by('step')[0].detail === 'S0 Out', 'step row: item = the sequence name, detail "S0 Out" · ' + J(by('step')[0]));
  ok(by('cycle')[0] && /^cycle 1 · \d+\.\d{3} s$/.test(by('cycle')[0].detail), 'cycle row: "cycle 1 · 0.xxx s" · ' + J(by('cycle')[0]));
  ok(by('alarm')[0] && by('alarm')[0].state === 'ALARM' && /took longer than 0.1 s/.test(by('alarm')[0].detail), 'alarm row: state ALARM, the message');
  ok(by('log')[0] && by('log')[0].detail === 'rod out' && by('prog')[0] && by('prog')[0].item === 'Program' && by('prog')[0].state === 'RUN', 'log row: the text; prog row: item Program, state RUN');
  ok(by('force').length === 2 && by('force')[0].item === 'CYL1.EXT' && by('force')[0].detail === 'forced ON' && by('force')[1].detail === 'force removed', 'force rows: "forced ON", "force removed"');
  const csv = sim.run.exportCsv().text;
  ok(/,step,Rows,.*S0 Out/.test(csv) && /,cycle,Rows,.*cycle 1 · /.test(csv) && /,prog,Program,.*RUN/.test(csv) && /,force,CYL1\.EXT,.*forced ON/.test(csv), 'the event CSV has the step, cycle, prog and force rows');
  sim.run.reset();
}

// ======== the six templates as machine cycles
async function tpl(id, roles, params) { const c = sim.seq.fromTemplate(id, roles, params); return c; }
const noAlarm = () => !ev('alarm').length && sim.seq.state().state === 'run';
{
  const T = sim.seq.templates();
  ok(J(T.map(t => t.id)) === J(['conveyor-stop', 'index-push', 'inspect-reject', 'pick-place', 'cylinder-cycle', 'table-index']) && T.every(t => t.roles.length && Array.isArray(t.params)), 'sim.seq.templates(): the six templates with roles and params');
  // conveyor-stop
  sim.app.new({ title: 'tpl conveyor-stop' });
  let cv = sim.line.add({ preset: 'conv', params: { L: 2500, v: 200, feed: 3, end: 'remove' } });
  let pe = sim.line.add({ preset: 'eye', on: cv.id, pos: [0, 0, 0] });
  let c = await tpl('conveyor-stop', { sensor: pe.id, conveyor: 'CV1' }, { wait: 1 });
  ok(!c.problems.some(p => p.level === 'error') && c.steps.length === 3, 'conveyor-stop: no error (roles by id or tag)');
  sim.run.advance(40);
  let cy = sim.seq.state().charts[0].cycles;
  const stops = sim.run.events().filter(e => e.kind === 'step' && e.step === 'S1').length;
  ok(noAlarm() && cy.n >= 10 && cy.n <= 14 && stops === cy.n + (sim.seq.state().charts[0].active[0] !== 'S0' ? 1 : 0) && ev('remove').length >= 7, `conveyor-stop: every part stops 1 s at the sensor: ${cy.n} cycles in 40 s (one per part, a part every 3 s + 1 s stop), ${ev('remove').length} parts out, no alarm`);
  sim.run.reset();
  // index-push
  sim.app.new({ title: 'tpl index-push' });
  cv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 1500, W: 300, H: 750, v: 150, feed: 4, end: 'stop' } });
  pe = sim.line.add({ preset: 'eye', on: cv.id, pos: [550, 0, 0] });
  let pu = sim.line.add({ preset: 'pusher', on: cv.id, pos: [550, -150, 0], params: { S: 400 } });
  let rt = sim.line.add({ preset: 'rot', pos: [550, 450, 0], params: { D: 500, H: 750, mode: 'trig', step: 90, out: 180 } });
  c = await tpl('index-push', { sensor: pe.id, conveyor: cv.id, pusher: pu.id, table: rt.id });
  ok(!c.problems.some(p => p.level === 'error') && sim.seq.vars().some(v => v.name === 'nParts'), 'index-push: no error; the variable nParts added');
  sim.run.advance(60);
  cy = sim.seq.state().charts[0].cycles;
  ok(noAlarm() && cy.n >= 9 && sim.io.read('nParts') >= cy.n && ev('unload').length >= 7, `index-push: ${cy.n} cycles in 60 s, nParts ${sim.io.read('nParts')}, ${ev('unload').length} unloaded by the table, no alarm`);
  sim.run.reset();
  // inspect-reject
  sim.app.new({ title: 'tpl inspect-reject' });
  cv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 2500, W: 300, H: 750, v: 150, feed: 3, end: 'remove', ngEvery: 2 } });
  pe = sim.line.add({ preset: 'eye', on: cv.id, pos: [0, 0, 0] });
  const cam = sim.line.add({ preset: 'cam', pos: [-60, 0, 1230], params: { trig: 'logic' } });
  pu = sim.line.add({ preset: 'pusher', on: cv.id, pos: [0, -150, 0], params: { S: 400 } });
  c = await tpl('inspect-reject', { sensor: 'PE1', camera: cam.id, pusher: pu.id });
  sim.run.advance(60);
  cy = sim.seq.state().charts[0].cycles;
  const ins = ev('inspect'), ng = ins.filter(e => e.result === 'NG').length, okN = ins.filter(e => e.result === 'OK').length;
  ok(noAlarm() && ins.length >= 15 && ng >= 7 && okN >= 7 && ev('reject').length === ng && cy.n === ins.length - (sim.seq.state().charts[0].active[0] === 'S0' ? 0 : 1), `inspect-reject: ${ins.length} inspections (${okN} OK, ${ng} NG), ${ev('reject').length} NG parts pushed out, ${ev('remove').length} OK parts on; ${cy.n} cycles; no alarm`);
  ok(ev('reject').every(e => ins.some(i => i.result === 'NG' && i.products.some(p => p.id === e.product))), 'only the parts inspected NG are pushed out');
  sim.run.reset();
  // pick-place: gripper on a cylinder (rod down) on a Triggered axis; parts from conveyor 1 to conveyor 2
  sim.app.new({ title: 'tpl pick-place' });
  const ax = sim.line.add({ preset: 'linX', pos: [0, 0, 1500], params: { mode: 'trig', L: 1600, A: -500, B: 500 } });
  const cyl = sim.line.add({ preset: 'cylIso50', on: ax.id, rot: [0, 90, 0], params: { S: 150, v: 300 } });
  const gr = sim.line.add({ preset: 'grip16', on: cyl.id, params: { fo: 70 } });
  const it = id => S.doc.items.find(i => i.id === id);
  ok(J([it(gr.id).parent.mount, it(gr.id).pos, it(gr.id).rot]) === J(['top', [0, 0, 0], [0, -90, 0]]), 'a gripper added on an air cylinder goes to the rod end along the rod (pos [0, 0, 0], rot [0, −90, 0])');
  const Gp = wpos(gr.id), g = gripDims(it(gr.id).p), L = 1200, fL = 66;
  const c1 = sim.line.add({ preset: 'conv', pos: [Gp.x - L / 2 + fL / 2, Gp.y, 0], params: { L, W: 300, H: 750, v: 150, feed: 4, end: 'stop', fL, fW: 66, fH: 50 } });
  pe = sim.line.add({ preset: 'eye', on: c1.id, pos: [L / 2 - fL / 2, 0, 0] });
  const c2 = sim.line.add({ preset: 'conv', pos: [Gp.x + 1000, Gp.y, 0], params: { L: 800, W: 300, H: 750, v: 150, feed: 0, end: 'remove' } });
  sim.run.advance(6);
  const zb = wpos(A.world.doc.items.find(i => i.type === 'product').id).z; sim.run.reset();
  sim.line.update(ax.id, { pos: [0, 0, 1500 + (zb + 10) - (Gp.z - 150 - g.s.h - g.Lf)] });
  c = await tpl('pick-place', { sensor: pe.id, axis: ax.id, cylinder: cyl.id, tool: gr.id });
  ok(!c.problems.length && c.steps.length === 9, 'pick-place: 9 steps, no problem');
  const design = J(sim.app.getDocument());
  sim.run.advance(60);
  cy = sim.seq.state().charts[0].cycles;
  const pk = ev('pick'), pl = ev('place');
  ok(noAlarm() && cy.n >= 4 && pk.length >= cy.n && pl.length >= cy.n && pl.every(e => e.to === c2.id) && ev('remove').filter(e => e.from === c2.id).length >= cy.n - 1,
    `pick-place: ${cy.n} cycles in 60 s, ${pk.length} picks, ${pl.length} places all onto conveyor 2, ${ev('remove').length} parts carried away by it, no alarm`);
  sim.run.advance(2.3); // stop mid-cycle, maybe holding a part
  ok(J(sim.app.getDocument()) === design, 'during the run the saved document is the design as before the run');
  sim.run.reset();
  ok(J(sim.app.getDocument()) === design && !S.doc.items.some(i => i.held || i.spawned) && A.world.grip.size === 0 && sim.io.read('GR1.OPENED') === true && sim.io.read('CYL1.AT_RET') === true, 'Reset (Home) puts back the design: no held or fed part, the gripper open and the rod in as built');
  // cylinder-cycle, single and double solenoid
  sim.app.new({ title: 'tpl cylinder-cycle' });
  const ca = sim.line.add({ preset: 'cylIso50', pos: [0, 0, 0], params: { S: 200, v: 400 } });
  const cb = sim.line.add({ preset: 'cylC32', pos: [0, 500, 0], params: { S: 50, v: 100, valve: 'bi' } });
  const a1 = await tpl('cylinder-cycle', { cylinder: ca.id }, { dwell: 0.5 }), a2 = await tpl('cylinder-cycle', { cylinder: cb.id }, { dwell: 0.25 });
  ok(!a1.problems.length && !a2.problems.length && a2.steps[2].actions.some(x => x.sig === 'CYL2.RET'), 'cylinder-cycle on a single and a double solenoid cylinder (the double uses RET)');
  sim.run.advance(30);
  const [k1, k2] = sim.seq.state().charts.map(x => x.cycles);
  // one cycle: out S/v + dwell + in S/v + dwell (+ a scan per transition)
  const want1 = 2 * (200 / 400 + 0.5), want2 = 2 * (50 / 100 + 0.25);
  ok(noAlarm() && Math.abs(k1.avg - want1) < 0.1 && Math.abs(k2.avg - want2) < 0.1 && k1.n >= Math.floor(30 / want1) - 2 && k2.n >= Math.floor(30 / want2) - 2, `cylinder-cycle: cycles ${k1.n} of ${k1.avg} s (≈ ${want1} s) and ${k2.n} of ${k2.avg} s (≈ ${want2} s), no alarm`);
  sim.run.reset();
  // table-index
  sim.app.new({ title: 'tpl table-index' });
  rt = sim.line.add({ preset: 'rot', params: { mode: 'trig', step: 90 } });
  const t6 = await tpl('table-index', { table: rt.id }, { dwell: 1 });
  ok(!t6.problems.length, 'table-index: no problem');
  sim.run.advance(30);
  cy = sim.seq.state().charts[0].cycles;
  ok(noAlarm() && cy.n >= 8 && sim.io.read('RT1.STATION') === (cy.n + (sim.seq.state().charts[0].active[0] === 'S1' ? 1 : 0)) % 4, `table-index: ${cy.n} index cycles in 30 s (${cy.avg} s each), station ${sim.io.read('RT1.STATION')}, no alarm`);
  sim.run.reset();
  const e1 = await P.err(() => sim.seq.fromTemplate('table-index', { table: cv.id }));
  const e2 = await P.err(() => sim.seq.fromTemplate('nope', {}));
  const e3 = await P.err(() => sim.seq.fromTemplate('table-index', {}));
  ok(e1 && /BAD_ARG|NOT_FOUND/.test(e1.code) && e2 && e2.code === 'NOT_FOUND' && e3 && e3.code === 'BAD_ARG', 'fromTemplate refuses a component of the wrong type / from another line, an unknown template, a missing role · ' + [e1, e2, e3].map(e => e && `${e.code} ${e.message}`).join(' | '));
}
P.end();
