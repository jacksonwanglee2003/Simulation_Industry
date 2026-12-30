// Agent C (tester), round 8: the sensor kinds through window.sim, the edges ui189 does not reach.
// - Backward compatibility: a hand-made old line (four photo eyes without kind, a feeder with NG, a camera, a pusher,
//   three rules) and the two fixture files run 60 s with exactly the event log, counts and equipment rows of the build
//   before round 8 (4727937, measured with that build); they open with defaulted [] and as kind 'retro'.
// - types(): which kinds every field is for, as spec r8 §2.1 lists them (an independent table, not the catalog's).
// - The option-kinds check for every field and option that is for some kinds only: a new value on another kind is
//   BAD_ARG naming the kinds; with the kind in the same patch it passes, and that message does not ask for the kind.
// - get → update round trip of all 20 presets, on a conveyor and on the floor, and after turning each into every kind.
// - sim.run.sensor: NOT_FOUND, a missing id, a camera, before a run; WRONG_MODE outside Layout.
// - describe(): run.sensor, events' value, equipment's / stats' sensors, line.get's sensing, line.types' kinds doc.
// - Undo / Redo of a kind change (model, icon handles, one step each); save / load keeps kind and every parameter.
// - equipment(): the product an NC sensor detects; stats().photoEyes only the photoelectric kinds.
// - Line Logic: a cylinder switch with a product result is warned about; encoder → camera every 100 mm of belt with
//   the presets (spec §10.12); the CSV rows of a measuring sensor carry its value.
import { simPage } from './lib/sim-page.mjs';
import fs from 'fs';
import crypto from 'crypto';

const P = await simPage(), { ok, sim, d, w, S, A } = P;
const J = x => JSON.stringify(x);
const E = async f => { try { await f(); return 'none'; } catch (e) { return `${e.code} ${e.message}`; } };
const near = (a, b, e) => Math.abs(a - b) <= e;

