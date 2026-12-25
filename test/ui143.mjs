// Agent C round 17 — final verification of B's round-16 fixes, with variations:
// C105: 'event' listeners get each event of run.events() once, in run.events() order: also when a handler re-enters
//     (sim.run.trigger or sim.run.advance from an 'event' handler), when a listener is added from inside a handler,
//     after a Reset, for events made by fire / trigger / direct World calls, and while the run plays (frames);
// C106: updateFeature: the type that get() reports is accepted for every feature kind; other / odd types BAD_ARG;
// C107: every list filter sim.describe() names refuses an unknown value (BAD_ARG / NOT_FOUND) or says it is free text;
// New bugs: C108 (re-entrant order), C109 (listener added in a handler), C110 (mates.dof item ""), C111 (library category docs).
// mates.list({ item }) NOT_FOUND: legitimate uses (Layout and Assembly, after delete + undo, a sub-assembly, parts
//     in it) still work.
import fs from 'fs';
import { asmHarness } from './lib/asm-harness.mjs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const H = await asmHarness({ env: null });
const { ok, w } = H, sim = w.sim, S = w.__app.S;
const tick = (ms = 20) => H.sleep(ms);
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
const code = x => x && x.code || (x instanceof w.Error || x instanceof Error ? 'Error:' + x.message : 'resolved');
const strip = e => JSON.stringify(e);
const { STATION_EXAMPLE } = await import('../src/help/content.js');
const BLK = fs.readFileSync('test/fixtures/block.step', 'utf8');

// ======================================================================= C105
{
  const setup = STATION_EXAMPLE.replace(/sim\.run\.advance\(30\);[\s\S]*$/, '');
  new w.Function('sim', setup)(sim); await tick();
  const cam = sim.line.list({ type: 'camera' })[0];
  sim.run.reset(); await tick();
  // 1. a handler that triggers the camera on each eye ON: the stream must be run.events() in its order (not only the same set)
  {
    const A = [], B = []; let k = 0;
    const offA = sim.app.on('event', e => { A.push(strip(e)); if (e.kind === 'sensor' && e.on && k < 4) { k++; sim.run.trigger(cam.id); } });
    const offB = sim.app.on('event', e => B.push(strip(e)));
    sim.run.advance(25); await tick(); offA(); offB();
    const all = sim.run.events().map(strip);
    const firstDiff = A.findIndex((x, i) => x !== all[i]);
    const ts = A.map(s => JSON.parse(s).t), back = ts.findIndex((t, i) => i && t < ts[i - 1]);
    ok(k > 0 && A.length === all.length && A.join('\n') === B.join('\n'), `C105 re-entrant trigger: each event once, both listeners the same · ${k} triggers, ${A.length} vs ${all.length}`);
    ok(firstDiff < 0, `C108 re-entrant trigger: the listener's order is run.events() order (describe: 'in the order sim.run.events() lists them') · first difference at ${firstDiff}: got ${A[firstDiff]} · run.events has ${all[firstDiff]}`);
    ok(back < 0, `C108 re-entrant trigger: event times never go back in the stream · at ${back}: ${ts[back - 1]} then ${ts[back]}`);
    sim.run.reset(); await tick();
  }
  // 2. a handler that advances the run (re-entrant advance), guarded
  {
    const A = []; let depth = 0, n = 0;
    const off = sim.app.on('event', e => { A.push(strip(e)); if (!depth && n < 3 && e.kind === 'inspect') { n++; depth++; sim.run.advance(0.5); depth--; } });
    sim.run.advance(20); await tick(); off();
    const all = sim.run.events().map(strip);
    ok(n > 0 && A.length === all.length && new Set(A).size === A.length, `C105 re-entrant advance: each event once · ${n} nested advances, ${A.length} vs ${all.length}`);
    const firstDiff = A.findIndex((x, i) => x !== all[i]);
    ok(firstDiff < 0, `C108 re-entrant advance: the order is run.events() order · first difference at ${firstDiff}`);
    sim.run.reset(); await tick();
  }
  // 3. a listener added from inside an 'event' handler gets nothing made before it listened
  {
    let late = null; const lateGot = []; let addedAt = -1;
    const off = sim.app.on('event', e => { if (!late && e.kind === 'sensor') { addedAt = sim.run.events().length; late = sim.app.on('event', x => lateGot.push(strip(x))); } });
    sim.run.advance(10); await tick(); off(); late && late();
    const all = sim.run.events().map(strip);
    ok(addedAt > 0 && lateGot.join('\n') === all.slice(addedAt).join('\n'), `C109 a listener added inside a handler gets exactly the events made after it was added · got ${lateGot.length}, made after: ${all.length - addedAt}; first got ${lateGot[0]} · first after ${all[addedAt]}`);
    sim.run.reset(); await tick();
  }
  // 4. events made by direct World calls and then a Reset: the old run's unsent events never reach the new run's stream
  {
    const camIt = S.doc.items.find(i => i.id === cam.id);
    const L = []; const off = sim.app.on('event', e => L.push(e));
    sim.run.advance(1); await tick(); const n1 = L.length;
    w.__app.world.triggerCamera(camIt); // nobody sent it yet
    sim.run.reset(); await tick();
    sim.run.advance(4); sim.run.trigger(cam.id); sim.run.advance(4); await tick(); off();
    const all = sim.run.events().map(strip);
    ok(all.length > 3 && L.slice(n1).map(strip).join('\n') === all.join('\n'), `C105 after a Reset the stream is the new run's events, from its first one, nothing of the old run · ${L.length - n1} vs ${all.length}`);
    sim.run.reset(); await tick();
  }
  // 5. play (frames): no duplicate, nothing missed, order kept
  {
    const P = []; const off = sim.app.on('event', e => P.push(strip(e)));
    sim.run.setRate(4); sim.run.play(); const t0 = Date.now(); while (Date.now() - t0 < 5000) await tick(50);
    const played = sim.run.time().time; sim.run.setRate(1); sim.run.trigger(cam.id); sim.run.pause(); await tick(50);
    sim.run.advance(2); await tick(); off();
    const all = sim.run.events().map(strip);
    ok(played > 3 && P.length > 5 && P.join('\n') === all.join('\n') && new Set(P).size === P.length, `C105 Play (frames), trigger, pause, advance: the stream is run.events(), no duplicate · played ${played}s, ${P.length} vs ${all.length}`);
    sim.run.reset(); await tick();
  }
  // 6. a throwing handler does not stop the others, nor later events
  {
    const B = []; const offA = sim.app.on('event', () => { throw new Error('x'); }), offB = sim.app.on('event', e => B.push(strip(e)));
    sim.run.advance(6); await tick(); offA(); offB();
    ok(B.join('\n') === sim.run.events().map(strip).join('\n'), `C105 a handler that throws: the next listener still gets every event · ${B.length}`);
    sim.run.reset(); await tick();
  }
}

