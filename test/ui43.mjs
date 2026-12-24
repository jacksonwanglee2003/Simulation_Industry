// Library round 2 — library entries and pictures kept in IndexedDB, on the real OpenCascade kernel:
// - Save Assembly to Library writes the entry to IndexedDB (one record per entry), not to localStorage;
// - a reload lists it again once IndexedDB answers (the panel is drawn again), and a placed copy builds;
// - an older version's localStorage library and what IndexedDB already holds are merged, newest wins,
//   and localStorage is emptied;
// - a delete made before IndexedDB answers is not undone by IndexedDB's copy;
// - the page hidden while a write is on its way keeps a copy in localStorage, merged on the next start;
// - the Storage panel says where things are kept and how much (navigator.storage.estimate), and
//   "Clean up unused part files" drops part files nothing uses, from memory and from IndexedDB.
import { asmHarness } from './lib/asm-harness.mjs';
import { fakeIDB } from './lib/fake-idb.mjs';

const disk = new Map();
const est = w => Object.defineProperty(w.navigator, 'storage', { configurable: true, value: { estimate: async () => ({ usage: 3 * 1048576, quota: 200 * 1048576 }) } });
let H = await asmHarness({ setup: w => { w.indexedDB = fakeIDB(w, { data: disk }); est(w); } });
let { A, S, d, w, ok } = H;
const L = () => A.library;
const modalOpen = () => d.getElementById('modal').classList.contains('open');
const modalBtn = re => [...d.querySelectorAll('#mbox .mf button')].find(b => re.test(b.textContent));
const saveLib = name => { H.btn('#bAsmSaveLib').click(); d.getElementById('mLibName').value = name; modalBtn(/^(Save|Save as New)$/).click(); return A.libList().find(c => c.name === name); };

// ---- save: IndexedDB, not localStorage
await H.ins(H.part('Rail', H.rect(0, 0, 200, 40), 20)); await H.ins(H.part('Carriage', H.rect(0, 0, 40, 40), 20));
H.mate([H.PL(H.it('Carriage').id, 0, 0, -1), H.PL(H.it('Rail').id, 0, 0, 1)], 'coin');
await L().libReady();
ok(L().libMode() === 'idb', 'with IndexedDB the library is kept there');
const e1 = saveLib('Slide');
await L().libSaved(); await H.sleep(30);
ok(e1 && disk.has('lib:' + e1.id) && disk.get('lib:' + e1.id).name === 'Slide' && !disk.get('lib:' + e1.id).srcs, 'Save to Library writes one IndexedDB record for the entry, naming its part files without a copy');
ok(Object.keys(e1.srcs || {}).every(k => disk.has('src:' + k)), 'its part files are in IndexedDB once, as part sources');
ok(w.localStorage.getItem('vsim3d-lib') === null, 'nothing of the library in localStorage');
const e2 = saveLib('Slide B');
await L().libSaved(); await H.sleep(30);
H.btn('#bDsgClose').click(); await H.sleep(20);
const st1 = H.storage(); H.close();

// ---- reload: listed again once IndexedDB answers, in the order saved
H = await asmHarness({ env: null, storage: st1, setup: w => { w.indexedDB = fakeIDB(w, { data: disk }); est(w); } }); ({ A, S, d, w, ok } = H);
await L().libReady(); await H.sleep(30);
const mine = A.libList().filter(c => c.src === 'local').map(c => c.name);
ok(mine.join() === 'Slide,Slide B', 'after a reload both entries are back, in the order saved · ' + mine.join());
ok(!!d.querySelector(`#libList [data-lib="${e1.id}"]`) && !!d.querySelector(`#libList [data-lib="${e2.id}"]`), 'and the panel lists them (drawn again when IndexedDB answered)');
ok(/ISO-10303|Boss-Extrude/.test(JSON.stringify(A.libList().find(c => c.id === e1.id).srcs || {})), 'the entry has its part files again');
H.close();

