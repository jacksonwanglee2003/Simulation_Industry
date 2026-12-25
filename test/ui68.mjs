// Measure (SolidWorks' Measure tool) in the Assembly and Library environments, on the real CAD kernel:
// the ribbon button and its PropertyManager, faces picked with the mouse (hover highlight, a click on a face,
// a click again to remove it), two parallel faces 40 mm apart (distance 40.000, normal distance, angle 0),
// a planar face and a cylinder axis (normal distance; the minimum distance on the true cylinder, not the
// facets), the hole as a cylindrical face and as a circular edge (radius, diameter, area, length), a straight
// edge's length, two vertices (Euclidean distance and dX/dY/dZ equal to the vertices' world points), two
// component origins, a third pick starting over, Clear Selections, the overlay and its label, results that
// follow a moved part (and Undo), Esc closing it, the document and the Undo stack unchanged, Measure closing
// when Mate opens, F1 on the Measure topic, sim.measure's errors, and Measure in the Library environment.
import { asmHarness } from './lib/asm-harness.mjs';

const H = await asmHarness({ env: null });
const { ok, w, d, S, K, A } = H, sim = w.sim;
const err = async fn => { try { await fn(); return null; } catch (e) { return e; } };
const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e;
const near3 = (a, b, e = 1e-3) => a.every((x, i) => Math.abs(x - b[i]) <= e);
const txt = k => (d.querySelector(`#pane [data-mv="${k}"]`) || {}).textContent;

await sim.assembly.open();
sim.assembly.new({ title: 'Block test' });
// A: 100 x 60 x 20 block with a Ø20 hole through it at (50, 30); B: 100 x 60 x 10 plate
const skA = H.rect(0, 0, 100, 60); K.addCircle(skA, [50, 30], 10);
const [PA] = await sim.assembly.insert({ part: H.part('blockA', skA, 20) });
const [PB] = await sim.assembly.insert({ part: H.part('plateB', H.rect(0, 0, 100, 60), 10) });
sim.assembly.update(PB.id, { pos: [0, 0, 60], rot: [0, 0, 0] });
A.view('iso');
sim.view.setCamera({ position: [-130, -250, 170], target: [50, 30, 35] }); // close in, so a face is many pixels across
const pa = sim.assembly.component(PA.id).world.pos, pb = sim.assembly.component(PB.id).world.pos;
ok(near3(pb, [pa[0], pa[1], pa[2] + 60]), `plate B stands 60 mm over block A (${pa} / ${pb})`);
const doc0 = JSON.stringify(S.doc), undo0 = sim.app.state().undo;

// ---- the ribbon button and the PropertyManager
const bM = d.getElementById('bMeasure');
ok(bM && bM.closest('#rib') && bM.textContent.trim() === 'Measure' && !bM.classList.contains('asm-only') && !bM.classList.contains('dsg-only'), 'the ribbon has Measure (Layout, Assembly and Library alike)');
bM.click();
ok(S.meas && bM.classList.contains('on') && d.querySelector('#pane .hd h2').textContent.startsWith('Measure'), 'Measure opens its PropertyManager and the button shows it is on');
ok(/^Measure · click faces, edges or vertices/.test(d.getElementById('prompt').textContent), 'the prompt line says what to click');

// faces picked with the mouse: a side face of A and the same side of B, the ones facing the camera
A.camera.updateMatrixWorld();
const cam = A.camera.position;
const facing = id => sim.mates.features(id, { kind: 'plane' }).filter(f => Math.abs(f.normal[2]) < 1e-6 && f.normal[0] * (cam.x - f.point[0]) + f.normal[1] * (cam.y - f.point[1]) + f.normal[2] * (cam.z - f.point[2]) > 0)
  .sort((a, b) => a.normal[1] - b.normal[1] || a.normal[0] - b.normal[0])[0];
