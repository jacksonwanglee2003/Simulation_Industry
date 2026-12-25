// Agent C: the Library namespace without the kernel, Pack and Go through loadDocument, the run, the view and
// recording, as an agent uses them.
// - library: duplicate, properties, favourites, search, export/import with each conflict choice, a bundled
//   component hidden, a line copy kept after a delete, library.save refuses a blank name and changes nothing;
// - a Pack and Go file (built from the documented formats) opens through sim.app.loadDocument with
//   opts.onConflict 'keep' / 'replace' / 'both', the line's copies pointing at the right library entry;
// - run: argument limits, an empty line refused, events filtered by since, poses of given ids, the clock;
// - view: every standard view, camera limits; record: start/stop/status, a second start is harmless, the
//   file handed to the browser.
import { simPage } from './lib/sim-page.mjs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const P = await simPage({ record: true }), { ok, sim, w, d, err, S } = P;

// ---- library basics
const L0 = sim.library.list(), slide = L0.find(c => /slide/i.test(c.name));
ok(L0.length >= 2 && slide && slide.builtIn && slide.motions >= 1, 'the bundled components are listed (Slide Unit with its motion)');
const mine = sim.library.duplicate(slide.id, 'My slide');
ok(!mine.builtIn && mine.name === 'My slide' && mine.version === 1 && mine.parts === slide.parts, 'duplicate: a new component, version 1');
ok(sim.library.duplicate(slide.id, 'My slide').name === 'My slide 2', 'a taken name gets a number');
const up = sim.library.update(mine.id, { category: 'Mine', tags: 'pneumatic slide', maker: 'ACME', partNumber: 'S-1', description: 'test' });
ok(up.category === 'Mine' && up.maker === 'ACME' && up.partNumber === 'S-1' && up.version === 1, 'update: properties, same version');
ok(sim.library.list({ search: 'acme s-1' }).map(c => c.id).join() === mine.id && sim.library.list({ category: 'Mine' }).length === 1 && sim.library.list({ search: 'PNEUMATIC' })[0].id === mine.id, 'search by maker and part number, any case; list by category');
ok(sim.library.update(mine.id, { favourite: true }).favourite === true && sim.library.list({ favourite: true }).map(c => c.id).join() === mine.id && sim.library.update(mine.id, { favourite: false }).favourite === false, 'favourites on and off');
let e = await err(() => sim.library.update(mine.id, { name: '  ' }));
ok(e && e.code === 'BAD_ARG' && sim.library.get(mine.id).name === 'My slide', 'a blank name is refused');
// export / import with the three choices
const file = sim.library.export({ ids: [mine.id] });
ok(file.kind === 'library' && file.components.length === 1, 'export: a library file with the component');
ok(sim.library.import(file).skipped === 1, 'importing the same component again: skipped');
sim.library.update(mine.id, { name: 'Renamed here' });
const keep = sim.library.import(file, { onConflict: 'keep' });
ok(keep.kept === 1 && sim.library.get(mine.id).name === 'Renamed here', "onConflict 'keep': ours stays");
const both = sim.library.import(file, { onConflict: 'both' });
ok(both.copies.length === 1 && sim.library.get(both.copies[0]).name.includes('imported') && sim.library.get(mine.id).name === 'Renamed here', "onConflict 'both': a copy \"… (imported)\" is added, ours stays · " + JSON.stringify(both));
const rep = sim.library.import(file, { onConflict: 'replace' });
ok(rep.updated.includes(mine.id) && sim.library.get(mine.id).name === 'My slide', "onConflict 'replace': the file's version replaces ours");
// a bundled component removed is hidden; a line copy stays after a delete
const [copy] = await sim.library.insert(mine.id, { pos: [0, -2500, 0] });
ok(copy.type === 'custom' && copy.library.id === mine.id && copy.parts.length === slide.parts, 'insert in Layout: a custom component with its parts');
sim.library.remove(mine.id);
ok(!sim.library.list().some(c => c.id === mine.id) && sim.line.get(copy.id).library.id === mine.id, 'remove: gone from the library, the copy in the line stays');
const rot = L0.find(c => /rotary/i.test(c.name));
sim.library.remove(rot.id);
ok(!sim.library.list().some(c => c.id === rot.id) && (await err(() => sim.library.get(rot.id))).code === 'NOT_FOUND', 'a bundled component removed is hidden in this browser');
// library.save refuses a blank name, and a refused save changes nothing
sim.library.edit(slide.id);
ok(sim.app.getMode() === 'library' && sim.library.motions().length === slide.motions, 'library.edit opens the component in the Library environment with its motions');
const t0 = S.doc.title;
e = await err(() => sim.library.save({ name: '   ' }));
ok(e && e.code === 'BAD_ARG' && S.doc.title === t0, 'library.save with a blank name: BAD_ARG, the title unchanged');
const mf = sim.library.motionFields('linear');
ok(mf.some(f => f.key === 'mode' && f.options) && mf.some(f => f.key === 'v' && f.unit), 'motionFields: keys, units and options');
const m = sim.library.motions()[0];
const um = sim.library.updateMotion(m.id, { v: 123 }); ok(um.v === 123, 'updateMotion');
e = await err(() => sim.library.updateMotion(m.id, { speed: 3 })); ok(e && e.code === 'BAD_ARG' && /Settings: /.test(e.message), 'an unknown motion setting names the settings');
sim.library.close();
ok(sim.app.getMode() === 'line', 'library.close: back to the line');

