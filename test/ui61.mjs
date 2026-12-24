// Test agent, round 3 — the Exploded View where it meets everything else, on the real OpenCascade kernel. A
// SolidWorks user expects an exploded view to be only a way of showing the assembly:
// - a turned component explodes along the assembly's axis and comes back exactly (its meshes where they were);
// - Export STEP while exploded writes the parts where they stand assembled (read the file again);
// - Save to Library while exploded keeps the assembled poses (the inserted copy is not exploded);
// - Positions saved while exploded remember the assembled poses; editing a mate while exploded solves the
//   collapsed parts;
// - Undo, switching to the Layout and back, suppress / unsuppress: the view collapses and the drawing stays
//   with the poses (no part drawn away from where it is);
// - a component deleted while it is in an Explode Step is no longer listed in that step (no "?" left).
import { asmHarness } from './lib/asm-harness.mjs';
import { block, gearbox } from './lib/step-fixtures.mjs';
import { kernel } from './lib/kernel.mjs';

const k = await kernel(), GB = await gearbox(k), BLK = await block(k);
const H = await asmHarness(), { ok, S, A, d, w, until, sleep } = H;
const T = A.asmTools, pane = () => d.getElementById('pane');
const fi = d.getElementById('fAsmIns');
const pickFiles = async (files, n) => { Object.defineProperty(fi, 'files', { configurable: true, value: files.map(([name, text]) => ({ name, text: async () => text })) }); fi.dispatchEvent(new w.Event('change')); await until(() => S.doc.items.length >= n && H.built()); await sleep(50); };
const modalBtn = re => [...d.querySelectorAll('#mbox .mf button')].find(b => re.test(b.textContent));
const ctr = id => { const m = H.meshOf(id); m.updateWorldMatrix(true, false); m.geometry.computeBoundingBox(); return m.geometry.boundingBox.getCenter(new H.V()).applyMatrix4(m.matrixWorld); };
const near3 = (a, b, e = 1e-3) => a.distanceTo(b) < e;
// no component drawn away from its pose (every mesh of its group at the group's origin)
const drawnAtPoses = () => S.doc.items.every(i => { const r = H.W.rt.get(i.id); return !r || r.g.children.every(o => o === r.csys || o.position.lengthSq() < 1e-12); });
const step = (id, axis, dist) => { H.btn('#bExplode').click(); S.atool.sel = []; T.atPick(id); S.atool.axis = axis; S.atool.dist = dist; const s = T.addStep(); T.closeTool(); return s; };

// ---- a base, a block turned 30° about X and 45° about Z, another block, a STEP gearbox (rigid sub-assembly)
const base = await H.ins(H.part('Base', H.rect(0, 0, 300, 200), 10));
const a = await H.ins(H.part('BlockA', H.rect(0, 0, 40, 40), 30)), b = await H.ins(H.part('BlockB', H.rect(0, 0, 40, 40), 30));
A.select(a.id); H.field('pos.0', '30'); H.field('rot.0', '30'); H.field('rot.2', '45');
A.select(b.id); H.field('pos.0', '150');
H.mate([H.PL(b.id, 0, 0, -1), H.PL(base.id, 0, 0, 1)], 'coin');
await pickFiles([['gearbox.step', GB]], 10);
const pin = H.it('Pinion');
const ca0 = ctr(a.id), cb0 = ctr(b.id), cp0 = ctr(pin.id);
step(a.id, 'x', 60); step(b.id, 'y', 50); step(pin.id, 'z', 80);
ok(S.doc.explode.steps.length === 3 && T.toggleExplode(true) && near3(ctr(a.id), ca0.clone().add(new H.V(60, 0, 0))) && near3(ctr(pin.id), cp0.clone().add(new H.V(0, 0, 80))), 'three Explode Steps: the turned BlockA goes 60 mm along the assembly\'s X, the gearbox 80 mm up');
T.toggleExplode(false);
ok(near3(ctr(a.id), ca0) && drawnAtPoses(), 'Collapse: the turned block is exactly where it was, every mesh back at its part\'s origin');

