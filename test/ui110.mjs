// Agent C round 6 — B's number and name rule (C62–C66) re-checked with variations across every namespace:
// - numbers: a numeric string or a non-finite number anywhere in an argument (positional, an option, a nested field:
//   a pose, a line param, a rule's when / then, a mate value, a motion setting, a sketch entity, a feature size, a
//   hole point, a pattern) is BAD_ARG naming the field; the edges of the ranges (timer 0.05, wait −0, delay −1e−9,
//   angles 180 / 360, n 1 / 2.5) fall on the documented side;
// - logic values (booleans and enums) in the same places: typed ones refuse strings; the untyped fields of a feature
//   or an entity take a string "false" as true (C73);
// - the name rule over every function whose describe() entry has a name / title param (the list is checked against
//   describe(), so a new one needs a case here), and addFeature / updateFeature; keys (describe, view.set) exempt;
// - every failed call leaves rev as it was and fires no 'change', synchronous and asynchronous (C72 for a failed
//   Part call that rolled back); a failed addSketch closes the sketch that was open (C74); assembly.insert opts.name is
//   not the component name (C76).
import { asmHarness } from './lib/asm-harness.mjs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const H = await asmHarness({ env: null });
const { ok, w } = H, sim = w.sim, S = w.__app.S;
const notSim = [];
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
// every 'change' the app emits, with its rev
const changes = []; sim.app.on('change', e => changes.push(e.rev));
const settle = () => H.sleep(25);
// run a call that must fail: its code, its message, and whether rev / 'change' / the document moved
async function refused(fn) {
  await settle(); changes.length = 0;
  const r0 = sim.app.state().rev, d0 = docNow();
  const x = await err(fn);
  if (x.code && !(x instanceof sim.SimError && x.details && typeof x.details.retry === 'boolean')) notSim.push(x.message);
  await settle();
  return { code: x.code || 'taken', msg: x.message || JSON.stringify(x.ok)?.slice(0, 60), rev: sim.app.state().rev === r0, events: changes.slice(), same: docNow() === d0 };
}
const docNow = () => JSON.stringify(S.mode === 'part' ? S.part : S.doc);
// check a table of calls that must be BAD_ARG with a message matching re (and the field named), nothing changed
async function table(label, cases, re = /must be|must not|is required/) {
  const bad = [];
  for (const [n, fn, field, noEvents = true] of cases) {
    const r = await refused(fn);
    if (r.code !== 'BAD_ARG' || !re.test(r.msg) || (field && !r.msg.includes(field)) || !r.rev || (noEvents && r.events.length) || !r.same) bad.push(`${n}: ${r.code} ${r.msg}${r.rev ? '' : ' [rev moved]'}${r.events.length ? ' [change ' + r.events + ']' : ''}${r.same ? '' : ' [document changed]'}`);
  }
  ok(!bad.length, `${label} (${cases.length} calls): BAD_ARG naming the field, rev and the document unchanged, no 'change' · ${bad.join(' | ')}`);
}
const finite = /must be (a finite number|a whole number|number\[3\]|\[u, v\])/;

