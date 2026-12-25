// Agent C round 4 — B's fixes C35–C49 checked again, away from the cases they were fixed for:
// - C35 sketchAdd all or nothing: the first / the last of three entities bad, a bad point among good circles; after a
//   failure the next sketchAdd works and is one Undo step; addSketch with a bad entity leaves the part as it was;
// - C36 while a Part command works: close, cancel, new, undo, batch, setMode, assembly.open, library.edit,
//   openInAssembly, loadDocument are BUSY (retry true), reading calls answer, queued Part calls run after it;
// - C37 an insert interrupted by loadDocument, by setMode('line'), a library insert interrupted by assembly.new:
//   REFUSED and nothing lands; an Undo during an insert is not "another document" (it lands);
// - C38 a batch started inside fn after its first await is BUSY (the outer one goes on); nested before the first
//   await: one Undo step;
// - C39 a batch that pressed Play and throws: the run is reset, the changes are gone and stay gone after Reset;
// - C40 the caller's own error comes out as the same value: an object, a string, undefined, an async TypeError;
// - C41 a Part batch whose inner feature fails: the part as before, not busy, no Undo step;
// - C43 describe(): 'sim.', 'sim', 'Logic', 'logic.', ' line ' are NOT_FOUND, 'describe' / 'sim.describe' found;
// - C44 Help search snippets for Ctrl+Z, Ctrl+Shift+Z, Ctrl+D, Space; C45 history after close and open;
// - C46 a Mate PropertyManager open: every call that leaves the document behaves alike (C58);
// - C61 a ref that is not a feature: BAD_ARG everywhere (mates.allowed / add say NOT_FOUND "component undefined");
// - C47 empty titles: app.new / setTitle / assembly.new / part.new alike (C57); an empty assembly keeps its title (C59).
import { asmHarness } from './lib/asm-harness.mjs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const H = await asmHarness({ env: null });
const { ok, w } = H, sim = w.sim;
const err = async fn => { try { await fn(); return null; } catch (e) { return e; } };
const u = () => sim.app.state().undo;
let x;

// ======== C35
await sim.part.open(); sim.part.new({ name: 'C103' });
const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [80, 50] }], keepOpen: true });
const n0 = () => sim.part.sketch().entities.length;
const e0 = n0();
const bad35 = [];
for (const [what, list] of [
  ['the first of three bad (r 0)', [{ type: 'circle', c: [10, 10], r: 0 }, { type: 'circle', c: [30, 10], r: 3 }, { type: 'line', a: [0, 40], b: [20, 40] }]],
  ['the last of three bad (a point with two numbers missing)', [{ type: 'circle', c: [10, 10], r: 2 }, { type: 'circle', c: [30, 10], r: 3 }, { type: 'point', p: [] }]],
  ['an arc of radius −3 in the middle', [{ type: 'circle', c: [10, 10], r: 2 }, { type: 'arc', c: [40, 20], r: -3, start: 0, end: 90 }, { type: 'circle', c: [60, 10], r: 3 }]],
  ['an unknown type last', [{ type: 'circle', c: [10, 10], r: 2 }, { type: 'spline', pts: [[0, 0], [1, 1]] }]],
]) {
  const u0 = u(), s0 = JSON.stringify(sim.part.sketch());
  const x = await err(() => sim.part.sketchAdd(list));
  if (!(x && ['BAD_ARG', 'REFUSED'].includes(x.code) && u() === u0 && JSON.stringify(sim.part.sketch()) === s0)) bad35.push(`${what}: ${x ? x.code : 'added'}, ${n0() - e0} entities, ${u() - u0} Undo`);
}
ok(!bad35.length, 'C35: sketchAdd with one bad entity anywhere adds nothing and makes no Undo step · ' + bad35.join(' | '));
let u0 = u();
const good = sim.part.sketchAdd([{ type: 'circle', c: [20, 20], r: 4 }, { type: 'circle', c: [60, 20], r: 4 }]);
ok(good.length === 2 && n0() === e0 + 2 && u() === u0 + 1, 'C35: after the failures, two circles: added, one Undo step');
sim.app.undo(); ok(n0() === e0, 'C35: and one Undo takes both back');
// C60: a line whose two ends are one point is taken, and the sketch can no longer be extruded
u0 = u(); const s60 = JSON.stringify(sim.part.sketch());
x = await err(() => sim.part.sketchAdd([{ type: 'line', a: [5, 5], b: [5, 5] }]));
const took60 = JSON.stringify(sim.part.sketch()) !== s60;
ok(x && x.code === 'BAD_ARG' && !took60, `C60: sketchAdd of a line of length 0 (a = b): BAD_ARG, as a circle of radius 0 is (${x ? x.code : 'added'})`);
if (took60) sim.app.undo();
await sim.part.exitSketch();
const p0 = JSON.stringify(sim.part.get()); u0 = u();
const xs = await err(() => sim.part.addSketch({ plane: 'XZ', entities: [{ type: 'rect', p1: [0, 0], p2: [10, 10] }, { type: 'circle', c: [5, 5], r: -1 }] }));
ok(xs && xs.code === 'BAD_ARG' && u() === u0 && JSON.stringify(sim.part.get()) === p0, 'C35: addSketch with a bad second entity: BAD_ARG, no new sketch, no Undo step');

