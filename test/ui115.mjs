// Agent C round 7 — C72 / C74 verified with variations, and B's behaviour change (a Part call that returns a Promise
// publishes its rev / 'change' once it has settled) against the UI and event consumers:
// - rev only goes up and no value is shown twice, over the whole file: Promise.all of successes and failures mixed,
//   failures only, synchronous calls while Part calls work (BUSY, reads), batches (all or nothing, nested, a second
//   batch), undo / redo, mode switches (part.open from Layout, assembly.open), failing asynchronous calls of the
//   other namespaces (assembly.insert, assembly.pattern, library.insert, app.loadDocument);
// - while a long Part call works the FeatureManager tree, the sketch state and part.get() follow the work (they do
//   not wait for the published rev), and 'mode' events are not held;
// - C74: a failed addSketch keeps the open sketch (entities, relations, Undo stack) for every kind of failure.
import { asmHarness } from './lib/asm-harness.mjs';
import fs from 'fs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const H = await asmHarness({ env: null });
const { ok, w, d } = H, sim = w.sim, S = w.__app.S;
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
const settle = () => H.until(() => !S.pe || !S.pe.busy, 120000);
const BLK = fs.readFileSync('test/fixtures/block.step', 'utf8');
// every 'change' and every rev state() shows, over the whole file
const ALL = [], SEEN = [], MODES = [];
sim.app.on('change', e => ALL.push(e.rev)); sim.app.on('mode', e => MODES.push({ ...e, rev: sim.app.state().rev }));
const look = () => { const r = sim.app.state().rev; SEEN.push(r); return r; };
const since = n => ALL.slice(n);
const tick = () => H.sleep(15);

await sim.part.open(); sim.part.new({ name: 'C115' });
const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [60, 40] }] });
const ex = await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 10 });
await settle(); await tick();

