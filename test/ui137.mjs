// Agent B round 14 — fixes for C's round-14 bugs:
// C100: the count of open batches belongs to the outermost batch (batchQ.epoch): when it ends for any reason (it worked,
//       it failed, Stop, TIMEOUT) the count is 0 again, a nested batch whose fn still waits (for good) rejects with the
//       stop's code then and changes nothing in the count later, and the next batch is a full outermost batch (hold,
//       bar, Stop, time limit, 'batch' events, roll-back);
// C101: the Storage dialog's Export Library and the "Browser storage is full" dialog's Export Library pass the guard;
// C102: null for an optional argument (a positional one or a field of opts) is taken as left out, never INTERNAL;
// C103: a held select drawn with no option marked selected shows its first option again.
import { asmHarness } from './lib/asm-harness.mjs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const H = await asmHarness({ env: null, setup(w) { w.HTMLCanvasElement.prototype.toDataURL = function (t) { return `data:${t || 'image/png'};base64,` + 'A'.repeat(300); }; } });
const { ok, w, d } = H, sim = w.sim;
const tick = (ms = 20) => H.sleep(ms);
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
const code = x => x && x.code || (x instanceof w.Error || x instanceof Error ? 'Error:' + x.message : 'resolved');
const names = () => sim.line.list().map(i => i.name).join(',');
const add = n => sim.line.add({ preset: 'box', name: n });
const click = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
const change = (el, v) => { el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
const bev = []; sim.app.on('batch', e => bev.push(e));
const toasts = []; sim.app.on('toast', t => toasts.push(String(t.text)));
const HOLD = /An agent is making changes/;
const key = (k, o = {}, el = d.body) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));
let trap = false; d.addEventListener('keydown', e => { if (trap) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
const holds = () => { const n = toasts.length; trap = true; try { key('y', { ctrlKey: true }); } finally { trap = false; } return toasts.slice(n).some(t => HOLD.test(t)); };
const barOn = () => !d.querySelector('#agentBar').hidden;
const stopBtn = () => d.querySelector('#agentStop');
const free = () => !holds() && sim.app.state().batch === false && !barOn();
const anchors = []; d.addEventListener('click', e => { if (e.target.tagName === 'A' && e.target.hasAttribute('download')) anchors.push(e.target.download); }, true);

// A full outermost batch: it holds the person's edits, shows the bar after 250 ms, state().batch is true, one 'batch'
// start and one end, and a failure takes its change back. stop: 'stop' presses Stop, 'timeout' gives it 0.3 s.
async function full(stop) {
  const e0 = bev.length, n0 = names();
  let st = null, held = null, bar = null;
  const body = async () => {
    add('Probe'); await tick(350); st = sim.app.state().batch; held = holds(); bar = barOn();
    if (stop) await new Promise(() => { });
    throw new Error('probe');
  };
  let x;
  if (stop === 'stop') { const p = sim.app.batch(body); p.catch(() => { }); await tick(400); click(stopBtn()); x = await err(() => p); }
  else x = await err(() => sim.app.batch(body, stop === 'timeout' ? { timeout: 0.8 } : undefined));
  await tick(30);
  const back = names() === n0, ev = bev.slice(e0);
  if (!back) { sim.app.undo(); await tick(); }
  const want = stop === 'stop' ? 'ABORTED' : stop === 'timeout' ? 'TIMEOUT' : 'Error:probe';
  const r = { x: code(x), back, st, held, bar, ev: ev.map(e => e.state + (e.code ? ':' + e.code : '')).join(' '), free: free() };
  r.ok = r.x === want && back && st === true && held === true && r.bar === true && ev.length === 2 && ev[0].state === 'start' && ev[1].state === 'end' && ev[1].ok === false && r.free;
  return r;
}

sim.app.new(); await tick();
add('Mine'); await tick();
const un0 = unhandled.length;

// ================= C100
// 1. C's repro: TIMEOUT while a nested batch waits for good, then a batch that adds and fails
{
  const t0 = Date.now();
  let nx = null;
  const x = await err(() => sim.app.batch(async () => { add('Outer'); await sim.app.batch(async () => { add('Nested'); await new Promise(() => { }); }).catch(e => { nx = e; throw e; }); }, { timeout: 0.5 }));
  const dt = Date.now() - t0;
  await tick(50);
  ok(code(x) === 'TIMEOUT' && names() === 'Mine' && code(nx) === 'TIMEOUT' && free(), `C100 TIMEOUT with a nested batch waiting for good: TIMEOUT, all taken back, the nested Promise rejects TIMEOUT when the outermost ends, the app is free · ${code(x)} ${code(nx)} ${names()} ${dt} ms`);
  const y = await err(() => sim.app.batch(async () => { add('Keep?'); throw new Error('x'); }));
  ok(code(y) === 'Error:x' && names() === 'Mine', `C100 the repro: the next batch that adds and fails takes its change back · ${code(y)} ${names()}`);
  if (/Keep\?/.test(names())) { sim.app.undo(); await tick(); }
  for (const s of [null, 'stop', 'timeout']) {
    const r = await full(s);
    ok(r.ok, `C100 after it, a full outermost batch (${s || 'fails'}): hold, bar, state().batch, 'batch' start / end, taken back · ${JSON.stringify(r)}`);
  }
}

// 2. Stop with several nested batches waiting for good: two siblings and one two levels deep
{
  const nes = [];
  const p = sim.app.batch(async () => {
    add('O');
    const a = sim.app.batch(async () => { add('N1'); await new Promise(() => { }); }); a.catch(e => nes.push('a ' + code(e)));
    const b = sim.app.batch(async () => { add('N2'); await sim.app.batch(async () => { add('N3'); await new Promise(() => { }); }).catch(e => { nes.push('deep ' + code(e)); throw e; }); }); b.catch(e => nes.push('b ' + code(e)));
    await Promise.all([a, b]);
  });
  let x = null; p.catch(e => { x = e; });
  await tick(400); const st = sim.app.state().batch;
  click(stopBtn());
  const t0 = Date.now(); await H.until(() => x, 15000);
  const dt = Date.now() - t0; await tick(50);
  ok(st === true && code(x) === 'ABORTED' && names() === 'Mine' && free(), `C100 Stop with three nested batches waiting for good: ABORTED, all taken back, the app is free · ${code(x)} ${names()} after ${dt} ms`);
  ok(nes.length === 3 && nes.every(s => /ABORTED$/.test(s)), `C100 every nested Promise rejects ABORTED once the outermost has ended · ${nes.join(' | ')}`);
  const r = await full(null), r2 = await full('stop'), r3 = await full('timeout');
  ok(r.ok && r2.ok && r3.ok, `C100 after it, full outermost batches (fails, Stop, TIMEOUT) · ${JSON.stringify([r, r2, r3])}`);
  // a nested batch that joins a batch working normally still works as before
  const v = await sim.app.batch(async () => { add('P1'); const n = await sim.app.batch(async () => { add('P2'); await tick(30); return 7; }); return n + 1; });
  ok(v === 8 && /P1,P2/.test(names()) && sim.app.state().batch === false, `a nested batch inside a batch that works: its value, both kept · ${v} ${names()}`);
  sim.app.undo(); await tick();
  ok(names() === 'Mine', `one undo takes both back · ${names()}`);
}

// 3. A stale nested fn released while a new batch works: the new batch's count is untouched (it stays one batch,
//    nested batches still join it, it still takes everything back)
{
  let rel; const gate = new Promise(r => { rel = r; });
  const x = await err(() => sim.app.batch(async () => { await sim.app.batch(async () => { await gate; }); }, { timeout: 0.4 }));
  ok(code(x) === 'TIMEOUT', `a batch whose nested fn waits on a gate: TIMEOUT · ${code(x)}`);
  const e0 = bev.length;
  let st1 = null, st2 = null, held = null, nested = null;
  const y = await err(() => sim.app.batch(async () => {
    add('New1'); rel(); await tick(50);  // the stale nested fn wakes up and returns
    st1 = sim.app.state().batch;
    nested = await sim.app.batch(async () => { add('New2'); return 'n'; });
    st2 = sim.app.state().batch; held = holds();
    throw new Error('late');
  }));
  await tick(30);
  const ev = bev.slice(e0);
  ok(code(y) === 'Error:late' && names() === 'Mine' && st1 === true && st2 === true && held === true && nested === 'n' && ev.length === 2 && free(), `C100 a stale nested fn that returns while a new batch works changes nothing in its count: still one transaction, all taken back · ${code(y)} ${names()} ${st1} ${st2} ${held} ${nested} ${ev.length}`);
  const r = await full('timeout');
  ok(r.ok, `and the batch after it is full · ${JSON.stringify(r)}`);
}

// 4. A batch that works, and one that fails, with no nesting: the count is back to 0 (no batch left open)
{
  await sim.app.batch(() => { add('W'); }); await tick();
  ok(sim.app.state().batch === false && /W/.test(names()), `a batch that works ends with state().batch false · ${names()}`);
  sim.app.undo(); await tick();
  const r = await full(null);
  ok(r.ok, `then a full batch · ${JSON.stringify(r)}`);
  ok(unhandled.length === un0, `no unhandled rejection from any of these · ${unhandled.slice(un0)}`);
}

// ================= C101: the Export Library buttons of the Storage dialog and the "storage is full" dialog
{
  const libT = d.querySelector('#bLib'); if (libT && d.querySelector('#lStorage') && d.querySelector('#lStorage').offsetParent === null) click(libT);
  let rel; const gate = new Promise(r => { rel = r; });
  const p = sim.app.batch(async () => { add('X1'); await gate; });
  await tick(300);
  const a0 = anchors.length, t0 = toasts.length;
  click(d.querySelector('#lStorage')); await tick(400);
  const b = [...d.querySelectorAll('#mbox .mf button')].find(x => /Export Library/.test(x.textContent));
  ok(!!b && b.hasAttribute('data-safe'), `C101 the Storage dialog's Export Library is marked safe · ${b && b.outerHTML}`);
  if (b) click(b); await tick(400);
  const got = anchors.slice(a0), heldT = toasts.slice(t0).some(t => HOLD.test(t));
  ok(got.includes('components.json') && !heldT, `C101 Storage → Export Library while a batch works: components.json downloaded, no hold toast · ${got} ${toasts.slice(t0).join(' | ')}`);
  const close = [...d.querySelectorAll('#mbox .mf button')].find(x => /Close/.test(x.textContent)); if (close) click(close);
  rel(); await p; await tick(); sim.app.undo(); await tick();
  // the "Browser storage is full" dialog: the browser refuses a save once
  const P = w.Storage.prototype, set0 = P.setItem;
  P.setItem = function () { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; };
  try { add('Full'); await tick(600); } finally { P.setItem = set0; }
  const mh = d.querySelector('#mbox .mh');
  const b2 = [...d.querySelectorAll('#mbox .mf button')].find(x => /Export Library/.test(x.textContent));
  H.log('storage full dialog', mh && mh.textContent, !!b2);
  ok(!!b2 && b2.hasAttribute('data-safe'), `C101 the "Browser storage is full" dialog's Export Library is marked safe · ${mh && mh.textContent} ${b2 && b2.outerHTML}`);
  if (b2) {
    let rel2; const gate2 = new Promise(r => { rel2 = r; });
    const p2 = sim.app.batch(async () => { await gate2; });
    await tick(300);
    const a1 = anchors.length, t1 = toasts.length;
    click(b2); await tick(400);
    ok(anchors.slice(a1).includes('components.json') && !toasts.slice(t1).some(t => HOLD.test(t)), `C101 its Export Library while a batch works downloads · ${anchors.slice(a1)} ${toasts.slice(t1).join(' | ')}`);
    rel2(); await p2; await tick();
  }
  const c2 = [...d.querySelectorAll('#mbox .mf button')].find(x => /Close/.test(x.textContent)); if (c2) click(c2);
  sim.app.undo(); await tick();
  ok(names() === 'Mine', `back to the start · ${names()}`);
}

// ================= C102: null for an optional argument is left out
{
  const id = sim.line.list()[0].id;
  const calls = [
    ['app.batch(fn, null)', () => sim.app.batch(() => 1, null), () => sim.app.batch(() => 1)],
    ['app.batch(fn, { timeout: null })', () => sim.app.batch(() => 2, { timeout: null }), () => sim.app.batch(() => 2)],
    ['line.list(null)', () => sim.line.list(null), () => sim.line.list()],
    ['mates.list(null)', () => sim.mates.list(null), () => sim.mates.list()],
    ['mates.dof(null)', () => sim.mates.dof(null), () => sim.mates.dof()],
    ['run.poses(null)', () => sim.run.poses(null), () => sim.run.poses()],
    ['run.events(null)', () => sim.run.events(null), () => sim.run.events()],
    ['run.exportCsv(null)', () => sim.run.exportCsv(null), () => sim.run.exportCsv()],
    ['view.screenshot(null)', () => sim.view.screenshot(null), () => sim.view.screenshot()],
    ['library.list(null)', () => sim.library.list(null), () => sim.library.list()],
    ['library.export(null)', () => sim.library.export(null), () => sim.library.export()],
    ['app.select(null)', () => sim.app.select(null), () => sim.app.select()],
  ];
  const bad = [];
  for (const [n, a, b] of calls) {
    const x = await err(a), y = await err(b);
    const same = code(x) === code(y) && (code(x) !== 'resolved' || JSON.stringify(x.ok) === JSON.stringify(y.ok) || n.includes('screenshot') || n.includes('export'));
    if (code(x) === 'INTERNAL' || !same) bad.push(`${n}: ${code(x)} ${x && x.message || ''} vs ${code(y)}`);
  }
  ok(!bad.length, `C102 ${calls.length} calls with null for an optional argument act as with it left out, none INTERNAL · ${bad.join(' | ')}`);
  // a generic sweep: every function whose arguments are all optional and that only reads, called with null for each
  const READ = /^(list|get|state|version|dof|poses|events|stats|status|last|sketch|topics|types|rules|presets|catalog|subassemblies|bom|interference|camera|summary)$/;
  const all = sim.describe().filter(f => (f.params || []).filter(p => !p.name.includes('.')).every(p => !p.required) && READ.test(f.name.split('.').pop()));
  const bad2 = [];
  for (const f of all) {
    const fn = f.name.split('.').slice(1).reduce((o, k) => o && o[k], sim); if (typeof fn !== 'function') continue;
    const n = (f.params || []).filter(p => !p.name.includes('.')).length; if (!n) continue;
    const x = await err(() => fn(...Array(n).fill(null)));
    if (code(x) === 'INTERNAL' || code(x) === 'BAD_ARG') bad2.push(`${f.name}: ${code(x)} ${x.message}`);
  }
  H.log('sweep', all.length, 'functions');
  ok(all.length >= 5 && !bad2.length, `C102 sweep: ${all.length} reading functions with every optional argument null, none INTERNAL or BAD_ARG · ${bad2.join(' | ')}`);
  // a field of a patch keeps its null (the handler decides): line.update with a null field is not INTERNAL
  const z = await err(() => sim.line.update(id, { name: null }));
  ok(code(z) !== 'INTERNAL', `a null field of a patch is not INTERNAL · ${code(z)} ${z && z.message || ''}`);
  // a required argument given as null is still BAD_ARG
  const q = await err(() => sim.line.get(null));
  ok(code(q) === 'BAD_ARG', `a required argument given as null is still BAD_ARG · ${code(q)}`);
}

// ================= C103: a held select drawn with no option marked selected
{
  const mine = sim.line.list().find(i => i.name === 'Mine');
  add('Host'); await tick();
  sim.app.select(mine.id); await tick();
  let rel; const gate = new Promise(r => { rel = r; });
  const p = sim.app.batch(async () => { add('E1'); await gate; });
  await tick(50);
  const sel = d.querySelector('#pane select');
  const noSel = sel && ![...sel.options].some(o => o.defaultSelected);
  const s0 = sel && sel.value;
  let r = null;
  if (sel) { const o = [...sel.options].find(x => x.value !== sel.value); if (o) { change(sel, o.value); r = sel.value; } }
  H.log('select', sel && sel.getAttribute('data-k'), 'no option selected:', noSel, s0, '→', r);
  ok(!!sel && r === s0, `C103 a held Properties select shows its value again (${s0} → ${r}; drawn with no option selected: ${noSel})`);
  rel(); await p; await tick();
  const m2 = w.__app.S.doc.items.find(i => i.name === 'Mine');
  const selAfter = d.querySelector('#pane select');
  ok(!m2.parent && !m2.on && (!selAfter || selAfter.value === s0), `C103 after the batch the document and the select agree (Ground) · ${JSON.stringify({ parent: m2.parent, on: m2.on })} ${selAfter && selAfter.value}`);
  sim.app.undo(); await tick(); sim.app.undo(); await tick();
  ok(names() === 'Mine', `back to the start · ${names()}`);
}

// ================= S7, S8: the docs
{
  const b = sim.describe('app.batch')[0];
  ok(/up to 10 s/.test(b.summary) && /function of your own/i.test(b.summary + b.params[0].desc), `S7 / S8 describe('app.batch') says to pass a function of your own and that the rejection can take up to 10 s`);
}
H.end();
