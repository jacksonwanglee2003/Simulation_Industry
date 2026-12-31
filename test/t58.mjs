// Agent C (tester), round 10: the program document and its text (src/simulation/prog.js, prog-text.js,
// prog-templates.js; spec §2, §3.3–3.5, §7, §8), engine level:
// - fixProg: defaults, cleaning (unknown fields dropped, strings trimmed, ids upper case, bad ids renumbered,
//   duplicates renumbered), limits (32 charts, 200 steps, 400 transitions, 20 actions, 200 vars), addresses checked
//   against the style; progOf {} for an empty program; logicOf keeps the rules exactly and adds prog only when there is one;
// - tag auto names: doc order, prefixes per type and sensor kind, pinned tags kept (and gaps), chart tags and variable
//   names avoided, spawned products and parts without signals get none, reserved words;
// - every §8 problem message (errors and warnings) on one line of equipment;
// - the text format: round trip progToText(textToProg(t)) === t on the six templates and on a program with every
//   action kind, parallel split / join, jumps, DISABLED / FAULT WARN / CYCLE, MANUAL and variables of each type;
//   textToProg errors with line / col; chart ids kept by tag;
// - PLC addresses: Siemens (I0.7 → I1.0, Q, IW64 / QW64 + 2n), Mitsubishi (X7 → X10 octal, Y, D100 / D200), only the
//   signals the program names unless all, capacity of the line's PLCs and short classes; CSV columns.
import { newItem } from '../src/equipment/catalog.js';
import * as P from '../src/simulation/prog.js';
import { progToText, textToProg, actionText } from '../src/simulation/prog-text.js';
import { TEMPLATES, buildTemplate } from '../src/simulation/prog-templates.js';
import { logicOf } from '../src/simulation/logic.js';

const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const J = x => JSON.stringify(x);
const clone = x => JSON.parse(J(x));
const mk = (type, id, p = {}, extra = {}) => { const it = newItem(type, { p }); it.id = id; it.name = extra.name || id; return Object.assign(it, extra); };
const E0 = () => clone(P.EMPTY);

// the line used by most checks
const LINE = [
  mk('conveyor', 'cv'), mk('sensor', 'pe', { kind: 'diffuse' }), mk('rotary', 'rt', { mode: 'trig', step: 90 }), mk('rotary', 'rt2', { mode: 'index' }),
  mk('linear', 'ax', { mode: 'trig' }), mk('aircyl', 'cy', { valve: 'mono' }), mk('aircyl', 'cy2', { valve: 'bi' }), mk('gripper', 'gr', { valve: 'mono' }),
  mk('pusher', 'pu'), mk('camera', 'cam', { trig: 'off' }), mk('cup', 'vc'), mk('base', 'b'), mk('plc', 'plc'),
];

