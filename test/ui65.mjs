// Test agent, round 3 — the owner's story end to end, on the real OpenCascade kernel: nine STEP files (a
// plate, two gears, a rack, a crank, a connecting rod, a slider, a screw and a nut) inserted at once, mated
// into one mechanism (Hinge, Gear, Rack Pinion, a slider-crank of two Hinges and a Concentric, Screw, the crank
// and the screw geared 1 : 1 to the pinion), then:
// - turning the pinion 90° by hand: the wheel −45°, the rack 31.4 mm, the crank −90°, the slider to
//   250 + √(120² − 50²), the nut 1.25 mm along the screw; every mate holds;
// - Export STEP and opened again: every part where it was; Save and Open: every mate holds;
// - Add Motion (a continuous motion on the pinion) and Play in the Library environment, Save to the Library:
//   the entry says the mechanism has 1 degree of freedom, as SolidWorks says of it (not one per part);
// - placed in the Layout, Play 1 s: every part moves as by hand;
// - inserted into an assembly and its plate mated onto a table: a flexible sub-assembly whose pinion still
//   drives the slider.
import { asmHarness } from './lib/asm-harness.mjs';
import { kernel } from './lib/kernel.mjs';

const k = await kernel();
const hole = (sh, x, y) => k.cut(sh, k.translate(k.makeCylinder(5, 100), x, y, -1));
const out = sh => { const t = k.exportStep(sh); k.releaseAll(); return t; };
const FILES = [
  ['plate.step', out([[60, 140], [120, 140], [250, 100], [340, 40]].reduce((s, [x, y]) => hole(s, x, y), k.makeBox(400, 200, 10)))],
  ['pinion.step', out(hole(k.makeCylinder(20, 10), 0, 0))], ['wheel.step', out(hole(k.makeCylinder(40, 10), 0, 0))],
  ['rack.step', out(k.makeBox(160, 10, 10))],
  ['crank.step', out(hole(hole(k.translate(k.makeBox(70, 20, 10), -10, -10, 0), 0, 0), 50, 0))],
  ['rod.step', out(hole(hole(k.translate(k.makeBox(140, 20, 10), -10, -10, 0), 0, 0), 120, 0))],
  ['slider.step', out(hole(k.translate(k.makeBox(40, 20, 20), -20, -10, 0), 0, 0))],
  ['screw.step', out(k.makeCylinder(5, 100))], ['nut.step', out(hole(k.translate(k.makeBox(30, 30, 10), -15, -15, 0), 0, 0))],
];
const H = await asmHarness(), { ok, S, A, d, w, until, sleep } = H;
const fi = d.getElementById('fAsmIns');
const insert = async (files, n) => { Object.defineProperty(fi, 'files', { configurable: true, value: files.map(([name, text]) => ({ name, text: async () => text })) }); fi.dispatchEvent(new w.Event('change')); await until(() => S.doc.items.length >= n && H.built(), 60000); await sleep(50); };
const wrapD = a => ((a % 360) + 540) % 360 - 180;
await insert(FILES, 9);
ok(S.doc.items.map(i => i.name).join() === 'plate,pinion,wheel,rack,crank,rod,slider,screw,nut' && H.it('plate').fixed, 'nine STEP files inserted at once, the plate (first) fixed');
const I = n => H.it(n).id;
const AXr = (id, r, x, y) => H.AX(id, f => Math.abs(f.r - r) < 1e-3 && (x == null || Math.hypot(f.p[0] - x, f.p[1] - y) < 1e-3));
const gear = (a, b, ga, gb) => { A.openMate(); A.M_setType('gear'); A.mateClick(a); A.mateClick(b); if (ga) { S.mate.v.ga = ga; S.mate.v.gb = gb; } A.matePreview(); const r = S.mate.res; A.mateOK(); A.mateCancel(); return r; };
const P = I('plate');
// put the parts roughly where they go, as a user drags them there first
for (const [n, x, y] of [['rack', 60, 182], ['slider', 380, 100], ['crank', 250, 100], ['rod', 300, 100], ['nut', 340, 40]]) { A.select(I(n)); H.field('pos.0', String(x)); H.field('pos.1', String(y)); }
H.mate([AXr(I('pinion'), 5), AXr(P, 5, 60, 140), H.PL(I('pinion'), 0, 0, -1), H.PL(P, 0, 0, 1)], 'hinge', { adv: 1 });
H.mate([AXr(I('wheel'), 5), AXr(P, 5, 120, 140), H.PL(I('wheel'), 0, 0, -1), H.PL(P, 0, 0, 1)], 'hinge', { adv: 1 });
const rg = gear(AXr(I('pinion'), 20), AXr(I('wheel'), 40));
H.mate([H.PL(I('rack'), 0, 0, -1), H.PL(P, 0, 0, 1)], 'coin');
H.mate([H.PL(I('rack'), 0, -1, 0), H.PL(P, 0, -1, 0)], 'dist', { v: { dist: 180 } });
H.mate([H.PL(I('rack'), -1, 0, 0), H.PL(P, -1, 0, 0)], 'para');
A.openMate(); A.M_setType('rack'); A.mateClick(H.EDGE(I('rack'), e => e.k === 'line' && Math.abs(e.a[1] - e.b[1]) < 1e-6 && Math.abs(e.a[0] - e.b[0]) > 100 && e.a[1] < 1e-6 && e.a[2] < 1e-6)); A.mateClick(AXr(I('wheel'), 40)); A.matePreview(); const rr = S.mate.res; A.mateOK(); A.mateCancel();
H.mate([AXr(I('crank'), 5, 0, 0), AXr(P, 5, 250, 100), H.PL(I('crank'), 0, 0, -1), H.PL(P, 0, 0, 1)], 'hinge', { adv: 1 });
H.mate([AXr(I('rod'), 5, 0, 0), AXr(I('crank'), 5, 50, 0), H.PL(I('rod'), 0, 0, -1), H.PL(I('crank'), 0, 0, 1)], 'hinge', { adv: 1 });
H.mate([H.PL(I('slider'), 0, 0, -1), H.PL(P, 0, 0, 1)], 'coin');
H.mate([H.PL(I('slider'), 0, -1, 0), H.PL(P, 0, -1, 0)], 'dist', { v: { dist: 90 } });
H.mate([AXr(I('slider'), 5), AXr(I('rod'), 5, 120, 0)], 'conc');
const rc = gear(AXr(I('crank'), 5, 0, 0), AXr(I('pinion'), 20), 1, 1);
H.mate([AXr(I('screw'), 5), AXr(P, 5, 340, 40), H.PL(I('screw'), 0, 0, -1), H.PL(P, 0, 0, -1)], 'hinge', { adv: 1 });
H.mate([H.PL(I('nut'), 1, 0, 0), H.PL(P, 1, 0, 0)], 'para');
A.openMate(); A.M_setType('screw'); A.mateClick(AXr(I('nut'), 5)); A.mateClick(AXr(I('screw'), 5)); S.mate.v.pitch = 5; A.matePreview(); const rs = S.mate.res; A.mateOK(); A.mateCancel();
const rsg = gear(AXr(I('screw'), 5), AXr(I('pinion'), 20), 1, 1);
ok([rg, rr, rc, rs, rsg].every(r => r && r.ok) && H.allOk() && S.doc.mates.length === 17, '17 mates, all solved · ' + H.res().split(' | ').filter(x => !/:ok$/.test(x)).join(' | '));
ok(Math.abs(H.wpos(I('slider'))[0] - 420) < 1e-6 && Math.abs(H.wpos(I('rack'))[1] - 180) < 1e-6, 'the slider at the dead centre (x 420 = 250 + 50 + 120), the rack on the wheel (y 180)');
const wp = n => H.wpos(I(n)), rz = n => H.it(n).rot[2];
const s0 = { w: rz('wheel'), c: rz('crank'), s: rz('screw'), rack: wp('rack')[0], nut: wp('nut')[2] };
const p0 = rz('pinion'); A.select(I('pinion')); H.field('rot.2', String(p0 + 90));
const SLX = 250 + Math.sqrt(120 * 120 - 50 * 50);
ok(Math.abs(wrapD(rz('wheel') - s0.w) + 45) < 0.01 && Math.abs(wp('rack')[0] - s0.rack + 20 * Math.PI / 2) < 0.01 && Math.abs(wrapD(rz('crank') - s0.c) + 90) < 0.01 && Math.abs(wp('slider')[0] - SLX) < 0.01 && Math.abs(Math.abs(wp('nut')[2] - s0.nut) - 1.25) < 0.01 && H.allOk(),
  `turning the pinion 90° by hand: wheel ${wrapD(rz('wheel') - s0.w).toFixed(2)}°, rack ${(wp('rack')[0] - s0.rack).toFixed(2)} mm, crank ${wrapD(rz('crank') - s0.c).toFixed(2)}°, slider x ${wp('slider')[0].toFixed(2)} (${SLX.toFixed(2)}), nut ${(wp('nut')[2] - s0.nut).toFixed(2)} mm`);
