// Good/NG products and the reject station in the app, through window.sim only (as an agent would build it):
// the feeder's Every N-th product is NG field and a product's Quality in the Properties panel; the worked example
// of the Help (a photo eye, a camera, a reject pusher and two rules) run verbatim; A's acceptance case: every 3rd
// product NG, feeder every 2 s, "eye ON → camera trigger", "camera NG → pusher fire": after 20 s every NG product
// inspected has a reject event, no NG product reaches the end of the conveyor, no OK product is rejected;
// sim.app.on('event') hears the run's events; Reset restores everything; Undo takes a rule back.
import { simPage } from './lib/sim-page.mjs';
import { STATION_EXAMPLE } from '../src/help/content.js';

const P = await simPage(), { ok, sim, d, w, err, S, A } = P;
const pane = () => d.getElementById('pane');

// ---- Properties: feeder NG and product quality
const c0 = S.doc.items.find(i => i.name === 'Infeed Conveyor'); A.select(c0.id);
ok(/Every N-th product is NG/.test(pane().textContent) && pane().querySelector('[data-k="p.ngEvery"]').value === '0', 'the Product Feeder group has Every N-th product is NG (0 by default)');
const f = pane().querySelector('[data-k="p.ngEvery"]'); f.value = '4'; f.dispatchEvent(new w.Event('change', { bubbles: true }));
ok(S.doc.items.find(i => i.id === c0.id).p.ngEvery === 4, 'typing 4 sets it');
const bx = sim.line.add({ preset: 'box', pos: [0, 2000, 0], params: { q: 'NG' } });
A.select(bx.id);
ok(pane().querySelector('[data-k="p.q"]').value === 'NG' && [...pane().querySelector('[data-k="p.q"]').options].map(o => o.textContent).join(' | ') === 'Good (OK) | Defective (NG)', 'a product has Quality: Good (OK) / Defective (NG)');
let red = 0; A.world.rt.get(bx.id).g.traverse(o => { if (o.isMesh && o.material.color && o.material.color.getHex() === 0xe5484d) red++; });
ok(red === 2, 'an NG product is drawn with its red labels');

// ---- the Help's worked example, verbatim
const logs = [];
await new w.Function('sim', 'console', `return (async () => { ${STATION_EXAMPLE} })()`)(sim, { log: (...a) => logs.push(a) });
ok(logs.length === 2 && logs[0][0] === 15 && logs[0][1] === 5 && logs[0][2] >= 3 && logs[0][3] >= logs[0][2] && logs[1][0] === logs[0][2], `the worked example: 15 fed, 5 NG, ${logs[0] && logs[0][2]} rejected after 30 s, the camera saw ${logs[0] && logs[0][3]} NG`);
ok(S.doc.title === 'Vision station' && sim.logic.list().length === 2 && sim.run.time().state === 'ready', 'it built the station with 2 rules and reset');

// ---- A's acceptance case
sim.app.new({ title: 'Reject station' });
const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 1600, v: 150, feed: 2, ngEvery: 3 } });
const next = sim.line.add({ preset: 'conv', pos: [1600, 0, 0], params: { L: 1600, end: 'remove' } });
const eye = sim.line.add({ preset: 'eye', on: conv.id, pos: [200, 0, 0] });
const cam = sim.line.add({ preset: 'cam', pos: [140, 0, 750 + 80 + 100 + 300], params: { trig: 'logic' } });
const pusher = sim.line.add({ preset: 'pusher', on: conv.id, pos: [500, -150, 0] });
const u0 = sim.app.state().undo;
sim.logic.add({ name: 'Trigger', when: { type: 'sensor', id: eye.id, edge: 'on' }, then: [{ do: 'camera', id: cam.id }] });
const rr = sim.logic.add({ name: 'Reject NG', when: { type: 'camera', id: cam.id, result: 'NG' }, delay: 2.4, then: [{ do: 'pusher', id: pusher.id }] });
ok(sim.app.state().undo === u0 + 2, 'two rules, two Undo steps');
const heard = []; const off = sim.app.on('event', e => heard.push(e));
sim.run.advance(20);
const evs = sim.run.events({ names: true });
const q = new Map(); for (const e of evs) if (e.kind === 'inspect') for (const p of e.products) q.set(p.id, p.result);
const ngSeen = [...q].filter(([, r]) => r === 'NG').map(([id]) => id), rej = evs.filter(e => e.kind === 'reject');
ok(ngSeen.length >= 2 && ngSeen.every(id => rej.some(e => e.product === id)), `every NG product inspected has a reject event (${ngSeen.length} NG, ${rej.length} rejects)`);
ok(rej.every(e => q.get(e.product) === 'NG' && e.id === pusher.id), 'no OK product is rejected');
const passed = evs.filter(e => e.kind === 'transfer' && e.from === conv.id);
ok(passed.length >= 3 && passed.every(e => q.get(e.id) !== 'NG'), `no NG product reaches the end of the conveyor (${passed.length} OK ones passed to ${next.name})`);
ok(rej[0].row && rej[0].row.item === 'Reject Pusher' && /pushed off the line/.test(rej[0].row.detail), 'events with names (opts.names): the pusher, pushed off the line');
ok(heard.length === evs.length && heard.every((e, i) => e.kind === evs[i].kind && e.t === evs[i].t), `sim.app.on('event') heard every event of the run as it happened (${heard.length})`);
off();
const s = sim.run.stats();
ok(s.rejected === rej.length && s.rejectedNG === rej.length && s.fedNG === Math.floor(s.fed / 3), `sim.run.stats(): fed ${s.fed}, NG ${s.fedNG}, rejected ${s.rejected} (all NG)`);
sim.run.reset();
ok(!S.doc.items.some(i => i.spawned) && sim.run.stats().fed === 0 && sim.run.equipment().pushers[0].position === 0, 'Reset restores everything');
sim.app.undo(); ok(!sim.logic.list().some(r => r.id === rr.id), 'Undo takes the last rule back');
const b2 = sim.line.add({ preset: 'box', pos: [0, 1500, 0] });
ok((await err(() => sim.line.update(conv.id, { params: { ngEvery: -1 } }))).code === 'BAD_ARG' && /"OK", "NG"/.test((await err(() => sim.line.update(b2.id, { params: { q: 'bad' } }))).message), 'bad values are refused (ngEvery below 0, a quality other than OK or NG)');
P.end();