const fa = facing(PA.id), fb = sim.mates.features(PB.id, { kind: 'plane', normal: fa.normal, limit: 1 })[0];
const clickAt = p => { const [x, y] = H.scr3(p); H.cv.dispatchEvent(H.pe('pointerdown', x, y)); H.cv.dispatchEvent(H.pe('pointerup', x, y, { buttons: 0 })); };
const hoverAt = async p => { const [x, y] = H.scr3(p); await H.sleep(60); H.cv.dispatchEvent(H.pe('pointermove', x + 4, y, { buttons: 0 })); await H.sleep(60); H.cv.dispatchEvent(H.pe('pointermove', x, y, { buttons: 0 })); };
const off = (f, k) => f.point.map((v, i) => v + f.normal[i] * k);
await hoverAt(off(fa, 0.01));
ok(S.meas.hov && S.meas.hov.id === PA.id && S.meas.hov.k === 'plane', 'hovering a face lights it (the entity under the cursor)');
clickAt(off(fa, 0.01));
ok(S.meas.sel.length === 1 && S.meas.sel[0].id === PA.id && S.meas.sel[0].k === 'plane', 'a click picks the face under the mouse');
ok(txt('e0.area') === '2000.000 mm²' && /^Planar face/.test(d.querySelector('#pane .msub').textContent), `one face: its area in Results (${txt('e0.area')})`);
const lbl = d.getElementById('measLbl');
ok(lbl && !lbl.hidden && lbl.textContent === '2000.00 mm²', 'the label in the 3D view shows the area · ' + (lbl && lbl.textContent));
clickAt(off(fb, 0.01));
let st = sim.measure.state();
ok(st.selections.length === 2 && S.meas.sel[1].id === PB.id, 'a second click picks the face of B');
ok(near(st.between.distance, 40) && near(st.between.normal, 0) && near(st.between.angle, 0) && near(st.between.center, 55), `two coplanar side faces: minimum distance 40 (the gap), normal distance 0, angle 0, centre distance 55 (${JSON.stringify(st.between)})`);
ok(txt('distance') === '40.000 mm' && txt('angle') === '0.00°' && txt('dz') === '55.000 mm', 'Results shows Distance 40.000 mm, Angle 0.00°, dZ 55.000 mm');
const ovl = A.scene.getObjectByName('measure');
ok(ovl && ovl.children.length >= 3 && lbl.textContent === 'Dist 40.000 mm', `the overlay draws both faces and the measured line, the label reads ${lbl.textContent}`);
clickAt(off(fb, 0.01));
ok(S.meas.sel.length === 1 && !sim.measure.state().between, 'a click on a picked face removes it');

// ---- two parallel faces 40 mm apart, through the API (top of A, bottom of B)
const topA = sim.mates.features(PA.id, { kind: 'plane', normal: [0, 0, 1], limit: 1 })[0];
const botB = sim.mates.features(PB.id, { kind: 'plane', normal: [0, 0, -1], limit: 1 })[0];
sim.measure.clear();
sim.measure.pick(topA); st = sim.measure.pick(botB);
ok(near(st.between.distance, 40) && near(st.between.normal, 40) && st.between.angle === 0 && near(st.between.center, 40) && near3(st.between.delta, [0, 0, 40]), `two parallel faces 40 mm apart: distance 40, normal 40, angle 0, dX/dY/dZ 0/0/40 (${JSON.stringify(st.between)})`);
ok(txt('distance') === '40.000 mm' && txt('normal') === '40.000 mm' && txt('center') === '40.000 mm' && txt('angle') === '0.00°', 'Results: Distance 40.000 mm, Normal Distance 40.000 mm, Angle 0.00°');
const bt = sim.measure.between({ a: topA, b: botB });
ok(bt.distance === 40 && bt.normal === 40 && bt.angle === 0 && bt.a.kind === 'plane' && near(bt.a.area, 100 * 60 - Math.PI * 100, 1e-3) && near3(bt.a.normal, [0, 0, 1]), 'sim.measure.between gives the same, with each face described (area less the hole, normal)');
ok(sim.measure.between({ a: { item: PA.id, face: 'top' }, b: { item: PB.id, face: 'bottom' } }).normal === 40, "{ item, face: 'top' | 'bottom' } refs measure the same");

// ---- a planar face and a cylinder axis: normal distance; the minimum distance on the true cylinder
const hole = sim.mates.features(PA.id, { entity: 'cylinder', limit: 1 })[0];
const left = sim.mates.features(PA.id, { kind: 'plane', normal: [-1, 0, 0], limit: 1 })[0];
const ph = sim.measure.between({ a: left, b: hole });
ok(ph.normal === 50 && ph.angle === 0 && ph.distance === 40 && near(ph.center, 50), `side face and the hole: normal distance 50 to its axis, angle 0, minimum distance 40 to the hole's surface (${ph.distance}, not the facets'), centre distance 50 (${ph.center})`);
const hc = sim.measure.entity(hole);
ok(hc.kind === 'cylinder' && hc.radius === 10 && hc.diameter === 20 && near(hc.length, 20) && near(hc.area, 2 * Math.PI * 10 * 20, 1e-3) && near3(hc.axis.map(Math.abs), [0, 0, 1]), `the hole as a cylindrical face: radius 10, Ø20, length 20, area 2πrh (${JSON.stringify(hc)})`);
const ang = sim.measure.between({ a: topA, b: hole });
ok(near(ang.angle, 90) && ang.normal === undefined, 'a face and an axis square to it: angle 90°, no normal distance');
const ang2 = sim.measure.between({ a: topA, b: left });
ok(near(ang2.angle, 90) && near(ang2.distance, 0), 'two faces at 90° sharing an edge: angle 90°, distance 0');

