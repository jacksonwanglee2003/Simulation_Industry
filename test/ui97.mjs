// Agent C round 3 — B's round-2 fixes of the line automation, checked away from the cases they were fixed for:
// - Reject Pusher (C27): speeds 1–50 m/s, products 10–100 mm wide, boxes and cylinders, a product turned 45°/90°
//   on the belt, conveyors turned 30°/45°/90°/−135°, the pusher on either side, a moving belt, short strokes that
//   must not reject, a product just beside the paddle's width;
// - Photo Eye (C29): 7 eyes 7 mm apart at 3–8 m/s on conveyors turned 45° / −120°, reversed belts, Ø20 cylinders,
//   5 mm thin products, a beam turned 30°, roller conveyors; ON/OFF stay paired;
// - camera Every (C26): Every 0.4 s with a start rule, a timer rule and sim.run.trigger on top, a second run, a period
//   change; product ids (C30): two feeders, Reset, Save → Open, Pack and Go, Undo, a duplicated conveyor;
// - Line Logic (C28): more misspelt or misplaced fields;
// - sim.run.equipment() as an agent reads it (JSON): the inspection counts of each camera.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, S, err } = P;

// ======== pusher
function kick({ crot = 0, side = -1, v = 6000, W = 30, shape = 'box', brot = 0, St = 300, y0 = 0, x0 = 0, cv = 0 }) {
  sim.app.new({ title: 'C97 kick' });
  const cf = sim.line.add({ preset: 'conv', pos: [0, 0, 0], rot: [0, 0, crot], params: { L: 2000, v: cv } });
  const bf = sim.line.add({ preset: 'box', on: cf.id, pos: [x0, y0, 0], rot: [0, 0, brot], params: { shape, L: 60, W, H: 50 } });
  const pf = sim.line.add({ preset: 'pusher', on: cf.id, pos: [0, side * 150, 0], rot: [0, 0, side < 0 ? 0 : 180], params: { v, S: St } });
  sim.run.step(); sim.run.fire(pf.id); sim.run.advance(3);
  const left = S.doc.items.find(i => i.id === bf.id), rj = sim.run.events({ kind: 'reject' });
  const out = { rejected: rj.length === 1 && !left && rj[0].product === bf.id, at: left ? left.pos.map(x => Math.round(x)) : null };
  sim.run.reset(); return out;
}
const cases = [
  { v: 1000, W: 30 }, { v: 1500, W: 10 }, { v: 4000, W: 12 }, { v: 8000, W: 20 }, { v: 15000, W: 30 }, { v: 30000, W: 30 }, { v: 50000, W: 60 },
  { crot: 90, v: 6000 }, { crot: 45, v: 6000 }, { crot: -135, v: 10000 }, { crot: 30, v: 20000, W: 100 },
  { side: 1, v: 6000 }, { side: 1, crot: 60, v: 9000, W: 25 },
  { shape: 'cyl', v: 6000 }, { shape: 'cyl', v: 12000, W: 20, crot: 45 },
  { brot: 45, v: 6000 }, { brot: 90, v: 8000 },
  { v: 6000, cv: 300, x0: -20 }, { v: 3000, cv: 1000, x0: -50 },
  { v: 6000, y0: 130 }, { v: 600, y0: -130 }, { v: 6000, x0: 75 },
];
const miss = cases.map(c => [c, kick(c)]).filter(([, r]) => !r.rejected);
ok(!miss.length, `the pusher takes the product off in all ${cases.length} cases (speeds 1–50 m/s, widths 10–100 mm, cylinders, turned products and conveyors, either side, a moving belt) · ${miss.map(([c, r]) => JSON.stringify(c) + '→' + JSON.stringify(r.at)).join(' ') || 'all rejected'}`);
const s120 = kick({ v: 6000, St: 120 }), s200 = kick({ v: 6000, St: 200, y0: 60 }), beside = kick({ v: 6000, x0: 120 });
ok(!s120.rejected && s120.at[1] === 0 && !s200.rejected && s200.at[1] === 65 && !beside.rejected && beside.at[0] === 120 && beside.at[1] === 0,
  `no reject where the paddle does not get it off: stroke 120 (paddle face at −30, the box from −15: untouched ${JSON.stringify(s120.at)}), stroke 200 (pushed to the face, centre y 65: ${JSON.stringify(s200.at)}), a box beside the 160 mm paddle (${JSON.stringify(beside.at)})`);

