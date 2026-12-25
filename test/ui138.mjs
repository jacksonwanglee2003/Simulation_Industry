// Agent C round 15 — B's round-14 fixes checked with variations:
// C100: the outermost batch owns the batch count: after any end (success, failure, Stop, TIMEOUT), with nested batches
//       waiting for good at several depths, started from fn or from a timer, handled or not, the next batch is a full
//       outermost batch; a stale nested fn that later calls the API makes ordinary calls or a full batch of its own;
//       a sim.app.batch made in the stop window; the Undo cap is not held for good; no unhandled rejections;
// C101: the Storage dialog: Export Library passes, Clean up stays held;
// C102: null for an optional argument across every function sim.describe() lists (positional and opts fields): the
//       same outcome as with it left out; a required argument given as null is BAD_ARG for every function; patch and
//       rule fields keep null (never INTERNAL, the document stays sound); app.select(null) still clears;
// C103: every select the guard holds (Layout Properties, Line Logic, Library motion, Part PropertyManager), changed
//       with and without focus first: it shows the document's value again and the document is unchanged;
// S7 / S8: CONVENTIONS, docs/API.md, Help and README carry the new text.
import fs from 'fs';
import { asmHarness } from './lib/asm-harness.mjs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const H = await asmHarness({ env: null, setup(w) { w.HTMLCanvasElement.prototype.toDataURL = function (t) { return `data:${t || 'image/png'};base64,` + 'A'.repeat(300); }; } });
const { ok, w, d } = H, sim = w.sim, S = H.S;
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
const barOn = () => !d.querySelector('#agentBar').hidden;
const stopBtn = () => d.querySelector('#agentStop');
const free = () => !holds() && sim.app.state().batch === false && !barOn();
const forever = () => new Promise(() => { });

