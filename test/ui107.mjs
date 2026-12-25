// Agent C round 5 — ui102 (an AI agent's script written from docs/API.md alone) run again with its two workarounds
// removed, now that the docs cover them: the camera is placed from what PLACEMENT and sim.line.get say (added with
// on, then moved so that its aim — the centre of the field at wd — is on the product top at the camera's x), and
// the Reject Pusher is added with on and no pos (it stands at the near belt edge) and moved along the belt only.
// The rest is ui102 as it was: the line runs 20 s, every NG is rejected, the CSV, a part, an assembly, the library.
import { asmHarness } from './lib/asm-harness.mjs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const H = await asmHarness({ env: null, setup(w) { w.HTMLCanvasElement.prototype.toDataURL = function (t) { return `data:${t || 'image/png'};base64,` + 'A'.repeat(300); }; } });
const { ok, w } = H, sim = w.sim;
const err = async fn => { try { await fn(); return null; } catch (e) { return e; } };
const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e;

// ======== 1. the line (Layout)
sim.app.setMode('line');
sim.app.new({ title: 'Inspection line' });
ok(sim.app.state().items === 0 && sim.app.getMode() === 'line', 'new line: empty, Layout');
// the presets and the conveyor's parameters, found the way the docs say (sim.line.presets / sim.line.types)
const pre = sim.line.presets().map(p => p.id);
ok(['convFeed', 'eye', 'cam', 'pusher'].every(p => pre.includes(p)), 'presets for a feeder conveyor, a photo eye, a camera and a pusher · ' + pre.join(' '));
const convParams = sim.line.types().find(t => t.type === 'conveyor').params.map(p => p.key);
ok(['feed', 'ngEvery', 'v', 'end'].every(k => convParams.includes(k)), 'the conveyor has feed, ngEvery, v and end');
const V = 200, EYE_X = 0, CAM_X = EYE_X - 60, PUSH_X = EYE_X + 500;
const conv = sim.line.add({ preset: 'convFeed', name: 'Infeed', pos: [0, 0, 0], params: { L: 3000, v: V, feed: 2, ngEvery: 3, end: 'remove' } });
const eye = sim.line.add({ preset: 'eye', name: 'PE1', on: conv.id, pos: [EYE_X, 0, 0] });
// the camera: added on the conveyor it hangs with its aim on the belt top (PLACEMENT, line.get lens / aim); move it to
// x CAM_X and up by the product height, so the aim is on the product top
const PH = sim.line.types().find(t => t.type === 'conveyor').params.find(p => p.key === 'fH').default;
const cam = sim.line.add({ preset: 'cam', name: 'CAM1', on: conv.id, params: { trig: 'logic' } });
const aim0 = sim.line.get(cam.id).aim, beltZ = sim.line.get(conv.id).world.pos[2] + sim.line.get(conv.id).params.H;
ok(near(aim0[2], beltZ), `added on the conveyor the camera aims at the belt top (aim z ${aim0[2]}, belt ${beltZ})`);
sim.line.move(cam.id, { by: [CAM_X - aim0[0], -aim0[1], PH] });
const aim1 = sim.line.get(cam.id).aim;
ok(near(aim1[0], CAM_X) && near(aim1[2], beltZ + PH), `moved up by the product height (${PH}) its aim is on the product top at x ${CAM_X} · ${JSON.stringify(aim1)}`);
// the pusher: added on the conveyor with no pos it stands at the near belt edge and pushes across; move it along X
const pusher = sim.line.add({ preset: 'pusher', name: 'Reject', on: conv.id });
ok(near(pusher.pos[1], -sim.line.get(conv.id).params.W / 2), `the pusher stands at the near belt edge (y ${pusher.pos[1]})`);
sim.line.move(pusher.id, { by: [PUSH_X - pusher.pos[0], 0, 0] });
ok(sim.line.list().length === 4 && sim.line.get(cam.id).params.trig === 'logic' && sim.line.get(conv.id).params.ngEvery === 3, 'four components, the camera Triggered by Line Logic, NG every 3rd');
const r1 = sim.logic.add({ name: 'Inspect at the eye', when: { type: 'sensor', id: eye.id, edge: 'on' }, then: [{ do: 'camera', id: cam.id }] });
const delay = (PUSH_X - CAM_X) / V;
const r2 = sim.logic.add({ name: 'Reject NG', when: { type: 'camera', id: cam.id, result: 'NG' }, delay, then: [{ do: 'pusher', id: pusher.id }] });
ok(r1.enabled === true && r2.enabled === true && r1.fired === 0 && !sim.logic.check().length, 'two rules, enabled, fine (logic.check empty) · ' + JSON.stringify(sim.logic.check()));
ok(r2.delay === delay && /NG/.test(r2.text), `the reject rule waits ${delay} s · ${r2.text}`);

