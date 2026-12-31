// sim.seq: the line's Program (round 10): Sequences (simplified IEC 61131-3 SFC charts: steps with qualified actions,
// transitions with conditions), variables, the text form and the operator panel (Start, Stop, Reset, Step mode, Next,
// Ack). Charts are plain JSON (src/simulation/prog.js):
//   { id, name, tag: 'SEQ1', enabled, fault: 'stop'|'warn', cycle: 'S0',
//     steps: [{ id: 'S0', name, init, timeout, actions: [{ q: 'N'|'S'|'R'|'P'|'D'|'L'|'SET'|'INC'|'DEC'|'LOG'|'ALARM', sig?, t?, expr?, text? }] }],
//     trans: [{ id: 'T0', from: ['S0'], to: ['S1'], cond: 'PE1.ON', delay }] }
// (the line file keeps enabled as on). Every edit is checked strictly (unknown fields, types, and the problems of
// what it adds or changes: an error is BAD_ARG with details.problems), then stored as one Undo step.
import { S } from '../core/state.js';
import { chartOf, draft, finish, prog, removeStepIn, renameVarIn, renumberIn, replaceProg, retagChartIn, tagRefusal } from '../document/prog-doc.js';
import { ACTION_FIELDS, ACTION_INFO, DTYPES, LIMITS, QUALS, SYSTEM, VAR_RE, autoTags, chartId, progProblems, progRefs, reserved } from '../simulation/prog.js';
import { KEYWORDS } from '../simulation/prog-expr.js';
import { chartToText, progToText, textToProg } from '../simulation/prog-text.js';
import { SIG_TYPES } from '../simulation/mech-io.js';
import { ioValue, seqCmd, seqState } from '../simulation/seq.js';
import { world } from '../viewport/scene.js';
import { clone, def, fail, idle, nameArg, num, oneOf, shown } from './core.js';

const G = (name, meta, fn) => def('seq', name, { modes: ['line'], ...meta }, fn);
const up = s => String(s).toUpperCase();
const typeOf = v => Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v;
const CHART_FIELDS = ['name', 'tag', 'enabled', 'fault', 'cycle', 'steps', 'trans'];
const STEP_FIELDS = ['id', 'name', 'init', 'timeout', 'actions', 'next'];
const TRANS_FIELDS = ['id', 'from', 'to', 'cond', 'delay'];
const VAR_FIELDS = ['name', 'type', 'init', 'desc'];
const SCHEMA = '(sim.seq.schema())';

// ---- results
const problemsOf = (p, id) => progProblems(p, S.doc.items, S.doc.logic).filter(x => x.chart === id).map(({ chart, ...x }) => x);
const r3 = x => Math.round(x * 1000) / 1000;
function runtime(c) {
  const st = seqState(world).charts.find(x => x.id === c.id);
  return { active: st ? st.active.map(s => ({ step: s, t: st.stepT[s] })) : [], cycles: st ? st.cycles : { n: 0, last: null, min: null, avg: null, max: null }, alarm: st ? st.alarm : null };
}
const stepJSON = s => ({ id: s.id, name: s.name, init: s.init, timeout: s.timeout, actions: clone(s.actions) });
const transJSON = t => ({ id: t.id, from: t.from.slice(), to: t.to.slice(), cond: t.cond, delay: t.delay });
function chartJSON(c) {
  return { id: c.id, name: c.name, tag: c.tag, enabled: c.on !== false, fault: c.fault, cycle: c.cycle, steps: c.steps.map(stepJSON), trans: c.trans.map(transJSON),
    problems: problemsOf(prog(), c.id), text: chartToText(c), runtime: runtime(c) };
}
function needChart(full, id) {
  if (typeof id !== 'string' || !id) fail('BAD_ARG', `${full}: give a sequence id or tag (string)`);
  const c = chartOf(id); if (!c) fail('NOT_FOUND', `${full}: no sequence ${id}. sim.seq.list() lists the sequences (id and tag).`);
  return c;
}
const needStep = (full, c, sid) => {
  if (typeof sid !== 'string' || !sid) fail('BAD_ARG', `${full}: give a step id (string, 'S0')`);
  const s = c.steps.find(x => x.id === up(sid)); if (!s) fail('NOT_FOUND', `${full}: ${c.name} has no step ${sid} (steps: ${c.steps.map(x => x.id).join(', ') || 'none'})`);
  return s;
};
const needTrans = (full, c, tid) => {
  if (typeof tid !== 'string' || !tid) fail('BAD_ARG', `${full}: give a transition id (string, 'T0')`);
  const t = c.trans.find(x => x.id === up(tid)); if (!t) fail('NOT_FOUND', `${full}: ${c.name} has no transition ${tid} (transitions: ${c.trans.map(x => x.id).join(', ') || 'none'})`);
  return t;
};

// a step or transition by its ref 'SEQ1.S2' / 'SEQ1.T0': the sequence (id or tag), a dot, the step / transition id
function needRef(full, ref, what) {
  const S_ = what === 'step', ex = S_ ? "'SEQ1.S2'" : "'SEQ1.T0'";
  if (typeof ref !== 'string' || !/^[^.\s]+\.[A-Za-z]\d{1,4}$/.test(ref.trim())) fail('BAD_ARG', `${full}: id must be a ${what} ref: the sequence id or tag, a dot and the ${what} id (${ex}), got ${shown(ref)}`);
  const [cid, xid] = ref.trim().split('.'), c = needChart(full, cid);
  return { c, x: S_ ? needStep(full, c, xid) : needTrans(full, c, xid) };
}
const refOf = (c, x) => `${c.tag}.${x.id}`;

