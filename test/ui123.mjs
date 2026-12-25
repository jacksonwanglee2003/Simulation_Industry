// Agent C round 10 — C86 verified with variations: the Undo history is full (120 steps) in Layout, Assembly, Library
// and Part, then batches (success and failure, nested, undo and redo inside), multi-field updates, adds with pos,
// updates refused after their first field, Part batches. After each the history is back at 120 (never past it), and
// the toolbar Undo / Redo still walk every step at the cap.
import { asmHarness } from './lib/asm-harness.mjs';
import fs from 'fs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const H = await asmHarness({ env: null });
const { ok, w, d } = H, sim = w.sim, S = w.__app.S;
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
const BLK = fs.readFileSync('test/fixtures/block.step', 'utf8');
const tick = () => H.sleep(20);
const settle = () => H.until(() => !S.pe || !S.pe.busy, 120000);
const J = x => JSON.stringify(x);
const docNow = () => J(sim.app.getDocument());
const st = () => { const s = sim.app.state(); return { undo: s.undo, redo: s.redo }; };
const same = (d0, s0) => docNow() === d0 && J(st()) === J(s0);

// ======== Layout
{
  sim.app.new({ title: 'C123' }); await tick();
  const c = sim.line.add({ preset: 'conv' }), cyl = sim.line.add({ preset: 'cyl', pos: [0, 2000, 0] });
  const fill = () => { for (let i = 0; i < 130; i++) sim.line.update(c.id, { params: { v: 100 + (i % 40) } }); };
  fill(); await tick();
  const r = {}, hist = [];
  const h = tag => hist.push(`${tag}:${sim.app.state().undo}`);
  r.cap = sim.app.state().undo;
  // 1. success: adds, an update of several fields, a remove — one step
  let d0 = docNow();
  await sim.app.batch(() => {
    const a = sim.line.add({ preset: 'box', pos: [0, 4000, 0] }); sim.line.add({ preset: 'box', pos: [500, 4000, 0] });
    sim.line.update(c.id, { name: 'Belt', params: { v: 250, W: 320 } }); sim.line.remove(a.id);
  });
  h('ok'); sim.app.undo(); await tick();
  r.ok = docNow() === d0 ? 'one step' : 'not one step';
  sim.app.redo(); await tick();
  // 2. failure after many steps: taken back, both stacks as they were
  d0 = docNow(); let s0 = st();
  let e = await err(() => sim.app.batch(() => { for (let i = 0; i < 20; i++) sim.line.update(c.id, { params: { v: 500 + i } }); sim.line.add({ preset: 'box' }); throw new Error('f'); }));
  h('fail'); r.fail = `${e.message} ${same(d0, s0) ? 'taken back' : 'kept'}`;
  // 3. failure from a refused call (not a throw of fn's): taken back
  d0 = docNow(); s0 = st();
  e = await err(() => sim.app.batch(() => { sim.line.add({ preset: 'box' }); sim.line.update(c.id, { params: { v: 'fast' } }); }));
  h('refused'); r.refused = `${e.code} ${same(d0, s0) ? 'taken back' : 'kept'}`;
  // 4. nested batches with undo and redo in the inner one: one step, one undo back to the start
  d0 = docNow();
  await sim.app.batch(() => {
    sim.line.add({ preset: 'box', name: 'N1', pos: [0, 5000, 0] });
    sim.app.batch(() => { sim.line.add({ preset: 'box', name: 'N2', pos: [300, 5000, 0] }); sim.app.undo(); sim.app.redo(); sim.line.update(c.id, { name: 'Nested' }); });
    sim.line.add({ preset: 'box', name: 'N3', pos: [600, 5000, 0] });
  });
  h('nested'); const names = sim.line.list().map(i => i.name);
  r.nestedNames = ['N1', 'N2', 'N3', 'Nested'].every(n => names.includes(n)) ? 'all four' : names.join(',');
  sim.app.undo(); await tick();
  r.nested = docNow() === d0 ? 'one step' : 'not one step';
  // 5. nested, the inner fails and is caught: the outer keeps its own steps, one step
  d0 = docNow();
  await sim.app.batch(() => {
    sim.line.add({ preset: 'box', name: 'K1', pos: [0, 6000, 0] });
    sim.app.batch(() => { sim.line.add({ preset: 'box', name: 'K2', pos: [300, 6000, 0] }); sim.app.undo(); throw new Error('inner'); }).catch(() => { });
  });
  h('nestedCaught'); const n2 = sim.line.list().map(i => i.name);
  r.nestedCaught = n2.includes('K1') && !n2.includes('K2') ? 'outer kept, inner taken back' : n2.join(',');
  sim.app.undo(); await tick(); r.nestedCaughtUndo = docNow() === d0 ? 'one step' : 'not one step';
  // 6. undo then redo inside a successful batch, then a change: one step, Redo empty after it
  d0 = docNow();
  await sim.app.batch(() => { sim.line.update(c.id, { params: { v: 111 } }); sim.app.undo(); sim.app.redo(); sim.line.update(c.id, { params: { v: 112 } }); });
  h('undoRedo'); r.undoRedo = `redo ${sim.app.state().redo}`;
  sim.app.undo(); await tick(); r.undoRedoUndo = docNow() === d0 ? 'one step' : 'not one step';
  // 7. a redo inside a batch that fails: Redo has the step again, the document as it was
  sim.line.update(c.id, { name: 'R1' }); sim.app.undo(); await tick();
  d0 = docNow(); s0 = st();
  e = await err(() => sim.app.batch(() => { sim.app.redo(); sim.line.add({ preset: 'box' }); throw new Error('r'); }));
  h('redoFail'); r.redoFail = `${e.message} ${same(d0, s0) && s0.redo === 1 ? 'taken back, Redo kept' : `kept ${J(st())}`}`;
  // 8. a redo-only batch that works: one step
  await sim.app.batch(() => { sim.app.redo(); }); h('redoOnly');
  r.redoOnly = sim.line.get(c.id).name === 'R1' ? 'redone' : 'not redone';
  sim.app.undo(); await tick(); r.redoOnlyUndo = sim.line.get(c.id).name !== 'R1' ? 'one undo back' : 'still R1';
  // 9. single calls: an update of name, params and pos, an add with pos and rot, each one step
  d0 = docNow();
  sim.line.update(c.id, { name: 'Multi', params: { v: 205, W: 410 }, pos: [100, 100, 0] }); h('multi');
  sim.app.undo(); await tick(); r.multi = docNow() === d0 ? 'one step' : 'not one step';
  const b = sim.line.add({ preset: 'box', pos: [900, 900, 0], rot: [0, 0, 90], name: 'PosRot' }); h('addPos');
  sim.app.undo(); await tick(); r.addPos = !sim.line.list().some(i => i.id === b.id) && docNow() === d0 ? 'one step' : 'not one step';
  // 10. an update refused by the travel check after its name: nothing changed
  d0 = docNow(); s0 = st();
  e = await err(() => sim.line.update(cyl.id, { name: 'Short', params: { L: 20 } }));
  h('travel'); r.travel = `${e.code} ${same(d0, s0) ? 'nothing changed' : `name ${sim.line.get(cyl.id).name}`}`;
  H.log(J(r)); H.log(hist.join(' '));
  ok(r.cap === 120, `Layout: 130 updates leave 120 Undo steps (${r.cap})`);
  ok(r.ok === 'one step' && r.fail === 'f taken back' && /^BAD_ARG taken back$/.test(r.refused), `C86 Layout at the cap: a batch of adds, a multi-field update and a remove is one step; a batch that throws after 21 steps and one with a refused call are taken back · ${J([r.ok, r.fail, r.refused])}`);
  ok(r.nestedNames === 'all four' && r.nested === 'one step' && r.nestedCaught === 'outer kept, inner taken back' && r.nestedCaughtUndo === 'one step', `C86 Layout at the cap: nested batches (undo / redo inside the inner, an inner that fails and is caught) are one step · ${J([r.nestedNames, r.nested, r.nestedCaught, r.nestedCaughtUndo])}`);
  ok(r.undoRedo === 'redo 0' && r.undoRedoUndo === 'one step' && r.redoFail === 'r taken back, Redo kept' && r.redoOnly === 'redone' && r.redoOnlyUndo === 'one undo back', `C86 Layout at the cap: undo / redo inside a batch — one step when it works, Redo kept when it fails · ${J([r.undoRedo, r.undoRedoUndo, r.redoFail, r.redoOnly, r.redoOnlyUndo])}`);
  ok(r.multi === 'one step' && r.addPos === 'one step' && /^(BAD_ARG|REFUSED) nothing changed$/.test(r.travel), `C86 Layout at the cap: update of name + params + pos and add with pos + rot are one step each; an update refused by the travel check changes nothing · ${J([r.multi, r.addPos, r.travel])}`);
  ok(hist.every(x => +x.split(':')[1] <= 120), `the history is never past 120 after a call or batch ends · ${hist.join(' ')}`);

  // toolbar Undo / Redo at the cap: 120 clicks walk back, the 121st does nothing, 120 Redo clicks come back
  fill(); await tick();
  const top = docNow(), seen = new Set([top]);
  const bU = d.getElementById('bUndo'), bR = d.getElementById('bRedo');
  let clicks = 0;
  while (!bU.disabled && clicks < 200) { bU.click(); clicks++; seen.add(docNow()); }
  const atBottom = st();
  let redos = 0; while (!bR.disabled && redos < 200) { bR.click(); redos++; }
  await tick();
  ok(clicks === 120 && atBottom.undo === 0 && atBottom.redo === 120 && redos === 120 && docNow() === top && J(st()) === J({ undo: 120, redo: 0 }), `the toolbar Undo walks 120 steps at the cap and is then off; Redo brings all back · ${clicks} undo, ${J(atBottom)}, ${redos} redo`);
  // Ctrl+Z at the cap after a batch
  await sim.app.batch(() => { sim.line.add({ preset: 'box', name: 'K', pos: [0, 7000, 0] }); sim.line.add({ preset: 'box', name: 'K', pos: [400, 7000, 0] }); });
  const before = sim.line.list().length;
  w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })); await tick();
  ok(sim.line.list().length === before - 2 && sim.app.state().undo === 119, `Ctrl+Z after a batch at the cap takes back the whole batch (${before} → ${sim.line.list().length}, undo ${sim.app.state().undo})`);
}

