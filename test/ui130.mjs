// Agent B round 11 — the one-transaction rule for sim.app.batch (only the outermost batch is a transaction; a batch
// started while one works joins it, never takes anything back by itself, and its Promise carries fn's error or the
// first unhandled failure of the calls its fn made before its first await), C91 (an API call that changes the part
// closes the Modify box first), S6 (a mode switch inside a batch is REFUSED at once), and the docs that say so.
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
const R = {};

// ======== docs
{
  const b = JSON.stringify(sim.describe('app.batch'));
  ok(/only the outermost batch is a transaction/i.test(b) && /never takes anything back by itself/.test(b) && /before its first await/.test(b) && /REFUSED while a batch works/.test(b) && /nested batch waits/i.test(b),
    'describe(app.batch) states the one-transaction rule, the "before its first await" ownership, and REFUSED mode switches');
  const txt = sim.help.topic('api').text; // the conventions are shown there (and in docs/API.md)
  ok(/Nested batches: only the outermost batch is a transaction/.test(txt) && /A user and an agent at once/.test(txt) && /closes the box first/.test(txt), 'the conventions have Batches and "A user and an agent at once" (the Modify box rule)');
  const help = sim.help.topic('api').text;
  ok(/[Cc]hỉ batch ngoài cùng là một giao dịch/.test(help) && /hộp Modify/.test(help), 'Help "API cho agent" explains nested batches and the Modify box rule in Vietnamese');
  ok(/batch that is ending/.test(sim.errorCodes.BUSY), `BUSY no longer speaks of a second batch (${sim.errorCodes.BUSY.slice(0, 90)})`);
}

// ======== the one-transaction rule in Layout
await reset();
// a. a nested batch started after the outer fn's first await joins it; its value comes out; one step
let x = await err(() => sim.app.batch(async () => { add('O'); await null; const v = await sim.app.batch(() => { add('N'); return 5; }); add('After' + v); }));
await tick();
R.late = `${code(x)} [${names()}] steps ${steps()}`;
ok(R.late === 'resolved [O,N,After5] steps 1', `a nested batch started after an await joins the outer: its value comes out, one step · ${R.late}`);
sim.app.undo(); await tick();
ok(names() === '', `one undo takes all of it back [${names()}]`);

// b. a nested fn that throws, not handled: the outer fails, everything taken back (the nested fn's add too)
await reset();
x = await err(() => sim.app.batch(() => { add('O'); sim.app.batch(() => { add('N'); throw new Error('nested'); }); add('After'); }));
await tick();
R.throwUnhandled = `${code(x)} [${names()}] steps ${steps()}`;
ok(R.throwUnhandled === 'Error:nested [] steps 0', `a nested fn that throws, unhandled: the outer fails with its error, all taken back · ${R.throwUnhandled}`);

// c. the same handled with try / catch around await: the outer keeps every change
await reset();
let caught = '';
x = await err(() => sim.app.batch(async () => { add('O'); try { await sim.app.batch(() => { add('N'); throw new Error('nested'); }); } catch (e) { caught = e.message; } add('After'); }));
await tick();
R.throwHandled = `${caught}; ${code(x)} [${names()}] steps ${steps()}`;
ok(R.throwHandled === 'nested; resolved [O,N,After] steps 1', `handled, the outer goes on and keeps every change, the nested fn's too · ${R.throwHandled}`);

// d. the outer's own un-awaited failing call made after it started a nested batch is the outer's (C90 a)
await reset();
let inn = '';
x = await err(() => sim.app.batch(() => { add('O'); sim.app.batch(() => { add('N'); }).then(() => { inn = 'resolved'; }, e => { inn = e.code; }); bad(); add('After'); }));
await tick();
R.outerOwn = `inn ${inn}; ${code(x)} [${names()}]`;
ok(R.outerOwn === 'inn resolved; BAD_ARG []', `the outer's own failing call is never swallowed by a nested batch it started · ${R.outerOwn}`);

// e. both fail: the nested one (handled) and the outer's own (not handled): the outer fails with its own error
await reset();
inn = '';
x = await err(() => sim.app.batch(() => { add('O'); sim.app.batch(() => { sim.assembly.insert({}); }).catch(e => { inn = e.code; }); bad(); }));
await tick();
R.both = `inn ${inn}; ${code(x)} [${names()}]`;
ok(R.both === 'inn WRONG_MODE; BAD_ARG []', `the nested batch carries its own failure, the outer fails with the outer's · ${R.both}`);

// f. three levels, values come out, one step, one undo
await reset();
x = await err(() => sim.app.batch(() => { add('A'); return sim.app.batch(() => { add('B'); return sim.app.batch(async () => { add('C'); await null; return 'deep'; }); }); }));
await tick();
R.three = `${x.ok} [${names()}] steps ${steps()}`;
ok(R.three === 'deep [A,B,C] steps 1', `three levels returning each other's Promise: the innermost value comes out, one step · ${R.three}`);