// ---- strict checks of what a script gives
function known(full, what, o, fields, extra = '') {
  const bad = Object.keys(o).filter(k => !fields.includes(k));
  if (bad.length) fail('BAD_ARG', `${full}: unknown field ${bad.map(k => `${what ? what + '.' : ''}${k}`).join(', ')}. ${what || 'It'} has ${fields.join(', ')}${extra} ${SCHEMA}`);
}
const obj = (full, what, v) => { if (!v || typeof v !== 'object' || Array.isArray(v)) fail('BAD_ARG', `${full}: ${what} must be an object, not ${typeOf(v)}`); return v; };
const bool = (full, what, v) => { if (typeof v !== 'boolean') fail('BAD_ARG', `${full}: ${what} must be true or false, got ${shown(v)}`); return v; };
const strv = (full, what, v, max) => { if (typeof v !== 'string') fail('BAD_ARG', `${full}: ${what} must be a string, not ${typeOf(v)}`); if (max && v.length > max) fail('BAD_ARG', `${full}: ${what} is longer than ${max} characters`); return v; };
const stepId = (full, what, v) => { strv(full, what, v); if (!/^S\d{1,4}$/i.test(v.trim())) fail('BAD_ARG', `${full}: ${what} must be a step id: S and a number ('S0', 'S12'), got ${shown(v)}`); return up(v.trim()); };
function checkAction(full, what, a) {
  obj(full, what, a);
  if (a.q === undefined) fail('BAD_ARG', `${full}: ${what}.q is required: ${QUALS.map(q => `'${q}'`).join(' | ')} ${SCHEMA}`);
  oneOf(full, `${what}.q`, a.q, QUALS);
  known(full, what, a, ['q', ...ACTION_FIELDS[a.q]], ` for q '${a.q}'`);
  if (a.q === 'LOG' || a.q === 'ALARM') { if (a.text === undefined) fail('BAD_ARG', `${full}: ${what}.text is required for ${a.q}`); strv(full, `${what}.text`, a.text, LIMITS.text); if (!a.text.trim()) fail('BAD_ARG', `${full}: ${what}.text must not be blank`); return; }
  if (a.sig === undefined) fail('BAD_ARG', `${full}: ${what}.sig is required for ${a.q}: a signal (CV1.RUN) or a variable`);
  strv(full, `${what}.sig`, a.sig, 60); if (!a.sig.trim()) fail('BAD_ARG', `${full}: ${what}.sig must not be blank`);
  if (a.q === 'D' || a.q === 'L') { if (a.t === undefined) fail('BAD_ARG', `${full}: ${what}.t (seconds) is required for ${a.q}, above 0`); num(full, `${what}.t (seconds)`, a.t, { gt: 0 }); }
  if (a.q === 'SET') { if (a.expr === undefined) fail('BAD_ARG', `${full}: ${what}.expr is required for SET: the value (an expression)`); strv(full, `${what}.expr`, a.expr, LIMITS.expr); }
}
function checkStep(full, what, s, patch = false) {
  obj(full, what, s);
  known(full, what, s, patch ? STEP_FIELDS.filter(k => k !== 'id' && k !== 'next') : STEP_FIELDS, patch ? ' (a step is renumbered with sim.seq.renumber; transitions with addTrans / updateTrans)' : '');
  if (s.id !== undefined) stepId(full, `${what}.id`, s.id);
  if (s.name !== undefined) nameArg(full, `${what}.name`, s.name);
  if (s.init !== undefined) bool(full, `${what}.init`, s.init);
  if (s.timeout !== undefined) num(full, `${what}.timeout (seconds, 0 = none)`, s.timeout, { min: 0 });
  if (s.next !== undefined) strv(full, `${what}.next (the condition to the next step)`, s.next, LIMITS.expr);
  if (s.actions !== undefined) {
    if (!Array.isArray(s.actions)) fail('BAD_ARG', `${full}: ${what}.actions must be a list of actions, not ${typeOf(s.actions)}`);
    if (s.actions.length > LIMITS.actions) fail('BAD_ARG', `${full}: ${what}.actions: a step has at most ${LIMITS.actions} actions`);
    s.actions.forEach((a, k) => checkAction(full, `${what}.actions[${k}]`, a));
  }
}
function checkTrans(full, what, t, patch = false) {
  obj(full, what, t);
  known(full, what, t, patch ? TRANS_FIELDS.filter(k => k !== 'id') : TRANS_FIELDS);
  if (t.id !== undefined) { strv(full, `${what}.id`, t.id); if (!/^T\d{1,4}$/i.test(t.id.trim())) fail('BAD_ARG', `${full}: ${what}.id must be a transition id: T and a number ('T0'), got ${shown(t.id)}`); }
  for (const k of ['from', 'to']) {
    if (t[k] === undefined) { if (!patch) fail('BAD_ARG', `${full}: ${what}.${k} is required: a step id or a list of them ('S0' or ['S1', 'S2'])`); continue; }
    const l = typeof t[k] === 'string' ? [t[k]] : t[k];
    if (!Array.isArray(l) || !l.length) fail('BAD_ARG', `${full}: ${what}.${k} must be a step id or a non-empty list of them, not ${typeOf(t[k])}`);
    l.forEach((s, i) => stepId(full, `${what}.${k}${typeof t[k] === 'string' ? '' : `[${i}]`}`, s));
  }
  if (t.cond !== undefined) { strv(full, `${what}.cond`, t.cond, LIMITS.expr); }
  else if (!patch) fail('BAD_ARG', `${full}: ${what}.cond is required: the condition ('PE1.ON', 'TRUE' for none)`);
  if (t.delay !== undefined) num(full, `${what}.delay (seconds)`, t.delay, { min: 0 });
}
// the step / trans JSON a script gives → the document's (ids upper case, from / to lists)
const docStep = s => { const o = { ...s }; delete o.next; if (o.id !== undefined) o.id = up(o.id.trim()); return o; };
const docTrans = t => ({ ...t, ...(t.id !== undefined ? { id: up(t.id.trim()) } : {}), ...(t.from !== undefined ? { from: [].concat(t.from).map(x => up(x.trim())) } : {}), ...(t.to !== undefined ? { to: [].concat(t.to).map(x => up(x.trim())) } : {}) });
const freeId = (prefix, used) => { let n = 0; while (used.has(prefix + n)) n++; used.add(prefix + n); return prefix + n; };
// steps (with next sugar) and trans of a chart given whole → the document's lists
function buildSteps(full, steps, trans) {
  if (!Array.isArray(steps)) fail('BAD_ARG', `${full}: steps must be a list of steps, not ${typeOf(steps)}`);
  if (steps.length > LIMITS.steps) fail('BAD_ARG', `${full}: a sequence has at most ${LIMITS.steps} steps`);
  steps.forEach((s, i) => checkStep(full, `steps[${i}]`, s));
  if (trans !== undefined) {
    if (!Array.isArray(trans)) fail('BAD_ARG', `${full}: trans must be a list of transitions, not ${typeOf(trans)}`);
    trans.forEach((t, i) => checkTrans(full, `trans[${i}]`, t));
  }
  const used = new Set(), out = steps.map(docStep);
  for (const s of out) if (s.id !== undefined) { if (used.has(s.id)) fail('BAD_ARG', `${full}: duplicate step id ${s.id}`); used.add(s.id); }
  for (const s of out) if (s.id === undefined) s.id = freeId('S', used);
  if (out.length && !out.some(s => s.init === true)) out[0].init = true;
  const tr = (trans || []).map(docTrans), tu = new Set();
  for (const t of tr) if (t.id !== undefined) { if (tu.has(t.id)) fail('BAD_ARG', `${full}: duplicate transition id ${t.id}`); tu.add(t.id); }
  for (const t of tr) if (t.id === undefined) t.id = freeId('T', tu);
  // next: a transition from each such step to the next one in the list (the last → the first)
  steps.forEach((s, i) => { if (s.next !== undefined) tr.push({ id: freeId('T', tu), from: [out[i].id], to: [out[(i + 1) % out.length].id], cond: s.next, delay: 0 }); });
  return { steps: out, trans: tr };
}
// The draft p is stored unless it brings a new error problem in chart id (or in the program's own, chart null); what:
// a filter of the problems that count (a step's, a transition's). Errors the program had before (a component deleted
// since) do not block a change.
function commit(full, p, id, what = () => true) {
  const f = finish(p), probs = progProblems(f, S.doc.items, S.doc.logic);
  const had = new Set(progProblems(prog(), S.doc.items, S.doc.logic).filter(x => x.level === 'error').map(x => `${x.chart}|${x.msg}`));
  const bad = probs.filter(x => x.level === 'error' && (id === '*' || x.chart === id || x.chart === null) && what(x) && !had.has(`${x.chart}|${x.msg}`));
  if (bad.length) fail('BAD_ARG', `${full}: ${bad.slice(0, 3).map(x => x.msg).join('; ')}${bad.length > 3 ? ` (and ${bad.length - 3} more)` : ''}. Nothing was changed.`, { problems: bad.map(({ chart, ...x }) => x) });
  if (!replaceProg(f)) fail('REFUSED', `${full}: the program was not changed`);
  return f;
}
const chartIn = (p, id) => p.charts.find(c => c.id === id);
function checkChart(full, c, patch) {
  obj(full, patch ? 'patch' : 'chart', c);
  known(full, patch ? 'patch' : 'chart', c, CHART_FIELDS);
  if (c.name !== undefined) nameArg(full, 'name', c.name);
  if (c.tag !== undefined) strv(full, 'tag', c.tag);
  if (c.enabled !== undefined) bool(full, 'enabled', c.enabled);
  if (c.fault !== undefined) oneOf(full, 'fault', c.fault, ['stop', 'warn']);
  if (c.cycle !== undefined) stepId(full, 'cycle', c.cycle);
}

