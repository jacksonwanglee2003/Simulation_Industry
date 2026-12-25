// Agent C round 2 — Measure in the Assembly and the Library on the real CAD kernel (A's pick 6), geometry of my own:
// a block 80 × 50 × 30 and a shaft Ø30 × 70 and a tube Ø20 lying down. Straight edges (80, 50, 30), two opposite
// vertices (√(80² + 50² + 30²) and dX/dY/dZ from the kernel's own vertex points), the shaft's cylinder face (radius,
// length, area 2πrh), its circular edges (radius, length 2πr), two parallel axes (centre distance and the minimum
// between the surfaces d − r1 − r2), an axis lying parallel to a face (normal distance, minimum = normal − r), a
// block turned 45° (edges keep their length, faces at 45°), two origins; results follow sim.assembly.update and
// its Undo; no Undo steps from Measure; Mate open → Measure refused, Measure closes when Mate opens; in the
// Library environment with an Add Motion, results follow the moving part during a run and come back on Reset.
import { asmHarness } from './lib/asm-harness.mjs';

const H = await asmHarness({ env: null });
const { ok, w, d, S, K, A } = H, sim = w.sim;
const err = async fn => { try { await fn(); return null; } catch (e) { return e; } };
const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e;

await sim.assembly.open();
sim.assembly.new({ title: 'Measure kernel' });
const [blk] = await sim.assembly.insert({ part: H.part('block', H.rect(0, 0, 80, 50), 30) });
const [sh] = await sim.assembly.insert({ part: H.part('shaft', H.circ(15), 70) });
const [tb] = await sim.assembly.insert({ part: H.part('tube', H.circ(10), 200) });
sim.assembly.update(blk.id, { pos: [0, 0, 0], rot: [0, 0, 0] });
sim.assembly.update(sh.id, { pos: [300, 0, 0], rot: [0, 0, 0] });
sim.assembly.update(tb.id, { pos: [0, 200, 100], rot: [0, 90, 0] }); // lying along X, axis at y 200, z 100
await H.until(() => H.built());
const doc0 = JSON.stringify(S.doc), u0 = sim.app.state().undo;

// ---- edges and vertices of the block
const edges = sim.mates.features(blk.id, { entity: 'edge' });
const lens = edges.map(e => Math.round(sim.measure.entity(e).length * 1000) / 1000).sort((a, b) => a - b);
ok(edges.length === 12 && lens.join() === '30,30,30,30,50,50,50,50,80,80,80,80', `the block's 12 straight edges: ${lens.join(' ')}`);
const vs = sim.mates.features(blk.id, { entity: 'vertex' });
ok(vs.length === 8, `8 vertices (${vs.length})`);
const v0 = vs.reduce((a, b) => (a.point[0] + a.point[1] + a.point[2] <= b.point[0] + b.point[1] + b.point[2] ? a : b));
const v1 = vs.reduce((a, b) => (a.point[0] + a.point[1] + a.point[2] >= b.point[0] + b.point[1] + b.point[2] ? a : b));
let m = sim.measure.between({ a: v0, b: v1 });
const dd = v1.point.map((x, i) => x - v0.point[i]);
ok(near(m.distance, Math.hypot(80, 50, 30)) && dd.every((x, i) => near(m.delta[i], x)) && near(Math.abs(m.delta[0]), 80) && near(Math.abs(m.delta[1]), 50) && near(Math.abs(m.delta[2]), 30), `opposite vertices: ${m.distance} (√9800 = ${Math.hypot(80, 50, 30).toFixed(3)}), delta ${m.delta}`);
ok(m.angle === undefined && m.normal === undefined, 'two vertices: no angle, no normal distance');
const e0 = sim.measure.entity(v0);
ok(e0.kind === 'vertex' && e0.point.every((x, i) => near(x, v0.point[i])), 'a vertex: its point');
// one edge and the opposite parallel edge
const e80 = edges.filter(e => near(sim.measure.entity(e).length, 80));
m = sim.measure.between({ a: e80[0], b: e80[1] });
ok(m.angle === 0 && (near(m.normal, 50) || near(m.normal, 30) || near(m.normal, Math.hypot(50, 30))), `two parallel 80 mm edges: angle 0, normal distance ${m.normal}`);
const e30 = edges.find(e => near(sim.measure.entity(e).length, 30));
ok(sim.measure.between({ a: e80[0], b: e30 }).angle === 90, 'an 80 mm edge and a 30 mm edge: 90°');

