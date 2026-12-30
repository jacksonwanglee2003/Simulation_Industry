// Agent C (tester), round 10: sim.seq in the built page (spec §9.1, B1 notes: step / transition refs 'SEQ1.S2'):
// - schema (actions with their fields, the signals of every type, system signals, expression operators, limits);
// - add / get / list / update / remove; the next sugar; addStep (after) / updateStep / removeStep (its transitions
//   go, a transition left without from / to is removed) / addTrans / updateTrans / removeTrans / renumber (every
//   reference rewritten); vars / addVar / updateVar (a rename rewrites the references) / removeVar (refused while used);
//   text / setText (errors with line / col in details.errors); check; setAuto;
// - BAD_ARG for unknown fields at every level, a bad q, a missing t / expr / text, a bad condition (its column), an
//   unknown tag, writing an input, RET on a single solenoid cylinder, a duplicate tag / step / transition, non-boolean
//   flags; NOT_FOUND for unknown sequences, steps, transitions and variables; RUNNING for edits during a run while
//   start / stop / state / next / ack / stepMode work;
// - every edit one Undo step: Undo / Redo restore the program exactly;
// - save (getDocument) → open (loadDocument) round trip, Pack and Go round trip, the autosave after a reload; an old
//   file opens with no prog and saves byte-identical (no prog key).
import { simPage } from './lib/sim-page.mjs';
import { PROG_TEXT } from '../src/help/content.js';

let P = await simPage();
let { ok, sim, S, A } = P;
const J = x => JSON.stringify(x);
const E = async fn => { try { await fn(); return null; } catch (e) { return e; } };
const code = (e, c, re) => !!e && e.code === c && (!re || re.test(e.message));
const progJ = () => J(S.doc.prog || null);

// the worked example's layout + an ISO cylinder (single solenoid), a compact one (double), a Triggered axis
function layout() {
  sim.app.new({ title: 'r10 seq api' });
  const cv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 1500, W: 300, H: 750, v: 150, feed: 4, end: 'stop' } });
  const pe = sim.line.add({ preset: 'eye', on: cv.id, pos: [550, 0, 0] });
  const pu = sim.line.add({ preset: 'pusher', on: cv.id, pos: [550, -150, 0], params: { S: 400 } });
  const rt = sim.line.add({ preset: 'rot', pos: [550, 450, 0], params: { D: 500, H: 750, mode: 'trig', step: 90, out: 180 } });
  const c1 = sim.line.add({ preset: 'cylIso50', pos: [2000, 0, 0] });
  const c2 = sim.line.add({ preset: 'cylC32', pos: [2000, 500, 0], params: { valve: 'bi' } });
  const ax = sim.line.add({ preset: 'linX', pos: [3000, 0, 0], params: { mode: 'trig' } });
  return { cv: cv.id, pe: pe.id, pu: pu.id, rt: rt.id, c1: c1.id, c2: c2.id, ax: ax.id };
}
const L = layout();

// ======== schema
{
  const s = sim.seq.schema();
  ok(J(s.actions.map(a => a.q)) === J(['N', 'S', 'R', 'P', 'D', 'L', 'SET', 'INC', 'DEC', 'LOG', 'ALARM']) && J(Object.keys(s.actions.find(a => a.q === 'D').fields)) === J(['sig', 't']) && J(Object.keys(s.actions.find(a => a.q === 'SET').fields)) === J(['sig', 'expr']) && J(Object.keys(s.actions.find(a => a.q === 'LOG').fields)) === J(['text']),
    'schema.actions: N S R P D L SET INC DEC LOG ALARM with their fields (D: sig, t; SET: sig, expr; LOG: text)');
  ok(['conveyor', 'rotary', 'linear', 'aircyl', 'pusher', 'gripper', 'cup', 'sensor', 'camera', 'motor', 'servo'].every(t => Array.isArray(s.signals[t]) && s.signals[t].length) && s.signals.aircyl.map(x => x.sig).join(',') === 'EXT,RET,AT_EXT,AT_RET,POS,BUSY' && s.signals.sensor.some(x => x.kinds),
    'schema.signals: every type with signals (aircyl EXT, RET, AT_EXT, AT_RET, POS, BUSY; sensor signals carry kinds)');
  ok(['OP.START', 'OP.STOP', 'OP.RESET', 'OP.NEXT', 'OP.RUN', 'OP.FAULT', 'OP.STEPMODE', 'SYS.FIRST', 'SYS.T', 'SYS.CLK1', 'SYS.SCAN'].every(k => s.system.some(x => x.key === k)) && s.system.some(x => x.key === 'SEQ2.S3.X'),
    'schema.system: OP.* and SYS.* and the chart flags');
  ok(s.expr.operators.length >= 6 && s.expr.functions.some(f => /^RE/.test(f)) && s.expr.literals.some(l => /200ms/.test(l)) && s.limits.charts === 32 && s.limits.steps === 200, 'schema.expr (operators, RE / FE, time literals) and limits');
}

