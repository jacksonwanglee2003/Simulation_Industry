// Agent C round 2 — Line Logic (A's pick 2) through window.sim, with scenarios of my own: A's three acceptance
// cases (eye ON → stop, wait 2 s, run: the box stops with its front at the beam and the belt stands still 2 s;
// eye ON → a Triggered axis goes to B in its trapezoid time; a 5 s timer indexes a Triggered table exactly twice in
// 10 s), then the start trigger, delays and waits, an OFF edge, two rules on one trigger, chained rules (eye →
// camera → camera result → axis), a disabled rule, a rule naming a deleted component (red, skipped, Play does not
// throw, Undo of the delete makes it work again), a rule naming the wrong kind of component in an opened file,
// a Go to A while still moving to B, queued indexes, a rule chain that feeds itself (capped, no hang), Undo / Redo of
// every rule edit, Save → Open, Reset keeps the rules, and a few hundred bad rules all refused with a code.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, d, w, err, S, A } = P;
const near = (a, b, e) => Math.abs(a - b) <= e;
const FR = 1 / 60 + 1e-6;
const W = A.world;
const posOf = id => sim.run.poses({ ids: [id] })[0].pos;
const byName = n => sim.line.list().find(i => i.name === n);

// ---- 1. eye ON → Stop the Infeed Conveyor, wait 2 s, Run it
const inf = byName('Infeed Conveyor');
sim.line.update(inf.id, { params: { feed: 3, v: 150 } });
const eye = sim.line.add({ preset: 'eye', on: inf.id, pos: [500, 0, 0], name: 'Eye A' });
const r1 = sim.logic.add({ name: 'Hold 2 s', when: { type: 'sensor', id: eye.id, edge: 'on' }, then: [{ do: 'conveyor', id: inf.id, run: false }, { do: 'wait', s: 2 }, { do: 'conveyor', id: inf.id, run: true }] });
ok(r1.problems.length === 0 && /Eye A ON → Stop Infeed Conveyor, wait 2 s, Run Infeed Conveyor/.test(r1.text), `the rule reads: ${r1.text}`);
const tOn = 1180 / 150; // the first box's front reaches the beam
sim.run.advance(tOn + 0.5);
const box1 = sim.run.events({ kind: 'sensor' })[0].product;
const p0 = posOf(box1), belt0 = W.belt.get(inf.id);
const front = p0[0] - (-1100) + 60; // box front in the conveyor's frame
ok(near(front, 500, 150 / 60 + 0.01), `the box stopped with its front at the beam (${front.toFixed(2)} mm, beam at 500 ± v·dt)`);
ok(sim.run.equipment().conveyors.find(c => c.id === inf.id).running === false, 'sim.run.equipment() says the conveyor is stopped');
sim.run.advance(1.4);
ok(posOf(box1)[0] === p0[0] && W.belt.get(inf.id) === belt0, 'the box and the belt stand still while the rule waits');
const rs = sim.run.events({ kind: 'rule' });
ok(rs.length === 1 && rs[0].id === r1.id && near(rs[0].t, tOn, FR), `one rule event at ${rs[0] && rs[0].t} s`);
sim.run.advance(0.2); // now past tOn + 2
ok(posOf(box1)[0] > p0[0] && W.belt.get(inf.id) > belt0, 'after 2 s it runs again');
const moved = W.belt.get(inf.id) - belt0;
ok(near(moved, 150 * (tOn + 2.1 - (tOn + 2)), 150 / 60 + 0.5), `the belt restarted at tOn + 2 s (moved ${moved.toFixed(1)} mm in the last 0.1 s)`);
// the second box is stopped too, and the feeder paused while the belt stood still
sim.run.advance(10);
const evs = sim.run.events({ kind: 'rule' });
ok(evs.length >= 2 && evs.every((e, k) => !k || e.t - evs[k - 1].t >= 2), `each box held 2 s (rule fired at ${evs.map(e => e.t).join(', ')})`);
sim.run.reset();
ok(sim.logic.list().length === 1 && !sim.run.events().length && sim.run.equipment().conveyors.find(c => c.id === inf.id).running, 'Reset: the rule is kept, the run state is cleared, the conveyor runs again');

