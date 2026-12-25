// Agent C round 13 — the global guard of the person's edits while an agent's batch works (src/ui/agent-hold.js, capture
// listeners on window, round 12): (A) with NO batch running every UI path works exactly as before and the guard never
// stops an event (a user-regression pass: Layout keys, toolbar, right-click menu, Properties, title, library click and
// drag, file drop, Help, Measure, Statistics, Save; Part: Modify box by double-click, Enter, Delete with its dialog,
// name box, feature double-click; Assembly: Mate by keyboard, component drag); (B) the guard can not get stuck: the
// batch counter returns to 0 after success, failure, exceptions, REFUSED at start and inside, nested and joined
// batches, Part rollback, C95, throwing 'batch' handlers, many clients at once; (C) held-off behaviour while a batch
// works in Assembly and Part, 'batch' events, the rollback toast, C93 variations; (D) new bugs C96 (a file the person
// saves or exports while a batch works is not downloaded, yet the toast says it was), C97 (a batch that never settles
// holds the person's edits for good), C98 (a held name box keeps the typed name), C99 (a failed Part batch leaves open
// a sketch its fn opened when none was open at its start).
import { asmHarness } from './lib/asm-harness.mjs';
import { block } from './lib/step-fixtures.mjs';
import { kernel } from './lib/kernel.mjs';

