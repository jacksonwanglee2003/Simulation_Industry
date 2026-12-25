// Agent B, round 2: regression tests for the fixes of C's round-1 bugs and the API gaps closed with them,
// without the CAD kernel (Layout, Help, view, record, events, batch). The kernel side is in ui87.
// - sim.app.version().api; error codes say which one to retry (BUSY) and which not (REFUSED);
// - sim.app.batch: several calls are one Undo step; a throw inside takes them all back;
// - 'error' events: a failed call, a mate that stops being satisfied;
// - Layout: hide/show with line.update({ hidden }), fixed components keep their pose, names of spaces,
//   detach of a free component adds no Undo step; C18: a mate's OK attaches the part (parent.mate, attaches),
//   deleting that mate frees it in the same Undo step unless the attachment is not the mate's, a failed update
//   keeps the selection, clear messages for wrong refs and refused loadDocument;
// - run.sensors(): cameras and inspections, the returns line matches;
// - view.screenshot({ width, height }) leaves the view as it was; record.stop() (a Promise) gives the file;
//   Pack and Go as an object, opened again with loadDocument;
// - Help: F1 in the Mate PropertyManager, search without diacritics, whole words, ranking, snippets in the
//   text's case, highlights, Back and Forward (buttons, Alt+arrows, sim.help.back/forward), the describe() row.
// Round 2 (C26–C34), beyond C's own checks in ui88–ui95:
// - equipment().cameras[k] is { id, name, inView }; its counts are its row of equipment().inspections (by id), no hidden property;
// - a photo eye on a looping belt: the jump back to the start is not a swept crossing (same count at 3 m/s and
//   0.3 m/s); a crossing inside one step gives an ON and an OFF event and fires an ON rule;
// - a fast pusher leaves a product beyond its stroke or behind its paddle alone, and puts the one it pushes with
//   its near side on the paddle face; a slow one still pushes;
// - spawned product ids are <conveyor id>-p<k>, the same after Reset, never an id the document uses;
// - sim.logic: every field sim.logic.schema() lists is accepted, a typo in update's then is refused;
// - sim.describe('sim.logic.add') / ('describe') one function, an unknown name NOT_FOUND.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage({ record: true }), { ok, sim, w, d, err, S, key } = P;
const u = () => sim.app.state().undo, doc = () => JSON.stringify(S.doc);

