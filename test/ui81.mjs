// Agent C: a demanding Layout session through window.sim only.
// - every changing call is exactly one Undo step; Undo gives back the document as it was, Redo as it became;
// - calls that change nothing add no Undo step; calls that fail leave the document, the Undo stack and the
//   selection as they were;
// - while the simulation runs (Play) or stands paused mid-run, every editing call throws BUSY with the reset
//   hint, and the reading calls still answer (getDocument gives the design, not the run's poses);
// - ids stay the same across getDocument/loadDocument, Undo of a delete, and Redo; copies get new ids;
// - fixed means fixed for every way of moving; names are checked the same way by add and update;
// - what the API does shows in the Properties panel and the Assembly Tree, and what the user does there shows
//   in the API; events fire for both; a handler that throws does not stop the others;
// - no unhandled Promise rejection, no console error.
import { simPage } from './lib/sim-page.mjs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const P = await simPage(), { ok, sim, w, d, err, S, key } = P;
const u = () => sim.app.state().undo, doc = () => JSON.stringify(S.doc);

sim.app.new({ title: 'C line' });
const conv = sim.line.add({ preset: 'conv', name: 'Infeed', pos: [0, 0, 0] });
const conv2 = sim.line.add({ preset: 'convRoll', name: 'Outfeed', pos: [2400, 0, 0] });
const base = sim.line.add({ preset: 'base', pos: [0, 1500, 0] });
const table = sim.line.add({ preset: 'rot', on: base.id });
const post = sim.line.add({ preset: 'post', pos: [1200, -900, 0] });
const box = sim.line.add({ preset: 'box', on: conv.id, pos: [-500, 0, 0] });

// ---- one Undo step per changing call, Undo and Redo exact
let mateId = null, copyId = null;
const calls = [
  ['app.setTitle', () => sim.app.setTitle('C line 2')],
  ['line.add', () => sim.line.add({ preset: 'can', on: conv2.id })],
  ['line.update (name, params, pos)', () => sim.line.update(conv2.id, { name: 'Out 2', params: { v: 180, end: 'remove' }, pos: [2500, 50, 0] })],
  ['line.move by', () => sim.line.move(post.id, { by: [100, 0, 0] })],
  ['line.move to', () => sim.line.move(post.id, { to: [1500, -800, 0] })],
  ['line.rotate by', () => sim.line.rotate(post.id, { by: [0, 0, 30] })],
  ['line.rotate to', () => sim.line.rotate(post.id, { to: [0, 0, 45] })],
  ['line.duplicate', () => { copyId = sim.line.duplicate(post.id).id; }],
  ['line.detach', () => sim.line.detach(box.id)],
  ['line.attach', () => sim.line.attach(box.id, { to: conv.id })],
  ['line.fix', () => sim.line.update(post.id, { fixed: true })],
  ['line.float', () => sim.line.update(post.id, { fixed: false })],
  ['mates.add', () => { mateId = sim.mates.add({ type: 'coin', refs: [{ item: box.id, face: 'bottom' }, { item: conv.id, face: 'top' }] }).id; }],
  ['mates.update', () => sim.mates.update(sim.mates.add({ type: 'dist', refs: [sim.mates.features(post.id, { normal: [0, 0, 1], limit: 1 })[0].ref, sim.mates.features(conv.id, { normal: [0, 0, 1], near: [0, 0, 800], limit: 1 })[0].ref], value: 300 }).id, { value: 350 }), 2],
  ['mates.remove', () => sim.mates.remove(sim.mates.list().find(m => m.type === 'dist').id)],
  ['line.remove (with what is mounted on it)', () => sim.line.remove(base.id)],
  ['library.insert', () => sim.library.insert(sim.library.list()[0].id, { pos: [0, -2000, 0] })],
  ['line.loadSample', () => sim.line.loadSample()],
  ['app.new', () => sim.app.new({ title: 'Empty' })],
];
for (const [name, fn, steps = 1] of calls) {
  const u0 = u(), before = doc();
  fn();
  const after = doc(), n = u() - u0;
  let undone = null, redone = null;
  if (n >= 1) { for (let i = 0; i < n; i++) sim.app.undo(); undone = doc() === before; for (let i = 0; i < n; i++) sim.app.redo(); redone = doc() === after; }
  ok(n === steps && undone && redone, `${name}: ${steps === 1 ? 'one Undo step' : steps + ' Undo steps (two calls)'}, Undo gives the document back, Redo gives it again · steps ${n}, undo ${undone}, redo ${redone}`);
}
sim.app.undo(); sim.app.undo(); // back before app.new and loadSample
ok(S.doc.title === 'C line 2' && S.doc.items.some(i => i.id === conv.id), 'two Undos after loadSample and new: the line built above is back');

