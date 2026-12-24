// Assembly round 2: sub-assemblies (a STEP assembly or an .asm.json inserted into an assembly is one rigid
// node; Flexible, Dissolve, Fix, Save/Open), mating inside a rigid sub-assembly makes it flexible,
// Suppress/Unsuppress of mates and components, View Mates, Rotate By Delta 360° driving a gear,
// a typed rotation past a Limit Angle stopping at the limit, Flip dimension, a planetary gear train.
import { asmHarness } from './lib/asm-harness.mjs';
import { block, gearbox } from './lib/step-fixtures.mjs';
import { kernel } from './lib/kernel.mjs';

const k = await kernel(), GB = await gearbox(k), BLK = await block(k);
const H = await asmHarness(), { ok, S, A, K, d, w, until, sleep } = H;
const fi = d.getElementById('fAsmIns');
const pickFiles = async (files, n) => { Object.defineProperty(fi, 'files', { configurable: true, value: files.map(([name, text]) => ({ name, text: async () => text })) }); fi.dispatchEvent(new w.Event('change')); await until(() => S.doc.items.length >= n && H.built()); await sleep(50); };
const I = n => H.it(n), ax = (n, r) => H.AX(I(n).id, f => Math.abs(f.r - r) < 1e-3);
const wrapD = a => ((a % 360) + 540) % 360 - 180;
const mv = n => S.dof[I(n).id] ? S.dof[I(n).id].moves : '?';
const subs = () => S.doc.subs || [];
const relPose = (a, b) => { const ga = H.W.rt.get(I(a).id).g, gb = H.W.rt.get(I(b).id).g; ga.updateMatrixWorld(true); gb.updateMatrixWorld(true); return gb.matrixWorld.clone().invert().multiply(ga.matrixWorld).elements; };
const same = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 1e-3);

// ---- a STEP assembly inserted into an assembly that has a part: one rigid sub-assembly
await pickFiles([['block.step', BLK]], 1);
await pickFiles([['gearbox.step', GB]], 8);
const sb = subs()[0];
ok(subs().length === 1 && sb.name === 'gearbox' && !sb.flex && S.doc.items.filter(i => i.sub === sb.id).length === 7 && /rigid sub-assembly/.test(H.toastT()), 'gearbox.step into an assembly with a block: one rigid sub-assembly of 7 components · ' + H.toastT().slice(0, 80));
ok(['Base', 'Pinion', 'Wheel', 'Rack'].every(n => mv(n) === 6), 'the rigid sub-assembly floats as one body: every component 6 DOF');
let tree = H.tree();
ok(/gearbox.*Sub-assembly · Rigid · 7/.test(tree) && tree.indexOf('gearbox') < tree.indexOf('Pinion'), 'the tree shows one sub-assembly node with its components under it');
const rp0 = relPose('Pinion', 'Base'), rw0 = relPose('Wheel', 'Rack');
A.select(I('Pinion').id); A.movePm.openMovePM('rotate'); S.mc.mode = 'delta'; S.mc.a = [0, 0, 40];
ok(A.movePm.mcApply() && same(relPose('Pinion', 'Base'), rp0) && same(relPose('Wheel', 'Rack'), rw0) && Math.abs(wrapD(I('Base').rot[2] - 40)) < 1e-6, 'Rotate Component on a component of the rigid sub-assembly turns the whole sub-assembly as one body');
A.movePm.closeMovePM();
// Fix the sub-assembly
A.subasm.fixSub(sb.id, true);
ok(S.doc.items.filter(i => i.sub === sb.id).every(i => i.fixed) && mv('Pinion') === 0, 'Fix Sub-assembly fixes it (all its components)');
A.subasm.fixSub(sb.id, false);
ok(!S.doc.items.some(i => i.sub === sb.id && i.fixed), 'Float Sub-assembly');
// a mate between two of its components makes it flexible
H.mate([ax('Shaft A', 5), H.PL(I('Base').id, 0, 0, 1)], 'lock');
ok(subs()[0].flex === 1 && H.allOk() && /flexible/.test(H.toastT()) || subs()[0].flex === 1 && H.allOk(), 'a mate between two components of the rigid sub-assembly makes it flexible · ' + H.toastT().slice(0, 90));
ok(mv('Pinion') === 6 && mv('Shaft A') === 6, 'flexible: its components move as its own mates allow');
// Make Rigid again, Save and Open keep it
A.subasm.setFlexible(sb.id, false);
ok(!subs()[0].flex && S.mres[S.doc.mates[0].id].rigid && S.mres[S.doc.mates[0].id].ok, 'Make Rigid: its own mates are held as they are (marked rigid)');
await H.saveOpen();
ok(subs().length === 1 && !subs()[0].flex && S.doc.items.filter(i => i.sub === subs()[0].id).length === 7 && H.allOk() && same(relPose('Pinion', 'Base'), rp0), 'Save and Open keep the rigid sub-assembly, its components where they were · ' + H.res());
// Dissolve
A.subasm.dissolveSub(subs()[0].id);
ok(!subs().length && !S.doc.items.some(i => i.sub) && S.doc.items.length === 8 && S.doc.mates.length === 1, 'Dissolve Sub-assembly: 8 components, the mate kept');
H.btn('#bUndo').click();
ok(subs().length === 1, 'Undo brings the sub-assembly back');

