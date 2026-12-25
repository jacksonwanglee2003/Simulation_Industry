// Agent B round 12 — a user and an agent at once (the lead's decision for C92, C94, C95): while an API batch works,
// the person's own editing commands in the app are held off (they do nothing but show a toast), viewing stays
// allowed; sim.app.state().batch and the 'batch' event let clients take turns; C93 (a failed Part batch opens the
// sketch that was open again); C95 (a batch whose fn left its mode and then fails is REFUSED and says nothing was taken
// back); a toast when a failed batch takes back changes the person could see.
import { asmHarness } from './lib/asm-harness.mjs';

const H = await asmHarness({ env: null });
const { ok, w, d } = H, sim = w.sim, S = w.__app.S, A = w.__app;
const tick = () => H.sleep(20);
const settle = () => H.until(() => !S.pe || !S.pe.busy, 120000);
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
const code = x => x.code || (x instanceof w.Error || x instanceof Error ? 'Error:' + x.message : 'resolved');
const names = () => sim.line.list().map(i => i.name).join(',');
const add = n => sim.line.add({ preset: 'box', name: n });
const HOLD = /An agent is making changes\. Try again in a moment\./;
const toasts = []; sim.app.on('toast', t => toasts.push(String(t.text)));
const heldSince = n => toasts.slice(n).filter(t => HOLD.test(t)).length;
const key = (k, o = {}) => w.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));
const click = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
let u0 = 0;
const reset = async () => { if (S.mode !== 'line') { await err(() => sim.app.setMode('line')); await tick(); } for (let i = 0; i < 10; i++) sim.app.undo(); sim.app.new(); await tick(); u0 = sim.app.state().undo; };
const steps = () => sim.app.state().undo - u0;
// a batch that works for ms (the agent adds one box first)
const working = (ms = 400, tail = () => {}) => sim.app.batch(async () => { add('Agent'); await H.sleep(ms); tail(); });

// ======== 1. state().batch and the 'batch' event
await reset();
{
  const ev = []; const off = sim.app.on('batch', e => ev.push(`${e.state}${e.ok != null ? ':' + e.ok : ''}:${sim.app.state().batch}`));
  ok(sim.app.state().batch === false, 'state().batch is false when no batch works');
  let inside = null;
  await sim.app.batch(async () => { inside = sim.app.state().batch; add('B1'); await tick(); });
  await err(() => sim.app.batch(async () => { add('B2'); await tick(); throw new Error('no'); }));
  off();
  ok(inside === true && sim.app.state().batch === false, `state().batch is true while fn works, false after · ${inside}`);
  ok(ev.join(' ') === 'start:true end:true:false start:true end:false:false', `'batch' events: start, then end with ok (false when it failed), state().batch already false at the end · ${ev.join(' ')}`);
  const st = sim.describe('app.state')[0].returns, on = sim.describe('app.on')[0].summary;
  ok(/batch/.test(st) && /'batch'/.test(on) && /state: 'start'/.test(on), 'describe: state() returns batch, on() lists the batch event');
  const conv = sim.help.topic('api').text;
  ok(/held off/.test(conv) && /An agent is making changes/.test(conv) && /or from elsewhere/.test(conv) && /Chỉ batch ngoài cùng/.test(conv) && /tạm không chạy/.test(conv), 'the conventions (A user and an agent at once, Batches "or from elsewhere") and the Vietnamese Help bullet (capital "Chỉ") say so');
}