// A full outermost batch (as ui137): hold, bar after 250 ms, state().batch, one 'batch' start and end, taken back.
async function full(stop) {
  const e0 = bev.length, n0 = names();
  let st = null, held = null, bar = null;
  const body = async () => {
    add('Probe'); await tick(350); st = sim.app.state().batch; held = holds(); bar = barOn();
    if (stop) await forever();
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
// a short full check: a batch that adds and fails is taken back, and state().batch is true inside
async function quickFull() {
  const n0 = names(); let st = null;
  const x = await err(() => sim.app.batch(async () => { add('QF'); st = sim.app.state().batch; await tick(5); throw new Error('qf'); }));
  const okk = code(x) === 'Error:qf' && names() === n0 && st === true && sim.app.state().batch === false;
  if (names() !== n0) { sim.app.undo(); await tick(); }
  return okk;
}

sim.app.new(); await tick();
add('Mine'); await tick();
const un0 = unhandled.length;

// ======================================================================= C100
// 1. TIMEOUT with nested batches waiting for good three levels deep
{
  const nes = [];
  const t0 = Date.now();
  const x = await err(() => sim.app.batch(async () => {
    add('L0');
    await sim.app.batch(async () => {
      add('L1');
      await sim.app.batch(async () => {
        add('L2');
        await sim.app.batch(async () => { add('L3'); await forever(); }).catch(e => { nes.push('3 ' + code(e)); throw e; });
      }).catch(e => { nes.push('2 ' + code(e)); throw e; });
    }).catch(e => { nes.push('1 ' + code(e)); throw e; });
  }, { timeout: 0.5 }));
  const dt = Date.now() - t0; await tick(50);
  ok(code(x) === 'TIMEOUT' && names() === 'Mine' && free(), `C100 TIMEOUT with nested batches waiting for good three levels deep: TIMEOUT, all taken back, free · ${code(x)} ${names()} ${dt} ms`);
  ok(nes.length === 3 && nes.every(s => / TIMEOUT$/.test(s)), `C100 each of the three nested Promises rejects TIMEOUT · ${nes.join(' | ')}`);
  const r = await full(null), r2 = await full('stop');
  ok(r.ok && r2.ok, `C100 after it, full outermost batches (fails, Stop) · ${JSON.stringify([r, r2])}`);
}

// 2. A nested batch started from a timer (not from fn) that waits for good; Stop
{
  let nx = null, started = false;
  const p = sim.app.batch(async ({ signal }) => {
    add('T0');
    setTimeout(() => { started = true; sim.app.batch(async () => { add('T1'); await forever(); }).catch(e => { nx = e; }); }, 30);
    while (!signal.aborted) await tick(50);
  });
  let x = null; p.catch(e => { x = e; });
  await tick(400); const st = sim.app.state().batch;
  click(stopBtn());
  await H.until(() => x, 15000); await tick(50);
  ok(started && st === true && code(x) === 'ABORTED' && code(nx) === 'ABORTED' && names() === 'Mine' && free(), `C100 a nested batch started from a timer and waiting for good, then Stop: both ABORTED, all taken back, free · ${code(x)} ${code(nx)} ${names()}`);
  ok(await quickFull(), 'C100 and the next batch is a full one');
}

// 3. fn leaves a nested batch unhandled and un-awaited, and itself waits for good (it ignores its signal); Stop
{
  const p = sim.app.batch(async () => { add('U0'); sim.app.batch(async () => { add('U1'); await forever(); }); await forever(); });
  let x = null; p.catch(e => { x = e; });
  await tick(400); click(stopBtn());
  await H.until(() => x, 15000); await tick(100);
  ok(code(x) === 'ABORTED' && names() === 'Mine' && free(), `C100 a nested batch left unhandled, fn ignores its signal, Stop: ABORTED, taken back, free · ${code(x)} ${names()}`);
  const r = await full('timeout');
  ok(r.ok, `C100 after it, a full batch stopped by its time limit · ${JSON.stringify(r)}`);
}

// 4. fn throws while a nested batch it started (and handled) still waits for good: the outer waits for that call and
//    ends with TIMEOUT; the next batch is full
{
  let nx = null;
  const x = await err(() => sim.app.batch(() => {
    add('F0');
    sim.app.batch(async () => { add('F1'); await forever(); }).catch(e => { nx = e; });
    throw new Error('sync');
  }, { timeout: 0.5 }));
  await tick(50);
  ok(code(x) === 'TIMEOUT' && code(nx) === 'TIMEOUT' && names() === 'Mine' && free(), `C100 fn throws with a handled nested batch waiting for good: TIMEOUT (the batch waits for its calls), the nested TIMEOUT, taken back · ${code(x)} ${code(nx)} ${names()}`);
  ok(await quickFull(), 'C100 and the next batch is a full one');
}

// 5. A stale nested fn wakes up after the outermost ended and calls the API with no batch working: its sim.app.batch
//    is a full outermost batch of its own, and an ordinary call is one Undo step
{
  let rel; const gate = new Promise(r => { rel = r; });
  const late = { st: null, ev: 0, x: null, added: null };
  const x = await err(() => sim.app.batch(async () => {
    await sim.app.batch(async () => {
      await gate;
      // the outermost has ended: this is a batch of its own
      const e0 = bev.length;
      late.x = await err(() => sim.app.batch(async () => { add('Stale'); late.st = sim.app.state().batch; throw new Error('stale'); }));
      late.ev = bev.slice(e0).map(e => e.state).join(' ');
      late.added = sim.line.add({ preset: 'box', name: 'Plain' }).name;
    }).catch(() => { });
  }, { timeout: 0.4 }));
  ok(code(x) === 'TIMEOUT' && free(), `a batch whose nested fn waits on a gate: TIMEOUT · ${code(x)}`);
  const u0 = sim.app.state().undo;
  rel(); await H.until(() => late.added, 3000); await tick(50);
  ok(code(late.x) === 'Error:stale' && late.st === true && late.ev === 'start end' && !/Stale/.test(names()), `C100 the stale fn's own sim.app.batch is a full outermost batch: state().batch true, 'batch' start / end, taken back when it fails · ${JSON.stringify(late)} ${names()}`);
  ok(late.added === 'Plain' && sim.app.state().undo === u0 + 1 && sim.app.state().batch === false, `C100 the stale fn's ordinary call is one Undo step, no batch left open · ${late.added} ${u0} → ${sim.app.state().undo}`);
  sim.app.undo(); await tick();
  ok(names() === 'Mine' && await quickFull(), `back to the start, and the next batch is full · ${names()}`);
}

// 6. sim.app.batch called from outside in the stop window (Stop pressed, the batch still giving its calls time to
//    settle): it is refused, its fn never runs; afterwards everything is free and the next batch is full
{
  let ran = false, y = null;
  const p = sim.app.batch(async () => { add('W0'); await sim.app.batch(async () => { await forever(); }).catch(() => { }); });
  let x = null; p.catch(e => { x = e; });
  await tick(400); click(stopBtn()); await tick(100);
  const inWindow = !x;
  y = await err(() => sim.app.batch(() => { ran = true; add('Window'); }));
  await H.until(() => x, 15000); await tick(50);
  ok(inWindow && code(x) === 'ABORTED' && code(y) !== 'resolved' && !ran && !/Window/.test(names()) && names() === 'Mine' && free(), `C100 a sim.app.batch made in the stop window is refused and its fn does not run · window ${inWindow}, ${code(y)} ${y && y.message || ''}, ran ${ran}, ${code(x)} ${names()}`);
  ok(await quickFull(), 'C100 and the next batch is a full one');
}

// 7. The epoch never leaves the count up: after all this, a nested batch inside a full batch still joins it, and a
//    batch that works ends with state().batch false; batchQ (when the app shows it) has n 0
{
  const v = await sim.app.batch(async () => { add('P1'); const n = await sim.app.batch(async () => { add('P2'); return 2; }); return n + 1; });
  ok(v === 3 && /P1,P2/.test(names()) && sim.app.state().batch === false, `a nested batch inside a full batch: its value, both kept · ${v} ${names()}`);
  sim.app.undo(); await tick();
  ok(names() === 'Mine', `one undo takes both back · ${names()}`);
  const starts = bev.filter(e => e.state === 'start').length, ends = bev.filter(e => e.state === 'end').length;
  ok(starts === ends, `C100 every 'batch' start has its end, no event from a stale nested batch · ${starts} / ${ends}`);
}

// 8. The Undo cap is not held for good by a nested batch that waited for good (its hold ends when the outermost ends)
{
  const id = sim.line.list()[0].id;
  for (let i = 0; i < 130; i++) sim.line.update(id, { pos: [i, 0, 0] });
  await tick();
  const u = sim.app.state().undo;
  ok(u <= 120, `C100 after the stopped batches with nested fns waiting for good, the Undo history is capped at 120 again · ${u}`);
  // back to a known start
  sim.app.new(); await tick(); add('Mine'); await tick();
}
ok(unhandled.length === un0, `C100 no unhandled rejection from any of these · ${unhandled.slice(un0)}`);

// C104 (new, LOW): a client that starts its batch from a 'batch' end handler (the documented way to take turns) does so
// while that 'end' is still being delivered: listeners after it get the new batch's 'start' before the old batch's
// 'end', so a client that follows the events alone last saw 'end' while a batch works
{
  let p2 = null, started = false;
  const c1 = e => { if (e.state === 'end' && !started) { started = true; p2 = sim.app.batch(async () => { add('C2'); await tick(300); }); p2.catch(() => { }); } };
  sim.app.on('batch', c1);
  const seen3 = []; const c3 = e => seen3.push(e.state);
  sim.app.on('batch', c3);
  await sim.app.batch(async () => { add('C1'); await tick(50); });
  const mid = seen3.slice(), st = sim.app.state().batch;
  await p2; await tick();
  sim.app.off('batch', c1); sim.app.off('batch', c3);
  ok(st === true && mid.join(' ') === 'start end start', `C104 'batch' events reach every listener in order when a client starts its batch from an 'end' handler: a later listener sees start, end, start while the second batch works · saw ${mid.join(' ')} (state().batch ${st}), then ${seen3.join(' ')}`);
  sim.app.undo(); await tick(); sim.app.undo(); await tick();
  ok(names() === 'Mine', `back to the start · ${names()}`);
}

// ======================================================================= C101
{
  if (d.querySelector('#lStorage') && d.querySelector('#lStorage').offsetParent === null && d.querySelector('#bLib')) click(d.querySelector('#bLib'));
  let rel; const gate = new Promise(r => { rel = r; });
  const p = sim.app.batch(async () => { add('X1'); await gate; });
  await tick(300);
  click(d.querySelector('#lStorage')); await tick(400);
  const bs = [...d.querySelectorAll('#mbox .mf button')];
  const clean = bs.find(x => /Clean up/.test(x.textContent));
  const t0 = toasts.length;
  if (clean) click(clean); await tick(200);
  ok(!!clean && !clean.hasAttribute('data-safe') && toasts.slice(t0).some(t => HOLD.test(t)) && !toasts.slice(t0).some(t => /unused part file/i.test(t)), `C101 the Storage dialog's "Clean up unused part files" (it deletes) stays held while a batch works · ${toasts.slice(t0).join(' | ')}`);
  const close = [...d.querySelectorAll('#mbox .mf button')].find(x => /Close/.test(x.textContent)); if (close) click(close);
  rel(); await p; await tick(); sim.app.undo(); await tick();
  ok(names() === 'Mine', `back to the start · ${names()}`);
}

// ======================================================================= C102
const all = sim.describe();
const posOf = f => (f.params || []).filter(p => !p.name.includes('.'));
const subsOf = (f, p) => (f.params || []).filter(q => q.name.startsWith(p.name + '.'));
// 1. a required argument given as null: BAD_ARG "... is required" for every function, nothing runs
{
  const dummy = t => /\[\]$/.test(t) ? [] : /^object|object/.test(t) ? {} : /function/.test(t) ? () => 1 : /number/.test(t) ? 1 : /boolean/.test(t) ? true : 'x';
  const bad = []; let n = 0;
  const doc0 = JSON.stringify(sim.app.getDocument());
  for (const f of all) {
    const fn = f.name.split('.').slice(1).reduce((o, k) => o && o[k], sim); if (typeof fn !== 'function') continue;
    const ps = posOf(f);
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i]; if (!p.required) continue;
      n++;
      const args = ps.map((q, j) => j === i ? null : q.required ? dummy(q.type) : undefined);
      let x; try { x = fn(...args); } catch (e) { x = e; }
      if (x && typeof x.then === 'function') x = await err(() => x); // an async function rejects
      if (code(x) !== 'BAD_ARG' || !/is required/.test(x.message)) bad.push(`${f.name}(${p.name}=null): ${code(x)} ${x && x.message || ''}`);
    }
  }
  await tick(50);
  ok(n >= 90 && !bad.length && JSON.stringify(sim.app.getDocument()) === doc0 && sim.app.getMode() === 'line', `C102 every required argument of every function (${n}) given as null is BAD_ARG "is required", nothing changes · ${bad.slice(0, 6).join(' | ')}`);
}

