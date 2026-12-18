// Component Designer core: sketches and Cut-Extrude depth, DOF of mated parts, drivers and
// the Mechanism, and a designed component built inside a line.
import * as THREE from 'three';
import { World } from '../src/simulation/world.js';
import { newItem, fixItem, fixDef } from '../src/equipment/catalog.js';
import { partMeshes, partFeat, PART_PRESETS, fixPart, profiles } from '../src/equipment/sketch.js';
import { partDof, dofAll } from '../src/mates/dof-free.js';
import { featFromHit } from '../src/mates/features.js';
import { solveMates } from '../src/mates/solver.js';
import { Mechanism, driverValue, newDriver, fixDrivers, refParts } from '../src/simulation/mechanism.js';
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const V = (...a) => new THREE.Vector3(...a);

// sketches: a circle inside a rectangle is a hole
const pr = profiles([{ t: 'rect', x: 0, y: 0, w: 100, h: 100, r: 0 }, { t: 'circle', x: 0, y: 0, d: 20 }]);
ok(pr.length === 1 && pr[0].holes.length === 1, 'circle inside rectangle is a hole');
for (const p of PART_PRESETS) ok(partMeshes(fixPart(p.part)).length >= 1, 'part template ' + p.id);

// Cut-Extrude: blind depth and through all
const cutPart = d => ({ feats: [{ t: 'extrude', sk: { pl: 'XY', off: 0, ents: [{ t: 'rect', x: 0, y: 0, w: 100, h: 100, r: 0 }] }, d: 50, dir: 'fwd' },
  { t: 'cut', sk: { pl: 'XY', off: 50, ents: [{ t: 'circle', x: 0, y: 0, d: 30 }] }, ...d }] });
