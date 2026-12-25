// Agent B, round 2: regression tests for the fixes of C's round-1 bugs and the API gaps closed with them,
// without the CAD kernel (Layout, Help, view, record, events, batch). The kernel side is in ui87.
// - sim.version; error codes say which one to retry (BUSY) and which not (REFUSED);
// - sim.app.batch: several calls are one Undo step; a throw inside takes them all back;
// - 'error' events: a failed call, a mate that stops being satisfied;
// - Layout: hide/show with line.update({ hidden }), fixed components keep their pose, names of spaces,
//   detach of a free component adds no Undo step (and one attached by a mate is attached), a failed update
//   keeps the selection, clear messages for wrong refs and refused loadDocument;
// - run.sensors(): cameras and inspections, the returns line matches;
// - view.screenshot({ width, height }) leaves the view as it was; record.stop({ wait }) gives the file;
//   Pack and Go as an object, opened again with loadDocument;
// - Help: F1 in the Mate PropertyManager, search without diacritics, whole words, ranking, snippets in the
//   text's case, highlights, Back and Forward (buttons, Alt+arrows, sim.help.back/forward), the describe() row.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage({ record: true }), { ok, sim, w, d, err, S, key } = P;
const u = () => sim.app.state().undo, doc = () => JSON.stringify(S.doc);

// ---- version and codes
ok(sim.version === sim.app.version().api && Object.isFrozen(sim), 'sim.version is the API version (' + sim.version + ')');
ok(/try again later/i.test(sim.errorCodes.BUSY) && /does not help/i.test(sim.errorCodes.REFUSED), 'the codes say BUSY is worth retrying, REFUSED is not');

// ---- batch
sim.app.new({ title: 'B86' });
let u0 = u();
const made = await sim.app.batch(() => {
  const c = sim.line.add({ preset: 'conv', pos: [0, 0, 0] });
  sim.line.update(c.id, { params: { v: 333 } });
  sim.line.add({ preset: 'box', on: c.id });
  return c.id;
});
ok(typeof made === 'string' && u() === u0 + 1 && S.doc.items.length === 2 && sim.line.get(made).params.v === 333, 'batch: three calls, one Undo step, resolves with what fn returns');
sim.app.undo();
ok(S.doc.items.length === 0 && u() === u0, 'one Undo takes the whole batch back');
sim.app.redo();
ok(S.doc.items.length === 2, 'and Redo gives it again');
const conv = sim.line.list({ type: 'conveyor' })[0];
u0 = u(); let before = doc();
let e = await err(() => sim.app.batch(async () => { sim.line.add({ preset: 'post', pos: [0, 900, 0] }); await P.sleep(5); sim.line.update(conv.id, { params: { nope: 1 } }); }));
ok(e && e.code === 'BAD_ARG' && doc() === before && u() === u0, 'batch: a call that throws inside takes back what fn did, the error passes on · ' + (e && e.code));
e = await err(() => sim.app.batch(() => { sim.app.setMode('assembly'); }));
ok(e && e.code === 'REFUSED' && /one mode/.test(e.message), 'batch: leaving the mode inside is refused (said, not silent)');
sim.app.setMode('line');
ok((await err(() => sim.app.batch(5))).code === 'BAD_ARG', 'batch: fn must be a function');

// ---- error events
const errs = []; const offE = sim.app.on('error', x => errs.push(x));
await err(() => sim.line.get('nope'));
ok(errs.length === 1 && errs[0].source === 'api' && errs[0].fn === 'sim.line.get' && errs[0].code === 'NOT_FOUND', "'error' fires when a call fails: { source: 'api', fn, code, message }");
const post = sim.line.add({ preset: 'post', pos: [1500, 0, 0] });
const fp = sim.mates.features(post.id, { normal: [0, 0, -1], limit: 1 })[0].ref, fc = sim.mates.features(conv.id, { normal: [0, 0, 1], limit: 1 })[0].ref;
const dm = sim.mates.add({ type: 'dist', refs: [fp, fc], value: 100 });
await P.sleep(20); errs.length = 0;
const lk = sim.mates.add({ type: 'dist', refs: [fp, fc], value: 300 }); // contradicts the first
await P.sleep(30);
ok(errs.some(x => x.source === 'mates' && [dm.id, lk.id].includes(x.mate)), "'error' fires when a mate stops being satisfied · " + JSON.stringify(errs.map(x => x.source + ':' + x.mate)));
sim.mates.remove(lk.id); offE();

