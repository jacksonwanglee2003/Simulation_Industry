// Agent C round 11 — C88 verified with variations: the Modify box of a dimension is closed and its Undo hold ends
// whatever way its sketch, part or mode is left, through the API and through the interface (buttons pressed from the
// keyboard, so no pointerdown closes the box first; Ctrl+Z / Ctrl+Y / Enter on the canvas), the history is back at
// 120 right after, and a long agent session of mixed calls with boxes opened and left leaves nothing held.
import { asmHarness } from './lib/asm-harness.mjs';

const H = await asmHarness({ env: null });
const { ok, w, d } = H, sim = w.sim, S = w.__app.S, A = w.__app;
const tick = () => H.sleep(20);
const settle = () => H.until(() => !S.pe || !S.pe.busy, 120000);
const box = () => d.querySelector('.dimdlg');
const press = a => box().querySelector(`button[data-a="${a}"]`).dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
// a button pressed from the keyboard (Enter / Space): a click with no pointerdown before it
const kbClick = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const key = (k, o = {}) => d.body.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, ...o }));
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };

let seq = 0;
// a part with a sketch open on a distance dimension, the Part history padded to 130 (past the cap), the Modify box
// open on it and one value tried with Rebuild (a real push while the box holds the cap)
async function openBox(pad = 130) {
  if (S.mode !== 'part') { await sim.part.open(); await settle(); }
  if (S.pe.fi >= 0) { await sim.part.exitSketch(); await settle(); }
  sim.part.new({ name: 'C127_' + (++seq) }); await tick();
  const sk = await sim.part.addSketch({ plane: 'XY', keepOpen: true, entities: [{ type: 'line', a: [0, 0], b: [10, 0] }], relations: [{ type: 'distance', refs: ['L1'], value: 10 }] });
  await settle();
  const dim = sk.relations.find(x => x.type === 'distance').id;
  const P = S.pe, snap = JSON.stringify(S.part);
  while (P.undo.length < pad) P.undo.push(snap);
  A.editDim(dim); await tick();
  box().querySelector('.dimed').value = '13'; press('rebuild'); await tick(); await settle();
  return { dim, held: S.pe.undo.length };
}
// is the Part cap free: pad to 130 and push one real step
async function partFree(tag) {
  const P = S.pe, snap = JSON.stringify(S.part);
  while (P.undo.length < 130) P.undo.push(snap);
  sim.app.setTitle('T' + tag); await tick();
  return S.pe.undo.length;
}
async function layoutFree() {
  sim.app.new(); await tick();
  const c = sim.line.add({ preset: 'conv' });
  for (let i = 0; i < 130; i++) sim.line.update(c.id, { params: { v: 100 + (i % 50) } });
  return sim.app.state().undo;
}
const dimVal = (id) => { const sk = sim.part.sketch(); const r = sk && sk.relations.find(x => x.id === id); return r ? r.value : null; };

