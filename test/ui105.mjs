// Agent C round 5 — B's fixes of C50–C61 re-checked with variations, through the API and the UI:
// - C50: every call that opens another environment, while the run is RUNNING (Play) and PAUSED (advance): RUNNING
//   with details.fix sim.run.reset(), the mode and the run kept; the same mode is a no-op; the *.close calls from
//   Layout are WRONG_MODE and keep the run; after Reset every call switches; the UI buttons still Reset first;
// - C58: with a Mate PropertyManager open (in Assembly and in Layout) the same calls are REFUSED (fix
//   sim.mates.cancel()), the PropertyManager stays, nothing changes; the UI buttons cancel it and switch;
// - C51 help.open(id); C53 saveToLibrary / revert = library.get; C54 the returns lines (generic checker of ui100 in
//   test/lib/api-check.mjs, extra fields too); C55 the Part examples run alone; C56 the API topic's text; C57 blank
//   / padded titles and names; C59 an empty assembly kept; C60 degenerate sketch entities (and non-finite numbers:
//   C62); C61 refs that are not features, and a refused mate changes nothing (C66); sizes out of range (C71);
// - blank and padded names across the API (C65); non-finite numbers in Line Logic (C64) and their messages (C63).
import { asmHarness } from './lib/asm-harness.mjs';
import { apiChecker } from './lib/api-check.mjs';
import { CONVENTIONS } from '../src/api/conventions.js';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const H = await asmHarness({ env: null });
const { ok, w, d } = H, sim = w.sim, S = w.__app.S;
const X = apiChecker(sim, w), { call, fails } = X;
const err = async fn => { try { await fn(); return null; } catch (e) { return e; } };
const code = x => x ? x.code : 'ok';