// ---- version and codes
ok(sim.app.version().api === sim.app.version().api && Object.isFrozen(sim), 'sim.app.version().api is the API version (' + sim.app.version().api + ')');
ok(/retry/i.test(sim.errorCodes.BUSY) && /does not help/i.test(sim.errorCodes.REFUSED), 'the codes say BUSY is worth retrying, REFUSED is not');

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
sim.line.update(conv.id, { fixed: true });
const w0 = JSON.stringify(sim.line.get(conv.id).world);
e = await err(() => sim.line.update(conv.id, { rot: [0, 0, 30] }));
ok(e && e.code === 'REFUSED' && /fixed/.test(e.message) && JSON.stringify(sim.line.get(conv.id).world) === w0, 'a fixed component keeps its rotation too (line.update rot refused)');
ok(sim.line.update(conv.id, { name: 'Fixed belt', pos: sim.line.get(conv.id).pos }).name === 'Fixed belt', 'a fixed component can still be renamed (its own position given back is not a move)');
sim.line.update(conv.id, { fixed: false });
e = await err(() => sim.line.add({ preset: 'post', name: '  ' }));
ok(e && e.code === 'BAD_ARG', 'line.add: a name of spaces is BAD_ARG');
ok(sim.line.add({ preset: 'post', name: '  Trimmed  ', pos: [3000, 3000, 0] }).name === 'Trimmed', 'line.add trims the name');
const free = sim.line.add({ preset: 'post', pos: [-3000, 2000, 0] });
u0 = u(); sim.line.detach(free.id); ok(u() === u0, 'detach of a component that is neither mounted nor mated: no Undo step');
// C18 (A's decision): the mate's OK sets Moves with and marks the mate; deleting that mate frees the part again
const par = id => sim.line.get(id).parent, wpos = id => JSON.stringify(sim.line.get(id).world.pos);
ok(par(post.id) && par(post.id).id === conv.id && par(post.id).mate === dm.id && sim.mates.get(dm.id).attaches === true, 'a mate in Layout makes the part move with the other one: parent.mate names that mate, the mate says attaches · ' + JSON.stringify(par(post.id)));
let wp0 = wpos(post.id); u0 = u();
ok(sim.mates.remove(dm.id).removed[0] === dm.id && u() === u0 + 1 && par(post.id) === null && wpos(post.id) === wp0 && /^Deleted Distance mate; .+ no longer moves with .+ · Ctrl\+Z to undo$/.test(d.querySelector('#toast')?.textContent || ''), 'mates.remove of that mate frees the part in the same Undo step, where it stands · ' + (d.querySelector('#toast')?.textContent || ''));
sim.app.undo();
ok(sim.mates.list().some(m => m.id === dm.id) && par(post.id) && par(post.id).id === conv.id && par(post.id).mate === dm.id, 'one Undo gives back the mate and the attachment');
sim.app.redo();
u0 = u(); sim.line.detach(post.id); ok(u() === u0 && par(post.id) === null, 'after the mate is gone, detach has nothing to do: no Undo step');
const pfeat = id => sim.mates.features(id, { normal: [0, 0, -1], limit: 1 })[0].ref, ctop = () => sim.mates.features(conv.id, { normal: [0, 0, 1], limit: 1 })[0].ref;
// mounted first (on / attach), mated after: the attachment is not the mate's, deleting the mate leaves it
const onP = sim.line.add({ preset: 'post', on: conv.id, pos: [-300, 0, 0] });
const onM = sim.mates.add({ type: 'dist', refs: [pfeat(onP.id), ctop()], value: 50 });
ok(par(onP.id).id === conv.id && !('mate' in par(onP.id)) && !onM.attaches, 'a part mounted with on and then mated: parent has no mate, the mate does not attach');
sim.mates.remove(onM.id);
ok(par(onP.id) && par(onP.id).id === conv.id, 'deleting that mate leaves it mounted (on) · ' + JSON.stringify(par(onP.id)));
const atP = sim.line.add({ preset: 'post', pos: [2500, 1500, 0] });
const atM = sim.mates.add({ type: 'dist', refs: [pfeat(atP.id), ctop()], value: 80 });
ok(par(atP.id).mate === atM.id, 'mated from the ground: the mate attaches it');
sim.line.attach(atP.id, { to: conv.id });
ok(par(atP.id).id === conv.id && !('mate' in par(atP.id)) && !sim.mates.get(atM.id).attaches, 'line.attach takes the attachment over: parent.mate gone, the mate no longer attaches');
sim.mates.remove(atM.id);
ok(par(atP.id) && par(atP.id).id === conv.id, 'so deleting the mate leaves it attached');
// Moves with changed by hand in Properties: the same
const mwP = sim.line.add({ preset: 'post', pos: [2500, -1500, 0] });
const mwM = sim.mates.add({ type: 'dist', refs: [pfeat(mwP.id), ctop()], value: 60 });
sim.app.select(mwP.id); P.A.applyField({ dataset: { k: 'parent' }, value: conv.id + '|belt' });
ok(par(mwP.id).id === conv.id && !('mate' in par(mwP.id)) && !sim.mates.get(mwM.id).attaches, 'Moves with picked by hand in Properties takes it over too · ' + JSON.stringify(par(mwP.id)));
sim.mates.remove(mwM.id);
ok(par(mwP.id) && par(mwP.id).id === conv.id, 'and deleting the mate leaves it on');
// two mates to the same host: deleting the one that attached keeps the part on, the other one takes over
const twoP = sim.line.add({ preset: 'post', pos: [-2500, -1500, 0] });
const m1 = sim.mates.add({ type: 'dist', refs: [pfeat(twoP.id), ctop()], value: 120 });
const m2 = sim.mates.add({ type: 'para', refs: [sim.mates.features(twoP.id, { normal: [1, 0, 0], limit: 1 })[0].ref, sim.mates.features(conv.id, { normal: [1, 0, 0], limit: 1 })[0].ref] });
ok(par(twoP.id).mate === m1.id && !m2.attaches, 'the first mate attaches, the second does not');
sim.mates.update(m1.id, { value: 140 });
ok(sim.mates.get(m1.id).attaches === true && par(twoP.id).mate === m1.id, 'Edit Feature (mates.update) keeps the mark');
const sv = sim.app.getDocument(); sim.app.loadDocument(sv);
ok(par(twoP.id) && par(twoP.id).mate === m1.id, 'and so do save and load');
u0 = u(); sim.mates.remove(m1.id);
ok(u() === u0 + 1 && par(twoP.id) && par(twoP.id).id === conv.id && par(twoP.id).mate === m2.id && sim.mates.get(m2.id).attaches === true, 'two mates to the same host: deleting the one that attached keeps the part on, the other mate now owns it · ' + JSON.stringify(par(twoP.id)));
sim.mates.remove(m2.id);
ok(par(twoP.id) === null, 'deleting the last one frees it');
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
const sn = sim.run.equipment();
ok(sn.cameras.length && sn.cameras.every(c => Object.keys(c).sort().join() === 'id,inView,name') && sn.inspections.length === sn.cameras.length && sn.inspections.every(c => 'triggers' in c && 'ng' in c && 'last' in c), 'sensors: cameras { id, name, inView } and inspections per camera');
const rl = sim.describe('sim.run.equipment')[0].returns;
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
const vid = await sim.record.stop();
ok(vid.recording === false && /\.(webm|mp4)$/.test(vid.name) && vid.size > 0 && /^video\//.test(vid.mime), 'record.stop() resolves with the file name, size and mime · ' + JSON.stringify(vid));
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

// ======== round 2 (in a block: its names stay its own)
{
// ---- equipment(): a camera's counts are its row of inspections (by id)
sim.app.new({ title: 'B86 r2' });
const camR = sim.line.add({ preset: 'cam', pos: [0, 0, 600], params: { trig: 'every', period: 1 } });
sim.run.advance(3);
let sn2 = sim.run.equipment(), ce = sn2.cameras.find(c => c.id === camR.id);
ok(sn2.inspections.find(c => c.id === camR.id).triggers === 3 && Object.keys(ce).sort().join() === 'id,inView,name' && Object.getOwnPropertyNames(ce).sort().join() === 'id,inView,name', 'equipment(): the camera\'s row of inspections (by its id) has its counts; cameras[k] is { id, name, inView } with no hidden property');
sim.run.reset();

// ---- photo eye on a looping belt: the jump back is no crossing; same count fast and slow
sim.app.new({ title: 'B86 loop' });
const lc = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 1000, v: 300, end: 'loop' } });
sim.line.add({ preset: 'box', on: lc.id, pos: [-300, 0, 0], params: { L: 40, W: 40, H: 60 } });
const le = sim.line.add({ preset: 'eye', on: lc.id, pos: [0, 0, 0] });
sim.run.advance(20);
const slow = sim.run.equipment().photoEyes.find(x => x.id === le.id).count;
sim.run.reset();
sim.line.update(lc.id, { params: { v: 3000 } });
sim.run.advance(2);
const fast = sim.run.equipment().photoEyes.find(x => x.id === le.id).count;
ok(slow >= 5 && Math.abs(fast - slow) <= 1, `a looping belt: ${slow} crossings at 0.3 m/s in 20 s, ${fast} at 3 m/s in 2 s (the jump back to the start is not a crossing)`);
sim.run.reset();

