// Good/NG products and the reject pusher on Node: the feeder makes every N-th product NG, the same ones on every
// run (deterministic); NG products carry a red mark; A's acceptance case: feeder every 2 s with every 3rd NG, a photo
// eye, a camera and the rules "eye ON → camera trigger", "camera NG → after 2.4 s pusher fire": after 20 s every NG
// product has a reject event, no NG product reaches the end of the conveyor, no OK product is rejected; a pusher
// fired with nothing in front: no event, no error; pushed onto a side conveyor (reject to it); a short stroke leaves
// the product on its belt; Reset restores everything; the same with NG tracking at a second eye.
import * as THREE from 'three';
import { World } from '../src/simulation/world.js';
import { demoDoc } from '../src/equipment/sample-line.js';
import { PRESETS, TYPES, newItem } from '../src/equipment/catalog.js';
import { fixLogic } from '../src/simulation/logic.js';
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const DT = 1 / 60;
const run = (w, sec) => { for (let k = 0, n = Math.round(sec / DT); k < n; k++) w.step(DT); };

// ---- every N-th product fed is NG, the same ones every run
function feeder(ngEvery) {
  const w = new World(new THREE.Scene()), c = newItem('conveyor', { p: { L: 3000, feed: 1, v: 400, end: 'remove', ngEvery } });
  w.doc = { items: [c], mates: [] }; w.rebuild(); return { w, c };
}
{
  const { w, c } = feeder(3); run(w, 12.5);
  const fed = w.spawnN, ng = [];
  for (let k = 1; k <= fed; k++) ng.push(w.qOf(w.events.find(e => w.names.get(e.id) === 'Product ' + k)?.id) || (w.doc.items.find(i => i.name === 'Product ' + k) || { p: {} }).p.q);
  ok(fed === 13 && ng.every((q, i) => q === ((i + 1) % 3 === 0 ? 'NG' : 'OK')), `every 3rd product fed is NG: ${ng.join(' ')}`);
  ok(w.fedNG === 4 && w.fedN.get(c.id) === 13, 'counted: 13 fed, 4 NG');
  const sig = W => W.events.map(e => `${e.kind}:${W.names.get(e.id)}:${W.qOf(e.id)}@${e.t.toFixed(4)}`).join(' ');
  const a = sig(w), { w: w2 } = feeder(3); run(w2, 12.5);
  ok(a === sig(w2) && a.length > 50, 'a second run gives the same products, the same NG ones, at the same times (deterministic)');
  w.doc.items = w.doc.items.filter(i => !i.spawned); w.resetSim(); w.rebuild(); run(w, 12.5); // Reset (the app also puts the design back)
  ok(sig(w) === a, 'and so does a run after Reset (the count starts again)');
  const { w: w0 } = feeder(0); run(w0, 6);
  ok(w0.fedNG === 0 && w0.doc.items.filter(i => i.spawned).every(i => i.p.q === 'OK'), 'every 0 (the default): all good');
}
{
  const ngBox = newItem('product', { p: { q: 'NG' } }), okBox = newItem('product'), wb = new World(); wb.doc = { items: [ngBox, okBox] }; wb.rebuild();
  const marks = id => { let n = 0; wb.rt.get(id).g.traverse(o => { if (o.isMesh && o.userData.deco && o.material.color && o.material.color.getHex() === 0xe5484d) n++; }); return n; };
  ok(marks(ngBox.id) === 2 && marks(okBox.id) === 0, 'an NG product carries a red label on its top and side (detail meshes), an OK one none');
  ok(wb.rt.get(ngBox.id).own.length === wb.rt.get(okBox.id).own.length, 'the label does not change the pickable meshes (mates keep their indices)');
  ok(TYPES.product.p.q === 'OK' && TYPES.conveyor.p.ngEvery === 0, 'old files: products are OK and feeders make no NG unless told');
}

