// Save Assembly to Library and the library manager, on the real OpenCascade kernel:
// - Save to Library in the Assembly environment keeps the assembly as a static component in one step
//   (name and category asked), and it runs in the Layout as placed;
// - Open in Assembly opens a library component there; Save to Library then offers Update, which makes a
//   new version and keeps the motions of the entry; placed copies offer the update; Add Motion from such
//   an assembly carries the entry's motions and updates the same entry;
// - a library component goes into an assembly as its parts and mates, by click or drag;
// - My Components: category filter, sort, facts (parts, motions, DOF, size), Rename, Duplicate, Export
//   Component, Delete with confirm, right-click menu.
import { asmHarness } from './lib/asm-harness.mjs';
const H = await asmHarness();
const { A, S, d, w, ok, ins, part, rect, circ, PL, AX, mate, near } = H;
const L = A.library;
const id = n => H.it(n).id;
const modalOpen = () => d.getElementById('modal').classList.contains('open');
const modalBtn = re => [...d.querySelectorAll('#mbox .mf button')].find(b => re.test(b.textContent));
const field = (k, v) => { const el = d.querySelector(`#pane [data-k="${k}"]`); if (!el) return false; el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); return true; };
const pe = (t, x = 5, y = 5, o = {}) => { const v = new w.MouseEvent(t, { clientX: x, clientY: y, bubbles: true, button: 0, buttons: 1, ...o }); Object.defineProperty(v, 'pointerId', { value: 1 }); Object.defineProperty(v, 'pointerType', { value: 'mouse' }); return v; };
const row = eid => d.querySelector(`#libList [data-lib="${eid}"]`);
const placeLib = eid => { const en = row(eid); en.dispatchEvent(pe('pointerdown')); en.dispatchEvent(pe('pointerup')); };
const sub = () => { const c = S.doc.items.at(-1); return c && c.type === 'custom' && A.world.rt.get(c.id).mov.sub; };
const subBuilt = () => { const s = sub(); return s && s.doc.items.every(i => { const r = s.rt.get(i.id); return r && r.own.some(m => m.userData.cad); }); };

// ---- an assembly: a base plate, a block on it (fully mated), a pin in the block's hole (free to turn)
await ins(part('Plate', rect(0, 0, 120, 80), 10));
const blkSk = rect(0, 0, 40, 40); A.sketch.addCircle(blkSk, [20, 20], 6);
await ins(part('Block', blkSk, 30)); await ins(part('Pin', circ(6), 50));
mate([PL(id('Block'), 0, 0, -1), PL(id('Plate'), 0, 0, 1)]); mate([PL(id('Block'), -1, 0, 0), PL(id('Plate'), -1, 0, 0)]); mate([PL(id('Block'), 0, -1, 0), PL(id('Plate'), 0, -1, 0)]);
mate([AX(id('Pin')), AX(id('Block'))], 'conc'); mate([PL(id('Pin'), 0, 0, -1), PL(id('Block'), 0, 0, -1)]);
ok(H.allOk() && S.dof[id('Block')].n === 0 && S.dof[id('Pin')].n === 1, 'the assembly: the block fully defined, the pin free to turn ' + H.dofs());
S.doc.title = 'Pin block';

// ---- Save to Library: one step, name and category
ok(H.btn('#bAsmSaveLib') && w.getComputedStyle(H.btn('#bAsmSaveLib')).display !== 'none', 'the Assembly has Save to Library');
H.btn('#bAsmSaveLib').click();
ok(modalOpen() && d.getElementById('mLibName').value === 'Pin block' && d.getElementById('mLibCat'), 'it asks for the name (the assembly\'s title) and a category');
d.getElementById('mLibCat').value = 'Fixtures'; modalBtn(/^Save$/).click();
const ent = () => A.libList().find(c => c.name === 'Pin block');
const e1 = ent();
ok(e1 && e1.v === 1 && e1.meta.cat === 'Fixtures' && e1.def.items.length === 3 && e1.def.mates.length === 5 && !e1.def.drivers.length && e1.dof === 1, 'saved as a static component, version 1, in Fixtures, with 1 DOF left');
ok(S.design && S.design.env === 'asm' && S.doc.fromLib && S.doc.fromLib.id === e1.id, 'the Assembly stays open, now linked to the entry');
A.undo(); ok(S.doc.fromLib && S.doc.fromLib.id === e1.id && S.doc.mates.length === 4, 'Undo takes the last mate back and keeps the link'); A.redo();
ok(Object.keys(e1.srcs).length === 3, 'the entry carries the three part files');