// ======================================================================= C107 (Layout filters) + mates.list in Layout
{
  const one = async (label, fn, want) => { const x = await err(fn); return code(x) === want ? null : `${label}: ${code(x)}${x.ok !== undefined ? ' ' + JSON.stringify(x.ok).slice(0, 60) : ''}`; };
  const bad = [];
  for (const [l, f, c] of [
    ['line.list type 5', () => sim.line.list({ type: 5 }), 'BAD_ARG'],
    ['line.list type [conveyor]', () => sim.line.list({ type: ['conveyor'] }), 'BAD_ARG'],
    ['line.list type CONVEYOR', () => sim.line.list({ type: 'CONVEYOR' }), 'BAD_ARG'],
    ['run.events kind [sensor, robot]', () => sim.run.events({ kind: ['sensor', 'robot'] }), 'BAD_ARG'],
    ['run.events kind ""', () => sim.run.events({ kind: '' }), 'BAD_ARG'],
    ['mates.list item ""', () => sim.mates.list({ item: '' }), 'BAD_ARG'],
    ['mates.dof item ""', () => sim.mates.dof({ item: '' }), 'BAD_ARG'],
    ['mates.dof item nope', () => sim.mates.dof({ item: 'nope' }), 'NOT_FOUND'],
    ['run.poses ids [nope]', () => sim.run.poses({ ids: ['nope'] }), 'NOT_FOUND'],
  ]) { const r = await one(l, f, c); if (r) bad.push(r); }
  ok(!bad.length, `C107 / C110 Layout: odd values of the list filters are refused · ${bad.join(' | ')}`);
  // mates.list item for every Layout component: never NOT_FOUND
  const ids = sim.line.list().map(i => i.id), nf = [];
  for (const id of ids) { const x = await err(() => sim.mates.list({ item: id })); if (!Array.isArray(x.ok)) nf.push(`${id}: ${code(x)}`); }
  ok(ids.length > 3 && !nf.length, `mates.list({ item }) lists for every component of the Layout (${ids.length}) · ${nf.join(' | ')}`);
  // a component removed: NOT_FOUND; Undo: lists again
  const post = sim.line.add({ preset: 'post' }); await tick();
  sim.line.remove(post.id); await tick();
  const g = await err(() => sim.mates.list({ item: post.id }));
  sim.app.undo(); await tick();
  const b = await err(() => sim.mates.list({ item: post.id }));
  ok(code(g) === 'NOT_FOUND' && Array.isArray(b.ok), `mates.list({ item }): a removed component is NOT_FOUND, after Undo it lists again · ${code(g)} ${code(b)}`);
  // spawned products in a run: a product id is not a component
  sim.run.advance(8); await tick();
  const prod = S.doc.items.find(i => i.spawned);
  if (prod) { const x = await err(() => sim.mates.list({ item: prod.id })), y = await err(() => sim.mates.dof({ item: prod.id }));
    ok(code(x) === code(y), `mates.list and mates.dof agree on a product of the run (spawned) · list ${code(x)} · dof ${code(y)}`); }
  sim.run.reset(); await tick();
}

