// A scripted session in Assembly and the Library environment through window.sim, on the real CAD kernel:
// STEP files inserted (assembly structure kept, sub-assemblies), parts from .part.json documents, mates found
// with sim.mates.features (Coincident, Concentric, Distance with its value changed, Hinge, Gear), the DOF of each
// part, Move/Rotate Component typed, Hide, Fix, Suppress, sub-assemblies (form, flexible, dissolve), an exploded
// view, the BOM, Positions, Interference Detection, a Linear Component Pattern, Export STEP, the .asm.json
// out and in, Save to Library (new and update), Add Motion with a motion on the free degree of freedom, run,
// Save to Library from the Library environment, and the component placed in the line and run there.
import fs from 'fs';
import { asmHarness } from './lib/asm-harness.mjs';

const H = await asmHarness({ env: null, setup: w => { w.HTMLCanvasElement.prototype.toDataURL = t => `data:${t || 'image/png'};base64,` + 'A'.repeat(300); } });
const { ok, w, S, K } = H, sim = w.sim;
const err = async fn => { try { await fn(); return null; } catch (e) { return e; } };
const near = (a, b, e = 1e-3) => a.every((x, i) => Math.abs(x - b[i]) <= e);
const GB = fs.readFileSync('test/fixtures/gearbox.step', 'utf8'), BLK = fs.readFileSync('test/fixtures/block.step', 'utf8');

const st = await sim.assembly.open();
ok(st.mode === 'assembly' && sim.app.getMode() === 'assembly' && w.document.body.classList.contains('asm'), 'assembly.open: the Assembly environment (as the Assembly button)');
sim.assembly.new({ title: 'API test' });
ok(S.doc.title === 'API test' && S.doc.items.length === 0, 'assembly.new with a title');

// ---- STEP files
const gb = await sim.assembly.insert({ step: GB, name: 'gearbox.step' });
ok(gb.length === 7 && ['Base', 'Shaft A', 'Shaft B', 'Rack', 'Pin', 'Pinion', 'Wheel'].every(n => gb.some(c => c.name === n)), 'insert STEP: one component per part, named as in the file · ' + gb.map(c => c.name).join(', '));
ok(gb.filter(c => c.fixed).length === 1 && gb.every(c => c.source && c.world && c.world.pos.length === 3), 'the first part fixed, each with its source and pose');
const subs0 = sim.assembly.subassemblies();
ok(subs0.length === 1 && subs0[0].name === 'Gears' && subs0[0].rigid && subs0[0].components.length >= 2, 'the sub-assembly of the file is kept (rigid) · ' + JSON.stringify(subs0.map(s => [s.label, s.components.length])));
const blk = await sim.assembly.insert({ step: BLK, name: 'block.step' });
ok(blk.length >= 1 && sim.assembly.subassemblies().length >= (blk.length > 1 ? 2 : 1), `insert a second STEP file (${blk.length} components)`);
ok(blk[0].world.pos[0] > Math.max(...gb.map(c => c.world.pos[0])) - 1, 'it goes beside the assembly');
sim.app.undo(); ok(!S.doc.items.some(i => blk.some(b => b.id === i.id)) && S.doc.items.length === 7, 'Undo takes the whole insert back');
ok((await err(() => sim.assembly.insert({ step: 'not a step file' }))).code === 'BAD_ARG', 'insert with text that is not STEP: BAD_ARG');
ok((await err(() => sim.assembly.insert({ step: GB, part: {} }))).code === 'BAD_ARG', 'insert with two sources: BAD_ARG');