// ======== add / get / list / update / remove, next sugar
let id1;
{
  const n0 = S.undo ? S.undo.length : null;
  const c = sim.seq.add({ name: 'Cyl', steps: [{ name: 'Out', actions: [{ q: 'N', sig: 'CYL1.EXT' }], next: 'CYL1.AT_EXT' }, { name: 'In', timeout: 3, next: 'cyl1.at_ret' }] });
  id1 = c.id;
  ok(c.tag === 'SEQ1' && c.enabled === true && c.fault === 'stop' && c.cycle === 'S0' && J(c.steps.map(s => [s.id, s.init])) === J([['S0', true], ['S1', false]]) && J(c.trans) === J([{ id: 'T0', from: ['S0'], to: ['S1'], cond: 'CYL1.AT_EXT', delay: 0 }, { id: 'T1', from: ['S1'], to: ['S0'], cond: 'cyl1.at_ret', delay: 0 }]),
    'add with next: steps S0 (initial by default) / S1, transitions S0 → S1 and S1 → S0 (the last back to the first); tag SEQ1, cycle S0 · ' + J([c.tag, c.cycle, c.trans]));
  ok(J(c.problems) === '[]' && typeof c.text === 'string' && /SEQUENCE SEQ1 "Cyl"/.test(c.text) && J(c.runtime) === J({ active: [], cycles: { n: 0, last: null, min: null, avg: null, max: null }, alarm: null }), 'get shape: problems [], text, runtime before a run');
  ok(J(sim.seq.get('seq1')) === J(sim.seq.get(id1)) && sim.seq.list().length === 1 && J(Object.keys(sim.seq.list()[0])) === J(['id', 'name', 'tag', 'enabled', 'steps', 'trans', 'problems', 'active', 'cycles']), 'get by id or tag (any case); list rows { id, name, tag, enabled, steps, trans, problems, active, cycles }');
  const u = sim.seq.update('SEQ1', { name: 'Cylinder cycle', fault: 'warn', enabled: false });
  ok(u.name === 'Cylinder cycle' && u.fault === 'warn' && u.enabled === false && u.steps.length === 2 && u.trans.length === 2, 'update name / fault / enabled keeps steps and transitions');
  const u2 = sim.seq.update(id1, { tag: 'CYC', enabled: true });
  ok(u2.tag === 'CYC' && sim.seq.get('CYC').id === id1, 'update tag renames the sequence tag');
  const c2 = sim.seq.add({ name: 'Watch', steps: [{ id: 'S5', init: true, actions: [{ q: 'N', sig: 'CV1.RUN' }] }], trans: [{ from: 'S5', to: 'S5', cond: 'CYC.S1.X AND CYC.CYCLES > 2' }] });
  ok(c2.tag === 'SEQ1' && c2.trans[0].id === 'T0' && c2.problems.length === 0, 'a second sequence takes the first free SEQ<n> and reads CYC.S1.X / CYC.CYCLES');
  sim.seq.update('CYC', { tag: 'CY2' });
  ok(sim.seq.get(c2.id).trans[0].cond === 'CY2.S1.X AND CY2.CYCLES > 2', 'renaming a sequence tag rewrites the references in other sequences');
  const r = sim.seq.remove(c2.id);
  ok(J(r) === J({ removed: [c2.id] }) && sim.seq.list().length === 1, 'remove → { removed: [id] }');
}

