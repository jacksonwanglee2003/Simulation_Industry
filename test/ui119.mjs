// Agent B round 8 — the fixes of C82–C85 and C's two suggestions, each with the rule chosen:
// C82 measure origin: true or false wherever it is given; origin: true wins (the component's origin) and needs a component.
// C83 Lc ≤ L − 10: one rule in the catalog (types() maxOf), refused by add / update, never clamped by the API.
// C84 a failed batch (and a failed single call) leaves the Redo stack as it was.
// C85 a batch waits for the API calls its fn started and did not await: one step, and their failure fails the batch.
// Suggestions: a number parameter that is not a number gets the type default (named in the Open message); a 0 / 1
// option saved as true / false is read as 1 / 0.
import { asmHarness } from './lib/asm-harness.mjs';
import fs from 'fs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const H = await asmHarness({ env: null });
const { ok, w } = H, sim = w.sim, S = w.__app.S;
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
const BLK = fs.readFileSync('test/fixtures/block.step', 'utf8');
const tick = () => H.sleep(15);
const ALL = []; sim.app.on('change', e => ALL.push(e.rev));

// ======== C82
{
  const a = sim.line.add({ preset: 'conv' }), b = sim.line.add({ preset: 'conv', pos: [0, 1500, 0] });
  const e = sim.mates.features(a.id, { limit: 1 })[0];
  const r = {};
  for (const [k, fn] of [
    ['entry + true', () => sim.measure.between({ a: { ...e, origin: true }, b: { item: b.id, origin: true } }).a.kind],
    ['entry + false', () => sim.measure.between({ a: { ...e, origin: false }, b: { item: b.id, origin: true } }).a.kind],
    ['entry + "false"', () => sim.measure.between({ a: { ...e, origin: 'false' }, b: { item: b.id, origin: true } }).a.kind],
    ['point + true', () => sim.measure.between({ a: { point: [0, 0, 0], origin: true }, b: { item: b.id, origin: true } }).a.kind],
    ['point + false', () => sim.measure.between({ a: { point: [0, 0, 0], origin: false }, b: { item: b.id, origin: true } }).a.kind],
    ['point + 0', () => sim.measure.between({ a: { point: [0, 0, 0], origin: 0 }, b: { item: b.id, origin: true } }).a.kind],
    ['ref + outer true', () => sim.measure.between({ a: { ref: { id: a.id, auto: 'up' }, origin: true }, b: { item: b.id, origin: true } }).a.kind],
    ['ref + outer "yes"', () => sim.measure.between({ a: { ref: { id: a.id, auto: 'up' }, origin: 'yes' }, b: { item: b.id, origin: true } }).a.kind],
    ['item true + face', () => sim.measure.entity({ item: a.id, origin: true, face: 'top' }).kind],
    ['entity entry + true', () => sim.measure.entity({ ...e, origin: true }).kind],
  ]) { const x = await err(fn); r[k] = x.code ? `${x.code}${/needs a component/.test(x.message) ? ' (needs a component)' : /origin must be true or false/.test(x.message) ? ' (true or false)' : ''}` : x.ok; }
  ok(r['entry + true'] === 'origin' && r['entity entry + true'] === 'origin' && r['ref + outer true'] === 'origin' && r['item true + face'] === 'origin', `C82 origin: true wins over the entry's own feature, a ref and face: it measures the component's origin · ${JSON.stringify(r)}`);
  ok(r['entry + false'] === 'plane' && r['point + false'] === 'point', `origin: false next to an entry or a point measures the entry / point · ${JSON.stringify(r)}`);
  ok(r['entry + "false"'] === 'BAD_ARG (true or false)' && r['point + 0'] === 'BAD_ARG (true or false)' && r['ref + outer "yes"'] === 'BAD_ARG (true or false)', `a look-alike next to an entry, a point or a ref is BAD_ARG "origin must be true or false" · ${JSON.stringify(r)}`);
  ok(r['point + true'] === 'BAD_ARG (needs a component)', `{ point, origin: true } is BAD_ARG: the origin needs a component · ${r['point + true']}`);
  const d = sim.describe('measure.between')[0].params.find(p => p.name === 'opts.a').desc;
  ok(/origin: true always measures the component's origin/.test(d) && /\{ point, origin: true \} is BAD_ARG/.test(d), 'describe() states the origin rule');
  sim.app.undo(); sim.app.undo();
}

// ======== C83
{
  const lc = sim.line.types().find(t => t.type === 'linear').params.find(f => f.key === 'Lc');
  ok(lc.maxOf && lc.maxOf.key === 'L' && lc.maxOf.offset === -10 && lc.min === 30, `C83 types(): Lc has maxOf { key: 'L', offset: -10 } (${JSON.stringify(lc)})`);
  const res = {}, msg = {};
  const t = async (k, fn) => { const x = await err(fn); res[k] = x.code || `L ${x.ok.params.L} Lc ${x.ok.params.Lc}`; if (x.message) msg[k] = x.message; };
  await t('add L 150 (Lc 160 default)', () => sim.line.add({ preset: 'linX', params: { A: 0, B: 0, L: 150 } }));
  await t('add L 150 Lc 140', () => sim.line.add({ preset: 'linX', params: { A: 0, B: 0, L: 150, Lc: 140 } }));
  await t('add L 300 Lc 290', () => sim.line.add({ preset: 'linX', params: { A: 0, B: 0, L: 300, Lc: 290 } }));
  const c = sim.line.get(sim.line.list({ type: 'linear' }).pop().id);
  const u0 = sim.app.state().undo, r0 = sim.app.state().rev;
  await t('update Lc 291', () => sim.line.update(c.id, { params: { Lc: 291 } }));
  await t('update L 250', () => sim.line.update(c.id, { params: { L: 250 } }));
  await t('update L 250 Lc 245', () => sim.line.update(c.id, { params: { L: 250, Lc: 245 } }));
  ok(res['add L 150 (Lc 160 default)'] === 'BAD_ARG' && /params\.Lc \(Carriage length\) must be at most L − 10 \(140 mm with L 150\), got 160 \(the default Lc/.test(msg['add L 150 (Lc 160 default)']) && res['add L 150 Lc 140'] === 'L 150 Lc 140', `add: Lc past L − 10 (also the preset's own Lc with a short L) BAD_ARG naming the limit; Lc 140 on L 150 taken as given · ${JSON.stringify(res)} ${msg['add L 150 (Lc 160 default)']}`);
  ok(res['add L 300 Lc 290'] === 'L 300 Lc 290' && res['update Lc 291'] === 'BAD_ARG' && res['update L 250'] === 'BAD_ARG' && /params\.Lc .*it is 290 now: L 250 would leave it past that; give Lc on the new length/.test(msg['update L 250']) && res['update L 250 Lc 245'] === 'BAD_ARG' && sim.app.state().undo === u0 && sim.app.state().rev === r0 && sim.line.get(c.id).params.Lc === 290 && sim.line.get(c.id).params.L === 300, `update: Lc past the limit, an L that would push Lc past it (message names Lc and L), and both together: BAD_ARG, nothing changed · ${JSON.stringify(res)} ${msg['update L 250']}`);
  await t('update L 400', () => sim.line.update(c.id, { params: { L: 400 } }));
  ok(res['update L 400'] === 'L 400 Lc 290', `a longer L leaves Lc as it was · ${res['update L 400']}`);
  // an old file with a carriage longer than the body keeps opening and is never clamped by the API
  const doc = sim.app.getDocument();
  const pre = sim.line.presets().find(p => p.id === 'linX').params;
  doc.items.push({ id: 'oLc', type: 'linear', name: 'long carriage', pos: [0, 4000, 0], rot: [0, 0, 0], parent: null, p: { ...pre, L: 150, Lc: 200, A: 0, B: 0 } });
  ok(!(await err(() => sim.app.loadDocument(doc))).code && sim.line.get('oLc').params.Lc === 200, 'an old file with Lc 200 on L 150 opens as it is');
  await t('old L 160', () => sim.line.update('oLc', { params: { L: 160 } }));
  await t('old v', () => sim.line.update('oLc', { params: { v: 100 } }));
  ok(res['old L 160'] === 'L 160 Lc 200' && res['old v'] === 'L 160 Lc 200', `old file: an L that makes it no worse is taken and Lc stays 200 (no clamp under the API) · ${JSON.stringify(res)}`);
  // the Properties panel still clamps what the user types
  w.__app.select(c.id);
  H.field('p.Lc', '900'); await tick();
  ok(S.doc.items.find(i => i.id === c.id).p.Lc === 390, `the Properties panel clamps a typed Lc to L − 10 (${S.doc.items.find(i => i.id === c.id).p.Lc})`);
}

// ======== C84: Redo kept by a failed batch and a failed single call
{
  sim.line.add({ preset: 'conv', pos: [0, 6000, 0] }); sim.app.undo();
  const redo0 = sim.app.state().redo;
  const b = await err(() => sim.app.batch(() => { sim.line.add({ preset: 'box' }); sim.line.add({ preset: 'conv' }); throw new Error('x'); }));
  ok(b.message === 'x' && sim.app.state().redo === redo0 && redo0 > 0, `C84 a failed batch keeps the Redo stack (${redo0} → ${sim.app.state().redo})`);
  const n = S.doc.items.length;
  ok(sim.app.redo() && S.doc.items.length === n + 1, 'and sim.app.redo() brings back the undone conveyor');
  sim.app.undo();
}

// ======== suggestions: junk numbers and booleans in a hand-edited file
{
  const doc = sim.app.getDocument();
  const pre = sim.line.presets().find(p => p.id === 'conv').params;
  doc.items.push({ id: 'hj', type: 'conveyor', name: 'hand edited', pos: [0, 9000, 0], rot: [0, 0, 0], parent: null, p: { ...pre, v: 'fast', W: null, run: true } });
  const toasts = []; const off = sim.app.on('toast', e => toasts.push(e.text));
  const r = await err(() => sim.app.loadDocument(doc)); await tick(); off();
  ok(toasts.some(x => /2 values were invalid and were repaired \(clamped to the range, rounded or set to the default\): .*hand edited v/.test(x) && /hand edited W/.test(x)), `the Open message names the values set to their default · ${toasts.join(' | ')}`);
  const T = Object.fromEntries(sim.line.types().find(t => t.type === 'conveyor').params.map(f => [f.key, f]));
  const p = sim.line.get('hj').params;
  ok(!r.code && p.v === T.v.default && p.W === T.W.default, `a number parameter that is not a number gets the type's default (v ${p.v}, W ${p.W})`);
  const runOpt = T.run && T.run.options.map(o => o.value);
  ok(!runOpt || (p.run === 1), `a 0 / 1 option saved as true is read as 1 (run ${JSON.stringify(p.run)}, options ${JSON.stringify(runOpt)})`);
  const u0 = sim.app.state().undo, rt = await err(() => sim.line.update('hj', { params: p }));
  ok(!rt.code && sim.app.state().undo === u0, `get → update round trip taken with no Undo step (${rt.code || 'ok'} ${rt.message || ''})`);
  const errs = H.errs.filter(e => /NaN/.test(e));
  ok(!errs.length, `no NaN geometry (${errs.length})`);
}

// ======== C85: un-awaited async calls in a batch
{
  await sim.part.open(); sim.part.new({ name: 'b8' });
  const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [60, 40] }] });
  const e1 = await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 10 });
  const u0 = sim.app.state().undo, n0 = ALL.length;
  const nb = await err(() => sim.app.batch(() => { sim.part.updateFeature(e1.id, { d: 21 }); sim.part.updateFeature(e1.id, { d: 22 }); }));
  const atEnd = { busy: !!S.pe.busy, d: S.part.feats.find(f => f.id === e1.id).d };
  ok(!nb.code && atEnd.d === 22 && sim.app.state().undo - u0 === 1, `C85 the batch resolves once the calls fn did not await are done (d ${atEnd.d} when it resolved), one Undo step (${sim.app.state().undo - u0})`);
  await tick();
  ok(ALL.length - n0 === 1, `one 'change' (${JSON.stringify(ALL.slice(n0))})`);
  // an un-awaited call that fails: the batch fails with its error and all of it is taken back
  const v0 = JSON.stringify(sim.part.get()), u1 = sim.app.state().undo, redo1 = sim.app.state().redo, r1 = sim.app.state().rev, n1 = ALL.length;
  const fb = await err(() => sim.app.batch(() => { sim.part.updateFeature(e1.id, { d: 30 }); sim.part.updateFeature('nope', { d: 1 }); }));
  await tick();
  ok(fb.code === 'NOT_FOUND' && JSON.stringify(sim.part.get()) === v0 && sim.app.state().undo === u1 && sim.app.state().redo === redo1 && sim.app.state().rev === r1 && ALL.length === n1, `an un-awaited call that fails fails the batch with its error (${fb.code}), d 30 taken back, Undo / Redo / rev as they were, no 'change'`);
  // fn throws while its un-awaited call still works: the batch waits for it, then takes all back
  const tb = await err(() => sim.app.batch(() => { sim.part.updateFeature(e1.id, { d: 31 }); throw new Error('t'); }));
  ok(tb.message === 't' && JSON.stringify(sim.part.get()) === v0 && !S.pe.busy, `fn throws with a call still working: the batch rejects once it is done and taken back (busy ${S.pe.busy})`);
  // a call that already failed when fn returned is fn's to handle (it caught it): the batch succeeds
  const cb = await err(() => sim.app.batch(async () => { try { await sim.part.updateFeature('nope', { d: 1 }); } catch (_) { } await sim.part.updateFeature(e1.id, { d: 25 }); }));
  ok(!cb.code && S.part.feats.find(f => f.id === e1.id).d === 25, `a call fn awaited and caught does not fail the batch (${cb.code || 'ok'})`);
  // nested batch left un-awaited: the outer waits for it
  const u2 = sim.app.state().undo;
  const nest = await err(() => sim.app.batch(() => { sim.app.batch(async () => { await sim.part.updateFeature(e1.id, { d: 26 }); }); }));
  ok(!nest.code && S.part.feats.find(f => f.id === e1.id).d === 26 && sim.app.state().undo === u2 + 1, `a nested batch fn did not await: the outer waits for it, one step (${nest.code || 'ok'}, ${sim.app.state().undo - u2})`);
  sim.part.close(); await tick();
}
// Assembly: an insert left un-awaited
{
  await sim.assembly.open(); sim.assembly.new({ title: 'b8' }); await tick();
  const u0 = sim.app.state().undo;
  const r = await err(() => sim.app.batch(() => { sim.assembly.insert({ step: BLK, name: 'P' }); sim.assembly.insert({ step: BLK, name: 'Q' }); }));
  ok(!r.code && sim.assembly.list().length === 2 && sim.app.state().undo === u0 + 1, `C85 Assembly: two inserts fn did not await are in the batch's one step (${r.code || 'ok'}, ${sim.assembly.list().length} components, ${sim.app.state().undo - u0} steps)`);
  sim.app.undo(); await tick();
  ok(sim.assembly.list().length === 0, 'one undo takes both back');
}

ok(ALL.every((x, i) => !i || x > ALL[i - 1]), `every 'change' went up (${ALL.length} events)`);
ok(!unhandled.length, 'no unhandled rejections ' + unhandled.join(' | '));
H.end();
