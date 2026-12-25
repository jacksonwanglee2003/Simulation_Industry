// Photo Eye and Reject Pusher in the app: the library's Sensors and Actuators group, a click adds them onto the
// selected conveyor, the Properties panel shows their parameters and, during a run, the beam state and count; Undo
// takes an added photo eye away; Save → Open keeps them with their parameters; the same through window.sim
// (sim.line.add with the presets eye and pusher, sim.run.equipment().photoEyes / pushers, sim.run.fire), and
// an old saved line (no new types, no new parameters) opens and runs exactly as before.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, d, w, err, S, A } = P;
const pe = (t, x, y) => new w.PointerEvent(t, { clientX: x, clientY: y, bubbles: true, button: 0, pointerId: 1 });
const conv = S.doc.items.find(i => i.name === 'Infeed Conveyor');

// ---- the library
const cat = [...d.querySelectorAll('#libList details.cat')].find(x => x.querySelector('summary span').textContent === 'Sensors and Actuators');
ok(cat && cat.querySelector('.ent[data-pre="eye"]') && cat.querySelector('.ent[data-pre="pusher"]'), 'the Component Library has a Sensors and Actuators group with Photo Eye and Reject Pusher');
ok(/Photo Eye/.test(cat.querySelector('.ent[data-pre="eye"]').textContent) && cat.querySelector('.ent[data-pre="eye"] svg path'), 'each with its name and a line drawing');

// ---- add by a click, onto the selected conveyor
A.select(conv.id);
const n0 = S.doc.items.length, u0 = sim.app.state().undo;
const ent = d.querySelector('.ent[data-pre="eye"]'); ent.dispatchEvent(pe('pointerdown', 10, 10)); ent.dispatchEvent(pe('pointerup', 10, 10));
const eye = S.doc.items[S.doc.items.length - 1];
ok(S.doc.items.length === n0 + 1 && eye.type === 'sensor' && eye.name === 'Photo Eye' && eye.parent && eye.parent.id === conv.id && eye.parent.mount === 'belt', 'a click adds a Photo Eye mounted on the belt of the selected conveyor');
ok(sim.app.state().undo === u0 + 1 && S.sel === eye.id, 'one Undo step, and it is selected');
const pane = () => d.getElementById('pane');
ok(['p.L', 'p.dir', 'p.h', 'p.show'].every(k => pane().querySelector(`[data-k="${k}"]`)) && /Beam length/.test(pane().textContent) && /Beam direction/.test(pane().textContent), 'Properties: Beam length, Beam direction, Beam height, Show beam');
ok(/Beam OFF \(clear\) · Count 0/.test(d.getElementById('live').textContent), 'the live line says Beam OFF (clear) · Count 0');
sim.app.undo();
ok(!S.doc.items.some(i => i.id === eye.id) && S.doc.items.length === n0, 'Undo removes the added photo eye');
sim.app.redo();

// ---- during a run: ON/OFF and the count in Properties
const e1 = sim.line.update(eye.id, { pos: [500, 0, 0], params: { L: 450 } });
ok(e1.params.L === 450 && e1.pos[0] === 500, 'sim.line.update sets its parameters and position');
sim.line.update(conv.id, { params: { v: 150, feed: 3 } });
A.select(eye.id);
sim.run.advance(8.0);
let st = sim.run.equipment().photoEyes.find(x => x.id === eye.id);
ok(st && st.on && st.count === 1 && st.product, `sim.run.equipment().photoEyes: ON, count 1, the product in the beam (${JSON.stringify(st)})`);
ok(/Beam ON \(blocked\) · Count 1/.test(d.getElementById('live').textContent), 'Properties shows Beam ON (blocked) · Count 1 while the box breaks the beam');
ok(pane().querySelector('[data-k="p.L"]').disabled, 'its fields are locked while the simulation runs');
sim.run.advance(1);
st = sim.run.equipment().photoEyes.find(x => x.id === eye.id);
ok(!st.on && st.count === 1 && /Beam OFF/.test(d.getElementById('live').textContent), 'then OFF again, count still 1');
const ev = sim.run.events({ kind: 'sensor' });
ok(ev.length === 2 && ev[0].on && !ev[1].on && ev[0].id === eye.id && Math.abs(ev[1].t - ev[0].t - 0.8) < 0.02, `two sensor events, ON for 0.8 s (${(ev[1].t - ev[0].t).toFixed(3)} s)`);
sim.run.reset();
ok(sim.run.equipment().photoEyes[0].count === 0 && !sim.run.equipment().photoEyes[0].on, 'Reset clears the state and the count');