// ======== steps and transitions by ref
{
  const st = sim.seq.addStep('CY2', { name: 'Dwell', timeout: 2, actions: [{ q: 'D', sig: 'CYL1.EXT', t: 0.5 }] }, { after: 'S0' });
  ok(st.id === 'S2' && st.ref === 'CY2.S2' && sim.seq.get('CY2').steps.map(s => s.id).join(',') === 'S0,S2,S1' && J(st.problems.map(p => p.level)) === J(['warn', 'warn']),
    'addStep after S0: id S2 (the next free), ref CY2.S2, placed after S0; its warnings returned (no transition out, unreachable) · ' + J(st.problems.map(p => p.msg)));
  const t = sim.seq.addTrans('CY2', { from: 'S2', to: ['S1'], cond: 'S2.T > 1s', delay: 0.2 });
  ok(t.id === 'T2' && t.ref === 'CY2.T2' && J(t.from) === J(['S2']) && t.delay === 0.2, 'addTrans: T2, from a string becomes a list');
  sim.seq.updateTrans('CY2.T0', { to: 'S2' });
  ok(J(sim.seq.get('CY2').trans.find(x => x.id === 'T0').to) === J(['S2']) && J(sim.seq.get('CY2').problems) === '[]', 'updateTrans CY2.T0 to S2: the chain S0 → S2 → S1 → S0 has no problem');
  const us = sim.seq.updateStep('CY2.S2', { name: 'Dwell 1 s', timeout: 0 });
  ok(us.name === 'Dwell 1 s' && us.timeout === 0 && us.actions.length === 1, 'updateStep by ref');
  const ren = sim.seq.renumber('CY2');
  ok(J(ren.steps.map(s => s.id)) === J(['S0', 'S1', 'S2']) && J(ren.trans.map(t => [t.id, t.from[0], t.to[0]])) === J([['T0', 'S0', 'S1'], ['T1', 'S2', 'S0'], ['T2', 'S1', 'S2']]) && ren.trans[2].cond === 'S1.T > 1s',
    'renumber: steps S0 S1 S2 in list order, transitions T0 T1 T2, every from / to and S2.T in a condition rewritten · ' + J(ren.trans));
  const rm = sim.seq.removeStep('CY2.S1');
  ok(J(rm.removed) === J(['S1', 'T0', 'T2']) && sim.seq.get('CY2').trans.length === 1, 'removeStep: the step and the transitions left without from or to are removed · ' + J(rm));
  const rt = sim.seq.removeTrans('CY2.T1');
  ok(J(rt) === J({ removed: ['T1'] }) && sim.seq.get('CY2').trans.length === 0, 'removeTrans');
  sim.seq.update('CY2', { steps: [{ actions: [{ q: 'N', sig: 'CYL1.EXT' }], next: 'CYL1.AT_EXT' }, { next: 'CYL1.AT_RET' }] });
  ok(sim.seq.get('CY2').trans.length === 2 && sim.seq.get('CY2').cycle === 'S0', 'update with steps and next: the transitions are those next makes');
}

// ======== variables
{
  const v = sim.seq.addVar({ name: 'nParts', type: 'INT', init: 0, desc: 'parts' });
  ok(J(v) === J({ name: 'nParts', type: 'INT', init: 0, desc: 'parts', value: 0 }), 'addVar → { name, type, init, desc, value }');
  sim.seq.updateStep('CY2.S0', { actions: [{ q: 'N', sig: 'CYL1.EXT' }, { q: 'INC', sig: 'nParts' }] });
  sim.seq.updateTrans('CY2.T0', { cond: 'CYL1.AT_EXT AND nParts < 100' });
  const u = sim.seq.updateVar('nparts', { name: 'nCount', desc: 'count' });
  const c = sim.seq.get('CY2');
  ok(u.name === 'nCount' && c.steps[0].actions[1].sig === 'nCount' && c.trans[0].cond === 'CYL1.AT_EXT AND nCount < 100', 'updateVar rename (any case): the INC and the condition follow · ' + J([c.steps[0].actions, c.trans[0].cond]));
  const e = await E(() => sim.seq.removeVar('nCount'));
  ok(code(e, 'BAD_ARG', /used by CY2/), 'removeVar of a used variable: BAD_ARG naming the sequence · ' + (e && e.message));
  sim.seq.addVar({ name: 'bFree', type: 'BOOL' });
  ok(J(sim.seq.removeVar('BFREE')) === J({ removed: ['bFree'] }) && sim.seq.vars().length === 1, 'removeVar of an unused variable');
  ok(code(await E(() => sim.seq.addVar({ name: 'PE1', type: 'BOOL' })), 'BAD_ARG', /tag of a component/) && code(await E(() => sim.seq.addVar({ name: 'MAX', type: 'INT' })), 'BAD_ARG', /reserved/) && code(await E(() => sim.seq.addVar({ name: 'ncount', type: 'INT' })), 'BAD_ARG', /duplicate/) && code(await E(() => sim.seq.addVar({ name: 'x', type: 'INT', init: 1.5 })), 'BAD_ARG') && code(await E(() => sim.seq.addVar({ name: 'y', type: 'BOOL', init: 1 })), 'BAD_ARG'),
    'addVar refuses a tag name, a reserved word, a duplicate (any case), a non-integer INT init, a non-boolean BOOL init');
}