// ======== Layout
sim.app.setMode('line'); sim.app.new({ title: 'C110 numbers' });
const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0] });
const eye = sim.line.add({ preset: 'eye', on: conv.id, pos: [300, 0, 0] });
const ax = sim.line.add({ preset: 'linX', pos: [0, 900, 0], params: { mode: 'trig' } });
const cam = sim.line.add({ preset: 'cam', on: conv.id });
await table('Layout: numeric strings and non-finite numbers in line.add / update / move / rotate / attach', [
  ['add pos ["0", 0, 0]', () => sim.line.add({ preset: 'box', pos: ['0', 0, 0] }), 'opts.pos'],
  ['add rot [0, 0, Infinity]', () => sim.line.add({ preset: 'box', rot: [0, 0, Infinity] }), 'opts.rot'],
  ['add params.H "80"', () => sim.line.add({ preset: 'box', params: { H: '80' } }), 'params.H'],
  ['add params.L -Infinity', () => sim.line.add({ preset: 'conv', params: { L: -Infinity } }), 'params.L'],
  ['update params.v NaN', () => sim.line.update(conv.id, { params: { v: NaN } }), 'params.v'],
  ['update params.A "-100" (linear)', () => sim.line.update(ax.id, { params: { A: '-100' } }), 'params.A'],
  ['update params.wd "150" (camera)', () => sim.line.update(cam.id, { params: { wd: '150' } }), 'params.wd'],
  ['update pos [0, NaN, 0]', () => sim.line.update(conv.id, { pos: [0, NaN, 0] }), 'patch.pos'],
  ['move by [1e400, 0, 0]', () => sim.line.move(conv.id, { by: [1e400, 0, 0] }), 'opts.by'],
  ['move to ["5", 0, 0]', () => sim.line.move(conv.id, { to: ['5', 0, 0] }), 'opts.to'],
  ['rotate to [0, 0, "90"]', () => sim.line.rotate(conv.id, { to: [0, 0, '90'] }), 'opts.to'],
  ['rotate by [0, 0, -Infinity]', () => sim.line.rotate(conv.id, { by: [0, 0, -Infinity] }), 'opts.by'],
], finite);
await table('Run, Line Logic, View: numbers given as strings or non-finite, at any depth', [
  ['run.step("2")', () => sim.run.step('2'), 'n'],
  ['run.step(Infinity)', () => sim.run.step(Infinity), 'n'],
  ['run.advance(NaN)', () => sim.run.advance(NaN), 'seconds'],
  ['run.setRate("1")', () => sim.run.setRate('1'), 'rate'],
  ['run.events({ since: "0" })', () => sim.run.events({ since: '0' }), 'since'],
  ['logic delay "1"', () => sim.logic.add({ when: { type: 'start' }, delay: '1', then: [{ do: 'wait', s: 1 }] }), 'delay'],
  ['logic then[1].s NaN (the second action)', () => sim.logic.add({ when: { type: 'start' }, then: [{ do: 'wait', s: 1 }, { do: 'wait', s: NaN }] }), 'then[1].s'],
  ['logic when.start "0"', () => sim.logic.add({ when: { type: 'timer', every: 1, start: '0' }, then: [{ do: 'wait', s: 1 }] }), 'when.start'],
  ['logic when.every Infinity', () => sim.logic.add({ when: { type: 'timer', every: Infinity }, then: [{ do: 'wait', s: 1 }] }), 'when.every'],
  ['view.setCamera fov "45"', () => sim.view.setCamera({ fov: '45' }), 'fov'],
  ['view.setCamera target [0, 0, NaN]', () => sim.view.setCamera({ target: [0, 0, NaN] }), 'opts.target'],
  ['view.screenshot width "100"', () => sim.view.screenshot({ width: '100' }), 'width'],
], finite);
await table('ranges at their edges: timer 0.0499, delay −1e−9, wait −0.001, run.step 1.5, linear A one µm past the travel', [
  ['timer every 0.0499', () => sim.logic.add({ when: { type: 'timer', every: 0.0499 }, then: [{ do: 'wait', s: 1 }] }), '0.05'],
  ['delay -1e-9', () => sim.logic.add({ when: { type: 'start' }, delay: -1e-9, then: [{ do: 'wait', s: 1 }] }), 'delay'],
  ['wait -0.001', () => sim.logic.add({ when: { type: 'start' }, then: [{ do: 'wait', s: -0.001 }] }), 'then[0].s'],
  ['run.step(1.5)', () => sim.run.step(1.5), 'whole number'],
  ['linX A -320.001', () => sim.line.update(ax.id, { params: { A: -320.001 } }), '±320'],
]);
{
  const r1 = sim.logic.add({ when: { type: 'timer', every: 0.05, start: 0 }, delay: 0, then: [{ do: 'wait', s: -0 }] });
  ok(r1.when.every === 0.05 && r1.when.start === 0 && r1.delay === 0 && r1.then[0].s === 0, 'the documented edges are taken: timer every 0.05, start 0, delay 0, wait −0 (stored as 0)');
  sim.logic.remove(r1.id);
  ok(sim.line.update(ax.id, { params: { A: -320, B: 320 } }).params.B === 320, 'linX A −320 / B 320 (the ends of the travel) are taken');
}
// logic values in Layout: typed booleans and enums refuse look-alikes
await table('logic values in Layout: strings for booleans, wrong-case enums', [
  ['logic enabled "false"', () => sim.logic.add({ enabled: 'false', when: { type: 'start' }, then: [{ do: 'wait', s: 1 }] }), 'enabled'],
  ['logic then run "false"', () => sim.logic.add({ when: { type: 'start' }, then: [{ do: 'conveyor', id: conv.id, run: 'false' }] }), 'run'],
  ['logic then run 0', () => sim.logic.add({ when: { type: 'start' }, then: [{ do: 'conveyor', id: conv.id, run: 0 }] }), 'run'],
  ['logic when.edge 1', () => sim.logic.add({ when: { type: 'sensor', id: eye.id, edge: 1 }, then: [{ do: 'wait', s: 1 }] }), 'edge'],
  ['logic when.type "Start"', () => sim.logic.add({ when: { type: 'Start' }, then: [{ do: 'wait', s: 1 }] }), 'when.type'],
  ['logic then to "b"', () => sim.logic.add({ when: { type: 'start' }, then: [{ do: 'axis', id: ax.id, to: 'b' }] }), 'to'],
  ['line params dir "1"', () => sim.line.update(conv.id, { params: { dir: '1' } }), 'dir'],
  ['line params mode "Recip"', () => sim.line.update(ax.id, { params: { mode: 'Recip' } }), 'mode'],
  ['view.setSettings shadows "false"', () => sim.view.setSettings({ shadows: 'false' }), 'shadows'],
  ['line.add on 5', () => sim.line.add({ preset: 'box', on: 5 }), 'opts.on'],
], /must be|must not|one of/);

