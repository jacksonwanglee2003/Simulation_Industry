// Agent C round 9 — B's fixes of C82–C85 checked with variations:
//   C82 measure `origin` in every form a ref takes (item, a whole features() entry, a raw ref, a point, { ref }),
//       in a and b, in entity and pick, in Layout and Assembly; true wins and needs a component; look-alikes BAD_ARG.
//   C83 Lc ≤ L − 10: types() maxOf, add / update / L-only / both / boundaries, old files (round trip, no clamp,
//       only what a patch makes worse refused), the Properties clamp, presets and the sample line within the rule.
//   C84 Redo kept after a failed batch or call in Layout, Part, Assembly and the Library environment, and redo then
//       brings back what was undone.
//   C85 un-awaited async calls in a batch: Assembly inserts, library.insert in Layout, Part calls, fn throwing while
//       they work, nested batches, Promise.all, mixed with awaited calls, rev held, one 'change'.
//   C87 (new, LOW) an un-awaited call that fails its argument check does not fail the batch.
import { asmHarness } from './lib/asm-harness.mjs';
import fs from 'fs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const H = await asmHarness({ env: null });
const { ok, w } = H, sim = w.sim, S = w.__app.S;
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
const BLK = fs.readFileSync('test/fixtures/block.step', 'utf8');
const tick = () => H.sleep(30);
const settle = () => H.until(() => !S.pe || !S.pe.busy, 120000);
const ALL = []; sim.app.on('change', e => ALL.push(e.rev));
const st = () => { const s = sim.app.state(); return { undo: s.undo, redo: s.redo, rev: s.rev }; };
const same = (a, b) => a.undo === b.undo && a.redo === b.redo && a.rev === b.rev;
const J = x => JSON.stringify(x);
const docNow = () => J(sim.app.getDocument());

