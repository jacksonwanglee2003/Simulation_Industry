// Agent C round 2 — Photo Eye (A's pick 1), tested on its own: A's acceptance case on the sample line (feeder every
// 3 s, 120 mm box at 150 mm/s, the eye 300 mm before the Infeed Conveyor's end, count from the feed times, each ON
// ≈ 0.8 s, ON/OFF alternating), then other geometry: a conveyor turned 90° and 45°, a beam along the belt, a
// cylinder product, a beam above the products, an eye on the floor away from any belt, an eye on a moving linear
// carriage, a hidden eye, two products of different lengths; Save → Open, Undo / Redo, Reset; beam colours; the
// Properties live line and the Statistics count agree with sim.run.equipment().
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, d, w, err, S, A } = P;
const near = (a, b, e) => Math.abs(a - b) <= e;
const FR = 1 / 60 + 1e-6;
const onOff = id => sim.run.events({ kind: 'sensor' }).filter(e => e.id === id);
const alternates = ev => ev.every((e, k) => e.on === (k % 2 === 0));
const durs = ev => ev.filter(e => !e.on).map(e => e.dur);

// ---- A's acceptance case on the sample line
const inf = sim.line.list().find(i => i.name === 'Infeed Conveyor');
sim.line.update(inf.id, { params: { feed: 3, v: 150, fL: 120 } });
const eye = sim.line.add({ preset: 'eye', on: inf.id, pos: [1600 / 2 - 300, 0, 0] });
ok(eye.type === 'sensor' && eye.parent.id === inf.id && eye.params.L === 400 && eye.params.dir === 'y', 'a Photo Eye across the Infeed Conveyor, 300 mm before its end');
// a box enters at x = -L/2 + 60 (its centre), front at -680; the front reaches the beam (x = 500) 1180 mm later
const cross = k => 3 * k + 1180 / 150; // k-th box (spawned at 3k s)
sim.run.advance(10);
let ev = onOff(eye.id), exp10 = [0, 1, 2, 3, 4].filter(k => cross(k) <= 10).length;
ok(sim.run.equipment().photoEyes.find(x => x.id === eye.id).count === exp10 && ev.filter(e => e.on).length === exp10, `after 10 s the count is ${exp10} (${sim.run.equipment().photoEyes[0].count})`);
ok(near(ev[0].t, cross(0), 2 * FR), `the first box breaks the beam at ${ev[0].t} s (front at the beam: ${cross(0).toFixed(3)} s)`);
sim.run.advance(20);
ev = onOff(eye.id);
const exp30 = [...Array(12).keys()].filter(k => cross(k) <= 30).length;
ok(ev.filter(e => e.on).length === exp30 && sim.run.equipment().photoEyes[0].count === exp30, `after 30 s: ${exp30} boxes counted (${ev.filter(e => e.on).length})`);
ok(alternates(ev), 'the events alternate ON, OFF, ON, OFF…');
ok(durs(ev).length >= exp30 - 1 && durs(ev).every(x => near(x, 0.8, FR)), `each ON lasts 120/150 = 0.8 s ± 1 frame (${durs(ev).map(x => x.toFixed(3)).join(' ')})`);
ok(ev.filter(e => e.on).every((e, k) => near(e.t, cross(k), 2 * FR)), 'every box is seen when its front reaches the beam');
ok(ev.filter(e => e.on).every(e => e.product) && new Set(ev.filter(e => e.on).map(e => e.product)).size === exp30, 'each ON names a different product');
const st0 = sim.run.stats().photoEyes.find(x => x.id === eye.id);
ok(st0.count === exp30 && near(st0.cycle, 3, 0.02), `Statistics: the same count and a cycle time of 3 s (the feed period): ${st0.cycle}`);
sim.run.reset();
ok(sim.run.equipment().photoEyes[0].count === 0 && !sim.run.equipment().photoEyes[0].on && !sim.run.events().length, 'Reset clears the count, the state and the events');

// ---- an eye on the floor, nowhere near a belt
const lone = sim.line.add({ preset: 'eye', pos: [0, 2500, 0] });
sim.run.advance(15);
ok(sim.run.equipment().photoEyes.find(x => x.id === lone.id).count === 0 && !onOff(lone.id).length, 'an eye not over any belt never fires');
sim.run.reset();
sim.line.remove(lone.id);

// ---- the beam above the products (h above the box height) never fires; just below the top it does
sim.line.update(eye.id, { params: { h: 85 } });
sim.run.advance(12);
ok(sim.run.equipment().photoEyes[0].count === 0, 'a beam 85 mm above the belt misses 80 mm boxes');
sim.run.reset();
sim.line.update(eye.id, { params: { h: 78 } });
sim.run.advance(12);
ok(sim.run.equipment().photoEyes[0].count === 2, `a beam at 78 mm sees them (${sim.run.equipment().photoEyes[0].count})`);
sim.run.reset();

