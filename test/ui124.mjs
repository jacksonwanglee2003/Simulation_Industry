// Agent C round 10 — C87 verified with variations: inside a batch, an un-awaited call that fails at its argument or
// mode check fails the batch unless fn attached a rejection handler to its Promise (.catch, then(f, g), Promise.all /
// allSettled / race, await in try, a handler on a derived Promise); finally() alone and then(f) alone do not count.
// The call's own Promise never shows as a process-level unhandled rejection inside a batch; outside a batch the API
// returns plain Promises as before. Also nested batches, and the Modify box of a dimension left open while the API
// leaves the sketch (its Undo hold must end).
import { asmHarness } from './lib/asm-harness.mjs';

const unhandled = [];
process.on('unhandledRejection', (e, p) => unhandled.push({ m: String(e && e.message || e), p }));
const H = await asmHarness({ env: null });
const { ok, w, d } = H, sim = w.sim, S = w.__app.S, A = w.__app;
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
const tick = () => H.sleep(20);
const settle = () => H.until(() => !S.pe || !S.pe.busy, 120000);
const J = x => JSON.stringify(x);
const docNow = () => J(sim.app.getDocument());
const st = () => { const s = sim.app.state(); return { undo: s.undo, redo: s.redo, rev: s.rev }; };

// ======== Layout: argument and mode errors of un-awaited calls, with and without handlers
{
  sim.app.new({ title: 'C124' }); await tick();
  const c = sim.line.add({ preset: 'conv' });
  const own = []; // the calls' own Promises, to tell them from Promises fn derived from them
  const run = async fn => {
    const s0 = st(), d0 = docNow(), u0 = unhandled.length;
    const x = await err(() => sim.app.batch(fn)); await tick(); await tick();
    let how = 'nothing changed';
    if (!(docNow() === d0 && J(st()) === J(s0))) { sim.app.undo(); await tick(); how = docNow() === d0 ? '1 step' : 'not one step'; }
    const u = unhandled.slice(u0);
    const mine = u.filter(x => own.includes(x.p)).length, derived = u.length - mine;
    return `${x.code || ('ok' in x ? 'resolved' : x.message)} ${how}${mine ? ` OWN-UNHANDLED ${mine}` : ''}${derived ? ` derived-unhandled ${derived}` : ''}`;
  };
  const T = p => (own.push(p), p);
  const add = () => sim.line.add({ preset: 'box' });
  const r = {};
  // argument errors of three async functions, a mode error (Part call in Layout), a bad nested batch
  r.arg = await run(() => { add(); T(sim.library.insert(5)); });
  r.argPart = await run(() => { add(); T(sim.part.updateFeature('x', { d: 1 })); });
  r.argAsm = await run(() => { add(); T(sim.assembly.insert({})); });
  r.argBatch = await run(() => { add(); T(sim.app.batch(5)); });
  r.mode = await run(() => { add(); T(sim.part.rebuild()); });
  r.load = await run(() => { add(); T(sim.app.loadDocument('x')); });
  // handlers
  r.catch = await run(() => { add(); T(sim.library.insert(5)).catch(() => { }); });
  r.then2 = await run(() => { add(); T(sim.part.rebuild()).then(() => { }, () => { }); });
  r.thenNullG = await run(() => { add(); T(sim.part.rebuild()).then(null, () => { }); });
  r.derived = await run(() => { add(); T(sim.library.insert(5)).then(x => x).finally(() => { }).catch(() => { }); });
  r.allCaught = await run(() => { add(); Promise.all([T(sim.library.insert(5)), T(sim.part.rebuild())]).catch(() => { }); });
  r.allSettled = await run(() => { add(); Promise.allSettled([T(sim.library.insert(5))]); });
  r.race = await run(() => { add(); Promise.race([T(sim.library.insert(5))]).catch(() => { }); });
  r.tryAwait = await run(async () => { add(); try { await T(sim.part.rebuild()); } catch (_) { } add(); });
  // not handled
  r.bare = await run(() => { add(); T(sim.part.rebuild()); });
  r.awaitNoCatch = await run(async () => { add(); await T(sim.library.insert(5)); });
  r.allReturned = await run(() => { add(); return Promise.all([T(sim.library.insert(5))]); });
  r.finallyOnly = await run(() => { add(); T(sim.library.insert(5)).finally(() => { }); });
  r.thenOnly = await run(() => { add(); T(sim.library.insert(5)).then(() => { }); });
  // two failures: the first call's error is the batch's; fn's own throw wins over a call's failure
  r.first = await run(() => { add(); T(sim.library.insert(5)); T(sim.part.rebuild()); });
  r.fnThrow = await run(() => { add(); T(sim.part.rebuild()); throw new Error('mine'); });
  // a handler attached after an await of fn's (late but before the batch ends) still counts
  r.late = await run(async () => { add(); const p = T(sim.library.insert(5)); await H.sleep(5); p.catch(() => { }); });
  H.log(J(r));
  const nothing = /^(BAD_ARG|WRONG_MODE|REFUSED) nothing changed$/;
  ok(r.arg === 'BAD_ARG nothing changed' && nothing.test(r.argPart) && nothing.test(r.argAsm) && r.argBatch === 'BAD_ARG nothing changed' && r.mode === 'WRONG_MODE nothing changed' && r.load === 'BAD_ARG nothing changed', `C87 un-awaited calls failing at the argument or mode check (library.insert, part.updateFeature, assembly.insert, app.batch(5), part.rebuild in Layout, loadDocument('x')) fail the batch, all taken back, the call's own Promise never unhandled · ${J([r.arg, r.argPart, r.argAsm, r.argBatch, r.mode, r.load])}`);
  ok([r.catch, r.then2, r.thenNullG, r.derived, r.allCaught, r.allSettled, r.race].every(x => x === 'resolved 1 step') && r.tryAwait === 'resolved 1 step', `C87 handlers count: .catch, then(f, g), then(null, g), a chain .then().finally().catch(), Promise.all(...).catch, allSettled, race(...).catch, try { await } — the batch resolves, one step · ${J([r.catch, r.then2, r.thenNullG, r.derived, r.allCaught, r.allSettled, r.race, r.tryAwait])}`);
  ok(r.bare === 'WRONG_MODE nothing changed' && r.awaitNoCatch === 'BAD_ARG nothing changed' && r.allReturned === 'BAD_ARG nothing changed', `not handled (bare, await without catch, Promise.all returned): the batch fails, nothing changed · ${J([r.bare, r.awaitNoCatch, r.allReturned])}`);
  ok(/^BAD_ARG nothing changed( derived-unhandled 1)?$/.test(r.finallyOnly) && /^BAD_ARG nothing changed( derived-unhandled 1)?$/.test(r.thenOnly), `finally() alone and then(f) alone do not handle it: the batch fails (the Promise fn derived and left rejected is fn's own) · ${J([r.finallyOnly, r.thenOnly])}`);
  ok(r.first === 'BAD_ARG nothing changed' && r.fnThrow === 'mine nothing changed', `two failing calls: the first one's error; fn's own throw wins · ${J([r.first, r.fnThrow])}`);
  ok(r.late === 'resolved 1 step', `a .catch attached after an await of fn's (before the batch ends) counts · ${r.late}`);

  // outside a batch: plain Promises, as before
  const p1 = sim.library.insert(5), p2 = sim.part.rebuild(); p1.catch(() => { }); p2.catch(() => { });
  const okP = sim.library.list ? null : null; void okP;
  const e1 = await err(() => p1), e2 = await err(() => p2);
  ok(p1 instanceof w.Promise && Object.getPrototypeOf(p1) === w.Promise.prototype && p1.constructor === w.Promise && p2.constructor === w.Promise && e1.code === 'BAD_ARG' && e2.code === 'WRONG_MODE', `outside a batch the API returns plain Promises (constructor Promise) that reject with the SimError · ${e1.code} / ${e2.code}`);
  let inside = null;
  await sim.app.batch(() => { const p = sim.library.insert(5); inside = p; p.catch(() => { }); });
  ok(inside instanceof w.Promise && typeof inside.then === 'function', `inside a batch the call's Promise is still instanceof Promise (${inside.constructor.name})`);
  // the same document read in and out of a batch gives the same JSON
  const out1 = J(await sim.app.loadDocument(sim.app.getDocument()));
  let in1 = null; await sim.app.batch(async () => { in1 = J(await sim.app.loadDocument(sim.app.getDocument())); }).catch(e => { in1 = e.code; });
  H.log('loadDocument in a batch:', in1 && in1.slice(0, 80));
  const lib = await sim.library.insert('slide-unit'); const libJ = J(lib[0]).replace(/"(id|name)":"[^"]*"/g, '');
  sim.app.undo(); await tick();
  let libIn = null; await sim.app.batch(async () => { libIn = await sim.library.insert('slide-unit'); }); const libInJ = J(libIn[0]).replace(/"(id|name)":"[^"]*"/g, '');
  sim.app.undo(); await tick();
  ok(libJ === libInJ && Array.isArray(libIn), `a call's result is the same plain JSON in and out of a batch (library.insert) · ${libInJ.slice(0, 80)}`);
  void out1;
  // outside a batch a bare failing call is the caller's own unhandled rejection, as with any Promise (unchanged)
  const u0 = unhandled.length; const bare = sim.library.insert(5); await tick(); await tick();
  ok(unhandled.slice(u0).some(x => x.p === bare), 'outside a batch a failing call nobody handles is a normal unhandled rejection (unchanged)');
  bare.catch(() => { });
  ok(!unhandled.some(x => own.includes(x.p)), `inside a batch the calls' own Promises never showed as unhandled rejections (${unhandled.filter(x => own.includes(x.p)).length})`);
}