// ======== C82: origin in every form
const LOOK = ['false', 'true', 0, 1, '', 'no', {}, []];
async function originMatrix(env, a, b) {
  const e = sim.mates.features(a.id, { limit: 1 })[0], r = e.ref, kindOf = e.kind;
  const B = { item: b.id, origin: true };
  const forms = {
    item: o => ({ item: a.id, face: 'top', ...o }),
    entry: o => ({ ...e, ...o }),
    raw: o => ({ ...r, ...o }),
    point: o => ({ point: [1, 2, 3], ...o }),
    ref: o => ({ ref: { ...r, ...o } }),
    refOuter: o => ({ ref: r, ...o }),
  };
  const want = { item: 'plane', entry: kindOf, raw: kindOf, point: 'point', ref: kindOf, refOuter: kindOf };
  const bad = [], res = {};
  const rev0 = st().rev, n0 = ALL.length;
  for (const [f, mk] of Object.entries(forms)) {
    const field = f === 'ref' ? 'opts.a.ref.origin' : 'opts.a.origin';
    for (const v of LOOK) {
      const x = await err(() => sim.measure.between({ a: mk({ origin: v }), b: B }));
      if (x.code !== 'BAD_ARG' || !x.message.includes(`${field} must be true or false`)) bad.push(`${f} ${J(v)} → ${x.code || x.ok.a.kind}`);
      const y = await err(() => sim.measure.between({ a: B, b: mk({ origin: v }) }));
      if (y.code !== 'BAD_ARG' || !y.message.includes(field.replace('opts.a', 'opts.b'))) bad.push(`b ${f} ${J(v)} → ${y.code || y.ok.b.kind}`);
      const z = await err(() => sim.measure.entity(mk({ origin: v })));
      if (z.code !== 'BAD_ARG' || !z.message.includes(field.replace('opts.a', 'ref'))) bad.push(`entity ${f} ${J(v)} → ${z.code || z.ok.kind}`);
    }
    for (const v of [true, false, null, undefined]) {
      const x = await err(() => sim.measure.between({ a: mk({ origin: v }), b: B }));
      res[`${f} ${v}`] = x.code ? `${x.code}${/needs a component/.test(x.message) ? ' (needs a component)' : ''}` : x.ok.a.kind;
    }
  }
  ok(!bad.length, `C82 ${env}: every look-alike origin (${LOOK.map(J).join(' ')}) next to item, a whole entry, a raw ref, a point, inside ref and next to ref is BAD_ARG naming the field, in a, b and entity · ${bad.slice(0, 6).join('; ')}`);
  const wrongTrue = Object.keys(forms).filter(f => f !== 'point' && res[`${f} true`] !== 'origin');
  ok(!wrongTrue.length && res['point true'] === 'BAD_ARG (needs a component)', `C82 ${env}: origin true measures the component's origin in every form with a component, and { point, origin: true } is BAD_ARG "needs a component" · ${J(res)}`);
  const wrongOff = Object.keys(forms).filter(f => [false, null, undefined].some(v => res[`${f} ${v}`] !== want[f]));
  ok(!wrongOff.length, `C82 ${env}: origin false / null / left out measures the face, the entry, the raw ref, the point or the ref itself · ${wrongOff.map(f => `${f}: ${res[`${f} false`]}/${res[`${f} null`]}/${res[`${f} undefined`]} (want ${want[f]})`).join('; ')}`);
  // inner and outer together: true wins wherever it is
  const io = {};
  for (const [k, o] of [['inner true outer false', { ref: { ...r, origin: true }, origin: false }], ['inner false outer true', { ref: { ...r, origin: false }, origin: true }], ['face top + origin true', { item: a.id, face: 'top', origin: true }], ['ref + face + origin true', { ref: r, face: 'bottom', origin: true }]]) {
    const x = await err(() => sim.measure.between({ a: o, b: B })); io[k] = x.code || x.ok.a.kind;
  }
  ok(Object.values(io).every(k => k === 'origin'), `C82 ${env}: origin true wins over face, the entry's feature and the other origin field · ${J(io)}`);
  // unknown component: NOT_FOUND before the origin check
  const nf = [await err(() => sim.measure.entity({ item: 'zz', origin: 'x' })), await err(() => sim.measure.entity({ ref: { id: 'zz' }, origin: true })), await err(() => sim.measure.entity({ id: 'zz', origin: 'x' }))].map(x => x.code);
  ok(nf.every(c => c === 'NOT_FOUND'), `C82 ${env}: an unknown component is NOT_FOUND whatever origin says (${nf.join(', ')})`);
  // pick: a refused pick picks nothing; origin true picks the origin
  sim.measure.open();
  const p1 = await err(() => sim.measure.pick({ ...e, origin: 'no' })), p2 = await err(() => sim.measure.pick({ point: [0, 0, 0], origin: true }));
  const nothing = sim.measure.state().selections.length === 0;
  await err(() => sim.measure.pick({ ...e, origin: true }));
  const picked = sim.measure.state().entities.map(x => x.kind);
  ok(p1.code === 'BAD_ARG' && p2.code === 'BAD_ARG' && nothing && J(picked) === '["origin"]', `C82 ${env}: measure.pick refuses a look-alike and { point, origin: true } and picks nothing; an entry with origin true picks the origin (${p1.code}, ${p2.code}, ${J(picked)})`);
  sim.measure.close(); await tick();
  ok(st().rev === rev0 && ALL.length === n0, `C82 ${env}: measuring changes nothing (rev ${rev0} → ${st().rev}, ${ALL.length - n0} 'change')`);
}
{
  const a = sim.line.add({ preset: 'conv' }), b = sim.line.add({ preset: 'conv', pos: [0, 1500, 0] }); await tick();
  await originMatrix('Layout', a, b);
  sim.app.undo(); sim.app.undo(); await tick();
}