// ======== Promise.all: successes and failures mixed
{
  const n0 = ALL.length, r0 = look(), u0 = S.pe.undo.length;
  const held = new Set(); let done = false;
  const poll = (async () => { while (!done) { held.add(look()); await H.sleep(3); } })();
  const calls = [
    sim.part.updateFeature(ex.id, { d: 12 }),
    sim.part.addFeature({ type: 'fillet', refs: [{ edge: 0 }], r: 500 }),
    sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [0, 0], r: 3 }], relations: [{ type: 'radius', refs: ['C9'], value: 3 }] }),
    sim.part.updateFeature('nope', { d: 3 }),
    sim.part.updateFeature(ex.id, { d: 'x' }),
    sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [20, 20], r: 4 }] }),
    sim.part.updateFeature(ex.id, { d: 14 }),
  ];
  const res = await Promise.allSettled(calls);
  const atResume = ALL.length - n0;
  done = true; await poll; await tick();
  const codes = res.map(r => r.status === 'fulfilled' ? 'ok' : r.reason.code);
  const ev = since(n0), r1 = look();
  ok(JSON.stringify(codes) === JSON.stringify(['ok', 'REFUSED', 'NOT_FOUND', 'NOT_FOUND', 'BAD_ARG', 'ok', 'ok']), `Promise.all of 7 Part calls, successes and failures mixed: ${codes.join(', ')}`);
  ok(held.size === 1 && held.has(r0), `while they work state().rev stays at ${r0} (seen ${[...held].join(', ')})`);
  ok(ev.length === 1 && ev[0] === r1 && r1 > r0, `once all have settled: one 'change' with the new rev (${r0} → ${JSON.stringify(ev)}, state ${r1}); it had arrived when the awaiting code resumed: ${atResume === 1}`);
  ok(S.part.feats.find(f => f.id === ex.id).d === 14 && S.pe.undo.length === u0 + 3 && sim.part.get().features.length === 3, `the part has what the successes made (d 14, one sketch more), one Undo step each (${S.pe.undo.length - u0})`);
}
// ======== failures only
{
  const n0 = ALL.length, r0 = look(), u0 = S.pe.undo.length, p0 = JSON.stringify(S.part);
  const res = await Promise.allSettled([
    sim.part.addFeature({ type: 'fillet', refs: [{ edge: 0 }], r: 500 }),
    sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [0, 0], r: 3 }, { type: 'line', a: [0, 0], b: [0, 0] }] }),
    sim.part.addSketch({ plane: { face: 9999 } }),
    sim.part.removeFeature('nope'),
    sim.part.editSketch(ex.id),
    sim.part.addFeature({ type: 'chamfer', refs: [{ edge: 0 }], d: 500 }),
  ]);
  await settle(); await tick();
  ok(res.every(r => r.status === 'rejected') && !since(n0).length && look() === r0 && S.pe.undo.length === u0 && JSON.stringify(S.part) === p0, `Promise.all of 6 failing Part calls (${res.map(r => r.reason && r.reason.code).join(', ')}): no 'change', rev ${r0} kept, part and Undo stack as they were`);
}
// ======== synchronous calls while a Part call works
{
  const n0 = ALL.length, r0 = look();
  const p = sim.part.updateFeature(ex.id, { d: 16 });
  const sync = {};
  for (const [n, fn] of [['sketchAdd', () => sim.part.sketchAdd([{ type: 'point', p: [0, 0] }])], ['app.undo', () => sim.app.undo()], ['app.redo', () => sim.app.redo()], ['setTitle', () => sim.app.setTitle('X')], ['part.new', () => sim.part.new()], ['part.close', () => sim.part.close()], ['part.cancel', () => sim.part.cancel()], ['app.new', () => sim.app.new()], ['setMode', () => sim.app.setMode('line')]]) {
    try { fn(); sync[n] = 'taken'; } catch (e) { sync[n] = e.code; }
  }
  const reads = [sim.part.get().name, sim.app.state().mode, sim.describe('part.get').length].every(Boolean);
  const mid = look();
  await p; await tick();
  const ev = since(n0);
  ok(Object.values(sync).every(c => c === 'BUSY'), `while a Part call works, calls that would change the part or leave Part are BUSY · ${JSON.stringify(sync)}`);
  ok(reads && mid === r0 && ev.length === 1 && ev[0] > r0 && sim.app.getMode() === 'part', `reads still answer, rev held (${mid}), then one 'change' (${JSON.stringify(ev)})`);
}
// ======== batches
{
  let n0 = ALL.length, r0 = look(), u0 = S.pe.undo.length;
  const v = await sim.app.batch(async () => {
    await sim.part.updateFeature(ex.id, { d: 18 });
    const s = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [30, 20], r: 5 }] });
    await sim.part.addFeature({ type: 'cut', sketch: s.id, end: 'through' });
    return 'done';
  });
  await settle(); await tick();
  const ev = since(n0);
  ok(v === 'done' && S.pe.undo.length === u0 + 1 && ev.length >= 1 && ev.every((x, i) => x > (i ? ev[i - 1] : r0)), `a batch of 3 Part calls: one Undo step, 'change' events going up (${r0} → ${JSON.stringify(ev)})`);
  // the batch undone and redone
  n0 = ALL.length; r0 = look(); const nf = sim.part.get().features.length;
  const un = sim.app.undo(); await settle(); await tick(); const r1 = look();
  const re = sim.app.redo(); await settle(); await tick(); const r2 = look();
  const ev2 = since(n0);
  ok(un && re && r1 > r0 && r2 > r1 && sim.part.get().features.length === nf && ev2.length >= 2 && ev2.every((x, i) => x > (i ? ev2[i - 1] : r0)), `undo, redo of it: rev ${r0} → ${r1} → ${r2}, 'change' ${JSON.stringify(ev2)}`);
  // a failing batch: taken back as a whole
  n0 = ALL.length; r0 = look(); u0 = S.pe.undo.length; const d0 = S.part.feats.find(f => f.id === ex.id).d, nf0 = S.part.feats.length;
  const fb = await err(() => sim.app.batch(async () => { await sim.part.updateFeature(ex.id, { d: 22 }); await sim.part.addSketch({ plane: 'YZ', entities: [{ type: 'circle', c: [0, 0], r: 2 }] }); await sim.part.addFeature({ type: 'fillet', refs: [{ edge: 0 }], r: 500 }); }));
  await settle(); await tick();
  const ev3 = since(n0);
  ok(fb.code === 'REFUSED' && S.part.feats.find(f => f.id === ex.id).d === d0 && S.part.feats.length === nf0 && S.pe.undo.length === u0 && ev3.every((x, i) => x > (i ? ev3[i - 1] : r0)), `a batch whose 3rd Part call fails: ${fb.code}, all of it taken back (d ${d0}, ${nf0} features, Undo stack ${u0}); 'change' ${JSON.stringify(ev3)} never back to a rev shown before`);
  ok(!ev3.length && look() === r0, `C81 a failed batch is a call that fails: no 'change', rev kept (CONVENTIONS Undo: "a call that fails changes nothing (not even rev …: no change event)"); now its inner Part calls publish as they settle and the roll-back once more: rev ${r0} → ${look()}, 'change' ${JSON.stringify(ev3)} for a part that ended as it was`);
  // a batch that throws its own error, and a second batch while one works
  n0 = ALL.length; r0 = look();
  const mine = await err(() => sim.app.batch(async () => { await sim.part.updateFeature(ex.id, { d: 24 }); throw new Error('mine'); }));
  const p1 = sim.app.batch(async () => { await sim.part.updateFeature(ex.id, { d: 26 }); });
  const two = await err(() => sim.app.batch(async () => { await sim.part.updateFeature(ex.id, { d: 28 }); }));
  await p1; await settle(); await tick();
  const ev4 = since(n0);
  ok(mine.message === 'mine' && !mine.code && !two.code && S.part.feats.find(f => f.id === ex.id).d === 28 && ev4.every((x, i) => x > (i ? ev4[i - 1] : r0)), `(rewritten round 11 to the one-transaction rule: a batch started while one works joins it) a batch that throws its own Error: it comes out unchanged, the change taken back; a second batch while one works joins it (resolves, its d 28 lands after the first's 26); d ${S.part.feats.find(f => f.id === ex.id).d}; 'change' ${JSON.stringify(ev4)}`);
  // undo with nothing to undo
  const u = S.pe.undo.length; for (let i = 0; i < u + 2; i++) sim.app.undo(); await settle(); await tick();
  n0 = ALL.length; r0 = look();
  const none = sim.app.undo(); await tick();
  ok(none === false && !since(n0).length && look() === r0, `undo with nothing left: false, no 'change', rev kept`);
  for (let i = 0; i < u + 2; i++) sim.app.redo(); await settle(); await tick();
}