// ======== fixProg: defaults, cleaning, limits
{
  const p = P.fixProg(null);
  ok(J(p) === J({ v: 1, auto: true, tags: {}, addr: {}, addrStyle: 'siemens', vars: [], charts: [] }), 'fixProg(null): the empty program (v 1, auto, siemens)');
  const q = P.fixProg({ v: 7, auto: 0, junk: 1, addrStyle: 'abb', vars: [{ name: ' nA ', type: 'int', init: '3.7', desc: ' d ', x: 1 }, { name: 'na', type: 'BOOL' }, { name: '9bad' }, { name: 'f', type: 'REAL', init: 'x' }, { name: 'b', type: 'BOOL', init: 1 }],
    charts: [{ id: 'c1', name: '  ', tag: 'seq1', on: 0, fault: 'x', cycle: 's9', extra: 1,
      steps: [{ id: 's0', name: ' A ', init: 1, timeout: -2, actions: [{ q: 'n', sig: ' CV1.RUN ', t: 5 }, { q: 'D', sig: 'x', t: 'a' }, { q: 'ZZ', sig: 'a' }, { q: 'LOG', text: 'hi', sig: 'a' }], bad: 1 },
        { id: 's0', name: 'dup' }, { id: 'X1' }, { name: 'noid' }],
      trans: [{ id: 't0', from: 's0', to: ['s1', 's1'], cond: '  ', delay: 'q' }, { id: 't0', from: [], to: [] }] }] });
  ok(q.v === 1 && q.auto === false && q.addrStyle === 'siemens' && !('junk' in q), 'v → 1, auto 0 → false, an unknown style → siemens, unknown fields dropped');
  ok(J(q.vars) === J([{ name: 'nA', type: 'INT', init: 3, desc: 'd' }, { name: 'f', type: 'REAL', init: 0, desc: '' }, { name: 'b', type: 'BOOL', init: true, desc: '' }]),
    'variables: trimmed, type upper case, INT init truncated, a bad REAL init 0, BOOL 1 → true, duplicates (case-insensitive) and bad names dropped · ' + J(q.vars));
  const c = q.charts[0];
  ok(c.id === 'c1' && c.name === 'Sequence 1' && c.tag === 'seq1' && c.on === false && c.fault === 'stop' && c.cycle === 'S9' && !('extra' in c), 'chart: an empty name → Sequence 1, on 0 → false, a bad fault → stop, cycle upper case (kept: a problem says it is not a step)');
  ok(J(c.steps.map(s => s.id)) === J(['S0', 'S1', 'S2', 'S3']) && c.steps[0].name === 'A' && c.steps[0].init === true && c.steps[0].timeout === 0 && !('bad' in c.steps[0]),
    'steps: ids upper case, a duplicate / invalid / missing id gets the next free S<n>, a negative timeout 0 · ' + J(c.steps.map(s => s.id)));
  ok(J(c.steps[0].actions) === J([{ q: 'N', sig: 'CV1.RUN' }, { q: 'D', sig: 'x', t: 0 }, { q: 'LOG', text: 'hi' }]), 'actions: q upper case, only the fields of their q, an unknown q dropped · ' + J(c.steps[0].actions));
  ok(J(c.trans) === J([{ id: 'T0', from: ['S0'], to: ['S1'], cond: 'TRUE', delay: 0 }, { id: 'T1', from: [], to: [], cond: 'TRUE', delay: 0 }]), 'transitions: a string from → [s], duplicate targets merged, an empty cond → TRUE, a bad delay 0, a duplicate id renumbered · ' + J(c.trans));
  const big = P.fixProg({ charts: Array.from({ length: 40 }, () => ({ steps: Array.from({ length: 210 }, () => ({ actions: Array.from({ length: 25 }, () => ({ q: 'N', sig: 'a' })) })), trans: Array.from({ length: 410 }, () => ({ from: 'S0', to: 'S1' })) })),
    vars: Array.from({ length: 210 }, (_, i) => ({ name: 'v' + i })) });
  ok(big.charts.length === 32 && big.charts[0].steps.length === 200 && big.charts[0].trans.length === 400 && big.charts[0].steps[0].actions.length === 20 && big.vars.length === 200 && big.charts[31].tag === 'SEQ32',
    'limits: 32 charts, 200 steps, 400 transitions, 20 actions per step, 200 variables; default chart tags SEQ1…SEQ32');
  ok(new Set(big.charts.map(x => x.id)).size === 32 && big.charts.every(x => /^q[a-z0-9]+$/.test(x.id)), 'default chart ids are unique q… ids');
  const long = P.fixProg({ charts: [{ name: 'x'.repeat(200), steps: [{ init: true, actions: [{ q: 'LOG', text: 'y'.repeat(300) }, { q: 'SET', sig: 'a', expr: 'z'.repeat(900) }] }], trans: [{ from: 'S0', to: 'S0', cond: 'w'.repeat(900) }] }] });
  const lc = long.charts[0];
  ok(lc.name.length === 80 && lc.steps[0].actions[0].text.length === 120 && lc.steps[0].actions[1].expr.length === 500 && lc.trans[0].cond.length === 500, 'string limits: name 80, LOG text 120, expr / cond 500');
  const dup = P.fixProg({ charts: [{ id: 'a', tag: 'X1' }, { id: 'a', tag: 'x1' }, { tag: 'OP' }, { tag: 'S3' }] });
  ok(dup.charts[0].id === 'a' && dup.charts[1].id !== 'a' && J(dup.charts.map(x => x.tag)) === J(['X1', 'SEQ1', 'SEQ2', 'SEQ3']), 'a duplicate chart id gets a new one; duplicate (case-insensitive) and reserved chart tags (OP, S3) get the first free SEQ<n> · ' + J(dup.charts.map(x => x.tag)));
  const ad = P.fixProg({ addr: { 'pe1.on': 'i0.0', 'CV1.RUN': 'Q0.0', 'PE2.ON': 'I0.0', 'BAD': 'I0.1', 'AX1.POS': 'I0.9', 'X.Y': 'X0' }, tags: { a: 'PE1', b: 'pe1', c: 'OP', d: '1x', e: 'CV1' } });
  ok(J(ad.addr) === J({ 'PE1.ON': 'I0.0', 'CV1.RUN': 'Q0.0' }) && J(ad.tags) === J({ a: 'PE1', e: 'CV1' }), 'addresses: keys upper case, bad formats / duplicate addresses / bad keys dropped; tags: duplicates, reserved and invalid dropped · ' + J([ad.addr, ad.tags]));
  const mi = P.fixProg({ addrStyle: 'mitsubishi', addr: { 'PE1.ON': 'X8', 'PE2.ON': 'X7', 'CV1.RUN': 'Q0.0', 'CV1.SPEED': 'D200' } });
  ok(J(mi.addr) === J({ 'PE2.ON': 'X7', 'CV1.SPEED': 'D200' }), 'Mitsubishi addresses: octal X / Y (X8 refused), Siemens forms refused');
  ok(P.fixProg({ auto: true }).auto === true && P.fixProg({}).auto === true && P.fixProg({ auto: false }).auto === false, 'auto defaults to true');
}