// ======== backward compatibility: runs exactly as the build before round 8
{
  const old = { app: 'vsim3d', v: 2, title: 'old eyes', mates: [], logic: [
    { id: 'r1', name: 'shoot', on: true, when: { type: 'sensor', id: 'e1', edge: 'on' }, delay: 0, then: [{ do: 'camera', id: 'cam' }] },
    { id: 'r2', name: 'kick', on: true, when: { type: 'sensor', id: 'e2', edge: 'on', result: 'NG' }, delay: 0, then: [{ do: 'pusher', id: 'pu' }] },
    { id: 'r3', name: 'stop', on: true, when: { type: 'sensor', id: 'e4', edge: 'off' }, delay: 0, then: [{ do: 'wait', s: 0.1 }] }],
  items: [
    { id: 'c', type: 'conveyor', name: 'Conv', pos: [0, 0, 0], rot: [0, 0, 0], parent: null, p: { L: 3000, W: 300, v: 220, feed: 1.3, ngEvery: 3, end: 'remove' } },
    { id: 'e1', type: 'sensor', name: 'E1', pos: [-700, 0, 0], rot: [0, 0, 0], parent: { id: 'c', mount: 'belt' }, p: { L: 400, dir: 'y', h: 40, show: 1 } },
    { id: 'e2', type: 'sensor', name: 'E2', pos: [500, 0, 0], rot: [0, 0, 0], parent: { id: 'c', mount: 'belt' }, p: { L: 650, h: 55, dir: 'y' } },
    { id: 'e3', type: 'sensor', name: 'E3', pos: [0, 0, 0], rot: [0, 0, 30], parent: { id: 'c', mount: 'belt' }, p: { L: 500, h: 70, dir: 'y', show: 0 } },
    { id: 'e4', type: 'sensor', name: 'E4', pos: [1000, 0, 0], rot: [0, 0, 0], parent: { id: 'c', mount: 'belt' }, p: { L: 200, h: 10, dir: 'x' } },
    { id: 'cam', type: 'camera', name: 'Cam', pos: [-640, 0, 480], rot: [0, 0, 0], parent: { id: 'c', mount: 'belt' }, p: { trig: 'logic', fw: 250, fh: 200 } },
    { id: 'pu', type: 'pusher', name: 'Pu', pos: [560, -150, 0], rot: [0, 0, 0], parent: { id: 'c', mount: 'belt' }, p: {} }] };
  // measured with the build of 4727937 (before round 8): the CSV's sha1 (12 hex), its lines, products fed, the photo
  // eyes' id:count:cycle and equipment().photoEyes after sim.run.advance(60)
  const BASE = {
    hand: { rows: 378, sha: '69a8a4955c06', fed: 47, eyes: 'e1:44:1.3 e2:40:1.3 e3:42:1.3 e4:1:null', eq: '[{"id":"e1","name":"E1","on":false,"count":44,"product":null},{"id":"e2","name":"E2","on":false,"count":40,"product":null},{"id":"e3","name":"E3","on":true,"count":42,"product":"c-p42"},{"id":"e4","name":"E4","on":true,"count":1,"product":"c-p1"}]' },
    'line-78bd44d.json': { rows: 184, sha: 'fee228c314a5', fed: 38, eyes: 'cmy87gjycxk2h:24:2.538', eq: '[{"id":"cmy87gjycxk2h","name":"Photo Eye","on":false,"count":24,"product":null}]' },
    'line-94aa5b9.json': { rows: 108, sha: '0586770278ee', fed: 36, eyes: 'cmy87ga18sk8j:24:2.538', eq: '[{"id":"cmy87ga18sk8j","name":"Photo Eye","on":false,"count":24,"product":null}]' },
  };
  const docs = { hand: old };
  for (const f of ['line-78bd44d.json', 'line-94aa5b9.json']) docs[f] = JSON.parse(fs.readFileSync('test/fixtures/' + f, 'utf8'));
  for (const [n, doc] of Object.entries(docs)) {
    const r = await sim.app.loadDocument(JSON.parse(JSON.stringify(doc)));
    const eyes = S.doc.items.filter(i => i.type === 'sensor');
    ok(!r.defaulted.length && eyes.every(e => sim.line.get(e.id).params.kind === 'retro' && sim.line.get(e.id).params.out === 'no' && A.world.rt.get(e.id).mov.beam && !A.world.rt.get(e.id).mov.led), `${n}: opens with defaulted [], its photo eyes as kind retro, NO, the photo eye model (beam, no LED)`);
    sim.run.advance(60);
    const csv = sim.run.exportCsv().text, st = sim.run.stats(), b = BASE[n];
    const got = { rows: csv.split('\n').length, sha: crypto.createHash('sha1').update(csv).digest('hex').slice(0, 12), fed: st.fed, eyes: st.photoEyes.map(e => `${e.id}:${e.count}:${e.cycle}`).join(' '), eq: J(sim.run.equipment().photoEyes) };
    ok(J(got) === J(b), `${n}: 60 s give the same event log (CSV), counts, cycle times and equipment rows as before round 8 · ${J(got)}`);
    ok(J(st.sensors.map(x => [x.id, x.kind, x.count])) === J(st.photoEyes.map(x => [x.id, 'retro', x.count])), `${n}: stats().sensors lists the same eyes as photoEyes, kind retro`);
    sim.run.reset();
  }
}

