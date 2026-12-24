// Assembly round 3 — sub-assembly instances and STEP structure, on the real OpenCascade kernel:
// - two copies of one STEP assembly are gearbox<1> and gearbox<2> (SolidWorks instance numbers) in the tree,
//   the right-click menu and the messages, while each keeps the name gearbox; a third gets <3>;
// - an .asm.json written before instance numbers opens with gearbox<1>, gearbox<2>;
// - Export STEP writes each sub-assembly as its own nested assembly, its instance named gearbox<n> and its
//   product gearbox; opened again into an empty assembly it gives back the same rigid sub-assemblies with
//   their names and every part in place;
// - gearbox.step opened into an empty assembly keeps its nested Gears as a rigid sub-assembly; Export STEP
//   then Open gives the same structure back (one level deep);
// - a damaged .asm.json (a lock of NaN, a lock too short, a component with no lock) opens with a rigid
//   sub-assembly that holds: moving one component moves the others with it.
import { asmHarness } from './lib/asm-harness.mjs';
import { block, gearbox } from './lib/step-fixtures.mjs';
import { kernel } from './lib/kernel.mjs';

const k = await kernel(), GB = await gearbox(k), BLK = await block(k);
const H = await asmHarness(), { ok, S, A, d, w, until, sleep } = H;
const fi = d.getElementById('fAsmIns');
const pickFiles = async (files, n) => { Object.defineProperty(fi, 'files', { configurable: true, value: files.map(([name, text]) => ({ name, text: async () => text })) }); fi.dispatchEvent(new w.Event('change')); await until(() => S.doc.items.length >= n && H.built()); await sleep(50); };
const subs = () => S.doc.subs || [];
const labels = () => [...d.querySelectorAll('#pane .tr.sub b')].map(b => b.textContent);
const tree = () => { H.tree(); return labels(); };
const mv = id => S.dof[id] ? S.dof[id].moves : '?';
const openText = async (name, text, n) => { const fo = H.btn('#fAsm'); Object.defineProperty(fo, 'files', { configurable: true, value: [{ name, text: async () => text }] }); H.btn('#bOpen').click(); fo.dispatchEvent(new w.Event('change')); await until(() => S.doc.items.length === n && H.built()); await sleep(100); };

// ---- two copies of gearbox.step beside a block
await pickFiles([['block.step', BLK]], 1); await pickFiles([['gearbox.step', GB]], 8); await pickFiles([['gearbox.step', GB]], 15);
ok(subs().length === 2 && subs().every(s => s.name === 'gearbox') && subs().map(s => s.inst).join() === '1,2', 'two copies of gearbox.step: both named gearbox, instances 1 and 2');
ok(tree().join() === 'gearbox<1>,gearbox<2>', 'the tree shows gearbox<1> and gearbox<2> · ' + labels().join(', '));
ok(/gearbox<2>/.test(H.toastT()), 'the message names the new instance · ' + H.toastT().slice(0, 80));
const b2 = S.doc.items.find(i => i.sub === subs()[1].id);
A.menuAt(5, 5, b2.id); const hdr = [...d.querySelectorAll('#cmenu *')].map(e => e.textContent).find(t => /^Sub-assembly gearbox/.test(t));
ok(/^Sub-assembly gearbox<2> \(rigid\)/.test(hdr || ''), 'right-click: Sub-assembly gearbox<2> (rigid) · ' + hdr);
d.body.click();
A.select(S.doc.items.find(i => i.name === 'Base 2').id); H.field('rot.2', '30'); H.field('pos.1', '-250');
const poses = new Map(S.doc.items.map(i => [i.name, H.wpos(i.id)]));
// ---- Save: an older file without instance numbers
let n0 = H.saved.length; H.btn('#bSave').click(); const asmText = await (await H.file(n0 + 1)).text();
const old = JSON.parse(asmText); for (const s of old.subs) delete s.inst;
H.btn('#bNew').click(); await openText('old.asm.json', JSON.stringify(old), 15);
ok(tree().join() === 'gearbox<1>,gearbox<2>', 'a file written before instance numbers opens as gearbox<1>, gearbox<2> · ' + labels().join(', '));
await pickFiles([['gearbox.step', GB]], 22);
ok(tree().join() === 'gearbox<1>,gearbox<2>,gearbox<3>' && subs()[2].inst === 3, 'a third copy is gearbox<3> · ' + labels().join(', '));
H.btn('#bUndo').click(); await sleep(50);
// two copies a damaged file says are both instance 1: the second takes the next free number
const dup = JSON.parse(asmText); dup.subs[1].inst = 1;
H.btn('#bNew').click(); await openText('dup.asm.json', JSON.stringify(dup), 15);
ok(tree().join() === 'gearbox<1>,gearbox<2>', 'a file whose two copies both say instance 1: gearbox<1>, gearbox<2> · ' + labels().join(', '));