// ======== C50: during a run (running and paused)
sim.app.setMode('line'); sim.line.loadSample();
const lib0 = sim.library.list()[0].id;
const leaving = [['sim.app.setMode', 'assembly'], ['sim.app.setMode', 'part'], ['sim.app.setMode', 'library'], ['sim.part.open'], ['sim.assembly.open'], ['sim.library.edit', lib0], ['sim.library.openInAssembly', lib0]];
for (const how of ['running', 'paused']) {
  if (how === 'running') { sim.run.play(); await H.sleep(60); } else sim.run.advance(1.5);
  const t0 = sim.run.time(), n0 = sim.run.events().length, bad = [];
  for (const [n, ...a] of leaving) {
    const x = await fails(n, ...a);
    if (!(x && x.code === 'RUNNING' && x.details.fix === 'sim.run.reset()' && x.message.startsWith(n + ':'))) bad.push(`${n}(${a.join()}): ${code(x)}`);
    if (sim.app.getMode() !== 'line') { bad.push(`${n} left Layout`); sim.app.setMode('line'); }
  }
  const t1 = sim.run.time();
  ok(!bad.length && t1.state === how && t1.time >= t0.time && sim.run.events().length >= n0, `C50 ${how}: setMode (3 modes), part.open, assembly.open, library.edit, library.openInAssembly: RUNNING (fix sim.run.reset()), still in Layout, the run still ${how} (${t0.time} → ${t1.time} s) · ${bad.join(' ')}`);
  ok(sim.app.setMode('line') === 'line' && sim.run.time().state === how, `C50 ${how}: setMode('line') in Layout is a no-op and keeps the run`);
  const closes = [];
  for (const n of ['sim.library.close', 'sim.assembly.close', 'sim.part.close']) { const x = await fails(n); if (!(x && x.code === 'WRONG_MODE')) closes.push(n + ': ' + code(x)); }
  ok(!closes.length && sim.run.time().state === how, `C50 ${how}: the *.close calls from Layout are WRONG_MODE and keep the run · ${closes.join(' ')}`);
  const sv = sim.run.stats();
  ok(sv.time === sim.run.time().time || how === 'running', `C50 ${how}: the statistics are still there after the refused calls (fed ${sv.fed})`);
  sim.run.reset();
}
{
  const out = [];
  for (const [n, ...a] of leaving) {
    let x = null; try { await X.fnOf(n)(...a); } catch (e) { x = e; }
    const m = sim.app.getMode();
    out.push(`${n.replace('sim.', '')}(${a.join()}) → ${x ? x.code : m}`);
    if (x || m === 'line') continue;
    if (m === 'part') await sim.part.close(); else sim.app.setMode('line');
  }
  ok(out.every(s => !/→ (RUNNING|REFUSED|BAD_ARG|NOT_FOUND|BUSY|WRONG_MODE)/.test(s)) && sim.app.getMode() === 'line', 'C50 after sim.run.reset() every one of them switches · ' + out.join(' · '));
}
// C54: the run's results against their returns lines (sensor rows with dur, rule rows with name, names: true rows)
sim.app.new({ title: 'C105 events' });
{
  const cv = sim.line.add({ preset: 'convFeed', pos: [0, 0, 0], params: { L: 2000, v: 300, feed: 1, end: 'remove' } }), eye = sim.line.add({ preset: 'eye', on: cv.id, pos: [0, 0, 0] });
  sim.line.add({ preset: 'cam', on: cv.id, pos: [200, 0, 480], params: { trig: 'logic' } });
  sim.logic.add({ name: 'At the eye', when: { type: 'sensor', id: eye.id, edge: 'on' }, then: [{ do: 'camera', id: sim.line.list({ type: 'camera' })[0].id }] });
  sim.run.advance(8);
  const evs = await call('sim.run.events'), evn = await call('sim.run.events', { names: true });
  await call('sim.run.stats'); await call('sim.run.equipment'); await call('sim.run.poses');
  const camId = sim.line.list({ type: 'camera' })[0].id;
  const g = await call('sim.line.get', camId); await call('sim.line.list');
  ok(evs.some(e => e.kind === 'sensor' && 'dur' in e) && evs.some(e => e.kind === 'rule' && 'name' in e) && evn.every(e => e.row), 'C54 run.events: dur on sensor OFF rows, name on rule rows, row with names: true');
  ok(Array.isArray(g.lens) && Array.isArray(g.aim) && /lens/.test(X.D['sim.line.get'].returns) && /aim/.test(X.D['sim.line.get'].returns), 'line.get(camera): lens and aim, in the returns line');
}
sim.run.reset(); sim.line.loadSample();
// the UI buttons: Reset first, then switch (running and paused)
for (const [btn, want, back] of [['bAsm', 'assembly', () => sim.app.setMode('line')], ['bPart', 'part', () => sim.part.close()], ['bComp', 'library', () => sim.app.setMode('line')]]) {
  for (const how of ['running', 'paused']) {
    sim.line.loadSample();
    if (how === 'running') { sim.run.play(); await H.sleep(40); } else sim.run.advance(1);
    d.getElementById(btn).click();
    await H.until(() => sim.app.getMode() === want, 5000);
    const m = sim.app.getMode();
    await back();
    const t = sim.run.time();
    ok(m === want && t.state === 'ready' && t.time === 0, `C50 UI: ${btn} while the run is ${how}: Reset first, then ${want} (back in Layout: ${t.state}, ${t.time} s)`);
  }
}