// ---- functions
G('schema', {
  summary: "What a program can say: the action qualifiers (q) with their fields, the signals of each equipment type (outputs a program writes, inputs it reads), the system signals (OP.*, SYS.*), the expression language (operators, functions, literals) and the limits. Sequences read signals as TAG.SIG (PE1.ON): sim.io.list() gives the tags of the line.",
  modes: null, params: [], returns: '{ actions: [{ q, label, fields, summary }], signals: { <type>: [{ sig, dir, type, mode, unit, desc, kinds? }] }, system: [{ key, type, desc }], expr: { operators, functions, literals }, limits }',
  example: "sim.seq.schema().signals.aircyl.map(s => s.sig) // → ['EXT', 'RET', 'AT_EXT', 'AT_RET', 'POS', 'BUSY']",
}, () => ({
  actions: QUALS.map(q => ({ q, label: ACTION_INFO[q].label, fields: Object.fromEntries(ACTION_FIELDS[q].map(f => [f, { sig: q === 'SET' ? 'a variable or a setpoint output (AX1.TARGET, RT1.STATION_SP, CV1.SPEED)' : q === 'INC' || q === 'DEC' ? 'an INT variable' : 'a BOOL output (CV1.RUN) or a BOOL variable', t: 'seconds, above 0', expr: 'an expression of the type of sig', text: `text (${LIMITS.text} characters at most)` }[f]])), summary: ACTION_INFO[q].summary })),
  signals: Object.fromEntries(Object.entries(SIG_TYPES).map(([t, l]) => [t, l.map(d => ({ sig: d.sig, dir: d.dir, type: d.type, mode: d.mode || null, unit: d.unit || '', desc: d.desc, ...(d.kinds ? { kinds: d.kinds.slice() } : {}) }))])),
  system: SYSTEM.map(s => ({ ...s })).concat([
    { key: 'S3.X', type: 'BOOL', desc: 'Step S3 of this sequence is active' }, { key: 'S3.T', type: 'REAL', desc: 'Seconds step S3 has been active' },
    { key: 'SEQ2.S3.X', type: 'BOOL', desc: 'Step S3 of sequence SEQ2 is active (also SEQ2.S3.T)' }, { key: 'SEQ2.CYCLES', type: 'INT', desc: 'Cycles of SEQ2 so far' }, { key: 'SEQ2.CYCLE_T', type: 'REAL', desc: 'Seconds of the last cycle of SEQ2' }]),
  expr: {
    operators: ['NOT (also !)', '* /', '+ -', '= <> < <= > >= (also == !=)', 'AND (also && &)', 'OR (also ||)', 'XOR'],
    functions: ['RE(x): rising edge of a BOOL signal since the last scan', 'FE(x): falling edge', 'ABS(x)', 'MIN(a, b)', 'MAX(a, b)'],
    literals: ['TRUE', 'FALSE', '12 (INT)', '1.5 (REAL)', '200ms, 1.5s, T#2s (REAL seconds)'],
    keywords: KEYWORDS.slice(), notes: 'Names are case-insensitive. Division by 0 gives 0; a comparison with NaN (a distance sensor that sees nothing) is false. A condition must be BOOL: compare numbers (CYL1.POS > 50).',
  },
  limits: { ...LIMITS },
}));
G('list', {
  summary: 'The sequences of the line in order: id, name, tag, enabled, the number of steps and transitions, problems ([{ level: error|warn, msg, step?, trans?, action? }]: a sequence with an error does not run), the active steps in the run and its cycles.',
  params: [], returns: '[{ id, name, tag, enabled, steps, trans, problems, active, cycles }]', example: 'sim.seq.list().map(c => c.tag)',
}, () => prog().charts.map(c => { const r = runtime(c); return { id: c.id, name: c.name, tag: c.tag, enabled: c.on !== false, steps: c.steps.length, trans: c.trans.length, problems: problemsOf(prog(), c.id), active: r.active.map(a => a.step), cycles: r.cycles }; }));
G('get', {
  summary: 'One sequence by id or tag (any case): its steps and transitions, problems, its text (as the Text tab shows it) and its state in the run (active steps with their time, cycles, alarm).',
  params: [{ name: 'id', type: 'string', required: true, desc: "Sequence id or tag ('SEQ1')" }],
  returns: '{ id, name, tag, enabled, fault, cycle, steps, trans, problems, text, runtime: { active: [{ step, t }], cycles, alarm } }', example: "const s = sim.seq.add({ steps: [{ actions: [{ q: 'N', sig: 'CV1.RUN' }], next: 'S0.T > 2' }, { next: 'S1.T > 1' }] }); sim.seq.get(s.tag).runtime.active",
}, id => chartJSON(needChart('sim.seq.get', id)));
G('add', {
  summary: "Add a sequence (a machine cycle). steps: [{ id?, name?, init?, timeout?, actions?, next? }]; actions: [{ q: 'N'|'S'|'R'|'P', sig } | { q: 'D'|'L', sig, t } | { q: 'SET', sig, expr } | { q: 'INC'|'DEC', sig } | { q: 'LOG'|'ALARM', text }]; trans: [{ id?, from, to, cond, delay? }]. Sugar: step.next = a condition makes a transition from that step to the next one in the list (the last to the first), so a cycle is a list of steps each with 'wait until'. The first step is initial when none is. Step ids default S0, S1... in order. An unknown field, a bad qualifier, a condition that does not parse or type, an unknown tag or signal, writing an input, RET on a single solenoid cylinder: BAD_ARG with details.problems; warnings are accepted and listed in problems. One Undo step; saved in the line file.",
  params: [{ name: 'chart', type: 'object', required: true }, { name: 'chart.name', type: 'string', desc: 'Name (default Sequence N)' }, { name: 'chart.tag', type: 'string', desc: 'Tag (default SEQ<n>, the first free): other sequences read SEQ2.S3.X' },
    { name: 'chart.enabled', type: 'boolean', default: true, desc: 'false: kept in the line but does not run' }, { name: 'chart.fault', type: 'string', default: 'stop', desc: "'stop': a watchdog or ALARM stops the program (FAULT); 'warn': it is only logged" },
    { name: 'chart.cycle', type: 'string', desc: 'The step a cycle starts at (default the first initial step): each time a transition enters it, a cycle is counted' },
    { name: 'chart.steps', type: 'object[]', required: true, desc: 'The steps in order' }, { name: 'chart.trans', type: 'object[]', desc: 'The transitions in priority order' }],
  returns: 'the sequence, as sim.seq.get(id)',
  example: "sim.seq.add({ name: 'Index cycle', steps: [{ name: 'Index', timeout: 5, actions: [{ q: 'P', sig: 'RT1.INDEX' }], next: 'RT1.INPOS AND S0.T > 0.1' }, { name: 'Dwell', next: 'S1.T > 1' }] }) // a cylinder: [{ actions: [{ q: 'N', sig: 'CYL1.EXT' }], next: 'CYL1.AT_EXT' }, { next: 'CYL1.AT_RET' }]",
}, c => {
  const full = 'sim.seq.add'; idle(full); checkChart(full, c);
  if (c.steps === undefined) fail('BAD_ARG', `${full}: steps is required: a list of at least one step ([{ actions, next }])`);
  if (!c.steps.length) fail('BAD_ARG', `${full}: steps must hold at least one step`);
  const p = draft(); if (p.charts.length >= LIMITS.charts) fail('REFUSED', `${full}: a program has at most ${LIMITS.charts} sequences`);
  const { steps, trans } = buildSteps(full, c.steps, c.trans), id = chartId();
  const tagUsed = new Set([...p.charts.map(x => up(x.tag)), ...[...autoTags(p, S.doc.items).values()].map(up), ...p.vars.map(v => up(v.name))]);
  let tag = c.tag !== undefined ? c.tag.trim() : null;
  if (tag != null) { const why = tagRefusal(p, tag, id); if (why) fail('BAD_ARG', `${full}: tag: ${why}`); }
  else { let n = 1; while (tagUsed.has('SEQ' + n)) n++; tag = 'SEQ' + n; }
  p.charts.push({ id, name: c.name !== undefined ? c.name.trim() : `Sequence ${p.charts.length + 1}`, tag, on: c.enabled !== false, fault: c.fault || 'stop', cycle: c.cycle ? up(c.cycle) : '', steps, trans });
  commit(full, p, id);
  return chartJSON(chartOf(id));
});
G('update', {
  summary: "Change a sequence: the fields given replace its own (steps and trans are replaced whole, with the same rules and step.next sugar as add; steps given without trans keep the transitions, unless a step has next: then the transitions are those next makes). A new tag rewrites every reference to it (SEQ1.S3.X in other sequences). One Undo step.",
  params: [{ name: 'id', type: 'string', required: true, desc: 'Sequence id or tag' }, { name: 'patch', type: 'object', required: true }, { name: 'patch.name', type: 'string', desc: 'Name' }, { name: 'patch.tag', type: 'string', desc: 'Tag' },
    { name: 'patch.enabled', type: 'boolean', desc: 'false: does not run' }, { name: 'patch.fault', type: 'string', desc: "'stop' | 'warn'" }, { name: 'patch.cycle', type: 'string', desc: 'The step a cycle starts at' },
    { name: 'patch.steps', type: 'object[]', desc: 'The steps (whole list)' }, { name: 'patch.trans', type: 'object[]', desc: 'The transitions (whole list)' }],
  returns: 'the sequence, as sim.seq.get(id)', example: "const s = sim.seq.add({ steps: [{ next: 'TRUE' }] }); sim.seq.update(s.id, { name: 'Spare', enabled: false })",
}, (id, patch) => {
  const full = 'sim.seq.update'; idle(full); const c0 = needChart(full, id); checkChart(full, patch, true);
  const p = draft(), c = chartIn(p, c0.id);
  if (patch.tag !== undefined && patch.tag.trim() !== c.tag) { const why = tagRefusal(p, patch.tag.trim(), c.id); if (why) fail('BAD_ARG', `${full}: tag: ${why}`); retagChartIn(p, c, patch.tag.trim()); }
  if (patch.name !== undefined) c.name = patch.name.trim();
  if (patch.enabled !== undefined) c.on = patch.enabled;
  if (patch.fault !== undefined) c.fault = patch.fault;
  if (patch.steps !== undefined || patch.trans !== undefined) {
    // steps given without trans: the transitions stay, unless a step has next (then they are what next makes)
    const sugar = Array.isArray(patch.steps) && patch.steps.some(x => x && x.next !== undefined);
    const b = buildSteps(full, patch.steps !== undefined ? patch.steps : c.steps.map(s => ({ ...s })), patch.trans !== undefined ? patch.trans : sugar ? [] : c.trans.map(t => ({ ...t })));
    c.steps = b.steps; c.trans = b.trans;
    if (patch.cycle === undefined && !c.steps.some(s => s.id === c.cycle)) c.cycle = '';
  }
  if (patch.cycle !== undefined) c.cycle = up(patch.cycle);
  commit(full, p, c.id);
  return chartJSON(chartOf(c.id));
});
G('remove', {
  summary: 'Delete a sequence. One Undo step.', params: [{ name: 'id', type: 'string', required: true, desc: 'Sequence id or tag' }],
  returns: '{ removed: [id] }', example: "const s = sim.seq.add({ steps: [{ next: 'TRUE' }] }); sim.seq.remove(s.id)",
}, id => {
  const full = 'sim.seq.remove'; idle(full); const c = needChart(full, id), p = draft();
  p.charts = p.charts.filter(x => x.id !== c.id); commit(full, p, null, () => false); return { removed: [c.id] };
});
const stepParams = [{ name: 'step', type: 'object', required: true }, { name: 'step.id', type: 'string', desc: "Step id ('S4'; default the next free)" }, { name: 'step.name', type: 'string', desc: 'Name' },
  { name: 'step.init', type: 'boolean', default: false, desc: 'An initial step (active when the program starts)' }, { name: 'step.timeout', type: 'number', default: 0, desc: 'Watchdog (s): an alarm when the step stays active longer; 0 = none' },
  { name: 'step.actions', type: 'object[]', desc: 'Actions: { q, sig?, t?, expr?, text? } (sim.seq.schema().actions)' }];
