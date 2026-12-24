// Assembly round 2: vertices picked with the mouse for Coincident and Distance; Distance between axes,
// an axis and a face, a vertex and a face, two vertices (on the real kernel); Interference Detection
// PropertyManager (Calculate, results with volumes, the shared volume shown, option, OK).
import { asmHarness } from './lib/asm-harness.mjs';

const H = await asmHarness(), { ok, S, A, K, d, until, sleep } = H;
const pane = () => d.getElementById('pane');
const near = (a, b, e = 1e-3) => a.every((x, i) => Math.abs(x - b[i]) < e);
const V = p => [p.x, p.y, p.z];
const base = await H.ins(H.part('Base', H.rect(0, 0, 200, 100), 10));
const blk = await H.ins(H.part('Blk', H.rect(0, 0, 40, 40), 20));
A.select(blk.id); H.field('pos.0', '300'); H.field('pos.1', '200'); H.field('pos.2', '50');
// ---- pick a vertex with the mouse while a mate is made
A.openMate();
const at = (id, p) => { const s = H.scr3(V(H.pt(id, p))); return { clientX: s[0], clientY: s[1] }; };
let pf = A.pickFeat(at(blk.id, [0, 0, 0]));
ok(pf && pf.f.k === 'point' && near(pf.f.p, [0, 0, 0]) && pf.f.id === blk.id, 'Mate: the mouse near a corner of the block picks that vertex · ' + JSON.stringify(pf && pf.f));
A.mateClick(pf.f);
const pb = A.pickFeat(at(base.id, [200, 100, 10]));
ok(pb && pb.f.k === 'point' && near(pb.f.p, [200, 100, 10]), 'and a corner of the base');
A.mateClick(pb.f);
ok(S.mate.t === 'coin' && d.querySelectorAll('.mts button:not([disabled])').length === 2 && /Vertex/.test(pane().textContent), 'two vertices: Coincident (default) or Distance');
A.matePreview(); const rc = S.mate.res; A.mateOK(); A.mateCancel();
ok(rc && rc.ok && near(V(H.pt(blk.id, [0, 0, 0])), [200, 100, 10]) && S.dof[blk.id].moves === 3, 'Coincident vertex–vertex: the corners meet, the block can still turn about it (3 DOF) · ' + S.dof[blk.id].moves);
A.select(null); H.btn('#bUndo').click();
// vertex–face distance, on the side the vertex is
const corner = { id: blk.id, mi: 0, k: 'point', p: [0, 0, 0], n: [0, 0, 1] };
let r = H.mate([corner, H.PL(base.id, 0, 0, 1)], 'dist', { v: { dist: 15 } });
ok(r && r.ok && Math.abs(H.pt(blk.id, [0, 0, 0]).z - 25) < 1e-6 && S.dof[blk.id].moves === 5, 'Distance 15 from a vertex to the top face: the vertex 15 above it (5 DOF) · z ' + H.pt(blk.id, [0, 0, 0]).z.toFixed(4));
H.btn('#bUndo').click();
// vertex–vertex distance
r = H.mate([corner, { id: base.id, mi: 0, k: 'point', p: [0, 0, 10], n: [0, 0, 1] }], 'dist', { v: { dist: 50 } });
ok(r && r.ok && Math.abs(H.pt(blk.id, [0, 0, 0]).distanceTo(H.pt(base.id, [0, 0, 10])) - 50) < 2e-3, 'Distance 50 between two vertices (to the 0.001 mm and 0.001° a pose is kept to) · ' + H.pt(blk.id, [0, 0, 0]).distanceTo(H.pt(base.id, [0, 0, 10])).toFixed(5));
H.btn('#bUndo').click();
// ---- axes
H.btn('#bNew').click(); A.cadReg.MESH.clear();
const plate = await H.ins(H.part('Plate', H.rect(0, 0, 300, 100), 10));
const c1 = await H.ins(H.part('Cyl1', H.circ(10), 40)), c2 = await H.ins(H.part('Cyl2', H.circ(15), 40));
const ax = id => H.AX(id, () => true);
H.mate([H.PL(c1.id, 0, 0, -1), H.PL(plate.id, 0, 0, 1)], 'coin'); H.mate([H.PL(c2.id, 0, 0, -1), H.PL(plate.id, 0, 0, 1)], 'coin');
A.setFixed(H.W.item(c1.id), true);
r = H.mate([ax(c2.id), ax(c1.id)], 'dist', { v: { dist: 60 } });
const p1 = H.pt(c1.id, [0, 0, 0]), p2 = H.pt(c2.id, [0, 0, 0]);
ok(r && r.ok && Math.abs(Math.hypot(p1.x - p2.x, p1.y - p2.y) - 60) < 2e-3 && H.allOk(), 'Distance 60 between two cylinder axes: the axes parallel, 60 apart · ' + Math.hypot(p1.x - p2.x, p1.y - p2.y).toFixed(4));
ok(S.dof[c2.id].moves === 2, 'with the first cylinder fixed, the second still turns and goes round it (2 DOF) · ' + S.dof[c2.id].moves);
A.setFixed(H.W.item(c1.id), false);
r = H.mate([ax(c1.id), H.PL(plate.id, 0, -1, 0)], 'dist', { v: { dist: 30 } });
ok(r && r.ok && Math.abs(H.pt(c1.id, [0, 0, 0]).y - 30) < 2e-3 && H.allOk(), 'Distance 30 from an axis to the front face: on its side of the face · y ' + H.pt(c1.id, [0, 0, 0]).y.toFixed(4));
await H.saveOpen();
ok(S.doc.mates.length === 4 && H.allOk(), 'Save and Open keep the axis distances holding');