// ======== C83: Lc ≤ L − 10
{
  const T = sim.line.types();
  const withMax = T.flatMap(t => t.params.filter(f => f.maxOf).map(f => ({ type: t.type, f, keys: t.params.map(p => p.key) })));
  ok(withMax.length === 1 && withMax[0].type === 'linear' && withMax[0].f.key === 'Lc' && J(withMax[0].f.maxOf) === J({ key: 'L', offset: -10 }) && withMax[0].keys.includes('L'), `C83 types(): one field has maxOf, linear Lc { key: 'L', offset: -10 }, and its key is a parameter of the same type · ${J(withMax.map(x => [x.type, x.f.key, x.f.maxOf]))}`);
  ok(T.every(t => t.params.every(f => !('max' in f) || (typeof f.max === 'number' && Number.isFinite(f.max)))) && J(T.flatMap(t => t.params.filter(f => 'max' in f).map(f => [t.type, f.key, f.max]))) === J([['servo', 'rpm', 6000], ['motor', 'fo', 120], ['motor', 'fp', 500], ['gearbox', 'ratio', 1000], ['gearbox', 'eff', 100], ['aircyl', 'v', 3000], ['gripper', 'tj', 5], ['gripper', 'fo', 300], ['camera', 'bl', 90], ['sensor', 'gap', 300], ['sensor', 'Hc', 2000], ['sensor', 'ctol', 100], ['plc', 'di', 256], ['plc', 'dq', 256], ['plc', 'ai', 256], ['plc', 'aq', 256], ['plc', 'hs', 16], ['plc', 'nDI', 16], ['plc', 'nDQ', 16], ['plc', 'nAI', 16], ['plc', 'nAQ', 16], ['plc', 'nHS', 8], ['plc', 'nCM', 8], ['ipc', 'lan', 16]]) /* + a sensor's slot width, curtain height, colour tolerance (round 8) + round 9 drive / control limits + round 10 rod speed, jaw time, finger opening */ && T.every(t => t.params.every(f => !f.maxOf || (typeof f.maxOf.key === 'string' && Number.isFinite(f.maxOf.offset)))), 'types(): a max is a plain number (camera bl: 90, round 7 R7-10; sensor gap 300, Hc 2000, ctol 100, round 8), maxOf the one relative limit, every maxOf is { key: string, offset: number }');
  const ret = sim.describe('line.types')[0].returns;
  ok(/maxOf\?/.test(ret) && /at most params\[key\] \+ offset/.test(ret), `describe('line.types') explains maxOf · ${ret.slice(0, 80)}…`);
  const api = fs.readFileSync('docs/API.md', 'utf8');
  ok(/`Lc` Carriage length \(mm\), ≥ 30, ≤ L − 10/.test(api) && /\*\*Lc ≤ L − 10\*\*/.test(api), 'docs/API.md shows "≤ L − 10" in the type table and the placement rule');
  // every linear preset and the sample line keep the rule
  const pre = sim.line.presets().filter(p => p.type === 'linear').map(p => ({ id: p.id, L: p.params.L, Lc: p.params.Lc }));
  ok(pre.length >= 3 && pre.every(p => p.Lc <= p.L - 10), `every linear preset has Lc ≤ L − 10 · ${J(pre)}`);
  const u0 = st().undo;
  sim.line.loadSample(); await tick();
  const smp = sim.line.list({ type: 'linear' }).map(i => sim.line.get(i.id).params).map(p => ({ L: p.L, Lc: p.Lc }));
  ok(smp.length && smp.every(p => p.Lc <= p.L - 10), `the sample line's axes keep it · ${J(smp)}`);
  for (const i of sim.line.list()) await err(() => sim.line.remove(i.id));
  await tick();

  const res = {}, msg = {};
  const P = x => x.code || `L ${x.ok.params.L} Lc ${x.ok.params.Lc}`;
  const t = async (k, fn) => { const x = await err(fn); res[k] = P(x); if (x.message) msg[k] = x.message; return x; };
  await t('add Lc = L − 10', () => sim.line.add({ preset: 'linZ', params: { Lc: 390, A: 0, B: 0 } }));
  await t('add Lc = L − 10 + 0.001', () => sim.line.add({ preset: 'linZ', params: { Lc: 390.001, A: 0, B: 0 } }));
  await t('add type linear L 150', () => sim.line.add({ type: 'linear', params: { L: 150, A: 0, B: 0 } }));
  await t('add cyl L 150 (Lc 60 fits)', () => sim.line.add({ preset: 'cyl', params: { L: 150, A: 0, B: 0 } }));
  ok(res['add Lc = L − 10'] === 'L 400 Lc 390' && res['add Lc = L − 10 + 0.001'] === 'BAD_ARG' && /must be at most L − 10 \(390 mm with L 400\), got 390\.001/.test(msg['add Lc = L − 10 + 0.001']) && res['add type linear L 150'] === 'BAD_ARG' && /the default Lc/.test(msg['add type linear L 150']) && res['add cyl L 150 (Lc 60 fits)'] === 'L 150 Lc 60', `C83 add: the boundary Lc = L − 10 is taken, 0.001 past it is BAD_ARG naming the limit; a short L with the type's default Lc names the default · ${J(res)}`);
  const c = sim.line.add({ preset: 'linX', params: { A: 0, B: 0 } }); await tick();
  const s0 = st(), d0 = docNow(); let n0 = ALL.length;
  for (const [k, p] of [['Lc 791', { Lc: 791 }], ['L 160', { L: 160 }], ['L 300 Lc 295', { L: 300, Lc: 295 }]]) await t(`update ${k}`, () => sim.line.update(c.id, { params: p }));
  await tick();
  H.log(msg['update L 160']);
  ok(res['update Lc 791'] === 'BAD_ARG' && res['update L 160'] === 'BAD_ARG' && /it is 160 now: L 160 would leave it past that; give Lc on the new length/.test(msg['update L 160']) && res['update L 300 Lc 295'] === 'BAD_ARG' && same(st(), s0) && docNow() === d0 && ALL.length === n0, `C83 update: Lc past it, an L-only patch that pushes Lc past it (message names Lc and the fix) and both past it: BAD_ARG; nothing changed (Undo / Redo / rev, no 'change') · ${J(res)}`);
  await t('update Lc 300 L 310 (Lc first in the patch)', () => sim.line.update(c.id, { params: { Lc: 300, L: 310 } }));
  await t('update L 400 Lc 390', () => sim.line.update(c.id, { params: { L: 400, Lc: 390 } }));
  await t('update L 900 (longer)', () => sim.line.update(c.id, { params: { L: 900 } }));
  ok(res['update Lc 300 L 310 (Lc first in the patch)'] === 'L 310 Lc 300' && res['update L 400 Lc 390'] === 'L 400 Lc 390' && res['update L 900 (longer)'] === 'L 900 Lc 390', `C83 L and Lc together are checked on the whole patch whatever the key order; a longer L alone leaves Lc as it is · ${J(res)}`);
  // in a batch: L then Lc in two updates is refused at the first; in one patch it is taken
  const bf = await err(() => sim.app.batch(() => { sim.line.update(c.id, { params: { L: 200 } }); sim.line.update(c.id, { params: { Lc: 150 } }); }));
  const bo = await err(() => sim.app.batch(() => { sim.line.update(c.id, { params: { L: 200, Lc: 150 } }); }));
  ok(bf.code === 'BAD_ARG' && !bo.code && sim.line.get(c.id).params.L === 200 && sim.line.get(c.id).params.Lc === 150, `C83 in a batch: shortening L in one update and Lc in the next fails at the first (BAD_ARG, all taken back); one patch with both is taken (${bf.code}, ${bo.code || 'ok'})`);

  // an old file with the carriage longer than the body
  const doc = sim.app.getDocument(), lx = sim.line.presets().find(p => p.id === 'linX').params;
  doc.items.push({ id: 'oLc', type: 'linear', name: 'old', pos: [0, 4000, 0], rot: [0, 0, 0], parent: null, p: { ...lx, L: 150, Lc: 200, A: 0, B: 0 } });
  doc.items.push({ id: 'oLs', type: 'linear', name: 'old strings', pos: [0, 5000, 0], rot: [0, 0, 0], parent: null, p: { ...lx, L: '150', Lc: '200', A: '0', B: '0' } });
  const ld = await err(() => sim.app.loadDocument(doc)); await tick();
  const o = sim.line.get('oLc').params, os = sim.line.get('oLs').params;
  ok(!ld.code && o.Lc === 200 && os.Lc === 200 && os.L === 150, `C83 an old file with Lc 200 on L 150 (also as strings) opens as it is (${o.L}/${o.Lc}, ${os.L}/${os.Lc})`);
  let u1 = st().undo;
  await t('old round trip', () => sim.line.update('oLc', { params: o }));
  await t('old strings round trip', () => sim.line.update('oLs', { params: os }));
  ok(res['old round trip'] === 'L 150 Lc 200' && res['old strings round trip'] === 'L 150 Lc 200' && st().undo === u1, `old file: get → update round trips are taken with no Undo step (${st().undo - u1})`);
  await t('old v', () => sim.line.update('oLc', { params: { v: 99 } }));
  await t('old name + rot', () => sim.line.update('oLc', { name: 'old axis', rot: [0, 0, 90] }));
  await t('old L 155 (no worse)', () => sim.line.update('oLc', { params: { L: 155 } }));
  await t('old L 152 (worse than now)', () => sim.line.update('oLc', { params: { L: 152 } }));
  await t('old Lc 180 (still past)', () => sim.line.update('oLc', { params: { Lc: 180 } }));
  await t('old Lc 145 (onto it)', () => sim.line.update('oLc', { params: { Lc: 145 } }));
  ok(res['old v'] === 'L 150 Lc 200' && res['old name + rot'] === 'L 150 Lc 200' && res['old L 155 (no worse)'] === 'L 155 Lc 200' && res['old L 152 (worse than now)'] === 'BAD_ARG' && /further past/.test(msg['old L 152 (worse than now)']) && res['old Lc 180 (still past)'] === 'BAD_ARG' && res['old Lc 145 (onto it)'] === 'L 155 Lc 145', `C83 old file: other fields and an L that is no worse are taken with Lc left at 200 (never clamped); an L that makes it worse or an Lc moved to another value past it is BAD_ARG; an Lc onto it is taken · ${J(res)}`);
  sim.app.undo(); await tick();
  const dup = await err(() => sim.line.duplicate('oLc'));
  const rt = sim.app.getDocument(); await sim.app.loadDocument(rt); await tick();
  ok(!dup.code && sim.line.get('oLc').params.Lc === 200 && sim.line.get(dup.ok.id || dup.ok[0]?.id || 'oLc').params.Lc === 200, `old file: duplicate keeps Lc 200, and getDocument → loadDocument keeps it (${dup.code || 'ok'})`);
  // the Properties panel: a typed L clamps Lc, one Undo step, undo puts both back; another field leaves an old Lc alone
  w.__app.select(c.id); u1 = st().undo;
  H.field('p.L', '155'); await tick();
  const cp = S.doc.items.find(i => i.id === c.id).p;
  ok(cp.L === 155 && cp.Lc === 145 && st().undo === u1 + 1, `Properties: L 155 typed clamps Lc 150 → 145 (L − 10), one Undo step (${cp.L}/${cp.Lc}, +${st().undo - u1})`);
  sim.app.undo(); await tick();
  const cb = S.doc.items.find(i => i.id === c.id).p;
  ok(cb.L === 200 && cb.Lc === 150, `undo puts L and Lc back together (${cb.L}/${cb.Lc})`);
  w.__app.select('oLc'); H.field('p.v', '55'); await tick();
  const op = S.doc.items.find(i => i.id === 'oLc').p;
  ok(op.v === 55 && op.Lc === 200, `Properties: v typed on the old axis leaves its Lc 200 alone (${op.v}/${op.Lc})`);
  w.__app.select(null);
}