G('addStep', {
  summary: "Add a step to a sequence, after opts.after (default: at the end). It has no transitions yet: add them with addTrans. Its actions are checked (BAD_ARG with details.problems on an error). One Undo step.",
  params: [{ name: 'id', type: 'string', required: true, desc: 'Sequence id or tag' }, ...stepParams, { name: 'opts', type: 'object' }, { name: 'opts.after', type: 'string', desc: 'The step it comes after in the list' }],
  returns: "{ id, name, init, timeout, actions, ref, problems } (ref: 'SEQ1.S4', the id updateStep / removeStep take)", example: "const s = sim.seq.add({ steps: [{ next: 'TRUE' }] }); sim.seq.addStep(s.id, { name: 'Dwell', timeout: 5 }, { after: 'S0' })",
}, (id, step, o = {}) => {
  const full = 'sim.seq.addStep'; idle(full); const c0 = needChart(full, id); checkStep(full, 'step', step);
  if (step.next !== undefined) fail('BAD_ARG', `${full}: step.next is for add / update (whole lists); here add the transition with sim.seq.addTrans`);
  if (o.after != null) needStep(full, c0, o.after);
  const p = draft(), c = chartIn(p, c0.id); if (c.steps.length >= LIMITS.steps) fail('REFUSED', `${full}: a sequence has at most ${LIMITS.steps} steps`);
  const s = docStep(step), used = new Set(c.steps.map(x => x.id));
  if (s.id !== undefined && used.has(s.id)) fail('BAD_ARG', `${full}: ${c.name} already has a step ${s.id}`);
  if (s.id === undefined) s.id = freeId('S', used);
  const k = o.after != null ? c.steps.findIndex(x => x.id === up(o.after)) + 1 : c.steps.length;
  c.steps.splice(k, 0, { name: '', init: false, timeout: 0, actions: [], ...s });
  commit(full, p, c.id, x => x.step === s.id);
  const c1 = chartOf(c.id), st = c1.steps.find(x => x.id === s.id);
  return { ...stepJSON(st), ref: refOf(c1, st), problems: problemsOf(prog(), c.id).filter(x => x.step === s.id) };
});
G('updateStep', {
  summary: "Change a step, named by its ref 'SEQ1.S2' (the sequence id or tag, a dot, the step id): name, init, timeout, actions (the list replaced whole). One Undo step.",
  params: [{ name: 'id', type: 'string', required: true, desc: "The step's ref: 'SEQ1.S2'" }, { name: 'patch', type: 'object', required: true },
    { name: 'patch.name', type: 'string', desc: 'Name' }, { name: 'patch.init', type: 'boolean', desc: 'Initial step' }, { name: 'patch.timeout', type: 'number', desc: 'Watchdog (s), 0 = none' }, { name: 'patch.actions', type: 'object[]', desc: 'Actions (whole list)' }],
  returns: '{ id, name, init, timeout, actions, ref, problems }', example: "const s = sim.seq.add({ steps: [{ next: 'S0.T > 1' }] }); sim.seq.updateStep(s.tag + '.S0', { actions: [{ q: 'N', sig: 'CV1.RUN' }], timeout: 3 })",
}, (ref, patch) => {
  const full = 'sim.seq.updateStep'; idle(full); const { c: c0, x: s0 } = needRef(full, ref, 'step'); checkStep(full, 'patch', patch, true);
  const p = draft(), c = chartIn(p, c0.id), s = c.steps.find(x => x.id === s0.id);
  Object.assign(s, patch, patch.name !== undefined ? { name: patch.name.trim() } : {});
  commit(full, p, c.id, x => x.step === s.id || (x.msg || '').startsWith('No initial step'));
  const c1 = chartOf(c.id), st = c1.steps.find(x => x.id === s.id);
  return { ...stepJSON(st), ref: refOf(c1, st), problems: problemsOf(prog(), c.id).filter(x => x.step === s.id) };
});
G('removeStep', {
  summary: "Delete a step, named by its ref 'SEQ1.S2'; it is taken out of the transitions too, and a transition left without FROM or TO is deleted. opts.join (as ✕ in the Program dock): the chain stays whole: when the step has one transition out (from it alone), the transitions into it go on to that transition's TO steps (S1 → S2 → S3 becomes S1 → S3 with S1's condition) and the transition out is deleted with the step; a deleted initial step passes Initial to the step after it (to every step of a parallel split: S0 → S1 + S2 makes S1 and S2 Initial), a deleted Cycle step passes Cycle to it. The last step of a parallel branch (its transition out is a join, S3 + S4 → S5) with one transition in from one step (S1 → S3): the join waits on that step instead (S1 + S4 → S5) and the transition in is deleted. Any other step (a branch out of it, no step after it) is deleted as without join. One Undo step.",
  params: [{ name: 'id', type: 'string', required: true, desc: "The step's ref: 'SEQ1.S2'" }, { name: 'opts', type: 'object' }, { name: 'opts.join', type: 'boolean', default: false, desc: 'Join the step before to the step after (the chain stays whole)' }],
  returns: '{ removed: [stepId, ...transition ids] }', example: "const s = sim.seq.add({ steps: [{ next: 'TRUE' }, { next: 'TRUE' }, { next: 'TRUE' }] }); sim.seq.removeStep(s.tag + '.S1', { join: true }) // → { removed: ['S1', 'T1'] }: T0 goes S0 → S2",
}, (ref, o) => {
  const full = 'sim.seq.removeStep'; idle(full); const { c: c0, x: s0 } = needRef(full, ref, 'step');
  if (o == null) o = {}; // removeStep(ref, null) as removeStep(ref)
  obj(full, 'opts', o); known(full, 'opts', o, ['join']); if (o.join !== undefined) bool(full, 'opts.join', o.join);
  const p = draft(), c = chartIn(p, c0.id), removed = removeStepIn(c, s0.id, o.join === true);
  commit(full, p, null, () => false); return { removed };
});
const transParams = (o) => [{ name: o, type: 'object', required: true }, ...(o === 'tr' ? [{ name: 'tr.id', type: 'string', desc: "Transition id ('T4'; default the next free)" }] : []),
  { name: `${o}.from`, type: 'string|string[]', required: o === 'tr', desc: "The step(s) it leaves ('S0', or ['S2', 'S5'] to join parallel branches)" },
  { name: `${o}.to`, type: 'string|string[]', required: o === 'tr', desc: "The step(s) it activates ('S1', or ['S2', 'S5'] for a parallel split)" },
  { name: `${o}.cond`, type: 'string', required: o === 'tr', desc: "The condition: a BOOL expression ('PE1.ON AND NOT CYL1.BUSY', 'TRUE')" },
  { name: `${o}.delay`, type: 'number', desc: 'Seconds the condition must hold before it fires (default 0)' }];