const BLK = await block(await kernel());
const H = await asmHarness({ env: null });
const { ok, w, d } = H, sim = w.sim, S = w.__app.S, A = w.__app;
const tick = (ms = 20) => H.sleep(ms);
const settle = () => H.until(() => !S.pe || !S.pe.busy, 120000);
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
const code = x => x.code || (x instanceof w.Error || x instanceof Error ? 'Error:' + x.message : 'resolved');
const names = () => sim.line.list().map(i => i.name).join(',');
const add = n => sim.line.add({ preset: 'box', name: n });
const HOLD = /An agent is making changes\. Try again in a moment\./;
const toasts = []; sim.app.on('toast', t => toasts.push(String(t.text)));
const heldSince = n => toasts.slice(n).filter(t => HOLD.test(t)).length;
const key = (k, o = {}, el = d.body) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));
const click = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
const dbl = el => el.dispatchEvent(new w.MouseEvent('dblclick', { bubbles: true, cancelable: true }));
const change = (el, v) => { el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
const row = re => [...d.querySelectorAll('#cmenu button')].find(b => re.test(b.textContent.trim()));
const pe = (type, x, y, o = {}) => H.pe(type, x, y, o);
// The guard stops an event at window in the capture phase: count every such stop (nothing else in the app does it).
let guardStops = 0, R98 = '';
{ const sip = w.Event.prototype.stopImmediatePropagation; w.Event.prototype.stopImmediatePropagation = function () { if (this.eventPhase === 1 && this.currentTarget === w) guardStops++; return sip.call(this); }; }
// Probe of the guard with no side effect: an editing key (Ctrl+Y) is trapped at document (after the window guard), so
// the app never hears it. Returns true when the guard held it (the hold toast came).
const anchors = []; d.addEventListener('click', e => { if (e.target.tagName === 'A' && e.target.hasAttribute('download')) anchors.push(e.target.download); }, true);
let trap = false; d.addEventListener('keydown', e => { if (trap) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
const holds = () => { const n = toasts.length; trap = true; try { key('y', { ctrlKey: true }); } finally { trap = false; } return heldSince(n) > 0; };
const free = () => !holds() && sim.app.state().batch === false;
const downloads = () => anchors.length; // a download link's click that reached the page (the guard did not stop it)

// ================= A. no batch: the user-regression pass (the guard must stay out of the way)
const n0 = toasts.length; guardStops = 0;
const RA = {};
const check = (name, c) => { RA[name] = !!c; };
// ---- Layout: keys
sim.app.new(); await tick();
const U = add('U'); sim.app.select(U.id); await tick();
const pos = id => JSON.stringify(sim.line.get(id).pos || sim.line.get(id));
key('d', { ctrlKey: true }); await tick(); check('Ctrl+D copies', /U \(copy\)/.test(names()));
const cp = sim.line.list().find(i => i.name === 'U (copy)');
sim.app.select(cp.id); key('Delete'); await tick(); check('Delete deletes', names() === 'U');
key('z', { ctrlKey: true }); await tick(); check('Ctrl+Z undoes', /U \(copy\)/.test(names()));
key('y', { ctrlKey: true }); await tick(); check('Ctrl+Y redoes', names() === 'U');
sim.app.select(U.id); await tick();
let p0 = JSON.stringify(sim.line.get(U.id)); key('r'); await tick(); check('R rotates', JSON.stringify(sim.line.get(U.id)) !== p0);
p0 = JSON.stringify(sim.line.get(U.id)); key('ArrowLeft'); await tick(); check('ArrowLeft nudges', JSON.stringify(sim.line.get(U.id)) !== p0);
p0 = JSON.stringify(sim.line.get(U.id)); key('PageUp'); await tick(); check('PageUp raises', JSON.stringify(sim.line.get(U.id)) !== p0);
key(' '); await tick(); check('Space plays', sim.app.state().run === 'running');
key(' '); await tick(); check('Space pauses', sim.app.state().run === 'paused');
key('.'); await tick(); key('Home'); await tick(); check('. steps, Home resets', sim.app.state().run === 'ready');
key('m'); await tick(); const mOpen = !!S.mate; key('Escape'); await tick(); check('M opens Mate, Esc cancels', mOpen && !S.mate);
key('w'); await tick(); const tw = S.tool; key('v'); await tick(); check('W / V tools', tw === 'move' && S.tool === 'select');
key('2'); key('f'); await tick(); check('view keys', true);
// ---- Layout: toolbar and ribbon
sim.app.select(U.id); await tick();
click(d.querySelector('#bDup')); await tick(); check('#bDup', /U \(copy\)/.test(names()));
click(d.querySelector('#bUndo')); await tick(); check('#bUndo', names() === 'U');
click(d.querySelector('#bRedo')); await tick(); check('#bRedo', /U \(copy\)/.test(names()));
sim.app.select(sim.line.list().find(i => i.name === 'U (copy)').id); await tick();
click(d.querySelector('#bDel')); await tick(); check('#bDel', names() === 'U');
sim.app.select(U.id); p0 = JSON.stringify(sim.line.get(U.id)); click(d.querySelector('#bRot')); await tick(); check('#bRot', JSON.stringify(sim.line.get(U.id)) !== p0);
click(d.querySelector('#bDemo')); await tick(); check('#bDemo', sim.line.list().length > 3);
click(d.querySelector('#bNew')); await tick(); check('#bNew', sim.line.list().length === 0);
click(d.querySelector('#bUndo')); await tick(); check('#bUndo after New', sim.line.list().length > 3);
sim.app.new(); await tick(); const V = add('V'); sim.app.select(V.id); await tick();
// ---- right-click menu
A.menuAt(10, 10, V.id); await tick(); click(row(/^Fix(?! All| Sub)/)); await tick(); check('right-click Fix', !!sim.line.get(V.id).fixed);
A.menuAt(10, 10, V.id); await tick(); click(row(/^Float(?! All| Sub)/)); await tick(); check('right-click Float', !sim.line.get(V.id).fixed);
A.menuAt(10, 10, V.id); await tick(); click(row(/^Copy/)); await tick(); check('right-click Copy', /V \(copy\)/.test(names()));
A.menuAt(10, 10, V.id); await tick(); click(row(/^Zoom to Selection/)); await tick(); check('right-click Zoom to Selection', true);
// ---- Properties and the name box
S.tab = 'prop'; A.select(V.id); await tick();
{ const f = d.querySelector('#pane input[data-k="name"]') || d.querySelector('#pane input[data-k]'); const k = f.dataset.k; change(f, k === 'name' ? 'V2' : '321'); await tick(); check(`Properties field ${k}`, k === 'name' ? sim.line.get(V.id).name === 'V2' : JSON.stringify(sim.line.get(V.id)).includes('321')); }
change(d.querySelector('#title'), 'Regression line'); await tick(); check('name box', sim.app.state().title === 'Regression line');
// ---- library: a click inserts, a drag into the view inserts where it is dropped
{
  d.body.classList.add('libOpen'); A.renderLib && A.renderLib(); await tick();
  const en = d.querySelector('#libList .ent[data-pre="box"]') || d.querySelector('#libList .ent');
  let n = sim.line.list().length;
  en.dispatchEvent(pe('pointerdown', 5, 5)); en.dispatchEvent(pe('pointerup', 5, 5, { buttons: 0 })); await tick();
  check('library click inserts', sim.line.list().length === n + 1);
  n = sim.line.list().length;
  en.dispatchEvent(pe('pointerdown', 5, 5)); for (let k = 1; k <= 5; k++) w.dispatchEvent(pe('pointermove', 100 * k, 70 * k)); H.cv.dispatchEvent(pe('pointerup', 500, 350, { buttons: 0 })); await tick();
  check('library drag into the view inserts', sim.line.list().length === n + 1);
}
// ---- Help, Measure, Statistics, Save
key('F1'); await tick(); const hOpen = !d.querySelector('#help').hidden;
const hq = d.querySelector('#helpQ'); hq.value = 'mate'; hq.dispatchEvent(new w.Event('input', { bubbles: true })); await tick();
key('Escape'); await tick(); check('F1 Help, search, Esc', hOpen && d.querySelector('#help').hidden);
click(d.querySelector('#bMeasure')); await tick(); const me = !!S.meas; click(d.querySelector('#bMeasure')); await tick(); check('Measure', me && !S.meas);
click(d.querySelector('#bStats')); await tick(); const st = S.pm === 'stats'; key('Escape'); await tick(); check('Statistics', st);
{ const k = downloads(); click(d.querySelector('#bSave')); await tick(); check('Save downloads', downloads() === k + 1); }
{ const k = downloads(); key('s', { ctrlKey: true }); await tick(); check('Ctrl+S downloads', downloads() === k + 1); }
// ---- Assembly: a STEP file dropped on the view, Mate by keyboard, a component drag
await sim.app.setMode('assembly'); await tick();
const drop = (files, x = 500, y = 350) => { const e = new w.Event('drop', { bubbles: true, cancelable: true }); Object.defineProperty(e, 'dataTransfer', { value: { types: ['Files'], files: files.map(([name, text]) => ({ name, text: async () => text })) } }); Object.defineProperty(e, 'clientX', { value: x }); Object.defineProperty(e, 'clientY', { value: y }); d.querySelector('#stage').dispatchEvent(e); return e; };
{
  const n = S.doc.items.length; drop([['block.step', BLK]]); await H.until(() => S.doc.items.length > n && H.built(), 60000);
  check('a STEP file dropped on the view is inserted', S.doc.items.length === n + 1);
}
const P1 = (await H.ins(H.part('P1', H.rect(0, 0, 60, 40), 20))).id, P2 = (await H.ins(H.part('P2', H.rect(0, 0, 30, 30), 10))).id;
await err(() => sim.assembly.move(P2, { to: [200, 0, 0] })); await tick();
{
  const m = S.doc.mates.length;
  key('m'); await tick(); A.mateClick(H.PL(P1, 0, 0, 1)); A.mateClick(H.PL(P2, 0, 0, -1)); if (!S.mate.t) A.M_setType('coin'); A.matePreview(); await tick();
  key('Enter'); await tick(); const added = S.doc.mates.length === m + 1; key('Escape'); await tick(); check('Mate: M, picks, Enter OK, Esc closes', added && !S.mate);
  key('z', { ctrlKey: true }); await tick(); check('Ctrl+Z takes the mate back', S.doc.mates.length === m);
}
{
  sim.app.select(null); await tick();
  const a = H.wpos(P2), c = H.pt(P2, [15, 15, 10]);
  await H.drag([c.x, c.y, c.z], 60, 0); await tick();
  const b = H.wpos(P2);
  check('a component drag moves it', Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) > 1);
}
// ---- Part: Modify box by double-click, Enter, the name box, Delete with its dialog, a feature double-click
if (S.mate) A.mateCancel();
await sim.app.setMode('line'); await tick();
await sim.part.open(); await settle();
sim.part.new({ name: 'RegPart' }); await tick();
const sk = await sim.part.addSketch({ plane: 'XY', keepOpen: true, entities: [{ type: 'rect', p1: [0, 0], p2: [40, 20] }], relations: [{ type: 'distance', refs: ['L1'], value: 40 }] }); await settle();
const dimId = sk.relations.find(r => r.type === 'distance').id;
{
  A.partRedraw && A.partRedraw(); await tick();
  const lab = d.querySelector(`.dim[data-k="${dimId}"]`);
  if (lab) dbl(lab); else A.editDim(dimId);
  await tick(); const box = d.querySelector('.dimdlg');
  if (box) { const i = box.querySelector('.dimed'); i.value = '44'; key('Enter', {}, i); }
  await settle(); await tick();
  const v = sim.part.sketch(sk.id).relations.find(r => r.id === dimId).value;
  check(`Part: Modify box (double-click ${!!lab}), Enter applies`, !!box && v === 44);
}
key('Enter'); await settle(); await tick(); check('Part: Enter exits the sketch', sim.app.state().sketch === null);
await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 10 }); await settle();
change(d.querySelector('#pName'), 'RegPart2'); await tick(); check('Part: name box', S.part.name === 'RegPart2');
{
  const fr = d.querySelector('[data-fi="1"]') || [...d.querySelectorAll('[data-fi]')].pop();
  dbl(fr); await tick(); await settle(); const open = !!S.pe.dlg; key('Escape'); await tick(); await settle();
  check('Part: a feature double-click opens it, Esc cancels', open && !S.pe.dlg);
}
{
  const nf = S.part.feats.length; S.pe.tsel = 0; key('Delete'); await tick();
  const mOpen = d.querySelector('#modal').classList.contains('open');
  const b = [...d.querySelectorAll('#mbox .mf button')].find(x => /Delete all/.test(x.textContent));
  if (b) click(b); await settle(); await tick();
  check('Part: Delete asks, Delete all removes', mOpen && S.part.feats.length < nf);
  key('z', { ctrlKey: true }); await settle(); await tick(); check('Part: Ctrl+Z restores', S.part.feats.length === nf);
}
sim.part.close(); await tick();
const badA = Object.entries(RA).filter(([, v]) => !v).map(([k]) => k);
ok(!badA.length, `with no batch, every UI path works as before (${Object.keys(RA).length} paths)${badA.length ? ' · FAILED: ' + badA.join(', ') : ''}`);
ok(guardStops === 0 && heldSince(n0) === 0, `with no batch, the guard never stopped an event and never showed its toast · stops ${guardStops}, holds ${heldSince(n0)}`);
ok(free(), 'and the probe agrees: nothing is held');

