// Agent C: Part, Assembly and Library through window.sim on the real CAD kernel, as an agent would drive them.
// - A's acceptance script, only window.sim: a part (rectangle sketch, extrude, hole), two copies in an
//   assembly mated with refs from features(), Save to Library, motion added, placed in the line, a 10 s run
//   read back (sensors, poses);
// - the second worked example of docs/API.md, verbatim;
// - Part: one Undo step per call (addSketch with entities, sketchRelate with a value, app.new with a title),
//   loadDocument resolves once the part is rebuilt, the right code when no sketch is open, failed features
//   change nothing, ids kept across save/load, wrong arguments are SimErrors;
// - Assembly: one Undo step per call with exact Undo, ids across save/load, BUSY during a run, a move the mates
//   refuse changes nothing;
// - Library: the name given to Save to Library survives Add Motion + Save; run.sensors().motions has the
//   documented fields; a library component's motion in the line can be read.
import fs from 'fs';
import { asmHarness } from './lib/asm-harness.mjs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const H = await asmHarness({ env: null });
const { ok, w, S } = H, sim = w.sim;
const err = async fn => { try { await fn(); return null; } catch (e) { return e; } };
const u = () => sim.app.state().undo;

// ======== the second worked example of docs/API.md, verbatim, on a fresh app (it assumes the last assembly is empty)
const md = fs.readFileSync('docs/API.md', 'utf8');
const ex2 = [...md.matchAll(/```js\n([\s\S]*?)```/g)].map(m => m[1]).find(s => s.includes("sim.part.new({ name: 'Plate' })"));
const r2 = await new w.Function('sim', `return (async () => { ${ex2}; return { dof: sim.mates.dof({ item: b.id })[0], text, mates: sim.mates.list({ item: b.id }) }; })()`)(sim);
ok(r2.mates.length === 2 && r2.mates.every(m => m.ok) && r2.dof.dof === 1 && /ISO-10303-21/.test(r2.text), 'the assembly-and-part example of docs/API.md runs as written (b: 1 DOF, STEP text) · ' + JSON.stringify(r2.dof));

