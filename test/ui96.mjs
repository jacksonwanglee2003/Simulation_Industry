// Agent C round 3 — the public API in Layout, without the CAD kernel: B's round-1/2 fixes checked around their
// edges, and the gaps B closed.
// - sim.app.batch: nested batches, an inner batch that throws and is caught, a throw after an await, the error the
//   caller threw comes back unchanged, two batches at the same time (each all or nothing), a run started inside a
//   batch that then throws, Undo inside a batch, a batch that changes nothing, leaving the mode, BUSY in a run;
// - REFUSED vs BUSY: every editing call with a Mate PropertyManager open (REFUSED), paused mid-run and running (BUSY);
//   the calls that replace the document treat an open Mate PropertyManager the same way;
// - 'error' events: from sync and async calls, once per failure, not for a call that worked; off() stops them;
// - sim.app.version().api and sim.app.version() agree; sim.describe with every form of a name (namespace with 'sim.', '');
// - Help search: unaccented words, upper case, code-like queries, the snippet shows the words searched; Back /
//   Forward history (same topic twice, Back then a new topic clears Forward, closed panel);
// - line.update: { hidden } (one step, none when unchanged, with pos, Undo, BUSY in a run, the run still feeds),
//   a fixed component (pos / rot / params / attach), names of spaces in every call that takes a name.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, S, A, err } = P;
const u = () => sim.app.state().undo;
const tick = () => new Promise(r => setTimeout(r, 5));
const names = () => sim.line.list().map(i => i.name).join();

// ======== sim.app.batch
sim.app.new({ title: 'C96 batch' });
let u0 = u(), n0 = sim.line.list().length;
await sim.app.batch(async () => {
  sim.line.add({ preset: 'conv' });
  await sim.app.batch(() => { sim.line.add({ preset: 'box' }); sim.line.add({ preset: 'box' }); });
  sim.line.add({ preset: 'post' });
});
ok(u() === u0 + 1 && sim.line.list().length === n0 + 4, `a batch with a batch inside: one Undo step for all 4 adds (${u() - u0})`);
sim.app.undo();
ok(sim.line.list().length === n0, 'one Undo takes all 4 back');

u0 = u();
let inner = null;
await sim.app.batch(async () => {
  sim.line.add({ preset: 'conv', name: 'Keep A' });
  try { await sim.app.batch(() => { sim.line.add({ preset: 'box', name: 'Drop' }); throw new Error('inner'); }); } catch (e) { inner = e; }
  sim.line.add({ preset: 'post', name: 'Keep B' });
});
ok(inner && u() === u0 + 1 && names() === 'Keep A,Drop,Keep B', `(rewritten round 11 to the one-transaction rule: only the outermost batch is a transaction, a batch started while it works joins it and takes nothing back by itself) an inner batch that throws (caught by the outer one): it rejects, nothing is taken back, the outer batch is one step (${names()})`);
sim.app.undo();

u0 = u(); n0 = sim.line.list().length;
const rd0 = sim.app.state().redo; // B r8 (C84): a failed batch keeps the Redo stack as it was
const late = new Error('late failure');
let e = await err(() => sim.app.batch(async () => { sim.line.add({ preset: 'conv' }); await tick(); sim.line.add({ preset: 'box' }); await tick(); throw late; }));
ok(e && sim.line.list().length === n0 && u() === u0 && sim.app.state().redo === rd0, 'a throw after two awaits: everything the batch did is taken back, no Undo or Redo step');
ok(e === late || (e && e.message === 'late failure' && e.code !== 'INTERNAL'), `the error the caller threw comes back as it was (the summary: "the error is passed on"), not as an INTERNAL error of the app (got ${e && e.code}: ${e && e.message})`);
const fromApi = await err(() => sim.app.batch(() => { sim.line.add({ preset: 'conv' }); sim.line.add({ preset: 'nope' }); }));
ok(fromApi && fromApi.code === 'NOT_FOUND' && /^sim\.line\.add: no preset nope/.test(fromApi.message) && sim.line.list().length === n0, 'a failing API call inside: its own SimError (NOT_FOUND, its own message) comes out, the add before it is taken back');

