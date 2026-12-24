// Assembly core on Node: a STEP assembly read with its structure (XCAF) by the CAD worker's operations,
// slots found in a part's B-rep face table for the Slot mate, and the collision test of Move Component.
import * as THREE from 'three';
import { kernel } from './lib/kernel.mjs';
import { GEARBOX_BOX, gearbox, block } from './lib/step-fixtures.mjs';
import { makeOps } from '../src/cad/ops.js';
import { srcKey } from '../src/cad/registry.js';
import { slotOf } from '../src/mates/mech.js';
import { nodesCollide } from '../src/simulation/collide.js';
import * as K from '../src/cad/sketch.js';
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const k = await kernel(), O = makeOps(k), GB = await gearbox(k);

// ---- STEP assemblies
const src = { kind: 'step', xcaf: 1, name: 'gearbox', text: GB };
const r = O.srcBodies({ src });
ok(r.bodies.length === 6 && r.inst.length === 7, 'gearbox.step: 6 different parts, 7 placed copies (the shaft twice)');
ok(r.inst.map(i => i.name).join() === 'Base,Shaft A,Shaft B,Rack,Pin,Pinion,Wheel', 'each copy is named as in the file, the nested sub-assembly\'s parts too');
const at = n => r.inst.find(i => i.name === n);
const place = (i, p) => { const m = i.m; return [0, 1, 2].map(r => m[r * 4] * p[0] + m[r * 4 + 1] * p[1] + m[r * 4 + 2] * p[2] + m[r * 4 + 3]); };
ok(place(at('Pinion'), [0, 0, 0]).join() === '50,60,40', 'the sub-assembly\'s placement (40 mm up) and the part\'s own are combined');
const w = place(at('Wheel'), [1, 0, 0]).map((v, i) => v - place(at('Wheel'), [0, 0, 0])[i]);
ok(Math.abs(w[0] - Math.cos(Math.PI / 6)) < 1e-9 && Math.abs(w[1] - 0.5) < 1e-9, 'a part turned 30° keeps the turn in its placement');
ok(at('Shaft A').body === at('Shaft B').body, 'a part used twice is one body');
ok(r.bodies[at('Pinion').body].bbox[0].join() === '-30,-30,0', 'bodies are in their own part coordinates');
ok(JSON.stringify(at('Base').color) === '[0.8,0.1,0.1]' && at('Shaft A').color === null, 'colors come from the file where it has them');
ok(srcKey(src) !== srcKey({ ...src, xcaf: 0 }), 'reading a STEP file with its structure is a source of its own (older assemblies keep their meshes)');
const flat = O.srcBodies({ src: { kind: 'step', name: 'gearbox', text: GB } });
ok(flat.bodies.length === 7 && !flat.inst, 'without xcaf a STEP file still gives one body per solid, in place (the Library environment uses this)');
const one = O.srcBodies({ src: { kind: 'step', xcaf: 1, name: 'block', text: await block(k) } });
ok(one.bodies.length === 1 && one.inst.length === 1 && one.inst[0].m.join() === '1,0,0,0,0,1,0,0,0,0,1,0', 'a STEP file with one plain part gives one copy at the origin');
let err = ''; try { O.srcBodies({ src: { kind: 'step', xcaf: 1, name: 'bad', text: 'not a step file' } }); } catch (e) { err = e.message; }
ok(err.length > 0, 'a file that is not STEP is refused with a message: ' + err);
ok(Object.keys(GEARBOX_BOX).length === 7, 'the fixture lists where its 7 parts sit');

// ---- slots in a face table
const sk = K.newSketch(); K.addRect(sk, [0, 0], [200, 60]); K.addSlot(sk, [50, 30], [150, 30], [50, 38]);
const plate = O.srcBodies({ src: { kind: 'part', name: 'SlotPlate', feats: [{ id: 'F1', t: 'sketch', plane: 'XY', sk }, { id: 'F2', t: 'extrude', sketch: 'F1', end: 'blind', d: 10 }] } });
const F = plate.bodies[0].mesh.faces;
const ends = F.map((f, i) => [f, i]).filter(([f]) => f.k === 'axis'), sides = F.map((f, i) => [f, i]).filter(([f]) => f.k === 'plane' && Math.abs(Math.abs(f.n[1]) - 1) < 1e-6 && f.p[1] > 1 && f.p[1] < 59);
ok(ends.length === 2 && sides.length === 2, 'the slot plate has two round slot ends and two flat slot sides');
const s1 = slotOf(F, ends[0][1]), s2 = slotOf(F, sides[0][1]);
const L = s => Math.hypot(s.q[0] - s.p[0], s.q[1] - s.p[1], s.q[2] - s.p[2]);
ok(s1 && Math.abs(L(s1) - 100) < 1e-6 && Math.abs(s1.r - 8) < 1e-6 && Math.abs(Math.abs(s1.n[2]) - 1) < 1e-9, 'picking a round end finds the slot: ends 100 mm apart, radius 8, axis along Z');
ok(s2 && Math.abs(L(s2) - 100) < 1e-6, 'picking a flat side finds the same slot');
const outer = F.findIndex(f => f.k === 'plane' && f.n[0] > 0.99 && f.p[0] > 199);
ok(slotOf(F, outer) === null, 'an outside face of the plate is not a slot');
// two equal holes are not a slot
const sk2 = K.newSketch(); K.addRect(sk2, [0, 0], [200, 60]); K.addCircle(sk2, [50, 30], 8); K.addCircle(sk2, [150, 30], 8);
const holes = O.srcBodies({ src: { kind: 'part', name: 'Holes', feats: [{ id: 'F1', t: 'sketch', plane: 'XY', sk: sk2 }, { id: 'F2', t: 'extrude', sketch: 'F1', end: 'blind', d: 10 }] } }).bodies[0].mesh.faces;
ok(slotOf(holes, holes.findIndex(f => f.k === 'axis')) === null, 'two equal round holes are not taken for a slot');

// ---- collisions
const box = (x, y, z, s = 40) => { const m = new THREE.Mesh(new THREE.BoxGeometry(s, s, s).translate(s / 2, s / 2, s / 2)); m.position.set(x, y, z); m.updateMatrixWorld(true); return [m]; };
ok(nodesCollide(box(0, 0, 0), box(20, 0, 0)), 'two equal blocks pushed 20 mm into each other collide (every edge only grazes the other)');
ok(!nodesCollide(box(0, 0, 0), box(40, 0, 0)) && !nodesCollide(box(0, 0, 0), box(10, 10, 40)), 'blocks side by side or one on top of the other only touch');
ok(nodesCollide(box(0, 0, 0), box(10, 10, 39)), 'a block sunk 1 mm into another collides');
ok(nodesCollide(box(0, 0, 0, 100), box(30, 30, 30, 10)), 'a block wholly inside another collides');
const cyl = (r, x) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 50, 48).rotateX(Math.PI / 2)); m.position.set(x, 0, 25); m.updateMatrixWorld(true); return [m]; };
ok(!nodesCollide(cyl(10, 0), cyl(10, 20)) && nodesCollide(cyl(10, 0), cyl(10, 18)), 'two rollers: tangent is no collision, 2 mm into each other is');
k.releaseAll();
