// Library round 2 — Import with conflicts and Pack and Go, on the real OpenCascade kernel:
// - importing a component already here: the same → skipped; a newer version → updated; an older or a
//   different one → asks Keep mine / Replace / Keep both, and the toast says what was added, updated, skipped;
// - Export Component carries its version, so importing it back is "the same";
// - Pack and Go packs the Layout line with the library components placed in it and every part file into one
//   .pack.json; Open of that file in a fresh browser brings the components into My Components and opens the
//   line, whose copies build from the packed part files alone; a component that differs there asks first.
import { asmHarness } from './lib/asm-harness.mjs';

let H = await asmHarness();
let { A, S, d, w, ok } = H;
const modalOpen = () => d.getElementById('modal').classList.contains('open');
const modalBtn = re => [...d.querySelectorAll('#mbox .mf button')].find(b => re.test(b.textContent));
const mbtn = re => [...d.querySelectorAll('#cmenu button')].find(b => re.test(b.textContent));
const row = id => d.querySelector(`#libList [data-lib="${id}"]`);
const pick = (el, name, text) => { Object.defineProperty(el, 'files', { configurable: true, value: [{ name, text: async () => text }] }); el.dispatchEvent(new w.Event('change')); };
const importText = async text => { pick(d.getElementById('fLib'), 'components.json', text); await H.sleep(80); };
const exportLib = async () => { const n = H.saved.length; d.getElementById('lExport').click(); return (await H.file(n + 1)).text(); };
const pe = t => { const v = new w.MouseEvent(t, { clientX: 5, clientY: 5, bubbles: true, button: 0, buttons: 1 }); Object.defineProperty(v, 'pointerId', { value: 1 }); return v; };
const placeLib = id => { const en = row(id); en.dispatchEvent(pe('pointerdown')); en.dispatchEvent(pe('pointerup')); };
const subOf = id => A.world.rt.get(id)?.mov?.sub;
const subBuilt = id => { const s = subOf(id); return s && s.doc.items.every(i => { const r = s.rt.get(i.id); return r && r.own.some(m => m.userData.cad); }); };
const get = id => A.libList().find(c => c.id === id);

// ---- a component, version 1, exported; then version 2
await H.ins(H.part('Rail', H.rect(0, 0, 200, 40), 20)); await H.ins(H.part('Carriage', H.rect(0, 0, 40, 40), 20));
H.mate([H.PL(H.it('Carriage').id, 0, 0, -1), H.PL(H.it('Rail').id, 0, 0, 1)], 'coin'); H.mate([H.PL(H.it('Carriage').id, 0, -1, 0), H.PL(H.it('Rail').id, 0, -1, 0)], 'coin');
S.doc.title = 'Slide'; H.btn('#bAsmSaveLib').click(); modalBtn(/^Save$/).click();
const id = A.libList().find(c => c.name === 'Slide').id;
H.btn('#bDsgClose').click(); await H.sleep(20);
const v1 = await exportLib();
// the same file again: nothing changes, the toast says it was skipped
await importText(v1);
ok(!modalOpen() && get(id).v === 1 && /skipped/.test(H.toastT()) && !/added|updated/.test(H.toastT().replace(/^Import: /, '').replace(/skipped.*/, '')), 'importing what is already here skips it and says so · ' + H.toastT());
// version 2
row(id).querySelector('[data-lmore]').click(); mbtn(/^Open in Assembly/).click(); await H.sleep(20); if (modalOpen()) modalBtn(/^Open /).click();
await H.until(() => S.design && S.design.env === 'asm' && H.built());
await H.ins(H.part('Stop', H.rect(0, 0, 10, 40), 30));
H.btn('#bAsmSaveLib').click(); modalBtn(/^Update/).click();
H.btn('#bDsgClose').click(); await H.sleep(20);
ok(get(id).v === 2 && get(id).def.items.length === 3, 'Slide is version 2 with 3 parts');
const v2 = await exportLib();

