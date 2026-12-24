// Test agent, round 3 — Positions (Mate Controller) on mechanical mates, and the Bill of Materials of a real
// assembly, on the real OpenCascade kernel:
// - two gears on hinges, a Gear mate 60 : 100: a position saved, the pinion turned on by more than a turn
//   (the wheel with it), Go to the position: both gears back where they were saved (as SolidWorks' Mate
//   Controller puts every component back), and they still turn together afterwards;
// - a hinged lever with angle limits added after a position outside them was saved: going there stops at a
//   limit, its mates hold;
// - a component added after a position was saved stays where it is when going back to it;
// - BOM of an assembly with two copies of a library component (each a rigid sub-assembly), an L-block with
//   an opposite-hand copy, a same-hand mirror and a linear pattern: Parts only, Top-level only, Indented,
//   with a whole sub-assembly suppressed, with one copy dissolved, and Export CSV.
import { asmHarness } from './lib/asm-harness.mjs';
import { block, gearbox } from './lib/step-fixtures.mjs';
import { kernel } from './lib/kernel.mjs';

const k = await kernel(), GB = await gearbox(k), BLK = await block(k);
const LSTEP = (() => { const a = k.makeBox(40, 20, 10), b = k.translate(k.makeBox(10, 10, 10), 0, 0, 10), f = k.fuse(a, b), t = k.exportStep(f); k.releaseAll(); return t; })();
const H = await asmHarness(), { ok, S, A, K, d, w, until, sleep } = H;
const T = A.asmTools, pane = () => d.getElementById('pane');
const wrapD = a => ((a % 360) + 540) % 360 - 180;
const ring = (ro, ri) => { const s = K.newSketch(); K.addCircle(s, [0, 0], ro); K.addCircle(s, [0, 0], ri); return s; };
const axisOf = (id, r) => H.AX(id, f => Math.abs(f.r - r) < 1e-3);
const rotZ = id => S.doc.items.find(i => i.id === id).rot[2];
const turnBy = (id, deg) => { const it = S.doc.items.find(i => i.id === id); A.select(id); H.field('rot.2', String(Math.round((it.rot[2] + deg) * 1000) / 1000)); };
const savePos = name => { H.btn('#bPositions').click(); pane().querySelector('#atPosName').value = name; pane().querySelector('#atPosSave').click(); T.closeTool(); return S.doc.positions.at(-1); };

// ---- a gear pair
const gb = await H.ins(H.part('GearBase', (() => { const s = H.rect(0, 0, 200, 100); K.addCircle(s, [50, 50], 5); K.addCircle(s, [130, 50], 5); return s; })(), 10));
const g1 = await H.ins(H.part('Pinion', ring(30, 5), 10)), g2 = await H.ins(H.part('Wheel', ring(50, 5), 10));
const holeAt = x => H.AX(gb.id, f => Math.abs(f.r - 5) < 1e-3 && Math.abs(f.p[0] - x) < 1e-3);
H.mate([axisOf(g1.id, 5), holeAt(50), H.PL(g1.id, 0, 0, -1), H.PL(gb.id, 0, 0, 1)], 'hinge', { adv: 1 });
H.mate([axisOf(g2.id, 5), holeAt(130), H.PL(g2.id, 0, 0, -1), H.PL(gb.id, 0, 0, 1)], 'hinge', { adv: 1 });
A.openMate(); A.M_setType('gear'); A.mateClick(axisOf(g1.id, 30)); A.mateClick(axisOf(g2.id, 50)); A.matePreview(); A.mateOK(); A.mateCancel();
ok(H.allOk() && S.doc.mates.some(m => m.t === 'gear'), 'two hinged gears coupled 60 : 100');
const p0 = rotZ(g1.id), w0 = rotZ(g2.id), zero = savePos('Zero');
turnBy(g1.id, 100); const turned = savePos('Turned'); const p1 = rotZ(g1.id), w1 = rotZ(g2.id);
T.applyPos(zero.id);
ok(Math.abs(wrapD(rotZ(g1.id) - p0)) < 0.01 && Math.abs(wrapD(rotZ(g2.id) - w0)) < 0.01 && H.allOk(), 'Go to Zero after a 100° turn: both gears back');
T.applyPos(turned.id);
ok(Math.abs(wrapD(rotZ(g1.id) - p1)) < 0.01 && Math.abs(wrapD(rotZ(g2.id) - w1)) < 0.01 && H.allOk(), 'Go to Turned: both gears at 100° / −60°');
for (let i = 0; i < 5; i++) turnBy(g1.id, 100); // the pinion 600° on from Zero, the wheel 360° back
T.applyPos(zero.id);
ok(Math.abs(wrapD(rotZ(g1.id) - p0)) < 0.01 && Math.abs(wrapD(rotZ(g2.id) - w0)) < 0.01 && H.allOk(), 'turned on by more than a turn (pinion 600°), Go to Zero: the pinion and the wheel both back where Zero has them · pinion ' + wrapD(rotZ(g1.id) - p0).toFixed(2) + '°, wheel ' + wrapD(rotZ(g2.id) - w0).toFixed(2) + '°');
const q2 = rotZ(g2.id); turnBy(g1.id, 30);
ok(Math.abs(wrapD(rotZ(g2.id) - q2) + 18) < 0.05 && H.allOk(), 'and the gears still turn together (pinion 30° → wheel −18°)');

