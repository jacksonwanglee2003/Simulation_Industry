// Test agent, round 2 — the Assembly round-2 tools used together, on the real OpenCascade kernel:
// - Interference Detection on a STEP assembly as the file places it (shafts through solid gears), with the
//   STEP's rigid sub-assembly treated as one component, a suppressed part left out;
// - Suppress (mate and component) through Save Assembly to Library, the Layout (hidden), insert into an
//   assembly, Export STEP, Undo/Redo;
// - Mirror Components of a part whose origin is at its corner (a bracket with a hole): the copy must be the
//   mirror image (where the seed's reflection is), not the seed shifted;
// - a Linear Pattern held by Lock mates sent to the Library with a mounting face and placed in the Layout;
// - Fix All / Float All with Undo; Flip dimension with Undo/Redo;
// - round-1 fixes tried another way: a floating gearbox turned about X (not Z) keeps its gear ratio; Export
//   STEP of STEP parts turned about X and Y comes back in place; a screw mechanism driven by Rotate By Delta.
import { asmHarness } from './lib/asm-harness.mjs';
import { block, gearbox } from './lib/step-fixtures.mjs';
import { kernel } from './lib/kernel.mjs';

const k = await kernel(), GB = await gearbox(k), BLK = await block(k);
const H = await asmHarness(), { ok, S, A, K, d, w, until, sleep } = H;
const fi = d.getElementById('fAsmIns'), pane = () => d.getElementById('pane');
const pickFiles = async (files, n) => { Object.defineProperty(fi, 'files', { configurable: true, value: files.map(([name, text]) => ({ name, text: async () => text })) }); fi.dispatchEvent(new w.Event('change')); await until(() => S.doc.items.length >= n && H.built()); await sleep(50); };
const I = n => H.it(n), ax = (n, r) => H.AX(I(n).id, f => Math.abs(f.r - r) < 1e-3);
const wrapD = a => ((a % 360) + 540) % 360 - 180;
const modalBtn = re => [...d.querySelectorAll('#mbox .mf button')].find(b => re.test(b.textContent));
const saveLib = name => { H.btn('#bAsmSaveLib').click(); d.getElementById('mLibName').value = name; modalBtn(/^(Save|Save as New)$/).click(); return A.libList().find(c => c.name === name); };
const pe = t => { const v = new w.MouseEvent(t, { clientX: 5, clientY: 5, bubbles: true, button: 0, buttons: 1 }); Object.defineProperty(v, 'pointerId', { value: 1 }); return v; };
const placeLib = id => { const en = d.querySelector(`#libList [data-lib="${id}"]`); en.dispatchEvent(pe('pointerdown')); en.dispatchEvent(pe('pointerup')); };
const subOf = id => A.world.rt.get(id)?.mov?.sub;
const subBuilt = id => { const s = subOf(id); return s && s.doc.items.every(i => i.sup || s.rt.get(i.id)?.own.some(m => m.userData.cad)); };
const box = id => { const m = H.meshOf(id); m.updateWorldMatrix(true, false); m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld); return [b.min.x, b.max.x, b.min.y, b.max.y, b.min.z, b.max.z].map(v => Math.round(v * 1000) / 1000); };
const nm = p => [H.W.item(p.a).name, H.W.item(p.b).name].sort().join('+');
const interf = async () => { S.idf = null; H.btn('#bInterf').click(); await until(() => S.idf && S.idf.res && !S.idf.busy); return S.idf.res; };