// ---- Layout: hidden, fixed, names, detach, selection
u0 = u();
let g = sim.line.update(post.id, { hidden: true });
const shown = id => { let v = false; P.A.world.rt.get(id).g.traverse(o => { if (o.isMesh && o.userData.id === id && o.visible) v = true; }); return v; };
ok(g.hidden === true && u() === u0 + 1 && !shown(post.id), 'line.update({ hidden: true }) hides it (one Undo step)');
g = sim.line.update(post.id, { hidden: false });
ok(!g.hidden && shown(post.id), 'and hidden: false shows it again');
u0 = u(); sim.line.update(post.id, { hidden: false }); ok(u() === u0, 'showing a shown component: no Undo step');
sim.line.fix(conv.id);
const w0 = JSON.stringify(sim.line.get(conv.id).world);
e = await err(() => sim.line.update(conv.id, { rot: [0, 0, 30] }));
ok(e && e.code === 'REFUSED' && /fixed/.test(e.message) && JSON.stringify(sim.line.get(conv.id).world) === w0, 'a fixed component keeps its rotation too (line.update rot refused)');
ok(sim.line.update(conv.id, { name: 'Fixed belt', pos: sim.line.get(conv.id).pos }).name === 'Fixed belt', 'a fixed component can still be renamed (its own position given back is not a move)');
sim.line.float(conv.id);
e = await err(() => sim.line.add({ preset: 'post', name: '  ' }));
ok(e && e.code === 'BAD_ARG', 'line.add: a name of spaces is BAD_ARG');
ok(sim.line.add({ preset: 'post', name: '  Trimmed  ', pos: [3000, 3000, 0] }).name === 'Trimmed', 'line.add trims the name');
const free = sim.line.add({ preset: 'post', pos: [-3000, 2000, 0] });
u0 = u(); sim.line.detach(free.id); ok(u() === u0, 'detach of a component that is neither mounted nor mated: no Undo step');
ok(sim.line.get(post.id).parent && sim.line.get(post.id).parent.id === conv.id, 'a component mated to another moves with it (parent set by the mate)');
sim.mates.remove(dm.id);
ok(sim.line.get(post.id).parent && sim.line.get(post.id).parent.id === conv.id, 'removing the mate leaves it moving with that component (as Properties › Moves with shows)');
u0 = u(); sim.line.detach(post.id); ok(u() === u0 + 1 && !sim.line.get(post.id).parent, 'so detach has something to do: one Undo step, parent cleared');
const box = sim.line.list({ type: 'product' })[0];
sim.mates.add({ type: 'coin', refs: [{ item: box.id, face: 'bottom' }, { item: conv.id, face: 'top' }] });
sim.app.select(free.id); u0 = u(); before = doc();
e = await err(() => sim.line.update(box.id, { name: 'Up', pos: [box.pos[0], box.pos[1], 500] }));
ok(e && e.code === 'REFUSED' && S.sel === free.id && doc() === before && u() === u0, 'a refused update leaves the document, Undo and the selection as they were · sel ' + S.sel);
e = await err(() => sim.mates.add({ type: 'coin', refs: [{ item: box.id, face: 'top' }, 7] }));
ok(e && e.code === 'BAD_ARG' && /refs\[1\] must be an object, not number/.test(e.message), 'a ref of the wrong type is named by its index · ' + (e && e.message));
e = await err(() => sim.mates.add({ type: 'coin', refs: [{ id: conv.id, k: 'plane' }, { item: box.id, face: 'top' }] }));
ok(e && /refs\[0\] is incomplete/.test(e.message), 'an incomplete ref is called incomplete · ' + (e && e.message));
e = await err(() => sim.app.loadDocument({ kind: 'pack' }));
ok(e && /^sim\.app\.loadDocument/.test(e.message), 'every loadDocument error names the function · ' + (e && e.message));

// ---- sensors: cameras and inspections
sim.line.loadSample();
sim.run.advance(4);
const sn = sim.run.sensors();
ok(sn.cameras.length && sn.cameras.every(c => Object.keys(c).sort().join() === 'id,inView,name') && sn.inspections.length === sn.cameras.length && sn.inspections.every(c => 'triggers' in c && 'ng' in c && 'last' in c), 'sensors: cameras { id, name, inView } and inspections per camera');
const rl = sim.help.api('sim.run.sensors').returns;
ok(Object.keys(sn).every(k => rl.includes(k + ':') || rl.includes(k + ',')), 'every field of sensors() is in its returns line');
sim.run.reset();