// ======== Part
await sim.part.open(); sim.part.new({ name: 'C110 part' });
const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [60, 40] }] });
const ex = await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 20 });
const edges = await sim.part.edges(), top = (await sim.part.faces({ normal: [0, 0, 1] }))[0];
await table('Part: numeric strings and non-finite numbers in feature sizes, hole points, patterns', [
  ['extrude d "5"', () => sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: '5' }), 'opts.d'],
  ['updateFeature d Infinity', () => sim.part.updateFeature(ex.id, { d: Infinity }), 'patch.d'],
  ['updateFeature d "30"', () => sim.part.updateFeature(ex.id, { d: '30' }), 'patch.d'],
  ['fillet r NaN', () => sim.part.addFeature({ type: 'fillet', refs: [edges[0].ref], r: NaN }), 'opts.r'],
  ['chamfer d2 "1"', () => sim.part.addFeature({ type: 'chamfer', refs: [edges[0].ref], d: 2, d2: '1' }), 'opts.d2'],
  ['hole pts [[NaN, 10, 20]]', () => sim.part.addFeature({ type: 'hole', face: top.ref, pts: [[NaN, 10, 20]], dia: 5, depth: 5 }), 'pts'],
  ['hole pts [["10", 10, 20]]', () => sim.part.addFeature({ type: 'hole', face: top.ref, pts: [['10', 10, 20]], dia: 5, depth: 5 }), 'pts'],
  ['hole cbDepth Infinity', () => sim.part.addFeature({ type: 'hole', holeType: 'cbore', face: top.ref, pts: [[10, 10, 20]], dia: 5, depth: 5, cbDia: 9, cbDepth: Infinity }), 'cbDepth'],
  ['lpattern n "2"', () => sim.part.addFeature({ type: 'lpattern', feats: [ex.id], dir: 'X', n: '2', d: 100 }), 'opts.n'],
  ['lpattern n 2.5', () => sim.part.addFeature({ type: 'lpattern', feats: [ex.id], dir: 'X', n: 2.5, d: 100 }), 'opts.n'],
  ['lpattern n2 0', () => sim.part.addFeature({ type: 'lpattern', feats: [ex.id], dir: 'X', n: 2, d: 100, dir2: 'Y', n2: 0, d2: 50 }), 'opts.n2'],
  ['cpattern ang 360.001', () => sim.part.addFeature({ type: 'cpattern', feats: [ex.id], axis: 'Z', n: 2, ang: 360.001 }), 'opts.ang'],
  ['hole tip 180', () => sim.part.addFeature({ type: 'hole', face: top.ref, pts: [[10, 10, 20]], dia: 5, depth: 5, tip: 180 }), 'opts.tip'],
  ['hole csAng 180', () => sim.part.addFeature({ type: 'hole', holeType: 'csink', face: top.ref, pts: [[10, 10, 20]], dia: 5, depth: 5, csDia: 8, csAng: 180 }), 'opts.csAng'],
  ['extrude d -0', () => sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: -0 }), 'opts.d'],
  ['faces normal [0, 0, "1"]', () => sim.part.faces({ normal: [0, 0, '1'] }), 'opts.normal'],
]);
{
  const okc = {};
  for (const [n, o] of [['revolve-free cpattern ang 360', { type: 'cpattern', feats: [ex.id], axis: 'Z', n: 2, ang: 360 }], ['chamfer d2 0 (equal)', { type: 'chamfer', refs: [edges[1].ref], d: 2, d2: 0 }], ['hole tip 179.9', { type: 'hole', face: top.ref, pts: [[10, 10, 20]], dia: 5, depth: 5, tip: 179.9 }]]) {
    const r = await err(() => sim.part.addFeature(o)); okc[n] = r.code || 'ok'; if (r.ok) await sim.part.removeFeature(r.ok.id);
  }
  ok(Object.values(okc).every(v => v === 'ok'), 'the edges inside the ranges are taken: cpattern ang 360, chamfer d2 0, hole tip 179.9 · ' + JSON.stringify(okc));
}
await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'line', a: [100, 0], b: [140, 0] }], keepOpen: true });
const [circ] = sim.part.sketchAdd([{ type: 'circle', c: [200, 200], r: 5 }]);
await table('Sketch: numbers in entities, the second entity, relations and dimensions', [
  ['circle c ["0", 0]', () => sim.part.sketchAdd([{ type: 'circle', c: ['0', 0], r: 5 }]), 'entities[0].c'],
  ['line a [Infinity, 0]', () => sim.part.sketchAdd([{ type: 'line', a: [Infinity, 0], b: [5, 5] }]), 'entities[0].a'],
  ['arc mid [5, "5"]', () => sim.part.sketchAdd([{ type: 'arc', p1: [0, 0], p2: [10, 0], mid: [5, '5'] }]), 'entities[0].mid'],
  ['point p [NaN, 0]', () => sim.part.sketchAdd([{ type: 'point', p: [NaN, 0] }]), 'entities[0].p'],
  ['slot width "4"', () => sim.part.sketchAdd([{ type: 'slot', p1: [0, 0], p2: [10, 0], width: '4' }]), 'entities[0].width'],
  ['the second entity r "5" (the first is good)', () => sim.part.sketchAdd([{ type: 'circle', c: [0, 0], r: 5 }, { type: 'circle', c: [0, 0], r: '5' }]), 'entities[1].r'],
  ['sketchRelate diameter "10"', () => sim.part.sketchRelate({ type: 'diameter', refs: [circ.id], value: '10' }), 'value'],
  ['sketchRelate diameter Infinity', () => sim.part.sketchRelate({ type: 'diameter', refs: [circ.id], value: Infinity }), 'value'],
  ['sketchRelate distance 0', () => sim.part.sketchRelate({ type: 'distance', refs: ['L1'], value: 0 }), 'value'],
]);
// logic values in Part: typed ones refused; the untyped fields of a feature / entity (C73)
await table('Part typed booleans and enums: keepOpen "false", type "Circle", relation "Horizontal"', [
  ['addSketch keepOpen "false"', () => sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [0, 400], r: 5 }], keepOpen: 'false' }), 'keepOpen'],
  ['sketchAdd type "Circle"', () => sim.part.sketchAdd([{ type: 'Circle', c: [0, 0], r: 6 }]), 'type'],
  ['sketchRelate type "Horizontal"', () => sim.part.sketchRelate({ type: 'Horizontal', refs: ['L1'] }), 'Horizontal'],
], /must be|unknown/);
{
  const vals = {};
  for (const v of ['false', 0, 'no']) {
    const r = await err(() => sim.part.sketchAdd([{ type: 'circle', c: [300, 300], r: 4, construction: v }]));
    vals[`construction ${JSON.stringify(v)}`] = r.code || (sim.part.sketch().entities.find(e => e.id === r.ok[0].id).construction ? 'taken as construction' : 'taken as normal');
    if (r.ok) sim.part.sketchRemove([r.ok[0].id]);
  }
  // C74: a failed addSketch while a sketch is open leaves that sketch open
  const open0 = sim.app.state().sketch, n0 = sim.part.get().features.length;
  const fx = await err(() => sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [0, 300], r: '5' }] }));
  const open1 = sim.app.state().sketch;
  ok(fx.code === 'BAD_ARG' && open0 && open1 === open0 && sim.part.get().features.length === n0, `C74 a failed addSketch (BAD_ARG) while a sketch is open changes nothing: the open sketch stays open (${open0} → ${open1}), no feature added`);
  if (!sim.app.state().sketch) await sim.part.editSketch(open0);
  await table('addSketch with a bad number in an entity or a relation (asynchronous, rolled back; its \'change\' events are C72)', [
    ['addSketch entities[0].r "5"', () => sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [0, 300], r: '5' }] }), 'entities[0].r', false],
    ['addSketch relations[0].value "5"', () => sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [0, 300], r: 5 }], relations: [{ type: 'radius', refs: ['C1'], value: '5' }] }), 'value', false],
    ['addSketch entities[1].start Infinity', () => sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [0, 300], r: 5 }, { type: 'arc', c: [0, 0], r: 5, start: Infinity, end: 90 }] }), 'entities[1].start', false],
  ]);
  if (sim.app.state().sketch) await sim.part.exitSketch();
  const zr = async () => { const f = await sim.part.faces(); const z = f.map(x => x.point[2]); return [Math.min(...z), Math.max(...z)]; };
  const z0 = await zr();
  for (const v of ['false', 'no']) {
    const r = await err(() => sim.part.updateFeature(ex.id, { flip: v }));
    const z = await zr();
    vals[`extrude flip ${JSON.stringify(v)}`] = r.code || (z[1] < z0[1] ? 'taken, flipped' : 'taken, not flipped');
    if (!r.code) await sim.part.updateFeature(ex.id, { flip: false });
  }
  const cp = await err(() => sim.part.addFeature({ type: 'cpattern', feats: [ex.id], axis: 'Z', n: 3, ang: 30, equal: 'false' }));
  vals['cpattern equal "false"'] = cp.code || 'taken (stored ' + JSON.stringify(S.part.feats.find(f => f.id === cp.ok.id).equal) + ')';
  if (cp.ok) await sim.part.removeFeature(cp.ok.id);
  ok(Object.values(vals).every(v => v === 'BAD_ARG'), `C73 a string or a number for a yes / no field of a sketch entity or a feature (construction, flip, equal) is BAD_ARG, as typed booleans are (keepOpen "false", logic enabled "false"); a string "false" must never act as true · ${JSON.stringify(vals)}`);
}

