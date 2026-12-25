// Agent B round 5 — the fixes of C62–C71 beyond C's own checks (ui105, ui106):
// - numbers: a numeric string or a non-finite number anywhere in the arguments (a parameter, a pose, a sketch entity,
//   a rule, a mate value, a feature size) is BAD_ARG with "must be a finite number, got …"; out of range is BAD_ARG;
// - names: every optional name (savePosition, library.duplicate, addFeature, addSketch, loadDocument opts.name) is
//   trimmed, blank is BAD_ARG, left out gives the default; keys (sim.describe, sim.view.set) are not names;
// - a failed call keeps rev and fires no 'change' (line.update, logic.add, part calls);
// - a linear axis: A / B past ±(L − Lc)/2 refused (add and update, against the L / Lc of the same patch), the panel
//   still clamps; the presets' summaries;
// - the Help API topic's text has every parameter row and example of describe().
import { asmHarness } from './lib/asm-harness.mjs';

const H = await asmHarness({ env: null });
const { ok, w } = H, sim = w.sim;
const err = async fn => { try { await fn(); return null; } catch (e) { return e; } };
const finiteMsg = x => x && x.code === 'BAD_ARG' && /must be (a finite number|a whole number|number\[3\])/.test(x.message) && /got /.test(x.message);

// ======== numbers in the line
sim.app.setMode('line'); sim.app.new({ title: 'B r5' });
const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0] });
{
  const cases = {
    'params.v "300"': () => sim.line.update(conv.id, { params: { v: '300' } }),
    'params.v Infinity': () => sim.line.update(conv.id, { params: { v: Infinity } }),
    'pos [NaN, 0, 0]': () => sim.line.update(conv.id, { pos: [NaN, 0, 0] }),
    'add params.L -Infinity': () => sim.line.add({ preset: 'conv', params: { L: -Infinity } }),
    'run.advance("1")': () => sim.run.advance('1'),
    'logic wait "1"': () => sim.logic.add({ when: { type: 'start' }, then: [{ do: 'wait', s: '1' }] }),
    'logic timer every "2"': () => sim.logic.add({ when: { type: 'timer', every: '2' }, then: [{ do: 'wait', s: 1 }] }),
    'logic.update wait Infinity': async () => { const r = sim.logic.add({ when: { type: 'start' }, then: [{ do: 'wait', s: 1 }] }); try { return sim.logic.update(r.id, { then: [{ do: 'wait', s: Infinity }] }); } finally { sim.logic.remove(r.id); } },
  };
  const got = {};
  for (const [n, f] of Object.entries(cases)) { const x = await err(f); got[n] = finiteMsg(x) ? 'BAD_ARG' : x ? `${x.code} ${x.message}` : 'taken'; }
  ok(Object.values(got).every(v => v === 'BAD_ARG'), 'numeric strings and non-finite numbers in the line, a run, a rule: BAD_ARG "must be a finite number, got …" · ' + JSON.stringify(got));
  const x = await err(() => sim.logic.add({ when: { type: 'timer', every: 0.01 }, then: [{ do: 'wait', s: 1 }] }));
  ok(x && x.code === 'BAD_ARG' && /when\.every/.test(x.message) && /0\.05/.test(x.message), 'a timer under 0.05 s: BAD_ARG naming when.every and 0.05 · ' + (x && x.message));
  const r = sim.logic.add({ when: { type: 'timer', every: 2, start: 0.5 }, then: [{ do: 'wait', s: 0 }] });
  ok(r.when.every === 2 && r.when.start === 0.5 && r.then[0].s === 0, 'good numbers are kept as given (every 2, start 0.5, wait 0)');
  sim.logic.remove(r.id);
}

// ======== a failed call keeps rev and fires no 'change'
await H.sleep(20); // the 'change' of the rules added and removed above comes first
{
  const changes = []; const off = sim.app.on('change', e => changes.push(e));
  const s0 = JSON.stringify(sim.app.state());
  for (const f of [() => sim.line.update(conv.id, { params: { L: -5 } }), () => sim.line.update(conv.id, { name: '  ' }), () => sim.logic.add({ when: { type: 'start' }, then: [] }), () => sim.line.add({ preset: 'nope' }), () => sim.mates.add({ type: 'coin', refs: [{ item: conv.id, face: 'top' }, { item: conv.id, face: 'top' }] })]) await err(f);
  await H.sleep(20); off();
  ok(JSON.stringify(sim.app.state()) === s0 && !changes.length, `failed calls in Layout (bad parameter, blank name, empty rule, unknown preset, a mate on one face twice): state and rev unchanged, no 'change' · ${changes.length} change events`);
  const r0 = sim.app.state().rev; sim.line.update(conv.id, { params: { v: 180 } }); await H.sleep(20);
  ok(sim.app.state().rev > r0, 'a call that does change the line still steps rev');
}

