// Agent C round 7 — C73 / C75 / C76 / C77 verified with variations:
// - C73: every typed yes / no param of describe() (positional and options fields, every namespace) refuses
//   'true', 'false', 1, 0 with BAD_ARG "… must be true or false" and changes nothing; the untyped yes / no fields:
//   every feature kind × every yes / no field (addFeature and updateFeature), entity construction (addSketch,
//   sketchAdd, every entity type), Line Logic then[].run, measure { item, origin } (C78);
// - C75: linear axis travel after an L / Lc-only patch (linX, linZ, cyl), growing and shrinking, both together,
//   get → update round trips, components of old / hand-edited files (C79, C80);
// - C76: assembly.insert opts.name for a part, a one-body STEP, a multi-body STEP (the rigid sub-assembly), an
//   .asm.json, the current part, a copy (source); extensions in other cases; a name that is only an extension;
// - C77: assembly.pattern spacing / angle / count and mates.features limit at the ends of their ranges.
import { asmHarness } from './lib/asm-harness.mjs';
import fs from 'fs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const H = await asmHarness({ env: null });
const { ok, w } = H, sim = w.sim, S = w.__app.S;
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
const BLK = fs.readFileSync('test/fixtures/block.step', 'utf8'), GBX = fs.readFileSync('test/fixtures/gearbox.step', 'utf8');
const changes = []; sim.app.on('change', e => changes.push(e.rev));
const settle = () => H.until(() => !S.pe || !S.pe.busy, 120000);

// ======== C73: every typed yes / no param of describe()
{
  const DUMMY = { string: 'x', number: 1, object: {}, array: [], 'number[3]': [0, 0, 0], 'string[]': [], 'object[]': [], function: () => { }, any: 1, boolean: true, 'string|object': 'x' };
  const dummy = t => t in DUMMY ? DUMMY[t] : DUMMY[t.split('|')[0]];
  const cases = [];
  for (const f of sim.describe()) for (const p of f.params) if (p.type === 'boolean') cases.push([f, p]);
  const bad = [], fnOf = name => name.slice(4).split('.').reduce((o, k) => o[k], sim);
  for (const [f, target] of cases) {
    const pos = f.params.filter(p => !p.name.includes('.'));
    for (const v of ['true', 'false', 1, 0, 'yes']) {
      const args = pos.map(p => {
        const subs = f.params.filter(q => q.name.startsWith(p.name + '.'));
        if (p.name === target.name) return v;
        if (subs.length && (target.name.startsWith(p.name + '.') || p.required)) {
          const o = {};
          for (const q of subs) { const k = q.name.slice(p.name.length + 1); if (q.name === target.name) o[k] = v; else if (q.required) o[k] = dummy(q.type); }
          return o;
        }
        return p.required ? dummy(p.type) : undefined;
      });
      while (args.length && args[args.length - 1] === undefined) args.pop();
      const rev0 = sim.app.state().rev, n0 = changes.length;
      const r = await err(() => fnOf(f.name)(...args));
      await H.sleep(0);
      if (r.code !== 'BAD_ARG' || !r.message.includes(`${target.name} must be true or false, got ${typeof v === 'string' ? JSON.stringify(v) : v}`) || sim.app.state().rev !== rev0 || changes.length !== n0)
        bad.push(`${f.name} ${target.name}=${JSON.stringify(v)}: ${r.code || 'taken'} ${(r.message || '').slice(0, 90)}`);
    }
  }
  ok(cases.length >= 40 && !bad.length, `every typed yes / no param of describe() (${cases.length} in ${new Set(cases.map(c => c[0].name)).size} functions) refuses 'true', 'false', 1, 0, 'yes': BAD_ARG "… must be true or false, got …", rev kept, no 'change' · ${bad.slice(0, 6).join(' | ')}`);
}

