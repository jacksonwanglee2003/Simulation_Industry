// Line Logic: simple IF-THEN rules between the line's equipment, as a PLC would run them. No DOM, so it runs in
// Node tests. A rule is plain JSON kept in the line document (doc.logic):
//
//   { id, name, on: true,
//     when: { type: 'sensor', id, edge: 'on' | 'off', result?: 'OK' | 'NG' }   a sensor's output turns ON / OFF (any kind:
//                                                                         a photo eye's beam blocked / cleared, a metal part
//                                                                         near, a distance under its switch point, an encoder
//                                                                         pulse, a cylinder at its end position...)
//         | { type: 'camera', id, result: 'OK' | 'NG' }                       a camera's inspection result
//         | { type: 'timer', every: s, start?: s }                           every N s (first at start + every)
//         | { type: 'start' },                                               once, when the simulation starts
//     delay: s,                                                              before the first action
//     then: [ { do: 'conveyor', id, run: true | false }                      Run / Stop a conveyor
//           | { do: 'axis', id, to: 'A' | 'B' }                              a Triggered linear axis goes to A or B
//           | { do: 'rotary', id }                                           a Triggered rotary table indexes one step
//           | { do: 'camera', id }                                           the camera fires (inspects)
//           | { do: 'pusher', id }                                           the reject pusher fires
//           | { do: 'wait', s } ] }                                          a pause before the next action
//
// A sensor trigger with result fires only for a product whose last inspection (a camera seeing it whole and in
// focus) gave that result: the NG tracking a PLC does between the camera and the reject station.
// The World (world.js) calls logicStep() once per time step with the signals of that step; the rules' actions
// call back into the World (cmdConveyor, cmdAxis, cmdRotary, triggerCamera, firePusher).

import { chainOf } from './drive.js';
import { progOf } from './prog.js';

export const TRIGGERS = {
  sensor: { label: 'Sensor', ref: 'sensor', summary: "A sensor's output turns ON or OFF (a product breaks a beam, a metal part comes near, a distance under its switch point, an encoder pulse, a cylinder at its end position...)" },
  camera: { label: 'Camera result', ref: 'camera', summary: 'A camera fired and saw a whole product in focus that is OK, or one that is NG' },
  timer: { label: 'Timer', ref: null, summary: 'Every N seconds of the run' },
  start: { label: 'Simulation start', ref: null, summary: 'Once, when the run starts' },
};
export const ACTIONS = {
  conveyor: { label: 'Conveyor Run / Stop', ref: 'conveyor', summary: 'Run or stop a conveyor (its feeder pauses while it is stopped)' },
  axis: { label: 'Linear axis Go to A / B', ref: 'linear', summary: 'A linear axis in Triggered mode moves to its position A or B (its speed and acceleration)' },
  rotary: { label: 'Rotary table Index', ref: 'rotary', summary: 'A rotary table in Triggered mode turns one index angle' },
  camera: { label: 'Camera Trigger', ref: 'camera', summary: 'The camera takes a picture: inspects the products in its field of view' },
  pusher: { label: 'Pusher Fire', ref: 'pusher', summary: 'The reject pusher extends, pushes the product in front of it off the belt, and returns' },
  wait: { label: 'Wait', ref: null, summary: 'Wait a number of seconds before the next action' },
};
// The fields each trigger type and each action may have (besides type / do). A script's rule with any other field is
// refused (sim.logic.add / update), so a misspelt field never silently changes what the rule does.
export const TRIGGER_FIELDS = { sensor: ['id', 'edge', 'result'], camera: ['id', 'result'], timer: ['every', 'start'], start: [] };
export const ACTION_FIELDS = { conveyor: ['id', 'run'], axis: ['id', 'to'], rotary: ['id'], camera: ['id'], pusher: ['id'], wait: ['s'] };
const TYPE_LABEL = { sensor: 'sensor', camera: 'camera', conveyor: 'conveyor', linear: 'linear axis', rotary: 'rotary table', pusher: 'reject pusher' };