// ======== C36
const ex = await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 20 });
const pd = sim.app.getDocument();
const lib0 = sim.library.list()[0].id;
const busy36 = [], fine36 = [];
for (const [n, f] of [['part.close', () => sim.part.close()], ['part.cancel', () => sim.part.cancel()], ['part.new', () => sim.part.new()], ['app.undo', () => sim.app.undo()], ['app.redo', () => sim.app.redo()],
  ['app.setTitle', () => sim.app.setTitle('x')], ['app.batch', () => sim.app.batch(() => 1)], ['app.setMode', () => sim.app.setMode('line')], ['assembly.open', () => sim.assembly.open()],
  ['library.edit', () => sim.library.edit(lib0)], ['library.openInAssembly', () => sim.library.openInAssembly(lib0)], ['app.loadDocument', () => sim.app.loadDocument(pd)]]) {
  const pend = sim.part.updateFeature(ex.id, { d: 21 + busy36.length + fine36.length });
  const x = await err(f);
  const px = await err(() => pend);
  (x && x.code === 'BUSY' && x.details.retry === true && /Await its Promise/.test(x.message) && !px && sim.app.getMode() === 'part' ? fine36 : busy36).push(`${n}: ${x ? x.code : 'ran'}${px ? ', the command ' + px.code : ''}`);
}
ok(!busy36.length, `C36: while a Part command works, ${fine36.length} calls that change or leave the part are BUSY (retry true) and the command finishes · ${busy36.join(' | ')}`);
{
  const pend = sim.part.updateFeature(ex.id, { d: 30 });
  const reads = [sim.part.get(), sim.app.state(), sim.app.getMode(), sim.view.camera(), sim.describe('part')].every(Boolean);
  const order = []; const q = sim.part.rebuild().then(() => order.push('rebuild'));
  await pend; order.push('update done'); await q;
  ok(reads && order[0] === 'update done' && sim.part.get().volume > 0 && !sim.part.get().busy, 'C36: reading calls answer meanwhile, a queued Part call runs after the command');
}

// ======== C37
await sim.assembly.open(); sim.assembly.new({ title: 'C37 a' });
let ins = sim.assembly.insert({ part: pd });
await sim.app.loadDocument({ app: 'vsim3d', kind: 'assembly', v: 1, title: 'C37 b', items: [], mates: [] });
x = await err(() => ins);
ok(x && x.code === 'REFUSED' && sim.assembly.list().length === 0 && sim.app.state().title === 'C37 b', `C37: an insert interrupted by loadDocument: REFUSED, nothing in the new assembly (${x && x.code}, ${sim.assembly.list().length})`);
ins = sim.library.insert(lib0); sim.assembly.new({ title: 'C37 c' });
x = await err(() => ins);
ok(x && x.code === 'REFUSED' && sim.assembly.list().length === 0, `C37: a library insert interrupted by assembly.new: REFUSED, nothing lands (${x && x.code}, ${sim.assembly.list().length})`);
sim.assembly.new({ title: 'C37 d' }); await sim.assembly.insert({ part: pd });
ins = sim.assembly.insert({ part: pd }); sim.app.setMode('line');
x = await err(() => ins);
await sim.assembly.open();
ok(x && x.code === 'REFUSED' && x.details.fix === 'sim.assembly.open()' && sim.assembly.list().length === 1 && sim.app.state().title === 'C37 d', `C37: an insert interrupted by setMode('line'): REFUSED (fix sim.assembly.open()), the assembly reopens with its one part (${x && x.code}, ${sim.assembly.list().length}, ${sim.app.state().title})`);
ins = sim.assembly.insert({ part: pd }); sim.app.undo();
x = await err(() => ins);
const got37 = x ? [] : await ins;
ok(!x && got37.length === 1 && sim.assembly.list().some(c => c.id === got37[0].id), `C37: an Undo during an insert is not another document: the insert lands (${x && x.code}, ${sim.assembly.list().length} components)`);

