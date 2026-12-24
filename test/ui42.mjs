// Browser storage, on the real OpenCascade kernel: STEP text is too big for localStorage (about 5 MB).
// - Without IndexedDB and with localStorage full, the page says so (a dialog the first time), nothing is
//   lost while it stays open, the library still exports everything, and a save to the library that cannot
//   be kept says so and leaves the assembly open.
// - With IndexedDB (a small in-memory one here) part sources go there, sources and library entries an
//   older version kept in localStorage move over, the library keeps each part file once, a reload reads
//   them back and builds the parts, and a full IndexedDB is reported too.
import { asmHarness } from './lib/asm-harness.mjs';
import { fakeIDB, smallStorage } from './lib/fake-idb.mjs';

const pick = (H, el, name, text) => { Object.defineProperty(el, 'files', { configurable: true, value: [{ name, text: async () => text }] }); el.dispatchEvent(new H.w.Event('change')); };
const modalOpen = H => H.d.getElementById('modal').classList.contains('open');
const modalText = H => H.d.getElementById('mbox').textContent;
const modalBtn = (H, re) => [...H.d.querySelectorAll('#mbox .mf button')].find(b => re.test(b.textContent));
const placeLib = (H, id) => { const en = H.d.querySelector(`#libList [data-lib="${id}"]`); const p = t => { const v = new H.w.MouseEvent(t, { clientX: 5, clientY: 5, bubbles: true, button: 0, buttons: 1 }); Object.defineProperty(v, 'pointerId', { value: 1 }); return v; }; en.dispatchEvent(p('pointerdown')); en.dispatchEvent(p('pointerup')); };
const subBuilt = H => { const c = H.S.doc.items.at(-1), s = c && c.type === 'custom' && H.A.world.rt.get(c.id).mov.sub; return s && s.doc.items.every(i => { const r = s.rt.get(i.id); return r && r.own.some(m => m.userData.cad); }); };

// ---- a STEP file to work with (about 33 kB)
let H = await asmHarness();
await H.ins(H.part('Rail', H.rect(0, 0, 200, 40), 20)); await H.ins(H.part('Carriage', H.rect(0, 0, 40, 40), 20));
let n0 = H.saved.length; H.btn('#bAsmStep').click();
const stepText = await (await H.file(n0 + 1)).text();
H.close();

// ==== no IndexedDB, localStorage of 20 000 characters
let lim = null;
H = await asmHarness({ setup: w => { lim = smallStorage(w, 20000); } });
let { A, S, d, ok } = H;
ok(await A.cadSrc.srcReady().then(() => A.cadSrc.srcMode()) === 'local', 'without IndexedDB part files are kept in localStorage');
pick(H, H.btn('#fAsmIns'), 'slide.step', stepText); await H.until(() => S.doc.items.length === 2 && H.built());
await A.cadSrc.srcsSaved(); await H.sleep(20);
ok(modalOpen(H) && /storage is full/i.test(modalText(H)) && /part files/i.test(modalText(H)) && modalBtn(H, /Export Library/), 'the STEP file does not fit: a dialog says the part files could not be kept, with Export Library');
ok(!H.w.localStorage.getItem('vsim3d-srcs') || !/ISO-10303/.test(H.w.localStorage.getItem('vsim3d-srcs')), 'the STEP text is not in localStorage');
H.d.querySelector('#mbox .mf button').click();
ok(H.built() && /ISO-10303/.test(A.cadSrc.getSrc(S.doc.items[0].src).text), 'the parts are built and the source stays in memory: nothing is lost while the page is open');
pick(H, H.btn('#fAsmIns'), 'slide2.step', stepText.replace('Rail', 'Rail2')); await H.until(() => S.doc.items.length === 4 && H.built());
await A.cadSrc.srcsSaved(); await H.sleep(20);
ok(!modalOpen(H), 'the dialog does not come back on every save');
// Save to Library still works (the entry is small, it names its part files)
H.btn('#bAsmSaveLib').click();
ok(modalOpen(H) && H.d.getElementById('mLibName'), 'Save to Library asks for a name');
H.d.getElementById('mLibName').value = 'Big slide'; modalBtn(H, /^Save$/).click();
const big = A.libList().find(c => c.name === 'Big slide');
ok(big && /ISO-10303/.test(Object.values(big.srcs || {})[0]?.text || ''), 'the component is saved, and in this page it has its STEP text');
ok(!/ISO-10303/.test(H.w.localStorage.getItem('vsim3d-lib') || ''), 'the library in localStorage does not carry a second copy of the STEP text');
n0 = H.saved.length; H.d.getElementById('lExport').click();
const libText = await (await H.file(n0 + 1)).text();
ok(/ISO-10303/.test(libText) && JSON.parse(libText).components.some(c => c.name === 'Big slide'), 'Export Library writes the component with its STEP text');
// a library save that the browser cannot keep at all
lim.limit = 0;
H.btn('#bAsmSaveLib').click(); H.d.getElementById('mLibName').value = 'Too big'; modalBtn(H, /^Save( as New)?$/).click();
ok(!A.libList().some(c => c.name === 'Too big') && S.design && S.design.env === 'asm' && S.doc.items.length === 4, 'when even the entry cannot be kept, it is not listed and the assembly stays open');
H.close();

