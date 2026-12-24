// Library round 3 — what the browser keeps when it is in a hurry or full, on the real OpenCascade kernel:
// - the page hidden while a new part file is still on its way to IndexedDB: the part file is put aside in
//   localStorage at once (once, not again inside the library entry); when the write lands, the copy goes;
//   closed instead, the next start reads it back, moves it to IndexedDB and the entry builds;
// - IndexedDB full: Save to Library says the part file could not be kept (not "Saved"); after a reload the
//   entry is listed with "Part files missing", inserting it into an assembly says why instead of failing
//   silently, placing it in the Layout says why it shows no parts;
// - Pack and Go answered Keep both links the line's copies to the copy that came with the file (r.moved);
// - the DOF a library entry lists leave a suppressed component out.
import { asmHarness } from './lib/asm-harness.mjs';
import { fakeIDB } from './lib/fake-idb.mjs';
import { gearbox } from './lib/step-fixtures.mjs';
import { kernel } from './lib/kernel.mjs';

const k = await kernel(), GB = await gearbox(k);
let H, ok, S, A, d, w, until, sleep;
const open = async o => { H = await asmHarness(o); ({ ok, S, A, d, w, until, sleep } = H); };
const modalBtn = re => [...d.querySelectorAll('#mbox .mf button')].find(b => re.test(b.textContent));
const modalOpen = () => d.getElementById('modal').classList.contains('open');
const saveLib = name => { H.btn('#bAsmSaveLib').click(); d.getElementById('mLibName').value = name; modalBtn(/^(Save|Save as New)$/).click(); return A.libList().find(c => c.name === name); };
const pe = t => { const v = new w.MouseEvent(t, { clientX: 5, clientY: 5, bubbles: true, button: 0, buttons: 1 }); Object.defineProperty(v, 'pointerId', { value: 1 }); return v; };
const placeLib = id => { const en = d.querySelector(`#libList [data-lib="${id}"]`); en.dispatchEvent(pe('pointerdown')); en.dispatchEvent(pe('pointerup')); };
const subOf = id => A.world.rt.get(id)?.mov?.sub;
const subBuilt = id => { const s = subOf(id); return !!s && s.doc.items.every(i => s.rt.get(i.id)?.own.some(m => m.userData.cad)); };
const ready = async () => { await A.library.libReady(); await A.cadSrc.srcReady(); await A.library.libSaved(); await A.cadSrc.srcsSaved(); await sleep(30); };

// ---- hidden while the part file is still being written
let slow = 1; const disk = new Map();
await open({ setup: w => { w.indexedDB = fakeIDB(w, { data: disk, delay: () => slow }); } });
await ready(); slow = 3000;
const p = await H.ins(H.part('Quick', H.rect(0, 0, 30, 30), 12));
const e1 = saveLib('Quick one');
Object.defineProperty(d, 'visibilityState', { configurable: true, get: () => 'hidden' }); d.dispatchEvent(new w.Event('visibilitychange'));
const ls = JSON.parse(w.localStorage.getItem('vsim3d-srcs') || '{}'), ll = JSON.parse(w.localStorage.getItem('vsim3d-lib') || '{}');
ok(ls[p.src] && !disk.has('src:' + p.src), 'hidden before the part file reached IndexedDB: it is put aside in localStorage at once');
const le = (ll.components || []).find(c => c.id === e1.id);
ok(le && !(le.srcs && le.srcs[p.src]), 'the library\'s copy names it without carrying it a second time');
slow = 1; await sleep(3300); await ready(); await sleep(50); await ready();
ok(disk.has('src:' + p.src) && w.localStorage.getItem('vsim3d-srcs') === null, 'once the write lands, IndexedDB has it and the localStorage copy is gone');
H.close();

// ---- closed instead: the next start moves it to IndexedDB and it builds
const disk2 = new Map(); slow = 1;
await open({ setup: w => { w.indexedDB = fakeIDB(w, { data: disk2, delay: () => slow }); } });
await ready(); slow = 5000;
const p2 = await H.ins(H.part('Late', H.rect(0, 0, 50, 20), 8));
const e2 = saveLib('Late one');
w.dispatchEvent(new w.Event('pagehide'));
const st2 = H.storage(), snap = new Map(disk2); snap.__made = true;
H.close();
await open({ env: null, storage: st2, setup: w => { w.indexedDB = fakeIDB(w, { data: snap }); } });
await ready(); await sleep(50); await ready();
ok(snap.has('src:' + p2.src) && w.localStorage.getItem('vsim3d-srcs') === null, 'the next start moves the part file put aside to IndexedDB');
placeLib(e2.id); const c2 = S.doc.items.at(-1);
ok(await until(() => subBuilt(c2.id), 15000), 'and Late one builds');
H.close();