// ---- 2. eye ON → X Scan Axis Go to B (Triggered)
const ax = byName('X Scan Axis');
sim.logic.update(r1.id, { enabled: false });
sim.line.update(ax.id, { params: { mode: 'trig' } });
const r2 = sim.logic.add({ name: 'Scan', when: { type: 'sensor', id: eye.id, edge: 'on' }, then: [{ do: 'axis', id: ax.id, to: 'B' }] });
ok(r2.problems.length === 0, 'a Triggered axis action has no warning');
sim.run.advance(tOn - 0.2);
ok(sim.run.equipment().axes.find(a => a.id === ax.id).position === -350, 'the Triggered axis stays at A until the first box reaches the beam');
// 700 mm at 300 mm/s with 1500 mm/s²: 0.2 s up, 0.2 s down, 640 mm at 300 → 2.5333 s
const T = 300 / 1500 * 2 + (700 - 300 * 300 / 1500) / 300;
sim.run.advance(0.2 + T - 0.05);
let px = sim.run.equipment().axes.find(a => a.id === ax.id).position;
ok(px < 350 && px > 340, `just before ${T.toFixed(3)} s it is nearly at B (${px})`);
sim.run.advance(0.1);
ok(sim.run.equipment().axes.find(a => a.id === ax.id).position === 350, 'and at B after its trapezoid time');
sim.run.reset();
ok(sim.run.equipment().axes.find(a => a.id === ax.id).position === -350, 'Reset: back at A');

// Go to A while it is still moving to B: it turns back from where it is, without a jump
const r2b = sim.logic.add({ name: 'Back', when: { type: 'sensor', id: eye.id, edge: 'off' }, then: [{ do: 'axis', id: ax.id, to: 'A' }] });
sim.run.advance(tOn + 0.8 - 1 / 60);
const before = sim.run.equipment().axes.find(a => a.id === ax.id).position;
sim.run.step(); // the OFF edge falls in this step
const after = sim.run.equipment().axes.find(a => a.id === ax.id).position;
ok(before > -350 && before < 350 && Math.abs(after - before) < 300 * 0.1 + 1, `Go to A mid-move turns back without a jump (${before} → ${after})`);
sim.run.advance(4);
ok(sim.run.equipment().axes.find(a => a.id === ax.id).position === -350, 'and ends at A');
sim.run.reset();
sim.logic.remove(r2b.id); sim.logic.remove(r2.id);
sim.line.update(ax.id, { params: { mode: 'recip' } });

// ---- 3. timer every 5 s → index the Triggered table: exactly 2 indexes in 10 s
const tb = byName('Indexing Rotary Table');
sim.line.update(tb.id, { params: { mode: 'trig' } });
const r3 = sim.logic.add({ name: 'Index', when: { type: 'timer', every: 5 }, then: [{ do: 'rotary', id: tb.id }] });
sim.run.advance(4.9);
ok(sim.run.equipment().tables[0].angle === 0, 'the Triggered table waits for the timer');
sim.run.advance(5.1 + 3);
const fired = sim.run.events({ kind: 'rule' }).filter(e => e.id === r3.id);
ok(fired.length === 2 && near(fired[0].t, 5, FR) && near(fired[1].t, 10, FR), `the timer fired twice in 10 s, at ${fired.map(e => e.t).join(' and ')} s`);
ok(sim.run.equipment().tables[0].angle === 180, `2 index steps of 90°: ${sim.run.equipment().tables[0].angle}°`);
sim.run.advance(1.9);
ok(sim.run.equipment().tables[0].angle === 180, 'nothing more until 15 s');
sim.run.reset();
// a timer with a start offset
sim.logic.update(r3.id, { when: { type: 'timer', every: 2, start: 3 } });
sim.run.advance(9.99);
ok(sim.run.events({ kind: 'rule' }).filter(e => e.id === r3.id).map(e => e.t).join() === '5,7,9', `a timer every 2 s from 3 s fires at 5, 7, 9 (${sim.run.events({ kind: 'rule' }).map(e => e.t).join()})`);
sim.run.reset();
// three indexes at once are queued and all done
sim.logic.update(r3.id, { when: { type: 'start' }, then: [{ do: 'rotary', id: tb.id }, { do: 'rotary', id: tb.id }, { do: 'rotary', id: tb.id }] });
sim.run.advance(8);
ok(sim.run.equipment().tables[0].angle === 270, `three index actions at once: queued, 270° after 8 s (${sim.run.equipment().tables[0].angle})`);
sim.run.reset();
sim.logic.remove(r3.id);
sim.line.update(tb.id, { params: { mode: 'index' } });