// ======== the UI while a long Part call works
{
  sim.part.new({ name: 'C115 UI' }); await tick();
  const tree = () => [...d.querySelectorAll('#ptree [data-fi]')].map(r => r.textContent.replace(/EditDelete$/, '').trim());
  const seen = new Set(); let done = false;
  const poll = (async () => { while (!done) { seen.add(tree().length + ':' + (sim.part.get().features.length)); await H.sleep(2); } })();
  const r0 = look(), n0 = ALL.length;
  const ps = [];
  for (let i = 0; i < 3; i++) {
    ps.push(sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [i * 100, 0], p2: [i * 100 + 50, 40] }] }).then(s => sim.part.addFeature({ type: 'extrude', sketch: s.id, d: 10 + i })));
  }
  let midTree = null, midRev = null;
  await H.until(() => sim.part.get().features.length >= 2, 60000); midTree = tree().length; midRev = look();
  await Promise.all(ps); await settle(); done = true; await poll; await tick();
  const counts = [...seen].map(s => +s.split(':')[0]);
  ok(midTree >= 2 && midRev === r0 && counts.some(c => c > 0 && c < 6), `while 6 Part calls work, the FeatureManager tree already lists what is made (${midTree} rows when part.get() had 2+) though state().rev stays ${midRev}; tree sizes seen: ${[...new Set(counts)].sort().join(', ')}`);
  ok(tree().length === 6 && [...seen].every(s => s.split(':')[0] === s.split(':')[1]) && since(n0).length === 1, `at the end the tree has the 6 features, the tree and part.get() agreed at every look (${[...seen].join(' ')}), one 'change' (${JSON.stringify(since(n0))})`);
}

