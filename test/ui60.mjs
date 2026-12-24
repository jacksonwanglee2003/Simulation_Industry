// Test agent, round 2 — Library features where they meet the Assembly's, on the real OpenCascade kernel:
// - a component with a rigid sub-assembly (a STEP gearbox) locked onto a slide, with a motion on the slide:
//   in the Layout, Play carries the whole gearbox along, still one body;
// - Export Library → Import in a fresh browser keeps its sub-assembly and what is suppressed;
// - Open in Assembly → Update → Update all copies in the Layout: every copy gets the new version;
// - Pack and Go opened where the same component differs, answered Keep both: the line's copies belong to
//   the copy that came in with the file ("… (imported)"), not to the different one already here (whose
//   Update this copy would swap the packed design out).
import { asmHarness } from './lib/asm-harness.mjs';
import { block, gearbox } from './lib/step-fixtures.mjs';
import { kernel } from './lib/kernel.mjs';

const k = await kernel(), GB = await gearbox(k), BLK = await block(k);
let H = await asmHarness(), { ok, S, A, d, w, until, sleep } = H;
const refresh = () => ({ ok, S, A, d, w, until, sleep } = H);
const I = n => H.it(n);
const fi = () => d.getElementById('fAsmIns');
const pickFiles = async (files, n) => { Object.defineProperty(fi(), 'files', { configurable: true, value: files.map(([name, text]) => ({ name, text: async () => text })) }); fi().dispatchEvent(new w.Event('change')); await until(() => S.doc.items.length >= n && H.built()); await sleep(50); };
const pick = (el, name, text) => { Object.defineProperty(el, 'files', { configurable: true, value: [{ name, text: async () => text }] }); el.dispatchEvent(new w.Event('change')); };
const modalOpen = () => d.getElementById('modal').classList.contains('open');
const modalBtn = re => [...d.querySelectorAll('#mbox .mf button')].find(b => re.test(b.textContent));
const mbtn = re => [...d.querySelectorAll('#cmenu button')].find(b => re.test(b.textContent));
const row = id => d.querySelector(`#libList [data-lib="${id}"]`);
const pe = t => { const v = new w.MouseEvent(t, { clientX: 5, clientY: 5, bubbles: true, button: 0, buttons: 1 }); Object.defineProperty(v, 'pointerId', { value: 1 }); return v; };
const placeLib = id => { const en = row(id); en.dispatchEvent(pe('pointerdown')); en.dispatchEvent(pe('pointerup')); };
const subOf = id => A.world.rt.get(id)?.mov?.sub;
const subBuilt = id => { const s = subOf(id); return !!s && s.doc.items.every(i => i.sup || s.rt.get(i.id)?.own.some(m => m.userData.cad)); };

// ---- a slide carrying a STEP gearbox (rigid sub-assembly) locked on its carriage
await H.ins(H.part('Rail', H.rect(0, 0, 400, 60), 20)); await H.ins(H.part('Carriage', H.rect(0, 0, 220, 130), 10));
H.mate([H.PL(I('Carriage').id, 0, 0, -1), H.PL(I('Rail').id, 0, 0, 1)], 'coin'); H.mate([H.PL(I('Carriage').id, 0, -1, 0), H.PL(I('Rail').id, 0, -1, 0)], 'coin');
await pickFiles([['gearbox.step', GB]], 9);
H.mate([H.PL(I('Base').id, 0, 0, -1), H.PL(I('Carriage').id, 0, 0, 1)], 'coin');
H.mate([H.PL(I('Base').id, 0, -1, 0), H.PL(I('Carriage').id, 0, -1, 0)], 'coin');
H.mate([H.PL(I('Base').id, -1, 0, 0), H.PL(I('Carriage').id, -1, 0, 0)], 'coin');
ok(S.doc.subs && S.doc.subs.length === 1 && H.allOk() && S.dof[I('Pinion').id].moves === 1, 'the gearbox (one rigid sub-assembly) sits on the carriage and slides with it: one motion · ' + H.dofs());
let n0 = H.saved.length; H.btn('#bSave').click(); const asmText = await (await H.file(n0 + 1)).text();
// the Library environment keeps the sub-assembly when it opens the .asm.json (Add Motion drops it: ui56)
H.btn('#bComp').click(); await sleep(20);
H.btn('#bOpen').click(); pick(d.getElementById('fComp'), 'slide-gearbox.asm.json', asmText);
await until(() => S.doc.items.length >= 9 && H.built() && S.dof[I('Carriage').id]); await sleep(80);
const fr = S.dof[I('Carriage').id].free.findIndex(f => f.k === 'lin');
A.select(I('Carriage').id); A.partAction('adddrv:' + fr); Object.assign(S.doc.drivers[0], { mode: 'cont', v: 50 });
A.subasm.toggleSupItem && S.doc.items.find(i => i.name === 'Pin') && (S.doc.items.find(i => i.name === 'Pin').sup = 1);
S.doc.title = 'Gearbox slide'; H.btn('#bDsgSave').click(); await sleep(50);
const eg = A.libList().find(c => c.name === 'Gearbox slide');
ok(eg && (eg.def.subs || []).length === 1 && eg.def.drivers.length === 1, 'saved with its sub-assembly and a motion on the carriage');
placeLib(eg.id); const cu = S.doc.items.at(-1); await until(() => subBuilt(cu.id), 30000);
const sw = subOf(cu.id), gid = n => sw.doc.items.find(i => i.name === n).id;
const M = n => { const o = sw.rt.get(gid(n)).g; o.updateWorldMatrix(true, false); return o.matrixWorld.clone(); };
const relE = (a, b) => M(b).invert().multiply(M(a)).elements;
const r0 = relE('Wheel', 'Base'), c0 = new H.V().setFromMatrixPosition(M('Carriage')), b0 = new H.V().setFromMatrixPosition(M('Base'));
A.play(); for (let i = 0; i < 20; i++) A.advance(0.05);
const c1 = new H.V().setFromMatrixPosition(M('Carriage')), b1 = new H.V().setFromMatrixPosition(M('Base')), r1 = relE('Wheel', 'Base');
A.play(); A.resetSim(); await sleep(30);
ok(c1.distanceTo(c0) > 10 && b1.clone().sub(b0).distanceTo(c1.clone().sub(c0)) < 0.01 && r1.every((v, i) => Math.abs(v - r0[i]) < 1e-4), 'in the Layout, Play 1 s: the carriage slides ' + c1.distanceTo(c0).toFixed(1) + ' mm and the gearbox rides along as one body · base moved ' + b1.distanceTo(b0).toFixed(1) + ' mm');

