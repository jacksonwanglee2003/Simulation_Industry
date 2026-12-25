// Agent C round 6 — the numeric strictness of round 5 did not break legitimate use (no false BAD_ARG):
// - what the API returns goes back in unchanged: line.get → line.update (the sample, every preset, every type's
//   defaults), logic.list → logic.update, mates.get → mates.update, library motions → updateMotion, view.camera →
//   setCamera, run.time → run.events({ since });
// - documents open as Open opens them, also old or hand-edited ones (numbers as strings, an axis position past its
//   travel): app.loadDocument, part.open({ doc }), assembly.open({ doc }), assembly.insert({ part }), library.import,
//   Pack and Go (packAndGo → loadDocument / library.import), library.export → import;
// - the UI fields still read what a user types (comma decimals, clamping) with no error: Properties, Line Logic.
import { asmHarness } from './lib/asm-harness.mjs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const H = await asmHarness({ env: null });
const { ok, w, d } = H, sim = w.sim, S = w.__app.S;
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));

// ======== round trips in Layout
sim.app.setMode('line'); sim.line.loadSample();
{
  const bad = [];
  for (const r of sim.line.list()) { const g = sim.line.get(r.id); const x = await err(() => sim.line.update(r.id, { params: g.params, pos: g.pos, rot: g.rot, name: g.name })); if (x.code) bad.push(`${r.name}: ${x.message}`); }
  ok(!bad.length, `the sample: line.update(id, { params, pos, rot, name } of line.get(id)) is taken for every component · ${bad.join(' | ')}`);
  const pb = [];
  for (const p of sim.line.presets()) { const x = await err(() => sim.line.add({ preset: p.id, params: p.params, pos: [0, 6000, 0] })); if (x.code) pb.push(`${p.id}: ${x.message}`); else sim.line.remove(x.ok.id); }
  for (const t of sim.line.types()) { const params = Object.fromEntries(t.params.filter(q => q.default !== undefined).map(q => [q.key, q.default])); const x = await err(() => sim.line.add({ type: t.type, params, pos: [0, 6000, 0] })); if (x.code) pb.push(`${t.type}: ${x.message}`); else sim.line.remove(x.ok.id); }
  ok(!pb.length, `every preset with its own params, every type with the defaults of sim.line.types(): added · ${pb.join(' | ')}`);
}
{
  const conv = sim.line.list().find(i => i.type === 'conveyor'), eye = sim.line.add({ preset: 'eye', on: conv.id, pos: [200, 0, 0] });
  const rules = [
    sim.logic.add({ name: 'Hold', when: { type: 'sensor', id: eye.id, edge: 'on' }, delay: 0.25, then: [{ do: 'conveyor', id: conv.id, run: false }, { do: 'wait', s: 1.5 }, { do: 'conveyor', id: conv.id, run: true }] }),
    sim.logic.add({ name: 'Tick', enabled: false, when: { type: 'timer', every: 0.05, start: 2 }, then: [{ do: 'wait', s: 0 }] }),
  ];
  const bad = [];
  for (const r of sim.logic.list()) { const x = await err(() => sim.logic.update(r.id, pick(r, ['name', 'enabled', 'when', 'delay', 'then']))); if (x.code) bad.push(`${r.name}: ${x.message}`); }
  ok(!bad.length && rules.every(r => JSON.stringify(sim.logic.get(r.id)) === JSON.stringify(r)), `logic.list() rows go back through logic.update unchanged (when, delay, then, enabled; timer 0.05 and wait 0 included) · ${bad.join(' | ')}`);
  const cam = sim.view.camera();
  const c2 = await err(() => sim.view.setCamera({ position: cam.position, target: cam.target, fov: cam.fov }));
  ok(!c2.code, 'view.camera() goes back through view.setCamera · ' + (c2.message || ''));
  sim.run.advance(1.2); const t = sim.run.time().time;
  const ev = await err(() => sim.run.events({ since: t })), ev0 = await err(() => sim.run.events({ since: 0 }));
  ok(!ev.code && !ev0.code, 'run.events({ since: run.time().time }) and since 0: taken'); sim.run.reset();
}