// ======== C74: a failed addSketch keeps the open sketch, every kind of failure
{
  const cs = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [600, 0], r: 10 }] });
  await sim.part.addFeature({ type: 'extrude', sketch: cs.id, d: 20 }); await settle();
  const open = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'line', a: [400, 0], b: [440, 0] }, { type: 'circle', c: [420, 40], r: 5 }], relations: [{ type: 'horizontal', refs: ['L1'] }], keepOpen: true });
  const snap = () => JSON.stringify({ sk: (() => { try { return sim.part.sketch(); } catch (e) { return 'no sketch open'; } })(), feats: sim.part.get().features.map(f => f.id), undo: S.pe.undo.length, redo: S.pe.redo.length, open: sim.app.state().sketch });
  const s0 = snap(), n0 = ALL.length, r0 = look();
  const cyl = (await sim.part.faces({ type: 'cylinder' }))[0];
  const KINDS = [
    ['a plane name it has not', { plane: 'XX' }, 'BAD_ARG'],
    ['a face index it has not', { plane: { face: 9999 } }, 'NOT_FOUND'],
    ['a cylindrical face', { plane: cyl.ref }, 'BAD_ARG'],
    ['a face given as a number', { plane: 3 }, 'BAD_ARG'],
    ['a degenerate entity', { plane: 'XY', entities: [{ type: 'line', a: [0, 0], b: [0, 0] }] }, 'BAD_ARG'],
    ['an entity type it has not', { plane: 'XY', entities: [{ type: 'spline' }] }, 'BAD_ARG'],
    ['a radius as a string', { plane: 'XY', entities: [{ type: 'circle', c: [0, 0], r: '5' }] }, 'BAD_ARG'],
    ['construction "false"', { plane: 'XY', entities: [{ type: 'circle', c: [0, 0], r: 5, construction: 'false' }] }, 'BAD_ARG'],
    ['a relation on an id it has not', { plane: 'XY', entities: [{ type: 'circle', c: [0, 0], r: 5 }], relations: [{ type: 'radius', refs: ['C7'], value: 5 }] }, 'NOT_FOUND'],
    ['an unknown relation', { plane: 'XY', entities: [{ type: 'line', a: [0, 0], b: [9, 3] }], relations: [{ type: 'Horizontal', refs: ['L1'] }] }, 'BAD_ARG'],
    ['a relation that does not fit', { plane: 'XY', entities: [{ type: 'circle', c: [0, 0], r: 5 }], relations: [{ type: 'horizontal', refs: ['C1'] }] }, 'BAD_ARG'],
    ['a dimension value out of range', { plane: 'XY', entities: [{ type: 'circle', c: [0, 0], r: 5 }], relations: [{ type: 'radius', refs: ['C1'], value: -2 }] }, 'BAD_ARG'],
    ['a relation that over-defines', { plane: 'XY', entities: [{ type: 'line', a: [0, 0], b: [9, 0] }], relations: [{ type: 'horizontal', refs: ['L1'] }, { type: 'horizontal', refs: ['L1'] }] }, 'REFUSED'],
    ['a relation not an object', { plane: 'XY', entities: [{ type: 'circle', c: [0, 0], r: 5 }], relations: [5] }, 'BAD_ARG'],
    ['a blank name', { plane: 'XY', name: '  ' }, 'BAD_ARG'],
    ['an unknown option', { plane: 'XY', colour: 'red' }, 'BAD_ARG'],
    ['keepOpen "true"', { plane: 'XY', keepOpen: 'true' }, 'BAD_ARG'],
    ['no plane', { entities: [] }, 'BAD_ARG'],
  ];
  const bad = [];
  for (const [n, o, want] of KINDS) {
    const r = await err(() => sim.part.addSketch(o)); await tick();
    const s = snap();
    if (r.code !== want || s !== s0) bad.push(`${n}: ${r.code || 'taken'}${r.code !== want ? ' (want ' + want + ')' : ''}${s !== s0 ? ' — open sketch / part changed' : ''}`);
  }
  ok(!bad.length && !since(n0).length && look() === r0, `C74 a failed addSketch while a sketch is open, ${KINDS.length} kinds of failure (plane, face, entity, relation, dimension, name, option): the expected code, the open sketch (its entities, relations), the features, the Undo / Redo stacks as they were, no 'change' · ${bad.join(' | ')}`);
  // and with keepOpen, and when it succeeds the open sketch is closed (exitSketch) first
  const ok1 = await sim.part.addSketch({ plane: 'YZ', entities: [{ type: 'circle', c: [0, 0], r: 2 }], keepOpen: true });
  const fx = await err(() => sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [0, 0], r: -1 }], keepOpen: true }));
  ok(fx.code === 'BAD_ARG' && sim.app.state().sketch === ok1.id && sim.part.sketch(open.id).entities.length === 2, `a successful addSketch with keepOpen closes the earlier one and opens its own (${ok1.id}); a failed one then keeps that one open`);
  await sim.part.exitSketch();
  // no sketch open: a failure leaves none open
  const fy = await err(() => sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [0, 0], r: 0 }] }));
  ok(fy.code === 'BAD_ARG' && !sim.app.state().sketch, 'with no sketch open, a failed addSketch leaves none open');
}

