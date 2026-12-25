// Measure geometry on Node (src/mates/measure-core.js, no three.js, no DOM): the closest points between
// points, segments and triangles (crossing ones at 0), the minimum distance between faces made of
// triangles, the exact answer on curved surfaces (a faceted cylinder against a parallel plane, a point, another
// cylinder; a circle and a point) and the facets' answer kept when the exact one does not apply, normal
// distances, angles (faces, edges, a face and an axis), dX/dY/dZ and the description of one entity.
import { between, closest, info } from '../src/mates/measure-core.js';
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

// a rectangle in the plane z = h, as two triangles
const rect = (x0, y0, x1, y1, h, n = 1) => ({ kind: 'plane', n: [0, 0, n], center: [(x0 + x1) / 2, (y0 + y1) / 2, h], area: (x1 - x0) * (y1 - y0),
  tris: [[[x0, y0, h], [x1, y0, h], [x1, y1, h]], [[x0, y0, h], [x1, y1, h], [x0, y1, h]]] });
// a cylinder of radius r along Z from z0 to z1 round (cx, cy), with seg facets
function cyl(cx, cy, r, z0, z1, seg = 24, off = 0) {
  const tris = [];
  for (let i = 0; i < seg; i++) {
    const a = off + 2 * Math.PI * i / seg, b = off + 2 * Math.PI * (i + 1) / seg, p = t => [cx + r * Math.cos(t), cy + r * Math.sin(t)];
    const [ax, ay] = p(a), [bx, by] = p(b);
    tris.push([[ax, ay, z0], [bx, by, z0], [bx, by, z1]], [[ax, ay, z0], [bx, by, z1], [ax, ay, z1]]);
  }
  return { kind: 'cylinder', surface: 'cylinder', n: [0, 0, 1], p: [cx, cy, z0], center: [cx, cy, (z0 + z1) / 2], r, tris, sag: r * (1 - Math.cos(Math.PI / seg)) + 1e-9, length: z1 - z0 };
}
const pt = p => ({ kind: 'vertex', center: p, pts: [p] });

// ---- primitives
let m = closest(pt([0, 0, 5]), rect(-1, -1, 1, 1, 0));
ok(near(m.d, 5) && near(m.b[2], 0), 'a point over a triangle: the perpendicular distance');
m = closest(pt([3, 0, 4]), rect(-1, -1, 1, 1, 0));
ok(near(m.d, Math.hypot(2, 4)), 'a point beside a face: to its nearest edge');
m = closest({ kind: 'line', segs: [[[0, 0, 1], [0, 0, -1]]] }, rect(-1, -1, 1, 1, 0));
ok(m.d === 0, 'a segment through a face: 0');
m = closest({ kind: 'line', segs: [[[-1, 0, 0], [1, 0, 0]]] }, { kind: 'line', segs: [[[0, -1, 3], [0, 1, 3]]] });
ok(near(m.d, 3) && near(m.a[0], 0) && near(m.b[1], 0), 'two crossed skew segments: the common perpendicular');

// ---- faces
let r = between(rect(0, 0, 100, 60, 20), rect(0, 0, 100, 60, 60, -1));
ok(r.distance === 40 && r.normal === 40 && r.angle === 0 && r.center === 40 && r.delta.join() === '0,0,40', 'two parallel faces 40 mm apart, facing each other: distance 40, normal 40, angle 0');
r = between(rect(0, 0, 100, 60, 20), rect(200, 0, 300, 60, 60));
ok(near(r.distance, Math.hypot(100, 40)) && r.normal === 40, 'parallel faces offset sideways: the minimum distance is corner to corner, the normal distance 40');
const wall = { kind: 'plane', n: [1, 0, 0], center: [0, 5, 5], tris: [[[0, 0, 0], [0, 10, 0], [0, 10, 10]], [[0, 0, 0], [0, 10, 10], [0, 0, 10]]] };
r = between(rect(0, 0, 10, 10, 0), wall);
ok(r.distance === 0 && near(r.angle, 90), 'two faces meeting at 90°: distance 0, angle 90');