// ======== Assembly, mates, library
const blk = sim.app.getDocument();
await sim.assembly.open(); sim.assembly.new({ title: 'C110 asm' });
const [a] = await sim.assembly.insert({ part: blk, name: 'A' }), [b] = await sim.assembly.insert({ part: blk, name: 'B', at: [0, 0, 100] });
const up = sim.mates.features(a.id, { kind: 'plane', normal: [0, 0, 1], limit: 1 })[0], dn = sim.mates.features(b.id, { kind: 'plane', normal: [0, 0, -1], limit: 1 })[0];
const edge = sim.mates.features(a.id, { entity: 'edge', limit: 1 })[0];
const m = sim.mates.add({ type: 'dist', refs: [dn.ref, up.ref], value: 5 });
await table('Assembly and mates: numbers given as strings or non-finite, nested values included', [
  ['features radius "5"', () => sim.mates.features(a.id, { radius: '5' }), 'radius'],
  ['features near [0, NaN, 0]', () => sim.mates.features(a.id, { near: [0, NaN, 0] }), 'near'],
  ['mates.add value "5"', () => sim.mates.add({ type: 'dist', refs: [dn.ref, up.ref], value: '5' }), 'value'],
  ['mates.add values.dist Infinity', () => sim.mates.add({ type: 'dist', refs: [dn.ref, up.ref], values: { dist: Infinity } }), 'values.dist'],
  ['mates.update value NaN', () => sim.mates.update(m.id, { value: NaN }), 'value'],
  ['mates.update values.dist "7"', () => sim.mates.update(m.id, { values: { dist: '7' } }), 'values.dist'],
  ['assembly.move along distance "5"', () => sim.assembly.move(b.id, { along: up.ref, distance: '5' }), 'distance'],
  ['assembly.rotate about angle Infinity', () => sim.assembly.rotate(b.id, { about: up.ref, angle: Infinity }), 'angle'],
  ['assembly.update pos [0, 0, "100"]', () => sim.assembly.update(b.id, { pos: [0, 0, '100'] }), 'pos'],
  ['addExplodeStep distance NaN', () => sim.assembly.addExplodeStep({ ids: [b.id], distance: NaN }), 'distance'],
  ['pattern count "2"', () => sim.assembly.pattern({ type: 'linear', ids: [b.id], ref: edge.ref, count: '2', spacing: 100 }), 'count'],
  ['pattern spacing Infinity', () => sim.assembly.pattern({ type: 'linear', ids: [b.id], ref: edge.ref, count: 2, spacing: Infinity }), 'spacing'],
  ['pattern equal "false"', () => sim.assembly.pattern({ type: 'circular', ids: [b.id], ref: edge.ref, count: 2, equal: 'false' }), 'equal'],
], /must be/);
sim.mates.remove(m.id);
const lc = await sim.assembly.saveToLibrary({ name: 'C110 lib', category: 'Test' });
await sim.library.edit(lc.id);
const freeP = sim.assembly.list().filter(x => x.type === 'cad').find(p => (sim.mates.dof({ item: p.id })[0] || {}).free?.length);
const mo = sim.library.addMotion(freeP.id, { index: 0, settings: { mode: 'recip', A: 0, B: 50, v: 80 } });
await table('Library: versions, motion index and settings', [
  ['revert version "1"', () => sim.library.revert(lc.id, '1'), 'version'],
  ['addMotion index "0"', () => sim.library.addMotion(freeP.id, { index: '0' }), 'index'],
  ['addMotion settings.v "80"', () => sim.library.addMotion(freeP.id, { index: 0, settings: { v: '80' } }), 'v'],
  ['addMotion settings.B Infinity', () => sim.library.addMotion(freeP.id, { index: 0, settings: { B: Infinity } }), 'B'],
  ['addMotion settings.mode "Recip"', () => sim.library.addMotion(freeP.id, { index: 0, settings: { mode: 'Recip' } }), 'mode'],
  ['updateMotion v -5', () => sim.library.updateMotion(mo.id, { v: -5 }), 'v'],
  ['updateMotion acc "500"', () => sim.library.updateMotion(mo.id, { acc: '500' }), 'acc'],
], /must be/);
ok(S.doc.drivers.length === 1, 'a refused addMotion leaves no motion behind (one Undo step rolled back) · ' + S.doc.drivers.length);
sim.library.close?.();
if (sim.app.getMode() !== 'line') sim.app.setMode('line');

