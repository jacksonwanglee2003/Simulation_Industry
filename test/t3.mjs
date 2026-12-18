import * as THREE from 'three';
import { World } from '../src/simulation/world.js';
import { newItem } from '../src/equipment/catalog.js';
import { solveMates, fixMates, measure } from '../src/mates/solver.js';
import { featWorld } from '../src/mates/features.js';
import { mover } from '../src/mates/geometry.js';
import { couplerRef } from '../src/mates/advanced.js';
import { couplerSync, couplerStep } from '../src/mates/coupler.js';
import { slotProblem } from '../src/mates/types.js';
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1; } else console.log('ok', m); };
const V = THREE.Vector3, wp = (w, id) => w.rt.get(id).g.getWorldPosition(new V()), f3 = v => v.toArray().map(x => x.toFixed(2)).join(',');
const PX = { mi: 0, k: 'plane', n: [1, 0, 0] }, NX = { mi: 0, k: 'plane', n: [-1, 0, 0] }, PY = { mi: 0, k: 'plane', n: [0, 1, 0] }, NY = { mi: 0, k: 'plane', n: [0, -1, 0] }, PZ = { mi: 0, k: 'plane', n: [0, 0, 1] };

// Profile Center: product bottom centred on a base top
{
  const w = new World(new THREE.Scene()); const b = newItem('base', { p: { L: 600, W: 400, H: 700 } }); b.fixed = 1; b.pos = [100, 50, 0];
  const p = newItem('product'); p.pos = [380, -120, 1000]; p.rot = [12, -5, 40];
  w.doc = { items: [b, p], mates: [{ id: 'pc', t: 'profile', s: -1, v: 0, a: { id: p.id, auto: 'down' }, b: { id: b.id, auto: 'up', grp: 'top' } }] }; w.rebuild();
  const r = solveMates(w, w.doc), v = wp(w, p.id);
  ok(r.pc.ok && Math.abs(v.x - 100) < 0.2 && Math.abs(v.y - 50) < 0.2 && Math.abs(v.z - 700) < 0.2, 'profile center puts product in the middle of the top ' + f3(v));
  w.doc.mates[0].v = 25; w.rebuild(); solveMates(w, w.doc); ok(Math.abs(wp(w, p.id).z - 725) < 0.2, 'profile center offset 25');
}
// Symmetric: mirror a face about a post face
{
  const w = new World(new THREE.Scene()); const post = newItem('post', { p: { S: 60, H: 1000 } }); post.fixed = 1;
  const p1 = newItem('product'); p1.fixed = 1; p1.pos = [500, 0, 0]; const p2 = newItem('product'); p2.pos = [-200, 80, 50]; p2.rot = [0, 0, 30];
  const pm = w => w.rt.get(post.id).own.findIndex(m => m.userData.grp === 'top' && m.geometry.parameters.depth > 500);
  w.doc = { items: [post, p1, p2], mates: [] }; w.rebuild();
  const mi = pm(w);
  w.doc.mates.push({ id: 's', t: 'sym', s: 1, a: { id: p2.id, ...PX }, b: { id: p1.id, ...NX }, c: { id: post.id, mi, k: 'plane', n: [1, 0, 0] } });
  ok(mover(w, w.doc.mates[0]) === 'a', 'symmetric moves the first entity');
  const r = solveMates(w, w.doc), v = wp(w, p2.id), n = featWorld(w, w.doc.mates[0].a).n;
  ok(r.s.ok && Math.abs(v.x - (-440)) < 0.3 && n.x > 0.999, 'symmetric mirrors about x=30: x=' + v.x.toFixed(2) + ' n=' + f3(n));
  ok(slotProblem('sym', 'c', { id: post.id, mi: 0, k: 'axis', n: [0, 1, 0] }, { a: 1, b: 1 }, f => f.k) !== '', 'symmetry plane must be a face');
}
// Width: tab centred between two faces
{
  const w = new World(new THREE.Scene()); const b = newItem('base', { p: { L: 600, W: 400, H: 700 } }); b.fixed = 1; b.pos = [0, 30, 0];
  const p = newItem('product'); p.pos = [120, 150, 700]; p.rot = [0, 0, 8];
  w.doc = { items: [b, p], mates: [] }; w.rebuild();
  const top = w.rt.get(b.id).own.findIndex(m => m.userData.grp === 'top' && m.geometry.parameters.width === 600);
  w.doc.mates.push({ id: 'wd', t: 'width', s: 1, a: { id: b.id, mi: top, k: 'plane', n: [0, 1, 0] }, b: { id: b.id, mi: top, k: 'plane', n: [0, -1, 0] }, c: { id: p.id, ...PY }, d: { id: p.id, ...NY } });
  ok(mover(w, w.doc.mates[0]) === 'a', 'width moves the tab');
  const r = solveMates(w, w.doc), v = wp(w, p.id);
  ok(r.wd.ok && Math.abs(v.y - 30) < 0.2 && Math.abs(v.x - 120) < 1 && Math.abs(p.rot[2]) < 0.05, 'width centres tab y=' + v.y.toFixed(2) + ' x=' + v.x.toFixed(2) + ' yaw=' + p.rot[2]);
  ok(slotProblem('width', 'd', { id: b.id, ...NY }, { a: { id: b.id }, b: { id: b.id }, c: { id: p.id } }, f => f.k) !== '', 'tab selections stay on one component');
}
// Limit Distance and Limit Angle
{
  const w = new World(new THREE.Scene()); const cv = newItem('conveyor'); cv.fixed = 1; const p = newItem('product'); p.pos = [0, 0, 1100];
  const m = { id: 'L', t: 'limdist', s: -1, v: 0, v2: 100, a: { id: p.id, auto: 'down' }, b: { id: cv.id, auto: 'up', grp: 'belt' } };
  w.doc = { items: [cv, p], mates: [m] }; w.rebuild();
  ok(Math.abs(measure(w, m).mm - (1100 - cv.p.H)) < 0.01, 'measure gives the gap');
  let r = solveMates(w, w.doc); ok(r.L.ok && Math.abs(wp(w, p.id).z - (cv.p.H + 100)) < 0.2, 'limit distance clamps to max');
  m.v2 = 500; p.pos = [0, 0, cv.p.H + 300]; w.rebuild(); r = solveMates(w, w.doc); ok(r.L.ok && Math.abs(wp(w, p.id).z - (cv.p.H + 300)) < 0.01, 'inside the range nothing moves');
  m.v = 50; m.v2 = 500; p.pos = [0, 0, cv.p.H + 10]; w.rebuild(); r = solveMates(w, w.doc); ok(r.L.ok && Math.abs(wp(w, p.id).z - (cv.p.H + 50)) < 0.2, 'limit distance clamps to min');
  const w2 = new World(new THREE.Scene()); const b = newItem('base'); b.fixed = 1; const q = newItem('product'); q.pos = [0, 0, 1200]; q.rot = [40, 0, 0];
  const la = { id: 'A', t: 'limang', s: 1, v: 0, v2: 30, a: { id: q.id, ...PZ }, b: { id: b.id, auto: 'up', grp: 'top' } };
  w2.doc = { items: [b, q], mates: [la] }; w2.rebuild(); r = solveMates(w2, w2.doc);
  const ang = Math.acos(featWorld(w2, la.a).n.z) * 180 / Math.PI;
  ok(r.A.ok && Math.abs(ang - 30) < 0.2, 'limit angle clamps 40° to 30° got ' + ang.toFixed(2));
  q.rot = [20, 0, 0]; w2.rebuild(); r = solveMates(w2, w2.doc); ok(r.A.ok && Math.abs(q.rot[0] - 20) < 0.01, 'limit angle leaves 20° alone');
}
// Linear/Linear Coupler: product rises 0.5 mm per mm the carriage travels
{
  const w = new World(new THREE.Scene()); const ax = newItem('linear', { p: { A: -200, B: 200, v: 200, acc: 2000, delay: 0, dA: 0, dB: 0, mode: 'recip' } }); ax.fixed = 1;
  const p = newItem('product'); p.pos = [0, 400, 0];
  w.doc = { items: [ax, p], mates: [] }; w.rebuild();
  const car = w.rt.get(ax.id).own.findIndex(m => m.userData.grp === 'car');
  const m = { id: 'cp', t: 'coupler', s: 1, v: 0.5, a: { id: p.id, ...PZ }, b: { id: ax.id, mi: car, k: 'plane', n: [1, 0, 0] } };
  w.doc.mates.push(m); m.ref = couplerRef(w, m);
  const x0 = featWorld(w, m.b).p.x, z0 = wp(w, p.id).z;
  let r = solveMates(w, w.doc); ok(r.cp.ok && Math.abs(wp(w, p.id).z - z0) < 0.01, 'coupler holds at start');
  couplerSync(w, w.doc); let worst = 0;
  for (let k = 0; k < 90; k++) { w.step(1 / 60); couplerStep(w, w.doc); const dx = featWorld(w, m.b).p.x - x0, dz = wp(w, p.id).z - z0; worst = Math.max(worst, Math.abs(dz - 0.5 * dx)); }
  const dx = featWorld(w, m.b).p.x - x0;
  ok(Math.abs(dx) > 50 && worst < 0.05, 'coupler follows the carriage during the run, travel ' + dx.toFixed(1) + ' worst error ' + worst.toFixed(4));
  // edit mode: drag the product, the solver puts it back on the ratio line, sideways is free
  p.pos = [80, 400, 300]; w.t = 0; w.rebuild(); r = solveMates(w, w.doc); const v = wp(w, p.id);
  ok(r.cp.ok && Math.abs(v.z - z0) < 0.05 && Math.abs(v.x - 80) < 0.01, 'coupler only holds its own direction ' + f3(v));
}
// fixMates keeps advanced data
{
  const ids = new Set(['p', 'q', 'r']);
  const out = fixMates([
    { id: 'w', t: 'width', a: { id: 'p', mi: 0, k: 'plane', n: [0, 1, 0] }, b: { id: 'p', mi: 0, k: 'plane', n: [0, -1, 0] }, c: { id: 'q', mi: 0, k: 'plane', n: [0, 1, 0] }, d: { id: 'q', mi: 0, k: 'plane', n: [0, -1, 0] } },
    { id: 'c', t: 'coupler', v: 2, s: -1, ref: Array(12).fill(1), a: { id: 'p', auto: 'up' }, b: { id: 'q', auto: 'up' } },
    { id: 'l', t: 'limdist', v: 5, v2: 50, a: { id: 'p', auto: 'up' }, b: { id: 'q', auto: 'down' } },
    { id: 's', t: 'sym', a: { id: 'p', auto: 'up' }, b: { id: 'q', auto: 'up' } },
    { id: 'x', t: 'path', a: { id: 'p', auto: 'up' }, b: { id: 'q', auto: 'up' } },
  ], ids);
  ok(out.length === 3 && out[0].d.id === 'q' && out[1].ref.length === 12 && out[1].v === 2 && out[1].s === -1 && out[2].v2 === 50, 'fixMates keeps width, coupler and limit, drops broken symmetric and path ' + out.map(m => m.t));
}