// ======================================================================= Assembly: mates.list item, sub-assembly, delete + undo; bom / features filters
{
  await sim.assembly.open(); sim.assembly.new({ title: 'C143' }); await tick();
  const [a] = await sim.assembly.insert({ step: BLK, name: 'A' }); const [b] = await sim.assembly.insert({ step: BLK, name: 'B' }); const [c] = await sim.assembly.insert({ step: BLK, name: 'C' });
  await tick();
  sim.assembly.move(b.id, { by: [0, 0, 60] }); sim.assembly.move(c.id, { by: [80, 0, 0] }); await tick();
  const fa = sim.mates.features(a.id, { normal: [0, 0, 1], limit: 1 })[0], fb = sim.mates.features(b.id, { normal: [0, 0, -1], limit: 1 })[0];
  const m = await sim.mates.add({ type: 'coin', refs: [fa.ref, fb.ref] }); await tick();
  const la = sim.mates.list({ item: a.id }), lb = sim.mates.list({ item: b.id }), lc = sim.mates.list({ item: c.id });
  ok(la.length === 1 && lb.length === 1 && lc.length === 0, `Assembly: mates.list({ item }) of a mated, a mated and a free component · ${la.length} ${lb.length} ${lc.length}`);
  // delete a mated component, Undo, Redo
  sim.assembly.remove(b.id); await tick();
  const g = await err(() => sim.mates.list({ item: b.id })), ga = sim.mates.list({ item: a.id });
  sim.app.undo(); await tick();
  const back = await err(() => sim.mates.list({ item: b.id }));
  sim.app.redo(); await tick();
  const again = await err(() => sim.mates.list({ item: b.id }));
  sim.app.undo(); await tick();
  ok(code(g) === 'NOT_FOUND' && ga.length === 0 && Array.isArray(back.ok) && back.ok.length === 1 && code(again) === 'NOT_FOUND', `Assembly: remove B → NOT_FOUND (A has no mate left), Undo → B's mate lists, Redo → NOT_FOUND · ${code(g)} ${ga.length} ${back.ok && back.ok.length} ${code(again)}`);
  // a sub-assembly: its id and the ids of the parts inside it
  const sub = await err(() => sim.assembly.formSubassembly([a.id, b.id], 'SA')); await tick();
  const subs = sim.assembly.subassemblies(), sa = subs[0];
  if (sa) {
    const xs = await err(() => sim.mates.list({ item: sa.id })), xa = await err(() => sim.mates.list({ item: a.id })), ds = await err(() => sim.mates.dof({ item: sa.id }));
    ok(code(xs) === code(ds), `Assembly: a sub-assembly id: mates.list and mates.dof agree · list ${code(xs)} ${xs.message || JSON.stringify(xs.ok || '').slice(0, 40)} · dof ${code(ds)} ${ds.message || ''}`);
    ok(Array.isArray(xa.ok) && xa.ok.length === sim.mates.list().filter(mm => mm.refs.some(r => r.item === a.id)).length, `Assembly: a part inside a sub-assembly lists its mates · ${code(xa)} ${xa.ok && xa.ok.length}`);
    const items = sim.assembly.list().map(i => i.id), nf = [];
    for (const id of items) { const x = await err(() => sim.mates.list({ item: id })); if (!Array.isArray(x.ok)) nf.push(`${id}: ${code(x)}`); }
    ok(!nf.length, `Assembly: every id of assembly.list() is accepted by mates.list({ item }) · ${nf.join(' | ')}`);
  } else ok(false, `formSubassembly gave no sub-assembly · ${code(sub)} ${sub.message || ''}`);
  // the other filters of Assembly
  const bad = [];
  for (const [l, f, c2] of [
    ['bom mode flat', () => sim.assembly.bom({ mode: 'flat' }), 'BAD_ARG'],
    ['features kind face', () => sim.mates.features(c.id, { kind: 'face' }), 'BAD_ARG'],
    ['features entity plane', () => sim.mates.features(c.id, { entity: 'plane' }), 'BAD_ARG'],
    ['features of nope', () => sim.mates.features('nope'), 'NOT_FOUND'],
  ]) { const x = await err(f); if (code(x) !== c2) bad.push(`${l}: ${code(x)}`); }
  ok(!bad.length, `Assembly filters: unknown values refused · ${bad.join(' | ')}`);
  // library.list({ category }) is the one filter that does not refuse: its description (or CONVENTIONS) must say so
  await sim.assembly.close(); await tick();
  const lcat = await err(() => sim.library.list({ category: 'No such category' }));
  const cd = sim.describe('library.list')[0].params.find(p => p.name === 'opts.category').desc;
  const md = fs.readFileSync(new URL('../docs/API.md', import.meta.url), 'utf8'), lf = (md.match(/\*\*List filters\*\*[^\n]*/) || [''])[0];
  ok(code(lcat) === 'BAD_ARG' || /free text|any text|\[\]|empty|none/i.test(cd) || /category/.test(lf), `C111 library.list({ category }) with an unknown category: refused, or documented as free text · gives ${code(lcat)} ${JSON.stringify(lcat.ok)} · desc "${cd}" · CONVENTIONS List filters names no category`);
}