// ---- start trigger, delay and waits: a stopped conveyor runs from 1 s to 3 s
sim.app.new({ title: 'Timing' });
const cv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { run: 0, v: 100, L: 3000 } });
const bx = sim.line.add({ preset: 'box', on: cv.id, pos: [-1000, 0, 0] });
const rStart = sim.logic.add({ when: { type: 'start' }, delay: 1, then: [{ do: 'conveyor', id: cv.id, run: true }, { do: 'wait', s: 2 }, { do: 'conveyor', id: cv.id, run: false }] });
sim.run.advance(0.9);
ok(posOf(bx.id)[0] === -1000, 'a stopped conveyor waits for the start rule and its 1 s delay');
sim.run.advance(5);
ok(near(posOf(bx.id)[0], -1000 + 200, 100 / 60 + 0.01), `it ran from 1 s to 3 s: the box moved 200 mm (${posOf(bx.id)[0] + 1000})`);
ok(sim.run.events({ kind: 'rule' }).length === 1, 'a start rule fires once');
sim.run.reset();
sim.logic.remove(rStart.id);

// ---- two rules on one trigger run in list order; an OFF edge with a delay
const eyeT = sim.line.add({ preset: 'eye', on: cv.id, pos: [-800, 0, 0] });
sim.line.update(cv.id, { params: { run: 1 } });
const ra = sim.logic.add({ name: 'first', when: { type: 'sensor', id: eyeT.id, edge: 'on' }, then: [{ do: 'conveyor', id: cv.id, run: true }] });
const rb = sim.logic.add({ name: 'second', when: { type: 'sensor', id: eyeT.id, edge: 'on' }, then: [{ do: 'conveyor', id: cv.id, run: true }] });
const rc = sim.logic.add({ name: 'off', when: { type: 'sensor', id: eyeT.id, edge: 'off' }, delay: 0.5, then: [{ do: 'conveyor', id: cv.id, run: false }] });
sim.run.advance(6);
const re = sim.run.events({ kind: ['rule', 'sensor'] });
ok(re.map(e => e.kind === 'rule' ? e.name : (e.on ? 'ON' : 'OFF')).slice(0, 6).join(' ') === 'first second OFF off'.replace('first second', 'ON first second'), `order: ${re.map(e => e.kind === 'rule' ? e.name : (e.on ? 'ON' : 'OFF')).join(' ')}`);
const offT = re.find(e => e.kind === 'sensor' && !e.on).t;
const stopAt = posOf(bx.id)[0];
ok(sim.run.equipment().conveyors[0].running === false, 'the OFF rule stopped the conveyor');
// box: front from -940 to beam at -800 ... it stopped 0.5 s after the OFF edge
const offPos = -800 + 60; // centre when its back leaves the beam
ok(near(stopAt - offPos, 100 * 0.5, 100 / 60 + 0.5), `stopped 0.5 s after the OFF edge (${(stopAt - offPos).toFixed(1)} mm past it, 50 expected; OFF at ${offT} s)`);
sim.run.reset();

// ---- a disabled rule does nothing, enabled again it runs
sim.logic.update(rc.id, { enabled: false });
sim.run.advance(6);
ok(!sim.run.events({ kind: 'rule' }).some(e => e.id === rc.id) && sim.run.equipment().conveyors[0].running, 'a disabled rule does not fire');
ok(sim.logic.get(rc.id).fired === 0 && sim.run.stats().rules.find(r => r.id === rc.id).fired === 0, 'fired 0 for the disabled rule (sim.logic.get and stats)');
sim.run.reset();
sim.logic.update(rc.id, { enabled: true });
sim.run.advance(6);
ok(sim.run.events({ kind: 'rule' }).some(e => e.id === rc.id), 'enabled again, it fires');
sim.run.reset();