// ---- an .asm.json mechanism inserted: rigid sub-assembly; flexible, its gear drives again
H.btn('#bNew').click(); A.cadReg.MESH.clear();
await pickFiles([['gearbox.step', GB]], 7);
ok(subs().length === 1 && subs()[0].name === 'Gears' && !subs()[0].flex && S.doc.items.filter(i => i.sub).map(i => i.name).sort().join() === 'Pinion,Wheel' && I('Base').fixed, 'gearbox.step into an empty assembly: its parts are the components (Base fixed), its nested Gears stays a rigid sub-assembly (round 3: the file\'s structure is kept)');
H.mate([ax('Shaft A', 5), H.PL(I('Base').id, 0, 0, 1)], 'lock'); H.mate([ax('Shaft B', 5), H.PL(I('Base').id, 0, 0, 1)], 'lock');
H.mate([ax('Pinion', 30), ax('Shaft A', 5)], 'conc'); H.mate([H.PL(I('Pinion').id, 0, 0, -1), H.PL(I('Base').id, 0, 0, 1)], 'dist', { v: { dist: 30 } });
H.mate([ax('Wheel', 50), ax('Shaft B', 5)], 'conc'); H.mate([H.PL(I('Wheel').id, 0, 0, -1), H.PL(I('Base').id, 0, 0, 1)], 'dist', { v: { dist: 30 } });
A.openMate(); A.M_setType('gear'); A.mateClick(ax('Pinion', 30)); A.mateClick(ax('Wheel', 50)); A.matePreview(); A.mateOK(); A.mateCancel();
ok(H.allOk() && mv('Pinion') === 1, 'a gear pair mated');
// Rotate By Delta 360° on the pinion: the wheel is driven the whole way round (−216°)
const w0 = I('Wheel').rot[2];
A.select(I('Pinion').id); A.movePm.openMovePM('rotate'); S.mc.mode = 'delta'; S.mc.a = [0, 0, 360];
const r360 = A.movePm.mcApply(); A.movePm.closeMovePM();
ok(r360 && Math.abs(wrapD(I('Wheel').rot[2] - w0 + 216)) < 0.05 && H.allOk(), 'Rotate By Delta Z 360° turns the pinion a full turn and drives the wheel 216° · ' + wrapD(I('Wheel').rot[2] - w0).toFixed(3));
let n0 = H.saved.length; H.btn('#bSave').click(); const gtxt = await (await H.file(n0 + 1)).text();
H.btn('#bNew').click(); A.cadReg.MESH.clear();
await pickFiles([['block.step', BLK]], 1);
await pickFiles([['pair.asm.json', gtxt]], 8);
const s2 = subs()[0];
ok(s2 && !s2.flex && s2.name === 'pair' && S.doc.mates.length === 7 && H.allOk() && S.doc.mates.every(m => S.mres[m.id].rigid), 'pair.asm.json inserted beside a block: a rigid sub-assembly, its 7 mates held as they are · ' + H.toastT().slice(0, 80));
const pw = relPose('Wheel', 'Base');
A.select(I('Pinion').id); H.field('rot.2', String(I('Pinion').rot[2] + 30));
ok(same(relPose('Wheel', 'Base'), pw), 'rigid: turning the pinion turns the whole sub-assembly, the wheel does not turn in it');
A.subasm.setFlexible(s2.id, true);
const w1 = I('Wheel').rot[2], b1 = I('Base').rot[2];
A.select(I('Pinion').id); H.field('rot.2', String(I('Pinion').rot[2] + 30));
ok(Math.abs(wrapD(I('Wheel').rot[2] - w1 - (I('Base').rot[2] - b1)) + 18) < 0.05 && H.allOk(), 'Make Flexible: the pinion turns in it and drives the wheel −18° · ' + wrapD(I('Wheel').rot[2] - w1).toFixed(3));

