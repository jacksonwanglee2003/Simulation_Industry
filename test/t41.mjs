// Line Logic (simulation/logic.js) on Node: A's acceptance cases on the sample line: "Photo Eye 1 ON → Stop Infeed
// Conveyor; after 2 s → Run": the box stops with its front at the beam and the belt stands 2 s; "Photo Eye 1 ON →
// X Scan Axis Go to B" with the axis Triggered: at A until the first box reaches the beam, then at B after its
// trapezoid time; "Timer every 5 s → index" a Triggered table: exactly 2 index steps in 10 s; plus the start trigger,
// delays and waits, a disabled rule, a rule whose photo eye was deleted (skipped, nothing throws), warnings,
// rule events, the NG-tracking filter, files (fixLogic / logicOf), and a line without rules running as before.
import * as THREE from 'three';
import { World } from '../src/simulation/world.js';
import { demoDoc } from '../src/equipment/sample-line.js';
import { newItem } from '../src/equipment/catalog.js';
import { prof, rotaryAngle } from '../src/simulation/kinematics.js';
import { ACTIONS, TRIGGERS, fixLogic, logicOf, ruleProblems, ruleText } from '../src/simulation/logic.js';
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const DT = 1 / 60;
const run = (w, sec, each) => { for (let k = 0, n = Math.round(sec / DT); k < n; k++) { w.step(DT); if (each) each(w); } };

function line(rules, setup) {
  const w = new World(new THREE.Scene()), doc = demoDoc(); w.doc = doc;
  const c1 = doc.items.find(i => i.name === 'Infeed Conveyor'); Object.assign(c1.p, { v: 150, feed: 3 });
  const ax = doc.items.find(i => i.name === 'X Scan Axis'), rt = doc.items.find(i => i.type === 'rotary');
  const s = newItem('sensor', { name: 'Photo Eye 1' }); s.parent = { id: c1.id, mount: 'belt' }; s.pos = [c1.p.L / 2 - 300, 0, 0]; doc.items.push(s);
  const ctx = { w, doc, c1, ax, rt, s };
  if (setup) setup(ctx);
  doc.logic = fixLogic(rules(ctx));
  w.rebuild(); return ctx;
}
const beamX = c => c.p.L / 2 - 300;

// ---- 1. ON → Stop; wait 2 s; Run
{
  const { w, c1, s } = line(({ c1, s }) => [{ id: 'r1', name: 'Stop at the eye', when: { type: 'sensor', id: s.id, edge: 'on' }, then: [{ do: 'conveyor', id: c1.id, run: false }, { do: 'wait', s: 2 }, { do: 'conveyor', id: c1.id, run: true }] }]);
  const hist = [];
  run(w, 12, W => { const p = W.doc.items.find(i => i.name === 'Product 1'); hist.push({ t: W.t, belt: W.belt.get(c1.id) || 0, x: p && p.parent && p.parent.id === c1.id ? p.pos[0] : null }); });
  const on = w.events.find(e => e.kind === 'sensor' && e.on);
  const stopped = hist.filter(h => h.t > on.t + 1e-9 && h.t < on.t + 2 - 1e-9);
  ok(stopped.length > 100 && stopped.every(h => h.belt === stopped[0].belt), `the belt does not move for 2 s after the eye turns ON (${stopped.length} steps at ${stopped[0].belt.toFixed(1)} mm)`);
  const front = stopped[0].x + 60;
  ok(Math.abs(front - beamX(c1)) <= 150 * DT + 1e-6, `the box stopped with its front at the beam (±v·dt): front ${front.toFixed(2)} mm, beam ${beamX(c1)} mm`);
  const after = hist.find(h => h.t > on.t + 2 + 0.5);
  ok(after.belt > stopped[0].belt + 50 && after.x > stopped[0].x + 50, 'after 2 s the belt runs again and the box goes on');
  ok(w.events.some(e => e.kind === 'rule' && e.id === 'r1' && Math.abs(e.t - on.t) < 1e-9) && w.lg.fired.get('r1') >= 1, 'the rule fired at the ON edge (a rule event, counted)');
}

