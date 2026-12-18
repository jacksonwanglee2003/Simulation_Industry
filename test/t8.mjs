// 2D sketch model and FreeCAD's PlaneGCS solver: degrees of freedom, fully defined, conflicts,
// inferred tangency, profiles for features, trim and the Add Relations list.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as K from '../src/cad/sketch.js';
import { gcsInit, solve, freeParts, entState } from '../src/cad/gcs.js';
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
await gcsInit(fs.readFileSync(path.join(root, 'node_modules/@salusoft89/planegcs/dist/planegcs_dist/planegcs.wasm')));

// a rectangle: 4 lines, 4 coincident, 2 horizontal, 2 vertical leaves 4 degrees of freedom
const sk = K.newSketch();
const L = K.addRect(sk, [1, 1], [50, 30]);
let r = solve(sk);
ok(r.ok && r.dof === 4 && r.state === 'under', 'a corner rectangle is under defined with 4 degrees of freedom (place and size)');
ok(sk.cons.filter(k => k.t === 'horizontal').length === 2 && sk.cons.filter(k => k.t === 'vertical').length === 2, 'the rectangle has two Horizontal and two Vertical relations');
const fr = freeParts(sk, r.dof);
ok(fr.size > 0 && Object.values(entState(sk, fr)).every(s => s === 'under'), 'every side of the free rectangle shows as under defined (blue)');
K.constrain(sk, 'coincident', [L[0].id + '.a', 'O']);
K.constrain(sk, 'distance', [L[0].id], 100); K.constrain(sk, 'distance', [L[1].id], 40);
r = solve(sk);
ok(r.ok && r.dof === 0 && r.state === 'full', 'a corner on the origin and two lengths make it fully defined (black)');
ok(near(L[1].a[0], 100, 1e-6) && near(L[2].a[1], 40, 1e-6) && near(L[0].a[0], 0, 1e-9), 'the solver moved the corners to (0,0), (100,0) and (100,40)');
ok(freeParts(sk, 0).size === 0, 'nothing is free in a fully defined sketch');

// a circle with only a diameter can still move its center
const C = K.addCircle(sk, [50, 20], 8); K.constrain(sk, 'diameter', [C.id], 10);
r = solve(sk); const f2 = freeParts(sk, r.dof);
ok(r.dof === 2 && near(C.r, 5) && f2.has(C.id + '.c'), 'a Ø10 circle has 2 degrees of freedom left: its center');
ok(entState(sk, f2)[C.id] === 'under' && entState(sk, f2)[L[0].id] === 'full', 'only the circle shows as under defined; the rectangle stays black');
K.constrain(sk, 'dx', ['O', C.id + '.c'], 50); K.constrain(sk, 'dy', ['O', C.id + '.c'], 20);
r = solve(sk);
ok(r.state === 'full' && near(C.c[0], 50) && near(C.c[1], 20), 'horizontal and vertical distances from the origin place the center at (50, 20)');

// a second length on the same side conflicts
const extra = K.constrain(sk, 'distance', [L[0].id], 80);
r = solve(sk);
ok(!r.ok || r.state === 'over', 'a second, different length on the same line over-defines the sketch');
ok(r.conflict.includes(extra.id) || r.redundant.includes(extra.id), 'the clashing dimension is listed as a conflict (red)');
K.remove(sk, [extra.id]); r = solve(sk);
ok(r.state === 'full', 'deleting it makes the sketch fully defined again');

// profiles: the rectangle with the circle inside is one region with one hole
const P = K.profiles(sk);
ok(P.regions.length === 1 && P.regions[0].holes.length === 1, 'the rectangle and the circle form one region with one hole');
ok(near(Math.abs(P.regions[0].outer.area), 4000, 1e-6), 'the outer loop encloses 100 × 40 = 4000 mm²');
ok(!P.open.length, 'no open chains are left');

// construction geometry is left out of profiles
const cs = K.newSketch(); K.addRect(cs, [0, 0], [10, 10]); K.addLine(cs, [0, 0], [10, 10], 1);
ok(K.profiles(cs).regions.length === 1, 'a construction line across a square does not split its profile');

// slot: 2 arcs, 2 lines and a construction center line, tangent all round, 5 degrees of freedom
const sl = K.newSketch(); K.addSlot(sl, [0, 0], [40, 0], [10, 6]); r = solve(sl);
ok(r.ok && r.dof === 5 && !r.redundant.length && !r.conflict.length, 'a straight slot has 5 degrees of freedom and no redundant relations');
const sp = K.profiles(sl);
ok(sp.regions.length === 1 && sp.regions[0].outer.segs.map(s => s.t).sort().join(',') === 'arc,arc,line,line', 'the slot closes into one profile of two arcs and two lines');

// tangent at a shared end uses an angle at the point, as FreeCAD does, so it is not redundant
const tg = K.newSketch(), A = K.addArc(tg, [0, 0], 5, Math.PI / 2, 3 * Math.PI / 2), TL = K.addLine(tg, [0, 5], [20, 5]);
K.constrain(tg, 'coincident', [TL.id + '.a', A.id + '.s']); K.constrain(tg, 'tangent', [TL.id, A.id]);
r = solve(tg);
ok(r.ok && !r.redundant.length && r.dof === 6, 'a line tangent to an arc at their shared end leaves 6 degrees of freedom (9 − 2 − 1) and nothing redundant');
const tc = K.newSketch(), C3 = K.addCircle(tc, [0, 0], 5), L3 = K.addLine(tc, [-3, 7], [20, 6]);
K.constrain(tc, 'tangent', [L3.id, C3.id]); r = solve(tc);
const dl = (() => { const u = K.sub(L3.b, L3.a); return Math.abs(K.cross(u, K.sub(C3.c, L3.a))) / K.len(u); })();
ok(r.ok && near(dl, C3.r, 1e-6), 'a free line made tangent to a circle ends up at one radius from its center');

