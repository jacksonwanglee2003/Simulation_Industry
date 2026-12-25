// Camera inspection on trigger (simulation/vision.js and the World) on Node: A's acceptance cases: a camera over a
// stopped box centred under it with a field of view larger than the box: full and in focus; the box shifted half
// outside: partly (full false); the working distance changed so the top is beyond depth of field / 2: out of focus;
// Trigger every 1 s: 10 inspections in 10 s; plus cylinders, a tilted camera, products far below, the result of a
// trigger (OK / NG / none), counts, NG tracking on the product, the field of view flash, and Trigger Off.
import * as THREE from 'three';
import { World } from '../src/simulation/world.js';
import { newItem } from '../src/equipment/catalog.js';
import { FOVC } from '../src/equipment/builders/vision.js';
import { inspect } from '../src/simulation/vision.js';
import { fixLogic } from '../src/simulation/logic.js';
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const DT = 1 / 60;

// a stopped conveyor (belt top at 800), a 120 × 100 × 80 box at x, a camera looking down with its lens wd above the box top
function scene({ x = 0, y = 0, wd = 300, camWd = wd, dof = 40, fw = 200, fh = 150, shape = 'box', q = 'OK', trig = 'off', period = 1 } = {}) {
  const w = new World(new THREE.Scene());
  const conv = newItem('conveyor', { p: { L: 2000, H: 800, run: 0 } });
  const P = shape === 'cyl' ? { shape: 'cyl', L: 80, H: 120, q } : { shape: 'box', L: 120, W: 100, H: 80, q };
  const box = newItem('product', { name: 'Box', p: P }); box.parent = { id: conv.id, mount: 'belt' }; box.pos = [x, y, 0];
  const cam = newItem('camera', { name: 'Cam', p: { wd: camWd, fw, fh, dof, trig, period } }); cam.pos = [0, 0, 800 + P.H + 100 + wd];
  w.doc = { items: [conv, box, cam], mates: [] }; w.rebuild();
  return { w, conv, box, cam };
}
{
  const { w, cam, box } = scene();
  const r = inspect(w, cam);
  ok(r.products.length === 1 && r.products[0].id === box.id && r.products[0].full && r.products[0].focus && r.result === 'OK', 'a box centred under the camera, field of view larger than the box: full, in focus, result OK');
}
{
  const { w, cam } = scene({ x: 100 }); // the field of view is 200 wide: the box (120) from 40 to 160 is half outside
  const r = inspect(w, cam);
  ok(r.products.length === 1 && !r.products[0].full && r.result === 'none', 'the box shifted half outside the field of view: full false (a missed image), result none');
}
{
  const { w, cam } = scene({ x: 400 });
  ok(inspect(w, cam).products.length === 0, 'a box outside the picture is not reported');
}
{
  const { w, cam } = scene({ camWd: 350, dof: 40 }); // the top is 300 from the lens, focus at 350 ± 20
  const r = inspect(w, cam);
  ok(r.products[0].full && !r.products[0].focus && r.result === 'none', 'working distance changed so the top is beyond dof/2: focus false');
  const { w: w2, cam: c2 } = scene({ camWd: 315, dof: 40 });
  ok(inspect(w2, c2).products[0].focus, 'within dof/2 (15 of 20 mm): in focus');
}
{
  const { w, cam } = scene({ fw: 100, fh: 80 }); // the field of view smaller than the box: partly
  ok(!inspect(w, cam).products[0].full, 'a field of view smaller than the box: the box is never whole in it');
}
{
  const { w, cam } = scene({ shape: 'cyl', fw: 120, fh: 85 }); // a Ø80 can: its square (80) fits, its circle too
  ok(inspect(w, cam).products[0].full, 'a cylinder whose circle fits is full');
  const { w: w2, cam: c2 } = scene({ shape: 'cyl', y: 10, fw: 120, fh: 85 }); // circle edge at 50 > 42.5 (perspective makes the top larger)
  ok(!inspect(w2, c2).products[0].full, 'a cylinder that sticks out on one side is not');
}
{
  const { w, cam, box } = scene({ q: 'NG' });
  ok(inspect(w, cam).result === 'NG', 'a whole NG product in focus: result NG');
  // a tilted camera (30° about X) sees the box off-centre: still in the picture but not whole any more
  cam.rot = [30, 0, 0]; w.place(cam); w.root.updateMatrixWorld(true);
  ok(inspect(w, cam).products.every(p => !p.full || !p.focus), 'turning the camera 30° away loses the whole image');
  cam.rot = [0, 0, 0]; cam.pos[2] = 800 + 80 + 100 + 300 + 1000; w.place(cam);
  ok(inspect(w, cam).products.length === 0, 'a product 1000 mm beyond the working distance is not reported (far below the camera)');
  void box;
}