// ---- a rule naming a deleted component: red, skipped, Play does not throw; Undo of the delete restores it
const u0 = sim.app.state().undo;
sim.line.remove(eyeT.id);
const chk = sim.logic.check();
ok(chk.length === 3 && chk.every(c => c.problems.some(p => p.level === 'error' && /deleted/.test(p.msg))), `sim.logic.check(): the three rules on the deleted eye have an error (${chk.map(c => c.problems[0].msg).join(' | ')})`);
d.getElementById('bLogic').click();
ok(d.querySelectorAll('#pane .lrule.bad').length === 3 && /\(deleted\)/.test(d.querySelector('#pane .lrule.bad select[data-lw="id"]').textContent) && /skipped in the run/.test(d.getElementById('pane').textContent), 'Line Logic shows them red, the eye as (deleted), "skipped in the run"');
sim.run.play(); await P.sleep(400); sim.run.pause();
ok(sim.run.time().time > 0 && !sim.run.events({ kind: 'rule' }).length && !P.errs.length, `Play with rules naming a deleted eye: no error, no rule fired (t ${sim.run.time().time})`);
sim.run.reset();
sim.app.undo();
ok(sim.app.state().undo === u0 && sim.logic.check().length === 0 && sim.line.get(eyeT.id), 'Undo of the delete: the eye is back and the rules are fine again');
sim.run.advance(6);
ok(sim.run.events({ kind: 'rule' }).length >= 3, 'and they fire again');
sim.run.reset();
// deleting the conveyor an action names
sim.line.remove(cv.id);
ok(sim.logic.check().length === 3, 'deleting the conveyor the actions name (the eye on it goes too): errors');
sim.run.reset(); sim.app.undo();
P.key('Escape');

// ---- a file with a rule naming the wrong kind of component opens; the rule is red and skipped
const doc = sim.app.getDocument();
doc.logic.push({ id: 'rBad', name: 'Bad', on: true, when: { type: 'sensor', id: cv.id, edge: 'on' }, then: [{ do: 'pusher', id: bx.id }] });
doc.logic.push({ id: 'rJunk', name: 'Junk', when: { type: 'nope' }, then: [] });
await sim.app.loadDocument(doc);
const bad = sim.logic.get('rBad');
ok(bad.problems.filter(p => p.level === 'error').length === 2 && /is not a photo eye/.test(bad.problems[0].msg), `a rule naming a conveyor as its photo eye and a box as its pusher: ${bad.problems.map(p => p.msg).join(' | ')}`);
ok(!sim.logic.list().some(r => r.id === 'rJunk'), 'a rule with an unknown trigger is dropped when the file opens');
sim.run.advance(3);
ok(!sim.run.events({ kind: 'rule' }).some(e => e.id === 'rBad'), 'the wrong-kind rule never fires');
sim.run.reset();

// ---- chained rules: eye → camera trigger → camera OK → axis Go to B; a camera NG rule that must not fire
sim.app.new({ title: 'Chain' });
const c2 = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 2000, v: 200, feed: 3, end: 'remove' } });
const e2 = sim.line.add({ preset: 'eye', on: c2.id, pos: [0, 0, 0] });
// camera straight above the belt centre; its origin 100 mm above the lens; top of the box at 750 + 80
const cam = sim.line.add({ preset: 'cam', pos: [-60 - 10, 0, 750 + 80 + 300 + 100], params: { trig: 'logic', fw: 300, fh: 250, dof: 20 } });
const lin = sim.line.add({ preset: 'linX', pos: [0, 800, 0], params: { mode: 'trig' } });
const rcam = sim.logic.add({ name: 'shoot', when: { type: 'sensor', id: e2.id, edge: 'on' }, then: [{ do: 'camera', id: cam.id }] });
const rok = sim.logic.add({ name: 'ok→B', when: { type: 'camera', id: cam.id, result: 'OK' }, then: [{ do: 'axis', id: lin.id, to: 'B' }] });
const rng = sim.logic.add({ name: 'ng→A', when: { type: 'camera', id: cam.id, result: 'NG' }, then: [{ do: 'axis', id: lin.id, to: 'A' }] });
sim.run.advance(6);
let ch = sim.run.events({ kind: ['sensor', 'inspect', 'rule'] }).filter(e => e.kind !== 'sensor' || e.on);
ok(ch.slice(0, 4).map(e => e.kind + (e.name ? ':' + e.name : e.result ? ':' + e.result : '')).join(' ') === 'sensor rule:shoot inspect:OK rule:ok→B', `one step: eye ON → shoot → inspect OK → ok→B (${ch.slice(0, 4).map(e => e.kind + ':' + (e.name || e.result || '')).join(' ')})`);
ok(ch.slice(0, 4).every(e => e.t === ch[0].t), 'all in the same step');
ok(!sim.run.events({ kind: 'rule' }).some(e => e.id === rng.id), 'the NG rule did not fire');
const ins = sim.run.events({ kind: 'inspect' })[0];
ok(ins.products.length === 1 && ins.products[0].full && ins.products[0].focus, `the camera saw the box whole and in focus (${JSON.stringify(ins.products[0])})`);
sim.run.reset();