// ======== C58: a Mate PropertyManager open
await sim.assembly.open(); sim.assembly.new({ title: 'C105 mate PM' });
w.__app.openMate();
{
  const calls = [['sim.app.setMode', 'line'], ['sim.app.setMode', 'library'], ['sim.app.setMode', 'part'], ['sim.part.open'], ['sim.assembly.open'], ['sim.library.edit', lib0], ['sim.library.openInAssembly', lib0], ['sim.assembly.close'], ['sim.assembly.new'], ['sim.app.new'], ['sim.app.loadDocument', { app: 'vsim3d', v: 2, items: [] }]];
  const s0 = JSON.stringify(sim.app.state()), bad = [];
  for (const [n, ...a] of calls) { const x = await fails(n, ...a); if (!(x && x.code === 'REFUSED' && x.details.fix === 'sim.mates.cancel()')) bad.push(`${n}(${typeof a[0] === 'string' ? a[0] : ''}): ${code(x)}`); }
  ok(!bad.length && sim.app.getMode() === 'assembly' && S.mate && JSON.stringify(sim.app.state()) === s0, `C58 in Assembly with a Mate PropertyManager open: ${calls.length} calls REFUSED (fix sim.mates.cancel()), the PM still open, nothing changed · ${bad.join(' ')}`);
  ok(sim.app.setMode('assembly') === 'assembly' && S.mate, 'C58 setMode to the same mode with the PM open: a no-op, the PM stays');
  sim.mates.cancel();
  ok(!S.mate && sim.app.setMode('line') === 'line', 'C58 after sim.mates.cancel() setMode switches');
}
w.__app.openMate();
{
  const bad = [];
  for (const [n, ...a] of [['sim.app.setMode', 'assembly'], ['sim.part.open'], ['sim.assembly.open'], ['sim.library.edit', lib0], ['sim.library.openInAssembly', lib0], ['sim.line.loadSample']]) { const x = await fails(n, ...a); if (!(x && x.code === 'REFUSED' && x.details.fix === 'sim.mates.cancel()')) bad.push(`${n}: ${code(x)}`); }
  ok(!bad.length && sim.app.getMode() === 'line' && S.mate, 'C58 in Layout with a Mate PropertyManager open: REFUSED the same way · ' + bad.join(' '));
}
d.getElementById('bAsm').click(); await H.until(() => sim.app.getMode() === 'assembly', 5000);
ok(sim.app.getMode() === 'assembly' && !S.mate, 'C58 UI: the Assembly button with the PM open in Layout cancels it and switches');
sim.app.setMode('line');
// library environment: library.close with the PM open
await sim.library.edit(lib0); w.__app.openMate();
{ const x = await fails('sim.library.close'); ok(x && x.code === 'REFUSED' && sim.app.getMode() === 'library' && S.mate, 'C58 library.close with the PM open: REFUSED, still in the Library environment'); }
sim.mates.cancel(); await sim.library.close();

// ======== C51 help.open(id)
{
  const p = sim.describe('sim.help.open')[0].params;
  const x = await fails('sim.help.open', 'nope');
  ok(p.length === 1 && p[0].name === 'id' && /sim\.help\.topics\(\)/.test(p[0].desc) && x && x.code === 'NOT_FOUND' && /Topics: start/.test(x.message), 'C51 sim.help.open(id): the parameter is id, says where ids come from; an unknown id is NOT_FOUND listing the topics');
  sim.app.setMode('line'); const st = await call('sim.help.open');
  ok(st.open && st.topic === 'line', 'help.open() with no id opens the topic of the environment');
  sim.help.close();
}

// ======== parts for the assembly
await sim.part.open(); sim.part.new({ name: 'Blk' });
const sk1 = await call('sim.part.addSketch', { plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [80, 40] }, { type: 'circle', c: [40, 20], r: 5 }], keepOpen: true });
ok(sk1.editing === true && Array.isArray(sk1.entities) && 'dof' in sk1, 'C54 addSketch(keepOpen) returns the sketch, as sim.part.sketch (editing true)');
await call('sim.part.sketch'); await call('sim.part.exitSketch');
const ex1 = await call('sim.part.addFeature', { type: 'extrude', sketch: sk1.id, d: 30 });
ok(ex1.suppressed === false && ex1.ok === true, 'C54 addFeature: suppressed is there (false)');
const es = await call('sim.part.editSketch', sk1.id); await call('sim.part.cancel');
ok(es.editing === true, 'C54 editSketch returns the sketch, editing');
const fc = await call('sim.part.faces', { normal: [0, 0, 1] }), eg = await call('sim.part.edges', { type: 'circle' });
ok(fc.every(f => f.kind === 'face') && eg.every(f => f.kind === 'edge'), 'C54 faces / edges: kind face / edge');
await call('sim.part.get');
const blk = sim.app.getDocument();