// ======== 2. the person's edits in Layout are held off while the batch works
await reset();
{
  const u = add('U'); u0 = sim.app.state().undo;
  sim.app.select(u.id); await tick();
  const p = working(600);
  await tick();
  const R = {};
  const tryIt = async (name, fn) => { const n = toasts.length, before = `${names()}|${sim.app.getMode()}|${sim.app.state().run}`; await fn(); await tick(); R[name] = `${heldSince(n) > 0 ? 'held' : 'NOT held'} ${before === `${names()}|${sim.app.getMode()}|${sim.app.state().run}` ? 'same' : 'CHANGED ' + names() + ' ' + sim.app.getMode()}`; };
  await tryIt('Ctrl+D', () => key('d', { ctrlKey: true }));
  await tryIt('Delete', () => key('Delete'));
  await tryIt('Ctrl+Z', () => key('z', { ctrlKey: true }));
  await tryIt('R', () => key('r'));
  await tryIt('Space (Play)', () => key(' '));
  await tryIt('#bDup', () => click(d.querySelector('#bDup')));
  await tryIt('#bDel', () => click(d.querySelector('#bDel')));
  await tryIt('#bUndo', () => click(d.querySelector('#bUndo')));
  await tryIt('#bNew', () => click(d.querySelector('#bNew')));
  await tryIt('#bDemo', () => click(d.querySelector('#bDemo')));
  await tryIt('#bPlay', () => click(d.querySelector('#bPlay')));
  await tryIt('#bAsm', () => click(d.querySelector('#bAsm')));
  await tryIt('#bPart', () => click(d.querySelector('#bPart')));
  await tryIt('#bComp', () => click(d.querySelector('#bComp')));
  await tryIt('#title', () => { const t = d.querySelector('#title'); t.value = 'Renamed'; t.dispatchEvent(new w.Event('change', { bubbles: true })); });
  await tryIt('right-click menu Copy', () => { A.menuAt(10, 10, u.id); const b = [...d.querySelectorAll('#cmenu button')].find(x => /^Copy/.test(x.textContent)); click(b); });
  S.tab = 'prop'; A.select(u.id); await tick();
  const f = d.querySelector('#pane input[data-k]');
  await tryIt('Properties field', () => { f.value = '123'; f.dispatchEvent(new w.Event('change', { bubbles: true })); });
  const hold = Object.entries(R).filter(([, v]) => v !== 'held same');
  ok(!hold.length, `while an agent's batch works, each of the person's edits does nothing but show the toast · ${hold.length ? JSON.stringify(hold) : Object.keys(R).join(', ')}`);
  ok(d.querySelector('#title').value === sim.app.state().title && sim.app.state().title !== 'Renamed', 'the name box change is held off (the document title stays, and the box shows it again: C98)');
  const x = await err(() => p); await tick();
  ok(code(x) === 'resolved' && names() === 'U,Agent' && steps() === 1 && sim.app.getMode() === 'line', `the batch ends as one step with only its own change · ${code(x)} [${names()}] ${steps()}`);
  // afterwards the same edit works again, with no hold
  const n = toasts.length; A.select(u.id); key('d', { ctrlKey: true }); await tick();
  ok(/U \(copy\)/.test(names()) && heldSince(n) === 0, `after the batch, Ctrl+D copies again · [${names()}]`);
}

// ======== 3. viewing stays allowed while the batch works
await reset();
{
  const a = add('V1'), b = add('V2'); u0 = sim.app.state().undo;
  const p = working(600);
  await tick();
  const n = toasts.length;
  S.tab = 'tree'; A.select(null); await tick();
  click(d.querySelector('.tabs button[data-tab="tree"]') || d.body); await tick();
  const row = d.querySelector(`#pane .tr[data-id="${b.id}"]`); if (row) click(row); await tick();
  const sel = S.sel;
  key('2'); key('f'); click(d.querySelector('[data-view="top"]')); await tick();
  key('F1'); await tick(); const helpOpen = !d.querySelector('#help').hidden; key('Escape'); await tick();
  click(d.querySelector('#bMeasure')); await tick(); const meas = !!S.meas; click(d.querySelector('#bMeasure')); await tick();
  click(d.querySelector('#bStats')); await tick(); const stats = S.pm === 'stats'; key('Escape'); await tick();
  A.menuAt(10, 10, a.id); const z = [...d.querySelectorAll('#cmenu button')].find(x => /^Zoom to Selection/.test(x.textContent)); if (z) click(z); await tick();
  ok(sel === b.id && helpOpen && meas && stats && heldSince(n) === 0, `viewing works while the batch works, with no hold toast: a tree row selects (${sel === b.id}), view keys and buttons, F1 Help (${helpOpen}), Measure (${meas}), Statistics (${stats}), Zoom to Selection · holds ${heldSince(n)}`);
  // another client's API call still joins the batch (it is not the person's edit)
  setTimeout(() => sim.line.add({ preset: 'box', name: 'Client2' }), 30);
  await H.sleep(80);
  const x = await err(() => p); await tick();
  ok(code(x) === 'resolved' && names() === 'V1,V2,Agent,Client2' && steps() === 1, `another client's call made while the batch works joins it (one step) · [${names()}] ${steps()}`);
}