// ======== types(): the kinds of each field, against the spec's table
const T = sim.line.types().find(t => t.type === 'sensor'), F = k => T.params.find(p => p.key === k);
const ALL = ['retro', 'thru', 'diffuse', 'fiber', 'fork', 'color', 'ind', 'cap', 'ultra', 'laser', 'curtain', 'encoder', 'cylsw', 'limit'];
const ONE = ['diffuse', 'color', 'ind', 'cap', 'ultra', 'laser', 'limit'], GEO = ALL.filter(k => !['encoder', 'cylsw'].includes(k));
const SPEC = { kind: ALL, L: ['retro', 'thru', 'fiber', 'curtain'], gap: ['fork'], off: ONE, dir: GEO, h: GEO, Sn: ['diffuse', 'color'], M: ['ind', 'cap', 'ultra'], face: ['ind', 'cap'],
  rMin: ['ultra', 'laser'], rMax: ['ultra', 'laser'], sp: ['ultra', 'laser'], Hc: ['curtain'], pitch: ['curtain'], ppr: ['encoder'], wheel: ['encoder'], outEvery: ['encoder'],
  at: ['cylsw'], tol: ['cylsw'], tcol: ['color'], ctol: ['color'], show: GEO, out: ALL.filter(k => k !== 'encoder'), ton: ALL.filter(k => k !== 'encoder'), toff: ALL.filter(k => k !== 'encoder'), io: ALL };
{
  const bad = Object.entries(SPEC).filter(([k, want]) => { const f = F(k); const got = f ? (f.kinds || ALL) : null; return !got || J([...got].sort()) !== J([...want].sort()); }).map(([k]) => `${k}: ${J(F(k) && F(k).kinds)}`);
  ok(!bad.length && T.params.length === Object.keys(SPEC).length, `types(): every sensor field is for the kinds spec §2.1 lists (${T.params.length} fields) · ${bad.join(' | ')}`);
  const units = { L: 'mm', gap: 'mm', off: 'mm', h: 'mm', Sn: 'mm', rMin: 'mm', rMax: 'mm', sp: 'mm', Hc: 'mm', outEvery: 'mm', tol: 'mm', ctol: '%', ton: 's', toff: 's' };
  const ub = Object.entries(units).filter(([k, u]) => F(k).unit !== u).map(([k]) => `${k}: ${F(k).unit}`);
  ok(!ub.length, 'types(): units mm / % / s as the spec\'s table · ' + ub.join(', '));
  const mins = { L: 10, gap: 2, off: 0, h: 0, Sn: 1, rMin: 0, rMax: 1, sp: 0, Hc: 10, outEvery: 0, tol: 0.1, ctol: 1, ton: 0, toff: 0 };
  const mb = Object.entries(mins).filter(([k, m]) => F(k).min !== m).map(([k]) => `${k}: ${F(k).min}`);
  ok(!mb.length && F('gap').max === 300 && F('Hc').max === 2000 && F('ctol').max === 100, 'types(): minimums and maximums as the spec\'s table (gap ≤ 300, Hc ≤ 2000, ctol ≤ 100) · ' + mb.join(', '));
}

