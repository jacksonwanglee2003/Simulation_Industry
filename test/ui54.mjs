// Test agent, round 1 — the Library side, on the real OpenCascade kernel:
// - a gearbox with a motion saved to the library runs in the Layout; turned 90° there it must run the same
//   (the wheel must not jump at the first frame);
// - a library component inserted into an assembly is mated onto a part there and its slide still moves;
// - Duplicate → Open in Assembly → Update changes the duplicate only;
// - a name with HTML in it is shown as text;
// - Import Library of an older export must not silently put back an older version over a newer one;
// - deleting an entry leaves its placed copies, and they still build after a reload.
import { asmHarness } from './lib/asm-harness.mjs';
import { gearbox } from './lib/step-fixtures.mjs';
import { kernel } from './lib/kernel.mjs';

const k = await kernel(), GB = await gearbox(k);
let H = await asmHarness(), { ok, S, A, d, w, until, sleep } = H;
const I = n => H.it(n), ax = (n, r) => H.AX(I(n).id, f => Math.abs(f.r - r) < 1e-3);
const wrapD = a => ((a % 360) + 540) % 360 - 180;
const modalOpen = () => d.getElementById('modal').classList.contains('open');
const modalBtn = re => [...d.querySelectorAll('#mbox .mf button')].find(b => re.test(b.textContent));
const row = id => d.querySelector(`#libList [data-lib="${id}"]`);
const mbtn = re => [...d.querySelectorAll('#cmenu button')].find(b => re.test(b.textContent));
const placeLib = id => { const en = d.querySelector(`#libList [data-lib="${id}"]`); const p = t => { const v = new w.MouseEvent(t, { clientX: 5, clientY: 5, bubbles: true, button: 0, buttons: 1 }); Object.defineProperty(v, 'pointerId', { value: 1 }); return v; }; en.dispatchEvent(p('pointerdown')); en.dispatchEvent(p('pointerup')); };
const openInAsm = async id => { row(id).querySelector('[data-lmore]').click(); mbtn(/^Open in Assembly/).click(); await sleep(20); if (modalOpen()) modalBtn(/^Open /).click(); await until(() => S.design && S.design.env === 'asm' && H.built(), 20000); };
const subOf = id => A.world.rt.get(id)?.mov?.sub;
const subBuilt = id => { const s = subOf(id); return s && s.doc.items.every(i => s.rt.get(i.id)?.own.some(m => m.userData.cad)); };

