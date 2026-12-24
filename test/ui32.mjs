// Assembly: Move Component and Rotate Component PropertyManager, as in SolidWorks: Free Drag, Along
// Assembly XYZ, Along Entity, By Delta XYZ, To XYZ Position; Rotate Free Drag, About Entity, By Delta XYZ;
// mates respected (mated parts follow, moves the mates refuse are refused, fixed parts stay), one undo step
// per move, and Collision Detection with Stop at collision.
import { asmHarness } from './lib/asm-harness.mjs';

const H = await asmHarness(), { ok, S, A, d, w, sleep, near } = H, P = A.movePm;
const pane = () => d.getElementById('pane');
const typeIn = (k, v) => { const el = pane().querySelector(`[data-mcv="${k}"]`); el.value = String(v); el.dispatchEvent(new w.Event('input', { bubbles: true })); };
const click = sel => pane().querySelector(sel).click();
const pos = id => H.wpos(id);
const box = id => { const m = H.meshOf(id); m.updateWorldMatrix(true, false); m.geometry.computeBoundingBox(); return m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld); };
const same = (a, b, e = 1e-3) => a.every((v, i) => Math.abs(v - b[i]) <= e);

H.btn('#bNew').click();
const base = await H.ins(H.part('Base', H.rect(0, 0, 300, 100), 20));
const blk = await H.ins(H.part('Block', H.rect(0, 0, 40, 40), 40));
ok(base.fixed && !blk.fixed, 'a fixed base and a free block');

// ---- Move Component: By Delta XYZ, To XYZ Position
H.btn('#bMoveC').click();
ok(S.mc && S.mc.kind === 'move' && /Move Component/.test(pane().textContent) && pane().querySelectorAll('[data-mcm]').length === 5, 'Move Component opens its PropertyManager with 5 ways to move');
A.select(blk.id);
click('[data-mcm="delta"]');
const p0 = pos(blk.id), nu = H.saved.length;
typeIn('d.0', 10); typeIn('d.1', 20); typeIn('d.2', 30); click('#mcApply');
ok(same(pos(blk.id), [p0[0] + 10, p0[1] + 20, p0[2] + 30]), 'By Delta XYZ moves the block by (10, 20, 30) mm');
H.btn('#bUndo').click();
ok(same(pos(blk.id), p0), 'one Undo takes the move back');
click('[data-mcm="xyz"]');
ok(same(S.mc.p, p0), 'To XYZ Position shows where the component is now');
typeIn('p.0', 0); typeIn('p.1', 150); typeIn('p.2', 0);
const el = pane().querySelector('[data-mcv="p.2"]'); el.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
ok(same(pos(blk.id), [0, 150, 0]), 'To XYZ Position (Enter applies) puts the component origin at (0, 150, 0)');

// ---- fixed parts don't move
A.select(base.id); click('[data-mcm="delta"]'); typeIn('d.0', 10); click('#mcApply');
ok(same(pos(base.id), [0, 0, 0]) && /fixed/.test(H.toastT()), 'a fixed component is not moved: ' + H.toastT());

// ---- Along Assembly XYZ: a drag only moves along the chosen axis
A.select(blk.id);
click('[data-mcm="axis"]'); click('[data-mcax="y"]');
const q0 = pos(blk.id);
await H.drag(H.pt(blk.id, [20, 20, 40]), 80, 40);
const q1 = pos(blk.id);
ok(Math.abs(q1[1] - q0[1]) > 1 && near(q1[0], q0[0]) && near(q1[2], q0[2]), 'Along Assembly XYZ (Y): the drag moves the block along Y only · ' + q1.join(', '));
typeIn('d.0', -25); click('#mcApply');
ok(same(pos(blk.id), [q1[0], q1[1] - 25, q1[2]]), 'and a typed distance moves it 25 mm back along Y');