// ======== mode switches and the other namespaces' asynchronous failures
{
  let n0 = ALL.length; const r0 = look();
  sim.part.close(); await tick();
  if (sim.app.getMode() !== 'line') sim.app.setMode('line');
  const c = sim.line.add({ preset: 'conv' }); await tick();
  const bad1 = await err(() => sim.line.add({ preset: 'conv', params: { v: '3' } })); await tick();
  const evA = since(n0);
  ok(evA.length >= 1 && evA.every((x, i) => x > (i ? evA[i - 1] : r0)) && bad1.code === 'BAD_ARG', `Part → Layout, line.add, a failing line.add: 'change' going up from ${r0}: ${JSON.stringify(evA)}`);
  // a failing batch in Layout (synchronous fn): taken back; C81 its 'change'
  { const k0 = ALL.length, rb = look(), n = sim.line.list().length;
    const fb = await err(() => sim.app.batch(() => { sim.line.add({ preset: 'conv' }); sim.line.add({ preset: 'box' }); throw new Error('stop'); })); await tick();
    ok(fb.message === 'stop' && sim.line.list().length === n, `a failing batch in Layout: its error comes out unchanged, both adds taken back`);
    ok(!since(k0).length && look() === rb, `C81 and it fires no 'change', rev kept: rev ${rb} → ${look()}, 'change' ${JSON.stringify(since(k0))}`); }
  // part.open from Layout: 'mode' fires while it works, rev held; then one 'change' at most
  n0 = ALL.length; const m0 = MODES.length, r1 = look();
  const po = sim.part.open(); await H.until(() => MODES.length > m0, 20000); const midMode = MODES.slice(m0), midRev = look();
  await po; await tick();
  ok(midMode.length && midMode[0].to === 'part' && midRev === r1 && since(n0).every(x => x > r1), `part.open from Layout: the 'mode' event fires while it works (${JSON.stringify(midMode)}), state().rev held at ${r1}; 'change' after: ${JSON.stringify(since(n0))}`);
  // failing asynchronous calls elsewhere: no 'change', rev kept
  await sim.assembly.open(); sim.assembly.new({ title: 'C115 asm' }); await tick();
  const [p] = await sim.assembly.insert({ step: BLK, name: 'P' }); await tick();
  const res = {};
  const plane = sim.mates.features(p.id, { kind: 'plane', limit: 1 })[0], edge = sim.mates.features(p.id, { entity: 'edge', limit: 1 })[0];
  const tries = [
    ['insert not STEP', () => sim.assembly.insert({ step: 'hello' })],
    ['insert STEP with no body', () => sim.assembly.insert({ step: 'ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n' })],
    ['insert source it has not', () => sim.assembly.insert({ source: 'nope' })],
    ['insert two kinds', () => sim.assembly.insert({ step: BLK, source: p.source })],
    ['pattern circular about a plane', () => sim.assembly.pattern({ type: 'circular', ids: [p.id], ref: plane.ref, count: 3 })],
    ['pattern mirror on an edge', () => sim.assembly.pattern({ type: 'mirror', ids: [p.id], ref: edge.ref })],
    ['library.insert unknown', () => sim.library.insert('nope')],
    ['loadDocument kind it has not', () => sim.app.loadDocument({ kind: 'drawing' })],
    ['loadDocument STEP no step flag', () => sim.app.loadDocument(BLK)],
    ['loadDocument bad STEP text', () => sim.app.loadDocument('ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n', { step: true })],
  ];
  const leaks = [];
  for (const [n, fn] of tries) {
    const k0 = ALL.length, rv0 = look(), items0 = sim.assembly.list().length;
    const r = await err(fn); await tick(); await H.sleep(30);
    res[n] = r.code || 'taken';
    if (r.code && (ALL.length !== k0 || look() !== rv0 || sim.assembly.list().length !== items0)) leaks.push(`${n} (${r.code}): 'change' ${JSON.stringify(ALL.slice(k0))}, rev ${rv0} → ${look()}`);
    if (sim.app.getMode() !== 'assembly') await sim.assembly.open();
  }
  ok(Object.values(res).every(c => c !== 'taken' && c !== 'INTERNAL'), `failing asynchronous calls of Assembly, Library, app: a code each · ${JSON.stringify(res)}`);
  ok(!leaks.length, `and none of them fires a 'change' or moves rev (CONVENTIONS Undo: "a call that fails changes nothing (not even rev …: no change event)") · ${leaks.join(' | ')}`);
}

// ======== over the whole file: rev only went up
{
  const back = ALL.findIndex((x, i) => i && x <= ALL[i - 1]);
  ok(back < 0, `every 'change' of the file (${ALL.length}) has a rev above the one before · ${back >= 0 ? JSON.stringify(ALL.slice(Math.max(0, back - 3), back + 2)) : ''}`);
  const maxSeen = [], viol = [];
  let hi = -Infinity; for (const r of SEEN) { if (r < hi) viol.push(`${r} after ${hi}`); hi = Math.max(hi, r); }
  ok(!viol.length, `state().rev never went back over ${SEEN.length} looks · ${viol.slice(0, 5).join(', ')}`);
}
ok(!unhandled.length, 'no unhandled rejections ' + unhandled.join(' | '));
H.end();