// ======== C53 saveToLibrary / revert, C54 assembly rows, C57, C59
await sim.assembly.open();
{
  const bad = [];
  for (const t of ['', ' ', '\t\n']) { const x = await fails('sim.assembly.new', { title: t }); if (!(x && x.code === 'BAD_ARG')) bad.push(JSON.stringify(t) + ': ' + code(x)); }
  for (const t of ['', '   ']) { const x = await fails('sim.app.new', { title: t }); if (!(x && x.code === 'BAD_ARG')) bad.push('app.new ' + JSON.stringify(t) + ': ' + code(x)); }
  ok(!bad.length, 'C57 assembly.new / app.new with a blank title: BAD_ARG · ' + bad.join(' '));
}
await call('sim.assembly.new', { title: '  Pair asm  ' });
ok(sim.app.state().title === 'Pair asm', 'C57 a padded title is trimmed');
sim.app.setMode('line'); await sim.assembly.open();
ok(sim.app.state().title === 'Pair asm' && sim.app.state().items === 0, 'C59 an empty assembly is kept as the draft when the environment is left (title and no components)');
const [a] = await call('sim.assembly.insert', { part: blk, name: 'A' }), [b] = await call('sim.assembly.insert', { part: blk, name: 'B' });
const al = await call('sim.assembly.list'); await call('sim.assembly.get', a.id);
ok(al.every(r => 'label' in r), 'C54 assembly.list rows always have label');
const dn = sim.mates.features(b.id, { kind: 'plane', normal: [0, 0, -1], limit: 1 })[0], up = sim.mates.features(a.id, { kind: 'plane', normal: [0, 0, 1], limit: 1 })[0];
// C61 in Assembly: refs that are not features
{
  const s0 = JSON.stringify(sim.app.state()), bad = [];
  for (const [n, refs, want] of [['{}', [{}, up.ref], 'BAD_ARG'], ['{} second', [dn.ref, {}], 'BAD_ARG'], ['{ id: 5 }', [{ id: 5 }, up.ref], 'BAD_ARG'], ['{ item: "" }', [{ item: '', face: 'top' }, up.ref], 'BAD_ARG'], ['null', [null, up.ref], 'BAD_ARG'], ['a string', ['A', up.ref], 'BAD_ARG'], ['missing component', [{ item: 'zz', face: 'top' }, up.ref], 'NOT_FOUND'], ['a ref on a missing component', [{ ...up.ref, id: 'zz' }, dn.ref], 'NOT_FOUND']]) {
    const x = await fails('sim.mates.add', { type: 'coin', refs }); if (!(x && x.code === want)) bad.push(`add ${n}: ${code(x)}`);
    const y = await fails('sim.mates.allowed', refs[0], refs[1]); if (!(y && y.code === want)) bad.push(`allowed ${n}: ${code(y)}`);
  }
  ok(!bad.length && JSON.stringify(sim.app.state()) === s0, 'C61 mates.add / mates.allowed in Assembly: {} / { id: 5 } / blank item / null / a string → BAD_ARG, a missing component → NOT_FOUND, nothing changed · ' + bad.join(' '));
}
await call('sim.mates.add', { type: 'coin', refs: [dn.ref, up.ref] });
const lc = await call('sim.assembly.saveToLibrary', { name: 'C105 pair', category: 'Test' });
ok(JSON.stringify(lc) === JSON.stringify(sim.library.get(lc.id)), 'C53 saveToLibrary returns exactly sim.library.get(id)');
await call('sim.library.edit', lc.id);
const sv = await call('sim.library.save');
ok(sv.version === 2 && JSON.stringify(sv) === JSON.stringify(sim.library.list().find(c => c.id === lc.id)), 'library.save returns the row of sim.library.list (version 2)');
const rv = await call('sim.library.revert', lc.id, 1);
ok(JSON.stringify(rv) === JSON.stringify(sim.library.get(lc.id)) && rv.version === 3, 'C53 library.revert returns exactly sim.library.get(id) (a new version 3)');
const dup = await call('sim.library.duplicate', lc.id, 'C105 copy');
ok(dup.name === 'C105 copy', 'library.duplicate with a name');

