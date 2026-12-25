// Camera inspection and View Through Camera in the app: the camera's Inspection fields (Trigger, Trigger every,
// Depth of field); A's acceptance cases through window.sim (a box centred under the camera: full and in focus,
// shifted half outside: partly, the working distance changed: out of focus; Trigger every 1 s: 10 inspections in
// 10 s); the live line and the field of view flash; View Through Camera from the Properties button, the right-click
// menu and sim.view.throughCamera: the view's camera at the camera's origin (±1 mm), looking along its axis
// (dot > 0.999), the field of view framing fh at the working distance; the key 1 (Isometric) restores the view.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, d, w, err, S, A, key } = P;
const pane = () => d.getElementById('pane');
sim.app.new({ title: 'Camera test' });
const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 2000, run: 0 } });     // stopped, belt top at 750
const box = sim.line.add({ preset: 'box', on: conv.id, pos: [0, 0, 0] });                       // 120 × 100 × 80
const cam = sim.line.add({ preset: 'cam', pos: [0, 0, 750 + 80 + 100 + 300] });                  // lens 300 above the box top

// ---- Properties
A.select(cam.id);
ok(/Inspection/.test(pane().textContent) && pane().querySelector('[data-k="p.trig"]') && pane().querySelector('[data-k="p.dof"]'), 'the camera has an Inspection group: Trigger, Depth of field');
ok([...pane().querySelector('[data-k="p.trig"]').options].map(o => o.textContent).join(' | ') === 'Off (no inspection) | Every period | By Line Logic', 'Trigger: Off (no inspection), Every period, By Line Logic');
ok(!pane().querySelector('[data-k="p.period"]'), 'Trigger every shows only for Every period');
const sel = pane().querySelector('[data-k="p.trig"]'); sel.value = 'every'; sel.dispatchEvent(new w.Event('change', { bubbles: true }));
ok(S.doc.items.find(i => i.id === cam.id).p.trig === 'every' && pane().querySelector('[data-k="p.period"]'), 'choosing Every period (one Undo step) shows Trigger every');
ok(sim.line.types().find(t => t.type === 'camera').params.some(p => p.key === 'dof' && p.unit === 'mm') && sim.line.types().find(t => t.type === 'conveyor').params.some(p => p.key === 'ngEvery'), 'sim.line.types() describes the new parameters (dof, trig, period, ngEvery, q)');

// ---- A's acceptance cases
let r = sim.run.inspect(cam.id);
ok(r.products.length === 1 && r.products[0].id === box.id && r.products[0].full && r.products[0].focus && r.result === 'OK', 'sim.run.inspect: the box centred under the camera is full and in focus');
sim.line.update(box.id, { pos: [100, 0, 0] });
r = sim.run.inspect(cam.id); ok(r.products.length === 1 && !r.products[0].full && r.result === 'none', 'shifted half outside: full false');
sim.line.update(box.id, { pos: [0, 0, 0] }); sim.line.update(cam.id, { params: { wd: 360 } });
r = sim.run.inspect(cam.id); ok(r.products[0].full && !r.products[0].focus, 'the working distance changed (top beyond dof/2): focus false');
sim.line.update(cam.id, { params: { wd: 300, trig: 'every', period: 1 } });
sim.run.advance(10);
const ins = sim.run.events({ kind: 'inspect' });
ok(ins.length === 10 && ins.every(e => e.result === 'OK' && e.products[0].full && e.products[0].focus), 'Trigger every 1 s: 10 inspect events in 10 s, each OK');
const c = sim.run.sensors().cameras.find(x => x.id === cam.id);
ok(c.inspections.triggers === 10 && c.inspections.full === 10 && c.inspections.ok === 10 && c.inspections.last === 'OK', 'sim.run.sensors().cameras: the inspections so far');
A.select(cam.id);
ok(/Inspections 10 \(whole 10, partly 0, missed 0; last OK\)/.test(d.getElementById('live').textContent), 'Properties: Inspections 10 (whole 10, partly 0, missed 0; last OK)');
const tr = sim.run.trigger(cam.id);
ok(tr.result === 'OK' && sim.run.events({ kind: 'inspect' }).length === 11, 'sim.run.trigger fires it now (an 11th inspection)');
const mats = A.world.rt.get(cam.id).mov.fovMats;
ok(mats[0].color.getHex() === 0x30d158, 'its field of view flashes green (OK)');
sim.run.reset();
ok(sim.run.sensors().cameras[0].inspections.triggers === 0 && A.world.rt.get(cam.id).mov.fovMats[0].color.getHex() === 0x5aa2ff, 'Reset clears the counts (the field of view is blue)');
ok((await err(() => sim.run.trigger(cam.id))).code === 'REFUSED' && (await err(() => sim.run.inspect(conv.id))).code === 'BAD_ARG', 'trigger before a run: REFUSED; inspect on a conveyor: BAD_ARG');