// ======== names: one rule over every function with a name / title param (describe() is the list)
sim.app.new({ title: 'C110 names' });
const isName = p => p.type === 'string' && !p.key && /(^|\.)(name|title)$/.test(p.name);
const KEYS = ['sim.describe', 'sim.view.set', 'sim.seq.addVar', 'sim.seq.updateVar']; // key: true in the param table (a key looked up, not a name; a variable's name is an identifier, round 10)
const withName = sim.describe().filter(e => e.params.some(isName)).map(e => e.name).filter(n => !KEYS.includes(n)).sort();
const L = { conv: null, rule: null };
// for each such function: a call with the given name in the right mode (the setup it needs made first)
const CALL = {
  'sim.line.add': n => sim.line.add({ preset: 'box', pos: [0, 2000, 0], name: n }),
  'sim.line.update': n => sim.line.update(L.conv, { name: n }),
  'sim.app.new': n => sim.app.new({ title: n }),
  'sim.app.setTitle': n => sim.app.setTitle(n),
  'sim.app.loadDocument': n => sim.app.loadDocument(L.doc, { name: n }),
  'sim.logic.add': n => sim.logic.add({ name: n, when: { type: 'start' }, then: [{ do: 'wait', s: 1 }] }),
  'sim.logic.update': n => sim.logic.update(L.rule, { name: n }),
  'sim.seq.add': n => sim.seq.add({ name: n, steps: [{ next: 'TRUE' }] }),
  'sim.seq.update': n => sim.seq.update(L.seq, { name: n }),
  'sim.seq.addStep': n => sim.seq.addStep(L.seq, { name: n }),
  'sim.seq.updateStep': n => sim.seq.updateStep(L.seq + '.S0', { name: n }),
  'sim.library.update': n => sim.library.update(lc.id, { name: n }),
  'sim.library.duplicate': n => sim.library.duplicate(lc.id, n),
  'sim.library.save': n => sim.library.save({ name: n }),
  'sim.assembly.new': n => sim.assembly.new({ title: n }),
  'sim.assembly.insert': n => sim.assembly.insert({ part: blk, name: n }),
  'sim.assembly.update': n => sim.assembly.update(L.a, { name: n }),
  'sim.assembly.formSubassembly': n => sim.assembly.formSubassembly([L.a, L.b], n),
  'sim.assembly.savePosition': n => sim.assembly.savePosition(n),
  'sim.assembly.saveToLibrary': n => sim.assembly.saveToLibrary({ name: n, category: 'Test' }),
  'sim.part.new': n => sim.part.new({ name: n }),
  'sim.part.addSketch': n => sim.part.addSketch({ plane: 'XY', name: n, entities: [{ type: 'circle', c: [0, 0], r: 5 }] }),
  'sim.part.addFeature': n => sim.part.addFeature({ type: 'extrude', sketch: L.sk, d: 5, name: n }),
  'sim.part.updateFeature': n => sim.part.updateFeature(L.f, { name: n }),
};
const untested = withName.filter(n => !CALL[n]);
ok(!untested.length, `every function whose describe() entry has a name / title param has a case here (${withName.length}) · not covered: ${untested.join(', ')}`);
const nameOf = r => { const v = Array.isArray(r) ? r[0] : r; return v && typeof v === 'object' ? (v.name ?? v.title) : v; };
async function setupFor(fn) {
  const ns = fn.split('.')[1];
  if (ns === 'line' || ns === 'logic' || ns === 'seq' || fn.startsWith('sim.app.')) {
    if (sim.app.getMode() !== 'line') sim.app.setMode('line');
    if (!L.conv || !S.doc.items.some(i => i.id === L.conv)) L.conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0] }).id;
    if (!L.rule || !sim.logic.list().some(r => r.id === L.rule)) L.rule = sim.logic.add({ when: { type: 'start' }, then: [{ do: 'wait', s: 1 }] }).id;
    if (ns === 'seq' && (!L.seq || !sim.seq.list().some(c => c.tag === L.seq))) L.seq = sim.seq.add({ steps: [{ next: 'TRUE' }] }).tag;
    L.doc = sim.app.getDocument(); delete L.doc.title;
  } else if (fn === 'sim.library.save') { if (sim.app.getMode() !== 'library') await sim.library.edit(lc.id); }
  else if (ns === 'library') { if (sim.app.getMode() !== 'line') sim.app.setMode('line'); }
  else if (ns === 'assembly') {
    if (sim.app.getMode() !== 'assembly') { if (sim.app.getMode() !== 'line') sim.app.setMode('line'); await sim.assembly.open(); }
    if (!sim.assembly.list().length) sim.assembly.new({ title: 'C110 names asm' });
    for (const s of sim.assembly.subassemblies()) sim.assembly.dissolve(s.id);
    const parts = sim.assembly.list().filter(x => x.type === 'cad');
    if (parts.length < 2) for (let i = parts.length; i < 2; i++) await sim.assembly.insert({ part: blk, at: [i * 200, 0, 0] });
    const ps = sim.assembly.list().filter(x => x.type === 'cad'); L.a = ps[0].id; L.b = ps[1].id;
  } else if (ns === 'part') {
    if (sim.app.getMode() !== 'part') { if (sim.app.getMode() !== 'line') sim.app.setMode('line'); await sim.part.open(); }
    if (sim.app.state().sketch) await sim.part.exitSketch();
    if (!L.sk || !sim.part.get().features.some(f => f.id === L.sk)) { sim.part.new({ name: 'C110 names part' }); L.sk = (await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [30, 20] }] })).id; L.f = (await sim.part.addFeature({ type: 'extrude', sketch: L.sk, d: 4 })).id; }
  }
}
{
  const bad = [];
  for (const fn of withName.filter(n => CALL[n])) {
    for (const [what, v] of [['empty', ''], ['blank', '  '], ['tab', '\t\n'], ['a number', 5]]) {
      await setupFor(fn);
      const r = await refused(() => CALL[fn](v));
      if (r.code !== 'BAD_ARG' || !r.rev || r.events.length || !r.same) bad.push(`${fn} ${what}: ${r.code}${r.rev ? '' : ' [rev moved]'}${r.events.length ? ' [change]' : ''}${r.same ? '' : ' [changed]'}`);
    }
    if (fn === 'sim.assembly.insert') continue; // its name is not the component's name: C76, below
    await setupFor(fn);
    const want = `Padded ${fn.split('.').pop()}`;
    const p = await err(() => CALL[fn](`  ${want}  `));
    const got = p.code ? p.code : fn === 'sim.app.loadDocument' || fn === 'sim.part.new' ? sim.app.state().title : nameOf(p.ok);
    if (got !== want) bad.push(`${fn} padded: ${JSON.stringify(got)}`);
    if (fn === 'sim.part.new') L.sk = null;
  }
  ok(!bad.length, `names over every such function: '', '  ', '\\t\\n' and a number are BAD_ARG (nothing changed, no 'change'), '  Padded Name  ' is trimmed · ${bad.join(' | ')}`);
}
{
  await setupFor('sim.assembly.insert');
  const got = {};
  for (const n of ['Plate', '  Padded insert  ']) { const r = await err(() => sim.assembly.insert({ part: blk, name: n })); got[n] = r.code || r.ok[0].name; }
  ok(got.Plate === 'Plate' && got['  Padded insert  '] === 'Padded insert', `C76 assembly.insert opts.name ("File name / component name") names the component: ${JSON.stringify(got)} (the part's own name is used instead)`);
}
{
  if (sim.app.getMode() !== 'line') sim.app.setMode('line');
  const k1 = await err(() => sim.describe('  logic  ')), k2 = await err(() => sim.view.set(' top '));
  ok(k1.code === 'NOT_FOUND' && k2.code && k2.code !== 'INTERNAL', `keys are not names (not trimmed): describe('  logic  ') NOT_FOUND, view.set(' top ') ${k2.code}`);
}