// ======== linear axis: A / B on the travel
{
  const ax = sim.line.add({ preset: 'linX', pos: [0, 900, 0] });
  const a = await err(() => sim.line.update(ax.id, { params: { A: -321 } }));
  ok(a && a.code === 'BAD_ARG' && /±320 mm/.test(a.message) && /L − Lc/.test(a.message), 'linX: A −321 (past ±320) is BAD_ARG naming ±320 mm and (L − Lc)/2 · ' + (a && a.message));
  ok(sim.line.update(ax.id, { params: { A: -320, B: 320 } }).params.A === -320, 'A −320 / B 320 (the ends of the travel) are taken');
  ok(sim.line.update(ax.id, { params: { L: 1000, B: 400 } }).params.B === 400, 'B 400 with L 1000 in the same patch (travel ±420) is taken');
  const b = await err(() => sim.line.add({ preset: 'cyl', params: { B: 120 } }));
  ok(b && b.code === 'BAD_ARG' && /±100 mm/.test(b.message), 'cyl added with B 120 (travel ±100): BAD_ARG · ' + (b && b.message));
  const pre = Object.fromEntries(sim.line.presets().filter(p => p.type === 'linear').map(p => [p.id, p]));
  ok(Object.values(pre).every(p => parseFloat(p.summary) === Math.abs(p.params.B - p.params.A) && p.summary.includes(`${p.params.L - p.params.Lc} mm max`)), 'the linear presets: "N mm stroke (A ↔ B), M mm max" with N = |B − A| and M = L − Lc · ' + Object.values(pre).map(p => p.summary).join(' | '));
  const t = sim.line.types().find(x => x.type === 'linear').params.filter(p => p.key === 'A' || p.key === 'B');
  ok(t.every(p => /\(L − Lc\)\/2/.test(p.hint || '')), 'the type table documents the limit of A and B (hint)');
}

// ======== names
sim.app.new({ title: 'names' });
{
  const blank = {};
  const tryB = async (k, f) => { const x = await err(f); blank[k] = x ? x.code : 'taken'; };
  await tryB('describe("")', () => sim.describe(''));
  ok(blank['describe("")'] === 'NOT_FOUND', 'sim.describe("") stays NOT_FOUND (a key, not a name)');
  ok(sim.view.set('top').position.length === 3, "sim.view.set('top') is a key and still works");
  await sim.part.open(); sim.part.new({ name: 'Names' });
  await tryB('addSketch name', () => sim.part.addSketch({ plane: 'XY', name: ' ', entities: [{ type: 'rect', p1: [0, 0], p2: [40, 30] }] }));
  const sk = await sim.part.addSketch({ plane: 'XY', name: '  Base  ', entities: [{ type: 'rect', p1: [0, 0], p2: [40, 30] }] });
  await tryB('addFeature name', () => sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 5, name: '\t' }));
  const f = await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 5, name: ' Boss ' });
  await tryB('updateFeature name', () => sim.part.updateFeature(f.id, { name: ' ' }));
  const blk = sim.app.getDocument();
  sim.app.setMode('line');
  await tryB('loadDocument opts.name', () => sim.app.loadDocument({ items: [] }, { name: '  ' }));
  await sim.assembly.open(); sim.assembly.new({ title: 'Pos' });
  await sim.assembly.insert({ part: blk, name: 'P1' });
  await tryB('savePosition', () => sim.assembly.savePosition('  '));
  const pos = sim.assembly.savePosition(' Home ');
  const lib = sim.library.list()[0];
  await tryB('library.duplicate', () => sim.library.duplicate(lib.id, '  '));
  const dup = sim.library.duplicate(lib.id, '  Copy B5  ');
  ok(['addSketch name', 'addFeature name', 'updateFeature name', 'loadDocument opts.name', 'savePosition', 'library.duplicate'].every(k => blank[k] === 'BAD_ARG'), 'blank names: addSketch, addFeature, updateFeature, loadDocument opts.name, savePosition, library.duplicate → BAD_ARG · ' + JSON.stringify(blank));
  ok(sk.name === 'Base' && f.name === 'Boss' && pos.name === 'Home' && dup.name === 'Copy B5', `padded names are trimmed: sketch ${JSON.stringify(sk.name)}, feature ${JSON.stringify(f.name)}, position ${JSON.stringify(pos.name)}, copy ${JSON.stringify(dup.name)}`);
  const p2 = sim.assembly.savePosition(), d2 = sim.library.duplicate(lib.id);
  ok(p2.name && d2.name && p2.name.trim() === p2.name, `left out, the default name is used (position ${JSON.stringify(p2.name)}, copy ${JSON.stringify(d2.name)})`);
  sim.library.remove(dup.id); sim.library.remove(d2.id);
  sim.app.setMode('line');
}

