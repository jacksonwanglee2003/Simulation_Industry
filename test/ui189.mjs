// Sensors of round 8 through window.sim (agent B1): sim.line.types() for the 14 kinds (fields with kinds, the Output
// group, product and feeder Material); the option-kinds check (M on a retro sensor, dir 'z' on a retro sensor are
// BAD_ARG naming the kinds, a get → update round trip passes for every kind); sim.line.get(id).sensing;
// sim.run.sensor(id), sim.run.equipment().sensors / photoEyes, sim.run.stats().sensors / photoEyes, events with value;
// Line Logic text and the encoder warning; the Statistics panel's Sensors section with its Value column; PLACEMENT.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, d, err } = P;
const near = (a, b, e) => Math.abs(a - b) <= e;

// ---- types
const T = sim.line.types().find(t => t.type === 'sensor'), F = k => T.params.find(p => p.key === k);
ok(T.label === 'Sensor' && F('kind').options.length === 14 && F('kind').default === 'retro' && ['out', 'ton', 'toff', 'io'].every(k => F(k)), 'types(): Sensor with 14 kinds (default retro) and the Output fields');
ok(JSON.stringify(F('M').kinds) === '["ind","cap","ultra"]' && JSON.stringify(F('M').options.find(o => o.value === 8).kinds) === '["ind"]' && JSON.stringify(F('dir').options.find(o => o.value === 'z').kinds) === '["diffuse","color","ind","cap","ultra","laser"]' && !F('io').kinds, 'types(): M for ind / cap / ultra (M8 inductive only), dir z for the kinds that look down, io for every kind');
ok(sim.line.types().find(t => t.type === 'product').params.some(p => p.key === 'mat' && p.default === 'card' && p.options.length === 6) && sim.line.types().find(t => t.type === 'conveyor').params.some(p => p.key === 'fMat'), 'types(): product Material, conveyor Product material');

// ---- the option-kinds check
const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { run: 0 } });
const eye = sim.line.add({ type: 'sensor', on: conv.id, pos: [0, 0, 0] });
const e1 = await err(() => sim.line.update(eye.id, { params: { M: 12 } })), e2 = await err(() => sim.line.update(eye.id, { params: { dir: 'z' } }));
ok(e1 && e1.code === 'BAD_ARG' && /'ind', 'cap', 'ultra'/.test(e1.message) && e2 && e2.code === 'BAD_ARG' && /'diffuse'/.test(e2.message) && /dir/.test(e2.message), `M or dir 'z' on a retro sensor: BAD_ARG naming the kinds · ${e1 && e1.message} | ${e2 && e2.message}`);
const e3 = await err(() => sim.line.update(eye.id, { params: { kind: 'ind', M: 8 } })), e4 = await err(() => sim.line.add({ type: 'sensor', on: conv.id, pos: [500, 0, 0], params: { kind: 'cap', M: 8 } }));
ok(!e3 && sim.line.get(eye.id).params.M === 8 && e4 && e4.code === 'BAD_ARG' && /'ind'/.test(e4.message), `kind ind with M8 in one patch passes; a capacitive sensor added with M8 is BAD_ARG · ${e4 && e4.message}`);
const kinds = F('kind').options.map(o => o.value), rt = [];
for (const k of kinds) {
  sim.line.update(eye.id, { params: { kind: k } });
  const x = await err(() => sim.line.update(eye.id, { params: sim.line.get(eye.id).params })); if (x) rt.push(`${k}: ${x.message}`);
}
ok(!rt.length, `get → update round trip passes for every kind · ${rt.join(' | ')}`);
sim.line.update(eye.id, { params: { kind: 'retro' } });

// ---- sensing
const ind = sim.line.add({ type: 'sensor', on: conv.id, pos: [200, 0, 0], params: { kind: 'ind', M: 18, face: 'nonflush', off: 55 } });
const sg = sim.line.get(ind.id).sensing;
ok(sg && sg.kind === 'ind' && sg.Sn === 8 && sg.Sa === 6.48 && sg.onAlu === 3.2 && sg.factors.steel === 1 && sim.line.get(eye.id).sensing.beam === 400, `get(id).sensing: inductive Sn 8, Sa 6.48, on aluminium 3.2; the photo eye beam 400 · ${JSON.stringify(sg)}`);
const enc = sim.line.add({ type: 'sensor', on: conv.id, pos: [-300, -120, 0], params: { kind: 'encoder', outEvery: 100 } });
ok(sim.line.get(enc.id).sensing.host === conv.id && sim.line.get(enc.id).sensing.mmPerPulse === 0.2, 'an encoder on a conveyor: sensing.host is the conveyor, 0.2 mm per pulse');

