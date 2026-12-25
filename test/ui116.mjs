// Agent C round 8 — C78 / C79 verified with variations:
// - C78: measure origin in every ref form ({ item, origin }, a raw ref { id, origin }, { ref: { id, origin } }, a
//   whole entry with an outer origin, a point), in opts.a and opts.b, in between / entity / pick, in Layout and
//   Assembly: true / false / null taken as documented, every look-alike BAD_ARG naming the field; nothing changes;
// - C79: old-file linear axes already past their travel (A past, B past, both, Lc > L): round trips, unrelated
//   edits, unchanged L / Lc, improving edits (longer L, A / B onto the travel, travel kept the same) taken; worsening
//   edits (shorter L, longer Lc, A / B moved to another value past the travel) refused with a whole message; a new
//   component is checked on every value; numeric strings of the file and a batch on the old axis.
import { asmHarness } from './lib/asm-harness.mjs';
import fs from 'fs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const H = await asmHarness({ env: null });
const { ok, w } = H, sim = w.sim;
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
const BLK = fs.readFileSync('test/fixtures/block.step', 'utf8');
const ALL = []; sim.app.on('change', e => ALL.push(e.rev));
const tick = () => H.sleep(15);

// ======== C78: measure origin in every ref form
const C82 = [];
async function originForms(where, a, b) {
  const res = {}, bad = [];
  const r0 = sim.app.state().rev, n0 = ALL.length, d0 = JSON.stringify(sim.app.getDocument());
  const LOOK = ['false', 'true', 'no', 'yes', 0, 1, '', {}, [], 'origin'];
  const want = (r, field) => r.code === 'BAD_ARG' && r.message.includes(`${field} must be true or false`);
  // { item, origin } with and without face, in a and in b
  for (const v of LOOK) {
    for (const [slot, o] of [['a', { a: { item: a, origin: v, face: 'top' }, b: { item: b, origin: true } }], ['a no face', { a: { item: a, origin: v }, b: { item: b, origin: true } }], ['b', { a: { item: a, origin: true }, b: { item: b, origin: v, face: 'bottom' } }]]) {
      const r = await err(() => sim.measure.between(o));
      if (!want(r, `opts.${slot[0]}.origin`)) bad.push(`{ item, origin: ${JSON.stringify(v)} } in ${slot}: ${r.code || 'taken ' + r.ok.a.kind}`);
    }
    const e = await err(() => sim.measure.entity({ item: a, origin: v }));
    if (!want(e, 'ref.origin')) bad.push(`entity { item, origin: ${JSON.stringify(v)} }: ${e.code || 'taken ' + e.ok.kind}`);
    // a raw ref and { ref: { id, origin } }
    const raw = await err(() => sim.measure.between({ a: { id: a, origin: v }, b: { item: b, origin: true } }));
    if (!want(raw, 'opts.a.origin')) bad.push(`raw { id, origin: ${JSON.stringify(v)} }: ${raw.code || 'taken ' + raw.ok.a.kind} ${raw.message || ''}`);
    const rr = await err(() => sim.measure.between({ a: { item: a, origin: true }, b: { ref: { id: b, origin: v } } }));
    if (!want(rr, 'opts.b.ref.origin')) bad.push(`{ ref: { id, origin: ${JSON.stringify(v)} } }: ${rr.code || 'taken ' + rr.ok.b.kind} ${rr.message || ''}`);
  }
  // what is taken
  const t = async (k, fn, f) => { const r = await err(fn); res[k] = r.code || f(r.ok); };
  await t('item true', () => sim.measure.between({ a: { item: a, origin: true }, b: { item: b, origin: true } }), x => x.a.kind);
  await t('item false + face', () => sim.measure.between({ a: { item: a, origin: false, face: 'top' }, b: { item: b, origin: true } }), x => x.a.kind);
  await t('item null + face', () => sim.measure.between({ a: { item: a, origin: null, face: 'top' }, b: { item: b, origin: true } }), x => x.a.kind);
  await t('item false alone', () => sim.measure.between({ a: { item: a, origin: false }, b: { item: b, origin: true } }), x => x.a.kind);
  await t('raw true', () => sim.measure.between({ a: { id: a, origin: true }, b: { item: b, origin: true } }), x => x.a.kind);
  await t('ref true', () => sim.measure.between({ a: { ref: { id: a, origin: true } }, b: { item: b, origin: true } }), x => x.a.kind);
  await t('entity item true', () => sim.measure.entity({ item: a, origin: true }), x => x.kind);
  await t('entity raw true', () => sim.measure.entity({ id: a, origin: true }), x => x.kind);
  const face = sim.mates.features(a, { limit: 1 })[0];
  await t('whole entry', () => sim.measure.between({ a: face, b: { item: b, origin: true } }), x => x.a.kind);
  const outer = await err(() => sim.measure.between({ a: { ...face, origin: 'false' }, b: { item: b, origin: true } }));
  res['whole entry + origin "false"'] = outer.code || outer.ok.a.kind;
  const outerT = await err(() => sim.measure.between({ a: { ...face, origin: true }, b: { item: b, origin: true } }));
  res['whole entry + origin true'] = outerT.code || outerT.ok.a.kind;
  const ptF = await err(() => sim.measure.between({ a: { point: [0, 0, 0], origin: 'false' }, b: { item: b, origin: true } }));
  res['point + origin "false"'] = ptF.code || ptF.ok.a.kind;
  const pt = await err(() => sim.measure.between({ a: { point: [0, 0, 0] }, b: { item: b, origin: true } }));
  res.point = pt.code || pt.ok.a.kind;
  const gone = await err(() => sim.measure.between({ a: { item: 'nope', origin: 'false' }, b: { item: b, origin: true } }));
  res['unknown item'] = gone.code;
  // the Measure PropertyManager
  sim.measure.open();
  const pk = await err(() => sim.measure.pick({ item: a, origin: 'false' }));
  const pk2 = await err(() => sim.measure.pick({ ref: { id: a, origin: 0 } }));
  res['pick look-alikes'] = [pk.code, pk2.code].join('/') + ' ' + sim.measure.state().selections.length;
  const pk3 = await err(() => sim.measure.pick({ item: a, origin: true }));
  const pk4 = await err(() => sim.measure.pick({ item: b, origin: true }));
  res['pick true'] = pk3.code || (pk4.ok && pk4.ok.between ? 'measured' : JSON.stringify(pk4.ok || pk4.code).slice(0, 80));
  sim.measure.close();
  await tick();
  ok(!bad.length, `${where}: measure origin look-alikes ('false', 'true', 'no', 'yes', 0, 1, '', {}, [], 'origin') in { item, origin } (with and without face, in a and in b), measure.entity, a raw ref and { ref: { id, origin } }: BAD_ARG naming the field (opts.a.origin, opts.b.origin, opts.b.ref.origin, ref.origin) · ${bad.slice(0, 6).join(' | ')}`);
  ok(res['item true'] === 'origin' && res['item false + face'] === 'plane' && res['item null + face'] === 'plane' && res['item false alone'] === 'BAD_ARG' && res['raw true'] === 'origin' && res['ref true'] === 'origin' && res['entity item true'] === 'origin' && res['entity raw true'] === 'origin', `${where}: origin true in every form measures the origin, false / null with a face the face, false alone BAD_ARG (names a component: add face or origin) · ${JSON.stringify(res)}`);
  ok(res['whole entry'] === 'plane' && res.point === 'point' && res['unknown item'] === 'NOT_FOUND', `${where}: a whole entry measured, a point taken, an unknown item NOT_FOUND · ${JSON.stringify(res)}`);
  if (where === 'Layout') C82.push(res);
  ok(/^BAD_ARG\/BAD_ARG 0$/.test(res['pick look-alikes']) && res['pick true'] === 'measured', `${where}: measure.pick { item, origin: 'false' } and { ref: { id, origin: 0 } } BAD_ARG with nothing picked; origin true picked and measured · ${res['pick look-alikes']} · ${res['pick true']}`);
  ok(sim.app.state().rev === r0 && ALL.length === n0 && JSON.stringify(sim.app.getDocument()) === d0, `${where}: all of it changed nothing (rev ${r0} → ${sim.app.state().rev}, 'change' ${JSON.stringify(ALL.slice(n0))})`);
}
{
  const [a, b] = sim.line.list();
  await originForms('Layout', a.id, b.id);
}
await sim.assembly.open(); sim.assembly.new({ title: 'C116 measure' }); await tick();
{
  const [p] = await sim.assembly.insert({ step: BLK, name: 'P' });
  const [q] = await sim.assembly.insert({ step: BLK, name: 'Q' });
  sim.assembly.move(q.id, { by: [0, 200, 0] });
  await tick();
  await originForms('Assembly', p.id, q.id);
}
{
  const r = C82[0];
  ok(r['whole entry + origin "false"'] === 'BAD_ARG' && r['point + origin "false"'] === 'BAD_ARG' && r['whole entry + origin true'] !== 'plane', `C82 origin next to a whole entry of sim.mates.features() (it always has point) or next to a point is not checked and ignored: { ...entry, origin: 'false' } and { point, origin: 'false' } are taken (B r7: "the same check for a whole-entry / raw ref"), and { ...entry, origin: true } silently measures the face, not the origin · entry + 'false': ${r['whole entry + origin "false"']}, point + 'false': ${r['point + origin "false"']}, entry + true: ${r['whole entry + origin true']}`);
}