// ---- a chain that feeds itself (camera OK → trigger the same camera) is capped, no hang
sim.logic.add({ name: 'loop', when: { type: 'camera', id: cam.id, result: 'OK' }, then: [{ do: 'camera', id: cam.id }] });
const t0 = Date.now();
sim.run.advance(6);
const nIns = sim.run.events({ kind: 'inspect' }).length;
ok(Date.now() - t0 < 20000 && nIns > 1 && nIns < 5000, `a rule that re-triggers its own camera is capped per step (${nIns} inspections, ${Date.now() - t0} ms)`);
sim.run.reset();

// ---- every rule edit is one Undo step, Undo / Redo exact
sim.app.new({ title: 'Undo' });
const c4 = sim.line.add({ preset: 'conv', pos: [0, 0, 0] });
const e4 = sim.line.add({ preset: 'eye', on: c4.id, pos: [0, 0, 0] });
const snap = () => JSON.stringify(sim.logic.list().map(({ text, problems, fired, ...r }) => r));
const s0 = snap(), un0 = sim.app.state().undo;
const ru = sim.logic.add({ when: { type: 'sensor', id: e4.id, edge: 'on' }, then: [{ do: 'conveyor', id: c4.id, run: false }] });
const s1 = snap();
sim.logic.update(ru.id, { name: 'Renamed', delay: 1.5 }); const s2 = snap();
sim.logic.update(ru.id, { enabled: false }); const s3 = snap();
sim.logic.update(ru.id, { then: [{ do: 'wait', s: 1 }, { do: 'conveyor', id: c4.id, run: true }] }); const s4 = snap();
sim.logic.remove(ru.id); const s5 = snap();
ok(sim.app.state().undo === un0 + 5, 'add, update, enable, update then, remove: 5 Undo steps');
const seq = [s4, s3, s2, s1, s0]; let good = true;
for (const s of seq) { sim.app.undo(); if (snap() !== s) good = false; }
ok(good, 'Undo goes back through each state exactly');
for (const s of [s1, s2, s3, s4, s5]) { sim.app.redo(); if (snap() !== s) good = false; }
ok(good, 'Redo comes forward through each state exactly');
ok(sim.logic.list().length === 0 && JSON.stringify(sim.app.getDocument().logic) === undefined, 'no rules: the saved line has no logic key (saved exactly as before)');

// ---- edits while running are refused
sim.logic.add({ when: { type: 'start' }, then: [{ do: 'conveyor', id: c4.id, run: false }] });
sim.run.step();
const rid = sim.logic.list()[0].id;
ok((await err(() => sim.logic.remove(rid))).code === 'RUNNING' && (await err(() => sim.logic.update(rid, { name: 'x' }))).code === 'RUNNING' && (await err(() => sim.logic.update(rid, { enabled: false }))).code === 'RUNNING', 'rule edits while running: RUNNING (was BUSY)');
sim.run.reset();

// ---- Save → Open keeps the rules exactly
sim.logic.add({ name: 'Two', enabled: false, when: { type: 'timer', every: 1.25, start: 0.5 }, delay: 0.3, then: [{ do: 'wait', s: 0.7 }, { do: 'conveyor', id: c4.id, run: true }] });
const before2 = snap(), saved = sim.app.getDocument();
ok(Array.isArray(saved.logic) && saved.logic.length === 2, 'the saved line has its two rules');
sim.app.new({ title: 'Other' });
ok(sim.logic.list().length === 0, 'a new line has no rules');
await sim.app.loadDocument(JSON.parse(JSON.stringify(saved)));
ok(snap() === before2, 'Open: the rules come back exactly (ids, names, enabled, triggers, delays, actions)');