// ---- parts from .part.json documents, a hinge, a gear
sim.assembly.new({ title: 'Mechanism' });
const plateSk = H.rect(0, 0, 200, 100); K.addCircle(plateSk, [50, 50], 5); K.addCircle(plateSk, [110, 50], 5);
const plate = H.part('plate', plateSk, 10);
const gear = (name, r) => { const s = H.circ(r); K.addCircle(s, [0, 0], 5); return H.part(name, s, 10); };
const [P0] = await sim.assembly.insert({ part: plate });
const [G1] = await sim.assembly.insert({ part: gear('g20', 20) });
const [G2] = await sim.assembly.insert({ part: gear('g40', 40) });
ok(P0.fixed && !G1.fixed && !G2.fixed && P0.name === 'plate' && G2.name === 'g40', 'parts inserted from .part.json documents, the first fixed');
const F = sim.mates.features;
const hole = (id, x) => F(id, { kind: 'axis', radius: 5, near: [x, 50, 0], limit: 1 })[0].ref;
const plTop = F(P0.id, { kind: 'plane', normal: [0, 0, 1], limit: 1 })[0];
ok(plTop && plTop.entity === 'face' && plTop.label === 'Top face' && near(plTop.normal, [0, 0, 1]), 'features: the top face of the plate (world normal, label)');
const axes = F(P0.id, { kind: 'axis', radius: 5 });
ok(axes.length >= 2 && axes.every(a => a.radius === 5), `features filtered by radius: the two holes (${axes.length} with edges)`);
const bottom = id => F(id, { kind: 'plane', normal: [0, 0, -1], limit: 1 })[0].ref;
const bore = id => F(id, { kind: 'axis', radius: 5, entity: 'cylinder', limit: 1 })[0].ref;
const h1 = sim.mates.add({ type: 'hinge', refs: [bore(G1.id), hole(P0.id, 50), bottom(G1.id), plTop.ref] });
const h2 = sim.mates.add({ type: 'hinge', refs: [bore(G2.id), hole(P0.id, 110), bottom(G2.id), plTop.ref] });
ok(h1.ok && h2.ok && h1.type === 'hinge' && h1.refs.length === 4, 'two Hinge mates (4 selections each), satisfied');
ok(near(sim.assembly.get(G1.id).world.pos, [50, 50, 10]) && near(sim.assembly.get(G2.id).world.pos, [110, 50, 10]), 'the gears sit on their holes, on the plate');
const rim = (id, r) => F(id, { kind: 'axis', radius: r, entity: 'cylinder', limit: 1 })[0].ref;
const gm = sim.mates.add({ type: 'gear', refs: [rim(G1.id, 20), rim(G2.id, 40)] });
ok(gm.ok && gm.values.ga === 40 && gm.values.gb === 80, 'a Gear mate, its ratio from the two diameters (40 : 80)');
const dof = Object.fromEntries(sim.mates.dof().map(x => [x.name, x]));
ok(dof.plate.state === 'fixed' && dof.g20.state === 'under' && dof.g20.dof === 1, 'dof: the plate fixed, the gears 1 degree of freedom (one turn for both)');
const r1 = sim.assembly.rotate(G1.id, { about: bore(G1.id), angle: 90 });
ok(!r1.limited && Math.abs(Math.abs(r1.world.rot[2]) - 90) < 0.01, 'Rotate Component about the pinion axis by 90°');
ok(Math.abs(Math.abs(sim.assembly.get(G2.id).world.rot[2]) - 45) < 0.05, 'the wheel turned 45° with it (gear ratio) · ' + sim.assembly.get(G2.id).world.rot[2]);
ok((await err(() => sim.assembly.move(G1.id, { by: [0, 0, 30] }))).code === 'REFUSED', 'a move the hinge does not allow: REFUSED with the app\'s reason');
const m0 = sim.mates.list().length;
const bad = await err(() => sim.mates.add({ type: 'conc', refs: [hole(P0.id, 50), bore(G1.id)] }));
ok(!bad && sim.mates.list().length === m0 + 1, 'Concentric on a part already hinged: added (it repeats the hinge)');
sim.app.undo(); ok(sim.mates.list().length === m0, 'Undo removes it');
ok((await err(() => sim.mates.add({ type: 'conc', refs: [plTop.ref, bottom(G1.id)] }))).code === 'REFUSED', 'Concentric on two flat faces: REFUSED (does not fit these selections)');
ok(!S.mate, 'no Mate PropertyManager is left open after a refusal');