// ======== A's acceptance script, only window.sim
await sim.part.open(); sim.part.new({ name: 'Block' });
const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [80, 40] }], relations: [{ type: 'coincident', refs: ['L1.a', 'O'] }, { type: 'distance', refs: ['L1'], value: 80 }, { type: 'distance', refs: ['L2'], value: 40 }] });
const ext = await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 20 });
const top = (await sim.part.faces({ normal: [0, 0, 1] }))[0];
const hole = await sim.part.addFeature({ type: 'hole', face: top.ref, pts: [[40, 20, 20]], dia: 10, end: 'through' });
const vol = sim.part.get().volume;
ok(sk.state === 'full' && ext.ok && hole.ok && Math.abs(vol - (80 * 40 * 20 - Math.PI * 25 * 20)) < 1, 'acceptance: a fully defined rectangle, extruded 20 mm, a Ø10 through hole · volume ' + vol);
const partDoc = sim.app.getDocument();
await sim.assembly.open(); sim.assembly.new({ title: 'Pair' });
const [a] = await sim.assembly.insert({ part: partDoc, name: 'Block' });
const [b] = await sim.assembly.insert({ part: partDoc, name: 'Block' });
const face = (id, n) => sim.mates.features(id, { kind: 'plane', normal: n, limit: 1 })[0];
const axis = id => sim.mates.features(id, { kind: 'axis', radius: 5, limit: 1 })[0];
const m1 = sim.mates.add({ type: 'coin', refs: [face(b.id, [0, 0, -1]).ref, face(a.id, [0, 0, 1]).ref] });
const m2 = sim.mates.add({ type: 'conc', refs: [axis(b.id).ref, axis(a.id).ref] });
const dofB = sim.mates.dof({ item: b.id })[0];
ok(m1.ok && m2.ok && a.fixed && dofB.state === 'under' && dofB.dof === 1 && dofB.free.length === 1 && dofB.free[0].kind === 'rotary', 'acceptance: two copies mated (Coincident + Concentric) with refs from features(): one rotary DOF left');
const lib = sim.assembly.saveToLibrary({ name: 'Block pair', category: 'C test' });
ok(lib.name === 'Block pair' && lib.parts === 2 && lib.mates === 2 && sim.library.get(lib.id).name === 'Block pair', 'acceptance: Save to Library with a name');
ok(sim.assembly.addMotion() === 'library', 'Add Motion opens the Library environment');
const mot = sim.library.addMotion(b.id, { settings: { mode: 'cont', v: 90 } });
ok(mot.kind === 'rotary' && mot.mode === 'cont' && mot.v === 90, 'a continuous rotary motion on the free DOF');
sim.run.advance(1);
const sm = sim.run.equipment().motions;
ok(sm.length === 1 && sm[0].id === mot.id && sm[0].part === b.id && sm[0].kind === 'rotary' && typeof sm[0].value === 'number' && sm[0].value > 10, 'run.sensors().motions[i] has { id, part, kind, value } as documented (value: the angle driven so far) · ' + JSON.stringify(sm[0]));
sim.run.reset();
const saved = sim.library.save();
ok(saved.id === lib.id && saved.name === 'Block pair' && saved.motions === 1, 'Save to Library from the Library environment keeps the name given before (a new version of "Block pair") · now "' + saved.name + '"');
ok(sim.app.getMode() === 'line', 'and the app is back in the line');
sim.app.new({ title: 'With pair' });
const base = sim.line.add({ preset: 'base' });
const [placed] = await sim.library.insert(saved.id, { on: base.id });
ok(placed.type === 'custom' && placed.library.id === saved.id && placed.parent.id === base.id, 'acceptance: the library component placed in the line, on a base');
sim.run.advance(10);
const sl = sim.run.equipment();
ok(sl.motions.some(x => x.part === b.id || (x.id === mot.id)), 'in the line, run.sensors() reports the library component\'s motion (its summary: "Library motions (driven parts)") · motions ' + JSON.stringify(sl.motions));
const poses = sim.run.poses();
ok(poses.length >= 2 && poses.every(p => Array.isArray(p.pos)), 'run.poses() after 10 s answers for every component');
const insideMoved = poses.some(p => p.id !== placed.id && p.id !== base.id && p.rot && Math.abs(p.rot[2]) > 1);
ok(insideMoved, 'after 10 s the turning part inside the library component can be read somewhere (poses of its parts) · ids read: ' + poses.map(p => p.name).join(', '));
sim.run.reset();

