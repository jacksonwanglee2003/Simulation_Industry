// Assembly: STEP import like SolidWorks. A STEP assembly (with a nested sub-assembly) comes in as one
// component per part, each where the file put it, named and colored as in the file; parts used twice
// share one mesh; later inserts sit beside the assembly instead of piling up at the origin; several files
// at once (multi-select) and files dropped on the 3D view; an .asm.json inserted as a sub-assembly; bad files.
import { asmHarness } from './lib/asm-harness.mjs';
import { GEARBOX_BOX, block, gearbox } from './lib/step-fixtures.mjs';
import { kernel } from './lib/kernel.mjs';

const k = await kernel(), GB = await gearbox(k), BLK = await block(k);
const H = await asmHarness(), { ok, S, A, d, w, until, sleep } = H;
const box = id => {
  const m = H.meshOf(id); m.updateWorldMatrix(true, false); if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
  const b = m.geometry.boundingBox, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) { const p = m.localToWorld(new H.V(x, y, z)); [p.x, p.y, p.z].forEach((v, i) => { lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], v); }); }
  return [lo, hi];
};
const near = (a, b, e = 0.6) => a.every((p, i) => p.every((v, j) => Math.abs(v - b[i][j]) <= e));
const overlap = (a, b) => [0, 1, 2].every(i => a[0][i] < b[1][i] - 1e-6 && b[0][i] < a[1][i] - 1e-6);
const union = ids => { const bs = ids.map(box); return [[0, 1, 2].map(i => Math.min(...bs.map(b => b[0][i]))), [0, 1, 2].map(i => Math.max(...bs.map(b => b[1][i])))]; };
const fi = d.getElementById('fAsmIns');
const pickFiles = async (files, n) => { Object.defineProperty(fi, 'files', { configurable: true, value: files.map(([name, text]) => ({ name, text: async () => text })) }); fi.dispatchEvent(new w.Event('change')); await until(() => S.doc.items.length >= n && H.built()); await sleep(50); };

// ---- a STEP assembly into an empty assembly
await pickFiles([['gearbox.step', GB]], 7);
const names = S.doc.items.map(i => i.name);
ok(S.doc.items.length === 7 && ['Base', 'Shaft A', 'Shaft B', 'Rack', 'Pin', 'Pinion', 'Wheel'].every(n => names.includes(n)), 'gearbox.step: one component per part of the assembly and its sub-assembly, named as in the file · ' + names.join(', '));
ok(S.doc.items.filter(i => i.fixed).map(i => i.name).join() === 'Base', 'only the first component is fixed, like the first component of a SolidWorks assembly');
const bad = Object.entries(GEARBOX_BOX).filter(([n, b]) => !near(box(H.it(n).id), b)).map(([n]) => n + ' ' + JSON.stringify(box(H.it(n).id).map(p => p.map(Math.round))));
ok(!bad.length, 'every part sits where the file places it, the nested Gears sub-assembly and the turned Pin too ' + bad.join(' '));
ok(H.it('Base').color === '#cc1a1a' && H.it('Pinion').color === '#1a4dcc' && H.it('Wheel').color === '#339933', 'part colors come from the file');
ok(H.it('Shaft A').src === H.it('Shaft B').src && H.it('Shaft A').body === H.it('Shaft B').body && H.meshOf(H.it('Shaft A').id).geometry !== undefined, 'the same part used twice is one body of the source, placed twice');
ok(Math.abs(H.it('Wheel').rot[2] - 30) < 1e-3 && H.it('Pin').rot.some(a => Math.abs(Math.abs(a) - 90) < 1e-3), 'turned parts keep their turn as the component rotation (Wheel 30°, Pin 90°)');
ok(S.doc.mates.length === 0 && H.allOk(), 'no mates yet, nothing red');
const asmBox = union(S.doc.items.map(i => i.id));

// ---- a later single part goes beside the assembly
const n1 = S.doc.items.length;
await pickFiles([['block.step', BLK]], n1 + 1);
const blk = S.doc.items[n1];
ok(blk.name === 'block' && !blk.fixed && !overlap(box(blk.id), asmBox) && box(blk.id)[0][0] > asmBox[1][0], 'a single STEP part inserted later sits beside the assembly, floating · ' + JSON.stringify(box(blk.id)[0].map(Math.round)));

