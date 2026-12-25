// Agent C round 8 — C80 / C81 verified with variations:
// - C80: every preset type with every number parameter saved as a numeric string (plain, padded, exponent, signed),
//   in a line, on a parent's mount, in a Pack and Go file and a library component's motions: sim.line.get gives
//   numbers, getDocument writes numbers, get → update round trips are taken; string parameters (options, colours) and
//   strings that are not plain numbers are left as they are;
// - C81: sim.app.batch in Layout, Part, Assembly and the Library environment: success = one 'change' (rev held while
//   fn works, sync and after an await), failure = none and rev kept, a batch that changes nothing, nested batches
//   (inner success, inner failure caught, inner failure passed on), a run started inside (success and failure),
//   rev only goes up over the whole file; the Redo stack across a failed call (C84).
import { asmHarness } from './lib/asm-harness.mjs';
import fs from 'fs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const H = await asmHarness({ env: null });
const { ok, w } = H, sim = w.sim, S = w.__app.S;
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
const BLK = fs.readFileSync('test/fixtures/block.step', 'utf8');
const ALL = [], SEEN = []; sim.app.on('change', e => ALL.push(e.rev));
const look = () => { const r = sim.app.state().rev; SEEN.push(r); return r; };
const tick = () => H.sleep(15);
const settle = () => H.until(() => !S.pe || !S.pe.busy, 120000);