// two batches at the same time: each one is all or nothing
sim.app.new({ title: 'C96 two batches' }); u0 = u();
const two = await Promise.allSettled([
  sim.app.batch(async () => { sim.line.add({ preset: 'conv', name: 'A1' }); await tick(); sim.line.add({ preset: 'conv', name: 'A2' }); await tick(); }),
  sim.app.batch(async () => { sim.line.add({ preset: 'box', name: 'B1' }); await tick(); await tick(); await tick(); throw new Error('B fails'); }),
]);
const after2 = names();
ok(two[0].status === 'fulfilled' && two[1].status === 'rejected' && after2 === 'A1,B1,A2' && u() === u0 + 1, `(rewritten round 11 to the one-transaction rule: only the outermost batch is a transaction, a batch started while it works joins it and takes nothing back by itself) two batches at once, the second throws after the first finished: the second joined the first, so it rejects and the first (whose step it is part of) keeps B1, one step (now: ${after2}, ${two.map(x => x.status).join('/')}, steps ${u() - u0})`);
sim.app.new({ title: 'C96 two batches ok' }); u0 = u();
const two2 = await Promise.allSettled([
  sim.app.batch(async () => { sim.line.add({ preset: 'conv', name: 'A1' }); await tick(); sim.line.add({ preset: 'conv', name: 'A2' }); }),
  sim.app.batch(async () => { sim.line.add({ preset: 'box', name: 'B1' }); await tick(); await tick(); sim.line.add({ preset: 'box', name: 'B2' }); }),
]);
const ok2 = two2.filter(x => x.status === 'fulfilled').length, busy2 = two2.filter(x => x.status === 'rejected' && x.reason.code === 'BUSY').length;
sim.app.undo(); const afterUndo = names();
ok(ok2 === 2 && busy2 === 0 && afterUndo === '', `(rewritten round 11 to the one-transaction rule: only the outermost batch is a transaction, a batch started while it works joins it and takes nothing back by itself) two batches at once that both succeed: the second joined the first, so they are one step and one Undo takes both back (after one Undo: '${afterUndo}')`);

// a run started inside a batch that then throws
sim.app.new({ title: 'C96 run in batch' }); n0 = sim.line.list().length;
e = await err(() => sim.app.batch(() => { sim.line.add({ preset: 'conv', name: 'Feeder', params: { feed: 1 } }); sim.run.advance(2); throw new Error('after the run'); }));
const midNames = names(), midRun = sim.run.time().state;
sim.run.reset();
ok(e && !/Feeder/.test(names()), `a batch that adds a conveyor, runs 2 s and throws: after sim.run.reset() the conveyor stays taken back (after the throw: '${midNames}', run ${midRun}; after Reset: '${names()}')`);

sim.app.new({ title: 'C96 misc' }); u0 = u();
await sim.app.batch(() => { sim.line.add({ preset: 'conv' }); sim.app.undo(); sim.line.add({ preset: 'box', name: 'Only' }); });
ok(u() === u0 + 1 && names() === 'Only', 'Undo inside a batch: the batch is still one step');
u0 = u(); const val = await sim.app.batch(() => sim.line.list().length);
ok(val === 1 && u() === u0, 'a batch that changes nothing: no Undo step, its value comes back');
e = await err(() => sim.app.batch(() => { sim.line.add({ preset: 'conv' }); sim.app.setMode('assembly'); }));
ok(e && e.code === 'REFUSED' && /one mode/.test(e.message), 'leaving the mode inside a batch: REFUSED, saying to keep a batch in one mode');
sim.app.setMode('line');
sim.run.advance(1);
e = await err(() => sim.app.batch(() => 1));
ok(e && e.code === 'RUNNING', 'a batch during a run: RUNNING (was BUSY)');
sim.run.reset();
ok((await err(() => sim.app.batch('x'))).code === 'BAD_ARG', 'batch of a non-function: BAD_ARG');