// ---- edges and vertices
const ring = sim.mates.features(PA.id, { entity: 'edge', radius: 10, limit: 1 })[0];
const ce = sim.measure.entity(ring);
ok(ce.kind === 'circle' && ce.radius === 10 && ce.diameter === 20 && ce.full && near(ce.length, 2 * Math.PI * 10, 1e-4), `the hole's rim as a circular edge: radius 10, Ø20, circumference 62.832 (${JSON.stringify(ce)})`);
const edges = sim.mates.features(PA.id, { entity: 'edge' }).filter(f => !f.radius && Math.abs(Math.abs(f.normal[0]) - 1) < 1e-6);
const le = sim.measure.entity(edges[0]);
ok(le.kind === 'line' && le.length === 100 && near(Math.hypot(...le.end.map((x, i) => x - le.start[i])), 100), `a straight edge along X: length 100 (${le.length})`);
const vA = sim.mates.features(PA.id, { entity: 'vertex', near: H.pt(PA.id, [100, 60, 20]).toArray(), limit: 1 })[0];
const vB = sim.mates.features(PB.id, { entity: 'vertex', near: H.pt(PB.id, [0, 0, 0]).toArray(), limit: 1 })[0];
const wA = H.pt(PA.id, [100, 60, 20]), wB = H.pt(PB.id, [0, 0, 0]);
const vv = sim.measure.between({ a: vA, b: vB });
ok(near(vv.distance, wA.distanceTo(wB)) && near(vv.center, wA.distanceTo(wB)) && near3(vv.delta, [wB.x - wA.x, wB.y - wA.y, wB.z - wA.z]) && vv.angle === undefined, `two vertices: Euclidean distance ${vv.distance} and dX/dY/dZ ${vv.delta} equal to the vertices' world points`);
const rv = sim.measure.between({ a: ring, b: vB });
const rimTop = new H.V(...ce.center), dxy = Math.hypot(wB.x - rimTop.x, wB.y - rimTop.y) - 10, dz = wB.z - rimTop.z;
ok(near(rv.distance, Math.hypot(dxy, dz)), `a circular edge and a vertex: the distance to the true circle (${rv.distance} vs ${Math.hypot(dxy, dz).toFixed(4)})`);
const oo = sim.measure.between({ a: { item: PA.id, origin: true }, b: { item: PB.id, origin: true } });
ok(near3(oo.delta, pb.map((x, i) => x - pa[i])) && oo.a.kind === 'origin' && near3(oo.a.point, pa), 'two component origins: dX/dY/dZ between them');
ok(near(sim.measure.between({ a: { point: [0, 0, 0] }, b: { point: [3, 4, 0] } }).distance, 5), '{ point } refs');

// ---- picking: a third pick starts over, remove, clear, Add Origin
sim.measure.clear(); sim.measure.pick(vA); sim.measure.pick(vB); st = sim.measure.pick(ring);
ok(st.selections.length === 1 && st.entities[0].kind === 'circle', 'a third pick starts a new measurement');
sim.measure.pick(vB); st = sim.measure.remove(0);
ok(st.selections.length === 1 && st.entities[0].kind === 'vertex', 'remove(0) drops the first selection');
d.getElementById('msOrg').value = PA.id; d.getElementById('msOrgAdd').click();
st = sim.measure.state();
ok(st.selections.length === 2 && /^Origin · blockA/.test(st.selections[1]) && st.between, 'Add Origin in the PropertyManager picks a component origin · ' + st.selections.join(' / '));
d.querySelector('[data-mdel="0"]').click();
ok(sim.measure.state().selections.length === 1, 'the × on a selection row removes it');
d.getElementById('msClear').click();
ok(sim.measure.state().selections.length === 0 && d.getElementById('measLbl').hidden, 'Clear Selections empties it and hides the label');

