// Agent B round 9 — the fixes of C86 and C87 and C's small suggestions, each with the rule chosen:
// C86 the Undo history keeps 120 steps, and while a call or a batch works the cap is held (core/state.js holdUndo /
//     capUndo, shared by Layout, Assembly, Library and Part, the mate manager too): one step and all or nothing hold
//     with a full history; the stacks are back at 120 when it ends. A failed batch is taken back from what it saw at
//     its start (the document and both stacks), so an undo fn made is taken back too; a batch that only stepped back
//     is still one step (one undo goes back to where it started).
// C87 inside a batch every call's Promise is tracked, an argument error's too; a failure fails the batch unless a
//     rejection handler was attached to it (await, .catch, .then(f, g), Promise.all), nested batches alike.
// Suggestions: measure refuses face / point it would ignore; a raw { id } with no feature says so; line.add names the
// preset's default A / B; loadDocument gives the values set to their default (defaulted).
import { asmHarness } from './lib/asm-harness.mjs';
import fs from 'fs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const H = await asmHarness({ env: null });
const { ok, w } = H, sim = w.sim, S = w.__app.S;
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
const BLK = fs.readFileSync('test/fixtures/block.step', 'utf8');
const tick = () => H.sleep(20);
const settle = () => H.until(() => !S.pe || !S.pe.busy, 120000);
const J = x => JSON.stringify(x);
const docNow = () => J(sim.app.getDocument());
const st = () => { const s = sim.app.state(); return { undo: s.undo, redo: s.redo, rev: s.rev }; };
const ALL = []; sim.app.on('change', e => ALL.push(e.rev));

// ======== C86 Layout, full history
{
  sim.app.new({ title: 'B122' }); await tick();
  const c = sim.line.add({ preset: 'conv' });
  for (let i = 0; i < 130; i++) sim.line.update(c.id, { params: { v: 100 + i } });
  await tick();
  ok(sim.app.state().undo === 120, `the history is capped at 120 steps (${sim.app.state().undo})`);
  const r = {};
  // a batch of many steps: one step, the history back at 120 (not 120 + the batch's steps)
  let d0 = docNow();
  await sim.app.batch(() => { for (let i = 0; i < 10; i++) sim.line.add({ preset: 'box', pos: [i * 100, 3000, 0] }); });
  r.batch = `${sim.app.state().undo}`; sim.app.undo(); await tick();
  r.batchUndo = docNow() === d0 ? 'back' : 'not back';
  // undo inside a batch that throws: taken back too (the document, Undo and Redo as they were)
  sim.line.update(c.id, { name: 'Before' }); sim.app.undo(); await tick(); // one step on Redo
  let s0 = st(); d0 = docNow(); let n0 = ALL.length;
  let e = await err(() => sim.app.batch(() => { sim.app.undo(); sim.app.undo(); throw new Error('u'); }));
  await tick();
  r.undoThrow = `${e.message} ${docNow() === d0 && J(st()) === J(s0) && ALL.length === n0 ? 'taken back' : `kept ${J(st())} vs ${J(s0)}`}`;
  // the same with a short history (the control): the history emptied first
  while (sim.app.undo()); sim.app.new(); await tick(); const c2 = sim.line.add({ preset: 'conv' }); sim.line.update(c2.id, { params: { v: 200 } }); await tick();
  s0 = st(); d0 = docNow();
  e = await err(() => sim.app.batch(() => { sim.app.undo(); sim.line.add({ preset: 'box' }); throw new Error('u2'); }));
  await tick();
  r.undoThrowShort = `${e.message} ${docNow() === d0 && J(st()) === J(s0) ? 'taken back' : 'kept'}`;
  // a batch that only undoes: one step, one undo goes back to where it started
  d0 = docNow(); s0 = st();
  await sim.app.batch(() => { sim.app.undo(); }); await tick();
  const mid = st(); sim.app.undo(); await tick();
  r.onlyUndo = `${mid.undo - s0.undo} step, redo ${mid.redo}, ${docNow() === d0 ? 'one undo back to the start' : 'not back'}`;
  H.log(J(r));
  ok(r.batch === '120' && r.batchUndo === 'back', `C86 a batch of 10 adds with a full history: one step (history ${r.batch}), one undo takes all back (${r.batchUndo})`);
  ok(r.undoThrow === 'u taken back' && r.undoThrowShort === 'u2 taken back', `C86 suggestion: a batch that undoes and then throws takes the undo back too (document, Undo / Redo, rev, no 'change'), full and short history · ${r.undoThrow} / ${r.undoThrowShort}`);
  ok(r.onlyUndo === '1 step, redo 0, one undo back to the start', `a batch that only undoes is one step: one undo after it is back where it started · ${r.onlyUndo}`);
}
// a long session: 300 single-field and multi-field updates and adds, each one step, the history never past 120
{
  sim.app.new(); await tick();
  const c = sim.line.add({ preset: 'conv' });
  const bad = [];
  for (let i = 0; i < 150; i++) {
    const before = docNow();
    sim.line.update(c.id, { name: 'N' + i, params: { v: 100 + i, W: 300 + i } });
    if (sim.app.state().undo > 120) bad.push(`history ${sim.app.state().undo} at ${i}`);
    if (i % 25 === 24) { sim.app.undo(); if (docNow() !== before) bad.push(`update ${i} was not one step`); sim.app.redo(); }
  }
  for (let i = 0; i < 5; i++) {
    const before = docNow(); const b = sim.line.add({ preset: 'box', pos: [i * 200, 2000, 0], name: 'P' + i });
    sim.app.undo(); if (docNow() !== before) bad.push(`add with pos ${i} was not one step`); sim.app.redo(); void b;
  }
  // a refused multi-field update with a full history changes nothing
  const before = docNow(), s0 = st();
  const x = await err(() => sim.line.update(c.id, { name: 'Z', params: { v: 5, W: 'wide' } }));
  if (!x.code || docNow() !== before || J(st()) !== J(s0)) bad.push(`refused update: ${x.code} changed ${docNow() !== before}`);
  ok(!bad.length && sim.app.state().undo === 120, `C86 a long Layout session (150 multi-field updates, adds with pos, a refused update): each call one step, the history never past 120 · ${bad.slice(0, 4).join(' | ')} (history ${sim.app.state().undo})`);
}

