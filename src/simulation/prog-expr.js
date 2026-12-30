// The expression language of Program sequences (round 10): transition conditions (BOOL) and SET values. Pure (no
// THREE, no DOM), so Node tests and the API use it as the app does.
//
//   expr  := xor                                      precedence, highest first:
//   xor   := or  ( XOR or )*                            NOT  >  * /  >  + -  >  compare  >  AND  >  OR  >  XOR
//   or    := and ( (OR | '||') and )*
//   and   := cmp ( (AND | '&&' | '&') cmp )*
//   cmp   := sum ( ('=' | '==' | '<>' | '!=' | '<' | '<=' | '>' | '>=') sum )?
//   sum   := prod ( ('+' | '-') prod )*
//   prod  := unary ( ('*' | '/') unary )*
//   unary := (NOT | '!') unary | '-' unary | atom
//   atom  := number | time | TRUE | FALSE | ref | call | '(' expr ')'
//   time  := number ('ms' | 's') | 'T#' number ('ms' | 's')        → REAL seconds (200ms = 0.2)
//   ref   := IDENT ( '.' IDENT ( '.' IDENT )? )?                    PE1.ON, nParts, S3.X, SEQ2.S3.T, OP.START, SYS.T
//   call  := (RE | FE) '(' ref ')' | ABS '(' expr ')' | (MIN | MAX) '(' expr ',' expr ')'
//
// Keywords and names are case-insensitive. Values are numbers inside the engine (BOOL is 0 / 1). Types: BOOL, INT,
// REAL. Errors are thrown as { pos, msg } (pos: 0-based column in the source).
// compile() builds closures once; evaluating them allocates nothing (no arrays, no objects, no strings).

export const KEYWORDS = ['TRUE', 'FALSE', 'AND', 'OR', 'XOR', 'NOT', 'RE', 'FE', 'ABS', 'MIN', 'MAX'];
const KW = new Set(KEYWORDS);
const FUN = new Set(['RE', 'FE', 'ABS', 'MIN', 'MAX']);
const OPS = ['<>', '<=', '>=', '==', '!=', '&&', '||', ':=', '(', ')', ',', '.', '+', '-', '*', '/', '=', '<', '>', '&', '!'];
const err = (pos, msg) => { const e = new Error(msg); e.pos = pos; e.msg = msg; return e; };
export const isExprError = e => e && typeof e.pos === 'number' && typeof e.msg === 'string';

// ---- tokens: { k: 'num' | 'id' | 'op' | 'kw' | 'str', v, pos, end, time? } (num: v a number; a time literal has
// time: 'ms' | 's' and v in seconds; kw: v upper case; id: v as typed)
export function tokenize(src) {
  const s = String(src == null ? '' : src), out = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i++; continue; }
    const pos = i;
    // T#2s, t#200ms: an IEC time literal
    if ((c === 'T' || c === 't') && s[i + 1] === '#') {
      const m = /^(\d+(?:\.\d+)?)(ms|s)(?![A-Za-z0-9_])/i.exec(s.slice(i + 2));
      if (!m) throw err(pos, 'a time is written T#2s or T#200ms');
      const u = m[2].toLowerCase(); i += 2 + m[0].length;
      out.push({ k: 'num', v: u === 'ms' ? +m[1] / 1000 : +m[1], time: u, pos, end: i }); continue;
    }
    if (c >= '0' && c <= '9' || (c === '.' && s[i + 1] >= '0' && s[i + 1] <= '9')) {
      const m = /^(\d*\.?\d+|\d+\.)([A-Za-z_][A-Za-z0-9_]*)?/.exec(s.slice(i));
      const tail = m[2] ? m[2].toLowerCase() : '';
      if (tail && tail !== 'ms' && tail !== 's') throw err(pos, `${m[0]} is not a number (a time is written 200ms or 1.5s)`);
      i += m[0].length;
      const v = +m[1];
      out.push(tail ? { k: 'num', v: tail === 'ms' ? v / 1000 : v, time: tail, pos, end: i } : { k: 'num', v, int: /^\d+$/.test(m[1]), pos, end: i });
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i)); i += m[0].length;
      const up = m[0].toUpperCase();
      // a keyword only where it is not a signal's part (PE1.OR would be a signal called OR)
      const prev = out[out.length - 1], afterDot = prev && prev.k === 'op' && prev.v === '.';
      out.push(KW.has(up) && !afterDot ? { k: 'kw', v: up, pos, end: i } : { k: 'id', v: m[0], pos, end: i });
      continue;
    }
    if (c === '"') {
      let j = i + 1, v = '';
      for (; j < s.length && s[j] !== '"'; j++) { if (s[j] === '\\' && j + 1 < s.length) j++; v += s[j]; }
      if (j >= s.length) throw err(pos, 'missing " at the end of the text');
      i = j + 1; out.push({ k: 'str', v, pos, end: i }); continue;
    }
    const op = OPS.find(o => s.startsWith(o, i));
    if (!op) throw err(pos, `unexpected character ${c}`);
    i += op.length; out.push({ k: 'op', v: op, pos, end: i });
  }
  return out;
}