// ======== C73: the untyped yes / no fields of Part features and sketch entities
await sim.part.open(); sim.part.new({ name: 'C114' });
const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [60, 40] }, { type: 'line', a: [-20, 0], b: [-20, 40], construction: true }] });
const ex = await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 10 });
const sk2 = await sim.part.addSketch({ plane: 'XZ', entities: [{ type: 'circle', c: [30, 5], r: 3 }] });
const rv = await sim.part.addFeature({ type: 'cut', sketch: sk2.id, end: 'through', both: true });
await settle();
{
  const axisId = sim.part.sketch(sk.id).entities.find(e => e.construction).id;
  // every feature kind with its yes / no fields, the other options valid
  const KINDS = {
    extrude: [{ sketch: sk.id, d: 5 }, ['flip', 'both']], cut: [{ sketch: sk2.id, d: 5 }, ['flip', 'both']],
    revolve: [{ sketch: sk.id, axis: axisId, ang: 90 }, ['flip', 'mid']], rcut: [{ sketch: sk.id, axis: axisId, ang: 90 }, ['flip', 'mid']],
    lpattern: [{ feats: [rv.id], dir: 'X', n: 2, d: 10, dir2: 'Y', n2: 2, d2: 10 }, ['flip', 'flip2']], cpattern: [{ feats: [rv.id], axis: 'Z', n: 2 }, ['equal']],
  };
  const bad = [], n0 = sim.part.get().features.length;
  changes.length = 0; const rev0 = sim.app.state().rev;
  for (const [kind, [base, fields]] of Object.entries(KINDS)) for (const k of fields) for (const v of ['false', 'true', 0, 1, 'no', {}, []]) {
    const r = await err(() => sim.part.addFeature({ type: kind, ...base, [k]: v }));
    if (r.code !== 'BAD_ARG' || !r.message.includes(`opts.${k} must be true or false`)) bad.push(`${kind}.${k}=${JSON.stringify(v)}: ${r.code || 'taken'} ${(r.message || '').slice(0, 80)}`);
  }
  for (const [id, fields] of [[ex.id, ['flip', 'both']], [rv.id, ['flip', 'both']]]) for (const k of fields) for (const v of ['false', 1]) {
    const r = await err(() => sim.part.updateFeature(id, { [k]: v }));
    if (r.code !== 'BAD_ARG' || !r.message.includes(`patch.${k} must be true or false`)) bad.push(`update ${id}.${k}=${JSON.stringify(v)}: ${r.code || 'taken'}`);
  }
  await settle(); await H.sleep(10);
  ok(!bad.length && sim.part.get().features.length === n0 && sim.app.state().rev === rev0 && !changes.length, `every yes / no field of every feature kind (extrude, cut, revolve, rcut, lpattern, cpattern) refuses 'false', 'true', 0, 1, 'no', {}, [] (addFeature and updateFeature): BAD_ARG, nothing added, rev kept, no 'change' · ${bad.slice(0, 6).join(' | ')}`);
  // and true / false / null are taken where the geometry allows them
  const taken = [];
  for (const [kind, k, v] of [['extrude', 'flip', true], ['extrude', 'both', false], ['revolve', 'mid', true], ['cpattern', 'equal', true], ['lpattern', 'flip2', false]]) {
    const r = await err(() => sim.part.addFeature({ type: kind, ...KINDS[kind][0], [k]: v }));
    taken.push(`${kind}.${k}=${v}: ${r.code || 'ok'}${r.code ? ' ' + r.message : ''}`);
    if (!r.code) await sim.part.removeFeature(r.ok.id);
  }
  ok(taken.every(t => / ok$/.test(t)), `true / false taken: ${taken.join(', ')}`);
  const u = await err(() => sim.part.updateFeature(rv.id, { both: null, flip: null }));
  ok(!u.code && S.part.feats.find(f => f.id === rv.id).both === true, `updateFeature with both null / flip null: left as they were (both stays true) · ${u.code || 'ok'}`);
  // construction on every entity type, through addSketch and sketchAdd
  const ENTS = [{ type: 'line', a: [0, 0], b: [5, 5] }, { type: 'rect', p1: [0, 0], p2: [5, 5] }, { type: 'circle', c: [0, 0], r: 2 }, { type: 'arc', c: [0, 0], r: 3, start: 0, end: 90 }, { type: 'arc', p1: [0, 0], p2: [10, 0], mid: [5, 3] }, { type: 'point', p: [1, 1] }, { type: 'slot', p1: [0, 0], p2: [10, 0], width: 2 }];
  const bad2 = [];
  const open = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'point', p: [200, 200] }], keepOpen: true });
  const ents0 = sim.part.sketch().entities.length;
  for (const e of ENTS) for (const v of ['false', 0, 1, 'true']) {
    const a = await err(() => sim.part.addSketch({ plane: 'YZ', entities: [{ type: 'circle', c: [0, 0], r: 1 }, { ...e, construction: v }] }));
    const b = await err(() => sim.part.sketchAdd([{ type: 'circle', c: [300, 0], r: 1 }, { ...e, construction: v }]));
    for (const [via, r, nm] of [['addSketch', a, 'entities[1].construction'], ['sketchAdd', b, 'entities[1].construction']]) if (r.code !== 'BAD_ARG' || !r.message.includes(`${nm} must be true or false`)) bad2.push(`${via} ${e.type} ${JSON.stringify(v)}: ${r.code || 'taken'}`);
  }
  ok(!bad2.length && sim.part.sketch().entities.length === ents0 && sim.app.state().sketch === open.id, `construction on every entity type (line, rect, circle, both arc forms, point, slot), as the 2nd entity: 'false', 0, 1, 'true' BAD_ARG in addSketch and sketchAdd, the first entity taken back too, the open sketch kept · ${bad2.slice(0, 5).join(' | ')}`);
  const made = sim.part.sketchAdd(ENTS.map((e, i) => ({ ...e, ...(i % 2 ? { construction: true } : { construction: false }) })));
  const ents = sim.part.sketch().entities, byId = id => ents.find(e => e.id === id);
  const typeIdx = made.map(m => m.id);
  ok(made.length >= ENTS.length && typeIdx.some(id => byId(id).construction) && typeIdx.some(id => !byId(id).construction), `construction true / false taken on the same entity types (${made.length} entities)`);
  await sim.part.exitSketch();
}