A.select(I('pinion')); H.field('rot.2', String(p0));
ok(Math.abs(wp('slider')[0] - 420) < 1e-3 && H.allOk(), 'and back: the slider at x 420 again');

// ---- Export STEP and back; Save and Open
const poses = new Map(S.doc.items.map(i => [i.name, H.wpos(i.id)]));
let n0 = H.saved.length; H.btn('#bAsmStep').click(); const stp = await (await H.file(n0 + 1)).text();
n0 = H.saved.length; H.btn('#bSave').click(); const asmText = await (await H.file(n0 + 1)).text();
H.btn('#bNew').click(); A.cadReg.MESH.clear();
await insert([['mechanism.step', stp]], 9);
const bad = S.doc.items.filter(i => { const p = poses.get(i.name); return !p || p.some((x, j) => Math.abs(x - H.wpos(i.id)[j]) > 1e-3); }).map(i => i.name);
ok(S.doc.items.length === 9 && !bad.length, 'Export STEP, opened again: the nine parts where they were, by name ' + bad.join(', '));
H.btn('#bNew').click(); A.cadReg.MESH.clear();
A.asm.openAsmFile('mechanism.asm.json', asmText); await until(() => S.doc.items.length === 9 && H.built()); await sleep(50);
ok(S.doc.mates.length === 17 && H.allOk() && Math.abs(H.wpos(I('slider'))[0] - 420) < 1e-3, 'Save and Open: 17 mates, all solved');