// ---- IndexedDB full
const disk3 = new Map();
await open({ setup: w => { w.indexedDB = fakeIDB(w, { data: disk3, limit: 40000 }); } });
await ready();
const fi = d.getElementById('fAsmIns');
Object.defineProperty(fi, 'files', { configurable: true, value: [{ name: 'gearbox.step', text: async () => GB }] }); fi.dispatchEvent(new w.Event('change'));
await until(() => S.doc.items.length >= 7 && H.built()); await A.cadSrc.srcsSaved(); await sleep(30);
if (modalOpen()) modalBtn(/^Close$/).click();
const eG = saveLib('Big gearbox'); await A.library.libSaved(); await sleep(30);
ok(/^Big gearbox is in My Components for now, but its part file gearbox\.step could not be kept: this browser's storage is full/.test(H.toastT()), 'Save to Library says the STEP part file could not be kept · ' + H.toastT().slice(0, 120));
const st3 = H.storage(); H.close();
await open({ setup: w => { w.indexedDB = fakeIDB(w, { data: disk3, limit: 40000 }); } });
await ready(); A.renderStats && 0;
const eG2 = A.libList().find(c => c.id === eG.id);
ok(eG2 && A.library.libMissing(eG2).length === 1, 'after a reload the entry is listed, its part file missing');
const r = await A.libAsm.insertLibComponent(eG.id);
ok(r.length === 0 && /Could not insert Big gearbox: its part file of Base is not in this browser/.test(H.toastT()), 'inserting it into an assembly says why · ' + H.toastT().slice(0, 110));
const ae = d.querySelector(`#libList [data-alib="${eG.id}"]`);
ok(ae && /Part files missing/.test(ae.textContent) && /cannot be built/.test(ae.title), 'the Assembly\'s My Components shows it · ' + (ae && ae.querySelector('small').textContent));
H.btn('#bDsgClose').click(); await sleep(20);
const le3 = d.querySelector(`#libList [data-lib="${eG.id}"]`);
ok(le3 && /Part files missing/.test(le3.textContent), 'so does the Layout\'s');
placeLib(eG.id); await sleep(20);
ok(/^Placed Big gearbox, but its part file of Base is not in this browser/.test(H.toastT()), 'placing it says why it shows no parts · ' + H.toastT().slice(0, 90));
H.close();

// ---- Keep both: r.moved, and the line's copies follow it
await open({ env: null }); await sleep(50);
const def = { items: [{ id: 'a', type: 'part', name: 'P', pos: [0, 0, 0], rot: [0, 0, 0] }], mates: [], drivers: [] };
A.library.libSave({ id: 'X1', name: 'Mine', def, v: 3 }, { keepVersion: true });
const plan = A.library.libImportPlan({ kind: 'library', components: [{ id: 'X1', name: 'Theirs', def: { ...def, items: [{ ...def.items[0], name: 'Q' }] }, v: 2 }] });
const res = A.library.libImportApply(plan, 'both');
const copy = res.copies[0];
ok(copy && res.moved.X1 === copy.id && copy.name === 'Theirs (imported)' && A.libList().find(c => c.id === 'X1').name === 'Mine', 'Keep both answers which copy the file\'s component became · ' + JSON.stringify(res.moved));

// ---- DOF of an entry leave a suppressed component out
H.btn('#bAsm').click(); await until(() => S.design && S.design.env === 'asm');
const f1 = await H.ins(H.part('F1', H.rect(0, 0, 50, 50), 10)), f2 = await H.ins(H.part('F2', H.rect(0, 0, 20, 20), 10));
A.subasm.toggleSupItem(f2.id); await sleep(20);
const eD = saveLib('Sup dof');
ok(eD && eD.dof === 0 && eD.def.items.find(i => i.name === 'F2').sup, 'a suppressed floating component adds no DOF to the entry (0, the other one fixed) · ' + (eD && eD.dof));
H.end();
