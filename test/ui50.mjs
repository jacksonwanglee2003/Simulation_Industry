// Test agent, round 1 — the owner's core story on STEP files, on the real OpenCascade kernel: gearbox.step
// (an assembly with a nested sub-assembly) mated into a working mechanism (shafts locked, gears on hinges of
// Concentric + Distance, a Gear mate and a Rack Pinion mate on the STEP rack), DOF at each step, coupled
// motion by typed angles and by Move Component, Save/Open, Export STEP and re-import (every part must come
// back where it was), Add Motion + Play, Save Assembly to Library and the library component inserted into
// another assembly with its couplings working.
import { asmHarness } from './lib/asm-harness.mjs';
import { block, gearbox } from './lib/step-fixtures.mjs';
import { kernel } from './lib/kernel.mjs';

const k = await kernel(), GB = await gearbox(k), BLK = await block(k);
const H = await asmHarness(), { ok, S, A, d, w, until, sleep } = H;
const fi = d.getElementById('fAsmIns');
const pickFiles = async (files, n) => { Object.defineProperty(fi, 'files', { configurable: true, value: files.map(([name, text]) => ({ name, text: async () => text })) }); fi.dispatchEvent(new w.Event('change')); await until(() => S.doc.items.length >= n && H.built()); await sleep(50); };
const I = n => H.it(n), ax = (n, r) => H.AX(I(n).id, f => Math.abs(f.r - r) < 1e-3);
const wrapD = a => ((a % 360) + 540) % 360 - 180;
const rotZ = n => I(n).rot[2], posX = n => I(n).pos[0];
const turnBy = (n, deg) => { const it = I(n); A.select(it.id); H.field('rot.2', String(Math.round((it.rot[2] + deg) * 1000) / 1000)); };
const mv = n => S.dof[I(n).id] ? S.dof[I(n).id].moves : '?';

// ---- build the mechanism, DOF checked at each step
await pickFiles([['gearbox.step', GB]], 7);
ok(S.doc.items.length === 7 && mv('Base') === 0 && ['Shaft A', 'Pinion', 'Wheel', 'Rack', 'Pin'].every(n => mv(n) === 6), 'gearbox.step: 7 components, Base fixed, the rest free (6 DOF) · ' + H.dofs());
H.mate([ax('Shaft A', 5), H.PL(I('Base').id, 0, 0, 1)], 'lock'); H.mate([ax('Shaft B', 5), H.PL(I('Base').id, 0, 0, 1)], 'lock');
ok(mv('Shaft A') === 0 && mv('Shaft B') === 0, 'Lock: both shafts fully defined');
H.mate([ax('Pinion', 30), ax('Shaft A', 5)], 'conc');
ok(mv('Pinion') === 2, 'Concentric leaves the pinion 2 DOF (slide and turn) · ' + mv('Pinion'));
H.mate([H.PL(I('Pinion').id, 0, 0, -1), H.PL(I('Base').id, 0, 0, 1)], 'dist', { v: { dist: 30 } });
ok(mv('Pinion') === 1 && H.allOk(), 'and Distance 30 leaves it only turning');
H.mate([ax('Wheel', 50), ax('Shaft B', 5)], 'conc'); H.mate([H.PL(I('Wheel').id, 0, 0, -1), H.PL(I('Base').id, 0, 0, 1)], 'dist', { v: { dist: 30 } });
A.openMate(); A.M_setType('gear'); A.mateClick(ax('Pinion', 30)); A.mateClick(ax('Wheel', 50)); A.matePreview(); let r = S.mate.res; A.mateOK(); A.mateCancel();
ok(r && r.ok && mv('Pinion') === 1 && mv('Wheel') === 1, 'Gear 60 : 100 made, the pair has one motion · ' + H.dofs());
H.mate([H.PL(I('Rack').id, 0, 0, -1), H.PL(I('Base').id, 0, 0, -1)], 'coin');
H.mate([H.PL(I('Rack').id, 0, 1, 0), H.PL(I('Base').id, 0, -1, 0)], 'dist', { v: { dist: 40 } });
ok(mv('Rack') === 1 && H.allOk(), 'the STEP rack slides along X beside the base · ' + H.dofs());
A.openMate(); A.M_setType('rack');
A.mateClick(H.EDGE(I('Rack').id, e => e.k === 'line' && Math.abs(e.a[1] - e.b[1]) < 1e-6 && Math.abs(e.a[2] - e.b[2]) < 1e-6 && Math.abs(e.a[0] - e.b[0]) > 100));
A.mateClick(ax('Pinion', 30));
ok(S.mate.v.pd === 60, 'Rack Pinion takes the pinion\'s Ø60 as pitch diameter');
A.matePreview(); r = S.mate.res; A.mateOK(); A.mateCancel();
ok(r && r.ok && H.allOk() && mv('Rack') === 1 && mv('Pinion') === 1 && mv('Wheel') === 1, 'Rack Pinion made: rack, pinion and wheel move as one · ' + H.dofs());

