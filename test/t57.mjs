// Agent C (tester), round 10: the expression language of Program sequences (src/simulation/prog-expr.js, spec §4),
// engine level:
// - grammar and precedence (NOT > * / > + - > compare > AND > OR > XOR), the aliases && || ! & == !=, time literals
//   (200ms, 1.5s, T#2s), BOOL compared with = TRUE, keywords case-insensitive;
// - types: BOOL in + / <, a number in AND, a cond that is not BOOL, BOOL = number; errors with a 0-based column and
//   the messages of the spec ("expected a value after AND", "missing )", "CYL1.POS is a number: compare it …",
//   "unknown tag PE9 (the I/O Tags tab lists the tags)", "PE1 has no signal OFF (signals: …)") through prog.js lookup;
// - evaluation: RE / FE over a sequence of scans, ABS / MIN / MAX, division by 0 → 0, NaN comparisons false, INT
//   division truncates;
// - print(parse(x)) canonical, idempotent and the same value as the source for 2000 random expressions (fuzz with
//   random variable values);
// - renameRefs / rewriteRefs work token by token (PE10 untouched when PE1 is renamed, texts in quotes untouched);
// - compiled evaluation allocates nothing: 10⁶ evaluations of a large BOOL / INT expression call resolve 0 times and
//   cause no garbage collection.
import { PerformanceObserver } from 'perf_hooks';
import * as X from '../src/simulation/prog-expr.js';
import { progCtx, lookup } from '../src/simulation/prog.js';
import { newItem } from '../src/equipment/catalog.js';

const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const J = x => JSON.stringify(x);
const pr = s => { try { return X.print(X.parse(s)); } catch (e) { return `ERR@${e.pos} ${e.msg}`; } };
const errOf = s => { try { X.parse(s); return null; } catch (e) { return e; } };

// a world-free resolver: BOOL a b c d, INT n m, REAL x y, plus mutable values
const V = { A: 0, B: 0, C: 0, D: 0, N: 0, M: 0, X: 0, Y: 0 };
const TY = { A: 'BOOL', B: 'BOOL', C: 'BOOL', D: 'BOOL', N: 'INT', M: 'INT', X: 'REAL', Y: 'REAL' };
let resolveCalls = 0;
const res = name => { resolveCalls++; const k = name.toUpperCase(); return TY[k] ? { type: TY[k], read: () => V[k] } : null; };
const ev = (s, vals = {}) => { Object.assign(V, { A: 0, B: 0, C: 0, D: 0, N: 0, M: 0, X: 0, Y: 0 }, vals); const a = X.parse(s); X.typeOf(a, res); return X.compile(a, res)(null); };
const typeErr = s => { try { X.typeOf(X.parse(s), res); return null; } catch (e) { return e; } };

// ======== grammar, precedence, aliases
{
  ok(ev('a OR b AND c', { A: 1 }) === 1 && ev('a OR b AND c', { B: 1 }) === 0 && pr('a OR b AND c') === 'a OR b AND c' && pr('(a OR b) AND c') === '(a OR b) AND c',
    'AND binds tighter than OR: a OR b AND c = a OR (b AND c); the parentheses that matter are kept');
  ok(ev('NOT a AND b', { A: 0, B: 1 }) === 1 && ev('NOT a AND b', { A: 1, B: 1 }) === 0 && ev('NOT (a AND b)', { A: 1, B: 0 }) === 1, 'NOT binds tighter than AND: NOT a AND b = (NOT a) AND b');
  ok(ev('1 + 2 * 3 > 6') === 1 && ev('(1 + 2) * 3 > 9') === 0 && ev('1 + 2 * 3 = 7') === 1, '1 + 2 * 3 > 6 is TRUE (* before +, arithmetic before comparison)');
  ok(ev('a XOR b OR c', { A: 1, B: 0, C: 1 }) === 0 && ev('(a XOR b) OR c', { A: 1, B: 0, C: 1 }) === 1 && ev('a XOR b OR c', { A: 0, B: 0, C: 1 }) === 1 && pr('(a XOR b) OR c') === '(a XOR b) OR c',
    'XOR is the lowest: a XOR b OR c = a XOR (b OR c)');
  ok(pr('a && b || !c') === 'a AND b OR NOT c' && pr('a & b') === 'a AND b' && pr('x == 1') === 'x = 1' && pr('x != 1') === 'x <> 1',
    'aliases && || ! & == != print as AND OR NOT AND = <>');
  ok(pr('pe1.on and Not b or TRUE') === 'pe1.on AND NOT b OR TRUE' && ev('a and true', { A: 1 }) === 1 && ev('a AnD FaLsE', { A: 1 }) === 0, 'keywords are case-insensitive, names print as typed');
  ok(ev('x > 2 AND x < 5', { X: 3 }) === 1 && ev('x > 2 AND x < 5', { X: 6 }) === 0, 'two comparisons joined by AND');
  ok(ev('-x * 2 = -6', { X: 3 }) === 1 && ev('- -x = 3', { X: 3 }) === 1 && ev('10 - 4 - 3') === 3 && ev('10 - (4 - 3)') === 9 && ev('12 / 2 / 3') === 2, 'unary minus, left-associative - and /');
}