// 2. null for every optional positional argument and every optional field of opts, against the same call with them
//    left out: the same code, and the same result (ids, revs, times and pictures aside)
const VOL = new Set(['id', 'ids', 'rev', 'time', 't', 'data', 'url', 'dataUrl', 'created', 'updated', 'modified', 'date', 'at', 'csv', 'json', 'text', 'blob', 'bytes', 'size', 'version', 'versions', 'cid', 'ref', 'refs', 'mid', 'sid', 'name', 'title', 'from', 'file', 'step', 'items']);
const norm = v => JSON.stringify(v, (k, x) => VOL.has(k) ? undefined : typeof x === 'function' ? 'fn' : x);
const outcome = x => code(x) + (code(x) === 'resolved' ? ' ' + norm(x.ok) : '');
const ROLL = new Error('roll back');
const IDS = {};
// base calls: the arguments a call needs (required ones), by function. 'roll': run inside a batch that is then taken
// back, so a call that changes the document leaves nothing; 'mode': the mode it needs
const BASE = {
  line: {
    'line.list': [], 'line.add': [{ preset: 'box' }], 'line.move': () => [IDS.line, { by: [5, 0, 0] }], 'line.rotate': () => [IDS.line, { by: [0, 0, 10] }],
    'line.attach': () => [IDS.line2, { to: IDS.conv }], 'app.new': [], 'app.loadDocument': () => [sim.app.getDocument()], 'app.select': [], 'app.batch': [() => 1],
    'mates.list': [], 'mates.dof': [], 'run.step': [], 'run.poses': [], 'run.events': [], 'run.exportCsv': [], 'view.screenshot': [],
    'view.setCamera': [{ position: [3000, -3000, 2000] }], 'view.setSettings': [{}], 'library.list': [], 'library.insert': ['slide-unit'], 'library.duplicate': () => [IDS.dupSrc],
    'library.export': [], 'library.updateCopies': ['slide-unit'], 'describe': [], 'help.open': [], 'measure.between': () => [{ a: { item: IDS.line, face: 'top' }, b: { item: IDS.conv, face: 'top' } }],
  },
  assembly: {
    'assembly.insert': () => [{ step: IDS.BLK }], 'assembly.move': () => [IDS.a, { by: [0, 5, 0] }], 'assembly.rotate': () => [IDS.a, { by: [0, 0, 10] }], 'assembly.fixAll': [],
    'assembly.formSubassembly': () => [[IDS.a, IDS.b]], 'assembly.explode': [], 'assembly.bom': [], 'assembly.savePosition': [], 'assembly.interference': [],
    'assembly.saveToLibrary': [], 'mates.features': () => [IDS.a], 'mates.list': [], 'mates.dof': [], 'assembly.addExplodeStep': () => [{ ids: [IDS.a], distance: 50 }],
    'assembly.pattern': () => [{ type: 'linear', ids: [IDS.b], ref: sim.mates.features(IDS.b, { normal: [1, 0, 0], limit: 1 })[0].ref, count: 2 }],
  },
  part: { 'part.faces': [], 'part.edges': [], 'part.sketch': [], 'part.get': [], 'part.addSketch': [{ plane: 'XY' }] },
};
const NOROLL = /^(app\.new|app\.loadDocument|app\.batch|library\.duplicate|library\.export|library\.updateCopies|describe|help\.open|view\.|run\.|line\.list|mates\.(list|dof|features)|library\.list|assembly\.(bom|interference|saveToLibrary)|part\.(faces|edges|sketch|get)|app\.select|measure\.)/;
async function sweep(mode) {
  const bad = [], done = [];
  for (const [nm, b] of Object.entries(BASE[mode])) {
    const f = all.find(x => x.name === 'sim.' + nm); if (!f) { bad.push(`${nm}: not in describe`); continue; }
    const fn = nm.split('.').reduce((o, k) => o && o[k], sim);
    const ps = posOf(f);
    const base = typeof b === 'function' ? b() : b.slice();
    // the null variant: every optional positional argument left out is null, and every optional field of an opts
    // object (given or not) that the base call does not set is null
    const nul = ps.map((p, i) => {
      const v = base[i];
      const subs = subsOf(f, p).filter(q => !q.required && q.name.split('.').length === 2);
      if (p.name === 'opts' && subs.length) { const o = v && typeof v === 'object' ? { ...v } : {}; for (const q of subs) { const k = q.name.slice(p.name.length + 1); if (!(k in o)) o[k] = null; } return v === undefined && p.required ? o : (v === undefined ? o : o); }
      return v === undefined ? null : v;
    });
    const roll = !NOROLL.test(nm);
    const run = async args => {
      if (!roll) return outcome(await err(() => fn(...args)));
      let res = null;
      await err(() => sim.app.batch(async () => { res = await err(() => fn(...args)); throw ROLL; }));
      await tick(5);
      return res ? outcome(res) : 'no result';
    };
    const a = await run(base), z = await run(nul);
    // the opts object with null fields where the base had no opts at all: compare with an empty opts too
    const same = a === z;
    if (!same || /INTERNAL/.test(z)) bad.push(`${nm}: left out ${a.slice(0, 160)} · null ${z.slice(0, 160)}`);
    done.push(nm);
    if (nm === 'app.new' || nm === 'app.loadDocument') await restore(mode);
  }
  return { bad, done };
}
let restore = async () => { };
{
  // Layout
  sim.app.new(); await tick();
  IDS.conv = sim.line.add({ preset: 'conv', name: 'Conv' }).id; IDS.line = sim.line.add({ preset: 'box', name: 'Box' }).id; IDS.line2 = sim.line.add({ preset: 'box', name: 'Box2' }).id;
  IDS.dupSrc = 'rotary-table';
  restore = async () => { sim.app.new(); await tick(); IDS.conv = sim.line.add({ preset: 'conv', name: 'Conv' }).id; IDS.line = sim.line.add({ preset: 'box', name: 'Box' }).id; IDS.line2 = sim.line.add({ preset: 'box', name: 'Box2' }).id; };
  const lib0 = sim.library.list().length;
  const r = await sweep('line');
  sim.run.reset(); await tick();
  // library.duplicate makes a component each time: remove what the sweep made
  for (const c of sim.library.list()) if (!c.builtIn && / copy|Copy|\(\d\)/.test(c.name) && sim.library.list().length > lib0) await err(() => sim.library.remove(c.id));
  H.log('line sweep', r.done.length, r.done.join(' '));
  ok(r.done.length >= 25 && !r.bad.length, `C102 Layout: ${r.done.length} functions, null for every optional argument and opts field gives the same outcome as leaving it out · ${r.bad.join(' | ')}`);
}
{
  // Assembly
  IDS.BLK = fs.readFileSync('test/fixtures/block.step', 'utf8');
  await sim.assembly.open(); sim.assembly.new({ title: 'C102' }); await tick();
  const [a] = await sim.assembly.insert({ step: IDS.BLK, name: 'A' }); const [b] = await sim.assembly.insert({ step: IDS.BLK, name: 'B' });
  sim.assembly.move(b.id, { by: [0, 300, 0] }); await tick();
  IDS.a = a.id; IDS.b = b.id;
  const r = await sweep('assembly');
  H.log('assembly sweep', r.done.length, r.done.join(' '));
  ok(r.done.length >= 14 && !r.bad.length, `C102 Assembly: ${r.done.length} functions, null for every optional argument and opts field gives the same outcome as leaving it out · ${r.bad.join(' | ')}`);
}
// 3. patch and rule fields keep their null: never INTERNAL, and the document stays sound (no name 'null', no NaN)
const sound = () => { const j = JSON.stringify(sim.app.getDocument()); return !/null,null,null|NaN|"name":null|"name":"null"/.test(j) ? true : j.slice(0, 200); };
{
  const bad = [], seen = [];
  const pf = (nm, id, fields, after) => {
    for (const k of fields) {
      const x = (() => { try { return { ok: nm.split('.').reduce((o, kk) => o && o[kk], sim)(id, { [k]: null }) }; } catch (e) { return e; } })();
      seen.push(`${nm}.${k}=${code(x)}`);
      const s = sound();
      if (code(x) === 'INTERNAL' || s !== true) bad.push(`${nm} { ${k}: null }: ${code(x)} ${x && x.message || ''} ${s === true ? '' : s}`);
      if (after) after();
    }
  };
  // Assembly: update, updateSubassembly, mates.update
  const fa = sim.mates.features(IDS.a, { normal: [0, 0, 1], limit: 1 })[0], fb = sim.mates.features(IDS.b, { normal: [0, 0, -1], limit: 1 })[0];
  const m = await err(() => sim.mates.add({ type: 'dist', refs: [fa.ref, fb.ref], value: 20 })); await tick();
  const fields = n => subsOf(all.find(x => x.name === 'sim.' + n), { name: 'patch' }).map(q => q.name.slice(6));
  pf('assembly.update', IDS.a, fields('assembly.update'));
  if (m.ok) pf('mates.update', m.ok.id, fields('mates.update')); else bad.push('no mate: ' + code(m) + ' ' + m.message);
  const sa = await err(() => sim.assembly.formSubassembly([IDS.a, IDS.b], 'SA'));
  if (sa.ok) pf('assembly.updateSubassembly', sa.ok.id || sa.ok, fields('assembly.updateSubassembly')); else bad.push('no sub-assembly: ' + code(sa) + ' ' + sa.message);
  await tick(50);
  ok(!bad.length && !H.errs.length, `C102 Assembly patches: every field given as null is never INTERNAL and the document stays sound · ${seen.join(' ')} · ${bad.join(' | ')}`);
  await sim.assembly.close(); await tick();
}
{
  // Layout: line.update, logic.add / logic.update, library.update
  if (sim.app.getMode() !== 'line') sim.app.setMode('line');
  sim.app.new(); await tick();
  const conv = sim.line.add({ preset: 'conv', name: 'Conv' }), eye = sim.line.add({ preset: 'eye', name: 'Eye' }), bx = sim.line.add({ preset: 'box', name: 'Bx' });
  const bad = [], seen = [];
  const fields = n => subsOf(all.find(x => x.name === 'sim.' + n), { name: n.startsWith('logic.add') ? 'rule' : 'patch' }).map(q => q.name.split('.')[1]);
  for (const k of fields('line.update')) {
    const x = await err(() => sim.line.update(bx.id, { [k]: null }));
    const s = sound(); seen.push(`${k}=${code(x)}`);
    if (code(x) === 'INTERNAL' || s !== true) bad.push(`line.update { ${k}: null }: ${code(x)} ${x.message || ''} ${s === true ? '' : s}`);
  }
  const when = { type: 'sensor', id: eye.id, edge: 'on' }, then = [{ do: 'conveyor', id: conv.id, run: false }];
  const r0 = await err(() => sim.logic.add({ when, then, name: null, enabled: null, delay: null }));
  seen.push(`logic.add(nulls)=${code(r0)}${r0.ok ? ' enabled ' + r0.ok.enabled + ' delay ' + r0.ok.delay + ' name ' + r0.ok.name : ''}`);
  if (code(r0) === 'INTERNAL' || sound() !== true) bad.push(`logic.add with null fields: ${code(r0)} ${r0.message || ''}`);
  const rq = await err(() => sim.logic.add({ when: null, then }));
  if (code(rq) !== 'BAD_ARG') bad.push(`logic.add { when: null } (required): ${code(rq)}`);
  const rid = r0.ok ? r0.ok.id : (sim.logic.add({ when, then }).id);
  for (const k of fields('logic.update')) {
    const x = await err(() => sim.logic.update(rid, { [k]: null }));
    seen.push(`logic.${k}=${code(x)}`);
    if (code(x) === 'INTERNAL' || sound() !== true) bad.push(`logic.update { ${k}: null }: ${code(x)} ${x.message || ''}`);
  }
  const chk = await err(() => sim.logic.check());
  if (code(chk) === 'INTERNAL') bad.push('logic.check after: INTERNAL');
  const dup = sim.library.duplicate('rotary-table', 'C102 lib');
  for (const k of fields('library.update')) {
    const x = await err(() => sim.library.update(dup.id, { [k]: null }));
    seen.push(`lib.${k}=${code(x)}`);
    if (code(x) === 'INTERNAL') bad.push(`library.update { ${k}: null }: ${code(x)} ${x.message || ''}`);
  }
  const lg = await err(() => sim.library.get(dup.id)), ll = await err(() => sim.library.list());
  if (code(lg) !== 'resolved' || code(ll) !== 'resolved' || /"name":null/.test(JSON.stringify(lg.ok))) bad.push(`library after the nulls: ${code(lg)} ${code(ll)} ${JSON.stringify(lg.ok || lg.message).slice(0, 200)}`);
  await err(() => sim.library.remove(dup.id));
  await tick(50);
  H.log('patch fields', seen.join(' '));
  ok(!bad.length && !H.errs.length, `C102 Layout patches and rules: every field given as null is never INTERNAL, a required rule field null is BAD_ARG, the document and library stay sound · ${bad.join(' | ')}`);
}
// 4. app.select(null) still clears (its documented meaning, the same as leaving it out)
{
  const id = sim.line.list()[0].id;
  sim.app.select(id); const s1 = sim.app.state().selected;
  const r = sim.app.select(null); const s2 = sim.app.state().selected;
  ok(s1 === id && r === null && (s2 == null || (Array.isArray(s2) && !s2.length)), `C102 sim.app.select(null) clears the selection · ${s1} → ${JSON.stringify(s2)}`);
}

