// Agent C round 8 — C80 at start-up (the autosaved line of an older version, read before any API call) and a final
// sweep: ten of the riskiest earlier fixes re-checked against this build (C6, C16, C19, C36, C38, C39, C40, C41,
// C46, C66, C72), with the batch hold of round 7 in mind; C85 (a batch whose fn does not await its Part calls).
import { asmHarness } from './lib/asm-harness.mjs';
import fs from 'fs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
let H = await asmHarness({ env: null });
let { ok, w } = H, sim = w.sim;
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
const BLK = fs.readFileSync('test/fixtures/block.step', 'utf8');
const tick = () => H.sleep(15);

// ======== C80 at start-up: the autosaved line of an older version with numbers as strings
const PRESETS = sim.line.presets(), TYPES = sim.line.types();
sim.line.add({ preset: 'conv' }); await H.sleep(400);
const store = H.storage();
const saved = JSON.parse(store['vsim3d-doc']);
const want = {};
saved.items = saved.items.slice(0, 3);
PRESETS.forEach((pr, i) => {
  const T = TYPES.find(t => t.type === pr.type), p = { ...pr.params }, wv = {};
  for (const f of T.params) if (!f.options && !f.color && typeof f.default === 'number') { p[f.key] = i % 2 ? ` ${p[f.key]} ` : String(p[f.key]); wv[f.key] = pr.params[f.key]; }
  saved.items.push({ id: 's_' + pr.id, type: pr.type, name: 'saved ' + pr.id, pos: [i * 900, 6000, 0], rot: [0, 0, 0], parent: null, p });
  want['s_' + pr.id] = wv;
});
saved.items.push({ id: 's_past', type: 'linear', name: 'saved past', pos: [0, 9000, 0], rot: [0, 0, 0], parent: null, p: { ...PRESETS.find(p => p.id === 'linX').params, A: '-900', L: '800' } });
store['vsim3d-doc'] = JSON.stringify(saved);
H.close();

H = await asmHarness({ env: null, storage: store }); ({ ok, w } = H); sim = w.sim;
const S = w.__app.S;
await H.sleep(200);
const ALL = []; sim.app.on('change', e => ALL.push(e.rev));
{
  const bad = [], rt = [];
  ok(sim.line.list().some(i => i.id === 's_conv') && !sim.app.state().sample, `after a reload the autosaved line is open (${sim.line.list().length} components)`);
  for (const [id, wv] of Object.entries(want)) {
    const g = sim.line.get(id).params;
    for (const [k, v] of Object.entries(wv)) if (g[k] !== v) bad.push(`${id}.${k} ${JSON.stringify(g[k])}`);
    const r = await err(() => sim.line.update(id, { params: g })); if (r.code) rt.push(`${id}: ${r.message}`);
  }
  ok(!bad.length && !rt.length, `C80 at start-up: every number parameter of every preset type, saved as a string, reads as a number and round-trips · ${[...bad, ...rt].slice(0, 5).join(' | ')}`);
  const p = sim.line.get('s_past').params;
  const a = await err(() => sim.line.update('s_past', { params: p })), b = await err(() => sim.line.update('s_past', { params: { L: 700 } })), c = await err(() => sim.line.update('s_past', { params: { B: 0 } }));
  ok(p.A === -900 && p.L === 800 && !a.code && b.code === 'BAD_ARG' && /further past/.test(b.message) && !c.code, `C79 + C80 at start-up: an axis saved with A "-900", L "800": numbers, the round trip and B onto the travel taken, a shorter L refused (${a.code || 'ok'}, ${b.code}, ${c.code || 'ok'})`);
}