// ---- Add Motion, Play, Save to the Library
H.btn('#bAsmLib').click(); await until(() => S.design && S.design.env === 'comp' && H.built()); await sleep(50);
const D = S.dof[I('pinion')], fr = D ? D.free.findIndex(f => f.k === 'rot') : -1;
ok(fr >= 0 && H.allOk(), 'Add Motion: the pinion offers its rotation');
A.select(I('pinion')); A.partAction('adddrv:' + fr); Object.assign(S.doc.drivers[0], { mode: 'cont', v: 90 });
const g = n => { const o = H.W.rt.get(I(n)).g; o.updateMatrixWorld(true); return o; };
const w0 = g('wheel').rotation.z;
H.btn('#bPlay').click(); A.advance(1);
ok(Math.abs(wrapD((g('wheel').rotation.z - w0) / Math.PI * 180) + 45) < 0.05 && Math.abs(g('slider').position.x - SLX) < 0.05 && Math.abs(g('nut').position.z - 1.25) < 0.01, 'Play 1 s at 90°/s in the Library environment: wheel −45°, slider at ' + g('slider').position.x.toFixed(2) + ', nut 1.25 mm');
A.resetSim(); await sleep(20);
S.doc.title = 'Mechanism'; H.btn('#bDsgSave').click(); await sleep(50);
const e = A.libList().find(c => c.name === 'Mechanism');
ok(e && e.def.drivers.length === 1 && e.def.items.length === 9, 'saved to the library with its motion');
ok(e && e.dof === 1, 'the library says the mechanism has 1 degree of freedom (everything is geared to the pinion), as SolidWorks does · it says ' + (e && e.dof) + ' DOF');