// ======== C79: old-file linear axes past their travel
sim.app.setMode('line'); await tick();
const lim = q => Math.max(0, (q.L - q.Lc) / 2);
const preset = id => sim.line.presets().find(p => p.id === id).params;
{
  const doc = sim.app.getDocument(), old = JSON.parse(JSON.stringify(doc));
  // A past (linX ±320), B past (linZ ±120), both past (cyl ±100), Lc longer than L (travel 0), strings (A "-900", L "800")
  old.items.push({ id: 'oA', type: 'linear', name: 'A past', pos: [0, 2500, 0], rot: [0, 0, 0], parent: null, p: { ...preset('linX'), A: -900 } });
  old.items.push({ id: 'oB', type: 'linear', name: 'B past', pos: [0, 3000, 0], rot: [0, 0, 0], parent: null, p: { ...preset('linZ'), B: -300 } });
  old.items.push({ id: 'oAB', type: 'linear', name: 'both past', pos: [0, 3500, 0], rot: [0, 0, 0], parent: null, p: { ...preset('cyl'), A: -150, B: 170 } });
  old.items.push({ id: 'oLc', type: 'linear', name: 'Lc over L', pos: [0, 4000, 0], rot: [0, 0, 0], parent: null, p: { ...preset('linX'), L: 150, Lc: 200, A: -250, B: 250 } });
  old.items.push({ id: 'oS', type: 'linear', name: 'strings', pos: [0, 4500, 0], rot: [0, 0, 0], parent: null, p: { ...preset('linX'), A: '-900', L: '800', Lc: ' 160 ' } });
  ok(!(await err(() => sim.app.loadDocument(old))).code, 'an old file with five axes past their travel opens');
  const bad = [], res = {};
  const tryP = async (id, label, patch, want, msg) => {
    const before = sim.line.get(id).params, u0 = sim.app.state().undo, r0 = sim.app.state().rev, n0 = ALL.length;
    const pp = typeof patch === 'function' ? patch(before) : patch;
    const r = await err(() => sim.line.update(id, { params: pp })); await tick();
    const got = r.code || 'ok'; res[`${id} ${label}`] = got;
    if (got !== want) bad.push(`${id} ${label}: ${got} ${(r.message || '').slice(0, 160)}`);
    if (r.code) {
      if (JSON.stringify(sim.line.get(id).params) !== JSON.stringify(before) || sim.app.state().rev !== r0 || ALL.length !== n0) bad.push(`${id} ${label}: refused but changed something`);
      if (/now: {2}| {2}would|\( |: would/.test(r.message)) bad.push(`${id} ${label}: garbled message ${r.message}`);
      if (msg && !msg.test(r.message)) bad.push(`${id} ${label}: message ${r.message}`);
    } else {
      const q = sim.line.get(id).params, ch = Object.keys(pp).some(k => pp[k] !== before[k]);
      if (ch && sim.app.state().undo !== u0 + 1) bad.push(`${id} ${label}: a change but ${sim.app.state().undo - u0} Undo steps`);
      if (!ch && sim.app.state().undo !== u0) bad.push(`${id} ${label}: no change but an Undo step`);
      for (const k of Object.keys(pp)) if (q[k] !== pp[k]) bad.push(`${id} ${label}: ${k} is ${q[k]}, given ${pp[k]}`);
      if (sim.app.state().undo > u0) { sim.app.undo(); await tick(); if (JSON.stringify(sim.line.get(id).params) !== JSON.stringify(before)) bad.push(`${id} ${label}: undo did not bring the file's values back`); }
    }
  };
  // A past (A −900, L 800, Lc 160, ±320)
  await tryP('oA', 'round trip', p => p, 'ok');
  await tryP('oA', 'round trip of A, B, L, Lc', p => ({ A: p.A, B: p.B, L: p.L, Lc: p.Lc }), 'ok');
  for (const [k, v] of [['v', 120], ['acc', 500], ['W', 120], ['Hb', 80], ['dA', 1], ['delay', 2], ['mode', 'once'], ['orient', 'v']]) await tryP('oA', `${k} alone`, { [k]: v }, 'ok');
  await tryP('oA', 'L unchanged', { L: 800 }, 'ok');
  await tryP('oA', 'Lc unchanged', { Lc: 160 }, 'ok');
  await tryP('oA', 'A unchanged', { A: -900 }, 'ok');
  await tryP('oA', 'B onto the travel', { B: 100 }, 'ok');
  await tryP('oA', 'B past', { B: 400 }, 'BAD_ARG', /params\.B .*got 400$/);
  await tryP('oA', 'A onto the travel', { A: -300 }, 'ok');
  await tryP('oA', 'A to another value past', { A: -850 }, 'BAD_ARG', /params\.A .*got -850$/);
  await tryP('oA', 'L longer (A closer)', { L: 1000 }, 'ok');
  await tryP('oA', 'L longer (A on it)', { L: 2000 }, 'ok');
  await tryP('oA', 'Lc shorter (A closer)', { Lc: 100 }, 'ok');
  await tryP('oA', 'L and Lc, same travel', { L: 900, Lc: 260 }, 'ok');
  await tryP('oA', 'L shorter', { L: 700 }, 'BAD_ARG', /params\.A .*got -900 \(it is -900 now: L 700 would leave it further past the travel; give A on the new travel in the same patch\)$/);
  await tryP('oA', 'Lc longer', { Lc: 200 }, 'BAD_ARG', /Lc 200 would leave it further past/);
  await tryP('oA', 'L and Lc, shorter travel', { L: 900, Lc: 300 }, 'BAD_ARG', /L 900 and Lc 300 would leave it further past/);
  await tryP('oA', 'L shorter with A on it', { L: 700, A: -200 }, 'ok');
  await tryP('oA', 'L shorter with A past', { L: 700, A: -800 }, 'BAD_ARG', /params\.A .*got -800$/);
  // other fields of the component: name, colour, pose, a move
  const oth = [];
  for (const [k, fn] of [['name and colour', () => sim.line.update('oA', { name: 'A past renamed', color: '#112233' })], ['pos', () => sim.line.update('oA', { pos: [100, 2500, 0] })], ['move', () => sim.line.move('oA', { by: [10, 0, 0] })], ['rotate', () => sim.line.rotate('oA', { by: [0, 0, 90] })]]) { const r = await err(fn); if (r.code) oth.push(`${k}: ${r.code} ${r.message}`); else sim.app.undo(); }
  ok(!oth.length && sim.line.get('oA').params.A === -900, `old axis: name, colour, pos, move and rotate taken (A stays −900) · ${oth.join(' | ')}`);
  // B past (linZ: L 400, Lc 160, ±120, B −300)
  await tryP('oB', 'round trip', p => p, 'ok');
  await tryP('oB', 'A on the travel', { A: 50 }, 'ok');
  await tryP('oB', 'L shorter, A still on it', { L: 380 }, 'BAD_ARG', /params\.B .*L 380 would leave it further past/);
  await tryP('oB', 'L longer', { L: 500 }, 'ok');
  await tryP('oB', 'B onto the travel', { B: -120 }, 'ok');
  // both past (cyl: L 260, Lc 60, ±100, A −150, B 170)
  await tryP('oAB', 'round trip', p => p, 'ok');
  await tryP('oAB', 'v alone', { v: 300 }, 'ok');
  await tryP('oAB', 'A onto the travel, B still past', { A: -100 }, 'ok');
  await tryP('oAB', 'L shorter', { L: 250 }, 'BAD_ARG', /params\.A .*further past/);
  await tryP('oAB', 'L longer (both closer)', { L: 300 }, 'ok');
  // Lc longer than L (travel 0)
  await tryP('oLc', 'round trip', p => p, 'ok');
  await tryP('oLc', 'L 160 (still no travel, not worse)', { L: 160 }, 'ok');
  await tryP('oLc', 'A 0', { A: 0 }, 'ok');
  await tryP('oLc', 'A 10', { A: 10 }, 'BAD_ARG', /within ±0 mm/);
  // strings in the file
  const s = sim.line.get('oS').params;
  res['strings get'] = [typeof s.A, typeof s.L, typeof s.Lc, s.A, s.L, s.Lc].join(' ');
  await tryP('oS', 'round trip', p => p, 'ok');
  await tryP('oS', 'L 800', { L: 800 }, 'ok');
  await tryP('oS', 'L shorter', { L: 700 }, 'BAD_ARG', /further past/);
  ok(res['strings get'] === 'number number number -900 800 160', `an axis whose file has A "-900", L "800", Lc " 160 ": line.get gives numbers · ${res['strings get']}`);
  ok(!bad.length, `C79 old axes past their travel (A past, B past, both, Lc > L, numbers as strings): round trips, unchanged L / Lc / A, other fields, B or A onto the travel, a longer travel (or the same travel) taken with one Undo step each (none when nothing changed) and undo back to the file's values; a shorter travel, A / B moved to another value past the travel refused, nothing changed, the message whole ("L 700 would leave it further past the travel") · ${bad.slice(0, 6).join(' | ')}`);
  // a batch on the old axis: a round trip and a field, then L unchanged and a shorter L (refused: all taken back)
  const n0 = ALL.length, r0 = sim.app.state().rev, u0 = sim.app.state().undo;
  const okb = await err(() => sim.app.batch(() => { sim.line.update('oA', { params: sim.line.get('oA').params }); sim.line.update('oA', { params: { v: 333, L: 800 } }); }));
  await tick();
  ok(!okb.code && sim.line.get('oA').params.v === 333 && sim.app.state().undo === u0 + 1 && ALL.length === n0 + 1, `a batch on the old axis: a round trip and v with L unchanged taken, one Undo step, one 'change' (${okb.code || 'ok'}, ${sim.app.state().undo - u0}, ${JSON.stringify(ALL.slice(n0))})`);
  const n1 = ALL.length, r1 = sim.app.state().rev;
  const nob = await err(() => sim.app.batch(() => { sim.line.update('oA', { params: { v: 444 } }); sim.line.update('oA', { params: { L: 700 } }); }));
  await tick();
  ok(nob.code === 'BAD_ARG' && sim.line.get('oA').params.v === 333 && sim.app.state().rev === r1 && ALL.length === n1 && r1 > r0, `a batch whose 2nd update shortens L past A: BAD_ARG, v taken back, rev kept, no 'change' (${nob.code}, v ${sim.line.get('oA').params.v}, rev ${r1} → ${sim.app.state().rev})`);
  // a new component is checked on every value (no old file)
  const add = {};
  for (const [k, pp] of [['A past', { A: -900 }], ['B past', { B: 400 }], ['L shorter', { L: 300 }], ['on it', { A: -100, B: 100 }]]) { const r = await err(() => sim.line.add({ preset: 'linX', params: pp })); add[k] = r.code || 'ok'; if (!r.code) sim.app.undo(); }
  ok(add['A past'] === 'BAD_ARG' && add['B past'] === 'BAD_ARG' && add['L shorter'] === 'BAD_ARG' && add['on it'] === 'ok', `sim.line.add: A / B past the travel, or L too short for the preset's A / B, BAD_ARG; on it taken · ${JSON.stringify(add)}`);
}

// ======== C83: the carriage longer than the body (Lc against L)
{
  const res = {};
  const P = r => r.code ? r.code : `L ${r.ok.params.L} Lc ${r.ok.params.Lc}`;
  res['add Lc 900'] = P(await err(() => sim.line.add({ preset: 'linX', params: { A: 0, B: 0, Lc: 900 } })));
  const c = sim.line.add({ preset: 'linX', params: { A: 0, B: 0 } });
  // undo only a step the update made (a refused update adds none: an undo would take the add back)
  const undoIf = u0 => { if (sim.app.state().undo > u0) sim.app.undo(); };
  let u0 = sim.app.state().undo;
  res['update Lc 900'] = P(await err(() => sim.line.update(c.id, { params: { Lc: 900 } }))); undoIf(u0);
  u0 = sim.app.state().undo;
  res['update L 150'] = P(await err(() => sim.line.update(c.id, { params: { L: 150 } }))); undoIf(u0);
  res['update L 150 Lc 30'] = P(await err(() => sim.line.update(c.id, { params: { L: 150, Lc: 30 } })));
  const same = k => res[k] === 'BAD_ARG';
  ok(res['update L 150 Lc 30'] === 'L 150 Lc 30', `L 150 with Lc 30 in one patch taken as given`);
  ok(same('add Lc 900') && same('update Lc 900') && same('update L 150'), `C83 a carriage as long as the body (Lc > L − 10): sim.line.add stores it as given (Lc 900 on an 800 body), sim.line.update stores another value than the one given without a word (Lc 900 → 790) and an L-only patch changes Lc too (L 150: Lc 160 → 140); expected BAD_ARG naming the limit (types() gives Lc only "min 30"), the same in add and update · ${JSON.stringify(res)}`);
}

ok(ALL.every((x, i) => !i || x > ALL[i - 1]), `over the whole file every 'change' has a larger rev than the one before (${ALL.length} events)`);
ok(!unhandled.length, 'no unhandled rejections ' + unhandled.join(' | '));
H.end();