// ---- Export STEP while exploded: the file has the assembled poses
T.toggleExplode(true);
const poses = new Map(S.doc.items.map(i => [i.name, H.wpos(i.id)]));
let n0 = H.saved.length; H.btn('#bAsmStep').click(); const stp = await (await H.file(n0 + 1)).text();
ok(T.exploded() && near3(ctr(a.id), ca0.clone().add(new H.V(60, 0, 0))), 'Export STEP leaves the view exploded');
// ---- Positions saved while exploded remember where the parts stand assembled
H.btn('#bPositions').click(); pane().querySelector('#atPosName').value = 'Assembled'; pane().querySelector('#atPosSave').click(); T.closeTool();
const pp = S.doc.positions[0].poses[a.id];
ok(pp && pp.slice(0, 3).join() === H.it('BlockA').pos.join() && pp[3] === 30 && pp[5] === 45, 'a Position saved while exploded keeps the assembled pose of BlockA · ' + JSON.stringify(pp));
// ---- Save to Library while exploded
T.toggleExplode(true);
H.btn('#bAsmSaveLib').click(); d.getElementById('mLibName').value = 'Exploded box'; modalBtn(/^(Save|Save as New)$/).click();
const e = A.libList().find(c => c.name === 'Exploded box');
ok(e && e.def.items.find(i => i.name === 'BlockA').pos.join() === H.it('BlockA').pos.join(), 'Save to Library while exploded: the component has the assembled poses');
// ---- editing a mate while exploded solves the parts where they are assembled
T.toggleExplode(true);
const mid = S.doc.mates[0].id; A.openMate(null, mid); A.M_setType('dist'); S.mate.v.dist = 5; A.matePreview(); A.mateOK(); A.mateCancel();
ok(!T.exploded() && Math.abs(H.wpos(b.id)[2] - 15) < 1e-6 && H.allOk() && drawnAtPoses(), 'a mate edited while exploded (Coincident → Distance 5) is solved on the collapsed parts: BlockB 5 mm above the base · z ' + H.wpos(b.id)[2]);
A.undo(); await until(() => H.built());
// ---- Undo, switching environments, suppress while exploded: the drawing stays with the poses
T.toggleExplode(true); A.select(b.id); H.field('pos.0', '160'); T.toggleExplode(true);
A.undo(); await until(() => H.built());
ok(!T.exploded() && drawnAtPoses(), 'Undo while exploded: collapsed, every part drawn at its pose');
{ const cb = ctr(b.id); ok(T.toggleExplode() === true && near3(ctr(b.id), cb.clone().add(new H.V(0, 50, 0))) && T.toggleExplode() === false && drawnAtPoses(), 'and Explode / Collapse still work after it'); }
T.toggleExplode(true); H.btn('#bComp').click(); await sleep(30); H.btn('#bAsm').click(); await until(() => S.design && S.design.env === 'asm' && H.built()); await sleep(30);
ok(!T.exploded() && drawnAtPoses() && S.doc.explode && S.doc.explode.steps.length === 3, 'to the Layout and back while exploded: collapsed, the steps kept');
T.toggleExplode(true); A.subasm.toggleSupItem(H.it('BlockA').id); A.subasm.toggleSupItem(H.it('BlockA').id); await until(() => H.built());
ok(!T.exploded() && drawnAtPoses() && T.toggleExplode(true) && near3(ctr(H.it('BlockA').id), ca0.clone().add(new H.V(60, 0, 0))), 'suppress and unsuppress while exploded: collapsed, and it explodes again as before');
T.toggleExplode(false);
// ---- the STEP written while exploded, read again: every part where it stands assembled
H.btn('#bNew').click(); A.cadReg.MESH.clear();
await pickFiles([['exp.step', stp]], 10);
const bad = S.doc.items.filter(i => { const p = poses.get(i.name); return !p || p.some((x, j) => Math.abs(x - H.wpos(i.id)[j]) > 1e-3); }).map(i => i.name);
ok(S.doc.items.length === 10 && !bad.length, 'the STEP exported while exploded, opened again: every part where it was assembled ' + bad.join(', '));
// ---- a component deleted while it is in a step
H.btn('#bNew').click(); A.cadReg.MESH.clear();
const p1 = await H.ins(H.part('P1', H.rect(0, 0, 40, 40), 10)), p2 = await H.ins(H.part('P2', H.rect(0, 0, 40, 40), 10)), p3 = await H.ins(H.part('P3', H.rect(0, 0, 20, 20), 10));
step(p2.id, 'z', 50); step(p3.id, 'x', 40);
A.select(p3.id); A.del();
H.btn('#bExplode').click();
const listed = [...pane().querySelectorAll('label[title]')].map(l => l.textContent + ' [' + l.title + ']');
ok(!listed.some(t => /\?/.test(t)) && S.doc.explode.steps.every(s => s.ids.every(id => S.doc.items.some(i => i.id === id))), 'P3 deleted: no Explode Step still lists it (SolidWorks drops it from the step) · ' + listed.join(', '));
T.closeTool(); A.undo(); await until(() => H.built());
const c3 = ctr(p3.id);
ok(S.doc.items.length === 3 && S.doc.explode.steps.length === 2 && T.toggleExplode(true) && near3(ctr(p3.id), c3.clone().add(new H.V(40, 0, 0))), 'Undo brings P3 back in its step');
H.end();