// g. a nested batch whose own failing call is handled inside it resolves; the outer keeps all
await reset();
x = await err(() => sim.app.batch(() => { add('O'); return sim.app.batch(() => { add('N'); bad().catch(() => { }); return 'v'; }); }));
await tick();
R.handledInside = `${x.ok} [${names()}] steps ${steps()}`;
ok(R.handledInside === 'v [O,N] steps 1', `a failing call handled inside the nested fn: both resolve, one step · ${R.handledInside}`);

// h. a batch started from outside while one works (another client) joins it: one step
await reset();
const p1 = sim.app.batch(async () => { add('P1'); await H.sleep(30); add('P1b'); });
await tick();
const p2 = await err(() => sim.app.batch(() => { add('P2'); return 2; }));
await err(() => p1); await tick();
R.outside = `${p2.ok} [${names()}] steps ${steps()}`;
ok(R.outside === '2 [P1,P2,P1b] steps 1', `a batch started from outside while one works joins it: one step · ${R.outside}`);

// i. after all of this nothing is left open: a fresh batch is its own step, Undo / Redo as usual
await reset();
await sim.app.batch(() => { add('Z'); });
ok(steps() === 1 && names() === 'Z', `a fresh batch after the cases above: one step (${steps()})`);
sim.app.undo(); sim.app.redo(); await tick();
ok(names() === 'Z', `undo / redo of it as usual [${names()}]`);

// ======== S6: a mode switch inside a batch is REFUSED at once
await reset();
x = await err(() => sim.app.batch(() => { add('O'); sim.app.setMode('assembly'); }));
await tick();
R.s6 = `${code(x)} ${sim.app.getMode()} [${names()}]`;
ok(R.s6 === 'REFUSED line []' && /one mode/.test(x.message), `setMode inside a batch: REFUSED before anything switches, the batch fails, all taken back · ${R.s6} · ${x.message}`);
x = await err(() => sim.app.batch(() => { add('O'); try { sim.app.setMode('library'); } catch (e) { R.s6caught = e.code; } add('P'); }));
await tick();
R.s6b = `${R.s6caught} ${code(x)} ${sim.app.getMode()} [${names()}] steps ${steps()}`;
ok(R.s6b === 'REFUSED resolved line [O,P] steps 1', `caught inside fn, the batch goes on in the same mode, one step · ${R.s6b}`);
await reset();
const refused = {};
for (const [k, f] of [['part.open', () => sim.part.open()], ['assembly.open', () => sim.assembly.open()], ['library.edit', () => sim.library.edit()], ['loadDocument(assembly)', () => sim.app.loadDocument({ kind: 'assembly', items: [], mates: [] })]]) {
  let c = '';
  await err(() => sim.app.batch(async () => { try { await f(); c = 'switched'; } catch (e) { c = e.code; } }));
  await tick(); refused[k] = `${c}/${sim.app.getMode()}`;
}
ok(Object.values(refused).every(v => v === 'REFUSED/line'), `part.open, assembly.open, library.edit, loadDocument of another kind inside a batch: REFUSED, still in Layout · ${JSON.stringify(refused)}`);
// allowed: the same mode again, loadDocument of a line in Layout, part.close outside Part (does nothing)
await reset();
x = await err(() => sim.app.batch(async () => { sim.app.setMode('line'); add('Q'); await sim.app.loadDocument({ title: 'B130', items: [], mates: [] }); add('R'); }));
await tick();
R.allowed = `${code(x)} ${sim.app.getMode()} [${names()}] steps ${steps()}`;
ok(R.allowed === 'resolved line [R] steps 1', `setMode to the same mode and loadDocument of a line in Layout are allowed in a batch, one step · ${R.allowed}`);
// a switch from outside while a batch works is REFUSED too; the batch is not disturbed
await reset();
const pb = sim.app.batch(async () => { add('B1'); await H.sleep(30); add('B2'); });
await tick();
const sw = await err(() => sim.app.setMode('assembly'));
await err(() => pb); await tick();
R.outsideSwitch = `${sw.code} ${sim.app.getMode()} [${names()}] steps ${steps()}`;
ok(R.outsideSwitch === 'REFUSED line [B1,B2] steps 1', `setMode from outside while a batch works: REFUSED, the batch ends as one step · ${R.outsideSwitch}`);
// and after the batch the switch works
ok(sim.app.setMode('assembly') === 'assembly' && sim.app.setMode('line') === 'line', 'after the batch, setMode switches as usual');