// ======== photo eye
function eyes({ crot = 0, v = 3000, fL = 40, fW = 40, shape = 'box', dir = 1, erot = 0, style, xs = [-1000, -993, -986, -979, -972, -965, -958] }) {
  sim.app.new({ title: 'C97 eyes' });
  const c = sim.line.add({ preset: 'conv', rot: [0, 0, crot], params: { L: 4000, v, feed: 0.5, fL, fW, fShape: shape, fH: 60, end: 'remove', dir, ...(style ? { style } : {}) } });
  const es = xs.map(x => sim.line.add({ preset: 'eye', on: c.id, pos: [x * dir, 0, 0], rot: [0, 0, erot] }));
  sim.run.advance(10);
  const st = sim.run.stats(), evs = sim.run.events({ kind: 'sensor' });
  const paired = es.every(e => { const l = evs.filter(x => x.id === e.id), on = l.filter(x => x.on).length, offs = l.length - on; return on === offs || on === offs + 1; });
  const out = { counts: st.photoEyes.map(s => s.count), paired };
  sim.run.reset(); return out;
}
for (const [nm, o] of [['a conveyor turned 45°', { crot: 45 }], ['turned −120° at 5 m/s', { crot: -120, v: 5000 }], ['a reversed belt (dir −1)', { dir: -1 }], ['Ø20 cylinders at 4 m/s', { shape: 'cyl', fL: 20, fW: 20, v: 4000 }],
  ['5 mm thin products at 3 m/s', { fL: 5 }], ['5 mm thin products at 8 m/s', { fL: 5, v: 8000 }], ['beams turned 30°', { erot: 30 }], ['a roller conveyor', { style: 'roller' }]]) {
  const r = eyes(o);
  ok(r.counts.every(n => n === 20) && r.paired, `7 eyes 7 mm apart, ${nm}: every eye counts all 20 products, ON and OFF paired (${r.counts.join(' ')})`);
}

// ======== camera Every with extra shots
sim.app.new({ title: 'C97 camera' });
const cc = sim.line.add({ preset: 'conv', params: { L: 2000, v: 100 } });
const cam = sim.line.add({ preset: 'cam', pos: [0, 0, 1500], params: { trig: 'every', period: 0.4 } });
sim.logic.add({ when: { type: 'start' }, delay: 0.1, then: [{ do: 'camera', id: cam.id }] });
sim.logic.add({ when: { type: 'timer', every: 1.3 }, then: [{ do: 'camera', id: cam.id }] });
sim.run.step(); sim.run.advance(1); sim.run.trigger(cam.id); sim.run.advance(2);
const shots = sim.run.events({ kind: 'inspect' }).map(e => e.t);
const per = [0.4, 0.8, 1.2, 1.6, 2, 2.4, 2.8];
ok(per.every(t => shots.includes(t)) && shots.includes(1.1) && shots.includes(1.3) && shots.includes(2.6) && shots.length === per.length + 4, `Every 0.4 s keeps 0.4 … 2.8 with a start rule (0.1 s), a timer rule (1.3, 2.6) and a trigger at 1.1 s on top (${shots.join(' ')})`);
sim.run.reset(); sim.run.advance(3.1);
const shots2 = sim.run.events({ kind: 'inspect' }).map(e => e.t);
ok(per.every(t => shots2.includes(t)) && shots2.length === per.length + 3, `a second run without the trigger: the same schedule (${shots2.join(' ')})`);
sim.run.reset();
sim.line.update(cam.id, { params: { period: 0.7 } }); sim.run.advance(3);
const shots3 = sim.run.events({ kind: 'inspect' }).map(e => e.t);
ok([0.7, 1.4, 2.1, 2.8].every(t => shots3.includes(t)) && shots3.length === 7, `period 0.7 after the change: 0.7, 1.4, 2.1, 2.8 and the 3 rule shots (${shots3.join(' ')})`);
sim.run.reset();

