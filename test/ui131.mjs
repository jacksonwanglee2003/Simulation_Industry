// Agent C round 12 — the one-transaction batch rule as an agent uses it (nested before / after an await, handled /
// unhandled, batches from outside, mode switches REFUSED, failures take everything back) and the invariant "nothing
// reported as done is lost silently"; C91 (the Modify box closes before a change that is not its own) and S6 with
// variations. New bugs: C92 (a person's own edits made while a batch works are taken back without a word when the
// batch fails), C93 (a failed Part batch closes the sketch that was open before it), C94 (a Modify box opened while
// a Part batch works: its value is folded into the batch's step and its Cancel does nothing), C95 (the person switches
// the environment while an agent's batch works: the batch fails with WRONG_MODE and keeps its changes, though a
// failed batch is documented as taking everything back).
import { asmHarness } from './lib/asm-harness.mjs';

const H = await asmHarness({ env: null });
const { ok, w, d } = H, sim = w.sim, S = w.__app.S, A = w.__app;
const tick = () => H.sleep(20);
const settle = () => H.until(() => !S.pe || !S.pe.busy, 120000);
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
const code = x => x.code || (x instanceof w.Error || x instanceof Error ? 'Error:' + x.message : 'resolved');
const names = () => sim.line.list().map(i => i.name).join(',');
const add = n => sim.line.add({ preset: 'box', name: n });
const bad = () => sim.library.insert(5); // a rejected Promise (BAD_ARG)
let u0 = 0;
const reset = async () => { if (S.mode !== 'line') { await err(() => sim.app.setMode('line')); await tick(); } for (let i = 0; i < 10; i++) sim.app.undo(); sim.app.new(); await tick(); u0 = sim.app.state().undo; };
const steps = () => sim.app.state().undo - u0;
const toasts = []; sim.app.on('toast', t => toasts.push(String(t.text || t.message || JSON.stringify(t))));
const R = {};