// ---- several files at once (multi-select), one undo step each, none overlapping
const n2 = S.doc.items.length;
await pickFiles([['block.step', BLK], ['gearbox.step', GB]], n2 + 8);
const newIds = S.doc.items.slice(n2).map(i => i.id);
ok(S.doc.items.length === n2 + 8, 'two files selected at once are both inserted: 1 + 7 components');
const g1 = union([newIds[0]]), g2 = union(newIds.slice(1)), before = union(S.doc.items.slice(0, n2).map(i => i.id));
ok(!overlap(g1, before) && !overlap(g2, before) && !overlap(g1, g2), 'each inserted file lands beside what is already there');
ok(S.doc.items.slice(n2).every(i => !i.fixed), 'parts inserted into an assembly that has parts float');
// the second gearbox keeps its own layout: Shaft A of it sits on its Base like in the file
const base2 = S.doc.items.slice(n2).find(i => i.name.startsWith('Base')), sh2 = S.doc.items.slice(n2).find(i => i.name.startsWith('Shaft A'));
const bb = box(base2.id), sb = box(sh2.id);
ok(Math.abs(sb[0][0] - bb[0][0] - 45) < 0.6 && Math.abs(sb[0][2] - bb[1][2]) < 0.6, 'a STEP assembly placed beside keeps its parts placed relative to each other');
H.btn('#bUndo').click(); await until(() => S.doc.items.length === n2 + 1 && H.built());
ok(S.doc.items.length === n2 + 1, 'Undo takes back the last inserted file in one step');

// ---- a file dropped on the 3D view goes where it was dropped
const n3 = S.doc.items.length, stage = d.getElementById('stage');
const drop = (files, x, y) => { const e = new w.Event('drop', { bubbles: true, cancelable: true }); Object.defineProperty(e, 'dataTransfer', { value: { types: ['Files'], files: files.map(([name, text]) => ({ name, text: async () => text })) } }); Object.defineProperty(e, 'clientX', { value: x }); Object.defineProperty(e, 'clientY', { value: y }); stage.dispatchEvent(e); return e; };
const over = new w.Event('dragover', { bubbles: true, cancelable: true }); Object.defineProperty(over, 'dataTransfer', { value: { types: ['Files'], dropEffect: '' } }); stage.dispatchEvent(over);
ok(over.defaultPrevented, 'dragging files over the 3D view is accepted');
const target = asmBox[1].map((v, i) => i === 0 ? v + 400 : i === 1 ? 300 : 0), [sx, sy] = H.scr3(target);
const de = drop([['block.step', BLK]], sx, sy);
await until(() => S.doc.items.length === n3 + 1 && H.built()); await sleep(50);
const db = box(S.doc.items[n3].id), dc = [(db[0][0] + db[1][0]) / 2, (db[0][1] + db[1][1]) / 2];
ok(de.defaultPrevented && S.doc.items.length === n3 + 1 && Math.hypot(dc[0] - target[0], dc[1] - target[1]) < 2, 'a STEP file dropped on the 3D view is inserted centered where it was dropped · ' + dc.map(Math.round));

// ---- an .asm.json inserted into the assembly comes in as a sub-assembly with its mates
H.btn('#bNew').click();
await pickFiles([['block.step', BLK]], 1);
const b1 = S.doc.items[0];
await pickFiles([['block.step', BLK]], 2);
H.mate([H.PL(S.doc.items[1].id, 0, 0, -1), H.PL(b1.id, 0, 0, 1)], 'coin');
ok(S.doc.mates.length === 1 && H.allOk(), 'a two-block assembly with one mate');
H.btn('#bSave').click();
const asmText = await (await H.file(H.saved.length)).text();
H.btn('#bNew').click();
await pickFiles([['gearbox.step', GB]], 7);
const n4 = S.doc.items.length;
await pickFiles([['two-blocks.asm.json', asmText]], n4 + 2);
ok(S.doc.items.length === n4 + 2 && S.doc.mates.length === 1 && S.doc.items.slice(n4).every(i => !i.fixed), 'an .asm.json inserted into an assembly brings its components and mates, floating');
ok(!overlap(union(S.doc.items.slice(n4).map(i => i.id)), union(S.doc.items.slice(0, n4).map(i => i.id))) && H.allOk(), 'the inserted sub-assembly sits beside, its mate still satisfied');
ok(new Set(S.doc.items.map(i => i.id)).size === S.doc.items.length && S.doc.mates.every(m => S.doc.items.some(i => i.id === m.a.id) && S.doc.items.some(i => i.id === m.b.id)), 'inserted components and mates get their own ids');