// ======== C84: Redo kept after a failed batch / call, and redo brings back what was undone
const redoCheck = async (env, mkUndo, fails) => {
  const out = {};
  await mkUndo(); await settle(); await tick();
  const s0 = st(), d0 = sim.app.getMode() === 'part' ? J(sim.part.get()) : docNow();
  for (const [k, fn] of fails) {
    const x = await err(fn); await settle(); await tick();
    const d = sim.app.getMode() === 'part' ? J(sim.part.get()) : docNow();
    out[k] = `${x.code || x.message || 'ok?'} ${same(st(), s0) && d === d0 ? 'kept' : `changed ${J(s0)} → ${J(st())}${d === d0 ? '' : ' doc'}`}`;
  }
  const r = sim.app.redo(); await settle(); await tick();
  return { out, redone: r, s0 };
};
{
  // Layout
  const box = sim.line.add({ preset: 'box', pos: [0, 7000, 0] });
  const { out, redone } = await redoCheck('Layout', () => { sim.line.update(box.id, { name: 'Redo me' }); sim.app.undo(); }, [
    ['sync throw', () => sim.app.batch(() => { sim.line.add({ preset: 'conv' }); sim.line.update(box.id, { name: 'x' }); throw new Error('s'); })],
    ['throw after awaits', () => sim.app.batch(async () => { sim.line.add({ preset: 'conv' }); await tick(); sim.line.add({ preset: 'box' }); await tick(); throw new Error('a'); })],
    ['inner BAD_ARG', () => sim.app.batch(() => { sim.line.add({ preset: 'conv' }); sim.line.update(box.id, { params: { L: -1 } }); })],
    ['un-awaited library.insert NOT_FOUND', () => sim.app.batch(() => { sim.line.add({ preset: 'conv' }); sim.library.insert('nope'); })],
    ['single BAD_ARG', () => sim.line.update(box.id, { name: 'y', params: { L: 'x' } })],
  ]);
  ok(Object.values(out).every(v => / kept$/.test(v)) && redone && sim.line.get(box.id).name === 'Redo me', `C84 Layout: after each failed batch or call the Undo / Redo stacks, rev and the document are as they were, and sim.app.redo() then brings back the undone rename · ${J(out)} name ${sim.line.get(box.id).name}`);
}
{
  // Assembly (sync, async, un-awaited, and a single update refused after its first field)
  await sim.assembly.open(); sim.assembly.new({ title: 'C120' }); await tick();
  const [a] = await sim.assembly.insert({ step: BLK, name: 'A' }); const [b] = await sim.assembly.insert({ step: BLK, name: 'B' }); const [c] = await sim.assembly.insert({ step: BLK, name: 'C' }); sim.assembly.move(c.id, { by: [0, 300, 0] }); await tick();
  const fa = sim.mates.features(a.id, { normal: [0, 0, 1], limit: 1 })[0], fb = sim.mates.features(b.id, { normal: [0, 0, -1], limit: 1 })[0];
  const lk = await err(() => sim.mates.add({ type: 'lock', refs: [fa.ref, fb.ref] })); await tick();
  const p0 = sim.assembly.get(c.id).pos;
  const { out, redone } = await redoCheck('Assembly', () => { sim.assembly.move(c.id, { by: [25, 0, 0] }); sim.app.undo(); }, [
    ['sync throw', () => sim.app.batch(() => { sim.assembly.move(c.id, { by: [0, 10, 0] }); throw new Error('s'); })],
    ['awaited bad STEP', () => sim.app.batch(async () => { await sim.assembly.insert({ step: BLK, name: 'Q' }); await sim.assembly.insert({ step: 'not a step' }); })],
    ['un-awaited bad STEP', () => sim.app.batch(() => { sim.assembly.insert({ step: BLK, name: 'G' }); sim.assembly.insert({ step: 'not a step' }); })],
    ['single update refused after its name (locked)', () => sim.assembly.update(b.id, { name: 'Renamed', pos: [500, 500, 500] })],
  ]);
  ok(!lk.code && Object.values(out).every(v => / kept$/.test(v)) && redone && sim.assembly.get(c.id).pos[0] === p0[0] + 25 && sim.assembly.get(b.id).name === 'B', `C84 Assembly: after each failed batch or call (an update REFUSED after its first field included) everything is as it was, and redo brings back the undone move · ${J(out)} pos ${J(sim.assembly.get(c.id).pos)}`);

  // ======== C85 in Assembly
  let s0 = st(), d0 = docNow(), n0 = ALL.length;
  const okb = await err(() => sim.app.batch(() => { sim.assembly.insert({ step: BLK, name: 'G1' }); sim.assembly.move(c.id, { by: [0, 10, 0] }); sim.assembly.insert({ step: BLK, name: 'G2' }); }));
  await tick();
  ok(!okb.code && sim.assembly.list().length === 5 && st().undo === s0.undo + 1 && ALL.length === n0 + 1 && ALL[ALL.length - 1] > s0.rev, `C85 Assembly: two un-awaited inserts around a move are one Undo step, one 'change' (${okb.code || 'ok'}, ${sim.assembly.list().length} components, ${J(ALL.slice(n0))})`);
  sim.app.undo(); await tick();
  ok(sim.assembly.list().length === 3 && docNow() === d0, 'one undo takes the two inserts and the move back');
  s0 = st(); d0 = docNow(); n0 = ALL.length;
  const tw = await err(() => sim.app.batch(() => { sim.assembly.insert({ step: BLK, name: 'T' }); throw new Error('t'); }));
  await tick();
  ok(tw.message === 't' && docNow() === d0 && same(st(), s0) && ALL.length === n0, `C85 Assembly: fn throws while its insert works: the batch waits, takes the insert back, Undo / Redo / rev as they were, no 'change' (${sim.assembly.list().length} components)`);
  const ne = await err(() => sim.app.batch(() => { sim.assembly.move(c.id, { by: [0, 5, 0] }); sim.app.batch(async () => { await sim.assembly.insert({ step: BLK, name: 'N' }); throw new Error('inner'); }); }));
  await tick();
  ok(ne.message === 'inner' && docNow() === d0 && same(st(), s0) && ALL.length === n0, `C85 Assembly: a nested batch left un-awaited that fails fails the outer one, all taken back (${ne.message})`);
  const pa = await err(() => sim.app.batch(() => Promise.all([sim.assembly.insert({ step: BLK, name: 'A1' }), sim.assembly.insert({ step: BLK, name: 'A2' })])));
  await tick();
  ok(!pa.code && sim.assembly.list().length === 5 && st().undo === s0.undo + 1 && ALL.length === n0 + 1, `C85 Assembly: Promise.all of two inserts returned by fn: one step, one 'change' (${pa.code || 'ok'})`);
  sim.app.undo(); await tick();
  // mixed: one awaited, one left working, then a sync move
  s0 = st();
  const mx = await err(() => sim.app.batch(async () => { await sim.assembly.insert({ step: BLK, name: 'M1' }); sim.assembly.insert({ step: BLK, name: 'M2' }); sim.assembly.move(c.id, { by: [0, 0, 5] }); }));
  await tick();
  ok(!mx.code && sim.assembly.list().length === 5 && st().undo === s0.undo + 1, `C85 Assembly: an awaited insert, an un-awaited one and a move: one step (${mx.code || 'ok'}, ${st().undo - s0.undo})`);
  sim.app.undo(); await tick();
  // leaving the mode by an un-awaited call is REFUSED as documented
  const lm = await err(() => sim.app.batch(() => { sim.assembly.move(c.id, { by: [0, 5, 0] }); sim.part.open(); }));
  await settle(); await tick();
  ok(lm.code === 'REFUSED' && /one mode/.test(lm.message) && sim.app.getMode() === 'assembly', `(rewritten round 11, S6: a switch inside a batch is refused at once) C85 an un-awaited sim.part.open() inside an Assembly batch: REFUSED (a batch stays in one mode), the batch fails, the app stays in Assembly (${lm.code}: ${lm.message})`);
  // C87: an un-awaited call that fails its argument check (rejects at once)
  await sim.assembly.open(); await tick();
  s0 = st(); d0 = docNow(); n0 = ALL.length; const un0 = unhandled.length;
  const sa = await err(() => sim.app.batch(() => { sim.assembly.insert({ step: BLK, name: 'S1' }); sim.assembly.insert({ step: BLK, name: 'S2', color: 7 }); }));
  await tick(); await tick();
  const saState = { code: sa.code || 'resolved', n: sim.assembly.list().length, undo: st().undo - s0.undo, unhandled: unhandled.slice(un0) };
  ok(sa.code === 'BAD_ARG' && docNow() === d0 && same(st(), s0), `C87 Assembly: a batch whose fn leaves a call un-awaited that fails its argument check (insert with color 7) should fail with that BAD_ARG and take the other insert back (all or nothing), as an un-awaited call failing later does · ${J(saState)}`);
  unhandled.splice(un0);
  if (!sa.code) { sim.app.undo(); await tick(); }
  sim.assembly.close(); await tick();
}
{
  // Library environment: a failed batch of updateMotion keeps Redo
  if (sim.app.getMode() !== 'line') sim.app.setMode('line');
  await sim.library.edit('slide-unit'); await tick();
  const m = sim.library.motions()[0];
  if (m) {
    const v0 = sim.library.motions()[0];
    const { out, redone } = await redoCheck('Library', () => { sim.library.updateMotion(m.id, { v: 61 }); sim.app.undo(); }, [
      ['inner BAD_ARG', () => sim.app.batch(() => { sim.library.updateMotion(m.id, { v: 90 }); sim.library.updateMotion(m.id, { v: 'x' }); })],
      ['sync throw', () => sim.app.batch(() => { sim.library.updateMotion(m.id, { v: 91 }); throw new Error('l'); })],
    ]);
    ok(Object.values(out).every(v => / kept$/.test(v)) && redone && sim.library.motions()[0].v === 61, `C84 Library environment: after a failed batch the stacks, rev and the component are as they were, and redo brings back v 61 · ${J(out)} v ${sim.library.motions()[0].v} (was ${v0.v})`);
  } else ok(false, 'the built-in Slide Unit has a motion');
  sim.library.close(); await tick();
}
{
  // Layout: un-awaited library.insert
  if (sim.app.getMode() !== 'line') sim.app.setMode('line');
  const lid = sim.library.list()[0].id, n = sim.line.list().length, s0 = st(), n0 = ALL.length;
  const r = await err(() => sim.app.batch(() => { sim.library.insert(lid); sim.line.add({ preset: 'box', pos: [0, 9000, 0] }); sim.library.insert(lid); }));
  await tick();
  ok(!r.code && sim.line.list().length === n + 3 && st().undo === s0.undo + 1 && ALL.length === n0 + 1, `C85 Layout: two un-awaited library.insert around a line.add: one step, one 'change' (${r.code || 'ok'}, +${sim.line.list().length - n})`);
  sim.app.undo(); await tick();
  ok(sim.line.list().length === n, 'one undo takes all three back');
}
{
  // Part: un-awaited calls mixed with awaited ones; C87 in Part
  await sim.part.open(); sim.part.new({ name: 'C120' });
  const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [60, 40] }] });
  const ex = await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 10 }); await settle();
  let s0 = st(), n0 = ALL.length;
  const mx = await err(() => sim.app.batch(async () => { await sim.part.updateFeature(ex.id, { d: 12 }); sim.part.updateFeature(ex.id, { d: 13 }); sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [10, 10], r: 3 }] }); }));
  await settle(); await tick();
  ok(!mx.code && sim.part.get().features.length === 3 && S.part.feats.find(f => f.id === ex.id).d === 13 && st().undo === s0.undo + 1 && ALL.length === n0 + 1, `C85 Part: an awaited update, an un-awaited update and an un-awaited addSketch: one step, one 'change' (${mx.code || 'ok'}, ${st().undo - s0.undo}, ${J(ALL.slice(n0))})`);
  sim.app.undo(); await settle(); await tick();
  ok(sim.part.get().features.length === 2 && S.part.feats.find(f => f.id === ex.id).d === 10, 'one undo takes all of it back');
  s0 = st(); n0 = ALL.length; const p0 = J(sim.part.get());
  const dq = await err(() => sim.app.batch(() => { sim.part.updateFeature(ex.id, { d: 21 }); sim.part.updateFeature(ex.id, { depth: 5 }); }));
  await settle(); await tick();
  ok(dq.code === 'BAD_ARG' && J(sim.part.get()) === p0 && same(st(), s0) && ALL.length === n0, `C85 Part: an un-awaited updateFeature with an unknown option (checked in the queue) fails the batch, d 21 taken back (${dq.code || 'resolved'}, d ${S.part.feats.find(f => f.id === ex.id).d})`);
  const un0 = unhandled.length;
  const sp = await err(() => sim.app.batch(() => { sim.part.updateFeature(ex.id, { d: 21 }); sim.part.updateFeature(ex.id, 5); }));
  await settle(); await tick(); await tick();
  const spState = { got: sp.code || 'resolved', d: S.part.feats.find(f => f.id === ex.id).d, undo: st().undo - s0.undo, unhandled: unhandled.slice(un0) };
  ok(sp.code === 'BAD_ARG' && J(sim.part.get()) === p0 && same(st(), s0), `C87 Part: a batch whose fn leaves updateFeature(id, 5) un-awaited (patch not an object: BAD_ARG from the argument check, at once) beside updateFeature(id, { d: 21 }) should fail and leave d 10, as the unknown-option case just above does · ${J(spState)}`);
  unhandled.splice(un0);
  sim.part.close(); await tick();
}

ok(ALL.every((x, i) => !i || x > ALL[i - 1]), `every 'change' went up (${ALL.length} events)`);
ok(!unhandled.length, 'no other unhandled rejections ' + unhandled.join(' | '));
H.end();