// ---- a hinge with limits added after a position outside them was saved
H.btn('#bNew').click();
const base = await H.ins(H.part('Base', H.plateSk(), 20));
const lever = await H.ins(H.part('Lever', (() => { const s = H.rect(-10, -10, 120, 10); K.addCircle(s, [0, 0], 10); return s; })(), 10));
H.mate([axisOf(lever.id, 10), axisOf(base.id, 10), H.PL(lever.id, 0, 0, -1), H.PL(base.id, 0, 0, 1)], 'hinge', { adv: 1 });
const z0 = rotZ(lever.id); turnBy(lever.id, 90); const up = savePos('Up'); turnBy(lever.id, -90);
const mid = S.doc.mates[0].id; A.openMate(null, mid); S.mate.lim = 1; S.mate.v.hmin = -30; S.mate.v.hmax = 45; A.matePreview(); A.mateOK(); A.mateCancel();
T.applyPos(up.id);
const at = Math.abs(wrapD(rotZ(lever.id) - z0));
ok(H.allOk() && (Math.abs(at - 45) < 0.05 || Math.abs(at - 30) < 0.05), 'Go to a position beyond the hinge limits added since: the lever stops at a limit, its mate holds · ' + at.toFixed(2) + '°');
const now = savePos('Now'), extra = await H.ins(H.part('Extra', H.rect(0, 0, 10, 10), 10));
A.select(extra.id); H.field('pos.0', '400'); T.applyPos(now.id);
ok(H.it('Extra').pos[0] === 400, 'a component added after the position was saved stays where it is');

// ---- BOM
H.btn('#bNew').click(); A.cadReg.MESH.clear();
const fi = d.getElementById('fAsmIns');
Object.defineProperty(fi, 'files', { configurable: true, value: [{ name: 'block.step', text: async () => BLK }, { name: 'gearbox.step', text: async () => GB }] }); fi.dispatchEvent(new w.Event('change'));
await until(() => S.doc.items.length >= 8 && H.built()); await sleep(50);
const modalBtn = re => [...d.querySelectorAll('#mbox .mf button')].find(b => re.test(b.textContent));
H.btn('#bAsmSaveLib').click(); d.getElementById('mLibName').value = 'Static GB'; modalBtn(/^(Save|Save as New)$/).click();
const eS = A.libList().find(c => c.name === 'Static GB');
H.btn('#bNew').click(); await sleep(20);
const mb = await H.ins(H.part('MBase', H.rect(0, 0, 300, 300), 10));
await A.libAsm.insertLibComponent(eS.id); await until(() => H.built());
await A.libAsm.insertLibComponent(eS.id); await until(() => H.built());
await A.asm.insertFile('lblock.step', LSTEP); await until(() => H.built());
const L = H.it('lblock'); A.select(L.id); H.field('pos.0', '20'); H.field('pos.1', '30'); H.field('pos.2', '10');
A.select(L.id); A.pattern.openPattern('mirror'); A.pattern.patPick(H.PL(mb.id, 1, 0, 0)); S.pat.opp = 1; await A.pattern.patOK(); await until(() => H.built());
A.select(L.id); A.pattern.openPattern('mirror'); A.pattern.patPick(H.PL(mb.id, 0, 1, 0)); S.pat.keep = 0; A.pattern.patOK(); await until(() => H.built());
A.select(L.id); A.pattern.openPattern('linear'); A.pattern.patPick(H.PL(mb.id, 1, 0, 0)); S.pat.n = 3; S.pat.gap = 50; A.pattern.patOK(); await until(() => H.built());
const rows = m => T.bom(m), q = (rs, n) => (rs.find(r => r.name === n) || {}).qty;
let rs = rows('parts');
ok(rs.length === 10 && q(rs, 'block') === 2 && q(rs, 'Shaft A') === 4 && q(rs, 'lblock') === 4 && q(rs, 'lblock (opposite hand)') === 1 && rs.reduce((s, r) => s + r.qty, 0) === 22, 'Parts only: block 2, the shaft 4, lblock 4 (seed, same-hand mirror, 2 pattern copies), lblock (opposite hand) 1, 22 in all · ' + rs.map(r => r.name + '×' + r.qty).join(', '));
rs = rows('top');
ok(rs.length === 4 && q(rs, 'Static GB') === 2 && rs.find(r => r.name === 'Static GB').sub, 'Top-level only: MBase, Static GB ×2 (its two copies), lblock, lblock (opposite hand)');
rs = rows('indented');
ok(rs.length === 11 && rs[2].no === '2.1' && rs.filter(r => r.level === 1).length === 7 && rs.filter(r => r.level === 1).reduce((s, r) => s + r.qty, 0) === 8, 'Indented: Static GB with its 8 parts under it (per copy)');
A.subasm.toggleSupSub(S.doc.subs[0].id);
ok(q(rows('top'), 'Static GB') === 1 && q(rows('parts'), 'block') === 1, 'one copy suppressed: Static GB 1, block 1');
A.subasm.toggleSupSub(S.doc.subs[0].id); A.subasm.dissolveSub(S.doc.subs[1].id);
rs = rows('top');
ok(q(rs, 'Static GB') === 1 && q(rs, 'block') === 1 && q(rs, 'Shaft A') === 2 && rows('parts').reduce((s, r) => s + r.qty, 0) === 22, 'one copy dissolved: Static GB 1 and its 8 parts loose at the top level, still 22 parts');
H.btn('#bBom').click(); pane().querySelector('[data-bm="indented"]').click();
const m0 = H.saved.length; pane().querySelector('#atCsv').click(); const csv = (await (await H.file(m0 + 1)).text()).trim().split(/\r\n/);
ok(csv[0] === 'Item No.,Part Number,Quantity,Source File,Type' && csv.some(l => /^\d+,lblock \(opposite hand\),1,lblock \(opposite hand\)\.step,Part$/.test(l)) && csv.some(l => /^2,Static GB,1,,Sub-assembly$/.test(l)), 'Export CSV names the opposite-hand part and its file · ' + csv.slice(1, 4).join(' / '));
T.closeTool();
H.end();