// ---- a crossing inside one step: ON and OFF events, an ON rule fires
sim.app.new({ title: 'B86 swept' });
const sc2 = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, v: 6000, end: 'remove' } });
sim.line.add({ preset: 'box', on: sc2.id, pos: [-1050, 0, 0], params: { L: 20, W: 20, H: 60 } });
const se = sim.line.add({ preset: 'eye', on: sc2.id, pos: [0, 0, 0] });
const spu = sim.line.add({ preset: 'pusher', pos: [0, 3000, 0] });
sim.logic.add({ name: 'kick', when: { type: 'sensor', id: se.id, edge: 'on' }, then: [{ do: 'pusher', id: spu.id }] });
sim.run.advance(1);
const sev = sim.run.events({ kind: 'sensor' }).filter(e => e.id === se.id);
ok(sev.length === 2 && sev[0].on === true && sev[1].on === false && sev[0].t === sev[1].t && sim.run.stats().pushers[0].fired === 1, `a 20 mm box at 6 m/s (100 mm per step) crosses the beam inside one step: ON and OFF (${sev.map(e => e.on + " " + e.t).join(", ")}), the ON rule fired the pusher (${sim.run.stats().pushers[0].fired})`);
sim.run.reset();

// ---- fast pusher: beyond the stroke / behind the paddle untouched; the pushed one against the face
sim.app.new({ title: 'B86 pusher' });
const pc = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 2000, W: 1200, v: 0 } });
const near1 = sim.line.add({ preset: 'box', on: pc.id, pos: [0, -100, 0], params: { L: 60, W: 30, H: 50 } });
const far1 = sim.line.add({ preset: 'box', on: pc.id, pos: [0, 400, 0], params: { L: 60, W: 30, H: 50 } });
const back1 = sim.line.add({ preset: 'box', on: pc.id, pos: [0, -260, 0], params: { L: 60, W: 30, H: 50 } });
const pp = sim.line.add({ preset: 'pusher', on: pc.id, pos: [0, -200, 0], params: { v: 6000 } });
const Sx = sim.line.get(pp.id).params.S;
sim.run.step(); sim.run.fire(pp.id);
for (let k = 0; k < 4 && !S.doc.items.find(i => i.id === near1.id).parent?.id?.startsWith(pp.id); k++) sim.run.step();
sim.run.advance(0.02 + Sx / 6000);
const np = sim.run.poses().find(x => x.id === near1.id), fp = sim.run.poses().find(x => x.id === far1.id), bp = sim.run.poses().find(x => x.id === back1.id);
ok(Math.abs(np.pos[1] - (-200 + Sx + 15)) < 0.01 && Math.abs(fp.pos[1] - 400) < 1e-6 && Math.abs(bp.pos[1] + 260) < 1e-6, `a 6000 mm/s pusher with a ${Sx} mm stroke: the box in front ends with its near side on the paddle face (y ${np.pos[1]}), the box beyond the stroke (y ${fp.pos[1]}) and the one behind the paddle (y ${bp.pos[1]}) stay`);
sim.run.reset();
sim.line.update(pp.id, { params: { v: 200 } });
sim.run.step(); sim.run.fire(pp.id); sim.run.advance(Sx / 200 + 0.1);
ok(Math.abs(sim.run.poses().find(x => x.id === near1.id).pos[1] - (-200 + Sx + 15)) < 0.01, 'a slow pusher (200 mm/s) pushes it to the same place');
sim.run.reset();