// ======== C38, C39, C40
sim.app.setMode('line'); sim.app.new({ title: 'C38' });
let ub = u(), inner = null;
await sim.app.batch(async () => { sim.line.add({ preset: 'conv' }); await H.sleep(5); inner = await err(() => sim.app.batch(() => sim.line.add({ preset: 'post' }))); sim.line.add({ preset: 'base' }); });
ok(!(inner && inner.code) && sim.app.state().items === 3 && u() === ub + 1, `(rewritten round 11 to the one-transaction rule: only the outermost batch is a transaction, a batch started while it works joins it and takes nothing back by itself) C38: a batch started inside fn after its first await joins the outer one: three components, one Undo step (${inner && inner.code}, ${sim.app.state().items})`);
ub = u();
const v7 = await sim.app.batch(() => { sim.line.add({ preset: 'conv' }); return sim.app.batch(() => { sim.line.add({ preset: 'post' }); return 7; }); });
ok(v7 === 7 && u() === ub + 1 && sim.app.state().items === 5, 'C38: a batch nested before the first await: part of the outer one (one Undo step), its value comes out (round 11: one more component from the check above)');
sim.app.undo(); ok(sim.app.state().items === 3, 'C38: one Undo takes both back');
sim.line.add({ preset: 'convFeed' }); ub = u(); const it0 = sim.app.state().items;
x = await err(() => sim.app.batch(() => { sim.line.add({ preset: 'post' }); sim.run.play(); throw new Error('stop'); }));
ok(x && x.message === 'stop' && sim.run.time().state === 'ready' && sim.app.state().items === it0 && u() === ub, 'C39: a batch that pressed Play and throws: the run is reset, the post is gone, no Undo step');
sim.run.reset(); sim.app.undo(); sim.app.redo();
ok(sim.app.state().items === it0, 'C39: and it stays gone after Reset, Undo and Redo');
const mine = { mine: 1 }, outs = [];
x = await err(() => sim.app.batch(() => { throw mine; })); outs.push(x === mine);
x = await err(() => sim.app.batch(() => { throw 'str'; })); outs.push(x === 'str');
x = await err(() => sim.app.batch(() => Promise.reject(undefined))); outs.push(x === undefined);
const te = new TypeError('t'); x = await err(() => sim.app.batch(async () => { await null; throw te; })); outs.push(x === te);
ok(outs.every(Boolean), 'C40: the caller\'s own error comes out unchanged: an object, a string, undefined, an async TypeError · ' + outs.join(','));

// ======== C41
await sim.part.open({ doc: pd });
const v0 = sim.part.get().volume, nf = sim.part.get().features.length; ub = u();
x = await err(() => sim.app.batch(async () => { await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 5, end: 'blind' }); await sim.part.addFeature({ type: 'fillet', refs: [{ edge: 9999 }], r: 1 }); }));
ok(x && x.code === 'NOT_FOUND' && !sim.part.get().busy && Math.abs(sim.part.get().volume - v0) < 1e-6 && sim.part.get().features.length === nf && u() === ub, `C41: a Part batch whose 2nd feature fails: rejects with that error, the part as before, rebuilt, not busy, no Undo step (${x && x.code}, ${sim.part.get().volume} / ${v0})`);

// ======== C43, C44, C45
sim.app.setMode('line');
const d43 = {}; for (const n of ['sim.', 'sim', 'Logic', 'logic.', ' line ', 'sim.sim.line']) { const y = await err(() => sim.describe(n)); d43[n] = y ? y.code : 'found'; }
ok(Object.values(d43).every(c => c === 'NOT_FOUND') && sim.describe('describe').length === 1 && sim.describe('sim.describe')[0].name === 'sim.describe', 'C43: describe of a name that names nothing is NOT_FOUND (sim., sim, Logic, logic., " line ", sim.sim.line); describe / sim.describe found · ' + JSON.stringify(d43));
const snip = q => (sim.help.search(q).find(r => r.id === 'keys') || {}).snippet || '';
ok(/^Ctrl\+Z · Undo/.test(snip('Ctrl+Z')) && /Ctrl\+Shift\+Z · Redo/.test(snip('Ctrl+Shift+Z')) && /^Ctrl\+D · /.test(snip('Ctrl+D')) && /^Space · /.test(snip('Space')), `C44: search snippets start at the key asked for · ${['Ctrl+Z', 'Ctrl+Shift+Z', 'Ctrl+D', 'Space'].map(snip).join(' | ')}`);
sim.help.open('start'); sim.help.open('keys'); sim.help.open('mates'); sim.help.back();
const h1 = sim.help.state(); sim.help.close(); const h2 = sim.help.state(), f2 = sim.help.forward(), b2 = sim.help.back(); sim.help.open('keys'); const h3 = sim.help.state();
ok(h1.back.join() === 'start' && h1.forward.join() === 'mates' && !h2.back.length && !h2.forward.length && !f2.moved && !b2.moved && h3.open && !h3.back.length, 'C45: history while open; after close none, back/forward do not move; open starts a new history');
sim.help.close();