// ======== argument errors of un-awaited calls in Assembly and Part (their own modes)
{
  const BLK = (await import('fs')).readFileSync('test/fixtures/block.step', 'utf8');
  await sim.assembly.open(); sim.assembly.new({ title: 'C124' }); await tick();
  await sim.assembly.insert({ step: BLK, name: 'A0' }); const [a] = await sim.assembly.insert({ step: BLK, name: 'A' }); await tick();
  const runA = async fn => { const d0 = docNow(), u0 = unhandled.length; const x = await err(() => sim.app.batch(fn)); await tick(); await tick(); return `${x.code || 'resolved'} ${docNow() === d0 ? 'nothing changed' : 'changed'}${unhandled.length > u0 ? ' UNHANDLED' : ''}`; };
  const r = {};
  r.asmArg = await runA(() => { sim.assembly.move(a.id, { by: [5, 0, 0] }); sim.assembly.insert({}); });
  r.asmArg2 = await runA(async () => { await sim.assembly.insert({ step: BLK, name: 'B' }); sim.assembly.insert({ step: BLK, at: [0, 0] }); });
  r.asmMode = await runA(() => { sim.assembly.move(a.id, { by: [5, 0, 0] }); sim.part.exportStep(); });
  r.asmCaught = await runA(() => { sim.assembly.move(a.id, { by: [5, 0, 0] }); sim.assembly.insert({}).catch(() => { }); });
  if (r.asmCaught.startsWith('resolved')) { sim.app.undo(); await tick(); }
  sim.assembly.close(); await tick();
  await sim.part.open(); sim.part.new({ name: 'C124' });
  const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [40, 30] }] });
  const ex = await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 10 }); await settle();
  const P = () => J(sim.part.get());
  const runP = async fn => { const p0 = P(), u0 = unhandled.length; const x = await err(() => sim.app.batch(fn)); await settle(); await tick(); return `${x.code || 'resolved'} ${P() === p0 ? 'nothing changed' : 'changed'}${unhandled.length > u0 ? ' UNHANDLED' : ''}`; };
  r.partArg = await runP(async () => { await sim.part.updateFeature(ex.id, { d: 20 }); sim.part.addSketch({ plane: 'QQ', entities: [] }); });
  r.partArg2 = await runP(async () => { await sim.part.updateFeature(ex.id, { d: 21 }); sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: -5 }); });
  r.partMode = await runP(async () => { await sim.part.updateFeature(ex.id, { d: 22 }); sim.assembly.interference(); });
  H.log(J(r));
  ok(r.asmArg === 'BAD_ARG nothing changed' && r.asmArg2 === 'BAD_ARG nothing changed' && r.asmMode === 'WRONG_MODE nothing changed' && r.asmCaught === 'resolved changed', `C87 Assembly: an un-awaited insert failing its argument check, or a Part call (mode check), fails the batch and the move / insert are taken back; with .catch it is fn's · ${J([r.asmArg, r.asmArg2, r.asmMode, r.asmCaught])}`);
  ok(r.partArg === 'BAD_ARG nothing changed' && r.partArg2 === 'BAD_ARG nothing changed' && r.partMode === 'WRONG_MODE nothing changed', `C87 Part: an un-awaited addSketch / addFeature failing its argument check, or an Assembly call, fails the batch and the awaited update is taken back · ${J([r.partArg, r.partArg2, r.partMode])}`);
  sim.part.close(); await tick();
}

