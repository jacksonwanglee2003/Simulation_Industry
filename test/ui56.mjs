// Test agent, round 2 — where the Assembly agent's sub-assemblies meet the Library agent's work, on the real
// OpenCascade kernel. A SolidWorks user expects a sub-assembly to stay a sub-assembly wherever the assembly
// goes: Save Assembly to Library, Add Motion, Open in Assembly → Update, a library component inserted into an
// assembly (twice), the Layout, Pack and Go, Export STEP (two sub-assemblies that happen to share a name stay
// two nested assemblies) and the exported STEP read again (every part where it was). Add Motion while a mate
// is only previewed must not carry the preview into the Library (the round-1 "save during preview" fix).
import { asmHarness } from './lib/asm-harness.mjs';
import { block, gearbox } from './lib/step-fixtures.mjs';
import { kernel } from './lib/kernel.mjs';

const k = await kernel(), GB = await gearbox(k), BLK = await block(k);
let H = await asmHarness(), { ok, S, A, d, w, until, sleep } = H;
const fi = () => d.getElementById('fAsmIns');
const pickFiles = async (files, n) => { Object.defineProperty(fi(), 'files', { configurable: true, value: files.map(([name, text]) => ({ name, text: async () => text })) }); fi().dispatchEvent(new w.Event('change')); await until(() => S.doc.items.length >= n && H.built()); await sleep(50); };
const pick = (el, name, text) => { Object.defineProperty(el, 'files', { configurable: true, value: [{ name, text: async () => text }] }); el.dispatchEvent(new w.Event('change')); };
const modalOpen = () => d.getElementById('modal').classList.contains('open');
const modalBtn = re => [...d.querySelectorAll('#mbox .mf button')].find(b => re.test(b.textContent));
const saveLib = name => { H.btn('#bAsmSaveLib').click(); d.getElementById('mLibName').value = name; modalBtn(/^(Save|Save as New)$/).click(); return A.libList().find(c => c.name === name); };
const pe = t => { const v = new w.MouseEvent(t, { clientX: 5, clientY: 5, bubbles: true, button: 0, buttons: 1 }); Object.defineProperty(v, 'pointerId', { value: 1 }); return v; };
const placeLib = id => { const en = d.querySelector(`#libList [data-lib="${id}"]`); en.dispatchEvent(pe('pointerdown')); en.dispatchEvent(pe('pointerup')); };
const subOf = id => A.world.rt.get(id)?.mov?.sub;
const subBuilt = id => { const s = subOf(id); return s && s.doc.items.every(i => s.rt.get(i.id)?.own.some(m => m.userData.cad)); };
const subs = () => S.doc.subs || [];
const moves = () => S.doc.items.map(i => S.dof[i.id] ? S.dof[i.id].moves : '?');
const rigidOk = doc => (doc.subs || []).length > 0 && doc.items.filter(i => i.sub).every(i => (doc.subs || []).some(s => s.id === i.sub && !s.flex));

// ---- a block, then gearbox.step: one rigid sub-assembly of 7 floating as one body
await pickFiles([['block.step', BLK]], 1);
await pickFiles([['gearbox.step', GB]], 8);
ok(subs().length === 1 && !subs()[0].flex && moves().filter(m => m === 6).length === 7, 'gearbox.step into an assembly with a block: one rigid sub-assembly floating as one body · ' + moves().join(','));

// ---- Save Assembly to Library keeps the sub-assembly
const e1 = saveLib('Block and gearbox');
ok(e1 && e1.def.items.length === 8, 'Save Assembly to Library: an entry with 8 parts');
ok(e1 && rigidOk(e1.def), 'the library entry keeps the rigid sub-assembly (its parts are not 7 loose parts in the library) · def.subs ' + JSON.stringify(e1 && e1.def.subs && e1.def.subs.map(s => s.name)) + ', parts with sub ' + (e1 ? e1.def.items.filter(i => i.sub).length : '-'));

// ---- Add Motion keeps it too: the Library environment sees one rigid body, not 7 loose parts
H.btn('#bAsmLib').click(); await until(() => S.design && S.design.env === 'comp' && H.built()); await sleep(50);
ok(subs().length === 1 && !subs()[0].flex, 'Add Motion: the sub-assembly comes into the Library environment, still rigid · subs ' + JSON.stringify(subs().map(s => s.name)));
ok(S.doc.items.filter(i => i.name !== 'block').every(i => S.dof[i.id] && S.dof[i.id].moves === 6) && Object.values(S.dof).reduce((a, x) => a + (x && x.n || 0), 0) === 6, 'and its DOF count is one floating body (6), as in the Assembly · ' + H.dofs());
H.btn('#bAsm').click(); await until(() => S.design && S.design.env === 'asm' && H.built());