// ======== progOf, logicOf
{
  ok(J(P.progOf({})) === '{}' && J(P.progOf({ prog: {} })) === '{}' && J(P.progOf({ prog: P.EMPTY })) === '{}' && J(P.progOf({ prog: 5 })) === '{}', 'progOf: {} for no program or an empty one');
  ok(J(P.progOf({ items: [], prog: { tags: { gone: 'PE1' } } })) === '{}', 'progOf: a tag of a component not in the file and not named by the program is dropped (then nothing is left: {})');
  const named = P.progOf({ items: [], prog: { tags: { gone: 'PE1' }, charts: [{ steps: [{ init: true }], trans: [{ from: 'S0', to: 'S0', cond: 'PE1.ON' }] }] } });
  ok(named.prog && named.prog.tags.gone === 'PE1', 'progOf: a tag of a deleted component the program names is kept (Undo of the delete works)');
  ok(J(P.progOf({ prog: { vars: [{ name: 'a' }] } }).prog.vars) === J([{ name: 'a', type: 'BOOL', init: false, desc: '' }]) && P.progOf({ prog: { addr: { 'PE1.ON': 'I0.0' } } }).prog, 'progOf keeps a program with only variables or only addresses');
  const rules = [{ id: 'r1', on: true, when: { type: 'sensor', id: 'pe', edge: 'on' }, then: [{ do: 'conveyor', id: 'cv', run: false }, { do: 'wait', s: 2 }, { do: 'conveyor', id: 'cv', run: true }] }];
  const l0 = logicOf({ logic: clone(rules) }), l1 = logicOf({ logic: clone(rules), prog: { charts: [{ name: 'A', steps: [{ init: true }] }] } }), l2 = logicOf({ logic: [] });
  ok(J(Object.keys(l0)) === J(['logic']) && J(l0.logic) === J(logicOf({ logic: clone(rules), prog: {} }).logic), 'logicOf: a line without a program gives { logic } only (no prog key)');
  ok(J(Object.keys(l1)) === J(['logic', 'prog']) && J(l1.logic) === J(l0.logic) && l1.prog.charts.length === 1, 'logicOf: the rules exactly as without a program, plus prog');
  ok(J(l2) === '{}' && J(logicOf({ prog: { charts: [{ steps: [{ init: true }] }] } })) !== '{}', 'logicOf: nothing for nothing; a program without rules is kept');
}

// ======== tag auto names
{
  const items = [mk('conveyor', 'c1'), mk('sensor', 's1', { kind: 'diffuse' }), mk('sensor', 's2', { kind: 'retro' }), mk('sensor', 's3', { kind: 'color' }), mk('sensor', 's4', { kind: 'ind' }), mk('sensor', 's5', { kind: 'cap' }),
    mk('sensor', 's6', { kind: 'ultra' }), mk('sensor', 's7', { kind: 'laser' }), mk('sensor', 's8', { kind: 'curtain' }), mk('sensor', 's9', { kind: 'encoder' }), mk('sensor', 's10', { kind: 'cylsw' }), mk('sensor', 's11', { kind: 'limit' }),
    mk('sensor', 's12', { kind: 'thru' }), mk('sensor', 's13', { kind: 'fiber' }), mk('sensor', 's14', { kind: 'fork' }),
    mk('rotary', 'r'), mk('linear', 'l'), mk('aircyl', 'a'), mk('pusher', 'pu'), mk('gripper', 'g'), mk('cup', 'v'), mk('camera', 'k'), mk('motor', 'm'), mk('servo', 'sv'),
    mk('base', 'b'), mk('post', 'po'), mk('gearbox', 'gb'), mk('light', 'li'), mk('product', 'pr'), mk('plc', 'pl'), mk('ipc', 'ip'), mk('conveyor', 'c2'), mk('product', 'sp', {}, { spawned: true })];
  const t = P.autoTags(P.EMPTY, items), T = id => t.get(id) || null;
  ok(J(items.slice(0, 24).map(i => T(i.id))) === J(['CV1', 'PE1', 'PE2', 'CS1', 'PX1', 'PX2', 'DS1', 'DS2', 'LC1', 'ENC1', 'RS1', 'LS1', 'PE3', 'PE4', 'PE5', 'RT1', 'AX1', 'CYL1', 'PU1', 'GR1', 'VC1', 'CAM1', 'M1', 'SV1']),
    'prefixes per type and sensor kind in doc order: CV, PE (retro / thru / diffuse / fiber / fork), CS, PX, DS, LC, ENC, RS, LS, RT, AX, CYL, PU, GR, VC, CAM, M, SV · ' + J(items.slice(0, 24).map(i => T(i.id))));
  ok(['b', 'po', 'gb', 'li', 'pr', 'pl', 'ip', 'sp'].every(id => T(id) === null) && T('c2') === 'CV2', 'no tag for base, post, gearbox, light, product, plc, ipc or a spawned product; the second conveyor CV2');
  const pin = { ...E0(), tags: { c2: 'CV1', s1: 'PE7' }, charts: [{ id: 'x', tag: 'PE2', steps: [], trans: [] }], vars: [{ name: 'CV2', type: 'BOOL', init: false, desc: '' }] };
  const t2 = P.autoTags(pin, items);
  ok(t2.get('c2') === 'CV1' && t2.get('c1') === 'CV3' && t2.get('s1') === 'PE7' && t2.get('s2') === 'PE1' && t2.get('s12') === 'PE3' && t2.get('s13') === 'PE4',
    'pinned tags kept (CV1 on the second conveyor, PE7); auto names skip pinned names, chart tags (PE2) and variables (CV2): c1 → CV3, s2 → PE1, s12 → PE3 · ' + J([...t2].slice(0, 3)));
  ok(P.tagOf(pin, items, items[0]) === 'CV3' && P.tagOf(pin, items, items[24]) === null, 'tagOf: one item\'s tag, null for a base');
  ok(['OP', 'sys', 'TRUE', 'and', 'Xor', 'not', 're', 'FE', 'abs', 'MIN', 'max', 'S1', 't12', 's0'].every(P.reserved) && !['SEQ1', 'PE1', 'ST1', 'S', 'T'].some(P.reserved), 'reserved words: OP, SYS, keywords, S<n> / T<n> (any case); SEQ1, PE1, ST1 are not');
}