// ---- triggers in a run
{
  const { w, cam } = scene({ trig: 'every', period: 1 });
  for (let k = 0; k < 600; k++) w.step(DT);
  const ins = w.events.filter(e => e.kind === 'inspect' && e.id === cam.id);
  ok(ins.length === 10 && ins.every((e, i) => Math.abs(e.t - (i + 1)) < DT), `Trigger Every period, 1 s: 10 inspections in 10 s (${ins.map(e => e.t.toFixed(2)).join(' ')})`);
  ok(ins.every(e => e.result === 'OK' && e.products.length === 1 && e.products[0].full), 'each one sees the box whole: OK');
  const st = w.cams.get(cam.id);
  ok(st.n === 10 && st.full === 10 && st.partial === 0 && st.missed === 0 && st.ok === 10 && st.ng === 0, 'counts: 10 triggers, 10 whole, 0 partly, 0 missed, 10 OK');
  ok(w.doc.items.find(i => i.name === 'Box').insp === 'OK', 'the product keeps its last inspection result (insp) for NG tracking');
}
{
  const { w, cam } = scene({ trig: 'every', period: 0.5, x: 100 });
  for (let k = 0; k < 60; k++) w.step(DT);
  const st = w.cams.get(cam.id);
  ok(st.n === 2 && st.partial === 2 && st.missed === 2 && st.full === 0, 'a box half in view: partly 2, missed 2');
}
{
  const { w, cam } = scene({ trig: 'off' });
  w.doc.logic = fixLogic([{ id: 'r', when: { type: 'timer', every: 1 }, then: [{ do: 'camera', id: cam.id }] }]);
  for (let k = 0; k < 180; k++) w.step(DT);
  ok(!w.events.some(e => e.kind === 'inspect'), 'Trigger Off: a rule cannot fire the camera');
  cam.p.trig = 'logic';
  for (let k = 0; k < 120; k++) w.step(DT);
  ok(w.events.filter(e => e.kind === 'inspect').length === 2, 'Trigger By Line Logic: the timer rule fires it (once a second)');
}
{
  // the flash: 0.2 s of colour after each fire (green OK, red NG, orange none), then the usual blue
  const { w, cam } = scene({ trig: 'every', period: 1, q: 'NG' });
  const mats = w.rt.get(cam.id).mov.fovMats;
  for (let k = 0; k < 60; k++) w.step(DT);
  ok(mats[0].color.getHex() === FOVC.ng && mats[1].color.getHex() === FOVC.ng, 'the field of view flashes red when the camera sees an NG product');
  for (let k = 0; k < 13; k++) w.step(DT);
  ok(mats[0].color.getHex() === FOVC.line && mats[1].color.getHex() === FOVC.plane, 'and is blue again 0.2 s later');
  const { w: w2, cam: c2 } = scene({ trig: 'every', period: 1, x: 100 });
  for (let k = 0; k < 60; k++) w2.step(DT);
  ok(w2.rt.get(c2.id).mov.fovMats[0].color.getHex() === FOVC.miss, 'orange when it saw no whole product');
}