// ---- ways that stay in Part: the box goes at once, the history is at most 120 right after, a later step is capped
const stay = [
  ['the Exit Sketch button of the ribbon (#pExit)', async () => kbClick(d.querySelector('#pExit'))],
  ['the Exit Sketch button of the PropertyManager (#psExit)', async () => kbClick(d.querySelector('#psExit'))],
  ['the corner OK (#ccOk)', async () => kbClick(d.querySelector('#ccOk'))],
  ['Enter on the canvas', async () => key('Enter')],
  ['Ctrl+Z on the canvas', async () => key('z', { ctrlKey: true })],
  ['the New Part button (#bPartNew)', async () => kbClick(d.querySelector('#bPartNew'))],
  ['sim.app.undo()', async () => sim.app.undo()],
  ['sim.app.new() in Part', async () => sim.app.new()],
  ['sim.part.removeFeature of the sketch being edited', async () => { await err(() => sim.part.removeFeature(sim.part.get().features.find(f => f.type === 'sketch').id)); }],
  ['sim.part.addSketch on another plane', async () => { await err(() => sim.part.addSketch({ plane: 'YZ', entities: [{ type: 'line', a: [0, 0], b: [5, 0] }] })); }],
];
for (const [name, act] of stay) {
  const { held } = await openBox();
  const before = !!box();
  await act(); await tick(); await settle();
  const gone = !box(), now = S.mode === 'part' && S.pe ? S.pe.undo.length : -1;
  const n = S.mode === 'part' ? await partFree(seq) : -1;
  ok(before && held > 120 && gone && now <= 120 && n === 120, `${name}: the box closes (${gone}), the history is ${now} right after (held at ${held} while open) and ${n} after one more step`);
  if (S.mode === 'part' && S.pe.fi >= 0) { await sim.part.exitSketch(); await settle(); }
}
// Ctrl+Y after an undo (redo replaces the sketch): open the box after an undo, then redo
{
  await openBox();
  press('ok'); await tick(); await settle();
  sim.part.setDimension(sim.part.sketch().relations.find(x => x.type === 'distance').id, 15); await tick(); await settle();
  sim.app.undo(); await settle();
  if (S.pe.fi < 0) { await sim.part.editSketch(sim.part.get().features.find(f => f.type === 'sketch').name); await settle(); }
  A.editDim(sim.part.sketch().relations.find(x => x.type === 'distance').id); await tick();
  const open = !!box();
  key('y', { ctrlKey: true }); await tick(); await settle();
  const gone = !box(), n = await partFree('y');
  ok(open && gone && n === 120, `Ctrl+Y (redo) closes the box (${open} → ${gone}) and ends its hold (history ${n})`);
  if (S.pe.fi >= 0) { await sim.part.exitSketch(); await settle(); }
}
// the tree's Edit on another sketch (keyboard)
{
  await openBox();
  press('ok'); await tick(); await settle();
  await sim.part.exitSketch(); await settle();
  await sim.part.addSketch({ plane: 'XZ', keepOpen: true, entities: [{ type: 'line', a: [0, 0], b: [20, 0] }], relations: [{ type: 'distance', refs: ['L1'], value: 20 }] });
  await settle();
  A.editDim(sim.part.sketch().relations.find(x => x.type === 'distance').id); await tick();
  const open = !!box();
  const ed = d.querySelector('#ptree [data-ed="0"]');
  if (ed) kbClick(ed); await tick(); await settle();
  const gone = !box(), n = await partFree('tree');
  ok(!!ed && open && gone && n === 120, `the tree's Edit of another sketch closes the box (${open} → ${gone}) and ends its hold (history ${n})`);
  if (S.pe.fi >= 0) { await sim.part.exitSketch(); await settle(); }
}

// ---- ways that leave Part: the box goes at once and the Layout history is capped after
const leave = [
  ['the Close Part button (#bPartClose)', async () => kbClick(d.querySelector('#bPartClose'))],
  ['sim.part.close()', async () => sim.part.close()],
  ["sim.app.setMode('assembly')", async () => sim.app.setMode('assembly')],
  ["sim.app.setMode('library')", async () => sim.app.setMode('library')],
  ['sim.app.loadDocument of a line', async () => sim.app.loadDocument({ title: 'C127', items: [], mates: [] })],
];
for (const [name, act] of leave) {
  await openBox();
  await err(act); await tick(); await settle();
  const gone = !box(), m = S.mode;
  if (S.mode !== 'line') { await err(() => sim.app.setMode('line')); await tick(); }
  const n = await layoutFree();
  ok(gone && m !== 'part' && n === 120, `${name}: the box closes (${gone}, mode ${m}) and nothing holds the cap (Layout history ${n} after 130 updates)`);
}