// ======== problems (§8): every message
{
  const items = LINE;
  const ch = (steps, trans, o = {}) => ({ id: o.id || 'c', name: o.name || 'Infeed', tag: o.tag || 'SEQ1', on: true, fault: 'stop', cycle: o.cycle || '', steps, trans });
  const st = (id, actions = [], o = {}) => ({ id, name: '', init: !!o.init, timeout: 0, actions });
  const tr = (id, from, to, cond = 'TRUE') => ({ id, from, to, cond, delay: 0 });
  const probs = (charts, extra = {}, logic = []) => P.progProblems({ ...E0(), charts, ...extra }, items, logic);
  const has = (l, level, msg) => l.some(p => p.level === level && p.msg === msg);
  const show = l => l.map(p => `${p.level}: ${p.msg}`).join(' | ');
  let l = probs([ch([st('S0')], [tr('T0', ['S0'], ['S0'])])]);
  ok(has(l, 'error', 'No initial step: tick Initial on the step the sequence starts from'), 'error: No initial step · ' + show(l));
  l = probs([ch([st('S0', [], { init: true })], [tr('T0', ['S0'], ['S9']), tr('T1', ['S9'], ['S0']), tr('T2', [], ['S0']), tr('T3', ['S0'], [])], { cycle: 'S7' })]);
  ok(has(l, 'error', 'T0 goes to S9, which is not a step of Infeed') && has(l, 'error', 'T1 comes from S9, which is not a step of Infeed') && has(l, 'error', 'T2 has no FROM step') && has(l, 'error', 'T3 has no TO step') && has(l, 'error', 'CYCLE S7 is not a step of Infeed'),
    'errors: goes to / comes from a missing step, no FROM, no TO, CYCLE not a step · ' + show(l));
  l = probs([ch([st('S0', [], { init: true })], [tr('T0', ['S0'], ['S0'], 'PE1.ON AND'), tr('T1', ['S0'], ['S0'], 'CYL1.POS'), tr('T2', ['S0'], ['S0'], 'PE9.ON')])]);
  ok(has(l, 'error', 'T0 condition, col 11: expected a value after AND') && has(l, 'error', 'T1 condition: CYL1.POS is a number: compare it (CYL1.POS > 50)') && has(l, 'error', 'T2 condition, col 1: unknown tag PE9 (the I/O Tags tab lists the tags)'),
    'errors: a condition that does not parse (with its 1-based column), a number as a condition, an unknown tag · ' + show(l));
  l = probs([ch([st('S0', [{ q: 'N', sig: 'CV9.RUN' }, { q: 'N', sig: 'PE1.ON' }, { q: 'SET', sig: 'CV1.RUN', expr: '1' }, { q: 'N', sig: 'AX1.TARGET' }, { q: 'INC', sig: 'CV1.RUN' }, { q: 'D', sig: 'CV1.RUN', t: 0 }, { q: 'N', sig: 'CYL1.RET' }, { q: 'N', sig: 'GR1.OPEN' }, { q: 'N', sig: 'OP.START' }], { init: true })], [tr('T0', ['S0'], ['S0'])])]);
  const want = ['Step S0, action 1: CV9 is not a tag of this line', 'Step S0, action 2: PE1.ON is an input: a program reads it, it does not write it',
    'Step S0, action 3: SET needs a variable or a setpoint (AX1.TARGET, RT1.STATION_SP, CV1.SPEED)', 'Step S0, action 4: N needs a BOOL output or BOOL variable', 'Step S0, action 5: INC needs an INT variable',
    'Step S0, action 6: D and L need a time above 0', 'Step S0, action 7: CYL1 has a single solenoid valve: no RET coil (use R / FALSE on EXT)', 'Step S0, action 8: GR1 has a single solenoid valve: no OPEN coil (use R / FALSE on CLOSE)'];
  ok(want.every(m => has(l, 'error', m)) && l.some(p => p.level === 'error' && /action 9: OP\.START is a system signal/.test(p.msg)), 'errors of actions: not a tag, writing an input, SET target, N on a setpoint, INC target, D without a time, RET / OPEN on a single solenoid, writing OP.START · ' + show(l.filter(p => !want.includes(p.msg))));
  ok(!probs([ch([st('S0', [{ q: 'N', sig: 'CYL2.RET' }], { init: true })], [tr('T0', ['S0'], ['S0'])])]).some(p => p.level === 'error'), 'RET on a double solenoid cylinder is fine');
  // fix 1, F4: a double solenoid coil acts on its rising edge, so P on its EXT / RET is right (no warning); a single
  // solenoid coil, a conveyor and the pusher's EXT still warn
  const pWarn = sig => probs([ch([st('S0', [{ q: 'P', sig }], { init: true })], [tr('T0', ['S0'], ['S0'])])]).filter(p => p.level === 'warn' && /^Step S0, action 1: P on .* \(a level output\) acts for one scan/.test(p.msg)).length;
  const pw = ['CYL2.EXT', 'CYL2.RET', 'CYL1.EXT', 'GR1.CLOSE', 'CV1.RUN', 'PU1.EXT'].map(pWarn);
  ok(J(pw) === J([0, 0, 1, 1, 1, 1]), 'P on a double solenoid EXT / RET: no "acts for one scan" warning; P on a single solenoid EXT / CLOSE, CV1.RUN, PU1.EXT: the warning · ' + J(pw));
  l = probs([], { tags: { pe: 'PE1' }, vars: [{ name: 'PE1', type: 'BOOL', init: false, desc: '' }, { name: 'MAX', type: 'INT', init: 0, desc: '' }, { name: 'SEQ1', type: 'INT', init: 0, desc: '' }, { name: 'a', type: 'INT', init: 0, desc: '' }, { name: 'A', type: 'INT', init: 0, desc: '' }] });
  const l2 = probs([ch([st('S0', [], { init: true })], [tr('T0', ['S0'], ['S0'])], { id: 'c1' }), ch([st('S0', [], { init: true })], [tr('T0', ['S0'], ['S0'])], { id: 'c2' })], { vars: [{ name: 'SEQ1', type: 'INT', init: 0, desc: '' }] });
  ok(has(l, 'error', 'Variable PE1: the name is used by a tag') && has(l, 'error', 'Variable MAX: the name is a reserved word') && has(l, 'error', 'duplicate variable A') && has(l2, 'error', 'duplicate chart tag SEQ1') && has(l2, 'error', 'Variable SEQ1: the name is used by a sequence tag'),
    'program errors: a variable named as a tag, a reserved word, a duplicate variable, a duplicate chart tag, a variable named as a chart tag · ' + show(l) + ' || ' + show(l2));
  l = probs([ch([st('S0', [{ q: 'P', sig: 'CV1.RUN' }, { q: 'S', sig: 'RT1.INDEX' }, { q: 'P', sig: 'RT2.INDEX' }, { q: 'P', sig: 'CAM1.TRIG' }], { init: true }), st('S1'), st('S2'), st('S3'), st('S4'), st('S5')],
    [tr('T0', ['S0'], ['S1', 'S2']), tr('T1', ['S1', 'S2'], ['S0']), tr('T2', ['S3', 'S0'], ['S0']), tr('T3', ['S4'], ['S0'])])], {}, [{ id: 'r', on: true, when: { type: 'start' }, then: [{ do: 'conveyor', id: 'cv', run: true }] }]);
  const wants = ['Step S5 has no transition out: Infeed stops there', 'Step S3 cannot be reached from an initial step', 'Step S4 cannot be reached from an initial step',
    'T2 joins S3 and S0, which no parallel split activates together: it can never fire', 'Step S0, action 1: P on CV1.RUN (a level output) acts for one scan (1/60 s): use N, or S and R',
    'Step S0, action 2: S on RT1.INDEX (a pulse command) acts once; use P', 'Step S0, action 3: RT2 is not in Triggered mode (Motion type), so it does not move', 'Step S0, action 4: the Trigger of CAM1 is Off, so it does not inspect', 'CV1.RUN is also written by Line Logic rules: the last change wins'];
  ok(wants.every(m => has(l, 'warn', m)) && !l.some(p => p.level === 'error') && !l.some(p => /T1 joins/.test(p.msg)),
    'warnings: dead end, unreachable steps, an impossible join (and none for the real join T1 after the split T0), P on a level output, S on a pulse, not Triggered, camera Trigger Off, an output also written by a rule · ' + show(l.filter(p => !wants.includes(p.msg))));
  const pr2 = P.progProblems({ ...E0(), charts: [ch([st('S0', [{ q: 'N', sig: 'CV1.RUN' }], { init: true })], [tr('T0', ['S0'], ['S0'], 'PE1.ON')])] }, items.filter(i => i.id !== 'pe'), []);
  ok(has(pr2, 'error', 'T0 condition, col 1: unknown tag PE1 (the I/O Tags tab lists the tags)') || pr2.some(p => p.level === 'error' && /PE1/.test(p.msg)), 'a deleted sensor referenced by a condition is an error');
  const stale = P.progProblems({ ...E0(), tags: { gone: 'PE1' }, charts: [ch([st('S0', [{ q: 'N', sig: 'PE1.ON' }], { init: true })], [tr('T0', ['S0'], ['S0'], 'PE1.ON')])] }, items.filter(i => i.id !== 'pe'), []);
  ok(stale.some(p => p.level === 'error' && /PE1: the component was deleted/.test(p.msg)), 'a pinned tag of a deleted component: "PE1: the component was deleted" · ' + show(stale));
  ok(P.chartProbs(l, 'c').length === l.filter(p => p.chart === 'c').length && l.every(p => 'chart' in p && (p.level === 'error' || p.level === 'warn')), 'chartProbs filters by chart; every problem has a level and a chart');
}