// ---- curved surfaces: the exact answer
const c = cyl(50, 30, 10, 0, 20, 10, Math.PI / 10); // no facet corner faces -X
const side = { kind: 'plane', n: [-1, 0, 0], center: [0, 30, 10], tris: [[[0, 0, 0], [0, 60, 0], [0, 60, 20]], [[0, 0, 0], [0, 60, 20], [0, 0, 20]]] };
const facets = closest(side, c).d;
r = between(side, c);
ok(r.distance === 40 && facets > 40 && r.normal === 50 && r.angle === 0, `a face and a faceted cylinder parallel to it: 40 on the true surface (the facets give ${facets.toFixed(4)}), normal distance 50 to the axis, angle 0`);
r = between(pt([80, 30, 10]), c);
ok(near(r.distance, 20) && near(r.normal, 30), 'a point and a cylinder: radial distance less the radius; normal distance to the axis');
r = between(cyl(0, 0, 10, 0, 20, 16), cyl(50, 0, 15, 0, 20, 20));
ok(near(r.distance, 25) && near(r.normal, 50) && r.angle === 0, 'two parallel cylinders: centre distance less both radii (25), axes 50 apart');
const circle = { kind: 'circle', n: [0, 0, 1], p: [0, 0, 0], center: [0, 0, 0], r: 10, length: 2 * Math.PI * 10, full: true, segs: [], sag: 0.2 };
for (let i = 0; i < 32; i++) { const a = 2 * Math.PI * i / 32, b = 2 * Math.PI * (i + 1) / 32; circle.segs.push([[10 * Math.cos(a), 10 * Math.sin(a), 0], [10 * Math.cos(b), 10 * Math.sin(b), 0]]); }
r = between(circle, pt([20, 0, 10]));
ok(near(r.distance, Math.hypot(10, 10)), 'a circle and a point: the distance to the true circle');
// the exact answer only where it agrees with the facets: a cylinder whose plane lies off to one side
r = between(cyl(50, 30, 10, 0, 20, 24), { kind: 'plane', n: [-1, 0, 0], center: [0, 300, 10], tris: [[[0, 290, 0], [0, 310, 0], [0, 310, 20]], [[0, 290, 0], [0, 310, 20], [0, 290, 20]]] });
ok(r.distance > 200, `a face far to one side of the cylinder keeps the facets' answer (${r.distance}, not 40)`);

// ---- angles and normal distances with edges and axes
const lx = { kind: 'line', n: [1, 0, 0], p: [0, 0, 0], center: [5, 0, 0], start: [0, 0, 0], end: [10, 0, 0], length: 10, segs: [[[0, 0, 0], [10, 0, 0]]] };
const l45 = { kind: 'line', n: [Math.SQRT1_2, Math.SQRT1_2, 0], p: [0, 0, 5], center: [0, 0, 5], start: [0, 0, 5], end: [7, 7, 5], length: 9.9, segs: [[[0, 0, 5], [7.0710678, 7.0710678, 5]]] };
r = between(lx, l45);
ok(near(r.angle, 45) && r.normal === undefined && near(r.distance, 5), 'two edges at 45°: angle 45, no normal distance, 5 apart');
r = between(rect(-50, -50, 50, 50, 20), lx);
ok(r.angle === 0 && r.normal === 20, 'a face and an edge parallel to it: angle 0, normal distance 20');
r = between(lx, pt([5, 3, 4]));
ok(r.normal === 5 && r.angle === undefined, 'an edge and a point: the distance to its line');

// ---- one entity
ok(JSON.stringify(info(cyl(50, 30, 10, 0, 20))) === JSON.stringify({ kind: 'cylinder', surface: 'cylinder', radius: 10, diameter: 20, axis: [0, 0, 1], center: [50, 30, 10], length: 20 }), 'info of a cylinder: radius, diameter, axis, centre, length');
ok(info(lx).length === 10 && info(lx).start.join() === '0,0,0' && info(circle).diameter === 20 && info(circle).full && info(rect(0, 0, 10, 20, 0)).area === 200, 'info of an edge, a circle and a face');
