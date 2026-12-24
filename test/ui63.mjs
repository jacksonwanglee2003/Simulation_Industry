// Test agent, round 3 — an opposite-hand part (Mirror Components › Create opposite-hand version) wherever the
// assembly goes, on the real OpenCascade kernel. Its part is a STEP part source the kernel made, so it has to
// travel like any other part file:
// - Save to Library, a reload of the browser (IndexedDB), insert into an assembly: still the mirror image;
// - Export STEP, opened again: the copy is still the mirror image, and the BOM still tells the two parts
//   apart (the seed's same-hand copy counted with the seed, the opposite-hand part on its own row);
// - the Layout builds it; Export Library → Import in a fresh browser builds it; Pack and Go → a fresh
//   browser builds the line's copy;
// - an Update that drops it, Clean up unused part files, a reload and Revert to version 1: it builds again.
import { asmHarness } from './lib/asm-harness.mjs';
import { kernel } from './lib/kernel.mjs';
import { fakeIDB } from './lib/fake-idb.mjs';

const k = await kernel();
const LSTEP = (() => { const a = k.makeBox(40, 20, 10), b = k.translate(k.makeBox(10, 10, 10), 0, 0, 10), f = k.fuse(a, b), t = k.exportStep(f); k.releaseAll(); return t; })();
let H, ok, S, A, d, w, until, sleep;
const open = async o => { H = await asmHarness(o); ({ ok, S, A, d, w, until, sleep } = H); };
const disk = new Map();
const ready = async () => { await A.library.libReady(); await A.cadSrc.srcReady(); await A.library.libSaved(); await A.cadSrc.srcsSaved(); await sleep(30); };
const modalBtn = re => [...d.querySelectorAll('#mbox .mf button')].find(b => re.test(b.textContent));
const modalOpen = () => d.getElementById('modal').classList.contains('open');
const saveLib = name => { H.btn('#bAsmSaveLib').click(); d.getElementById('mLibName').value = name; modalBtn(/^(Save|Save as New)$/).click(); return A.libList().find(c => c.name === name); };
const update = () => { H.btn('#bAsmSaveLib').click(); modalBtn(/^Update/).click(); };
const pick = (el, name, text) => { Object.defineProperty(el, 'files', { configurable: true, value: [{ name, text: async () => text }] }); el.dispatchEvent(new w.Event('change')); };
const pe = t => { const v = new w.MouseEvent(t, { clientX: 5, clientY: 5, bubbles: true, button: 0, buttons: 1 }); Object.defineProperty(v, 'pointerId', { value: 1 }); return v; };
const placeLib = id => { const en = d.querySelector(`#libList [data-lib="${id}"]`); en.dispatchEvent(pe('pointerdown')); en.dispatchEvent(pe('pointerup')); return S.doc.items.at(-1); };
const subW = cu => A.world.rt.get(cu.id)?.mov?.sub;
const layoutBuilt = cu => until(() => { const s = subW(cu); return !!s && s.doc.items.every(i => s.rt.get(i.id)?.own.some(m => m.userData.cad)); }, 20000);
// every vertex of b is where the mirror (x → 2·px − x) of a vertex of a is, and the other way round
const vertsOf = (m, M) => { const p = m.geometry.attributes.position, out = []; for (let i = 0; i < p.count; i++) out.push(new H.V(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(M)); return out; };
const verts = id => { const m = H.meshOf(id); m.updateWorldMatrix(true, false); return vertsOf(m, m.matrixWorld); };
const mirroredV = (va, vb, px) => { const A0 = va.map(v => new H.V(2 * px - v.x, v.y, v.z)); return vb.every(v => A0.some(u => u.distanceTo(v) < 0.05)) && A0.every(u => vb.some(v => u.distanceTo(v) < 0.05)); };
const mirrored = (a, b, px) => mirroredV(verts(a), verts(b), px);

await open({ setup: w => { w.indexedDB = fakeIDB(w, { data: disk }); } }); await ready();
const base = await H.ins(H.part('MBase', H.rect(0, 0, 100, 100), 10));
await A.asm.insertFile('lblock.step', LSTEP); await until(() => H.built());
const L = H.it('lblock'); A.select(L.id); H.field('pos.0', '20'); H.field('pos.1', '30'); H.field('pos.2', '10');
A.select(L.id); A.pattern.openPattern('mirror'); A.pattern.patPick(H.PL(base.id, 1, 0, 0)); S.pat.opp = 1;
const opp = (await A.pattern.patOK())[0]; await until(() => H.built());
// a same-hand copy of the seed too (a linear pattern along Y), so the BOM has two of the seed
A.select(L.id); A.pattern.openPattern('linear'); A.pattern.patPick(H.PL(base.id, 0, 1, 0)); S.pat.n = 2; S.pat.gap = 40; A.pattern.patOK(); await until(() => H.built());
ok(opp && mirrored(L.id, opp.id, 100) && S.doc.items.length === 4, 'an L-block, its opposite-hand copy about x = 100 and a pattern copy of the seed');
const oppSrc = opp.src;
const e1 = saveLib('Handed'); await ready();
ok(e1 && e1.def.items.some(i => i.src === oppSrc) && disk.has('src:' + oppSrc), 'Save to Library: the entry has the opposite-hand part, its part file kept in IndexedDB');

// ---- Export STEP, opened again
let n0 = H.saved.length; H.btn('#bAsmStep').click(); const stp = await (await H.file(n0 + 1)).text();
H.btn('#bNew').click(); A.cadReg.MESH.clear();
await A.asm.insertFile('handed.step', stp); await until(() => S.doc.items.length === 4 && H.built()); await sleep(50);
const li = H.it('lblock'), lo = S.doc.items.find(i => i.name === opp.name);
ok(li && lo && mirrored(li.id, lo.id, 100), 'Export STEP, opened again: the opposite-hand copy is still the mirror image');
const bom = A.asmTools.bom('parts');
ok(bom.length === 3 && bom.some(r => r.qty === 2) && bom.filter(r => r.qty === 1).length === 2, 'and its BOM still has 3 parts: the L-block twice, the opposite-hand part and the base once each · ' + bom.map(r => r.name + '×' + r.qty).join(', '));
ok(bom.some(r => r.name === 'lblock (opposite hand)' && r.qty === 1), 'the opposite-hand part keeps its part name in the BOM after the STEP round trip (SolidWorks writes the part name as the STEP product, the instance name lblock 2 only on the instance) · ' + bom.map(r => r.name).join(', '));

// ---- a reload, insert from the library
let st = H.storage(); H.close();
await open({ storage: st, setup: w => { w.indexedDB = fakeIDB(w, { data: disk }); } }); await ready();
let e = A.libList().find(c => c.id === e1.id);
ok(e && !A.library.libMissing(e).length, 'after a reload the entry has all its part files');
const ins = await A.libAsm.insertLibComponent(e.id); await until(() => H.built());
const li2 = ins.find(i => i.name === 'lblock'), lo2 = ins.find(i => i.src === oppSrc);
ok(ins.length === 4 && lo2 && mirrored(li2.id, lo2.id, 100), 'inserted into an assembly after the reload: still the mirror image');

// ---- the Layout, Export Library → Import, Pack and Go
H.btn('#bComp').click(); await sleep(20); if (H.btn('#bDsgClose')) H.btn('#bDsgClose').click(); await sleep(30);
const cu = placeLib(e.id);
ok(S.mode === 'line' && await layoutBuilt(cu), 'placed in the Layout, its copy builds (with the opposite-hand part)');
n0 = H.saved.length; H.btn('#lExport').click(); const libText = await (await H.file(n0 + 1)).text();
n0 = H.saved.length; H.btn('#lPack').click(); const packText = await (await H.file(n0 + 1)).text();
H.close();
await open({ env: null }); await sleep(100);
pick(d.getElementById('fLib'), 'components.json', libText); await sleep(100);
const ie = A.libList().find(c => c.id === e1.id);
const cu2 = ie && placeLib(ie.id);
ok(ie && await layoutBuilt(cu2), 'Export Library → Import in a fresh browser: it builds');
H.close();
await open({ env: null }); await sleep(100);
H.btn('#bOpen').click(); pick(d.getElementById('fOpen'), 'line.pack.json', packText); await sleep(150);
if (modalOpen() && modalBtn(/^(Open|Import|OK)/)) modalBtn(/^(Open|Import|OK)/).click();
const cu3 = S.doc.items.find(i => i.type === 'custom');
ok(cu3 && await layoutBuilt(cu3), 'Pack and Go opened in a fresh browser: the line\'s copy builds');
H.close();

// ---- an Update without it, Clean up, a reload, Revert to version 1
await open({ storage: st, setup: w => { w.indexedDB = fakeIDB(w, { data: disk }); } }); await ready();
A.libAsm.openEntryInAssembly(e1.id); await until(() => S.design && S.design.env === 'asm' && H.built());
A.select(S.doc.items.find(i => i.src === oppSrc).id); A.del(); update(); await ready();
H.btn('#bNew').click(); A.cadReg.MESH.clear(); await sleep(20);
await A.cadSrc.cleanSrcs(); await ready();
ok(disk.has('src:' + oppSrc), 'Clean up unused part files keeps the opposite-hand part file version 1 still uses');
st = H.storage(); H.close();
await open({ storage: st, setup: w => { w.indexedDB = fakeIDB(w, { data: disk }); } }); await ready();
const rv = A.library.libRevert(e1.id, 1); await ready();
const ins2 = rv ? await A.libAsm.insertLibComponent(e1.id) : []; await until(() => H.built());
const lo3 = ins2.find(i => i.src === oppSrc), li3 = ins2.find(i => i.name === 'lblock');
ok(rv && rv.v === 3 && lo3 && mirrored(li3.id, lo3.id, 100), 'after a reload, Revert to version 1 brings the opposite-hand part back, and it builds as the mirror image');
H.end();