// ---- Add Motion while a mate is only previewed
H.btn('#bNew').click(); A.cadReg.MESH.clear();
const pb = await H.ins(H.part('Base', H.rect(0, 0, 100, 100), 20)), pk = await H.ins(H.part('Blk', H.rect(0, 0, 40, 30), 20));
A.select(pk.id); H.field('pos.0', '300');
const pos0 = JSON.stringify(H.it('Blk').pos);
A.openMate(); A.mateClick(H.PL(pk.id, 0, 0, -1)); A.mateClick(H.PL(pb.id, 0, 0, 1)); A.matePreview();
H.btn('#bAsmLib').click(); await until(() => S.design && S.design.env === 'comp' && H.built()); await sleep(50);
ok(S.doc.mates.length === 0 && JSON.stringify(H.it('Blk').pos) === pos0, 'Add Motion while a Coincident is only previewed: the Library environment gets the committed assembly (no mate, the block where it was) · ' + S.doc.mates.length + ' mate(s), block at ' + JSON.stringify(H.it('Blk').pos));
H.btn('#bAsm').click(); await until(() => S.design && S.design.env === 'asm' && H.built());

// ---- the Library environment opens an .asm.json with a rigid sub-assembly; Save; the Layout; insert twice
H.btn('#bNew').click(); A.cadReg.MESH.clear();
await pickFiles([['block.step', BLK]], 1); await pickFiles([['gearbox.step', GB]], 8);
let n0 = H.saved.length; H.btn('#bSave').click(); const withSub = await (await H.file(n0 + 1)).text();
H.btn('#bComp').click(); await sleep(20);
H.btn('#bOpen').click(); pick(d.getElementById('fComp'), 'withsub.asm.json', withSub);
await until(() => S.doc.items.length >= 8 && H.built()); await sleep(80);
ok(subs().length === 1 && !subs()[0].flex, 'the Library environment opens an .asm.json with its rigid sub-assembly');
S.doc.title = 'With sub'; H.btn('#bDsgSave').click(); await sleep(50);
const e2 = A.libList().find(c => c.name === 'With sub');
ok(e2 && rigidOk(e2.def) && e2.dof === 6, 'saved: the entry keeps it, 6 DOF (one floating body) · dof ' + (e2 && e2.dof));
placeLib(e2.id); const cu = S.doc.items.at(-1); await until(() => subBuilt(cu.id), 30000);
ok(subBuilt(cu.id) && (subOf(cu.id).doc.subs || []).length === 1, 'placed in the Layout it builds with its sub-assembly');
H.btn('#bAsm').click(); await until(() => S.design && S.design.env === 'asm'); H.btn('#bNew').click();
await H.ins(H.part('Table', H.rect(0, 0, 300, 200), 30));
const i1 = await A.libAsm.insertLibComponent(e2.id); await until(() => H.built());
const i2 = await A.libAsm.insertLibComponent(e2.id); await until(() => H.built());
const ids = new Set(subs().map(s => s.id));
ok(i1.length === 8 && i2.length === 8 && subs().length === 2 && i1.concat(i2).filter(i => i.sub).every(i => ids.has(i.sub)) && i1.find(i => i.sub).sub !== i2.find(i => i.sub).sub, 'inserted twice into an assembly: two rigid sub-assemblies of its own, each copy its own (no part pointing at a sub-assembly the assembly does not have) · subs ' + subs().length + ', parts with sub ' + i1.concat(i2).filter(i => i.sub).map(i => i.sub.slice(-4)).join(' '));
const pin1 = i1.find(i => i.name === 'Pinion'), base1 = i1.find(i => i.name === 'Base'), bx = base1.pos[0];
A.select(pin1.id); H.field('pos.0', String(pin1.pos[0] + 50));
ok(Math.abs(S.doc.items.find(i => i.id === base1.id).pos[0] - bx - 50) < 1e-6, 'its gearbox moves as one body: moving its pinion 50 mm moves its base too (not 7 loose parts) · base moved ' + (S.doc.items.find(i => i.id === base1.id).pos[0] - bx).toFixed(3));

