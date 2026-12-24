// Library round 3 — version history and finding components in the Assembly, on the real OpenCascade kernel:
// - every Update keeps the version it replaces (the last 5) in IndexedDB; Version History… lists them and
//   Revert to version n brings that version's parts back as a new version (the one it replaces stays in the
//   history); a rename keeps no new version; the history survives a reload; Delete drops it;
// - Clean up unused part files keeps a part file only an earlier version uses, so reverting to it builds;
// - the Assembly's My Components is searched by description and tags too, favourites first.
import { asmHarness } from './lib/asm-harness.mjs';
import { fakeIDB } from './lib/fake-idb.mjs';

let H, ok, S, A, d, w, until, sleep;
const open = async o => { H = await asmHarness(o); ({ ok, S, A, d, w, until, sleep } = H); };
const modalBtn = re => [...d.querySelectorAll('#mbox .mf button')].find(b => re.test(b.textContent));
const modalOpen = () => d.getElementById('modal').classList.contains('open');
const mbtn = re => [...d.querySelectorAll('#cmenu button')].find(b => re.test(b.textContent));
const row = id => d.querySelector(`#libList [data-lib="${id}"]`);
const saveLib = name => { H.btn('#bAsmSaveLib').click(); d.getElementById('mLibName').value = name; modalBtn(/^(Save|Save as New)$/).click(); return A.libList().find(c => c.name === name); };
const update = () => { H.btn('#bAsmSaveLib').click(); modalBtn(/^Update/).click(); };
const ready = async () => { await A.library.libReady(); await A.cadSrc.srcReady(); await A.library.libSaved(); await A.cadSrc.srcsSaved(); await sleep(30); };
const vers = id => A.library.libVersions(id).map(v => v.v).join(',');
const names = c => c.def.items.map(i => i.name).join(',');

const disk = new Map();
await open({ setup: w => { w.indexedDB = fakeIDB(w, { data: disk }); } });
await ready();

// ---- version 1: Rail and Old block; version 2 drops Old block for New block; version 3 adds Stop
await H.ins(H.part('Rail', H.rect(0, 0, 200, 40), 20)); const old = await H.ins(H.part('Old block', H.rect(0, 0, 30, 30), 30));
const e1 = saveLib('Slide');
A.select(old.id); A.del(); await H.ins(H.part('New block', H.rect(0, 0, 40, 25), 25)); update();
await H.ins(H.part('Stop', H.rect(0, 0, 10, 40), 10)); update();
let c = A.libList().find(x => x.id === e1.id);
ok(c.v === 3 && vers(e1.id) === '2,1', 'two Updates: version 3, with versions 2 and 1 in its history · ' + vers(e1.id));
A.library.libRename(e1.id, 'Slide R');
ok(A.libList().find(x => x.id === e1.id).v === 3 && vers(e1.id) === '2,1', 'a rename is no new version');
await ready();
ok(disk.has('libver:' + e1.id) && disk.get('libver:' + e1.id).length === 2, 'the history is in IndexedDB');

// ---- Clean up keeps Old block's part file (only version 1 uses it)
H.btn('#bNew').click(); H.btn('#bDsgClose').click(); await sleep(20);
await A.cadSrc.cleanSrcs(); await ready();
ok(A.cadSrc.getSrc(old.src) && disk.has('src:' + old.src), 'Clean up unused part files keeps the part file only version 1 uses');