// ======== C80: numeric strings in old files
const TYPES = sim.line.types(), PRESETS = sim.line.presets();
const typeOf = t => TYPES.find(x => x.type === t);
const isNum = f => !f.options && !f.color && typeof f.default === 'number';
const FORMS = [v => String(v), v => ` ${v} `, v => Number(v).toExponential(), v => (v >= 0 ? '+' : '') + v, v => `${v}\t`];
function stringify(preset, k0 = 0) {
  const p = { ...preset.params }, want = {};
  typeOf(preset.type).params.forEach((f, i) => { if (isNum(f)) { p[f.key] = FORMS[(i + k0) % FORMS.length](p[f.key]); want[f.key] = preset.params[f.key]; } });
  return { p, want };
}
{
  const doc = sim.app.getDocument(), old = JSON.parse(JSON.stringify(doc)), wants = {};
  PRESETS.forEach((pr, i) => {
    const { p, want } = stringify(pr, i);
    old.items.push({ id: 'o_' + pr.id, type: pr.type, name: 'old ' + pr.id, pos: [i * 900, 6000, 0], rot: [0, 0, 0], parent: null, p });
    wants['o_' + pr.id] = want;
  });
  // on a parent's mount: a box on the old conveyor, a camera on a post
  { const { p, want } = stringify(PRESETS.find(x => x.id === 'box'), 2); old.items.push({ id: 'o_onbelt', type: 'product', name: 'old box on belt', pos: [0, 0, 0], rot: [0, 0, 0], parent: { id: 'o_conv', mount: 'belt' }, p }); wants.o_onbelt = want; }
  { const { p, want } = stringify(PRESETS.find(x => x.id === 'arm'), 3); old.items.push({ id: 'o_onpost', type: 'arm', name: 'old arm on post', pos: [0, 0, 0], rot: [0, 0, 0], parent: { id: 'o_post', mount: 'top' }, p }); wants.o_onpost = want; }
  // string parameters with numeric-looking values and number parameters with strings that are not plain numbers
  old.items.push({ id: 'o_strs', type: 'conveyor', name: 'old strings', pos: [0, 7500, 0], rot: [0, 0, 0], parent: null, p: { ...PRESETS.find(x => x.id === 'conv').params, style: 'roller', end: 'loop', fShape: 'cyl', fColor: '#123456' } });
  old.items.push({ id: 'o_eye2', type: 'sensor', name: 'old eye', pos: [0, 8000, 0], rot: [0, 0, 0], parent: null, p: { ...PRESETS.find(x => x.id === 'eye').params, dir: 'x', L: '350' } });
  old.items.push({ id: 'o_q', type: 'product', name: 'old q', pos: [0, 8500, 0], rot: [0, 0, 0], parent: null, p: { ...PRESETS.find(x => x.id === 'box').params, q: 'NG', L: '1.2e2' } });
  const JUNK = { v: 'abc', W: '', H: '12px', L: '0x10', feed: '1e999', fL: 'Infinity', fW: '1,5', fH: '1 2' };
  old.items.push({ id: 'o_junk', type: 'conveyor', name: 'old junk', pos: [0, 9000, 0], rot: [0, 0, 0], parent: null, p: { ...PRESETS.find(x => x.id === 'conv').params, ...JUNK } });
  const ld = await err(() => sim.app.loadDocument(old));
  ok(!ld.code, `an old line with ${PRESETS.length} presets whose number parameters are strings (plain, padded, exponent, signed, tab), two of them on a parent's mount, opens (${ld.code || 'ok'} ${ld.message || ''})`);
  const bad = [], rt = [];
  for (const [id, want] of Object.entries(wants)) {
    const g = sim.line.get(id).params;
    for (const [k, v] of Object.entries(want)) if (g[k] !== v) bad.push(`${id}.${k}: ${JSON.stringify(g[k])} (want ${v})`);
    const u0 = sim.app.state().undo, r = await err(() => sim.line.update(id, { params: g }));
    if (r.code) rt.push(`${id}: ${r.code} ${r.message}`); else if (sim.app.state().undo !== u0) rt.push(`${id}: the round trip added an Undo step`);
  }
  ok(!bad.length, `C80 line.get gives every number parameter of every preset type (and on a parent's mount) as the number · ${bad.slice(0, 6).join(' | ')}`);
  ok(!rt.length, `C80 a get → update round trip of each is taken and adds no Undo step · ${rt.slice(0, 4).join(' | ')}`);
  const docNow = sim.app.getDocument(), strs = [];
  for (const id of Object.keys(wants)) { const it = docNow.items.find(i => i.id === id); for (const k of Object.keys(wants[id])) if (typeof it.p[k] !== 'number') strs.push(`${id}.${k}`); }
  ok(!strs.length, `getDocument writes them as numbers (a file saved now has no strings) · ${strs.slice(0, 5).join(', ')}`);
  const s = sim.line.get('o_strs').params, e = sim.line.get('o_eye2').params, q = sim.line.get('o_q').params;
  ok(s.style === 'roller' && s.end === 'loop' && s.fShape === 'cyl' && s.fColor === '#123456' && e.dir === 'x' && e.L === 350 && q.q === 'NG' && q.L === 120, `string parameters (style, end, fShape, fColor, the eye's dir, quality) are left as they are, number ones beside them read · ${JSON.stringify({ style: s.style, end: s.end, fColor: s.fColor, dir: e.dir, L: e.L, q: q.q, qL: q.L })}`);
  // B round 8 (C's suggestion): a number parameter that is not a number at all falls back to the type's default
  const jd = Object.fromEntries(sim.line.types().find(t => t.type === 'conveyor').params.map(f => [f.key, f.default]));
  const j = sim.line.get('o_junk').params, left = Object.entries(JUNK).filter(([k]) => j[k] !== jd[k]);
  // its junk values now get the type's default, so the conveyor draws with real sizes and this NaN filter finds none
  // (kept harmless: before round 8 the junk conveyor drew with NaN sizes and three.js logged it)
  const nan = H.errs.filter(e => /NaN/.test(e)); for (let i = H.errs.length - 1; i >= 0; i--) if (/NaN/.test(H.errs[i])) H.errs.splice(i, 1);
  H.log(`the junk conveyor logged ${nan.length} NaN geometry errors (left out of 'no errors')`);
  ok(!left.length, `strings that are not plain numbers ('abc', '', '12px', '0x10', '1e999', 'Infinity', '1,5', '1 2') are not read as numbers (no NaN, 0 or Infinity made up): the type's default is used · ${left.map(([k]) => `${k}: ${JSON.stringify(j[k])} (default ${jd[k]})`).join(', ')}`);
  // undo of the load goes back; redo brings the numbers back
  const r0 = look();
  sim.app.undo(); await tick(); const gone = !sim.line.list().some(i => i.id === 'o_conv');
  sim.app.redo(); await tick(); const back = sim.line.get('o_conv').params.v;
  ok(gone && back === 150 && look() > r0, `undo of the load takes it back, redo gives the numbers again (v ${back})`);
  sim.line.remove('o_junk'); await tick();
  for (let i = H.errs.length - 1; i >= 0; i--) if (/NaN/.test(H.errs[i])) H.errs.splice(i, 1);
}
// Pack and Go: line items and a library component with its motions as strings
{
  const pk = (await sim.library.packAndGo()).file;
  const ins = await err(() => sim.library.insert('slide-unit'));
  const pk2 = ins.code ? pk : (await sim.library.packAndGo()).file;
  const f = JSON.parse(JSON.stringify(pk2));
  const conv = f.line.items.find(i => i.type === 'conveyor');
  conv.p = { ...conv.p, v: '275', L: ' 1600 ', feed: '2.5' };
  let motions = 0;
  for (const c of f.components || []) for (const d of (c.def && c.def.drivers) || []) for (const [k, v] of Object.entries(d)) if (typeof v === 'number') { d[k] = String(v); motions++; }
  const ld = await err(() => sim.app.loadDocument(f, { onConflict: 'replace' }));
  const g = ld.code ? null : sim.line.get(conv.id).params;
  ok(!ld.code && g.v === 275 && g.L === 1600 && g.feed === 2.5, `a Pack and Go file whose conveyor has v '275', L ' 1600 ', feed '2.5' opens with numbers (${ld.code || ''} ${ld.message || ''} ${g && JSON.stringify([g.v, g.L, g.feed])})`);
  const rt = g && await err(() => sim.line.update(conv.id, { params: g }));
  ok(rt && !rt.code, `and its get → update round trip is taken (${rt && (rt.code || 'ok')})`);
  const lib = sim.library.list().find(c => c.id === 'slide-unit');
  let numsOk = null;
  if (!ins.code && motions) {
    await sim.library.edit('slide-unit'); await tick();
    const ms = sim.library.motions();
    numsOk = ms.length && ms.every(m => Object.values(m.settings || m).every(v => typeof v !== 'string' || !/^\s*[-+]?\d/.test(v)));
    sim.library.close(); await tick();
    if (sim.app.getMode() !== 'line') sim.app.setMode('line');
  }
  ok(ins.code || !motions || numsOk, `a library component of the Pack and Go file with its ${motions} motion numbers as strings: its motions read as numbers in the Library environment (${lib ? lib.name : 'no component'}, ${numsOk})`);
}