// ---- placed in the Layout it stays as assembled
H.btn('#bDsgClose').click(); await H.sleep(20);
ok(row(e1.id) && /3 parts/.test(row(e1.id).textContent) && /1 DOF/.test(row(e1.id).textContent) && /kB|B\b/.test(row(e1.id).textContent), 'My Components shows its parts, DOF and size: ' + row(e1.id).querySelector('small').textContent);
placeLib(e1.id); await H.until(subBuilt);
ok(subBuilt(), 'placed in the Layout, it is built');
const c1 = S.doc.items.at(-1);

// ---- Open in Assembly, change it, Update
ok(row(e1.id).querySelector('[data-lasm]'), 'the entry has Open in Assembly');
row(e1.id).querySelector('[data-lasm]').click(); await H.sleep(10);
if (modalOpen()) modalBtn(/^Open /).click();
await H.until(() => S.design && S.design.env === 'asm' && S.doc.items.length === 3 && H.built());
ok(S.design.env === 'asm' && S.doc.title === 'Pin block' && S.doc.fromLib.id === e1.id && S.doc.mates.length === 5, 'Open in Assembly opens its parts and mates in the Assembly, linked to the entry');
await ins(part('Cap', circ(10), 5)); mate([AX(id('Cap')), AX(id('Pin'))], 'conc'); mate([PL(id('Cap'), 0, 0, -1), PL(id('Pin'), 0, 0, 1)]);
ok(H.allOk() && S.doc.items.length === 4, 'a cap is added on the pin');
H.btn('#bAsmSaveLib').click();
ok(modalBtn(/^Update Pin block/) && modalBtn(/^Save as New/), 'Save to Library now offers Update and Save as New');
modalBtn(/^Update/).click();
ok(ent().id === e1.id && ent().v === 2 && ent().def.items.length === 4 && ent().meta.cat === 'Fixtures' && A.libList().filter(c => c.name.startsWith('Pin block')).length === 1, 'Update makes version 2 of the same entry, with the cap');

// ---- Add Motion from the linked assembly: give it a motion, Save to Library updates the same entry
H.btn('#bAsmLib').click(); await H.until(() => S.design.env === 'comp' && H.built() && S.dof[id('Pin')]);
ok(S.doc.lib === e1.id && S.doc.meta && S.doc.meta.cat === 'Fixtures', 'Add Motion carries the link and the properties');
A.select(id('Pin')); A.partAction('adddrv:' + S.dof[id('Pin')].free.findIndex(f => f.k === 'rot'));
const dv = S.doc.drivers[0]; field(`drv.${dv.id}.mode`, 'cont'); field(`drv.${dv.id}.v`, '90');
H.btn('#bDsgSave').click(); await H.sleep(50);
ok(ent().id === e1.id && ent().v === 3 && ent().def.drivers.length === 1, 'Save to Library makes version 3 with the motion');
// the Assembly still has the linked assembly; Update keeps the entry's motion
H.btn('#bAsm').click(); await H.until(() => S.design && S.design.env === 'asm' && H.built());
ok(S.doc.fromLib && S.doc.fromLib.id === e1.id && S.doc.items.length === 4, 'the Assembly reopens the linked assembly');
H.btn('#bAsmSaveLib').click(); modalBtn(/^Update/).click();
ok(ent().v === 4 && ent().def.drivers.length === 1, 'updating from the Assembly again keeps the motion (version 4)');
H.btn('#bDsgClose').click(); await H.sleep(20);
A.select(c1.id); S.tab = 'prop'; A.select(c1.id);
ok(/newer version/.test(d.getElementById('pane').textContent), 'the copy placed earlier says the library has a newer version');
d.querySelector('#pane [data-libupd]').click(); await H.until(subBuilt);
const upd = S.doc.items.find(i => i.id === c1.id);
ok(upd.libv === 4 && upd.def.items.length === 4 && upd.def.drivers.length === 1, 'Update brings it to version 4 with the cap and the motion');
const sb = A.world.rt.get(c1.id).mov.sub, pin = sb.doc.items.find(i => i.name === 'Pin');
const q0 = sb.rt.get(pin.id).g.quaternion.clone(); A.play(); A.advance(0.5); const q1 = sb.rt.get(pin.id).g.quaternion.clone(); A.play(); A.resetSim(); await H.sleep(30);
ok(q0.angleTo(q1) > 0.5, `and its pin turns in the Layout (${(q0.angleTo(q1) * 180 / Math.PI).toFixed(0)}°)`);

