// Assembly round 3 — Exploded View, Bill of Materials and Positions, on the real OpenCascade kernel:
// - Exploded View: Explode Steps (a direction and a distance, typed or dragged on the slider) move only
//   the drawing: poses, mates and Save stay; a component of a rigid sub-assembly brings the whole
//   sub-assembly; Collapse and Explode; anything that solves the mates collapses the view first, so the
//   solver never reads an exploded part; Undo; the steps are saved with the assembly;
// - Bill of Materials: Parts only, Top-level only (gearbox ×2), Indented, suppressed parts left out,
//   Export CSV;
// - Positions: save two positions of a slider, go back and forth (one undo step each), saved with the file.
import { asmHarness } from './lib/asm-harness.mjs';
import { block, gearbox } from './lib/step-fixtures.mjs';
import { kernel } from './lib/kernel.mjs';

const k = await kernel(), GB = await gearbox(k), BLK = await block(k);
const H = await asmHarness(), { ok, S, A, d, w, until, sleep } = H;
const T = A.asmTools, pane = () => d.getElementById('pane');
const fi = d.getElementById('fAsmIns');
const pickFiles = async (files, n) => { Object.defineProperty(fi, 'files', { configurable: true, value: files.map(([name, text]) => ({ name, text: async () => text })) }); fi.dispatchEvent(new w.Event('change')); await until(() => S.doc.items.length >= n && H.built()); await sleep(50); };
const ctr = id => { const m = H.meshOf(id); m.updateWorldMatrix(true, false); m.geometry.computeBoundingBox(); return m.geometry.boundingBox.getCenter(new H.V()).applyMatrix4(m.matrixWorld); };
const near3 = (a, b, e = 1e-3) => Math.abs(a.x - b.x) < e && Math.abs(a.y - b.y) < e && Math.abs(a.z - b.z) < e;
const fire = (el, t) => el.dispatchEvent(new w.Event(t, { bubbles: true }));

// ---- a base, two blocks standing on it (Coincident), one more on the first
const base = await H.ins(H.part('Base', H.rect(0, 0, 300, 200), 10));
const a = await H.ins(H.part('BlockA', H.rect(0, 0, 40, 40), 30)), b = await H.ins(H.part('BlockB', H.rect(0, 0, 40, 40), 30));
A.select(a.id); H.field('pos.0', '30'); H.field('pos.1', '30'); A.select(b.id); H.field('pos.0', '150'); H.field('pos.1', '60');
H.mate([H.PL(a.id, 0, 0, -1), H.PL(base.id, 0, 0, 1)], 'coin'); H.mate([H.PL(b.id, 0, 0, -1), H.PL(base.id, 0, 0, 1)], 'coin');
ok(H.allOk() && Math.abs(H.wpos(a.id)[2] - 10) < 1e-6, 'two blocks standing on the base');
const ca0 = ctr(a.id), cb0 = ctr(b.id), pa0 = JSON.stringify(H.it('BlockA').pos);