// ======== the option-kinds check, every field and option
sim.app.new({ title: 'api' });
const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, run: 0, feed: 0 } });
{
  const s = sim.line.add({ type: 'sensor', on: conv.id, pos: [-1000, 0, 0] });
  const other = (f, v) => f.options ? f.options.map(o => o.value).find(x => x !== v && (!f.options.find(o => o.value === x).kinds)) : f.color ? '#123456' : (typeof v === 'number' ? v + 7 : 1);
  const bad = [];
  for (const f of T.params.filter(p => p.kinds)) {
    const not = ALL.find(k => !f.kinds.includes(k)), yes = f.kinds[0];
    sim.line.update(s.id, { params: { kind: not } });
    const v = sim.line.get(s.id).params[f.key], nv = other(f, v);
    const e1 = await E(() => sim.line.update(s.id, { params: { [f.key]: nv } }));
    if (!/^BAD_ARG/.test(e1) || !f.kinds.every(k => e1.includes(`'${k}'`)) || !/give kind in the same patch/.test(e1)) bad.push(`${f.key} on ${not}: ${e1}`);
    const e2 = await E(() => sim.line.update(s.id, { params: { kind: not, [f.key]: nv } }));
    if (!/^BAD_ARG/.test(e2) || /give kind in the same patch/.test(e2)) bad.push(`${f.key} with kind ${not} in the patch: ${e2}`);
    const e3 = await E(() => sim.line.update(s.id, { params: { kind: yes, [f.key]: nv } }));
    if (e3 !== 'none') bad.push(`${f.key} with kind ${yes}: ${e3}`);
  }
  ok(!bad.length, 'every field for some kinds: a new value on another kind is BAD_ARG naming its kinds (and asking for the kind); with that kind in the same patch it passes · ' + bad.join(' | '));
  // options for some kinds only
  const opt = [];
  const cases = [['cap', { M: 8 }, ['ind']], ['ultra', { M: 8 }, ['ind']], ['ultra', { M: 12 }, ['ind', 'cap']], ...['retro', 'thru', 'fiber', 'fork', 'curtain', 'limit'].map(k => [k, { dir: 'z' }, ['diffuse', 'color', 'ind', 'cap', 'ultra', 'laser']])];
  for (const [k, pp, kinds] of cases) {
    sim.line.update(s.id, { params: { kind: k, dir: 'y', M: 18 } });
    const e = await E(() => sim.line.update(s.id, { params: pp }));
    if (!/^BAD_ARG/.test(e) || !kinds.every(x => e.includes(`'${x}'`)) || !e.includes(`'${k}'`)) opt.push(`${k} ${J(pp)}: ${e}`);
    const e2 = await E(() => sim.line.add({ type: 'sensor', on: conv.id, params: { kind: k, ...pp } }));
    if (!/^BAD_ARG/.test(e2)) opt.push(`add ${k} ${J(pp)}: ${e2}`);
  }
  ok(!opt.length, 'options for some kinds: M8 on cap / ultra, M12 on ultra, dir z on every kind that does not look down: BAD_ARG on update and on add, naming the kinds · ' + opt.join(' | '));
  const bad3 = [];
  for (const [p, re] of [[{ kind: 'laser' }, null], [{ kind: 'nope' }, /kind must be one of/], [{ face: 1 }, /face must be one of/], [{ out: 'NC' }, /out must be one of/], [{ io: 'npn' }, null], [{ tcol: 'red' }, /color like/], [{ pitch: 7 }, /pitch must be one of/], [{ ppr: 999 }, /ppr must be one of/], [{ M: 30 }, /M \(Barrel size\) applies to/]]) {
    sim.line.update(s.id, { params: { kind: 'retro', M: 18 } });
    const e = await E(() => sim.line.update(s.id, { params: p }));
    if (re ? !re.test(e) : e !== 'none') bad3.push(`${J(p)}: ${e}`);
  }
  ok(!bad3.length, 'values that are not options (kind nope, face 1, out NC, pitch 7, ppr 999, tcol red) are BAD_ARG; io npn on any kind passes · ' + bad3.join(' | '));
  sim.line.remove(s.id);
}

// ======== round trips: every preset on a conveyor and on the floor, and turned into every kind
const PR = sim.line.presets().filter(p => p.type === 'sensor');
{
  const bad = [];
  for (const p of PR) for (const where of ['conv', 'floor']) {
    const it = sim.line.add(where === 'conv' ? { preset: p.id, on: conv.id, pos: [600, 0, 0] } : { preset: p.id, pos: [0, 2000, 0] });
    const e = await E(() => sim.line.update(it.id, { params: sim.line.get(it.id).params }));
    if (e !== 'none') bad.push(`${p.id} on ${where}: ${e}`);
    if (where === 'floor') for (const k of ALL) {
      sim.line.update(it.id, { params: { kind: k } });
      const e2 = await E(() => sim.line.update(it.id, { params: sim.line.get(it.id).params }));
      if (e2 !== 'none') bad.push(`${p.id} → ${k}: ${e2}`);
    }
    sim.line.remove(it.id);
  }
  ok(!bad.length, `get → update round trip of all ${PR.length} sensor presets on a conveyor and on the floor, and after turning each into every kind · ${bad.slice(0, 4).join(' | ')}`);
}