// ======== C78: measure { item, origin } is a yes / no field too
sim.part.close(); if (sim.app.getMode() !== 'line') sim.app.setMode('line');
{
  const [a, b] = sim.line.list();
  const res = {};
  for (const v of [true, false, 'false', 'no', 0, 1]) { const r = await err(() => sim.measure.between({ a: { item: a.id, origin: v, face: 'top' }, b: { item: b.id, origin: true } })); res[JSON.stringify(v)] = r.code || r.ok.a.kind; }
  ok(res.true === 'origin' && res.false === 'plane', `measure { item, origin: true } measures the origin, origin: false the face given (${res.true}, ${res.false})`);
  ok(['"false"', '"no"', '0', '1'].every(k => res[k] === 'BAD_ARG'), `C78 measure { item, origin: 'false' / 'no' / 0 / 1 }: BAD_ARG "origin must be true or false", as every other yes / no field (C73); now 'false' and 'no' measure the origin and 0 the face · ${JSON.stringify(res)}`);
}

// ======== C75: travel after L / Lc-only patches, round trips, old files
{
  sim.app.new({ title: 'C114 travel' });
  const bad = [];
  const lim = p => (p.L - p.Lc) / 2;
  for (const preset of ['linX', 'linZ', 'cyl']) {
    const p0 = sim.line.presets().find(p => p.id === preset).params;
    const L0 = p0.L, Lc0 = p0.Lc, t0 = lim(p0);
    const ax = sim.line.add({ preset, pos: [0, 0, 0], params: { A: -t0, B: t0 } });
    const tries = [
      ['L −2 alone (A, B at the ends)', { L: L0 - 2 }, 'BAD_ARG'],
      ['Lc +2 alone', { Lc: Lc0 + 2 }, 'BAD_ARG'],
      ['L −1, Lc −1 together (travel the same)', { L: L0 - 1, Lc: Lc0 - 1 }, 'ok'],
      ['L +100 alone (longer travel)', { L: L0 + 100 }, 'ok'],
      ['L back, A and B on it', { L: L0, A: -t0, B: t0 }, 'ok'],
      ['L −40 with A, B on the new travel', { L: L0 - 40, A: -(t0 - 20), B: t0 - 20 }, 'ok'],
      ['L back alone', { L: L0 }, 'ok'],
      ['Lc +40 alone with A, B then at the ends', { Lc: Lc0 + 40 }, 'ok'],
      ['Lc +42 alone (1 mm past)', { Lc: Lc0 + 42 }, 'BAD_ARG'],
      ['L −2 alone again', { L: L0 - 2 }, 'BAD_ARG'],
      ['the same L as now', null, 'ok'],
      ['a round trip of get().params', 'rt', 'ok'],
    ];
    for (const [n, patch, want] of tries) {
      const before = JSON.stringify(sim.line.get(ax.id).params);
      const pp = patch === null ? { L: sim.line.get(ax.id).params.L } : patch === 'rt' ? sim.line.get(ax.id).params : patch;
      const r = await err(() => sim.line.update(ax.id, { params: pp }));
      const got = r.code || 'ok';
      if (got !== want) bad.push(`${preset} ${n}: ${got} ${(r.message || '').slice(0, 120)}`);
      if (got === 'BAD_ARG' && (JSON.stringify(sim.line.get(ax.id).params) !== before || !/params\.[AB] /.test(r.message) || !/L|Lc/.test(r.message))) bad.push(`${preset} ${n}: changed something or the message does not name A / B and L / Lc`);
      const q = sim.line.get(ax.id).params;
      if (Math.abs(q.A) > lim(q) + 1e-9 || Math.abs(q.B) > lim(q) + 1e-9) bad.push(`${preset} ${n}: left past the travel (A ${q.A}, B ${q.B}, ±${lim(q)})`);
    }
    // the message of an L-only refusal names the L change and the field to give
    const m = await err(() => sim.line.update(ax.id, { params: { L: q0(ax.id).L - 2 } }));
    if (m.code !== 'BAD_ARG' || !/L \d+ would leave it past the travel; give [AB] on the new travel/.test(m.message)) bad.push(`${preset} short L message: ${m.message}`);
    // undo of an accepted L change brings the old travel back with A / B still on it
    sim.line.update(ax.id, { params: { L: q0(ax.id).L + 50 } }); sim.app.undo();
    const q = q0(ax.id); if (Math.abs(q.A) > lim(q) + 1e-9) bad.push(`${preset} undo left A past`);
  }
  function q0(id) { return sim.line.get(id).params; }
  ok(!bad.length, `C75 linX, linZ, cyl from the ends of the travel: L or Lc alone that shortens it BAD_ARG (naming A / B and the change, nothing changed), together keeping it taken, longer taken, A / B on the new travel in the same patch taken, the same L and a get → update round trip taken, never left past it; undo keeps it on the travel · ${bad.slice(0, 5).join(' | ')}`);
}
{
  // old / hand-edited files
  const doc = sim.app.getDocument();
  const old = JSON.parse(JSON.stringify(doc));
  old.items.push({ id: 'oldax', type: 'linear', name: 'Old axis', pos: [0, 2500, 0], rot: [0, 0, 0], parent: null, p: { ...sim.line.presets().find(p => p.id === 'linX').params, A: -900 } });
  old.items.push({ id: 'oldcv', type: 'conveyor', name: 'Old conveyor', pos: [0, -2500, 0], rot: [0, 0, 0], parent: null, p: { ...sim.line.presets().find(p => p.id === 'conv').params, v: '300' } });
  ok(!(await err(() => sim.app.loadDocument(old))).code, 'an old file with an axis at A −900 (past its travel) and a conveyor at v "300" opens');
  const res = {};
  for (const [n, patch] of [['v', { v: 120 }], ['round trip', sim.line.get('oldax').params], ['L unchanged', { L: 800 }], ['B only, on the travel', { B: 100 }], ['A on the travel', { A: -100 }]]) { const u0 = sim.app.state().undo, r = await err(() => sim.line.update('oldax', { params: patch })); res[n] = r.code ? `${r.code}: ${r.message.replace(/^.*?got /, 'got ')}` : 'ok'; if (!r.code && n !== 'A on the travel' && sim.app.state().undo > u0) sim.app.undo(); }
  ok(res.v === 'ok' && res['A on the travel'] === 'ok', `old axis: another field taken, A brought onto the travel taken · ${JSON.stringify(res)}`);
  ok(res['round trip'] === 'ok' && res['L unchanged'] === 'ok' && res['B only, on the travel'] === 'ok', `C79 old axis (A −900 in its file): a call that changes none of A / B / L / Lc, or only B onto the travel, is not checked against A (line.js: "A call that changes none of them (another field, a component of an old file) is not checked"); now a get → update round trip, L given unchanged, and B 100 are BAD_ARG on A, and the B-only message reads "it is -900 now:  would leave it past the travel" · ${JSON.stringify(res)}`);
  const g = sim.line.get('oldcv').params, rt = await err(() => sim.line.update('oldcv', { params: g }));
  ok(typeof g.v === 'number' && !rt.code, `C80 a conveyor whose old file has v "300": line.get gives v as a number and a get → update round trip is taken (line.get gives ${JSON.stringify(g.v)}, round trip ${rt.code || 'ok'} ${rt.message || ''})`);
}