const num = (v, d, min = 0) => { const x = +v; return Number.isFinite(x) ? Math.max(min, x) : d; };
const str = v => (v == null ? '' : String(v));
export const ruleId = () => 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// A trigger, cleaned (unknown type: null).
export function fixWhen(w) {
  if (!w || typeof w !== 'object' || !TRIGGERS[w.type]) return null;
  if (w.type === 'sensor') return { type: 'sensor', id: str(w.id), edge: w.edge === 'off' ? 'off' : 'on', ...(w.result === 'OK' || w.result === 'NG' ? { result: w.result } : {}) };
  if (w.type === 'camera') return { type: 'camera', id: str(w.id), result: w.result === 'OK' ? 'OK' : 'NG' };
  if (w.type === 'timer') return { type: 'timer', every: num(w.every, 5, 0.05), start: num(w.start, 0) };
  return { type: 'start' };
}
// An action, cleaned (unknown: null).
export function fixAction(a) {
  if (!a || typeof a !== 'object' || !ACTIONS[a.do]) return null;
  if (a.do === 'wait') return { do: 'wait', s: num(a.s, 1) };
  if (a.do === 'conveyor') return { do: 'conveyor', id: str(a.id), run: a.run === true || a.run === 1 || a.run === 'run' };
  if (a.do === 'axis') return { do: 'axis', id: str(a.id), to: a.to === 'A' ? 'A' : 'B' };
  return { do: a.do, id: str(a.id) };
}
export function fixRule(r, i = 0) {
  if (!r || typeof r !== 'object') return null;
  const when = fixWhen(r.when); if (!when) return null;
  return { id: str(r.id) || ruleId(), name: str(r.name).trim().slice(0, 80) || `Rule ${i + 1}`, on: r.on !== false && r.on !== 0, when, delay: num(r.delay, 0),
    then: (Array.isArray(r.then) ? r.then : []).map(fixAction).filter(Boolean).slice(0, 50) };
}
// The rules of a document, cleaned for files and the library. A rule whose component was deleted is kept (it
// shows red and is skipped), so an Undo of the delete brings it back to work.
export function fixLogic(list) {
  const out = [], ids = new Set();
  for (const [i, r] of (Array.isArray(list) ? list : []).entries()) { const f = fixRule(r, i); if (f && !ids.has(f.id)) { ids.add(f.id); out.push(f); } }
  return out;
}

// What is wrong with a rule in this document: [{ level: 'error' | 'warn', msg }]. A rule with an error is skipped
// in the run (a component it names is gone or of the wrong type, no actions); a warning names an action that will do
// nothing (an axis not in Triggered mode, a camera whose Trigger is Off).
export function ruleProblems(rule, items) {
  const out = [], by = new Map((items || []).map(i => [i.id, i]));
  const ref = (id, type, what) => {
    const it = by.get(id);
    if (!id) { out.push({ level: 'error', msg: `${what}: no ${TYPE_LABEL[type]} chosen` }); return null; }
    if (!it) { out.push({ level: 'error', msg: `${what}: the ${TYPE_LABEL[type]} was deleted` }); return null; }
    if (it.type !== type) { out.push({ level: 'error', msg: `${what}: ${it.name} is not a ${TYPE_LABEL[type]}` }); return null; }
    return it;
  };
  const w = rule.when;
  const wi = TRIGGERS[w.type].ref ? ref(w.id, TRIGGERS[w.type].ref, 'When') : null;
  // an encoder or a cylinder switch sees no product: a product-result condition never holds
  if (wi && w.type === 'sensor' && w.result && ['encoder', 'cylsw'].includes(wi.p.kind)) out.push({ level: 'warn', msg: `When: ${wi.name} sees no product, so "product inspected ${w.result}" never matches` });
  if (!rule.then.length) out.push({ level: 'error', msg: 'Then: no actions' });
  rule.then.forEach((a, k) => {
    const A = ACTIONS[a.do]; if (!A.ref) return;
    const it = ref(a.id, A.ref, `Action ${k + 1}`); if (!it) return;
    // a conveyor, axis or table driven by its motor (round 9) whose drive chain is broken stands still
    if (it.p.drive === 'motor') { const ch = chainOf(items, it); if (ch.status !== 'ok') out.push({ level: 'warn', msg: `Action ${k + 1}: ${it.name} is set to be driven by a motor, but it stands still: ${ch.message}` }); }
    if ((a.do === 'axis' || a.do === 'rotary') && it.p.mode !== 'trig') out.push({ level: 'warn', msg: `Action ${k + 1}: ${it.name} is not in Triggered mode (Motion type), so it does not move` });
    if (a.do === 'camera' && it.p.trig === 'off') out.push({ level: 'warn', msg: `Action ${k + 1}: the Trigger of ${it.name} is Off, so it does not inspect` });
    else if (a.do === 'camera' && it.p.kind === 'line' && it.p.trig !== 'logic') out.push({ level: 'warn', msg: `Action ${k + 1}: ${it.name} is a line-scan camera that images each product passing by itself (Trigger ${it.p.trig}): set its Trigger to By Line Logic to arm it with this action` });
  });
  if (w.type === 'camera') { const c = by.get(w.id); if (c && c.type === 'camera' && c.p.trig === 'off') out.push({ level: 'warn', msg: `When: the Trigger of ${c.name} is Off, so it gives no result` }); }
  return out;
}
// The logic of a line file as the document keeps it: { logic: [...] } when the file has rules, {} when not (so
// a line without rules is saved exactly as before), and its Program (round 10, prog.js: { prog } when it has one).
// Every save, open, Pack and Go and autosave path goes through here, so each keeps the program.
export const logicOf = o => { const l = fixLogic(o && o.logic); return { ...(l.length ? { logic: l } : {}), ...progOf(o) }; };
export const ruleOk = (rule, items) => !ruleProblems(rule, items).some(p => p.level === 'error');