// ---- a library component into an assembly: its parts and mates
H.btn('#bAsm').click(); await H.until(() => S.design && S.design.env === 'asm');
H.btn('#bNew').click(); await H.sleep(10);
await ins(part('Table', rect(0, 0, 300, 200), 15));
const aent = d.querySelector(`#libList [data-alib="${e1.id}"]`);
ok(aent && /My Components/.test(d.getElementById('libList').textContent), 'the Assembly\'s Insert Components lists My Components');
aent.click(); await H.until(() => S.doc.items.length === 5 && H.built());
const names = S.doc.items.map(i => i.name);
ok(S.doc.items.length === 5 && ['Plate', 'Block', 'Pin', 'Cap'].every(n => names.includes(n)) && S.doc.mates.length === 7, 'a click inserts its four parts and seven mates: ' + names.join(', '));
ok(S.doc.items.filter(i => i.fixed).length === 1 && H.it('Table').fixed, 'only the assembly\'s own base part stays fixed');
ok(H.allOk() && S.dof[id('Block')].n === 0 && S.dof[id('Pin')].n === 1, 'its mates hold: the pin still turns, the block moves with the plate ' + H.dofs());
const tb = A.world.rt.get(id('Table')).g, pl = A.world.rt.get(id('Plate')).g; tb.updateMatrixWorld(true); pl.updateMatrixWorld(true);
const xmaxT = (() => { let m = -Infinity; tb.traverse(o => { if (o.isMesh) { o.geometry.computeBoundingBox(); const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld); m = Math.max(m, bb.max.x); } }); return m; })();
const xminP = (() => { let m = Infinity; pl.traverse(o => { if (o.isMesh) { o.geometry.computeBoundingBox(); const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld); m = Math.min(m, bb.min.x); } }); return m; })();
ok(xminP > xmaxT, `it is placed beside the table (${xmaxT.toFixed(0)} < ${xminP.toFixed(0)})`);
A.undo(); ok(S.doc.items.length === 1 && S.doc.mates.length === 0, 'Undo takes the whole component out');
// drag it in
const cv = H.cv, en = d.querySelector(`#libList [data-alib="${e1.id}"]`);
en.dispatchEvent(pe('pointerdown', 20, 300)); w.dispatchEvent(pe('pointermove', 200, 300)); w.dispatchEvent(pe('pointermove', 500, 350));
const up = pe('pointerup', 500, 350, { buttons: 0 }); cv.dispatchEvent(up);
await H.until(() => S.doc.items.length === 5 && H.built());
ok(S.doc.items.length === 5 && S.doc.mates.length === 7 && H.allOk(), 'dragged into the viewport, it goes in where it is dropped');

