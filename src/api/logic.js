// sim.logic: Line Logic, the line's IF-THEN rules (Motion Study › Line Logic): list, add, change (enabled too), remove,
// the schema of triggers and actions, and what is wrong with a rule. Rules are plain JSON (src/simulation/logic.js):
//   { id, name, enabled, when: { type: 'sensor'|'camera'|'timer'|'start', ... }, delay, then: [{ do, ... }] }
// (the line file keeps enabled as on).
import { S } from '../core/state.js';
import { addRule, removeRule, ruleById, rules, updateRule } from '../document/logic-doc.js';
import { ACTIONS, ACTION_FIELDS, TRIGGERS, TRIGGER_FIELDS, fixRule, ruleProblems, ruleText } from '../simulation/logic.js';
import { world } from '../viewport/scene.js';
import { clone, def, fail, idle, nameArg, num, oneOf } from './core.js';

const G = (name, meta, fn) => def('logic', name, { modes: ['line'], ...meta }, fn);
const TYPE_NAME = { sensor: 'sensor', camera: 'camera', conveyor: 'conveyor', linear: 'linear axis', rotary: 'rotary table', pusher: 'reject pusher' };
// A rule as the API shows it: enabled (the file keeps it as on), fired = times it fired in this run (0 before a run).
const ruleJSON = r => { const c = clone(r); return { id: c.id, name: c.name, enabled: c.on !== false, when: c.when, delay: c.delay, then: c.then, text: ruleText(r, S.doc.items), problems: ruleProblems(r, S.doc.items), fired: world.t > 0 && world.lg ? world.lg.fired.get(r.id) || 0 : 0 }; };
// enabled (API) → on (the rule as the document keeps it)
const toDoc = r => { const { enabled, ...rest } = r; return enabled == null ? rest : { ...rest, on: enabled }; };
function needRule(full, id) {
  if (typeof id !== 'string' || !id) fail('BAD_ARG', `${full}: give a rule id (string)`);
  const r = ruleById(id); if (!r) fail('NOT_FOUND', `${full}: no rule ${id}. sim.logic.list() lists the rules.`);
  return r;
}
// A rule given by a script, checked strictly: the trigger and action types, their fields, and that every component
// they name is there and of the right kind (the UI keeps such rules red; the API refuses them).
function checkRule(full, r) {
  const w = r.when;
  if (!w || typeof w !== 'object') fail('BAD_ARG', `${full}: when is required: { type: ${Object.keys(TRIGGERS).map(k => `'${k}'`).join(' | ')}, ... } (sim.logic.schema())`);
  oneOf(full, 'when.type', w.type, Object.keys(TRIGGERS));
  // a field the trigger / action does not have (a typo such as reslt or strat) is refused, never dropped
  const known = (what, o, key, fields) => {
    const bad = Object.keys(o).filter(k => k !== key && !fields.includes(k));
    if (bad.length) fail('BAD_ARG', `${full}: unknown field ${bad.map(k => `${what}.${k}`).join(', ')}. ${what} of ${key} '${o[key]}' has ${fields.length ? fields.map(k => `${what}.${k}`).join(', ') : `no other field`} (sim.logic.schema())`);
  };
  known('when', w, 'type', TRIGGER_FIELDS[w.type]);
  const ref = (what, id, type) => {
    if (typeof id !== 'string' || !id) fail('BAD_ARG', `${full}: ${what}.id is required: the id of a ${TYPE_NAME[type]} (sim.line.list({ type: '${type}' }))`);
    const it = S.doc.items.find(i => i.id === id); if (!it) fail('NOT_FOUND', `${full}: ${what}.id: no component ${id}. sim.line.list({ type: '${type}' }) lists the ${TYPE_NAME[type]}s.`);
    if (it.type !== type) fail('BAD_ARG', `${full}: ${what}.id: ${it.name} is a ${it.type}, not a ${TYPE_NAME[type]}`);
  };
  if (TRIGGERS[w.type].ref) ref('when', w.id, TRIGGERS[w.type].ref);
  if (w.type === 'sensor') { if (w.edge != null) oneOf(full, 'when.edge', w.edge, ['on', 'off']); if (w.result != null) oneOf(full, 'when.result', w.result, ['OK', 'NG']); }
  if (w.type === 'camera') oneOf(full, 'when.result', w.result, ['OK', 'NG']);
  // numbers are checked, never replaced by a default (the Line Logic fields clamp what is typed; the API refuses)
  if (w.type === 'timer') {
    if (w.every == null) fail('BAD_ARG', `${full}: when.every (s) is required for a timer, at least 0.05`);
    num(full, 'when.every (seconds)', w.every, { min: 0.05 });
    if (w.start != null) num(full, 'when.start (seconds)', w.start, { min: 0 });
  }
  if (r.delay != null) num(full, 'delay (seconds)', r.delay, { min: 0 });
  if (!Array.isArray(r.then) || !r.then.length) fail('BAD_ARG', `${full}: then must be a list of at least one action: [{ do: ${Object.keys(ACTIONS).map(k => `'${k}'`).join(' | ')}, ... }]`);
  r.then.forEach((a, k) => {
    if (!a || typeof a !== 'object') fail('BAD_ARG', `${full}: then[${k}] must be an action object`);
    oneOf(full, `then[${k}].do`, a.do, Object.keys(ACTIONS));
    known(`then[${k}]`, a, 'do', ACTION_FIELDS[a.do]);
    if (ACTIONS[a.do].ref) ref(`then[${k}]`, a.id, ACTIONS[a.do].ref);
    if (a.do === 'conveyor' && typeof a.run !== 'boolean') fail('BAD_ARG', `${full}: then[${k}].run must be true (Run) or false (Stop)`);
    if (a.do === 'axis') oneOf(full, `then[${k}].to`, a.to, ['A', 'B']);
    if (a.do === 'wait') { if (a.s == null) fail('BAD_ARG', `${full}: then[${k}].s (seconds to wait) is required`); num(full, `then[${k}].s (seconds to wait)`, a.s, { min: 0 }); }
  });
  nameArg(full, 'name', r.name);
}