// ---- Exploded View
H.btn('#bExplode').click();
ok(S.atool && S.atool.k === 'exp' && /Exploded View/.test(pane().textContent), 'Exploded View opens its PropertyManager');
T.atPick(H.it('BlockB').id); // the selection opened with nothing selected or with BlockB: make it BlockA only
S.atool.sel = []; T.atPick(a.id);
pane().querySelector('[data-xa="z"]').click();
const dist = pane().querySelector('#atDist'); dist.value = '120'; fire(dist, 'input');
ok(near3(ctr(a.id), ca0.clone().add(new H.V(0, 0, 120))), 'typing 120 mm along Z shows BlockA moved up 120 mm while the step is made');
const drag = pane().querySelector('#atDrag'); drag.value = '80'; fire(drag, 'input');
ok(near3(ctr(a.id), ca0.clone().add(new H.V(0, 0, 80))) && S.atool.dist === 80, 'dragging the distance slider to 80 mm moves it with the slider');
const s1 = T.addStep();
ok(s1 && S.doc.explode.steps.length === 1 && s1.dist === 80 && near3(ctr(a.id), ca0.clone().add(new H.V(0, 0, 80))), 'Add Step: Explode Step1, BlockA 80 mm up');
ok(JSON.stringify(H.it('BlockA').pos) === pa0 && Math.abs(H.wpos(a.id)[2] - 10) < 1e-6 && H.allOk(), 'only the drawing moved: its pose and its mate are as they were');
T.atPick(b.id); pane().querySelector('[data-xa="x"]').click();
const flip = pane().querySelector('[data-xf]'); flip.checked = true; fire(flip, 'change');
const dist2 = pane().querySelector('#atDist'); dist2.value = '50'; fire(dist2, 'input');
T.addStep();
ok(S.doc.explode.steps.length === 2 && near3(ctr(b.id), cb0.clone().add(new H.V(-50, 0, 0))) && near3(ctr(a.id), ca0.clone().add(new H.V(0, 0, 80))), 'Explode Step2: BlockB 50 mm along −X; both steps show');
pane().querySelector('#atExp').click();
ok(!S.atool.on && near3(ctr(a.id), ca0) && near3(ctr(b.id), cb0), 'Collapse: both back where they stand');
pane().querySelector('#atExp').click();
ok(S.atool.on && near3(ctr(a.id), ca0.clone().add(new H.V(0, 0, 80))), 'Explode again');
// editing a step's distance in the list
const sd = pane().querySelector(`[data-xd="${s1.id}"]`); sd.value = '150'; fire(sd, 'change');
ok(S.doc.explode.steps[0].dist === 150 && near3(ctr(a.id), ca0.clone().add(new H.V(0, 0, 150))), 'Explode Step1 set to 150 mm in the list');
pane().querySelector('#atClose').click();
ok(!S.atool && near3(ctr(a.id), ca0), 'Close: the view collapses');
ok(T.toggleExplode(true) && near3(ctr(b.id), cb0.clone().add(new H.V(-50, 0, 0))), 'Explode from the saved steps without the PropertyManager');
// anything that solves collapses first: the solver never reads an exploded part
A.select(b.id); H.field('pos.1', '90');
ok(near3(ctr(a.id), ca0) && Math.abs(H.wpos(a.id)[2] - 10) < 1e-6 && Math.abs(H.wpos(b.id)[1] - 90) < 1e-6 && Math.abs(H.wpos(b.id)[2] - 10) < 1e-6 && H.allOk(), 'moving BlockB while exploded: the view collapses, BlockA stays on the base, BlockB moves to y 90, mates hold');
T.toggleExplode(true); H.mate([H.PL(a.id, -1, 0, 0), H.PL(base.id, -1, 0, 0)], 'dist', { v: { dist: 20 } });
ok(H.allOk() && Math.abs(H.wpos(a.id)[0] - 20) < 1e-6 && Math.abs(H.wpos(a.id)[2] - 10) < 1e-6, 'a mate made while exploded is solved on the collapsed parts (Distance 20 holds, BlockA still on the base)');
// a component of a rigid sub-assembly brings the whole sub-assembly
await pickFiles([['gearbox.step', GB]], 10);
const gb = S.doc.items.filter(i => i.sub), pin = gb.find(i => i.name === 'Pinion'), bs = gb.find(i => i.name === 'Base 2');
const cp0 = ctr(pin.id), cbs0 = ctr(bs.id);
H.btn('#bExplode').click(); S.atool.sel = []; T.atPick(pin.id); S.atool.axis = 'y'; S.atool.dist = 40; T.addStep();
ok(S.doc.explode.steps[1 + 1].ids.length === 7 && near3(ctr(pin.id), cp0.clone().add(new H.V(0, 40, 0))) && near3(ctr(bs.id), cbs0.clone().add(new H.V(0, 40, 0))), 'picking the Pinion of the rigid gearbox: the step moves all 7 of its components');
H.btn('#bUndo').click();
ok(S.doc.explode.steps.length === 2 && near3(ctr(pin.id), cp0), 'Undo takes the step away (and collapses)');
T.closeTool();
// ---- Save and Open keep the steps
const n0 = H.saved.length; H.btn('#bSave').click(); const file = JSON.parse(await (await H.file(n0 + 1)).text());
ok(file.explode && file.explode.steps.length === 2 && file.explode.steps.every(s => s.ids.every(id => file.items.some(i => i.id === id))), 'Save: the assembly file has its 2 Explode Steps');
await H.saveOpen();
ok(S.doc.explode && S.doc.explode.steps.length === 2 && T.toggleExplode(true) && near3(ctr(H.it('BlockB').id).clone().sub(new H.V(-50, 0, 0)), new H.V(H.wpos(H.it('BlockB').id)[0] + 20, H.wpos(H.it('BlockB').id)[1] + 20, H.wpos(H.it('BlockB').id)[2] + 15)), 'Open: the exploded view comes back');
T.toggleExplode(false);