// ======== Part: numbers and ranges, and rev on a failed Part call
await sim.part.open(); sim.part.new({ name: 'Ranges' });
{
  const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [40, 30] }], keepOpen: true });
  const got = {};
  const tryC = async (k, f) => { const x = await err(f); got[k] = x ? (x.code === 'BAD_ARG' && /got /.test(x.message) ? 'BAD_ARG' : `${x.code} ${x.message}`) : 'taken'; };
  await tryC('point p ["1", 2]', () => sim.part.sketchAdd([{ type: 'point', p: ['1', 2] }]));
  await tryC('slot width "4"', () => sim.part.sketchAdd([{ type: 'slot', p1: [0, 0], p2: [10, 0], width: '4' }]));
  await tryC('arc end -Infinity', () => sim.part.sketchAdd([{ type: 'arc', c: [0, 0], r: 3, start: 0, end: -Infinity }]));
  const [c] = sim.part.sketchAdd([{ type: 'circle', c: [10, 10], r: 3 }]);
  await tryC('radius 0', () => sim.part.sketchRelate({ type: 'radius', refs: [c.id], value: 0 }));
  await tryC('angle 180', () => sim.part.sketchRelate({ type: 'angle', refs: ['L1', 'L2'], value: 180 }));
  const d = sim.part.sketchRelate({ type: 'radius', refs: [c.id], value: 3 });
  await tryC('setDimension -1', () => sim.part.setDimension(d.id, -1));
  ok(sim.part.sketchRelate({ type: 'dx', refs: [c.id + '.c', 'O'], value: -10 }) && true, 'dx takes a signed value (−10)');
  await sim.part.exitSketch();
  for (const [k, o] of Object.entries({ 'extrude d "5"': { type: 'extrude', sketch: sk.id, d: '5' }, 'revolve ang 400': { type: 'revolve', sketch: sk.id, axis: 'H', ang: 400 }, 'lpattern n 0': { type: 'lpattern', feats: [], n: 0, d: 10 }, 'cpattern n 2.5': { type: 'cpattern', feats: [], n: 2.5 }, 'hole dia -3': { type: 'hole', face: { face: 0 }, pts: [[0, 0, 0]], dia: -3 }, 'chamfer d2 -1': { type: 'chamfer', refs: [{ edge: 0 }], d: 1, d2: -1 } })) await tryC(k, () => sim.part.addFeature(o));
  const f = await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 5 });
  await tryC('updateFeature d 0', () => sim.part.updateFeature(f.id, { d: 0 }));
  ok(Object.values(got).every(v => v === 'BAD_ARG'), 'Part: numeric strings, non-finite numbers and sizes out of range (sketch entities, dimensions, features) → BAD_ARG with "got …" · ' + JSON.stringify(got));
  ok(sim.part.get().features.length === 2 && !sim.part.get().open, 'nothing added by the refused calls, no PropertyManager left open');
  const r0 = sim.app.state().rev;
  await err(() => sim.part.sketchAdd([{ type: 'circle', c: [0, 0], r: 1 }]));
  ok(sim.app.state().rev === r0, 'a refused Part call (no sketch open) keeps rev');
  const x = await err(() => sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [40, 30] }], relations: [{ type: 'distance', refs: ['L1'], value: 10 }, { type: 'distance', refs: ['L1'], value: 20 }] }));
  await H.sleep(20);
  ok(x && x.code === 'REFUSED' && sim.app.state().rev === r0 && sim.part.get().features.length === 2, 'an async Part call that fails and rolls back (addSketch with a relation that over-defines it) keeps rev · ' + (x && x.code) + ' rev ' + r0 + ' → ' + sim.app.state().rev);
}

// ======== Help: the API topic's text has the parameter rows and the examples
{
  const t = sim.help.topic('api').text, all = sim.describe();
  const miss = [];
  for (const e of all) {
    if (e.example && !t.includes(e.example.split('\n')[0].replace(/`/g, ''))) miss.push(e.name + ' example');
    for (const p of e.params) if (!t.includes(`${p.name} · ${p.type}`)) miss.push(`${e.name} ${p.name}`);
  }
  ok(!miss.length, `sim.help.topic('api').text has every parameter row (name · type) and every example of describe() (${all.length} functions) · ${miss.slice(0, 8).join(' | ')}`);
  ok(['opts.preset', 'opts.keepOpen', 'rule.delay'].every(q => sim.help.search(q).some(h => h.id === 'api')), 'Help search finds parameters (opts.preset, opts.keepOpen, rule.delay) in the API topic');
}
sim.app.setMode('line');
H.end();