// ---- Open in Assembly → Update keeps it
await H.saveOpen();
const row = id => d.querySelector(`#libList [data-lib="${id}"]`);
H.btn('#bDsgClose').click(); await sleep(20);
row(e2.id).querySelector('[data-lmore]').click(); [...d.querySelectorAll('#cmenu button')].find(b => /^Open in Assembly/.test(b.textContent)).click(); await sleep(20); if (modalOpen()) modalBtn(/^Open /).click();
await until(() => S.design && S.design.env === 'asm' && H.built(), 20000);
ok(subs().length === 1, 'Open in Assembly: the component\'s sub-assembly is there');
await H.ins(H.part('Stop', H.rect(0, 0, 10, 40), 30));
H.btn('#bAsmSaveLib').click(); modalBtn(/^Update/).click();
const e2b = A.libList().find(c => c.id === e2.id);
ok(e2b.v === e2.v + 1 && e2b.def.items.length === 9 && rigidOk(e2b.def), 'Update: version ' + e2b.v + ' with 9 parts keeps the rigid sub-assembly · subs ' + JSON.stringify((e2b.def.subs || []).map(s => s.name)));

// ---- Pack and Go of a line with that component; Open in a fresh browser
H.btn('#bDsgClose').click(); await sleep(20);
H.btn('#bNew').click(); await sleep(20);
placeLib(e2.id); await sleep(50);
S.doc.title = 'Sub line';
n0 = H.saved.length; H.btn('#lPack').click(); const packText = await (await H.file(n0 + 1)).text();
H.close();
H = await asmHarness({ env: null }); ({ ok, S, A, d, w, until, sleep } = H); await sleep(100);
H.btn('#bOpen').click(); pick(d.getElementById('fOpen'), 'sub-line.pack.json', packText); await sleep(150);
const pc = S.doc.items.find(i => i.lib === e2.id), pe2 = A.libList().find(c => c.id === e2.id);
await until(() => pc && subBuilt(pc.id), 30000);
ok(pc && subBuilt(pc.id) && pe2 && pe2.def.items.length === e2b.def.items.length && JSON.stringify(pe2.def.subs || []) === JSON.stringify(e2b.def.subs || []), 'Pack and Go → Open in a fresh browser: the component comes with its sub-assemblies as saved and its copy builds');

// ---- Export STEP: two sub-assemblies that share a name stay two nested assemblies, parts in place
H.btn('#bAsm').click(); await until(() => S.design && S.design.env === 'asm');
await pickFiles([['block.step', BLK]], 1); await pickFiles([['gearbox.step', GB]], 8); await pickFiles([['gearbox.step', GB]], 15);
A.select(S.doc.items.find(i => i.name === 'Base 2').id); H.field('rot.0', '30'); H.field('pos.1', '-250');
ok(subs().length === 2 && subs()[0].name === subs()[1].name, 'two copies of gearbox.step: two sub-assemblies with the same file name · ' + subs().map(s => s.name).join(', '));
const poses = S.doc.items.map(i => [i.name, H.wpos(i.id)]);
n0 = H.saved.length; H.btn('#bAsmStep').click(); const stepText = await (await H.file(n0 + 1)).text();
const X = k.importXCAFFromSTEP(stepText), nested = [];
try {
  const walk = (lab, depth) => { const inf = X.getLabelInfo(lab); if (inf.isComponent) { const r = X.getReferredLabel(lab); if (r != null) walk(r, depth); return; } if (inf.isAssembly) { const ch = X.getChildren(lab); if (depth === 1) nested.push(ch.length); for (const c of ch) walk(c, depth + 1); } };
  for (const r of X.getRoots()) walk(r, 0);
} finally { X.close(); }
ok(nested.filter(n => n === 7).length === 2, 'Export STEP writes each sub-assembly as its own nested assembly of 7 parts (not one assembly of 14 because the names match) · nested assemblies of ' + nested.join(', '));
H.btn('#bNew').click(); A.cadReg.MESH.clear();
await H.ins(H.part('Keep', H.rect(0, 0, 10, 10), 10));
await pickFiles([['out.step', stepText]], 16);
const off = H.wpos(S.doc.items.find(i => i.name === 'block').id);
const bad = poses.filter(([n, p]) => { const it = S.doc.items.find(i => i.name === n); return !it || H.wpos(it.id).some((v, j) => Math.abs(v - off[j] - p[j]) > 0.01); });
ok(!bad.length, 'the exported STEP with nested sub-assemblies inserted again: every part where it was relative to the others · ' + bad.map(b => b[0]).join(', '));
H.end();
