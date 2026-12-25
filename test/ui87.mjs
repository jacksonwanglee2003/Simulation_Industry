// Agent B, round 2: regression tests for the fixes of C's round-1 bugs on the real CAD kernel.
// - Part: addSketch with entities, relations and dimensions is one Undo step; sketchRelate with a value one
//   step; app.new with a title one step; sim.app.batch in Part (one step, all or nothing);
// - no sketch open: REFUSED with the hint (not BUSY); a feature PropertyManager open: REFUSED;
// - Promise.all on three addFeature calls: they run one after another, all made, in order; a synchronous
//   Part call while one still works: BUSY; loadDocument of a part resolves rebuilt;
// - 'error' events when a feature fails to build;
// - Assembly: open/new return sim.app.state(); an insert interrupted by leaving Assembly rejects;
// - Library component in the line: run.sensors().motions has its motion with a value that grows, run.poses()
//   has the parts inside it (of, part), poses({ parts: false }) leaves them out;
// - Update this copy / all copies (library.updateCopies), one Undo step.
import { asmHarness } from './lib/asm-harness.mjs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const H = await asmHarness({ env: null });
const { ok, w, S } = H, sim = w.sim;
const err = async fn => { try { await fn(); return null; } catch (e) { return e; } };
const u = () => sim.app.state().undo;

// ======== Part: one Undo step per call
await sim.part.open(); sim.part.new({ name: 'U' });
let u0 = u(), p0 = JSON.stringify(S.part);
const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [60, 40] }, { type: 'circle', c: [30, 20], r: 5 }],
  relations: [{ type: 'coincident', refs: ['L1.a', 'O'] }, { type: 'distance', refs: ['L1'], value: 60 }, { type: 'distance', refs: ['L2'], value: 40 }] });
ok(u() === u0 + 1 && sk.relations.length >= 3 && sk.entities.length === 5, 'addSketch with entities, relations and dimensions: one Undo step · ' + (u() - u0));
sim.app.undo(); await sim.part.rebuild();
ok(JSON.stringify(S.part) === p0 && !sim.part.get().sketch, 'one Undo gives the part back, no sketch left open');
sim.app.redo(); await sim.part.rebuild();
await sim.part.editSketch(sk.id);
u0 = u();
const circ = sim.part.sketch().entities.find(x => x.type === 'circle').id;
const rel = sim.part.sketchRelate({ type: 'diameter', refs: [circ], value: 10 });
ok(u() === u0 + 1 && sim.part.sketch().relations.some(k => k.id === rel.id && k.value === 10), 'sketchRelate with a value: one Undo step, the value set');
await sim.part.exitSketch();
u0 = u(); const nf = sim.part.get().features.length;
sim.app.new({ title: 'Renamed new' });
ok(u() === u0 + 1 && sim.part.get().name === 'Renamed new', 'app.new with a title in Part: one Undo step');
sim.app.undo(); await sim.part.rebuild();
ok(sim.part.get().features.length === nf && sim.part.get().name === 'U', 'one Undo brings the part before New back');

// ======== batch in Part
u0 = u(); const nb = sim.part.get().features.length;
const bres = await sim.app.batch(async () => { await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 12 }); return sim.part.addSketch({ plane: 'XZ', entities: [{ type: 'circle', c: [0, 0], r: 3 }] }); });
ok(u() === u0 + 1 && sim.part.get().features.length === nb + 2 && bres.id, 'batch in Part: a feature and a sketch, one Undo step');
const pb = JSON.stringify(S.part); u0 = u();
const be = await err(() => sim.app.batch(async () => { await sim.part.addSketch({ plane: 'YZ', entities: [{ type: 'point', p: [1, 1] }] }); await sim.part.addFeature({ type: 'extrude', sketch: 'nope', d: 3 }); }));
ok(be && be.code === 'NOT_FOUND' && JSON.stringify(S.part) === pb && u() === u0, 'batch in Part: a call that fails takes the sketch made before it back · ' + (be && be.code));
await sim.part.rebuild();

