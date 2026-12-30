// Agent C (tester), round 10 final verify of fix 2 (cdcdef1), engine level:
// - normCase: keywords, tags, step / chart / system flags, variables as declared, numbers, time literals, texts,
//   spacing, text that does not tokenize; it never changes what an expression means (same AST up to case);
// - dropOrphanAddrs / progOf with items / addrPlan: an address lives as long as its signal is in the tag table;
//   tagTable has no RET / OPEN row on a single solenoid valve; ioDemand DQ = the tag table's DQ for valves and cups.
// (removeStep join is checked through the dock in ui211: prog-doc.js imports the UI.)
import { normCase, tokenize } from '../src/simulation/prog-expr.js';
import { newItem } from '../src/equipment/catalog.js';
import { addrPlan, dropOrphanAddrs, fixProg, progOf, tagTable } from '../src/simulation/prog.js';
import { ioDemand } from '../src/simulation/control.js';

const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const J = x => JSON.stringify(x);
const mk = (type, id, p = {}) => { const it = newItem(type, { p }); it.id = id; it.name = id; it.pos = [0, 0, 0]; it.rot = [0, 0, 0]; return it; };

// ======== normCase
{
  const vars = new Map([['NPARTS', 'nParts'], ['MAXCOUNT', 'MaxCount'], ['FLAG_A', 'flag_A']]), v = U => vars.get(U) || null;
  const cases = [
    ['pe1.on and not pu1.busy', 'PE1.ON AND NOT PU1.BUSY'],
    ['  nparts >= maxcount ', 'nParts >= MaxCount'],
    ['FLAG_A and Flag_a', 'flag_A AND flag_A'],
    ['s1.t > 2s and s1.t < 500ms', 'S1.T > 2s AND S1.T < 500ms'],
    ['t#2s < s1.t', 't#2s < S1.T'],
    ['true or false', 'TRUE OR FALSE'],
    ['re(pe1.on) and fe(pu1.at_ret)', 'RE(PE1.ON) AND FE(PU1.AT_RET)'],
    ['abs(cyl1.pos - 10) < 0.5', 'ABS(CYL1.POS - 10) < 0.5'],
    ['min(nparts, 3) = max(1, 2)', 'MIN(nParts, 3) = MAX(1, 2)'],
    ['pe1 . on xor pe2.on', 'PE1.ON XOR PE2.ON'],
    ['op.start or sys.first and seq1.s0.x', 'OP.START OR SYS.FIRST AND SEQ1.S0.X'],
    ['"abc" = "abc"', '"abc" = "abc"'],
    ['pe1.on&&pe2.on', 'PE1.ON&&PE2.ON'],
    ['pe1.on or # bad', 'pe1.on or # bad'],
    ['', ''],
    [null, ''],
  ];
  const bad = cases.filter(([s, want]) => normCase(s, v) !== want).map(([s, want]) => [s, normCase(s, v), want]);
  ok(!bad.length, `normCase on ${cases.length} inputs: keywords and tags upper case, variables as declared, numbers / times / texts / spacing between tokens as typed, untokenizable text kept · ` + J(bad));
  // the meaning never changes: the same tokens, case aside (time literals keep their value)
  const sig = s => tokenize(s).map(t => [t.k, typeof t.v === 'string' ? t.v.toUpperCase() : t.v].join(':')).join(' ');
  const same = cases.slice(0, 13).every(([s]) => { const n = normCase(s, v); return sig(n).replace(/ op:\./g, '') === sig(s).replace(/ op:\./g, ''); });
  ok(same, 'normCase keeps every token (kind and value, case aside): the expression means the same');
  ok(normCase('pe1.on', null) === 'PE1.ON' && normCase('nparts', null) === 'NPARTS', 'with no variable lookup names are upper case');
}

// ======== addresses and the tag table
{
  const items = [mk('conveyor', 'cv'), mk('sensor', 'e1', { kind: 'retro' }), mk('sensor', 'e2', { kind: 'retro' }), mk('aircyl', 'cy', { valve: 'mono' }), mk('gripper', 'gr', { valve: 'bi' }), mk('cup', 'vc')];
  const keys = tagTable(items, fixProg({})).map(r => r.key);
  ok(!keys.includes('CYL1.RET') && keys.includes('GR1.OPEN') && keys.includes('VC1.VAC'), 'tagTable: no CYL1.RET (single solenoid), GR1.OPEN (double) and VC1.VAC there · ' + J(keys.filter(k => /CYL|GR|VC/.test(k))));
  const dqRows = tagTable(items, fixProg({})).filter(r => r.phys === 'dq').length, dem = ioDemand(items);
  ok(dem.dq === dqRows, 'ioDemand DQ equals the DQ rows of the tag table (CV1.RUN, CYL1.EXT, GR1.CLOSE, GR1.OPEN, VC1.VAC) · ' + J([dem.dq, dqRows]));
  const p = fixProg({ tags: { cv: 'CV1', e1: 'PE1', e2: 'PE2', gone: 'PE9', cy: 'CYL1' }, addr: { 'PE1.ON': 'I0.0', 'PE9.ON': 'I0.1', 'CYL1.RET': 'Q0.1', 'CYL1.EXT': 'Q0.0', 'OP.START': 'I1.0' } });
  dropOrphanAddrs(items, p);
  ok(J(p.addr) === J({ 'PE1.ON': 'I0.0', 'CYL1.EXT': 'Q0.0', 'OP.START': 'I1.0' }), 'dropOrphanAddrs: the deleted PE9 and the coil CYL1 does not have go; a system signal\'s address stays · ' + J(p.addr));
  const o = progOf({ prog: { tags: { e1: 'PE1', gone: 'PE9' }, addr: { 'PE9.ON': 'I0.1', 'PE1.ON': 'I0.0' } }, items });
  ok(J(o.prog.addr) === J({ 'PE1.ON': 'I0.0' }) && !Object.values(o.prog.tags).includes('PE9'), 'progOf with the items (a file opened): the orphan address and its pin go');
  const o2 = progOf({ prog: { tags: { gone: 'PE9' }, addr: { 'PE9.ON': 'I0.1' } } });
  ok(o2.prog && o2.prog.addr['PE9.ON'] === 'I0.1', 'progOf without the items keeps them (a store of the document as it is)');
  const plan = addrPlan(items, fixProg({ tags: { gone: 'PE9' }, addr: { 'PE9.ON': 'I0.0', 'OP.START': 'I1.0' } }), 'siemens', true);
  ok(!('PE9.ON' in plan.addr) && plan.addr['OP.START'] === 'I1.0' && plan.addr['PE1.ON'] === 'I0.0', 'addrPlan (Assign): the orphan goes, I0.0 goes to PE1.ON, a system address stays · ' + J(plan.addr));
}
