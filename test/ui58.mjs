// Test agent, round 2 — the browser storage as a user lives with it, on the real OpenCascade kernel:
// - an older version's data (no IndexedDB: library and part files in localStorage, one entry still carrying
//   its part files inside it) moves to IndexedDB on the next start, localStorage is emptied, and the line's
//   placed copy and the entries still build after another reload from IndexedDB alone;
// - Clean up unused part files never removes a file that the line's Undo, the Assembly draft or a placed
//   copy of a deleted entry still needs (Undo after the clean-up builds), but does remove a truly unused one;
// - the page closed right after Save to Library while the new part file is still being written: the entry
//   must still build on the next start;
// - IndexedDB full while a STEP part file is written: Save to Library must not say the component was saved
//   when its part file was not kept (after a reload the entry cannot build).
import { asmHarness } from './lib/asm-harness.mjs';
import { fakeIDB } from './lib/fake-idb.mjs';
import { gearbox } from './lib/step-fixtures.mjs';
import { kernel } from './lib/kernel.mjs';

const k = await kernel(), GB = await gearbox(k);
let H = await asmHarness(), { ok, S, A, d, w, until, sleep } = H;
const refresh = () => ({ ok, S, A, d, w, until, sleep } = H);
const modalBtn = re => [...d.querySelectorAll('#mbox .mf button')].find(b => re.test(b.textContent));
const modalOpen = () => d.getElementById('modal').classList.contains('open');
const saveLib = name => { H.btn('#bAsmSaveLib').click(); d.getElementById('mLibName').value = name; modalBtn(/^(Save|Save as New)$/).click(); return A.libList().find(c => c.name === name); };
const pe = t => { const v = new w.MouseEvent(t, { clientX: 5, clientY: 5, bubbles: true, button: 0, buttons: 1 }); Object.defineProperty(v, 'pointerId', { value: 1 }); return v; };
const placeLib = id => { const en = d.querySelector(`#libList [data-lib="${id}"]`); en.dispatchEvent(pe('pointerdown')); en.dispatchEvent(pe('pointerup')); };
const subOf = id => A.world.rt.get(id)?.mov?.sub;
const subBuilt = id => { const s = subOf(id); return !!s && s.doc.items.every(i => s.rt.get(i.id)?.own.some(m => m.userData.cad)); };
const builds = async id => { await until(() => subBuilt(id), 15000); return subBuilt(id); };
const ready = async () => { await A.library.libReady(); await A.cadSrc.srcReady(); await A.library.libSaved(); await A.cadSrc.srcsSaved(); await sleep(30); };

// ---- an older version, no IndexedDB: everything in localStorage
await H.ins(H.part('Rail', H.rect(0, 0, 200, 40), 20)); await H.ins(H.part('Carriage', H.rect(0, 0, 40, 40), 20));
H.mate([H.PL(H.it('Carriage').id, 0, 0, -1), H.PL(H.it('Rail').id, 0, 0, 1)], 'coin');
const eA = saveLib('Old slide');
H.btn('#bNew').click(); await H.ins(H.part('Bar', H.rect(0, 0, 120, 10), 10));
const eB = saveLib('Old bar');
H.btn('#bDsgClose').click(); await sleep(20);
placeLib(eA.id); const cpA = S.doc.items.at(-1); await builds(cpA.id); await sleep(400);
const old = H.storage();
ok(old['vsim3d-lib'] && old['vsim3d-srcs'] && A.library.libMode() === 'local', 'without IndexedDB the library and the part files are in localStorage');
// the oldest format: the bar's part file only inside its entry
const lib0 = JSON.parse(old['vsim3d-lib']), srcs0 = JSON.parse(old['vsim3d-srcs']);
const barKey = lib0.components.find(c => c.id === eB.id).def.items[0].src;
lib0.components.find(c => c.id === eB.id).srcs = { [barKey]: srcs0[barKey] }; delete srcs0[barKey];
old['vsim3d-lib'] = JSON.stringify(lib0); old['vsim3d-srcs'] = JSON.stringify(srcs0);
H.close();

// ---- the next start with IndexedDB: moved over
const disk = new Map();
H = await asmHarness({ env: null, storage: old, setup: w => { w.indexedDB = fakeIDB(w, { data: disk }); } }); refresh();
await ready(); await sleep(100); await ready();
ok(A.library.libMode() === 'idb' && disk.has('lib:' + eA.id) && disk.has('lib:' + eB.id) && disk.has('src:' + barKey) && Object.keys(JSON.parse(old['vsim3d-srcs'])).every(kk => disk.has('src:' + kk)), 'the next start moves the entries and every part file (also the one inside an entry) to IndexedDB');
ok(w.localStorage.getItem('vsim3d-lib') === null && w.localStorage.getItem('vsim3d-srcs') === null, 'and empties localStorage of them');
const cA = S.doc.items.find(i => i.lib === eA.id);
ok(cA && await builds(cA.id), 'the line\'s copy of Old slide builds');
const after = H.storage(); H.close();
H = await asmHarness({ env: null, storage: after, setup: w => { w.indexedDB = fakeIDB(w, { data: disk }); } }); refresh();
await ready();
placeLib(eB.id); const cB = S.doc.items.at(-1);
ok(await builds(cB.id) && await builds(S.doc.items.find(i => i.lib === eA.id).id), 'another reload, from IndexedDB alone: both entries build');