G('addTrans', {
  summary: 'Add a transition to a sequence (at the end of its list: transitions leaving the same step are tried in list order). Its condition is checked (BAD_ARG with details.problems on an error). One Undo step.',
  params: [{ name: 'id', type: 'string', required: true, desc: 'Sequence id or tag' }, ...transParams('tr')],
  returns: "{ id, from, to, cond, delay, ref, problems } (ref: 'SEQ1.T4', the id updateTrans / removeTrans take)", example: "const s = sim.seq.add({ steps: [{ name: 'Wait' }, { name: 'Run', actions: [{ q: 'N', sig: 'CV1.RUN' }], next: 'S1.T > 2' }] }); sim.seq.addTrans(s.id, { from: 'S0', to: 'S1', cond: 'AX1.AT_A', delay: 0.2 })",
}, (id, tr) => {
  const full = 'sim.seq.addTrans'; idle(full); const c0 = needChart(full, id); checkTrans(full, 'tr', tr);
  const p = draft(), c = chartIn(p, c0.id); if (c.trans.length >= LIMITS.trans) fail('REFUSED', `${full}: a sequence has at most ${LIMITS.trans} transitions`);
  const t = docTrans(tr), used = new Set(c.trans.map(x => x.id));
  if (t.id !== undefined && used.has(t.id)) fail('BAD_ARG', `${full}: ${c.name} already has a transition ${t.id}`);
  if (t.id === undefined) t.id = freeId('T', used);
  c.trans.push({ delay: 0, ...t });
  commit(full, p, c.id, x => x.trans === t.id);
  const c1 = chartOf(c.id), tt = c1.trans.find(x => x.id === t.id);
  return { ...transJSON(tt), ref: refOf(c1, tt), problems: problemsOf(prog(), c.id).filter(x => x.trans === t.id) };
});
G('updateTrans', {
  summary: "Change a transition, named by its ref 'SEQ1.T0' (the sequence id or tag, a dot, the transition id): from, to, cond, delay. One Undo step.",
  params: [{ name: 'id', type: 'string', required: true, desc: "The transition's ref: 'SEQ1.T0'" }, ...transParams('patch')],
  returns: '{ id, from, to, cond, delay, ref, problems }', example: "const s = sim.seq.add({ steps: [{ next: 'TRUE' }, { next: 'TRUE' }] }); sim.seq.updateTrans(s.tag + '.T0', { cond: 'RT1.INPOS AND AX1.INPOS' })",
}, (ref, patch) => {
  const full = 'sim.seq.updateTrans'; idle(full); const { c: c0, x: t0 } = needRef(full, ref, 'transition'); checkTrans(full, 'patch', patch, true);
  const p = draft(), c = chartIn(p, c0.id), t = c.trans.find(x => x.id === t0.id);
  Object.assign(t, docTrans(patch));
  commit(full, p, c.id, x => x.trans === t.id);
  const c1 = chartOf(c.id), tt = c1.trans.find(x => x.id === t.id);
  return { ...transJSON(tt), ref: refOf(c1, tt), problems: problemsOf(prog(), c.id).filter(x => x.trans === t.id) };
});
G('removeTrans', {
  summary: "Delete a transition, named by its ref 'SEQ1.T0'. One Undo step.", params: [{ name: 'id', type: 'string', required: true, desc: "The transition's ref: 'SEQ1.T0'" }],
  returns: '{ removed: [transId] }', example: "const s = sim.seq.add({ steps: [{ next: 'TRUE' }, { next: 'TRUE' }] }); sim.seq.removeTrans(s.tag + '.T1')",
}, ref => {
  const full = 'sim.seq.removeTrans'; idle(full); const { c: c0, x: t0 } = needRef(full, ref, 'transition');
  const p = draft(), c = chartIn(p, c0.id); c.trans = c.trans.filter(x => x.id !== t0.id);
  commit(full, p, null, () => false); return { removed: [t0.id] };
});
G('renumber', {
  summary: 'Renumber the steps S0, S1... and the transitions T0, T1... in list order; every reference is rewritten (transitions, CYCLE, S3.X in conditions, SEQ1.S3.X in other sequences). One Undo step.',
  params: [{ name: 'id', type: 'string', required: true, desc: 'Sequence id or tag' }], returns: 'the sequence, as sim.seq.get(id)', example: "const s = sim.seq.add({ steps: [{ id: 'S10', next: 'TRUE' }, { id: 'S20', next: 'S20.T > 1' }] }); sim.seq.renumber(s.id).steps.map(x => x.id) // → ['S0', 'S1']",
}, id => {
  const full = 'sim.seq.renumber'; idle(full); const c0 = needChart(full, id), p = draft();
  renumberIn(p, chartIn(p, c0.id)); commit(full, p, null, () => false); return chartJSON(chartOf(c0.id));
});