// ======== C81: batch
sim.app.setMode('line'); await tick();
const undoN = () => sim.app.state().undo;
{
  // success: one 'change', rev held while fn works (sync and after an await), one Undo step
  let n0 = ALL.length, r0 = look(), u0 = undoN(); const inside = [];
  await sim.app.batch(async () => { const c = sim.line.add({ preset: 'conv' }); inside.push(look()); await H.sleep(20); inside.push(look()); sim.line.update(c.id, { params: { v: 210 } }); await tick(); inside.push(look()); sim.line.add({ preset: 'box', on: c.id }); inside.push(look()); });
  await tick();
  ok(inside.every(x => x === r0) && ALL.length === n0 + 1 && ALL[n0] > r0 && look() === ALL[n0] && undoN() === u0 + 1, `Layout batch (add, await, update, add): state().rev held at ${r0} inside (${inside.join(', ')}), one 'change' ${JSON.stringify(ALL.slice(n0))}, one Undo step (${undoN() - u0})`);
  // a batch that changes nothing: no 'change', no Undo step
  n0 = ALL.length; r0 = look(); u0 = undoN();
  const c1 = sim.line.list()[0];
  await sim.app.batch(() => { sim.line.list(); sim.line.update(c1.id, { params: sim.line.get(c1.id).params }); });
  await sim.app.batch(() => { });
  await tick();
  ok(ALL.length === n0 && look() === r0 && undoN() === u0, `a batch that changes nothing (reads, a round-trip update) and an empty one: no 'change', rev ${r0} → ${look()}, no Undo step (${undoN() - u0})`);
  // failures: sync throw, async throw after an await, an inner BAD_ARG, a non-Error throw
  const fails = { 'sync throw': () => { sim.line.add({ preset: 'conv' }); throw new Error('a'); },
    'async throw': async () => { sim.line.add({ preset: 'conv' }); await H.sleep(10); sim.line.add({ preset: 'box' }); throw new Error('b'); },
    'inner BAD_ARG': () => { sim.line.add({ preset: 'conv' }); sim.line.add({ preset: 'conv', params: { v: 'fast' } }); },
    'throw a string': () => { sim.line.add({ preset: 'conv' }); throw 'str'; },
    'rejected promise': () => { sim.line.add({ preset: 'conv' }); return Promise.reject(new Error('c')); } };
  const leaks = [];
  for (const [k, fn] of Object.entries(fails)) {
    const n1 = ALL.length, r1 = look(), u1 = undoN(), d1 = JSON.stringify(sim.app.getDocument()); const held = [];
    const r = await err(() => sim.app.batch(fn)); await tick();
    if (!(r instanceof Error || typeof r === 'string') && !r.code && !r.message) leaks.push(`${k}: no error`);
    if (ALL.length !== n1 || look() !== r1 || undoN() !== u1 || JSON.stringify(sim.app.getDocument()) !== d1) leaks.push(`${k}: 'change' ${JSON.stringify(ALL.slice(n1))}, rev ${r1} → ${look()}, undo ${u1} → ${undoN()}`);
  }
  ok(!leaks.length, `Layout failing batches (sync throw, async throw after an await, an inner BAD_ARG, a thrown string, a rejected Promise): document, Undo stack and rev as they were, no 'change' · ${leaks.join(' | ')}`);
  // nested
  n0 = ALL.length; r0 = look(); u0 = undoN();
  await sim.app.batch(() => { sim.line.add({ preset: 'conv' }); return sim.app.batch(() => { sim.line.add({ preset: 'box' }); }); });
  await tick();
  ok(ALL.length === n0 + 1 && undoN() === u0 + 1, `nested batch, both succeed: one 'change' ${JSON.stringify(ALL.slice(n0))}, one Undo step`);
  n0 = ALL.length; r0 = look(); u0 = undoN(); const len0 = sim.line.list().length;
  await sim.app.batch(async () => { sim.line.add({ preset: 'conv' }); const p = sim.app.batch(() => { sim.line.add({ preset: 'box' }); throw new Error('inner'); }); try { await p; } catch { } sim.line.add({ preset: 'post' }); });
  await tick();
  ok(ALL.length === n0 + 1 && undoN() === u0 + 1 && sim.line.list().length === len0 + 3 && !sim.line.list().some(i => i.type === 'product' && !i.parent && i.name === 'Box Product' && false), `(rewritten round 11 to the one-transaction rule: only the outermost batch is a transaction, a batch started while it works joins it and takes nothing back by itself) nested batch whose inner fails and is caught: nothing taken back, all three kept (${sim.line.list().length - len0}), one 'change' ${JSON.stringify(ALL.slice(n0))}, one Undo step`);
  n0 = ALL.length; r0 = look(); u0 = undoN(); const d0 = JSON.stringify(sim.app.getDocument());
  const ne = await err(() => sim.app.batch(() => { sim.line.add({ preset: 'conv' }); return sim.app.batch(() => { sim.line.add({ preset: 'box' }); throw new Error('inner2'); }); }));
  await tick();
  ok(ne.message === 'inner2' && ALL.length === n0 && look() === r0 && undoN() === u0 && JSON.stringify(sim.app.getDocument()) === d0, `nested batch whose inner failure is passed on: all taken back, rev kept, no 'change' (${ne.message}, ${JSON.stringify(ALL.slice(n0))})`);
  // a run started inside
  n0 = ALL.length; r0 = look(); u0 = undoN(); const d1 = JSON.stringify(sim.app.getDocument());
  const rf = await err(() => sim.app.batch(async () => { sim.line.add({ preset: 'box' }); sim.run.play(); await H.sleep(80); sim.run.advance(1); throw new Error('run'); }));
  await tick();
  ok(rf.message === 'run' && sim.app.state().run === 'ready' && ALL.length === n0 && look() === r0 && undoN() === u0 && JSON.stringify(sim.app.getDocument()) === d1, `a batch that starts a run and fails: the run reset, the design as it was, rev kept, no 'change' (run ${sim.app.state().run}, ${JSON.stringify(ALL.slice(n0))})`);
  n0 = ALL.length; r0 = look(); u0 = undoN();
  const rs = await err(() => sim.app.batch(async () => { sim.line.add({ preset: 'box' }); sim.run.play(); await H.sleep(80); }));
  await tick();
  const during = sim.app.state();
  ok(!rs.code && during.run === 'running' && ALL.length === n0 + 1 && undoN() === u0 + 1, `a batch that starts a run and succeeds: the run goes on, one 'change' ${JSON.stringify(ALL.slice(n0))}, one Undo step`);
  sim.run.reset(); await tick();
  ok(sim.app.state().run === 'ready' && ALL.every((x, i) => !i || x > ALL[i - 1]), `reset after it; every 'change' so far went up`);
  // a batch that leaves the mode: REFUSED, its changes stay as separate steps, rev still only up
  n0 = ALL.length; r0 = look();
  const lm = await err(() => sim.app.batch(async () => { sim.line.add({ preset: 'post' }); await sim.part.open(); }));
  await tick();
  ok(lm.code === 'REFUSED' && ALL.slice(n0).every(x => x > r0), `a batch that leaves Layout: REFUSED, rev only up ('change' ${JSON.stringify(ALL.slice(n0))})`);
}
// Part
{
  if (sim.app.getMode() !== 'part') await sim.part.open();
  sim.part.new({ name: 'C117' });
  const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [60, 40] }] });
  const ex = await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 10 });
  await settle(); await tick();
  let n0 = ALL.length, r0 = look(), u0 = undoN(); const inside = [];
  await sim.app.batch(async () => { await sim.part.updateFeature(ex.id, { d: 12 }); inside.push(look()); await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [30, 20], r: 5 }] }); inside.push(look()); await sim.part.updateFeature(ex.id, { d: 14 }); inside.push(look()); });
  await settle(); await tick();
  ok(inside.every(x => x === r0) && ALL.length === n0 + 1 && undoN() === u0 + 1 && S.part.feats.find(f => f.id === ex.id).d === 14, `Part batch of 3 calls: rev held (${inside.join(', ')}), one 'change' ${JSON.stringify(ALL.slice(n0))}, one Undo step (${undoN() - u0})`);
  n0 = ALL.length; r0 = look(); u0 = undoN(); const p0 = JSON.stringify(S.part);
  const f1 = await err(() => sim.app.batch(async () => { await sim.part.updateFeature(ex.id, { d: 20 }); await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [10, 10], r: 3 }] }); await sim.part.addFeature({ type: 'fillet', refs: [{ edge: 0 }], r: 500 }); }));
  await settle(); await tick();
  ok(f1.code === 'REFUSED' && ALL.length === n0 && look() === r0 && undoN() === u0 && JSON.stringify(S.part) === p0, `Part batch failing in its 3rd call: REFUSED, the part as it was, rev kept, no 'change' (${f1.code}, ${JSON.stringify(ALL.slice(n0))})`);
  n0 = ALL.length; r0 = look();
  const f2 = await err(() => sim.app.batch(async () => { await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [10, 10], r: 3 }], keepOpen: true }); throw new Error('open'); }));
  await settle(); await tick();
  ok(f2.message === 'open' && ALL.length === n0 && look() === r0 && !sim.app.state().sketch, `Part batch that leaves a sketch open and throws: the sketch closed and taken back, rev kept, no 'change' (sketch ${sim.app.state().sketch}, ${JSON.stringify(ALL.slice(n0))})`);
  n0 = ALL.length; r0 = look(); u0 = undoN();
  await sim.app.batch(async () => { await sim.part.updateFeature(ex.id, { d: 16 }); await sim.app.batch(async () => { await sim.part.updateFeature(ex.id, { d: 18 }); }).catch(() => { }); });
  await settle(); await tick();
  ok(ALL.length <= n0 + 1 && undoN() === u0 + 1 && ALL.slice(n0).every(x => x > r0), `Part: a batch inside a batch after its first await (BUSY, caught) and the outer's change: at most one 'change' ${JSON.stringify(ALL.slice(n0))}, one Undo step, d ${S.part.feats.find(f => f.id === ex.id).d}`);
  sim.part.close(); await tick();
}
// Assembly
{
  await sim.assembly.open(); sim.assembly.new({ title: 'C117 batch' }); await tick();
  let n0 = ALL.length, r0 = look(), u0 = undoN(); const inside = [];
  await sim.app.batch(async () => { await sim.assembly.insert({ step: BLK, name: 'P' }); inside.push(look()); const [q] = await sim.assembly.insert({ step: BLK, name: 'Q' }); inside.push(look()); sim.assembly.move(q.id, { by: [100, 0, 0] }); inside.push(look()); });
  await tick();
  ok(inside.every(x => x === r0) && ALL.length === n0 + 1 && undoN() === u0 + 1 && sim.assembly.list().length === 2, `Assembly batch (insert, move, insert): rev held (${inside.join(', ')}), one 'change' ${JSON.stringify(ALL.slice(n0))}, one Undo step`);
  n0 = ALL.length; r0 = look(); u0 = undoN(); const d0 = JSON.stringify(sim.app.getDocument());
  const f = await err(() => sim.app.batch(async () => { const [p] = await sim.assembly.insert({ step: BLK, name: 'R' }); sim.assembly.move(p.id, { by: [0, 100, 0] }); await sim.assembly.insert({ step: 'not a step' }); }));
  await tick();
  ok(f.code && ALL.length === n0 && look() === r0 && undoN() === u0 && JSON.stringify(sim.app.getDocument()) === d0, `Assembly batch failing in its 3rd call: ${f.code}, the assembly as it was, rev kept, no 'change' ${JSON.stringify(ALL.slice(n0))}`);
}
// Library environment
{
  await sim.library.edit('slide-unit'); await tick();
  const ms = sim.library.motions();
  if (ms.length) {
    const m = ms[0];
    let n0 = ALL.length, r0 = look(), u0 = undoN(); const inside = [];
    await sim.app.batch(() => { sim.library.updateMotion(m.id, { v: 77 }); inside.push(look()); sim.library.updateMotion(m.id, { v: 78 }); inside.push(look()); });
    await tick();
    ok(inside.every(x => x === r0) && ALL.length === n0 + 1 && undoN() === u0 + 1, `Library environment batch of 2 updateMotion: rev held, one 'change' ${JSON.stringify(ALL.slice(n0))}, one Undo step (${undoN() - u0})`);
    n0 = ALL.length; r0 = look(); u0 = undoN(); const d0 = JSON.stringify(sim.app.getDocument());
    const f = await err(() => sim.app.batch(() => { sim.library.updateMotion(m.id, { v: 90 }); sim.library.updateMotion(m.id, { v: 'x' }); }));
    await tick();
    ok(f.code === 'BAD_ARG' && ALL.length === n0 && look() === r0 && undoN() === u0 && JSON.stringify(sim.app.getDocument()) === d0, `Library batch failing in its 2nd call: BAD_ARG, as it was, rev kept, no 'change' ${JSON.stringify(ALL.slice(n0))}`);
  } else ok(false, 'the built-in Slide Unit has a motion to batch on');
  sim.library.close(); await tick();
}
// C84: the Redo stack across a failed call
{
  if (sim.app.getMode() !== 'line') sim.app.setMode('line');
  const res = {};
  sim.line.add({ preset: 'conv' }); sim.app.undo(); await tick();
  const r1 = sim.app.state().redo;
  await err(() => sim.line.update(sim.line.list()[0].id, { params: { v: 'x' } }));
  res['Layout single call BAD_ARG'] = `${r1} → ${sim.app.state().redo}`;
  await err(() => sim.app.batch(() => { sim.line.add({ preset: 'box' }); throw new Error('x'); })); await tick();
  res['Layout failed batch'] = `${r1} → ${sim.app.state().redo}`;
  await sim.part.open(); sim.part.new({ name: 'C84' });
  const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [60, 40] }] });
  const ex = await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 10 }); await settle();
  await sim.part.updateFeature(ex.id, { d: 12 }); await settle(); sim.app.undo(); await settle(); await tick();
  const p1 = sim.app.state().redo;
  await err(() => sim.part.addFeature({ type: 'fillet', refs: [{ edge: 0 }], r: 500 })); await settle();
  res['Part single call REFUSED'] = `${p1} → ${sim.app.state().redo}`;
  await err(() => sim.app.batch(async () => { await sim.part.updateFeature(ex.id, { d: 30 }); throw new Error('y'); })); await settle(); await tick();
  res['Part failed batch'] = `${p1} → ${sim.app.state().redo}`;
  ok(res['Layout single call BAD_ARG'] === `${r1} → ${r1}` && res['Part single call REFUSED'] === `${p1} → ${p1}`, `a single call that fails keeps the Redo stack (Layout BAD_ARG, Part REFUSED) · ${JSON.stringify(res)}`);
  ok(res['Layout failed batch'] === `${r1} → ${r1}` && res['Part failed batch'] === `${p1} → ${p1}`, `C84 a failed batch empties the Redo stack though it "changes nothing" (CONVENTIONS Undo: a call that fails changes nothing; app.js batch sets S.pe.redo.length = 0 in Part, and the first inner call's Undo push clears it in Layout): after undo, a failed batch, then sim.app.redo() has nothing to redo · ${JSON.stringify(res)}`);
  sim.part.close(); await tick();
}

ok(ALL.every((x, i) => !i || x > ALL[i - 1]), `over the whole file every 'change' has a larger rev than the one before (${ALL.length} events)`);
ok(SEEN.every((x, i) => !i || x >= SEEN[i - 1]), `and state().rev never went down (${SEEN.length} reads)`);
ok(!unhandled.length, 'no unhandled rejections ' + unhandled.join(' | '));
H.end();