// ---- Interference Detection
H.btn('#bNew').click(); A.cadReg.MESH.clear();
const b0 = await H.ins(H.part('Plate', H.rect(0, 0, 100, 100), 20));
const q1 = await H.ins(H.part('Q1', H.rect(0, 0, 40, 40), 40)), q2 = await H.ins(H.part('Q2', H.rect(0, 0, 40, 40), 40)), q3 = await H.ins(H.part('Q3', H.rect(0, 0, 10, 10), 10));
const put = (id, p) => { A.select(id); H.field('pos.0', String(p[0])); H.field('pos.1', String(p[1])); H.field('pos.2', String(p[2])); };
put(q1.id, [80, 0, 0]); put(q2.id, [0, 50, 20]); put(q3.id, [85, 5, 30]);
H.btn('#bInterf').click();
await until(() => S.idf && S.idf.res && !S.idf.busy);
const res = S.idf.res, nm = p => [H.W.item(p.a).name, H.W.item(p.b).name].sort().join('+');
ok(res.length === 2 && res.map(nm).sort().join() === 'Plate+Q1,Q1+Q3' && Math.abs(res.find(p => nm(p) === 'Plate+Q1').vol - 16000) < 0.01 && Math.abs(res.find(p => nm(p) === 'Q1+Q3').vol - 1000) < 0.01, 'Calculate: Q1 cuts 16000 mm³ into the plate, Q3 sits 1000 mm³ inside Q1; Q2 on the plate only touches · ' + res.map(p => nm(p) + ' ' + p.vol.toFixed(1)).join(', '));
ok(pane().querySelectorAll('[data-idr]').length === 2 && /16[ ,.]?000/.test(pane().textContent.replace(/\s/g, ' ')) && A.scene.getObjectByName('interference').children.length === 2, 'the PropertyManager lists them with their volumes and shows the shared volumes in red');
pane().querySelector('[data-idr="1"]').click();
ok(S.idf.on === 1 && pane().querySelector('[data-idr="1"].on'), 'clicking a result picks it out');
// a rigid sub-assembly: its own interferences left out with Treat sub-assemblies as components
A.subasm.formSub([q1.id, q3.id], 'Q'); S.mc = null; H.btn('#bInterf').click(); await until(() => S.idf && S.idf.res && !S.idf.busy);
const cb = pane().querySelector('[data-idfo="sub"]'); cb.checked = true; cb.dispatchEvent(new H.w.Event('change', { bubbles: true }));
await until(() => S.idf && S.idf.res && !S.idf.busy && S.idf.res.length === 1);
ok(S.idf.res.length === 1 && nm(S.idf.res[0]) === 'Plate+Q1', 'Treat sub-assemblies as components: the interference inside the sub-assembly is left out');
pane().querySelector('#idfOK').click();
ok(!S.idf && !A.scene.getObjectByName('interference').children.length && S.doc.items.length === 4, 'OK closes it, the red volumes go, the assembly is unchanged');
H.end();