// ---- variables
const varJSON = v => ({ name: v.name, type: v.type, init: v.init, desc: v.desc, value: valueOf(v.type, ioValue(world, v.name)) });
const valueOf = (type, x) => x !== x || x == null ? null : type === 'BOOL' ? !!x : x;
const needVar = (full, name) => {
  if (typeof name !== 'string' || !name) fail('BAD_ARG', `${full}: give a variable name (string)`);
  const v = prog().vars.find(x => up(x.name) === up(name)); if (!v) fail('NOT_FOUND', `${full}: no variable ${name}. sim.seq.vars() lists the variables.`);
  return v;
};
function checkVar(full, v, patch, self) {
  obj(full, patch ? 'patch' : 'v', v); known(full, patch ? 'patch' : 'v', v, VAR_FIELDS);
  if (v.name !== undefined) {
    strv(full, 'name', v.name); const n = v.name.trim();
    if (!VAR_RE.test(n)) fail('BAD_ARG', `${full}: name ${shown(v.name)} is not a variable name: a letter, then letters, digits or _ (24 at most)`);
    if (reserved(n)) fail('BAD_ARG', `${full}: ${n} is a reserved word (OP, SYS, TRUE, FALSE, AND, OR, XOR, NOT, RE, FE, ABS, MIN, MAX, S<n>, T<n>)`);
    const p = prog();
    if (p.vars.some(x => up(x.name) === up(n) && up(x.name) !== up(self || ''))) fail('BAD_ARG', `${full}: duplicate variable ${n}`);
    if ([...autoTags(p, S.doc.items).values()].some(t => up(t) === up(n))) fail('BAD_ARG', `${full}: ${n} is the tag of a component`);
    if (p.charts.some(c => up(c.tag) === up(n))) fail('BAD_ARG', `${full}: ${n} is the tag of a sequence`);
  }
  if (v.type !== undefined) oneOf(full, 'type', v.type, DTYPES);
  if (v.desc !== undefined) strv(full, 'desc', v.desc, LIMITS.desc);
}
function checkInit(full, type, init) {
  if (init === undefined) return;
  if (type === 'BOOL') bool(full, 'init (a BOOL variable)', init);
  else num(full, `init (${type === 'INT' ? 'an INT variable' : 'a REAL variable'})`, init, { int: type === 'INT' });
}
G('vars', {
  summary: 'The variables of the program (flags, counters, recipe numbers): name, type (BOOL, INT, REAL), initial value, description and the value now (in a run; else the initial value).',
  params: [], returns: '[{ name, type, init, desc, value }]', example: 'sim.seq.vars()',
}, () => prog().vars.map(varJSON));
G('addVar', {
  summary: 'Add a variable. Names are case-insensitive and unique among variables, component tags and sequence tags. One Undo step.',
  params: [{ name: 'v', type: 'object', required: true }, { name: 'v.name', type: 'string', required: true, key: true, desc: 'Name (a letter, then letters, digits or _ ; 24 at most)' },
    { name: 'v.type', type: 'string', required: true, desc: "'BOOL' | 'INT' | 'REAL'" }, { name: 'v.init', type: 'number|boolean', desc: 'Initial value (BOOL: true / false; INT: a whole number; default false / 0)' }, { name: 'v.desc', type: 'string', desc: 'Description' }],
  returns: '{ name, type, init, desc, value }', example: "sim.seq.addVar({ name: 'nParts', type: 'INT', init: 0, desc: 'parts moved' })",
}, v => {
  const full = 'sim.seq.addVar'; idle(full); checkVar(full, v, false); checkInit(full, v.type, v.init);
  const p = draft(); if (p.vars.length >= LIMITS.vars) fail('REFUSED', `${full}: a program has at most ${LIMITS.vars} variables`);
  const n = v.name.trim(); p.vars.push({ name: n, type: v.type, init: v.init !== undefined ? v.init : v.type === 'BOOL' ? false : 0, desc: v.desc || '' });
  commit(full, p, null);
  return varJSON(prog().vars.find(x => x.name === n));
});
G('updateVar', {
  summary: 'Change a variable: name (every reference is rewritten), type, initial value, description. One Undo step.',
  params: [{ name: 'id', type: 'string', required: true, desc: 'The variable (its name, any case)' }, { name: 'patch', type: 'object', required: true }, { name: 'patch.name', type: 'string', key: true, desc: 'New name' },
    { name: 'patch.type', type: 'string', desc: "'BOOL' | 'INT' | 'REAL'" }, { name: 'patch.init', type: 'number|boolean', desc: 'Initial value' }, { name: 'patch.desc', type: 'string', desc: 'Description' }],
  returns: '{ name, type, init, desc, value }', example: "sim.seq.addVar({ name: 'nDone', type: 'INT' }); sim.seq.updateVar('nDone', { init: 10, desc: 'parts done' })",
}, (name, patch) => {
  const full = 'sim.seq.updateVar'; idle(full); const v0 = needVar(full, name); checkVar(full, patch, true, v0.name);
  const type = patch.type || v0.type; checkInit(full, type, patch.init);
  const p = draft(), v = p.vars.find(x => x.name === v0.name), nn = patch.name !== undefined ? patch.name.trim() : v.name;
  if (nn !== v.name) renameVarIn(p, v.name, nn);
  Object.assign(v, { name: nn, type, init: patch.init !== undefined ? patch.init : type !== v0.type ? (type === 'BOOL' ? false : 0) : v.init, desc: patch.desc !== undefined ? patch.desc : v.desc });
  commit(full, p, '*');
  return varJSON(prog().vars.find(x => x.name === nn));
});
G('removeVar', {
  summary: 'Delete a variable. Refused (BAD_ARG) while a sequence uses it: change those first. One Undo step.',
  params: [{ name: 'id', type: 'string', required: true, desc: 'The variable (its name, any case)' }], returns: '{ removed: [name] }', example: "sim.seq.addVar({ name: 'bSpare', type: 'BOOL' }); sim.seq.removeVar('bSpare')",
}, name => {
  const full = 'sim.seq.removeVar'; idle(full); const v = needVar(full, name);
  if (progRefs(prog()).keys.has(up(v.name))) {
    const users = prog().charts.filter(c => progRefs({ charts: [c] }).keys.has(up(v.name))).map(c => c.tag);
    fail('BAD_ARG', `${full}: ${v.name} is used by ${users.join(', ')}: change those sequences first`);
  }
  const p = draft(); p.vars = p.vars.filter(x => x.name !== v.name); commit(full, p, null, () => false); return { removed: [v.name] };
});