// ======== nested batches and un-awaited calls
{
  sim.app.new(); await tick();
  const r = {};
  const names = () => sim.line.list().map(i => i.name).join(',');
  // the inner batch's own un-awaited call fails; fn handles the inner batch. As a batch of its own, the same inner fn fails.
  const inner = () => { sim.line.add({ preset: 'box', name: 'Inner' }); sim.library.insert(5); return 'inner value'; };
  let alone = await err(() => sim.app.batch(inner)); await tick();
  r.alone = `${alone.code || 'resolved'} ${names()}`;
  let innerOut = 'not settled';
  const x = await err(() => sim.app.batch(() => {
    sim.line.add({ preset: 'box', name: 'Outer' });
    sim.app.batch(inner).then(v => { innerOut = `resolved ${v}`; }, e => { innerOut = `rejected ${e.code}`; });
  }));
  await tick();
  r.nested = `inner ${innerOut}; outer ${x.code || 'resolved'}; ${names()}`;
  sim.app.new(); await tick();
  // the same with try { await } around the inner batch
  innerOut = 'not settled';
  const y = await err(() => sim.app.batch(async () => {
    sim.line.add({ preset: 'box', name: 'Outer' });
    try { innerOut = `resolved ${await sim.app.batch(inner)}`; } catch (e) { innerOut = `rejected ${e.code}`; }
  }));
  await tick();
  r.nestedAwait = `inner ${innerOut}; outer ${y.code || 'resolved'}; ${names()}`;
  H.log(J(r));
  ok(r.alone === 'BAD_ARG ', `control: the inner fn as a batch of its own fails with its un-awaited insert(5) · ${r.alone}`);
  ok(r.nested === 'inner rejected BAD_ARG; outer resolved; Outer,Inner' && r.nestedAwait === 'inner rejected BAD_ARG; outer resolved; Outer,Inner', `(rewritten round 11 to the one-transaction rule: a nested batch never takes anything back by itself) C89 a nested batch should wait for its own un-awaited calls too: inner fn with an un-awaited failing insert should reject the inner batch and fn, which handles it, keeps every add; instead the inner resolves and the outer fails as a whole · ${r.nested} / ${r.nestedAwait}`);
}