// ---- spawned product ids
sim.app.new({ title: 'B86 ids' });
await sim.app.loadDocument({ app: 'vsim3d', v: 2, title: 'ids', items: [
  { id: 'cv', type: 'conveyor', pos: [0, 0, 0], rot: [0, 0, 0], p: { L: 2000, W: 300, H: 750, v: 500, feed: 1, fL: 100, fW: 80, fH: 60, end: 'remove' } },
  { id: 'cv-p2', type: 'base', pos: [0, 2000, 0], rot: [0, 0, 0], p: {} }], mates: [] });
sim.run.advance(3.5);
const sp1 = S.doc.items.filter(i => i.spawned).map(i => i.id);
sim.run.reset(); sim.run.advance(3.5);
const sp2 = S.doc.items.filter(i => i.spawned).map(i => i.id);
ok(sp1.join() === sp2.join() && sp1[0] === 'cv-p1' && sp1.includes('cv-p2-2') && new Set(sp1).size === sp1.length && !sp1.includes('cv-p2'), `feeder products are cv-p1, cv-p2-2 (cv-p2 is a base in the document), … the same after Reset (${sp1.join(' ')})`);
sim.run.reset();

// ---- sim.logic: the schema's fields are accepted; a typo in update is refused
sim.app.new({ title: 'B86 logic' });
const lcv = sim.line.add({ preset: 'conv', pos: [0, 0, 0] }), lse = sim.line.add({ preset: 'eye', on: lcv.id }), lcam = sim.line.add({ preset: 'cam', pos: [0, 0, 1200], params: { trig: 'logic' } });
const full2 = sim.logic.add({ when: { type: 'sensor', id: lse.id, edge: 'off', result: 'NG' }, delay: 0.2, then: [{ do: 'conveyor', id: lcv.id, run: false }, { do: 'wait', s: 1 }, { do: 'camera', id: lcam.id }] });
const t2 = sim.logic.add({ when: { type: 'timer', every: 2, start: 1 }, then: [{ do: 'camera', id: lcam.id }] });
const sch2 = sim.logic.schema();
ok(full2.when.result === 'NG' && t2.when.start === 1 && sch2.triggers.every(t => Object.keys(t.fields).length === { sensor: 3, camera: 2, timer: 2, start: 0 }[t.type]), 'every field sim.logic.schema() lists is accepted (sensor id / edge / result, timer every / start, wait s)');
const uU = u(); e = await err(() => sim.logic.update(t2.id, { then: [{ do: 'camera', id: lcam.id, dealy: 1 }] }));
ok(e && e.code === 'BAD_ARG' && /then\[0\]\.dealy/.test(e.message) && /then\[0\]\.id/.test(e.message) && u() === uU, 'update with a typo inside then: BAD_ARG naming the field and the fields it has · ' + (e && e.message));
e = await err(() => sim.logic.add({ when: { type: 'start', id: lcv.id }, then: [] }));
ok(e && e.code === 'BAD_ARG' && /when\.id/.test(e.message) && /no other field/.test(e.message), 'a start trigger with an id: BAD_ARG (it has no other field)');

// ---- sim.describe of one function
const dA = sim.describe('sim.logic.add'), dB = sim.describe('logic.add'), dD = sim.describe('describe');
ok(Array.isArray(dA) && dA.length === 1 && JSON.stringify(dA) === JSON.stringify(dB) && dD.length === 1 && dD[0].name === 'sim.describe' && sim.describe('logic').length === Object.keys(sim.logic).length, "sim.describe('sim.logic.add') = describe('logic.add') = [that function]; describe('describe'); a namespace still lists it all");
e = await err(() => sim.describe('logic.nope'));
ok(e && e.code === 'NOT_FOUND' && /logic\.nope/.test(e.message), 'an unknown function: NOT_FOUND · ' + (e && e.message));
}
P.end();