// ======================================================================= C103: every held select
// changes each select under root (not disabled, more than one option) to another option while a batch works, once
// with no focus and once focused first (as a real browser does); each time the select shows its value again and the
// document is unchanged
async function heldSelects(label, root, docOf) {
  let rel; const gate = new Promise(r => { rel = r; });
  const p = sim.app.batch(async () => { await gate; });
  await tick(60);
  const out = [];
  const list = () => [...d.querySelectorAll(root + ' select')].filter(s => !s.disabled && s.options.length > 1);
  const n = list().length;
  for (let i = 0; i < n; i++) {
    for (const focus of [false, true]) {
      const s = list()[i]; if (!s) break;
      const k = s.getAttribute('data-k') || s.getAttribute('data-s') || s.getAttribute('data-lw') || s.getAttribute('data-la') || s.id || '?';
      const s0 = s.value, doc0 = docOf(), t0 = toasts.length;
      const o = [...s.options].find(x => x.value !== s0 && !x.disabled); if (!o) continue;
      if (focus) s.dispatchEvent(new w.FocusEvent('focusin', { bubbles: true }));
      s.value = o.value; s.dispatchEvent(new w.Event('change', { bubbles: true }));
      if (focus) s.dispatchEvent(new w.FocusEvent('focusout', { bubbles: true }));
      await tick(10);
      const heldT = toasts.slice(t0).some(t => HOLD.test(t)), s2 = list()[i];
      const r = { k, focus, s0, to: o.value, now: s2 && s2.value, held: heldT, same: docOf() === doc0 };
      r.ok = r.held && r.now === s0 && r.same;
      out.push(r);
    }
  }
  rel(); await p; await tick(30);
  const bad = out.filter(r => !r.ok);
  H.log(label, out.map(r => `${r.k}${r.focus ? '(f)' : ''}:${r.s0}→${r.now}`).join(' '));
  ok(out.length >= 2 && !bad.length, `C103 ${label}: ${out.length} held select changes (each select with and without focus) show the document's value again, the document unchanged · ${JSON.stringify(bad)}`);
}
{
  // Layout Properties: a box standing on a conveyor (Moves with drawn selected) and a conveyor (its parameter selects)
  sim.app.new(); await tick();
  const conv = sim.line.add({ preset: 'conv', name: 'Conv' }), bx = sim.line.add({ preset: 'box', name: 'On', on: conv.id });
  sim.line.add({ preset: 'rot', name: 'Rot' }); await tick();
  const docOf = () => JSON.stringify(S.doc.items);
  w.__app.select(bx.id); await tick();
  await heldSelects('Layout Properties (a box mounted on a conveyor)', '#pane', docOf);
  w.__app.select(conv.id); await tick();
  await heldSelects('Layout Properties (a conveyor)', '#pane', docOf);
  // Line Logic: a rule with a sensor trigger and a conveyor action
  const eye = sim.line.add({ preset: 'eye', name: 'Eye' }); const eye2 = sim.line.add({ preset: 'eye', name: 'Eye2' }); const c2 = sim.line.add({ preset: 'conv', name: 'Conv2' });
  sim.logic.add({ name: 'R', when: { type: 'sensor', id: eye.id, edge: 'on' }, then: [{ do: 'conveyor', id: conv.id, run: false }] }); await tick();
  w.__app.select(null); click(d.getElementById('bLogic')); await tick(50);
  await heldSelects('Line Logic rule', '#pane', () => JSON.stringify(S.doc.logic));
  void eye2; void c2;
}
{
  // Library environment: a part with a motion (the motion's selects in Properties)
  await sim.library.edit('slide-unit'); await tick(200);
  const withMotion = S.doc.items.find(i => i.motion || (i.m && i.m.length)) || S.doc.items.find(i => i.type === 'cad');
  const ids = S.doc.items.map(i => i.id);
  let shown = 0;
  for (const id of ids) {
    w.__app.select(id); await tick(30);
    if (![...d.querySelectorAll('#pane select')].some(s => !s.disabled && s.options.length > 1)) continue;
    shown++;
    await heldSelects(`Library environment Properties of ${S.doc.items.find(i => i.id === id).name}`, '#pane', () => JSON.stringify(S.doc));
    w.__app.select(id); await tick(30);
  }
  H.log('library parts with selects', shown, withMotion && withMotion.name);
  ok(shown >= 1, `C103 the Library environment shows parts with selects in Properties (${shown})`);
  // C102: a motion's patch with each setting null: never INTERNAL, the motion stays sound
  {
    const mo = sim.library.motions()[0], bad = [], seen = [];
    const fields = mo ? sim.library.motionFields(mo.kind).map(f => f.key ?? f.k).filter(Boolean) : [];
    for (const k of fields) {
      const x = await err(() => sim.library.updateMotion(mo.id, { [k]: null }));
      const now = sim.library.motions().find(m => m.id === mo.id);
      seen.push(`${k}=${code(x)}`);
      if (code(x) === 'INTERNAL' || /null|NaN/.test(JSON.stringify(now && now.settings || now))) bad.push(`updateMotion { ${k}: null }: ${code(x)} ${x.message || ''} ${JSON.stringify(now).slice(0, 200)}`);
    }
    const ad = await err(() => sim.library.addMotion(ids[0], null)), ad2 = await err(() => sim.library.addMotion(ids[0], { index: null, settings: null }));
    if (code(ad) === 'INTERNAL' || code(ad2) === 'INTERNAL' || code(ad) !== code(ad2)) bad.push(`addMotion with null: ${code(ad)} / ${code(ad2)} ${ad2.message || ''}`);
    H.log('motion patch', seen.join(' '), code(ad), code(ad2));
    ok(!!mo && fields.length >= 3 && !bad.length, `C102 a motion's patch with each of its ${fields.length} settings null is never INTERNAL and the motion stays sound · ${bad.join(' | ')}`);
  }
  await err(() => sim.library.close()); await tick(100);
  if (sim.app.getMode() !== 'line') sim.app.setMode('line');
}
{
  // Part: a Boss-Extrude PropertyManager open (end condition)
  await sim.part.open(); await tick();
  await sim.part.new({ name: 'C103' });
  const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [40, 20] }] });
  await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 10 }); await tick(100);
  // open the feature for editing as a double-click in the tree does
  const A = w.__app;
  const fi = S.part.feats.findIndex(f => f.t === 'extrude');
  if (A.partFeat && A.partFeat.editFeature) A.partFeat.editFeature(fi); else { const el = d.querySelector(`[data-fi="${fi}"]`); if (el) el.dispatchEvent(new w.MouseEvent('dblclick', { bubbles: true })); }
  await H.until(() => S.pe && S.pe.dlg && !S.pe.busy, 20000); await tick(100);
  const hasPM = !!d.querySelector('#pside [data-s]');
  H.log('part PM', hasPM, S.pe.dlg && S.pe.dlg.kind);
  if (hasPM) await heldSelects('Part Boss-Extrude PropertyManager', '#pside', () => JSON.stringify(S.part));
  else ok(false, 'C103 the Part feature PropertyManager opened');
  if (S.pe.dlg) { const c = d.querySelector('#pside [data-a="cancel"]') || [...d.querySelectorAll('#pside button')].find(b => /Cancel/.test(b.textContent || b.title)); if (c) click(c); }
  await tick(100);
  if (S.pe.dlg) w.__app.partFeat.cancelFeature(); await H.until(() => !S.pe.busy, 20000);
  // C102 in Part: the reading calls with null, and a feature's patch with fields null
  const r = await sweep('part');
  ok(r.done.length >= 4 && !r.bad.length, `C102 Part: ${r.done.join(', ')} with null for every optional argument give the same outcome as left out · ${r.bad.join(' | ')}`);
  const bad = [];
  for (const k of ['d', 'end', 'sketch', 'dir', 'name']) {
    const x = await err(() => sim.part.updateFeature('Boss-Extrude1', { [k]: null }));
    const g = await err(() => sim.part.get());
    if (code(x) === 'INTERNAL' || code(g) !== 'resolved' || /NaN|"d":null/.test(JSON.stringify(g.ok))) bad.push(`updateFeature { ${k}: null }: ${code(x)} ${x.message || ''} · get ${code(g)}`);
    H.log('updateFeature', k, code(x), (x.message || '').slice(0, 100));
  }
  ok(!bad.length, `C102 a Part feature's patch with a field null is never INTERNAL and the part stays sound · ${bad.join(' | ')}`);
  // C100 in Part: TIMEOUT with a nested batch waiting for good after a sketch was added; then a full Part batch
  {
    const p0 = JSON.stringify(sim.part.get().features.map(f => f.name)), nes = [];
    const x = await err(() => sim.app.batch(async () => {
      await sim.part.addSketch({ plane: 'XZ', entities: [{ type: 'circle', c: [0, 0], r: 3 }] });
      await sim.app.batch(async () => { await forever(); }).catch(e => { nes.push(code(e)); throw e; });
    }, { timeout: 2 }));
    await H.until(() => !S.pe.busy, 20000); await tick(50);
    const p1 = JSON.stringify(sim.part.get().features.map(f => f.name));
    ok(code(x) === 'TIMEOUT' && nes.join() === 'TIMEOUT' && p1 === p0 && sim.app.state().batch === false, `C100 Part: TIMEOUT with a nested batch waiting for good, the sketch taken back · ${code(x)} ${nes} ${p1}`);
    let st = null;
    const y = await err(() => sim.app.batch(async () => { await sim.part.addSketch({ plane: 'YZ', entities: [{ type: 'circle', c: [0, 0], r: 2 }] }); st = sim.app.state().batch; throw new Error('pf'); }));
    await H.until(() => !S.pe.busy, 20000); await tick(50);
    const p2 = JSON.stringify(sim.part.get().features.map(f => f.name));
    ok(code(y) === 'Error:pf' && st === true && p2 === p0, `C100 Part: the next batch is full (state().batch true, its sketch taken back when it fails) · ${code(y)} ${st} ${p2}`);
  }
}

