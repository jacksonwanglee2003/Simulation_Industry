// Test agent, round 1 — mates as a demanding SolidWorks user tries them, on the real OpenCascade kernel:
// invalid selections, an over defining mate (red, the others kept, Undo/Redo), typed values through the
// PropertyManager (invalid, huge, clamped), Distance between faces that face the same way (the part stays
// on its side, as SolidWorks does), alignment flip and Undo, deleting parts that have mates, deleting the
// fixed part, Width, Profile Center with offset, Symmetric following a moved part, Linear Coupler both
// ways, Limit Angle on a hinged lever.
import { asmHarness } from './lib/asm-harness.mjs';

const H = await asmHarness(), { ok, S, A, K, d, w } = H;
const sig = () => JSON.stringify({ i: S.doc.items.map(i => [i.id, i.pos, i.rot, !!i.fixed]), m: S.doc.mates.map(m => [m.id, m.t, m.v, m.s]) });
const nan = () => S.doc.items.some(i => ![...i.pos, ...i.rot].every(Number.isFinite));
const box = id => { const m = H.meshOf(id); m.updateWorldMatrix(true, false); m.geometry.computeBoundingBox(); return m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld); };
const base = await H.ins(H.part('Base', H.plateSk(), 20));
const blk = await H.ins(H.part('Blk', H.rect(0, 0, 40, 30), 20));
const blk2 = await H.ins(H.part('Blk2', (() => { const s = H.rect(0, 0, 40, 30); K.addCircle(s, [20, 15], 5); return s; })(), 20));

// ---- invalid selections
A.openMate(); A.mateClick(H.PL(blk.id, 0, 0, 1)); A.mateClick(H.PL(blk.id, 0, 0, -1));
ok(!S.mate.b && /same part/.test(H.toastT()), 'two faces of one part are refused with the reason');
A.mateCancel();
A.openMate(); A.mateClick(H.PL(blk.id, 0, 0, -1)); A.mateClick(H.PL(base.id, 0, 0, 1)); A.M_setType('conc');
ok(S.mate.t === 'coin' && /doesn't fit/.test(H.toastT()), 'Concentric on two flat faces is refused, Coincident stays');
A.mateCancel();
A.openMate(); A.M_setType('gear'); A.mateClick(H.PL(blk.id, 0, 0, 1));
ok(!S.mate.a && /cylindrical/i.test(H.toastT()), 'Gear refuses a flat face');
A.mateCancel();

// ---- over defining
let r = H.mate([H.PL(blk.id, 0, 0, -1), H.PL(base.id, 0, 0, 1)], 'coin');
const s0 = sig();
r = H.mate([H.PL(blk.id, 0, 0, -1), H.PL(base.id, 0, 0, 1)], 'dist', { v: { dist: 10 } });
const red = Object.entries(S.mres).filter(([, v]) => !v.ok).map(([k]) => k);
ok(r && !r.ok && r.over && red.length === 1 && red[0] === S.doc.mates[1].id && /over defines/.test(H.toastT()), 'a Distance 10 on faces already Coincident is kept red, the older mate holds');
ok(JSON.stringify(S.doc.items.map(i => i.pos)) === JSON.stringify(JSON.parse(s0).i.map(i => i[1])), 'the over defining mate moves nothing');
H.btn('#bUndo').click(); ok(sig() === s0, 'Undo takes it away');
H.btn('#bRedo').click(); ok(S.doc.mates.length === 2, 'Redo brings it back'); H.btn('#bUndo').click();

// ---- typed values in the PropertyManager
A.openMate(); A.mateClick(H.PL(blk2.id, -1, 0, 0)); A.mateClick(H.PL(base.id, 1, 0, 0)); A.M_setType('dist');
const typeMk = (k, v) => { A.matePreview(); const el = d.querySelector(`#pane [data-mk="${k}"]`); el.value = v; el.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); };
typeMk('dist', 'abc'); ok(/Invalid value/.test(H.toastT()) && S.mate.v.dist === 0, 'a distance that is not a number is refused');
typeMk('dist', '1e400'); ok(Number.isFinite(S.mate.v.dist), 'an infinite distance is refused · ' + S.mate.v.dist);
typeMk('dist', '25'); A.matePreview(); ok(S.mate.res && S.mate.res.ok && !nan(), 'Distance 25 typed and previewed');
A.mateCancel();
A.openMate(); A.mateClick(H.PL(blk2.id, 1, 0, 0)); A.mateClick(H.PL(base.id, 1, 0, 0)); A.M_setType('angle');
typeMk('angle', '270'); ok(S.mate.v.angle === 180, 'an Angle of 270° is clamped to 180°');
A.mateCancel();

