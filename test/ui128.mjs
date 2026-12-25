// Agent C round 11 — C89 verified with variations: nested batches up to three levels, handled and unhandled,
// failures after awaits and timers, failing calls of another mode, Part batches; and what the outer fn does while a
// nested batch it started is still working (C90: its own calls there are counted as the nested batch's: its own
// failing call is swallowed, its own successful change is taken back with the nested batch).
import { asmHarness } from './lib/asm-harness.mjs';

const H = await asmHarness({ env: null });
const { ok, w } = H, sim = w.sim, S = w.__app.S;
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
const tick = () => H.sleep(20);
const settle = () => H.until(() => !S.pe || !S.pe.busy, 120000);
const names = () => sim.line.list().map(i => i.name).join(',');
const add = n => sim.line.add({ preset: 'box', name: n });
const bad = () => sim.library.insert(5); // fails its argument check (BAD_ARG), returns a rejected Promise
let u0 = 0;
const reset = async () => { for (let i = 0; i < 10; i++) sim.app.undo(); sim.app.new(); await tick(); u0 = sim.app.state().undo; };
const steps = () => sim.app.state().undo - u0;
const code = x => x.code || 'resolved';
const R = {};

// ======== variations that must keep working
// 1. three levels, nobody handles the innermost: the outer fails, all of it taken back, no step
await reset();
let x = await err(() => sim.app.batch(() => { add('O'); sim.app.batch(() => { add('M'); sim.app.batch(() => { add('I'); bad(); }); }); }));
await tick();
R.allUnhandled = `${code(x)} [${names()}] steps ${steps()}`;
ok(R.allUnhandled === 'BAD_ARG [] steps 0', `three levels, the innermost fails and nobody handles it: the outer fails and all is taken back · ${R.allUnhandled}`);

// 2. three levels, the outer handles the middle, which does not handle the innermost: middle and innermost taken back
await reset();
let mid = '', inn = '';
x = await err(() => sim.app.batch(() => {
  add('O');
  sim.app.batch(() => { add('M'); sim.app.batch(() => { add('I'); bad(); }); }).catch(e => { mid = e.code; });
}));
await tick();
R.outerHandlesMid = `mid ${mid}; ${code(x)} [${names()}] steps ${steps()}`;
ok(R.outerHandlesMid === 'mid BAD_ARG; resolved [O] steps 1', `three levels, the outer handles the middle batch: middle and innermost are taken back, the outer keeps its own · ${R.outerHandlesMid}`);

// 3. three levels, the failing call comes after an await (and a timer) in the innermost, handled at the middle
await reset();
mid = ''; inn = '';
x = await err(() => sim.app.batch(async () => {
  add('O');
  await sim.app.batch(async () => {
    add('M');
    await sim.app.batch(async () => { add('I'); await H.sleep(15); bad(); }).catch(e => { inn = e.code; });
    add('M2');
  }).then(() => { mid = 'resolved'; }, e => { mid = e.code; });
}));
await tick();
R.timerInnermost = `inn ${inn}; mid ${mid}; ${code(x)} [${names()}] steps ${steps()}`;
ok(R.timerInnermost === 'inn BAD_ARG; mid resolved; resolved [O,M,M2] steps 1', `three levels, a failure after a timer in the innermost, handled by the middle: only the innermost is taken back · ${R.timerInnermost}`);

// 4. a nested batch that fails after the outer fn has returned (a timer): the outer waits for it and fails
await reset();
x = await err(() => sim.app.batch(() => { add('O'); sim.app.batch(async () => { add('I'); await H.sleep(30); bad(); }); }));
await tick();
R.afterOuterReturned = `${code(x)} [${names()}] steps ${steps()}`;
ok(R.afterOuterReturned === 'BAD_ARG [] steps 0', `a nested batch failing after the outer fn returned (timer) still fails the outer, all taken back · ${R.afterOuterReturned}`);

// 5. ... and with a handler on it the outer keeps its own add
await reset();
inn = '';
x = await err(() => sim.app.batch(() => { add('O'); sim.app.batch(async () => { add('I'); await H.sleep(30); bad(); }).catch(e => { inn = e.code; }); }));
await tick();
R.afterOuterReturnedHandled = `inn ${inn}; ${code(x)} [${names()}] steps ${steps()}`;
ok(R.afterOuterReturnedHandled === 'inn BAD_ARG; resolved [O] steps 1', `the same nested batch with a handler: it is taken back, the outer keeps its add · ${R.afterOuterReturnedHandled}`);

// 6. a nested batch started after the outer fn's first await is BUSY (as documented): the outer fails, all taken back
await reset();
x = await err(() => sim.app.batch(async () => { add('O'); await null; await sim.app.batch(() => { add('B'); }); }));
await tick();
R.lateNested = `${code(x)} [${names()}] steps ${steps()}`;
ok(R.lateNested === 'BUSY [] steps 0', `a nested batch started after the outer fn's first await is BUSY and the outer (which awaits it) is taken back · ${R.lateNested}`);

// 7. Promise.all in the inner handles its calls; a sync throw in the inner fn caught by the outer
await reset();
x = await err(() => sim.app.batch(async () => {
  add('O');
  await sim.app.batch(async () => { add('I'); await Promise.all([bad(), bad()]).catch(() => { }); });
  await sim.app.batch(() => { add('T'); throw new Error('boom'); }).catch(() => { });
}));
await tick();
R.allAndThrow = `${code(x)} [${names()}]`;
ok(R.allAndThrow === 'resolved [O,I]', `Promise.all handles the inner's calls; an inner fn that throws is taken back, the outer goes on · ${R.allAndThrow}`);