// ---- the box's own buttons after a padded history: back at 120 when it closes, its value kept / put back
{
  const { dim } = await openBox();
  box().querySelector('.dimed').value = '16'; press('ok'); await tick(); await settle();
  const n = S.pe.undo.length, v = dimVal(dim);
  ok(!box() && v === 16 && n === 120, `OK after a padded history: value 16 (${v}), history ${n}`);
  await sim.part.exitSketch(); await settle();
}
{
  const { dim } = await openBox();
  press('cancel'); await tick(); await settle();
  const n0 = S.pe.undo.length, v = dimVal(dim), n = await partFree('cx');
  ok(!box() && v === 10 && n0 <= 120 && n === 120, `Cancel after a padded history: value back to 10 (${v}), history ${n0} then ${n}`);
  await sim.part.exitSketch(); await settle();
}
{
  // Esc in the box
  const { dim } = await openBox();
  box().querySelector('.dimed').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await tick(); await settle();
  const v = dimVal(dim), n = await partFree('esc');
  ok(!box() && v === 10 && n === 120, `Esc in the box: value back to 10 (${v}), nothing held (history ${n})`);
  await sim.part.exitSketch(); await settle();
}
{
  // a click outside the box (pointerdown on the canvas) is OK
  const { dim } = await openBox();
  H.cv.dispatchEvent(new w.MouseEvent('pointerdown', { bubbles: true, clientX: 500, clientY: 300 }));
  await tick(); await settle();
  const v = dimVal(dim), n = await partFree('out');
  ok(!box() && v === 13 && n === 120, `a click outside the box keeps the tried value 13 (${v}) and ends the hold (history ${n})`);
  await sim.part.exitSketch(); await settle();
}
{
  // a second box opened on another dimension replaces the first: one hold at a time
  await openBox();
  const sk = sim.part.sketch();
  await sim.part.sketchAdd([{ type: 'line', a: [0, 5], b: [7, 5] }]); await settle();
  const r = sim.part.sketchRelate({ type: 'distance', refs: [sim.part.sketch().entities.slice(-1)[0].id], value: 7 }); await settle();
  A.editDim(r.id); await tick();
  const count = d.querySelectorAll('.dimdlg').length;
  press('ok'); await tick(); await settle();
  const n = await partFree('two');
  ok(count === 1 && !box() && n === 120, `a box opened on another dimension closes the first (${count} on the page) and nothing stays held after OK (history ${n})`);
  await sim.part.exitSketch(); await settle();
  void sk;
}

// ---- a long agent session of mixed calls, with boxes opened and left in every way, failing calls and batches
{
  const log = [];
  let fails = 0;
  for (let round = 0; round < 6; round++) {
    // Layout work, a failing call, a batch, a failing batch
    if (S.mode !== 'line') { await err(() => sim.app.setMode('line')); await tick(); }
    sim.app.new(); await tick();
    const c = sim.line.add({ preset: 'conv' });
    for (let i = 0; i < 25; i++) sim.line.update(c.id, { params: { v: 120 + i } });
    if ((await err(() => sim.line.update('nope', {}))).code) fails++;
    await err(() => sim.app.batch(() => { sim.line.add({ preset: 'box', on: c.id }); sim.line.update(c.id, { params: { v: 250 } }); }));
    if ((await err(() => sim.app.batch(() => { sim.line.add({ preset: 'box' }); sim.library.insert(5); }))).code) fails++;
    // Part with a box left in a different way each round
    const { dim } = await openBox(60 + round * 20);
    const way = round % 6;
    if (way === 0) await sim.part.exitSketch();
    else if (way === 1) sim.part.close();
    else if (way === 2) { box().remove(); sim.app.state(); }
    else if (way === 3) { sim.part.setDimension(dim, 11); await settle(); if (box()) press('ok'); } // round 11 (C91): the API call closes the box first
    else if (way === 4) await err(() => sim.app.loadDocument({ title: 'S' + round, items: [], mates: [] }));
    else { if ((await err(() => sim.part.setDimension('nope', 3))).code) fails++; sim.app.undo(); }
    await tick(); await settle();
    log.push(`${way}:${box() ? 'open' : 'closed'}:${S.mode}`);
    if (S.mode === 'part' && S.pe.fi >= 0) { await sim.part.exitSketch(); await settle(); }
    // a Part batch
    if (S.mode === 'part') await err(() => sim.app.batch(async () => { await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'line', a: [0, 0], b: [4, 0] }] }); }));
    await settle();
  }
  const anyOpen = log.some(x => x.includes(':open:'));
  const pn = S.mode === 'part' ? await partFree('end') : 120;
  if (S.mode === 'part') { sim.part.close(); await tick(); }
  const ln = await layoutFree();
  H.log(log.join(' '), 'failed calls', fails);
  ok(!anyOpen && !box() && pn === 120 && ln === 120, `a long agent session (6 rounds of Layout, Part, boxes left six ways, failing calls, batches): no box left (${log.join(' ')}), nothing held: Part ${pn}, Layout ${ln}`);
}

H.end();
