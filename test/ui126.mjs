// Agent B round 10 — C88: the Modify box of a dimension is closed, and its Undo hold ends, wherever its sketch stops
// being edited (exitSketch, editSketch of another sketch, part.new, Part undo, part.close, setMode, loadDocument),
// and a box taken off the page by code has its hold ended at the next API call at the latest; the box itself still
// holds the cap while it is open (one step). C89: a nested batch waits for the un-awaited calls its own fn started
// (also after an await of fn's) with the outer batch's handler rule, and its own Promise carries their failure.
// S3: the Layout history restored after an environment switch inside a batch is trimmed when the batch ends.
import { asmHarness } from './lib/asm-harness.mjs';

const H = await asmHarness({ env: null });
const { ok, w, d } = H, sim = w.sim, S = w.__app.S, A = w.__app;
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
const tick = () => H.sleep(20);
const settle = () => H.until(() => !S.pe || !S.pe.busy, 120000);
const J = x => JSON.stringify(x);
const box = () => d.querySelector('.dimdlg');
const press = a => box().querySelector(`button[data-a="${a}"]`).dispatchEvent(new w.MouseEvent('click', { bubbles: true }));

// a part with a sketch open on a distance dimension, and the Modify box open on it
async function openBox(name, pad) {
  if (S.mode !== 'part') { await sim.part.open(); await settle(); }
  sim.part.new({ name }); await tick();
  const sk = await sim.part.addSketch({ plane: 'XY', keepOpen: true, entities: [{ type: 'line', a: [0, 0], b: [10, 0] }], relations: [{ type: 'distance', refs: ['L1'], value: 10 }] });
  await settle();
  const dim = sk.relations.find(x => x.type === 'distance').id;
  if (pad) { const P = S.pe, snap = JSON.stringify(S.part); while (P.undo.length < pad) P.undo.push(snap); }
  A.editDim(dim); await tick();
  return { sk, dim };
}
// Is the cap held? Pad the Part history past 120 with the current snapshot and push one real step (a rename):
// with no hold the history is trimmed to 120 at once.
async function partCapFree(tag) {
  const P = S.pe, snap = JSON.stringify(S.part);
  while (P.undo.length < 130) P.undo.push(snap);
  sim.app.setTitle('T' + tag); await tick();
  return S.pe.undo.length;
}
// the same in Layout: 130 updates leave 120 steps when nothing holds the cap
async function layoutCapFree() {
  sim.app.new(); await tick();
  const c = sim.line.add({ preset: 'conv' });
  for (let i = 0; i < 130; i++) sim.line.update(c.id, { params: { v: 100 + (i % 50) } });
  return sim.app.state().undo;
}

// ======== the box still holds the cap while it is open, and its tries are one step
{
  const { dim } = await openBox('B126a', 130);
  ok(!!box(), 'the Modify box is open on the dimension');
  const n0 = S.pe.undo.length;
  box().querySelector('.dimed').value = '12'; press('rebuild'); await tick();
  box().querySelector('.dimed').value = '14'; press('rebuild'); await tick();
  const held = S.pe.undo.length;
  press('ok'); await tick();
  const v = sim.part.sketch().relations.find(x => x.id === dim).value;
  ok(held === n0 + 1 && !box() && v === 14 && S.pe.undo.length === 120, `while the box is open the history is not trimmed (two tries = one step: ${held} after ${n0}); OK keeps 14 (${v}) and the history is trimmed to 120 when it closes (${S.pe.undo.length})`);
  sim.app.undo(); await settle();
  ok(sim.part.sketch().relations.find(x => x.id === dim).value === 10, 'one undo takes the box\'s change back');
}