// ======== Part
await sim.part.open(); sim.part.new({ name: 'P' });
const undoOne = async (name, fn) => {
  const u0 = u(), before = JSON.stringify(S.part);
  const r = await fn();
  const n = u() - u0, after = JSON.stringify(S.part);
  for (let i = 0; i < Math.max(n, 1); i++) sim.app.undo();
  const back = JSON.stringify(S.part) === before;
  for (let i = 0; i < Math.max(n, 1); i++) sim.app.redo();
  await sim.part.rebuild();
  ok(n === 1 && back && JSON.stringify(S.part) === after, `Part ${name}: one Undo step, which gives the part back · steps ${n}`);
  return r;
};
const psk = await undoOne('addSketch with entities', () => sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [50, 30] }] }));
const pex = await undoOne('addFeature', () => sim.part.addFeature({ type: 'extrude', sketch: psk.id, d: 10 }));
await undoOne('updateFeature', () => sim.part.updateFeature(pex.id, { d: 15 }));
await sim.part.addSketch({ plane: 'XY', keepOpen: true, entities: [{ type: 'circle', c: [10, 10], r: 3 }] });
await undoOne('sketchAdd', () => sim.part.sketchAdd([{ type: 'line', a: [0, 40], b: [20, 40] }]));
const rel = await undoOne('sketchRelate with a value', () => sim.part.sketchRelate({ type: 'diameter', refs: ['C1'], value: 8 }));
await undoOne('setDimension', () => sim.part.setDimension(rel.id, 9));
await undoOne('sketchDelete', () => sim.part.sketchRemove(['L2']));
await sim.part.exitSketch();
await undoOne('app.new with a title', () => sim.app.new({ title: 'Fresh' }));
sim.app.undo(); await sim.part.rebuild();
ok(sim.part.get().features.length === 3, 'one Undo of app.new gives the part back · features ' + sim.part.get().features.length);
for (let i = 0; i < 3 && sim.part.get().features.length !== 3; i++) { sim.app.undo(); await sim.part.rebuild(); } // (back to the part for the next checks)
// failing features change nothing
for (const [what, o] of [['an extrude of depth 0', { type: 'extrude', sketch: psk.id, d: 0 }], ['a fillet too big', { type: 'fillet', refs: [{ edge: 0 }], r: 500 }]]) {
  const u0 = u(), before = JSON.stringify(S.part), e = await err(() => sim.part.addFeature(o));
  ok(e && e.code === (o.d === 0 ? 'BAD_ARG' : 'REFUSED') && u() === u0 && JSON.stringify(S.part) === before && !sim.part.get().open, `${what}: ${o.d === 0 ? 'BAD_ARG (out of range, C71)' : "REFUSED with the kernel's reason"}, nothing changed · ${e && e.message}`);
}
// no sketch open: not BUSY (BUSY means "wait": an agent would wait for ever)
const nos = await err(() => sim.part.sketchAdd([{ type: 'point', p: [1, 1] }]));
ok(nos && nos.code !== 'BUSY' && /no sketch is open/.test(nos.message), 'sketchAdd with no sketch open: a code other than BUSY (the docs: BUSY = a run or a command still working) · ' + (nos && nos.code));
// save / load
const pd = sim.app.getDocument(), fids = sim.part.get().features.map(f => f.id).join(), v0 = sim.part.get().volume;
sim.part.new({ name: 'Other' });
const ld = await sim.app.loadDocument(pd);
ok(!ld.busy && !sim.part.get().busy && Math.abs(sim.part.get().volume - v0) < 1e-6, 'loadDocument of a part resolves once it is rebuilt (busy false, volume as saved) · busy ' + ld.busy + ', volume ' + sim.part.get().volume + ' / ' + v0);
await sim.part.rebuild();
ok(sim.part.get().features.map(f => f.id).join() === fids, 'feature ids kept across getDocument → loadDocument');
const po = await sim.part.open({ doc: pd });
ok(!po.busy && Math.abs(po.volume - v0) < 1e-6, 'part.open({ doc }) resolves rebuilt');
// wrong arguments in Part
const pbad = [];
for (const [nm, fn] of [['faces type 5', () => sim.part.faces({ type: 5 })], ['addSketch plane QQ', () => sim.part.addSketch({ plane: 'QQ' })], ['addSketch entity type', () => sim.part.addSketch({ plane: 'XY', entities: [{ type: 'blob' }] })],
  ['addSketch rect p1 short', () => sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0], p2: [1, 1] }] })], ['addSketch relation unknown', () => sim.part.addSketch({ plane: 'XY', entities: [{ type: 'line', a: [0, 0], b: [5, 0] }], relations: [{ type: 'glue', refs: ['L1'] }] })],
  ['addFeature type', () => sim.part.addFeature({ type: 'weld' })], ['addFeature option typo', () => sim.part.addFeature({ type: 'extrude', sketch: psk.id, depth: 3 })], ['addFeature d string', () => sim.part.addFeature({ type: 'extrude', sketch: psk.id, d: '3' })],
  ['updateFeature unknown', () => sim.part.updateFeature('nope', { d: 1 })], ['removeFeature unknown', () => sim.part.removeFeature('nope')], ['editSketch of a feature', () => sim.part.editSketch(pex.id)],
  ['setDimension no sketch', () => sim.part.setDimension('K1', 3)], ['hole pts bad', () => sim.part.addFeature({ type: 'hole', face: { face: 0 }, pts: [[1, 2]] })], ['edge index too big', () => sim.part.addFeature({ type: 'chamfer', refs: [{ edge: 999 }], d: 1 })]]) {
  const before = JSON.stringify(S.part), e = await err(fn);
  if (!(e && e.name === 'SimError' && e.code !== 'INTERNAL' && JSON.stringify(S.part) === before && !S.pe.dlg)) pbad.push(`${nm}: ${e ? e.code + ' ' + e.message : 'accepted'}`);
}
ok(!pbad.length, 'Part: wrong arguments are SimErrors (not INTERNAL), the part unchanged, no PropertyManager left open · ' + pbad.join(' | '));

