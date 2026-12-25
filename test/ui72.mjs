// A scripted session in Layout through window.sim only, as an AI agent would drive the app:
// the worked example of docs/API.md run as it is written; add, update, move, rotate, attach, fix, copy, delete
// with one Undo step each (and Redo); the document as JSON out and back in; the sample line run with the axes,
// tables, conveyors and cameras read at a time; events; the view (standard views, camera, picture, theme,
// toggles); recording a video; the toolbar and the API agree (what the API does shows in the Properties panel).
import { simPage } from './lib/sim-page.mjs';
import { EXAMPLE } from '../src/help/content.js';

const P = await simPage({ record: true }), { ok, sim, d, w, err, S, A } = P;
const near = (a, b, e = 1e-6) => a.every((x, i) => Math.abs(x - b[i]) <= e);

// ---- the worked example, verbatim
const logs = [];
await new w.Function('sim', 'console', `return (async () => { ${EXAMPLE} })()`)(sim, { log: (...a) => logs.push(a) });
const box = S.doc.items.find(i => i.type === 'product'), cam = S.doc.items.find(i => i.type === 'camera');
ok(logs.length === 2 && near(logs[0][0], [-400, 0, 750], 1e-3), 'worked example: the box ran 400 mm along the belt in 2 s (200 mm/s) · ' + JSON.stringify(logs[0]));
ok(Array.isArray(logs[1][0]) && logs[1][0].length === 1 && logs[1][0][0] === box.id, 'worked example: the camera above sees the box after 2 s');
ok(sim.run.time().state === 'ready' && near(sim.run.poses({ ids: [box.id] })[0].pos, [-800, 0, 750], 1e-3), 'and Reset put it back');
ok(S.doc.title === 'Inspection line' && S.doc.items.length === 3 && S.doc.mates.length === 1 && sim.mates.list()[0].ok, 'the example built a line of 3 components and 1 satisfied mate');

// ---- one Undo step per call
const u = () => sim.app.state().undo;
const u0 = u();
const conv2 = sim.line.add({ preset: 'convRoll', name: 'Outfeed', pos: [2500, 0, 0], rot: [0, 0, 90], params: { L: 1200, v: 120 } });
ok(u() === u0 + 1 && conv2.name === 'Outfeed' && near(conv2.pos, [2500, 0, 0]) && conv2.rot[2] === 90 && conv2.params.L === 1200 && conv2.params.style === 'roller', 'add with name, pose and parameters: one Undo step');
ok(S.sel === conv2.id && d.querySelector('#pane [data-k="p.L"]') && d.querySelector('#pane [data-k="p.L"]').value.replace(/\s/g, '') === '1200', 'the Properties panel shows the new component (the same path as a click in the library)');
sim.app.undo(); ok(!S.doc.items.some(i => i.id === conv2.id) && u() === u0, 'Undo takes the whole add back');
sim.app.redo(); const c2 = sim.line.get(conv2.id); ok(c2 && c2.params.L === 1200 && c2.rot[2] === 90, 'Redo brings it back as it was');
const u1 = u();
const upd = sim.line.update(conv2.id, { name: 'Out', params: { v: 300, dir: -1, end: 'remove' }, pos: [2600, 100, 0], color: '#336699' });
ok(u() === u1 + 1 && upd.name === 'Out' && upd.params.v === 300 && upd.params.dir === -1 && upd.params.end === 'remove' && near(upd.pos, [2600, 100, 0]) && upd.color === '#336699', 'update of name, parameters, position and color: one Undo step');
const mv = sim.line.move(conv2.id, { by: [0, -100, 0] }); ok(near(mv.world.pos, [2600, 0, 0]) && u() === u1 + 2, 'move by a world offset (as the arrow keys)');
const rt = sim.line.rotate(conv2.id, { by: [0, 0, 90] }); ok(rt.rot[2] === 180 || rt.rot[2] === -180, 'rotate by 90° about Z (as Rotate 90°)');
sim.line.rotate(conv2.id, { to: [0, 0, 45] }); ok(sim.line.get(conv2.id).rot[2] === 45, 'rotate to angles');
const cp = sim.line.duplicate(conv2.id); ok(cp.id !== conv2.id && cp.name === 'Out (copy)' && cp.params.v === 300, 'duplicate (Copy) keeps the parameters');
const gone = sim.line.remove(cp.id).removed; ok(gone.length === 1 && gone[0] === cp.id && !S.doc.items.some(i => i.id === cp.id), 'remove (Delete)');
// attach / detach / fix / float
const base = sim.line.add({ preset: 'base', pos: [0, 1500, 0] });
const z = sim.line.add({ preset: 'linZ', on: base.id, pos: [0, 0, 0] });
ok(z.parent && z.parent.id === base.id && z.parent.mount === 'top' && near(z.world.pos, [0, 1500, 700]), 'add on a base: mounted on its top (700 mm up)');
const prod = sim.line.add({ preset: 'can', pos: [0, 2200, 0] });
sim.line.attach(prod.id, { to: z.id }); const pa = sim.line.get(prod.id);
ok(pa.parent.id === z.id && pa.parent.mount === 'car' && near(pa.world.pos, [0, 2200, 0], 1e-3), 'attach keeps where it is, on the carriage of the axis');
ok((await err(() => sim.line.attach(z.id, { to: prod.id }))).code === 'BAD_ARG', 'attach to something mounted on it: BAD_ARG');
ok((await err(() => sim.line.attach(prod.id, { to: base.id, mount: 'belt' }))).message.includes('Mounts: body, top'), 'an unknown mount name lists the mounts');
sim.line.detach(prod.id); ok(!sim.line.get(prod.id).parent, 'detach');
sim.line.update(prod.id, { fixed: true }); ok(sim.line.get(prod.id).fixed && sim.line.get(prod.id).state === 'fixed', 'fix');
sim.line.update(prod.id, { fixed: false }); ok(!sim.line.get(prod.id).fixed, 'float');
ok(sim.line.list({ type: 'conveyor' }).length === 2 && sim.line.types().find(t => t.type === 'rotary').params.some(p => p.key === 'step' && p.unit === '°'), 'list by type; types describe the parameters with units');

