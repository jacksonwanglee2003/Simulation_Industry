// Agent C round 2 — regression, persistence, performance and Help for the round-5 line automation: photo eyes and
// a camera on Every that no rule uses do not change how the sample line runs (passive sensing: same transfers and
// unloads); an old line file without the new parameters or a logic key opens and runs exactly as the same line
// does now, and a line without rules is saved without a logic key; the browser keeps rules, eyes, pushers and
// camera triggers across a reload; Pack and Go carries the rules (also when packed mid-run) and opens with them;
// deleting a pusher a rule uses, Undo, Redo; a copied eye is not in the rules; a busy line with logic runs 60 s
// (and 600 s) of simulated time in reasonable wall time with bounded products; Help: every new label of the
// Properties panel, Line Logic, Statistics and Measure is in a topic, searches find the new features, the topics
// open from F1, README and docs/API.md describe them, sim.describe lists them with parameters.
import fs from 'fs';
import { simPage } from './lib/sim-page.mjs';
import { TOPICS, topicText } from '../src/help/content.js';

const P = await simPage(), { ok, sim, d, w, err, S, A, key } = P;
const near = (a, b, e) => Math.abs(a - b) <= e;
const flow = () => sim.run.events({ kind: ['transfer', 'remove', 'unload'], names: true }).map(e => `${e.t} ${e.kind} ${e.row.product} ${e.row.from}>${e.row.to}`).join('\n');

// ---- the sample line: sensing that no rule uses changes nothing
sim.line.loadSample();
const sample = sim.app.getDocument();
sim.run.advance(40);
const base = flow();
ok(base.split('\n').length >= 10, `the sample line runs 40 s: ${base.split('\n').length} transfers / unloads`);
sim.run.reset();
const inf = sim.line.list().find(i => i.name === 'Infeed Conveyor'), insp = sim.line.list().find(i => i.name === 'Inspection Conveyor');
sim.line.add({ preset: 'eye', on: inf.id, pos: [300, 0, 0] });
sim.line.add({ preset: 'eye', on: insp.id, pos: [0, 0, 0], params: { dir: 'x', L: 600 } });
const camS = sim.line.list().find(i => i.type === 'camera');
sim.line.update(camS.id, { params: { trig: 'every', period: 0.3 } });
sim.run.advance(40);
ok(flow() === base, 'two photo eyes and the camera inspecting every 0.3 s: the same transfers and unloads at the same times');
ok(sim.run.events({ kind: 'sensor' }).length > 10 && sim.run.events({ kind: 'inspect' }).length === Math.floor(40 / 0.3 + 1e-9), `(they did fire: ${sim.run.events({ kind: 'sensor' }).length} sensor events, ${sim.run.events({ kind: 'inspect' }).length} inspections)`);
sim.run.reset();

// ---- an old line file (before round 5: no ngEvery, trig, period, dof, q; no logic) opens and runs as now
const old = JSON.parse(JSON.stringify(sample));
for (const it of old.items) { for (const k of ['ngEvery', 'trig', 'period', 'dof', 'q']) delete it.p[k]; }
delete old.logic;
await sim.app.loadDocument(old);
ok(sim.line.list().length === sample.items.length && sim.logic.list().length === 0, 'the old file opens');
const cm = sim.line.get(sim.line.list().find(i => i.type === 'camera').id).params;
ok(cm.trig === 'off' && cm.dof === 40 && cm.period === 1 && sim.line.get(inf.id).params.ngEvery === 0, 'the new parameters take their defaults (Trigger Off, dof 40, NG none)');
sim.run.advance(40);
ok(flow() === base && !sim.run.events({ kind: ['sensor', 'inspect', 'rule', 'reject'] }).length, 'it runs exactly as the sample line, with no new events');
ok(sim.run.stats().fedNG === 0 && sim.run.stats().inspectionTotals.triggers === 0, 'no NG products, no inspections');
sim.run.reset();
const saved = sim.app.getDocument();
ok(!('logic' in saved) && JSON.stringify(Object.keys(saved).sort()) === JSON.stringify(Object.keys(sample).filter(k => k !== 'logic').sort()), `saved again: no logic key (keys: ${Object.keys(saved).join(', ')})`);