// ---- a gearbox with a motion, saved to the library, in the Layout
const fi = d.getElementById('fAsmIns');
Object.defineProperty(fi, 'files', { configurable: true, value: [{ name: 'gearbox.step', text: async () => GB }] }); fi.dispatchEvent(new w.Event('change'));
await until(() => S.doc.items.length >= 7 && H.built()); await sleep(50);
H.mate([ax('Shaft A', 5), H.PL(I('Base').id, 0, 0, 1)], 'lock'); H.mate([ax('Shaft B', 5), H.PL(I('Base').id, 0, 0, 1)], 'lock');
H.mate([ax('Pinion', 30), ax('Shaft A', 5)], 'conc'); H.mate([H.PL(I('Pinion').id, 0, 0, -1), H.PL(I('Base').id, 0, 0, 1)], 'dist', { v: { dist: 30 } });
H.mate([ax('Wheel', 50), ax('Shaft B', 5)], 'conc'); H.mate([H.PL(I('Wheel').id, 0, 0, -1), H.PL(I('Base').id, 0, 0, 1)], 'dist', { v: { dist: 30 } });
A.openMate(); A.M_setType('gear'); A.mateClick(ax('Pinion', 30)); A.mateClick(ax('Wheel', 50)); A.matePreview(); A.mateOK(); A.mateCancel();
H.btn('#bAsmLib').click(); await until(() => S.design && S.design.env === 'comp' && H.built() && S.dof[I('Pinion').id]);
A.select(I('Pinion').id); A.partAction('adddrv:' + S.dof[I('Pinion').id].free.findIndex(f => f.k === 'rot')); Object.assign(S.doc.drivers[0], { mode: 'cont', v: 90 });
S.doc.title = 'Gear pair'; H.btn('#bDsgSave').click(); await sleep(50);
const ge = A.libList().find(c => c.name === 'Gear pair');
ok(ge && ge.def.drivers.length === 1 && S.mode === 'line', 'the gear pair with a motor on the pinion is saved to the library');
placeLib(ge.id); const cu = S.doc.items.at(-1); await until(() => subBuilt(cu.id));
const run = async () => {
  const s = subOf(cu.id), gid = n => s.doc.items.find(i => i.name === n).id;
  const g = n => { const o = s.rt.get(gid(n)).g; o.updateWorldMatrix(true, false); return o; };
  const ang = n => { const inv = g('Base').matrixWorld.clone().invert(); const v = new H.V(1, 0, 0).transformDirection(g(n).matrixWorld).transformDirection(inv); return Math.atan2(v.y, v.x) * 180 / Math.PI; };
  let ta = 0, tb = 0, pa = ang('Pinion'), pb = ang('Wheel'), first = null;
  A.play(); for (let i = 0; i < 20; i++) { A.advance(0.05); const a = ang('Pinion'), b = ang('Wheel'); ta += wrapD(a - pa); tb += wrapD(b - pb); pa = a; pb = b; if (!i) first = tb; } A.play(); A.resetSim(); await sleep(30);
  return { ta, tb, first };
};
let rr = await run();
ok(Math.abs(Math.abs(rr.ta) - 90) < 0.5 && Math.abs(Math.abs(rr.tb) - 54) < 0.5, 'placed in the line, Play 1 s: pinion 90°, wheel 54° · ' + rr.ta.toFixed(2) + ' / ' + rr.tb.toFixed(2));
A.select(cu.id); H.field('rot.2', '90'); await sleep(50);
rr = await run();
ok(Math.abs(Math.abs(rr.ta) - 90) < 0.5 && Math.abs(Math.abs(rr.tb) - 54) < 0.5, 'the copy turned 90° in the line runs the same: pinion 90°, wheel 54° · ' + rr.ta.toFixed(2) + ' / ' + rr.tb.toFixed(2));
ok(Math.abs(rr.first) < 5, 'and the wheel does not jump at the first frame · first frame ' + rr.first.toFixed(2) + '°');
A.undo(); A.select(cu.id); A.del();

// ---- a library component inserted into an assembly, mated there and moved
H.btn('#bAsm').click(); H.btn('#bNew').click();
await H.ins(H.part('Rail', H.rect(0, 0, 200, 40), 20)); await H.ins(H.part('Carriage', H.rect(0, 0, 40, 40), 20));
H.mate([H.PL(I('Carriage').id, 0, 0, -1), H.PL(I('Rail').id, 0, 0, 1)], 'coin'); H.mate([H.PL(I('Carriage').id, 0, -1, 0), H.PL(I('Rail').id, 0, -1, 0)], 'coin');
S.doc.title = 'Slide'; H.btn('#bAsmSaveLib').click(); d.getElementById('mLibName').value = 'Slide'; modalBtn(/^Save$/).click();
const se = A.libList().find(c => c.name === 'Slide');
H.btn('#bNew').click();
const tbl = await H.ins(H.part('Table', H.rect(0, 0, 400, 200), 30));
const ins = await A.libAsm.insertLibComponent(se.id); await until(() => H.built());
const rail = ins.find(i => i.name === 'Rail'), car = ins.find(i => i.name === 'Carriage');
ok(ins.length === 2 && H.allOk() && !rail.fixed && S.dof[car.id].moves > 1, 'the Slide component goes in floating beside the table');
H.mate([H.PL(rail.id, 0, 0, -1), H.PL(tbl.id, 0, 0, 1)], 'coin'); H.mate([H.PL(rail.id, 0, -1, 0), H.PL(tbl.id, 0, -1, 0)], 'dist', { v: { dist: 20 } }); H.mate([H.PL(rail.id, -1, 0, 0), H.PL(tbl.id, -1, 0, 0)], 'dist', { v: { dist: 50 } });
ok(H.allOk() && S.dof[rail.id].moves === 0 && S.dof[car.id].moves === 1, 'mated onto the table: the rail is fully defined, the carriage still slides · ' + H.dofs());
const cx = H.wpos(car.id)[0];
A.select(car.id); A.movePm.openMovePM('move'); S.mc.mode = 'delta'; S.mc.d = [60, 0, 0]; const mok = A.movePm.mcApply();
S.mc.d = [0, 30, 0]; const mno = A.movePm.mcApply(); A.movePm.closeMovePM();
ok(mok && !mno && Math.abs(H.wpos(car.id)[0] - cx - 60) < 1e-3 && H.allOk(), 'Move Component slides the carriage 60 mm along the rail and refuses a sideways move');