// ---- beam along the belt (dir x): ON while any part of the box overlaps the beam: (beam length + box length) / v
sim.line.update(eye.id, { params: { h: 40, dir: 'x', L: 300 } });
sim.run.advance(14);
ev = onOff(eye.id);
ok(ev.length >= 2 && near(ev[1].dur, (300 + 120) / 150, FR), `a beam along the belt, 300 mm: ON for (300 + 120)/150 = 2.8 s (${ev[1] && ev[1].dur.toFixed(3)})`);
// its rear end at x = 500 - 150 = 350: the front of the box reaches it at (350 + 680)/150 s
ok(near(ev[0].t, (350 + 680) / 150, 2 * FR), `it turns ON when the box front reaches the beam's near end (${ev[0].t} vs ${((350 + 680) / 150).toFixed(3)})`);
sim.run.reset();
sim.line.update(eye.id, { params: { dir: 'y', L: 400 } });

// ---- Undo / Redo, Save → Open
const u0 = sim.app.state().undo;
const e2 = sim.line.add({ preset: 'eye', on: inf.id, pos: [-200, 0, 0], params: { L: 333, h: 25, show: 0 } });
ok(sim.app.state().undo === u0 + 1, 'adding an eye: one Undo step');
sim.app.undo(); ok(!sim.line.list().some(i => i.id === e2.id), 'Undo removes it');
sim.app.redo(); ok(sim.line.get(e2.id).params.L === 333, 'Redo brings it back with its parameters');
const doc = sim.app.getDocument();
const saved = doc.items.find(i => i.id === e2.id);
ok(saved && saved.type === 'sensor' && saved.p.L === 333 && saved.p.h === 25 && saved.p.show === 0 && saved.parent.id === inf.id, 'the saved line has the eye with its parameters and its mount');
sim.app.new({ title: 'Empty' });
await sim.app.loadDocument(doc);
const back = sim.line.get(e2.id);
ok(back && back.params.L === 333 && back.params.h === 25 && back.params.show === 0 && back.parent.id === inf.id && sim.line.get(eye.id), 'Open: both eyes come back with their parameters');
ok(!A.world.rt.get(e2.id).mov.beam.visible, 'Show beam No: the beam is not drawn');
sim.run.advance(10);
const c2 = sim.run.equipment().photoEyes.find(x => x.id === e2.id).count, ex2 = [0, 1, 2, 3].filter(k => 3 * k + (680 - 200 + 0) / 150 <= 10).length;
ok(c2 === ex2, `a hidden beam (Show beam No) still counts: ${c2} (expected ${ex2})`);
sim.run.reset(); sim.line.remove(e2.id);

// ---- beam colours: green clear, red blocked
const beam = () => A.world.rt.get(eye.id).mov.beam.material.color.getHex();
ok(beam() === 0x2bd46a, 'the beam is green when clear');
sim.run.advance(cross(0) + 0.3);
ok(beam() === 0xff3b30 && sim.run.equipment().photoEyes[0].on, 'red while a box breaks it');
A.select(eye.id);
ok(/Beam ON \(blocked\) · Count 1/.test(d.getElementById('live').textContent), 'the Properties live line says Beam ON (blocked) · Count 1');
sim.run.reset();
ok(beam() === 0x2bd46a, 'green again after Reset');

// ---- a conveyor turned 90° about Z (products travel along world +Y), the eye across it
sim.app.new({ title: 'Turned' });
const cv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], rot: [0, 0, 90], params: { L: 2000, v: 200, feed: 4, end: 'remove', fL: 150, fW: 100, fH: 60 } });
const ey = sim.line.add({ preset: 'eye', on: cv.id, pos: [600, 0, 0] });
sim.run.advance(12);
ev = onOff(ey.id);
// box centre enters at -1000 + 75, front at -850, beam at 600: 1450 mm at 200 mm/s
ok(ev.length >= 2 && near(ev[0].t, 1450 / 200, 2 * FR) && near(ev[1].dur, 150 / 200, FR), `a conveyor turned 90°: the eye fires at ${ev[0] && ev[0].t} s (${(1450 / 200).toFixed(3)}), ON ${ev[1] && ev[1].dur.toFixed(3)} s (0.75)`);
sim.run.reset();
// the same at 45°
sim.line.update(cv.id, { rot: [0, 0, 45] });
sim.run.advance(12);
ev = onOff(ey.id);
ok(ev.length >= 2 && near(ev[0].t, 1450 / 200, 2 * FR) && near(ev[1].dur, 150 / 200, FR), `at 45°: the same times (${ev[0] && ev[0].t}, ${ev[1] && ev[1].dur.toFixed(3)})`);
sim.run.reset();