// ======== Assembly
await sim.assembly.open(); sim.assembly.new({ title: 'Ops' });
const [p1] = await sim.assembly.insert({ part: partDoc, name: 'Block' });
const [p2] = await sim.assembly.insert({ part: partDoc, name: 'Block' });
const [p3] = await sim.assembly.insert({ part: partDoc, name: 'Block', at: [0, 300, 0] });
sim.mates.add({ type: 'coin', refs: [face(p2.id, [0, 0, -1]).ref, face(p1.id, [0, 0, 1]).ref] });
const cm = sim.mates.add({ type: 'conc', refs: [axis(p2.id).ref, axis(p1.id).ref] });
const ad = () => JSON.stringify(S.doc);
const aOps = [
  ['insert', () => sim.assembly.insert({ source: p1.source })],
  ['update', () => sim.assembly.update(p3.id, { name: 'Third', color: '#aa3344' })],
  ['move by', () => sim.assembly.move(p3.id, { by: [10, 0, 0] })],
  ['rotate about an axis', () => sim.assembly.rotate(p2.id, { about: axis(p1.id).ref, angle: 30 })],
  ['hide', () => sim.assembly.update(p3.id, { hidden: true })],
  ['fix', () => sim.assembly.update(p3.id, { fixed: true })],
  ['suppress', () => sim.assembly.update(p3.id, { suppressed: true })],
  ['mates.suppress', () => sim.mates.update(cm.id, { suppressed: true })],
  ['savePosition', () => sim.assembly.savePosition('P1')],
  ['addExplodeStep', () => sim.assembly.addExplodeStep({ ids: [p2.id], distance: 50 })],
  ['pattern', async () => sim.assembly.pattern({ type: 'linear', ids: [p3.id], ref: sim.mates.features(p3.id, { entity: 'edge', limit: 1 })[0].ref, count: 2, spacing: 120 })],
  ['formSubassembly', () => sim.assembly.formSubassembly([p1.id, p2.id], 'Grp')],
  ['remove', () => sim.assembly.remove(p3.id)],
];
for (const [name, fn] of aOps) {
  if (sim.assembly.explodeSteps().length && sim.app.state().run === 'ready') sim.assembly.explode(false);
  const u0 = u(), before = ad();
  const e = await err(fn);
  const after = ad(), n = u() - u0;
  let back = null, again = null;
  if (n >= 1) { sim.app.undo(); back = ad() === before; sim.app.redo(); again = ad() === after; }
  ok(!e && n === 1 && back && again, `Assembly ${name}: one Undo step, exact Undo and Redo · ${e ? e.code + ' ' + e.message : `steps ${n}, undo ${back}, redo ${again}`}`);
}
const subs = sim.assembly.subassemblies();
ok(subs.length === 1 && subs[0].rigid, 'one rigid sub-assembly');
let u0 = u(); sim.assembly.dissolve(subs[0].id); ok(u() === u0 + 1 && !sim.assembly.subassemblies().length, 'dissolve: one Undo step');
const pos = sim.assembly.positions()[0]; u0 = u(); sim.assembly.removePosition(pos.id); ok(u() === u0 + 1, 'removePosition: one Undo step');
const st = sim.assembly.explodeSteps()[0]; u0 = u(); sim.assembly.removeExplodeStep(st.id); ok(u() === u0 + 1, 'removeExplodeStep: one Undo step');
// a move the mates refuse changes nothing
sim.mates.update(cm.id, { suppressed: false });
u0 = u(); let before = ad();
const mv = await err(() => sim.assembly.move(p2.id, { by: [0, 0, 40] }));
ok(mv && mv.code === 'REFUSED' && u() === u0 && ad() === before, 'a Move Component the mates refuse: REFUSED, nothing changed · ' + (mv && mv.message));
// ids across save/load
const ids = () => sim.assembly.list().map(c => c.id).join() + '|' + sim.mates.list().map(m => m.id).join();
const i0 = ids(), adoc = sim.app.getDocument();
await sim.app.loadDocument(JSON.parse(JSON.stringify(adoc)));
ok(ids() === i0, 'component and mate ids kept across getDocument → loadDocument (as JSON text)');
await sim.assembly.open({ doc: adoc }); ok(ids() === i0, 'and across assembly.open({ doc })');
// BUSY during a run in Assembly
const fx1 = face(p1.id, [0, 0, -1]).ref, fx2 = face(p2.id, [0, 0, 1]).ref;
sim.run.advance(0.5);
const busy = [];
for (const [nm, fn] of [['update', () => sim.assembly.update(p1.id, { name: 'x' })], ['insert', () => sim.assembly.insert({ part: partDoc })], ['remove', () => sim.assembly.remove(p1.id)], ['mates.add', () => sim.mates.add({ type: 'para', refs: [fx1, fx2] })],
  ['exportStep', () => sim.assembly.exportStep()], ['interference', () => sim.assembly.interference()], ['saveToLibrary', () => sim.assembly.saveToLibrary()], ['fixAll', () => sim.assembly.fixAll(false)], ['new', () => sim.assembly.new()]]) {
  const b0 = ad(), e = await err(fn); if (!(e && e.code === 'RUNNING' && ad() === b0)) busy.push(`${nm}: ${e ? e.code : 'ran'}`);
}
ok(!busy.length, 'Assembly during a run: editing and kernel calls throw RUNNING (was BUSY), nothing changed · ' + busy.join(', '));
sim.run.reset();
const bom = sim.assembly.bom(), csv = sim.assembly.bom({ csv: true });
ok(bom.length >= 1 && bom[0].qty >= 2 && typeof csv === 'string' && csv.split('\n')[0].includes('Quantity'), 'BOM rows and CSV');
const step = await sim.assembly.exportStep();
ok(/ISO-10303-21/.test(step.text) && step.count >= 3, 'Export STEP as text · ' + step.count + ' parts');
const itf = await sim.assembly.interference();
ok(Array.isArray(itf) && itf.every(x => x.a && x.b && x.volume > 0), 'Interference Detection: pairs with a volume · ' + JSON.stringify(itf).slice(0, 120));