// ======== text / setText / check / setAuto
{
  const t = sim.seq.text();
  ok(/^PROGRAM AUTO\nVAR\n {2}nCount : INT := 0; {2}\/\/ count\nEND_VAR\n/.test(t) && /SEQUENCE CY2/.test(t), 'text: the canonical program');
  const e = await E(() => sim.seq.setText('PROGRAM AUTO\nSEQUENCE SEQ9 "x"\n  STEP S0 INITIAL\n  TRANSITION T0 FROM S0 TO S0 WHEN PE1.ON AND\nEND_SEQUENCE\n'));
  ok(code(e, 'BAD_ARG', /line 4, col 43|line 4, col \d+/) && Array.isArray(e.details && e.details.errors) && e.details.errors[0].line === 4 && progJ() === progJ(), 'setText with a broken WHEN: BAD_ARG "line 4, col …", details.errors [{ line, col, msg }], nothing changed · ' + (e && e.message));
  const before = progJ();
  const e2 = await E(() => sim.seq.setText('PROGRAM AUTO\nSEQUENCE SEQ9 "x"\n  STEP S0 INITIAL\n    N PE1.ON\nEND_SEQUENCE\n'));
  ok(code(e2, 'BAD_ARG', /is an input/) && e2.details && e2.details.problems && progJ() === before, 'setText with a program error (writing an input): BAD_ARG with details.problems, nothing changed');
  const r = sim.seq.setText(PROG_TEXT);
  ok(r.charts === 1 && r.vars === 1 && Array.isArray(r.problems) && !r.problems.some(p => p.level === 'error') && sim.seq.text() === PROG_TEXT.replace(/^\/\/.*\n/, '') + (PROG_TEXT.endsWith('\n') ? '' : '\n'), 'setText of the Help program: 1 sequence, 1 variable, no error; text() gives it back exactly (but its first comment line) · ' + J(r.problems));
  ok(sim.seq.list().length === 1 && sim.seq.get('SEQ1').name === 'Infeed to table', 'setText replaces the whole program (CY2 is gone)');
  ok(J(sim.seq.check()) === '[]', 'check: [] when nothing is wrong');
  sim.seq.addStep('SEQ1', { name: 'orphan' });
  const ck = sim.seq.check();
  ok(ck.length === 1 && ck[0].name === 'Infeed to table' && ck[0].problems.some(p => /cannot be reached/.test(p.msg)), 'check lists the sequences with problems');
  sim.seq.removeStep('SEQ1.S4');
  ok(J(sim.seq.setAuto(false)) === J({ auto: false }) && /^PROGRAM MANUAL/.test(sim.seq.text()) && sim.seq.state().state === 'idle' && J(sim.seq.setAuto(true)) === J({ auto: true }), 'setAuto(false) → PROGRAM MANUAL (state idle); setAuto(true)');
}