// ---- options: decimals and Show XYZ
sim.measure.pick(topA); sim.measure.pick(botB);
const dec = d.querySelector('[data-mso="dec"]'); dec.value = '1'; dec.dispatchEvent(new w.Event('change', { bubbles: true }));
ok(txt('distance') === '40.0 mm' && d.getElementById('measLbl').textContent === 'Dist 40.0 mm', 'Decimal places 1: 40.0 mm');
const n0 = ovl.children.length, xyz = d.querySelector('[data-mso="xyz"]'); xyz.checked = true; xyz.dispatchEvent(new w.Event('change', { bubbles: true }));
ok(ovl.children.length === n0 + 3, 'Show XYZ draws dX, dY and dZ');

// ---- results follow a part that moved, and Undo
sim.assembly.update(PB.id, { pos: [0, 0, 80], rot: [0, 0, 0] });
ok(near(sim.measure.state().between.distance, 60), 'plate B moved 20 mm up: the distance reads 60');
sim.app.undo();
ok(near(sim.measure.state().between.distance, 40) && S.meas.sel.length === 2, 'Undo: 40 again, the selections kept');

// ---- Esc closes it; the document and the Undo stack did not change
ok(JSON.stringify(S.doc) === doc0 && sim.app.state().undo === undo0, 'measuring changed nothing in the document or the Undo stack');
H.key('Escape');
ok(!S.meas && !bM.classList.contains('on') && !d.querySelector('#pane .hd h2')?.textContent.startsWith('Measure') && !A.scene.getObjectByName('measure').children.length, 'Esc closes Measure and its overlay');
ok(!sim.measure.close() && sim.measure.state().open === false, 'close() when closed: false; state() says it is closed');

// ---- other commands and Measure
sim.measure.open(); sim.measure.pick(topA);
A.openMate();
await H.sleep(80);
ok(S.mate && !S.meas, 'opening Mate closes Measure (one PropertyManager at a time)');
ok((await err(() => sim.measure.open())).code === 'REFUSED', 'sim.measure.open with a Mate PropertyManager open: REFUSED');
A.mateCancel();
sim.measure.open();
H.key('F1');
ok(sim.help.state().topic === 'measure', 'F1 in Measure opens the Measure help topic');
sim.help.close();
d.querySelector('[data-mhelp]').click();
ok(sim.help.state().open && sim.help.state().topic === 'measure', 'the ? in the PropertyManager header opens it too');
sim.help.close();
ok(sim.help.search('Measure').some(t => t.id === 'measure') && sim.help.search('Normal Distance').some(t => t.id === 'measure'), 'Help search finds Measure and Normal Distance');
sim.measure.close();

// ---- errors
ok((await err(() => sim.measure.pick(topA))).code === 'REFUSED', 'pick with Measure closed: REFUSED');
ok((await err(() => sim.measure.between({ a: topA }))).code === 'BAD_ARG', 'between without b: BAD_ARG');
ok((await err(() => sim.measure.between({ a: topA, b: { item: 'nope', face: 'top' } }))).code === 'NOT_FOUND', 'an unknown component: NOT_FOUND');
ok((await err(() => sim.measure.between({ a: topA, b: { point: [1, 2] } }))).code === 'BAD_ARG', 'a point that is not [x, y, z]: BAD_ARG');
ok((await err(() => sim.measure.entity({ item: PA.id }))).code === 'BAD_ARG', '{ item } alone: BAD_ARG (face or origin needed)');
ok((await err(() => sim.measure.entity({ ref: { ...topA.ref, mi: 9 } }))).code === 'BAD_ARG', 'a ref that is not on the part: BAD_ARG');
ok(sim.describe('measure').length === 8 && sim.describe('measure').every(e => e.example && e.summary), 'sim.describe lists the 8 Measure functions');

// ---- the Library environment (Add Motion)
ok(sim.assembly.addMotion() === 'library', 'Add Motion: the Library environment');
const tA = sim.mates.features(PA.id, { kind: 'plane', normal: [0, 0, 1], limit: 1 })[0], bB = sim.mates.features(PB.id, { kind: 'plane', normal: [0, 0, -1], limit: 1 })[0];
ok(sim.measure.open().open && sim.measure.pick(tA) && near(sim.measure.pick(bB).between.distance, 40), 'Measure works in the Library environment too');
sim.measure.close();
await sim.part.open();
ok((await err(() => sim.measure.open())).code === 'WRONG_MODE', 'Measure in Part: WRONG_MODE');
sim.app.setMode('line');
H.end();