// ======== a failed asynchronous call: no 'change', rev never goes back (C72)
await setupFor('sim.part.addSketch');
{
  await settle(); changes.length = 0;
  const r0 = sim.app.state().rev;
  const x = await err(() => sim.part.addSketch({ plane: 'XY', entities: [{ type: 'circle', c: [0, 300], r: 5 }], relations: [{ type: 'radius', refs: [0], value: 5 }] }));
  await settle();
  const r1 = sim.app.state().rev, during = changes.slice();
  await sim.part.updateFeature(L.f, { d: 6 }); await settle();
  const after = changes.slice(during.length), all = changes.slice();
  const back = all.some((v, i) => i && v < all[i - 1]);
  ok(x.code === 'BAD_ARG' && r1 === r0 && !during.length && !back, `C72 a failed addSketch (the sketch made, then rolled back) fires no 'change' and rev never goes back in a 'change' event: rev ${r0} → ${r1}, 'change' during the failed call ${JSON.stringify(during)}, then a real change ${JSON.stringify(after)}`);
}
{
  await settle(); changes.length = 0;
  const r0 = sim.app.state().rev, e = await err(() => sim.part.addFeature({ type: 'fillet', refs: [{ edge: 0 }], r: 500 }));
  await settle();
  ok(e.code === 'REFUSED' && sim.app.state().rev === r0 && !changes.length, `a fillet too big (REFUSED after the preview): rev ${r0} → ${sim.app.state().rev}, 'change' ${JSON.stringify(changes)}`);
}

ok(!notSim.length, 'every refusal is a SimError with details · ' + notSim.slice(0, 4).join(' | '));
ok(!unhandled.length, 'no unhandled rejections ' + unhandled.join(' | '));
H.end();