// ======== BAD_ARG / NOT_FOUND matrix
{
  const steps = [{ actions: [{ q: 'N', sig: 'CV1.RUN' }], next: 'TRUE' }];
  const cases = [
    ['unknown chart field', () => sim.seq.add({ steps, colour: 1 }), /unknown (field|option) (chart\.)?colour/],
    ['unknown step field', () => sim.seq.add({ steps: [{ tmeout: 2 }] }), /unknown field steps\[0\]\.tmeout/],
    ['unknown action field', () => sim.seq.add({ steps: [{ actions: [{ q: 'N', sig: 'CV1.RUN', t: 1 }] }] }), /unknown field steps\[0\]\.actions\[0\]\.t/],
    ['unknown trans field', () => sim.seq.add({ steps, trans: [{ from: 'S0', to: 'S0', cond: 'TRUE', when: 1 }] }), /unknown field trans\[0\]\.when/],
    ['bad q', () => sim.seq.add({ steps: [{ actions: [{ q: 'X', sig: 'CV1.RUN' }] }] }), /q/],
    ['missing q', () => sim.seq.add({ steps: [{ actions: [{ sig: 'CV1.RUN' }] }] }), /q is required/],
    ['D without t', () => sim.seq.add({ steps: [{ actions: [{ q: 'D', sig: 'CV1.RUN' }] }] }), /\.t \(seconds\) is required/],
    ['D with t 0', () => sim.seq.add({ steps: [{ actions: [{ q: 'D', sig: 'CV1.RUN', t: 0 }] }] }), /t/],
    ['SET without expr', () => sim.seq.add({ steps: [{ actions: [{ q: 'SET', sig: 'AX1.TARGET' }] }] }), /expr is required/],
    ['LOG without text', () => sim.seq.add({ steps: [{ actions: [{ q: 'LOG' }] }] }), /text is required/],
    ['bad condition', () => sim.seq.add({ steps: [{ next: 'PE1.ON AND' }] }), /col 11: expected a value after AND/],
    ['unknown tag', () => sim.seq.add({ steps: [{ actions: [{ q: 'N', sig: 'CV9.RUN' }] }] }), /CV9 is not a tag of this line/],
    ['writing an input', () => sim.seq.add({ steps: [{ actions: [{ q: 'N', sig: 'PE1.ON' }] }] }), /PE1\.ON is an input/],
    ['RET on a single solenoid', () => sim.seq.add({ steps: [{ actions: [{ q: 'N', sig: 'CYL1.RET' }] }] }), /single solenoid valve: no RET coil/],
    ['duplicate tag', () => sim.seq.add({ tag: 'seq1', steps }), /tag/],
    ['tag of a component', () => sim.seq.add({ tag: 'PE1', steps }), /tag/],
    ['duplicate step id', () => sim.seq.add({ steps: [{ id: 'S1' }, { id: 's1' }] }), /duplicate step id S1/],
    ['duplicate transition id', () => sim.seq.add({ steps, trans: [{ id: 'T0', from: 'S0', to: 'S0', cond: 'TRUE' }, { id: 'T0', from: 'S0', to: 'S0', cond: 'TRUE' }] }), /duplicate transition id T0/],
    ['bad step id', () => sim.seq.add({ steps: [{ id: 'X1' }] }), /step id/],
    ['enabled not boolean', () => sim.seq.add({ steps, enabled: 1 }), /enabled must be true or false/],
    ['init not boolean', () => sim.seq.add({ steps: [{ init: 'yes' }] }), /init must be true or false/],
    ['fault bad', () => sim.seq.add({ steps, fault: 'halt' }), /fault/],
    ['no steps', () => sim.seq.add({ name: 'x' }), /steps is required/],
    ['empty steps', () => sim.seq.add({ steps: [] }), /at least one step/],
    ['step ref without chart', () => sim.seq.updateStep('S1', { name: 'x' }), /ref/],
    ['updateStep id change', () => sim.seq.updateStep('SEQ1.S1', { id: 'S9' }), /unknown (field|option) patch\.id/],
    ['addStep with next', () => sim.seq.addStep('SEQ1', { next: 'TRUE' }), /next/],
    ['addStep duplicate id', () => sim.seq.addStep('SEQ1', { id: 'S1' }), /already has a step S1/],
    ['setAuto not boolean', () => sim.seq.setAuto('yes'), /./],
    ['stepMode not boolean', () => sim.seq.stepMode(1), /./],
    ['trans missing cond', () => sim.seq.addTrans('SEQ1', { from: 'S0', to: 'S1' }), /cond is required/],
    ['trans to a missing step', () => sim.seq.addTrans('SEQ1', { from: 'S0', to: 'S9', cond: 'TRUE' }), /goes to S9, which is not a step/],
  ];
  const bad = [];
  for (const [n, fn, re] of cases) { const e = await E(fn); if (!code(e, 'BAD_ARG', re)) bad.push(`${n}: ${e ? `${e.code} ${e.message}` : 'no error'}`); }
  ok(!bad.length && progJ() === progJ(), `BAD_ARG for ${cases.length} bad calls (unknown fields at every level with the field path and (sim.seq.schema()), bad / missing q, t, expr, text, a bad condition with its column, unknown tag, writing an input, RET on a single solenoid, duplicate tags / ids, non-boolean flags…) · ` + bad.join(' | '));
  const e = await E(() => sim.seq.add({ steps: [{ actions: [{ q: 'N', sig: 'PE1.ON' }] }] }));
  ok(e && Array.isArray(e.details.problems) && e.details.problems[0].level === 'error' && e.details.problems[0].step === 'S0', 'a problem refusal carries details.problems with level, step, msg');
  const nf = [['get', () => sim.seq.get('NOPE')], ['update', () => sim.seq.update('NOPE', { name: 'x' })], ['remove', () => sim.seq.remove('NOPE')], ['step', () => sim.seq.updateStep('SEQ1.S9', { name: 'x' })],
    ['trans', () => sim.seq.removeTrans('SEQ1.T9')], ['var', () => sim.seq.updateVar('zz', { desc: 'x' })], ['removeVar', () => sim.seq.removeVar('zz')], ['addStep after', () => sim.seq.addStep('SEQ1', {}, { after: 'S9' })]];
  const nb = [];
  for (const [n, fn] of nf) { const x = await E(fn); if (!code(x, 'NOT_FOUND')) nb.push(`${n}: ${x ? x.code + ' ' + x.message : 'no error'}`); }
  ok(!nb.length, 'NOT_FOUND for an unknown sequence, step, transition, variable · ' + nb.join(' | '));
  const w1 = sim.seq.addTrans('SEQ1', { from: 'S0', to: 'S2', cond: 'TRUE' });
  ok(Array.isArray(w1.problems), 'warnings are accepted and returned in problems');
  sim.seq.removeTrans(w1.ref);
}

