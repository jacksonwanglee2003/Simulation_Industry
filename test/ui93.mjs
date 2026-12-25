// Agent C round 2 — Measure in Layout (A's pick 6), equipment built from meshes: boxes of known size on the floor
// and on a belt (faces, areas, normal distances, angles), a box turned 30° (angle between side faces), a cylinder
// product (radius, length, the axis to a face), origins (distance, dX/dY/dZ), points; picking the same face twice
// toggles it off, a third pick starts a new measurement; results follow a box moving on a belt and a camera on the
// sample line's moving axis, Reset puts them back; deleting a measured component drops it; the Results cells equal
// sim.measure.state() and follow Decimal places; Add Origin, ×, Clear Selections; Esc in the decimals box does not
// close; F1 opens the Measure topic and Esc closes Help first; nothing changes the line or the Undo stack;
// Measure in Part: WRONG_MODE.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, d, w, err, S, A, key } = P;
const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e;
const pane = () => d.getElementById('pane');
const face = (id, n, near) => sim.mates.features(id, { kind: 'plane', normal: n, ...(near ? { near } : {}), limit: 1 })[0];

sim.app.new({ title: 'Measure' });
const a = sim.line.add({ preset: 'box', pos: [0, 0, 0], params: { L: 200, W: 100, H: 50 } });
const b = sim.line.add({ preset: 'box', pos: [500, 300, 0], params: { L: 80, W: 60, H: 140 } });
const conv = sim.line.add({ preset: 'conv', pos: [0, 1500, 0], params: { L: 2000, v: 100, H: 750 } });
const onBelt = sim.line.add({ preset: 'box', on: conv.id, pos: [-500, 0, 0], params: { L: 120, W: 100, H: 80 } });
const can = sim.line.add({ preset: 'can', pos: [-600, 0, 0], params: { L: 90, H: 130 } });
const doc0 = JSON.stringify(S.doc), u0 = sim.app.state().undo;