// ======== C91: an API call that changes the part closes the Modify box first
const box = () => d.querySelector('.dimdlg');
const press = a => box().querySelector(`button[data-a="${a}"]`).dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const v = id => { const r = sim.part.sketch().relations.find(q => q.id === id); return r ? r.value : null; };
let n = 0;
async function setup() {
  if (S.mode !== 'part') { await sim.part.open(); await settle(); }
  if (S.pe.fi >= 0) { await sim.part.exitSketch(); await settle(); }
  S.pe.undo.splice(0, Math.max(0, S.pe.undo.length - 20)); // room below the cap, so steps count
  sim.part.new({ name: 'B130_' + (++n) }); await tick();
  const sk = await sim.part.addSketch({ plane: 'XY', keepOpen: true, entities: [{ type: 'line', a: [0, 0], b: [10, 0] }, { type: 'line', a: [0, 5], b: [8, 5] }], relations: [{ type: 'distance', refs: ['L1'], value: 10 }, { type: 'distance', refs: ['L2'], value: 8 }] });
  await settle();
  return sk.relations.filter(r => r.type === 'distance').map(r => r.id);
}
// a. reads do not close the box
{
  const [d1] = await setup();
  A.editDim(d1); await tick();
  sim.part.get(); sim.part.sketch(); sim.app.state(); sim.describe('part.get');
  ok(!!box(), 'reads (part.get, part.sketch, app.state, describe) leave the box open');
  press('cancel'); await tick(); await settle();
}
// b. nothing tried in the box: the API's change is its own step, the box's dimension untouched
{
  const [d1, d2] = await setup();
  const u1 = S.pe.undo.length;
  A.editDim(d1); await tick();
  box().querySelector('.dimed').value = '15'; // typed only
  sim.part.setDimension(d2, 6); await settle();
  const st = `${!!box()} ${v(d1)},${v(d2)} steps ${S.pe.undo.length - u1}`;
  sim.app.undo(); await settle();
  ok(st === 'false 10,6 steps 1' && `${v(d1)},${v(d2)}` === '10,8', `nothing applied in the box: the API call closes it, the typed 15 is dropped, one step for the API, one undo takes it back · ${st} → ${v(d1)},${v(d2)}`);
}
// c. the box on the same dimension the API sets
{
  const [d1] = await setup();
  A.editDim(d1); await tick();
  box().querySelector('.dimed').value = '12'; press('rebuild'); await tick(); await settle();
  const r = sim.part.setDimension(d1, 20); await settle();
  const st = `${!!box()} ${v(d1)}`;
  sim.app.undo(); await settle(); const a1 = v(d1);
  sim.app.undo(); await settle(); const a2 = v(d1);
  ok(r.value === 20 && st === 'false 20' && a1 === 12 && a2 === 10, `the API sets the box's own dimension: the box closes, 20 stays; undo gives 12 (the box's step), then 10 · ${st}, ${a1}, ${a2}`);
}
// d. the Undo hold of the box ends with it: the history is trimmed after a padded history
{
  const [d1, d2] = await setup();
  const P = S.pe, snap = JSON.stringify(S.part);
  while (P.undo.length < 130) P.undo.push(snap);
  A.editDim(d1); await tick();
  box().querySelector('.dimed').value = '11'; press('rebuild'); await tick(); await settle();
  sim.part.setDimension(d2, 7); await settle();
  ok(!box() && S.pe.undo.length <= 120, `with a padded history the box's hold ends when the API closes it (history ${S.pe.undo.length})`);
}
// e. a Part batch while the box is open: the box closes, the batch is one step of its own
{
  const [d1, d2] = await setup();
  A.editDim(d1); await tick();
  box().querySelector('.dimed').value = '12'; press('rebuild'); await tick(); await settle();
  const u1 = S.pe.undo.length;
  x = await err(() => sim.app.batch(async () => { sim.part.setDimension(d2, 5); sim.part.sketchAdd([{ type: 'circle', c: [30, 30], r: 2 }]); }));
  await settle();
  const st = `${code(x)} box ${!!box()} ${v(d1)},${v(d2)} steps ${S.pe.undo.length - u1}`;
  sim.app.undo(); await settle();
  ok(st === 'resolved box false 12,5 steps 1' && `${v(d1)},${v(d2)}` === '12,8' && sim.part.sketch().entities.length === 2, `a batch while the box is open: the box closes first (12 kept), the batch is one step; one undo takes the batch back · ${st} → ${v(d1)},${v(d2)}`);
}
// f. control: the box alone still works as before (tries = one step, OK keeps, Cancel puts back)
{
  const [d1] = await setup();
  const u1 = S.pe.undo.length;
  A.editDim(d1); await tick();
  box().querySelector('.dimed').value = '12'; press('rebuild'); await tick(); await settle();
  box().querySelector('.dimed').value = '13'; press('rebuild'); await tick(); await settle();
  press('ok'); await tick(); await settle();
  const st = `${v(d1)} steps ${S.pe.undo.length - u1}`;
  A.editDim(d1); await tick();
  box().querySelector('.dimed').value = '30'; press('rebuild'); await tick(); await settle();
  press('cancel'); await tick(); await settle();
  ok(st === '13 steps 1' && v(d1) === 13 && S.pe.undo.length - u1 === 1, `control: the box's tries are one step, OK keeps 13, Cancel puts back (${st}, then ${v(d1)})`);
  await sim.part.exitSketch(); await settle();
  // S6 in Part: part.close inside a Part batch is REFUSED, the part stays open
  let pc = '';
  x = await err(() => sim.app.batch(async () => { try { sim.part.close(); pc = 'closed'; } catch (e) { pc = e.code; } }));
  await settle();
  ok(pc === 'REFUSED' && sim.app.getMode() === 'part' && code(x) === 'resolved', `S6: sim.part.close inside a Part batch is REFUSED, still in Part (${pc}, ${sim.app.getMode()})`);
  sim.part.close(); await tick();
}
H.log(JSON.stringify(R));
H.end();