// ======== C87 Layout: an un-awaited call that fails its argument check
{
  sim.app.new(); await tick();
  const run = async (name, fn) => {
    const s0 = st(), d0 = docNow(), n0 = ALL.length, u0 = unhandled.length;
    const x = await err(() => sim.app.batch(fn)); await tick(); await tick();
    // (the history is full here: a step shows as one undo that goes back to d0, not as a longer stack)
    let how = 'nothing changed';
    if (!(docNow() === d0 && J(st()) === J(s0) && ALL.length === n0)) { sim.app.undo(); await tick(); how = docNow() === d0 ? '1 step' : 'not one step'; }
    return `${x.code || ('ok' in x ? 'resolved' : x.message)} ${how}${unhandled.length > u0 ? ' UNHANDLED ' + unhandled.slice(u0).join(',') : ''}`;
  };
  const r = {};
  r.bare = await run('bare', () => { sim.line.add({ preset: 'box' }); sim.library.insert(5); });
  r.nope = await run('not found', () => { sim.line.add({ preset: 'box' }); sim.library.insert('nope'); });
  r.caught = await run('.catch', () => { sim.line.add({ preset: 'box' }); sim.library.insert(5).catch(() => { }); });
  r.then2 = await run('.then(f, g)', () => { sim.line.add({ preset: 'box' }); sim.library.insert(5).then(() => { }, () => { }); });
  r.chain = await run('.then(f).catch(g)', () => { sim.line.add({ preset: 'box' }); sim.library.insert(5).then(() => { }).catch(() => { }); });
  r.tryAwait = await run('try await', async () => { sim.line.add({ preset: 'box' }); try { await sim.library.insert(5); } catch (_) { } });
  r.awaitNoCatch = await run('await', async () => { sim.line.add({ preset: 'box' }); await sim.library.insert(5); });
  r.all = await run('Promise.all returned', () => { sim.line.add({ preset: 'box' }); return Promise.all([sim.library.insert(5)]); });
  r.nestedCaught = await run('nested .catch', () => { sim.line.add({ preset: 'box', name: 'Outer' }); sim.app.batch(async () => { sim.line.add({ preset: 'box', name: 'Inner' }); throw new Error('in'); }).catch(() => { }); });
  r.nestedBare = await run('nested', () => { sim.line.add({ preset: 'box', name: 'Outer' }); sim.app.batch(async () => { sim.line.add({ preset: 'box', name: 'Inner' }); throw new Error('in'); }); });
  H.log(J(r));
  ok(r.bare === 'BAD_ARG nothing changed' && r.nope === 'NOT_FOUND nothing changed', `C87 an un-awaited library.insert that fails its argument check (5) or finds nothing ('nope'): the batch fails with it, the add taken back, no unhandled rejection · ${r.bare} / ${r.nope}`);
  ok(r.caught === 'resolved 1 step' && r.then2 === 'resolved 1 step' && r.chain === 'resolved 1 step' && r.tryAwait === 'resolved 1 step', `C87 a failure fn handles (.catch, .then(f, g), .then(f).catch(g), try { await }) is fn's: the batch resolves, its add one step · ${J([r.caught, r.then2, r.chain, r.tryAwait])}`);
  ok(r.awaitNoCatch === 'BAD_ARG nothing changed' && r.all === 'BAD_ARG nothing changed', `an await fn does not catch, or a Promise.all fn returns, fails the batch · ${r.awaitNoCatch} / ${r.all}`);
  ok(r.nestedCaught === 'resolved 1 step' && /^in nothing changed$/.test(r.nestedBare), `nested batches follow the same rule: left working with .catch, its failure is fn's (the outer resolves, one step); without, it fails the outer · ${r.nestedCaught} / ${r.nestedBare}`);
  // the nested .catch case keeps the outer's add and takes the inner's back
  await sim.app.batch(() => { sim.line.add({ preset: 'box', name: 'Outer2' }); sim.app.batch(async () => { sim.line.add({ preset: 'box', name: 'Inner2' }); throw new Error('in'); }).catch(() => { }); });
  await tick();
  const names = sim.line.list().map(i => i.name);
  ok(names.includes('Outer2') && names.includes('Inner2'), `(rewritten round 11 to the one-transaction rule: a nested batch never takes anything back by itself) the inner batch that failed (handled) takes nothing back, both adds stay · ${names.join(', ')}`);
  sim.app.undo(); await tick();
  // outside a batch nothing changed: an argument error is a rejected Promise, as before
  const o = await err(() => sim.library.insert(5));
  ok(o.code === 'BAD_ARG', `outside a batch an argument error still rejects the call's Promise (${o.code})`);
}

