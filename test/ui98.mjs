// Agent C round 3 — B's fixes on the real CAD kernel, checked away from the cases they were fixed for:
// - Part, one Undo step per call (C1) for the other calls: sketchAdd of several entities, sketchRelate, setDimension,
//   sketchDelete, addFeature, updateFeature, an addSketch on a face with a dimension, removeFeature with children; a
//   failing call (half its entities bad, a value the sketch can't take, a bad option) changes nothing;
// - "no sketch open" is REFUSED for every sketch call (C24);
// - Part calls in Promise.all (C6): mixed calls run in order, one failing call in the middle rejects alone; while a
//   Part command works, every call that changes the part is BUSY (sim.app.undo / new / setTitle / setMode too) and
//   the command does not end in an INTERNAL error;
// - sim.app.batch in Part: all or nothing, and the part is rebuilt when the batch's Promise settles (C2's rule);
// - loadDocument of STEP text in Part resolves rebuilt (C2); an insert interrupted by sim.assembly.new() (C7);
// - Measure (C31) on other pairs: two vertical cylinders r 10 / r 40, a lying cylinder over a face, a vertical
//   cylinder beside a side face, a vertical cylinder and a face it stands normal to;
// - features({ near }) (C32) on edges and vertices: a point on an edge, near a vertex, exactly on a corner;
// - library.updateCopies with three copies at two older versions, its Undo, a deleted library component, a run.
import { asmHarness } from './lib/asm-harness.mjs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const H = await asmHarness({ env: null });
const { ok, w, S } = H, sim = w.sim;
const err = async fn => { try { await fn(); return null; } catch (e) { return e; } };
const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e;
const u = () => sim.app.state().undo;

// ======== Part: Undo steps
await sim.part.open(); sim.part.new({ name: 'C98' });
const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [80, 50] }], keepOpen: true });
let u0 = u(), p0 = JSON.stringify(S.part);
let e = await err(() => sim.part.sketchAdd([{ type: 'line', a: [0, 0], b: [10, 10] }, { type: 'circle', c: [5, 5], r: -2 }]));
ok(e && e.code === 'BAD_ARG' && u() === u0 && JSON.stringify(S.part) === p0, `sketchAdd whose 2nd entity is bad (r −2): BAD_ARG and nothing changed (now: ${u() - u0} Undo step, ${sim.part.sketch().entities.length - sk.entities.length} entity added)`);
if (u() > u0) { sim.app.undo(); }
u0 = u(); sim.part.sketchAdd([{ type: 'circle', c: [20, 20], r: 5 }, { type: 'circle', c: [60, 20], r: 5 }, { type: 'slot', p1: [20, 40], p2: [60, 40], width: 6 }]);
ok(u() === u0 + 1, 'sketchAdd of 3 entities (2 circles, a slot): one Undo step');
const circles = sim.part.sketch().entities.filter(x => x.type === 'circle').map(x => x.id);
u0 = u(); const dia = sim.part.sketchRelate({ type: 'diameter', refs: [circles[0]], value: 8 });
ok(u() === u0 + 1, 'sketchRelate with a value: one step');
u0 = u(); sim.part.setDimension(dia.id, 9);
ok(u() === u0 + 1, 'setDimension: one step');
u0 = u(); p0 = JSON.stringify(S.part); e = await err(() => sim.part.setDimension(dia.id, -5));
ok(e && e.code === 'BAD_ARG' && u() === u0 && JSON.stringify(S.part) === p0, 'setDimension out of range (−5): BAD_ARG (C71), nothing changed');
u0 = u(); sim.part.sketchRemove([circles[1], dia.id]);
ok(u() === u0 + 1, 'sketchDelete of an entity and a dimension: one step');
u0 = u(); e = await err(() => sim.part.sketchRemove([circles[0], 'ZZ9']));
ok(e && e.code === 'NOT_FOUND' && u() === u0 && sim.part.sketch().entities.some(x => x.id === circles[0]), 'sketchDelete with one unknown id: NOT_FOUND, the other one stays');
await sim.part.exitSketch();
const noSk = {};
for (const [k, f] of Object.entries({ sketch: () => sim.part.sketch(), sketchAdd: () => sim.part.sketchAdd([{ type: 'point', p: [1, 1] }]), sketchRelate: () => sim.part.sketchRelate({ type: 'horizontal', refs: ['L1'] }), setDimension: () => sim.part.setDimension('K1', 5), sketchDelete: () => sim.part.sketchRemove(['L1']) })) { const x = await err(f); noSk[k] = x ? x.code : 'ok'; }
ok(Object.values(noSk).every(c => c === 'REFUSED'), `no sketch open: every sketch call is REFUSED · ${JSON.stringify(noSk)}`);

