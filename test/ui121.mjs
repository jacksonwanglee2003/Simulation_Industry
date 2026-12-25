// Agent C round 9 — C86: the Undo history is capped at 120 steps (pushUndo / pushPartUndo drop the oldest). The
// API's one-step rules count on the stack's length (batch: n0 = stack.length; oneStep: undoS.length), so once the
// history is full the length no longer grows: a failed batch or call is not taken back, and a batch or a call that
// changes several fields is several Undo steps. Checked in Layout, Assembly and Part with a full history, and the
// same calls with a short history as the control.
import { asmHarness } from './lib/asm-harness.mjs';
import fs from 'fs';

const H = await asmHarness({ env: null });
const { ok, w } = H, sim = w.sim, S = w.__app.S;
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
const BLK = fs.readFileSync('test/fixtures/block.step', 'utf8');
const tick = () => H.sleep(30);
const settle = () => H.until(() => !S.pe || !S.pe.busy, 120000);
const J = x => JSON.stringify(x);
const docNow = () => J(sim.app.getDocument());

// the same four checks, with a short history and with a full one
async function layout(full) {
  const tag = full ? 'full history (120)' : 'short history';
  sim.app.new(); await tick();
  const c = sim.line.add({ preset: 'conv' });
  if (full) for (let i = 0; i < 125; i++) sim.line.update(c.id, { params: { v: 100 + i } });
  await tick();
  const u = sim.app.state().undo, r = {};
  // 1. a failed batch is taken back
  const d0 = docNow();
  const f = await err(() => sim.app.batch(() => { sim.line.add({ preset: 'box' }); sim.line.add({ preset: 'box' }); throw new Error('x'); }));
  r.failedBatch = `${f.message} ${docNow() === d0 ? 'taken back' : `kept ${sim.line.list().length - 1} items added`}`;
  // 2. a batch is one Undo step
  const n = sim.line.list().length;
  await sim.app.batch(() => { sim.line.add({ preset: 'box' }); sim.line.add({ preset: 'box' }); sim.line.add({ preset: 'box' }); });
  sim.app.undo(); await tick();
  r.batchStep = sim.line.list().length === n ? 'one step' : `one undo left ${sim.line.list().length - n} of 3`;
  // 3. an update of several fields is one Undo step
  sim.line.update(c.id, { name: 'n1', params: { v: 1, W: 301 } });
  sim.app.undo(); await tick();
  const g = sim.line.get(c.id);
  r.updateStep = g.name !== 'n1' && g.params.v !== 1 && g.params.W !== 301 ? 'one step' : `one undo left ${J({ name: g.name, v: g.params.v, W: g.params.W })}`;
  // 4. add with pos is one Undo step
  const b = sim.line.add({ preset: 'box', pos: [0, 3000, 0] }); sim.app.undo(); await tick();
  r.addPos = !sim.line.list().some(i => i.id === b.id) ? 'one step' : 'one undo left the box';
  H.log(tag, `undo ${u}`, J(r));
  return r;
}
const short = await layout(false), fullL = await layout(true);
ok(J(Object.values(short)) === J(['x taken back', 'one step', 'one step', 'one step']), `control, Layout with a short history: a failed batch is taken back; a batch, a multi-field update and an add with pos are one Undo step each · ${J(short)}`);
ok(fullL.failedBatch === 'x taken back', `C86 Layout with a full Undo history (120): a batch that throws should be taken back (all or nothing), but its two adds stay · ${fullL.failedBatch}`);
ok(fullL.batchStep === 'one step' && fullL.updateStep === 'one step' && fullL.addPos === 'one step', `C86 Layout with a full Undo history: a batch, an update of several fields and an add with pos should each be one Undo step (CONVENTIONS Undo), but one undo takes back only their last part · ${J(fullL)}`);

// Assembly: a single update REFUSED after its first field (a Lock mate holds the part) with a full history
{
  await sim.assembly.open(); sim.assembly.new({ title: 'C121' }); await tick();
  const [a] = await sim.assembly.insert({ step: BLK, name: 'A' }); const [b] = await sim.assembly.insert({ step: BLK, name: 'B' }); const [c] = await sim.assembly.insert({ step: BLK, name: 'C' }); await tick();
  const fa = sim.mates.features(a.id, { normal: [0, 0, 1], limit: 1 })[0], fb = sim.mates.features(b.id, { normal: [0, 0, -1], limit: 1 })[0];
  await sim.mates.add({ type: 'lock', refs: [fa.ref, fb.ref] }); await tick();
  const res = {};
  for (const full of [false, true]) {
    if (full) for (let i = 0; i < 125; i++) sim.assembly.move(c.id, { by: [1, 0, 0] });
    await tick();
    const d0 = docNow();
    const x = await err(() => sim.assembly.update(b.id, { name: 'Renamed', pos: [500, 500, 500] }));
    res[full ? 'full' : 'short'] = `${x.code} ${docNow() === d0 ? 'nothing changed' : `name ${sim.assembly.get(b.id).name}`} (undo ${sim.app.state().undo})`;
  }
  ok(/^REFUSED nothing changed/.test(res.short), `control, Assembly with a short history: an update REFUSED after its name changed takes the name back · ${res.short}`);
  ok(/^REFUSED nothing changed/.test(res.full), `C86 Assembly with a full Undo history: an update REFUSED after its first field should change nothing, but the new name stays · ${res.full}`);
  sim.assembly.close(); await tick();
}

// Part: a failed batch with a full Part history
{
  await sim.part.open(); sim.part.new({ name: 'C121' });
  const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [60, 40] }] });
  const ex = await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 10 }); await settle();
  const res = {};
  for (const full of [false, true]) {
    if (full) for (let i = 0; i < 120; i++) await sim.part.updateFeature(ex.id, { d: 11 + (i % 5) });
    await settle();
    const p0 = J(sim.part.get());
    const f = await err(() => sim.app.batch(async () => { await sim.part.updateFeature(ex.id, { d: 40 }); await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [10, 10], r: 3 }] }); throw new Error('y'); }));
    await settle(); await tick();
    res[full ? 'full' : 'short'] = `${f.message} ${J(sim.part.get()) === p0 ? 'taken back' : `kept (d ${S.part.feats.find(x => x.id === ex.id).d}, ${S.part.feats.length} features)`} (undo ${sim.app.state().undo})`;
  }
  ok(/^y taken back/.test(res.short), `control, Part with a short history: a batch that throws is taken back · ${res.short}`);
  ok(/^y taken back/.test(res.full), `C86 Part with a full Undo history (120): a batch that throws should be taken back, but the new depth and sketch stay · ${res.full}`);
  sim.part.close(); await tick();
}
H.end();