// ======== REFUSED vs BUSY across the editing calls
sim.app.new({ title: 'C96 states' });
const c = sim.line.add({ preset: 'conv', params: { feed: 1 } }), box = sim.line.add({ preset: 'box', on: c.id }), cam = sim.line.add({ preset: 'cam', pos: [0, 0, 1500] });
const rule = sim.logic.add({ when: { type: 'start' }, then: [{ do: 'conveyor', id: c.id, run: true }] });
const fa = sim.mates.features(box.id, { normal: [0, 0, -1], limit: 1 })[0].ref, fb = sim.mates.features(c.id, { normal: [0, 0, 1], limit: 1 })[0].ref;
const mt = sim.mates.add({ type: 'coin', refs: [fa, fb] });
const edits = {
  'line.add': () => sim.line.add({ preset: 'box' }), 'line.update': () => sim.line.update(c.id, { name: 'X' }), 'line.move': () => sim.line.move(cam.id, { by: [1, 0, 0] }),
  'line.rotate': () => sim.line.rotate(cam.id, { by: [0, 0, 5] }), 'line.remove': () => sim.line.remove(cam.id), 'line.duplicate': () => sim.line.duplicate(cam.id),
  'line.attach': () => sim.line.attach(cam.id, { to: c.id }), 'line.detach': () => sim.line.detach(box.id), 'line.fix': () => sim.line.update(cam.id, { fixed: true }), 'line.float': () => sim.line.update(cam.id, { fixed: false }),
  'app.new': () => sim.app.new(), 'app.undo': () => sim.app.undo(), 'app.batch': () => sim.app.batch(() => 1),
  'mates.add': () => sim.mates.add({ type: 'coin', refs: [fa, fb] }), 'mates.update': () => sim.mates.update(mt.id, { flip: true }), 'mates.remove': () => sim.mates.remove(mt.id),
  'library.insert': () => sim.library.insert(sim.library.list()[0].id, { pos: [0, 3000, 0] }),
};
const runEdits = { ...edits, 'app.setTitle': () => sim.app.setTitle('T'), 'app.loadDocument': () => sim.app.loadDocument({ items: [], mates: [] }), 'line.loadSample': () => sim.line.loadSample(),
  'logic.add': () => sim.logic.add({ when: { type: 'start' }, then: [{ do: 'conveyor', id: c.id, run: false }] }), 'logic.update': () => sim.logic.update(rule.id, { name: 'r' }), 'logic.remove': () => sim.logic.remove(rule.id),
  'library.updateCopies': () => sim.library.updateCopies(c.id), 'library.edit': () => sim.library.edit(), 'assembly.open': () => sim.assembly.open() };
const codes = { mate: {}, paused: {}, running: {} };
for (const st of Object.keys(codes)) for (const [k, f] of Object.entries(st === 'mate' ? edits : runEdits)) {
  const d0 = JSON.stringify(S.doc);
  if (st === 'mate') A.openMate(); else { sim.run.advance(1); if (st === 'running') sim.run.play(); }
  const x = await err(f);
  codes[st][k] = x ? x.code : 'ok';
  if (sim.app.getMode() !== 'line') sim.app.setMode('line');
  sim.mates.cancel(); sim.run.pause(); sim.run.reset();
  while (JSON.stringify(S.doc) !== d0 && sim.app.undo());
}
const bad = (st, want) => Object.entries(codes[st]).filter(([, v]) => v !== want).map(([k, v]) => `${k}:${v}`);
ok(!bad('mate', 'REFUSED').length, `with a Mate PropertyManager open every editing call is REFUSED (not BUSY, which would be retried for ever) · ${bad('mate', 'REFUSED').join(' ') || 'all REFUSED'}`);
ok(!bad('paused', 'RUNNING').length && !bad('running', 'RUNNING').length, `paused mid-run and running every editing call is RUNNING (was BUSY) with the reset hint · ${[...bad('paused', 'RUNNING'), ...bad('running', 'RUNNING')].join(' ') || 'all RUNNING'}`);
// the calls that replace the whole document, with a Mate PropertyManager open
const repl = {};
for (const [k, f] of Object.entries({ 'app.new': () => sim.app.new(), 'app.loadDocument': () => sim.app.loadDocument({ items: [], mates: [] }), 'line.loadSample': () => sim.line.loadSample() })) {
  sim.app.new({ title: 'C96 replace' }); sim.line.add({ preset: 'conv' }); A.openMate();
  const x = await err(f); repl[k] = x ? x.code : 'ok'; sim.mates.cancel();
}
ok(new Set(Object.values(repl)).size === 1, `app.new, app.loadDocument and line.loadSample treat an open Mate PropertyManager the same way (all REFUSED, or all close it) · ${JSON.stringify(repl)}`);