G('schema', {
  summary: 'What a rule can say: the trigger types (when) and action types (then) with their fields and the kind of component each names. A rule: { name, enabled, when, delay, then: [actions] }.',
  modes: null, params: [], returns: '{ triggers: [{ type, label, summary, item, fields }], actions: [{ do, label, summary, item, fields }] }',
  example: "sim.logic.schema().actions.map(a => a.do) // → ['conveyor', 'axis', 'rotary', 'camera', 'pusher', 'wait']",
}, () => ({
  triggers: Object.entries(TRIGGERS).map(([type, t]) => ({ type, label: t.label, summary: t.summary, item: t.ref, fields: { sensor: { id: 'sensor id (any kind)', edge: "'on' (default) | 'off'", result: "optional: 'OK' | 'NG', only a product whose last inspection gave that result" }, camera: { id: 'camera id', result: "'OK' | 'NG'" }, timer: { every: 'seconds (≥ 0.05)', start: 'seconds before the first period (default 0)' }, start: {} }[type] })),
  actions: Object.entries(ACTIONS).map(([d, a]) => ({ do: d, label: a.label, summary: a.summary, item: a.ref, fields: { conveyor: { id: 'conveyor id', run: 'true (Run) | false (Stop)' }, axis: { id: 'linear axis id (Motion type Triggered)', to: "'A' | 'B'" }, rotary: { id: 'rotary table id (Motion type Triggered)' }, camera: { id: 'camera id (Trigger not Off)' }, pusher: { id: 'reject pusher id' }, wait: { s: 'seconds' } }[d] })),
}));
G('list', {
  summary: 'The rules of the line in order, each with its text in words, its problems ([{ level: error|warn, msg }]: a rule with an error is skipped in the run) and how many times it fired in the run (0 before a run).',
  params: [], returns: '[{ id, name, enabled, when, delay, then, text, problems, fired }] (fired: times it fired in this run, 0 before a run)', example: 'sim.logic.list().map(r => r.text)',
}, () => rules().map(ruleJSON));
G('get', {
  summary: 'One rule, as sim.logic.list() gives it.',
  params: [{ name: 'id', type: 'string', required: true, desc: 'Rule id' }], returns: '{ id, name, enabled, when, delay, then, text, problems, fired }',
  example: 'sim.logic.get(ruleId).problems',
}, id => ruleJSON(needRule('sim.logic.get', id)));
G('add', {
  summary: "Add a rule (Line Logic › + Add Rule). when: { type: 'sensor', id, edge: 'on'|'off', result?: 'OK'|'NG' } | { type: 'camera', id, result: 'OK'|'NG' } | { type: 'timer', every, start? } | { type: 'start' }; then: [{ do: 'conveyor', id, run: true|false } | { do: 'axis', id, to: 'A'|'B' } | { do: 'rotary', id } | { do: 'camera', id } | { do: 'pusher', id } | { do: 'wait', s }]. Axes and tables moved by rules need Motion type 'trig' (Triggered), a camera Trigger 'logic'. A field that the trigger or action does not have (a typo such as reslt) is refused with BAD_ARG, never dropped; sim.logic.schema() lists the fields. One Undo step; saved in the line file.",
  params: [{ name: 'rule', type: 'object', required: true }, { name: 'rule.name', type: 'string', desc: 'Name (default Rule N)' },
    { name: 'rule.enabled', type: 'boolean', default: true, desc: 'false: the rule stays in the line but does not run' }, { name: 'rule.when', type: 'object', required: true, desc: 'The trigger' },
    { name: 'rule.delay', type: 'number', default: 0, desc: 'Seconds before the first action' }, { name: 'rule.then', type: 'object[]', required: true, desc: 'The actions, in order (at least one)' }],
  returns: 'the rule, as sim.logic.get(id)',
  example: "sim.logic.add({ name: 'Stop at the eye', when: { type: 'sensor', id: eye.id, edge: 'on' }, then: [{ do: 'conveyor', id: conv.id, run: false }, { do: 'wait', s: 2 }, { do: 'conveyor', id: conv.id, run: true }] })",
}, r => {
  idle('sim.logic.add'); checkRule('sim.logic.add', r);
  const id = addRule(toDoc(r)); if (!id) fail('REFUSED', 'sim.logic.add: the rule was not added');
  return ruleJSON(ruleById(id));
});
G('update', {
  summary: 'Change a rule: the fields given replace the rule\'s (when and then are replaced whole); enabled: false disables it (its checkbox in Line Logic: it stays in the line but does not run). One Undo step.',
  params: [{ name: 'id', type: 'string', required: true, desc: 'Rule id' }, { name: 'patch', type: 'object', required: true },
    { name: 'patch.name', type: 'string', desc: 'Name' }, { name: 'patch.enabled', type: 'boolean', desc: 'true: enabled, false: disabled' }, { name: 'patch.when', type: 'object', desc: 'The trigger (whole)' },
    { name: 'patch.delay', type: 'number', desc: 'Seconds before the first action' }, { name: 'patch.then', type: 'object[]', desc: 'The actions (whole list)' }],
  returns: 'the rule, as sim.logic.get(id)', example: "sim.logic.update(ruleId, { delay: 0.5, name: 'Reject NG' })",
}, (id, p) => {
  idle('sim.logic.update'); const r = needRule('sim.logic.update', id);
  checkRule('sim.logic.update', { ...r, ...p });
  if (!fixRule({ ...r, ...toDoc(p) })) fail('BAD_ARG', 'sim.logic.update: not a rule');
  if (!updateRule(id, toDoc(p))) fail('REFUSED', 'sim.logic.update: the rule was not changed');
  return ruleJSON(ruleById(id));
});
G('remove', {
  summary: 'Delete a rule (Delete Rule in Line Logic). One Undo step.',
  params: [{ name: 'id', type: 'string', required: true, desc: 'Rule id' }], returns: '{ removed: [id] }', example: 'sim.logic.remove(ruleId)',
}, id => { idle('sim.logic.remove'); needRule('sim.logic.remove', id); if (!removeRule(id)) fail('REFUSED', 'sim.logic.remove: not removed'); return { removed: [id] }; });
G('check', {
  summary: 'What is wrong with the rules now: for each rule with a problem, its id, name and problems (error: it is skipped in the run, for example a component it names was deleted; warn: an action that does nothing, for example an axis not in Triggered mode).',
  params: [], returns: '[{ id, name, problems: [{ level, msg }] }]', example: 'sim.line.remove(eye.id); sim.logic.check()',
}, () => rules().map(r => ({ id: r.id, name: r.name, problems: ruleProblems(r, S.doc.items) })).filter(x => x.problems.length));