// ======== documents: Open reads them as files
{
  const doc = sim.app.getDocument();
  const r1 = await err(() => sim.app.loadDocument(doc)), r2 = await err(() => sim.app.loadDocument(JSON.parse(JSON.stringify(doc))));
  ok(!r1.code && !r2.code && sim.line.list().length === doc.items.length, 'app.loadDocument(getDocument()) and of its JSON copy: opened');
  const old = JSON.parse(JSON.stringify(doc));
  const cv = old.items.find(i => i.type === 'conveyor'); cv.p.v = '300'; cv.p.L = '1600';
  old.items.push({ id: 'oldax', type: 'linear', name: 'Old axis', pos: [0, 2500, 0], rot: [0, 0, 0], parent: null, p: { ...sim.line.presets().find(p => p.id === 'linX').params, A: -900, B: '120' } });
  const r3 = await err(() => sim.app.loadDocument(old));
  ok(!r3.code && sim.line.list().some(i => i.name === 'Old axis'), `an old or hand-edited file (speed "300", length "1600", an axis at A −900 past its travel, B "120") opens as Open opens it, no BAD_ARG · ${r3.message || ''}`);
  sim.run.advance(2); const ax = sim.run.equipment().axes.find(a => a.name === 'Old axis');
  ok(ax && Math.abs(ax.position) <= 320 + 1e-6 && sim.run.time().time === 2, `and runs (the old axis stays on its travel: ${ax && ax.position})`); sim.run.reset();
  const okEdit = await err(() => sim.line.update('oldax', { params: { v: 120 } }));
  ok(!okEdit.code, 'a field the call does not give is not checked: line.update(old axis, { params: { v: 120 } }) is taken though its file has A −900 · ' + (okEdit.message || ''));
}
// Pack and Go, library export / import
{
  sim.line.loadSample();
  const pg = await sim.library.packAndGo();
  const a = await err(() => sim.app.loadDocument(pg.file)), b = await err(() => sim.library.import(pg.file, { onConflict: 'both' }));
  ok(!a.code && !b.code, `Pack and Go: packAndGo().file opens with loadDocument and goes into library.import · ${a.message || ''} ${b.message || ''}`);
  const ex = await sim.library.export();
  const c = await err(() => sim.library.import(ex, { onConflict: 'replace' }));
  ok(!c.code, 'library.export() goes back through library.import · ' + (c.message || ''));
  const hand = JSON.parse(JSON.stringify(ex));
  const comp = (hand.components || [])[0];
  if (comp) { const s = JSON.stringify(comp).replace(/"(L|H|W|d|v)":(\d+(\.\d+)?)/, '"$1":"$2"'); hand.components[0] = JSON.parse(s); }
  const e = await err(() => sim.library.import(hand, { onConflict: 'both' }));
  ok(!e.code || e.code !== 'BAD_ARG', `a library file with a number written as a string is read as a file (no BAD_ARG for its content) · ${e.code || 'imported'}`);
}
// Part and Assembly documents
{
  await sim.part.open(); sim.part.new({ name: 'C112 blk' });
  const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [60, 40] }] });
  await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 20 });
  const pd = sim.app.getDocument();
  const hand = JSON.parse(JSON.stringify(pd)); const f = hand.feats.find(x => x.t === 'extrude'); f.d = '25';
  const o1 = await err(() => sim.part.open({ doc: pd })), o2 = await err(() => sim.part.open({ doc: hand }));
  ok(!o1.code && !o2.code && sim.part.get().features.length === 2, `part.open({ doc }) opens the part document, and one with a depth written as a string · ${o1.message || ''} ${o2.message || ''}`);
  const blk = pd;
  await sim.assembly.open(); sim.assembly.new({ title: 'C112 asm' });
  const i1 = await err(() => sim.assembly.insert({ part: blk })), i2 = await err(() => sim.assembly.insert({ part: hand, at: [200, 0, 0] }));
  ok(!i1.code && !i2.code, `assembly.insert({ part }) takes the part document, and the hand-edited one · ${i1.message || ''} ${i2.message || ''}`);
  const ad = sim.app.getDocument();
  const o3 = await err(() => sim.assembly.open({ doc: ad }));
  ok(!o3.code && sim.assembly.list().length === 2, 'assembly.open({ doc: getDocument() }) opens it again · ' + (o3.message || ''));
  const parts = sim.assembly.list();
  const up = sim.mates.features(parts[0].id, { kind: 'plane', normal: [0, 0, 1], limit: 1 })[0], dn = sim.mates.features(parts[1].id, { kind: 'plane', normal: [0, 0, -1], limit: 1 })[0];
  const m = sim.mates.add({ type: 'dist', refs: [dn.ref, up.ref], value: 12.5 });
  const g = sim.mates.get(m.id);
  const mu = await err(() => sim.mates.update(m.id, { values: g.values, align: g.align, flip: g.flip }));
  ok(!mu.code, 'mates.get(id).values / align / flip go back through mates.update · ' + (mu.message || ''));
  const lc = await sim.assembly.saveToLibrary({ name: 'C112 lib', category: 'Test' });
  await sim.library.edit(lc.id);
  const freeP = sim.assembly.list().filter(x => x.type === 'cad').find(p => (sim.mates.dof({ item: p.id })[0] || {}).free?.length);
  const mo = freeP && sim.library.addMotion(freeP.id, { index: 0, settings: { mode: 'recip', A: 0, B: 40, v: 60 } });
  const keys = sim.library.motionFields('linear').map(f => f.key ?? f.k).filter(Boolean);
  const back = mo && await err(() => sim.library.updateMotion(mo.id, pick(mo, keys)));
  ok(mo && back && !back.code, `a motion's settings (${keys.join(', ')}) go back through library.updateMotion · ${back && back.message || ''}`);
  sim.library.close(); if (sim.app.getMode() !== 'line') sim.app.setMode('line');
}