// ================= B. the guard can not get stuck
const RB = {};
const after = async (name, fn) => { let x; try { x = await fn(); } catch (e) { x = e; } await tick(30); RB[name] = `${free() ? 'free' : 'STUCK'}`; return x; };
await reset();
async function reset() { if (S.mode === 'part') { if (S.pe.fi >= 0) await err(() => sim.part.exitSketch()); sim.part.close(); await tick(); } if (S.mode !== 'line') { await err(() => sim.app.setMode('line')); await tick(); } sim.app.new(); await tick(); }
await after('success sync', () => sim.app.batch(() => { add('a'); }));
await after('success async', () => sim.app.batch(async () => { add('a'); await tick(); add('b'); }));
await after('fn throws at once', () => sim.app.batch(() => { add('a'); throw new Error('x'); }));
await after('fn rejects after an await', () => sim.app.batch(async () => { add('a'); await tick(); throw new Error('x'); }));
await after('a failing call (BAD_ARG)', () => sim.app.batch(() => { sim.line.update('nope', {}); }));
await after('a non-function fn', () => sim.app.batch(42));
await after('nested 3 levels, inner fails unhandled', () => sim.app.batch(async () => { await sim.app.batch(async () => { await tick(); await sim.app.batch(async () => { add('c'); await tick(); throw new Error('in'); }); }); }));
await after('nested, inner failure handled', () => sim.app.batch(async () => { await sim.app.batch(async () => { await tick(); throw new Error('in'); }).catch(() => { }); add('k'); }));
await after('a batch joined from a timer', () => sim.app.batch(async () => { setTimeout(() => sim.app.batch(async () => { add('t'); await tick(); }), 5); await tick(60); }));
await after('setMode inside (REFUSED), caught', () => sim.app.batch(async () => { await sim.app.setMode('assembly').catch(() => { }); add('m'); }));
await after('setMode inside (REFUSED), unhandled', () => sim.app.batch(async () => { add('m'); await sim.app.setMode('assembly'); }));
await after('C95: fn left the mode, then failed', () => sim.app.batch(async () => { add('l'); await tick(); A.asm.openAssembly(); await tick(); throw new Error('boom'); }));
await reset();
await after('an undo inside, then a failure', () => sim.app.batch(async () => { add('u'); sim.app.undo(); await tick(); throw new Error('x'); }));
{
  const e1 = () => { throw new Error('handler'); }; sim.app.on('batch', e1);
  await after("a 'batch' handler that throws", () => sim.app.batch(async () => { add('h'); await tick(); }));
  sim.app.off('batch', e1);
  let chained = null; const e2 = e => { if (e.state === 'end' && !chained) chained = sim.app.batch(async () => { add('chained'); await tick(); }); };
  sim.app.on('batch', e2);
  await after("an 'end' handler that starts the next batch", async () => { await sim.app.batch(async () => { add('first'); await tick(); }); await chained; });
  sim.app.off('batch', e2);
  const e3 = e => { if (e.state === 'start') sim.app.setMode('part').catch(() => { }); };
  sim.app.on('batch', e3);
  await after("a 'start' handler whose call is REFUSED", () => sim.app.batch(async () => { add('s'); await tick(); }));
  sim.app.off('batch', e3);
}
await after('ten clients at once, one fails', () => Promise.allSettled(Array.from({ length: 10 }, (_, i) => sim.app.batch(async () => { add('c' + i); await tick(5 * i); if (i === 7) throw new Error('7'); }))));
// REFUSED at the start: a Mate PropertyManager open (Assembly), the run playing
await sim.app.setMode('assembly'); await tick();
await H.ins(H.part('Q1', H.rect(0, 0, 20, 20), 5));
A.openMate(); await tick();
const xm = await after('REFUSED at start: a Mate PropertyManager is open', () => sim.app.batch(() => { }));
A.mateCancel(); await tick();
await after('Assembly: success', () => sim.app.batch(async () => { await A.asm.insertSrc(H.part('Q2', H.rect(0, 0, 10, 10), 5)).catch(() => { }); }));
await after('Assembly: failure, all taken back', () => sim.app.batch(async () => { await tick(); throw new Error('asm'); }));
await sim.app.setMode('line'); await tick();
sim.run.play(); await tick();
const xr = await after('REFUSED at start: the run is playing', () => sim.app.batch(() => { add('r'); }));
sim.run.reset(); await tick();
// Part: success, a failure that rebuilds back, C93 (fn closed the sketch), C95 in Part (fn closed the part), the part busy
await sim.part.open(); await settle();
sim.part.new({ name: 'Stuck' }); await tick();
const sk2 = await sim.part.addSketch({ plane: 'XY', keepOpen: true, entities: [{ type: 'line', a: [0, 0], b: [10, 0] }], relations: [{ type: 'distance', refs: ['L1'], value: 10 }] }); await settle();
const d2 = sk2.relations.find(r => r.type === 'distance').id;
await after('Part: success', () => sim.app.batch(async () => { await sim.part.setDimension(d2, 12); }));
await after('Part: a failure after a rebuild (rolled back)', () => sim.app.batch(async () => { await sim.part.setDimension(d2, 14); await tick(); throw new Error('p'); }));
await after('Part: C93, fn closed the sketch and failed', () => sim.app.batch(async () => { await sim.part.exitSketch(); throw new Error('p'); }));
await after('Part: a failing Part call unhandled', () => sim.app.batch(async () => { sim.part.setDimension(d2, -5); await tick(); }));
{
  const busy = sim.part.rebuild();
  await after('Part: REFUSED or joined while the part rebuilds', () => sim.app.batch(async () => { await tick(); }));
  await err(() => busy); await settle();
}
await after('Part: C95, fn closed the part and failed', () => sim.app.batch(async () => { await tick(); A.part.closePart(); await tick(); throw new Error('left'); }));
const stuck = Object.entries(RB).filter(([, v]) => v !== 'free');
ok(!stuck.length, `the guard never gets stuck: after each of ${Object.keys(RB).length} batches the person's edits work again${stuck.length ? ' · STUCK after: ' + stuck.map(([k]) => k).join(', ') : ''}`);
ok(xm.code === 'REFUSED' && xr.code, `the batches REFUSED at their start leave nothing held (${xm.code}, ${xr.code})`);
H.log('B', JSON.stringify(RB));

