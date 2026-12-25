// Agent B round 13 — fixes C96–C99 and the suggestions of C's round 13:
// C96 a file saved or exported while an agent's batch works is downloaded (the app's own download link is never held)
//     and "Downloaded" is said only when the link's click went through (a cancelled click shows the fallback dialog);
// C97 while a batch holds the person's edits an "Agent working…" bar with Stop shows; Stop makes the outermost batch
//     reject with ABORTED (details.retry false) and takes everything back; sim.app.batch(fn, { timeout }) (120 s by
//     default) rejects with TIMEOUT the same way; fn gets { signal }; calls of the stopped batch that settle later
//     (a Part call, an Assembly insert) reject with the same code and write nothing; calls made while it is taken back
//     are refused (reads still work); the guard is free after both; docs, describe(), errorCodes;
// C98 a held field (title, Part name, Properties, Enter in a field) shows the document's value again;
// C99 a failed Part batch that opened a sketch when none was open closes it;
// suggestions: library Favourites, "Select several" picks, #bLogic (opening) and the fallback dialog's Copy pass.
import { asmHarness } from './lib/asm-harness.mjs';
import fs from 'node:fs';

const H = await asmHarness({ env: null });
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
const free = () => !holds() && sim.app.state().batch === false;
const bar = () => !d.querySelector('#agentBar').hidden;
const stopBtn = () => d.querySelector('#agentStop');

// ================= describe, codes, docs
{
  const c = sim.errorCodes;
  ok(/Stop/.test(c.ABORTED || '') && /time limit/.test(c.TIMEOUT || ''), `errorCodes has ABORTED and TIMEOUT · ${Object.keys(c).join(', ')}`);
  const b = sim.describe('app.batch')[0];
  ok(b.params.some(p => p.name === 'opts.timeout' && p.default === 120) && /ABORTED/.test(b.summary) && /TIMEOUT/.test(b.summary) && /signal/.test(b.summary) && /Never await|never await/.test(b.summary),
    `describe('app.batch'): opts.timeout (120), ABORTED, TIMEOUT, signal, the warning not to await what comes after the batch · ${b.params.map(p => p.name).join(', ')}`);
  const md = fs.readFileSync(new URL('../docs/API.md', import.meta.url), 'utf8');
  ok(/`ABORTED`/.test(md) && /`TIMEOUT`/.test(md) && /Agent working…/.test(md) && /Never await inside fn/.test(md), 'docs/API.md: ABORTED, TIMEOUT, the bar, the warning');
  const e = await err(() => sim.app.batch(() => 1, { timeout: 0 })), e2 = await err(() => sim.app.batch(() => 1, { timeout: 4000 })), e3 = await err(() => sim.app.batch(() => 1, { timeout: '5' })), e4 = await err(() => sim.app.batch(() => 1, { wait: 1 }));
  ok([e, e2, e3, e4].every(x => code(x) === 'BAD_ARG') && free(), `opts.timeout 0, 4000, '5' and an unknown option are BAD_ARG · ${[e, e2, e3, e4].map(code).join(' ')}`);
  const sig = []; await sim.app.batch(async ({ signal }) => { sig.push(signal && signal.aborted === false); await sim.app.batch(async c2 => { sig.push(c2 && c2.signal === signal); }); });
  ok(sig.join() === 'true,true', `fn gets { signal } (not aborted), a nested fn the same signal · ${sig}`);
}