// ---- the couplings
const check = label => {
  const w0 = rotZ('Wheel'), x0 = posX('Rack'); turnBy('Pinion', 30);
  const dw = wrapD(rotZ('Wheel') - w0), dx = posX('Rack') - x0;
  ok(Math.abs(dw + 18) < 0.05 && Math.abs(Math.abs(dx) - Math.PI * 60 * 30 / 360) < 0.01 && H.allOk(), `${label}: pinion +30° turns the wheel −18° and moves the rack 15.708 mm · ${dw.toFixed(3)}° ${dx.toFixed(3)} mm`);
};
turnBy('Pinion', 7.3);
check('typed angle');
A.select(I('Rack').id); A.movePm.openMovePM('move'); S.mc.mode = 'delta'; S.mc.d = [Math.PI * 60 / 4, 0, 0];
const p0 = rotZ('Pinion'); const mok = A.movePm.mcApply(); A.movePm.closeMovePM();
ok(mok && Math.abs(Math.abs(wrapD(rotZ('Pinion') - p0)) - 90) < 0.05 && H.allOk(), 'Move Component By Delta XYZ: the rack moved a quarter of π × 60 turns the pinion 90° · ' + wrapD(rotZ('Pinion') - p0).toFixed(3));
for (let i = 0; i < 12; i++) turnBy('Pinion', 97);
check('after 3.2 turns');
const asmText = await H.saveOpen();
check('after Save and Open');

// ---- Export STEP and import it again: every part back where it was
const poses = S.doc.items.map(i => [i.name, H.wpos(i.id), i.rot.slice(), i.color]);
let n0 = H.saved.length; H.btn('#bAsmStep').click(); const stepText = await (await H.file(n0 + 1)).text();
ok(/ISO-10303-21/.test(stepText), 'Export STEP writes the mated gearbox');
H.btn('#bNew').click(); A.cadReg.MESH.clear();
await pickFiles([['gearbox-out.step', stepText]], 7);
ok(S.doc.items.length === 7 && poses.every(p => I(p[0])) && poses.every(p => I(p[0]).color === p[3]), 'the exported STEP comes back as 7 components with their names and colors · ' + S.doc.items.map(i => i.name).join(', '));
const moved = poses.filter(([n, p, rot]) => { const it = I(n); return !it || H.wpos(it.id).some((v, j) => Math.abs(v - p[j]) > 0.01) || it.rot.some((v, j) => Math.abs(wrapD(v - rot[j])) > 0.01); });
ok(!moved.length, 'Export STEP → Insert: every part is where it was in the assembly · ' + moved.map(([n, p, rot]) => { const it = I(n); return `${n} ${p.join(',')} r${rot.map(v => +v.toFixed(2)).join(',')} → ${it ? H.wpos(it.id).join(',') + ' r' + it.rot.map(v => +v.toFixed(2)).join(',') : 'missing'}`; }).join(' | '));
// a STEP assembly that came from this app (parts.json → Export STEP), inserted, one part moved, exported again
H.btn('#bNew').click(); A.cadReg.MESH.clear();
await H.ins(H.part('PA', H.rect(0, 0, 50, 50), 10)); await H.ins(H.part('PB', H.rect(0, 0, 20, 20), 10));
A.select(I('PB').id); H.field('pos.0', '100'); H.field('rot.2', '30');
n0 = H.saved.length; H.btn('#bAsmStep').click(); const t1 = await (await H.file(n0 + 1)).text();
H.btn('#bNew').click(); A.cadReg.MESH.clear(); await pickFiles([['ab.step', t1]], 2);
ok(H.wpos(I('PB').id).join() === '100,0,0' && Math.abs(I('PB').rot[2] - 30) < 1e-6, 'parts → Export STEP → Insert: in place');
A.select(I('PB').id); H.field('pos.1', '33');
const bp = H.wpos(I('PB').id), brot = I('PB').rot[2];
n0 = H.saved.length; H.btn('#bAsmStep').click(); const t2 = await (await H.file(n0 + 1)).text();
H.btn('#bNew').click(); A.cadReg.MESH.clear(); await pickFiles([['ab2.step', t2]], 2);
const b2 = I('PB');
ok(b2 && H.wpos(b2.id).every((v, j) => Math.abs(v - bp[j]) < 0.01) && Math.abs(wrapD(b2.rot[2] - brot)) < 0.01, 'a part read from a STEP assembly, moved, exported again and inserted: in place · ' + bp.join(',') + ' r' + brot + ' → ' + (b2 ? H.wpos(b2.id).join(',') + ' r' + b2.rot[2] : 'missing'));