// ---- text
G('text', {
  summary: 'The whole program as text (the Text tab): PROGRAM AUTO|MANUAL, VAR ... END_VAR, then each SEQUENCE with its STEPs, actions and TRANSITIONs. Tags and PLC addresses are not in it (sim.io).',
  params: [], returns: 'string', example: 'console.log(sim.seq.text())',
}, () => progToText(prog()));
G('setText', {
  summary: 'Replace the program (variables and sequences) by a text in the form sim.seq.text() gives. A line that does not parse is BAD_ARG with details.errors: [{ line, col, msg }]; a program with an error problem is BAD_ARG with details.problems. A sequence whose tag matches one of the line keeps its id. One Undo step.',
  params: [{ name: 'text', type: 'string', required: true, desc: 'The program text' }], returns: '{ charts, vars, problems }',
  example: "sim.seq.setText(sim.seq.text().replace(/TIMEOUT 5s/g, 'TIMEOUT 6s'))",
}, text => {
  const full = 'sim.seq.setText'; idle(full);
  const { prog: p, errors } = textToProg(text, prog());
  if (errors.length) fail('BAD_ARG', `${full}: ${errors.slice(0, 3).map(e => `line ${e.line}, col ${e.col}: ${e.msg}`).join('; ')}${errors.length > 3 ? ` (and ${errors.length - 3} more)` : ''}. Nothing was changed.`, { errors });
  const f = commit(full, p, '*');
  return { charts: f.charts.length, vars: f.vars.length, problems: progProblems(prog(), S.doc.items, S.doc.logic).map(x => ({ ...x })) };
});
G('check', {
  summary: 'What is wrong with the program now: for each sequence with problems (and chart null for the program\'s own: variables), its problems (error: the sequence does not run; warn: it runs, for example a step with no transition out, a table not in Triggered mode).',
  params: [], returns: '[{ chart: id | null, name, problems: [{ level, msg, step?, trans?, action? }] }]', example: "sim.seq.check().filter(c => c.problems.some(p => p.level === 'error'))",
}, () => {
  const all = progProblems(prog(), S.doc.items, S.doc.logic), out = [];
  const top = all.filter(x => x.chart === null).map(({ chart, ...x }) => x); if (top.length) out.push({ chart: null, name: 'Program', problems: top });
  for (const c of prog().charts) { const l = all.filter(x => x.chart === c.id).map(({ chart, ...x }) => x); if (l.length) out.push({ chart: c.id, name: c.name, problems: l }); }
  return out;
});
G('setAuto', {
  summary: 'true (default): the program starts (RUN) when the simulation starts; false: it waits in IDLE for Start (sim.seq.start()). One Undo step.',
  params: [{ name: 'on', type: 'boolean', required: true, desc: 'Start with the simulation' }], returns: '{ auto }', example: 'sim.seq.setAuto(false)',
}, on => {
  const full = 'sim.seq.setAuto'; idle(full);
  const p = draft(); p.auto = on; if (!S.doc.prog && on) return { auto: true }; // a line without a program is AUTO already
  commit(full, p, null, () => false); return { auto: prog().auto };
});