// ---- View Through Camera
const camW = sim.line.get(cam.id).world.pos;
const thru = sim.view.throughCamera(cam.id);
const dir = [thru.target[0] - thru.position[0], thru.target[1] - thru.position[1], thru.target[2] - thru.position[2]], L = Math.hypot(...dir);
ok(Math.hypot(thru.position[0] - camW[0], thru.position[1] - camW[1], thru.position[2] - camW[2]) <= 1, `sim.view.throughCamera: the view's camera is at the camera's origin (${thru.position.map(v => v.toFixed(1))})`);
ok(-dir[2] / L > 0.999, `looking along the camera's axis (down): dot ${(-dir[2] / L).toFixed(6)}`);
const fovExp = 2 * Math.atan(150 / 2 / 400) * 180 / Math.PI;
ok(Math.abs(thru.fov - fovExp) < 1e-6 && S.thru === cam.id, `its field of view frames the 150 mm field of view height at 300 + 100 mm (${thru.fov.toFixed(2)}°)`);
key('1');
ok(A.camera.fov === 38 && !S.thru && Math.abs(sim.view.camera().fov - 38) < 1e-9, 'the key 1 (Isometric) leaves it: field of view back to 38°');
A.select(cam.id);
const pb = d.getElementById('pThru'); ok(pb && /View Through Camera/.test(pb.textContent), 'the camera\'s Properties have a View Through Camera button');
pb.click(); ok(S.thru === cam.id && Math.abs(A.camera.position.z - camW[2]) <= 1, 'the button looks through the camera');
d.getElementById('bFit').click(); ok(A.camera.fov === 38 && !S.thru, 'Zoom to Fit leaves it');
A.menuAt(10, 10, cam.id);
const mi = [...d.querySelectorAll('#cmenu button')].find(b => /View Through Camera/.test(b.textContent));
ok(mi, 'the right-click menu of a camera has View Through Camera');
mi.click(); ok(S.thru === cam.id, 'and it looks through the camera');
// a camera on a moving axis: while playing, the view follows it
sim.view.set('iso');
d.getElementById('bDemo').click(); const sample = S.doc.items.find(i => i.type === 'camera');
sim.view.throughCamera(sample.id);
sim.run.play(); await P.sleep(400); sim.run.pause();
const now = sim.line.get(sample.id).world.pos;
ok(S.thru === sample.id && Math.hypot(A.camera.position.x - now[0], A.camera.position.y - now[1], A.camera.position.z - now[2]) <= 2, 'while playing, the view follows the camera on its scan axis');
A.controls.dispatchEvent({ type: 'start' }); ok(!S.thru, 'turning the view by hand stops following');
sim.run.reset(); sim.view.set('iso');
ok((await err(() => sim.view.throughCamera(S.doc.items.find(i => i.type === 'conveyor').id))).code === 'BAD_ARG' && (await err(() => sim.view.throughCamera('nope'))).code === 'NOT_FOUND', 'sim.view.throughCamera of a conveyor: BAD_ARG; of no component: NOT_FOUND');
P.end();