// ---- Bill of Materials
H.btn('#bNew').click(); A.cadReg.MESH.clear();
await pickFiles([['block.step', BLK]], 1); await pickFiles([['gearbox.step', GB]], 8); await pickFiles([['gearbox.step', GB]], 15);
H.btn('#bBom').click();
const rowsTxt = () => [...pane().querySelectorAll('table.bom tbody tr')].map(r => [...r.children].map(c => c.textContent).join('|'));
let rows = T.bom('parts');
const q = n => (rows.find(r => r.name === n) || {}).qty;
ok(rows.length === 7 && q('block') === 1 && q('Base') === 2 && q('Shaft A') === 4 && q('Pinion') === 2 && rows.reduce((s, r) => s + r.qty, 0) === 15, 'Parts only: block 1, Base 2, the shaft 4 (Shaft A and B are one part), … 15 in all · ' + rows.map(r => r.name + '×' + r.qty).join(', '));
ok(rowsTxt().length === 7 && rowsTxt()[0] === '1|block|1|block.step', 'the PropertyManager shows the table · ' + rowsTxt()[0]);
pane().querySelector('[data-bm="top"]').click();
rows = T.bom('top');
ok(rows.length === 2 && rows[0].name === 'block' && rows[1].name === 'gearbox' && rows[1].qty === 2 && rows[1].sub && rowsTxt().length === 2, 'Top-level only: block 1, gearbox 2 (its two instances) · ' + rowsTxt().join(' / '));
pane().querySelector('[data-bm="indented"]').click();
rows = T.bom('indented');
ok(rows.length === 8 && rows[1].no === '2' && rows[2].no === '2.1' && rows.slice(2).every(r => r.level === 1) && rows.find(r => r.name === 'Shaft A').qty === 2, 'Indented: gearbox ×2 with its 6 parts under it (2.1 …), the shaft 2 per gearbox');
A.subasm.toggleSupItem(S.doc.items.find(i => i.name === 'Pin').id);
rows = T.bom('parts');
ok(q('Pin') === 1, 'a suppressed Pin is left out: Pin 1 (the other gearbox\'s)');
A.subasm.toggleSupItem(S.doc.items.find(i => i.name === 'Pin').id);
const m0 = H.saved.length; pane().querySelector('#atCsv').click(); const csv = await (await H.file(m0 + 1)).text();
const lines = csv.trim().split(/\r\n/);
ok(lines[0] === 'Item No.,Part Number,Quantity,Source File,Type' && lines.length === 9 && lines[1] === '1,block,1,block.step,Part' && /^2,gearbox,2,gearbox.step,Sub-assembly$/.test(lines[2]) && /^2\.1, {2}Base,1,gearbox.step,Part$/.test(lines[3]), 'Export CSV (Indented): a header and 8 lines · ' + lines.slice(0, 4).join(' / '));
pane().querySelector('#atClose').click();

// ---- Positions
H.btn('#bNew').click(); A.cadReg.MESH.clear();
const rail = await H.ins(H.part('Rail', H.rect(0, 0, 400, 60), 10)), car = await H.ins(H.part('Carriage', H.rect(0, 0, 50, 60), 20));
H.mate([H.PL(car.id, 0, 0, -1), H.PL(rail.id, 0, 0, 1)], 'coin'); H.mate([H.PL(car.id, 0, -1, 0), H.PL(rail.id, 0, -1, 0)], 'coin');
A.select(car.id); H.field('pos.0', '20');
H.btn('#bPositions').click();
pane().querySelector('#atPosName').value = 'Home'; pane().querySelector('#atPosSave').click();
A.select(car.id); H.field('pos.0', '330');
H.btn('#bPositions').click(); pane().querySelector('#atPosName').value = 'Far end'; pane().querySelector('#atPosSave').click();
ok(S.doc.positions.length === 2 && S.doc.positions.map(p => p.name).join() === 'Home,Far end' && [...pane().querySelectorAll('[data-posgo]')].length === 2, 'two positions saved: Home, Far end');
pane().querySelector(`[data-posgo="${S.doc.positions[0].id}"]`).click();
ok(Math.abs(H.wpos(car.id)[0] - 20) < 1e-6 && H.allOk() && /Home/.test(H.toastT()), 'Go to Home: the carriage is back at x 20, its mates hold');
pane().querySelector(`[data-posgo="${S.doc.positions[1].id}"]`).click();
ok(Math.abs(H.wpos(car.id)[0] - 330) < 1e-6 && H.allOk(), 'Go to Far end: x 330');
H.btn('#bUndo').click();
ok(Math.abs(H.wpos(car.id)[0] - 20) < 1e-6 && S.doc.positions.length === 2, 'Undo: back at Home, both positions still there');
await H.saveOpen();
ok(S.doc.positions && S.doc.positions.length === 2 && T.applyPos(S.doc.positions[1].id) && Math.abs(H.wpos(S.doc.items[1].id)[0] - 330) < 1e-6, 'Save and Open keep the positions; Far end still works');
H.btn('#bPositions').click(); pane().querySelector(`[data-posdel="${S.doc.positions[0].id}"]`).click();
ok(S.doc.positions.length === 1 && S.doc.positions[0].name === 'Far end', 'delete a position');
H.end();
