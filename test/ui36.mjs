// Assembly round 3 — Mirror Components as SolidWorks makes it, on the real OpenCascade kernel:
// - a same-hand copy of a symmetric part is its exact mirror image wherever the part's origin is (corner,
//   centre, turned seed), and keeps standing as the seed stands;
// - a part symmetric along no axis: the same-hand copy says it is not the mirror image; Create opposite-hand
//   version makes a mirrored part (a new STEP part source made by the kernel) whose copy is the exact mirror;
// - Undo takes it away in one step; Save / Open keeps the opposite-hand part.
import { asmHarness } from './lib/asm-harness.mjs';
import { kernel } from './lib/kernel.mjs';

const k = await kernel();
// an L-block with a boss on one corner: 40 × 20 × 10, boss 10 × 10 × 10 on top at x 0…10, y 0…10
// (symmetric along no axis of its own)
const LSTEP = (() => { const a = k.makeBox(40, 20, 10), b = k.translate(k.makeBox(10, 10, 10), 0, 0, 10), f = k.fuse(a, b), t = k.exportStep(f); k.releaseAll(); return t; })();
const H = await asmHarness(), { ok, S, A, K, d, w, until, sleep } = H;
const pane = () => d.getElementById('pane');
const V = H.V;
// world positions of every mesh vertex of a component
const verts = id => { const m = H.meshOf(id); m.updateWorldMatrix(true, false); const p = m.geometry.attributes.position, out = []; for (let i = 0; i < p.count; i++) out.push(new V(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(m.matrixWorld)); return out; };
const box = id => { const b = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }; for (const v of verts(id)) [v.x, v.y, v.z].forEach((x, i) => { b.min[i] = Math.min(b.min[i], x); b.max[i] = Math.max(b.max[i], x); }); return b; };
// is every vertex of b where the mirror (x → 2·px − x) of some vertex of a is?
const mirrored = (a, b, px) => { const A0 = verts(a).map(v => new V(2 * px - v.x, v.y, v.z)); return verts(b).every(v => A0.some(u => u.distanceTo(v) < 0.05)) && A0.every(u => verts(b).some(v => u.distanceTo(v) < 0.05)); };
const mirrorAt = (seed, plane, opts = {}) => { A.select(seed); A.pattern.openPattern('mirror'); A.pattern.patPick(plane); Object.assign(S.pat, opts); return A.pattern.patOK(); };

// ---- a symmetric part, origin at its centre, turned 90° on the base
const mb = await H.ins(H.part('MBase', H.rect(0, 0, 100, 100), 10));
const c1 = await H.ins(H.part('Plate', (() => { const s = H.rect(-20, -8, 20, 8); K.addCircle(s, [10, 0], 3); return s; })(), 6));
A.select(c1.id); H.field('pos.0', '40'); H.field('pos.1', '50'); H.field('pos.2', '10'); H.field('rot.2', '90');
let mm = mirrorAt(c1.id, H.PL(mb.id, 1, 0, 0));
ok(mm.length === 1 && mirrored(c1.id, mm[0].id, 100), 'a turned plate whose origin is its centre: the copy is its exact mirror image about x = 100');
ok(Math.abs(H.dir(mm[0].id, [0, 0, 1]).z - 1) < 1e-6 && H.allOk(), 'it stands as the seed stands (its own Z still up), its Lock mate holds');
H.btn('#bUndo').click(); ok(S.doc.items.length === 2, 'Undo takes the copy away');

// ---- the same plate with its origin at a corner, mirrored about the base's back face (y = 100)
const c2 = await H.ins(H.part('Corner', (() => { const s = H.rect(0, 0, 40, 16); K.addCircle(s, [30, 8], 3); return s; })(), 6));
A.select(c2.id); H.field('pos.0', '10'); H.field('pos.1', '20'); H.field('pos.2', '10');
mm = mirrorAt(c2.id, H.PL(mb.id, 0, 1, 0), { keep: 0 });
const mirY = (a, b, py) => { const A0 = verts(a).map(v => new V(v.x, 2 * py - v.y, v.z)); return verts(b).every(v => A0.some(u => u.distanceTo(v) < 0.05)); };
ok(mm.length === 1 && mirY(c2.id, mm[0].id, 100) && !S.doc.mates.some(m => m.t === 'lock'), 'origin at a corner, plane y = 100, without Keep with the seed: the exact mirror image, no Lock mate · box ' + JSON.stringify(box(mm[0].id)));