// ======== C65: blank and padded names, one rule for every name
sim.app.setMode('line'); sim.app.new({ title: 'C105 names' });
const bx = sim.line.add({ preset: 'box', pos: [0, 0, 0] });
const blank = {}, padded = {};
const tryName = async (k, f) => { try { const r = await f(); blank[k] = r && (r.name ?? r.title ?? (Array.isArray(r) && r[0] && r[0].name)) !== undefined ? 'ok ' + JSON.stringify(r.name ?? r.title ?? r[0].name) : 'ok'; } catch (e) { blank[k] = e.code; } };
await tryName('line.add', () => sim.line.add({ preset: 'box', name: '  ' }));
await tryName('line.update', () => sim.line.update(bx.id, { name: '  ' }));
await tryName('app.setTitle', () => ({ title: sim.app.setTitle('  ') }));
await tryName('library.update', () => sim.library.update(lc.id, { name: '  ' }));
await tryName('logic.add', () => sim.logic.add({ name: '  ', when: { type: 'start' }, then: [{ do: 'wait', s: 1 }] }));
await sim.assembly.open();
const [c1] = await sim.assembly.insert({ part: blk, name: 'C1', at: [0, 300, 0] }), [c2] = await sim.assembly.insert({ part: blk, name: 'C2', at: [200, 300, 0] });
await tryName('assembly.insert', () => sim.assembly.insert({ part: blk, name: '  ' }));
await tryName('assembly.update', () => sim.assembly.update(c1.id, { name: '  ' }));
await tryName('assembly.formSubassembly', () => sim.assembly.formSubassembly([c1.id, c2.id], '  '));
const sub = sim.assembly.subassemblies()[0]; if (sub) sim.assembly.dissolve(sub.id);
const fsPad = await err(() => sim.assembly.formSubassembly([c1.id, c2.id], '  Two  '));
const sub2 = sim.assembly.subassemblies()[0];
padded.formSubassembly = sub2 ? sub2.name : code(fsPad);
const s2 = sim.assembly.subassemblies()[0]; if (s2) sim.assembly.dissolve(s2.id);
padded.assemblyUpdate = (await sim.assembly.update(c1.id, { name: '  Pad  ' })).name;
ok(['line.add', 'line.update', 'app.setTitle', 'library.update', 'assembly.update'].every(k => blank[k] === 'BAD_ARG'), 'blank names: line.add, line.update, app.setTitle, library.update, assembly.update → BAD_ARG · ' + JSON.stringify(blank));
ok(blank['assembly.formSubassembly'] !== 'ok "  "' && padded.formSubassembly === 'Two' && padded.assemblyUpdate === 'Pad', `C65 formSubassembly takes the name as every other name does (blank refused or the default, padded trimmed): blank → ${blank['assembly.formSubassembly']}, '  Two  ' → ${JSON.stringify(padded.formSubassembly)} (assembly.update '  Pad  ' → ${JSON.stringify(padded.assemblyUpdate)})`);
ok(blank['assembly.insert'] === 'BAD_ARG' && blank['logic.add'] === 'BAD_ARG', `C65 a blank name given to assembly.insert and logic.add is refused as in line.add (not replaced by a default without a word): insert → ${blank['assembly.insert']}, logic.add → ${blank['logic.add']}`);
sim.app.setMode('line');