// ---- events
const seen = [];
const offC = sim.app.on('change', e => seen.push(['change', e.rev])), offT = sim.app.on('toast', e => seen.push(['toast', e.text]));
sim.app.on('select', e => seen.push(['select', e.id])); sim.app.on('run', e => seen.push(['run', e.state]));
sim.line.update(base.id, { params: { H: 650 } }); await P.sleep(10);
ok(seen.some(x => x[0] === 'change') && seen.some(x => x[0] === 'select' && x[1] === base.id), 'events: change and select');
sim.run.play(); await P.sleep(10); sim.run.pause(); await P.sleep(10); sim.run.reset(); await P.sleep(10);
ok(['running', 'paused', 'ready'].every(s => seen.some(x => x[0] === 'run' && x[1] === s)), 'events: run running, paused, ready');
sim.line.update(base.id, { fixed: true }); await P.sleep(10); ok(seen.some(x => x[0] === 'toast' && /Fixed/.test(x[1])), 'events: toast (what the app says: Fixed …)'); sim.line.update(base.id, { fixed: false });
offC(); offT(); const n = seen.length; sim.line.update(base.id, { name: 'B2' }); await P.sleep(10);
ok(!seen.slice(n).some(x => x[0] === 'change' || x[0] === 'toast'), 'off() stops a handler');

// ---- the document out and in
const doc = sim.app.getDocument();
ok(doc.app === 'vsim3d' && doc.items.length === S.doc.items.length && Array.isArray(doc.mates) && !doc.kind, 'getDocument: the line as Save writes it');
sim.app.new(); ok(S.doc.items.length === 0, 'new: an empty line');
await sim.app.loadDocument(doc); ok(S.doc.items.length === doc.items.length && S.doc.title === doc.title && sim.mates.list().every(m => m.ok), 'loadDocument opens it again, mates solved');
ok((await err(() => sim.app.loadDocument({ foo: 1 }))).code === 'BAD_ARG', 'loadDocument of an unknown object: BAD_ARG');
sim.app.setTitle('Line X'); ok(S.doc.title === 'Line X' && d.getElementById('title').value === 'Line X', 'setTitle (the name box)');