// ---- 2. ON → X Scan Axis Go to B (Triggered)
{
  const { w, ax, s } = line(({ ax, s }) => [{ id: 'r2', when: { type: 'sensor', id: s.id, edge: 'on' }, then: [{ do: 'axis', id: ax.id, to: 'B' }] }], ({ ax }) => { ax.p.mode = 'trig'; });
  const pos = [];
  run(w, 12, W => pos.push({ t: W.t, x: W.linPos(ax) }));
  const on = w.events.find(e => e.kind === 'sensor' && e.on), A = ax.p.A, B = ax.p.B, T = prof(B - A, ax.p.v, ax.p.acc).T;
  ok(pos.filter(p => p.t < on.t - 1e-9).every(p => p.x === A), `the Triggered axis stays at A (${A}) until the first box reaches the beam (${on.t.toFixed(3)} s)`);
  const atB = pos.find(p => Math.abs(p.x - B) < 1e-6);
  ok(atB && Math.abs(atB.t - (on.t + T)) <= DT + 1e-9, `then it reaches B (${B}) after its trapezoid time ${T.toFixed(3)} s (at ${atB && atB.t.toFixed(3)} s)`);
  const mid = pos.find(p => p.t >= on.t + T / 2 - 1e-9); ok(Math.abs(mid.x - (A + B) / 2) < 15, 'half way at half the move time (symmetric trapezoid)');
  ok(pos.filter(p => p.t > on.t + T).every(p => Math.abs(p.x - B) < 1e-6), 'and stays at B (another Go to B does not move it)');
  ok(w.rt.get(ax.id).mov.car.position.x === w.linPos(ax), 'the carriage is drawn where the axis is');
}

// ---- 3. Timer every 5 s → index a Triggered table
{
  const { w, rt } = line(({ rt }) => [{ id: 'r3', when: { type: 'timer', every: 5 }, then: [{ do: 'rotary', id: rt.id }] }], ({ rt }) => { rt.p.mode = 'trig'; });
  run(w, 10);
  const fires = w.events.filter(e => e.kind === 'rule' && e.id === 'r3');
  ok(fires.length === 2 && Math.abs(fires[0].t - 5) < DT && Math.abs(fires[1].t - 10) < DT, `the timer fired at 5 s and 10 s (${fires.map(f => f.t.toFixed(2)).join(', ')})`);
  run(w, prof(rt.p.step, rt.p.w, rt.p.acc).T + 0.2);
  ok(Math.abs(w.rotAngle(rt) - 2 * rt.p.step) < 1e-6, `exactly 2 index steps in 10 s: the table is at ${w.rotAngle(rt).toFixed(3)}° (2 × ${rt.p.step}°)`);
  ok(Math.abs(w.rt.get(rt.id).mov.rot.rotation.z * 180 / Math.PI - 2 * rt.p.step) < 1e-6, 'the table top is drawn at that angle');
  // indexes asked while it turns wait their turn
  const { w: w2, rt: rt2 } = line(({ rt }) => [{ id: 'q', when: { type: 'start' }, then: [{ do: 'rotary', id: rt.id }, { do: 'rotary', id: rt.id }, { do: 'rotary', id: rt.id }] }], ({ rt }) => { rt.p.mode = 'trig'; });
  run(w2, 3 * prof(rt2.p.step, rt2.p.w, rt2.p.acc).T + 0.5);
  ok(Math.abs(w2.rotAngle(rt2) - 3 * rt2.p.step) < 1e-6, 'three index commands at once: the table turns three steps, one after the other');
}