// ======== each way of leaving the sketch closes the box and ends its hold
{
  // exitSketch: the box goes at once, a value applied with Rebuild stays
  const { dim } = await openBox('B126b');
  box().querySelector('.dimed').value = '17'; press('rebuild'); await tick();
  await sim.part.exitSketch(); await settle();
  const gone = !box(), v = (sim.part.get().features.find(f => f.type === 'sketch') || {}).name;
  const n = await partCapFree('b');
  await sim.part.editSketch(v); await settle();
  const kept = sim.part.sketch().relations.find(x => x.id === dim).value;
  await sim.part.exitSketch(); await settle();
  ok(gone && n === 120 && kept === 17, `sim.part.exitSketch closes the box at once (${gone}), keeps the value it applied (${kept}) and ends its hold (history ${n})`);
}
{
  // editSketch of another sketch
  await openBox('B126c');
  await sim.part.exitSketch(); await settle();
  const sk2 = await sim.part.addSketch({ plane: 'XZ', keepOpen: true, entities: [{ type: 'line', a: [0, 0], b: [20, 0] }], relations: [{ type: 'distance', refs: ['L1'], value: 20 }] });
  await settle();
  A.editDim(sk2.relations.find(x => x.type === 'distance').id); await tick();
  const open = !!box();
  await sim.part.editSketch('Sketch1'); await settle();
  const gone = !box(), n = await partCapFree('c');
  await sim.part.exitSketch(); await settle();
  ok(open && gone && n === 120, `opening another sketch closes the box (${open} → ${gone}) and ends its hold (history ${n})`);
}
{
  // part.new
  await openBox('B126d');
  sim.part.new({ name: 'B126d2' }); await tick();
  const gone = !box(), n = await partCapFree('d');
  ok(gone && n === 120, `sim.part.new closes the box (${gone}) and ends its hold (history ${n})`);
}
{
  // undo in Part (the sketch it edits is replaced by the snapshot)
  const { dim } = await openBox('B126e');
  sim.part.setDimension(dim, 11); await tick();
  sim.app.undo(); await settle();
  const gone = !box(), n = await partCapFree('e');
  ok(gone && n === 120, `an undo in Part closes the box (${gone}) and ends its hold (history ${n})`);
  if (S.pe.fi >= 0) { await sim.part.exitSketch(); await settle(); }
}
{
  // part.close, then Layout
  await openBox('B126f');
  sim.part.close(); await tick();
  const gone = !box(), n = await layoutCapFree();
  ok(gone && n === 120, `sim.part.close closes the box (${gone}) and ends its hold: Layout history ${n} after 130 updates`);
}
{
  // setMode
  await openBox('B126g');
  sim.app.setMode('line'); await tick();
  const gone = !box(), n = await layoutCapFree();
  ok(S.mode === 'line' && gone && n === 120, `sim.app.setMode('line') closes the box (${gone}) and ends its hold (Layout history ${n})`);
}
{
  // loadDocument of a line while the box is open in Part
  await openBox('B126h');
  await sim.app.loadDocument({ title: 'B126h', items: [], mates: [] });
  const gone = !box(), n = await layoutCapFree();
  ok(S.mode === 'line' && gone && n === 120, `sim.app.loadDocument of a line closes the box (${gone}) and ends its hold (Layout history ${n})`);
}
{
  // a box taken off the page by code: its hold ends at the next API call at the latest
  await openBox('B126i');
  box().remove();
  const P = S.pe, snap = JSON.stringify(S.part);
  while (P.undo.length < 130) P.undo.push(snap);
  sim.app.state(); // any call
  const P2 = S.pe.undo.length;
  sim.app.setTitle('Ti'); await tick();
  ok(S.pe.undo.length === 120, `a box taken off the page by code does not keep the cap held: history ${S.pe.undo.length} after one step (padded ${P2})`);
  // and a new box after it works as before
  const dim = sim.part.sketch().relations.find(x => x.type === 'distance').id;
  A.editDim(dim); await tick();
  box().querySelector('.dimed').value = '9'; press('ok'); await tick();
  ok(!box() && sim.part.sketch().relations.find(x => x.id === dim).value === 9, 'a box opened after it applies its value with OK');
  await sim.part.exitSketch(); await settle();
  sim.part.close(); await tick();
}
// nothing held at the end of all this
ok(await layoutCapFree() === 120, 'after every case above nothing holds the cap (Layout history 120 after 130 updates)');