// 8. a call of another mode (WRONG_MODE, a rejected Promise) un-awaited in a nested batch
await reset();
inn = '';
x = await err(() => sim.app.batch(() => { add('O'); sim.app.batch(() => { add('I'); sim.part.addSketch({ plane: 'XY', entities: [] }); }).catch(e => { inn = e.code; }); }));
await tick();
R.wrongMode = `inn ${inn}; ${code(x)} [${names()}]`;
ok(R.wrongMode === 'inn WRONG_MODE; resolved [O]', `an un-awaited call of another mode fails the nested batch with WRONG_MODE, the outer handles it · ${R.wrongMode}`);
await reset();
x = await err(() => sim.app.batch(() => { add('O'); sim.app.batch(() => { add('I'); sim.part.addSketch({ plane: 'XY', entities: [] }); }); }));
await tick();
R.wrongModeUnhandled = `${code(x)} [${names()}]`;
ok(R.wrongModeUnhandled === 'WRONG_MODE []', `... unhandled, it fails the outer batch with WRONG_MODE, all taken back · ${R.wrongModeUnhandled}`);

// 9. Part: an outer batch with a sketch, a nested batch whose awaited call fails after an await, caught
{
  await sim.part.open(); await settle();
  sim.part.new({ name: 'C128' }); await tick();
  const n0 = S.pe.undo.length;
  let pin = '';
  x = await err(() => sim.app.batch(async () => {
    const inner = sim.app.batch(async () => {
      await sim.part.addSketch({ plane: 'XZ', entities: [{ type: 'line', a: [0, 0], b: [5, 0] }] });
      await null;
      sim.part.addSketch({ plane: 'QQ', entities: [] }); // un-awaited, fails its argument check
    }).catch(e => { pin = e.code; });
    await inner;
    await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [20, 10] }] });
  }));
  await settle();
  const feats = sim.part.get().features.map(f => f.type + ':' + (f.plane || '')).join(',');
  R.part = `inn ${pin}; ${code(x)}; ${sim.part.get().features.length} features; steps ${S.pe.undo.length - n0}`;
  H.log(feats);
  ok(R.part === 'inn BAD_ARG; resolved; 1 features; steps 1' && feats === 'sketch:XY', `Part: a nested batch failing after an await (un-awaited call) is taken back, the outer keeps its sketch, one step · ${R.part}`);
  sim.app.undo(); await settle();
  ok(sim.part.get().features.length === 0, `one undo takes the Part batch back (${sim.part.get().features.length} features)`);
  sim.part.close(); await tick();
}

// ======== C90: the outer fn's own calls made while a nested batch it started is still working
// a. the outer's own un-awaited failing call, after a nested batch it handles: the outer must fail (its own call)
await reset();
inn = '';
x = await err(() => sim.app.batch(() => { add('O'); sim.app.batch(() => { add('I'); }).then(() => { inn = 'resolved'; }, e => { inn = e.code; }); bad(); }));
await tick();
R.c90a = `inn ${inn}; ${code(x)} [${names()}]`;
ok(R.c90a === 'inn resolved; BAD_ARG []', `C90: the outer's own un-awaited failing call after a nested batch it handles fails the outer (all taken back), the nested batch that worked resolves · ${R.c90a}`);
// b. the same while the nested fn is suspended at an await
await reset();
inn = '';
x = await err(() => sim.app.batch(() => { add('O'); sim.app.batch(async () => { add('I'); await null; add('I2'); }).then(() => { inn = 'resolved'; }, e => { inn = e.code; }); bad(); }));
await tick();
R.c90b = `inn ${inn}; ${code(x)} [${names()}]`;
ok(R.c90b === 'inn resolved; BAD_ARG []', `C90: the same while the nested fn waits at an await · ${R.c90b}`);
// c. a nested batch that fails (handled) must not take back what the outer fn did after starting it
await reset();
inn = '';
x = await err(() => sim.app.batch(() => { add('O'); sim.app.batch(() => { add('I'); bad(); }).catch(e => { inn = e.code; }); add('After'); }));
await tick();
R.c90c = `inn ${inn}; ${code(x)} [${names()}]`;
ok(R.c90c === 'inn BAD_ARG; resolved [O,After]', `C90: a handled nested batch that fails takes back only its own change, not the outer's add made after it started (sim.line.add returned it) · ${R.c90c}`);
// d. the same with an async nested fn
await reset();
inn = '';
x = await err(() => sim.app.batch(async () => {
  add('O');
  const p = sim.app.batch(async () => { add('I'); await null; bad(); }).catch(e => { inn = e.code; });
  add('After'); await p; add('Later');
}));
await tick();
R.c90d = `inn ${inn}; ${code(x)} [${names()}]`;
ok(R.c90d === 'inn BAD_ARG; resolved [O,After,Later]', `C90: the same with an async nested fn · ${R.c90d}`);
// e. sibling nested batches: the first fails (handled), the second works; the second must stay
await reset();
inn = '';
let sib = '';
x = await err(() => sim.app.batch(async () => {
  add('O');
  const a = sim.app.batch(() => { add('B1'); bad(); }).catch(e => { inn = e.code; });
  const b = sim.app.batch(() => { add('B2'); }).then(() => { sib = 'resolved'; }, e => { sib = e.code; });
  await a; await b;
}));
await tick();
R.c90e = `b1 ${inn}; b2 ${sib}; ${code(x)} [${names()}]`;
ok(R.c90e === 'b1 BAD_ARG; b2 resolved; resolved [O,B2]', `C90: of two sibling nested batches the failing one (handled) takes back only its own change, the second keeps its add · ${R.c90e}`);
H.log(JSON.stringify(R));

H.end();