// ======================================================================= S7 / S8 docs
{
  const api = fs.readFileSync('docs/API.md', 'utf8'), readme = fs.readFileSync('README.md', 'utf8');
  ok(/function of your own/i.test(api) && /up to 10 s/.test(api), `S7 / S8 docs/API.md says to pass a function of your own and that the rejection can take up to 10 s`);
  ok(/batch\(sim\.app\.undo\)/.test(api) && /BAD_ARG/.test(api), `S7 docs/API.md shows sim.app.batch(sim.app.undo) as BAD_ARG`);
  ok(/ui137/.test(readme), `README lists ui137`);
  const conv = fs.readFileSync('src/api/conventions.js', 'utf8'), help = fs.readFileSync('src/help/content.js', 'utf8');
  ok(/Pass a function of your own/.test(conv) && /up to 10 s/.test(conv), `S7 / S8 CONVENTIONS / Batches carries both`);
  ok(/tới 10 giây/.test(help) && /batch đầy đủ/.test(help), `S8 Help (Vietnamese) says Stop can take up to 10 s and the next batch is a full one`);
  const ht = (await err(() => sim.help.search('batch'))).ok;
  ok(!!ht, `Help search for batch answers · ${JSON.stringify(ht).slice(0, 160)}`);
}
ok(unhandled.length === un0, `no unhandled rejection in the whole file · ${unhandled.slice(un0)}`);
H.end();