// ---- Duplicate → Open in Assembly → Update
H.btn('#bDsgClose').click(); await sleep(20);
row(se.id).querySelector('[data-lmore]').click(); mbtn(/^Duplicate/).click();
const dup = A.libList().find(c => c.name === 'Slide (copy)');
await openInAsm(dup.id);
await H.ins(H.part('Stop', H.rect(0, 0, 10, 40), 30));
H.btn('#bAsmSaveLib').click(); const upd = modalBtn(/^Update/); ok(!!upd && /Slide \(copy\)/.test(upd.textContent), 'the duplicate opened in the Assembly offers Update Slide (copy)'); upd && upd.click();
ok(A.libList().find(c => c.id === dup.id).def.items.length === 3 && A.libList().find(c => c.id === se.id).def.items.length === 2 && A.libList().find(c => c.id === se.id).v === se.v, 'Update changes the duplicate only, the original keeps its parts and version');

// ---- a name with HTML in it
H.btn('#bDsgClose').click(); await sleep(20);
row(dup.id).querySelector('[data-lmore]').click(); mbtn(/^Rename/).click(); await sleep(5);
d.getElementById('mLibName').value = '<img src=x onerror="window.__xss=1">'; d.getElementById('mLibName').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await sleep(20);
ok(A.libList().find(c => c.id === dup.id).name.startsWith('<img') && !d.querySelector('#libList img[onerror]') && w.__xss === undefined, 'a component named with HTML is listed as text');

// ---- Import Library of an older export
let n0 = H.saved.length; H.btn('#lExport').click(); const oldLib = await (await H.file(n0 + 1)).text();
await openInAsm(se.id);
await H.ins(H.part('Clamp', H.rect(0, 0, 10, 10), 10));
H.btn('#bAsmSaveLib').click(); modalBtn(/^Update/).click();
const vNew = A.libList().find(c => c.id === se.id);
ok(vNew.v === se.v + 1 && vNew.def.items.length === 3, 'Slide updated to version ' + vNew.v + ' with 3 parts');
H.btn('#bDsgClose').click(); await sleep(20);
const fl = d.getElementById('fLib'); Object.defineProperty(fl, 'files', { configurable: true, value: [{ name: 'components.json', text: async () => oldLib }] }); fl.dispatchEvent(new w.Event('change')); await sleep(100);
const after = A.libList().find(c => c.id === se.id);
ok(after.v === vNew.v && after.def.items.length === 3 || modalOpen(), 'importing a library exported before the update does not silently put version ' + se.v + ' back over version ' + vNew.v + ' · now v' + after.v + ', ' + after.def.items.length + ' parts · ' + H.toastT());

// ---- delete an entry that is placed in the line, reload
const n1 = S.doc.items.length; placeLib(se.id); await sleep(100); const cp = S.doc.items.at(-1);
ok(S.doc.items.length === n1 + 1 && cp.lib === se.id, 'Slide placed in the line');
row(se.id).querySelector('[data-ldel]').click(); modalBtn(/^Delete$/).click();
ok(!A.libList().some(c => c.id === se.id) && S.doc.items.some(i => i.id === cp.id), 'deleting the entry leaves the placed copy');
await sleep(400); const store = H.storage(); H.close();
H = await asmHarness({ env: null, storage: store }); ({ ok, S, A, d, w, until, sleep } = H);
await sleep(200);
ok(S.doc.items.some(i => i.id === cp.id) && await until(() => subBuilt(cp.id), 30000), 'after a reload the copy of the deleted entry is still there and built');
H.end();