// ---- AST
//   { t: 'num', v, int?, time? }  { t: 'bool', v: 0 | 1 }  { t: 'ref', name, parts: [..], pos, end }
//   { t: 'not', a }  { t: 'neg', a }  { t: 'bin', op, a, b }  { t: 'call', f, args }      (every node has pos)
// bin ops (canonical): XOR OR AND = <> < <= > >= + - * /
const ALIAS = { '||': 'OR', '&&': 'AND', '&': 'AND', '==': '=', '!=': '<>' };
const CMP = new Set(['=', '<>', '<', '<=', '>', '>=']);
const PREC = { XOR: 1, OR: 2, AND: 3, '=': 4, '<>': 4, '<': 4, '<=': 4, '>': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6 };

export function parse(src) {
  const toks = tokenize(src), s = String(src == null ? '' : src);
  let k = 0;
  const peek = () => toks[k];
  const is = (kind, v) => { const t = toks[k]; return t && t.k === kind && (v === undefined || t.v === v); };
  const opIs = (...vs) => { const t = toks[k]; return t && ((t.k === 'op' && vs.includes(t.v)) || (t.k === 'kw' && vs.includes(t.v))); };
  const here = () => toks[k] ? toks[k].pos : s.length;
  const what = t => t.k === 'num' ? String(s.slice(t.pos, t.end)) : t.k === 'str' ? 'a text in quotes' : t.v;
  // the next token must start a value
  const starts = t => t.k === 'num' || t.k === 'id' || (t.k === 'kw' && !['AND', 'OR', 'XOR'].includes(t.v)) || (t.k === 'op' && ['(', '-', '!'].includes(t.v));
  const value = after => {
    const t = peek();
    if (!t) throw err(s.length, after ? `expected a value after ${after}` : 'the expression is empty');
    if (!starts(t)) throw err(t.pos, after ? `expected a value after ${after}` : `expected a value, not ${what(t)}`);
  };
  const bin = (op, a, b, pos) => ({ t: 'bin', op, a, b, pos });
  function lvl(next, ops, single) {
    return () => {
      let a = next();
      while (opIs(...ops)) {
        const t = toks[k++], op = ALIAS[t.v] || t.v;
        value(t.v);
        a = bin(op, a, next(), t.pos);
        if (single) { if (opIs(...ops)) throw err(here(), `use AND between two comparisons (${what(peek())} after a comparison)`); break; }
      }
      return a;
    };
  }
  let expr;
  const atom = () => {
    const t = peek();
    if (!t) throw err(s.length, 'expected a value');
    if (t.k === 'num') { k++; return t.time ? { t: 'num', v: t.v, time: t.time, pos: t.pos } : { t: 'num', v: t.v, int: !!t.int, pos: t.pos }; }
    if (t.k === 'kw' && (t.v === 'TRUE' || t.v === 'FALSE')) { k++; return { t: 'bool', v: t.v === 'TRUE' ? 1 : 0, pos: t.pos }; }
    if (t.k === 'kw' && FUN.has(t.v)) {
      k++;
      if (!is('op', '(')) throw err(here(), `${t.v} needs ( after it: ${t.v === 'RE' || t.v === 'FE' ? `${t.v}(PE1.ON)` : t.v === 'ABS' ? 'ABS(x)' : `${t.v}(a, b)`}`);
      const open = toks[k++], args = [];
      if (t.v === 'RE' || t.v === 'FE') {
        if (!is('id')) throw err(here(), `${t.v} takes a signal or a flag: ${t.v}(PE1.ON)`);
        args.push(ref());
      } else {
        value(`${t.v}(`); args.push(expr());
        if (t.v !== 'ABS') { if (!is('op', ',')) throw err(here(), `${t.v} takes two values: ${t.v}(a, b)`); k++; value(','); args.push(expr()); }
      }
      if (!is('op', ')')) throw err(toks[k] ? toks[k].pos : s.length, `missing ) to close the ( at col ${open.pos + 1}`);
      k++;
      return { t: 'call', f: t.v, args, pos: t.pos };
    }
    if (t.k === 'id') return ref();
    if (t.k === 'op' && t.v === '(') {
      k++; value('(');
      const e = expr();
      if (!is('op', ')')) throw err(toks[k] ? toks[k].pos : s.length, toks[k] ? `missing ) before ${what(toks[k])}` : 'missing )');
      k++; return e;
    }
    if (t.k === 'str') throw err(t.pos, 'a text in quotes is not a value here');
    throw err(t.pos, `expected a value, not ${what(t)}`);
  };
  const ref = () => {
    const t = toks[k++], parts = [t.v]; let end = t.end;
    while (is('op', '.') && parts.length < 4) {
      const d = toks[k++];
      if (!is('id')) throw err(toks[k] ? toks[k].pos : d.end, `expected a signal name after ${parts.join('.')}.`);
      const n = toks[k++]; parts.push(n.v); end = n.end;
    }
    if (parts.length > 3) throw err(t.pos, `${parts.join('.')}: a name has at most three parts (SEQ2.S3.X)`);
    return { t: 'ref', name: parts.join('.'), parts, pos: t.pos, end };
  };
  const unary = () => {
    const t = peek();
    if (t && ((t.k === 'kw' && t.v === 'NOT') || (t.k === 'op' && t.v === '!'))) { k++; value(t.v === '!' ? '!' : 'NOT'); return { t: 'not', a: unary(), pos: t.pos }; }
    if (t && t.k === 'op' && t.v === '-') { k++; value('-'); return { t: 'neg', a: unary(), pos: t.pos }; }
    return atom();
  };
  const prod = lvl(unary, ['*', '/']), sum = lvl(prod, ['+', '-']), cmp = lvl(sum, ['=', '==', '<>', '!=', '<', '<=', '>', '>='], true);
  const and = lvl(cmp, ['AND', '&&', '&']), or = lvl(and, ['OR', '||']), xor = lvl(or, ['XOR']);
  expr = xor;
  value(null);
  const ast = expr();
  if (k < toks.length) {
    const t = toks[k];
    if (t.k === 'op' && t.v === ')') throw err(t.pos, 'a ) with no ( before it');
    if (t.k === 'op' && t.v === ':=') throw err(t.pos, 'a condition compares with =, it does not assign (:=)');
    throw err(t.pos, `expected AND, OR or an operator before ${what(t)}`);
  }
  return ast;
}

