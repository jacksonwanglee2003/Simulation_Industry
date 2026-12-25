// Agent B round 4 — what B added for the docs gaps C found writing ui102 (C-bugs-r4.md "Docs unclear"):
// - a Reject Pusher added on a conveyor with no pos stands at the near belt edge (y −W/2) and its stroke takes a
//   product off the far side; with a pos it goes where it is put; a pusher in an old file is not moved;
// - a camera's lens and aim (line frame) in sim.line.get: the lens 100 mm under its origin, the aim wd under the lens;
//   a product whose top is at the aim is in focus;
// - every parameter of every function has a description; sim.help.topic('api').text has the placing notes and the
//   preset table; docs/API.md has the preset ids and parameter keys of the catalog;
// - sketchAdd refuses degenerate geometry (flat rectangle, arc of no sweep, three-point arc with equal points);
// - with a Mate PropertyManager open, library.openInAssembly and library.close are REFUSED too; during a run
//   library.openInAssembly is RUNNING and the run is still there after it.
import { asmHarness } from './lib/asm-harness.mjs';
import fs from 'fs';

const H = await asmHarness({ env: null });
const { ok, w } = H, sim = w.sim;
const err = async fn => { try { await fn(); return null; } catch (e) { return e; } };

// ======== the pusher
sim.app.setMode('line'); sim.app.new({ title: 'B104' });
const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 2000, v: 300, W: 300 } });
const pu = sim.line.add({ preset: 'pusher', on: conv.id });
ok(pu.parent.id === conv.id && pu.pos[1] === -150 && pu.rot.every(x => x === 0), `a pusher added on a 300 mm belt with no pos stands at the near belt edge, facing across (pos ${JSON.stringify(pu.pos)})`);
const pu2 = sim.line.add({ preset: 'pusher', on: conv.id, pos: [600, -200, 0] });
ok(pu2.pos[0] === 600 && pu2.pos[1] === -200, 'with a pos it goes where it is put');
sim.line.remove(pu2.id);
const box = sim.line.add({ preset: 'box', on: conv.id, pos: [pu.pos[0], 0, 0] });
sim.logic.add({ when: { type: 'start' }, then: [{ do: 'pusher', id: pu.id }] });
sim.run.advance(2);
const rej = sim.run.events({ kind: 'reject' });
ok(rej.length === 1 && rej[0].product === box.id && rej[0].to === null, 'its stroke takes a product at the belt centre off the far side (reject, to: null) · ' + JSON.stringify(rej));
sim.run.reset();
const doc = sim.app.getDocument(); doc.items.find(i => i.id === pu.id).pos = [100, -220, 0];
await sim.app.loadDocument(doc);
ok(JSON.stringify(sim.line.get(pu.id).pos) === '[100,-220,0]', 'a pusher in a file keeps its place when the file is opened');

// ======== the camera's lens and aim
sim.app.new({ title: 'B104 cam' });
const c2 = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 2000, v: 200 } });
const cam = sim.line.add({ preset: 'cam', on: c2.id });
const g = sim.line.get(cam.id), wd = g.params.wd, H0 = sim.line.get(c2.id).params.H;
ok(Array.isArray(g.lens) && Array.isArray(g.aim) && Math.abs(g.world.pos[2] - 100 - g.lens[2]) < 1e-6 && Math.abs(g.lens[2] - g.aim[2] - wd) < 1e-6 && Math.abs(g.aim[2] - H0) < 1e-6,
  `sim.line.get(camera): lens 100 mm under the origin, aim wd (${wd}) under the lens, on the belt top (${H0}) when added on a conveyor · ${JSON.stringify({ pos: g.world.pos, lens: g.lens, aim: g.aim })}`);
ok(!('lens' in sim.line.get(c2.id)) && !('lens' in sim.line.list()[1]), 'lens and aim: on the camera of line.get only');
// a box whose top is at the aim, under the camera: in focus
sim.line.update(cam.id, { pos: [0, 0, wd + 100 + 80] });
const b2 = sim.line.add({ preset: 'box', on: c2.id, pos: [0, 0, 0] });
const insp = sim.run.inspect(cam.id);
ok(Math.abs(sim.line.get(cam.id).aim[2] - (H0 + 80)) < 1e-6 && insp.products.some(p => p.id === b2.id && p.full && p.focus), `raised by the box height, the aim is on the box top and the box is whole and in focus · ${JSON.stringify(insp)}`);