// ======== Library environment
{
  await sim.library.edit('slide-unit'); await tick();
  const m = sim.library.motions()[0];
  for (let i = 0; i < 125; i++) sim.library.updateMotion(m.id, { v: 40 + (i % 9) });
  await tick();
  const r = { cap: sim.app.state().undo };
  let d0 = docNow(), s0 = st();
  // undo inside a batch that fails
  let e = await err(() => sim.app.batch(() => { sim.app.undo(); sim.app.undo(); sim.library.updateMotion(m.id, { v: 77 }); throw new Error('l'); }));
  r.undoFail = `${e.message} ${same(d0, s0) ? 'taken back' : 'kept'}`;
  // a refused call in a batch
  e = await err(() => sim.app.batch(() => { sim.library.updateMotion(m.id, { v: 78 }); sim.library.updateMotion(m.id, { v: 'x' }); }));
  r.refused = `${e.code} ${same(d0, s0) ? 'taken back' : 'kept'}`;
  // nested success
  await sim.app.batch(() => { sim.library.updateMotion(m.id, { v: 81 }); sim.app.batch(() => { sim.library.updateMotion(m.id, { v: 82 }); sim.app.undo(); sim.library.updateMotion(m.id, { v: 83 }); }); });
  r.nested = `v ${sim.library.motions()[0].v}, history ${sim.app.state().undo}`;
  sim.app.undo(); await tick();
  r.nestedUndo = docNow() === d0 ? 'one step' : 'not one step';
  H.log(J(r));
  ok(r.cap === 120 && r.undoFail === 'l taken back' && r.refused === 'BAD_ARG taken back' && r.nested === 'v 83, history 120' && r.nestedUndo === 'one step', `C86 Library at the cap: undo inside a failed batch and a refused call are taken back; a nested batch with an undo inside is one step · ${J(r)}`);
  sim.library.close(); await tick();
}

