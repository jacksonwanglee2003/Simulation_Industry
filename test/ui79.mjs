// Measure in Layout (the production line, equipment built from meshes, not the CAD kernel): a box's top and
// bottom faces, the box standing on the belt, a cylinder product's axis (radius, diameter, length), a face and
// that axis (normal distance; minimum distance on the true cylinder), the camera's origin to the box top
// (working distance), a face clicked with the mouse, results that follow the box during a run, Esc, the
// document and Undo unchanged.
// Then a regression: an assembly saved to the library under another name ("Gear plate", the assembly is
// titled "Mechanism") keeps the entry's name through Save to Library with update, Add Motion and Save to
// Library from the Library environment (API and buttons); renaming it in the Library environment's title box
// still renames it.
import { asmHarness } from './lib/asm-harness.mjs';

const H = await asmHarness({ env: null });
const { ok, w, d, S, A } = H, sim = w.sim;
const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e;

// ---- Layout
sim.app.setMode('line');
sim.app.new({ title: 'Measure line' });
const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0] });
const box = sim.line.add({ preset: 'box', on: conv.id, pos: [-400, 0, 0] });
const can = sim.line.add({ preset: 'can', on: conv.id, pos: [300, 0, 0] });
const cam = sim.line.add({ preset: 'cam', pos: [-400, 0, 1200] });
const doc0 = JSON.stringify(S.doc), undo0 = sim.app.state().undo;
const bTop = sim.mates.features(box.id, { kind: 'plane', normal: [0, 0, 1], limit: 1 })[0];
const bBot = sim.mates.features(box.id, { kind: 'plane', normal: [0, 0, -1], limit: 1 })[0];
const belt = sim.mates.features(conv.id, { kind: 'plane', normal: [0, 0, 1], near: [0, 0, 800], limit: 1 })[0];
const tb = sim.measure.between({ a: bTop, b: bBot });
ok(tb.normal === 80 && tb.distance === 80 && tb.angle === 0 && near(tb.a.area, 120 * 100), `the box's top and bottom faces: 80 mm apart (its height), top face area 12000 mm² (${JSON.stringify([tb.normal, tb.distance, tb.a.area])})`);
const ob = sim.measure.between({ a: bBot, b: belt });
ok(near(ob.distance, 0) && near(ob.normal, 0), `the box stands on the belt: its bottom face is 0 mm from the belt (${ob.distance})`);
ok(sim.measure.between({ a: { item: box.id, face: 'top' }, b: { item: box.id, face: 'bottom' } }).normal === 80, "{ item, face } refs on equipment");
const axis = sim.mates.features(can.id, { kind: 'axis', limit: 1 })[0];
const ca = sim.measure.entity(axis);
ok(ca.kind === 'cylinder' && near(ca.radius, 40) && near(ca.diameter, 80) && near(ca.length, 120, 1e-2) && near(Math.abs(ca.axis[2]), 1), `the cylinder product: radius 40, Ø80, length 120, vertical axis (${JSON.stringify(ca)})`);
const side = sim.mates.features(box.id, { kind: 'plane', normal: [1, 0, 0], limit: 1 })[0];
const sc = sim.measure.between({ a: side, b: axis });
const gap = sim.line.get(can.id).world.pos[0] - (sim.line.get(box.id).world.pos[0] + 60);
ok(near(sc.normal, gap) && near(sc.distance, gap - 40) && sc.angle === 0, `the box's side face and the product's axis: normal distance ${sc.normal} (${gap}), minimum distance ${sc.distance} on the true cylinder (${gap - 40}), angle 0`);
const wd = sim.measure.between({ a: { item: cam.id, origin: true }, b: bTop });
const camZ = sim.line.get(cam.id).world.pos[2];
ok(near(wd.normal, camZ - bTop.point[2]) && near(wd.delta[2], bTop.point[2] - camZ), `the camera origin to the box top: normal distance ${wd.normal} (the working distance from the camera origin), dZ ${wd.delta[2]}`);