// ======== final sweep
const conv = sim.line.list().find(i => i.type === 'conveyor');
// C16: a fixed component: line.update({ pos }) refused, its own pose / params taken
{
  sim.line.update(conv.id, { fixed: true });
  const g = sim.line.get(conv.id);
  const mv = await err(() => sim.line.update(conv.id, { pos: [g.pos[0] + 50, g.pos[1], g.pos[2]] }));
  const same = await err(() => sim.line.update(conv.id, { pos: g.pos, params: { v: 170 } }));
  const m2 = await err(() => sim.line.move(conv.id, { by: [10, 0, 0] }));
  ok(mv.code === 'REFUSED' && !same.code && m2.code === 'REFUSED' && sim.line.get(conv.id).pos.join() === g.pos.join(), `C16 a fixed component: update({ pos }) and move REFUSED, its own pos with a param change taken (${mv.code}, ${same.code || 'ok'}, ${m2.code})`);
  sim.line.update(conv.id, { fixed: false });
}
// C19: a failed update keeps the selection
{
  const other = sim.line.list().find(i => i.id !== conv.id);
  sim.app.select(other.id); const r = await err(() => sim.line.update(conv.id, { params: { v: 'x' } }));
  ok(r.code === 'BAD_ARG' && sim.app.state().selected === other.id, `C19 a failed line.update keeps the selection (${sim.app.state().selected === other.id})`);
}
// C38 / C40: two batches at once; the caller's own error comes out as the same object, no 'error' event
{
  const errs = []; const onErr = e => errs.push(e); sim.app.on('error', onErr);
  const mine = new TypeError('mine');
  const nItems = sim.line.list().length;
  const p1 = sim.app.batch(async () => { sim.line.add({ preset: 'box' }); await H.sleep(30); throw mine; });
  const p2 = await err(() => sim.app.batch(() => { sim.line.add({ preset: 'post' }); }));
  const r1 = await err(() => p1);
  sim.app.off('error', onErr);
  ok(!p2.code && r1 === mine && !errs.some(e => e.fn === 'sim.app.batch' && e.code !== 'BUSY') && sim.line.list().length === nItems, `(rewritten round 11 to the one-transaction rule: a batch started while one works joins it) C38 / C40 a second batch while one works joins it (resolves); the first's own TypeError comes out as the same object, no INTERNAL 'error', and the first's failure takes back everything, the joined batch's post too (all or nothing at the outermost level) (${p2.code}, same ${r1 === mine}, errors ${JSON.stringify(errs.map(e => e.code))})`);
}
// C39: a batch that started a run and throws, then reset: the taken-back changes stay gone
{
  const n = sim.line.list().length;
  await err(() => sim.app.batch(async () => { sim.line.add({ preset: 'conv' }); sim.run.play(); await H.sleep(50); throw new Error('x'); }));
  sim.run.reset(); await tick();
  ok(sim.line.list().length === n && sim.app.state().run === 'ready', `C39 a batch that started a run and threw, then reset: the conveyor it added stays gone (${sim.line.list().length - n})`);
}
// C66: a REFUSED mates.add (Layout) keeps rev, no 'change'
{
  const [a, b] = sim.line.list();
  const fa = sim.mates.features(a.id, { limit: 1 })[0], fb = sim.mates.features(b.id, { limit: 1 })[0];
  const r0 = sim.app.state().rev, n0 = ALL.length;
  const r = await err(() => sim.mates.add({ type: 'angle', refs: [fa.ref, fa.ref], value: 30 }));
  await tick();
  ok(r.code && sim.app.state().rev === r0 && ALL.length === n0, `C66 a refused mates.add: ${r.code}, rev kept, no 'change' (${JSON.stringify(ALL.slice(n0))})`);
}
// C46: an open Mate PropertyManager: loadDocument REFUSED with the fix
{
  const doc = sim.app.getDocument();
  const [a, b] = sim.line.list();
  w.__app.openMate && w.__app.openMate();
  if (S.mate) {
    const r = await err(() => sim.app.loadDocument(doc));
    ok(r.code === 'REFUSED' && r.details.fix === 'sim.mates.cancel()', `C46 loadDocument with a Mate PropertyManager open: REFUSED, fix sim.mates.cancel() (${r.code} ${r.details && r.details.fix})`);
    const ba = await err(() => sim.app.batch(() => { }));
    ok(ba.code === 'REFUSED', `and a batch is REFUSED too (${ba.code})`);
    sim.mates.cancel();
  } else ok(false, 'C46: could not open the Mate PropertyManager');
}
// Part: C6 (Promise.all of kernel calls), C36 (BUSY while a Part call works, batch included), C41 (a Part batch
// rejects only once the part is rebuilt), C72 (failed async calls: no 'change', rev never back)
{
  await sim.part.open(); sim.part.new({ name: 'sweep' });
  const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [60, 40] }] });
  const r0 = sim.app.state().rev, n0 = ALL.length;
  const [e1, s2, e2] = await Promise.all([sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 10 }), sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [30, 20], r: 5 }] }), sim.part.rebuild()]);
  ok(e1 && e1.id && s2 && s2.id && S.part.feats.length === 3 && ALL.slice(n0).length === 1, `C6 Promise.all of addFeature, addSketch, rebuild: all done in order, one 'change' after (${S.part.feats.length} features, ${JSON.stringify(ALL.slice(n0))})`);
  const pend = sim.part.updateFeature(e1.id, { d: 20 });
  const busy = {};
  for (const [k, fn] of [['undo', () => sim.app.undo()], ['new', () => sim.app.new()], ['setMode', () => sim.app.setMode('line')], ['batch', () => sim.app.batch(() => { })], ['loadDocument', () => sim.app.loadDocument({ items: [] })]]) { const r = await err(fn); busy[k] = r.code || 'taken'; }
  await pend;
  ok(Object.values(busy).every(c => c === 'BUSY'), `C36 while a Part call works: undo, new, setMode, batch, loadDocument BUSY · ${JSON.stringify(busy)}`);
  const v0 = JSON.stringify(sim.part.get()), n1 = ALL.length, rv = sim.app.state().rev;
  const rb = await err(() => sim.app.batch(async () => { await sim.part.updateFeature(e1.id, { d: 33 }); throw new Error('z'); }));
  const atReject = { busy: !!(S.pe && S.pe.busy), same: JSON.stringify(sim.part.get()) === v0 };
  ok(rb.message === 'z' && !atReject.busy && atReject.same, `C41 a Part batch that throws rejects once the part is rebuilt as it was (busy ${atReject.busy}, same ${atReject.same})`);
  const fails = await Promise.allSettled([sim.part.updateFeature('nope', { d: 1 }), sim.part.addFeature({ type: 'fillet', refs: [{ edge: 0 }], r: 500 }), sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [0, 0], r: -1 }] })]);
  await tick();
  ok(fails.every(f => f.status === 'rejected') && ALL.length === n1 && sim.app.state().rev === rv, `C72 three failed Part calls at once (and the failed batch before): no 'change', rev kept at ${rv} (${JSON.stringify(ALL.slice(n1))})`);
  // C85: a batch whose fn starts Part calls without awaiting them
  const u0 = sim.app.state().undo, n2 = ALL.length;
  const nb = await err(() => sim.app.batch(() => { sim.part.updateFeature(e1.id, { d: 21 }); sim.part.updateFeature(e1.id, { d: 22 }); }));
  await H.until(() => !S.pe.busy && S.part.feats.find(f => f.id === e1.id).d === 22, 60000); await tick();
  ok(!nb.code && sim.app.state().undo - u0 === 1, `C85 a batch whose fn starts Part calls without awaiting them (fn returns nothing): the batch resolves at once and the two calls stay two Undo steps, without a word (batch summary: "every change it makes becomes one step"); expected: the batch waits for the Part calls fn started (partQ) and makes them one step, or BAD_ARG / a documented rule · ${nb.code || 'ok'}, Undo steps ${sim.app.state().undo - u0}, 'change' ${JSON.stringify(ALL.slice(n2))}`);
  ok(ALL.slice(n2).length <= 2 && ALL.slice(n2).every((x, i, a) => x > (i ? a[i - 1] : rv)), `a batch whose fn does not await its Part calls: rev still only up ('change' ${JSON.stringify(ALL.slice(n2))})`);
  sim.part.close(); await tick();
}

ok(ALL.every((x, i) => !i || x > ALL[i - 1]), `over the file every 'change' went up (${ALL.length} events)`);
ok(!unhandled.length, 'no unhandled rejections ' + unhandled.join(' | '));
H.end();