// ---- a slider with Distance mates; update, flip, suppress, remove
const [B] = await sim.assembly.insert({ part: H.part('block', H.rect(0, 0, 30, 20), 15) });
const fb = n => F(B.id, { kind: 'plane', normal: n, limit: 1 })[0].ref;
sim.mates.add({ type: 'coin', refs: [fb([0, 0, -1]), plTop.ref] });
const front = F(P0.id, { kind: 'plane', normal: [0, -1, 0], limit: 1 })[0].ref, left = F(P0.id, { kind: 'plane', normal: [-1, 0, 0], limit: 1 })[0].ref;
const dy = sim.mates.add({ type: 'dist', refs: [fb([0, -1, 0]), front], value: 5, flip: true });
ok(dy.ok && dy.flip === true, 'Distance with Flip dimension (the block on the plate side of the front face)');
const dx = sim.mates.add({ type: 'dist', refs: [fb([-1, 0, 0]), left], value: 150 });
ok(dx.ok && dx.values.dist === 150 && near(sim.assembly.get(B.id).world.pos, [150, 5, 10]), 'Distance mates place the block at x 150, y 5 on the plate');
ok(sim.mates.dof({ item: B.id })[0].state === 'full', 'the block is fully defined');
const up = sim.mates.update(dx.id, { value: 160 });
ok(up.ok && up.values.dist === 160 && near(sim.assembly.get(B.id).world.pos, [160, 5, 10]), 'mates.update changes the distance, the block follows');
const ms = sim.measure.between({ a: fb([-1, 0, 0]), b: left }); ok(Math.abs(Math.abs(ms.normal) - 160) < 1e-6, 'measure between two faces: 160 mm');
sim.mates.update(dx.id, { suppressed: true }); ok(sim.mates.get(dx.id).suppressed && sim.mates.dof({ item: B.id })[0].dof === 1, 'suppress the mate: the block slides again (1 DOF)');
sim.mates.update(dx.id, { suppressed: false });
sim.mates.remove(dx.id); ok(!sim.mates.list().some(m => m.id === dx.id), 'remove the mate');
const mv = sim.assembly.move(B.id, { by: [-20, 0, 0] });
ok(near(mv.world.pos, [140, 5, 10]) && !mv.limited, 'Move Component by delta along the free direction');
sim.assembly.move(B.id, { to: [100, 5, 10] }); ok(near(sim.assembly.get(B.id).world.pos, [100, 5, 10]), 'Move Component to an XYZ position');
const xEdge = F(P0.id, { entity: 'edge', normal: [1, 0, 0], limit: 1 })[0];
sim.assembly.move(B.id, { along: xEdge.ref, distance: 30 }); ok(near(sim.assembly.get(B.id).world.pos, [130, 5, 10], 1e-2) || near(sim.assembly.get(B.id).world.pos, [70, 5, 10], 1e-2), 'Move Component along an edge of the plate by 30 mm');
ok((await err(() => sim.assembly.move(B.id, { along: front, distance: 30 }))).code === 'REFUSED', 'along the front face normal the Distance mate holds it: REFUSED');

// ---- hide, fix, suppress, sub-assemblies
sim.assembly.update(B.id, { hidden: true }); ok(sim.assembly.get(B.id).hidden, 'hide');
sim.assembly.update(B.id, { hidden: false }); ok(!sim.assembly.get(B.id).hidden, 'show');
sim.assembly.update(B.id, { suppressed: true }); ok(sim.assembly.get(B.id).state === 'suppressed', 'suppress a component');
sim.assembly.update(B.id, { suppressed: false });
const sb = sim.assembly.formSubassembly([G1.id, G2.id], 'Gears');
ok(sb.name === 'Gears' && sb.rigid && sb.components.length === 2, 'form a sub-assembly (rigid)');
ok(!sim.assembly.updateSubassembly(sb.id, { rigid: false }).rigid, 'make it flexible');
ok(sim.assembly.dissolve(sb.id).components.length === 2 && !sim.assembly.subassemblies().length, 'dissolve it');

// ---- exploded view, BOM, positions, interference, pattern
const ex = sim.assembly.addExplodeStep({ ids: [B.id], axis: 'z', distance: 60 });
ok(ex.distance === 60 && ex.components[0] === B.id && near(ex.direction, [0, 0, 1]) && sim.assembly.explodeSteps().length === 1, 'an Explode Step');
ok(near(sim.assembly.get(B.id).world.pos, [sim.assembly.get(B.id).world.pos[0], 5, 10], 1e-2), 'the exploded drawing leaves the pose as it is');
ok(sim.assembly.explode(false) === false && sim.assembly.explode(true) === true, 'Collapse and Explode');
sim.assembly.removeExplodeStep(ex.id); ok(!sim.assembly.explodeSteps().length, 'remove the step');
const bom = sim.assembly.bom(); ok(bom.length === 4 && bom.find(r => r.name === 'plate').qty === 1, 'BOM, Parts only: 4 rows');
ok(/^Item No\.,Part Number,Quantity/.test(sim.assembly.bom({ csv: true })), 'BOM as CSV');
const p1 = sim.assembly.savePosition('Start');
sim.assembly.rotate(G1.id, { about: bore(G1.id), angle: 60 });
ok(sim.assembly.goToPosition(p1.id) && Math.abs(Math.abs(sim.assembly.get(G1.id).world.rot[2]) - 90) < 0.05, 'Positions: save, turn, go back');
ok(sim.assembly.positions().length === 1 && sim.assembly.removePosition(p1.id) && !sim.assembly.positions().length, 'positions listed and removed');
const [C] = await sim.assembly.insert({ part: H.part('clash', H.rect(0, 0, 20, 20), 20) });
sim.assembly.move(C.id, { to: [5, 5, 0] });
const itf = await sim.assembly.interference();
const clash = itf.find(p => [p.a, p.b].includes(C.id));
ok(clash && [clash.a, clash.b].includes(P0.id) && Math.abs(clash.volume - 4000) < 1, `Interference Detection: the clash part cuts 20 × 20 × 10 mm into the plate (${clash && clash.volume} mm³; ${itf.length} pairs in all)`);
sim.assembly.remove(C.id); ok(!S.doc.items.some(i => i.id === C.id), 'remove a component');
const pat = await sim.assembly.pattern({ type: 'linear', ids: [B.id], ref: xEdge.ref, count: 3, spacing: 40 });
ok(pat.length === 2 && pat.every(c => c.name.startsWith('block')), 'Linear Component Pattern: 2 copies of the block');
ok(sim.mates.list().filter(m => m.type === 'lock').length === 2, 'each copy held to its seed by a Lock mate (keepWithSeed)');