// ======== 4. a failed batch: the toast when the person could see its changes, none when it never left the turn
await reset();
{
  let n = toasts.length;
  await err(() => sim.app.batch(async () => { add('Seen'); await H.sleep(50); throw new Error('agent'); }));
  await tick();
  const seen = toasts.slice(n).filter(t => /taken back/.test(t));
  n = toasts.length;
  await err(() => sim.app.batch(() => { add('Unseen'); throw new Error('agent'); }));
  await tick();
  const unseen = toasts.slice(n).filter(t => /taken back/.test(t));
  ok(seen.length === 1 && unseen.length === 0 && names() === '', `a failed batch that lasted past a turn says its changes were taken back (${JSON.stringify(seen)}); one that failed at once says nothing (${unseen.length})`);
}

// ======== 5. C95: fn left its mode and then failed: REFUSED, nothing taken back, and it says so
await reset();
{
  const x = await err(() => sim.app.batch(async () => { add('L1'); await tick(); A.asm.openAssembly(); await tick(); throw new Error('boom'); }));
  await tick();
  const m = sim.app.getMode();
  await err(() => sim.app.setMode('line')); await tick();
  ok(x.code === 'REFUSED' && /nothing was taken back/.test(x.message) && x.details && x.details.cause && x.details.cause.message === 'boom' && m === 'assembly' && names() === 'L1',
    `C95 a batch whose fn left its mode and then failed: ${code(x)} "${String(x.message).slice(0, 80)}…", cause ${JSON.stringify(x.details && x.details.cause)}, its add stays [${names()}]`);
}