// ---- the sample line: sensors at a time
ok(sim.line.loadSample() === 9 && sim.app.state().sample, 'loadSample: the sample line');
sim.run.advance(3.5);
const sn = sim.run.equipment();
ok(sn.time === 3.5 && sn.tables.length === 1 && sn.axes.length >= 1 && sn.conveyors.length >= 1 && sn.cameras.length >= 1, `sensors at 3.5 s: ${sn.tables.length} table, ${sn.axes.length} axes, ${sn.conveyors.length} conveyors, ${sn.cameras.length} cameras`);
const rot = S.doc.items.find(i => i.type === 'rotary'), r = A.world.rt.get(rot.id);
ok(Math.abs((((r.mov.rot.rotation.z * 180 / Math.PI) - sn.tables[0].angle) % 360 + 540) % 360 - 180) < 1e-6, `the table angle is the one drawn (${sn.tables[0].angle}°)`);
ok(sim.run.poses().some(p => p.spawned) && sim.run.events().length >= 0, 'poses include products the feeder made; events list transfers');
const evs = sim.run.events(); ok(evs.every(e => typeof e.t === 'number' && ['transfer', 'remove', 'unload'].includes(e.kind)), `events of the run (${evs.length})`);
ok((await err(() => sim.run.step(0))).code === 'BAD_ARG' && (await err(() => sim.run.advance(-1))).code === 'BAD_ARG', 'step and advance check their numbers');
sim.run.setRate(2); ok(S.rate === 2 && d.getElementById('rate').value === '2', 'setRate sets the Speed box');
sim.run.setRate(1); sim.run.reset();
ok(!sim.run.poses().some(p => p.spawned) && sim.run.time().time === 0, 'reset: back to the design');

// ---- view
const c0 = sim.view.set('top'); ok(c0.position[2] > c0.target[2] + 100 && Math.abs(c0.position[0] - c0.target[0]) < 1, 'view top looks down');
ok(sim.view.list().join() === 'iso,top,front,right', 'view list');
const cs = sim.view.setCamera({ position: [3000, -3000, 2500], target: [0, 0, 500], fov: 30 });
ok(near(cs.position, [3000, -3000, 2500], 1e-6) && near(cs.target, [0, 0, 500], 1e-6) && cs.fov === 30 && near(sim.view.camera().up, [0, 0, 1]), 'setCamera places the camera (Z up)');
sim.view.fit(); ok(!near(sim.view.camera().position, [3000, -3000, 2500], 1), 'fit (Zoom to Fit)');
const shot = sim.view.screenshot(); ok(/^data:image\/png;base64,/.test(shot.dataUrl) && shot.width > 0, 'screenshot: a PNG data URL of the 3D view');
ok(/^data:image\/jpeg/.test(sim.view.screenshot({ type: 'jpeg' }).dataUrl), 'screenshot as JPEG');
const th = sim.view.theme(), other = th === 'dark' ? 'light' : 'dark';
ok(sim.view.setTheme(other) === other && d.documentElement.dataset.theme === other && w.localStorage.getItem('sim3d.theme') === other, 'setTheme switches the theme as the moon/sun button does');
sim.view.setTheme(th);
const s0 = sim.view.settings(); const s1 = sim.view.setSettings({ building: !s0.building, grid: !s0.grid });
ok(s1.building === !s0.building && s1.grid === !s0.grid && d.querySelector('[data-set=hall]').classList.contains('on') === s1.building, 'setSettings flips the status bar toggles');
sim.view.setSettings({ building: s0.building, grid: s0.grid });

// ---- record
const st0 = sim.record.start();
ok(st0.recording && /webm/.test(st0.type) && d.getElementById('bRec').classList.contains('on'), 'record.start: recording (the Record button shows it)');
sim.run.advance(1); await P.sleep(60);
const st1 = await sim.record.stop(); await P.sleep(40);
ok(!st1.recording && st1.seconds >= 0 && !sim.record.status().recording && !d.getElementById('bRec').classList.contains('on'), 'record.stop: the video is saved');
ok(P.saved.some(b => /webm/.test(b.type)), 'the video file was handed to the browser');
sim.run.reset();

// ---- modes
ok(sim.app.setMode('assembly') === 'assembly' && sim.app.getMode() === 'assembly' && d.body.classList.contains('asm'), 'setMode assembly (as the Assembly button)');
ok(sim.app.setMode('library') === 'library' && !d.body.classList.contains('asm') && d.body.classList.contains('design'), 'setMode library');
ok(sim.app.setMode('line') === 'line' && S.doc.items.length === 9, 'back to the line: it is as it was');
ok((await err(() => sim.mates.update('x', { suppressed: true }))).code === 'WRONG_MODE', 'mates.suppress is for Assembly and Library');
P.end();