// ---- rules, Undo / Redo of equipment they use, a copy of an eye
sim.app.new({ title: 'Persist' });
const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 2000, v: 200, feed: 2, ngEvery: 2, end: 'remove' } });
const eye = sim.line.add({ preset: 'eye', on: conv.id, pos: [-300, 0, 0], params: { L: 350, h: 30 } });
const cam = sim.line.add({ preset: 'cam', on: conv.id, pos: [-360, 0, 480], params: { trig: 'logic', fw: 250, fh: 200, dof: 25 } });
const pu = sim.line.add({ preset: 'pusher', on: conv.id, pos: [400, -150, 0], params: { S: 320, v: 700, dwell: 0.1 } });
const lin = sim.line.add({ preset: 'linX', pos: [0, 900, 0], params: { mode: 'trig' } });
const r1 = sim.logic.add({ name: 'shoot', when: { type: 'sensor', id: eye.id, edge: 'on' }, then: [{ do: 'camera', id: cam.id }, { do: 'axis', id: lin.id, to: 'B' }] });
const r2 = sim.logic.add({ name: 'kick', when: { type: 'camera', id: cam.id, result: 'NG' }, delay: 3.5, then: [{ do: 'pusher', id: pu.id }] });
const r3 = sim.logic.add({ name: 'home', enabled: false, when: { type: 'timer', every: 4, start: 1 }, then: [{ do: 'axis', id: lin.id, to: 'A' }] });
const u0 = sim.app.state().undo;
sim.line.remove(pu.id);
ok(sim.logic.get(r2.id).problems.some(p => p.level === 'error'), 'deleting the pusher: the kick rule has an error');
sim.app.undo();
ok(sim.logic.get(r2.id).problems.length === 0 && sim.app.state().undo === u0, 'Undo: it is fine again');
sim.app.redo();
ok(sim.logic.get(r2.id).problems.length === 1, 'Redo: the error is back');
sim.app.undo();
const cp = sim.line.duplicate(eye.id);
ok(cp && cp.id !== eye.id && cp.type === 'sensor' && sim.logic.get(r1.id).when.id === eye.id && !sim.logic.list().some(r => JSON.stringify(r).includes(cp.id)), 'a copied photo eye is not in any rule (the rules still name the original)');
sim.app.undo();
sim.run.advance(20);
const csv0 = sim.run.exportCsv().text;
sim.run.reset();

// ---- Pack and Go (also while paused mid-run) carries the rules
sim.run.advance(3);
const n0 = P.saved.length;
d.getElementById('lPack').click();
let ok1 = false; for (let i = 0; i < 100 && P.saved.length === n0; i++) await P.sleep(20);
const pack = P.saved.length > n0 ? JSON.parse(await P.saved[n0].text()) : null;
ok(pack && pack.kind === 'pack' && pack.line.logic && pack.line.logic.length === 3 && !pack.line.items.some(i => i.spawned), `Pack and Go while paused mid-run: the line with its 3 rules, no products of the run (${pack && pack.line.items.length} items)`);
ok(pack && pack.line.items.find(i => i.id === pu.id).p.S === 320 && pack.line.items.find(i => i.id === cam.id).p.trig === 'logic' && pack.line.items.find(i => i.id === eye.id).p.L === 350, 'with the new parameters');
sim.run.reset();
sim.app.new({ title: 'Blank' });
if (pack) await sim.app.loadDocument(pack);
ok(sim.logic.list().length === 3 && sim.logic.get(r3.id).enabled === false && sim.logic.check().length === 0, 'opening the Pack and Go file brings the rules back (one disabled), all fine');
sim.run.advance(20);
ok(sim.run.exportCsv().text === csv0, 'and it runs the same (same CSV)');
sim.run.reset();

// ---- the browser keeps it all across a reload
await P.sleep(800); // autosave
const store = {}; for (let i = 0; i < w.localStorage.length; i++) { const k = w.localStorage.key(i); store[k] = w.localStorage.getItem(k); }
const P2 = await simPage({ storage: store });
const s2 = P2.sim;
ok(s2.logic.list().length === 3 && s2.logic.list().map(r => r.name).join() === 'shoot,kick,home' && s2.line.get(pu.id).params.v === 700 && s2.line.get(cam.id).params.dof === 25 && s2.line.get(conv.id).params.ngEvery === 2, 'after a reload the line comes back with its rules, pusher, camera and NG settings');
s2.run.advance(20);
ok(s2.run.exportCsv().text === csv0, 'and runs the same');
s2.run.reset();
P2.w.close();