// ======== UI fields: what a user types
sim.line.loadSample();
{
  const conv = S.doc.items.find(i => i.type === 'conveyor');
  w.__app.select(conv.id);
  H.field('p.v', '250,5'); const v1 = S.doc.items.find(i => i.id === conv.id).p.v;
  H.field('p.v', 'abc'); const v2 = S.doc.items.find(i => i.id === conv.id).p.v;
  ok(v1 === 250.5 && v2 === 250.5, `Properties: "250,5" → 250.5, "abc" ignored (kept 250.5), no error · ${v1} ${v2}`);
  d.getElementById('bLogic').click();
  d.getElementById('lAdd').click();
  const r = S.doc.logic[S.doc.logic.length - 1];
  const box = () => d.getElementById('pane').querySelector(`[data-rule="${r.id}"]`);
  const set = (sel, v) => { const el = box().querySelector(sel); el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); return S.doc.logic.find(x => x.id === r.id); };
  box().querySelector('[data-laadd]').click();
  let rr = set('[data-la=s][data-ai="1"]', '1,5');
  const s1 = rr.then[1].s;
  rr = set('[data-lr=delay]', '0,25');
  const dl = rr.delay;
  rr = set('[data-lw=type]', 'timer'); rr = set('[data-lw=every]', '0,01');
  const ev = rr.when.every;
  ok(s1 === 1.5 && dl === 0.25 && ev >= 0.05 && H.errs.length === 0, `Line Logic fields: wait "1,5" → 1.5, delay "0,25" → 0.25, timer every "0,01" → ${ev} (kept at the 0.05 minimum, no error)`);
  d.getElementById('lClose').click();
}

ok(!unhandled.length, 'no unhandled rejections ' + unhandled.join(' | '));
H.end();