// ======== C86 Library environment, full history
{
  await sim.library.edit('slide-unit'); await tick();
  const m = sim.library.motions()[0];
  if (m) {
    for (let i = 0; i < 125; i++) sim.library.updateMotion(m.id, { v: 50 + (i % 7) });
    await tick();
    const r = {};
    r.cap = sim.app.state().undo;
    let d0 = docNow(), s0 = st();
    const f = await err(() => sim.app.batch(() => { sim.library.updateMotion(m.id, { v: 90 }); sim.library.updateMotion(m.id, { v: 91 }); throw new Error('l'); }));
    await tick();
    r.failed = `${f.message} ${docNow() === d0 && J(st()) === J(s0) ? 'taken back' : 'kept'}`;
    d0 = docNow();
    await sim.app.batch(() => { sim.library.updateMotion(m.id, { v: 92 }); sim.library.updateMotion(m.id, { v: 93 }); sim.library.updateMotion(m.id, { v: 94 }); });
    sim.app.undo(); await tick();
    r.batch = docNow() === d0 ? 'one step' : `one undo left v ${sim.library.motions()[0].v}`;
    r.after = sim.app.state().undo;
    H.log(J(r));
    ok(r.cap === 120 && r.failed === 'l taken back' && r.batch === 'one step' && r.after === 119, `C86 Library environment with a full history: a failed batch taken back, a batch one step, the history at 120 · ${J(r)}`);
  } else ok(false, 'the built-in Slide Unit has a motion');
  sim.library.close(); await tick();
}