// ---- Distance between faces facing the same way: the part stays on its side
A.select(blk2.id); H.field('pos.0', '0'); H.field('pos.1', '160'); H.field('pos.2', '0');
// Blk2's front face (−Y) is 160 mm behind the base's front face (−Y), both facing −Y
r = H.mate([H.PL(blk2.id, 0, -1, 0), H.PL(base.id, 0, -1, 0)], 'dist', { v: { dist: 160 } });
ok(r && r.ok && Math.abs(H.it('Blk2').pos[1] - 160) < 1e-6, 'Distance 160 between front faces 160 mm apart: the part does not move (it was already 160 mm away) · y ' + H.it('Blk2').pos[1]);
H.btn('#bUndo').click();
A.select(blk2.id); H.field('pos.0', '30'); H.field('pos.1', '200');
// Blk2's right face (+X) at x = 70 is inside the base (right face at x = 100): 30 mm apart, both facing +X
r = H.mate([H.PL(blk2.id, 1, 0, 0), H.PL(base.id, 1, 0, 0)], 'dist', { v: { dist: 30 } });
ok(r && r.ok && Math.abs(H.it('Blk2').pos[0] - 30) < 1e-6, 'Distance 30 between right faces 30 mm apart: the part stays where it is · x ' + H.it('Blk2').pos[0]);
H.btn('#bUndo').click();

// ---- alignment flip, Undo
const cm = S.doc.mates[0]; const before = sig();
A.openMate(null, cm.id); ok(S.mate.t === 'coin' && S.mate.s === -1, 'editing the Coincident opens it Anti-Aligned');
S.mate.s = 1; A.matePreview(); A.mateOK(); A.mateCancel();
ok(Math.abs(Math.abs(H.it('Blk').rot[0]) - 180) < 1e-6 || Math.abs(Math.abs(H.it('Blk').rot[1]) - 180) < 1e-6, 'flipped to Aligned the block turns over · ' + H.it('Blk').rot);
H.btn('#bUndo').click(); ok(sig() === before, 'Undo puts it back');

// ---- deleting parts that have mates
r = H.mate([H.AX(blk2.id), H.AX(base.id)], 'conc');
const nm = S.doc.mates.length; A.select(blk2.id); A.del();
ok(S.doc.items.length === 2 && S.doc.mates.length === nm - 1 && S.doc.mates.every(m => S.doc.items.some(i => i.id === m.a.id) && S.doc.items.some(i => i.id === m.b.id)), 'deleting a part deletes its mates, the others stay');
H.btn('#bUndo').click(); await H.until(() => H.built());
ok(S.doc.items.length === 3 && S.doc.mates.length === nm && H.allOk(), 'Undo brings the part and its mates back');
A.select(base.id); A.del();
ok(S.doc.items.filter(i => i.fixed).length === 1 && S.doc.mates.length === 0 && !nan(), 'deleting the fixed base fixes the first part left and drops its mates');
H.btn('#bUndo').click(); await H.until(() => H.built());
const mid = S.doc.mates[0].id; A.delMate(mid); ok(S.doc.mates.length === nm - 1, 'Delete a mate'); H.btn('#bUndo').click(); ok(S.doc.mates.some(m => m.id === mid), 'Undo brings it back');

