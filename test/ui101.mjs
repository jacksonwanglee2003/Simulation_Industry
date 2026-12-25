// Agent C round 4 — the API's own words, run as written:
// - every example of sim.describe() runs, as it is written, against a small design that has the things it names
//   (conv, cam, box, eye, pusher, a rule, library components, an assembly with plates, a part with sketches): no
//   exception at all (no SimError, no TypeError on a result the example reads);
// - the Part examples, run one after another in the order of the reference, work together (the names they use —
//   Sketch1, C5, K12, Boss-Extrude1, Sketch2 — are the ones the earlier examples made);
// - docs/API.md, README.md and the Help topic "API cho agent" name none of the old functions and fields, and show the
//   conventions of src/api/conventions.js.
import { asmHarness } from './lib/asm-harness.mjs';
import fs from 'fs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const H = await asmHarness({
  env: null, setup(w) {
    w.HTMLCanvasElement.prototype.toDataURL = function (t) { return `data:${t || 'image/png'};base64,` + 'A'.repeat(300); };
    class MR {
      static isTypeSupported(t) { return /webm/.test(t); }
      constructor(stream, opt) { this.mimeType = opt.mimeType || 'video/webm'; this.state = 'inactive'; }
      start() { this.state = 'recording'; this.iv = setInterval(() => this.ondataavailable && this.ondataavailable({ data: new w.Blob([new Uint8Array(100)], { type: this.mimeType }) }), 20); }
      stop() { clearInterval(this.iv); this.state = 'inactive'; setTimeout(() => { this.onstop && this.onstop(); }, 5); }
    }
    w.MediaRecorder = MR;
    w.HTMLCanvasElement.prototype.captureStream = () => ({ getTracks: () => [{ stop() { } }] });
  },
});
const { ok, w } = H, sim = w.sim;
const ALL = sim.describe();
const AsyncFunction = Object.getPrototypeOf(async function () { }).constructor;
const console0 = { log() { } };
// run one example with the variables it names; the example is put in a block, so its own const shadows ours
async function run(e, vars) {
  const names = Object.keys(vars);
  try {
    const f = new AsyncFunction('sim', 'console', ...names, `{\n${e.example}\n}`);
    await f(sim, console0, ...names.map(k => vars[k]));
    return null;
  } catch (x) { return `${e.name}: ${x && x.code ? x.code + ' ' : (x && x.name ? x.name + ' ' : '')}${String(x && x.message || x).slice(0, 140)}`; }
}
const fails = [];
const byNs = ns => ALL.filter(e => e.namespace === ns);

// ======== the fixtures
const plateDoc = await (async () => {
  await sim.part.open(); sim.part.new({ name: 'Plate' });
  const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [100, 60] }, { type: 'circle', c: [50, 30], r: 10 }] });
  await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 10 });
  return sim.app.getDocument();
})();
const stepText = (await sim.part.exportStep()).text;
sim.app.setMode('line');
// a library component of our own with a moving part: the bundled slide unit, duplicated
const libBase = sim.library.list().find(c => c.motions > 0) || sim.library.list()[0];
function lineFix() {
  sim.app.setMode('line');
  if (sim.run.time().state !== 'ready') sim.run.reset();
  sim.app.new({ title: 'Examples' });
  const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 2000, v: 200 } });
  const cam = sim.line.add({ preset: 'cam', pos: [-400, 0, 1200] });
  const box = sim.line.add({ preset: 'box', on: conv.id, pos: [-800, 0, 0] });
  const eye = sim.line.add({ preset: 'eye', on: conv.id, pos: [300, 0, 0] });
  const pusher = sim.line.add({ preset: 'pusher', on: conv.id, pos: [600, -150, 0] });
  const base = sim.line.add({ preset: 'base', pos: [0, 1500, 0] });
  const rule = sim.logic.add({ when: { type: 'sensor', id: eye.id }, then: [{ do: 'conveyor', id: conv.id, run: false }] });
  const refA = sim.mates.features(box.id, { normal: [0, 0, -1], limit: 1 })[0].ref, refB = sim.mates.features(conv.id, { normal: [0, 0, 1], near: [0, 0, 800], limit: 1 })[0].ref;
  return { conv, cam, box, product: box, eye, pusher, base, ruleId: rule.id, refA, refB, doc: sim.app.getDocument(), handler: () => { } };
}

