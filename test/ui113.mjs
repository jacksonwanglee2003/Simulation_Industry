// Agent B, round 6: the fixes of C72–C77 where agent C's tests (ui110, ui111) do not reach:
// - C72: rev only goes up: a successful asynchronous Part call fires one 'change' when it has settled, state().rev
//   does not move while it works, a failed one fires none; a failed addSketch from a face keeps the open sketch (C74);
// - C73: every yes / no field of a feature (flip, both, mid, flip2, equal) and of an entity (construction) takes
//   true / false only, null is left as it is, false is taken; typed booleans say "must be true or false";
// - C75: L / Lc together with A / B on the new travel is taken; another field of an axis past its travel is taken;
// - C76: assembly.insert opts.name names a one-body STEP component ('plate.step' → plate) and a copy (source);
// - C77: assembly.pattern angle 0 / 400 / −30 BAD_ARG, 360 taken by the check; mates.features limit 2 gives 2.
import { asmHarness } from './lib/asm-harness.mjs';
import fs from 'fs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const H = await asmHarness({ env: null });
const { ok, w } = H, sim = w.sim, S = w.__app.S;
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
const settle = () => H.until(() => !S.pe || !S.pe.busy, 120000);
const changes = []; sim.app.on('change', e => changes.push(e.rev));
const BLK = fs.readFileSync('test/fixtures/block.step', 'utf8');

// ======== Part: rev, yes / no fields
await sim.part.open(); sim.part.new({ name: 'B113' });
const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [60, 40] }] });
const ex = await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 10 });
await settle(); await H.sleep(20);
{
  changes.length = 0;
  const r0 = sim.app.state().rev;
  const p = sim.part.updateFeature(ex.id, { d: 12 });
  await H.sleep(0);
  const mid = sim.app.state().rev, midEv = changes.slice();
  await p; await H.sleep(20);
  const r1 = sim.app.state().rev;
  ok(mid === r0 && !midEv.length && r1 > r0 && changes.length === 1 && changes[0] === r1, `a successful updateFeature: rev held while it works (${r0} → ${mid}), one 'change' when it has settled (${JSON.stringify(changes)}, rev ${r1})`);
}
{
  changes.length = 0;
  const r0 = sim.app.state().rev;
  const x = await err(() => sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [0, 0], r: 3 }], relations: [{ type: 'radius', refs: ['C9'], value: 3 }] }));
  await H.sleep(20);
  ok(x.code === 'NOT_FOUND' && sim.app.state().rev === r0 && !changes.length, `a failed addSketch (a ref the sketch has not): ${x.code}, rev ${r0} → ${sim.app.state().rev}, no 'change' (${JSON.stringify(changes)})`);
  await sim.part.updateFeature(ex.id, { d: 10 }); await H.sleep(20);
  ok(changes.length === 1 && changes[0] === r0 + 1, `then a real change: one 'change' with rev ${r0 + 1}, not a value shown before (${JSON.stringify(changes)})`);
}
{
  const open = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'line', a: [100, 0], b: [140, 0] }], keepOpen: true });
  const x = await err(() => sim.part.addSketch({ plane: { face: 9999 } }));
  ok(x.code && x.code !== 'INTERNAL' && sim.app.state().sketch === open.id, `a failed addSketch on a face the solid has not (${x.code}) leaves the open sketch open (${sim.app.state().sketch})`);
  const y = await err(() => sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [0, 0], r: 3, construction: 1 }] }));
  ok(y.code === 'BAD_ARG' && /construction must be true or false, got 1/.test(y.message) && sim.app.state().sketch === open.id, `construction 1: BAD_ARG "${y.message}", the open sketch stays open`);
  const [c] = sim.part.sketchAdd([{ type: 'circle', c: [120, 30], r: 4, construction: false }, { type: 'circle', c: [120, 60], r: 4, construction: true }]);
  const ents = sim.part.sketch().entities;
  ok(!ents.find(e => e.id === c.id).construction && ents.filter(e => e.construction).length === 1, 'construction false / true taken as given');
  await sim.part.exitSketch();
}
{
  const bad = [];
  const tries = [
    ['extrude both "true"', () => sim.part.updateFeature(ex.id, { both: 'true' }), 'patch.both'],
    ['extrude flip 1', () => sim.part.updateFeature(ex.id, { flip: 1 }), 'patch.flip'],
    ['lpattern flip2 "no"', () => sim.part.addFeature({ type: 'lpattern', feats: [ex.id], dir: 'X', n: 2, d: 80, dir2: 'Y', n2: 2, d2: 60, flip2: 'no' }), 'opts.flip2'],
    ['cpattern equal 0', () => sim.part.addFeature({ type: 'cpattern', feats: [ex.id], axis: 'Z', n: 3, equal: 0 }), 'opts.equal'],
    ['removeFeature children "yes"', () => sim.part.removeFeature(ex.id, { children: 'yes' }), 'opts.children'],
  ];
  for (const [n, fn, field] of tries) { const r = await err(fn); if (r.code !== 'BAD_ARG' || !r.message.includes(field + ' must be true or false')) bad.push(`${n}: ${r.code || 'taken'} ${r.message || ''}`); }
  const n0 = sim.part.get().features.length;
  ok(!bad.length && sim.part.get().features.length === n0, `yes / no fields: a string or a number is BAD_ARG "… must be true or false" (typed ones too) · ${bad.join(' | ')}`);
  const f1 = await err(() => sim.part.updateFeature(ex.id, { flip: null, d: 11 }));
  const f2 = await err(() => sim.part.updateFeature(ex.id, { flip: false, d: 10 }));
  ok(f1.ok && f2.ok && S.part.feats.find(f => f.id === ex.id).flip !== null, `flip null is left as it is, flip false is taken (${f1.code || 'ok'}, ${f2.code || 'ok'})`);
}