// ======== product ids
sim.app.new({ title: 'C97 ids' });
const fa = sim.line.add({ preset: 'conv', name: 'A', pos: [0, 0, 0], params: { L: 2000, v: 400, feed: 1, end: 'remove' } });
const fb = sim.line.add({ preset: 'conv', name: 'B', pos: [0, 1000, 0], params: { L: 2000, v: 400, feed: 1.5, end: 'remove', ngEvery: 2 } });
sim.line.add({ preset: 'eye', on: fa.id, pos: [500, 0, 0] });
sim.run.advance(8);
const ev1 = JSON.stringify(sim.run.events());
const pids = [...new Set(sim.run.events().flatMap(e => [e.product, e.kind === 'remove' ? e.id : null]).filter(Boolean))];
ok(pids.length >= 6 && pids.every(id => id.startsWith(fa.id + '-p') || id.startsWith(fb.id + '-p')), `two feeders: product ids <conveyor id>-p<k> (${pids.length} ids)`);
const same = async (what, prep) => { sim.run.reset(); await prep(); sim.run.advance(8); const r = JSON.stringify(sim.run.events()) === ev1; ok(r, `the same events, ids included, ${what}`); };
await same('after Reset', () => { });
const doc = sim.app.getDocument();
await same('after Save → Open', async () => { sim.app.new(); sim.line.add({ preset: 'conv' }); await sim.app.loadDocument(doc); });
await same('after Pack and Go → Open', async () => { const pk = await sim.library.packAndGo(); sim.app.new(); await sim.app.loadDocument(pk.file); });
await same('after a change and its Undo', () => { sim.line.update(fa.id, { params: { v: 500 } }); sim.app.undo(); });
sim.run.reset();
sim.line.duplicate(fa.id); sim.run.advance(4);
const sp = S.doc.items.filter(i => i.spawned).map(i => i.id);
ok(sp.length >= 8 && new Set(sp).size === sp.length, `a duplicated feeder: all ${sp.length} products in the line have different ids`);
sim.run.reset();

// ======== Line Logic: misspelt or misplaced fields
sim.app.new({ title: 'C97 logic' });
const lc = sim.line.add({ preset: 'conv' }), le = sim.line.add({ preset: 'eye', on: lc.id }), lcam = sim.line.add({ preset: 'cam', pos: [0, 0, 1500], params: { trig: 'logic' } });
const nRules = () => sim.logic.list().length;
const tries = [
  { when: { type: 'start', delay: 2 }, then: [{ do: 'conveyor', id: lc.id, run: false }] },
  { when: { type: 'sensor', id: le.id, edge: 'on', Result: 'NG' }, then: [{ do: 'camera', id: lcam.id }] },
  { when: { type: 'sensor', id: le.id, edge: 'ON' }, then: [{ do: 'camera', id: lcam.id }] },
  { when: { type: 'timer', every: 0 }, then: [{ do: 'camera', id: lcam.id }] },
  { when: { type: 'timer', every: 2 }, then: [{ do: 'camera', id: lcam.id, extra: 1 }] },
  { when: { type: 'timer', every: 2 }, then: [{ do: 'camera' }] },
  { when: { type: 'timer', every: 2 }, then: [{ do: 'conveyor', id: lc.id, run: 'no' }] },
  { when: { type: 'timer', every: 2 }, then: [{ do: 'conveyor', id: lcam.id, run: false }] },
  { when: { type: 'camera', id: le.id, result: 'NG' }, then: [{ do: 'conveyor', id: lc.id, run: false }] },
];
const acc = [];
for (const r of tries) { const x = await err(() => sim.logic.add(r)); if (!x || x.code !== 'BAD_ARG') acc.push(JSON.stringify(r.when) + ' ' + (x ? x.code : 'accepted')); }
ok(!acc.length && nRules() === 0, `9 more malformed rules (a delay inside when, 'Result', edge 'ON', every 0, an extra action field, no id, run 'no', the wrong kind of component) are BAD_ARG · ${acc.join(' | ') || 'all BAD_ARG'}`);

// ======== sensors() as JSON
sim.app.new({ title: 'C97 sensors' });
const sc = sim.line.add({ preset: 'conv', params: { feed: 1, v: 300 } });
const scam = sim.line.add({ preset: 'cam', on: sc.id, pos: [0, 0, 480], params: { trig: 'every', period: 0.5, fw: 250, fh: 200 } });
sim.run.advance(6);
const live = sim.run.equipment(), json = JSON.parse(JSON.stringify(live));
const row = json.inspections.find(r => r.id === scam.id);
ok(row && row.triggers === 12 && json.cameras[0].id === scam.id, `JSON of sensors(): the camera's counts are in inspections[] by its id (triggers ${row && row.triggers})`);
const hidden = Object.getOwnPropertyNames(live.cameras[0]).filter(k => !Object.keys(live.cameras[0]).includes(k));
ok(!hidden.length, `sensors() has no property an agent loses in JSON (structuredClone, postMessage, a log): cameras[k] has a hidden ${hidden.join(', ') || '—'} that JSON.stringify drops (documented in the summary as cameras[k].inspections)`);
sim.run.reset();
P.end();