// ---- the shaft: cylinder face and circular edges
const cyl = sim.mates.features(sh.id, { entity: 'cylinder', limit: 1 })[0];
const ce = sim.measure.entity(cyl);
ok(ce.kind === 'cylinder' && near(ce.radius, 15) && near(ce.diameter, 30) && near(ce.length, 70, 1e-2) && near(ce.area, 2 * Math.PI * 15 * 70, 0.5) && near(Math.abs(ce.axis[2]), 1), `the shaft's cylinder face: r 15, Ø30, length 70, area 2π·15·70 = ${(2 * Math.PI * 15 * 70).toFixed(2)} (${ce.area})`);
const circ = sim.mates.features(sh.id, { entity: 'edge' }).map(e => sim.measure.entity(e)).filter(e => e.kind === 'circle');
ok(circ.length === 2 && circ.every(c => near(c.radius, 15) && near(c.length, 2 * Math.PI * 15, 1e-2) && c.full), `its two circular edges: r 15, length ${circ[0] && circ[0].length} (2π·15 = ${(2 * Math.PI * 15).toFixed(3)})`);
m = sim.measure.between({ a: sim.mates.features(sh.id, { kind: 'plane', normal: [0, 0, 1], limit: 1 })[0], b: sim.mates.features(sh.id, { kind: 'plane', normal: [0, 0, -1], limit: 1 })[0] });
ok(near(m.normal, 70) && near(m.a.area, Math.PI * 225, 0.5), `its end faces: 70 apart, area π·15² = ${(Math.PI * 225).toFixed(2)} (${m.a.area})`);
// two parallel vertical axes: the shaft (r 15 at x 300) and a second shaft
const [sh2] = await sim.assembly.insert({ part: H.part('shaft2', H.circ(25), 40) });
sim.assembly.update(sh2.id, { pos: [300, 120, 10], rot: [0, 0, 0] });
await H.until(() => H.built());
const cyl2 = sim.mates.features(sh2.id, { entity: 'cylinder', limit: 1 })[0];
m = sim.measure.between({ a: cyl, b: cyl2 });
ok(near(m.normal, 120) && near(m.distance, 120 - 15 - 25, 0.01) && m.angle === 0, `two parallel cylinders 120 apart, r 15 and 25: normal 120, minimum ${m.distance} (80)`);
// the tube lying along X, parallel to the block's top face (z 30): axis at z 100
const tcyl = sim.mates.features(tb.id, { entity: 'cylinder', limit: 1 })[0];
const te = sim.measure.entity(tcyl);
ok(near(Math.abs(te.axis[0]), 1) && near(te.length, 200, 1e-2), `the tube lies along X, length 200 (${te.axis})`);
const top = sim.mates.features(blk.id, { kind: 'plane', normal: [0, 0, 1], limit: 1 })[0];
m = sim.measure.between({ a: tcyl, b: top });
ok(near(m.normal, 70) && m.angle === 0, `the tube's axis and the block top (parallel): normal distance 70 (${m.normal}), angle ${m.angle}`);
ok(near(m.distance, Math.hypot(200 - 50, 100 - 30) - 10, 0.05), `the minimum distance from the tube to the top face's edge: √(150² + 70²) − 10 = ${(Math.hypot(150, 70) - 10).toFixed(3)} (${m.distance})`);
// origins
m = sim.measure.between({ a: { item: blk.id, origin: true }, b: { item: sh.id, origin: true } });
ok(near(m.distance, 300) && near(m.delta[0], 300), `origins of the block and the shaft: 300 (${m.distance})`);