// ---- export, document out and in, Save to Library
const stp = await sim.assembly.exportStep();
ok(/^ISO-10303-21/.test(stp.text) && stp.count === S.doc.items.length && /g40/.test(stp.text), `Export STEP: the assembly as STEP text (${stp.count} parts)`);
const doc = sim.app.getDocument(), n = S.doc.items.length, nm = S.doc.mates.length;
ok(doc.kind === 'assembly' && doc.items.length === n && Object.keys(doc.parts).length >= 3, 'getDocument: the .asm.json with its part files');
sim.assembly.new(); await sim.app.loadDocument(doc); await H.until(() => H.built());
ok(S.doc.items.length === n && S.doc.mates.length === nm && sim.mates.list().every(m => m.ok), 'loadDocument: the assembly again, every mate satisfied');
const e1 = sim.assembly.saveToLibrary({ name: 'Gear plate', category: 'Test' });
ok(e1.name === 'Gear plate' && e1.category === 'Test' && e1.version === 1 && e1.parts === n && sim.library.list({ search: 'gear plate' }).length === 1, 'Save to Library: a new component');
ok(!(await err(() => sim.assembly.saveToLibrary({ update: true }))), 'the assembly is linked to it now: Save to Library with update');
ok(sim.library.get(e1.id).version >= 2 && sim.library.versions(e1.id).length >= 1, 'Update made a new version, the old one kept in Version History');

// ---- Add Motion: the Library environment, a motion, a run, Save to Library
ok(sim.assembly.addMotion() === 'library', 'Add Motion opens the Library environment');
const free = sim.mates.dof({ item: G1.id })[0];
ok(free.free && free.free.length === 1 && free.free[0].kind === 'rotary', 'the pinion has one free rotary motion');
const mo = sim.library.addMotion(G1.id, { settings: { mode: 'cont', v: 90 } });
ok(mo.kind === 'rotary' && mo.mode === 'cont' && mo.v === 90 && sim.library.motions().length === 1, 'addMotion: a continuous 90°/s motion on the pinion');
const a0 = sim.run.poses({ ids: [G1.id, G2.id] });
sim.run.advance(1);
const a1 = sim.run.poses({ ids: [G1.id, G2.id] }), turn = i => Math.abs(((a1[i].rot[2] - a0[i].rot[2]) % 360 + 540) % 360 - 180);
ok(Math.abs(turn(0) - 90) < 2 && Math.abs(turn(1) - 45) < 2, `a 1 s run turned the pinion 90° and the wheel 45° (${turn(0).toFixed(2)}°, ${turn(1).toFixed(2)}°)`);
const sm = sim.run.equipment(); ok(sm.motions.length === 1 && sm.motions[0].part === G1.id, 'sensors list the motion');
ok((await err(() => sim.library.updateMotion(mo.id, { v: 45 }))).code === 'RUNNING', 'editing a motion during a run: RUNNING (was BUSY)');
sim.run.reset();
sim.library.updateMotion(mo.id, { v: 45 }); ok(sim.library.motions()[0].v === 45, 'updateMotion');
const e2 = sim.library.save();
ok(e2.id === e1.id && e2.motions === 1 && sim.app.getMode() === 'line', 'Save to Library from the Library environment updates the component, back to the line');
const [placed] = await sim.library.insert(e1.id, { pos: [0, 3000, 0] });
ok(placed.type === 'custom' && placed.library.id === e1.id && near(placed.pos, [0, 3000, 0]), 'library.insert in Layout places it in the line');
const g0 = sim.run.poses({ ids: [placed.id] })[0];
sim.run.advance(1); ok(sim.run.time().time === 1, 'and the line runs with it');
sim.run.reset();
await sim.assembly.open();
const ins = await sim.library.insert(e1.id);
ok(ins.length === n && ins.every(c => c.subassembly && c.subassembly.name.startsWith(sim.library.get(e1.id).name)), 'library.insert in Assembly: a sub-assembly named after it · ' + ins.length + '/' + n + ' ' + JSON.stringify(ins[0] && ins[0].subassembly));
ok(sim.library.remove(e1.id) && !sim.library.list().some(c => c.id === e1.id), 'library.remove');
sim.app.setMode('line');
H.end();
