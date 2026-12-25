// A scripted session in the Part environment through window.sim, on the real CAD kernel: a sketch with
// entities, relations and dimensions (fully defined), an over-defining relation refused as in the app, a
// dimension changed; features made through their PropertyManagers (Extruded Boss, Extruded Cut Through All,
// Revolved Boss, Revolved Cut, Fillet, Chamfer, Hole Wizard counterbore, Linear and Circular Pattern, Mirror),
// a sketch on a face of the solid, a feature edited and deleted with its children, a failing feature refused
// with the kernel's reason, the volume checked against the geometry at each step, Undo, Export STEP, the
// .part.json out and in, and the part inserted into an assembly (current: true).
import { asmHarness } from './lib/asm-harness.mjs';

const H = await asmHarness({ env: null });
const { ok, w, S } = H, sim = w.sim;
const err = async fn => { try { await fn(); return null; } catch (e) { return e; } };
const vol = () => sim.part.get().volume, close = (a, b, e = 0.5) => Math.abs(a - b) <= e;
const PI = Math.PI;

const p0 = await sim.part.open();
ok(sim.app.getMode() === 'part' && Array.isArray(p0.features), 'part.open: the Part environment');
sim.part.new({ name: 'Bracket' });
ok(sim.part.get().name === 'Bracket' && sim.part.get().features.length === 0, 'part.new with a name');

// ---- a fully defined sketch
const sk = await sim.part.addSketch({ plane: 'XY', name: 'Base', entities: [{ type: 'rect', p1: [0, 0], p2: [100, 60] }],
  relations: [{ type: 'coincident', refs: ['L1.a', 'O'] }, { type: 'distance', refs: ['L1'], value: 100 }, { type: 'distance', refs: ['L2'], value: 60 }] });
ok(sk.name === 'Base' && sk.entities.length === 4 && sk.state === 'full' && sk.dof === 0 && !sk.editing, 'addSketch: a rectangle on Top Plane, fully defined (0 DOF), closed');
ok(sk.relations.filter(r => r.type === 'distance').map(r => r.value).sort((a, b) => a - b).join() === '60,100', 'its dimensions');
const e1 = await err(() => sim.part.addSketch({ plane: 'XY', entities: [{ type: 'line', a: [0, 0], b: [10, 0] }], relations: [{ type: 'horizontal', refs: ['L1'] }, { type: 'vertical', refs: ['L1'] }] }));
ok(e1 && e1.code === 'REFUSED' && /over-define/.test(e1.message), 'a relation that over-defines the sketch is refused, as in the app · ' + (e1 && e1.message));
ok(!sim.part.get().sketch && sim.part.get().features.length === 1, 'the refused call left the part as it was (no half-made sketch) · ' + sim.part.get().features.map(f => f.name).join());
const ext = await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 10 });
ok(ext.ok && ext.type === 'extrude' && ext.name === 'Boss-Extrude1' && close(vol(), 60000), 'Extruded Boss/Base 10 mm: 100 × 60 × 10 = 60000 mm³');
ok(close(sim.part.get().bbox[1][2], 10) && sim.part.get().bbox[0].every(x => close(x, 0)), 'its bounding box');