// ---- turned 45°: edge lengths stay, faces at 45°
sim.assembly.update(blk.id, { rot: [0, 0, 45] });
await H.until(() => H.built());
const lens45 = sim.mates.features(blk.id, { entity: 'edge' }).map(e => Math.round(sim.measure.entity(e).length * 1000) / 1000).sort((a, b) => a - b);
ok(lens45.join() === lens.join(), 'turned 45°: the edges keep their lengths');
const side45 = sim.mates.features(blk.id, { kind: 'plane' }).find(f => Math.abs(f.normal[2]) < 1e-6);
const side2 = sim.mates.features(sh2.id, { kind: 'plane', normal: [0, 0, 1], limit: 1 })[0];
const shFace = sim.mates.features(blk.id, { kind: 'plane' }).filter(f => Math.abs(f.normal[2]) < 1e-6);
ok(shFace.length === 4 && shFace.every(f => near(Math.abs(f.normal[0]), Math.SQRT1_2, 1e-4)), `its side faces now face 45° directions (${shFace.map(f => f.normal.join(',')).join(' | ')})`);
ok(sim.measure.between({ a: side45, b: sim.mates.features(sh.id, { entity: 'cylinder', limit: 1 })[0] }).angle === 0, 'a vertical side face and a vertical axis: angle 0 (parallel)');
// results follow an update and its Undo (state of the open PropertyManager)
sim.measure.open();
sim.measure.pick({ item: blk.id, origin: true }); sim.measure.pick({ item: sh.id, origin: true });
sim.assembly.update(sh.id, { pos: [400, 0, 0] });
ok(near(sim.measure.state().between.distance, 400), `after moving the shaft: ${sim.measure.state().between.distance}`);
sim.app.undo();
ok(near(sim.measure.state().between.distance, 300), 'Undo: 300 again');
sim.app.undo(); // the 45° turn
sim.app.undo(); // shaft2's position
sim.app.undo(); // shaft2 insert
await H.until(() => H.built());
ok(JSON.stringify(S.doc) === doc0 && sim.app.state().undo === u0, 'everything undone: Measure itself added no Undo step');

// ---- Mate and Measure
d.getElementById('bMate') ? d.getElementById('bMate').click() : A.openMate();
ok(!S.meas || await H.until(() => !S.meas, 500), 'opening Mate closes Measure');
ok((await err(() => sim.measure.open())).code === 'REFUSED', 'Measure with a Mate PropertyManager open: REFUSED');
A.mateCancel();
ok(sim.measure.open().open, 'after Cancel it opens');
sim.measure.close();

// ---- the Library environment: Add Motion, results follow the moving part
sim.assembly.update(blk.id, { fixed: true });
const env = sim.assembly.addMotion();
ok(env === 'library' && sim.app.getMode() === 'library', 'Add Motion: the Library environment');
const items = S.doc.items, pS = items.find(i => i.name && /shaft$|^shaft/.test(i.name)) || items[1];
const dof = sim.mates.dof({ item: pS.id });
const free = (Array.isArray(dof) ? dof[0] : dof).free || [];
const linIdx = free.findIndex(f => f.kind === 'linear' && near(Math.abs(f.axis[0]), 1));
ok(linIdx >= 0, `the shaft is free to slide along X (dof index ${linIdx})`);
sim.library.addMotion(pS.id, { index: linIdx, settings: { mode: 'once', A: 0, B: 100, v: 50 } });
sim.measure.open();
sim.measure.pick({ item: items[0].id, origin: true });
const st0 = sim.measure.pick({ item: pS.id, origin: true });
const ul = sim.app.state().undo, px0 = sim.run.poses({ ids: [pS.id] })[0].pos[0];
sim.run.advance(1);
const st1 = sim.measure.state(), px1 = sim.run.poses({ ids: [pS.id] })[0].pos[0];
ok(px1 - px0 > 40 && near(st1.between.delta[0] - st0.between.delta[0], px1 - px0, 1e-3), `in the Library run the shaft moves ${(px1 - px0).toFixed(2)} mm in 1 s (50 mm/s with its acceleration) and Measure follows (dX ${st0.between.delta[0]} → ${st1.between.delta[0]})`);
sim.run.reset();
ok(near(sim.measure.state().between.delta[0], st0.between.delta[0], 1e-6) && sim.app.state().undo === ul, 'Reset: back, and no Undo step from Measure');
sim.measure.close();
H.end();