// ---- performance: a busy line with logic, 60 s and 600 s of simulated time
sim.app.new({ title: 'Busy' });
const convs = [], eyes = [], cams = [], pus = [];
for (let k = 0; k < 4; k++) {
  const c = sim.line.add({ preset: 'conv', pos: [0, k * 700, 0], params: { L: 3000, v: 250, feed: 1.2, ngEvery: 3, end: 'remove' } });
  convs.push(c);
  eyes.push(sim.line.add({ preset: 'eye', on: c.id, pos: [-600, 0, 0] }), sim.line.add({ preset: 'eye', on: c.id, pos: [600, 0, 0] }));
  cams.push(sim.line.add({ preset: 'cam', on: c.id, pos: [-660, 0, 480], params: { trig: 'logic', fw: 250, fh: 200 } }));
  pus.push(sim.line.add({ preset: 'pusher', on: c.id, pos: [540, -150, 0] }));
  sim.logic.add({ when: { type: 'sensor', id: eyes[2 * k].id, edge: 'on' }, then: [{ do: 'camera', id: cams[k].id }] });
  sim.logic.add({ when: { type: 'sensor', id: eyes[2 * k + 1].id, edge: 'on', result: 'NG' }, then: [{ do: 'pusher', id: pus[k].id }] });
}
sim.logic.add({ when: { type: 'timer', every: 0.5 }, then: [{ do: 'camera', id: cams[0].id }] });
let t0 = Date.now();
sim.run.advance(60);
const t60 = Date.now() - t0, st = sim.run.stats();
ok(t60 < 30000, `4 conveyors, 8 eyes, 4 cameras, 4 pushers, 9 rules: 60 s simulated in ${t60} ms`);
ok(st.fed > 150 && st.inLine < 60 && st.rejected > 30 && st.rejectedNG === st.rejected, `fed ${st.fed}, in the line ${st.inLine}, rejected ${st.rejected} (all NG), events ${st.events}`);
const ngLeft = sim.run.events({ kind: 'remove' }).filter(e => sim.run.events({ kind: 'inspect' }).some(i => i.result === 'NG' && i.products.some(p => p.id === e.id && p.result === 'NG' && p.full && p.focus)));
ok(ngLeft.length === 0, `no product inspected NG left at a belt end (${ngLeft.length})`);
t0 = Date.now();
sim.run.advance(540);
const t600 = Date.now() - t0, st6 = sim.run.stats();
ok(t600 < 240000 && st6.inLine < 60, `600 s simulated: ${t600} ms more, ${st6.events} events, ${st6.inLine} products in the line`);
t0 = Date.now(); const big = sim.run.exportCsv(); const tc = Date.now() - t0;
t0 = Date.now(); d.getElementById('bStats').click(); const tp = Date.now() - t0;
ok(tc < 5000 && tp < 10000 && big.rows === st6.events, `CSV of ${big.rows} events in ${tc} ms, the Statistics panel opens in ${tp} ms`);
key('Escape');
sim.run.reset();
ok(!S.doc.items.some(i => i.spawned) && sim.run.stats().events === 0, 'Reset after a long run: clean');

// ---- Help
const all = TOPICS.map(t => topicText(t)).join('\n');
const labels = ['Photo Eye', 'Beam length', 'Beam direction', 'Beam height', 'Show beam', 'Reject Pusher', 'Stroke', 'Dwell at full stroke', 'Paddle width', 'Paddle height', 'Paddle above origin',
  'Every N-th product is NG', 'Quality', 'Trigger', 'Trigger every', 'Depth of field', 'View Through Camera', 'Triggered', 'Line Logic', '+ Add Rule', '+ Add Action', 'Delete Rule', 'Delay',
  'Statistics', 'Export CSV', 'Event Log', 'Cycle time', 'Throughput', 'Measure', 'Add Origin', 'Clear Selections', 'Decimal places', 'Show XYZ', 'Normal Distance', 'Center Distance', 'Evaluate'];