// ---- faces and edges, a sketch on a face, a cut through all
const tops = await sim.part.faces({ normal: [0, 0, 1] });
ok(tops.length === 1 && close(tops[0].point[2], 10) && tops[0].type === 'plane' && tops[0].ref, 'faces: the top face, with a ref');
const sk2 = await sim.part.addSketch({ plane: tops[0].ref, entities: [{ type: 'circle', c: [20, 20], r: 5 }], keepOpen: true });
ok(sk2.editing && sk2.plane && sk2.plane.normal && close(sk2.plane.origin[2], 10), 'addSketch on a face of the solid (kept open)');
const k = sim.part.sketchRelate({ type: 'diameter', refs: ['C1'], value: 12 });
ok(k.id && sim.part.sketch().relations.some(r => r.type === 'diameter' && r.value === 12), 'sketchRelate: a Diameter dimension of 12');
const kd = sim.part.setDimension(k.id, 10); ok(kd.value === 10 && sim.part.sketch().entities[0].r === 5, 'setDimension: back to Ø10');
ok((await err(() => sim.part.setDimension(k.id, -3))).code === 'BAD_ARG', 'a negative diameter is refused (BAD_ARG: out of range, C71)');
const add = sim.part.sketchAdd([{ type: 'point', p: [80, 40] }]); ok(add[0].type === 'point', 'sketchAdd: a point');
sim.part.sketchRemove([add[0].id]); ok(!sim.part.sketch().entities.some(e => e.id === add[0].id), 'sketchDelete');
await sim.part.exitSketch();
const cut = await sim.part.addFeature({ type: 'cut', sketch: sk2.id, end: 'through' });
ok(cut.ok && close(vol(), 60000 - PI * 25 * 10, 1), 'Extruded Cut Through All of a Ø10 circle: the volume goes down by π·5²·10');
const v1 = vol();

// ---- Hole Wizard, Fillet, Chamfer
const hole = await sim.part.addFeature({ type: 'hole', face: (await sim.part.faces({ normal: [0, 0, 1] }))[0].ref, pts: [[80, 40, 10]], type2: undefined, dia: 6, end: 'through' }).catch(e => e);
ok(hole && hole.code === 'BAD_ARG' && /type2/.test(hole.message), 'an unknown feature option is refused (BAD_ARG)');
const hw = await sim.part.addFeature({ type: 'hole', face: (await sim.part.faces({ normal: [0, 0, 1] }))[0].ref, pts: [[80, 40, 10]], dia: 6, end: 'through' });
ok(hw.ok && close(vol(), v1 - PI * 9 * 10, 1), 'Hole Wizard Ø6 Through All at (80, 40)');
const v2 = vol();
const corner = e => [0, 100].some(x => close(e.a[0], x)) && [0, 60].some(y => close(e.a[1], y));
const vEdges = (await sim.part.edges({ type: 'line' })).filter(e => close(e.a[0], e.b[0]) && close(e.a[1], e.b[1]) && Math.abs(e.a[2] - e.b[2]) > 9 && corner(e));
ok(vEdges.length === 4, 'edges: the four vertical edges of the block');
const fil = await sim.part.addFeature({ type: 'fillet', refs: vEdges.slice(0, 2).map(e => e.ref), r: 5 });
ok(fil.ok && close(vol(), v2 - 2 * (25 - PI * 25 / 4) * 10, 1), 'Fillet R5 on two vertical edges: (r² − πr²/4)·h removed at each');
const v3 = vol();
const vE2 = (await sim.part.edges({ type: 'line' })).filter(e => close(e.a[0], e.b[0]) && close(e.a[1], e.b[1]) && Math.abs(e.a[2] - e.b[2]) > 9 && close(e.a[0], vEdges[2].a[0]) && close(e.a[1], vEdges[2].a[1]));
const ch = await sim.part.addFeature({ type: 'chamfer', refs: [{ edge: vE2[0].index }], d: 4 });
ok(ch.ok && close(vol(), v3 - 8 * 10, 1), 'Chamfer 4 mm on a vertical edge given as { edge: index } (index into the current solid)');
const big = await err(() => sim.part.addFeature({ type: 'fillet', refs: [vEdges[3].ref], r: 500 }));
ok(big && big.code === 'REFUSED' && /fillet/i.test(big.message) && !sim.part.get().open && sim.part.get().features.length === 7, 'a fillet too big for the part: REFUSED with the kernel\'s reason, not added · ' + (big && big.message));