sim.part.new({ name: 'C98 block' });
const skb = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [80, 50] }] });
u0 = u(); const ex = await sim.part.addFeature({ type: 'extrude', sketch: skb.id, d: 20 });
ok(u() === u0 + 1 && near(sim.part.get().volume, 80000), 'addFeature (extrude 20): one step, volume 80000');
u0 = u(); await sim.part.updateFeature(ex.id, { d: 30 });
ok(u() === u0 + 1 && near(sim.part.get().volume, 120000), 'updateFeature (d 30): one step, volume 120000');
u0 = u(); e = await err(() => sim.part.updateFeature(ex.id, { d: 'x' }));
ok(e && e.code === 'BAD_ARG' && u() === u0, 'updateFeature with a bad value: BAD_ARG, no step');
const top = (await sim.part.faces({ normal: [0, 0, 1] }))[0];
u0 = u(); const sk2 = await sim.part.addSketch({ plane: top.ref, entities: [{ type: 'circle', c: [10, 5], r: 10 }], relations: [{ type: 'diameter', refs: ['C1'], value: 8 }] });
ok(u() === u0 + 1 && sk2.entities[0].r === 4, 'addSketch on a face with a dimension: one step, the circle is Ø8');
u0 = u(); await sim.part.addFeature({ type: 'cut', sketch: sk2.id, end: 'through' });
ok(u() === u0 + 1 && near(sim.part.get().volume, 120000 - Math.PI * 16 * 30, 0.5), `a cut through: one step, volume ${sim.part.get().volume}`);
const nF = sim.part.get().features.length; u0 = u();
await sim.part.removeFeature(sk2.id, { children: true });
ok(u() === u0 + 1 && sim.part.get().features.length === nF - 2, 'removeFeature with children: one step for the sketch and its cut');
sim.app.undo(); await sim.part.rebuild();
ok(sim.part.get().features.length === nF && near(sim.part.get().volume, 120000 - Math.PI * 16 * 30, 0.5), 'one Undo brings both back');

// ======== Promise.all of mixed Part calls
const vBefore = sim.part.get().volume, nBefore = sim.part.get().features.length; u0 = u();
const all = await Promise.allSettled([
  sim.part.addSketch({ plane: 'XY', name: 'SA', entities: [{ type: 'rect', p1: [100, 0], p2: [120, 20] }] }),
  sim.part.faces(),
  sim.part.addFeature({ type: 'extrude', sketch: 'SA', d: 10 }),
  sim.part.addFeature({ type: 'extrude', sketch: 'no such sketch', d: 10 }),
  sim.part.addSketch({ plane: 'XY', name: 'SB', entities: [{ type: 'circle', c: [200, 0], r: 10 }] }),
  sim.part.addFeature({ type: 'extrude', sketch: 'SB', d: 10 }),
  sim.part.edges(),
  sim.part.exportStep(),
]);
const st = all.map(x => x.status === 'fulfilled' ? 'ok' : x.reason.code);
const names = sim.part.get().features.slice(nBefore).map(f => f.name);
ok(st.join() === 'ok,ok,ok,NOT_FOUND,ok,ok,ok,ok' && names[0] === 'SA' && names[2] === 'SB' && names.length === 4, `Promise.all of 8 mixed Part calls: they run in order, only the one naming no sketch rejects (${st.join()}; new features ${names.join(', ')})`);
ok(near(sim.part.get().volume, vBefore + 4000 + Math.PI * 1000, 0.5) && all[7].value.text.length > 1000, `both extrudes made (volume ${sim.part.get().volume}), exportStep gave STEP text`);