// ---- 4. start trigger, delay and waits, disabled rule, a rule on a table not Triggered
{
  const { w, c1 } = line(({ c1, rt }) => [
    { id: 's1', when: { type: 'start' }, delay: 1, then: [{ do: 'conveyor', id: c1.id, run: false }, { do: 'wait', s: 1.5 }, { do: 'conveyor', id: c1.id, run: true }] },
    { id: 's2', on: false, when: { type: 'start' }, then: [{ do: 'conveyor', id: c1.id, run: false }] },
    { id: 's3', when: { type: 'start' }, then: [{ do: 'rotary', id: rt.id }] },
  ]);
  const b = []; run(w, 4, W => b.push({ t: W.t, b: W.belt.get(c1.id) || 0 }));
  const still = b.filter(x => x.t > 1 + DT && x.t < 2.5 - DT);
  ok(still.every(x => x.b === still[0].b) && b.find(x => x.t > 0.5).b > 0 && b[b.length - 1].b > still[0].b, 'start → after 1 s Stop, wait 1.5 s, Run: the belt stands from 1 s to 2.5 s');
  ok(!w.events.some(e => e.kind === 'rule' && e.id === 's2'), 'a disabled rule does not fire');
  const rt = w.doc.items.find(i => i.type === 'rotary');
  ok(Math.abs(w.rotAngle(rt) - rotaryAngle(rt.p, w.t)) < 1e-9 && rt.p.mode === 'index', 'an Index on a table that is not Triggered changes nothing (it keeps its own profile)');
  const pr = ruleProblems(w.doc.logic.find(r => r.id === 's3'), w.doc.items);
  ok(pr.length === 1 && pr[0].level === 'warn' && /not in Triggered mode/.test(pr[0].msg), 'and the rule warns: not in Triggered mode');
}

// ---- 5. a rule whose photo eye was deleted: red (error), skipped, Play does not throw
{
  const ctx = line(({ c1, s }) => [{ id: 'd1', when: { type: 'sensor', id: s.id, edge: 'on' }, then: [{ do: 'conveyor', id: c1.id, run: false }] }]);
  const { w, s, c1 } = ctx;
  w.removeItem(w.item(s.id));
  const pr = ruleProblems(w.doc.logic[0], w.doc.items);
  ok(pr.some(p => p.level === 'error' && /deleted/.test(p.msg)), 'deleting the photo eye marks the rule with an error (deleted)');
  let threw = null; try { run(w, 15); } catch (e) { threw = e; }
  ok(!threw && !w.events.some(e => e.kind === 'rule') && w.belt.get(c1.id) > 15 * 150 * 0.9, 'the run goes on without it: no rule fires, nothing throws, the conveyor keeps running');
  ok(ruleText(w.doc.logic[0], w.doc.items).includes('(deleted)'), 'its text says (deleted)');
  // an action on a deleted conveyor is skipped, a wrong type is an error
  const r2 = { id: 'x', name: 'x', on: true, when: { type: 'start' }, delay: 0, then: [{ do: 'conveyor', id: s.id, run: false }] };
  ok(ruleProblems(r2, w.doc.items).some(p => p.level === 'error'), 'an action naming a deleted component is an error');
  const r3 = { ...r2, then: [{ do: 'pusher', id: c1.id }] };
  ok(ruleProblems(r3, w.doc.items).some(p => /not a reject pusher/.test(p.msg)), 'an action naming a component of the wrong kind is an error');
  ok(ruleProblems({ ...r2, then: [] }, w.doc.items).some(p => /no actions/.test(p.msg)), 'a rule with no actions is an error');
}