// ======== two kernel calls at once (an agent may use Promise.all): never INTERNAL, nothing lost silently
await sim.part.open(); sim.part.new({ name: 'Par' });
const psk2 = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [40, 40] }] });
const par = await Promise.allSettled([sim.part.addFeature({ type: 'extrude', sketch: psk2.id, d: 10 }), sim.part.addFeature({ type: 'extrude', sketch: psk2.id, d: 20 })]);
const why = par.map(r => r.status === 'fulfilled' ? 'made ' + r.value.name : r.reason.code + ' ' + r.reason.message);
ok(par[0].status === 'fulfilled' && (par[1].status === 'fulfilled' || par[1].reason.code === 'BUSY') && !S.pe.dlg, 'two addFeature calls at once: the second waits or throws BUSY (never INTERNAL) · ' + why.join(' | '));
const pdoc = sim.app.getDocument();
await sim.assembly.open(); sim.assembly.new({ title: 'Race' });
await sim.assembly.insert({ part: pdoc });
const n1 = sim.assembly.list().length;
const pend = sim.assembly.insert({ part: pdoc });
sim.app.setMode('line');
const res = await pend.then(v => ({ ok: true, v }), x => ({ ok: false, x }));
await sim.assembly.open();
ok(res.ok ? res.v.length === 1 && sim.assembly.list().length === n1 + 1 : ['BUSY', 'REFUSED'].includes(res.x.code), 'an insert that the user leaves Assembly during: it either lands in the assembly or the Promise rejects (not an empty success) · ' + (res.ok ? `resolved with ${res.v.length} components, the assembly has ${sim.assembly.list().length - n1} more` : res.x.code));

await H.sleep(50);
ok(!unhandled.length, 'no unhandled Promise rejection · ' + unhandled.slice(0, 3).join(' | '));
ok(!H.errs.length, 'no errors ' + H.errs.slice(0, 3).join(' | '));
w.close(); process.exit();