// ======================================================================= C106 every kind's own reported type is accepted
{
  await sim.part.open(); await tick(); await sim.part.new({ name: 'C143' });
  const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [40, 20] }] });
  await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 10 });
  const top = (await sim.part.faces({ normal: [0, 0, 1] }))[0];
  const hole = await sim.part.addFeature({ type: 'hole', face: top.ref, pts: [[30, 10, 10]], dia: 4, end: 'through' });
  await sim.part.addFeature({ type: 'fillet', refs: [(await sim.part.edges({ type: 'line' })).find(e => e.a[0] === 0 && e.a[1] === 0 && e.b[2] === 10).ref], r: 1 });
  await sim.part.addFeature({ type: 'chamfer', refs: [(await sim.part.edges({ type: 'line' })).find(e => e.a[0] === 0 && Math.abs(e.a[1] - 20) < 1e-6 && e.b[2] === 10).ref], d: 1 });
  const skr = await sim.part.addSketch({ plane: 'XZ', entities: [{ type: 'rect', p1: [70, 0], p2: [80, 10] }, { type: 'line', a: [100, -10], b: [100, 30], construction: true }] });
  await sim.part.addFeature({ type: 'revolve', sketch: skr.id, axis: sim.part.sketch(skr.id).entities.find(e => e.construction).id, ang: 90 });
  const sk2 = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [10, 10], r: 3 }] });
  await sim.part.addFeature({ type: 'cut', sketch: sk2.id, end: 'through', both: true });
  const feats = sim.part.get().features.filter(f => f.type !== 'sketch');
  const bad = [];
  for (const f of feats) { const x = await err(() => sim.part.updateFeature(f.id, { type: f.type })); if (code(x) !== 'resolved') bad.push(`${f.name} (${f.type}): ${code(x)} ${x.message || ''}`); }
  const kinds = new Set(feats.map(f => f.type));
  ok(['extrude', 'hole', 'fillet', 'chamfer', 'revolve', 'cut'].every(k => kinds.has(k)) && !bad.length, `C106 updateFeature(id, { type: the type get() reports }) is accepted for every feature (${feats.map(f => f.type).join(', ')}) · ${bad.join(' | ')}`);
  const ex = feats[0], j0 = JSON.stringify(S.part.feats), r0 = sim.app.state().rev, u0 = sim.app.state().undo;
  const odd = [];
  for (const t of ['', ' extrude', 5, true, ['extrude'], { t: 'extrude' }]) { const x = await err(() => sim.part.updateFeature(ex.id, { type: t, d: 11 })); if (code(x) !== 'BAD_ARG') odd.push(`${JSON.stringify(t)}: ${code(x)}`); }
  ok(!odd.length && JSON.stringify(S.part.feats) === j0 && sim.app.state().rev === r0 && sim.app.state().undo === u0 && !S.pe.dlg, `C106 odd patch.type values ('', ' extrude', 5, true, an array, an object) are BAD_ARG and change nothing · ${odd.join(' | ')}`);
  const sx = await err(() => sim.part.updateFeature(sk.id, { type: 'extrude' }));
  ok(code(sx) !== 'resolved' || JSON.stringify(S.part.feats) === j0, `C106 updateFeature on a sketch with type extrude does not turn it into a feature · ${code(sx)} ${sx.message || ''}`);
  await sim.part.close(); await tick();
}
ok(!unhandled.length, `no unhandled rejection · ${unhandled.join(' | ')}`);
H.end();