// ---- save and open keeps the placements
const poses = S.doc.items.map(i => H.wpos(i.id).join());
await H.saveOpen();
ok(S.doc.items.map(i => H.wpos(i.id).join()).join('|') === poses.join('|'), 'Save and Open give every component back its place');

// ---- bad files say what went wrong
const n5 = S.doc.items.length;
await pickFiles([['broken.step', 'ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n']], n5);
await until(() => /Could not read broken\.step/.test(H.toastT()), 20000);
ok(/Could not read broken\.step/.test(H.toastT()) && S.doc.items.length === n5, 'a STEP file with no solid says it could not be read and inserts nothing · ' + H.toastT());
await pickFiles([['notes.txt', 'hello']], n5);
ok(/takes STEP/.test(H.toastT()) && S.doc.items.length === n5, 'a file of another kind is refused with the kinds Insert Components takes');

// ---- the owner's case: a STEP assembly mated into a working mechanism, then driven
H.btn('#bNew').click();
await pickFiles([['gearbox.step', GB]], 7);
const I = n => H.it(n), ax = (n, r) => H.AX(I(n).id, f => Math.abs(f.r - r) < 1e-3);
H.mate([ax('Shaft A', 5), H.PL(I('Base').id, 0, 0, 1)], 'lock'); H.mate([ax('Shaft B', 5), H.PL(I('Base').id, 0, 0, 1)], 'lock');
H.mate([ax('Pinion', 30), ax('Shaft A', 5)], 'conc'); H.mate([H.PL(I('Pinion').id, 0, 0, -1), H.PL(I('Base').id, 0, 0, 1)], 'dist', { v: { dist: 30 } });
H.mate([ax('Wheel', 50), ax('Shaft B', 5)], 'conc'); H.mate([H.PL(I('Wheel').id, 0, 0, -1), H.PL(I('Base').id, 0, 0, 1)], 'dist', { v: { dist: 30 } });
A.openMate(); A.M_setType('gear'); A.mateClick(ax('Pinion', 30)); A.mateClick(ax('Wheel', 50)); A.matePreview(); const gr = S.mate.res; A.mateOK(); A.mateCancel();
ok(gr && gr.ok && H.allOk() && near(box(I('Pinion').id), GEARBOX_BOX.Pinion) && near(box(I('Wheel').id), GEARBOX_BOX.Wheel), 'gearbox.step mated: shafts locked to the base, gears on the shafts, a Gear mate 60 : 100, nothing moved from the file · ' + H.res());
ok(S.dof[I('Pinion').id].moves === 1 && S.dof[I('Wheel').id].moves === 1, 'the gear pair has one free motion · ' + H.dofs());
H.btn('#bAsmLib').click(); await until(() => S.design && S.design.env !== 'asm' && H.built());
const P1 = H.it('Pinion'), W1 = H.it('Wheel'), fr = S.dof[P1.id].free.find(f => f.k === 'rot');
const { newDriver } = await import('../src/simulation/mechanism.js');
S.doc.drivers.push(newDriver(P1.id, 'rot', fr.axis, fr.pt, { mode: 'cont', v: 90, A: 0 }));
const wz0 = H.W.rt.get(W1.id).g.rotation.z;
H.btn('#bPlay').click(); A.advance(1);
const turned = ((H.W.rt.get(W1.id).g.rotation.z - wz0) * 180 / Math.PI + 540) % 360 - 180;
ok(Math.abs(Math.abs(turned) - 54) < 0.5, 'Add Motion, a motor on the pinion, Play: in 1 s the pinion turns 90° and the wheel 54° · ' + turned.toFixed(2));
A.resetSim();
H.end();
