// Agent B round 15 — C104, S9, S10:
// C104: sim.app.on delivers one event at a time: a batch started from a 'batch' end handler reaches every listener
//       after that end (start, end, start); 'batch' events carry seq (the batch's number, the same in its start and
//       end); a handler that throws does not stop the queue; a nested batch sends none;
// S9:   sim.part.updateFeature with a field null: sketch / end / a number is BAD_ARG with a clear message, a yes / no
//       field is left as it is, dir2: null clears Direction 2; addFeature's opts with null fields = left out;
// S10:  a call made by another client in the stop window: ABORTED with details.stopping true and a neutral message;
//       once state().batch is false the same call works;
// docs: describe('app.on'), describe('part.updateFeature'), CONVENTIONS, docs/API.md.
import fs from 'fs';
import { asmHarness } from './lib/asm-harness.mjs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const H = await asmHarness({ env: null });
const { ok, w, d } = H, sim = w.sim, S = H.S;
const tick = (ms = 20) => H.sleep(ms);
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
const code = x => x && x.code || (x instanceof w.Error || x instanceof Error ? 'Error:' + x.message : 'resolved');
const names = () => sim.line.list().map(i => i.name).join(',');
const add = n => sim.line.add({ preset: 'box', name: n });
const click = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
const stopBtn = () => d.querySelector('#agentStop');
const forever = () => new Promise(() => { });

sim.app.new(); await tick(); add('Mine'); await tick();

// ======================================================================= C104
{
  // C's repro: client 1 starts its batch from the end handler; client 3 (registered later) sees start, end, start
  let p2 = null, started = false;
  const all = [];
  const c0 = e => all.push({ who: 0, ...e });
  const c1 = e => { all.push({ who: 1, ...e }); if (e.state === 'end' && !started) { started = true; p2 = sim.app.batch(async () => { add('C2'); await tick(300); }); p2.catch(() => { }); } };
  const seen3 = []; const c3 = e => { seen3.push(e.state); all.push({ who: 3, ...e }); };
  sim.app.on('batch', c0); sim.app.on('batch', c1); sim.app.on('batch', c3);
  await sim.app.batch(async () => { add('C1'); await tick(50); });
  const mid = seen3.slice(), st = sim.app.state().batch;
  await p2; await tick();
  sim.app.off('batch', c0); sim.app.off('batch', c1); sim.app.off('batch', c3);
  ok(st === true && mid.join(' ') === 'start end start' && seen3.join(' ') === 'start end start end', `C104 a batch started from an 'end' handler reaches a later listener after that end · ${mid.join(' ')} (state().batch ${st}), then ${seen3.join(' ')}`);
  // every listener sees the same sequence, and each event reaches all listeners before the next one
  const per = [0, 1, 3].map(k => all.filter(e => e.who === k).map(e => `${e.state}#${e.seq}`).join(' '));
  const order = all.map(e => `${e.state}#${e.seq}`), blocks = [];
  for (let i = 0; i < order.length; i += 3) blocks.push(new Set(order.slice(i, i + 3)).size === 1);
  ok(per[0] === per[1] && per[1] === per[2] && blocks.every(Boolean) && order.length === 12, `C104 every listener sees the same events in the same order, each one delivered to all before the next · ${per.join(' | ')}`);
  const [s1, e1, s2, e2] = all.filter(e => e.who === 3);
  ok(Number.isInteger(s1.seq) && s1.seq === e1.seq && s2.seq === s1.seq + 1 && e2.seq === s2.seq && e1.ok === true && e2.ok === true, `C104 'batch' events carry seq: the same in a batch's start and end, one more for the next batch · ${JSON.stringify([s1, e1, s2, e2])}`);
  sim.app.undo(); await tick(); sim.app.undo(); await tick();
  ok(names() === 'Mine', `back to the start · ${names()}`);
}
{
  // a handler that throws does not stop the queue; a nested batch sends no event of its own; a stopped batch's end has code and seq
  const ev = [], boom = e => { if (e.state === 'end') throw new Error('handler'); };
  sim.app.on('batch', boom); const off = sim.app.on('batch', e => ev.push(e));
  let inner = null;
  const p = sim.app.batch(async () => { add('N'); inner = await sim.app.batch(() => { add('N2'); return 7; }); await forever(); });
  p.catch(() => { });
  await tick(350); click(stopBtn());
  const x = await err(() => p); await tick(30);
  off(); sim.app.off('batch', boom);
  ok(code(x) === 'ABORTED' && inner === 7 && ev.length === 2 && ev[0].state === 'start' && ev[1].state === 'end' && ev[1].code === 'ABORTED' && ev[1].ok === false && ev[1].seq === ev[0].seq && names() === 'Mine', `C104 a nested batch sends no event, a stopped batch ends { ok: false, code, seq }, a throwing handler does not stop the others · ${code(x)} ${JSON.stringify(ev)} ${names()}`);
  // a failed batch: its toast and its end reach every listener in turn
  const seq = []; const h1 = e => seq.push('a:' + e.state);
  const h2 = e => seq.push('b:' + e.state), ht = () => seq.push('toast');
  sim.app.on('batch', h1); sim.app.on('batch', h2); sim.app.on('toast', ht);
  const y = await err(() => sim.app.batch(async () => { add('T'); await tick(5); throw new Error('t'); }));
  sim.app.off('batch', h1); sim.app.off('batch', h2); sim.app.off('toast', ht);
  ok(code(y) === 'Error:t' && seq.slice(0, 2).join(' ') === 'a:start b:start' && seq.indexOf('b:end') === seq.indexOf('a:end') + 1, `C104 events from one batch keep their order for every listener · ${seq.join(' ')}`);
}
ok(sim.app.state().batch === false && names() === 'Mine', `free and back to the start · ${names()}`);