// ======== 'error' events
sim.app.new({ title: 'C96 errors' });
const got = []; const off = sim.app.on('error', x => got.push(x));
await err(() => sim.line.add({ preset: 'zzz' }));
await err(() => sim.line.get('nobody'));
await err(() => sim.app.loadDocument({ kind: 'nothing' }));
await err(() => sim.part.get());
sim.line.add({ preset: 'conv' });
ok(got.length === 4 && got.every(g => g.source === 'api' && typeof g.fn === 'string' && g.code && g.message.startsWith(g.fn)) && got.map(g => g.code).join() === 'NOT_FOUND,NOT_FOUND,BAD_ARG,WRONG_MODE', `'error' events: one per failed call (sync and async), source api, fn, code, a message that starts with the function; none for a call that worked · ${got.map(g => g.fn + ':' + g.code).join(' ')}`);
off(); await err(() => sim.line.get('nobody'));
ok(got.length === 4, 'after off() no more events');

// ======== versions and describe
ok(typeof sim.app.version().api === 'string' && sim.app.version().api === sim.app.version().api && Object.isFrozen(sim), `sim.app.version().api (${sim.app.version().api}) is the api of sim.app.version()`);
const one = n => { try { return sim.describe(n).map(x => x.name).join(); } catch (x) { return x.code; } };
ok(one('logic.add') === 'sim.logic.add' && one('sim.logic.add') === 'sim.logic.add' && one('describe') === 'sim.describe' && one('sim.describe') === 'sim.describe', 'describe of one function: logic.add, sim.logic.add, describe, sim.describe');
ok(one('sim.logic') === one('logic'), `describe('sim.logic') gives the namespace, as describe('sim.logic.add') gives the function (now: ${one('sim.logic').slice(0, 40)})`);
ok(one('') === 'NOT_FOUND' || one('') === one(undefined), `describe('') is NOT_FOUND or everything, not an empty list (now: ${one('') === '' ? '[]' : one('').slice(0, 30)})`);
ok(one('Logic.add') === 'NOT_FOUND' && one('line.add.x') === 'NOT_FOUND' && one('logic.') === 'NOT_FOUND', 'describe of a wrong name: NOT_FOUND');

// ======== Help search and history
const ids = q => sim.help.search(q).map(r => r.id);
ok(ids('bang tai')[0] === ids('BĂNG TẢI')[0] && ids('bang tai').join() === ids('băng tải').join(), 'search folds case and accents: bang tai = băng tải = BĂNG TẢI');
ok(ids('lap rap').join() === ids('lắp ráp').join() && ids('lap rap')[0] === 'assembly' && ids('kich thuoc').join() === ids('kích thước').join(), 'lap rap = lắp ráp (Assembly first), kich thuoc = kích thước');
ok(ids('cam bien')[0] === 'automation' && ids('xuat step').length >= 3, 'cam bien → the automation topic first; xuat step finds the STEP topics');
ok(ids('sim.mates.add(')[0] === 'api' && ids('sim.run.advance(2)')[0] === 'api' && ids('sim.app.batch')[0] === 'api', 'code-like queries (sim.mates.add(, sim.run.advance(2), sim.app.batch) give the API topic first');
const cs = sim.help.search('Ctrl+S');
ok(cs.length && cs[0].id === 'keys' && /Ctrl\+S\b/.test(cs[0].snippet), `search 'Ctrl+S': the keys topic, and its snippet shows Ctrl+S (now: '${cs[0] && cs[0].snippet}')`);
ok(!ids('').length && !ids('   ').length && !ids('a'.repeat(300)).length, 'an empty, blank or nonsense query: no results, no error');
sim.help.close();
sim.help.open('start'); sim.help.open('keys'); sim.help.open('keys'); sim.help.open('mates');
let hs = sim.help.state();
ok(hs.back.join() === 'start,keys' && !hs.forward.length, 'opening the same topic twice puts it in the history once');
sim.help.back(); sim.help.back(); hs = sim.help.state();
ok(hs.topic === 'start' && hs.forward.join() === 'mates,keys' && !sim.help.back().moved, 'Back twice: start, Forward has mates, keys; a third Back does not move');
sim.help.forward(); sim.help.open('api'); hs = sim.help.state();
ok(hs.topic === 'api' && hs.back.join() === 'start,keys' && !hs.forward.length, 'Forward, then a new topic: Forward is cleared, as in a browser');
sim.help.close(); hs = sim.help.state();
const mv = sim.help.back();
ok(mv.moved || !hs.back.length, `with the panel closed, state().back (${hs.back.join()}) and back() agree: back() moves (opening the panel) or state() lists no topics (back() moved: ${mv.moved})`);