// one box: top to bottom = its height, side to side = its length, areas
let m = sim.measure.between({ a: face(a.id, [0, 0, 1]), b: face(a.id, [0, 0, -1]) });
ok(m.normal === 50 && m.distance === 50 && m.angle === 0 && near(m.a.area, 200 * 100), `box 200×100×50: top to bottom 50, angle 0, top area 20000 (${m.normal}, ${m.a.area})`);
m = sim.measure.between({ a: face(a.id, [1, 0, 0]), b: face(a.id, [-1, 0, 0]) });
ok(m.normal === 200 && near(m.a.area, 100 * 50), `its end faces 200 apart, area 5000 (${m.normal}, ${m.a.area})`);
m = sim.measure.between({ a: face(a.id, [1, 0, 0]), b: face(a.id, [0, 0, 1]) });
ok(m.angle === 90 && m.normal === undefined && m.distance === 0, `a side face and the top: 90°, no normal distance, touching (${m.angle}, ${m.normal}, ${m.distance})`);
// two boxes: tops 90 apart in Z, the gap between facing faces
m = sim.measure.between({ a: face(a.id, [0, 0, 1]), b: face(b.id, [0, 0, 1]) });
ok(m.normal === 90 && m.angle === 0, `the two tops: 90 mm apart (heights 50 and 140): ${m.normal}`);
m = sim.measure.between({ a: face(a.id, [1, 0, 0]), b: face(b.id, [-1, 0, 0]) });
ok(m.normal === 500 - 40 - 100 && m.angle === 0, `facing ends: 360 mm apart (${m.normal})`);
ok(near(m.distance, Math.hypot(360, 300 - 30 - 50), 1e-3), `the minimum distance between those faces (offset 300 in Y): √(360² + 220²) = ${Math.hypot(360, 220).toFixed(3)} (${m.distance})`);
// origins: centre distance and dX/dY/dZ
m = sim.measure.between({ a: { item: a.id, origin: true }, b: { item: b.id, origin: true } });
ok(near(m.distance, Math.hypot(500, 300), 1e-6) && m.delta.join() === '500,300,0' && m.center === m.distance, `origins: ${m.distance} (√(500² + 300²)), delta ${m.delta}`);
m = sim.measure.between({ a: { point: [1, 2, 3] }, b: { point: [4, 6, 15] } });
ok(m.distance === 13 && m.delta.join() === '3,4,12', 'two points: 13, delta 3,4,12');
// the box on the belt: its bottom lies on the belt top
const beltTop = sim.mates.features(conv.id, { kind: 'plane', normal: [0, 0, 1] }).find(f => f.group === 'belt');
m = sim.measure.between({ a: face(onBelt.id, [0, 0, -1]), b: beltTop });
ok(near(m.distance, 0) && near(m.normal, 0), `the box on the belt touches it (${m.distance}, ${m.normal})`);
// sim.mates.features({ near }) on a point of the belt surface should give the belt's top face first
const nf = face(conv.id, [0, 0, 1], [-500, 1500, 750]);
ok(nf.group === 'belt', `features({ normal: [0,0,1], near: a point ON the belt top }) gives the belt top first (got ${nf.label} of ${nf.group} at ${nf.point.map(Math.round)})`);
m = sim.measure.between({ a: { item: onBelt.id, face: 'top' }, b: { point: [0, 0, 0] } });
ok(m.normal === 750 + 80, `the box top on the belt is 830 above the floor point (${m.normal})`);
// the cylinder product
const ax = sim.mates.features(can.id, { kind: 'axis', limit: 1 })[0];
const ce = sim.measure.entity(ax);
ok(ce.kind === 'cylinder' && near(ce.radius, 45) && near(ce.diameter, 90) && near(ce.length, 130, 1e-2), `the can: Ø90, length 130 (${ce.diameter}, ${ce.length})`);
m = sim.measure.between({ a: ax, b: face(a.id, [-1, 0, 0]) });
ok(near(m.normal, 600 - 100) && near(m.distance, 600 - 100 - 45, 0.05) && m.angle === 0, `the can's axis to the box's left face: normal 500, minimum 455 on the cylinder (${m.normal}, ${m.distance})`);
m = sim.measure.between({ a: ax, b: { item: a.id, origin: true } });
ok(near(m.normal, 600) && near(m.distance, 600 - 45, 0.05), `the can's axis to the box origin: 600 to the axis, ${m.distance} to the surface`);
// a box turned 30°: its +X face makes 30° with the other box's +X face
sim.line.update(b.id, { rot: [0, 0, 30] });
m = sim.measure.between({ a: face(a.id, [1, 0, 0]), b: face(b.id, [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6), 0]) });
ok(near(m.angle, 30, 1e-3) && m.normal === undefined, `a box turned 30°: its end face is at 30° to the other's (${m.angle})`);
m = sim.measure.between({ a: face(b.id, [0, 0, 1]), b: face(b.id, [0, 0, -1]) });
ok(m.normal === 140 && near(m.a.area, 80 * 60), 'turned, its height and top area are unchanged');
sim.app.undo();
ok(JSON.stringify(S.doc) === doc0 && sim.app.state().undo === u0, 'between / entity changed nothing (the line and Undo as before the turn)');

// ---- the PropertyManager
sim.measure.open();
const fTop = face(a.id, [0, 0, 1]), fBot = face(a.id, [0, 0, -1]);
let st = sim.measure.pick(fTop);
ok(st.open && st.selections.length === 1 && st.entities[0].kind === 'plane', 'one pick: one selection, a plane');
st = sim.measure.pick(fTop);
ok(st.selections.length === 0, 'picking the same face again removes it');
sim.measure.pick(fTop); st = sim.measure.pick(fBot);
ok(st.between && st.between.normal === 50, 'two picks: the measurement');
const cellV = k => ((pane().querySelector(`[data-mv="${k}"]`) || {}).textContent || '').replace(/\s*(mm|°)$/, '');
ok(cellV('normal') === '50.000' && cellV('distance') === '50.000' && /^0(\.0+)?$/.test(cellV('angle')), `Results cells: normal ${cellV('normal')}, distance ${cellV('distance')}, angle ${cellV('angle')}`);
ok(/Dist|50\.000/.test(d.getElementById('measLbl').textContent) && !d.getElementById('measLbl').hidden, `the label in the view: ${d.getElementById('measLbl').textContent}`);
const dec = pane().querySelector('[data-mso="dec"]'); dec.value = '1'; dec.dispatchEvent(new w.Event('change', { bubbles: true }));
ok(cellV('normal') === '50.0', `Decimal places 1: ${cellV('normal')}`);
dec.focus(); dec.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
ok(S.meas, 'Esc in the Decimal places box does not close Measure');
dec.blur();
st = sim.measure.pick({ item: b.id, origin: true });
ok(st.selections.length === 1 && st.entities[0].kind === 'origin', 'a third pick starts a new measurement');
const org = d.getElementById('msOrg'); org.value = a.id; d.getElementById('msOrgAdd').click();
st = sim.measure.state();
ok(st.selections.length === 2 && st.between.delta.join() === '-500,-300,0', `Add Origin (the box): delta ${st.between.delta}`);
pane().querySelector('[data-mdel="0"]').click();
ok(sim.measure.state().selections.length === 1, '× removes a selection');
d.getElementById('msClear').click();
ok(sim.measure.state().selections.length === 0, 'Clear Selections');
ok(((await err(() => sim.measure.unpick(3))) || {}).code === 'BAD_ARG', 'remove with an index past the selections (none picked): BAD_ARG');