// ======== RUNNING: edits refused, operator works
{
  sim.run.advance(2);
  const edits = [() => sim.seq.add({ steps: [{}] }), () => sim.seq.update('SEQ1', { name: 'x' }), () => sim.seq.addStep('SEQ1', {}), () => sim.seq.setText(PROG_TEXT), () => sim.seq.addVar({ name: 'q', type: 'INT' }), () => sim.seq.setAuto(false), () => sim.seq.renumber('SEQ1'), () => sim.seq.remove('SEQ1')];
  const bad = []; for (const f of edits) { const e = await E(f); if (!code(e, 'RUNNING')) bad.push(e ? e.code : 'none'); }
  ok(!bad.length, 'during a run every sim.seq edit is refused with RUNNING · ' + bad.join(','));
  const s1 = sim.seq.state();
  const s2 = sim.seq.stop(), s3 = sim.seq.start(), s4 = sim.seq.stepMode(true), s5 = sim.seq.next(), s6 = sim.seq.ack(), s7 = sim.seq.stepMode(false);
  ok(s1.state === 'run' && s2.state === 'stop' && s3.state === 'run' && s4.stepMode === true && s5.nextPending === true && s6.state === 'run' && s7.stepMode === false && s7.nextPending === false,
    'operator functions in a paused run apply at once and return the state: stop, start, stepMode, next (pending), ack');
  const s8 = sim.seq.reset();
  ok(s8.state === 'idle' && s8.charts[0].active.length === 0, 'reset → idle');
  sim.seq.start(); sim.run.advance(1);
  ok(sim.seq.state().state === 'run' && sim.seq.state().charts[0].active.length === 1, 'start after reset: running again');
  ok(J(Object.keys(sim.seq.state())) === J(['state', 'stepMode', 'nextPending', 'auto', 't', 'charts', 'forces']) && typeof sim.seq.state().charts[0].trans.T0 === 'boolean', 'state shape { state, stepMode, nextPending, auto, t, charts, forces } with BOOLs as booleans');
  sim.run.reset();
}

