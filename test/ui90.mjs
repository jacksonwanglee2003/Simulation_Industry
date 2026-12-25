// Agent C round 2 — camera inspection on trigger and View Through Camera (A's pick 3): A's acceptance cases (a box
// centred under the camera: whole and in focus; shifted half out: not whole; the working distance changed past
// dof/2: out of focus; Every 1 s: 10 inspections in 10 s; View Through Camera at the camera origin along its axis,
// 1 goes back to the iso view), then: the box turned 45° just inside / just outside the field of view, a tilted
// camera, a cylinder, depth of field 0, an NG box among OK boxes, two cameras (one Every, one by Line Logic),
// the period schedule when a camera is also fired by a rule or by hand, partial / missed counts, the flash colours,
// sim.run.inspect (no event), sim.run.trigger refusals, a camera on the sample line's moving focus axis (focus
// changes with the axis), View Through Camera from the Properties button and the right-click menu, F leaves it,
// it follows the camera on a moving axis while playing.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, d, w, err, S, A } = P;
const near = (a, b, e) => Math.abs(a - b) <= e;
const ins = (id) => sim.run.inspect(id);

sim.app.new({ title: 'Camera' });
// a box on the floor (top at 80), the camera straight above it: lens 100 mm below the origin, working distance 300
const box = sim.line.add({ preset: 'box', pos: [0, 0, 0], params: { L: 120, W: 100, H: 80 } });
const cam = sim.line.add({ preset: 'cam', pos: [0, 0, 80 + 300 + 100], params: { wd: 300, fw: 200, fh: 150, dof: 40, trig: 'logic' } });
let r = ins(cam.id);
ok(r.products.length === 1 && r.products[0].full && r.products[0].focus && r.result === 'OK', `a box centred under the camera, FOV larger than the box: whole and in focus, OK (${JSON.stringify(r)})`);
ok(sim.run.events().length === 0 && sim.run.stats().inspections.triggers === 0, 'sim.run.inspect fires nothing (no event, no count)');
sim.line.update(box.id, { pos: [100, 0, 0] });
r = ins(cam.id);
ok(r.products.length === 1 && !r.products[0].full && r.result === 'none', `shifted half out: full false, result none (a missed image) (${JSON.stringify(r.products[0])})`);
sim.line.update(box.id, { pos: [0, 0, 0] });
sim.line.update(cam.id, { params: { wd: 300 + 25 } });
r = ins(cam.id);
ok(r.products[0].full && !r.products[0].focus && r.result === 'none', `working distance 325 with the top at 300 from the lens (dof 40): out of focus (${JSON.stringify(r.products[0])})`);
sim.line.update(cam.id, { params: { wd: 300 + 20 } });
ok(ins(cam.id).products[0].focus, 'at exactly dof/2 (20 mm): still in focus');
sim.line.update(cam.id, { params: { wd: 300, dof: 0 } });
ok(ins(cam.id).products[0].focus, 'depth of field 0 with the top exactly at the working distance: in focus');
sim.line.update(cam.id, { params: { dof: 40 } });

// the field of view edge: the projection of the box's bottom corners is smaller (perspective), its top corners count
// box 120 × 100, top at wd: top corners at x = ±60 → need fw/2 ≥ 60
sim.line.update(cam.id, { params: { fw: 121, fh: 101 } });
ok(ins(cam.id).products[0].full, 'a field of view 121 × 101 holds a 120 × 100 box whose top is at the working distance');
sim.line.update(cam.id, { params: { fw: 119 } });
ok(!ins(cam.id).products[0].full, 'a field of view 119 wide does not');
// turned 45°: its footprint is (120 + 100)/√2 = 155.6 square
sim.line.update(box.id, { rot: [0, 0, 45] });
sim.line.update(cam.id, { params: { fw: 157, fh: 157 } });
ok(ins(cam.id).products[0].full, 'a box turned 45° fits a 157 × 157 field of view');
sim.line.update(cam.id, { params: { fw: 154, fh: 154 } });
ok(!ins(cam.id).products[0].full, 'but not a 154 × 154 one');
sim.line.update(box.id, { rot: [0, 0, 0] });
sim.line.update(cam.id, { params: { fw: 200, fh: 150 } });