// ======== C76: assembly.insert opts.name
await sim.assembly.open(); sim.assembly.new({ title: 'C114 asm' });
{
  const names = {};
  const put = async (label, o) => { const r = await err(() => sim.assembly.insert(o)); names[label] = r.code ? r.code : r.ok.map(c => c.name).join('+'); return r.ok || []; };
  const [p] = await put('step plate.step', { step: BLK, name: 'plate.step' });
  await put('step PLATE2.STP', { step: BLK, name: 'PLATE2.STP' });
  await put('step Plate3.Step', { step: BLK, name: 'Plate3.Step' });
  await put('step no name', { step: BLK });
  await put('step a.step.step', { step: BLK, name: 'a.step.step' });
  await put('step plate.part.json', { step: BLK, name: 'plate.part.json' });
  const pd = (await (async () => { await sim.part.open(); sim.part.new({ name: 'Bracket' }); const s = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [30, 20] }] }); await sim.part.addFeature({ type: 'extrude', sketch: s.id, d: 5 }); await settle(); const doc = sim.app.getDocument(); sim.part.close(); return doc; })());
  if (sim.app.getMode() !== 'assembly') await sim.assembly.open();
  await put('part brk.part.json', { part: pd, name: 'brk.part.json' });
  await put('part BRK2.PART.JSON', { part: pd, name: 'BRK2.PART.JSON' });
  await put('part no name', { part: pd });
  await put('source copy.step', { source: p.source, name: 'copy.step' });
  await put('gearbox Box.step', { step: GBX, name: 'Box.step' });
  const subs = sim.assembly.list().filter(c => c.subassembly);
  const asmDoc = sim.app.getDocument();
  sim.assembly.new({ title: 'C114 asm 2' });
  const [seed] = await sim.assembly.insert({ step: BLK, name: 'seed' });
  await put('assembly cell.asm.json', { assembly: asmDoc, name: 'cell.asm.json' });
  ok(names['step plate.step'] === 'plate' && names['step PLATE2.STP'] === 'PLATE2' && names['step Plate3.Step'] === 'Plate3' && names['step a.step.step'] === 'a.step', `a one-body STEP: the extension dropped in any case, only the last one · ${JSON.stringify(names)}`);
  ok(names['part brk.part.json'] === 'brk' && names['part BRK2.PART.JSON'] === 'BRK2' && names['part no name'] === 'Bracket' && names['source copy.step'] === 'copy', `a part (.part.json dropped in any case; left out: the part's name) and a copy by source`);
  ok(/Box/.test(JSON.stringify(sim.app.getDocument().subs || '')) || subs.some(c => /Box/.test(JSON.stringify(c.subassembly))) || /Box/.test(names['gearbox Box.step']), `a multi-body STEP with name 'Box.step': the rigid sub-assembly is Box (${names['gearbox Box.step'].slice(0, 80)}; subs ${JSON.stringify(subs.slice(0, 1).map(c => c.subassembly))})`);
  ok(/cell/.test(JSON.stringify(sim.assembly.list().filter(c => c.id !== seed.id).map(c => c.subassembly))) || /cell/.test(names['assembly cell.asm.json']), `an .asm.json into an assembly with components, name 'cell.asm.json': the sub-assembly is cell · ${names['assembly cell.asm.json'].slice(0, 80)}`);
  const blank = await err(() => sim.assembly.insert({ step: BLK, name: '.step' }));
  ok(blank.code === 'BAD_ARG' || (blank.ok && blank.ok[0].name && blank.ok[0].name.trim()), `a name that is only an extension ('.step'): BAD_ARG or a default name, never a blank component (${blank.code || blank.ok[0].name})`);
}

