// Photo eye (presence sensor), on Node: the beam test against product bodies (box, cylinder, turned products),
// A's acceptance case on the sample line (a photo eye across the Infeed Conveyor 300 mm before its end, a box every
// 3 s at 150 mm/s: count = boxes that crossed, each ON ≈ 120 / 150 = 0.8 s, edges alternate), a photo eye over no
// belt never fires, beam along X, the beam's colour, Reset, and the catalog entry (type, preset, file round trip).
import * as THREE from 'three';
import { World, segHitsProduct } from '../src/simulation/world.js';
import { demoDoc } from '../src/equipment/sample-line.js';
import { PRESETS, TYPES, fixItem, newItem } from '../src/equipment/catalog.js';
import { BEAM, beamEnds } from '../src/equipment/builders/sensor.js';
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const DT = 1 / 60;

// ---- the beam against a product body (product frame: origin at the middle of its bottom)
const box = { shape: 'box', L: 120, W: 100, H: 80 }, can = { shape: 'cyl', L: 80, H: 120 };
ok(segHitsProduct(V(0, -200, 40), V(0, 200, 40), box), 'a beam across the middle of a box hits it');
ok(!segHitsProduct(V(61, -200, 40), V(61, 200, 40), box) && segHitsProduct(V(59, -200, 40), V(59, 200, 40), box), 'a beam 1 mm past the box end misses it, 1 mm inside hits it');
ok(!segHitsProduct(V(0, -200, 81), V(0, 200, 81), box) && !segHitsProduct(V(0, -200, -1), V(0, 200, -1), box), 'a beam above or under the box misses it');
ok(!segHitsProduct(V(0, -200, 40), V(0, -60, 40), box), 'a beam that ends before the box misses it');
ok(segHitsProduct(V(39, -200, 60), V(39, 200, 60), can) && !segHitsProduct(V(41, -200, 60), V(41, 200, 60), can), 'a cylinder: the beam hits inside the radius, misses outside');
ok(!segHitsProduct(V(270, -200, 60), V(-200, 270, 60), can) && segHitsProduct(V(250, -200, 60), V(-200, 250, 60), can), 'a slanted beam past the round side misses it (it crosses the corner of the square around it), one 35 mm from the axis hits it');
ok(JSON.stringify(beamEnds({ L: 400, h: 40, dir: 'y' })) === JSON.stringify([[0, -200, 40], [0, 200, 40]]) && JSON.stringify(beamEnds({ L: 300, h: 10, dir: 'x' })) === JSON.stringify([[-150, 0, 10], [150, 0, 10]]), 'beam ends: across (local Y) or along (local X), at the beam height');

// ---- A's acceptance case
function line(over = {}) {
  const w = new World(new THREE.Scene()), doc = demoDoc(); w.doc = doc;
  const c1 = doc.items.find(i => i.name === 'Infeed Conveyor'); Object.assign(c1.p, { v: 150, feed: 3 }, over.conv || {});
  const s = newItem('sensor', { name: 'Photo Eye 1' }); s.parent = { id: c1.id, mount: 'belt' }; s.pos = [c1.p.L / 2 - 300, 0, 0]; doc.items.push(s);
  w.rebuild(); return { w, doc, c1, s };
}
const { w, c1, s } = line();
const run = (W, sec) => { for (let k = 0, n = Math.round(sec / DT); k < n; k++) W.step(DT); };
run(w, 10);
const evs = w.events.filter(e => e.kind === 'sensor' && e.id === s.id);
// the boxes start with their back on the belt start: front at -L/2 + 120; the beam is at L/2 - 300
const spawnT = [DT, 3, 6, 9], reach = t => t + ((c1.p.L / 2 - 300) - (-c1.p.L / 2 + 120)) / 150;
const expected = spawnT.filter(t => reach(t) <= 10).length;
ok(w.sens.get(s.id).n === expected && expected === 1, `after 10 s the count is the number of boxes that reached the beam (${w.sens.get(s.id).n} = ${expected})`);
ok(Math.abs(evs[0].t - reach(DT)) <= DT + 1e-9, `the first box turns it ON when its front reaches the beam (${evs[0].t.toFixed(3)} s, computed ${reach(DT).toFixed(3)} s)`);
ok(evs.length === 2 && evs[0].on === true && evs[1].on === false && Math.abs(evs[1].t - evs[0].t - 0.8) <= DT + 1e-9 && Math.abs(evs[1].dur - 0.8) <= DT + 1e-9, `ON lasts 120 / 150 = 0.8 s (±1 frame): ${(evs[1].t - evs[0].t).toFixed(3)} s`);
ok(evs[0].product && evs[0].product === evs[1].product && w.item(evs[0].product).name === 'Product 1', 'both edges name the product (Product 1)');
run(w, 20);
const all = w.events.filter(e => e.kind === 'sensor' && e.id === s.id);
ok(all.every((e, i) => e.on === (i % 2 === 0)), `over 30 s the edges alternate ON, OFF (${all.length} edges)`);
ok(w.sens.get(s.id).n === all.filter(e => e.on).length && w.sens.get(s.id).rises.length === w.sens.get(s.id).n, `the count is the number of ON edges (${w.sens.get(s.id).n})`);
const ons = all.filter(e => e.on).map(e => e.t), gaps = ons.slice(1).map((t, i) => t - ons[i]);
ok(gaps.length >= 2 && gaps.every(g => Math.abs(g - 3) < DT + 1e-9), `products pass the eye every 3 s (the feed period): ${gaps.map(g => g.toFixed(2)).join(', ')}`);
ok(w.events.filter(e => e.kind === 'sensor').every(e => e.t > 0), 'sensor events are in world.events with their time');