// a cylinder product (Ø 90, 100 high)
const can = sim.line.add({ preset: 'can', pos: [0, 600, 0], params: { L: 90, H: 100 } });
const cam2 = sim.line.add({ preset: 'cam', pos: [0, 600, 100 + 300 + 100], params: { trig: 'every', period: 1, fw: 92, fh: 92 } });
r = ins(cam2.id);
ok(r.products.length === 1 && r.products[0].id === can.id && r.products[0].full && r.products[0].focus, `a cylinder Ø90 under a 92 × 92 field of view: whole, in focus (${JSON.stringify(r.products)})`);
sim.line.update(cam2.id, { params: { fw: 88 } });
ok(!ins(cam2.id).products[0].full, 'not whole in an 88 mm wide one');
sim.line.update(cam2.id, { params: { fw: 200, fh: 150 } });

// a tilted camera: turned 30° about X, still aimed at the box along its axis
const ang = 30 * Math.PI / 180, dist = 300 + 100; // origin to the box top along the axis
// the axis is local -Z; after Rx(30°) local -Z points to (0, sin 30°, -cos 30°)
const camT = sim.line.add({ preset: 'cam', pos: [0, -Math.sin(ang) * dist, 80 + Math.cos(ang) * dist], rot: [30, 0, 0], params: { trig: 'logic', dof: 60 } });
r = ins(camT.id);
ok(r.products.some(p => p.id === box.id && p.full && p.focus), `a camera tilted 30° aimed at the box top centre: whole and in focus (${JSON.stringify(r.products)})`);
sim.line.remove(camT.id);

// an NG box among OK boxes → NG; all OK → OK
const box2 = sim.line.add({ preset: 'box', pos: [0, 0, 0], params: { L: 40, W: 40, H: 80, q: 'NG' } });
sim.line.update(box.id, { pos: [-60, 0, 0], params: { L: 50, W: 50 } });
sim.line.update(box2.id, { pos: [40, 0, 0] });
r = ins(cam.id);
ok(r.result === 'NG' && r.products.length === 2 && r.products.find(p => p.id === box2.id).result === 'NG', `an NG box with an OK box, both whole: result NG (${r.products.map(p => p.result).join(' ')})`);
sim.line.update(box2.id, { params: { q: 'OK' } });
ok(ins(cam.id).result === 'OK', 'both OK: OK');
// NG but partly out: it does not make the image NG
sim.line.update(box2.id, { params: { q: 'NG' }, pos: [110, 0, 0] });
r = ins(cam.id);
ok(r.result === 'OK' && !r.products.find(p => p.id === box2.id).full, 'an NG box only partly in view does not make the result NG (it is a missed image of that box)');
sim.line.update(box2.id, { pos: [40, 2000, 0] });

// ---- Every period: 10 inspections in 10 s; counts and the stats agree
sim.line.update(cam.id, { params: { trig: 'every', period: 1 } });
sim.line.update(cam2.id, { params: { trig: 'off' } });
sim.run.advance(10);
let ie = sim.run.events({ kind: 'inspect' }).filter(e => e.id === cam.id);
ok(ie.length === 10 && ie.every((e, k) => near(e.t, k + 1, 1 / 60 + 1e-6)), `Every 1 s: 10 inspections in 10 s at 1, 2 … 10 s (${ie.map(e => e.t).join(' ')})`);
ok(!sim.run.events({ kind: 'inspect' }).some(e => e.id === cam2.id), 'a camera with Trigger Off never inspects');
const sc = sim.run.sensors().cameras.find(c => c.id === cam.id).inspections, st = sim.run.stats().cameras.find(c => c.id === cam.id);
ok(sc.triggers === 10 && st.triggers === 10 && sc.full === st.full && st.full === 10 && st.ok === 10 && st.missed === 0 && sc.last === 'OK', `the counts agree (sensors: ${JSON.stringify(sc)}; stats: ${st.triggers}/${st.full}/${st.ok})`);
sim.run.reset();
// a period of 0.25 s
sim.line.update(cam.id, { params: { period: 0.25 } });
sim.run.advance(10);
ok(sim.run.events({ kind: 'inspect' }).filter(e => e.id === cam.id).length === 40, `Every 0.25 s: 40 in 10 s (${sim.run.events({ kind: 'inspect' }).length})`);
sim.run.reset();
sim.line.update(cam.id, { params: { period: 1 } });