// ======== sim.run.sensor errors, before a run, outside Layout
{
  const s = sim.line.add({ preset: 'laserTri', on: conv.id, pos: [0, 0, 0] }), cam = sim.line.add({ preset: 'cam', on: conv.id, pos: [-600, 0, 500] });
  const e = [await E(() => sim.run.sensor('nope')), await E(() => sim.run.sensor()), await E(() => sim.run.sensor(cam.id)), await E(() => sim.run.sensor(conv.id))];
  ok(/^NOT_FOUND/.test(e[0]) && /^BAD_ARG.*required/.test(e[1]) && /^BAD_ARG.*not a sensor \(it is a camera\)/.test(e[2]) && /^BAD_ARG.*not a sensor/.test(e[3]), 'sim.run.sensor: an unknown id NOT_FOUND, no id BAD_ARG, a camera or a conveyor BAD_ARG · ' + e.join(' | '));
  const r0 = sim.run.sensor(s.id);
  ok(r0.on === false && r0.count === 0 && r0.value === null && r0.detected === false && r0.unit === 'mm', 'before a run: OFF, count 0, value null');
  sim.app.setMode('library'); await P.sleep(20);
  const e5 = await E(() => sim.run.sensor(s.id));
  sim.app.setMode('line'); await P.sleep(20);
  ok(/^WRONG_MODE/.test(e5), 'sim.run.sensor outside Layout: WRONG_MODE · ' + e5);
  sim.line.remove(s.id); sim.line.remove(cam.id);
}

// ======== describe(): the new things are documented
{
  const one = n => sim.describe(n)[0], txt = n => J(one(n));
  ok(one('run.sensor') && one('run.sensor').params[0].name === 'id' && J(one('run.sensor').modes) === '["line"]' && /value/.test(txt('run.sensor')) && /host/.test(txt('run.sensor')), 'describe: sim.run.sensor (id, Layout only, value, host)');
  ok(/value/.test(one('run.events').returns) && /sensors/.test(one('run.equipment').returns) && /sensors/.test(one('run.stats').returns) && /sensing/.test(one('line.get').returns), 'describe: events carry value, equipment / stats list sensors, line.get gives sensing');
  ok(/Photoelectric/.test(txt('line.presets')) && /Proximity/.test(txt('line.presets')) && /Position and Motion/.test(txt('line.presets')), 'describe: line.presets names the sensor groups');
  ok(/kinds: the kinds[^;]*sensor/.test(one('line.types').returns), 'describe: line.types explains that kinds (and kind-only options) also apply to sensors · ' + one('line.types').returns.slice(-260));
}

// ======== Undo / Redo of a kind change; save / load keeps every kind and parameter
{
  sim.app.new({ title: 'undo' });
  const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, run: 0, feed: 0 } });
  const s = sim.line.add({ preset: 'eye', on: conv.id, pos: [-300, 0, 0] });
  sim.line.update(s.id, { params: { kind: 'curtain', Hc: 200, pitch: 20 } });
  const rC = A.world.rt.get(s.id);
  ok(rC.mov.beam.isLineSegments && rC.mov.beam.geometry.attributes.position.count === 2 * 11, 'a kind change to curtain builds its model (11 beams; one Undo below takes it back) · ' + J([rC.mov.beam.isLineSegments, rC.mov.beam.geometry.attributes.position.count]));
  sim.app.undo();
  const rU = A.world.rt.get(s.id);
  ok(sim.line.get(s.id).params.kind === 'retro' && sim.line.get(s.id).params.Hc === 300 && !rU.mov.beam.isLineSegments, 'Undo: retro again, Hc back to 300, the photo eye beam');
  sim.app.redo();
  const rR = A.world.rt.get(s.id), g = sim.line.get(s.id).params;
  ok(g.kind === 'curtain' && g.Hc === 200 && g.pitch === 20 && rR.mov.beam.isLineSegments && rR.mov.beam.geometry.attributes.position.count === 22, 'Redo: the curtain again with Hc 200, pitch 20 and its 11 beams');
  sim.line.remove(s.id);

  const ids = PR.map((p, i) => sim.line.add({ preset: p.id, on: conv.id, pos: [-1400 + i * 140, 0, 0] }).id);
  const box = sim.line.add({ preset: 'box', on: conv.id, pos: [1300, 0, 0], params: { mat: 'alu' } });
  sim.line.update(conv.id, { params: { fMat: 'glass' } });
  const before = ids.map(id => J([sim.line.get(id).params, sim.line.get(id).sensing]));
  const doc = sim.app.getDocument();
  sim.app.new({ title: 'empty' });
  const r = await sim.app.loadDocument(doc);
  const after = ids.map(id => J([sim.line.get(id).params, sim.line.get(id).sensing]));
  const diff = ids.filter((id, i) => before[i] !== after[i]).map(id => sim.line.get(id).name);
  ok(!r.defaulted.length && !diff.length && sim.line.get(box.id).params.mat === 'alu' && sim.line.get(conv.id).params.fMat === 'glass', 'save → open: every sensor preset keeps its kind, parameters and sensing; a product its Material, the feeder its Product material; defaulted [] · ' + diff.join(', '));
  const enc = ids[PR.findIndex(p => p.id === 'encoder')];
  ok(sim.line.get(enc).sensing.host === conv.id, 'after the round trip the encoder still reads its conveyor');
}