// ---- My Components as a manager
H.btn('#bDsgClose').click(); await H.sleep(20);
// a second category
await (async () => { H.btn('#bAsm').click(); H.btn('#bNew').click(); await ins(part('Jaw', rect(0, 0, 20, 10), 10)); S.doc.title = 'Jaw'; H.btn('#bAsmSaveLib').click(); d.getElementById('mLibCat').value = 'Grippers'; modalBtn(/^Save$/).click(); H.btn('#bDsgClose').click(); await H.sleep(20); })();
const jaw = A.libList().find(c => c.name === 'Jaw');
ok(jaw && jaw.meta.cat === 'Grippers' && row(jaw.id) && row(e1.id), 'two entries in two categories');
const sel = (sid, v) => { const el = d.getElementById(sid); el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
ok(d.getElementById('lCat') && [...d.getElementById('lCat').options].map(o => o.textContent).join('|').includes('Fixtures|Grippers'), 'a category filter lists the categories');
sel('lCat', 'Grippers'); ok(row(jaw.id) && !row(e1.id), 'filtering by Grippers shows only the jaw');
sel('lCat', ''); ok(row(jaw.id) && row(e1.id), 'All categories shows both');
const order = () => [...d.querySelectorAll('#libList .ent[data-lib]')].map(e => e.dataset.lib);
sel('lSort', 'size'); const bySize = order(); ok(bySize.indexOf(e1.id) >= 0 && d.getElementById('lSort').value === 'size', 'sort by size');
const search = q => { const el = d.getElementById('q'); el.value = q; el.dispatchEvent(new w.Event('input')); };
search('grippers'); ok(row(jaw.id) && !row(e1.id), 'the search finds by category'); search('');
// right-click menu
row(jaw.id).dispatchEvent(new w.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 50, clientY: 50 }));
const menu = [...d.querySelectorAll('#cmenu button')].map(b => b.textContent);
ok(['Edit in Library', 'Open in Assembly', 'Rename…', 'Duplicate', 'Export Component…', 'Delete…'].every(t => menu.some(m => m.startsWith(t))), 'right-click shows Edit, Open in Assembly, Rename, Duplicate, Export, Delete');
const mbtn = re => [...d.querySelectorAll('#cmenu button')].find(b => re.test(b.textContent));
mbtn(/^Rename/).click(); await H.sleep(5);
ok(modalOpen() && d.getElementById('mLibName').value === 'Jaw', 'Rename asks for the new name');
d.getElementById('mLibName').value = 'Parallel jaw'; d.getElementById('mLibCat').value = 'Grippers';
d.getElementById('mLibName').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
ok(!modalOpen(), 'Enter in the name box renames');
const jaw2 = A.libList().find(c => c.id === jaw.id);
ok(jaw2.name === 'Parallel jaw' && jaw2.v === jaw.v, 'renamed, same version');
row(jaw.id).querySelector('[data-lmore]').click(); mbtn(/^Duplicate/).click();
const dup = A.libList().find(c => c.name === 'Parallel jaw (copy)');
ok(dup && dup.id !== jaw.id && dup.v === 1 && dup.def.items.length === 1 && Object.keys(dup.srcs).length === 1, 'Duplicate adds a copy, version 1, with its part file');
const n0 = H.saved.length; row(dup.id).querySelector('[data-lmore]').click(); mbtn(/^Export Component/).click();
const cf = JSON.parse(await (await H.file(n0 + 1)).text());
ok(cf.kind === 'component' && cf.title === 'Parallel jaw (copy)' && Object.keys(cf.parts).length === 1 && cf.meta.cat === 'Grippers', 'Export Component writes a .component.json with its part file and properties');
row(dup.id).querySelector('[data-ldel]').click();
ok(modalOpen() && /Delete/.test(d.getElementById('mbox').textContent) && A.libList().some(c => c.id === dup.id), 'Delete asks first');
modalBtn(/^Delete$/).click();
ok(!A.libList().some(c => c.id === dup.id), 'and then deletes it');
const fl = d.getElementById('fLib'); Object.defineProperty(fl, 'files', { configurable: true, value: [{ name: 'x.component.json', text: async () => JSON.stringify(cf) }] }); fl.dispatchEvent(new w.Event('change')); await H.sleep(50);
ok(A.libList().some(c => c.name === 'Parallel jaw (copy)' && c.meta?.cat === 'Grippers' && Object.keys(c.srcs || {}).length === 1), 'Import takes the exported component back with its category and part file');
H.end();