// ======== C55: the Part examples that make their own entities run alone, in a fresh part
{
  const AsyncFunction = Object.getPrototypeOf(async function () { }).constructor;
  const out = [];
  for (const n of ['sim.part.sketchAdd', 'sim.part.sketchRelate', 'sim.part.setDimension', 'sim.part.sketchRemove', 'sim.part.removeFeature']) {
    await sim.part.open(); sim.part.new({ name: 'Ex ' + n });
    if (n !== 'sim.part.removeFeature') await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [100, 60] }], keepOpen: true });
    try { await new AsyncFunction('sim', `{\n${X.D[n].example}\n}`)(sim); } catch (x) { out.push(`${n}: ${x.code || x.name} ${String(x.message).slice(0, 100)}`); }
    if (sim.part.get().sketch) await sim.part.exitSketch();
  }
  ok(!out.length, 'C55 the examples of sketchAdd, sketchRelate, setDimension, sketchRemove and removeFeature each run alone in a fresh part · ' + out.join(' | '));
}

// ======== C60 / C62: degenerate entities, non-finite numbers
sim.part.new({ name: 'Degenerate' });
await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [40, 30] }], keepOpen: true });
{
  const degenerate = [['line a = b', { type: 'line', a: [1, 1], b: [1, 1] }], ['line 1e-9 long', { type: 'line', a: [1, 1], b: [1 + 1e-9, 1] }], ['rect no width', { type: 'rect', p1: [0, 0], p2: [0, 10] }], ['rect a point', { type: 'rect', p1: [5, 5], p2: [5, 5] }],
    ['arc 10° → 370°', { type: 'arc', c: [5, 5], r: 3, start: 10, end: 370 }], ['arc −90° → 270°', { type: 'arc', c: [5, 5], r: 3, start: -90, end: 270 }], ['arc 0 → 720°', { type: 'arc', c: [5, 5], r: 3, start: 0, end: 720 }],
    ['3-point arc p1 = mid', { type: 'arc', p1: [5, 5], p2: [10, 0], mid: [5, 5] }], ['3-point arc on one line', { type: 'arc', p1: [0, 0], p2: [10, 0], mid: [5, 0] }], ['circle r 0', { type: 'circle', c: [0, 0], r: 0 }], ['slot p1 = p2', { type: 'slot', p1: [0, 0], p2: [0, 0], width: 4 }]];
  const got = {}, n0 = sim.part.sketch().entities.length;
  for (const [n, e] of degenerate) { const x = await fails('sim.part.sketchAdd', [e]); got[n] = code(x); }
  ok(Object.values(got).every(c => c === 'BAD_ARG') && sim.part.sketch().entities.length === n0, 'C60 degenerate entities (line of length 0 or 1e-9, flat rectangle, arcs of a whole turn written 3 ways, 3-point arcs with equal or collinear points, r 0, slot p1 = p2): BAD_ARG, nothing added · ' + JSON.stringify(got));
  const fine = []; for (const e of [{ type: 'arc', c: [5, 5], r: 3, start: 350, end: 10 }, { type: 'line', a: [1, 1], b: [1.001, 1] }]) { const x = await fails('sim.part.sketchAdd', [e]); if (x) fine.push(x.message); }
  ok(!fine.length, 'an arc across 0° (350° → 10°) and a 1 µm line are taken · ' + fine.join(' '));
  const nonFinite = [['circle r Infinity', { type: 'circle', c: [0, 0], r: Infinity }], ['arc r Infinity', { type: 'arc', c: [0, 0], r: Infinity, start: 0, end: 90 }], ['arc start Infinity', { type: 'arc', c: [0, 0], r: 3, start: Infinity, end: 90 }], ['arc end NaN', { type: 'arc', c: [0, 0], r: 3, start: 0, end: NaN }], ['arc start "45"', { type: 'arc', c: [0, 0], r: 3, start: '45', end: 90 }], ['slot width Infinity', { type: 'slot', p1: [0, 0], p2: [10, 0], width: Infinity }]];
  const got2 = {}, n1 = sim.part.sketch().entities.length;
  for (const [n, e] of nonFinite) { const x = await fails('sim.part.sketchAdd', [e]); got2[n] = code(x); }
  ok(Object.values(got2).every(c => c === 'BAD_ARG') && sim.part.sketch().entities.length === n1, 'C62 sketchAdd with a non-finite or non-number r / start / end / width: BAD_ARG, as for c (not a circle of radius Infinity drawn as NaN, an arc of radius 0, an angle of 0) · ' + JSON.stringify(got2));
}
await sim.part.exitSketch();
{
  const f0 = sim.part.get().features.length, u0 = sim.app.state().undo;
  const x = await fails('sim.part.addSketch', { plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [40, 30] }, { type: 'arc', c: [0, 0], r: 3, start: 0, end: 360 }] });
  ok(x && x.code === 'BAD_ARG' && /entities\[1\]/.test(x.message) && sim.part.get().features.length === f0 && !sim.part.get().sketch && sim.app.state().undo === u0, 'C60 addSketch with a degenerate entity: BAD_ARG naming entities[1], no sketch made, no Undo step');
}