// ---- canonical text: upper-case keywords, single spaces, the fewest parentheses that keep the tree
const numText = n => n.time ? (n.time === 'ms' ? `${+(n.v * 1000).toFixed(6)}ms` : `${+n.v.toFixed(9)}s`) : (n.int || !Number.isInteger(n.v) ? String(n.v) : n.v + '.0');
export function print(n) {
  const p = (x, min) => { const s = print(x); return x.t === 'bin' && PREC[x.op] < min ? `(${s})` : s; };
  switch (n.t) {
    case 'num': return numText(n);
    case 'bool': return n.v ? 'TRUE' : 'FALSE';
    case 'ref': return n.name;
    case 'not': return 'NOT ' + p(n.a, 7);
    case 'neg': { const s = p(n.a, 7); return '-' + (s[0] === '-' ? ' ' : '') + s; }
    case 'call': return `${n.f}(${n.args.map(print).join(', ')})`;
    case 'bin': {
      const q = PREC[n.op], cmp = CMP.has(n.op);
      // left-associative: a child at the same level on the left needs none, on the right it does; a comparison is
      // never chained, so a comparison inside a comparison keeps its parentheses on both sides
      const a = p(n.a, cmp ? q + 1 : q), b = p(n.b, q + 1);
      return `${a} ${n.op} ${b}`;
    }
    default: return '';
  }
}
// The canonical text of a source, or the source trimmed when it does not parse.
export function canon(src) { try { return print(parse(src)); } catch (e) { return String(src == null ? '' : src).trim(); } }

// Every name an expression reads: [{ text, pos, edge? }] in source order (edge: inside RE / FE).
export function refsOf(ast) {
  const out = [];
  const walk = (n, edge) => {
    if (!n) return;
    if (n.t === 'ref') out.push(edge ? { text: n.name, pos: n.pos, edge } : { text: n.name, pos: n.pos });
    else if (n.t === 'call') n.args.forEach(a => walk(a, n.f === 'RE' || n.f === 'FE' ? n.f : null));
    else { walk(n.a); walk(n.b); }
  };
  walk(ast, null);
  return out;
}