const hits = part => { const ms = partMeshes(fixPart(part)); const mesh = new THREE.Mesh(ms[0].geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const rc = new THREE.Raycaster(V(0, 0, 200), V(0, 0, -1)); return rc.intersectObject(mesh).map(h => +h.point.z.toFixed(2)); };
let h = hits(cutPart({ end: 'blind', d: 20, dir: 'fwd' }));
ok(h[0] === 30, 'blind cut 20 mm deep leaves its floor at z=30: ' + h);
h = hits(cutPart({ end: 'blind', d: 35, dir: 'fwd' }));
ok(h[0] === 15, 'blind cut depth follows the value: ' + h);
h = hits(cutPart({ end: 'thru', dir: 'fwd' }));
ok(h.length === 0, 'through all cut goes right through: ' + h);
const fx = fixPart(cutPart({ end: 'nope', d: -5 }));
ok(fx.feats[1].end === 'blind' && fx.feats[1].d === 0.1, 'bad cut end condition and depth are cleaned');

// a part's round face is an axis feature, a flat face a plane with its own point
const ms = partMeshes(PART_PRESETS.find(p => p.id === 'pDisc').part);
let f = partFeat(ms[0].pf, V(15, 0, 10), V(-1, 0, 0));
ok(f && f.k === 'axis' && f.p[0] === 0 && f.n[2] === 1, 'bore face picks the bore axis');
f = partFeat(ms[0].pf, V(50, 20, 20), V(0, 0, 1));
ok(f && f.k === 'plane' && f.p[2] === 20, 'top face picks a plane through the hit');

// rail (fixed) and a carriage mated on top and on one side: one free motion, along X
const W = new World();
const rail = newItem('part', { part: PART_PRESETS.find(p => p.id === 'pRail').part }); rail.fixed = 1; rail.name = 'Rail';
const car = newItem('part', { part: { feats: [{ t: 'extrude', sk: { pl: 'XY', off: 0, ents: [{ t: 'rect', x: 0, y: 0, w: 100, h: 40, r: 0 }] }, d: 40, dir: 'fwd' }] } });
car.pos = [37, 5, 80]; car.rot = [0, 0, 7];
W.doc = { items: [rail, car], mates: [], drivers: [] }; W.rebuild();
const doc = W.doc;
ok(partDof(W, doc, car.id).n === 6, 'unmated part has 6 DOF');
ok(partDof(W, doc, rail.id).fixed, 'fixed part has no DOF');
// pick faces by raycasting like the viewport does
W.root.updateMatrixWorld(true);
const pick = (o, d) => { const rc = new THREE.Raycaster(o, d.normalize()); const hh = rc.intersectObjects(W.root.children, true)[0]; return hh && featFromHit(W, hh); };
const railTop = pick(V(200, 0, 500), V(0, 0, -1)), carBot = pick(V(37, 5, 500), V(0, 0, -1));
ok(railTop && railTop.k === 'plane' && railTop.id === rail.id && carBot && carBot.id === car.id && carBot.p[2] === 40, 'faces picked on both parts');
carBot.n = [0, 0, -1]; carBot.p = [0, 0, 0]; // the carriage's bottom face
doc.mates.push({ id: 'm1', t: 'coin', a: carBot, b: railTop, s: -1 });
solveMates(W, doc);
const railSide = pick(V(-200, -500, 15), V(0, 1, 0)); W.root.updateMatrixWorld(true);
const cw = new THREE.Vector3(); W.rt.get(car.id).g.getWorldPosition(cw);
const carSide = pick(V(cw.x, -500, cw.z + 20), V(0, 1, 0));
ok(railSide && carSide && carSide.id === car.id, 'side faces picked');
doc.mates.push({ id: 'm2', t: 'coin', a: carSide, b: railSide, s: 1 });
const res = solveMates(W, doc);
ok(Object.values(res).every(r => r.ok), 'mates solve');
let dof = partDof(W, doc, car.id);
ok(dof.n === 1 && dof.free[0].k === 'lin' && Math.abs(Math.abs(dof.free[0].axis[0]) - 1) < 1e-6, 'carriage keeps one DOF, along X: ' + dof.free.map(x => x.label));
ok(Object.keys(dofAll(W, doc)).length === 2, 'DOF of every part');

// a driver on that DOF moves the carriage between its limits, and the mates still hold
const d = newDriver(car.id, 'lin', dof.free[0].axis, dof.free[0].pt, { mode: 'recip', A: -100, B: 150, v: 100, acc: 400, dA: 0, dB: 0 });
ok(driverValue(d, 0) === -100 && Math.abs(driverValue(d, 20) - 150) < 1e-6 || driverValue(d, 2.5) > -100, 'driver value starts at limit A');
let mn = 1e9, mx = -1e9; for (let t = 0; t < 12; t += 0.05) { const x = driverValue(d, t); mn = Math.min(mn, x); mx = Math.max(mx, x); }
ok(Math.abs(mn + 100) < 1e-6 && Math.abs(mx - 150) < 1e-6, 'driver stays within its travel limits');
doc.drivers.push(d);
const x0 = car.pos[0], g = W.rt.get(car.id).g;
W.step(1 / 60); const z0 = g.position.z;
for (let k = 0; k < 120; k++) W.step(1 / 60);
const sx = new THREE.Vector3(); g.getWorldPosition(sx);
ok(Math.abs(sx.x - (x0 + driverValue(d, W.t) * Math.sign(d.ax[0]))) < 0.5, 'carriage follows the driver: ' + sx.x.toFixed(1));
ok(Math.abs(g.position.z - z0) < 0.05, 'carriage stays on the rail');
W.resetSim(); W.pose(); g.getWorldPosition(sx);
ok(Math.abs(sx.x - x0) < 0.01, 'reset puts the carriage back where it was mated');

// stacked motion: a pin turning on the carriage rides with it
const pin = newItem('part', { part: PART_PRESETS.find(p => p.id === 'pCyl').part }); pin.pos = [x0, car.pos[1], car.pos[2] + 40];
doc.items.push(pin); W.rebuild();
const ref = refParts(doc); ok(ref.ref.get(car.id) === rail.id, 'carriage moves relative to the rail');
doc.mates.push({ id: 'm3', t: 'lock', a: { id: pin.id, mi: 0, k: 'plane', n: [0, 0, -1], p: [0, 0, 0] }, b: { id: car.id, mi: 0, k: 'plane', n: [0, 0, 1], p: [0, 0, 40] } });
W.root.updateMatrixWorld(true);
const { lockRel } = await import('../src/mates/solver.js'); doc.mates[2].rel = lockRel(W, doc.mates[2]);
ok(refParts(doc).ref.get(pin.id) === car.id, 'pin rides on the carriage');
W.resetSim(); for (let k = 0; k < 90; k++) W.step(1 / 60);
const pp = new THREE.Vector3(), cp = new THREE.Vector3(); W.rt.get(pin.id).g.getWorldPosition(pp); W.rt.get(car.id).g.getWorldPosition(cp);
ok(Math.abs(pp.x - cp.x) < 0.5, 'locked pin moves with the driven carriage');
W.resetSim(); W.rebuild();

// drivers and definitions are cleaned
ok(fixDrivers([{ part: 'x', k: 'lin', ax: [1, 0, 0], pt: [0, 0, 0] }, { part: car.id, k: 'bad' }, { part: car.id, k: 'rot', ax: [0, 0, 1], pt: [0, 0, 0], mode: 'zz', v: -3 }], new Set([car.id])).length === 1, 'bad drivers dropped');
const def = fixDef(JSON.parse(JSON.stringify(doc)));
ok(def.items.length === 3 && def.mates.length === 3 && def.drivers.length === 1 && def.mates[0].a.p.length === 3, 'definition keeps parts, mates with points and drivers');

// the component in a line: built in a World of its own, each part is a mount, motion runs with the line
const L = new World(); const comp = newItem('custom', { def, name: 'Slide' }); comp.pos = [1000, 0, 700];
const box = newItem('product'); box.parent = { id: comp.id, mount: 'p:' + car.id }; box.pos = [0, 0, 40];
L.doc = { items: [comp, box], mates: [] }; L.rebuild();
ok(L.rt.get(comp.id).own.length === 3, 'component meshes pickable');
ok(box.parent.mount === 'p:' + car.id, 'product rides on the carriage part');
const bp0 = new THREE.Vector3(); L.rt.get(box.id).g.getWorldPosition(bp0);
for (let k = 0; k < 120; k++) L.step(1 / 60);
const bp1 = new THREE.Vector3(); L.rt.get(box.id).g.getWorldPosition(bp1);
ok(Math.abs(bp1.x - bp0.x) > 20 && Math.abs(bp1.z - bp0.z) < 0.1, 'product moves with the component carriage: ' + (bp1.x - bp0.x).toFixed(1));
const fi = fixItem(JSON.parse(JSON.stringify(comp)));
ok(fi.def.items.length === 3 && fi.def.drivers.length === 1, 'component survives save and load');
const W2 = new World(); W2.doc = { items: [fixItem({ type: 'part', id: 'q', part: { feats: [{ t: 'zzz' }] } })] }; W2.rebuild();
ok(W2.rt.get('q').own.length === 1, 'broken part falls back to the default block');