// C71: a size out of range is BAD_ARG ("missing, of the wrong type or out of range"), not REFUSED
{
  const skD = sim.part.get().features.find(f => f.type === 'sketch'), codes = {};
  codes['extrude d −5'] = code(await fails('sim.part.addFeature', { type: 'extrude', sketch: skD.id, d: -5 }));
  codes['extrude d 0'] = code(await fails('sim.part.addFeature', { type: 'extrude', sketch: skD.id, d: 0 }));
  await sim.part.editSketch(skD.id);
  const [c] = sim.part.sketchAdd([{ type: 'circle', c: [10, 10], r: 3 }]);
  codes['diameter −5'] = code(await fails('sim.part.sketchRelate', { type: 'diameter', refs: [c.id], value: -5 }));
  await sim.part.exitSketch();
  ok(Object.values(codes).every(c => c === 'BAD_ARG'), 'C71 addFeature with a depth of 0 or −5, a diameter of −5: BAD_ARG (the error table: out of range), not REFUSED · ' + JSON.stringify(codes));
}
// ======== C56: the API topic's text
{
  const t = sim.help.topic('api').text;
  ok(CONVENTIONS.every(([h]) => t.includes(h)), `C56 sim.help.topic('api').text has every convention (${CONVENTIONS.length})`);
  ok(/100 mm under the camera/.test(t) && /−W\/2|-W\/2/.test(t) && /convFeed/.test(t), 'C56 and the placing notes and preset table');
  const missing = X.ALL.filter(e => !t.includes(e.name.replace(/^sim\./, 'sim.') + '(')).map(e => e.name);
  ok(!missing.length, 'every function of describe() is in the text with its signature · ' + missing.join(' '));
  // the words the panel shows (not on buttons) are in the text too
  const words = s => new Set(s.toLowerCase().split(/[^\p{L}\p{N}_.]+/u).map(x => x.replace(/^\.+|\.+$/g, '')).filter(x => x.length > 1));
  sim.help.open('api');
  const tn = [], tw = d.createTreeWalker(d.getElementById('helpDoc'), 4); let nd; while ((nd = tw.nextNode())) if (!nd.parentElement.closest('button')) tn.push(nd.textContent);
  sim.help.close();
  const T = words(t), only = [...words(tn.join(' '))].filter(x => !T.has(x));
  ok(!only.length, `C67 sim.help.topic('api').text = what the panel shows: ${only.length} words of the panel are not in the text (the parameter tables and examples), e.g. ${only.slice(0, 12).join(' ')}`);
  const hits = sim.help.search('opts.preset');
  ok(hits.some(h => h.id === 'api'), `C67 Help search finds a parameter the API topic shows (opts.preset) · ${JSON.stringify(hits)}`);
}