// ---- Pack and Go through loadDocument
sim.app.new({ title: 'Packed line' });
const base = sim.line.add({ preset: 'base' });
const comp = sim.library.duplicate(slide.id, 'Packed slide');
const [inLine] = await sim.library.insert(comp.id, { on: base.id });
const line = sim.app.getDocument();
const pack = { app: 'vsim3d', kind: 'pack', v: 1, title: 'Packed line', line: { ...line }, components: sim.library.export({ ids: [comp.id] }).components };
sim.library.update(comp.id, { name: 'Changed locally' });
sim.app.new();
const s1 = await sim.app.loadDocument(pack, { onConflict: 'keep' });
ok(s1.mode === 'line' && s1.items === 2 && sim.line.get(inLine.id).library.id === comp.id && sim.library.get(comp.id).name === 'Changed locally', "Pack and Go with onConflict 'keep': the line opens, our component stays");
await sim.app.loadDocument(pack, { onConflict: 'both' });
const copyLib = sim.line.get(inLine.id).library.id;
ok(copyLib !== comp.id && sim.library.get(copyLib) && sim.library.get(comp.id).name === 'Changed locally', "onConflict 'both': the line's copy points at the copy that came with the file");
await sim.app.loadDocument(pack, { onConflict: 'replace' });
ok(sim.library.get(comp.id).name === 'Packed slide' && sim.line.get(inLine.id).library.id === comp.id, "onConflict 'replace': the file's component replaces ours");
e = await err(() => sim.app.loadDocument(pack, { onConflict: 'merge' }));
ok(e && e.code === 'BAD_ARG', 'an unknown onConflict: BAD_ARG');
e = await err(() => sim.app.loadDocument({ kind: 'pack', line: {} }));
ok(e && e.name === 'SimError' && e.code !== 'INTERNAL', 'a broken Pack and Go file: a SimError · ' + (e && e.code + ' ' + e.message));

// ---- run
sim.line.loadSample();
for (const [nm, fn] of [['step(0)', () => sim.run.step(0)], ['step(1.5)', () => sim.run.step(1.5)], ['advance(0)', () => sim.run.advance(0)], ['advance(-1)', () => sim.run.advance(-1)], ['advance(4000)', () => sim.run.advance(4000)], ['setRate(3)', () => sim.run.setRate(3)], ['poses unknown id', () => sim.run.poses({ ids: ['nope'] })]]) {
  const x = await err(fn); ok(x && ['BAD_ARG', 'NOT_FOUND'].includes(x.code) && sim.run.time().state === 'ready', `run.${nm}: ${x && x.code}, the run not started`);
}
sim.run.advance(8);
const evs = sim.run.events(), half = sim.run.events({ since: 4 });
ok(evs.length >= 1 && half.every(x => x.t > 4) && half.length <= evs.length, `events: ${evs.length} in 8 s, since 4 s: ${half.length}`);
ok(evs.every(x => ['transfer', 'remove', 'unload'].includes(x.kind) && typeof x.t === 'number' && x.id), 'events have a known kind, a time and a product id · ' + JSON.stringify(evs[0]));
const ids = sim.line.list().slice(0, 2).map(i => i.id);
ok(sim.run.poses({ ids }).map(p => p.id).join() === ids.join(), 'poses of the given ids');
ok(sim.line.list().some(i => i.spawned) && sim.run.poses().some(p => p.spawned), 'products a feeder made are listed (spawned)');
sim.run.reset();
ok(!sim.line.list().some(i => i.spawned) && sim.run.events().length === 0, 'reset: the products a feeder made are gone, and the events too');
sim.app.new();
e = await err(() => sim.run.advance(1)); ok(e && e.code === 'REFUSED', 'running an empty line: REFUSED · ' + (e && e.message));
sim.app.undo();

// ---- view
for (const v of sim.view.list()) { const c = sim.view.set(v); ok(c.position.every(Number.isFinite) && c.fov > 0, `view ${v}`); }
e = await err(() => sim.view.setCamera({ fov: 5 })); ok(e && e.code === 'BAD_ARG', 'fov 5: BAD_ARG');
e = await err(() => sim.view.setCamera({ position: [1, 2, 3], target: [1, 2, 3] })); ok(e && e.code === 'BAD_ARG', 'position = target: BAD_ARG');
e = await err(() => sim.view.set('bottom')); ok(e && e.code === 'BAD_ARG' && /iso/.test(e.message), 'an unknown view names the views');

// ---- record
const r1 = sim.record.start(), r2 = sim.record.start();
ok(r1.recording && r2.recording && sim.record.status().recording, 'record.start twice: still one recording');
sim.run.advance(1); await P.sleep(60);
const n0 = P.saved.length, r3 = await sim.record.stop(); await P.sleep(40);
ok(!r3.recording && P.saved.length === n0 + 1 && /video\//.test(P.saved[P.saved.length - 1].type), 'record.stop: the video file is handed to the browser');
ok(JSON.stringify(await sim.record.stop()) === JSON.stringify({ recording: false, seconds: null, type: null, name: null, size: null, mime: null }), 'stop with nothing recording: { recording: false } (the other fields null)');
sim.run.reset();

await P.sleep(50);
ok(!unhandled.length, 'no unhandled Promise rejection · ' + unhandled.slice(0, 3).join(' | '));
P.end();