// Rewrite the first part of names, token by token (never by string search, so PE10 stays when PE1 is renamed and
// a text in quotes is untouched): fn(firstPartUpper, hasDot) → the new first part, or null to keep it.
// Returns { text, n } (n: names rewritten). A source that does not tokenize is returned as it is.
export function renameRefs(src, fn) {
  const s = String(src == null ? '' : src);
  let toks; try { toks = tokenize(s); } catch (e) { return { text: s, n: 0 }; }
  let out = '', at = 0, n = 0;
  toks.forEach((t, i) => {
    if (t.k !== 'id') return;
    const prev = toks[i - 1]; if (prev && prev.k === 'op' && prev.v === '.') return; // not the first part
    const next = toks[i + 1], dot = !!(next && next.k === 'op' && next.v === '.');
    const nv = fn(t.v.toUpperCase(), dot);
    if (nv == null || nv === t.v) return;
    out += s.slice(at, t.pos) + nv; at = t.end; n++;
  });
  return { text: out + s.slice(at), n };
}

// Rewrite whole names, token by token: fn(parts as typed) → the new parts (an array), or null to keep the name.
// Returns { text, n }. Used to renumber steps (S3.X, SEQ1.S3.T) and rename variables. A source that does not
// tokenize is returned as it is.
export function rewriteRefs(src, fn) {
  const s = String(src == null ? '' : src);
  let toks; try { toks = tokenize(s); } catch (e) { return { text: s, n: 0 }; }
  let out = '', at = 0, n = 0;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.k !== 'id') continue;
    const prev = toks[i - 1]; if (prev && prev.k === 'op' && prev.v === '.') continue;
    const parts = [t.v]; let j = i, end = t.end;
    while (toks[j + 1] && toks[j + 1].k === 'op' && toks[j + 1].v === '.' && toks[j + 2] && toks[j + 2].k === 'id') { parts.push(toks[j + 2].v); end = toks[j + 2].end; j += 2; }
    const np = fn(parts);
    i = j;
    if (!np || np.join('.') === parts.join('.')) continue;
    out += s.slice(at, t.pos) + np.join('.'); at = end; n++;
  }
  return { text: out + s.slice(at), n };
}

// The way the table writes an expression typed in any case (pe1.on and not pu1.busy → PE1.ON AND NOT PU1.BUSY):
// keywords and names upper case, a variable's name as it is declared (names are not case sensitive, so the meaning
// stays: varName(UPPER) → the declared name, or null). Only those tokens change: spaces, parentheses, numbers and
// texts in quotes stay as typed. A source that does not tokenize is returned trimmed.
export function normCase(src, varName) {
  const s = String(src == null ? '' : src).trim();
  let toks; try { toks = tokenize(s); } catch (e) { return s; }
  let out = '', at = 0;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.k === 'kw') { out += s.slice(at, t.pos) + t.v; at = t.end; continue; }
    if (t.k !== 'id') continue;
    const parts = [t.v]; let j = i, end = t.end;
    while (toks[j + 1] && toks[j + 1].k === 'op' && toks[j + 1].v === '.' && toks[j + 2] && toks[j + 2].k === 'id') { parts.push(toks[j + 2].v); end = toks[j + 2].end; j += 2; }
    const U = parts.join('.').toUpperCase(), v = parts.length === 1 && varName ? varName(U) : null;
    out += s.slice(at, t.pos) + (v || U); at = end; i = j;
  }
  return out + s.slice(at);
}