// ---- Export STEP, then open it into an empty assembly
n0 = H.saved.length; H.btn('#bAsmStep').click(); const stepText = await (await H.file(n0 + 1)).text();
const X = k.importXCAFFromSTEP(stepText), seen = [];
try {
  const root = X.getRoots()[0];
  for (const c of X.getChildren(root)) { const ci = X.getLabelInfo(c), r = X.getReferredLabel(c), ri = r != null ? X.getLabelInfo(r) : null; if (ri && ri.isAssembly) seen.push(ci.name + '/' + ri.name + '/' + X.getChildren(r).length); }
} finally { X.close(); }
ok(seen.sort().join() === 'gearbox<1>/gearbox/7,gearbox<2>/gearbox/7', 'Export STEP: two nested assemblies, instances gearbox<1> and gearbox<2> of the product gearbox, 7 parts each · ' + seen.join(', '));
H.btn('#bNew').click(); A.cadReg.MESH.clear();
await pickFiles([['round.step', stepText]], 15);
ok(subs().length === 2 && subs().every(s => s.name === 'gearbox' && !s.flex) && subs().every(s => S.doc.items.filter(i => i.sub === s.id).length === 7) && tree().join() === 'gearbox<1>,gearbox<2>', 'opened into an empty assembly: the same two rigid sub-assemblies, gearbox<1> and gearbox<2>, 7 parts each · ' + labels().join(', '));
const bad = S.doc.items.filter(i => { const p = poses.get(i.name); return !p || p.some((x, j) => Math.abs(x - H.wpos(i.id)[j]) > 1e-3); }).map(i => i.name);
ok(!bad.length && S.doc.items.length === 15, 'every part where it was, under its own name ' + bad.join(', '));
const bA = S.doc.items.find(i => i.sub === subs()[0].id), bB = S.doc.items.find(i => i.sub === subs()[1].id);
ok(S.doc.items.find(i => !i.sub).fixed && mv(bA.id) === 6 && mv(bB.id) === 6, 'the block fixed, each sub-assembly floats as one body (6 DOF)');
// inserted into an assembly that has a part, the file is one sub-assembly (sub-assemblies are one level deep)
await pickFiles([['round.step', stepText]], 30);
ok(subs().length === 3 && S.doc.items.filter(i => i.sub === subs()[2].id).length === 15 && subs()[2].name === 'round', 'inserted beside it, the whole file is one rigid sub-assembly round<1> (one level deep)');

// ---- gearbox.step alone: its nested Gears is a sub-assembly; Export STEP and back
H.btn('#bNew').click(); A.cadReg.MESH.clear();
await pickFiles([['gearbox.step', GB]], 7);
ok(subs().length === 1 && subs()[0].name === 'Gears' && S.doc.items.filter(i => i.sub).map(i => i.name).sort().join() === 'Pinion,Wheel' && S.doc.items.filter(i => !i.sub).length === 5 && /1 rigid sub-assembly \(Gears<1>\)/.test(H.toastT()), 'gearbox.step opened into an empty assembly: Base, the shafts, Rack and Pin, and its nested Gears as a rigid sub-assembly · ' + H.toastT().slice(0, 100));
const gp = new Map(S.doc.items.map(i => [i.name, H.wpos(i.id)]));
const pin = S.doc.items.find(i => i.name === 'Pinion'), whl = S.doc.items.find(i => i.name === 'Wheel');
ok(mv(pin.id) === 6 && mv(whl.id) === 6, 'the Gears float together as one body');
n0 = H.saved.length; H.btn('#bAsmStep').click(); const st2 = await (await H.file(n0 + 1)).text();
H.btn('#bNew').click(); A.cadReg.MESH.clear();
await pickFiles([['gb2.step', st2]], 7);
ok(subs().length === 1 && subs()[0].name === 'Gears' && S.doc.items.filter(i => i.sub).map(i => i.name).sort().join() === 'Pinion,Wheel' && S.doc.items.every(i => gp.get(i.name) && gp.get(i.name).every((x, j) => Math.abs(x - H.wpos(i.id)[j]) < 1e-3)), 'Export STEP, opened again: the same structure, every part in place');

// ---- a damaged file: a rigid sub-assembly that would not hold is held again where its parts stand
H.btn('#bNew').click(); A.cadReg.MESH.clear();
const a = await H.ins(H.part('P', H.rect(0, 0, 40, 40), 10)), q = await H.ins(H.part('Q', H.rect(0, 0, 20, 20), 10)), r = await H.ins(H.part('R', H.rect(0, 0, 20, 20), 10)), t = await H.ins(H.part('T', H.rect(0, 0, 10, 10), 10));
A.subasm.formSub([q.id, r.id, t.id], 'G');
n0 = H.saved.length; H.btn('#bSave').click(); const good = JSON.parse(await (await H.file(n0 + 1)).text());
for (const [what, f] of [['a lock of NaN', s => { s.subs[0].locks[s.items[2].id] = new Array(16).fill(NaN); }], ['a lock too short', s => { s.subs[0].locks[s.items[2].id] = [1, 2, 3]; }], ['a component with no lock', s => { delete s.subs[0].locks[s.items[3].id]; }], ['a lock that scales', s => { const m = s.subs[0].locks[s.items[3].id]; m[0] = 2; }], ['an anchor that is not there', s => { s.subs[0].anchor = 'nope'; delete s.subs[0].locks[s.items[2].id]; }]]) {
  const s = JSON.parse(JSON.stringify(good)); f(s);
  H.btn('#bNew').click(); await openText('bad.asm.json', JSON.stringify(s), 4);
  const ids = S.doc.items.slice(1).map(i => i.id), p0 = ids.map(id => H.wpos(id));
  A.select(ids[1]); H.field('pos.0', String(S.doc.items[2].pos[0] + 33));
  const moved = ids.map((id, j) => H.wpos(id)[0] - p0[j][0]);
  ok(subs().length === 1 && !subs()[0].flex && moved.every(x => Math.abs(x - 33) < 1e-6) && ids.every(id => mv(id) === 6) && H.allOk(), what + ': the sub-assembly still moves as one body (' + moved.map(x => x.toFixed(1)).join(', ') + ')');
}
H.end();