// ==== IndexedDB: an older version's localStorage moves over
const disk = new Map(), old = JSON.parse(libText), ent = old.components.find(c => c.name === 'Big slide');
const legacy = { 'vsim3d-lib': JSON.stringify({ components: [ent], deleted: [] }), 'vsim3d-srcs': JSON.stringify(ent.srcs) };
let idbLog = [];
H = await asmHarness({ env: null, storage: legacy, setup: w => { const f = fakeIDB(w, { data: disk, log: idbLog }); w.indexedDB = f; } });
({ A, S, d, ok } = H);
await A.cadSrc.srcReady(); await A.cadSrc.srcsSaved(); await H.sleep(50); await A.cadSrc.srcsSaved(); await H.sleep(50);
const key = Object.keys(ent.srcs)[0];
ok(A.cadSrc.srcMode() === 'idb', 'with IndexedDB part files are kept there');
ok(disk.has('src:' + key) && /ISO-10303/.test(disk.get('src:' + key).text), 'the STEP source moved to IndexedDB');
ok(H.w.localStorage.getItem('vsim3d-srcs') === null, 'and left localStorage');
await A.library.libReady(); await A.library.libSaved(); await H.sleep(50);
ok(A.library.libMode() === 'idb' && disk.has('lib:' + ent.id) && !disk.get('lib:' + ent.id).srcs, 'the library entry moved to IndexedDB too, without a second copy of the part file');
ok(H.w.localStorage.getItem('vsim3d-lib') === null, 'and left localStorage');
ok(/ISO-10303/.test(A.libList().find(c => c.name === 'Big slide')?.srcs?.[key]?.text || ''), 'the entry still has it when the library reads it');
placeLib(H, ent.id); await H.until(() => subBuilt(H));
ok(subBuilt(H), 'placed in the line, it is built');
await H.sleep(400);
const store2 = H.storage();
H.close();

// ---- reload: localStorage and IndexedDB as they were, nothing in memory
H = await asmHarness({ env: null, storage: store2, setup: w => { w.indexedDB = fakeIDB(w, { data: disk }); } });
({ A, S, d, ok } = H);
ok(A.cadSrc.srcMode() === 'wait' || A.cadSrc.srcMode() === 'idb', 'the page opens before IndexedDB answers');
const cu = S.doc.items.find(i => i.type === 'custom' && i.lib === ent.id);
await H.until(() => { const s = cu && A.world.rt.get(cu.id).mov.sub; return s && s.doc.items.every(i => s.rt.get(i.id).own.some(m => m.userData.cad)); }, 30000);
const s2 = cu && A.world.rt.get(cu.id).mov.sub;
ok(s2 && s2.doc.items.every(i => s2.rt.get(i.id).own.some(m => m.userData.cad)), 'after a reload the placed copy is built from the STEP text in IndexedDB');
ok(/ISO-10303/.test(A.libList().find(c => c.name === 'Big slide')?.srcs?.[key]?.text || ''), 'and the library entry has its part file again');
ok(d.getElementById('lStore').textContent.includes('Part files kept in this browser'), 'the library panel says how much is kept: ' + d.getElementById('lStore').textContent);
n0 = H.saved.length; d.getElementById('lExport').click();
ok(/ISO-10303/.test(await (await H.file(n0 + 1)).text()), 'Export Library after the reload carries the STEP text');
H.close();

// ---- a full IndexedDB is reported
H = await asmHarness({ setup: w => { w.indexedDB = fakeIDB(w, { limit: 5000 }); } });
({ A, S, d, ok } = H);
pick(H, H.btn('#fAsmIns'), 'slide.step', stepText); await H.until(() => S.doc.items.length === 2 && H.built());
await A.cadSrc.srcsSaved(); await H.sleep(20);
ok(A.cadSrc.srcMode() === 'idb' && modalOpen(H) && /storage is full/i.test(modalText(H)), 'a full IndexedDB is reported the same way');
ok(H.built(), 'and the parts are still there');
H.end();