// ---- A's acceptance case on the sample line
function station({ ngEvery = 3, delay = 2.4, rules } = {}) {
  const w = new World(new THREE.Scene()), doc = demoDoc(); w.doc = doc;
  const c1 = doc.items.find(i => i.name === 'Infeed Conveyor'); Object.assign(c1.p, { v: 150, feed: 2, ngEvery });
  const eye = newItem('sensor', { name: 'Eye' }); eye.parent = { id: c1.id, mount: 'belt' }; eye.pos = [200, 0, 0];
  // the camera above the eye: the box (front at the beam) is centred 60 mm before it; lens 300 mm above the box top
  const cam = newItem('camera', { name: 'Cam', p: { trig: 'logic' } }); cam.pos = [c1.pos[0] + 140, 0, 800 + 80 + 100 + 300];
  const pu = newItem('pusher', { name: 'Pusher' }); pu.parent = { id: c1.id, mount: 'belt' }; pu.pos = [500, -150, 0];
  doc.items.push(eye, cam, pu);
  doc.logic = fixLogic(rules ? rules({ eye, cam, pu, c1, doc }) : [
    { id: 'r1', name: 'Trigger', when: { type: 'sensor', id: eye.id, edge: 'on' }, then: [{ do: 'camera', id: cam.id }] },
    { id: 'r2', name: 'Reject', when: { type: 'camera', id: cam.id, result: 'NG' }, delay, then: [{ do: 'pusher', id: pu.id }] }]);
  w.rebuild(); return { w, doc, c1, eye, cam, pu };
}
{
  const { w, c1, pu } = station(); run(w, 20);
  const ngInspected = w.events.filter(e => e.kind === 'inspect').flatMap(e => e.products.filter(p => p.result === 'NG').map(p => p.id));
  const rej = w.events.filter(e => e.kind === 'reject'), rejIds = rej.map(e => e.product);
  const fedNG = [...w.qual.keys(), ...w.doc.items.filter(i => i.spawned).map(i => i.id)].filter((id, i, a) => a.indexOf(id) === i && w.qOf(id) === 'NG');
  // NG products that had time to reach the pusher (fed before 20 - travel time)
  ok(ngInspected.length >= 2 && ngInspected.every(id => rejIds.includes(id)), `every NG product that was inspected and reached the pusher has a reject event (${ngInspected.length} NG, ${rej.length} rejects)`);
  ok(rej.every(e => w.qOf(e.product) === 'NG' && e.id === pu.id && e.from === c1.id && e.to === null), 'no OK product is rejected; each reject names the pusher and the conveyor it came from');
  ok(!w.events.some(e => e.kind === 'transfer' && e.from === c1.id && w.qOf(e.id) === 'NG'), 'no NG product reaches the end of the Infeed Conveyor');
  ok(w.events.some(e => e.kind === 'transfer' && e.from === c1.id && w.qOf(e.id) === 'OK'), 'the OK ones pass on to the next conveyor');
  ok(!rejIds.some(id => w.item(id)), 'a rejected product left the system (pushed off the belt, no carrier on that side)');
  ok(w.pushN.get(pu.id) === rej.length && fedNG.length >= rej.length, `the pusher fired once per NG product (${w.pushN.get(pu.id)})`);
  w.resetSim(); w.rebuild();
  ok(!w.events.length && !w.push.size && !w.pushN.size && !w.cams.size && !w.sens.size && w.rt.get(pu.id).mov.rod.position.y === 0, 'Reset restores everything (paddle back, counts and events cleared)');
}
{
  // NG tracking: the camera result follows the product to a second eye in front of the pusher
  const { w, pu } = station({
    rules: ({ eye, cam, pu, c1, doc }) => {
      const eye2 = newItem('sensor', { name: 'Eye 2' }); eye2.parent = { id: c1.id, mount: 'belt' }; eye2.pos = [560, 0, 0]; doc.items.push(eye2);
      return [{ id: 'r1', when: { type: 'sensor', id: eye.id, edge: 'on' }, then: [{ do: 'camera', id: cam.id }] },
        { id: 'r2', when: { type: 'sensor', id: eye2.id, edge: 'on', result: 'NG' }, then: [{ do: 'pusher', id: pu.id }] }];
    },
  });
  run(w, 20);
  const rej = w.events.filter(e => e.kind === 'reject');
  ok(rej.length >= 2 && rej.every(e => w.qOf(e.product) === 'NG') && !w.events.some(e => e.kind === 'transfer' && w.qOf(e.id) === 'NG' && w.names.get(e.from) === 'Infeed Conveyor'), `NG tracking: "Eye 2 ON (product inspected NG) → fire" rejects every NG product and only those (${rej.length})`);
  void pu;
}
{
  // a pusher fired with nothing in front of it: no event, no error; fired again while out: ignored
  const { w, pu } = station({ rules: () => [] });
  run(w, 0.5);
  let threw = null; try { ok(w.firePusher(pu) === true && w.firePusher(pu) === false, 'a second fire while the paddle is out is ignored'); run(w, 2); } catch (e) { threw = e; }
  ok(!threw && !w.events.some(e => e.kind === 'reject') && w.pushN.get(pu.id) === 1, 'fired with nothing in front: no event, no error');
  ok(w.rt.get(pu.id).mov.rod.position.y === 0 && !w.push.size, 'the paddle went out and came back (idle again)');
}
{
  // the paddle position over a stroke: out at its speed, dwell, back
  const { w, pu } = station({ rules: () => [] });
  run(w, 0.1); w.firePusher(pu); const t0 = w.t, ys = [];
  for (let k = 0; k < 90; k++) { w.step(DT); ys.push([w.t - t0, w.pushY(pu)]); }
  const at = s => ys.find(y => y[0] >= s - 1e-9)[1];
  ok(Math.abs(at(0.25) - 150) < 11 && at(0.55) === 300 && Math.abs(at(0.95) - 150) < 11 && at(1.3) === 0, `stroke 300 mm at 600 mm/s, 0.2 s dwell: ${[0.25, 0.55, 0.95, 1.3].map(s => at(s).toFixed(0)).join(', ')} mm`);
}
{
  // pushed onto a conveyor beside the line: the product goes on it (reject to that conveyor)
  const { w, pu, c1 } = station({ ngEvery: 1, rules: ({ eye, pu }) => [{ id: 'r', when: { type: 'sensor', id: eye.id, edge: 'on' }, delay: 2.4, then: [{ do: 'pusher', id: pu.id }] }] });
  const side = newItem('conveyor', { name: 'Reject Lane', p: { L: 600, W: 300, H: 800, v: 0 } }); side.pos = [c1.pos[0] + 500, 400, 0]; side.rot = [0, 0, 90];
  w.doc.items.push(side); w.rebuild(); run(w, 12);
  const rej = w.events.filter(e => e.kind === 'reject');
  ok(rej.length >= 1 && rej.every(e => e.to === side.id) && w.children(side.id).filter(i => i.type === 'product').length === rej.length, `pushed onto a conveyor beside the line: the products are on it (${rej.length})`);
}
{
  // a stroke too short to take the product off its belt: it goes back on the belt and carries on, no reject event
  const { w, pu, c1 } = station({ ngEvery: 1, rules: ({ eye, pu }) => [{ id: 'r', when: { type: 'sensor', id: eye.id, edge: 'on' }, delay: 2.4, then: [{ do: 'pusher', id: pu.id }] }] });
  pu.p.S = 120; w.rebuild(); run(w, 14);
  ok(!w.events.some(e => e.kind === 'reject') && w.pushN.get(pu.id) >= 1 && w.events.some(e => e.kind === 'transfer' && e.from === c1.id), 'a short stroke leaves the product on its belt (no reject), and it goes on to the end');
}
ok(TYPES.pusher.label === 'Reject Pusher' && PRESETS.some(p => p.id === 'pusher' && p.type === 'pusher') && TYPES.pusher.p.S === 300, 'catalog: type pusher (Reject Pusher, 300 mm stroke), preset pusher');