// ---- edit, undo, patterns, mirror
const up = await sim.part.updateFeature('Boss-Extrude1', { d: 20 });
ok(up.ok && sim.part.get().features.every(f => f.type === 'sketch' || f.ok) && close(sim.part.get().bbox[1][2], 20), 'updateFeature: the extrude made 20 mm, everything after it rebuilt');
sim.app.undo(); await sim.part.rebuild();
ok(close(sim.part.get().bbox[1][2], 10) && close(vol(), v3 - 80, 1), 'Undo in Part takes the edit back');
const lp = await sim.part.addFeature({ type: 'lpattern', feats: [hw.id], dir: 'X', flip: true, n: 3, d: 20 });
ok(lp.ok && close(vol(), v3 - 80 - 2 * PI * 9 * 10, 1.5), 'Linear Pattern of the hole: 3 instances along X');
const cp = await sim.part.addFeature({ type: 'cpattern', feats: [cut.id], axis: (await sim.part.faces({ type: 'cylinder' })).find(f => close(f.radius, 3)).ref, n: 3 });
ok(cp.ok || cp.warning, 'Circular Pattern of the cut about a hole axis');
const mi = await sim.part.addFeature({ type: 'mirror', feats: [], plane: 'XZ' });
ok(mi.ok && sim.part.get().bbox[0][1] < -50, 'Mirror of the whole body about the Front Plane (XZ)');
const vm = vol(), cb = await sim.part.updateFeature(hw.id, { holeType: 'cbore', cbDia: 11, cbDepth: 3 });
ok(cb.ok && vol() < vm - 2 * 3 * PI * (5.5 * 5.5 - 9) + 1 && S.part.feats.find(f => f.id === hw.id).type === 'cbore', 'Hole Wizard changed to a Counterbore (holeType) for the patterned holes');

// ---- a revolved part in a second part
sim.part.new({ name: 'Shaft' });
const prof = await sim.part.addSketch({ plane: 'XZ', entities: [{ type: 'rect', p1: [0, 0], p2: [10, 50] }] });
const rev = await sim.part.addFeature({ type: 'revolve', sketch: prof.id, axis: 'V', ang: 360 });
ok(rev.ok && close(vol(), PI * 100 * 50, 2), 'Revolved Boss/Base about the vertical axis: a Ø20 × 50 shaft');
const groove = await sim.part.addSketch({ plane: 'XZ', entities: [{ type: 'rect', p1: [8, 20], p2: [12, 24] }] });
const rc = await sim.part.addFeature({ type: 'rcut', sketch: groove.id, axis: 'V' });
ok(rc.ok && close(vol(), PI * 100 * 50 - PI * (100 - 64) * 4, 2), 'Revolved Cut: a groove 2 mm deep, 4 mm wide');
const del = await sim.part.removeFeature(groove.id, { children: true });
ok(del.removed.includes(rc.id) && del.removed.includes(groove.id) && !sim.part.get().features.some(f => f.id === rc.id || f.id === groove.id) && close(vol(), PI * 100 * 50, 2), 'removeFeature with children: the sketch and its cut go');

// ---- files
const stp = await sim.part.exportStep(); ok(/^ISO-10303-21/.test(stp.text) && stp.bad === 0, 'Export STEP: STEP text of the solid');
const doc = sim.app.getDocument(); ok(doc.kind === 'part' && doc.name === 'Shaft' && doc.feats.length === 2, 'getDocument: the .part.json');
sim.part.new(); await sim.part.open({ doc }); await sim.part.rebuild();
ok(sim.part.get().name === 'Shaft' && close(vol(), PI * 100 * 50, 2), 'part.open({ doc }): the part again');
await sim.assembly.open();
const ins = await sim.assembly.insert({ current: true });
ok(ins.length === 1 && ins[0].name === 'Shaft' && ins[0].fixed, 'the part open in the Part environment inserted into an assembly (current: true)');
ok((await err(() => sim.part.addFeature({ type: 'extrude' }))).code === 'WRONG_MODE', 'part functions outside Part: WRONG_MODE');
sim.app.setMode('line');
H.end();