// ======== C86 Assembly, full history: mates (the mate manager's push), update, batch of inserts
{
  await sim.assembly.open(); sim.assembly.new({ title: 'B122' }); await tick();
  const [a] = await sim.assembly.insert({ step: BLK, name: 'A' }); const [b] = await sim.assembly.insert({ step: BLK, name: 'B' }); const [c] = await sim.assembly.insert({ step: BLK, name: 'C' });
  await tick();
  for (let i = 0; i < 125; i++) sim.assembly.move(c.id, { by: [1, 0, 0] });
  await tick();
  const r = { cap: sim.app.state().undo };
  // a mate added with a full history: one step, the history stays at 120
  const fa = sim.mates.features(a.id, { normal: [0, 0, 1], limit: 1 })[0], fb = sim.mates.features(b.id, { normal: [0, 0, -1], limit: 1 })[0];
  let d0 = docNow();
  await sim.mates.add({ type: 'coin', refs: [fa.ref, fb.ref] }); await tick();
  r.mate = `${sim.mates.list().length} mate, history ${sim.app.state().undo}`;
  sim.app.undo(); await tick();
  r.mateUndo = docNow() === d0 ? 'back' : 'not back';
  // a batch of two inserts and a move that fails afterwards: taken back
  d0 = docNow(); const s0 = st();
  const f = await err(() => sim.app.batch(async () => { await sim.assembly.insert({ step: BLK, name: 'X1' }); sim.assembly.insert({ step: BLK, name: 'X2' }); sim.assembly.move(c.id, { by: [0, 9, 0] }); sim.assembly.insert({ step: BLK, name: 'X3', color: 7 }); }));
  await tick(); await tick();
  r.failed = `${f.code} ${docNow() === d0 && J(st()) === J(s0) ? 'taken back' : `kept ${sim.assembly.list().length} components`}`;
  // the same batch without the bad call: one step
  d0 = docNow();
  await sim.app.batch(async () => { await sim.assembly.insert({ step: BLK, name: 'Y1' }); sim.assembly.insert({ step: BLK, name: 'Y2' }); sim.assembly.move(c.id, { by: [0, 9, 0] }); });
  await tick();
  r.batch = `${sim.assembly.list().length} components, history ${sim.app.state().undo}`;
  sim.app.undo(); await tick();
  r.batchUndo = docNow() === d0 ? 'back' : 'not back';
  H.log(J(r));
  ok(r.cap === 120 && r.mate === '1 mate, history 120' && r.mateUndo === 'back', `C86 Assembly with a full history: a mate added is one step, the history stays at 120 (the mate manager's push uses the same cap) · ${J(r)}`);
  ok(r.failed === 'BAD_ARG taken back' && r.batch === '5 components, history 120' && r.batchUndo === 'back', `C86 + C87 Assembly with a full history: a batch with an un-awaited bad insert fails and is taken back; the same batch without it is one step · ${r.failed} / ${r.batch} / ${r.batchUndo}`);
  sim.assembly.close(); await tick();
}

// ======== C86 Part, full history: partStep (app.new, sketchRelate), a batch, C87 in Part
{
  await sim.part.open(); sim.part.new({ name: 'B122' });
  const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [60, 40] }] });
  const ex = await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 10 }); await settle();
  for (let i = 0; i < 122; i++) await sim.part.updateFeature(ex.id, { d: 11 + (i % 5) });
  await settle();
  const r = { cap: sim.app.state().undo };
  let p0 = J(sim.part.get()), s0 = st();
  const f = await err(() => sim.app.batch(async () => { await sim.part.updateFeature(ex.id, { d: 30 }); sim.app.undo(); await sim.part.updateFeature(ex.id, { d: 31 }); throw new Error('p'); }));
  await settle(); await tick();
  r.failed = `${f.message} ${J(sim.part.get()) === p0 && J(st()) === J(s0) ? 'taken back' : `kept d ${S.part.feats.find(x => x.id === ex.id).d}`}`;
  // C87 in Part: an un-awaited updateFeature with a patch that is not an object
  p0 = J(sim.part.get()); s0 = st();
  const g = await err(() => sim.app.batch(() => { sim.part.updateFeature(ex.id, { d: 21 }); sim.part.updateFeature(ex.id, 5); }));
  await settle(); await tick();
  r.c87 = `${g.code} ${J(sim.part.get()) === p0 && J(st()) === J(s0) ? 'taken back' : 'kept'}`;
  // a batch of three updates: one step, the history at 120
  p0 = J(sim.part.get());
  await sim.app.batch(async () => { await sim.part.updateFeature(ex.id, { d: 22 }); await sim.part.updateFeature(ex.id, { d: 23 }); await sim.part.updateFeature(ex.id, { d: 24 }); });
  await settle();
  r.batch = `history ${sim.app.state().undo}`;
  sim.app.undo(); await settle(); await tick();
  r.batchUndo = J(sim.part.get()) === p0 ? 'back' : 'not back';
  H.log(J(r));
  ok(r.cap === 120 && r.failed === 'p taken back', `C86 Part with a full history: a batch that updates, undoes, updates and throws is taken back (depth, Undo / Redo) · ${J(r)}`);
  ok(r.c87 === 'BAD_ARG taken back', `C87 Part: an un-awaited updateFeature(id, 5) fails the batch, the other update taken back · ${r.c87}`);
  ok(r.batch === 'history 120' && r.batchUndo === 'back', `C86 Part: a batch of three updates with a full history is one step · ${r.batch} / ${r.batchUndo}`);
  sim.part.close(); await tick();
}

