// Degrees of freedom left by mates, and fully defined components following the part they are mated to.
import * as THREE from 'three';
import { World } from '../src/simulation/world.js';
import { newItem } from '../src/equipment/catalog.js';
import { solveMates, lockRel } from '../src/mates/solver.js';
import { dofOf, dofMap, captureFollow, applyFollow } from '../src/mates/dof.js';
import { setWorld } from '../src/mates/geometry.js';
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const V = THREE.Vector3;
const up = id => ({ id, auto: 'up' }), down = id => ({ id, auto: 'down' });
const face = (id, n) => ({ id, mi: 0, k: 'plane', n });

// a box product on a fixed base: no mates 6, coincident 3, +2 face mates 0
const w = new World(new THREE.Scene()); const base = newItem('base'); base.fixed = 1; const pr = newItem('product'); pr.pos = [100, 50, 900]; pr.rot = [5, 3, 20];
w.doc = { items: [base, pr], mates: [] }; w.rebuild();
ok(dofOf(w, w.doc, base.id) === 0, 'fixed component has 0 free');
ok(dofOf(w, w.doc, pr.id) === 6, 'no mates leaves 6 free');
w.doc.mates.push({ id: 'c1', t: 'coin', s: -1, a: down(pr.id), b: { ...up(base.id), grp: 'top' } });
let r = solveMates(w, w.doc); ok(r.c1.ok, 'coincident holds');
ok(dofOf(w, w.doc, pr.id) === 3, 'plane on plane leaves 3 free (got ' + dofOf(w, w.doc, pr.id) + ')');
w.doc.mates.push({ id: 'p1', t: 'para', s: 1, a: face(pr.id, [1, 0, 0]), b: { id: base.id, mi: 0, k: 'plane', n: [1, 0, 0] } });
r = solveMates(w, w.doc); ok(r.p1.ok, 'parallel holds');
ok(dofOf(w, w.doc, pr.id) === 2, 'adding parallel faces leaves 2 free (got ' + dofOf(w, w.doc, pr.id) + ')');
w.doc.mates.push({ id: 'd1', t: 'dist', v: 40, s: 1, a: face(pr.id, [1, 0, 0]), b: { id: base.id, mi: 0, k: 'plane', n: [1, 0, 0] } });
w.doc.mates.push({ id: 'd2', t: 'dist', v: 30, s: 1, a: face(pr.id, [0, 1, 0]), b: { id: base.id, mi: 0, k: 'plane', n: [0, 1, 0] } });
r = solveMates(w, w.doc); ok(r.d1.ok && r.d2.ok, 'two distance mates hold');
ok(dofOf(w, w.doc, pr.id) === 0, 'three planes pinned: fully defined (got ' + dofOf(w, w.doc, pr.id) + ')');
let D = dofMap(w, w.doc, r); ok(D[pr.id].dof === 0 && D[base.id].fixed && !D[pr.id].over, 'dofMap reports fully defined and fixed');

// a can on a rotary plate: concentric leaves 2, + coincident leaves 1 (spin about its axis)
const w2 = new World(new THREE.Scene()); const rt = newItem('rotary'); rt.fixed = 1; const can = newItem('product', { p: { shape: 'cyl', L: 80, H: 120 } }); can.pos = [300, -200, 500]; can.rot = [20, 0, 0];
w2.doc = { items: [rt, can], mates: [] }; w2.rebuild();
const plate = w2.rt.get(rt.id).own.find(m => m.userData.grp === 'plate'), pi = w2.rt.get(rt.id).own.indexOf(plate);
w2.doc.mates.push({ id: 'c', t: 'conc', s: 1, a: { id: can.id, mi: 0, k: 'axis', n: [0, 1, 0] }, b: { id: rt.id, mi: pi, k: 'axis', n: [0, 1, 0] } });
solveMates(w2, w2.doc); ok(dofOf(w2, w2.doc, can.id) === 2, 'concentric leaves 2 free (got ' + dofOf(w2, w2.doc, can.id) + ')');
w2.doc.mates.push({ id: 'd', t: 'coin', s: -1, a: down(can.id), b: { ...up(rt.id), grp: 'plate' } });
solveMates(w2, w2.doc); ok(dofOf(w2, w2.doc, can.id) === 1, 'concentric + coincident leaves 1 free (got ' + dofOf(w2, w2.doc, can.id) + ')');