// ---- advanced mates
H.btn('#bNew').click();
const pl = await H.ins(H.part('Plate', H.rect(0, 0, 200, 100), 20));
const tab = await H.ins(H.part('Tab', H.rect(0, 0, 20, 30), 20));
r = H.mate([H.PL(pl.id, -1, 0, 0), H.PL(pl.id, 1, 0, 0), H.PL(tab.id, -1, 0, 0), H.PL(tab.id, 1, 0, 0)], 'width');
let bb = box(tab.id);
ok(r && r.ok && Math.abs((bb.min.x + bb.max.x) / 2 - 100) < 1e-6 && S.dof[tab.id].moves === 3, 'Width centres the tab between the plate\'s ends (3 DOF left)');
H.btn('#bUndo').click();
r = H.mate([H.PL(tab.id, 0, 0, -1), H.PL(pl.id, 0, 0, 1)], 'profile');
bb = box(tab.id);
ok(r && r.ok && Math.abs((bb.min.x + bb.max.x) / 2 - 100) < 1e-6 && Math.abs((bb.min.y + bb.max.y) / 2 - 50) < 1e-6 && Math.abs(bb.min.z - 20) < 1e-6, 'Profile Center: the tab sits centred on the plate');
A.openMate(null, S.doc.mates.at(-1).id); S.mate.v.off = 10; A.matePreview(); A.mateOK(); A.mateCancel();
ok(Math.abs(box(tab.id).min.z - 30) < 1e-6, 'Profile Center offset 10 lifts it 10 mm');
H.btn('#bUndo').click(); H.btn('#bUndo').click();
const tab2 = await H.ins(H.part('Tab2', H.rect(0, 0, 20, 30), 20));
H.mate([H.PL(tab.id, 0, 0, -1), H.PL(pl.id, 0, 0, 1)], 'coin'); H.mate([H.PL(tab2.id, 0, 0, -1), H.PL(pl.id, 0, 0, 1)], 'coin');
A.select(tab.id); H.field('pos.0', '30');
r = H.mate([H.PL(tab2.id, 1, 0, 0), H.PL(tab.id, -1, 0, 0), H.PL(pl.id, 1, 0, 0)], 'sym');
ok(r && r.ok && Math.abs(box(tab.id).min.x + box(tab2.id).max.x - 400) < 1e-6, 'Symmetric about the plate\'s right face (x = 200)');
A.select(tab.id); H.field('pos.0', '50');
ok(Math.abs(box(tab2.id).max.x - 350) < 1e-6 && H.allOk(), 'moving one tab moves its mirror image');
H.btn('#bNew').click();
const b0 = await H.ins(H.part('B0', H.rect(0, 0, 300, 100), 10));
const s1 = await H.ins(H.part('S1', H.rect(0, 0, 20, 20), 20)), s2 = await H.ins(H.part('S2', H.rect(0, 0, 20, 20), 20));
for (const s of [s1, s2]) { H.mate([H.PL(s.id, 0, 0, -1), H.PL(b0.id, 0, 0, 1)], 'coin'); H.mate([H.PL(s.id, 0, -1, 0), H.PL(b0.id, 0, -1, 0)], 'coin'); }
A.openMate(); A.M_setType('coupler'); A.mateClick(H.PL(s2.id, 1, 0, 0)); A.mateClick(H.PL(s1.id, 1, 0, 0)); S.mate.v.ratio = 2; A.matePreview(); r = S.mate.res; A.mateOK(); A.mateCancel();
const x1 = H.it('S1').pos[0], x2 = H.it('S2').pos[0];
A.select(s1.id); H.field('pos.0', String(x1 + 10));
ok(r && r.ok && Math.abs(H.it('S2').pos[0] - x2 - 20) < 1e-3, 'Linear Coupler 2 : 1: the driving slider +10 moves the other +20');
A.select(s2.id); H.field('pos.0', String(H.it('S2').pos[0] + 10));
ok(Math.abs(H.it('S1').pos[0] - x1 - 15) < 1e-3 && H.allOk(), 'and the other way round: +10 on the follower moves the driver +5');
H.btn('#bNew').click();
const lb = await H.ins(H.part('LB', H.plateSk(), 20));
const lv = await H.ins(H.part('Lever', (() => { const s = H.rect(-10, -10, 120, 10); K.addCircle(s, [0, 0], 10); return s; })(), 10));
const ax = (id, rr) => H.AX(id, f => Math.abs(f.r - rr) < 1e-3);
H.mate([ax(lv.id, 10), ax(lb.id, 10), H.PL(lv.id, 0, 0, -1), H.PL(lb.id, 0, 0, 1)], 'hinge', { adv: 1 });
A.openMate(); A.M_setType('limang'); A.mateClick(H.PL(lv.id, 0, -1, 0)); A.mateClick(H.PL(lb.id, 0, -1, 0)); S.mate.v.amin = 0; S.mate.v.amax = 45; A.matePreview(); r = S.mate.res; A.mateOK(); A.mateCancel();
A.select(lv.id); H.field('rot.2', '30'); const a30 = H.it('Lever').rot[2];
A.select(lv.id); H.field('rot.2', '60'); const a60 = H.it('Lever').rot[2];
ok(r && r.ok && Math.abs(a30 - 30) < 0.01 && Math.abs(a60 - 45) < 0.05 && H.allOk(), 'Limit Angle 0–45° on a hinged lever: 30° is free, 60° stops at 45° · ' + a30 + ' / ' + a60);
H.end();