// ---- Interference Detection on gearbox.step as the file places it
await pickFiles([['gearbox.step', GB]], 7);
let res = await interf();
const vol = Math.PI * 25 * 10;
ok(res.length === 2 && res.map(nm).sort().join() === 'Pinion+Shaft A,Shaft B+Wheel' && res.every(p => Math.abs(p.vol - vol) < 1), 'Interference Detection on gearbox.step: each shaft runs through its solid gear, π × 5² × 10 = 785.4 mm³ each · ' + res.map(p => nm(p) + ' ' + p.vol.toFixed(1)).join(', '));
pane().querySelector('#idfOK').click();
A.subasm.toggleSupItem(I('Shaft A').id);
res = await interf();
ok(res.length === 1 && nm(res[0]) === 'Shaft B+Wheel', 'a suppressed shaft is left out · ' + res.map(nm).join(', '));
pane().querySelector('#idfOK').click(); A.subasm.toggleSupItem(I('Shaft A').id);
H.btn('#bNew').click(); A.cadReg.MESH.clear();
await pickFiles([['block.step', BLK]], 1); await pickFiles([['gearbox.step', GB]], 8);
A.select(I('block').id); H.field('pos.0', '40'); H.field('pos.1', '40'); // the block now cuts into the gearbox base? it is fixed: move the gearbox onto it
A.select(I('Base').id); H.field('pos.0', '0'); H.field('pos.1', '0'); H.field('pos.2', '0');
res = await interf();
const cb = pane().querySelector('[data-idfo="sub"]'); cb.checked = true; cb.dispatchEvent(new w.Event('change', { bubbles: true }));
await until(() => S.idf && S.idf.res && !S.idf.busy);
const rs = S.idf.res;
ok(res.length >= 3 && rs.every(p => [H.W.item(p.a), H.W.item(p.b)].some(i => i.name === 'block')) && rs.length >= 1, 'with the gearbox a rigid sub-assembly lying on the block: Treat sub-assemblies as components leaves its own interferences out, keeps those with the block · all ' + res.map(nm).join(', ') + ' · as components ' + rs.map(nm).join(', '));
pane().querySelector('#idfOK').click();

// ---- Suppress through the Library
H.btn('#bNew').click(); A.cadReg.MESH.clear();
const sb = await H.ins(H.part('SBase', H.rect(0, 0, 200, 100), 10)), s1 = await H.ins(H.part('S1', H.rect(0, 0, 40, 40), 20)), s2 = await H.ins(H.part('S2', H.rect(0, 0, 30, 30), 20));
H.mate([H.PL(s1.id, 0, 0, -1), H.PL(sb.id, 0, 0, 1)], 'coin'); H.mate([H.PL(s2.id, 0, 0, -1), H.PL(sb.id, 0, 0, 1)], 'coin');
H.mate([H.PL(s1.id, -1, 0, 0), H.PL(sb.id, -1, 0, 0)], 'dist', { v: { dist: 20 } });
A.subasm.toggleSupMate(S.doc.mates[2].id); A.subasm.toggleSupItem(s2.id);
ok(S.doc.mates[2].sup && H.it('S2').sup && S.dof[s1.id].moves === 3, 'a suppressed Distance and a suppressed component · S1 3 DOF');
const es = saveLib('Suppressed bits');
ok(es && es.def.items.find(i => i.name === 'S2').sup && es.def.mates[2].sup && es.dof === 3, 'Save Assembly to Library keeps what is suppressed; the DOF it lists leave the suppressed component out (3, as the assembly shows) · dof ' + (es && es.dof));
H.btn('#bDsgClose').click(); await sleep(20);
placeLib(es.id); const cu = S.doc.items.at(-1); await until(() => subBuilt(cu.id), 30000);
const r2 = subOf(cu.id).rt.get(subOf(cu.id).doc.items.find(i => i.name === 'S2').id);
ok(r2 && r2.own.length && r2.own.every(m => !m.visible), 'in the Layout the suppressed component is not shown');
H.btn('#bAsm').click(); await until(() => S.design && S.design.env === 'asm'); H.btn('#bNew').click();
await H.ins(H.part('T', H.rect(0, 0, 50, 50), 10));
const ins = await A.libAsm.insertLibComponent(es.id); await until(() => H.built());
ok(ins.find(i => i.name === 'S2').sup && S.doc.mates.filter(m => m.sup).length === 1 && H.allOk(), 'inserted into an assembly: still suppressed, its suppressed mate too');
let n0 = H.saved.length; H.btn('#bAsmStep').click(); await H.file(n0 + 1);
ok(/Exported 3 parts.*1 suppressed left out/.test(H.toastT()), 'Export STEP leaves it out · ' + H.toastT());
H.btn('#bUndo').click(); ok(S.doc.items.length === 1, 'Undo takes the inserted component away in one step');
H.btn('#bRedo').click(); await until(() => H.built()); ok(S.doc.items.length === 4 && S.doc.items.find(i => i.name === 'S2').sup, 'Redo brings it back, still suppressed');