// ---- Suppress a mate and a component; View Mates
H.btn('#bNew').click(); A.cadReg.MESH.clear();
await pickFiles([['gearbox.step', GB]], 7);
H.mate([ax('Shaft A', 5), H.PL(I('Base').id, 0, 0, 1)], 'lock');
H.mate([ax('Pinion', 30), ax('Shaft A', 5)], 'conc');
ok(mv('Pinion') === 2, 'Concentric: pinion 2 DOF');
const cm = S.doc.mates[1];
S.tab = 'tree'; A.select(null); d.querySelector(`#pane [data-supm="${cm.id}"]`).click();
ok(cm.sup === 1 && S.mres[cm.id].sup && mv('Pinion') === 6 && /Suppressed Concentric/.test(H.toastT()), 'Suppress the Concentric mate: it stays in the list and the pinion is free again');
ok(d.querySelector(`#pane .tm.sup[data-mate="${cm.id}"]`), 'the suppressed mate is shown greyed');
A.select(null); d.querySelector(`#pane [data-supm="${cm.id}"]`).click();
ok(!cm.sup && mv('Pinion') === 2, 'Unsuppress: it holds again');
await H.saveOpen();
// View Mates folder of a component
S.tab = 'tree'; A.select(null);
d.querySelector(`#pane [data-vm="${I('Shaft A').id}"]`).click();
ok(d.querySelectorAll('#pane .vmates .tm').length === 2, 'View Mates: the 2 mates of Shaft A listed under it in the tree');
A.subasm.toggleSupItem(I('Shaft A').id);
ok(I('Shaft A').sup && Object.values(S.mres).filter(r => r.sup).length === 2 && mv('Pinion') === 6 && H.markOf('Shaft A') === 'sup', 'Suppress a component: its mates are left out, it shows (s) in the tree');
n0 = H.saved.length; H.btn('#bAsmStep').click(); await H.file(n0 + 1);
ok(/Exported 6 parts.*1 suppressed left out/.test(H.toastT()), 'Export STEP leaves the suppressed component out · ' + H.toastT());
A.subasm.toggleSupItem(I('Shaft A').id);
ok(!I('Shaft A').sup && mv('Pinion') === 2 && H.allOk(), 'Unsuppress: back with its mates');

