// Parts of the old Component Designer as Part environment features on the OpenCascade kernel: every
// part template and both bundled library components keep their shape (volume and size against the old
// three.js meshes) and the faces their mates were made on.
import fs from 'fs';
import * as THREE from 'three';
import { kernel } from './lib/kernel.mjs';
import { legacyFeats } from '../src/cad/legacy.js';
import { makeOps } from '../src/cad/ops.js';
import { PART_PRESETS, fixPart, partMeshes } from '../src/equipment/sketch.js';

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok', m); };
const k = await kernel(), O = makeOps(k);

// signed volume and bounding box of the old three.js meshes of a part
function oldShape(part) {
  let v = 0; const box = new THREE.Box3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (const m of partMeshes(part)) {
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry, p = g.attributes.position;
    for (let i = 0; i < p.count; i += 3) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2); v += a.dot(b.clone().cross(c)) / 6; }
    g.computeBoundingBox(); box.union(g.boundingBox);
  }
  return { v: Math.abs(v), box: [box.min.toArray(), box.max.toArray()] };
}
const newShape = (name, part) => {
  const r = O.srcBodies({ src: { kind: 'part', name, feats: legacyFeats(fixPart(part)) } });
  return { v: r.bodies.reduce((s, x) => s + x.volume, 0), box: r.bodies[0].bbox, bodies: r.bodies };
};
const closeBox = (A, B, e) => [0, 1].every(j => [0, 1, 2].every(i => Math.abs(A[j][i] - B[j][i]) <= e));

for (const t of PART_PRESETS) {
  const o = oldShape(t.part); let n;
  try { n = newShape(t.name, t.part); } catch (e) { ok(false, `${t.name}: ${e.message}`); continue; }
  const dv = Math.abs(n.v - o.v) / o.v, size = Math.hypot(...[0, 1, 2].map(i => o.box[1][i] - o.box[0][i]));
  ok(dv < 0.01 && closeBox(n.box, o.box, size * 0.004 + 0.2), `${t.name} keeps its shape: volume ${n.v.toFixed(0)} against ${o.v.toFixed(0)} mm³ (${(dv * 100).toFixed(2)} %), same size and place`);
}
// exact volumes where the old mesh was only an approximation
const vol = (p) => newShape('p', p).v, near = (a, b) => Math.abs(a - b) <= 1e-4 * Math.abs(b);
ok(near(vol(PART_PRESETS.find(p => p.id === 'pCyl').part), Math.PI * 50 * 50 * 120), 'a circle becomes a true cylinder: π·50²·120');
ok(near(vol(PART_PRESETS.find(p => p.id === 'pShaft').part), Math.PI * (20 * 20 * 120 + 12.5 * 12.5 * 80)), 'the revolved shaft is two true cylinders');
ok(near(vol(PART_PRESETS.find(p => p.id === 'pPlate').part), (300 * 200 - (4 - Math.PI) * 100 - 4 * Math.PI * 36) * 15), 'rounded corners and holes are exact arcs and circles');
const pk = vol(PART_PRESETS.find(p => p.id === 'pPocket').part);
ok(near(pk, 200 * 120 * 50 - (80 * 60 - (4 - Math.PI) * 64) * 20 - Math.PI * 100 * 50), 'a blind pocket from the top face and a hole through all cut the block as before');

// reversed and mid-plane extrusions, cuts through both directions and an offset sketch plane
const sq = (pl, off) => ({ pl, off, ents: [{ t: 'rect', x: 0, y: 0, w: 20, h: 20, r: 0 }] });
const bb = (feats) => newShape('x', { feats }).box;
ok(closeBox(bb([{ t: 'extrude', sk: sq('XY', 0), d: 10, dir: 'rev' }]), [[-10, -10, -10], [10, 10, 0]], 1e-6), 'a reversed extrusion grows below its plane');
ok(closeBox(bb([{ t: 'extrude', sk: sq('XZ', 0), d: 10, dir: 'mid' }]), [[-10, -5, -10], [10, 5, 10]], 1e-6), 'a mid-plane extrusion on the Front plane is centred on it');
ok(closeBox(bb([{ t: 'extrude', sk: sq('XZ', 0), d: 10 }]), [[-10, -10, -10], [10, 0, 10]], 1e-6), 'the old Front plane looks from −Y, as before');
ok(closeBox(bb([{ t: 'extrude', sk: sq('YZ', 25), d: 5 }]), [[25, -10, -10], [30, 10, 10]], 1e-6), 'a sketch plane at an offset stays at that offset');
const thru2 = newShape('x', { feats: [{ t: 'extrude', sk: { pl: 'XY', off: 0, ents: [{ t: 'rect', x: 0, y: 0, w: 40, h: 40 }] }, d: 30, dir: 'mid' }, { t: 'cut', sk: { pl: 'XY', off: 0, ents: [{ t: 'circle', x: 0, y: 0, d: 10 }] }, end: 'thru2', d: 1 }] });
ok(near(thru2.v, (1600 - Math.PI * 25) * 30), 'Through All, both directions goes right through');
const slot = newShape('x', { feats: [{ t: 'extrude', sk: { pl: 'XY', off: 0, ents: [{ t: 'slot', x: 0, y: 0, l: 40, w: 10, a: 30 }, { t: 'ngon', x: 100, y: 0, n: 6, d: 20, a: 0 }] }, d: 2 }] });
ok(near(slot.v, (40 * 10 + Math.PI * 25 + 1.5 * Math.sqrt(3) * 100) * 2), 'slots and polygons keep their exact area');

// the library components the old designer made: same shapes, and the faces their mates were made on are still there
const lib = JSON.parse(fs.readFileSync('test/fixtures/legacy-components.json', 'utf8')); // the library as the old designer made it
const dotn = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], d3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crossLen = (a, b) => Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]);
// a face of the new solid that is the mate's face: the same plane (same side), or the same axis line
const hasFace = (bodies, f) => bodies.some(b => b.mesh.faces.some(x => x.k === f.k && (f.k === 'axis'
  ? Math.abs(Math.abs(dotn(x.n, f.n)) - 1) < 1e-6 && crossLen(d3(x.p, f.p), f.n) < 1e-6
  : dotn(x.n, f.n) > 1 - 1e-6 && Math.abs(dotn(d3(x.p, f.p), f.n)) < 1e-6)));
for (const c of lib.components) {
  for (const it of c.def.items) {
    const n = newShape(it.name, it.part), o = oldShape(it.part);
    const fs2 = c.def.mates.flatMap(m => [m.a, m.b]).filter(f => f.id === it.id);
    ok(Math.abs(n.v - o.v) / o.v < 0.01 && fs2.every(f => hasFace(n.bodies, f)), `${c.name} · ${it.name}: same shape, and the ${fs2.length} faces its mates use are on the new solid`);
  }
}
k.releaseAll && k.releaseAll();
console.log(fails ? `${fails} failed` : 'all ok');
process.exit(fails ? 1 : 0);
