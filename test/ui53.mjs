// Test agent, round 1 — Move Component / Rotate Component on mechanisms, on the real OpenCascade kernel:
// a floating gearbox (its housing not fixed) turned with Rotate Component must carry its gears along without
// breaking the gear ratio relative to the housing; Collision Detection must stop a part mated rigidly to the
// dragged one from cutting into another part; a part that starts out interfering can be dragged clear;
// fixed parts and moves the mates refuse are refused with a message.
import { asmHarness } from './lib/asm-harness.mjs';
import { block, gearbox } from './lib/step-fixtures.mjs';
import { kernel } from './lib/kernel.mjs';

const k = await kernel(), GB = await gearbox(k), BLK = await block(k);
const H = await asmHarness(), { ok, S, A, d, w, until, sleep } = H;
const fi = d.getElementById('fAsmIns');
const pickFiles = async (files, n) => { Object.defineProperty(fi, 'files', { configurable: true, value: files.map(([name, text]) => ({ name, text: async () => text })) }); fi.dispatchEvent(new w.Event('change')); await until(() => S.doc.items.length >= n && H.built()); await sleep(50); };
const I = n => H.it(n), ax = (n, r) => H.AX(I(n).id, f => Math.abs(f.r - r) < 1e-3);
const wrapD = a => ((a % 360) + 540) % 360 - 180;

// ---- a floating gearbox turned as a whole
await pickFiles([['block.step', BLK]], 1);
await pickFiles([['gearbox.step', GB]], 8);
H.mate([ax('Shaft A', 5), H.PL(I('Base').id, 0, 0, 1)], 'lock'); H.mate([ax('Shaft B', 5), H.PL(I('Base').id, 0, 0, 1)], 'lock');
H.mate([ax('Pinion', 30), ax('Shaft A', 5)], 'conc'); H.mate([H.PL(I('Pinion').id, 0, 0, -1), H.PL(I('Base').id, 0, 0, 1)], 'dist', { v: { dist: 30 } });
H.mate([ax('Wheel', 50), ax('Shaft B', 5)], 'conc'); H.mate([H.PL(I('Wheel').id, 0, 0, -1), H.PL(I('Base').id, 0, 0, 1)], 'dist', { v: { dist: 30 } });
A.openMate(); A.M_setType('gear'); A.mateClick(ax('Pinion', 30)); A.mateClick(ax('Wheel', 50)); A.matePreview(); A.mateOK(); A.mateCancel();
ok(H.allOk() && !I('Base').fixed && S.dof[I('Base').id].moves === 6, 'a gearbox whose base floats (inserted after a fixed block), its gears coupled 60 : 100 · ' + H.dofs());
const rel = n => wrapD(I(n).rot[2] - I('Base').rot[2]);
const r0 = { p: rel('Pinion'), w: rel('Wheel') };
A.select(I('Base').id); A.movePm.openMovePM('rotate'); S.mc.mode = 'delta'; S.mc.a = [0, 0, 90];
const rok = A.movePm.mcApply();
const dp = wrapD(rel('Pinion') - r0.p), dw = wrapD(rel('Wheel') - r0.w);
ok(rok && H.allOk() && Math.abs(wrapD(I('Base').rot[2]) - 90) < 1e-6, 'Rotate Component By Delta Z 90° turns the base, its mates hold');
ok(Math.abs(60 * dp + 100 * dw) < 0.5, 'relative to the housing the gears still mesh 60 : 100 (pinion turned ' + dp.toFixed(1) + '°, wheel ' + dw.toFixed(1) + '° in the housing)');
ok(Math.abs(dp) < 0.5 && Math.abs(dw) < 0.5, 'turning the whole gearbox carries the gears with it (no spin inside the housing) · ' + dp.toFixed(1) + '° / ' + dw.toFixed(1) + '°');
A.movePm.closeMovePM();