// ======== 1. the docs, read as an agent would
{
  const b = JSON.stringify(sim.describe('app.batch'));
  ok(/or from elsewhere/.test(b) && /an await/.test(b) && /REFUSED while a batch works/.test(b) && /all taken back/.test(b) && /keeps every change, the nested fn's too/.test(b), 'describe(app.batch): joins from anywhere, after-await calls, REFUSED switches, unhandled → all back, handled → all kept');
  const conv = sim.help.topic('api').text;
  ok(/let one client work at a time/.test(conv) && /also by the person or another client/.test(conv), 'the conventions (Help "api") say every call made while a batch works, also by the person or another client, is part of it: let one client work at a time');
}

// ======== 2. nested batch × {before, after the first await} × {handled on the nested batch, unhandled, handled at the call}
// The invariant: the outer resolves → every add the agent was told about exists; the outer rejects → none exists.
const cases = {
  beforeHandled: async () => { add('O'); await sim.app.batch(async () => { add('I'); bad(); await null; add('I2'); }).catch(() => {}); },
  beforeUnhandled: async () => { add('O'); sim.app.batch(async () => { add('I'); bad(); await null; add('I2'); }); },
  afterNestedCatch: async () => { add('O'); await sim.app.batch(async () => { add('I'); await null; bad(); add('I2'); }).catch(() => {}); },
  afterCallCatch: async () => { add('O'); await sim.app.batch(async () => { add('I'); await null; bad().catch(() => {}); add('I2'); }); },
  afterAwaited: async () => { add('O'); try { await sim.app.batch(async () => { add('I'); await null; await bad(); add('I2'); }); } catch (e) { add('C'); } },
  timerInNested: async () => { add('O'); await sim.app.batch(() => new Promise(r => setTimeout(() => { add('T'); r(); }, 20))); },
};
const want = {
  beforeHandled: 'resolved [O,I,I2] steps 1',
  beforeUnhandled: 'BAD_ARG [] steps 0',
  afterNestedCatch: 'BAD_ARG [] steps 0',
  afterCallCatch: 'resolved [O,I,I2] steps 1',
  afterAwaited: 'resolved [O,I,C] steps 1',
  timerInNested: 'resolved [O,T] steps 1',
};
for (const [k, fn] of Object.entries(cases)) {
  await reset();
  const x = await err(() => sim.app.batch(fn));
  await tick();
  R[k] = `${code(x)} [${names()}] steps ${steps()}`;
  ok(R[k] === want[k], `nested ${k}: ${R[k]} (want ${want[k]})`);
  const n = names();
  ok(x.code ? n === '' : n.length > 0, `nested ${k}: the outer's outcome and the document agree (all or nothing at the outermost level)`);
}

// ======== 3. a batch started from outside while one works (another client)
// a. the outer fails: the joined batch had resolved (done), its add is taken back. Documented ("let one client work
// at a time"); recorded here so a change is seen. See the "for A" notes in C-bugs-r12.
await reset();
{
  const p1 = sim.app.batch(async () => { add('P1'); await H.sleep(40); throw new Error('p1'); });
  await tick();
  const p2 = await err(() => sim.app.batch(() => { add('P2'); return 2; }));
  const x1 = await err(() => p1); await tick();
  R.outsideLost = `p2 ${p2.ok}; ${code(x1)} [${names()}]`;
  ok(R.outsideLost === "p2 2; Error:p1 []", `(documented trade-off) a joined batch from outside resolves, then the outer's failure takes its add back too · ${R.outsideLost}`);
}
// b. the joined batch fails (its client handles it), the outer succeeds: its change stays
await reset();
{
  const p1 = sim.app.batch(async () => { add('P1'); await H.sleep(40); add('P1b'); });
  await tick();
  const p2 = await err(() => sim.app.batch(() => { add('P2'); throw new Error('p2'); }));
  const x1 = await err(() => p1); await tick();
  R.outsideKept = `p2 ${code(p2)}; ${code(x1)} [${names()}] steps ${steps()}`;
  ok(R.outsideKept === 'p2 Error:p2; resolved [P1,P2,P1b] steps 1', `(documented trade-off) a joined batch from outside that fails keeps its change when the outer succeeds · ${R.outsideKept}`);
}

// ======== 4. S6: every switch inside a batch is REFUSED, nothing changes, the batch goes on when it catches it
await reset();
{
  const out = {};
  const x = await err(() => sim.app.batch(async () => {
    add('S');
    for (const [k, f] of Object.entries({ part: () => sim.app.setMode('part'), library: () => sim.app.setMode('library'), asm: () => sim.app.setMode('assembly'), partOpen: () => sim.part.open() })) {
      try { const r = f(); if (r && r.then) await r; out[k] = 'switched'; } catch (e) { out[k] = e.code; }
    }
    add('S2');
  }));
  await tick();
  R.s6line = `${code(x)} ${sim.app.getMode()} [${names()}] steps ${steps()} ${JSON.stringify(out)}`;
  ok(code(x) === 'resolved' && sim.app.getMode() === 'line' && names() === 'S,S2' && steps() === 1 && Object.values(out).every(v => v === 'REFUSED'), `Layout batch: setMode part / library / assembly and part.open are REFUSED, caught, the batch is one step · ${R.s6line}`);
}
// in Assembly: setMode('line') inside, unhandled: the batch fails, all taken back, still in Assembly
{
  sim.app.setMode('assembly'); await tick();
  const a0 = sim.assembly.list().length, ua = sim.app.state().undo;
  const x = await err(() => sim.app.batch(async () => { sim.assembly.add ? sim.assembly.add({ preset: 'box' }) : null; sim.app.setMode('line'); }));
  await tick();
  R.s6asm = `${code(x)} ${sim.app.getMode()} items ${sim.assembly.list().length - a0} steps ${sim.app.state().undo - ua}`;
  ok(R.s6asm === 'REFUSED assembly items 0 steps 0', `Assembly batch: setMode('line') REFUSED, unhandled, the batch fails, all taken back · ${R.s6asm}`);
  sim.app.setMode('line'); await tick();
}

// ======== 5. C95: the person switches the environment with the toolbar while an agent's batch works
await reset();
{
  const p = sim.app.batch(async () => { add('A1'); await H.sleep(60); add('A2'); });
  await tick();
  d.querySelector('#bAsm').click(); await tick();
  const x = await err(() => p); await tick();
  const m = sim.app.getMode();
  await err(() => sim.app.setMode('line')); await tick();
  R.c95 = `${code(x)} in ${m}; line [${names()}] steps ${steps()}`;
  H.log('C95', R.c95, x.message);
  const kept = names() !== '';
  ok(!kept || (x.code === 'REFUSED' && /stay/.test(x.message)), `C95 the person switched to Assembly while an agent's batch worked: the batch fails with ${code(x)} ("${String(x.message).slice(0, 90)}…") but its add A1 stays in the line (${names()}); a failed batch is documented as taking everything back, so the agent, retrying after the error's fix (setMode('line')), adds A1 twice. The error should say that the changes stay (as the REFUSED "fn left mode" does), or the switch should wait`);
}

// ======== 6. C92: the person's own edit made while a batch works, taken back without a word when the batch fails
await reset();
{
  const it = add('U'); u0 = sim.app.state().undo; toasts.length = 0;
  const p = sim.app.batch(async () => { add('Agent'); await H.sleep(60); throw new Error('agent fails'); });
  await tick();
  sim.line.select ? sim.line.select(it.id) : A.select(it.id);
  w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'd', ctrlKey: true, bubbles: true })); await tick();
  const mid = names(), t0 = toasts.length;
  const x = await err(() => p); await tick();
  const told = toasts.slice(t0).filter(t => /back|batch|agent|undone/i.test(t));
  R.c92 = `mid [${mid}]; ${code(x)} [${names()}]; toasts after ${JSON.stringify(toasts.slice(t0))}`;
  H.log('C92', R.c92);
  ok(mid === 'U,Agent,U (copy)', `the person's Ctrl+D while the batch works makes the copy (toast "${toasts.find(t => /Copied/.test(t)) || ''}") · [${mid}]`);
  ok(/U \(copy\)/.test(names()) || told.length > 0, `C92 the person's copy (Ctrl+D, toast "Copied U") made while an agent's batch worked is taken back when the batch fails, and nothing tells the person (no toast; only the English API conventions shown in Help "api" say so, the Vietnamese Help bullets do not): [${names()}]. Nothing done should vanish without a word`);
}