// lock: fully defined, and follows the floating part it is locked to
const w3 = new World(new THREE.Scene()); const ax = newItem('linear'); const cam = newItem('camera'); cam.pos = [0, 300, 900];
w3.doc = { items: [ax, cam], mates: [{ id: 'L', t: 'lock', s: 1, a: face(cam.id, [0, 0, 1]), b: { ...up(ax.id), grp: 'car' } }] }; w3.rebuild();
w3.doc.mates[0].rel = lockRel(w3, w3.doc.mates[0]);
ok(dofOf(w3, w3.doc, cam.id) === 0, 'lock: fully defined');
ok(dofOf(w3, w3.doc, ax.id) === 6, 'the part it is locked onto stays free (only the first selection moves)');
// drag the axis: the camera comes along and the lock still holds without the solver moving the axis back
let cap = captureFollow(w3, w3.doc, ax.id);
ok(cap.length === 1 && cap[0].id === cam.id, 'camera follows the axis being dragged');
const ga = w3.rt.get(ax.id).g, c0 = w3.rt.get(cam.id).g.getWorldPosition(new V());
ga.position.set(500, 200, 0); ga.rotation.z = Math.PI / 2; ga.updateMatrixWorld(true); w3.readBack(ax, true);
applyFollow(w3, cap); r = solveMates(w3, w3.doc);
const c1 = w3.rt.get(cam.id).g.getWorldPosition(new V());
ok(r.L.ok && Math.abs(ax.pos[0] - 500) < 0.01 && Math.abs(ax.pos[1] - 200) < 0.01, 'axis stays where it was dragged ' + ax.pos);
ok(Math.abs(c1.x - (500 - 300)) < 0.5 && Math.abs(c1.y - 200) < 0.5 && Math.abs(c1.z - c0.z) < 0.5, 'camera moved and turned with the axis ' + c1.toArray().map(x => x.toFixed(1)));
// the lock follows the carriage during the simulation too
ax.fixed = 1; w3.rebuild(); solveMates(w3, w3.doc); const capRun = captureFollow(w3, w3.doc, null);
ok(capRun.length === 1 && capRun[0].node === w3.rt.get(ax.id).mov.car, 'follows the carriage, not the axis body');
const car = w3.rt.get(ax.id).mov.car, relX = () => { w3.root.updateMatrixWorld(true); return w3.rt.get(cam.id).g.getWorldPosition(new V()).sub(car.getWorldPosition(new V())); };
const d0 = relX(), x0 = car.getWorldPosition(new V());
for (let k = 0; k < 60; k++) { w3.step(1 / 60); w3.root.updateMatrixWorld(true); applyFollow(w3, capRun); }
const d1 = relX(), x1 = car.getWorldPosition(new V());
ok(x1.distanceTo(x0) > 50 && d1.distanceTo(d0) < 0.01, 'camera rides the moving carriage ' + x0.toArray().map(Math.round) + ' -> ' + x1.toArray().map(Math.round));
// partly constrained: does not follow
const w4 = new World(new THREE.Scene()); const b4 = newItem('base'); const p4 = newItem('product'); p4.pos = [0, 0, 700];
w4.doc = { items: [b4, p4], mates: [{ id: 'c', t: 'coin', s: -1, a: down(p4.id), b: { ...up(b4.id), grp: 'top' } }] }; w4.rebuild(); solveMates(w4, w4.doc);
ok(captureFollow(w4, w4.doc, b4.id).length === 0, 'an under defined component does not follow');
// fully defined against two separate parts: follows neither
const w5 = new World(new THREE.Scene()); const A5 = newItem('base'); const B5 = newItem('base'); B5.pos = [2000, 0, 0]; const P5 = newItem('product'); P5.pos = [500, 0, 900];
w5.doc = { items: [A5, B5, P5], mates: [] }; w5.rebuild();
w5.doc.mates.push({ id: 'k', t: 'lock', s: 1, a: face(P5.id, [0, 0, 1]), b: { ...up(A5.id), grp: 'top' } }); w5.doc.mates[0].rel = lockRel(w5, w5.doc.mates[0]);
w5.doc.mates.push({ id: 'q', t: 'para', s: 1, a: face(P5.id, [1, 0, 0]), b: { id: B5.id, mi: 0, k: 'plane', n: [1, 0, 0] } });
solveMates(w5, w5.doc);
ok(dofOf(w5, w5.doc, P5.id) === 0 && captureFollow(w5, w5.doc, A5.id).length === 0, 'mated to two separate parts: stays put');
// moving the part itself does not make it a follower
ok(captureFollow(w3, w3.doc, cam.id).every(c => c.id !== cam.id), 'the part being dragged never follows');