// ---- mates are respected: on the base top it can still slide, not lift
H.mate([H.PL(blk.id, 0, 0, -1), H.PL(base.id, 0, 0, 1)], 'coin');
ok(near(pos(blk.id)[2], 20) && H.allOk(), 'the block is mated onto the base top');
H.btn('#bMoveC').click(); A.select(blk.id); click('[data-mcm="delta"]');
const m0 = pos(blk.id);
typeIn('d.0', 0); typeIn('d.1', 0); typeIn('d.2', 50); click('#mcApply');
ok(same(pos(blk.id), m0) && /can't move that way/.test(H.toastT()), 'a move the mates refuse is refused: ' + H.toastT());
typeIn('d.0', 30); typeIn('d.2', 0); click('#mcApply');
ok(same(pos(blk.id), [m0[0] + 30, m0[1], m0[2]]) && H.allOk(), 'a move the mates allow (sliding on the base) is made');

// ---- Along Entity: an edge of the base gives the direction
click('[data-mcm="entity"]');
ok(/Click an edge, axis or face/.test(pane().textContent), 'Along Entity asks for an edge, axis or face');
const edgeX = H.EDGE(base.id, e => e.k === 'line' && Math.abs(e.a[1] - e.b[1]) < 1e-6 && Math.abs(e.a[2] - e.b[2]) < 1e-6 && Math.abs(e.a[0] - e.b[0]) > 200);
P.mcEntity(edgeX);
ok(S.mc.ent && /Edge/.test(pane().textContent), 'the base edge along X is the entity');
const e0 = pos(blk.id);
typeIn('d.0', 15); click('#mcApply');
ok(same(pos(blk.id), [e0[0] + 15, e0[1], e0[2]]) || same(pos(blk.id), [e0[0] - 15, e0[1], e0[2]]), 'Along Entity moves 15 mm along the edge');

// ---- Rotate Component
H.btn('#bRotC').click(); A.select(blk.id);
ok(S.mc.kind === 'rotate' && pane().querySelectorAll('[data-mcm]').length === 3, 'Rotate Component: Free Drag, About Entity, By Delta XYZ');
click('[data-mcm="delta"]');
const B = () => S.doc.items.find(i => i.id === blk.id);
const c0 = box(blk.id).getCenter(new H.V()), r0 = B().rot[2];
typeIn('a.2', 90); click('#mcApply');
const c1 = box(blk.id).getCenter(new H.V());
ok(Math.abs(((B().rot[2] - r0 - 90) % 360 + 540) % 360 - 180) < 0.01 && c1.distanceTo(c0) < 0.01 && H.allOk(), 'By Delta XYZ turns the block 90° about Z, about its centre, still on the base');
typeIn('a.2', 0); typeIn('a.0', 90); const pb0 = pos(blk.id); click('#mcApply');
ok(Math.abs(((B().rot[2] - r0 - 90) % 360 + 540) % 360 - 180) < 0.01 && same(pos(blk.id), pb0) && /can't move that way/.test(H.toastT()), 'a turn the mate refuses (tipping it over) is refused, nothing moves');
typeIn('a.0', 0);
click('[data-mcm="entity"]');
const edgeZ = H.EDGE(base.id, e => e.k === 'line' && Math.abs(e.a[2] - e.b[2]) > 10 && Math.abs(e.a[0]) < 1e-6 && Math.abs(e.a[1]) < 1e-6);
P.mcEntity(edgeZ); typeIn('ang.0', 30);
const before = box(blk.id).getCenter(new H.V()), rr = Math.hypot(before.x, before.y);
click('#mcApply');
const after = box(blk.id).getCenter(new H.V());
ok(Math.abs(Math.hypot(after.x, after.y) - rr) < 0.01 && after.distanceTo(before) > 1 && near(after.z, before.z), 'About Entity turns the block 30° about the base\'s vertical edge');
// free drag turns it, mates hold
click('[data-mcm="free"]');
const f0 = B().rot.slice();
await H.drag(H.pt(blk.id, [20, 20, 40]), 60, 0);
ok(Math.abs(B().rot[2] - f0[2]) > 1 && H.allOk(), 'Free Drag of Rotate turns the block, and its mate still holds');

// ---- Collision Detection: Stop at collision
H.btn('#bNew').click();
const b2 = await H.ins(H.part('Base', H.rect(0, 0, 400, 100), 20));
const a2 = await H.ins(H.part('A', H.rect(0, 0, 40, 40), 40)), c2 = await H.ins(H.part('C', H.rect(0, 0, 40, 40), 40));
H.mate([H.PL(a2.id, 0, 0, -1), H.PL(b2.id, 0, 0, 1)], 'coin'); H.mate([H.PL(c2.id, 0, 0, -1), H.PL(b2.id, 0, 0, 1)], 'coin');
H.btn('#bMoveC').click(); A.select(a2.id); click('[data-mcm="xyz"]');
typeIn('p.0', 20); typeIn('p.1', 30); typeIn('p.2', 20); click('#mcApply');
A.select(c2.id); click('[data-mcm="xyz"]'); typeIn('p.0', 200); typeIn('p.1', 30); typeIn('p.2', 20); click('#mcApply');
ok(same(pos(a2.id), [20, 30, 20]) && same(pos(c2.id), [200, 30, 20]), 'two blocks on the base, 140 mm apart');
const cb = pane().querySelector('[data-mcc="coll"]'); cb.checked = true; cb.dispatchEvent(new w.Event('change', { bubbles: true }));
ok(S.mc.coll === true, 'Collision Detection is on');
A.select(a2.id); click('[data-mcm="axis"]'); click('[data-mcax="x"]');
const sp = H.scr3([240, 50, 40]), ap = H.scr3([40, 50, 40]);
await H.drag([40, 50, 40], sp[0] - ap[0], sp[1] - ap[1]);
const ba = box(a2.id), bc = box(c2.id);
ok(ba.max.x <= bc.min.x + 0.3 && ba.max.x > 60 && /Collision/.test(H.toastT()), 'dragging A into C stops before A cuts into C · A ends at x ' + ba.max.x.toFixed(1) + ' · ' + H.toastT());
ok(/Collision: A would cut into C/.test(pane().textContent), 'the PropertyManager says which components collide');
// touching is not a collision: put A against C exactly
typeIn('d.0', bc.min.x - ba.max.x); click('#mcApply');
const ba2 = box(a2.id);
ok(near(ba2.max.x, bc.min.x, 1e-3), 'A can be moved to touch C face to face');
cb.checked = false; const cb2 = pane().querySelector('[data-mcc="coll"]'); cb2.checked = false; cb2.dispatchEvent(new w.Event('change', { bubbles: true }));
const g0 = pos(a2.id);
await H.drag(H.pt(a2.id, [20, 20, 40]), (sp[0] - ap[0]) / 3, (sp[1] - ap[1]) / 3);
ok(pos(a2.id)[0] > g0[0] + 5, 'with Collision Detection off, the drag goes through');

// ---- closing
H.key('Escape');
ok(!S.mc && !/Move Component/.test(pane().textContent), 'Esc closes the PropertyManager');
H.btn('#bMoveC').click(); A.openMate();
ok(!S.mc && S.mate, 'opening Mate closes Move Component'); A.mateCancel();
H.end();