// ======== Layout and the functions of any mode
const lineNs = ['line', 'app', 'mates', 'run', 'logic', 'view', 'record', 'help', 'measure', ''];
for (const e of ALL.filter(e => lineNs.includes(e.namespace || '') && !(e.modes && !e.modes.includes('line')) && e.name !== 'sim.mates.update')) { // mates.update's example suppresses: Assembly, below
  if (e.namespace === 'measure' && /p1|plate|faceA/.test(e.example)) continue; // in Assembly below
  const v = lineFix();
  const id = e.namespace === 'mates' ? sim.mates.add({ type: 'dist', refs: [v.refA, v.refB], value: 0 }).id : v.box.id; // the examples set a value: a Distance mate
  if (e.name === 'sim.run.trigger') sim.line.update(v.cam.id, { params: { trig: 'logic' } });
  if (e.name === 'sim.record.stop') sim.record.start();
  if (e.name === 'sim.measure.unpick' || e.name === 'sim.measure.clear') sim.measure.open(); // clear() refuses when Measure is closed
  const x = await run(e, { ...v, id });
  if (x) fails.push(x);
  if (sim.record.status().recording) await sim.record.stop();
  sim.measure.close(); sim.help.close();
}
// ======== the library
for (const e of byNs('library')) {
  const v = lineFix();
  const mine = sim.library.duplicate(libBase.id, 'Ex ' + e.name);
  const vars = { ...v, id: mine.id, sliderId: mine.id, file: sim.library.export({ ids: [mine.id] }) };
  if (e.name === 'sim.library.revert') { sim.library.edit(mine.id); sim.library.save(); sim.library.edit(mine.id); sim.library.save(); } // versions 1..3 kept
  if (e.name === 'sim.library.updateCopies') [vars.copy] = await sim.library.insert(mine.id, { pos: [0, 3000, 0] });
  if (e.modes && e.modes.includes('library') && !e.modes.includes('line')) {
    sim.library.edit(mine.id);
    const freePart = sim.mates.dof().find(d => d.dof > 0) || sim.mates.dof()[0];
    vars.slider = { id: freePart.id };
    const mo = sim.library.motions()[0] || sim.library.addMotion(freePart.id);
    vars.mid = mo.id;
  }
  const x = await run(e, vars);
  if (x) fails.push(x);
  if (sim.app.getMode() === 'library') sim.library.close();
  if (sim.app.getMode() !== 'line') sim.app.setMode('line');
}
// ======== the assembly (and the Measure examples that name plates)
await sim.assembly.open(); sim.assembly.new({ title: 'Plates' });
const [p1] = await sim.assembly.insert({ part: plateDoc, name: 'Plate' });
const [p2] = await sim.assembly.insert({ part: plateDoc, name: 'Plate' });
const [p3] = await sim.assembly.insert({ part: plateDoc, name: 'Plate', at: [400, 0, 0] });
sim.mates.add({ type: 'coin', refs: [sim.mates.features(p2.id, { kind: 'plane', normal: [0, 0, -1], limit: 1 })[0].ref, sim.mates.features(p1.id, { kind: 'plane', normal: [0, 0, 1], limit: 1 })[0].ref] });
const sub = sim.assembly.formSubassembly([p3.id], 'Sub');
const stp = sim.assembly.addExplodeStep({ ids: [p2.id], distance: 50 }); sim.assembly.explode(false);
const pos1 = sim.assembly.savePosition('P1');
const asmDoc = sim.app.getDocument();
const asmVars = () => {
  const L = sim.assembly.list(), g = n => L.find(c => c.id === n);
  const ax = sim.mates.features(p2.id, { kind: 'axis', radius: 10, limit: 1 })[0];
  const edge = sim.mates.features(p1.id, { entity: 'edge', normal: [1, 0, 0], limit: 1 })[0];
  return {
    id: p2.id, plate: g(p1.id), a: g(p1.id), b: g(p2.id), p1: g(p1.id), p2: g(p2.id), slider: g(p2.id), gear: g(p2.id), lid: g(p2.id), pin: g(p2.id),
    axisRef: ax && ax.ref, edgeRef: edge && edge.ref, sid: sub.id, stepId: stp.id, posId: pos1.id, stepText,
    faceA: sim.mates.features(p1.id, { normal: [0, 0, 1], limit: 1 })[0], faceB: sim.mates.features(p2.id, { normal: [0, 0, 1], limit: 1 })[0],
  };
};
for (const e of [...byNs('assembly'), ALL.find(e => e.name === 'sim.mates.update'), ...byNs('measure').filter(e => /p1|plate|faceA/.test(e.example))]) {
  if (sim.app.getMode() !== 'assembly') await sim.assembly.open();
  await sim.app.loadDocument(asmDoc);
  const vars = asmVars();
  if (e.name === 'sim.mates.update') vars.id = sim.mates.add({ type: 'dist', refs: [sim.mates.features(p2.id, { kind: 'plane', normal: [1, 0, 0], limit: 1 })[0].ref, sim.mates.features(p1.id, { kind: 'plane', normal: [1, 0, 0], limit: 1 })[0].ref], value: 0 }).id;
  if (e.name === 'sim.assembly.open') sim.app.setMode('line');
  if (e.name === 'sim.assembly.formSubassembly') sim.assembly.dissolve(sub.id);
  if (e.name === 'sim.measure.unpick') sim.measure.open();
  const x = await run(e, vars);
  if (x) fails.push(x);
  sim.measure.close();
  if (sim.app.getMode() === 'library') sim.library.close();
}
// ======== the Part examples, one after another, in the order of the reference
await sim.part.open(); sim.part.new({ name: 'Examples' });
// faces() and edges() come after the first feature (their examples read [0].ref of the solid)
const partOrder = byNs('part').filter(e => !/\.(faces|edges)$/.test(e.name));
partOrder.splice(partOrder.findIndex(e => e.name === 'sim.part.addFeature') + 1, 0, ...byNs('part').filter(e => /\.(faces|edges)$/.test(e.name)));
const pv = { sk: null };
for (const e of partOrder) {
  if (sim.app.getMode() !== 'part') await sim.part.open();
  const x = await run(e, pv);
  if (e.name === 'sim.part.addSketch') pv.sk = sim.part.get().features.find(f => f.type === 'sketch');
  if (x) fails.push(x);
}
ok(!fails.length, `every example of sim.describe() runs as written (${ALL.length}) · ${fails.join(' | ')}`);