// ======== a kind change leaves no value the next open repairs
{
  sim.app.new({ title: 'left values' });
  const c = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, run: 0, feed: 0 } });
  const u = sim.line.add({ preset: 'ultra30', on: c.id, pos: [-600, 0, 0] }), d8 = sim.line.add({ preset: 'ind12', on: c.id, pos: [0, 0, 0], params: { M: 8 } });
  const v = sim.line.add({ preset: 'eyeDiff', on: c.id, pos: [600, 0, 0], params: { dir: 'z', h: 200 } });
  sim.line.update(u.id, { params: { kind: 'retro' } });   // was looking down (dir z)
  sim.line.update(d8.id, { params: { kind: 'cap' } });    // M8 is an inductive size only
  S.tab = 'prop'; sim.app.select(v.id); await P.sleep(20);
  const sel = d.querySelector('#pane select[data-k="p.kind"]'); sel.value = 'limit'; sel.dispatchEvent(new w.Event('change', { bubbles: true })); await P.sleep(20);
  const r = await sim.app.loadDocument(sim.app.getDocument());
  ok(!r.defaulted.length, `a document saved after changing Sensor type (ultrasonic looking down → retro, M8 inductive → capacitive by the API; diffuse looking down → limit switch in Properties) opens with nothing repaired · defaulted ${J(r.defaulted.map(x => x.name + ' ' + x.param))}`);
  const e = await E(() => sim.line.update(u.id, { params: sim.line.get(u.id).params }));
  ok(e === 'none', 'and its get → update round trip passes · ' + e);
}

// ======== equipment(), stats(): NC product, photoEyes only photoelectric
{
  sim.app.new({ title: 'nc' });
  const c = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, run: 0, feed: 0 } });
  const nc = sim.line.add({ type: 'sensor', on: c.id, pos: [0, 0, 0], params: { out: 'nc' } });
  const box = sim.line.add({ preset: 'box', on: c.id, pos: [0, 0, 0] });
  sim.run.step(1);
  const row = sim.run.equipment().sensors.find(x => x.id === nc.id), one = sim.run.sensor(nc.id);
  ok(!row.on && one.detected && one.product === box.id, 'an NC eye with a box in its beam: output OFF, detected, sim.run.sensor names the box');
  ok(row.product === box.id, `equipment().sensors names the product an NC sensor detects, as sim.run.sensor does (product ${row.product})`);
  sim.run.reset();
  const kinds = ['retro', 'thru', 'diffuse', 'fiber', 'fork', 'color', 'ind', 'cap', 'ultra', 'laser', 'curtain', 'encoder', 'cylsw', 'limit'];
  const ss = kinds.map((k, i) => sim.line.add({ type: 'sensor', on: c.id, pos: [-1400 + i * 200, 0, 0], params: { kind: k } }));
  sim.run.step(1);
  const st = sim.run.stats(), eq = sim.run.equipment(), photo = ss.filter((x, i) => i < 5).map(x => x.id).concat(nc.id).sort();
  ok(J(st.photoEyes.map(x => x.id).sort()) === J(photo) && J(eq.photoEyes.map(x => x.id).sort()) === J(photo) && st.sensors.length === 15 && eq.sensors.length === 15, 'stats() / equipment(): photoEyes lists retro, thru, diffuse, fiber, fork; sensors all 15');
  ok(eq.sensors.every(x => ['mm', 'colour', 'pulses', null].includes(x.unit)) && J(eq.sensors.filter(x => x.unit).map(x => x.kind)) === J(['color', 'ultra', 'laser', 'curtain', 'encoder']), 'units: color colour, ultra / laser / curtain mm, encoder pulses, the others null');
  sim.run.reset();
}