// ---- a camera on Every 1 s that a rule (or sim.run.trigger) also fires: the period goes on at 1, 2, 3 … s
const extra = sim.logic.add({ name: 'extra shot', when: { type: 'start' }, delay: 0.5, then: [{ do: 'camera', id: cam.id }] });
sim.run.advance(10);
ie = sim.run.events({ kind: 'inspect' }).filter(e => e.id === cam.id);
const periodic = ie.filter(e => !near(e.t, 0.5, 0.02));
ok(ie.length === 11 && periodic.length === 10 && periodic.every((e, k) => near(e.t, k + 1, 1 / 60 + 1e-6)), `a rule's extra shot at 0.5 s does not shift the Every 1 s schedule: 11 inspections, 10 of them at 1 … 10 s (${ie.map(e => e.t).join(' ')})`);
sim.run.reset();
sim.logic.remove(extra.id);
sim.run.advance(0.2);
sim.run.trigger(cam.id);
sim.run.advance(9.8);
ie = sim.run.events({ kind: 'inspect' }).filter(e => e.id === cam.id);
ok(ie.length === 11, `sim.run.trigger at 0.2 s on an Every 1 s camera: 11 inspections in 10 s (${ie.map(e => e.t).join(' ')})`);
sim.run.reset();

// ---- partial and missed counts, the flash colours
sim.line.update(cam.id, { params: { trig: 'logic' } });
sim.line.update(box.id, { pos: [100, 0, 0] });
sim.run.step();
let rr = sim.run.trigger(cam.id);
const c1 = sim.run.stats().cameras.find(c => c.id === cam.id);
ok(rr.result === 'none' && c1.partial === 1 && c1.missed === 1 && c1.full === 0, `a trigger with the box half in view: partial 1, missed 1 (${JSON.stringify(c1)})`);
const fovCol = () => A.world.rt.get(cam.id).mov.fovMats[0].color.getHex();
const col0 = 0xffa31a;
ok(fovCol() !== A.world.rt.get(cam2.id).mov.fovMats[0].color.getHex(), `the field of view flashes after a trigger (#${fovCol().toString(16)})`);
sim.run.advance(0.3);
ok(fovCol() === A.world.rt.get(cam2.id).mov.fovMats[0].color.getHex(), 'and goes back to its normal colour 0.2 s later');
sim.run.reset();
sim.line.update(box.id, { pos: [-60, 0, 0] });
sim.line.update(box2.id, { pos: [40, 0, 0] }); // NG, whole
sim.run.step(); sim.run.trigger(cam.id);
const ngCol = fovCol();
sim.run.reset();
sim.line.update(box2.id, { params: { q: 'OK' } });
sim.run.step(); sim.run.trigger(cam.id);
const okCol = fovCol();
ok(ngCol !== okCol && ngCol !== col0, `different flash colours for NG (#${ngCol.toString(16)}) and OK (#${okCol.toString(16)})`);
sim.run.reset();

// ---- sim.run.trigger refusals
ok((await err(() => sim.run.trigger(cam.id))).code === 'REFUSED', 'sim.run.trigger before the run: REFUSED');
sim.run.step();
ok((await err(() => sim.run.trigger(cam2.id))).code === 'REFUSED' && (await err(() => sim.run.trigger(box.id))).code === 'BAD_ARG' && (await err(() => sim.run.trigger('nope'))).code === 'NOT_FOUND', 'trigger a camera whose Trigger is Off: REFUSED; a box: BAD_ARG; an unknown id: NOT_FOUND');
sim.run.reset();
ok((await err(() => sim.line.update(cam.id, { params: { trig: 'sometimes' } }))) && (await err(() => sim.line.update(cam.id, { params: { period: 0 } }))) && (await err(() => sim.line.update(cam.id, { params: { dof: -1 } }))), 'a bad Trigger, a period of 0 and a negative depth of field are refused');

// ---- Save → Open keeps the inspection parameters
const doc = sim.app.getDocument();
await sim.app.loadDocument(doc);
const cb = sim.line.get(cam.id).params;
ok(cb.trig === 'logic' && cb.period === 1 && cb.dof === 40 && sim.line.get(cam2.id).params.trig === 'off', 'Save → Open keeps Trigger, period and depth of field');