// ---- screenshot size, record file, Pack and Go
const cv = d.querySelector('#stage canvas'), cw = cv.width, ch = cv.height;
const shot = sim.view.screenshot({ width: 320, height: 200 });
ok(shot.width === 320 && shot.height === 200 && /^data:image\/png/.test(shot.dataUrl) && cv.width === cw && cv.height === ch, `screenshot({ width, height }) renders at that size and gives the view its size back (${cw}×${ch})`);
const sh2 = sim.view.screenshot({ width: 400 });
ok(sh2.width === 400 && Math.abs(sh2.height - Math.round(400 * ch / cw)) <= 1, 'screenshot({ width }) keeps the view\'s proportions · ' + sh2.height);
ok((await err(() => sim.view.screenshot({ width: 5 }))).code === 'BAD_ARG', 'screenshot: a width below 16 is BAD_ARG');
sim.record.start(); await P.sleep(60);
ok((await err(() => sim.view.screenshot({ width: 300, height: 300 }))).code === 'REFUSED', 'screenshot of another size while recording: REFUSED (it would show in the video)');
const vid = await sim.record.stop({ wait: true });
ok(vid.recording === false && /\.(webm|mp4)$/.test(vid.name) && vid.size > 0 && /^video\//.test(vid.mime), 'record.stop({ wait: true }) resolves with the file name, size and mime · ' + JSON.stringify(vid));
ok(JSON.stringify(sim.record.last()) === JSON.stringify({ name: vid.name, size: vid.size, mime: vid.mime, seconds: sim.record.last().seconds }), 'record.last() gives the same file');
const pk = await sim.library.packAndGo();
ok(pk.file.kind === 'pack' && /\.pack\.json$/.test(pk.name) && pk.file.line.items.length === S.doc.items.length && pk.components === pk.file.components.length, 'library.packAndGo() gives the Pack and Go file as an object, no download · ' + pk.name);
const ids0 = sim.line.list().map(i => i.id).join();
sim.app.new({ title: 'Empty' });
ok((await err(() => sim.library.packAndGo())).code === 'REFUSED', 'Pack and Go of an empty line: REFUSED');
await sim.app.loadDocument(pk.file);
ok(sim.line.list().map(i => i.id).join() === ids0, 'the packed file opens again with loadDocument, the same components');

// ---- Help
sim.app.select(sim.line.list()[0].id); key('m'); key('F1');
ok(sim.help.state().topic === 'mates' && sim.help.state().contextTopic === 'mates', 'F1 in the Mate PropertyManager: the Mates topic (contextTopic too)');
key('Escape'); key('Escape');
const ids = q => sim.help.search(q).map(x => x.id).sort().join();
ok(ids('lap rap') === ids('lắp ráp') && ids('Lắp Ráp') === ids('lắp ráp') && ids('lap rap').length > 0, 'search folds diacritics and case ("lap rap" = "Lắp Ráp")');
ok(ids('dong co') === ids('động cơ'), 'đ is folded to d');
const back = sim.help.search('bac');
ok(back.every(x => !/\bback\b/i.test(sim.help.topic(x.id).text) || /bậc|bac\b/i.test(sim.help.topic(x.id).text)), 'a short word matches whole words only ("bac" is not "back")');
ok(sim.help.search('Mate')[0].id !== 'api' && sim.help.search('sim.line.add(')[0].id === 'api', 'plain words rank the user topics first; a query that looks like code finds the API reference first');
const sp = sim.help.search('Pack and Go')[0];
ok(sp.id === 'library' && sp.snippet.includes('Pack and Go'), 'Pack and Go: the library topic first, the snippet in the text\'s case · ' + sp.snippet.slice(0, 60));
sim.help.open('line'); sim.help.search('lap rap');
ok([...d.querySelectorAll('#helpDoc .hres mark')].some(m => /lắp|ráp/i.test(m.textContent)), 'the results highlight "lắp ráp" for "lap rap"');
sim.help.close();
sim.help.open('start');
ok(d.getElementById('helpBack').disabled && d.getElementById('helpFwd').disabled, 'Back and Forward are off when Help opens');
sim.help.open('keys'); sim.help.open('mates');
ok(JSON.stringify(sim.help.state().back) === '["start","keys"]', 'help.state().back lists the topics before');
let r = sim.help.back(); ok(r.moved && r.topic === 'keys' && !d.getElementById('helpFwd').disabled, 'sim.help.back(): the topic before, Forward on');
d.getElementById('helpBack').click(); ok(sim.help.state().topic === 'start', 'the ‹ button goes back again');
key('ArrowRight', { altKey: true, target: d.getElementById('helpQ') }); ok(sim.help.state().topic === 'keys', 'Alt+→ goes forward');
r = sim.help.forward(); ok(r.moved && r.topic === 'mates' && d.getElementById('helpFwd').disabled, 'sim.help.forward() to the last one, then Forward is off');
ok(sim.help.forward().moved === false, 'forward with nothing ahead: moved false');
sim.help.open('api');
ok(!!d.getElementById('help-fn-sim-describe') && [...d.querySelectorAll('#helpDoc h3')].some(h => h.textContent === 'sim (top level)'), 'sim.describe has its heading and id in the API topic');
sim.help.close();
ok(/Save Part/.test(sim.help.topic('keys').text) && /Alt\+←/.test(sim.help.topic('keys').text), 'the keys topic says what Ctrl+S saves in Part and lists Help Back/Forward');
P.end();