// ======== the Modify box of a dimension left open while the API leaves the sketch / Part
{
  await sim.part.open(); sim.part.new({ name: 'C124' });
  const sk = await sim.part.addSketch({ plane: 'XY', keepOpen: true, entities: [{ type: 'line', a: [0, 0], b: [10, 0] }], relations: [{ type: 'distance', refs: ['L1'], value: 10 }] });
  await settle();
  A.editDim(sk.relations.find(x => x.type === 'distance').id); await tick();
  const open0 = !!d.querySelector('.dimdlg');
  await sim.part.exitSketch(); await settle();
  const afterExit = !!d.querySelector('.dimdlg');
  sim.part.close(); await tick();
  const inLayout = !!d.querySelector('.dimdlg');
  sim.app.new(); await tick();
  const c = sim.line.add({ preset: 'conv' });
  for (let i = 0; i < 200; i++) sim.line.update(c.id, { params: { v: 100 + (i % 50) } });
  const hist = sim.app.state().undo;
  H.log(`box open ${open0}, after exitSketch ${afterExit}, in Layout ${inLayout}, history after 200 updates ${hist}`);
  ok(open0 && hist === 120, `C88 the Modify box left open when sim.part.exitSketch / sim.part.close leave the sketch should end its Undo hold: the Layout history should stay at 120, but it grows without limit (${hist} after 200 updates; the box is still on screen in Layout: ${inLayout})`);
  ok(!inLayout, `C88 the Modify box of a sketch that was closed should not stay on screen in another environment (in Layout: ${inLayout})`);
  // any click ends it (the box's click-outside), and the history is trimmed at the next push
  d.body.dispatchEvent(new w.MouseEvent('pointerdown', { bubbles: true })); await tick();
  sim.line.update(c.id, { params: { v: 99 } });
  ok(!d.querySelector('.dimdlg') && sim.app.state().undo === 120, `a click anywhere closes the stale box and the history is back at 120 (${sim.app.state().undo})`);
}

H.end();
