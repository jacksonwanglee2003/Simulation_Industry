// Part features on the OpenCascade kernel: Extrude, Cut (Blind, Through All, Up to Face, Mid Plane),
// Revolve, Fillet, Chamfer, Hole (simple, counterbore, countersink, custom depth), Linear and Circular
// Pattern, Mirror, sketches on faces, references that follow a size change, errors, and STEP round trip.
import { kernel } from './lib/kernel.mjs';
import * as K from '../src/cad/sketch.js';
import { buildPart, faceFrame, sigOf, bboxOf } from '../src/cad/part-build.js';
import { meshOf } from '../src/cad/mesh.js';
import { makeOps } from '../src/cad/ops.js';
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e * Math.max(1, Math.abs(b));
const k = await kernel();
const vol = r => r.body ? k.getVolume(r.body) : 0;
const allOk = r => Object.values(r.status).every(s => s.ok);

// a 100 x 40 x 20 plate with a Ø16 hole through it, from one sketch
const s1 = K.newSketch(); K.addRect(s1, [0, 0], [100, 40]); K.addCircle(s1, [50, 20], 8);
const feats = [{ id: 'F1', t: 'sketch', plane: 'XY', sk: s1 }, { id: 'F2', t: 'extrude', sketch: 'F1', end: 'blind', d: 20 }];
let r = buildPart(k, feats);
ok(allOk(r) && near(vol(r), 100 * 40 * 20 - Math.PI * 64 * 20), 'Extrude turns a rectangle with a circle inside into a plate with a hole');
const m = meshOf(k, r.body), bb = bboxOf(k, r.body);
ok(m.faces.length === 7 && m.edges.length === 15, 'the plate has 7 faces and 15 edges');
const top = m.faces.find(f => f.k === 'plane' && f.n[2] > 0.9);
const sig = (i, face) => ({ ...sigOf(i, face), bb });
const eFront = m.edges.find(e => e.k === 'line' && near(e.m[2], 20) && near(e.m[1], 0));
const eBack = m.edges.find(e => e.k === 'line' && near(e.m[2], 20) && near(e.m[1], 40));
ok(top && near(top.p[2], 20) && eFront && eBack, 'the top face and its long edges are found in the mesh tables');

// fillet, counterbored holes, chamfer, a boss on the top face, a pattern and mirrors
feats.push({ id: 'F3', t: 'fillet', refs: [sig(eFront)], r: 5 });
feats.push({ id: 'F4', t: 'hole', face: sig(top, 1), pts: [[20, 20, 20], [80, 20, 20]], type: 'cbore', dia: 6, end: 'blind', depth: 15, cbDia: 10, cbDepth: 4 });
feats.push({ id: 'F5', t: 'chamfer', refs: [sig(eBack)], d: 2 });
const s2 = K.newSketch(); K.addCircle(s2, [10, 10], 3);
const fr = faceFrame(top);
ok(fr.o.join() === '0,0,20' && fr.x.join() === '1,0,0' && fr.y.join() === '0,1,0', 'a sketch on the top face sits at its height with the part\'s X and Y');
feats.push({ id: 'F6', t: 'sketch', plane: fr, face: sig(top, 1), sk: s2 });
feats.push({ id: 'F7', t: 'extrude', sketch: 'F6', end: 'blind', d: 5 });
feats.push({ id: 'F8', t: 'lpattern', feats: ['F7'], dir: 'X', n: 3, d: 30 });
feats.push({ id: 'F9', t: 'mirror', feats: ['F8'], plane: { k: 'plane', p: [100, 20, 10], n: [1, 0, 0], face: 1, bb } });
feats.push({ id: 'F10', t: 'mirror', feats: [], plane: 'YZ' });
r = buildPart(k, feats);
ok(allOk(r), 'fillet, counterbored holes, chamfer, a boss on a face, a linear pattern and two mirrors all build');
const v1 = vol(r);
const b1 = bboxOf(k, r.body);
ok(near(b1[0][0], -193) && near(b1[1][0], 193) && near(b1[1][2], 25), 'the bosses mirrored about the end face reach x = 193, the body mirrored about the Right plane reaches -193, and the bosses rise to z = 25');

// the plate gets thicker: the fillet, holes and chamfer find their edges again, the sketch on the top face follows it
feats[1].d = 30;
r = buildPart(k, feats);
ok(allOk(r), 'after the plate grows from 20 to 30 mm every feature still builds');
ok(['F3', 'F4', 'F5'].every(id => r.status[id].warn) && !r.status.F6.warn, 'the moved fillet, hole and chamfer references carry a warning; the sketch on the face follows quietly');
ok(r.frames.F6 && near(r.frames.F6.o[2], 30), 'the sketch on the top face moves up to z = 30');
ok(near(bboxOf(k, r.body)[1][2], 35), 'the bosses now rise to z = 35');
feats[1].d = 20;