// ---- calls that change nothing add no Undo step
const noop = [
  ['update with an empty patch', () => sim.line.update(conv.id, {})],
  ['update with the same name', () => sim.line.update(conv.id, { name: sim.line.get(conv.id).name })],
  ['fix a fixed component', () => { sim.line.update(conv.id, { fixed: true }); const u1 = u(); sim.line.update(conv.id, { fixed: true }); return u1; }],
  ['detach a component that is not attached', () => sim.line.detach(post.id)],
  ['select', () => sim.app.select(post.id)],
  ['reading calls', () => { sim.line.list(); sim.line.get(conv.id); sim.mates.list(); sim.mates.dof(); sim.app.getDocument(); sim.run.poses(); sim.run.equipment(); }],
];
for (const [name, fn] of noop) { const u0 = u(); const r = fn(); ok(u() === (typeof r === 'number' ? r : u0), `${name}: no Undo step`); }

// ---- failed calls change nothing (document, Undo stack, selection)
sim.app.select(post.id);
const failing = [
  ['a bad parameter after a good one', () => sim.line.update(conv2.id, { name: 'Zzz', params: { v: 200, nope: 1 } })],
  ['a name and a position the mates refuse', () => sim.line.update(box.id, { name: 'Lifted', pos: [-500, 0, 400] })],
  ['moving a fixed component', () => sim.line.move(conv.id, { by: [10, 0, 0] })],
  ['a conveyor mounted on a post', () => sim.line.add({ preset: 'conv', on: post.id })],
  ['attaching to itself', () => sim.line.attach(post.id, { to: post.id })],
  ['a mate that cannot be made', () => sim.mates.add({ type: 'gear', refs: [{ item: box.id, face: 'top' }, { item: conv.id, face: 'top' }] })],
  ['a mate update with a bad value', () => sim.mates.update(mateId, { value: 5 })],
  ['an unknown mate', () => sim.mates.remove('m-nope')],
  ['loading something that is not a document', () => sim.app.loadDocument({ hello: 1 })],
  ['a library component that is not there', () => sim.library.insert('nope')],
  ['an empty title', () => sim.app.setTitle('  ')],
];
for (const [name, fn] of failing) {
  const u0 = u(), before = doc(), sel = S.sel;
  const e = await err(fn);
  const what = [doc() !== before && 'document', u() !== u0 && 'Undo stack', S.sel !== sel && 'selection', S.mate && 'a Mate PropertyManager left open'].filter(Boolean);
  ok(e && e.name === 'SimError' && !what.length, `${name}: ${e ? e.code : 'no error'}, nothing changed${what.length ? ' · CHANGED: ' + what.join(', ') : ''} · ${e && e.message}`);
}
// a name of spaces: update refuses it, add should too
const eUpd = await err(() => sim.line.update(post.id, { name: '   ' }));
const n0 = S.doc.items.length, eAdd = await err(() => sim.line.add({ preset: 'post', name: '   ' }));
ok(eUpd && eUpd.code === 'BAD_ARG' && eAdd && eAdd.code === 'BAD_ARG' && S.doc.items.length === n0, 'a name of spaces is refused by line.add as by line.update · add: ' + (eAdd ? eAdd.code : 'accepted, name "' + (S.doc.items[S.doc.items.length - 1] || {}).name + '"'));
if (!eAdd) sim.app.undo();
// fixed means fixed: line.move refuses a fixed component, so line.update({ pos }) and line.rotate should too
const cw = sim.line.get(conv.id).world;
const eMove = await err(() => sim.line.move(conv.id, { to: [0, 300, 0] })), eUpdPos = await err(() => sim.line.update(conv.id, { pos: [0, 300, 0] }));
ok(eMove && eMove.code === 'REFUSED' && eUpdPos && eUpdPos.code === 'REFUSED' && JSON.stringify(sim.line.get(conv.id).world) === JSON.stringify(cw), 'a fixed component is not moved by line.update({ pos }) either (line.move refuses it) · update: ' + (eUpdPos ? eUpdPos.code : 'moved it to ' + JSON.stringify(sim.line.get(conv.id).world.pos)));
if (!eUpdPos) sim.app.undo();