// ======== C77: ranges at their ends
{
  sim.assembly.new({ title: 'C114 ranges' });
  const [p] = await sim.assembly.insert({ step: BLK, name: 'P' });
  const edge = sim.mates.features(p.id, { entity: 'edge', limit: 1 })[0];
  const axis = sim.mates.features(p.id, { kind: 'axis', limit: 1 })[0] || edge;
  const res = {};
  const tryPat = async (label, o) => { const n0 = sim.assembly.list().length; const r = await err(() => sim.assembly.pattern({ ids: [p.id], ...o })); res[label] = r.code || `ok+${sim.assembly.list().length - n0}`; if (!r.code) sim.app.undo(); };
  await tryPat('spacing 0', { type: 'linear', ref: edge.ref, count: 2, spacing: 0 });
  await tryPat('spacing -0', { type: 'linear', ref: edge.ref, count: 2, spacing: -0 });
  await tryPat('spacing 1e-6', { type: 'linear', ref: edge.ref, count: 2, spacing: 1e-6 });
  await tryPat('spacing -50', { type: 'linear', ref: edge.ref, count: 2, spacing: -50 });
  await tryPat('spacing 50 reverse', { type: 'linear', ref: edge.ref, count: 2, spacing: 50, reverse: true });
  await tryPat('angle 360', { type: 'circular', ref: axis.ref, count: 2, equal: false, angle: 360 });
  await tryPat('angle 360.0001', { type: 'circular', ref: axis.ref, count: 2, equal: false, angle: 360.0001 });
  await tryPat('angle 1e-6', { type: 'circular', ref: axis.ref, count: 2, equal: false, angle: 1e-6 });
  await tryPat('angle 90', { type: 'circular', ref: axis.ref, count: 2, equal: false, angle: 90 });
  await tryPat('angle "90"', { type: 'circular', ref: axis.ref, count: 2, equal: false, angle: '90' });
  await tryPat('count 1', { type: 'linear', ref: edge.ref, count: 1, spacing: 50 });
  await tryPat('count 2.5', { type: 'linear', ref: edge.ref, count: 2.5, spacing: 50 });
  await tryPat('count 101', { type: 'linear', ref: edge.ref, count: 101, spacing: 50 });
  ok(['spacing 0', 'spacing -0', 'spacing -50', 'angle 360.0001', 'angle "90"', 'count 1', 'count 2.5', 'count 101'].every(k => res[k] === 'BAD_ARG'), `pattern out of range: spacing 0 / −0 / −50, angle 360.0001, angle "90", count 1 / 2.5 / 101 BAD_ARG · ${JSON.stringify(res)}`);
  ok(['spacing 1e-6', 'spacing 50 reverse', 'angle 360', 'angle 90'].every(k => /^ok|REFUSED/.test(res[k])) && res['spacing 50 reverse'] === 'ok+1' && res['angle 90'] === 'ok+1', `in range: spacing 1e-6 (checked, then the app's own say), spacing 50 reverse, angle 360 and 90 pass the check · ${JSON.stringify(res)}`);
  const all = sim.mates.features(p.id).length, lim = {};
  for (const v of [1, all, all + 5, 1e9, 0, 0.5, 1.0000001, -1, '2', Infinity]) { const r = await err(() => sim.mates.features(p.id, { limit: v })); lim[String(v)] = r.code || r.ok.length; }
  ok(lim['1'] === 1 && lim[String(all)] === all && lim[String(all + 5)] === all && lim['1000000000'] === all, `mates.features limit 1, all, all + 5, 1e9: 1, ${all}, ${all}, ${all} · ${JSON.stringify(lim)}`);
  ok(['0', '0.5', '1.0000001', '-1', '2', 'Infinity'].every(k => lim[k] === 'BAD_ARG'), `limit 0, 0.5, 1.0000001, −1, '2', Infinity: BAD_ARG · ${JSON.stringify(lim)}`);
}

ok(!unhandled.length, 'no unhandled rejections ' + unhandled.join(' | '));
H.end();