// ---- bad rules, all refused with a code, the document unchanged
const docBefore = JSON.stringify(sim.app.getDocument()), uB = sim.app.state().undo;
const ids = { eye: e4.id, conv: c4.id, cam: 'nope' };
const whens = [undefined, null, 5, 'x', {}, { type: 'x' }, { type: 'sensor' }, { type: 'sensor', id: 'missing' }, { type: 'sensor', id: c4.id }, { type: 'sensor', id: e4.id, edge: 'up' }, { type: 'sensor', id: e4.id, result: 'BAD' }, { type: 'camera', id: e4.id, result: 'OK' }, { type: 'timer' }, { type: 'timer', every: 0 }, { type: 'timer', every: '5' }, { type: 'timer', every: -1 }];
const thens = [undefined, null, 'x', [null], [{}], [{ do: 'fly' }], [{ do: 'conveyor', id: c4.id }], [{ do: 'conveyor', id: c4.id, run: 'yes' }], [{ do: 'conveyor', id: e4.id, run: true }], [{ do: 'axis', id: c4.id, to: 'B' }], [{ do: 'wait' }], [{ do: 'wait', s: -1 }], [{ do: 'pusher', id: 'missing' }], [{ do: 'rotary' }]];
let n = 0, coded = 0, internal = 0;
for (const wh of whens) for (const th of thens) {
  if (wh && wh.type === 'sensor' && wh.id === e4.id && !wh.edge && !wh.result && th && Array.isArray(th) && th.length && th[0] && th[0].do === 'conveyor' && th[0].id === c4.id && th[0].run === true) continue;
  n++;
  const e = await err(() => sim.logic.add({ when: wh, then: th }));
  if (e && (e.code === 'BAD_ARG' || e.code === 'NOT_FOUND')) coded++; else if (e && e.code === 'INTERNAL') internal++;
}
for (const bad of [{ when: { type: 'start' }, then: [], delay: -2 }, { when: { type: 'start' }, then: [], name: 7 }, { when: { type: 'start' }, then: [], delay: 'soon' }]) { n++; const e = await err(() => sim.logic.add(bad)); if (e && e.code === 'BAD_ARG') coded++; }
ok(coded === n && !internal, `${n} bad rules: every one refused with BAD_ARG or NOT_FOUND (${coded})`);
ok(JSON.stringify(sim.app.getDocument()) === docBefore && sim.app.state().undo === uB, 'the document and the Undo stack did not change');
const rr = sim.logic.list()[0].id;
ok((await err(() => sim.logic.update(rr, { then: [{ do: 'fly' }] }))).code === 'BAD_ARG' && (await err(() => sim.logic.get('nope'))).code === 'NOT_FOUND' && (await err(() => sim.logic.remove(42))).code === 'BAD_ARG', 'update with a bad action, get / remove unknown ids: coded errors');
// a misspelt field inside when / then must be refused, not dropped (reslt: 'NG' would make a reject rule fire for every product)
const typo = [
  { when: { type: 'sensor', id: e4.id, edge: 'on', reslt: 'NG' }, then: [{ do: 'conveyor', id: c4.id, run: false }] },
  { when: { type: 'timer', every: 2, strat: 5 }, then: [{ do: 'conveyor', id: c4.id, run: false }] },
  { when: { type: 'start' }, then: [{ do: 'conveyor', id: c4.id, run: false, delay: 3 }] },
];
const nT = sim.logic.list().length; let refusedT = 0;
for (const t of typo) { const e = await err(() => sim.logic.add(t)); if (e && e.code === 'BAD_ARG') refusedT++; }
ok(refusedT === typo.length && sim.logic.list().length === nT, `unknown fields in when / then (reslt, strat, an action's delay) are refused with BAD_ARG, like unknown rule fields (${refusedT} of ${typo.length} refused; the rest were added without them)`);
while (sim.logic.list().length > nT) sim.app.undo();
// a rule with no actions: BAD_ARG through the API (C's API review item 10; the UI still lets a rule be empty while it is made)
const empty = await err(() => sim.logic.add({ when: { type: 'start' }, then: [] }));
ok(empty && empty.code === 'BAD_ARG' && /at least one action/.test(empty.message) && sim.logic.list().length === nT, 'a rule with no actions is BAD_ARG (was: added, with an error problem)');
P.end();