// ---- a run: a steel box at the inductive sensor and the laser, the encoder counting
const box = sim.line.add({ preset: 'box', on: conv.id, pos: [200, 0, 0], params: { mat: 'steel' } });
const las = sim.line.add({ type: 'sensor', on: conv.id, pos: [200, 0, 0], params: { kind: 'laser', dir: 'z', h: 300, rMin: 160, rMax: 450, sp: 260 } });
sim.line.update(conv.id, { params: { run: 1, v: 100 } });
sim.run.step(1);
const si = sim.run.sensor(ind.id), sl = sim.run.sensor(las.id), se = sim.run.sensor(enc.id);
ok(si.kind === 'ind' && si.on && si.detected && si.count === 1 && si.product === box.id && si.value === null && si.unit === null, `sim.run.sensor: the inductive sensor sees the steel box · ${JSON.stringify(si)}`);
ok(sl.on && near(sl.value, 220, 0.01) && sl.unit === 'mm' && sim.run.events({ kind: 'sensor' }).find(e => e.id === las.id && e.on).value === sl.value, `the laser reads 220 mm, the event's value agrees · ${sl.value}`);
ok(se.kind === 'encoder' && se.host === conv.id && se.unit === 'pulses' && se.pulses === se.value && near(se.position, 10, 0.1), `the encoder: host, pulses, position after 0.1 s at 100 mm/s · ${JSON.stringify(se)}`);
const eq = sim.run.equipment();
ok(eq.sensors.length === 4 && eq.photoEyes.length === 1 && eq.photoEyes[0].id === eye.id && Object.keys(eq.photoEyes[0]).join() === 'id,name,on,count,product' && eq.sensors.find(x => x.id === las.id).unit === 'mm', 'equipment(): sensors lists every sensor, photoEyes only the photoelectric one (old fields)');
const st = sim.run.stats();
ok(st.sensors.length === 4 && st.photoEyes.length === 1 && Object.keys(st.photoEyes[0]).join() === 'id,name,on,count,cycle' && st.sensors.find(x => x.id === las.id).kind === 'laser' && Object.keys(st).indexOf('sensors') === Object.keys(st).indexOf('photoEyes') + 1, 'stats(): sensors (kind, value) and photoEyes (photoelectric, old fields)');
const bad = await err(() => sim.run.sensor(conv.id));
ok(bad && bad.code === 'BAD_ARG' && /not a sensor/.test(bad.message), 'sim.run.sensor of a conveyor: BAD_ARG');
ok(sim.run.events({ kind: 'sensor', names: true }).some(e => e.id === las.id && e.row.detail === '220 mm'), 'the event row of the laser shows its value');

// ---- the Statistics panel
const stb = d.querySelector('[data-act="stats"], #bStats, [data-cmd="stats"]');
if (stb) stb.click();
const body = d.getElementById('statsBody');
if (body) {
  const h = [...body.querySelectorAll('h4')].map(x => x.textContent), row = body.querySelector(`tr[data-eye="${las.id}"]`);
  ok(h.includes('Sensors') && !h.includes('Photo Eyes') && row && row.children.length === 5 && row.children[2].textContent === '1' && row.children[4].textContent === '220 mm', `Statistics: section Sensors with a Value column · ${h.join(', ')} · ${row && row.textContent}`);
} else ok(true, 'Statistics panel not opened from here (checked through lineStats in t49)');

// ---- placement from the library: an encoder near the belt edge, a cylinder switch on the side of a cylinder's body
{
  sim.run.reset();
  const e = sim.line.add({ type: 'sensor', on: conv.id, params: { kind: 'encoder' } }), cy = sim.line.add({ preset: 'cyl', pos: [0, 1500, 300] });
  const c = sim.line.add({ type: 'sensor', on: cy.id, params: { kind: 'cylsw', at: 'B' } });
  ok(e.pos[1] === -sim.line.get(conv.id).params.W / 2 + 30 && c.parent.id === cy.id && c.parent.mount === 'body' && c.pos[0] === 50 && c.pos[1] === 23 && c.pos[2] === 28, `an encoder added on a conveyor rides near its edge (y ${e.pos[1]}); a cylinder switch on a Pneumatic Cylinder sits on its body at B (${JSON.stringify(c.pos)}, ${c.parent.mount})`);
  sim.run.step(15);
  ok(sim.run.sensor(c.id).host === cy.id && sim.run.sensor(c.id).count >= 1, `the switch counts the cylinder's arrivals at B (${sim.run.sensor(c.id).count})`);
  sim.run.reset(); sim.line.remove(e.id); sim.line.remove(c.id); sim.line.remove(cy.id);
}

// ---- Line Logic
sim.run.reset();
const r = sim.logic.add({ name: 'NG at the encoder', when: { type: 'sensor', id: enc.id, edge: 'on', result: 'NG' }, then: [{ do: 'conveyor', id: conv.id, run: false }] });
ok(r.problems.some(p => p.level === 'warn' && /sees no product/.test(p.msg)) && sim.logic.schema().triggers.find(t => t.type === 'sensor').fields.id === 'sensor id (any kind)', 'a product-result rule on an encoder is warned about; the schema names any kind');
const bad2 = await err(() => sim.logic.add({ when: { type: 'sensor', id: conv.id }, then: [{ do: 'wait', s: 1 }] }));
ok(bad2 && /not a sensor/.test(bad2.message), `a rule naming a conveyor as its sensor: BAD_ARG · ${bad2 && bad2.message}`);
P.end();