// ======== 7. Part: C93 (the open sketch), C91 variations, C94
const box = () => d.querySelector('.dimdlg');
const press = a => box().querySelector(`button[data-a="${a}"]`).dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const v = id => { try { const r = sim.part.sketch().relations.find(q => q.id === id); return r ? r.value : null; } catch (e) { return e.code; } };
const vf = (sid, id) => { const s = sim.part.sketch(sid); const r = s.relations.find(q => q.id === id); return r ? r.value : null; };
let n = 0, skId = null;
async function setup() {
  if (S.mode !== 'part') { await sim.part.open(); await settle(); }
  if (S.pe.fi >= 0) { await sim.part.exitSketch(); await settle(); }
  S.pe.undo.splice(0, Math.max(0, S.pe.undo.length - 20));
  sim.part.new({ name: 'C131_' + (++n) }); await tick();
  const sk = await sim.part.addSketch({ plane: 'XY', keepOpen: true, entities: [{ type: 'line', a: [0, 0], b: [10, 0] }, { type: 'line', a: [0, 5], b: [8, 5] }], relations: [{ type: 'distance', refs: ['L1'], value: 10 }, { type: 'distance', refs: ['L2'], value: 8 }] });
  await settle(); skId = sk.id;
  return sk.relations.filter(r => r.type === 'distance').map(r => r.id);
}
// C93: a failed Part batch made while a sketch is open
{
  await setup();
  const u1 = S.pe.undo.length, e0 = sim.part.sketch().entities.length;
  const x = await err(() => sim.app.batch(async () => { await sim.part.sketchAdd([{ type: 'circle', c: [30, 30], r: 2 }]); throw new Error('agent'); }));
  await settle();
  const st = sim.app.state();
  R.c93 = `${code(x)} sketch ${st.sketch} undo ${S.pe.undo.length - u1} entities ${sim.part.sketch(skId).entities.length - e0}`;
  ok(sim.part.sketch(skId).entities.length === e0 && S.pe.undo.length === u1, `a failed Part batch takes its sketch entity back, Undo as it was · ${R.c93}`);
  ok(st.sketch === skId, `C93 a Part batch that fails while sketch ${skId} is open (as left by addSketch keepOpen) closes that sketch: sketch ${st.sketch}. A failed call keeps the open sketch (C74) and a failed batch is documented as taking everything back to where it was, so the agent's next sketch call (a retry) fails REFUSED "no sketch is open"`);
  const x2 = await err(() => sim.part.sketchAdd([{ type: 'circle', c: [30, 30], r: 2 }]));
  ok(!x2.code, `C93 … the retry after the failed batch: sim.part.sketchAdd ${code(x2)}`);
}
// C91 variations: the arrows; a failing API call leaves the box open with its typed value; a keyboard command (Delete)
{
  const [d1, d2] = await setup(); const u1 = S.pe.undo.length;
  A.editDim(d1); await tick(); press('up'); await tick(); await settle(); press('up'); await tick(); await settle();
  sim.part.setDimension(d2, 6); await settle();
  const st = `${!!box()} ${v(d1)},${v(d2)} steps ${S.pe.undo.length - u1}`;
  sim.app.undo(); await settle(); const a = `${v(d1)},${v(d2)}`; sim.app.undo(); await settle(); const b = `${v(d1)},${v(d2)}`;
  ok(st === 'false 12,6 steps 2' && a === '12,8' && b === '10,8', `C91 the arrows' value (12) stays the box's own step, the API's 6 its own · ${st}; ${a}; ${b}`);
}
{
  const [d1, d2] = await setup(); const u1 = S.pe.undo.length;
  A.editDim(d1); await tick(); box().querySelector('.dimed').value = '14';
  const e1 = await err(() => sim.part.setDimension(d2, -3)); const e2 = await err(() => sim.part.setDimension('nope', 3)); await settle();
  const st = `${code(e1)} ${code(e2)} box ${!!box()} typed ${box() && box().querySelector('.dimed').value} steps ${S.pe.undo.length - u1}`;
  if (box()) { press('ok'); await tick(); await settle(); }
  ok(st === 'BAD_ARG NOT_FOUND box true typed 14 steps 0' && v(d1) === 14 && S.pe.undo.length - u1 === 1, `C91 failing API calls change nothing, so the box stays open with the typed 14; OK then applies it as one step · ${st}, ${v(d1)}`);
}
{
  const [d1, d2] = await setup(); const u1 = S.pe.undo.length;
  A.editDim(d1); await tick(); box().querySelector('.dimed').value = '14'; press('rebuild'); await tick(); await settle();
  box().querySelector('.dimed').value = '16';
  S.pe.focus = d2;
  w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Delete', bubbles: true })); await tick(); await settle();
  const st = `box ${!!box()} ${v(d1)},${v(d2)} steps ${S.pe.undo.length - u1}`;
  sim.app.undo(); await settle(); const a = `${v(d1)},${v(d2)}`; sim.app.undo(); await settle(); const b = `${v(d1)},${v(d2)}`;
  ok(st === 'box false 14,null steps 2' && a === '14,8' && b === '10,8', `C91 a keyboard command (Delete of a lit relation) closes the box too: the typed 16 is dropped, the applied 14 and the delete are separate steps · ${st}; ${a}; ${b}`);
}
// the box opened before a Part batch that fails: its applied value stays (it was there before the batch)
{
  const [d1, d2] = await setup(); const u1 = S.pe.undo.length;
  A.editDim(d1); await tick(); box().querySelector('.dimed').value = '12'; press('rebuild'); await tick(); await settle();
  const x = await err(() => sim.app.batch(async () => { sim.part.setDimension(d2, 6); await settle(); throw new Error('agent'); }));
  await settle();
  R.boxBefore = `${code(x)} box ${!!box()} ${vf(skId, d1)},${vf(skId, d2)} steps ${S.pe.undo.length - u1}`;
  ok(R.boxBefore === 'Error:agent box false 12,8 steps 1', `the box's 12 applied before a Part batch that fails stays (its own step); the batch's 6 is taken back · ${R.boxBefore}`);
}
// C94: the box opened while a Part batch works
{
  const [d1, d2] = await setup(); const u1 = S.pe.undo.length;
  const pb = sim.app.batch(async () => { sim.part.setDimension(d2, 6); await H.sleep(150); });
  await tick();
  A.editDim(d1); await tick(); box().querySelector('.dimed').value = '12'; press('rebuild'); await tick(); await settle();
  const xb = await err(() => pb); await settle();
  const open = !!box();
  const mid = `${code(xb)} box ${open} ${v(d1)},${v(d2)} steps ${S.pe.undo.length - u1}`;
  if (open) { press('cancel'); await tick(); await settle(); }
  R.c94 = `${mid} | after Cancel ${v(d1)},${v(d2)}`;
  H.log('C94', R.c94);
  ok(!open || (v(d1) === 10 && v(d2) === 6), `C94 a Modify box opened while a Part batch works: its Rebuild 12 is folded into the batch's one step, the box stays open after the batch, and its Cancel does nothing (D1 stays 12; one undo then takes back the batch and the box's value together) · ${R.c94}`);
}
if (S.mode === 'part') { if (S.pe.fi >= 0) { await sim.part.exitSketch(); await settle(); } sim.part.close(); await tick(); }
H.log(JSON.stringify(R));
H.end();