// ======== Assembly
{
  await sim.assembly.open(); sim.assembly.new({ title: 'C123' }); await tick();
  const [a] = await sim.assembly.insert({ step: BLK, name: 'A' }); const [b] = await sim.assembly.insert({ step: BLK, name: 'B' });
  const [c] = await sim.assembly.insert({ step: BLK, name: 'C', at: [300, 0, 0] });
  for (let i = 0; i < 125; i++) sim.assembly.move(c.id, { by: [0, 1, 0] });
  await tick();
  const r = { cap: sim.app.state().undo };
  const fa = sim.mates.features(a.id, { normal: [0, 0, 1], limit: 1 })[0], fb = sim.mates.features(b.id, { normal: [0, 0, -1], limit: 1 })[0];
  // a batch with a mate, an update of several fields and an insert awaited: one step
  let d0 = docNow();
  await sim.app.batch(async () => {
    await sim.mates.add({ type: 'lock', refs: [fa.ref, fb.ref] });
    sim.assembly.update(c.id, { name: 'Cee', pos: [400, 0, 0] });
    await sim.assembly.insert({ step: BLK, name: 'D', at: [0, 400, 0] });
  });
  r.batch = `${sim.assembly.list().length} components, ${sim.mates.list().length} mate, history ${sim.app.state().undo}`;
  sim.app.undo(); await tick(); r.batchUndo = docNow() === d0 ? 'one step' : 'not one step';
  sim.app.redo(); await tick();
  // an update refused after its name (the Lock mate holds B): nothing changed
  d0 = docNow(); let s0 = st();
  let e = await err(() => sim.assembly.update(b.id, { name: 'Renamed', pos: [500, 500, 500] }));
  r.refused = `${e.code} ${same(d0, s0) ? 'nothing changed' : 'name ' + sim.assembly.get(b.id).name}`;
  // the same refused update inside a batch after a move: the batch fails, the move taken back
  e = await err(() => sim.app.batch(() => { sim.assembly.move(c.id, { by: [9, 0, 0] }); sim.assembly.update(b.id, { name: 'Renamed', pos: [500, 500, 500] }); }));
  r.refusedBatch = `${e.code} ${same(d0, s0) ? 'taken back' : 'kept'}`;
  // undo inside a batch that fails, an insert awaited before it
  e = await err(() => sim.app.batch(async () => { await sim.assembly.insert({ step: BLK, name: 'E' }); sim.app.undo(); sim.app.undo(); throw new Error('a'); }));
  await tick();
  r.undoFail = `${e.message} ${same(d0, s0) ? 'taken back' : `kept ${sim.assembly.list().length} components ${sim.mates.list().length} mates`}`;
  // mates removed and added in one batch: one step
  await sim.app.batch(async () => { sim.mates.remove(sim.mates.list()[0].id); await sim.mates.add({ type: 'coin', refs: [fa.ref, fb.ref] }); });
  r.mateSwap = `${sim.mates.list().map(m => m.type).join(',')} history ${sim.app.state().undo}`;
  sim.app.undo(); await tick(); r.mateSwapUndo = docNow() === d0 ? 'one step' : 'not one step';
  H.log(J(r));
  ok(r.cap === 120 && r.batch === '4 components, 1 mate, history 120' && r.batchUndo === 'one step', `C86 Assembly at the cap: a batch with a mate, a multi-field update and an insert is one step · ${J([r.batch, r.batchUndo])}`);
  ok(r.refused === 'REFUSED nothing changed' && r.refusedBatch === 'REFUSED taken back' && r.undoFail === 'a taken back', `C86 Assembly at the cap: an update refused after its name changes nothing, alone or in a batch; undo inside a failed batch taken back · ${J([r.refused, r.refusedBatch, r.undoFail])}`);
  ok(/^coin(cident)? history 120$/.test(r.mateSwap) && r.mateSwapUndo === 'one step', `C86 Assembly at the cap: a mate removed and another added in one batch is one step · ${J([r.mateSwap, r.mateSwapUndo])}`);
  sim.assembly.close(); await tick();
}