// ---- types. resolve(name, node) → { type: 'BOOL' | 'INT' | 'REAL', read: w => number } | { error: 'message' } | null
const num = t => t === 'INT' || t === 'REAL';
export function typeOf(n, resolve) {
  const res = r => {
    const x = resolve(r.name, r);
    if (!x) throw err(r.pos, `unknown name ${r.name}`);
    if (x.error) throw err(r.pos, x.error);
    return x.type;
  };
  const isBool = x => { const t = typeOf(x, resolve); if (t !== 'BOOL') throw err(x.pos, `${print(x)} is a number: compare it (${print(x)} > 50)`); return t; };
  const isNum = x => { const t = typeOf(x, resolve); if (!num(t)) throw err(x.pos, `${print(x)} is BOOL: use AND / OR, or compare it with = TRUE`); return t; };
  switch (n.t) {
    case 'num': return n.time || !n.int ? 'REAL' : 'INT';
    case 'bool': return 'BOOL';
    case 'ref': return res(n);
    case 'not': isBool(n.a); return 'BOOL';
    case 'neg': return isNum(n.a);
    case 'call':
      if (n.f === 'RE' || n.f === 'FE') { const t = res(n.args[0]); if (t !== 'BOOL') throw err(n.args[0].pos, `${n.f} takes a BOOL signal or flag; ${n.args[0].name} is a number`); return 'BOOL'; }
      if (n.f === 'ABS') return isNum(n.args[0]);
      { const a = isNum(n.args[0]), b = isNum(n.args[1]); return a === 'INT' && b === 'INT' ? 'INT' : 'REAL'; }
    case 'bin': {
      if (n.op === 'AND' || n.op === 'OR' || n.op === 'XOR') { isBool(n.a); isBool(n.b); return 'BOOL'; }
      if (n.op === '=' || n.op === '<>') {
        const a = typeOf(n.a, resolve), b = typeOf(n.b, resolve);
        if ((a === 'BOOL') !== (b === 'BOOL')) { const x = a === 'BOOL' ? n.b : n.a; throw err(x.pos, `${print(n.a)} ${n.op} ${print(n.b)} compares a BOOL with a number`); }
        return 'BOOL';
      }
      if (CMP.has(n.op)) { isNum(n.a); isNum(n.b); return 'BOOL'; }
      { const a = isNum(n.a), b = isNum(n.b); return a === 'INT' && b === 'INT' ? 'INT' : 'REAL'; }
    }
    default: throw err(n.pos || 0, 'not an expression');
  }
}

// ---- compile: fn(w) → number (BOOL 0 / 1). edges: a Map key → { read, prev } that RE / FE refs share (the engine
// sets prev = read(w) at the end of every scan); resolve as for typeOf. Call typeOf first: compile trusts the types.
export function compile(n, resolve, edges = new Map()) {
  const c = x => compile(x, resolve, edges);
  switch (n.t) {
    case 'num': { const v = n.v; return () => v; }
    case 'bool': { const v = n.v; return () => v; }
    case 'ref': { const x = resolve(n.name, n); if (!x || x.error) return () => 0; return x.read; }
    case 'not': { const a = c(n.a); return w => a(w) ? 0 : 1; }
    case 'neg': { const a = c(n.a); return w => -a(w); }
    case 'call': {
      if (n.f === 'RE' || n.f === 'FE') {
        const r = n.args[0], key = r.name.toUpperCase();
        let e = edges.get(key);
        if (!e) { const x = resolve(r.name, r); e = { read: x && !x.error ? x.read : () => 0, prev: 0 }; edges.set(key, e); }
        return n.f === 'RE' ? w => (e.read(w) && !e.prev ? 1 : 0) : w => (!e.read(w) && e.prev ? 1 : 0);
      }
      const a = c(n.args[0]);
      if (n.f === 'ABS') return w => Math.abs(a(w));
      const b = c(n.args[1]);
      return n.f === 'MIN' ? w => { const x = a(w), y = b(w); return x < y ? x : y; } : w => { const x = a(w), y = b(w); return x > y ? x : y; };
    }
    case 'bin': {
      const a = c(n.a), b = c(n.b);
      switch (n.op) {
        case 'AND': return w => (a(w) && b(w) ? 1 : 0);
        case 'OR': return w => (a(w) || b(w) ? 1 : 0);
        case 'XOR': return w => ((a(w) ? 1 : 0) !== (b(w) ? 1 : 0) ? 1 : 0);
        case '=': return w => (a(w) === b(w) ? 1 : 0);
        case '<>': return w => { const x = a(w), y = b(w); return x === x && y === y && x !== y ? 1 : 0; }; // NaN compares false
        case '<': return w => (a(w) < b(w) ? 1 : 0);
        case '<=': return w => (a(w) <= b(w) ? 1 : 0);
        case '>': return w => (a(w) > b(w) ? 1 : 0);
        case '>=': return w => (a(w) >= b(w) ? 1 : 0);
        case '+': return w => a(w) + b(w);
        case '-': return w => a(w) - b(w);
        case '*': return w => a(w) * b(w);
        case '/': {
          // division by 0 gives 0 (no NaN in the run); INT / INT truncates toward 0 (IEC)
          const ints = typeOf(n.a, resolve) === 'INT' && typeOf(n.b, resolve) === 'INT';
          return ints ? w => { const y = b(w); return y ? Math.trunc(a(w) / y) : 0; } : w => { const y = b(w); return y ? a(w) / y : 0; };
        }
        default: return () => 0;
      }
    }
    default: return () => 0;
  }
}