// ======================================================================= S10
{
  // the stop window: a nested batch waits for good, so the stopped batch gives it up to 10 s; another client's call then
  const p = sim.app.batch(async () => { add('W0'); await sim.app.batch(async () => { await forever(); }).catch(() => { }); });
  let x = null; p.catch(e => { x = e; });
  await tick(400); click(stopBtn()); await tick(100);
  const inWindow = !x && sim.app.state().batch === true;
  const y = await err(() => add('Other'));
  const z = await err(() => sim.app.batch(() => { add('OtherBatch'); }));
  await H.until(() => x, 15000); await tick(50);
  ok(inWindow && code(y) === 'ABORTED' && y.details.stopping === true && y.details.retry === false && /a batch is being stopped/.test(y.message) && /From any other client: try again when sim\.app\.state\(\)\.batch is false/.test(y.message) && !/the batch it was made in/.test(y.message), `S10 another client's call in the stop window: ABORTED, details.stopping, a message for any caller · ${code(y)} ${JSON.stringify(y.details)} ${y.message}`);
  ok(code(z) === 'ABORTED' && z.details.stopping === true, `S10 a batch made in the stop window says the same · ${code(z)} ${z.message}`);
  ok(code(x) === 'ABORTED' && !x.details.stopping && sim.app.state().batch === false && names() === 'Mine', `S10 the stopped batch's own rejection has no stopping flag; everything back · ${code(x)} ${JSON.stringify(x.details)} ${names()}`);
  // once state().batch is false, the same call works
  const again = await err(() => add('Other'));
  ok(code(again) === 'resolved' && names() === 'Mine,Other', `S10 retried once state().batch is false, the call works · ${code(again)} ${names()}`);
  sim.app.undo(); await tick();
}
{
  // TIMEOUT: the same, with its own cause in the message
  const p = sim.app.batch(async () => { add('T0'); await sim.app.batch(async () => { await forever(); }).catch(() => { }); }, { timeout: 0.4 });
  let x = null; p.catch(e => { x = e; });
  await tick(600);
  const y = await err(() => add('Other'));
  await H.until(() => x, 15000); await tick(50);
  ok(code(x) === 'TIMEOUT' && code(y) === 'TIMEOUT' && y.details.stopping === true && /time limit/.test(y.message) && names() === 'Mine', `S10 in a TIMEOUT's window: TIMEOUT, details.stopping · ${code(y)} ${y.message} ${names()}`);
}