// ---- a cylinder product (Ø 90) and a box turned on the belt are seen across their real outline
sim.line.update(cv.id, { rot: [0, 0, 0], params: { fShape: 'cyl', fL: 90, fH: 100 } });
sim.run.advance(12);
ev = onOff(ey.id);
// a cylinder Ø90 crossing a beam at its centre line: ON for 90/200 s; the front reaches it after (600 + 1000 - 90)/200
ok(ev.length >= 2 && near(ev[1].dur, 90 / 200, FR) && near(ev[0].t, (600 + 1000 - 90) / 200, 2 * FR), `a cylinder Ø90: ON ${ev[1] && ev[1].dur.toFixed(3)} s (0.45), at ${ev[0] && ev[0].t} s`);
sim.run.reset();
// the beam off the cylinder's centre line (y = 40 of 45): the chord is 2·√(45²−40²) = 41.2 mm
sim.line.update(ey.id, { params: { dir: 'x', L: 10 } });
sim.line.update(ey.id, { pos: [600, 40, 0] });
sim.run.advance(12);
ev = onOff(ey.id);
const chord = 2 * Math.sqrt(45 * 45 - 40 * 40);
ok(ev.length >= 2 && near(ev[1].dur, (chord + 10) / 200, 2 * FR), `a short beam along the belt 40 mm off the cylinder's axis: ON for (chord + 10)/v = ${((chord + 10) / 200).toFixed(3)} s (${ev[1] && ev[1].dur.toFixed(3)})`);
sim.run.reset();
sim.line.update(ey.id, { pos: [600, 50, 0] });
sim.run.advance(12);
ok(onOff(ey.id).length === 0, 'a short beam 50 mm off the axis of a Ø90 cylinder never fires (it passes beside it)');
sim.run.reset();

// ---- products of different sizes on the same belt (two feeders into one belt is not possible: two products placed)
sim.app.new({ title: 'Sizes' });
const c3 = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 2000, v: 100, end: 'remove' } });
const big = sim.line.add({ preset: 'box', on: c3.id, pos: [-800, 0, 0], params: { L: 300, W: 200, H: 50 } });
const small = sim.line.add({ preset: 'box', on: c3.id, pos: [-300, 0, 0], params: { L: 40, W: 40, H: 40 } });
const e3 = sim.line.add({ preset: 'eye', on: c3.id, pos: [200, 0, 0], params: { h: 20 } });
sim.run.advance(12);
ev = onOff(e3.id);
ok(ev.length === 4 && ev[0].product === small.id && near(ev[1].dur, 0.4, FR) && ev[2].product === big.id && near(ev[3].dur, 3, FR), `a 40 mm box then a 300 mm box: ON 0.4 s then 3 s (${ev.map(e => e.on ? 'ON' : e.dur.toFixed(2)).join(' ')})`);
sim.run.reset();

// ---- an eye on a linear axis carriage moves with it (a beam that scans across a stopped product)
sim.app.new({ title: 'Moving eye' });
const lin = sim.line.add({ preset: 'linX', pos: [0, 0, 400], params: { mode: 'once', A: -300, B: 300, v: 100, acc: 100000, delay: 0 } });
const prod = sim.line.add({ preset: 'box', pos: [0, 0, 0], params: { L: 100, W: 100, H: 600 } });
const e4 = sim.line.add({ preset: 'eye', on: lin.id, pos: [0, 0, 0], params: { dir: 'y', L: 400, h: 20 } });
const z0 = sim.line.get(e4.id).world.pos[2];
ok(z0 > 400 && z0 < 600 - 20, `the eye stands on the carriage (z ${z0})`);
sim.run.advance(7);
ev = onOff(e4.id);
// the carriage starts at -300 and moves at 100 mm/s: the beam reaches the box's near face (x = -50) after 2.5 s, leaves it after 3.5 s
ok(ev.length === 2 && near(ev[0].t, 2.5, 0.05) && near(ev[1].dur, 1, 0.05), `the eye on a moving carriage sees a still product as the beam passes (${ev.map(e => e.t).join(', ')})`);
sim.run.reset();

// ---- the eye's beam hidden from view in the tree still detects (physical), suppressed eyes do not
S.doc.items.find(i => i.id === e4.id).hidden = true; // no API to hide line equipment: set as the tree's eye does
sim.run.advance(7);
ok(onOff(e4.id).length === 2, 'a hidden photo eye still detects products');
sim.run.reset();

// ---- a fast conveyor (3 m/s) with small products: a beam must not miss a product that moves more than its own
// length in one 1/60 s step (50 mm per step, Ø40 products)
sim.app.new({ title: 'Fast' });
const cfast = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 4000, v: 3000, feed: 0.5, fL: 40, fW: 40, fShape: 'cyl', fH: 60, end: 'remove' } });
const fe = []; for (let k = 0; k < 7; k++) fe.push(sim.line.add({ preset: 'eye', on: cfast.id, pos: [-1000 + k * 7, 0, 0] }));
sim.run.advance(10);
const fc = sim.run.stats().photoEyes.map(x => x.count);
ok(fc.every(c => c === fc[0]) && fc[0] >= 19, `7 photo eyes 7 mm apart on a 3 m/s belt all count every Ø40 product (${fc.join(' ')})`);
sim.run.reset();

// ---- refused values
ok((await err(() => sim.line.update(e4.id, { params: { dir: 'z' } }))) && (await err(() => sim.line.update(e4.id, { params: { L: -5 } }))), 'a beam direction other than x / y and a negative length are refused');
P.end();