// A rule in words, for the UI, the event log and the API: "Photo Eye 1 ON → Stop Infeed Conveyor, wait 2 s, Run Infeed Conveyor".
export function ruleText(rule, items) {
  const by = new Map((items || []).map(i => [i.id, i])), nm = id => (by.get(id) || {}).name || '(deleted)';
  const w = rule.when;
  const when = w.type === 'sensor' ? `${nm(w.id)} ${w.edge === 'off' ? 'OFF' : 'ON'}${w.result ? ` (product ${w.result})` : ''}`
    : w.type === 'camera' ? `${nm(w.id)} result ${w.result}` : w.type === 'timer' ? `every ${w.every} s${w.start ? ` from ${w.start} s` : ''}` : 'simulation start';
  const act = a => a.do === 'wait' ? `wait ${a.s} s` : a.do === 'conveyor' ? `${a.run ? 'Run' : 'Stop'} ${nm(a.id)}` : a.do === 'axis' ? `${nm(a.id)} Go to ${a.to}`
    : a.do === 'rotary' ? `Index ${nm(a.id)}` : a.do === 'camera' ? `Trigger ${nm(a.id)}` : `Fire ${nm(a.id)}`;
  return `${when} → ${rule.delay ? `after ${rule.delay} s: ` : ''}${rule.then.map(act).join(', ') || '(no actions)'}`;
}

// ---- the run
export function logicReset(world) { world.lg = { timers: new Map(), queue: [], seq: 0, started: false, fired: new Map() }; }

// Run the rules for the step that ends at world.t. sig: the signals of the step, [{ type: 'sensor', id, on, product, value? }
// | { type: 'camera', id, result }]; actions can add more (a camera action gives a camera result) in the same step.
export function logicStep(world, sig) {
  const rules = (world.doc.logic || []).filter(r => r && r.on);
  const lg = world.lg || (logicReset(world), world.lg), now = world.t, eps = 1e-9;
  if (!rules.length && !lg.queue.length) return;
  const items = world.doc.items, good = new Map(rules.map(r => [r.id, ruleOk(r, items)]));
  const fire = r => {
    if (!good.get(r.id)) return;
    lg.fired.set(r.id, (lg.fired.get(r.id) || 0) + 1);
    world.emit({ t: now, kind: 'rule', id: r.id, name: r.name });
    let at = now + (+r.delay || 0);
    for (const a of r.then) { if (a.do === 'wait') at += +a.s || 0; else lg.queue.push({ t: at, a, rule: r.id, n: lg.seq++ }); }
  };
  if (!lg.started) { lg.started = true; for (const r of rules) if (r.when.type === 'start') fire(r); }
  for (const r of rules) if (r.when.type === 'timer') {
    const ev = Math.max(0.05, +r.when.every || 0);
    let next = lg.timers.has(r.id) ? lg.timers.get(r.id) : (+r.when.start || 0) + ev;
    while (now >= next - 1e-6) { fire(r); next += ev; }
    lg.timers.set(r.id, next);
  }
  const match = (r, s) => {
    const w = r.when;
    if (w.type !== s.type || w.id !== s.id) return false;
    if (s.type === 'sensor') { if ((w.edge === 'off') === s.on) return false; if (w.result) { const p = items.find(i => i.id === s.product); if (!p || p.insp !== w.result) return false; } return true; }
    return s.type === 'camera' && s.result === w.result;
  };
  const queue = sig.slice();
  for (let guard = 0; guard < 500; guard++) {
    if (queue.length) { const s = queue.shift(); for (const r of rules) if (match(r, s)) fire(r); continue; }
    lg.queue.sort((a, b) => a.t - b.t || a.n - b.n);
    if (!lg.queue.length || lg.queue[0].t > now + eps) break;
    const { a } = lg.queue.shift();
    const out = world.act(a);
    if (out) queue.push(out);
  }
}