// ---- Clean up unused part files keeps what Undo, the Assembly draft and placed copies need
H.btn('#bAsm').click(); await until(() => S.design && S.design.env === 'asm'); H.btn('#bNew').click();
const pAsm = await H.ins(H.part('Draft part', H.rect(0, 0, 33, 33), 33));
const pTmp = await H.ins(H.part('Temp part', H.rect(0, 0, 44, 22), 11));
A.select(pAsm.id); A.del(); // the draft keeps Temp part; Draft part is only in the Assembly's Undo
const eT = saveLib('Temp');
H.btn('#bDsgClose').click(); await sleep(20);
placeLib(eT.id); const cT = S.doc.items.at(-1); await builds(cT.id);
d.querySelector(`#libList [data-lib="${eT.id}"] [data-ldel]`).click(); modalBtn(/^Delete$/).click();
A.select(cT.id); A.del(); // Temp's part file: only the line's Undo needs it now (and the Assembly draft)
H.btn('#bAsm').click(); await until(() => S.design && S.design.env === 'asm' && H.built());
A.select(H.it('Temp part').id); A.del(); // ... and now only the line's Undo (kept aside while the Assembly is open)
const junk = await H.ins(H.part('Junk', H.rect(0, 0, 7, 7), 7)); A.select(junk.id); A.del();
H.btn('#bNew').click(); // the Assembly's own Undo is gone with New
await A.cadSrc.srcsSaved();
H.btn('#lStorage').click(); await sleep(20); modalBtn(/Clean up unused part files/).click(); await sleep(80); await A.cadSrc.srcsSaved(); await sleep(30);
if (modalOpen()) modalBtn(/^(Close|OK)$/)?.click();
ok(A.cadSrc.getSrc(pTmp.src) && disk.has('src:' + pTmp.src), 'Clean up keeps the part file that only the line\'s Undo needs (a placed copy of a deleted entry, deleted from the line)');
ok(!A.cadSrc.getSrc(junk.src), 'and removes one nothing can bring back · ' + H.toastT());
H.btn('#bDsgClose').click(); await sleep(20);
A.undo(); await sleep(20);
const back = S.doc.items.find(i => i.id === cT.id);
ok(back && await builds(back.id), 'Undo on the line brings the copy back and it builds');
H.close();

// ---- the page closed right after Save to Library while the new part file is still being written
const disk2 = new Map(); let slow = 1;
H = await asmHarness({ setup: w => { w.indexedDB = fakeIDB(w, { data: disk2, delay: () => slow }); } }); refresh();
await ready(); slow = 5000;
const fresh = await H.ins(H.part('Fresh', H.rect(0, 0, 55, 25), 15));
const eF = saveLib('Fresh one');
w.dispatchEvent(new w.Event('pagehide'));
const ls = H.storage(), snap = new Map(disk2); snap.__made = true;
ok(!snap.has('src:' + fresh.src), 'the page is closed before the part file reached IndexedDB');
H.close();
H = await asmHarness({ env: null, storage: ls, setup: w => { w.indexedDB = fakeIDB(w, { data: snap }); } }); refresh();
await ready();
const eF2 = A.libList().find(c => c.id === eF.id);
let built = false; if (eF2) { placeLib(eF2.id); built = await builds(S.doc.items.at(-1).id); }
ok(eF2 && built, 'the next start lists Fresh one and it builds (its part file was kept with the entry) · ' + (eF2 ? 'listed, ' + (built ? 'builds' : 'does not build: ' + H.toastT()) : 'not listed'));
H.close();

// ---- IndexedDB full while a STEP part file is written
const disk3 = new Map();
H = await asmHarness({ setup: w => { w.indexedDB = fakeIDB(w, { data: disk3, limit: 40000 }); } }); refresh();
await ready();
const fi = d.getElementById('fAsmIns');
Object.defineProperty(fi, 'files', { configurable: true, value: [{ name: 'gearbox.step', text: async () => GB }] }); fi.dispatchEvent(new w.Event('change'));
await until(() => S.doc.items.length >= 7 && H.built()); await A.cadSrc.srcsSaved(); await sleep(30);
ok(modalOpen() && /storage is full/i.test(d.getElementById('mbox').textContent), 'the 60 kB STEP file does not fit: the page says the part files could not be kept');
modalBtn(/^Close$/).click();
const eG = saveLib('Big gearbox'); await A.library.libSaved(); await sleep(30);
const said = H.toastT();
const st3 = H.storage(); H.close();
H = await asmHarness({ env: null, storage: st3, setup: w => { w.indexedDB = fakeIDB(w, { data: disk3, limit: 40000 }); } }); refresh();
await ready();
const eG2 = A.libList().find(c => c.id === eG.id);
let gb = false; if (eG2) { placeLib(eG2.id); gb = await builds(S.doc.items.at(-1).id); }
ok(gb || !/^Saved/.test(said), 'Save to Library of a component whose STEP part file could not be kept either keeps it or does not say "Saved" · said "' + said.slice(0, 60) + '", after a reload ' + (eG2 ? (gb ? 'builds' : 'listed but cannot build') : 'not listed'));
H.end();