// ======== Part
{
  await sim.part.open(); sim.part.new({ name: 'C123' });
  const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [60, 40] }] });
  const ex = await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 10 }); await settle();
  for (let i = 0; i < 124; i++) await sim.part.updateFeature(ex.id, { d: 11 + (i % 6) });
  await settle();
  const P = () => J(sim.part.get());
  const r = { cap: sim.app.state().undo };
  // a batch: sketch + feature + update, with undo and redo inside: one step, Redo empty
  let p0 = P();
  await sim.app.batch(async () => {
    const s2 = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [30, 20], r: 5 }] });
    sim.app.undo(); sim.app.redo();
    await sim.part.addFeature({ type: 'cut', sketch: s2.id, d: 5 });
    await sim.part.updateFeature(ex.id, { d: 20 });
  });
  await settle();
  r.batch = `${sim.part.get().features.length} features, history ${sim.app.state().undo}, redo ${sim.app.state().redo}`;
  sim.app.undo(); await settle(); await tick();
  r.batchUndo = P() === p0 ? 'one step' : 'not one step';
  sim.app.redo(); await settle(); await tick();
  // a refused addSketch (over-defined) inside a batch after an update: taken back
  p0 = P(); let s0 = st();
  let e = await err(() => sim.app.batch(async () => {
    await sim.part.updateFeature(ex.id, { d: 33 });
    await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'line', a: [0, 0], b: [10, 0] }], relations: [{ type: 'horizontal', refs: ['L1'] }, { type: 'vertical', refs: ['L1'] }] });
  }));
  await settle(); await tick();
  r.refused = `${e.code} ${P() === p0 && J(st()) === J(s0) ? 'taken back' : 'kept'}`;
  // a redo inside a failed Part batch: Redo kept
  await sim.part.updateFeature(ex.id, { d: 14 }); sim.app.undo(); await settle(); await tick();
  p0 = P(); s0 = st();
  e = await err(() => sim.app.batch(async () => { sim.app.redo(); await sim.part.updateFeature(ex.id, { d: 15 }); throw new Error('p'); }));
  await settle(); await tick();
  r.redoFail = `${e.message} ${P() === p0 && J(st()) === J(s0) && s0.redo === 1 ? 'taken back, Redo kept' : `kept ${J(st())}`}`;
  // Part toolbar Undo / Redo at the cap
  await sim.part.updateFeature(ex.id, { d: 16 }); await settle();
  const top = P(); let clicks = 0;
  const pU = d.getElementById('pUndo'), pR = d.getElementById('pRedo');
  while (!pU.disabled && clicks < 200) { pU.click(); clicks++; await tick(); }
  let redos = 0; while (!pR.disabled && redos < 200) { pR.click(); redos++; await tick(); }
  await settle(); await tick();
  r.toolbar = `${clicks} undo, ${redos} redo, ${P() === top ? 'back at the top' : 'not at the top'}`;
  H.log(J(r));
  ok(r.cap === 120 && r.batch === '4 features, history 120, redo 0' && r.batchUndo === 'one step', `C86 Part at the cap: a batch (sketch, undo, redo, cut, update) is one step, Redo empty · ${J([r.batch, r.batchUndo])}`);
  ok(r.refused === 'REFUSED taken back' && r.redoFail === 'p taken back, Redo kept', `C86 Part at the cap: a batch with a refused addSketch is taken back; a redo inside a failed batch is taken back, Redo kept · ${J([r.refused, r.redoFail])}`);
  ok(r.toolbar === '120 undo, 120 redo, back at the top', `the Part toolbar Undo / Redo walk 120 steps at the cap · ${r.toolbar}`);
  sim.part.close(); await tick();
}

ok(!unhandled.length && !H.errs.length, `no unhandled rejections or page errors · ${unhandled.concat(H.errs).slice(0, 3).join(' | ')}`);
H.end();