// ======== C61 in Layout, C66: a refused mate changes nothing
sim.app.setMode('line'); sim.app.new({ title: 'C105 mates' });
const b1 = sim.line.add({ preset: 'box', pos: [0, 0, 0] }), b2 = sim.line.add({ preset: 'box', pos: [500, 0, 0] });
await H.sleep(20);
const g2 = sim.mates.features(b2.id, { kind: 'plane', normal: [0, 0, 1], limit: 1 })[0].ref;
{
  const changes = []; const off = sim.app.on('change', e => changes.push(e));
  const s0 = JSON.stringify(sim.app.state());
  const x1 = await fails('sim.mates.add', { type: 'coin', refs: [g2, g2] });
  const x2 = await fails('sim.mates.add', { type: 'conc', refs: [{ item: b1.id, face: 'top' }, g2] });
  await H.sleep(20); off();
  const s1 = JSON.stringify(sim.app.state());
  ok(x1 && x1.code === 'REFUSED' && x2 && x2.code === 'REFUSED', 'mates.add a feature twice / Concentric on two planes: REFUSED');
  ok(s1 === s0 && !changes.length, `C66 a REFUSED mates.add changes nothing ("Nothing was changed"): no rev step, no 'change' event · rev ${JSON.parse(s0).rev} → ${JSON.parse(s1).rev}, ${changes.length} change events`);
}

// ======== C63 / C64: non-finite numbers
{
  const msgs = [];
  for (const [n, f] of [['run.advance(Infinity)', () => sim.run.advance(Infinity)], ['logic.add delay NaN', () => sim.logic.add({ when: { type: 'start' }, delay: NaN, then: [{ do: 'wait', s: 1 }] })], ['line.move by [Infinity, 0, 0]', () => sim.line.move(b1.id, { by: [Infinity, 0, 0] })]]) {
    const x = await err(f); msgs.push(`${n}: ${x ? x.code + ' ' + x.message : 'ok'}`);
  }
  ok(msgs.every(m => / BAD_ARG /.test(m) && !/must be number, not number/.test(m)), 'C63 a non-finite number is BAD_ARG with a message that says so (not "must be number, not number") · ' + msgs.join(' | '));
  const got = {};
  for (const [n, rule] of [['wait s Infinity', { when: { type: 'start' }, then: [{ do: 'wait', s: Infinity }] }], ['timer every Infinity', { when: { type: 'timer', every: Infinity }, then: [{ do: 'wait', s: 1 }] }], ['timer start Infinity', { when: { type: 'timer', every: 1, start: Infinity }, then: [{ do: 'wait', s: 1 }] }], ['timer start −1', { when: { type: 'timer', every: 1, start: -1 }, then: [{ do: 'wait', s: 1 }] }]]) {
    try { const r = sim.logic.add(rule); got[n] = 'taken as ' + JSON.stringify(n.startsWith('wait') ? r.then[0] : r.when); sim.logic.remove(r.id); } catch (e) { got[n] = e.code; }
  }
  ok(Object.values(got).every(v => v === 'BAD_ARG'), 'C64 Line Logic: a wait of Infinity s, a timer every Infinity s, a timer start of Infinity or −1: BAD_ARG (as delay −1 is), not replaced by another value · ' + JSON.stringify(got));
}

ok(!X.viol.length, `every result checked here: plain JSON, a Promise exactly when async, the documented fields · ${X.viol.join(' | ')}`);
ok(![...X.extras.keys()].length, 'C54 no result checked here has a field its returns line does not document · ' + [...X.extras].map(([k, v]) => `${k}: ${v.join(',')}`).join(' | '));
ok(!X.errBad.length, `every SimError met (${[...X.errSeen].join(', ')}): listed code, message naming the call, retry only for BUSY, a real fix · ${X.errBad.slice(0, 6).join(' | ')}`);
ok(!unhandled.length, 'no unhandled rejections ' + unhandled.join(' | '));
H.end();