// ======== Line: travel
sim.part.close(); if (sim.app.getMode() !== 'line') sim.app.setMode('line');
sim.app.new({ title: 'B113 line' });
{
  const ax = sim.line.add({ preset: 'linX', pos: [0, 0, 0], params: { A: -300, B: 300 } });
  const both = await err(() => sim.line.update(ax.id, { params: { L: 500, A: -100, B: 150 } }));
  ok(both.ok && both.ok.params.L === 500 && both.ok.params.A === -100, 'L 500 with A / B on the new travel in the same patch: taken');
  const shrink = await err(() => sim.line.update(ax.id, { params: { L: 300 } }));
  ok(shrink.code === 'BAD_ARG' && /params\.[AB] .*±70/.test(shrink.message) && /L 300/.test(shrink.message) && sim.line.get(ax.id).params.L === 500, `L 300 alone (travel ±70, A −100 / B 150): BAD_ARG naming A / B and the range, nothing changed · ${shrink.message}`);
  const other = await err(() => sim.line.update(ax.id, { params: { v: 120 }, name: 'Axis B113' }));
  ok(other.ok && other.ok.params.v === 120, 'another field of the axis: not checked against the travel, taken');
  ok(!(await err(() => sim.line.update(ax.id, { params: sim.line.get(ax.id).params }))).code, 'get → update round trip still taken');
}

// ======== Assembly: insert names, pattern angle, features limit
await sim.assembly.open(); sim.assembly.new({ title: 'B113 asm' });
{
  const [p] = await sim.assembly.insert({ step: BLK, name: 'plate.step' });
  ok(p && p.name === 'plate', `a one-body STEP with name 'plate.step': the component is plate (${p && p.name})`);
  const [q] = await sim.assembly.insert({ source: p.source, name: '  Copy B  ' });
  ok(q && q.name === 'Copy B', `another copy (source) with name '  Copy B  ': ${q && q.name}`);
  const [r] = await sim.assembly.insert({ source: p.source });
  ok(r && r.name !== 'Copy B' && r.name !== 'plate', `left out: the name of the source, numbered (${r && r.name})`);
  const two = sim.mates.features(p.id, { limit: 2 });
  ok(two.length === 2, 'mates.features limit 2 → 2');
  const axis = sim.mates.features(p.id, { kind: 'axis', limit: 1 })[0] || sim.mates.features(p.id, { entity: 'edge', limit: 1 })[0];
  const got = {};
  for (const a of [0, 400, -30]) { const x = await err(() => sim.assembly.pattern({ type: 'circular', ids: [p.id], ref: axis.ref, count: 2, equal: false, angle: a })); got[a] = x.code || 'taken'; }
  ok(Object.values(got).every(c => c === 'BAD_ARG'), `assembly.pattern angle 0 / 400 / −30: BAD_ARG · ${JSON.stringify(got)}`);
  const n0 = sim.assembly.list().length;
  const sp = await err(() => sim.assembly.pattern({ type: 'linear', ids: [p.id], ref: sim.mates.features(p.id, { entity: 'edge', limit: 1 })[0].ref, count: 2, spacing: 120 }));
  ok(sp.ok && sp.ok.length === 1 && sim.assembly.list().length === n0 + 1, 'a linear pattern with spacing 120 still makes its copy');
}

ok(!unhandled.length, 'no unhandled rejections ' + unhandled.join(' | '));
H.end();