// ---- Mirror Components of a bracket whose origin is at its corner
H.btn('#bNew').click(); A.cadReg.MESH.clear();
const mb = await H.ins(H.part('MBase', H.rect(0, 0, 100, 100), 10));
const br = await H.ins(H.part('Bracket', (() => { const s = H.rect(0, 0, 40, 10); K.addCircle(s, [30, 5], 3); return s; })(), 10));
A.select(br.id); H.field('pos.0', '20'); H.field('pos.1', '20'); H.field('pos.2', '10');
A.select(br.id); A.pattern.openPattern('mirror'); A.pattern.patPick(H.PL(mb.id, 1, 0, 0));
const mm = A.pattern.patOK();
const cbx = mm[0] && box(mm[0].id), hx = mm[0] && H.pt(mm[0].id, [30, 5, 0]).x;
ok(cbx && Math.abs(cbx[0] - 140) < 1e-3 && Math.abs(cbx[1] - 180) < 1e-3, 'Mirror about the plane x = 100: the bracket at x 20…60 is copied to x 140…180, its mirror image · copy at ' + (cbx && cbx.slice(0, 2).join('…')));
ok(mm[0] && Math.abs(hx - 150) < 1e-3, 'and its hole (at x 50) mirrored to x 150 · ' + (hx && hx.toFixed(3)));

// ---- a Linear Pattern with Lock mates sent to the Library with a mounting face, placed turned
H.btn('#bNew').click(); A.cadReg.MESH.clear();
const pbs = await H.ins(H.part('PBase', H.rect(0, 0, 300, 100), 10)), pin = await H.ins(H.part('Pin', H.circ(8), 30));
H.mate([H.PL(pin.id, 0, 0, -1), H.PL(pbs.id, 0, 0, 1)], 'coin');
A.select(pin.id); H.field('pos.0', '30'); H.field('pos.1', '50');
A.select(pin.id); A.pattern.openPattern('linear');
A.pattern.patPick(H.EDGE(pbs.id, e => e.k === 'line' && Math.abs(e.a[1]) < 1e-6 && Math.abs(e.b[1]) < 1e-6 && Math.abs(e.a[2] - e.b[2]) < 1e-6 && Math.abs(e.a[0] - e.b[0]) > 100));
S.pat.gap = 80; S.pat.n = 3; const pp = A.pattern.patOK();
ok(pp.length === 2 && H.allOk(), 'Linear pattern: 2 copies 80 mm apart, held by Lock mates');
H.btn('#bAsmLib').click(); await until(() => S.design && S.design.env === 'comp' && H.built());
S.doc.mount = { part: H.it('PBase').id, f: H.PL(H.it('PBase').id, 0, -1, 0) };
S.doc.title = 'Pin row'; H.btn('#bDsgSave').click(); await sleep(50);
const ep = A.libList().find(c => c.name === 'Pin row');
placeLib(ep.id); const pc = S.doc.items.at(-1); await until(() => subBuilt(pc.id), 30000);
A.select(pc.id); H.field('rot.2', '33'); await sleep(30);
const sw = subOf(pc.id), P = n => { const o = sw.rt.get(sw.doc.items.find(i => i.name === n).id).g; o.updateWorldMatrix(true, false); return new H.V().setFromMatrixPosition(o.matrixWorld); };
const gaps = [P('Pin').distanceTo(P('Pin 2')), P('Pin 2').distanceTo(P('Pin 3'))];
ok(ep && gaps.every(g => Math.abs(g - 80) < 0.01), 'saved standing on its front face and placed turned 33°: the pins are still 80 mm apart · ' + gaps.map(g => g.toFixed(3)).join(', '));
H.btn('#bAsm').click(); await until(() => S.design && S.design.env === 'asm');