// a reference that is gone fails in red, and the features after it still build
const gone = { k: 'line', m: [500, 500, 500], a: [490, 500, 500], b: [510, 500, 500], l: 20 };
r = buildPart(k, [...feats.slice(0, 2), { id: 'X', t: 'fillet', refs: [gone], r: 2 }, feats[3]]);
ok(!r.status.X.ok && /gone/.test(r.status.X.err) && r.status.F4.ok, 'a fillet on an edge that is gone fails with a message, and the hole after it still builds');
r = buildPart(k, [...feats.slice(0, 2), { id: 'X', t: 'fillet', refs: [sig(eFront)], r: 50 }]);
ok(!r.status.X.ok && /smaller radius/.test(r.status.X.err), 'a fillet too big for the plate asks for a smaller radius');
r = buildPart(k, [feats[0], { id: 'X', t: 'extrude', sketch: 'F1', end: 'blind', d: 0 }]);
ok(!r.status.X.ok && !r.body, 'a depth of 0 fails and leaves no body');
const open = K.newSketch(); K.addLine(open, [0, 0], [10, 0]); K.addLine(open, [10, 0], [10, 10]);
r = buildPart(k, [{ id: 'A', t: 'sketch', plane: 'XY', sk: open }, { id: 'B', t: 'extrude', sketch: 'A', end: 'blind', d: 5 }]);
ok(!r.status.B.ok && /closed profile/.test(r.status.B.err), 'an open sketch has no closed profile to extrude');

// rollback: upto stops the rebuild after a feature, as when one earlier in the tree is edited
r = buildPart(k, feats, { upto: 1 });
ok(near(vol(r), 100 * 40 * 20 - Math.PI * 64 * 20) && !r.status.F3, 'a rebuild up to the plate leaves out the features after it');
r = buildPart(k, feats.map(f => f.id === 'F3' ? { ...f, off: 1 } : f));
ok(allOk(r) && !r.status.F3 && vol(r) > v1, 'a suppressed fillet is skipped and the body keeps its sharp edge');

// hole types
const plate = () => { const s = K.newSketch(); K.addRect(s, [0, 0], [40, 40]); return [{ id: 'A', t: 'sketch', plane: 'XY', sk: s }, { id: 'B', t: 'extrude', sketch: 'A', end: 'blind', d: 20 }]; };
const T = { k: 'plane', p: [20, 20, 20], n: [0, 0, 1], face: 1 };
const V0 = 40 * 40 * 20;
r = buildPart(k, [...plate(), { id: 'H', t: 'hole', face: T, pts: [[20, 20, 20]], type: 'simple', dia: 10, end: 'through' }]);
ok(near(vol(r), V0 - Math.PI * 25 * 20), 'a simple Through All hole removes a Ø10 cylinder');
r = buildPart(k, [...plate(), { id: 'H', t: 'hole', face: T, pts: [[20, 20, 20]], type: 'simple', dia: 10, end: 'blind', depth: 8, tip: 0 }]);
ok(near(vol(r), V0 - Math.PI * 25 * 8), 'a blind hole with a flat bottom goes exactly the custom depth of 8 mm');
r = buildPart(k, [...plate(), { id: 'H', t: 'hole', face: T, pts: [[20, 20, 20]], type: 'simple', dia: 10, end: 'blind', depth: 8, tip: 90 }]);
ok(near(vol(r), V0 - Math.PI * 25 * 8 - Math.PI * 25 * 5 / 3), 'a 90° drill tip adds a cone of height R below the depth');
r = buildPart(k, [...plate(), { id: 'H', t: 'hole', face: T, pts: [[20, 20, 20]], type: 'cbore', dia: 6, end: 'through', cbDia: 12, cbDepth: 5 }]);
ok(near(vol(r), V0 - Math.PI * 36 * 5 - Math.PI * 9 * 15), 'a counterbore of Ø12 × 5 over a Ø6 hole removes both cylinders');
r = buildPart(k, [...plate(), { id: 'H', t: 'hole', face: T, pts: [[20, 20, 20]], type: 'csink', dia: 6, end: 'through', csDia: 12, csAng: 90 }]);
ok(near(vol(r), V0 - Math.PI * 9 * 20 - Math.PI * 3 / 3 * (36 + 18 + 9) + Math.PI * 9 * 3), 'a 90° countersink of Ø12 removes a cone frustum 3 mm deep');
r = buildPart(k, [...plate(), { id: 'H', t: 'hole', face: T, pts: [[20, 20, 20]], type: 'cbore', dia: 6, end: 'blind', depth: 10, cbDia: 5, cbDepth: 4 }]);
ok(!r.status.H.ok && /wider/.test(r.status.H.err), 'a counterbore narrower than the hole is refused');