// ---- BUSY during a run (running and paused), reads still answer
const design = JSON.stringify(sim.app.getDocument());
const edits = {
  'app.new': () => sim.app.new(), 'app.setTitle': () => sim.app.setTitle('x'), 'app.undo': () => sim.app.undo(), 'app.redo': () => sim.app.redo(),
  'app.loadDocument': () => sim.app.loadDocument(JSON.parse(design)),
  'line.add': () => sim.line.add({ preset: 'box' }), 'line.update': () => sim.line.update(post.id, { name: 'x' }), 'line.move': () => sim.line.move(post.id, { by: [1, 0, 0] }),
  'line.rotate': () => sim.line.rotate(post.id, { by: [0, 0, 5] }), 'line.remove': () => sim.line.remove(post.id), 'line.duplicate': () => sim.line.duplicate(post.id),
  'line.attach': () => sim.line.attach(post.id, { to: conv.id }), 'line.detach': () => sim.line.detach(box.id), 'line.fix': () => sim.line.update(post.id, { fixed: true }), 'line.float': () => sim.line.update(conv.id, { fixed: false }),
  'line.loadSample': () => sim.line.loadSample(),
  'mates.add': () => sim.mates.add({ type: 'coin', refs: [{ item: post.id, face: 'bottom' }, { item: conv.id, face: 'top' }] }), 'mates.update': () => sim.mates.update(mateId, {}), 'mates.remove': () => sim.mates.remove(mateId),
  'library.insert': () => sim.library.insert(sim.library.list()[0].id),
};
for (const how of ['running', 'paused']) {
  if (how === 'running') sim.run.play(); else { sim.run.pause(); sim.run.advance(2); }
  ok(sim.run.time().state === how, `the run is ${how}`);
  const bad = [];
  for (const [name, fn] of Object.entries(edits)) {
    const before = doc(), e = await err(fn);
    if (!(e && e.code === 'RUNNING' && e.details.fix === 'sim.run.reset()' && /sim\.run\.reset\(\)/.test(e.message) && doc() === before)) bad.push(`${name}: ${e ? e.code : 'ran'}`);
  }
  ok(!bad.length, `${how}: every editing call throws RUNNING (was BUSY; with sim.run.reset()) and changes nothing · ${bad.join(', ')}`);
  ok(Array.isArray(sim.line.list()) && sim.line.get(conv.id) && sim.run.poses().length && sim.run.equipment() && sim.mates.list() && JSON.stringify(sim.app.getDocument()) === design, `${how}: reading calls answer, getDocument gives the design`);
}
sim.run.reset();
ok(sim.run.time().state === 'ready' && JSON.stringify(sim.app.getDocument()) === design, 'reset: the design is back');