// ---- a delete before IndexedDB answers stays deleted
H = await asmHarness({ env: null, storage: st1, setup: w => { w.indexedDB = fakeIDB(w, { data: disk }); est(w); } }); ({ A, S, d, w, ok } = H);
ok(L().libMode() === 'wait', 'the page opens before IndexedDB answers');
L().libDelete(e2.id);
await L().libReady(); await L().libSaved(); await H.sleep(30);
ok(!A.libList().some(c => c.id === e2.id) && !disk.has('lib:' + e2.id) && disk.has('lib:' + e1.id), 'Slide B deleted before IndexedDB answered is not brought back, and leaves IndexedDB');
// ---- hidden while a write is on its way: a copy in localStorage
const e3 = L().libSave({ name: 'Quick one', def: JSON.parse(JSON.stringify(A.libList().find(c => c.id === e1.id).def)) });
w.dispatchEvent(new w.Event('pagehide'));
const lsCopy = H.storage(), diskCopy = new Map(disk); diskCopy.__made = true;
ok(!diskCopy.has('lib:' + e3.id) && /Quick one/.test(lsCopy['vsim3d-lib'] || ''), 'the page is closed before the write lands: the new entry is kept in localStorage meanwhile');
await L().libSaved(); await H.sleep(30);
ok(disk.has('lib:' + e3.id) && w.localStorage.getItem('vsim3d-lib') === null, 'and once the write lands it is only in IndexedDB');
H.close();
H = await asmHarness({ env: null, storage: lsCopy, setup: w => { w.indexedDB = fakeIDB(w, { data: diskCopy }); est(w); } }); ({ A, S, d, w, ok } = H);
await L().libReady(); await L().libSaved(); await H.sleep(30);
ok(A.libList().some(c => c.id === e3.id) && A.libList().some(c => c.id === e1.id) && diskCopy.has('lib:' + e3.id) && w.localStorage.getItem('vsim3d-lib') === null, 'the next start merges that copy with IndexedDB and moves it over');
H.close();

// ---- an older version's library in localStorage, and IndexedDB holding another entry
const disk2 = new Map([['lib:old2', { id: 'old2', name: 'In IDB', def: { items: [], mates: [], drivers: [] }, v: 3, at: 2000 }], ['lib:both', { id: 'both', name: 'Both (IDB, newer)', def: { items: [], mates: [], drivers: [] }, v: 2, at: 5000 }]]);
disk2.__made = true;
const legacy = { 'vsim3d-lib': JSON.stringify({ components: [{ id: 'old1', name: 'In localStorage', def: { items: [], mates: [], drivers: [] }, v: 1, at: 1000 }, { id: 'both', name: 'Both (local, older)', def: { items: [], mates: [], drivers: [] }, v: 1, at: 1500 }], deleted: [] }) };
H = await asmHarness({ env: null, storage: legacy, setup: w => { w.indexedDB = fakeIDB(w, { data: disk2 }); est(w); } }); ({ A, S, d, w, ok } = H);
ok(A.libList().some(c => c.id === 'old1'), 'an older version\'s localStorage library is listed at once');
await L().libReady(); await L().libSaved(); await H.sleep(30);
const names = A.libList().filter(c => c.src === 'local').map(c => c.name);
ok(names.includes('In localStorage') && names.includes('In IDB') && names.includes('Both (IDB, newer)') && !names.includes('Both (local, older)'), 'merged with IndexedDB, the newer copy of an entry wins · ' + names.join(', '));
ok(disk2.has('lib:old1') && w.localStorage.getItem('vsim3d-lib') === null, 'and moved to IndexedDB, localStorage emptied');
H.close();

// ---- the Storage panel and the clean-up of unused part files
H = await asmHarness({ storage: null, setup: w => { w.indexedDB = fakeIDB(w, { data: disk }); est(w); } }); ({ A, S, d, w, ok } = H);
await L().libReady(); await A.cadSrc.srcReady();
const junk = await H.ins(H.part('Scrap', H.rect(0, 0, 33, 17), 7)), jk = junk.src;
A.select(junk.id); A.del();
await A.cadSrc.srcsSaved(); await H.sleep(30);
ok(disk.has('src:' + jk), 'a part inserted and deleted again: its part file is still kept (Undo could bring it back)');
H.btn('#bDsgClose').click(); await H.sleep(20);
const un = A.cadSrc.unusedSrcs();
ok(un.keys.includes(jk) && !un.keys.some(k => A.libList().some(c => c.srcs && c.srcs[k])), 'back on the line, nothing uses it any more (nor anything a library component uses) · ' + un.keys.length + ' unused');
H.btn('#lStorage').click(); await H.sleep(30);
const txt = d.getElementById('mbox').textContent;
ok(modalOpen() && /Browser storage/.test(txt) && /IndexedDB/.test(txt) && /3\.0 MB/.test(txt) && /200\.0 MB/.test(txt) && /197\.0 MB free/.test(txt), 'Storage… shows where things are kept and used / free from the browser · ' + txt.slice(0, 200));
ok(/Library components saved here/.test(txt) && new RegExp('Part files nothing uses any more\\s*' + un.keys.length + ' ·').test(txt), 'it counts the library, the part files and the one unused part file');
modalBtn(/Clean up unused part files/).click(); await H.sleep(60); await A.cadSrc.srcsSaved(); await H.sleep(30);
ok(!A.cadSrc.getSrc(jk) && !disk.has('src:' + jk), 'Clean up removes it from memory and from IndexedDB · ' + H.toastT());
ok(Object.keys(A.libList().find(c => c.id === e1.id).srcs || {}).every(k => disk.has('src:' + k) && A.cadSrc.getSrc(k)), 'the part files of library components stay');
ok(new RegExp('Removed ' + un.keys.length + ' unused part file').test(H.toastT()), 'and says what it removed');
H.end();