// ---- Fix All / Float All, Flip dimension, Undo/Redo
H.btn('#bNew').click(); A.cadReg.MESH.clear();
const fb = await H.ins(H.part('FB', H.rect(0, 0, 200, 100), 10)), fk = await H.ins(H.part('FK', H.rect(0, 0, 40, 40), 10));
A.menuAt(5, 5, null); [...d.querySelectorAll('#cmenu button')].find(b => /Fix All Components/.test(b.textContent)).click();
ok(S.doc.items.every(i => i.fixed), 'Fix All Components');
H.btn('#bUndo').click(); ok(!H.it('FK').fixed && H.it('FB').fixed, 'Undo: FK floats again');
A.select(fk.id); H.field('pos.0', '50');
A.openMate(); A.mateClick(H.PL(fk.id, -1, 0, 0)); A.mateClick(H.PL(fb.id, -1, 0, 0)); A.M_setType('dist'); S.mate.v.dist = 30; A.matePreview();
d.querySelector('#pane [data-mflip]').click(); A.mateOK(); A.mateCancel();
ok(Math.abs(H.it('FK').pos[0] + 30) < 1e-6 && H.allOk(), 'Distance 30 flipped: x −30');
H.btn('#bUndo').click(); ok(!S.doc.mates.length && Math.abs(H.it('FK').pos[0] - 50) < 1e-6, 'Undo: no mate, back at x 50');
H.btn('#bRedo').click(); ok(S.doc.mates.length === 1 && Math.abs(H.it('FK').pos[0] + 30) < 1e-6 && H.allOk(), 'Redo: flipped again (x −30)');
A.openMate(null, S.doc.mates[0].id); S.mate.v.dist = 45; A.matePreview(); A.mateOK(); A.mateCancel();
ok(Math.abs(H.it('FK').pos[0] + 45) < 1e-6 && H.allOk(), 'editing the value keeps the flipped side (x −45) · ' + H.it('FK').pos[0]);

// ---- round 1, another way: a floating gearbox turned about X
H.btn('#bNew').click(); A.cadReg.MESH.clear();
await pickFiles([['block.step', BLK]], 1); await pickFiles([['gearbox.step', GB]], 8);
A.subasm.dissolveSub(S.doc.subs[0].id);
H.mate([ax('Shaft A', 5), H.PL(I('Base').id, 0, 0, 1)], 'lock'); H.mate([ax('Shaft B', 5), H.PL(I('Base').id, 0, 0, 1)], 'lock');
H.mate([ax('Pinion', 30), ax('Shaft A', 5)], 'conc'); H.mate([H.PL(I('Pinion').id, 0, 0, -1), H.PL(I('Base').id, 0, 0, 1)], 'dist', { v: { dist: 30 } });
H.mate([ax('Wheel', 50), ax('Shaft B', 5)], 'conc'); H.mate([H.PL(I('Wheel').id, 0, 0, -1), H.PL(I('Base').id, 0, 0, 1)], 'dist', { v: { dist: 30 } });
A.openMate(); A.M_setType('gear'); A.mateClick(ax('Pinion', 30)); A.mateClick(ax('Wheel', 50)); A.matePreview(); A.mateOK(); A.mateCancel();
const inB = n => { const b = H.W.rt.get(I('Base').id).g, g = H.W.rt.get(I(n).id).g; b.updateMatrixWorld(true); g.updateMatrixWorld(true); const v = new H.V(1, 0, 0).transformDirection(g.matrixWorld).transformDirection(b.matrixWorld.clone().invert()); return Math.atan2(v.y, v.x) * 180 / Math.PI; };
const p0 = inB('Pinion'), q0 = inB('Wheel');
A.select(I('Base').id); A.movePm.openMovePM('rotate'); S.mc.mode = 'delta'; S.mc.a = [90, 0, 0]; const rok = A.movePm.mcApply(); A.movePm.closeMovePM();
ok(rok && H.allOk() && Math.abs(wrapD(inB('Pinion') - p0)) < 0.5 && Math.abs(wrapD(inB('Wheel') - q0)) < 0.5, 'Rotate Component By Delta X 90° on the floating gearbox: the gears ride along, no spin in the housing · ' + wrapD(inB('Pinion') - p0).toFixed(2) + '° / ' + wrapD(inB('Wheel') - q0).toFixed(2) + '°');
A.select(I('Pinion').id); const pz = inB('Pinion'), wz = inB('Wheel');
A.movePm.openMovePM('rotate'); S.mc.mode = 'entity'; A.movePm.mcEntity(ax('Pinion', 30)); S.mc.ang = 50; A.movePm.mcApply(); A.movePm.closeMovePM();
ok(Math.abs(60 * wrapD(inB('Pinion') - pz) + 100 * wrapD(inB('Wheel') - wz)) < 1 && Math.abs(Math.abs(wrapD(inB('Pinion') - pz)) - 50) < 0.1 && H.allOk(), 'then Rotate About Entity 50° on the tilted pinion still drives the wheel 60 : 100 · ' + wrapD(inB('Pinion') - pz).toFixed(2) + '° / ' + wrapD(inB('Wheel') - wz).toFixed(2) + '°');
// Export STEP of STEP parts turned about X and Y, read again
A.select(I('Rack').id); H.field('rot.1', '35'); A.select(I('Pin').id); H.field('rot.0', '-20'); H.field('rot.1', '15');
const before = S.doc.items.filter(i => !i.sup).map(i => [i.name, H.wpos(i.id), H.dir(i.id, [0, 0, 1])]);
n0 = H.saved.length; H.btn('#bAsmStep').click(); const st = await (await H.file(n0 + 1)).text();
H.btn('#bNew').click(); A.cadReg.MESH.clear(); await pickFiles([['tilt.step', st]], 8);
const moved = before.filter(([n, p, z]) => { const it = I(n); return !it || H.wpos(it.id).some((v, j) => Math.abs(v - p[j]) > 0.01) || H.dir(it.id, [0, 0, 1]).distanceTo(z) > 1e-4; });
ok(!moved.length, 'Export STEP of parts turned about X and Y (rigid-body Rotate) → Insert: all in place · ' + moved.map(m => m[0]).join(', '));