// ======== calls that change the part while a Part command works
const keep = sim.app.getDocument();
const during = {}, ends = {};
for (const [k, f] of Object.entries({ 'part.new': () => sim.part.new(), 'part.close': () => sim.part.close(), 'app.undo': () => sim.app.undo(), 'app.setTitle': () => sim.app.setTitle('X'), 'app.new': () => sim.app.new(), 'app.setMode': () => sim.app.setMode('line') })) {
  await sim.part.open({ doc: keep });
  // a command at work: addSketch waiting for the solver / the rebuild (a few turns of the microtask queue in)
  const p = sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [300, 0], r: 5 }] });
  for (let i = 0; i < 3; i++) await null;
  let x = null; try { f(); } catch (y) { x = y; } during[k] = x ? x.code : 'ok';
  const pr = await err(() => p); ends[k] = pr ? pr.code : 'made';
  if (sim.app.getMode() !== 'part') await sim.part.open();
}
ok(Object.values(during).every(c => c === 'BUSY'), `while addSketch works, every call that changes the part or leaves Part is BUSY (as part.new and part.close are) · ${JSON.stringify(during)}`);
ok(Object.values(ends).every(c => c !== 'INTERNAL'), `and the addSketch that was working never ends in an INTERNAL error · ${JSON.stringify(ends)}`);
// the same while an extrude waits for the kernel (busy)
await sim.part.open({ doc: keep });
const scx = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [500, 0], p2: [520, 20] }] });
const pr2 = sim.part.addFeature({ type: 'extrude', sketch: scx.id, d: 5 }); await H.until(() => S.pe && S.pe.busy, 5000);
const busyNow = !!(S.pe && S.pe.busy); let x2 = null; try { sim.app.undo(); } catch (y) { x2 = y; }
await err(() => pr2);
ok(busyNow && x2 && x2.code === 'BUSY', `while an extrude waits for the kernel (busy ${busyNow}), sim.app.undo() is BUSY (${x2 ? x2.code : 'it undid'})`);
// an agent that does not await: undo, setTitle, new, close, setMode one after another while addSketch works
await sim.part.open({ doc: keep });
const p3 = sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [300, 0], r: 5 }] });
for (const f of [() => sim.app.undo(), () => sim.app.setTitle('X'), () => sim.app.new(), () => sim.part.close(), () => sim.app.setMode('line')]) await err(f);
const pr3 = await err(() => p3);
ok(!pr3 || pr3.code !== 'INTERNAL', `such a sequence never ends the addSketch in an INTERNAL error (${pr3 ? pr3.code + ': ' + pr3.message.slice(0, 80) : 'made'})`);
if (sim.app.getMode() !== 'part') await sim.part.open();
await sim.part.open({ doc: keep });

// ======== batch in Part
await sim.part.rebuild();
const v0 = sim.part.get().volume, nf0 = sim.part.get().features.length; u0 = u();
e = await err(() => sim.app.batch(async () => { const s = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [400, 0], r: 10 }] }); await sim.part.addFeature({ type: 'extrude', sketch: s.id, d: 10 }); throw new Error('stop'); }));
const g1 = sim.part.get();
ok(e && g1.features.length === nf0 && u() === u0, 'a batch in Part that makes a sketch and an extrude, then throws: both taken back, no step');
ok(!g1.busy && near(g1.volume, v0, 0.5), `when the batch's Promise rejects, the part is already rebuilt (busy ${g1.busy}, volume ${g1.volume}, before ${v0})`);
u0 = u();
await sim.app.batch(async () => { const s = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [400, 0], r: 10 }] }); await sim.part.addFeature({ type: 'extrude', sketch: s.id, d: 10 }); });
ok(u() === u0 + 1 && near(sim.part.get().volume, v0 + Math.PI * 1000, 0.5), 'the same batch without the throw: one Undo step');
sim.app.undo(); await sim.part.rebuild();
ok(near(sim.part.get().volume, v0, 0.5), 'one Undo takes the sketch and the extrude back');

// ======== loadDocument of STEP text in Part
const { text } = await sim.part.exportStep();
sim.part.new({ name: 'empty' });
const stl = await sim.app.loadDocument(text, { step: true, name: 'C98.step' });
ok(!stl.busy && near(sim.part.get().volume, v0, 1), `loadDocument of STEP text in Part resolves rebuilt (busy ${stl.busy}, volume ${sim.part.get().volume})`);
sim.part.close();