// cuts: Through All both ways, Up to Face, Mid Plane
const s5 = K.newSketch(); K.addRect(s5, [0, 0], [50, 50]); const s6 = K.newSketch(); K.addCircle(s6, [25, 25], 5);
r = buildPart(k, [{ id: 'A', t: 'sketch', plane: 'XY', sk: s5 }, { id: 'B', t: 'extrude', sketch: 'A', end: 'blind', d: 10 }, { id: 'C', t: 'sketch', plane: 'XY', sk: s6 }, { id: 'D', t: 'extrude', sketch: 'C', end: 'through', cut: true, both: true }]);
ok(near(vol(r), 2500 * 10 - Math.PI * 25 * 10), 'a Through All cut in both directions goes through the plate');
r = buildPart(k, [{ id: 'A', t: 'sketch', plane: 'XY', sk: s5 }, { id: 'B', t: 'extrude', sketch: 'A', end: 'blind', d: 10 }, { id: 'C', t: 'sketch', plane: { o: [0, 0, 30], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] }, sk: s6 }, { id: 'D', t: 'extrude', sketch: 'C', end: 'upto', flip: true, face: { k: 'plane', p: [25, 25, 10], n: [0, 0, 1], face: 1 } }]);
ok(allOk(r) && near(vol(r), 2500 * 10 + Math.PI * 25 * 20), 'Up to Face extrudes a boss from z = 30 down to the top of the plate');
r = buildPart(k, [{ id: 'A', t: 'sketch', plane: 'XY', sk: s5 }, { id: 'B', t: 'extrude', sketch: 'A', end: 'mid', d: 10 }]);
ok(near(bboxOf(k, r.body)[0][2], -5) && near(bboxOf(k, r.body)[1][2], 5), 'Mid Plane puts half the depth on each side of the sketch');

// revolve and circular pattern
const s3 = K.newSketch(); K.addRect(s3, [10, 0], [20, 30]);
r = buildPart(k, [{ id: 'A', t: 'sketch', plane: 'XZ', sk: s3 }, { id: 'B', t: 'revolve', sketch: 'A', axis: 'V', ang: 360 }]);
ok(near(vol(r), Math.PI * (400 - 100) * 30), 'Revolve about the vertical axis makes a ring');
r = buildPart(k, [{ id: 'A', t: 'sketch', plane: 'XZ', sk: s3 }, { id: 'B', t: 'revolve', sketch: 'A', axis: 'V', ang: 90 }]);
ok(near(vol(r), Math.PI * (400 - 100) * 30 / 4), 'a 90° Revolve makes a quarter of it');
const s4 = K.newSketch(); K.addRect(s4, [20, -5], [30, 5]);
r = buildPart(k, [{ id: 'A', t: 'sketch', plane: 'XY', sk: s4 }, { id: 'B', t: 'extrude', sketch: 'A', end: 'blind', d: 10 }, { id: 'C', t: 'cpattern', feats: ['B'], axis: 'Z', n: 4, ang: 360 }]);
ok(allOk(r) && near(vol(r), 4 * 1000), 'a Circular Pattern of 4 about Z makes four blocks');
r = buildPart(k, [{ id: 'A', t: 'sketch', plane: 'XY', sk: s4 }, { id: 'B', t: 'extrude', sketch: 'A', end: 'blind', d: 10 }, { id: 'C', t: 'lpattern', feats: ['B'], dir: 'Y', n: 3, d: 20, dir2: 'Z', n2: 2, d2: 15 }]);
ok(allOk(r) && near(vol(r), 6 * 1000), 'a Linear Pattern in two directions makes a 3 × 2 grid');

// worker operations: rebuild with a mesh, STEP export and import
const ops = makeOps(k);
const b = ops.partBuild({ feats: plate() });
ok(b.mesh && b.mesh.faces.length === 6 && near(b.volume, V0) && b.bbox[1][2] === 20, 'the partBuild operation answers with the mesh, volume and size of the body');
const st = ops.partStep({ feats: plate() });
ok(/ISO-10303-21/.test(st.text) && st.bad === 0, 'partStep writes the body as a STEP file');
const back = buildPart(k, [{ id: 'I', t: 'import', step: st.text }]);
ok(back.status.I.ok && near(vol(back), V0), 'a STEP file opened as a part keeps its volume');
let threw = false; try { ops.partStep({ feats: [] }); } catch { threw = true; }
ok(threw, 'an empty part has nothing to export');