// ---- the operator panel (works in a run; edits are not needed)
const stateJSON = () => clone(seqState(world));
const op = (name, cmd, summary) => G(name, { summary, params: [], returns: 'the state, as sim.seq.state()', example: `sim.seq.${name}()` }, () => { seqCmd(world, cmd, !S.play); return stateJSON(); });
op('start', 'start', 'Start (the operator panel): IDLE → RUN (the initial steps become active), STOP or FAULT → RUN (it goes on where it stopped; a fault is acknowledged). In RUN it gives OP.START for one scan, so a step can wait for the Start button (WHEN OP.START). It does not start the simulation: sim.run.play() or sim.run.advance(s) does. Applied at once unless the simulation is playing (then at its next step).');
op('stop', 'stop', 'Stop: RUN → STOP. The program is scanned once more with OP.STOP TRUE (a transition WHEN OP.STOP may fire, the actions of a step it enters run), then the sequences and their timers freeze and every output holds (valves stay, conveyors keep their state). Start goes on. Applied at once unless the simulation is playing (then at its next step).');
op('reset', 'reset', 'Reset the program (not the simulation): → IDLE (from RUN the program is scanned once more with OP.RESET TRUE first). Every step is left, stored values (S) are cleared, variables go back to their initial values, the outputs the program wrote are released (a conveyor back to its State, a single solenoid valve drops), alarms are cleared; cycle statistics stay. Start begins again from the initial steps.');
op('next', 'next', 'Next, in step mode: the next transition whose condition holds may fire (it stays pending until one fires).');
op('ack', 'ack', 'Acknowledge the alarms (their text is cleared); a FAULT stays until Start or Reset.');
G('stepMode', {
  summary: 'Step mode on / off: with it on, a transition fires only after Next (sim.seq.next()), one evolution at a time, to commission a cycle. In step mode the watchdogs (step timeouts) raise no alarm; step times (S2.T) still count.',
  params: [{ name: 'on', type: 'boolean', required: true, desc: 'Step mode on' }], returns: 'the state, as sim.seq.state()', example: 'sim.seq.stepMode(true); sim.seq.next()',
}, on => { seqCmd(world, on ? 'stepOn' : 'stepOff', !S.play); return stateJSON(); });
G('state', {
  summary: "The program's state: state ('idle' | 'run' | 'stop' | 'fault'; before a run the state it will start in), step mode, a pending Next, auto, the time, and for each sequence its active steps with their time (stepT), the last value of each transition's condition, its cycles (n, last / min / avg / max s) and its alarm; forces: the number of forced signals.",
  params: [], returns: '{ state, stepMode, nextPending, auto, t, charts: [{ id, tag, name, enabled, skip, active, stepT, trans, cycles, alarm }], forces }', example: 'sim.run.advance(2); sim.seq.state().charts.map(c => c.active)',
}, stateJSON);
void r3; void ACTION_FIELDS;