// ======== Assembly: an insert interrupted by sim.assembly.new()
await sim.assembly.open(); sim.assembly.new({ title: 'C98 asm' });
const ins = sim.assembly.insert({ part: H.part('blk', H.rect(0, 0, 50, 50), 20) });
sim.assembly.new({ title: 'C98 fresh' });
const ie = await err(() => ins);
ok(ie && ie.code === 'REFUSED' && sim.assembly.list().length === 0 && sim.app.state().title === 'C98 fresh', `an insert interrupted by sim.assembly.new(): REFUSED, the new assembly stays empty (${ie && ie.code}, ${sim.assembly.list().length} components)`);

// ======== Measure on other cylinder / plane pairs
sim.assembly.new({ title: 'C98 measure' });
const [blk] = await sim.assembly.insert({ part: H.part('block', H.rect(0, 0, 200, 100), 30) });
const [s1] = await sim.assembly.insert({ part: H.part('s1', H.circ(10), 80) });
const [s2] = await sim.assembly.insert({ part: H.part('s2', H.circ(40), 80) });
const [s3] = await sim.assembly.insert({ part: H.part('s3', H.circ(5), 300) });
sim.assembly.update(blk.id, { pos: [0, 0, 0], rot: [0, 0, 0] });
sim.assembly.update(s1.id, { pos: [500, 0, 0], rot: [0, 0, 0] });
sim.assembly.update(s2.id, { pos: [700, 0, 0], rot: [0, 0, 0] });
sim.assembly.update(s3.id, { pos: [0, 50, 100], rot: [0, 90, 0] });
await H.until(() => H.built());
const cyl = id => sim.mates.features(id, { entity: 'cylinder' })[0];
const face = n => sim.mates.features(blk.id, { kind: 'plane', normal: n, limit: 1 })[0];
let m = sim.measure.between({ a: cyl(s1.id), b: cyl(s2.id) });
ok(near(m.distance, 150) && near(m.normal, 200) && m.angle === 0, `two vertical cylinders r 10 and r 40, axes 200 apart: minimum 150 (${m.distance}), normal 200`);
m = sim.measure.between({ a: cyl(s3.id), b: face([0, 0, 1]) });
const m2 = sim.measure.between({ a: face([0, 0, 1]), b: cyl(s3.id) });
ok(near(m.distance, 65) && near(m.normal, 70) && near(m2.distance, 65), `a cylinder r 5 lying 70 above the top face: minimum 65 (${m.distance}, reversed ${m2.distance}), normal 70`);
m = sim.measure.between({ a: cyl(s1.id), b: face([1, 0, 0]) });
ok(near(m.distance, 290) && near(m.normal, 300), `a vertical cylinder r 10, axis 300 from the +X side face: minimum 290 (${m.distance})`);
m = sim.measure.between({ a: cyl(s2.id), b: face([0, 0, 1]) });
ok(near(m.distance, 460) && m.angle === 90 && m.normal === undefined, `a cylinder standing normal to the top face, 460 beside it: minimum 460, angle 90, no normal distance (${m.distance}, ${m.angle})`);

// ======== features({ near }) on edges and vertices
const E = sim.mates.features(blk.id, { entity: 'edge', near: [100, 0, 30] })[0];
ok(E && near(sim.measure.entity(E).length, 200) && near(sim.measure.between({ a: E, b: sim.mates.features(blk.id, { entity: 'vertex', near: [0, 0, 30] })[0] }).distance, 0), 'a point in the middle of the front top edge: that 200 mm edge first');
const E2 = sim.mates.features(blk.id, { entity: 'edge', near: [190, 0, 31], limit: 2 });
ok(near(sim.measure.entity(E2[0]).length, 200) && near(sim.measure.entity(E2[1]).length, 30), 'a point 1 mm off that edge near its end: the edge, then the 30 mm edge 10 mm away');
const V = sim.mates.features(blk.id, { entity: 'vertex', near: [198, 99, 29], limit: 1 })[0];
ok(V && V.point.join() === '200,100,30', `a point near a corner, vertices only: that vertex (${V && V.point})`);
const any = sim.mates.features(blk.id, { near: [200, 100, 30], limit: 4 });
ok(any[0] && any[0].entity === 'vertex', `a point exactly on a corner, every kind: distance 0 to the vertex, the 3 edges and 3 faces there; the vertex comes first (the documented tie-break: the sample point nearest), not an edge whose sample point is 30 mm away · ${any.map(f => f.entity + ' ' + f.point).join(' | ')}`);
const C = sim.mates.features(s2.id, { near: [700, 40, 79], limit: 1 })[0];
ok(C && C.entity === 'cylinder', 'a point on the side of the r 40 cylinder 1 mm under its top: the cylinder face first');