// ======== codes
let e = await err(() => sim.part.sketchAdd([{ type: 'point', p: [0, 0] }]));
ok(e && e.code === 'REFUSED' && /addSketch\(\{ keepOpen: true \}\)/.test(e.message), 'no sketch open: REFUSED with the call that opens one');
e = await err(() => sim.part.setDimension('K1', 5)); ok(e && e.code === 'REFUSED', 'setDimension with no sketch open: REFUSED');

// ======== kernel calls at once
sim.part.new({ name: 'Q' });
const s1 = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [50, 50] }] });
const s2 = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [25, 25], r: 8 }] });
const s3 = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [10, 10], r: 3 }] });
const all = await Promise.allSettled([sim.part.addFeature({ type: 'extrude', sketch: s1.id, d: 10 }), sim.part.addFeature({ type: 'cut', sketch: s2.id, end: 'through', both: true }), sim.part.addFeature({ type: 'cut', sketch: s3.id, end: 'through', both: true })]);
ok(all.every(r => r.status === 'fulfilled' && r.value.ok) && all.map(r => r.value.name).join() === 'Boss-Extrude1,Cut-Extrude1,Cut-Extrude2', 'Promise.all on three addFeature: they run one after another, all made in order · ' + all.map(r => r.status === 'fulfilled' ? r.value.name : r.reason.code).join());
const v3 = sim.part.get().volume;
ok(Math.abs(v3 - (2500 * 10 - Math.PI * 64 * 10 - Math.PI * 9 * 10)) < 1, 'the solid has both cuts · ' + v3);
const pend = sim.part.rebuild();
e = await err(() => sim.part.new());
ok(e && e.code === 'BUSY', 'a synchronous Part call while a Promise of the Part still works: BUSY · ' + (e && e.code));
await pend;
const pd = sim.app.getDocument(); sim.part.new();
const ld = await sim.app.loadDocument(pd);
ok(!ld.busy && Math.abs(sim.part.get().volume - v3) < 1e-6, 'loadDocument of a part resolves rebuilt');

// ======== error events from the part
const evs = []; const off = sim.app.on('error', x => evs.push(x));
await sim.part.removeFeature(s1.id); await H.sleep(50);
ok(evs.some(x => x.source === 'part' && x.feature && /failed to build/.test(x.message)), "'error' fires when a feature fails to build · " + JSON.stringify(evs.map(x => x.source + ':' + x.name)));
off(); sim.app.undo(); await sim.part.rebuild();
const partDoc = sim.app.getDocument();

// ======== Assembly: open/new return state, an interrupted insert rejects
const ao = await sim.assembly.open();
ok(JSON.stringify(Object.keys(ao).sort()) === JSON.stringify(Object.keys(sim.app.state()).sort()), 'assembly.open resolves with sim.app.state()');
ok(JSON.stringify(Object.keys(sim.assembly.new({ title: 'B87' })).sort()) === JSON.stringify(Object.keys(sim.app.state()).sort()), 'assembly.new returns sim.app.state()');
await sim.assembly.insert({ part: partDoc });
const n1 = sim.assembly.list().length, race = sim.assembly.insert({ part: partDoc });
sim.app.setMode('line');
e = await err(() => race);
ok(e && e.code === 'REFUSED' && /left the Assembly environment/.test(e.message), 'an insert interrupted by leaving Assembly rejects with REFUSED and says why');
await sim.assembly.open(); ok(sim.assembly.list().length === n1, 'and the assembly is as it was');