// ================= C. held off while a batch works: Assembly, library drag, file drop, Part; events; toasts; C93
await reset();
await sim.app.setMode('assembly'); await tick();
const C1 = (await H.ins(H.part('C1', H.rect(0, 0, 60, 40), 20))).id, C2 = (await H.ins(H.part('C2', H.rect(0, 0, 30, 30), 10))).id;
await err(() => sim.assembly.move(C2, { to: [200, 0, 0] })); await tick();
{
  const nIt = S.doc.items.length, u0 = sim.app.state().undo, docA = JSON.stringify(S.doc.items.map(i => [i.id, i.pos, i.rot, i.fixed]));
  const ev = []; const off = sim.app.on('batch', e => ev.push(e.state + (e.ok != null ? ':' + e.ok : '')));
  const p = sim.app.batch(async () => { await A.asm.insertSrc(H.part('Agent', H.rect(0, 0, 10, 10), 5)); await H.sleep(500); });
  await tick(60);
  const R = {};
  const tryIt = async (name, fn) => { const k = toasts.length, b = JSON.stringify(S.doc.items.map(i => [i.id, i.pos, i.rot, i.fixed])) + S.doc.mates.length + !!S.mate; await fn(); await tick(); R[name] = `${heldSince(k) > 0 ? 'held' : 'NOT held'} ${b === JSON.stringify(S.doc.items.map(i => [i.id, i.pos, i.rot, i.fixed])) + S.doc.mates.length + !!S.mate ? 'same' : 'CHANGED'}`; };
  sim.app.select(C2); await tick();
  await tryIt('M (Mate)', () => key('m'));
  await tryIt('R', () => key('r'));
  await tryIt('U (detach)', () => key('u'));
  await tryIt('Ctrl+D', () => key('d', { ctrlKey: true }));
  await tryIt('ArrowUp', () => key('ArrowUp'));
  await tryIt('right-click Fix', () => { A.menuAt(10, 10, C2); click(row(/^Fix(?! All| Sub)/)); });
  await tryIt('#bMate', () => click(d.querySelector('#bMate')));
  await tryIt('#bFix', () => click(d.querySelector('#bFix')));
  await tryIt('component drag', async () => { const c = H.pt(C2, [15, 15, 10]); await H.drag([c.x, c.y, c.z], 60, 0); });
  await tryIt('STEP file dropped', () => drop([['block.step', BLK]]));
  const bad = Object.entries(R).filter(([, v]) => v !== 'held same');
  ok(!bad.length, `Assembly: the person's edits are held off while a batch works · ${bad.length ? JSON.stringify(bad) : Object.keys(R).join(', ')}`);
  const k = toasts.length;
  sim.app.select(C1); await tick(); const sel = S.sel === C1;
  click(d.querySelector('#bBom')); await tick(); const bom = !!(S.atool && S.atool.k === 'bom'); key('Escape'); await tick();
  click(d.querySelector('#bMeasure')); await tick(); const me = !!S.meas; click(d.querySelector('#bMeasure')); await tick();
  key('3'); key('f'); await tick();
  ok(sel && bom && me && heldSince(k) === 0, `Assembly: selection, Bill of Materials, Measure and the view keys work while it works · ${sel} ${bom} ${me} holds ${heldSince(k)}`);
  const x = await err(() => p); await tick(100);
  off();
  const keep = JSON.stringify(S.doc.items.filter(i => i.name !== 'Agent').map(i => [i.id, i.pos, i.rot, i.fixed]));
  ok(code(x) === 'resolved' && sim.app.state().undo - u0 === 1 && S.doc.items.length === nIt + 1 && keep === docA,
    `Assembly: the batch ends as one step with only the agent's insert · ${code(x)} steps ${sim.app.state().undo - u0} items ${S.doc.items.length} others same ${keep === docA}`);
  ok(ev.join(' ') === 'start end:true', `Assembly: 'batch' events start, end:true · ${ev.join(' ')}`);
}
{
  // the rollback toast in Assembly, and it reaches API clients as a 'toast' event
  const k = toasts.length, n = S.doc.items.length;
  const x = await err(() => sim.app.batch(async () => { await A.asm.insertSrc(H.part('Gone', H.rect(0, 0, 10, 10), 5)); await tick(); throw new Error('asm'); }));
  await tick();
  ok(code(x) === 'Error:asm' && S.doc.items.length === n && toasts.slice(k).some(t => /taken back: its batch failed/.test(t)), `Assembly: a failed batch takes its insert back and the toast (also a 'toast' event) says so · ${S.doc.items.length - n} ${JSON.stringify(toasts.slice(k))}`);
}
{
  // nested batches: one start and one end
  const ev = []; const off = sim.app.on('batch', e => ev.push(e.state));
  await sim.app.batch(async () => { await sim.app.batch(async () => { await sim.app.batch(async () => { await tick(); }); }); });
  await err(() => sim.app.batch(async () => { await sim.app.batch(async () => { await tick(); throw new Error('n'); }); }));
  off();
  ok(ev.join(' ') === 'start end start end', `nested batches send one start and one end each time · ${ev.join(' ')}`);
}
// a library drag started before the batch and let go while it works: nothing is inserted, the toast says why
await sim.app.setMode('line'); await tick(); sim.app.new(); await tick();
{
  d.body.classList.add('libOpen'); await tick();
  const en = d.querySelector('#libList .ent[data-pre="box"]') || d.querySelector('#libList .ent');
  en.dispatchEvent(pe('pointerdown', 5, 5)); for (let k = 1; k <= 3; k++) w.dispatchEvent(pe('pointermove', 100 * k, 70 * k));
  const k = toasts.length, n = sim.line.list().length;
  const p = sim.app.batch(async () => { add('Agent'); await H.sleep(200); });
  await tick(); H.cv.dispatchEvent(pe('pointerup', 500, 350, { buttons: 0 })); await tick();
  const mid = sim.line.list().length;
  await p; await tick();
  ok(mid === n + 1 && heldSince(k) > 0 && names() === 'Agent' && d.querySelector('#ghost').style.display === 'none', `a library drag let go while a batch works inserts nothing (toast), the ghost goes · [${names()}] holds ${heldSince(k)}`);
  // a press on a library entry while it works does not start a drag
  const p2 = sim.app.batch(async () => { await H.sleep(150); });
  await tick(); const k2 = toasts.length;
  en.dispatchEvent(pe('pointerdown', 5, 5)); for (let i = 1; i <= 3; i++) w.dispatchEvent(pe('pointermove', 100 * i, 70 * i)); H.cv.dispatchEvent(pe('pointerup', 500, 350, { buttons: 0 })); await tick();
  await p2;
  ok(names() === 'Agent' && heldSince(k2) > 0, `a library drag started while a batch works is held · [${names()}]`);
  // the Layout batch: Space / Home / . held, Escape and Tab not
  const p3 = sim.app.batch(async () => { await H.sleep(150); }); await tick();
  const k3 = toasts.length; key(' '); key('Home'); key('.'); await tick(); const h3 = heldSince(k3), run = sim.app.state().run;
  const k4 = toasts.length; key('Escape'); key('Tab'); key('F1'); await tick(); const h4 = heldSince(k4); key('Escape'); await tick();
  await p3;
  ok(h3 === 3 && run === 'ready' && h4 === 0, `the run keys are held (${h3}, run ${run}); Escape, Tab, F1 are not (${h4})`);
}
// Part: a drawing click in the open sketch, a dimension and a relation row double-click are held; C93 variations
await sim.part.open(); await settle();
sim.part.new({ name: 'C133' }); await tick();
const s1 = await sim.part.addSketch({ plane: 'XY', keepOpen: true, entities: [{ type: 'rect', p1: [0, 0], p2: [30, 20] }], relations: [{ type: 'distance', refs: ['L1'], value: 30 }] }); await settle();
const dd = s1.relations.find(r => r.type === 'distance').id;
{
  const u1 = S.pe.undo.length, ents = sim.part.sketch(s1.id).entities.length;
  const p = sim.app.batch(async () => { await sim.part.setDimension(dd, 32); await H.sleep(300); });
  await tick(60); await settle();
  const R = {};
  const tryIt = async (name, fn) => { const k = toasts.length, b = `${S.pe.undo.length}|${sim.part.sketch(s1.id).entities.length}|${!!d.querySelector('.dimdlg')}|${!!S.pe.dlg}`; await fn(); await tick(); R[name] = `${heldSince(k) > 0 ? 'held' : 'NOT held'} ${b === `${S.pe.undo.length}|${sim.part.sketch(s1.id).entities.length}|${!!d.querySelector('.dimdlg')}|${!!S.pe.dlg}` ? 'same' : 'CHANGED'}`; };
  key('l'); await tick();
  await tryIt('a Line tool click on the sketch', () => { H.cv.dispatchEvent(pe('pointerdown', 500, 350)); H.cv.dispatchEvent(pe('pointerup', 500, 350, { buttons: 0 })); });
  key('Escape'); await tick();
  const lab = d.querySelector(`.dim[data-k="${dd}"]`);
  if (lab) await tryIt('a dimension double-click', () => dbl(lab));
  const crow = d.querySelector(`.crow[data-k="${dd}"],.lrow[data-k="${dd}"]`);
  if (crow) await tryIt('a relation row double-click', () => dbl(crow));
  await tryIt('Ctrl+Y', () => key('y', { ctrlKey: true }));
  const pn0 = S.part.name; change(d.querySelector('#pName'), 'Typed part name'); await tick();
  const bad = Object.entries(R).filter(([, v]) => v !== 'held same');
  ok(!bad.length && Object.keys(R).length >= 3, `Part: drawing, double-click edits and Ctrl+Y are held while a batch works · ${bad.length ? JSON.stringify(bad) : Object.keys(R).join(', ')}`);
  const x = await err(() => p); await settle();
  await tick(100); R98 = `Part name box "${d.querySelector('#pName').value}", part "${S.part.name}" (was "${pn0}")`;
  ok(code(x) === 'resolved' && S.pe.undo.length - u1 === 1 && sim.part.sketch(s1.id).entities.length === ents, `Part: the batch is one step, nothing of the person's in it · ${code(x)} ${S.pe.undo.length - u1}`);
}
{
  // C93 variations. (i) fn opened another sketch and failed: the one open at the start is open again
  await sim.part.exitSketch(); await settle();
  const s2 = await sim.part.addSketch({ plane: 'XZ', entities: [{ type: 'circle', c: [0, 0], r: 5 }] }); await settle();
  await sim.part.editSketch(s1.id); await settle();
  const x1 = await err(() => sim.app.batch(async () => { await sim.part.exitSketch(); await sim.part.editSketch(s2.id); await sim.part.sketchAdd([{ type: 'circle', c: [9, 9], r: 1 }]); throw new Error('i'); }));
  await settle();
  const st1 = sim.app.state().sketch;
  // (ii) no sketch open at the start, fn opened one and failed: none is open after
  await sim.part.exitSketch(); await settle();
  const x2 = await err(() => sim.app.batch(async () => { await sim.part.editSketch(s2.id); await tick(); throw new Error('ii'); }));
  await settle();
  const st2 = sim.app.state().sketch;
  // the agent's retry of the same batch (without the failure) after that
  const x2r = await err(() => sim.app.batch(async () => { await sim.part.editSketch(s2.id); await sim.part.sketchAdd([{ type: 'circle', c: [7, 7], r: 1 }]); })); await settle();
  H.log('C99 retry', code(x2r), x2r.message || '');
  if (S.pe.fi >= 0) { await sim.part.exitSketch(); await settle(); }
  // (iii) fn closed the sketch and succeeded: it stays closed
  await sim.part.editSketch(s1.id); await settle();
  await sim.app.batch(async () => { await sim.part.exitSketch(); }); await settle();
  const st3 = sim.app.state().sketch;
  // (iv) the sketch open at the start removed by fn, which then fails: it is back and open again
  await sim.part.editSketch(s2.id); await settle();
  const nf = S.part.feats.length, k = toasts.length;
  const x4 = await err(() => sim.app.batch(async () => { await sim.part.exitSketch(); await sim.part.removeFeature(s2.id); await tick(); throw new Error('iv'); }));
  await settle();
  const st4 = sim.app.state().sketch, told = toasts.slice(k).some(t => /taken back: its batch failed/.test(t));
  ok(code(x1) === 'Error:i' && st1 === s1.id && st3 === null && code(x4) === 'Error:iv' && st4 === s2.id && S.part.feats.length === nf && told,
    `C93 variations: another sketch opened by fn → ${st1} (want ${s1.id}); closed by a batch that succeeds → ${st3}; the open sketch removed by fn → ${st4} (want ${s2.id}), ${S.part.feats.length}/${nf} features, toast ${told}`);
  ok(code(x2) === 'Error:ii' && st2 === null, `C99 no sketch open when a Part batch starts, fn opens one (editSketch) and fails: the sketch stays open (${st2}), though a failed batch is documented as taking back everything it changed and C93 puts back the sketch that was open; state().sketch is not what it was (the agent's retry: ${code(x2r)})`);
}
if (S.pe.fi >= 0) { await sim.part.exitSketch(); await settle(); }
sim.part.close(); await tick();