// ======== 6. Part: the person's edits held off, viewing allowed; C93 the open sketch opens again
let n = 0, skId = null;
async function setup() {
  if (S.mode !== 'part') { await sim.part.open(); await settle(); }
  if (S.pe.fi >= 0) { await sim.part.exitSketch(); await settle(); }
  S.pe.undo.splice(0, Math.max(0, S.pe.undo.length - 20));
  sim.part.new({ name: 'C132_' + (++n) }); await tick();
  const sk = await sim.part.addSketch({ plane: 'XY', keepOpen: true, entities: [{ type: 'line', a: [0, 0], b: [10, 0] }, { type: 'line', a: [0, 5], b: [8, 5] }], relations: [{ type: 'distance', refs: ['L1'], value: 10 }, { type: 'distance', refs: ['L2'], value: 8 }] });
  await settle(); skId = sk.id;
  return sk.relations.filter(r => r.type === 'distance').map(r => r.id);
}
const v = (sid, id) => { const r = sim.part.sketch(sid).relations.find(q => q.id === id); return r ? r.value : null; };
{
  const [d1, d2] = await setup(); const u1 = S.pe.undo.length;
  const p = sim.app.batch(async () => { sim.part.setDimension(d2, 6); await H.sleep(400); });
  await tick(); await settle();
  ok(sim.app.state().batch === true, 'Part: state().batch is true while the batch works');
  const R = {};
  const tryIt = async (name, fn) => { const k = toasts.length, before = `${S.pe.undo.length}|${sim.app.state().sketch}|${S.part.feats.length}|${!!d.querySelector('.dimdlg')}`; await fn(); await tick(); R[name] = `${heldSince(k) > 0 ? 'held' : 'NOT held'} ${before === `${S.pe.undo.length}|${sim.app.state().sketch}|${S.part.feats.length}|${!!d.querySelector('.dimdlg')}` ? 'same' : 'CHANGED'}`; };
  await tryIt('Ctrl+Z', () => key('z', { ctrlKey: true }));
  await tryIt('Modify box', () => A.editDim(d1));
  await tryIt('Enter (Exit Sketch)', () => key('Enter'));
  await tryIt('#pExit', () => click(d.querySelector('#pExit')));
  await tryIt('#pUndo', () => click(d.querySelector('#pUndo')));
  await tryIt('#bPartClose', () => click(d.querySelector('#bPartClose')));
  await tryIt('#pName', () => { const t = d.querySelector('#pName'); t.value = 'Other'; t.dispatchEvent(new w.Event('change', { bubbles: true })); });
  S.pe.focus = d1; await tryIt('Delete (lit relation)', () => key('Delete')); S.pe.focus = null;
  const bad = Object.entries(R).filter(([, x]) => x !== 'held same');
  ok(!bad.length, `Part: the person's edits are held off while a batch works · ${bad.length ? JSON.stringify(bad) : Object.keys(R).join(', ')}`);
  const k = toasts.length; click(d.querySelector('#pIso')); key('n'); key('l'); key('Escape'); await tick();
  ok(heldSince(k) === 0, `Part: viewing (Isometric, Normal To) and tool keys are not held · ${heldSince(k)}`);
  const x = await err(() => p); await settle();
  ok(code(x) === 'resolved' && S.pe.undo.length - u1 === 1 && v(skId, d1) === 10 && v(skId, d2) === 6 && sim.app.state().sketch === skId && S.part.name === 'C132_' + n, `Part: the batch ends as one step, the sketch still open, nothing of the person's in it · ${code(x)} steps ${S.pe.undo.length - u1} ${v(skId, d1)},${v(skId, d2)} ${sim.app.state().sketch}`);
}
{
  // C93 with the sketch left by fn: exitSketch inside, then a failure: the sketch is open again and a retry works
  await setup(); const u1 = S.pe.undo.length;
  const x = await err(() => sim.app.batch(async () => { await sim.part.sketchAdd([{ type: 'circle', c: [30, 30], r: 2 }]); await sim.part.exitSketch(); throw new Error('agent'); }));
  await settle();
  const st = sim.app.state();
  const x2 = await err(() => sim.part.sketchAdd([{ type: 'circle', c: [40, 40], r: 2 }])); await settle();
  ok(code(x) === 'Error:agent' && st.sketch === skId && S.pe.undo.length - u1 === 1 && !x2.code, `C93 a failed Part batch whose fn closed the sketch opens it again: sketch ${st.sketch}, the retry ${code(x2)}`);
}
{
  // a Modify box open when a batch starts closes as 'outside' (typed value dropped, a Rebuild value its own step), so it
  // never stays open across a batch; a sketch tool button in the open sketch is a tool change, not held
  const [d1] = await setup(); const u1 = S.pe.undo.length;
  A.editDim(d1); await tick();
  const bx = () => d.querySelector('.dimdlg');
  const opened = !!bx(); bx().querySelector('.dimed').value = '12'; bx().querySelector('button[data-a="rebuild"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true })); await tick(); await settle();
  bx().querySelector('.dimed').value = '15';
  const k = toasts.length;
  const p = sim.app.batch(async () => { await H.sleep(150); });
  const during = !!bx();
  click(d.querySelector('#prib [data-sk="circle"]')); await tick(); const tool = S.pe.tool;
  await p; await settle();
  ok(opened && !during && v(skId, d1) === 12 && S.pe.undo.length - u1 === 1 && tool === 'circle' && heldSince(k) === 0, `a Modify box open when a batch starts closes (typed 15 dropped, the Rebuild 12 its own step); a sketch tool button still works · ${opened} ${during} ${v(skId, d1)} steps ${S.pe.undo.length - u1} tool ${tool}`);
}
if (S.mode === 'part') { if (S.pe.fi >= 0) { await sim.part.exitSketch(); await settle(); } sim.part.close(); await tick(); }
H.end();