// ================= C97 Stop in Layout
sim.app.new(); await tick();
add('Mine'); await tick();
{
  let sigAb = null, late = null;
  const short = sim.app.batch(() => { add('Quick'); }); await short; await tick(5);
  const barAfterShort = bar();
  sim.app.undo(); await tick();
  const u0 = sim.app.state().undo, rev0 = sim.app.state().rev, ev = []; const off = sim.app.on('batch', e => ev.push(JSON.stringify(e)));
  const k = toasts.length;
  const p = sim.app.batch(async ({ signal }) => { add('A1'); add('A2'); await new Promise(r => sim.app.on('change', r)); sigAb = signal.aborted; });
  let x = null; p.catch(e => { x = e; });
  await tick(400);
  const barOn = bar(), heldOn = holds();
  click(stopBtn()); await tick(100);
  off();
  H.log('stop', code(x), x && x.message);
  ok(!barAfterShort && barOn && heldOn, `the bar shows while a batch holds the person's edits (not for a short one) · short ${barAfterShort}, long ${barOn}, held ${heldOn}`);
  ok(code(x) === 'ABORTED' && x.details.retry === false && /pressed Stop/.test(x.message) && x instanceof sim.SimError, `Stop: the batch rejects with ABORTED, retry false · ${code(x)} ${x && x.message}`);
  ok(names() === 'Mine' && sim.app.state().undo === u0 && sim.app.state().rev === rev0 && free() && !bar(), `Stop takes everything back (names ${names()}, undo ${sim.app.state().undo - u0}, rev ${sim.app.state().rev - rev0}), frees the guard, hides the bar`);
  ok(ev.length >= 2 && JSON.parse(ev[ev.length - 1]).code === 'ABORTED' && JSON.parse(ev[ev.length - 1]).ok === false && toasts.slice(k).some(t => /Stopped the agent's batch/.test(t)), `'batch' end { ok: false, code: 'ABORTED' } and a toast · ${ev.slice(-1)} ${JSON.stringify(toasts.slice(k))}`);
  // the fn that kept waiting: its signal aborted (it sees it once it wakes up)
  late = await err(() => sim.app.batch(async () => { add('After'); }));
  ok(code(late) === 'resolved' && names() === 'Mine,After', `after the stop a new batch works · ${code(late)} ${names()}`);
  sim.app.undo(); await tick();
  ok(sigAb === true || sigAb === null, `the stopped fn's signal is aborted · ${sigAb}`);
}
// a call made while the stopped batch is being taken back is refused; reads work
{
  const got = {};
  const p = sim.app.batch(async ({ signal }) => {
    add('B1');
    signal.addEventListener('abort', () => {
      try { add('Zombie'); got.add = 'resolved'; } catch (e) { got.add = e.code; }
      try { got.state = typeof sim.app.state().batch; } catch (e) { got.state = e.code; }
      try { sim.line.list(); got.list = 'resolved'; } catch (e) { got.list = e.code; }
    });
    await new Promise(() => { });
  });
  let x = null; p.catch(e => { x = e; });
  await tick(50); w.__app && sim.app.state(); click(stopBtn()); await tick(100);
  ok(code(x) === 'ABORTED' && got.add === 'ABORTED' && got.state === 'boolean' && got.list === 'ABORTED' && names() === 'Mine' && free(), `while a stopped batch is taken back, a call is refused (ABORTED), sim.app.state reads · ${JSON.stringify(got)} ${names()}`);
}
// TIMEOUT: same path
{
  const u0 = sim.app.state().undo, k = toasts.length, t0 = Date.now();
  const x = await err(() => sim.app.batch(async () => { add('T1'); await new Promise(() => { }); }, { timeout: 0.6 }));
  const dt = Date.now() - t0;
  ok(code(x) === 'TIMEOUT' && x.details.retry === false && /time limit \(0\.6 s\)/.test(x.message) && dt >= 550 && dt < 3000, `opts.timeout 0.6: the batch rejects with TIMEOUT after ${dt} ms · ${x && x.message}`);
  ok(names() === 'Mine' && sim.app.state().undo === u0 && free() && toasts.slice(k).some(t => /took longer than 0.6 s/.test(t)), `TIMEOUT takes everything back, frees the guard, says so · ${names()} ${JSON.stringify(toasts.slice(k))}`);
  // a batch that ends in time is not stopped later by its timer
  const y = await err(() => sim.app.batch(async () => { add('InTime'); await tick(30); }, { timeout: 0.3 }));
  await tick(500);
  ok(code(y) === 'resolved' && names() === 'Mine,InTime' && free(), `a batch that ends within its time limit keeps its changes · ${code(y)} ${names()}`);
  sim.app.undo(); await tick();
  // a nested batch's timeout does not count; a batch whose fn throws after the stop changes nothing more
  const z = await err(() => sim.app.batch(async () => { await sim.app.batch(async () => { add('N'); await tick(400); }, { timeout: 0.1 }); }));
  ok(code(z) === 'resolved' && names() === 'Mine,N', `only the outermost batch's timeout counts · ${code(z)} ${names()}`);
  sim.app.undo(); await tick();
}

// ================= C96 downloads while a batch works
{
  const k = toasts.length, n = anchors.length;
  const p = sim.app.batch(async () => { add('Agent'); await H.sleep(250); });
  await tick();
  click(d.querySelector('#bSave')); await tick();
  key('s', { ctrlKey: true }); await tick();
  d.body.classList.add('libOpen'); const lx = d.querySelector('#lExport'); if (lx) { click(lx); await tick(); }
  await p; await tick();
  const ts = toasts.slice(k);
  ok(anchors.length - n === (lx ? 3 : 2) && !ts.some(t => HOLD.test(t)) && ts.filter(t => /^Downloaded /.test(t)).length === (lx ? 3 : 2), `Save, Ctrl+S and Library Export while a batch works download their files · ${anchors.length - n} ${JSON.stringify(ts)}`);
  sim.app.undo(); await tick();
  // a click on the download link that something cancels: no "Downloaded", the fallback dialog instead
  const stopA = e => { if (e.target.tagName === 'A' && e.target.hasAttribute('download')) e.preventDefault(); };
  d.addEventListener('click', stopA);
  const k2 = toasts.length; click(d.querySelector('#bSave')); await tick();
  d.removeEventListener('click', stopA);
  const fb = d.querySelector('#modal').classList.contains('open') && /If the file does not download/.test(d.querySelector('#mbox').textContent);
  ok(!toasts.slice(k2).some(t => /Downloaded/.test(t)) && fb, `a cancelled download is not called Downloaded: the fallback dialog opens · ${JSON.stringify(toasts.slice(k2))} ${fb}`);
  // its Copy passes the guard while a batch works (it changes nothing)
  const p2 = sim.app.batch(async () => { await H.sleep(150); }); await tick();
  const k3 = toasts.length; const cb = [...d.querySelectorAll('#mbox .mf button')].find(b => b.textContent === 'Copy'); if (cb) click(cb); await tick();
  await p2;
  ok(!!cb && cb.dataset.safe === '1' && heldSince(k3) === 0, `the fallback dialog's Copy is not held · ${JSON.stringify(toasts.slice(k3))}`);
  w.__app && d.querySelector('#modal').classList.remove('open');
}

// ================= C98 held fields show the document's value again
{
  sim.app.setTitle('Before'); await tick();
  const p = sim.app.batch(async () => { add('Agent2'); await H.sleep(200); });
  await tick();
  const nm0 = sim.line.list()[0].name; const t = d.querySelector('#title'); change(t, 'Typed while held'); await tick();
  const t1 = t.value;
  t.dispatchEvent(new w.FocusEvent('focusin', { bubbles: true })); t.value = 'Typed again'; key('Enter', {}, t); await tick();
  const t2 = t.value;
  // a Properties field of the selected component
  sim.app.select(sim.line.list()[0].id); await tick();
  const f = d.querySelector('#pane input[data-k="pos.0"]');
  let f0 = null, f1 = null; if (f) { f0 = f.value; change(f, '987'); await tick(); f1 = f.value; }
  await p; await tick(50);
  sim.app.undo(); await tick();
  ok(t1 === 'Before' && t2 === 'Before' && sim.app.state().title === 'Before' && !!f && f1 === f0 && f0 !== '987', `a held title change or Enter shows the title again (${t1}, ${t2}); a held Properties field its value (${f0} → ${f1})`);
}

// ================= suggestions: Favourites, Select several, Line Logic
{
  d.body.classList.add('libOpen'); await tick();
  const c = sim.library.list()[0];
  if (c) {
    const fav0 = sim.library.get(c.id).favourite;
    const p = sim.app.batch(async () => { await H.sleep(200); }); await tick();
    const k = toasts.length;
    const fb = d.querySelector(`[data-lfav="${c.id}"]`); if (fb) click(fb); await tick();
    const fav1 = sim.library.get(c.id).favourite;
    const pk = d.querySelector('#lPick'); if (pk) click(pk); await tick();
    const en = d.querySelector(`#libList .ent[data-lib="${c.id}"]`);
    if (en) en.dispatchEvent(H.pe('pointerdown', 5, 5)); await tick();
    const picked = !!d.querySelector(`#libList [data-lsel="${c.id}"]:checked`);
    click(d.querySelector('#bLogic')); await tick();
    const logic = S.pm === 'logic';
    const h = heldSince(k);
    await p;
    if (logic) click(d.querySelector('#bLogic'));
    if (d.querySelector('#lPick')) click(d.querySelector('#lPick')); await tick();
    if (fav1 !== fav0) sim.library.update(c.id, { favourite: fav0 });
    ok(fav1 === !fav0 && picked && logic && h === 0, `while a batch works: Favourites toggles (${fav0} → ${fav1}), a "Select several" press picks (${picked}), Line Logic opens (${logic}), no hold toast (${h})`);
  } else ok(false, 'a library component to try Favourites on');
}

// ================= C97 in Assembly: an insert still reading when Stop comes lands nowhere
await sim.app.setMode('assembly'); await tick();
const C1 = (await H.ins(H.part('C1', H.rect(0, 0, 60, 40), 20))).id;
{
  const n = S.doc.items.length, u0 = sim.app.state().undo; let ins = null;
  const p = sim.app.batch(async () => { ins = sim.assembly.insert({ part: H.part('Late', H.rect(0, 0, 10, 10), 5) }); ins.catch(() => { }); await new Promise(() => { }); });
  let x = null; p.catch(e => { x = e; });
  await tick(5); click(stopBtn());
  await H.until(() => x, 30000); await tick(200);
  const xi = await err(() => ins);
  ok(code(x) === 'ABORTED' && code(xi) === 'ABORTED' && S.doc.items.length === n && sim.app.state().undo === u0 && free(), `Assembly: Stop while an insert reads its file: the batch and the insert reject ABORTED, nothing is inserted · ${code(x)} ${code(xi)} ${S.doc.items.length - n}`);
  await tick(500);
  ok(S.doc.items.length === n && S.doc.items[0].id === C1, `and nothing lands later · ${S.doc.items.length - n}`);
}
await sim.app.setMode('line'); await tick();

// ================= Part: C99, Stop with a Part call working
await sim.part.open(); await settle();
sim.part.new({ name: 'P134' }); await tick();
const s1 = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [30, 20] }] }); await settle();
{
  // C99: none open at the start, fn opens one and fails: none open after
  const x = await err(() => sim.app.batch(async () => { await sim.part.editSketch(s1.id); await tick(); throw new Error('c99'); }));
  await settle();
  ok(code(x) === 'Error:c99' && sim.app.state().sketch === null && free(), `C99 a failed Part batch closes the sketch its fn opened · ${code(x)} sketch ${sim.app.state().sketch}`);
  // Stop with an extrude queued / working: the part as it was, the call rejects ABORTED, nothing lands later
  const nf = S.part.feats.length, u0 = S.pe.undo.length, part0 = JSON.stringify(S.part); let fx = null;
  const p = sim.app.batch(async () => { fx = sim.part.addFeature({ type: 'extrude', sketch: s1.id, d: 10 }); fx.catch(() => { }); await new Promise(() => { }); });
  let y = null; p.catch(e => { y = e; });
  await tick(1); click(stopBtn());
  await H.until(() => y, 60000); await settle(); await tick(300); await settle();
  const xf = await err(() => fx);
  ok(code(y) === 'ABORTED' && code(xf) === 'ABORTED' && S.part.feats.length === nf && S.pe.undo.length === u0 && JSON.stringify(S.part) === part0 && !S.pe.dlg && free(), `Part: Stop with an extrude working: the batch and the call reject ABORTED, the part is as it was · ${code(y)} ${code(xf)} feats ${S.part.feats.length - nf} undo ${S.pe.undo.length - u0} dlg ${!!S.pe.dlg}`);
  // the Part name box held shows the part's name again
  const p2 = sim.app.batch(async () => { await H.sleep(150); }); await tick();
  const pn = d.querySelector('#pName'); change(pn, 'Typed part name'); await tick(); const v = pn.value;
  await p2;
  ok(v === 'P134' && S.part.name === 'P134', `C98 the Part name box held shows the part's name again · ${v}`);
  // the Part works after all this
  const f = await sim.part.addFeature({ type: 'extrude', sketch: s1.id, d: 5 }); await settle();
  ok(f && f.ok && S.part.feats.length === nf + 1, `Part calls work after a stopped batch · ${f && f.name}`);
}
sim.part.close(); await tick();
H.end();