// ================= D. new bugs
await reset();
{
  // C96: Save, Ctrl+S, Export image while a batch works: the button is allowed, but download()'s own <a download>.click()
  // is a click with no API call running, so the guard holds it (no file), and the app still toasts "Downloaded …"
  const k = toasts.length, n = downloads();
  const p = sim.app.batch(async () => { add('Agent'); await H.sleep(200); });
  await tick();
  click(d.querySelector('#bSave')); await tick();
  key('s', { ctrlKey: true }); await tick();
  await p; await tick();
  const ts = toasts.slice(k);
  H.log('C96', downloads() - n, JSON.stringify(ts));
  ok(downloads() - n === 2 && !ts.some(t => HOLD.test(t)), `C96 Save (the button, Ctrl+S) while an agent's batch works: the guard holds the download link's own click, so no file is saved, yet the toast says "${ts.find(t => /Downloaded/.test(t)) || ''}" (with "An agent is making changes…"); the same for Export image, Save Part, STEP export, Library Export / Pack and Go, and the video file of Record (sim.record.stop resolves as saved) · files ${downloads() - n} of 2`);
}
{
  // C98: the name box held while a batch works keeps the typed name: after the batch it still shows it, while the
  // document keeps its title (Save then writes the old one)
  sim.app.setTitle('Before'); await tick();
  const p = sim.app.batch(async () => { add('Agent2'); await H.sleep(150); });
  await tick();
  const t = d.querySelector('#title'); change(t, 'Typed while held'); await tick();
  await p; await tick(100);
  H.log('C98', t.value, sim.app.state().title, R98);
  ok(t.value === sim.app.state().title && !/Typed part name/.test(R98), `C98 a name typed in the name box while an agent's batch works is held off (toast), but the box keeps showing "${t.value}" after the batch while the document is still called "${sim.app.state().title}" (${R98}): the held field should show the document's value again`);
}
{
  // C97: a batch whose fn never settles (an agent that waits for something that never comes, such as a 'change' event,
  // which the documentation says comes only when the batch ends) holds the person's edits for good
  const p = sim.app.batch(async () => { add('Waits'); await new Promise(r => { sim.app.on('change', () => r()); }); });
  let settled = false, x97 = null; p.then(() => { settled = true; }, e => { settled = true; x97 = e; });
  await H.sleep(3000);
  const st = holds(), barOn = !d.querySelector('#agentBar').hidden;
  // decided (round 14): the "Agent working…" bar's Stop takes the app back: the batch rejects ABORTED, all taken back
  click(d.querySelector('#agentStop')); await tick(100);
  H.log('C97', 'held', st, 'bar', barOn, 'settled', settled, x97 && x97.code, 'batch', sim.app.state().batch);
  ok(st && barOn && settled && x97 && x97.code === 'ABORTED' && x97.details.retry === false && free() && !/Waits/.test(names()), `C97 a batch whose fn never settles holds the person's edits, with the "Agent working…" bar; its Stop rejects the batch with ABORTED, takes it back and frees the app · held ${st}, bar ${barOn}, ${x97 && x97.code}, batch ${sim.app.state().batch}, ${names()}`);
}
H.end();