// ======================================================================= S9
{
  await sim.part.open(); await tick();
  await sim.part.new({ name: 'S9' });
  const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [40, 20] }] });
  const ex = await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 10 }); await tick(50);
  const json = () => JSON.stringify(S.part.feats);
  const f0 = json();
  const res = {};
  for (const k of ['sketch', 'end', 'd']) res[k] = await err(() => sim.part.updateFeature(ex.id, { [k]: null }));
  const same = json() === f0;
  ok(code(res.sketch) === 'BAD_ARG' && /patch\.sketch can not be null: a Boss-Extrude always has one\. Give a sketch/.test(res.sketch.message) && same, `S9 updateFeature { sketch: null }: BAD_ARG that says the feature always has a sketch, nothing changed · ${code(res.sketch)} ${res.sketch.message}`);
  ok(code(res.end) === 'BAD_ARG' && /patch\.end can not be null/.test(res.end.message) && code(res.d) === 'BAD_ARG' && /patch\.d can not be null.*a number/.test(res.d.message), `S9 end: null and d: null are BAD_ARG too · ${res.end.message} | ${res.d.message}`);
  const fl = await err(() => sim.part.updateFeature(ex.id, { flip: null, d: 12 }));
  ok(code(fl) === 'resolved' && S.part.feats.find(f => f.id === ex.id).d === 12 && !S.part.feats.find(f => f.id === ex.id).flip, `S9 a yes / no field given as null is left as it is · ${code(fl)} ${fl.message || ''}`);
  // addFeature: null in opts is left out (the same as with the field left out)
  const sk2 = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [20, 10], r: 4 }] });
  const cut = await err(() => sim.part.addFeature({ type: 'cut', sketch: sk2.id, end: 'through', d: null, flip: null, both: null, face: null }));
  ok(code(cut) === 'resolved' && cut.ok.ok !== false && !/null/.test(JSON.stringify(S.part.feats.find(f => f.id === cut.ok.id))), `S9 addFeature with null fields: they are left out · ${code(cut)} ${cut.message || ''} ${JSON.stringify(cut.ok)}`);
  // a pattern's dir2: null clears Direction 2 (as unticking it in the PropertyManager)
  const lp = await err(() => sim.part.addFeature({ type: 'lpattern', feats: [cut.ok.id], dir: 'X', n: 2, d: 8, dir2: 'Y', n2: 2, d2: 5 }));
  const lp2 = code(lp) === 'resolved' ? await err(() => sim.part.updateFeature(lp.ok.id, { dir2: null })) : lp;
  const lf = code(lp) === 'resolved' && S.part.feats.find(f => f.id === lp.ok.id);
  ok(code(lp2) === 'resolved' && lf && !lf.dir2, `S9 updateFeature { dir2: null } clears Direction 2 · ${code(lp)} ${code(lp2)} ${lp2.message || ''} ${JSON.stringify(lf)}`);
  const lp3 = code(lp) === 'resolved' ? await err(() => sim.part.updateFeature(lp.ok.id, { dir: null })) : lp;
  ok(code(lp3) === 'BAD_ARG' && /patch\.dir can not be null/.test(lp3.message), `S9 a pattern's dir: null is BAD_ARG · ${code(lp3)} ${lp3.message}`);
  await sim.part.close(); await tick();
}

// ======================================================================= docs
{
  const on = sim.describe('app.on')[0].summary, uf = sim.describe('part.updateFeature')[0].summary, bt = sim.describe('app.batch')[0].summary;
  ok(/seq/.test(on) && /One event at a time/.test(on), "describe('app.on'): seq and one event at a time");
  ok(/null/.test(uf) && /BAD_ARG/.test(uf) && /dir2/.test(uf), "describe('part.updateFeature'): what null does");
  ok(/details\.stopping true/.test(bt) && /another client, try again when sim\.app\.state\(\)\.batch is false/.test(bt), "describe('app.batch'): the stop window for other clients");
  const md = fs.readFileSync(new URL('../docs/API.md', import.meta.url), 'utf8');
  ok(/One event at a time/.test(md) && /details\.stopping: true/.test(md) && /\{ sketch: null \}/.test(md) && /`seq`/.test(md), 'docs/API.md: events in order and seq, stopping, null in a patch');
  ok(/stopping/.test(sim.errorCodes.ABORTED) && /stopping/.test(sim.errorCodes.TIMEOUT), 'errorCodes ABORTED and TIMEOUT mention details.stopping');
}
ok(unhandled.length === 0, `no unhandled rejections · ${unhandled.join(' | ')}`);
H.end();