// a face clicked with the mouse
sim.view.setCamera({ position: [-700, -600, 1100], target: [-400, 0, 780] });
const idleDraws = async () => { await H.sleep(300); const n = A.renderStats.draws; await H.sleep(900); return A.renderStats.draws - n; };
const draws0 = await idleDraws();
d.getElementById('bMeasure').click();
ok(S.meas && d.getElementById('bMeasure').classList.contains('on'), 'Measure opens in Layout');
const [x, y] = H.scr3([bTop.point[0] - 20, bTop.point[1] - 20, bTop.point[2]]);
H.cv.dispatchEvent(H.pe('pointerdown', x, y)); H.cv.dispatchEvent(H.pe('pointerup', x, y, { buttons: 0 }));
let st = sim.measure.state();
ok(st.selections.length === 1 && S.meas.sel[0].id === box.id && st.entities[0].kind === 'plane' && near(st.entities[0].area, 12000), 'a click picks the box top: a planar face of 12000 mm² · ' + st.selections.join(' / '));
ok(JSON.stringify(S.doc) === doc0, 'the click did not move anything');
st = sim.measure.pick({ item: cam.id, origin: true });
const dx0 = st.between.delta[0];

// results follow the box during a run
sim.run.advance(1);
const dx1 = sim.measure.state().between.delta[0];
ok(near(Math.abs(dx1 - dx0), 150, 1), `during a run the results follow the box (dX ${dx0} → ${dx1}: 150 mm in 1 s)`);
sim.run.reset();
ok(near(sim.measure.state().between.delta[0], dx0), 'Reset: back to where it was');
const draws1 = await idleDraws();
ok(draws1 <= draws0 + 2, `idle with Measure open and its label shown: no more redraws than without it (${draws1} vs ${draws0} in 0.9 s)`);
H.key('Escape');
ok(!S.meas && !d.getElementById('bMeasure').classList.contains('on'), 'Esc closes Measure');
ok(JSON.stringify(S.doc) === doc0 && sim.app.state().undo === undo0, 'the line and its Undo stack did not change');

// ---- regression: Save to Library keeps the entry's name (Add Motion on an assembly saved under another name)
await sim.assembly.open();
sim.assembly.new({ title: 'Mechanism' });
const sk = H.rect(0, 0, 120, 80); w.__app.sketch.addCircle(sk, [60, 40], 8);
await sim.assembly.insert({ part: H.part('plate', sk, 10) });
const e1 = sim.assembly.saveToLibrary({ name: 'Gear plate', category: 'Test' });
ok(e1.name === 'Gear plate' && S.doc.title === 'Mechanism', 'saved to the library as "Gear plate" (the assembly is titled "Mechanism")');
const e2 = sim.assembly.saveToLibrary({ update: true });
ok(e2.id === e1.id && e2.name === 'Gear plate' && e2.version === 2, `Save to Library with update keeps the name: ${e2.name}, version ${e2.version}`);
ok(sim.assembly.addMotion() === 'library' && S.doc.title === 'Gear plate' && d.getElementById('title').value === 'Gear plate', `Add Motion: the Library environment is titled after the entry (${S.doc.title})`);
const e3 = sim.library.save();
ok(e3.id === e1.id && e3.name === 'Gear plate' && !sim.library.list({ search: 'Mechanism' }).length, `Save to Library there updates "Gear plate" and does not rename it (${e3.name})`);
// the same with the buttons
await sim.assembly.open();
ok(S.doc.title === 'Mechanism' && S.doc.fromLib && S.doc.fromLib.id === e1.id, 'the assembly is still "Mechanism", linked to the entry');
d.getElementById('bAsmLib').click();
ok(sim.app.getMode() === 'library' && S.doc.title === 'Gear plate', 'the Add Motion button: titled "Gear plate"');
d.getElementById('bDsgSave').click();
const e4 = sim.library.get(e1.id);
ok(sim.app.getMode() === 'line' && e4.name === 'Gear plate' && e4.version > e3.version, `the Save to Library button keeps the name (${e4.name}, version ${e4.version})`);
// a name typed in the title box still renames it
await sim.assembly.open(); sim.assembly.addMotion();
const t = d.getElementById('title'); t.value = 'Gear plate v2'; t.dispatchEvent(new w.Event('change', { bubbles: true }));
d.getElementById('bDsgSave').click();
ok(sim.library.get(e1.id).name === 'Gear plate v2', 'a name typed in the title box renames the entry (the user renamed it)');
H.end();