// ---- an L-block symmetric along no axis: same hand, then opposite hand
H.btn('#bNew').click(); A.cadReg.MESH.clear();
const b2 = await H.ins(H.part('MBase', H.rect(0, 0, 100, 100), 10));
await A.asm.insertFile('lblock.step', LSTEP); await until(() => H.built());
const L = H.it('lblock'); A.select(L.id); H.field('pos.0', '20'); H.field('pos.1', '30'); H.field('pos.2', '10');
mm = mirrorAt(L.id, H.PL(b2.id, 1, 0, 0));
ok(mm.length === 1 && mm[0].src === L.src && /not symmetric/.test(H.toastT()), 'same-hand copy of the L-block: the same part, and the message says it is not its mirror image · ' + H.toastT().slice(0, 120));
const bs = box(L.id), bm = box(mm[0].id);
ok(Math.abs(bm.min[0] - (200 - bs.max[0])) < 1e-3 && Math.abs(bm.max[0] - (200 - bs.min[0])) < 1e-3, 'its box still lands where the mirror of the seed\'s box is (x ' + bm.min[0].toFixed(2) + '…' + bm.max[0].toFixed(2) + ')');
H.btn('#bUndo').click();
const nSrc = Object.keys(A.asm.asmFile().parts).length;
A.select(L.id); A.pattern.openPattern('mirror'); A.pattern.patPick(H.PL(b2.id, 1, 0, 0));
pane().querySelector('[data-pc="opp"]').checked = true; pane().querySelector('[data-pc="opp"]').dispatchEvent(new w.Event('change', { bubbles: true }));
const pr = A.pattern.patOK();
ok(pr && typeof pr.then === 'function', 'Create opposite-hand version: OK makes the mirrored part with the kernel first');
mm = await pr; await until(() => H.built());
const f = A.asm.asmFile();
ok(mm.length === 1 && mm[0].src !== L.src && f.parts[mm[0].src] && f.parts[mm[0].src].kind === 'step' && /opposite hand/.test(f.parts[mm[0].src].name) && Object.keys(f.parts).length === nSrc + 1, 'the copy is a new part, a STEP part source named ' + (f.parts[mm[0].src] || {}).name);
ok(mirrored(L.id, mm[0].id, 100), 'and it is the exact mirror image of the L-block about x = 100 (boss and all)');
ok(H.allOk() && S.doc.mates.filter(m => m.t === 'lock').length === 1 && /opposite-hand/.test(H.toastT()), 'held to its seed by a Lock mate · ' + H.toastT().slice(0, 100));
// Save, Open: the opposite-hand part comes with the file
let n0 = H.saved.length; H.btn('#bSave').click(); const txt = await (await H.file(n0 + 1)).text();
H.btn('#bNew').click(); A.cadReg.MESH.clear();
A.asm.openAsmFile('mir.asm.json', txt); await until(() => S.doc.items.length === 3 && H.built());
ok(S.doc.items.length === 3 && mirrored(H.it('lblock').id, S.doc.items[2].id, 100), 'Save and Open: the opposite-hand copy is still the mirror image');
H.btn('#bUndo').click(); ok(S.doc.items.length === 3, 'Undo after Open does nothing to the file\'s components');
// Cancel while the kernel works: nothing is added
A.select(H.it('lblock').id); A.pattern.openPattern('mirror'); A.pattern.patPick(H.PL(S.doc.items[0].id, 0, 1, 0)); S.pat.opp = 1;
const pc = A.pattern.patOK(); A.pattern.closePattern(); const r = await pc;
ok(Array.isArray(r) && !r.length && S.doc.items.length === 3, 'Cancel while the opposite-hand part is being made: nothing is added');
H.end();