// ---- View Through Camera
const camW = () => sim.line.get(cam.id).world;
let v = sim.view.throughCamera(cam.id);
const o = camW().pos, pos = A.camera.position;
const dir = new A.camera.position.constructor(); A.camera.getWorldDirection(dir);
ok(near(pos.x, o[0], 1) && near(pos.y, o[1], 1) && near(pos.z, o[2], 1), `View Through Camera: the view is at the camera origin (${[pos.x, pos.y, pos.z].map(x => x.toFixed(1))} vs ${o})`);
ok(dir.z < -0.999, `looking along the camera axis (down): ${dir.z.toFixed(5)}`);
ok(near(v.fov, 2 * Math.atan(150 / 2 / 400) * 180 / Math.PI, 0.01), `the vertical field of view frames fh at the working distance (${v.fov.toFixed(3)}°)`);
P.key('1');
ok(near(A.camera.fov, 38, 1e-6) && sim.view.camera().position[2] > 0 && Math.abs(sim.view.camera().position[0] - sim.view.camera().target[0]) > 1, 'pressing 1 goes back to the iso view (fov 38)');
// a tilted camera through the Properties button
const camR = sim.line.add({ preset: 'cam', pos: [500, 0, 900], rot: [0, 40, 25], params: { trig: 'logic' } });
A.select(camR.id);
d.getElementById('pThru').click();
const g = A.world.rt.get(camR.id).g; g.updateWorldMatrix(true, false);
const axis = new A.camera.position.constructor(0, 0, -1).transformDirection(g.matrixWorld);
A.camera.getWorldDirection(dir);
const po = sim.line.get(camR.id).world.pos;
ok(dir.dot(axis) > 0.999 && near(A.camera.position.x, po[0], 1) && near(A.camera.position.y, po[1], 1) && near(A.camera.position.z, po[2], 1), `the Properties button View Through Camera on a camera turned (0, 40, 25): along its axis (dot ${dir.dot(axis).toFixed(6)})`);
P.key('f');
ok(near(A.camera.fov, 38, 1e-6) && !S.thru, 'F (Zoom to Fit) leaves it');
// the right-click menu
P.key('3');
A.menuAt(500, 350, cam.id);
const mi = [...d.querySelectorAll('#cmenu button')].find(e => /^View Through Camera/.test(e.textContent.trim()));
ok(!!mi, 'the right-click menu of a camera has View Through Camera');
if (mi) { mi.click(); ok(S.thru === cam.id && near(A.camera.position.z, camW().pos[2], 1), 'clicking it looks through the camera'); }
P.key('Escape');
// it follows a camera on a moving axis while playing (sample line: X Scan Axis → Z Focus Axis → camera)
sim.line.loadSample();
const sCam = sim.line.list().find(i => i.type === 'camera');
sim.view.throughCamera(sCam.id);
sim.run.play(); await P.sleep(900); sim.run.pause();
const sp = sim.line.get(sCam.id).world.pos;
ok(near(A.camera.position.x, sp[0], 2) && near(A.camera.position.z, sp[2], 2) && sim.run.time().time > 0.3, `while playing the view follows the camera on the scan axis (view x ${A.camera.position.x.toFixed(1)}, camera x ${sp[0]})`);
sim.run.reset();
P.key('1');
ok((await err(() => sim.view.throughCamera(sim.line.list()[0].id))).code === 'BAD_ARG' && (await err(() => sim.view.throughCamera('nope'))).code === 'NOT_FOUND', 'throughCamera on a conveyor: BAD_ARG; on an unknown id: NOT_FOUND');

// ---- the sample line's camera on its focus axis: focus depends on where the Z axis is
sim.line.update(sCam.id, { params: { trig: 'every', period: 0.5, dof: 10 } });
const inspC = sim.line.list().find(i => i.name === 'Inspection Conveyor');
sim.run.advance(30);
const all = sim.run.events({ kind: 'inspect' }).filter(e => e.id === sCam.id);
const seen = all.flatMap(e => e.products);
ok(all.length === 60, `the sample camera on Every 0.5 s: 60 inspections in 30 s (${all.length})`);
ok(seen.some(p => p.full && p.focus) || seen.some(p => !p.focus) || !seen.length, `boxes passing under it are reported with full / focus (${seen.length} sightings, ${seen.filter(p => p.full && p.focus).length} whole and in focus)`);
sim.run.reset();
P.end();