// results follow a box carried by a belt; Reset puts them back
sim.measure.pick({ item: onBelt.id, origin: true }); sim.measure.pick({ point: [0, 1500, 750] });
const dx0 = sim.measure.state().between.delta[0];
sim.run.advance(2);
const dx1 = sim.measure.state().between.delta[0];
ok(near(dx0 - dx1, 200, 2), `the box moved 200 mm in 2 s at 100 mm/s: dX ${dx0} → ${dx1}`);
const cellDx = cellV('dx');
ok(cellDx && near(+cellDx.replace(/[^\d.-]/g, ''), dx1, 0.06), `the dX cell follows (${cellDx})`);
sim.run.reset();
ok(near(sim.measure.state().between.delta[0], dx0, 1e-6), 'Reset: back where it was');
// deleting a measured component drops its selection
sim.line.remove(onBelt.id);
st = sim.measure.state();
ok(st.open && st.selections.length === 1 && !P.errs.length, `deleting the measured box drops it (${st.selections.length} left), no error`);
sim.app.undo();
key('F1');
ok(sim.help.state().open && sim.help.state().topic === 'measure', 'F1 with Measure open: the Measure topic');
key('Escape');
ok(!sim.help.state().open && S.meas, 'Esc closes Help, Measure stays');
key('Escape');
ok(!S.meas && !sim.measure.state().open, 'a second Esc closes Measure');

// ---- the camera on the sample line's moving scan axis
sim.line.loadSample();
const sCam = sim.line.list().find(i => i.type === 'camera'), inspC = sim.line.list().find(i => i.name === 'Inspection Conveyor');
const ub = sim.app.state().undo, docS = JSON.stringify(S.doc);
sim.measure.open();
sim.measure.pick({ item: sCam.id, origin: true });
st = sim.measure.pick(face(inspC.id, [0, 0, 1], [500, 0, 800]));
const n0 = st.between.normal, x0 = st.between.points[0][0];
ok(near(n0, sim.line.get(sCam.id).world.pos[2] - 800, 1e-3), `the sample camera's origin is ${n0} mm above the inspection belt`);
sim.run.advance(1.5);
st = sim.measure.state();
ok(Math.abs(st.between.points[0][0] - x0) > 50, `while the scan axis moves, the measured point follows the camera (x ${x0} → ${st.between.points[0][0]})`);
sim.run.reset();
sim.measure.close();
ok(JSON.stringify(S.doc) === docS && sim.app.state().undo === ub, 'open, picks, a run, Reset, close: the line and the Undo stack unchanged');

// ---- Part
await sim.part.open();
ok((await err(() => sim.measure.open())).code === 'WRONG_MODE' && (await err(() => sim.measure.between({ a: { point: [0, 0, 0] }, b: { point: [1, 0, 0] } }))).code === 'WRONG_MODE' && sim.measure.state().open === false, 'Measure in Part: WRONG_MODE (state works and says closed)');
ok(d.getElementById('bMeasure').offsetParent === null || d.body.classList.contains('part') || getComputedStyleSafe(), 'the Measure button is not offered in Part');
function getComputedStyleSafe() { const s = w.getComputedStyle(d.getElementById('bMeasure')); return s.display === 'none' || s.visibility === 'hidden'; }
P.end();