// ======== time literals
{
  const t = s => { const a = X.parse(s); return [a.v, X.typeOf(a, res), X.print(a)]; };
  ok(J(t('200ms')) === J([0.2, 'REAL', '200ms']) && J(t('1.5s')) === J([1.5, 'REAL', '1.5s']) && J(t('T#2s')) === J([2, 'REAL', '2s']) && J(t('t#250MS')) === J([0.25, 'REAL', '250ms']),
    'time literals: 200ms → 0.2 s, 1.5s, T#2s, t#250MS (REAL seconds, canonical 200ms / 2s)');
  ok(ev('x >= 200ms', { X: 0.2 }) === 1 && ev('x < T#1s', { X: 0.999 }) === 1, 'a time compares with a REAL in seconds');
  const e = errOf('3abc');
  ok(e && e.pos === 0 && /not a number/.test(e.msg) && errOf('T#2') && /T#2s/.test(errOf('T#2').msg), 'a bad number / time is an error at its column (3abc, T#2)');
}

// ======== BOOL compared with = TRUE, types
{
  ok(ev('a = TRUE', { A: 1 }) === 1 && ev('a = FALSE', { A: 1 }) === 0 && ev('a <> b', { A: 1, B: 0 }) === 1, 'BOOL = TRUE / = FALSE / BOOL <> BOOL');
  const e1 = typeErr('a + 1');
  ok(e1 && e1.pos === 0 && e1.msg === 'a is BOOL: use AND / OR, or compare it with = TRUE', 'BOOL in + : "a is BOOL: use AND / OR, or compare it with = TRUE" at col 0 · ' + (e1 && e1.msg));
  const e2 = typeErr('b AND x');
  ok(e2 && e2.pos === 6 && e2.msg === 'x is a number: compare it (x > 50)', 'a number in AND: "x is a number: compare it (x > 50)" at the number\'s column · ' + (e2 && `${e2.pos} ${e2.msg}`));
  const e3 = typeErr('x < a');
  ok(e3 && e3.pos === 4 && /a is BOOL/.test(e3.msg), 'BOOL in < is refused at its column');
  const e4 = typeErr('a = 1');
  ok(e4 && /compares a BOOL with a number/.test(e4.msg), 'BOOL = number is refused');
  ok(X.typeOf(X.parse('n + m'), res) === 'INT' && X.typeOf(X.parse('n + x'), res) === 'REAL' && X.typeOf(X.parse('MIN(n, m)'), res) === 'INT' && X.typeOf(X.parse('ABS(x)'), res) === 'REAL' && X.typeOf(X.parse('n > 1'), res) === 'BOOL',
    'types: INT + INT INT, INT + REAL REAL, MIN of INTs INT, ABS REAL, a comparison BOOL');
  const e5 = typeErr('RE(x)');
  ok(e5 && /RE takes a BOOL/.test(e5.msg), 'RE of a number is refused');
  ok(/unknown name/.test((typeErr('zz AND a') || {}).msg || '') && typeErr('zz AND a').pos === 0, 'an unknown name with no resolver message: "unknown name zz" at col 0');
}

// ======== syntax errors with columns
{
  const E = (s, pos, re) => { const e = errOf(s); return !!e && X.isExprError(e) && e.pos === pos && re.test(e.msg); };
  ok(E('a AND', 5, /^expected a value after AND$/) && E('PE1.ON AND ', 11, /^expected a value after AND$/), '"expected a value after AND" at the end (col 5 / 11)');
  ok(E('(a OR b', 7, /^missing \)$/) && E('MIN(1, 2', 8, /missing \) to close the \( at col 4/), '"missing )" at the end; MIN( names the ( column');
  ok(E(')', 0, /expected a value/) && E('a)', 1, /a \) with no \( before it/), 'a stray ) is an error at its column');
  ok(E('a b', 2, /expected AND, OR or an operator before b/) && E('a := 1', 2, /does not assign/), 'two values with nothing between, := in a condition');
  ok(E('a = b = c', 6, /use AND between two comparisons/) && E('', 0, /empty/) && E('"txt"', 0, /text in quotes/), 'chained comparisons, an empty expression, a text in quotes');
  ok(E('a.b.c.d', 0, /at most three parts/) && E('RE(5)', 3, /RE takes a signal/) && E('ABS 1', 4, /ABS needs \(/), 'four-part names, RE(5), ABS without (');
  ok(E('a # b', 2, /unexpected character #/), 'an unknown character');
}

// ======== messages of names, through prog.js lookup (the app's resolver)
{
  const mk = (type, id, p = {}) => { const it = newItem(type, { p }); it.id = id; it.name = id; return it; };
  const items = [mk('conveyor', 'cv'), mk('sensor', 'pe', { kind: 'diffuse' }), mk('aircyl', 'cy')];
  const ctx = progCtx({ v: 1, auto: true, tags: {}, addr: {}, addrStyle: 'siemens', vars: [], charts: [] }, items);
  const R = n => lookup(ctx, null, n);
  const tErr = s => { try { X.typeOf(X.parse(s), R); return null; } catch (e) { return e; } };
  const e1 = tErr('PE9.ON'), e2 = tErr('PE1.OFF'), e3 = tErr('CYL1.POS AND PE1.ON');
  ok(e1 && e1.msg === 'unknown tag PE9 (the I/O Tags tab lists the tags)' && e1.pos === 0, '"unknown tag PE9 (the I/O Tags tab lists the tags)" · ' + (e1 && e1.msg));
  ok(e2 && e2.msg === 'PE1 has no signal OFF (signals: ON, NG, OK, COUNT)', '"PE1 has no signal OFF (signals: ON, NG, OK, COUNT)" · ' + (e2 && e2.msg));
  ok(e3 && e3.msg === 'CYL1.POS is a number: compare it (CYL1.POS > 50)' && e3.pos === 0, '"CYL1.POS is a number: compare it (CYL1.POS > 50)" · ' + (e3 && e3.msg));
  ok(X.typeOf(X.parse('cyl1.at_ext AND pe1.on AND CV1.SPEED > 100 AND NOT op.stop AND sys.t > 2s'), R) === 'BOOL', 'names are case-insensitive (cyl1.at_ext, op.stop, sys.t)');
}

// ======== evaluation: RE / FE over scans, ABS / MIN / MAX, /0, NaN
{
  const edges = new Map(), re = X.compile(X.parse('RE(a)'), res, edges), fe = X.compile(X.parse('FE(a)'), res, edges);
  const seq = [0, 1, 1, 0, 0, 1, 0], R = [], F = [];
  for (const v of seq) { V.A = v; R.push(re(null)); F.push(fe(null)); for (const e of edges.values()) e.prev = e.read(null) ? 1 : 0; }
  ok(J(R) === J([0, 1, 0, 0, 0, 1, 0]) && J(F) === J([0, 0, 0, 1, 0, 0, 1]) && edges.size === 1, 'RE / FE over 7 scans (0 1 1 0 0 1 0): rising 0 1 0 0 0 1 0, falling 0 0 0 1 0 0 1; RE and FE of a share one edge memory');
  V.A = 1; const e2 = new Map(), re2 = X.compile(X.parse('RE(a)'), res, e2);
  ok(re2(null) === 1, 'RE of a signal already TRUE at the first scan is a rising edge (previous value 0, IEC R_TRIG)');
  ok(ev('ABS(x) = 2.5', { X: -2.5 }) === 1 && ev('MIN(x, y) = -1', { X: 3, Y: -1 }) === 1 && ev('MAX(n, 7) = 7', { N: 4 }) === 1 && ev('MAX(MIN(x, 10), 0) = 10', { X: 50 }) === 1, 'ABS / MIN / MAX (nested)');
  ok(ev('x / 0') === 0 && ev('n / m', { N: 5, M: 0 }) === 0 && ev('7 / 2') === 3 && ev('7.0 / 2') === 3.5 && ev('-7 / 2') === -3, 'division by 0 gives 0; INT / INT truncates toward 0; REAL / INT is REAL');
  ok(ev('x > 1', { X: NaN }) === 0 && ev('x < 1', { X: NaN }) === 0 && ev('x = x', { X: NaN }) === 0 && ev('x <> 1', { X: NaN }) === 0 && ev('x >= 0 OR x <= 0', { X: NaN }) === 0, 'NaN in a comparison is FALSE (> < = <> >= <=)');
  ok(ev('NOT (x > 1)', { X: NaN }) === 1, 'NOT of a NaN comparison is TRUE (the comparison is FALSE)');
}

// ======== canonical print: idempotent, same value (fuzz)
{
  let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pick = a => a[Math.floor(rnd() * a.length)];
  const bools = ['a', 'b', 'c', 'D', 'TRUE', 'FALSE'], nums = ['n', 'm', 'x', 'y', '0', '2', '3.5', '200ms', 'T#1s'];
  const numE = d => d <= 0 || rnd() < 0.3 ? pick(nums) : rnd() < 0.2 ? `-${numE(d - 1)}` : rnd() < 0.15 ? `ABS(${numE(d - 1)})` : rnd() < 0.15 ? `${pick(['MIN', 'MAX'])}(${numE(d - 1)}, ${numE(d - 1)})` : rnd() < 0.4 ? `(${numE(d - 1)} ${pick(['+', '-', '*', '/'])} ${numE(d - 1)})` : `${numE(d - 1)} ${pick(['+', '-', '*', '/'])} ${numE(d - 1)}`;
  const boolE = d => d <= 0 || rnd() < 0.25 ? (rnd() < 0.5 ? pick(bools) : `${numE(1)} ${pick(['<', '<=', '>', '>=', '=', '<>'])} ${numE(1)}`)
    : rnd() < 0.2 ? `NOT ${rnd() < 0.5 ? `(${boolE(d - 1)})` : pick(bools)}` : rnd() < 0.35 ? `(${boolE(d - 1)} ${pick(['AND', 'OR', 'XOR', '&&', '||', '=', '<>'])} ${boolE(d - 1)})` : `${boolE(d - 1)} ${pick(['AND', 'OR', 'XOR'])} ${boolE(d - 1)}`;
  const bad = []; let n = 0;
  for (let k = 0; k < 2000; k++) {
    const src = boolE(4); let a;
    try { a = X.parse(src); X.typeOf(a, res); } catch (e) { continue; } // a generated chained comparison: skip
    n++;
    const p1 = X.print(a), a2 = X.parse(p1), p2 = X.print(a2);
    if (p1 !== p2) { bad.push(`not idempotent: ${src} → ${p1} → ${p2}`); continue; }
    for (let r = 0; r < 4; r++) {
      const vals = { A: rnd() < 0.5 ? 1 : 0, B: rnd() < 0.5 ? 1 : 0, C: rnd() < 0.5 ? 1 : 0, D: rnd() < 0.5 ? 1 : 0, N: Math.floor(rnd() * 7) - 3, M: Math.floor(rnd() * 7) - 3, X: Math.round(rnd() * 80 - 40) / 8, Y: Math.round(rnd() * 80 - 40) / 8 };
      const v1 = ev(src, vals), v2 = ev(p1, vals);
      if (v1 !== v2) { bad.push(`${src} = ${v1} but ${p1} = ${v2} at ${J(vals)}`); break; }
    }
  }
  ok(n > 1500 && !bad.length, `print(parse(x)) is idempotent and evaluates as x for ${n} random expressions with random values · ` + bad.slice(0, 3).join(' | '));
  ok(X.canon('  pe1.on   and(b)  ') === 'pe1.on AND b' && X.canon('a AND') === 'a AND', 'canon: canonical text, or the source trimmed when it does not parse');
}

// ======== token-level rewriting
{
  const r = X.renameRefs('PE1.ON AND PE10.ON OR pe1.COUNT > 2 AND NOT PE1X.ON', (f, dot) => (f === 'PE1' && dot ? 'PE7' : null));
  ok(r.text === 'PE7.ON AND PE10.ON OR PE7.COUNT > 2 AND NOT PE1X.ON' && r.n === 2, 'renameRefs PE1 → PE7: PE10 and PE1X untouched, pe1.COUNT renamed (case-insensitive), count 2 · ' + r.text);
  const r2 = X.renameRefs('SEQ1.S2.X AND CV1.RUN', (f, dot) => (f === 'CV1' ? 'CONV' : null));
  ok(r2.text === 'SEQ1.S2.X AND CONV.RUN' && X.renameRefs('a AND', () => 'z').text === 'z AND', 'renameRefs leaves other names; a source that does not parse is still rewritten token by token');
  const r3 = X.rewriteRefs('S3.X AND SEQ1.S3.T > 2 AND S30.X', p => (p.length === 2 && p[0].toUpperCase() === 'S3' ? ['S1', p[1]] : p.length === 3 && p[1].toUpperCase() === 'S3' ? [p[0], 'S1', p[2]] : null));
  ok(r3.text === 'S1.X AND SEQ1.S1.T > 2 AND S30.X' && r3.n === 2, 'rewriteRefs renumbers S3 → S1 in S3.X and SEQ1.S3.T, S30.X untouched · ' + r3.text);
  ok(X.renameRefs('PE1.ON "PE1.ON"', () => 'Q').text === 'Q.ON "PE1.ON"', 'a text in quotes is never rewritten');
  const refs = X.refsOf(X.parse('RE(PE1.ON) AND CV1.RUN OR SEQ2.S1.X'));
  ok(J(refs) === J([{ text: 'PE1.ON', pos: 3, edge: 'RE' }, { text: 'CV1.RUN', pos: 15 }, { text: 'SEQ2.S1.X', pos: 26 }]), 'refsOf: names in source order with columns, edge refs marked · ' + J(refs));
  const t = X.tokenize('PE1.ON>=2');
  ok(J(t.map(x => [x.k, x.v, x.pos])) === J([['id', 'PE1', 0], ['op', '.', 3], ['id', 'ON', 4], ['op', '>=', 6], ['num', 2, 8]]), 'tokenize: kinds, values, columns');
  ok(X.tokenize('PE1.OR')[2].k === 'id' && X.tokenize('PE1 OR')[1].k === 'kw', 'a keyword after a dot is a signal name (PE1.OR), else a keyword');
}

// ======== compiled evaluation allocates nothing: no garbage collection at all during 10⁶ evaluations of a BOOL / INT
// expression (a closure, array, object or string made per evaluation would fill the young generation many times);
// REAL results are boxed numbers in JavaScript (V8 HeapNumbers), which the spec does not count: reported only.
{
  const tick = () => new Promise(r => setTimeout(r, 30));
  let gcs = 0; const obs = new PerformanceObserver(l => { gcs += l.getEntries().length; }); obs.observe({ entryTypes: ['gc'] });
  const run = async (src, n) => {
    const ast = X.parse(src); X.typeOf(ast, res); const edges = new Map(), fn = X.compile(ast, res, edges), E = [...edges.values()];
    const loop = m => { let z = 0; for (let k = 0; k < m; k++) { V.N = k % 7; V.M = k % 3; V.X = k % 5; V.A = k & 1; V.B = (k >> 1) & 1; V.C = (k >> 2) & 1; V.D = (k >> 3) & 1; z += fn(null); for (let j = 0; j < E.length; j++) E[j].prev = E[j].read(null); } return z; };
    loop(20000); await tick(); resolveCalls = 0; gcs = 0;
    const z = loop(n); await tick();
    return { gcs, z, calls: resolveCalls };
  };
  const a = await run('RE(a) OR (n + 2 * m > MIN(n, 3) AND NOT b) XOR ABS(n - m) / 2 <= MAX(m, 1) AND c = TRUE OR n <> 5 AND FE(d)', 1000000);
  ok(a.gcs === 0 && a.calls === 0, `10⁶ evaluations of a 20-term BOOL / INT compiled expression: ${a.gcs} garbage collections, resolve called ${a.calls} times (nothing allocated) · ${a.z}`);
  const b = await run('x / 3 > 0.5 AND ABS(x - 1.5) < 2', 1000000);
  console.log(`info: 10⁶ evaluations of a REAL expression: ${b.gcs} young-generation collections (boxed REAL results)`);
  obs.disconnect();
}