// ======== Line Logic and the CSV
{
  sim.app.new({ title: 'logic' });
  const c = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, v: 150, feed: 2 } });
  const enc = sim.line.add({ preset: 'encoder', on: c.id });
  const cam = sim.line.add({ preset: 'cam', on: c.id, pos: [0, 0, 500], params: { trig: 'logic' } });
  const cy = sim.line.add({ preset: 'cyl', pos: [0, 1500, 300] }), reed = sim.line.add({ preset: 'reed', on: cy.id });
  const r1 = sim.logic.add({ name: 'shoot', when: { type: 'sensor', id: enc.id, edge: 'on' }, then: [{ do: 'camera', id: cam.id }] });
  const r2 = sim.logic.add({ name: 'ok at B', when: { type: 'sensor', id: reed.id, edge: 'on', result: 'OK' }, then: [{ do: 'wait', s: 1 }] });
  ok(!r1.problems.length && r2.problems.some(p => p.level === 'warn' && /sees no product/.test(p.msg)), 'a rule on an encoder pulse has no problem; a product-result rule on a reed switch is warned about');
  sim.run.advance(10);
  const ins = sim.run.stats().cameras.find(x => x.id === cam.id).triggers, e = sim.run.sensor(enc.id);
  ok(ins === 15 && e.count === 15 && near(e.position, 1500, 0.1), `encoder preset (a pulse every 100 mm) → camera: 15 shots in 10 s at 150 mm/s (${ins}, position ${e.position})`);
  sim.run.reset();
  const lz = sim.line.add({ preset: 'laserTri', on: c.id, pos: [600, 0, 0] });
  sim.run.advance(18);
  const csv = sim.run.exportCsv().text.split('\n'), name = sim.line.get(lz.id).name;
  const rows = csv.filter(l => l.includes(',' + name + ','));
  ok(rows.length >= 2 && rows.filter(l => /,ON,/.test(l)).every(l => /,220 mm$/.test(l)) && rows.filter(l => /,OFF,/.test(l)).every(l => /,"?ON [\d.]+ s · 300 mm"?$/.test(l)), `the laser's CSV rows: ON "220 mm", OFF "ON x s · 300 mm" · ${rows.slice(0, 2).join(' / ')}`);
  sim.run.reset();
  // a photo eye stops the conveyor by Line Logic: the encoder stops counting; Reset clears it
  const stopEye = sim.line.add({ preset: 'eye', on: c.id, pos: [-900, 0, 0] });
  sim.logic.add({ name: 'stop', when: { type: 'sensor', id: stopEye.id, edge: 'on' }, then: [{ do: 'conveyor', id: c.id, run: false }] });
  sim.run.advance(8);
  const e1 = sim.run.sensor(enc.id); sim.run.advance(3); const e2 = sim.run.sensor(enc.id);
  ok(e1.pulses > 0 && e1.pulses === e2.pulses && e1.count === e2.count && e1.position === e2.position, `a conveyor stopped by Line Logic: the encoder stops counting (${e1.pulses} → ${e2.pulses} pulses)`);
  sim.run.reset();
  const e3 = sim.run.sensor(enc.id);
  ok(e3.pulses === 0 && e3.count === 0 && e3.position === 0 && !e3.on, 'Reset: the encoder at 0 pulses, 0 mm, count 0');
}
// ======== docs/API.md (generated by npm test) documents the new things
{
  const md = fs.readFileSync('docs/API.md', 'utf8');
  ok(['sim.run.sensor', 'Sensor type', 'Product material', 'Lens offset', 'Pulses per revolution', 'sensing'].every(x => md.includes(x)), 'docs/API.md has sim.run.sensor, the sensor fields and the feeder\'s Product material');
}
P.end();