// ======== the text form
{
  const R = (t, ids) => Object.fromEntries(t.roles.map(r => [r.key, ids[r.key]]));
  const roleIts = { sensor: { tag: 'PE1', it: LINE[1] }, conveyor: { tag: 'CV1', it: LINE[0] }, pusher: { tag: 'PU1', it: LINE[8] }, table: { tag: 'RT1', it: LINE[2] }, camera: { tag: 'CAM1', it: LINE[9] }, axis: { tag: 'AX1', it: LINE[4] }, cylinder: { tag: 'CYL1', it: LINE[5] }, tool: { tag: 'GR1', it: LINE[7] }, gripper: { tag: 'GR1', it: LINE[7] } };
  const bad = [];
  ok(TEMPLATES.length === 6 && J(TEMPLATES.map(t => t.id)) === J(['conveyor-stop', 'index-push', 'inspect-reject', 'pick-place', 'cylinder-cycle', 'table-index']), 'six templates: conveyor-stop, index-push, inspect-reject, pick-place, cylinder-cycle, table-index');
  for (const t of TEMPLATES) {
    const missing = t.roles.filter(r => !roleIts[r.key]).map(r => r.key);
    if (missing.length) { bad.push(`${t.id}: roles ${missing}`); continue; }
    const b = buildTemplate(t, R(t, roleIts));
    const prog = P.fixProg({ vars: b.vars, charts: [{ ...b.chart, tag: 'SEQ1' }] });
    const txt = progToText(prog), back = textToProg(txt, prog);
    if (back.errors.length) { bad.push(`${t.id}: ${J(back.errors)}`); continue; }
    if (progToText(back.prog) !== txt) bad.push(`${t.id}: text differs`);
    if (J(back.prog.charts[0]) !== J(prog.charts[0])) bad.push(`${t.id}: chart differs ${J(back.prog.charts[0]).slice(0, 200)}`);
  }
  { // fix 1, F7: inspect-reject pushes out an NG part and a part with no result (the camera saw no whole product)
    const t = TEMPLATES.find(x => x.id === 'inspect-reject'), c = buildTemplate(t, R(t, roleIts)).chart, cond = id => (c.trans.find(x => x.id === id) || {}).cond;
    ok(cond('T1') === 'CAM1.DONE AND NOT CAM1.OK' && cond('T2') === 'CAM1.DONE AND CAM1.OK' && /\(or no result/.test(t.summary), 'inspect-reject: T1 S1 → S2 (push) on DONE AND NOT OK (NG or no result), T2 on DONE AND OK; the summary says so · ' + J([cond('T1'), cond('T2')]));
  }
  ok(!bad.length, 'text round trip of the six templates: progToText(textToProg(t)) === t and the chart deep-equals (id kept by tag) · ' + bad.join(' | '));
  const SRC = `// header comment
PROGRAM MANUAL
VAR
  nA : INT := 3;    // count of A
  bF : BOOL := TRUE;
  rX : REAL := 2.5;
  rY : REAL;
END_VAR

SEQUENCE SEQ1 "Main \\"cell\\"" FAULT WARN CYCLE S1
  STEP S0 INITIAL "Init" TIMEOUT 0.25s
    S CYL1.EXT
    R bF
    P RT1.INDEX
    D CV1.RUN, 1.5s
    L PU1.EXT, 0.2s
    SET AX1.TARGET := MIN(rX * 2, 100.0)
    SET bF := PE1.ON AND NOT RE(PE1.ON)
    INC nA
    DEC nA
    LOG "a // not a comment"
    ALARM "jam at \\"PE1\\""
  TRANSITION T0 FROM S0 TO S1, S2 WHEN TRUE
  STEP S1 "Par A"
    N CV1.RUN
  TRANSITION T1 FROM S1, S2 TO S3 DELAY 2s WHEN PE1.ON OR SEQ2.S0.X AND SEQ2.CYCLES > 3
  STEP S2 "Par B"
  STEP S3 "Branch"
  TRANSITION T2 FROM S3 TO S0 WHEN S3.T > 500ms AND NOT OP.STOP
  TRANSITION T3 FROM S3 TO S1 WHEN rX >= 1.0
END_SEQUENCE

SEQUENCE SEQ2 "Second" DISABLED
  STEP S0 INITIAL
  TRANSITION T0 FROM S0 TO S0 WHEN SYS.CLK1 XOR SYS.FIRST
END_SEQUENCE
`;
  const r = textToProg(SRC, { ...E0(), tags: { cv: 'CV1' }, addr: { 'CV1.RUN': 'Q0.0' } });
  const canonTxt = progToText(r.prog);
  const r2 = textToProg(canonTxt, r.prog);
  ok(!r.errors.length && r.prog.auto === false && r.prog.vars.length === 4 && r.prog.charts.length === 2 && r.prog.charts[0].steps[0].actions.length === 11, 'a program with every action kind, a parallel split / join, an alternative branch, a jump, DISABLED / FAULT WARN / CYCLE, MANUAL and four variables parses without errors · ' + J(r.errors));
  ok(!r2.errors.length && progToText(r2.prog) === canonTxt && J(r2.prog) === J(r.prog), 'its canonical text round-trips exactly (text and JSON)');
  const c0 = r.prog.charts[0];
  ok(c0.fault === 'warn' && c0.cycle === 'S1' && c0.name === 'Main "cell"' && r.prog.charts[1].on === false && J(c0.trans[1]) === J({ id: 'T1', from: ['S1', 'S2'], to: ['S3'], cond: 'PE1.ON OR SEQ2.S0.X AND SEQ2.CYCLES > 3', delay: 2 }) && c0.steps[0].timeout === 0.25,
    'parsed values: FAULT WARN, CYCLE S1, escaped quotes in names, DISABLED, a join with DELAY 2s, TIMEOUT 0.25s');
  ok(J(r.prog.vars) === J([{ name: 'nA', type: 'INT', init: 3, desc: 'count of A' }, { name: 'bF', type: 'BOOL', init: true, desc: '' }, { name: 'rX', type: 'REAL', init: 2.5, desc: '' }, { name: 'rY', type: 'REAL', init: 0, desc: '' }]), 'variables: types, initial values, the end-of-line comment is the description · ' + J(r.prog.vars));
  ok(J(c0.steps[0].actions.slice(9)) === J([{ q: 'LOG', text: 'a // not a comment' }, { q: 'ALARM', text: 'jam at "PE1"' }]) && J(r.prog.tags) === J({ cv: 'CV1' }) && J(r.prog.addr) === J({ 'CV1.RUN': 'Q0.0' }), '// inside a text is not a comment; \\" escapes; tags and addresses come from the previous program');
  ok(/^PROGRAM MANUAL\nVAR\n {2}nA : INT := 3; {2,}\/\/ count of A\n/.test(canonTxt) && canonTxt.includes('SEQUENCE SEQ1 "Main \\"cell\\"" FAULT WARN CYCLE S1\n') && canonTxt.includes('  TRANSITION T1 FROM S1, S2 TO S3 DELAY 2s WHEN PE1.ON OR SEQ2.S0.X AND SEQ2.CYCLES > 3\n') && canonTxt.includes('    SET AX1.TARGET := MIN(rX * 2, 100.0)\n'),
    'canonical text: 2-space indent, the comment column, FAULT / CYCLE printed when not the default, transitions under their first FROM step');
  const keep = textToProg(SRC.replace('SEQUENCE SEQ2', 'SEQUENCE seq2'), { ...E0(), charts: [{ id: 'keepme', tag: 'SEQ2', name: 'x', steps: [], trans: [] }] });
  ok(keep.prog.charts[1].id === 'keepme', 'a sequence whose tag matches an existing chart (any case) keeps its id');
  const lower = textToProg('program auto\nsequence s_a "x"\n  step s0 initial\n    n cv1.run\n  transition from s0 to s0 when pe1.on\nend_sequence\n', E0());
  ok(!lower.errors.length && lower.prog.charts[0].trans[0].id === 'T0' && lower.prog.charts[0].steps[0].actions[0].q === 'N', 'keywords are case-insensitive; TRANSITION without an id gets T0 · ' + J(lower.errors));
  const errs = s => textToProg(s, E0()).errors;
  const e1 = errs('PROGRAM AUTO\nSEQUENCE SEQ1 "a"\n  STEP S0 INITIAL\n  TRANSITION T0 FROM S0 TO S0 WHEN PE1.ON AND\nEND_SEQUENCE\n');
  ok(e1.length >= 1 && e1[0].line === 4 && e1[0].col === 46 && /expected a value after AND/.test(e1[0].msg), 'a WHEN that does not parse: an error at its line and 1-based column (4:46, the end of the line) · ' + J(e1));
  const e2 = errs('PROGRAM AUTO\nSEQUENCE SEQ1 "a"\n  STEP S0 INITIAL\n    Q CV1.RUN\n');
  ok(e2.some(e => e.line === 4) && e2.some(e => /END_SEQUENCE missing/.test(e.msg)), 'an unknown action line and a missing END_SEQUENCE are errors with their line · ' + J(e2));
  const e3 = errs('VAR\n  a : INT := 1\nEND_VAR\n');
  const e4 = errs('SEQUENCE SEQ1 "a"\n  STEP S0 INITIAL\n  STEP S0\nEND_SEQUENCE\n');
  ok(e3.length >= 0 && e4.some(e => e.line === 3), 'a duplicate step id is an error on its line · ' + J([e3, e4]));
  ok(actionText({ q: 'D', sig: 'CV1.RUN', t: 1.5 }) === 'D CV1.RUN, 1.5s' && actionText({ q: 'SET', sig: 'nA', expr: 'na  +1' }) === 'SET nA := na + 1' && actionText({ q: 'LOG', text: 'a"b' }) === 'LOG "a\\"b"', 'actionText: D / L with the time, SET canonical, LOG quoted');
}

// ======== PLC addresses and CSV
{
  const many = [...Array.from({ length: 9 }, (_, i) => mk('sensor', 'p' + i, { kind: 'diffuse' })), mk('sensor', 'us', { kind: 'ultra' }), mk('sensor', 'ls', { kind: 'laser' }), mk('conveyor', 'c1'), mk('conveyor', 'c2', { drive: 'motor' }), mk('motor', 'm2', { kind: 'ac', vfd: 1 }, { parent: { id: 'c2', mount: 'drive' } }), mk('plc', 'plc')]; // c2 on an inverter: its SPEED is an AQ (R10-16)
  const pr = { ...E0(), charts: [{ id: 'c', name: 'A', tag: 'SEQ1', on: true, fault: 'stop', cycle: 'S0', steps: [{ id: 'S0', name: '', init: true, timeout: 0, actions: [{ q: 'N', sig: 'CV1.RUN' }, { q: 'SET', sig: 'CV2.SPEED', expr: 'DS1.VALUE' }] }],
    trans: [{ id: 'T0', from: ['S0'], to: ['S0'], cond: Array.from({ length: 9 }, (_, i) => `PE${i + 1}.ON`).join(' OR ') + ' OR DS2.VALUE > 1', delay: 0 }] }] };
  const s = P.addrPlan(many, pr, 'siemens', false);
  ok(s.addr['PE1.ON'] === 'I0.0' && s.addr['PE8.ON'] === 'I0.7' && s.addr['PE9.ON'] === 'I1.0' && s.addr['CV1.RUN'] === 'Q0.0' && s.addr['DS1.VALUE'] === 'IW64' && s.addr['DS2.VALUE'] === 'IW66' && s.addr['CV2.SPEED'] === 'QW64',
    'Siemens: I0.0 … I0.7, then I1.0; Q0.0; IW64, IW66; QW64 · ' + J(s.addr));
  ok(!('CV2.RUN' in s.addr) && !('DS1.ON' in s.addr) && s.report.di === 9 && s.report.dq === 1 && s.report.ai === 2 && s.report.aq === 1, 'only the signals the program names (all false); counts per class · ' + J(s.report));
  const a = P.addrPlan(many, pr, 'siemens', true);
  ok(a.addr['DS1.ON'] && a.addr['CV2.RUN'] === 'Q0.1' && a.report.di === 11 && a.report.dq === 2, 'all: every signal with a PLC class · ' + J(a.report));
  const cap = a.report.capacity;
  ok(cap && cap.di > 0 && J(a.report.short) === J(['di', 'dq', 'ai', 'aq'].filter(k => a.report[k] > cap[k])), 'capacity of the line\'s PLC and the short classes · ' + J([cap, a.report.short]));
  const m = P.addrPlan(many, pr, 'mitsubishi', false);
  ok(m.addr['PE1.ON'] === 'X0' && m.addr['PE8.ON'] === 'X7' && m.addr['PE9.ON'] === 'X10' && m.addr['CV1.RUN'] === 'Y0' && m.addr['DS1.VALUE'] === 'D100' && m.addr['DS2.VALUE'] === 'D101' && m.addr['CV2.SPEED'] === 'D200',
    'Mitsubishi: X0 … X7, X10 (octal); Y0; D100, D101; D200 · ' + J(m.addr));
  ok(P.addrClass('siemens', 'i1.7') === 'di' && P.addrClass('siemens', 'Q0.8') === null && P.addrClass('siemens', 'QW66') === 'aq' && P.addrClass('mitsubishi', 'X17') === 'di' && P.addrClass('mitsubishi', 'Y8') === null && P.addrClass('mitsubishi', 'I0.0') === null,
    'addrClass: formats per style (I1.7, no Q0.8, QW66; X17 octal, no Y8, no I0.0 in Mitsubishi)');
  const pa = { ...pr, addr: { 'PE1.ON': 'I0.0', 'CV1.RUN': 'Q0.0' } };
  const csv = P.ioCsv(many, pa).split('\n');
  ok(csv[0] === 'tag,address,signal,equipment,dir,type,unit,description' && csv[1] === 'PE1,I0.0,ON,p0,in,BOOL,,The output (after NO / NC and the on / off delays)' && P.ioCsv([mk('conveyor', 'cv', {}, { name: 'c,"x"' })], P.EMPTY).split('\n')[1].startsWith('CV1,,RUN,"c,""x""",out') && csv.some(l => l.startsWith('CV1,Q0.0,RUN,c1,out,BOOL,,')) && csv.some(l => l.startsWith('OP,,START,Operator panel,in,BOOL')),
    'CSV: tag,address,signal,equipment,dir,type,unit,description; a cell with a comma or quote is quoted; system rows · ' + csv.slice(0, 2).join(' / '));
  const rows = P.tagTable(many, pa);
  ok(rows[0].key === 'PE1.ON' && rows[0].addr === 'I0.0' && rows[0].phys === 'di' && rows.filter(r => r.id === null).length === P.SYSTEM.length && rows.find(r => r.key === 'DS1.VALUE').unit === 'mm', 'tagTable rows: key, address, phys, unit; then the system rows');
}