// ======== C46 / C58: a Mate PropertyManager open
sim.app.new({ title: 'C46' }); sim.line.add({ preset: 'conv' });
const pm = {};
for (const [n, f] of [['app.new', () => sim.app.new()], ['app.loadDocument', () => sim.app.loadDocument(sim.app.getDocument())], ['line.loadSample', () => sim.line.loadSample()], ['app.setMode assembly', () => sim.app.setMode('assembly')], ['assembly.open', () => sim.assembly.open()], ['part.open', () => sim.part.open()], ['library.edit', () => sim.library.edit(lib0)]]) {
  if (sim.app.getMode() !== 'line') sim.app.setMode('line');
  if (!sim.app.state().mateOpen) w.__app.openMate();
  const y = await err(f);
  pm[n] = y ? `${y.code}${y.details.fix ? ' (' + y.details.fix + ')' : ''}` : 'switched, the PropertyManager closed';
}
if (sim.app.getMode() !== 'line') sim.app.setMode('line');
sim.mates.cancel();
ok(new Set(Object.values(pm)).size === 1, 'C58: with a Mate PropertyManager open, the calls that leave the document all do the same (C46 made new / loadDocument / loadSample REFUSED) · ' + Object.entries(pm).map(([k, v]) => `${k}: ${v}`).join(' · '));

// ======== C47 / C57 / C59: titles
const t47 = {};
for (const [n, f] of [['app.new', () => sim.app.new({ title: '   ' })], ['app.setTitle', () => sim.app.setTitle('  ')]]) { const y = await err(f); t47[n] = y ? y.code : JSON.stringify(sim.app.state().title); }
await sim.assembly.open(); { const y = await err(() => sim.assembly.new({ title: '   ' })); t47['assembly.new'] = y ? y.code : JSON.stringify(sim.app.state().title); }
await sim.part.open(); { const y = await err(() => sim.part.new({ name: '   ' })); t47['part.new'] = y ? y.code : JSON.stringify(sim.part.get().name); }
ok(Object.values(t47).every(c => c === 'BAD_ARG'), 'C57: a blank title or name is BAD_ARG for app.new, app.setTitle, assembly.new and part.new alike · ' + JSON.stringify(t47));
const t2 = {};
await sim.assembly.open(); sim.assembly.new({ title: 'Trimmed? ' }); t2.asm = sim.app.state().title;
await sim.part.open(); sim.part.new({ name: ' Part  x ' }); t2.part = sim.part.get().name;
ok(t2.asm === 'Trimmed?' && t2.part === 'Part  x', 'C57: titles are trimmed in assembly.new and part.new as in app.new · ' + JSON.stringify(t2));
await sim.assembly.open(); sim.assembly.new({ title: 'Empty but named' }); sim.app.setMode('line'); await sim.assembly.open();
ok(sim.app.state().title === 'Empty but named', `C59: an empty assembly is still "the assembly last worked on": reopened with its title (${sim.app.state().title})`);

// ======== C61: a ref that is not a feature at all
sim.app.setMode('line'); sim.app.new({ title: 'C61' }); const c61 = sim.line.add({ preset: 'conv' });
const r61 = {};
for (const [n, f] of [['mates.allowed', () => sim.mates.allowed({}, { item: c61.id, face: 'top' })], ['mates.add', () => sim.mates.add({ type: 'coin', refs: [{}, { item: c61.id, face: 'top' }] })], ['measure.between', () => sim.measure.between({ a: {}, b: { item: c61.id, face: 'top' } })], ['measure.entity', () => sim.measure.entity({})]]) {
  const y = await err(f); r61[n] = y ? `${y.code}${/undefined/.test(y.message) ? ' (says "component undefined")' : ''}` : 'ok';
}
ok(Object.values(r61).every(v => v === 'BAD_ARG'), 'C61: a ref that is not a feature ({}) is BAD_ARG "is not a feature" for mates.allowed and mates.add, as for measure.between / entity · ' + JSON.stringify(r61));
ok(!unhandled.length, 'no unhandled rejections ' + unhandled.join(' | '));
H.end();