// ======== line.update: hidden, fixed, names
sim.app.new({ title: 'C96 hidden' });
const cv = sim.line.add({ preset: 'conv', params: { feed: 1 } });
u0 = u(); let r = sim.line.update(cv.id, { hidden: true, pos: [100, 0, 0] });
ok(u() === u0 + 1 && r.hidden === true && r.pos[0] === 100 && sim.line.list()[0].hidden === true, 'update({ hidden: true, pos }): one Undo step, hidden and moved');
u0 = u(); sim.line.update(cv.id, { hidden: true });
ok(u() === u0, 'hiding a hidden component: no Undo step');
sim.app.undo();
ok(!sim.line.get(cv.id).hidden && sim.line.get(cv.id).pos[0] === 0, 'Undo shows it again and puts it back');
ok((await err(() => sim.line.update(cv.id, { hidden: 1 }))).code === 'BAD_ARG', 'hidden: 1 → BAD_ARG (a boolean)');
sim.line.update(cv.id, { hidden: true }); sim.run.advance(5);
ok(sim.run.stats().fed === 5, 'a hidden conveyor still feeds in the run');
ok((await err(() => sim.line.update(cv.id, { hidden: false }))).code === 'RUNNING', 'hide/show during a run: RUNNING (was BUSY)');
sim.run.reset();
const post = sim.line.add({ preset: 'post', pos: [1000, 1000, 0] }); sim.line.update(post.id, { fixed: true });
const w0 = JSON.stringify(sim.line.get(post.id).world);
ok(!(await err(() => sim.line.update(post.id, { pos: [1000, 1000, 0], rot: [0, 0, 0], hidden: true }))), 'a fixed component: its own pose given back with hidden: allowed');
ok((await err(() => sim.line.update(post.id, { rot: [0, 0, 10] }))).code === 'REFUSED' && (await err(() => sim.line.move(post.id, { by: [0, 0, 0] }))).code === 'REFUSED' && JSON.stringify(sim.line.get(post.id).world) === w0, 'a fixed component: another rotation or a move is REFUSED, the pose stays');
ok(!(await err(() => sim.line.update(post.id, { params: { H: 900 } }))), 'a fixed component: a parameter change is allowed');
const nm = {};
for (const [k, f] of Object.entries({ 'line.add': () => sim.line.add({ preset: 'box', name: '\t\n ' }), 'line.update': () => sim.line.update(cv.id, { name: '   ' }), 'app.setTitle': () => sim.app.setTitle('   '), 'app.new': () => sim.app.new({ title: '   ' }) })) {
  const x = await err(f); nm[k] = x ? x.code : 'ok:' + JSON.stringify(sim.app.state().title);
}
ok(Object.values(nm).every(v => v === 'BAD_ARG'), `a name or title of spaces is BAD_ARG in every call that takes one (as line.add and setTitle do) · ${JSON.stringify(nm)}`);
P.end();