// ======== 2. run 20 s, read the statistics and the CSV
const t = sim.run.advance(20);
ok(t.time === 20 && t.state === 'paused', 'advance(20): 20 s, paused');
const s = sim.run.stats();
ok(s.fed >= 9 && s.fedNG >= 3 && s.fedNG === Math.floor(s.fed / 3), `fed ${s.fed}, NG ${s.fedNG} (every 3rd)`);
ok(s.inspectionTotals.triggers === s.photoEyes[0].count && s.inspectionTotals.full === s.inspectionTotals.triggers, `every product at the eye was inspected whole (${s.inspectionTotals.triggers} triggers, ${s.inspectionTotals.full} whole, ${s.inspectionTotals.partial} partly)`);
const evs = sim.run.events();
const insp = evs.filter(e => e.kind === 'inspect'), rej = evs.filter(e => e.kind === 'reject'), gone = evs.filter(e => e.kind === 'remove');
const ngIds = new Set(insp.filter(e => e.result === 'NG').flatMap(e => e.products.filter(p => p.result === 'NG').map(p => p.id)));
const passedNG = gone.filter(e => ngIds.has(e.id));
const ngInsp = insp.filter(e => e.result === 'NG'), due = ngInsp.filter(e => e.t + delay + 1 < 20), insNG = ngInsp.length;
ok(due.length >= 1 && rej.length === due.length && rej.every(e => ngIds.has(e.product)), `every NG seen in time was rejected (NG inspections at ${ngInsp.map(e => e.t).join(', ')} s; due by 20 s ${due.length}, rejects ${rej.length})`);
ok(!passedNG.length && s.rejectedNG === s.rejected, `no NG product left the line at the belt end (${gone.length} removed, ${passedNG.length} NG among them; rejected ${s.rejected}, NG ${s.rejectedNG})`);
ok(s.rules.find(r => r.id === r1.id).fired === insp.length && s.rules.find(r => r.id === r2.id).fired === insNG, 'the rules fired once per product / per NG');
const csv = sim.run.exportCsv();
const lines = csv.text.trim().split('\n');
ok(lines[0] === 't,kind,item,product,from,to,state,result,detail' && lines.length - 1 === evs.length && csv.rows === evs.length && /\.csv$/.test(csv.name), `CSV: the header the docs give, one row per event (${csv.rows})`);
ok(lines.filter(l => l.split(',')[1] === 'reject').length === rej.length, 'CSV reject rows = reject events');

// ======== 3. a distance, a picture
sim.run.reset();
const d1 = sim.measure.between({ a: { item: eye.id, origin: true }, b: { item: pusher.id, origin: true } });
ok(near(d1.distance, Math.hypot(PUSH_X - EYE_X, sim.line.get(pusher.id).pos[1])) && near(d1.delta[0], PUSH_X - EYE_X), `measure eye → pusher origins: ${d1.distance} mm, dX ${d1.delta[0]}`);
const belt = sim.mates.features(conv.id, { kind: 'plane', normal: [0, 0, 1], near: [0, 0, 800], limit: 1 })[0];
const d2 = sim.measure.between({ a: belt, b: { point: [0, 0, 0] } });
ok(near(d2.distance, 750) && near(d2.normal, 750), `the belt top is 750 mm above the floor (${d2.distance}, normal ${d2.normal})`);
const shot = sim.view.screenshot({ width: 640 });
ok(/^data:image\/png;base64,/.test(shot.dataUrl) && shot.width === 640 && shot.type === 'image/png', 'a screenshot: a PNG data URL, 640 wide');
const lineDoc = sim.app.getDocument();