// ======== descriptions, Help, docs
const all = sim.describe(), nodesc = all.flatMap(f => f.params.filter(p => !p.desc).map(p => f.name + ':' + p.name));
ok(!nodesc.length, 'every parameter of every function has a description · ' + nodesc.join(' '));
const idDesc = n => sim.describe(n)[0].params.find(p => p.name === 'id').desc;
ok(/sim\.line\.list/.test(idDesc('line.move')) && /sim\.library\.list/.test(idDesc('library.insert')) && /features/.test(idDesc('part.removeFeature')) && /motions/.test(idDesc('library.removeMotion')), 'a positional id says what it is the id of');
const txt = sim.help.topic('api').text;
ok(/100 mm under the camera/.test(txt) && /\+Y/.test(txt) && /convFeed/.test(txt) && /ngEvery/.test(txt) && /fired/.test(txt), "sim.help.topic('api').text has the placing notes and the preset and parameter tables");
const md = fs.readFileSync('docs/API.md', 'utf8');
const pres = sim.line.presets(), keys = sim.line.types().flatMap(t => t.params.map(p => p.key));
ok(/## Placing equipment/.test(md) && pres.every(p => md.includes('`' + p.id + '`')) && keys.every(k => md.includes('`' + k + '`')), `docs/API.md: placing notes, every preset id (${pres.length}) and parameter key (${new Set(keys).size})`);

// ======== degenerate sketch entities
await sim.part.open(); sim.part.new({ name: 'B104' });
await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [40, 30] }], keepOpen: true });
const bad = {};
for (const [n, e] of [['flat rect', { type: 'rect', p1: [0, 0], p2: [10, 0] }], ['arc of no sweep', { type: 'arc', c: [5, 5], r: 3, start: 30, end: 30 }], ['arc of 360°', { type: 'arc', c: [5, 5], r: 3, start: 0, end: 360 }], ['3-point arc, p1 = p2', { type: 'arc', p1: [0, 0], p2: [0, 0], mid: [5, 5] }], ['line a = b', { type: 'line', a: [1, 1], b: [1, 1] }]]) {
  const y = await err(() => sim.part.sketchAdd([e])); bad[n] = y ? y.code : 'added';
}
ok(Object.values(bad).every(c => c === 'BAD_ARG'), 'sketchAdd: a flat rectangle, an arc of no sweep or of a whole turn, a 3-point arc with two equal points, a line of length 0: BAD_ARG · ' + JSON.stringify(bad));
await sim.part.exitSketch();
sim.app.setMode('line');

// ======== leaving with a Mate PropertyManager open, or during a run
const lib0 = sim.library.list().find(c => c.assemblyReady) || sim.library.list()[0];
w.__app.openMate();
const y1 = await err(() => sim.library.openInAssembly(lib0.id));
ok(y1 && y1.code === 'REFUSED' && y1.details.fix === 'sim.mates.cancel()' && sim.app.getMode() === 'line', 'library.openInAssembly with a Mate PropertyManager open: REFUSED (sim.mates.cancel())');
sim.mates.cancel();
sim.library.edit(lib0.id); w.__app.openMate();
const y2 = await err(() => sim.library.close());
ok(y2 && y2.code === 'REFUSED' && sim.app.getMode() === 'library', 'library.close with a Mate PropertyManager open: REFUSED, as assembly.close');
sim.mates.cancel(); sim.library.close();
sim.line.loadSample(); sim.run.advance(1.5);
const y3 = await err(() => sim.library.openInAssembly(lib0.id)), y4 = await err(() => sim.app.setMode('part'));
ok(y3 && y3.code === 'RUNNING' && y4 && y4.code === 'RUNNING' && sim.run.time().state === 'paused' && sim.run.time().time === 1.5 && sim.app.getMode() === 'line', 'during a run openInAssembly / setMode: RUNNING, and the run is still there, paused at 1.5 s');
sim.run.reset();
ok(sim.app.setMode('assembly') === 'assembly' && sim.app.setMode('line') === 'line', 'after sim.run.reset() they switch');
H.end();