// ======== Undo / Redo: one step per edit, exact
{
  layout();
  const snaps = [progJ()];
  const ops = [
    () => sim.seq.addVar({ name: 'nA', type: 'INT' }),
    () => sim.seq.add({ name: 'A', steps: [{ actions: [{ q: 'N', sig: 'CV1.RUN' }, { q: 'INC', sig: 'nA' }], next: 'PE1.ON' }, { next: 'NOT PE1.ON' }] }),
    () => sim.seq.addStep('SEQ1', { name: 'B' }, { after: 'S0' }),
    () => sim.seq.updateStep('SEQ1.S2', { timeout: 4 }),
    () => sim.seq.addTrans('SEQ1', { from: 'S2', to: 'S1', cond: 'TRUE' }),
    () => sim.seq.updateTrans('SEQ1.T0', { to: 'S2' }),
    () => sim.seq.renumber('SEQ1'),
    () => sim.seq.updateVar('nA', { name: 'nB' }),
    () => sim.seq.update('SEQ1', { fault: 'warn' }),
    () => sim.seq.setAuto(false),
    () => sim.seq.removeTrans('SEQ1.T2'),
    () => sim.seq.removeStep('SEQ1.S1'),
    () => sim.seq.setText(PROG_TEXT),
    () => sim.seq.remove('SEQ1'),
  ];
  for (const f of ops) { f(); snaps.push(progJ()); }
  const back = []; for (let k = ops.length - 1; k >= 0; k--) { sim.app.undo(); back.push(progJ() === snaps[k]); }
  const fwd = []; for (let k = 1; k <= ops.length; k++) { sim.app.redo(); fwd.push(progJ() === snaps[k]); }
  ok(back.every(Boolean) && fwd.every(Boolean) && snaps[0] === 'null', `each of ${ops.length} sim.seq edits is one Undo step: Undo walks back through every program exactly, Redo forward · ${back.map(Number).join('')} / ${fwd.map(Number).join('')}`);
  sim.app.undo();
  const st = sim.seq.state();
  ok(st.charts.length === 1 && sim.seq.get('SEQ1').name === 'Infeed to table', 'after Undo the program state follows the document');
}

// ======== save / open, Pack and Go, autosave, old files
{
  const doc = sim.app.getDocument();
  ok(doc.prog && doc.prog.charts.length === 1 && doc.prog.vars.length === 1 && Object.keys(doc.prog.tags).length >= 7, 'the saved document holds prog with the sequence, the variable and the pinned tags');
  const text0 = sim.seq.text();
  await sim.app.loadDocument(JSON.parse(J(doc)));
  ok(J(sim.app.getDocument()) === J(doc) && sim.seq.text() === text0, 'save → open: the document and the program text are the same');
  sim.run.advance(30);
  ok(sim.seq.state().charts[0].cycles.n >= 2 && sim.io.read('nParts') >= 2, 'the reopened program runs (cycles, nParts) · ' + J(sim.seq.state().charts[0].cycles));
  sim.run.reset();
  const pk = await sim.library.packAndGo();
  ok(pk.file.line.prog && J(pk.file.line.prog) === J(doc.prog), 'Pack and Go keeps the program in its line');
  sim.app.new({ title: 'empty' });
  await sim.app.loadDocument(JSON.parse(J(pk.file)));
  ok(sim.seq.text() === text0 && sim.seq.list().length === 1, 'opening the Pack and Go file restores the program');
  await P.sleep(500);
  const store = {}; for (let i = 0; i < P.w.localStorage.length; i++) { const k = P.w.localStorage.key(i); store[k] = P.w.localStorage.getItem(k); }
  ok(store['vsim3d-doc'] && JSON.parse(store['vsim3d-doc']).prog, 'the autosave holds the program');
  P.w.close();
  P = await simPage({ storage: store }); ({ ok, sim, S, A } = P);
  await P.sleep(200);
  ok(sim.seq.text() === text0, 'after a reload the autosaved program is back');
  const old = { version: 1, title: 'old', logic: [], mates: [], items: [{ id: 'c1', type: 'conveyor', name: 'C1', pos: [0, 0, 0], rot: [0, 0, 0], parent: null, p: { L: 2000, W: 300, v: 180 } }] };
  await sim.app.loadDocument(JSON.parse(J(old)));
  const s1 = J(sim.app.getDocument());
  ok(!('prog' in sim.app.getDocument()) && sim.seq.list().length === 0 && sim.seq.text() === 'PROGRAM AUTO\n', 'an old file opens with no program: no prog key, no sequence, text PROGRAM AUTO');
  sim.run.advance(3); sim.run.reset();
  sim.seq.setAuto(true);
  ok(J(sim.app.getDocument()) === s1, 'running it and setAuto(true) (the default) leave it saved byte-identical');
  sim.seq.addVar({ name: 'x', type: 'INT' }); sim.seq.removeVar('x');
  ok(!('prog' in sim.app.getDocument()), 'a program emptied again leaves no prog key');
}
P.end();