// ---- Rotate past a Limit Angle stops at the limit; Flip dimension
H.btn('#bNew').click(); A.cadReg.MESH.clear();
const lb = await H.ins(H.part('LB', H.plateSk(), 20));
const lv = await H.ins(H.part('Lever', (() => { const s = H.rect(-10, -10, 120, 10); K.addCircle(s, [0, 0], 10); return s; })(), 10));
const axr = (id, rr) => H.AX(id, f => Math.abs(f.r - rr) < 1e-3);
H.mate([axr(lv.id, 10), axr(lb.id, 10), H.PL(lv.id, 0, 0, -1), H.PL(lb.id, 0, 0, 1)], 'hinge', { adv: 1 });
A.openMate(); A.M_setType('limang'); A.mateClick(H.PL(lv.id, 0, -1, 0)); A.mateClick(H.PL(lb.id, 0, -1, 0)); S.mate.v.amin = 0; S.mate.v.amax = 45; A.matePreview(); A.mateOK(); A.mateCancel();
A.select(lv.id); A.movePm.openMovePM('rotate'); S.mc.mode = 'entity'; A.movePm.mcEntity(axr(lv.id, 10)); S.mc.ang = 70;
const rl = A.movePm.mcApply(); A.movePm.closeMovePM();
ok(rl && Math.abs(Math.abs(wrapD(H.it('Lever').rot[2])) - 45) < 0.1 && H.allOk() && /stopped/.test(H.toastT()), 'Rotate About Entity 70° with a Limit Angle 0–45°: the lever stops at 45° · ' + H.it('Lever').rot[2].toFixed(3) + ' · ' + H.toastT().slice(0, 60));
H.btn('#bNew').click(); A.cadReg.MESH.clear();
const fb = await H.ins(H.part('FB', H.rect(0, 0, 200, 100), 10)), fk = await H.ins(H.part('FK', H.rect(0, 0, 40, 40), 10));
A.select(fk.id); H.field('pos.0', '50');
A.openMate(); A.mateClick(H.PL(fk.id, -1, 0, 0)); A.mateClick(H.PL(fb.id, -1, 0, 0)); A.M_setType('dist'); S.mate.v.dist = 30; A.matePreview();
const x1 = I('FK').pos[0];
const flip = d.querySelector('#pane [data-mflip]');
ok(flip && Math.abs(x1 - 30) < 1e-6 && S.mate.res.ok, 'Distance 30 between left faces: the part stays on the side it is on (x 30) · ' + x1);
flip.click();
ok(Math.abs(I('FK').pos[0] + 30) < 1e-6 && S.mate.res.ok && S.mate.fl === 0, 'Flip dimension puts it on the other side (x −30) · ' + I('FK').pos[0] + ' ' + JSON.stringify(S.mate.res) + ' fl ' + S.mate.fl);
A.mateOK(); A.mateCancel();
ok(!S.doc.mates[0].fl && Math.abs(I('FK').pos[0] + 30) < 1e-6 && H.allOk(), 'OK keeps the flipped side');
await H.saveOpen();
ok(Math.abs(I('FK').pos[0] + 30) < 1e-6 && H.allOk(), 'and Save and Open too');
A.openMate(null, S.doc.mates[0].id); ok(S.mate.fl === 0 && !d.querySelector('#pane [data-mflip]').checked, 'Edit Mate shows the side it keeps'); d.querySelector('#pane [data-mflip]').click(); A.mateOK(); A.mateCancel();
ok(S.doc.mates[0].fl === 1 && Math.abs(I('FK').pos[0] - 30) < 1e-6 && H.allOk(), 'Edit Mate, Flip dimension again: back on the first side');

// ---- a planetary train: sun fixed, arm on the sun's axis, planet on the arm, Gear mate sun–planet
H.btn('#bNew').click(); A.cadReg.MESH.clear();
const disk = (r) => { const s = K.newSketch(); K.addCircle(s, [0, 0], r); K.addCircle(s, [0, 0], 5); return s; };
const sun = await H.ins(H.part('Sun', disk(30), 10));
const arm = await H.ins(H.part('Arm', (() => { const s = H.rect(-10, -10, 55, 10); K.addCircle(s, [0, 0], 5); K.addCircle(s, [45, 0], 5); return s; })(), 5));
const pl = await H.ins(H.part('Planet', disk(15), 10));
const hole = (id, x) => H.AX(id, f => Math.abs(f.r - 5) < 1e-3 && Math.abs(f.p[0] - x) < 1e-3);
H.mate([hole(arm.id, 0), hole(sun.id, 0), H.PL(arm.id, 0, 0, -1), H.PL(sun.id, 0, 0, 1)], 'hinge', { adv: 1 });
H.mate([hole(pl.id, 0), hole(arm.id, 45), H.PL(pl.id, 0, 0, 1), H.PL(arm.id, 0, 0, -1)], 'hinge', { adv: 1 });
A.openMate(); A.M_setType('gear'); A.mateClick(axr(sun.id, 30)); A.mateClick(axr(pl.id, 15)); A.matePreview(); const gr = S.mate.res; A.mateOK(); A.mateCancel();
ok(gr && gr.ok && H.allOk() && mv('Arm') === 1 && mv('Planet') === 1, 'planetary: the arm turns on the sun, the planet on the arm, Gear 60 : 30 · ' + H.res());
const pz = () => H.it('Planet').rot[2];
let tot = 0, prev = pz();
for (let a = 30; a <= 90; a += 30) { A.select(arm.id); H.field('rot.2', String(a)); tot += wrapD(pz() - prev); prev = pz(); }
ok(Math.abs(tot - 270) < 0.2 && H.allOk(), 'turning the arm 90° about the fixed sun turns the planet 90 + 90 × 30/15 = 270° (ω_p = ω_arm + (ω_arm − ω_sun) r_s/r_p) · ' + tot.toFixed(3));
H.end();