// ---- a screw: Rotate By Delta 720° moves the nut two pitches, the nut moved drives the screw
H.btn('#bNew').click(); A.cadReg.MESH.clear();
const base = await H.ins(H.part('Base', (() => { const s = H.rect(0, 0, 200, 60); K.addCircle(s, [50, 30], 5); return s; })(), 10));
const scr = await H.ins(H.part('Screw', H.circ(5), 150)), nut = await H.ins(H.part('Nut', (() => { const s = H.rect(-20, -20, 20, 20); K.addCircle(s, [0, 0], 5); return s; })(), 10));
const hole = id => H.AX(id, f => Math.abs(f.r - 5) < 1e-3);
H.mate([hole(scr.id), hole(base.id), H.PL(scr.id, 0, 0, -1), H.PL(base.id, 0, 0, 1)], 'hinge', { adv: 1 });
A.select(nut.id); H.field('pos.2', '60');
H.mate([hole(nut.id), hole(scr.id)], 'conc'); H.mate([H.PL(nut.id, 0, -1, 0), H.PL(base.id, 0, -1, 0)], 'para');
A.openMate(); A.M_setType('screw'); A.mateClick(hole(nut.id)); A.mateClick(hole(scr.id)); S.mate.v.pitch = 5; A.matePreview(); const sr = S.mate.res; A.mateOK(); A.mateCancel();
const z0 = H.it('Nut').pos[2];
A.select(scr.id); A.movePm.openMovePM('rotate'); S.mc.mode = 'delta'; S.mc.a = [0, 0, 720]; A.movePm.mcApply(); A.movePm.closeMovePM();
ok(sr && sr.ok && Math.abs(Math.abs(H.it('Nut').pos[2] - z0) - 10) < 1e-3 && H.allOk(), 'Screw 5 mm/rev: Rotate By Delta 720° moves the nut 10 mm · ' + (H.it('Nut').pos[2] - z0).toFixed(4));
await H.saveOpen();
const z1 = H.it('Nut').pos[2]; A.select(H.it('Screw').id); H.field('rot.2', String(H.it('Screw').rot[2] + 90));
ok(Math.abs(Math.abs(H.it('Nut').pos[2] - z1) - 1.25) < 1e-3 && H.allOk() && S.dof[H.it('Nut').id].moves === 1, 'after Save and Open a typed +90° moves it 1.25 mm, one motion left · ' + (H.it('Nut').pos[2] - z1).toFixed(4));
H.end();