// ---- Reject Pusher through the API, fired by hand during a run
const pusher = sim.line.add({ preset: 'pusher', on: conv.id, pos: [300, -150, 0] });
ok(pusher.type === 'pusher' && pusher.name === 'Reject Pusher' && pusher.params.S === 300 && pusher.parent.mount === 'belt', 'sim.line.add({ preset: pusher, on }) mounts a Reject Pusher on the belt');
A.select(pusher.id);
ok(['p.S', 'p.v', 'p.dwell', 'p.Wp', 'p.Hp', 'p.H'].every(k => pane().querySelector(`[data-k="${k}"]`)) && /Stroke/.test(pane().textContent), 'Properties: Stroke, Speed, Dwell at full stroke, paddle size and height');
ok((await err(() => sim.run.fire(pusher.id))).code === 'REFUSED', 'sim.run.fire before the run starts: REFUSED (start the run first)');
ok((await err(() => sim.run.fire(conv.id))).code === 'BAD_ARG', 'sim.run.fire on a conveyor: BAD_ARG');
sim.run.step();
ok(sim.run.fire(pusher.id) === true && sim.run.fire(pusher.id) === false, 'sim.run.fire: true, then false while the paddle is out');
sim.run.advance(0.4);
ok(sim.run.equipment().pushers[0].position > 100 && sim.run.equipment().pushers[0].fired === 1 && /Fired 1×/.test(d.getElementById('live').textContent), `the paddle is out (${sim.run.equipment().pushers[0].position} mm), fired once`);
sim.run.advance(1.5);
ok(sim.run.equipment().pushers[0].position === 0 && !sim.run.events({ kind: 'reject' }).length, 'with nothing in front: back home, no reject event');
sim.run.reset();

// ---- Save → Open keeps them
const file = sim.app.getDocument();
ok(file.items.some(i => i.type === 'sensor' && i.p.L === 450) && file.items.some(i => i.type === 'pusher'), 'the saved line has the photo eye (beam 450) and the pusher');
const f = { name: 'line.json', text: JSON.stringify(file) };
sim.app.new({ title: 'empty' });
await sim.app.loadDocument(JSON.parse(f.text), { name: f.name });
const e2 = S.doc.items.find(i => i.type === 'sensor'), p2 = S.doc.items.find(i => i.type === 'pusher');
ok(e2 && e2.p.L === 450 && e2.parent.id === conv.id && p2 && p2.p.S === 300, 'Open brings them back with their parameters and mounts');
d.getElementById('fOpen'); // the Open button reads the same text through openLineFile
// ---- an old saved line opens and runs as before (t4 checks the models; here the app)
const old = JSON.parse(JSON.stringify(file)); old.items = old.items.filter(i => i.type !== 'sensor' && i.type !== 'pusher');
for (const i of old.items) { if (i.type === 'conveyor') delete i.p.ngEvery; if (i.type === 'camera') { delete i.p.trig; delete i.p.period; delete i.p.dof; } if (i.type === 'product') delete i.p.q; }
await sim.app.loadDocument(old, { name: 'old.json' });
sim.run.advance(20);
const kinds = new Set(sim.run.events().map(e => e.kind));
ok([...kinds].every(k => ['transfer', 'remove', 'unload'].includes(k)) && sim.run.equipment().inspections.every(c => c.triggers === 0), `an old line: only transfers/removes/unloads (${[...kinds].join(', ')}), no inspections`);
ok(!sim.app.getDocument().logic && S.doc.items.find(i => i.type === 'camera').p.trig === 'off', 'and it gets no logic and cameras that do not inspect');
sim.run.reset();
P.end();