// dragging pulls a point as far as the relations allow
const d = K.newSketch(), l = K.addLine(d, [0, 0], [10, 0]);
K.constrain(d, 'coincident', [l.id + '.a', 'O']); K.constrain(d, 'distance', [l.id], 10);
r = solve(d, [{ t: 'tx', r: [l.id + '.b'], v: 0 }, { t: 'ty', r: [l.id + '.b'], v: 30 }]);
ok(r.ok && near(l.b[0], 0, 1e-3) && near(l.b[1], 10, 1e-3), 'dragging the end of a 10 mm line on the origin swings it round to (0, 10)');

// 3 point arc: counter-clockwise, through the middle point
const a = K.newSketch(), A1 = K.arc3(a, [10, 0], [-10, 0], [0, 10]);
ok(near(A1.r, 10) && near(K.arcSpan(A1), Math.PI) && near(K.pt(a, A1.id + '.s')[0], 10) && K.pt(a, A1.id + '.s')[1] < 1e-6, 'a 3 point arc over the top runs counter-clockwise from (10, 0) to (−10, 0)');
const A2 = K.arc3(a, [10, 0], [-10, 0], [0, -10]);
ok(near(K.pt(a, A2.id + '.s')[0], -10) && near(K.arcSpan(A2), Math.PI), 'through a point below, it runs from (−10, 0) to (10, 0)');

// trim
const t = K.newSketch(), h = K.addLine(t, [-10, 0], [10, 0]); K.addLine(t, [0, -10], [0, 10]);
K.trim(t, h.id, [5, 0]);
ok(K.ent(t, h.id) && near(K.ent(t, h.id).b[0], 0) && near(K.ent(t, h.id).a[0], -10), 'trimming the right half of a crossed line keeps the left half up to the crossing');
const t2 = K.newSketch(), c = K.addCircle(t2, [0, 0], 10), ln = K.addLine(t2, [-20, 0], [20, 0]);
K.trim(t2, c.id, [0, 10]);
const arc = t2.ents.find(e => e.t === 'arc');
ok(K.ent(t2, c.id) === arc && near(K.arcSpan(arc), Math.PI) && K.polar(arc.c, arc.r, arc.a0 + Math.PI / 2)[1] < 0, 'trimming the top of a circle cut by a line turns it into the bottom half arc (same id, so its dimensions stay)');
ok(solve(t2).ok, 'the trimmed arc and the line still solve');
K.trim(t2, ln.id, [0, 0]);
const lines = t2.ents.filter(e => e.t === 'line');
ok(lines.length === 2 && lines.every(e => Math.min(Math.abs(e.a[0]), Math.abs(e.b[0])) > 9.99), 'trimming the middle of the line leaves the two outer pieces, up to the arc');
r = solve(t2);
ok(r.ok && !r.redundant.length, 'the split pieces solve with no redundant relations');

// Add Relations offers what fits the selection
const q = K.newSketch(), q1 = K.addLine(q, [0, 0], [10, 1]), q2 = K.addLine(q, [0, 5], [10, 7]), qc = K.addCircle(q, [20, 0], 3), qa = K.addArc(q, [30, 0], 3, 0, Math.PI);
ok(['horizontal', 'vertical', 'fix'].every(x => K.applicable(q, [q1.id]).includes(x)), 'one line offers Horizontal, Vertical and Fix');
ok(['parallel', 'perpendicular', 'equal'].every(x => K.applicable(q, [q1.id, q2.id]).includes(x)) && !K.applicable(q, [q1.id, q2.id]).includes('tangent'), 'two lines offer Parallel, Perpendicular and Equal, not Tangent');
ok(K.applicable(q, [q1.id, qc.id]).includes('tangent'), 'a line and a circle offer Tangent');
ok(['tangent', 'equal'].every(x => K.applicable(q, [qc.id, qa.id]).includes(x)), 'a circle and an arc offer Tangent and Equal');
ok(K.applicable(q, [q1.id + '.a', q1.id + '.b', q2.id]).includes('symmetric'), 'two points and a line offer Symmetric');
ok(K.applicable(q, [q1.id + '.a', 'O']).includes('coincident'), 'a point and the origin offer Coincident');

// equal on three lines becomes pairs; fix stores the place
const e3 = K.newSketch(), x1 = K.addLine(e3, [0, 0], [5, 0]), x2 = K.addLine(e3, [0, 2], [7, 2]), x3 = K.addLine(e3, [0, 4], [9, 4]);
K.constrain(e3, 'equal', [x1.id, x2.id, x3.id]); solve(e3);
ok(e3.cons.length === 2 && near(K.dist(x1.a, x1.b), K.dist(x3.a, x3.b), 1e-6), 'Equal on three lines makes them all the same length');
const fx = K.newSketch(), fp = K.addPoint(fx, [3, 4]); K.constrain(fx, 'fix', [fp.id + '.p']);
ok(solve(fx).state === 'full', 'a fixed point is fully defined');

// planes map sketch coordinates to 3D
ok(K.to3('XZ', [10, 20]).join() === '10,0,20' && K.to3('YZ', [10, 20]).join() === '0,10,20', 'the Front plane maps (u, v) to (u, 0, v) and the Right plane to (0, u, v)');
ok(K.to2('XY', K.to3('XY', [3, 4])).join() === '3,4', 'mapping to 3D and back gives the same point');