const missing = labels.filter(l => !all.includes(l));
ok(!missing.length, `every new label is in a Help topic${missing.length ? ' (missing: ' + missing.join(', ') + ')' : ''}`);
// the Properties panel labels of the new types, from the catalog itself
const types = sim.line.types().filter(t => ['sensor', 'pusher'].includes(t.type) || t.type === 'camera' || t.type === 'product');
const fieldLabels = [...new Set(types.flatMap(t => t.params.map(p => p.label)))];
const missF = fieldLabels.filter(l => !all.includes(l));
ok(!missF.length, `every field of Photo Eye, Reject Pusher, Camera and Product is named in Help${missF.length ? ' (missing: ' + missF.join(', ') + ')' : ''}`);
for (const [q, id] of [['Photo Eye', 'automation'], ['Reject Pusher', 'automation'], ['View Through Camera', 'automation'], ['Triggered', 'automation'], ['Export CSV', 'automation'], ['Measure', 'measure'], ['Normal Distance', 'measure'], ['Line Logic', 'automation']]) {
  const r = sim.help.search(q);
  ok(r.length && r.some(x => x.id === id), `Help search "${q}" finds ${id} (${r.slice(0, 3).map(x => x.id).join(', ')})`);
}
sim.app.setMode('line');
d.getElementById('bMeasure').click(); key('F1');
ok(sim.help.state().topic === 'measure', 'F1 with Measure open in Layout: Measure');
key('Escape'); key('Escape');
d.getElementById('bLogic').click(); key('F1');
ok(sim.help.state().topic === 'automation', 'F1 with Line Logic open: Cảm biến, logic và kiểm tra');
key('Escape'); key('Escape');
const readme = fs.readFileSync('README.md', 'utf8'), md = fs.readFileSync('docs/API.md', 'utf8');
ok(/## Cảm biến, Line Logic, camera kiểm tra/.test(readme) && /### Measure/.test(readme) && ['Photo Eye', 'Line Logic', 'Reject Pusher', 'Statistics', 'View Through Camera', 'sim.measure'].every(k => readme.includes(k)), 'README has the round-5 sections');
const fns = sim.describe().filter(e => ['logic', 'measure'].includes(e.namespace) || ['sim.run.stats', 'sim.run.events', 'sim.run.exportCsv', 'sim.run.inspect', 'sim.run.trigger', 'sim.run.fire', 'sim.view.throughCamera'].includes(e.name));
ok(fns.length === 7 + 8 + 7 && /* logic.enable is now logic.update({ enabled }) */ fns.every(e => md.includes(`#### ${e.name}\n`) && e.summary && e.summary.length > 20 && e.example), `docs/API.md documents all ${fns.length} new functions with a summary and an example`);
const addAll = sim.describe('logic').find(e => e.name === 'sim.logic.add');
ok(addAll && addAll.params.some(p => p.name === 'rule.when' && p.required) && addAll.params.some(p => p.name === 'rule.then' && p.required), 'sim.describe("logic") gives sim.logic.add with its parameters');
// A: "sim.describe('line.add') for one"
let one = null; try { one = sim.describe('logic.add'); } catch (e) { one = e; }
ok(one && one.name !== 'SimError' && (Array.isArray(one) ? one.length === 1 && one[0].name === 'sim.logic.add' : one.name === 'sim.logic.add'), `sim.describe('logic.add') describes that one function (A's API rule) (${one && one.name === 'SimError' ? one.code + ': ' + one.message.slice(0, 60) : JSON.stringify(one).slice(0, 60)})`);
const sch = sim.logic.schema();
ok(sch.triggers.map(t => t.type).join() === 'sensor,camera,timer,start' && sch.actions.map(a => a.do).join() === 'conveyor,axis,rotary,camera,pusher,wait' && sch.triggers.every(t => t.fields), 'sim.logic.schema() lists the triggers and actions with their fields');
const ty = sim.line.types();
ok(ty.some(t => t.type === 'sensor' && t.params.some(p => p.key === 'dir' && p.options)) && ty.some(t => t.type === 'camera' && t.params.some(p => p.key === 'trig' && p.options && p.options.length === 4 /* r7: + 'pass' for line-scan cameras */)), 'sim.line.types() describes the new parameters with their options');
P.end();
