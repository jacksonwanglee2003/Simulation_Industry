// Agent C (tester), round 9: compatibility (spec section 9) against golden numbers measured with the build of 58f85d0
// (before round 9; test/fixtures/r9-base-58f85d0.json, made by loading the same documents in that build's dist):
// - a hand-made old file (conveyors, axes, tables without Drive, servos without rpm on a carriage, a belt and a base),
//   the sample line and the two fixture lines open with defaulted [], ep(it) === it.p, and give the same events, CSV,
//   poses at 3.7 / 11.3 / 20 s and run.equipment() (but its new motors / gearboxes lists) as 58f85d0.
// - sim.line.get of every old item is equal but the documented additions (params drive / drum, lead, itab; servo rpm;
//   a servo's drive report).
// - The servo presets: same pickable meshes, same meshes in the same order, same geometry and world matrices; a free
//   servo never turns in a run.
import fs from 'fs';
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, d, w, S, A } = P;
const J = x => JSON.stringify(x), r6 = x => Math.round(x * 1e6) / 1e6;
const GOLD = JSON.parse(fs.readFileSync('test/fixtures/r9-base-58f85d0.json', 'utf8'));
const docs = { ...GOLD.docs };
for (const f of ['line-78bd44d.json', 'line-94aa5b9.json']) docs[f] = JSON.parse(fs.readFileSync('test/fixtures/' + f, 'utf8'));
const ADDED = { conveyor: { drive: 'set', drum: 100 }, linear: { drive: 'set', lead: 10 }, rotary: { drive: 'set', itab: 1 }, servo: { rpm: 3000 },
  // round 10 (B2): the air cylinder's and the gripper's valve, rod speed, jaw time and finger opening (a program moves them)
  aircyl: { valve: 'mono', v: 300 }, gripper: { valve: 'mono', tj: 0.2, fo: 0 } };

for (const [n, doc] of Object.entries(docs)) {
  const g = GOLD.runs[n];
  const r = await sim.app.loadDocument(JSON.parse(JSON.stringify(doc)));
  ok(J(r.defaulted) === '[]' && J(g.defaulted) === '[]', `${n}: opens with defaulted []`);
  const eq = S.doc.items.filter(i => ['conveyor', 'linear', 'rotary'].includes(i.type));
  ok(eq.length > 0 && eq.every(i => i.p.drive === 'set' && A.world.ep(i) === i.p), `${n}: every conveyor / axis / table (${eq.length}) is Drive 'set' and moves by its own params (ep(it) === it.p)`);
  // get: equal but the documented additions
  const bad = [];
  for (const it of S.doc.items) {
    const now = sim.line.get(it.id), was = g.gets[it.id] && JSON.parse(J(g.gets[it.id]));
    if (!was) { bad.push(`${it.id}: not in the golden`); continue; }
    const add = ADDED[it.type] || {};
    // (the sample line is made by today's demoDoc, whose params already hold the new keys: 58f85d0 kept them as given)
    for (const [k, v] of Object.entries(add)) { if (now.params[k] !== v) bad.push(`${it.id}.params.${k} = ${now.params[k]} (want ${v})`); delete now.params[k]; delete was.params[k]; }
    if (it.type === 'servo') { if (!now.drive || now.drive.kind !== 'servo') bad.push(`${it.id}: no servo drive report`); delete now.drive; }
    if (J(now) !== J(was)) bad.push(`${it.id} (${it.type}): ${J(now).slice(0, 160)} vs ${J(was).slice(0, 160)}`);
  }
  ok(!bad.length, `${n}: sim.line.get of every item (${S.doc.items.length}) equals 58f85d0 but the documented additions (params drive / drum / lead / itab, servo rpm and drive) · ` + bad.slice(0, 3).join(' | '));
  // run: events, poses, equipment
  const diff = [];
  for (const t of Object.keys(g.at).map(Number).sort((a, b) => a - b)) {
    sim.run.advance(t - A.world.t);
    const poses = sim.run.poses().map(p => [p.id, p.pos.map(r6), p.rot.map(r6)]);
    if (J(poses) !== J(g.at[t].poses)) { const k = poses.findIndex((p, i) => J(p) !== J(g.at[t].poses[i])); diff.push(`poses at ${t} s: ${J(poses[k])} vs ${J(g.at[t].poses[k])}`); }
    const e = sim.run.equipment();
    if (!Array.isArray(e.motors) || !Array.isArray(e.gearboxes)) diff.push(`equipment at ${t} s: no motors / gearboxes lists`);
    const servos = S.doc.items.filter(i => i.type === 'servo');
    if (e.motors && (e.motors.length !== servos.length || e.motors.some(m => m.running || m.rpm !== 0))) diff.push(`equipment at ${t} s: motors ${J(e.motors).slice(0, 200)}`);
    delete e.motors; delete e.gearboxes;
    if (J(e) !== J(g.at[t].eq)) diff.push(`equipment at ${t} s: ${J(e).slice(0, 200)} vs ${J(g.at[t].eq).slice(0, 200)}`);
  }
  const ev = sim.run.events(), csv = sim.run.exportCsv().text;
  if (J(ev) !== J(g.events)) diff.push(`events: ${ev.length} vs ${g.events.length}`);
  if (csv !== g.csv) diff.push('CSV differs');
  ok(!diff.length && g.events.length > 0, `${n}: 20 s give the same events (${g.events.length}), CSV, poses at 3.7 / 11.3 / 20 s and run.equipment() as 58f85d0 (servos listed under motors, never running) · ` + diff.slice(0, 3).join(' | '));
  // servo shafts never turn in these lines
  const turned = S.doc.items.filter(i => i.type === 'servo').filter(i => { const m = A.world.rt.get(i.id).mov; return (m.shaft && m.shaft.rotation.x !== 0) || (m.gbShaft && m.gbShaft.rotation.x !== 0); }).map(i => i.id);
  ok(!turned.length, `${n}: no old servo turns in the run · ` + turned.join(','));
  sim.run.reset();
}