// ---- an older export: asks; Keep mine keeps version 2
await importText(v1);
ok(modalOpen() && /version 1/.test(d.getElementById('mbox').textContent) && /older/.test(d.getElementById('mbox').textContent) && modalBtn(/^Keep mine$/) && modalBtn(/^Replace$/) && modalBtn(/^Keep both$/), 'an older export asks: Keep mine, Replace or Keep both, and says the file\'s is older');
ok(get(id).v === 2, 'nothing is put back while it asks');
modalBtn(/^Keep mine$/).click(); await H.sleep(20);
ok(get(id).v === 2 && get(id).def.items.length === 3 && /kept yours of 1/.test(H.toastT()), 'Keep mine: still version 2 · ' + H.toastT());
// Keep both: the file's as a copy
await importText(v1); modalBtn(/^Keep both$/).click(); await H.sleep(20);
const copy = A.libList().find(c => c.name === 'Slide (imported)');
ok(copy && copy.id !== id && copy.def.items.length === 2 && get(id).v === 2 && /added 1 as a copy/.test(H.toastT()), 'Keep both: the file\'s version 1 comes in as "Slide (imported)" beside version 2 · ' + H.toastT());
// Replace
await importText(v1); modalBtn(/^Replace$/).click(); await H.sleep(20);
ok(get(id).v === 1 && get(id).def.items.length === 2 && /updated 1/.test(H.toastT()), 'Replace: the file\'s version 1 · ' + H.toastT());
// a newer version updates without asking
await importText(v2);
ok(!modalOpen() && get(id).v === 2 && get(id).def.items.length === 3 && /updated 1/.test(H.toastT()), 'a newer version in the file updates it without asking · ' + H.toastT());
// Cancel imports nothing, not even the new ones
const lib = JSON.parse(v1); lib.components.push({ ...lib.components.find(c => c.id === id), id: 'brandnew', name: 'Brand new' });
await importText(JSON.stringify(lib)); ok(modalOpen() && /new component/.test(d.getElementById('mbox').textContent), 'with a conflict and a new one, the dialog says the new one comes in either way');
modalBtn(/^Cancel$/).click(); await H.sleep(20);
ok(!get('brandnew') && get(id).v === 2, 'Cancel imports nothing');
// Export Component carries the version: importing it back is the same
let n = H.saved.length; row(id).querySelector('[data-lmore]').click(); mbtn(/^Export Component/).click();
const cf = await (await H.file(n + 1)).text();
ok(JSON.parse(cf).lv === 2, 'Export Component writes the version');
pick(d.getElementById('fLib'), 'Slide.component.json', cf); await H.sleep(80);
ok(!modalOpen() && /skipped 1/.test(H.toastT()), 'importing it back: already here · ' + H.toastT());

// ---- Pack and Go: the line with a conveyor and two copies of Slide
H.btn('#bNew').click(); await H.sleep(20);
const conv = d.querySelector('#libList [data-pre]'); conv.dispatchEvent(pe('pointerdown')); conv.dispatchEvent(pe('pointerup'));
placeLib(id); placeLib(id); await H.sleep(50);
ok(S.doc.items.filter(i => i.lib === id).length === 2, 'the line: one preset and two copies of Slide');
S.doc.title = 'Packed line';
n = H.saved.length; H.btn('#lPack').click();
const packText = await (await H.file(n + 1)).text(), pk = JSON.parse(packText);
const keys = Object.keys(get(id).srcs);
ok(pk.kind === 'pack' && pk.line.items.length === S.doc.items.length && pk.components.length === 1 && pk.components[0].id === id && keys.every(k => pk.parts[k] && pk.parts[k].kind === 'part'), 'Pack and Go writes one .pack.json: the line, the one library component it uses and its part files · ' + pk.components.length + ' component, ' + Object.keys(pk.parts || {}).length + ' part files');
ok(/Packed Packed line/.test(H.toastT()), 'and says what it packed · ' + H.toastT());
H.close();

// ---- a fresh browser: Open the pack
H = await asmHarness({ env: null }); ({ A, S, d, w, ok } = H); await H.sleep(100);
ok(!A.libList().some(c => c.id === id), 'a fresh browser does not have Slide');
H.btn('#bOpen').click(); pick(d.getElementById('fOpen'), 'packed-line.pack.json', packText); await H.sleep(150);
const cps = S.doc.items.filter(i => i.lib === id);
ok(S.doc.title === 'Packed line' && S.doc.items.length === pk.line.items.length && cps.length === 2 && get(id) && get(id).v === 2, 'Open of the pack: the line is open and Slide version 2 is in My Components');
await H.until(() => cps.every(c => subBuilt(c.id)), 30000);
ok(cps.every(c => subBuilt(c.id)), 'both copies build from the packed part files alone');
// the same pack in a browser where Slide is different
const other = JSON.parse(packText).components[0]; other.v = 3; other.name = 'Slide (mine)';
A.library.libSave(other, { keepVersion: true });
H.btn('#bOpen').click(); pick(d.getElementById('fOpen'), 'packed-line.pack.json', packText); await H.sleep(150);
ok(modalOpen() && /Slide \(mine\)/.test(d.getElementById('mbox').textContent), 'a pack whose component differs from the one here asks first');
modalBtn(/^Keep mine$/).click(); await H.sleep(50);
ok(get(id).name === 'Slide (mine)' && get(id).v === 3 && S.doc.title === 'Packed line', 'Keep mine keeps the one here, and the line opens');
// Import of a pack takes its components and says Open loads the line
A.libDelete(id); await H.sleep(20);
pick(d.getElementById('fLib'), 'packed-line.pack.json', packText); await H.sleep(80);
ok(get(id) && get(id).v === 2 && /Open it to load its line/.test(H.toastT()), 'Import of a pack adds its components · ' + H.toastT());
H.end();