// ======== C89: nested batches wait for their own un-awaited calls
{
  sim.app.new(); await tick();
  const names = () => sim.line.list().map(i => i.name).join(',');
  const add = n => sim.line.add({ preset: 'box', name: n });
  let u0 = 0;
  const reset = async () => { for (let i = 0; i < 10; i++) sim.app.undo(); sim.app.new(); await tick(); u0 = sim.app.state().undo; }; // room below the cap, so steps count
  const steps = () => sim.app.state().undo - u0;
  const r = {};
  // the inner's failing call is handled in the inner fn: both resolve, one step
  await reset();
  let x = await err(() => sim.app.batch(() => { add('Outer'); sim.app.batch(() => { add('Inner'); sim.library.insert(5).catch(() => { }); return 'v'; }).then(() => { }, () => { }); }));
  await tick();
  r.handledInInner = `${x.code || 'resolved'} ${names()} steps ${steps()}`;
  sim.app.undo(); await tick(); r.handledUndo = names();
  // the failing call comes after an await of the inner fn: still the inner's
  await reset();
  let innerOut = '';
  x = await err(() => sim.app.batch(async () => {
    add('Outer');
    await sim.app.batch(async () => { add('Inner'); await null; sim.library.insert(5); }).then(() => { innerOut = 'resolved'; }, e => { innerOut = e.code; });
  }));
  await tick();
  r.afterAwait = `${innerOut}; ${x.code || 'resolved'} ${names()}`;
  // fn does not handle the inner batch: the outer fails as a whole
  await reset();
  x = await err(() => sim.app.batch(() => { add('Outer'); sim.app.batch(() => { add('Inner'); sim.library.insert(5); }); }));
  await tick();
  r.unhandledInner = `${x.code || 'resolved'} [${names()}] steps ${steps()}`;
  // the outer's own failing call, next to a nested batch that works: the outer fails
  await reset();
  x = await err(() => sim.app.batch(() => { add('Outer'); sim.app.batch(() => { add('Inner'); }); sim.library.insert(5); }));
  await tick();
  r.outerOwn = `${x.code || 'resolved'} [${names()}]`;
  // three levels: the middle handles the innermost, the outer the middle
  await reset();
  let mid = '', inn = '';
  x = await err(() => sim.app.batch(() => {
    add('Outer');
    sim.app.batch(() => {
      add('Mid');
      sim.app.batch(() => { add('Inn'); sim.library.insert(5); }).then(() => { inn = 'resolved'; }, e => { inn = e.code; });
    }).then(() => { mid = 'resolved'; }, e => { mid = e.code; });
  }));
  await tick();
  r.three = `inn ${inn}; mid ${mid}; ${x.code || 'resolved'} ${names()} steps ${steps()}`;
  sim.app.undo(); await tick(); r.threeUndo = names();
  // the first failing call of the inner is its error
  await reset();
  let code = '';
  x = await err(() => sim.app.batch(() => { add('Outer'); sim.app.batch(() => { sim.library.insert(5); sim.assembly.insert({}); }).catch(e => { code = e.code; }); }));
  await tick();
  r.first = `${code}; ${x.code || 'resolved'} ${names()}`;
  H.log(J(r));
  ok(r.handledInInner === 'resolved Outer,Inner steps 1' && r.handledUndo === '', `a failing call the inner fn handles: both batches resolve, one step · ${r.handledInInner} / after undo [${r.handledUndo}]`);
  ok(r.afterAwait === 'resolved; BAD_ARG ', `(rewritten round 11 to the one-transaction rule: a nested batch never takes anything back by itself) an un-awaited failing call after an await of the inner fn is the outer batch's: the inner resolves, the outer fails, all taken back · ${r.afterAwait}`);
  ok(r.unhandledInner === 'BAD_ARG [] steps 0', `a nested batch fn does not handle fails the outer batch, all taken back · ${r.unhandledInner}`);
  ok(r.outerOwn === 'BAD_ARG []', `the outer's own un-awaited failing call still fails it next to a nested batch that works · ${r.outerOwn}`);
  ok(r.three === 'inn BAD_ARG; mid resolved; resolved Outer,Mid,Inn steps 1' && r.threeUndo === '', `(rewritten round 11 to the one-transaction rule: a nested batch never takes anything back by itself) three levels: the innermost rejects, the middle handles it, every change is kept, one step · ${r.three} / [${r.threeUndo}]`);
  ok(r.first === 'BAD_ARG; resolved Outer', `the inner's first failing call gives its error · ${r.first}`);
}

// ======== S3: the Layout history restored after an environment switch inside a batch is trimmed
{
  sim.app.new(); await tick();
  const c = sim.line.add({ preset: 'conv' });
  for (let i = 0; i < 125; i++) sim.line.update(c.id, { params: { v: 100 + (i % 50) } });
  const x = await err(() => sim.app.batch(() => {
    sim.line.update(c.id, { params: { v: 333 } });
    sim.app.setMode('assembly'); sim.app.setMode('line');
  }));
  await tick();
  const n = sim.app.state().undo;
  ok(n <= 120, `after a batch that switched to Assembly and back the Layout history is at most 120 (${n}; batch ${x.code || 'resolved'})`);
}

H.end();