// ---- the Layout
H.btn('#bDsgClose').click(); await sleep(50);
const pe = t => { const v = new w.MouseEvent(t, { clientX: 5, clientY: 5, bubbles: true, button: 0, buttons: 1 }); Object.defineProperty(v, 'pointerId', { value: 1 }); return v; };
const row = d.querySelector(`#libList [data-lib="${e.id}"]`); row.dispatchEvent(pe('pointerdown')); row.dispatchEvent(pe('pointerup'));
const cu = S.doc.items.at(-1), sub = () => A.world.rt.get(cu.id)?.mov?.sub;
ok(S.mode === 'line' && await until(() => sub() && sub().doc.items.every(i => sub().rt.get(i.id)?.own.some(m => m.userData.cad)), 20000), 'placed in the Layout, it builds');
const sw = sub(), sg = n => { const o = sw.rt.get(sw.doc.items.find(i => i.name === n).id).g; o.updateMatrixWorld(true); return o; };
const L0 = { sx: sg('slider').position.x, rk: sg('rack').position.x, nz: sg('nut').position.z, wr: sg('wheel').rotation.z };
A.play(); A.advance(1);
ok(Math.abs(wrapD((sg('wheel').rotation.z - L0.wr) / Math.PI * 180) + 45) < 0.05 && Math.abs(sg('slider').position.x - L0.sx - (SLX - 420)) < 0.05 && Math.abs(sg('rack').position.x - L0.rk + 20 * Math.PI / 2) < 0.05 && Math.abs(sg('nut').position.z - L0.nz - 1.25) < 0.01,
  'Play 1 s in the Layout: the wheel −45°, the slider ' + (sg('slider').position.x - L0.sx).toFixed(2) + ' mm, the rack ' + (sg('rack').position.x - L0.rk).toFixed(2) + ' mm, the nut 1.25 mm');
A.play(); A.resetSim();

// ---- into an assembly: a flexible sub-assembly that still works
H.btn('#bAsm').click(); await until(() => S.design && S.design.env === 'asm'); H.btn('#bNew').click(); await sleep(20);
await H.ins(H.part('Table', H.rect(0, 0, 600, 400), 20));
const ins = await A.libAsm.insertLibComponent(e.id); await until(() => H.built());
const sb = (S.doc.subs || []).find(s => s.name === 'Mechanism');
// its plate mated onto the table, as the owner would
const tb = H.it('Table'), pl = ins.find(i => i.name === 'plate');
H.mate([H.PL(pl.id, 0, 0, -1), H.PL(tb.id, 0, 0, 1)], 'coin'); H.mate([H.PL(pl.id, 0, -1, 0), H.PL(tb.id, 0, -1, 0)], 'coin'); H.mate([H.PL(pl.id, -1, 0, 0), H.PL(tb.id, -1, 0, 0)], 'coin');
const pn = ins.find(i => i.name === 'pinion'), sl = ins.find(i => i.name === 'slider'), sx0 = H.wpos(sl.id)[0];
A.select(pn.id); H.field('rot.2', String(pn.rot[2] + 90));
ok(sb && sb.flex && H.allOk() && Math.abs(H.wpos(sl.id)[0] - sx0 - (SLX - 420)) < 0.01, 'inserted into an assembly, its plate mated onto a table: the flexible sub-assembly Mechanism, turning its pinion 90° moves its slider ' + (H.wpos(sl.id)[0] - sx0).toFixed(2) + ' mm');
H.end();