// ---- Export Library → Import in a fresh browser
n0 = H.saved.length; H.btn('#lExport').click(); const libText = await (await H.file(n0 + 1)).text();
H.close();
H = await asmHarness({ env: null }); refresh(); await sleep(100);
pick(d.getElementById('fLib'), 'components.json', libText); await sleep(100);
const ig = A.libList().find(c => c.id === eg.id);
ok(ig && (ig.def.subs || []).length === 1 && ig.def.items.find(i => i.name === 'Pin').sup, 'Export Library → Import in a fresh browser: the component keeps its sub-assembly and its suppressed part');
placeLib(ig.id); const cu2 = S.doc.items.at(-1);
ok(await until(() => subBuilt(cu2.id), 30000), 'and its copy builds there from the exported part files');

// ---- Open in Assembly → Update → Update all copies
placeLib(ig.id); await sleep(30);
const copies = () => S.doc.items.filter(i => i.lib === ig.id);
row(ig.id).querySelector('[data-lmore]').click(); mbtn(/^Open in Assembly/).click(); await sleep(20); if (modalOpen()) modalBtn(/^Open /).click();
await until(() => S.design && S.design.env === 'asm' && H.built(), 20000);
await H.ins(H.part('Stop', H.rect(0, 0, 10, 60), 30));
H.btn('#bAsmSaveLib').click(); modalBtn(/^Update/).click();
H.btn('#bDsgClose').click(); await sleep(30);
const nv = A.libList().find(c => c.id === ig.id);
A.select(copies()[0].id); await sleep(20);
const ua = [...d.querySelectorAll('#pane button')].find(b => /Update all \d* ?copies/.test(b.textContent));
ok(nv.v === ig.v + 1 && !!ua, 'after Update (version ' + nv.v + ') a placed copy offers Update all copies');
ua && ua.click(); await sleep(50);
ok(copies().length === 2 && copies().every(c => c.def.items.length === nv.def.items.length && (c.def.subs || []).length === (nv.def.subs || []).length), 'Update all copies: both copies have the new version\'s ' + nv.def.items.length + ' parts and its sub-assemblies · ' + copies().map(c => c.def.items.length + '/' + (c.def.subs || []).length).join(', '));
H.close();

// ---- Pack and Go, Keep both
H = await asmHarness(); refresh();
await H.ins(H.part('Rail', H.rect(0, 0, 200, 40), 20)); await H.ins(H.part('Carriage', H.rect(0, 0, 40, 40), 20));
S.doc.title = 'Slide'; H.btn('#bAsmSaveLib').click(); modalBtn(/^Save$/).click();
const sid = A.libList().find(c => c.name === 'Slide').id;
H.btn('#bDsgClose').click(); await sleep(20);
placeLib(sid); await sleep(50);
n0 = H.saved.length; H.btn('#lPack').click(); const packText = await (await H.file(n0 + 1)).text();
H.close();
H = await asmHarness({ env: null }); refresh(); await sleep(100);
const mine = JSON.parse(packText).components[0]; mine.v = 5; mine.name = 'Slide (mine)';
A.library.libSave(mine, { keepVersion: true });
H.btn('#bOpen').click(); pick(d.getElementById('fOpen'), 'line.pack.json', packText); await sleep(150);
ok(modalOpen() && modalBtn(/^Keep both$/), 'the pack\'s Slide differs from the one here: asked');
modalBtn(/^Keep both$/).click(); await sleep(80);
const imp = A.libList().find(c => / \(imported\)$/.test(c.name)), cp = S.doc.items.find(i => i.type === 'custom');
ok(imp && cp && cp.lib === imp.id, 'Keep both: the line\'s copy belongs to the copy that came with the file (' + (imp && imp.name) + '), not to Slide (mine) · copy linked to ' + (cp && (A.libList().find(c => c.id === cp.lib) || {}).name));
A.select(cp.id); await sleep(20);
ok(![...d.querySelectorAll('#pane button')].some(b => /Update this copy/.test(b.textContent)), 'so it does not offer to swap the packed design for version 5 of the other one');
H.end();