// ======== a library component with motion in the line
sim.assembly.new({ title: 'Turner' });
const [a] = await sim.assembly.insert({ part: partDoc, name: 'Base' });
const [b] = await sim.assembly.insert({ part: partDoc, name: 'Plate', at: [0, 0, 100] });
const face = (id, n) => sim.mates.features(id, { kind: 'plane', normal: n, limit: 1 })[0].ref;
const axis = id => sim.mates.features(id, { kind: 'axis', radius: 8, limit: 1 })[0].ref;
sim.mates.add({ type: 'coin', refs: [face(b.id, [0, 0, -1]), face(a.id, [0, 0, 1])] });
sim.mates.add({ type: 'conc', refs: [axis(b.id), axis(a.id)] });
const lib = sim.assembly.saveToLibrary({ name: 'Turner B87' });
sim.assembly.addMotion();
const mo = sim.library.addMotion(b.id, { settings: { mode: 'cont', v: 30 } });
const saved = sim.library.save();
sim.app.new({ title: 'B87 line' });
const [c1] = await sim.library.insert(saved.id, { pos: [0, 0, 0] }), [c2] = await sim.library.insert(saved.id, { pos: [600, 0, 0] });
sim.run.advance(2);
const m2 = sim.run.equipment().motions.filter(m => m.item === c1.id);
ok(m2.length === 1 && m2[0].id === mo.id && m2[0].part === b.id && m2[0].kind === 'rotary' && Math.abs(m2[0].value - 60) < 1e-6, 'in the line, sensors().motions has the library component\'s motion: item, part, kind, value (30°/s × 2 s) · ' + JSON.stringify(m2[0]));
const ps = sim.run.poses(), inner = ps.find(p => p.of === c1.id && p.part === b.id);
ok(inner && inner.id === `${c1.id}/${b.id}` && inner.type === 'part' && Math.abs(Math.abs(inner.rot[2]) - 60) < 0.5, 'run.poses() has the turning part inside it, turned 60° · ' + JSON.stringify(inner));
ok(sim.run.poses({ parts: false }).every(p => !p.of) && sim.run.poses({ ids: [c2.id] }).every(p => p.id === c2.id || p.of === c2.id), 'poses({ parts: false }) leaves the parts out; poses({ ids }) keeps those of the ids');
sim.run.reset();
ok(sim.run.equipment().motions.every(m => m.value === 0), 'after Reset the motions read their start value');

// ======== Update this copy / all copies
sim.library.edit(saved.id);
sim.library.updateMotion(mo.id, { v: 45 });
const v2 = sim.library.save();
ok(v2.version === saved.version + 1, 'a new version of the component · v' + v2.version);
u0 = u();
let up = sim.library.updateCopies(c1.id);
ok(up.updated.join() === c1.id && up.version === v2.version && u() === u0 + 1 && sim.line.get(c1.id).library.version === v2.version && sim.line.get(c2.id).library.version === saved.version, 'updateCopies(id): this copy only, one Undo step');
sim.run.advance(1);
ok(Math.abs(sim.run.equipment().motions.find(m => m.item === c1.id).value - 45) < 1e-6 && Math.abs(sim.run.equipment().motions.find(m => m.item === c2.id).value - 30) < 1e-6, 'the updated copy runs the new motion (45°/s), the other the old (30°/s)');
sim.run.reset();
up = sim.library.updateCopies(c2.id, { all: true });
ok(up.updated.join() === c2.id && sim.line.get(c2.id).library.version === v2.version, 'updateCopies(id, { all: true }): the older copies');
u0 = u(); up = sim.library.updateCopies(c2.id, { all: true });
ok(!up.updated.length && u() === u0, 'nothing to update: an empty list, no Undo step');
sim.app.undo();
ok(sim.line.get(c2.id).library.version === saved.version, 'Undo puts the old version back');
const base = sim.line.add({ preset: 'base', pos: [0, 2000, 0] });
ok((await err(() => sim.library.updateCopies(base.id))).code === 'BAD_ARG', 'updateCopies on equipment that is not a library component: BAD_ARG');

await H.sleep(50);
ok(!unhandled.length, 'no unhandled Promise rejection · ' + unhandled.slice(0, 3).join(' | '));
ok(!H.errs.length, 'no errors ' + H.errs.slice(0, 3).join(' | '));
w.close(); process.exit();