// ---- Collision Detection and a part mated to the dragged one
H.btn('#bNew').click();
const pane = () => d.getElementById('pane');
const click = sel => pane().querySelector(sel).click();
const typeIn = (kk, v) => { const el = pane().querySelector(`[data-mcv="${kk}"]`); el.value = String(v); el.dispatchEvent(new w.Event('input', { bubbles: true })); };
const pos = id => S.doc.items.find(i => i.id === id).pos.slice();
const b2 = await H.ins(H.part('Base', H.rect(0, 0, 400, 100), 20));
const a2 = await H.ins(H.part('A', H.rect(0, 0, 40, 40), 40)), c2 = await H.ins(H.part('C', H.rect(0, 0, 40, 40), 40)), t2 = await H.ins(H.part('Tab', H.rect(0, 0, 10, 40), 60));
H.mate([H.PL(a2.id, 0, 0, -1), H.PL(b2.id, 0, 0, 1)], 'coin'); H.mate([H.PL(c2.id, 0, 0, -1), H.PL(b2.id, 0, 0, 1)], 'coin');
H.btn('#bMoveC').click();
const place = (id, p) => { A.select(id); click('[data-mcm="xyz"]'); typeIn('p.0', p[0]); typeIn('p.1', p[1]); typeIn('p.2', p[2]); click('#mcApply'); };
place(a2.id, [20, 30, 20]); place(c2.id, [200, 30, 20]); place(t2.id, [60, 30, 20]);
H.mate([H.PL(t2.id, 0, 0, -1), H.PL(b2.id, 0, 0, 1)], 'coin'); H.mate([H.PL(t2.id, -1, 0, 0), H.PL(a2.id, 1, 0, 0)], 'coin'); H.mate([H.PL(t2.id, 0, -1, 0), H.PL(a2.id, 0, -1, 0)], 'coin');
ok(H.allOk() && pos(t2.id)[0] === 60, 'a tab mated flush on the right of block A rides with it · ' + JSON.stringify(pos(t2.id)));
H.btn('#bMoveC').click();
const cb = pane().querySelector('[data-mcc="coll"]'); cb.checked = true; cb.dispatchEvent(new w.Event('change', { bubbles: true }));
A.select(a2.id); click('[data-mcm="axis"]'); click('[data-mcax="x"]');
const sp = H.scr3([240, 50, 40]), ap = H.scr3([40, 50, 40]);
await H.drag([40, 50, 40], sp[0] - ap[0], sp[1] - ap[1]);
const tabRight = pos(t2.id)[0] + 10, cLeft = pos(c2.id)[0];
ok(/Collision/.test(H.toastT()) && tabRight <= cLeft + 0.3, 'dragging A toward C with Stop at collision: the tab riding on A stops at C instead of cutting into it · tab right x ' + tabRight.toFixed(1) + ', C left x ' + cLeft + ' · ' + H.toastT());
// a part that starts inside another can be dragged clear
const cb2 = pane().querySelector('[data-mcc="coll"]'); cb2.checked = false; cb2.dispatchEvent(new w.Event('change', { bubbles: true }));
A.select(t2.id); A.del();
place(a2.id, [20, 30, 20]); place(c2.id, [50, 30, 20]);
const cb3 = pane().querySelector('[data-mcc="coll"]'); cb3.checked = true; cb3.dispatchEvent(new w.Event('change', { bubbles: true }));
A.select(c2.id); click('[data-mcm="axis"]'); click('[data-mcax="x"]');
const q1 = H.scr3([150, 50, 40]), q0 = H.scr3([70, 50, 40]);
await H.drag([80, 50, 60], q1[0] - q0[0], q1[1] - q0[1]);
ok(pos(c2.id)[0] > 60, 'C started 30 mm inside A: with Stop at collision on it can still be dragged clear · x ' + pos(c2.id)[0]);
// refusals
H.btn('#bRotC').click(); A.select(b2.id); click('[data-mcm="delta"]'); typeIn('a.0', 10); click('#mcApply');
ok(/fixed/.test(H.toastT()) && pos(b2.id).join() === '0,0,0', 'Rotate on the fixed base is refused: ' + H.toastT());
A.select(c2.id); typeIn('a.0', 180); const rc = JSON.stringify(S.doc.items.find(i => i.id === c2.id).rot); click('#mcApply');
ok(/can't move that way/.test(H.toastT()) && JSON.stringify(S.doc.items.find(i => i.id === c2.id).rot) === rc, 'turning C over (its bottom is Coincident on the base) is refused and nothing moves');
H.end();