// a photo eye over no belt (on the floor next to the line) never fires; one 200 mm above the products neither
{
  const { w: w2, doc } = line();
  const far = newItem('sensor', { name: 'Floor eye' }); far.pos = [0, 2000, 0]; doc.items.push(far);
  const high = newItem('sensor', { name: 'High eye', p: { h: 300 } }); high.parent = { id: c1.id, mount: 'belt' };
  const c = doc.items.find(i => i.name === 'Infeed Conveyor'); high.parent.id = c.id; high.pos = [0, 0, 0]; doc.items.push(high);
  w2.rebuild(); run(w2, 15);
  ok(!(w2.sens.get(far.id) || { n: 0 }).n && !w2.events.some(e => e.id === far.id), 'a photo eye not over any belt never fires');
  ok(!(w2.sens.get(high.id) || { n: 0 }).n, 'a beam 300 mm above the belt passes over the 80 mm boxes');
}
// a beam along the belt (dir X) is blocked as soon as a box is under it
{
  const { w: w3, doc, c1: c } = line();
  const along = newItem('sensor', { name: 'Along', p: { dir: 'x', L: 200 } }); along.parent = { id: c.id, mount: 'belt' }; along.pos = [0, 0, 0]; doc.items.push(along);
  w3.rebuild(); run(w3, 12);
  const e = w3.events.filter(x => x.id === along.id);
  ok(e.length >= 2 && e[0].on && Math.abs(e[1].t - e[0].t - (200 + 120) / 150) <= DT + 1e-9, `a beam along the belt: ON while a box overlaps its 200 mm ((200 + 120) / 150 s): ${(e[1].t - e[0].t).toFixed(3)} s`);
}
// colour and reset
{
  const { w: w4, s: eye } = line();
  const beam = w4.rt.get(eye.id).mov.beam;
  ok(beam.material.color.getHex() === BEAM.clear && beam.userData.nopick && beam.userData.deco, 'the beam is drawn green (clear), never picked');
  for (let k = 0; k < 600 && !(w4.sens.get(eye.id) || {}).on; k++) w4.step(DT);
  ok(w4.sens.get(eye.id).on && beam.material.color.getHex() === BEAM.blocked, 'while a product blocks it the beam turns red');
  w4.resetSim(); w4.rebuild();
  ok(!w4.sens.size && w4.rt.get(eye.id).mov.beam.material.color.getHex() === BEAM.clear && !w4.events.length, 'Reset clears the state, the count and the events');
  const hid = newItem('sensor', { p: { show: 0 } }); const w5 = new World(); w5.doc = { items: [hid] }; w5.rebuild();
  ok(!w5.rt.get(hid.id).mov.beam.visible, 'Show beam: No hides the beam');
}
// catalog
ok(TYPES.sensor && TYPES.sensor.label === 'Sensor' && TYPES.sensor.p.kind === 'retro' && TYPES.sensor.p.L === 400 && TYPES.sensor.p.dir === 'y' && PRESETS.some(p => p.id === 'eye' && p.type === 'sensor'), 'catalog: type sensor (label Sensor, default kind retro: the photo eye, beam 400 mm across), preset eye');
const fi = fixItem(JSON.parse(JSON.stringify({ ...newItem('sensor', { p: { L: 650, h: 55 } }), name: 'E' })));
ok(fi.type === 'sensor' && fi.p.L === 650 && fi.p.h === 55 && fi.p.dir === 'y', 'a photo eye goes through a file (fixItem) with its parameters');
const W6 = new World(); const e6 = newItem('sensor'); W6.doc = { items: [e6] }; W6.rebuild();
ok(W6.rt.get(e6.id).own.length >= 2 && W6.rt.get(e6.id).own.every(m => !m.userData.deco), 'its housing and reflector are pickable (mates, selection), the beam and details are not');
