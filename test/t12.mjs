// Sketch inference while drawing (src/viewport/sketch-infer.js): snapping to end points, centers,
// midpoints, quadrants, intersections, curves and dotted inference lines, the relations each snap adds,
// line direction (horizontal, vertical, perpendicular, tangent), and the Midpoint relation in the solver.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as K from '../src/cad/sketch.js';
import { gcsInit, solve } from '../src/cad/gcs.js';
import { infer, lineDir, startEnt, snapPoints } from '../src/viewport/sketch-infer.js';
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
const nearP = (p, q, e = 1e-6) => near(p[0], q[0], e) && near(p[1], q[1], e);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
await gcsInit(fs.readFileSync(path.join(root, 'node_modules/@salusoft89/planegcs/dist/planegcs_dist/planegcs.wasm')));

// a horizontal line from (10,10) to (110,10), a circle at (200,50) R 30, and a vertical line crossing the first
const sk = K.newSketch();
const L = K.addLine(sk, [10, 10], [110, 10]);
const C = K.addCircle(sk, [200, 50], 30);
const V = K.addLine(sk, [60, -40], [60, 80]);
const px = 0.5; // half a millimetre per screen pixel
let s = infer(sk, [110.8, 10.6], px);
ok(s.kind === 'end' && s.ref === L.id + '.b' && nearP(s.p, [110, 10]) && s.rels[0][0] === 'coincident', 'near a line end the pointer snaps onto it and would add Coincident');
const L2 = K.addLine(sk, [0, 100], [80, 100]);
s = infer(sk, [41.5, 101], px);
ok(s.kind === 'mid' && nearP(s.p, [40, 100]) && s.rels[0][0] === 'midpoint' && s.rels[0][1][1] === L2.id, 'near the middle of a line the pointer snaps to its midpoint and would add Midpoint');
s = infer(sk, [201, 81.5], px);
ok(s.kind === 'quad' && nearP(s.p, [200, 80]) && s.rels.some(r => r[0] === 'vertical' && r[1][1] === C.id + '.c'), 'the top of a circle is a quadrant snap: on the circle and straight above its center');
s = infer(sk, [199, 51], px);
ok(s.kind === 'cen' && s.ref === C.id + '.c', 'the middle of a circle snaps to its center');
s = infer(sk, [61, 11.5], px);
ok(s.kind === 'int' && nearP(s.p, [60, 10]) && s.rels.length === 2 && s.rels.every(r => r[0] === 'coincident'), 'where two lines cross the pointer snaps to the intersection and puts the point on both');
s = infer(sk, [90, 12], px);
ok(s.kind === 'on' && s.ref === L.id && near(s.p[1], 10), 'close to a line elsewhere the point goes onto the line (On Entity)');
s = infer(sk, [150, 151.5], px, { grid: 0 });
ok(s.kind === null && nearP(s.p, [150, 151.5]), 'far from everything the point stays where the pointer is');
s = infer(sk, [110.9, 160], px, { grid: 0 });
ok(s.kind === 'align' && near(s.p[0], 110) && s.guides.length === 1 && nearP(s.guides[0][0], [110, 10]), 'straight above a line end a dotted inference line lines the point up with it');
s = infer(sk, [160, 80.8], px, { grid: 0 });
ok(s.kind === 'align' && near(s.p[1], 80) && nearP(s.guides[0][0], [60, 80]), 'level with a line end the point lines up with it sideways');
s = infer(sk, [110.9, 160], px, { grid: 0, free: true });
ok(s.kind === null && near(s.p[0], 110.9), 'with Shift held there are no inference lines');
s = infer(sk, [150.4, 150.3], px, { grid: 1 });
ok(nearP(s.p, [150, 150]), 'with Snap on, a free point lands on the 1 mm grid');
s = infer(sk, [110.8, 10.6], px, { skip: [L.id] });
ok(s.kind !== 'end' || s.ref !== L.id + '.b', 'the line being drawn is left out of its own snaps');
ok(snapPoints(sk).filter(c => c.kind === 'int').length === 1, 'one crossing in the sketch gives one intersection snap');

// line direction
let d = lineDir([0, 0], [50, 1.5]);
ok(d.rel && d.rel[0] === 'horizontal' && nearP(d.b, [50, 0]), 'a line within 3° of level snaps level and would be Horizontal');
d = lineDir([0, 0], [1.2, 40]);
ok(d.rel && d.rel[0] === 'vertical' && nearP(d.b, [0, 40]), 'a line within 3° of upright snaps upright and would be Vertical');
d = lineDir([0, 0], [30, 20]);
ok(!d.rel && nearP(d.b, [30, 20]), 'a slanted line keeps its direction');
const sl = K.addLine(sk, [300, 0], [340, 30]);
d = lineDir([340, 30], [340 - 30 + 1, 30 + 40], startEnt(sk, sl.id + '.b'));
ok(d.rel && d.rel[0] === 'perpendicular' && d.rel[1][1] === sl.id && near(K.dot(K.sub(d.b, [340, 30]), [40, 30]), 0, 1e-6), 'from the end of a slanted line, a nearly square line snaps Perpendicular to it');
const ar = K.addArc(sk, [0, -200], 50, 0, Math.PI / 2); // ends at (50,-200) and (0,-150)
d = lineDir([0, -150], [-60, -148], startEnt(sk, ar.id + '.e'));
ok(d.rel && d.rel[0] === 'horizontal', 'from the top of an arc a level line is Horizontal first');
const ar2 = K.addArc(sk, [0, -400], 50, 0, Math.PI / 4), e2 = K.polar([0, -400], 50, Math.PI / 4);
const tdir = [-Math.SQRT1_2, Math.SQRT1_2];
d = lineDir(e2, K.add(e2, K.add(K.mul(tdir, 60), [1, 0.5])), startEnt(sk, ar2.id + '.e'));
ok(d.rel && d.rel[0] === 'tangent' && d.rel[1][1] === ar2.id && near(K.cross(K.sub(d.b, e2), tdir), 0, 1e-6), 'from the end of an arc, a line close to its tangent snaps Tangent to it');
ok(startEnt(sk, 'O') === null && startEnt(sk, C.id + '.c') === null, 'a line starting at the origin or a center has no perpendicular or tangent inference');

// the Midpoint relation holds in the solver
const m = K.newSketch();
const A = K.addLine(m, [0, 0], [100, 20]), Q = K.addPoint(m, [30, 40]);
K.constrain(m, 'midpoint', [Q.id + '.p', A.id]);
let r = solve(m);
ok(r.ok && nearP(Q.p, K.mul(K.add(A.a, A.b), 0.5), 1e-6), 'Midpoint moves the point to the middle of the line');
ok(r.dof === 4, 'Midpoint removes the point\'s 2 degrees of freedom (4 left: the line)');
ok(K.applicable(m, [Q.id + '.p', A.id]).includes('midpoint') && K.CON_NAMES.midpoint === 'Midpoint', 'Add Relations offers Midpoint for a point and a line');
K.constrain(m, 'distance', [A.id], 60); r = solve(m);
ok(r.ok && near(K.dist(A.a, A.b), 60, 1e-6) && nearP(Q.p, K.mul(K.add(A.a, A.b), 0.5), 1e-6), 'the point stays at the middle when the line changes length');