// ---- Version History… in the library's menu: revert to version 1
row(e1.id).querySelector('[data-lmore]').click();
const vh = mbtn(/^Version History/);
ok(vh && !vh.disabled && /Version 3 · 2 earlier versions kept/.test(vh.textContent), 'the menu has Version History… · ' + (vh && vh.textContent));
vh.click(); await sleep(20);
ok(modalOpen() && /Version 2/.test(d.getElementById('mbox').textContent) && modalBtn(/^Revert to version 1$/), 'it lists versions 2 and 1, each with Revert');
modalBtn(/^Revert to version 1$/).click(); await sleep(20);
c = A.libList().find(x => x.id === e1.id);
ok(c.v === 4 && names(c) === 'Rail,Old block' && c.name === 'Slide R' && vers(e1.id) === '3,2,1', 'Revert to version 1: version 4 with Rail and Old block, the name as it is now, version 3 in the history · ' + names(c) + ' · ' + vers(e1.id));
ok(/^Reverted Slide R to version 1: it is version 4 now/.test(H.toastT()), 'and says so · ' + H.toastT());
const pe = t => { const v = new w.MouseEvent(t, { clientX: 5, clientY: 5, bubbles: true, button: 0, buttons: 1 }); Object.defineProperty(v, 'pointerId', { value: 1 }); return v; };
row(e1.id).dispatchEvent(pe('pointerdown')); row(e1.id).dispatchEvent(pe('pointerup'));
const cu = S.doc.items.at(-1), sub = () => A.world.rt.get(cu.id)?.mov?.sub;
ok(await until(() => sub() && sub().doc.items.every(i => sub().rt.get(i.id)?.own.some(m => m.userData.cad)), 15000), 'the reverted version builds in the Layout (its old part file was kept)');

// ---- the last 5 only; a reload keeps them
for (let i = 0; i < 4; i++) A.library.libRevert(e1.id, 2 + (i % 2));
ok(A.libList().find(x => x.id === e1.id).v === 8 && A.library.libVersions(e1.id).length === 5 && vers(e1.id) === '7,6,5,4,3', 'eight versions: the history keeps the last 5 · ' + vers(e1.id));
await ready(); const st = H.storage(); H.close();
await open({ env: null, storage: st, setup: w => { w.indexedDB = fakeIDB(w, { data: disk }); } });
await ready();
ok(vers(e1.id) === '7,6,5,4,3', 'a reload keeps the history');

// ---- Delete drops it
const keep = A.libList().find(x => x.id === e1.id);
A.library.libDelete(e1.id); await ready();
ok(!disk.has('libver:' + e1.id) && !A.library.libVersions(e1.id).length, 'Delete drops its history too');
A.library.libSave({ ...keep, src: undefined }, { keepVersion: true }); await ready();

// ---- the Assembly's My Components: search by tags and description, favourites first
H.btn('#bAsm').click(); await until(() => S.design && S.design.env === 'asm');
H.btn('#bNew').click(); await H.ins(H.part('Cyl', H.rect(0, 0, 20, 20), 50));
const eA = saveLib('Alpha'); H.btn('#bNew').click(); await H.ins(H.part('Jaw', H.rect(0, 0, 20, 10), 5));
const eZ = saveLib('Zeta');
A.library.libEditProps(eZ.id, { tags: 'pneumatic, 2-jaw', desc: 'Parallel gripper' });
A.renderLib ? A.renderLib() : null;
const q = d.getElementById('q'), listed = () => [...d.querySelectorAll('#libList [data-alib]')].map(e => e.querySelector('b').textContent);
q.value = 'pneumatic'; q.dispatchEvent(new w.Event('input'));
ok(listed().join() === 'Zeta', 'searching "pneumatic" finds Zeta by its tag · ' + listed().join());
q.value = 'parallel grip'; q.dispatchEvent(new w.Event('input'));
ok(listed().join() === 'Zeta', 'and "parallel grip" by its description');
q.value = ''; q.dispatchEvent(new w.Event('input'));
const all0 = listed();
ok(all0.indexOf('Alpha') < all0.indexOf('Zeta'), 'by name, Alpha comes before Zeta · ' + all0.join(', '));
A.library.libToggleFav(eZ.id, true); q.dispatchEvent(new w.Event('input'));
const all1 = listed();
ok(all1[0] === '\u2605 Zeta' && all1.includes('Alpha'), 'a favourite comes first, with its star · ' + all1.join(', '));
H.end();