// ---- ids
const ids = () => sim.line.list().map(i => i.id).join(), mids = () => sim.mates.list().map(m => m.id).join();
const i0 = ids(), m0 = mids();
await sim.app.loadDocument(sim.app.getDocument());
ok(ids() === i0 && mids() === m0, 'ids of components and mates are the same after getDocument → loadDocument');
const gone = sim.line.remove(conv.id).removed; sim.app.undo();
ok(ids() === i0 && mids() === m0 && gone.includes(box.id), 'Undo of a delete brings back the same ids (with what was mounted on it)');
sim.app.redo(); sim.app.undo(); ok(ids() === i0, 'Redo then Undo: the same ids');
const cp = sim.line.duplicate(post.id); ok(!i0.split(',').includes(cp.id) && cp.id !== post.id, 'a copy gets a new id'); sim.app.undo();
const asJSON = JSON.parse(JSON.stringify(sim.app.getDocument())); sim.app.new(); await sim.app.loadDocument(asJSON);
ok(ids() === i0, 'a document saved as JSON text and loaded again keeps its ids');

// ---- the UI and the API see the same thing
sim.app.select(conv2.id);
const pane = k => d.querySelector(`#pane [data-k="${k}"]`);
sim.line.update(conv2.id, { name: 'By API', params: { v: 321 } });
ok(pane('name') && pane('name').value === 'By API' && pane('p.v').value.replace(/\s/g, '') === '321', 'an API change shows in the Properties panel');
pane('p.v').value = '111'; pane('p.v').dispatchEvent(new w.Event('change', { bubbles: true }));
pane('name').value = 'By hand'; pane('name').dispatchEvent(new w.Event('change', { bubbles: true }));
ok(sim.line.get(conv2.id).params.v === 111 && sim.line.get(conv2.id).name === 'By hand', 'a change typed in the Properties panel shows in the API');
d.querySelector('[data-tab="tree"]').click();
sim.line.update(conv2.id, { name: 'Tree check' });
ok(d.getElementById('pane').textContent.includes('Tree check'), 'the Assembly Tree shows the API rename');
d.querySelector('[data-tab="prop"]').click();
const t = d.getElementById('title'); t.value = 'Typed title'; t.dispatchEvent(new w.Event('change', { bubbles: true }));
ok(sim.app.state().title === 'Typed title' && sim.app.getDocument().title === 'Typed title', 'the title typed on the toolbar is the document title in the API');

// ---- events
const ev = [], push = name => x => ev.push([name, x]);
const offs = ['change', 'mode', 'select', 'run', 'toast'].map(n => sim.app.on(n, push(n)));
sim.app.on('change', () => { throw new Error('a broken handler'); });
const flush = async () => { await P.sleep(80); return ev.splice(0); };
sim.line.update(post.id, { name: 'Evented' });
let got = await flush();
ok(got.some(([n]) => n === 'change'), 'change fires after an API change (a throwing handler does not stop it)');
key('Delete'); got = await flush();
ok(got.some(([n]) => n === 'change') && got.some(([n, x]) => n === 'toast'), 'change and toast fire after the user deletes with the Delete key');
sim.app.undo(); await flush();
sim.app.select(conv.id); got = await flush(); ok(got.some(([n, x]) => n === 'select' && x.id === conv.id), 'select fires with the id');
sim.run.step(2); got = await flush(); ok(got.some(([n, x]) => n === 'run' && x.state === 'paused'), 'run fires when Step starts the run (paused)');
sim.run.reset(); got = await flush(); ok(got.some(([n, x]) => n === 'run' && x.state === 'ready'), 'run fires on reset (ready)');
sim.app.setMode('assembly'); got = await flush(); ok(got.some(([n, x]) => n === 'mode' && x.from === 'line' && x.to === 'assembly'), 'mode fires on a switch');
sim.app.setMode('line'); await flush();
offs.forEach(f => f());
sim.line.update(post.id, { name: 'Silent' }); got = await flush(); ok(!got.length, 'after the returned off functions, no handler is called');

await P.sleep(50);
ok(!unhandled.length, 'no unhandled Promise rejection · ' + unhandled.join(' | '));
P.end();