// ======== updateCopies with three copies
sim.assembly.new({ title: 'C98 turner' });
const partDoc = H.part('plate', H.circ(40), 10);
const [a] = await sim.assembly.insert({ part: partDoc, name: 'Base' });
const [b] = await sim.assembly.insert({ part: partDoc, name: 'Plate', at: [0, 0, 100] });
sim.mates.add({ type: 'coin', refs: [sim.mates.features(b.id, { kind: 'plane', normal: [0, 0, -1], limit: 1 })[0].ref, sim.mates.features(a.id, { kind: 'plane', normal: [0, 0, 1], limit: 1 })[0].ref] });
sim.mates.add({ type: 'conc', refs: [sim.mates.features(b.id, { kind: 'axis', limit: 1 })[0].ref, sim.mates.features(a.id, { kind: 'axis', limit: 1 })[0].ref] });
sim.assembly.saveToLibrary({ name: 'Turner C98' });
sim.assembly.addMotion();
const mo = sim.library.addMotion(b.id, { settings: { mode: 'cont', v: 10 } });
const v1 = sim.library.save();
sim.app.setMode('line'); sim.app.new({ title: 'C98 copies' });
const [k1] = await sim.library.insert(v1.id, { pos: [0, 0, 0] }), [k2] = await sim.library.insert(v1.id, { pos: [600, 0, 0] }), [k3] = await sim.library.insert(v1.id, { pos: [1200, 0, 0] });
sim.library.edit(v1.id); sim.library.updateMotion(mo.id, { v: 20 }); const v2 = sim.library.save();
sim.app.setMode('line'); sim.library.updateCopies(k1.id);
sim.library.edit(v1.id); sim.library.updateMotion(mo.id, { v: 30 }); const v3 = sim.library.save();
sim.app.setMode('line');
const ver = () => [k1, k2, k3].map(k => sim.line.get(k.id).library.version).join();
ok(ver() === [v2.version, v1.version, v1.version].join(), `three copies at v${v2.version}, v${v1.version}, v${v1.version}`);
sim.run.advance(1);
ok((await err(() => sim.library.updateCopies(k2.id, { all: true }))).code === 'RUNNING', 'updateCopies during a run: RUNNING (was BUSY)');
sim.run.reset();
u0 = u(); const up = sim.library.updateCopies(k2.id, { all: true });
ok(up.updated.slice().sort().join() === [k1.id, k2.id, k3.id].sort().join() && up.version === v3.version && ver() === [v3.version, v3.version, v3.version].join() && u() === u0 + 1, `updateCopies(k2, { all }) updates all three (from two older versions) in one step (${ver()})`);
sim.run.advance(1);
ok([k1, k2, k3].every(k => near(sim.run.equipment().motions.find(x => x.item === k.id).value, 30, 1e-6)), 'all three run the newest motion (30°/s)');
sim.run.reset();
sim.app.undo();
ok(ver() === [v2.version, v1.version, v1.version].join(), `one Undo puts each copy back at its own version (${ver()})`);
sim.library.remove(v1.id);
const gone = await err(() => sim.library.updateCopies(k1.id));
ok(gone && gone.code === 'NOT_FOUND', `the library component deleted: updateCopies is NOT_FOUND (${gone && gone.code})`);

await H.sleep(50);
ok(!unhandled.length, 'no unhandled Promise rejection · ' + unhandled.slice(0, 3).join(' | '));
ok(!H.errs.length, 'no errors ' + H.errs.slice(0, 3).join(' | '));
w.close(); process.exit();