// ======== no old names in the docs, the README and the Help topic
const md = fs.readFileSync('docs/API.md', 'utf8'), readme = fs.readFileSync('README.md', 'utf8').replace(/\(đã bỏ .*?`\)/g, ''); // the README may list what was removed
const helpApi = sim.help.topic('api').text;
sim.help.open('api'); const panelText = w.document.getElementById('helpPanel') ? w.document.getElementById('helpPanel').textContent : w.document.body.textContent; sim.help.close();
const OLD = [/sim\.assembly\.components?\(/, /sim\.line\.(fix|float)\(/, /sim\.assembly\.(fix|hide|suppress|setRigid)\(/, /sim\.mates\.(suppress|measure)\(/, /sim\.logic\.enable\(/, /sim\.library\.(favourite|search)\(/, /sim\.measure\.remove\(/, /sketchDelete/, /sim\.run\.sensors\(/, /sim\.help\.api\(/, /sim\.version\b/, /\.help\(\)/, /wait: ?true/, /opts\.wait/, /stats\(\)\.(sensors|inspections)\b/, /\bcameraId\b|\bpusherId\b/, /list\(\{ favourites/];
const hits = [['docs/API.md', md], ['README.md', readme], ['Help API', helpApi]].flatMap(([n, t]) => OLD.filter(r => r.test(t)).map(r => `${n}: ${r}`));
ok(helpApi.length > 1000 && !hits.length, 'docs/API.md, README.md and the Help topic name none of the old functions (components, fix/float, hide/suppress, setRigid, mates.measure, enable, favourite(), search(), measure.remove, sketchDelete, sensors(), help.api, sim.version, fn.help(), opts.wait, stats().sensors, cameraId) · ' + hits.join(' | '));
const conv = await import(new URL('../src/api/conventions.js', import.meta.url));
const titles = conv.CONVENTIONS.map(c => c[0]);
ok(titles.every(t => md.includes(`**${t}.**`)) && titles.every(t => panelText.includes(t)), `docs/API.md and the Help panel (topic API cho agent) show every convention (${titles.length}: ${titles.join(', ')})`);
ok(titles.every(t => helpApi.includes(t)) && /details\.retry|retry/.test(helpApi), `C56: sim.help.topic('api').text — the Help topic as an agent reads it — has the conventions the panel shows and search finds · missing: ${titles.filter(t => !helpApi.includes(t)).join(', ')}`);
ok(!unhandled.length, 'no unhandled rejections ' + unhandled.join(' | '));
H.end();