// ======== the servo presets: the same meshes, order, geometry and world matrices as 58f85d0
{
  sim.app.new({ title: 'servo' });
  for (const id of ['servo400', 'servo750', 'servoGb']) {
    const it = sim.line.add({ preset: id, pos: [120, -340, 25], rot: [0, 0, 33] });
    const g = A.world.rt.get(it.id).g; g.updateMatrixWorld(true);
    const meshes = []; g.traverse(o => { if (o.isMesh) meshes.push([o.geometry.type, o.geometry.attributes.position.count, o.isInstancedMesh ? o.count : 1, o.material.color ? o.material.color.getHexString() : '', o.matrixWorld.elements.map(r6)]); });
    const was = GOLD.servo[id], own = A.world.rt.get(it.id).own.length;
    const k = meshes.findIndex((m, i) => J(m) !== J(was.meshes[i]));
    ok(own === was.own && meshes.length === was.meshes.length && k < 0, `${id}: ${own} pickable / ${meshes.length} meshes, same order, geometry, colours and world matrices as 58f85d0` + (k >= 0 ? ` · mesh ${k}: ${J(meshes[k]).slice(0, 160)} vs ${J(was.meshes[k]).slice(0, 160)}` : ''));
    // a free servo in a run: still identical
    sim.run.advance(1.5);
    const m2 = []; g.updateMatrixWorld(true); g.traverse(o => { if (o.isMesh) m2.push([o.geometry.type, o.geometry.attributes.position.count, o.isInstancedMesh ? o.count : 1, o.material.color ? o.material.color.getHexString() : '', o.matrixWorld.elements.map(r6)]); });
    ok(J(m2) === J(meshes), `${id}: a free servo does not turn in a run`);
    sim.run.reset();
  }
  ok(J(sim.line.list({ type: 'servo' }).map(x => x.type)) === J(['servo', 'servo', 'servo']), 'sim.line.list({ type: \'servo\' }) lists the servos (and no motor)');
  sim.line.add({ preset: 'acm075', pos: [0, 2000, 0] });
  ok(sim.line.list({ type: 'servo' }).length === 3 && sim.line.list({ type: 'motor' }).length === 1, 'a motor is listed under type motor, not servo');
}

// ======== a document saved now with Drive 'set' everywhere opens and runs as the golden
{
  const r = await sim.app.loadDocument(JSON.parse(JSON.stringify(GOLD.docs.hand)));
  const saved = sim.app.getDocument();
  const kinds = saved.items.filter(i => ['conveyor', 'linear', 'rotary'].includes(i.type)).map(i => i.p.drive);
  ok(kinds.every(k => k === 'set'), 'saved again, the old line\'s equipment is Drive set');
  await sim.app.loadDocument(saved);
  sim.run.advance(20);
  ok(J(sim.run.events()) === J(GOLD.runs.hand.events), 'saved and reopened, it runs as 58f85d0 did');
  sim.run.reset();
}
P.end();