// ---- Add Motion, Play: the motor on the pinion drives the wheel and the rack
H.btn('#bNew').click(); A.cadReg.MESH.clear();
const fo = H.btn('#fAsm'); Object.defineProperty(fo, 'files', { configurable: true, value: [{ name: 'gbx.asm.json', text: async () => asmText }] });
H.btn('#bOpen').click(); fo.dispatchEvent(new w.Event('change')); await until(() => S.doc.items.length === 7 && H.built()); await sleep(200);
ok(S.doc.mates.length === 10 && H.allOk(), 'the saved mechanism opens again with its 10 mates holding');
H.btn('#bAsmLib').click(); await until(() => S.design && S.design.env === 'comp' && H.built() && S.dof[I('Pinion').id]);
const fr = S.dof[I('Pinion').id].free.findIndex(f => f.k === 'rot');
A.select(I('Pinion').id); ok(fr >= 0 && A.partAction('adddrv:' + fr) && S.doc.drivers.length === 1, 'Add Motion: a motion on the pinion\'s rotation');
Object.assign(S.doc.drivers[0], { mode: 'cont', v: 90 });
const wz = () => H.W.rt.get(I('Wheel').id).g.rotation.z, rx = () => H.W.rt.get(I('Rack').id).g.position.x;
let tw = 0, pw = wz(); const rx0 = rx();
A.play(); for (let i = 0; i < 80; i++) { A.advance(0.05); const z = wz(); tw += wrapD((z - pw) * 180 / Math.PI); pw = z; } const drx = rx() - rx0; A.play(); A.resetSim(); await sleep(30);
ok(Math.abs(Math.abs(tw) - 216) < 0.5 && Math.abs(Math.abs(drx) - Math.PI * 60) < 0.5, 'Play 4 s at 90°/s: the pinion turns 360°, the wheel 216° and the rack π × 60 = 188.5 mm · ' + tw.toFixed(2) + '° ' + drx.toFixed(2) + ' mm');

// ---- Save Assembly to Library, then the component in another (non-empty) assembly
H.btn('#bAsm').click(); await until(() => S.design && S.design.env === 'asm' && H.built());
H.btn('#bAsmSaveLib').click(); d.getElementById('mLibName').value = 'Gearbox mechanism';
[...d.querySelectorAll('#mbox .mf button')].find(b => /^(Save|Save as New)$/.test(b.textContent)).click();
const e = A.libList().find(c => c.name === 'Gearbox mechanism');
ok(e && e.def.items.length === 7 && e.def.mates.length === 10, 'Save Assembly to Library keeps its 7 parts and 10 mates');
H.btn('#bNew').click(); await pickFiles([['block.step', BLK]], 1);
const items = await A.libAsm.insertLibComponent(e.id); await until(() => H.built()); await sleep(50);
ok(items.length === 7 && S.doc.mates.length === 10 && H.allOk(), 'inserted into an assembly that has a part: 7 parts and 10 mates, all holding');
const worst = Math.max(...Object.values(S.mres).map(m => m.mm));
ok(worst < 1e-3, 'the inserted component\'s mates hold exactly where it was saved (no rounding of the placement) · worst ' + worst.toFixed(4) + ' mm');
const J = n => S.doc.items.find(i => i.name === n);
const jw = J('Wheel').rot[2], jx = J('Rack').pos[0];
A.select(J('Pinion').id); H.field('rot.2', String(J('Pinion').rot[2] + 30));
ok(Math.abs(wrapD(J('Wheel').rot[2] - jw) + 18) < 0.05 && Math.abs(Math.abs(J('Rack').pos[0] - jx) - 15.708) < 0.05 && H.allOk(), 'its gear and rack still follow the pinion · ' + wrapD(J('Wheel').rot[2] - jw).toFixed(3) + '° ' + (J('Rack').pos[0] - jx).toFixed(3) + ' mm');
H.end();
