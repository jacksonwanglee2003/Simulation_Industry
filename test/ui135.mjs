// Agent C round 14 — B's round 13 fixes (C96–C99) checked with variations:
// A. the "Agent working…" bar: shown only after 250 ms, hidden at the end, Stop pressed twice / with no batch,
//    the 'stopping' look, the 'batch' end event's code (ABORTED, TIMEOUT), only one start / end for nested batches;
// B. every save / export path while a batch works and with none (Layout, Assembly, Library, Part, Record's video):
//    a file and "Downloaded …" each time, never the hold toast;
// C. Stop and TIMEOUT in Layout, Assembly, Library and Part with calls still working (queued Part kernel calls, an
//    insert reading its file, a sync call after the stop), nested batches, the guard released, nothing written later,
//    a fn that keeps calling after the stop, unhandled rejections;
// D. the fn argument ({ signal }): an API function given as fn; opts null;
// E. C98 variations (a select, a field focused before the batch, Enter in a Properties field);
// F. C99 variations (Stop with a sketch fn opened, a sketch open at the start, a PropertyManager fn left open);
// G. regression: with no batch the bar never shows (calls, Part kernel work, the person's edits), nothing is held.
// New bugs: C101 (Storage dialog's Export Library held), C102 (null for an optional opts is INTERNAL, API-wide),
// C103 (a held select whose drawn value has no `selected` keeps the person's choice). C100 is in ui136.
import { asmHarness } from './lib/asm-harness.mjs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const H = await asmHarness({
  env: null, setup(w) {
    w.HTMLCanvasElement.prototype.toDataURL = function (t) { return `data:${t || 'image/png'};base64,` + 'A'.repeat(300); };
    class MR {
      static isTypeSupported(t) { return /webm/.test(t); }
      constructor(stream, opt) { this.mimeType = opt.mimeType || 'video/webm'; this.state = 'inactive'; }
      start() { this.state = 'recording'; this.iv = setInterval(() => this.ondataavailable && this.ondataavailable({ data: new w.Blob([new Uint8Array(100)], { type: this.mimeType }) }), 20); }
      stop() { clearInterval(this.iv); this.state = 'inactive'; setTimeout(() => { this.onstop && this.onstop(); }, 5); }
    }
    w.MediaRecorder = MR;
    w.HTMLCanvasElement.prototype.captureStream = () => ({ getTracks: () => [{ stop() { } }] });
  },
});
const { ok, w, d } = H, sim = w.sim, S = w.__app.S;
const tick = (ms = 20) => H.sleep(ms);
const settle = () => H.until(() => !S.pe || !S.pe.busy, 120000);
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
const code = x => x && x.code || (x instanceof w.Error || x instanceof Error ? 'Error:' + x.message : 'resolved');
const names = () => sim.line.list().map(i => i.name).join(',');
const add = n => sim.line.add({ preset: 'box', name: n });
const HOLD = /An agent is making changes\. Try again in a moment\./;
const toasts = []; sim.app.on('toast', t => toasts.push(String(t.text)));
const heldSince = n => toasts.slice(n).filter(t => HOLD.test(t)).length;
const key = (k, o = {}, el = d.body) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));
const click = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
const change = (el, v) => { el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
const anchors = []; d.addEventListener('click', e => { if (e.target.tagName === 'A' && e.target.hasAttribute('download')) anchors.push(e.target.download); }, true);
let trap = false; d.addEventListener('keydown', e => { if (trap) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
const holds = () => { const n = toasts.length; trap = true; try { key('y', { ctrlKey: true }); } finally { trap = false; } return heldSince(n) > 0; };
const free = () => !holds() && sim.app.state().batch === false && w.__app && !barOn();
const barEl = () => d.querySelector('#agentBar');
const barOn = () => !barEl().hidden;
const stopBtn = () => d.querySelector('#agentStop');
const row = re => [...d.querySelectorAll('#cmenu button')].find(b => re.test(b.textContent.trim()));
// every time the bar shows (attribute hidden removed)
let barShown = 0; new w.MutationObserver(() => { if (!barEl().hidden) barShown++; }).observe(barEl(), { attributes: true, attributeFilter: ['hidden'] });
const bev = []; sim.app.on('batch', e => bev.push(e));
// a batch that waits until released (or for good), and its outcome
const hang = (body, o) => {
  let rel; const gate = new Promise(r => { rel = r; });
  const st = { x: undefined, settled: false };
  const p = sim.app.batch(async a => { if (body) await body(a); await gate; }, o);
  p.then(v => { st.settled = true; st.x = { ok: v }; }, e => { st.settled = true; st.x = e; });
  return { p, st, rel };
};

sim.app.new(); await tick();
add('Mine'); await tick();

// ================= A. the bar
{
  // shows only after 250 ms
  const b0 = barShown, h = hang(() => { add('A1'); });
  await tick(150); const at150 = barOn();
  await tick(250); const at400 = barOn(), held = holds();
  h.rel(); await h.p; await tick();
  ok(!at150 && at400 && held && !barOn() && barShown - b0 === 1, `the bar shows after 250 ms (at 150 ms ${at150}, at 400 ms ${at400}) and is hidden when the batch ends (${barOn()})`);
  sim.app.undo(); await tick();
  // a batch of 200 ms, then another right after: the first never shows the bar, the timer of the first does not show it for the second early
  const b1 = barShown;
  await sim.app.batch(async () => { add('Short'); await tick(200); });
  const h2 = hang(() => { add('Second'); });
  await tick(120); const early = barOn();
  await tick(250); const later = barOn();
  h2.rel(); await h2.p; await tick();
  ok(barShown - b1 === 1 && !early && later, `a 200 ms batch shows no bar; the next one shows it only after its own 250 ms (at 120 ms ${early}, later ${later}) · shown ${barShown - b1}×`);
  sim.app.undo(); sim.app.undo(); await tick();
  ok(names() === 'Mine', `back to the start · ${names()}`);
}
{
  // Stop pressed twice; the 'stopping' look while it is taken back; Stop with no batch does nothing
  const e0 = bev.length, k = toasts.length;
  const h = hang(() => { add('S1'); });
  await tick(300);
  click(stopBtn()); const stopping = barEl().classList.contains('stopping');
  click(stopBtn());
  await H.until(() => h.st.settled, 15000); await tick();
  const evs = bev.slice(e0);
  ok(code(h.st.x) === 'ABORTED' && stopping && !barEl().classList.contains('stopping') && free() && names() === 'Mine', `Stop: ABORTED, the bar looks 'stopping' until the end, then it is hidden and the look cleared · ${code(h.st.x)} ${stopping}`);
  ok(evs.length === 2 && evs[0].state === 'start' && evs[1].state === 'end' && evs[1].ok === false && evs[1].code === 'ABORTED' && toasts.slice(k).filter(t => /Stopped the agent's batch/.test(t)).length === 1, `Stop pressed twice: one 'batch' start and one end { ok: false, code: 'ABORTED' }, one toast · ${JSON.stringify(evs)} ${JSON.stringify(toasts.slice(k))}`);
  const k2 = toasts.length, u0 = sim.app.state().undo;
  click(stopBtn()); await tick();
  ok(toasts.length === k2 && sim.app.state().undo === u0 && names() === 'Mine' && free(), `Stop with no batch does nothing · ${JSON.stringify(toasts.slice(k2))}`);
  // TIMEOUT's end event, and a nested batch: one start and one end
  const e1 = bev.length;
  const x = await err(() => sim.app.batch(async () => { add('T'); await sim.app.batch(async () => { add('TN'); await new Promise(r => setTimeout(r, 2000)); }); }, { timeout: 0.4 }));
  await tick(100);
  const ev2 = bev.slice(e1);
  ok(code(x) === 'TIMEOUT' && ev2.length === 2 && ev2[1].code === 'TIMEOUT' && ev2[1].ok === false && names() === 'Mine', `TIMEOUT with a nested batch working: one start, one end { code: 'TIMEOUT' }, all taken back · ${code(x)} ${JSON.stringify(ev2)} ${names()}`);
  await tick(2100); // the nested fn wakes up
  ok(names() === 'Mine' && free(), `the nested fn that woke up after the stop added nothing · ${names()}`);
  // a successful batch's end has no code
  const e2 = bev.length; await sim.app.batch(() => { add('OK'); }); const ev3 = bev.slice(e2);
  ok(ev3.length === 2 && ev3[1].ok === true && !('code' in ev3[1]), `a successful batch ends { ok: true } with no code · ${JSON.stringify(ev3)}`);
  sim.app.undo(); await tick();
}

// ================= C. Layout: a fn that keeps calling after the stop; un-awaited calls; unhandled rejections
{
  const u0 = sim.app.state().undo, un0 = unhandled.length; const got = [];
  const p = sim.app.batch(async ({ signal }) => {
    add('L1');
    sim.app.batch(async () => { add('L2'); await tick(5000); }).catch(e => got.push('nested ' + e.code));
    while (!signal.aborted) await tick(30);
    got.push('aborted');
    // a careless fn goes on: during the stop window its calls are refused; once the batch has ended they are ordinary
    try { add('AfterStop'); got.push('added'); } catch (e) { got.push(e.code); }
  });
  let x = null; p.catch(e => { x = e; });
  await tick(300); click(stopBtn());
  await H.until(() => x, 15000); await tick(100);
  ok(code(x) === 'ABORTED' && names() === 'Mine' && sim.app.state().undo === u0 && free(), `Layout Stop with a nested batch still working: all taken back · ${code(x)} ${names()}`);
  H.log('careless fn', got.join(' | '));
  ok(got[0] === 'aborted' || got.includes('aborted'), `fn sees signal.aborted · ${got}`);
  await tick(5200);
  ok(got.includes('nested ABORTED'), `the nested batch's own Promise rejects ABORTED · ${got}`);
  ok(unhandled.length === un0, `no unhandled rejection from the stopped batch · ${unhandled.slice(un0)}`);
  if (/AfterStop/.test(names())) { sim.app.undo(); await tick(); }
}
{
  // un-awaited Part-like async calls in Layout: library.insert not awaited, rejected later with ABORTED, no unhandled rejection
  const un0 = unhandled.length, c = sim.library.list()[0];
  const n0 = sim.line.list().length;
  const h = hang(() => { sim.library.insert(c.id).then(() => { }, () => { }); });
  await tick(1); click(stopBtn());
  await H.until(() => h.st.settled, 15000); await tick(500);
  ok(code(h.st.x) === 'ABORTED' && sim.line.list().length === n0 && free() && unhandled.length === un0, `Stop right after an un-awaited library.insert: nothing inserted, nothing unhandled · ${code(h.st.x)} ${sim.line.list().length - n0} ${unhandled.slice(un0)}`);
}

// ================= D. the fn argument
{
  add('U1'); await tick();
  const x = await err(() => sim.app.batch(sim.app.undo));
  H.log('batch(sim.app.undo)', code(x), x && x.message);
  ok(true, `(suggestion) sim.app.batch(sim.app.undo) → ${code(x)}: fn now gets { signal }, so an API function given as fn sees an extra argument · ${x && x.message}`);
  const y = await err(() => sim.app.batch(() => sim.app.undo()));
  ok(code(y) === 'resolved' && names() === 'Mine', `sim.app.batch(() => sim.app.undo()) works · ${code(y)} ${names()}`);
  const z = await err(() => sim.app.batch(() => 1, null));
  ok(code(z) === 'resolved' || code(z) === 'BAD_ARG', `C102 sim.app.batch(fn, null): resolved or BAD_ARG, not INTERNAL · ${code(z)} ${z && z.message || ''}`);
  const z2 = await err(() => sim.app.batch(() => 2, undefined)), z3 = await err(() => sim.app.batch(() => 3, { timeout: 3600 }));
  ok(code(z2) === 'resolved' && code(z3) === 'resolved' && free(), `opts undefined and timeout 3600 are fine · ${code(z2)} ${code(z3)}`);
}

// ================= B. saves and exports, with a batch working and with none (Layout)
const tryPaths = async (label, paths, inBatch, body = () => { add('Bx'); }, after = async () => { sim.app.undo(); await tick(); }) => {
  const res = {};
  for (const [n, fn] of paths) {
    let h = null;
    if (inBatch) { h = hang(body); await tick(30); }
    const a0 = anchors.length, k = toasts.length;
    await fn(); await tick(60);
    const ts = toasts.slice(k);
    res[n] = `${anchors.length - a0}${ts.some(t => /^Downloaded /.test(t)) ? 'D' : ''}${heldSince(k) ? 'H' : ''}`;
    if (d.querySelector('#modal').classList.contains('open')) { const c = [...d.querySelectorAll('#mbox .mf button')].find(b => /Close|Cancel/.test(b.textContent)); if (c) click(c); else d.querySelector('#modal').classList.remove('open'); }
    d.querySelector('#cmenu').classList.remove('open');
    if (h) { h.rel(); await h.p; await tick(); await after(); }
  }
  return res;
};
const good = r => Object.entries(r).filter(([, v]) => !/^[1-9]\d*D$/.test(v));
const LAY = [
  ['Save', () => click(d.querySelector('#bSave'))],
  ['Ctrl+S', () => key('s', { ctrlKey: true })],
  ['Export image', () => click(d.querySelector('#bPng'))],
  ['Library Export', () => { d.body.classList.add('libOpen'); click(d.querySelector('#lExport')); }],
  ['Pack and Go', async () => { click(d.querySelector('#lPack')); await tick(300); }],
  ['Export Component… (right-click)', async () => { const en = d.querySelector('#libList .ent'); en.dispatchEvent(new w.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 50, clientY: 50 })); await tick(); const r = row(/^Export Component…/); if (r) click(r); }],
  ['Select several → Export', async () => { click(d.querySelector('#lPick')); await tick(); const cb = d.querySelector('#libList [data-lsel]'); if (cb) { cb.checked = true; cb.dispatchEvent(new w.Event('change', { bubbles: true })); click(cb); } await tick(); const ex = d.querySelector('#lSelExp'); if (ex && !ex.disabled) click(ex); await tick(); click(d.querySelector('#lPick')); }],
  ['Storage → Export Library', async () => { click(d.querySelector('#lStorage')); await tick(300); const b = [...d.querySelectorAll('#mbox .mf button')].find(x => /Export Library/.test(x.textContent)); if (b) click(b); }],
];
{
  const out = await tryPaths('layout none', LAY, false), inb = await tryPaths('layout batch', LAY, true);
  H.log('Layout no batch', JSON.stringify(out)); H.log('Layout batch', JSON.stringify(inb));
  const ex = ['API library.export'];
  ok(!good(out).filter(([n]) => !ex.includes(n)).length, `Layout, no batch: every save / export downloads its file and says Downloaded · ${JSON.stringify(out)}`);
  const badB = good(inb).filter(([n]) => !ex.includes(n));
  ok(!badB.length, `C101 Layout, while a batch works: every save / export downloads its file, says Downloaded, never the hold toast · ${JSON.stringify(inb)} (bad: ${JSON.stringify(badB)})`);
}
{
  // Statistics' Export CSV, with events from a run, while a batch works
  sim.line.loadSample(); await tick(200);
  // a paused run (events to export) refuses a batch (RUNNING), so the CSV is checked with no batch only
  sim.run.step(300); await tick();
  H.log('events', sim.run.events().length);
  click(d.querySelector('#bStats')); await tick();
  const a0 = anchors.length; const cs = d.querySelector('#sCsv'); if (cs) click(cs); await tick();
  ok(!!cs && anchors.length - a0 === 1, `Statistics Export CSV (no batch) downloads · ${anchors.length - a0}`);
  click(d.querySelector('#bStats')); await tick();
  sim.run.reset(); await tick();
  sim.app.new(); await tick(); add('Mine'); await tick();
}
{
  // Record: started before the batch, stopped while it works by the button, by the badge, and by sim.record.stop inside fn
  const res = {};
  for (const [n, how] of [['#bRec', () => click(d.querySelector('#bRec'))], ['#recBadge', () => click(d.querySelector('#recBadge'))], ['record.stop in fn', null]]) {
    sim.record.start(); await tick(120);
    const a0 = anchors.length, k = toasts.length;
    let v = null;
    if (how) { const h = hang(() => { add('R'); }); await tick(30); how(); await tick(200); h.rel(); await h.p; await tick(); sim.app.undo(); await tick(); }
    else { await sim.app.batch(async () => { add('R'); v = await sim.record.stop(); }); await tick(100); sim.app.undo(); await tick(); }
    const ts = toasts.slice(k);
    res[n] = `${anchors.filter((x, i) => i >= a0 && /\.webm$/.test(x)).length}${ts.some(t => /^Downloaded .*webm/.test(t)) ? 'D' : ''}${heldSince(k) ? 'H' : ''}${d.querySelector('#modal').classList.contains('open') ? 'M' : ''}`;
    if (v) res[n] += ' ' + v.name;
    d.querySelector('#modal').classList.remove('open');
    if (sim.record.state && sim.record.state().recording) await sim.record.stop();
  }
  H.log('record', JSON.stringify(res));
  ok(Object.values(res).every(v => /^1D( |$)/.test(v)), `Record's video while a batch works (stopped by the button, the badge, sim.record.stop inside fn): downloaded, "Downloaded", no hold toast, no fallback · ${JSON.stringify(res)}`);
  ok(names() === 'Mine', `back to the start · ${names()}`);
}

// ================= E. C98 variations (Layout)
{
  sim.app.select(sim.line.list()[0].id); await tick();
  const h = hang(() => { add('E1'); }); await tick(50);
  // the pane is drawn again by the batch's add: the fields as they are now; one focused, typed into while it works
  const sel = d.querySelector('#pane select'), num = d.querySelector('#pane input[data-k="pos.0"]');
  H.log('C98 fields', !!num, sel && (sel.id || sel.getAttribute('data-k') || sel.outerHTML.slice(0, 80)));
  if (num) num.dispatchEvent(new w.FocusEvent('focusin', { bubbles: true }));
  const v0 = num && num.value;
  let r1 = null, r2 = null, r3 = null, s0 = null;
  if (num) { change(num, '777'); r1 = num.value; num.value = '778'; key('Enter', {}, num); r2 = num.value; }
  if (sel) { s0 = sel.value; const o = [...sel.options].find(x => x.value !== sel.value); if (o) { change(sel, o.value); r3 = sel.value; } }
  h.rel(); await h.p; await tick();
  const selAfter = d.querySelector('#pane select'); H.log('select after the batch', selAfter && selAfter.value, [...(selAfter ? selAfter.options : [])].map(o => `${o.value}${o.defaultSelected ? '*' : ''}`).join(' '));
  const selShown = selAfter ? selAfter.value : null, mineDoc = S.doc.items.find(i => i.name === 'Mine');
  H.log('Mine in the document', JSON.stringify({ parent: mineDoc.parent, on: mineDoc.on }));
  sim.app.undo(); await tick();
  ok(!!num && r1 === v0 && r2 === v0, `C98 a Properties field focused before the batch: a held change and a held Enter show its value again (${v0} → ${r1}, ${r2})`);
  ok(!sel || r3 === s0, `C103 (C98) a Properties select held (while the batch works) shows its value again · ${s0} → ${r3} ${sel ? sel.getAttribute('data-k') : '(no select)'}; after the batch: ${selShown}, the document: ${JSON.stringify(mineDoc.parent || mineDoc.on || null)}`);
  // outside a batch the same field change works (no restore)
  const num2 = d.querySelector('#pane input[data-k="pos.0"]');
  if (num2) { const num = num2; num.dispatchEvent(new w.FocusEvent('focusin', { bubbles: true })); const u0 = sim.app.state().undo; change(num, String(+v0 + 5)); await tick(); ok(sim.app.state().undo === u0 + 1, `outside a batch the field change is applied · undo +${sim.app.state().undo - u0}`); sim.app.undo(); await tick(); }
  sim.app.select(null); await tick();
}

// ================= C. Library environment: Stop with an insert and a motion change
{
  sim.library.edit('slide-unit'); await tick(300);
  const m0 = JSON.stringify(sim.library.motions()), n0 = sim.assembly.list().length, u0 = sim.app.state().undo;
  const mot = sim.library.motions()[0];
  let ins = null;
  const h = hang(() => { sim.library.updateMotion(mot.id, { v: 33 }); ins = sim.assembly.insert({ part: H.part('LateL', H.rect(0, 0, 10, 10), 5) }); ins.catch(() => { }); });
  await tick(1); click(stopBtn());
  await H.until(() => h.st.settled, 30000); await tick(300);
  const xi = await err(() => ins);
  ok(code(h.st.x) === 'ABORTED' && code(xi) === 'ABORTED' && JSON.stringify(sim.library.motions()) === m0 && sim.assembly.list().length === n0 && sim.app.state().undo === u0 && free() && sim.app.getMode() === 'library',
    `Library: Stop with a motion changed and an insert reading: all taken back, nothing inserted, still in Library · ${code(h.st.x)} ${code(xi)} ${sim.assembly.list().length - n0} undo ${sim.app.state().undo - u0}`);
  await tick(800);
  ok(sim.assembly.list().length === n0, `nothing lands later · ${sim.assembly.list().length - n0}`);
  // TIMEOUT the same
  const x = await err(() => sim.app.batch(async () => { sim.library.updateMotion(mot.id, { v: 44 }); await new Promise(() => { }); }, { timeout: 0.3 }));
  ok(code(x) === 'TIMEOUT' && JSON.stringify(sim.library.motions()) === m0 && free(), `Library TIMEOUT: taken back · ${code(x)}`);
  // downloads in Library environment while a batch works
  const r = await tryPaths('library', [['Save', () => click(d.querySelector('#bSave'))], ['Ctrl+S', () => key('s', { ctrlKey: true })]], true, () => { sim.library.updateMotion(mot.id, { v: 55 }); });
  H.log('library downloads', JSON.stringify(r), JSON.stringify(sim.library.motions()[0].v));
  ok(!good(r).length, `Library environment: Save and Ctrl+S while a batch works download · ${JSON.stringify(r)}`);
  sim.library.close(); await tick(200);
}

// ================= C. Assembly: Stop with two inserts, one awaited; downloads
await sim.app.setMode('assembly'); await tick();
const C1 = (await H.ins(H.part('C1', H.rect(0, 0, 60, 40), 20))).id;
{
  const n = S.doc.items.length, u0 = sim.app.state().undo; const got = [];
  const p = sim.app.batch(async ({ signal }) => {
    await sim.assembly.insert({ part: H.part('First', H.rect(0, 0, 20, 20), 5) });
    got.push('first in');
    const two = sim.assembly.insert({ part: H.part('Second', H.rect(0, 0, 20, 20), 5) });
    click(stopBtn()); // the person presses Stop while the second insert reads its file
    try { await two; got.push('second in'); } catch (e) { got.push('second ' + e.code); }
    got.push('signal ' + signal.aborted);
    await new Promise(() => { });
  });
  let x = null; p.catch(e => { x = e; });
  await H.until(() => x, 30000); await tick(500);
  ok(code(x) === 'ABORTED' && S.doc.items.length === n && sim.app.state().undo === u0 && free(), `Assembly: Stop after one insert landed and one reads: both taken back · ${code(x)} ${S.doc.items.length - n} [${got}]`);
  await tick(1000);
  ok(S.doc.items.length === n && got.includes('second ABORTED') && got.includes('signal true'), `the second insert rejects ABORTED and never lands; fn's signal is aborted (fn saw: ${got})`);
  const r = await tryPaths('asm', [['Save', () => click(d.querySelector('#bSave'))], ['Ctrl+S', () => key('s', { ctrlKey: true })], ['STEP', async () => { click(d.querySelector('#bAsmStep')); await H.until(() => toasts.slice(-1)[0] && /Downloaded|STEP/.test(toasts.slice(-1)[0]), 20000); await tick(200); }],
    ['BOM CSV', async () => { click(d.querySelector('#bBom')); await tick(); const c = d.querySelector('#atCsv'); if (c) click(c); await tick(); const cl = d.querySelector('#atClose'); if (cl) click(cl); await tick(); }]], true, () => { }, async () => { });
  H.log('asm downloads', JSON.stringify(r));
  ok(!good(r).length, `Assembly while a batch works: Save, Ctrl+S, STEP export, BOM CSV download · ${JSON.stringify(r)}`);
}
await sim.app.setMode('line'); await tick();

// ================= C/F. Part
await sim.part.open(); await settle();
sim.part.new({ name: 'P135' }); await tick();
const s1 = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [30, 20] }] }); await settle();
const s2 = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [50, 50], r: 5 }] }); await settle();
{
  // three kernel calls queued, the first awaited: Stop while the second works; none lands
  const nf = S.part.feats.length, u0 = S.pe.undo.length, part0 = JSON.stringify(S.part); const fx = [];
  const p = sim.app.batch(async () => {
    await sim.part.addFeature({ type: 'extrude', sketch: s1.id, d: 10 });
    for (const [sk, dd] of [[s2.id, 4], [s1.id, 2]]) { const q = sim.part.addFeature({ type: 'extrude', sketch: sk, d: dd }); q.catch(() => { }); fx.push(q); }
    await new Promise(() => { });
  });
  let y = null; p.catch(e => { y = e; });
  await H.until(() => fx.length === 2, 60000); await tick(5); click(stopBtn());
  await H.until(() => y, 60000); await settle(); await tick(300); await settle();
  const xs = []; for (const q of fx) xs.push(code(await err(() => q)));
  ok(code(y) === 'ABORTED' && xs.every(c => c === 'ABORTED') && S.part.feats.length === nf && S.pe.undo.length === u0 && JSON.stringify(S.part) === part0 && !S.pe.dlg && free(),
    `Part: Stop with one extrude done and two queued: all reject ABORTED, the part as it was · ${code(y)} [${xs}] feats ${S.part.feats.length - nf} undo ${S.pe.undo.length - u0}`);
  await tick(1500); await settle();
  ok(S.part.feats.length === nf && JSON.stringify(S.part) === part0, `nothing lands later · ${S.part.feats.length - nf}`);
  // TIMEOUT with a kernel call working
  const t0 = Date.now();
  const z = await err(() => sim.app.batch(async () => { await sim.part.addFeature({ type: 'extrude', sketch: s1.id, d: 7 }); sim.part.addFeature({ type: 'extrude', sketch: s2.id, d: 3 }).catch(() => { }); await new Promise(() => { }); }, { timeout: 1.5 }));
  await settle(); await tick(300); await settle();
  ok(code(z) === 'TIMEOUT' && S.part.feats.length === nf && JSON.stringify(S.part) === part0 && free(), `Part TIMEOUT after ${Date.now() - t0} ms with a kernel call working: taken back · ${code(z)} feats ${S.part.feats.length - nf}`);
}
{
  // C99: Stop with a sketch fn opened (none open at the start): closed after
  const h = hang(async () => { await sim.part.editSketch(s1.id); });
  await H.until(() => sim.app.state().sketch === s1.id || h.st.settled, 30000); await tick(300);
  const open = sim.app.state().sketch;
  click(stopBtn()); await H.until(() => h.st.settled, 30000); await settle(); await tick(100);
  ok(open === s1.id && code(h.st.x) === 'ABORTED' && sim.app.state().sketch === null && free(), `C99 Stop with a sketch fn opened: closed after · ${open} → ${sim.app.state().sketch} ${code(h.st.x)}`);
  // C93 + Stop: a sketch open at the start, fn opens another: the first is open again
  await sim.part.editSketch(s2.id); await settle();
  const h2 = hang(async () => { await sim.part.editSketch(s1.id); });
  await H.until(() => sim.app.state().sketch === s1.id, 30000); await tick(300);
  click(stopBtn()); await H.until(() => h2.st.settled, 30000); await settle(); await tick(100);
  ok(code(h2.st.x) === 'ABORTED' && sim.app.state().sketch === s2.id && free(), `Stop with another sketch opened by fn: the one open at the start is open again · ${sim.app.state().sketch} (want ${s2.id})`);
  await sim.part.exitSketch(); await settle();
  // C99 failure (not a stop) with a sketch opened by fn and a sketch entity added in it
  const x = await err(() => sim.app.batch(async () => { await sim.part.editSketch(s1.id); sim.part.sketchAdd([{ type: 'line', a: [0, 0], b: [5, 5] }]); throw new Error('c99b'); }));
  await settle();
  ok(code(x) === 'Error:c99b' && sim.app.state().sketch === null && free(), `C99 a failed batch that opened a sketch and drew in it: closed, taken back · ${code(x)} ${sim.app.state().sketch}`);
  // with no batch: Save Part, Ctrl+S, STEP (a solid first)
  await sim.part.addFeature({ type: 'extrude', sketch: s1.id, d: 3 }); await settle();
  const r = await tryPaths('part', [['Save Part', () => click(d.querySelector('#pSave'))], ['Ctrl+S', () => key('s', { ctrlKey: true })], ['STEP', async () => { click(d.querySelector('#pStep')); await H.until(() => /Downloaded .*step/i.test(toasts.slice(-1)[0] || ''), 20000); await tick(100); }]], false);
  H.log('part downloads, no batch', JSON.stringify(r));
  ok(!good(r).length, `Part with no batch: Save Part, Ctrl+S, STEP download · ${JSON.stringify(r)}`);
}
{
  // Part downloads while a Part batch works: the batch keeps a kernel call going so the part is busy
  const res = {};
  for (const [n, fn] of [['Save Part', () => click(d.querySelector('#pSave'))], ['Ctrl+S', () => key('s', { ctrlKey: true })], ['STEP', async () => { click(d.querySelector('#pStep')); await H.until(() => /Downloaded .*step/i.test(toasts.slice(-1)[0] || ''), 30000); await tick(100); }]]) {
    const h = hang(async () => { await sim.part.addFeature({ type: 'extrude', sketch: s2.id, d: 2 }); });
    await H.until(() => h.st.settled || S.part.feats.length > 2 && !S.pe.busy, 60000); await tick(50);
    const a0 = anchors.length, k = toasts.length;
    await fn(); await tick(80);
    res[n] = `${anchors.length - a0}${toasts.slice(k).some(t => /^Downloaded /.test(t)) ? 'D' : ''}${heldSince(k) ? 'H' : ''}`;
    h.rel(); await h.p; await settle(); sim.app.undo(); await settle();
  }
  H.log('part downloads, batch', JSON.stringify(res));
  ok(Object.values(res).every(v => /^[1-9]D$/.test(v)), `Part while a batch works: Save Part, Ctrl+S, STEP download · ${JSON.stringify(res)}`);
}
{
  // a feature PropertyManager the person opened before the batch stays: Stop must not cancel it (dlg0)
  click(d.querySelector('[data-f="extrude"], #fExtrude, [data-feat="extrude"]') || d.body); await tick(200);
  const had = !!S.pe.dlg;
  if (had) {
    const h = hang(async () => { await tick(10); });
    await tick(300); click(stopBtn()); await H.until(() => h.st.settled, 30000); await settle();
    ok(code(h.st.x) === 'ABORTED' && !!S.pe.dlg && free(), `Stop leaves a PropertyManager the person opened before the batch open · ${code(h.st.x)} ${!!S.pe.dlg}`);
    sim.part.cancel(); await settle();
  } else H.log('no extrude PropertyManager button found; skipped the dlg0 check');
}
sim.part.close(); await tick();

// ================= G. regression: with no batch the bar never shows
{
  const b0 = barShown;
  for (let i = 0; i < 5; i++) { add('G' + i); await tick(80); }
  for (let i = 0; i < 5; i++) { sim.app.undo(); await tick(80); }
  await sim.part.open(); await settle();
  const g = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [10, 10] }] }); await settle();
  await sim.part.addFeature({ type: 'extrude', sketch: g.id, d: 8 }); await tick(400); await settle();
  sim.part.close(); await tick(300);
  const k = toasts.length; key('d', { ctrlKey: true }); click(d.querySelector('#bSave')); await tick(300);
  ok(barShown === b0 && !barOn() && heldSince(k) === 0 && sim.app.state().batch === false, `with no batch the bar never shows (calls over 400 ms, Part kernel work, the person's keys and Save) and nothing is held · shown ${barShown - b0}`);
}
ok(!H.errs.length, `no page errors · ${H.errs.slice(0, 3).join(' | ')}`);
H.end();
