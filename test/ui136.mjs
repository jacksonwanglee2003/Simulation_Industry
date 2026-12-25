// Agent C round 14 — C100: a nested batch whose fn is still working when the outermost batch is stopped (Stop, its
// time limit) keeps the app's count of open batches (app.js `batching`) up after the outermost batch has ended. Until
// that nested fn settles (for good, when it waits for something that never comes, the very case C97 is about), every
// new sim.app.batch is taken as a nested one: no transaction (a failure takes nothing back), no hold of the person's
// edits, no "Agent working…" bar, no 'batch' events, state().batch false, no time limit, no Stop.
// Part 1: the nested fn settles 15 s after it started (past the 10 s grace: a window); part 2: it never settles (for good).
import { asmHarness } from './lib/asm-harness.mjs';

const H = await asmHarness({ env: null });
const { ok, w, d } = H, sim = w.sim;
const tick = (ms = 20) => H.sleep(ms);
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
const code = x => x && x.code || (x instanceof w.Error || x instanceof Error ? 'Error:' + x.message : 'resolved');
const names = () => sim.line.list().map(i => i.name).join(',');
const add = n => sim.line.add({ preset: 'box', name: n });
const click = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
const bev = []; sim.app.on('batch', e => bev.push(e));
const toasts = []; sim.app.on('toast', t => toasts.push(String(t.text)));
const HOLD = /An agent is making changes/;
const key = (k, o = {}, el = d.body) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));
let trap = false; d.addEventListener('keydown', e => { if (trap) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
const holds = () => { const n = toasts.length; trap = true; try { key('y', { ctrlKey: true }); } finally { trap = false; } return toasts.slice(n).some(t => HOLD.test(t)); };

// what a well-behaved agent sees on its next batch: a failure must take everything back, the person's edits are held,
// state().batch is true, 'batch' start / end come
async function probe() {
  const e0 = bev.length, n0 = names();
  let st = null, held = null;
  const x = await err(() => sim.app.batch(async () => { add('Probe'); await tick(30); st = sim.app.state().batch; held = holds(); throw new Error('probe'); }));
  const back = names() === n0;
  if (!back) { sim.app.undo(); await tick(); }
  return { x: code(x), back, st, held, ev: bev.slice(e0).length, ok: code(x) === 'Error:probe' && back && st === true && held === true && bev.slice(e0).length === 2 };
}

sim.app.new(); await tick();
add('Mine'); await tick();
const p0 = await probe();
ok(p0.ok, `before: a failing batch takes its change back, holds the person's edits, state().batch true, two 'batch' events · ${JSON.stringify(p0)}`);

// ---- part 1: Stop while a nested batch waits 15 s (longer than the 10 s grace)
{
  const p = sim.app.batch(async () => { add('Outer'); await sim.app.batch(async () => { add('Nested'); await tick(15000); }); });
  let x = null; p.catch(e => { x = e; });
  await tick(300); click(d.querySelector('#agentStop'));
  const t0 = Date.now(); await H.until(() => x, 20000);
  H.log('outer settled after', Date.now() - t0, 'ms', code(x));
  await tick(50);
  const p1 = await probe();
  H.log('right after the stop', JSON.stringify(p1));
  ok(code(x) === 'ABORTED' && names() === 'Mine' && p1.ok, `C100 right after a Stop that left a nested batch working, the next batch is a transaction again (a failure takes its change back, edits held, state().batch true, 'batch' events) · ${code(x)} ${JSON.stringify(p1)}`);
  await tick(Math.max(0, 15500 - (Date.now() - t0) - 300));
  const p2 = await probe();
  ok(p2.ok, `once the nested fn has settled, batches are transactions again · ${JSON.stringify(p2)}`);
  ok(names() === 'Mine', `the document: ${names()}`);
}

// ---- part 2: TIMEOUT while a nested batch waits for good (the C97 case one level down; a nested fn that waits for a
// 'change' event instead is released by the next change anyone makes, which ends the window)
{
  const x = await err(() => sim.app.batch(async () => { add('Outer2'); await sim.app.batch(async () => { add('Nested2'); await new Promise(() => { }); }); }, { timeout: 0.5 }));
  await tick(50);
  const p3 = await probe();
  ok(code(x) === 'TIMEOUT' && names() === 'Mine' && p3.ok, `C100 after a TIMEOUT that left a nested batch waiting for good, the next batch is a transaction · ${code(x)} ${JSON.stringify(p3)}`);
  // and it stays so: a later batch that fails after one good call
  await tick(1000);
  const n0 = names();
  const y = await err(() => sim.app.batch(async () => { add('Keep?'); await tick(10); sim.line.update('nope', { name: 'x' }); }));
  const kept = names() !== n0;
  ok(!kept, `C100 a later batch that fails keeps nothing (${code(y)}; document ${names()})`);
  if (kept) { sim.app.undo(); await tick(); }
  // a batch's time limit and Stop still work
  const z = await err(() => Promise.race([sim.app.batch(async () => { await new Promise(() => { }); }, { timeout: 0.3 }), H.sleep(3000).then(() => 'still pending after 3 s')]));
  ok(code(z) === 'TIMEOUT', `C100 a later batch that never settles still gets its time limit (0.3 s) · ${code(z)} ${z && z.ok || ''}`);
}
H.end();