// ======== 4. a part: a block with a hole
await sim.part.open();
sim.part.new({ name: 'Block' });
const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [80, 40] }] });
const ex = await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 30 });
ok(ex.ok && near(sim.part.get().volume, 80 * 40 * 30, 1), `Boss-Extrude 80 × 40 × 30 · volume ${sim.part.get().volume}`);
const top = (await sim.part.faces({ normal: [0, 0, 1] }))[0];
const hole = await sim.part.addFeature({ type: 'hole', face: top.ref, pts: [[40, 20, 30]], dia: 10, end: 'through' });
ok(hole.ok && near(sim.part.get().volume, 80 * 40 * 30 - Math.PI * 25 * 30, 2), `a Ø10 through hole · volume ${sim.part.get().volume}`);
const blockDoc = sim.app.getDocument();
ok(blockDoc.kind === 'part', 'getDocument in Part: the .part.json');

// ======== 5. an assembly: two blocks, mated, STEP, Library
await sim.assembly.open();
sim.assembly.new({ title: 'Block pair' });
const [a] = await sim.assembly.insert({ part: blockDoc, name: 'Block' });
const [b] = await sim.assembly.insert({ part: blockDoc, name: 'Block' });
ok(a.fixed && !b.fixed && sim.assembly.list().length === 2, 'two blocks: the first fixed, the second free');
const down = sim.mates.features(b.id, { kind: 'plane', normal: [0, 0, -1], limit: 1 })[0];
const up = sim.mates.features(a.id, { kind: 'plane', normal: [0, 0, 1], limit: 1 })[0];
const m1 = sim.mates.add({ type: 'coin', refs: [down.ref, up.ref] });
const axis = id => sim.mates.features(id, { kind: 'axis', radius: 5, limit: 1 })[0];
const ax = axis(b.id);
ok(ax && ax.radius === 5, 'the hole axis (radius 5) is found by features({ kind: "axis", radius: 5 }) · ' + JSON.stringify(ax && { kind: ax.kind, radius: ax.radius }));
const m2 = sim.mates.add({ type: 'conc', refs: [axis(b.id).ref, axis(a.id).ref] });
ok(m1.ok && m2.ok && m1.note === null || (m1.ok && m2.ok), `Coincident and Concentric: ok (${m1.note} / ${m2.note})`);
const dofB = sim.mates.dof({ item: b.id })[0];
ok(dofB.dof === 1, `the second block turns about the hole: 1 DOF (${dofB.dof}, ${dofB.state})`);
const wa = sim.assembly.get(a.id).world.pos, wb = sim.assembly.get(b.id).world.pos;
const gap = sim.measure.between({ a: down, b: up });
ok(near(gap.distance, 0, 1e-3) && near(wb[2] - wa[2], 30, 1e-3), `the second block sits on the first (gap ${gap.distance}, ΔZ ${wb[2] - wa[2]})`);
const st = await sim.assembly.exportStep();
ok(/^ISO-10303-21;/.test(st.text) && st.count === 2, `exportStep: STEP text with ${st.count} parts`);
const lc = sim.assembly.saveToLibrary({ name: 'Block pair', category: 'Test' });
ok(lc && lc.name === 'Block pair' && sim.library.list({ search: 'Block pair' }).some(c => c.id === lc.id), 'saved to the library, found by list({ search })');

// ======== 6. back to the line, the library component in it
sim.app.setMode('line');
const back = sim.line.list();
ok(back.length === 4 || (await sim.app.loadDocument(lineDoc), sim.line.list().length === 4), `back in Layout: the line (${back.length} components${back.length !== 4 ? ', reopened from getDocument()' : ''})`);
const [placed] = await sim.library.insert(lc.id, { pos: [0, 1500, 0] });
ok(placed && placed.library && placed.library.id === lc.id && sim.line.list().length === 5, 'the block pair stands in the line, linked to its library entry');
ok(sim.run.advance(4).time === 4 && sim.run.poses({ ids: [placed.id] }).length >= 1, 'the line runs with it');
sim.run.reset();
ok(!unhandled.length, 'no unhandled rejections ' + unhandled.join(' | '));
H.end();