// ======== suggestions: measure, line.add travel message, loadDocument defaulted
{
  if (sim.app.getMode() !== 'line') sim.app.setMode('line');
  sim.app.new(); await tick();
  const a = sim.line.add({ preset: 'conv' }), b = sim.line.add({ preset: 'conv', pos: [0, 1500, 0] });
  const e = sim.mates.features(a.id, { kind: 'plane', limit: 1 })[0];
  const code = fn => { try { fn(); return 'ok'; } catch (x) { return `${x.code}: ${x.message}`; } };
  const between = a1 => () => sim.measure.between({ a: a1, b: { item: b.id, origin: true } });
  const r = {
    refFace: code(between({ ref: e.ref, face: 'top' })),
    refPoint: code(between({ ref: e.ref, point: [0, 0, 0] })),
    entry: code(between(e)),
    entryOrigin: code(between({ ...e, face: 'top', origin: true })),
    itemPoint: code(between({ item: a.id, point: [0, 0, 0] })),
    pointFace: code(between({ point: [0, 0, 0], face: 'top' })),
    rawId: code(between({ id: a.id })),
    raw: code(between(e.ref)),
  };
  H.log(J(r));
  ok(/^BAD_ARG: .*opts\.a\.face goes with item/.test(r.refFace) && /^BAD_ARG: .*opts\.a\.point stands alone/.test(r.refPoint) && /^BAD_ARG: .*point stands alone/.test(r.itemPoint) && /^BAD_ARG: .*face goes with item/.test(r.pointFace), `measure: face or point that would be ignored (next to ref, item or point) is BAD_ARG naming it · ${J([r.refFace, r.refPoint, r.itemPoint, r.pointFace])}`);
  ok(r.entry === 'ok' && r.entryOrigin === 'ok' && r.raw === 'ok', `a whole features() entry (which carries its own point), an entry with origin true, and a raw ref still measure · ${J([r.entry, r.entryOrigin, r.raw])}`);
  ok(/^BAD_ARG: .*names component .* but no feature on it: give a ref from sim\.mates\.features\(\)/.test(r.rawId), `a raw { id } with no feature says so · ${r.rawId}`);
  // line.add with a short L and the preset's A
  const t = await err(() => sim.line.add({ preset: 'cyl', params: { L: 150 } }));
  ok(t.code === 'BAD_ARG' && /the default [AB], from the preset or the type: give [AB] in the same call\)$/.test(t.message) && !/now:/.test(t.message), `line.add: a short L with the preset's A names the default A and the fix · ${t.message}`);
  // loadDocument: defaulted
  const doc = sim.app.getDocument();
  const conv = doc.items.find(i => i.id === a.id);
  conv.p = { ...conv.p, v: 'abc', W: null, H: '500' };
  const ld = await sim.app.loadDocument(doc);
  const clean = await sim.app.loadDocument(sim.app.getDocument());
  const keys = Object.keys(sim.app.state()).every(k => k in ld);
  ok(J(ld.defaulted.map(x => x.param).sort()) === J(['W', 'v']) && ld.defaulted.every(x => x.id === a.id && typeof x.name === 'string') && J(clean.defaulted) === '[]' && keys, `loadDocument gives the values the file had as no number in defaulted ([{ id, name, param }]; '500' is read as a number, not listed), [] for a clean file, beside every key of state() · ${J(ld.defaulted)} / ${J(clean.defaulted)}`);
  const asmLd = await (async () => { await sim.assembly.open(); const d = sim.app.getDocument(); const x = await sim.app.loadDocument(d); sim.assembly.close(); await tick(); return x; })();
  ok(Array.isArray(asmLd.defaulted) && !asmLd.defaulted.length, `loadDocument of an assembly: defaulted [] · ${J(asmLd.defaulted)}`);
  const desc = sim.describe('app.loadDocument')[0];
  ok(/defaulted: \[\{ id, name, param \}\]/.test(desc.returns), 'describe(app.loadDocument).returns explains defaulted');
  const bd = sim.describe('app.batch')[0].summary;
  ok(/unless a rejection handler was attached/.test(bd) && /full Undo history/.test(bd), 'describe(app.batch) states the handler rule (C87) and that a full history changes nothing (C86)');
}

ok(!unhandled.length, `no unhandled rejections over the file · ${unhandled.slice(0, 3).join(' | ')}`);
H.end();