// ---- 6. sensor OFF edge, result filter (NG tracking)
{
  const { w, c1, s } = line(({ c1, s }) => [{ id: 'off', when: { type: 'sensor', id: s.id, edge: 'off' }, then: [{ do: 'conveyor', id: c1.id, run: false }] }]);
  run(w, 12);
  const off = w.events.find(e => e.kind === 'sensor' && !e.on), r = w.events.find(e => e.kind === 'rule');
  ok(off && r && Math.abs(r.t - off.t) < 1e-9 && w.cmdRun.get(c1.id) === 0, 'an OFF rule fires when the beam clears');
  const { w: w2, s: s2 } = line(({ c1, s }) => [{ id: 'ng', when: { type: 'sensor', id: s.id, edge: 'on', result: 'NG' }, then: [{ do: 'conveyor', id: c1.id, run: false }] }]);
  run(w2, 12);
  ok(w2.events.some(e => e.kind === 'sensor' && e.id === s2.id) && !w2.events.some(e => e.kind === 'rule'), 'a rule for products inspected NG does not fire for a product never inspected');
  const { w: w3, s: s3 } = line(({ c1, s }) => [{ id: 'ng', when: { type: 'sensor', id: s.id, edge: 'on', result: 'NG' }, then: [{ do: 'conveyor', id: c1.id, run: false }] }]);
  run(w3, 1); w3.doc.items.find(i => i.name === 'Product 1').insp = 'NG'; run(w3, 9);
  ok(w3.events.some(e => e.kind === 'rule' && e.id === 'ng'), 'and fires for one whose last inspection was NG');
}

// ---- 7. files: fixLogic / logicOf
{
  const raw = [{ id: 'a', name: '  Stop  ', when: { type: 'sensor', id: 'e1', edge: 'off', result: 'NG' }, delay: '0.5', then: [{ do: 'conveyor', id: 'c', run: 1 }, { do: 'bogus' }, { do: 'axis', id: 'x', to: 'Z' }, { do: 'wait', s: -3 }] },
    { id: 'a', when: { type: 'start' }, then: [] }, { when: { type: 'nope' } }, null, { when: { type: 'timer', every: 0.001 }, then: [{ do: 'pusher', id: 'p' }] }];
  const f = fixLogic(raw);
  ok(f.length === 2 && f[0].name === 'Stop' && f[0].delay === 0.5 && f[0].when.result === 'NG' && f[0].when.edge === 'off', 'fixLogic cleans a rule: name trimmed, numbers, trigger fields');
  ok(f[0].then.length === 3 && f[0].then[0].run === true && f[0].then[1].to === 'B' && f[0].then[2].s === 0, 'unknown actions dropped, values clamped to what they can be');
  ok(f[1].when.every === 0.05 && f[1].id && f[1].id !== 'a', 'a duplicate id or an unknown trigger drops the rule; a timer runs at most every 0.05 s');
  ok(JSON.stringify(logicOf({})) === '{}' && JSON.stringify(logicOf({ logic: [] })) === '{}' && logicOf({ logic: raw }).logic.length === 2, 'logicOf: a line without rules keeps no logic key (saved as before)');
  ok(JSON.stringify(fixLogic(JSON.parse(JSON.stringify(f)))) === JSON.stringify(f), 'a cleaned list goes through a file unchanged');
  ok(Object.keys(TRIGGERS).join() === 'sensor,camera,timer,start' && Object.keys(ACTIONS).join() === 'conveyor,axis,rotary,camera,pusher,wait', 'triggers: sensor, camera, timer, start; actions: conveyor, axis, rotary, camera, pusher, wait');
}

// ---- 8. a line without rules (the sample line) runs exactly as before: same events at the same times
{
  const a = new World(new THREE.Scene()); a.doc = demoDoc(); a.rebuild();
  const { World: Old, demoDoc: oldDemo } = await import('./old/model.js');
  const b = new Old(new THREE.Scene()); b.doc = oldDemo(); b.rebuild();
  for (let k = 0; k < 60 * 40; k++) { a.step(DT); b.step(DT); }
  const sig = W => W.events.map(e => `${e.kind}@${e.t.toFixed(4)}`).join(' ');
  ok(a.events.length > 20 && sig(a) === sig(b), `the sample line (no rules, no sensors) gives the same ${a.events.length} events at the same times as the old engine`);
  ok(!a.lg.fired.size && !a.sens.size && !a.cams.size, 'and no logic state at all');
}
