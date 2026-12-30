// The Program as plain text (round 10, §7 of the spec): an IEC-like SFC text that the Text tab edits and that
// copy / paste, diff and AI agents read. Pure (no THREE, no DOM).
//
//   PROGRAM AUTO                                   AUTO | MANUAL (prog.auto)
//   VAR
//     nParts : INT := 0;          // parts moved onto the table      (the comment is the variable's description)
//   END_VAR
//   SEQUENCE SEQ1 "Infeed" FAULT STOP CYCLE S0       DISABLED | FAULT STOP|WARN | CYCLE <step>: optional
//     STEP S0 INITIAL "Wait for a part" TIMEOUT 3s
//       N CV1.RUN                                  N|S|R|P <sig>, D|L <sig>, <time>, SET <sig> := <expr>,
//                                                  INC|DEC <var>, LOG "<text>", ALARM "<text>"
//     TRANSITION T0 FROM S0 TO S1 DELAY 0.1s WHEN PE1.ON     (the id is optional)
//   END_SEQUENCE
//
// Comments run from // to the end of the line; keywords are case-insensitive; texts in double quotes (\" escapes).
// Tags and PLC addresses are not in the text: they belong to the components (the I/O Tags tab edits them).
import { EMPTY, chartId, fixProg } from './prog.js';
import { canon, parse } from './prog-expr.js';

const q = s => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
export const timeText = v => `${+(+v).toFixed(6)}s`;
const initText = v => v.type === 'BOOL' ? (v.init ? ' := TRUE' : '') : ` := ${v.type === 'REAL' && Number.isInteger(v.init) ? v.init.toFixed(1) : v.init}`;

// The program as canonical text: 2-space indent, transitions after their first FROM step, steps in list order.
export function progToText(prog) {
  const p = prog || EMPTY, L = [`PROGRAM ${p.auto === false ? 'MANUAL' : 'AUTO'}`];
  if (p.vars.length) {
    L.push('VAR');
    const decl = p.vars.map(v => `  ${v.name} : ${v.type}${initText(v)};`), w = Math.max(...decl.map(d => d.length));
    p.vars.forEach((v, i) => L.push(v.desc ? `${decl[i].padEnd(w)}  // ${v.desc}` : decl[i]));
    L.push('END_VAR');
  }
  for (const c of p.charts) { L.push(''); L.push(...chartLines(c)); }
  return L.join('\n') + '\n';
}
// One sequence as text (SEQUENCE ... END_SEQUENCE), as in the program's text.
export const chartToText = c => chartLines(c).join('\n') + '\n';
function chartLines(c) {
  const L = [];
  {
    const first = c.steps.find(s => s.init), dflt = first ? first.id : '';
    L.push(`SEQUENCE ${c.tag} ${q(c.name)}${c.on === false ? ' DISABLED' : ''}${c.fault === 'warn' ? ' FAULT WARN' : ''}${c.cycle && c.cycle !== dflt ? ` CYCLE ${c.cycle}` : ''}`);
    const ids = new Set(c.steps.map(s => s.id)), under = new Map(), rest = [];
    for (const t of c.trans) { if (t.from.length && ids.has(t.from[0])) { if (!under.has(t.from[0])) under.set(t.from[0], []); under.get(t.from[0]).push(t); } else rest.push(t); }
    const tr = t => `  TRANSITION ${t.id} FROM ${t.from.join(', ') || '?'} TO ${t.to.join(', ') || '?'}${t.delay > 0 ? ` DELAY ${timeText(t.delay)}` : ''} WHEN ${canon(t.cond)}`;
    for (const s of c.steps) {
      L.push(`  STEP ${s.id}${s.init ? ' INITIAL' : ''}${s.name ? ' ' + q(s.name) : ''}${s.timeout > 0 ? ` TIMEOUT ${timeText(s.timeout)}` : ''}`);
      for (const a of s.actions) L.push('    ' + actionText(a));
      for (const t of under.get(s.id) || []) L.push(tr(t));
    }
    for (const t of rest) L.push(tr(t));
    L.push('END_SEQUENCE');
  }
  return L;
}
// One action as a line of text (also the chip of the step table).
export function actionText(a) {
  if (a.q === 'LOG' || a.q === 'ALARM') return `${a.q} ${q(a.text || '')}`;
  if (a.q === 'D' || a.q === 'L') return `${a.q} ${a.sig}, ${timeText(a.t || 0)}`;
  if (a.q === 'SET') return `SET ${a.sig} := ${canon(a.expr)}`;
  return `${a.q} ${a.sig}`;
}

// ---- parsing
// a line without its comment: { code, comment } (// inside a text in quotes is not a comment)
function split(line) {
  let inStr = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inStr) { if (c === '\\') i++; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '/' && line[i + 1] === '/') return { code: line.slice(0, i), comment: line.slice(i + 2).trim() };
  }
  return { code: line, comment: '' };
}
// words, texts and , : ; := with their columns (0-based)
function lex(code) {
  const out = []; let i = 0;
  while (i < code.length) {
    const c = code[i];
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === '"') {
      let j = i + 1, v = '';
      for (; j < code.length && code[j] !== '"'; j++) { if (code[j] === '\\' && j + 1 < code.length) j++; v += code[j]; }
      if (j >= code.length) throw { col: i, msg: 'missing " at the end of the text' };
      out.push({ v, str: true, pos: i, end: j + 1 }); i = j + 1; continue;
    }
    if (code.startsWith(':=', i)) { out.push({ v: ':=', pos: i, end: i + 2 }); i += 2; continue; }
    if (',:;'.includes(c)) { out.push({ v: c, pos: i, end: i + 1 }); i++; continue; }
    let j = i; while (j < code.length && !' \t\r",:;'.includes(code[j])) j++;
    out.push({ v: code.slice(i, j), pos: i, end: j }); i = j;
  }
  return out;
}
const W = t => t && !t.str ? t.v.toUpperCase() : null;
function timeOf(t) {
  if (!t || t.str) return null;
  const m = /^(?:T#)?(\d*\.?\d+)(ms|s)$/i.exec(t.v); if (!m) return null;
  return m[2].toLowerCase() === 'ms' ? +m[1] / 1000 : +m[1];
}
const SIG_RE = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*){0,2}$/;

// Text → { prog, errors: [{ line, col, msg }] } (line, col 1-based). A sequence whose tag matches a chart of prevProg
// keeps that chart's id; tags, addresses and the address style come from prevProg. The program is built from what
// parses (errors aside); progProblems() then says what is wrong with what it names.
export function textToProg(text, prevProg) {
  const prev = prevProg || EMPTY, errors = [], lines = String(text == null ? '' : text).split('\n');
  const out = { v: 1, auto: true, tags: { ...(prev.tags || {}) }, addr: { ...(prev.addr || {}) }, addrStyle: prev.addrStyle || 'siemens', vars: [], charts: [] };
  const oldIds = new Map((prev.charts || []).map(c => [c.tag.toUpperCase(), c.id]));
  let mode = 'top', chart = null, step = null, sawProgram = false;
  const seenTags = new Set();
  lines.forEach((raw, li) => {
    const line = li + 1, E = (col, msg) => errors.push({ line, col: col + 1, msg });
    let code, comment, toks;
    try { ({ code, comment } = split(raw)); toks = lex(code); } catch (e) { E(e.col || 0, e.msg); return; }
    if (!toks.length) return;
    const k0 = W(toks[0]);
    try {
      if (mode === 'var') {
        if (k0 === 'END_VAR') { mode = 'top'; return; }
        // name : TYPE [:= value] [;]
        const [n, colon, ty] = toks;
        if (!n || n.str || !/^[A-Za-z][A-Za-z0-9_]{0,23}$/.test(n.v)) throw { col: n.pos, msg: `a variable is declared name : BOOL | INT | REAL [:= value]; (${n.v} is not a name: a letter, then letters, digits or _ , up to 24)` };
        if (!colon || colon.v !== ':') throw { col: colon ? colon.pos : code.length, msg: `expected : after ${n.v} (name : INT := 0;)` };
        const T = W(ty); if (!['BOOL', 'INT', 'REAL'].includes(T)) throw { col: ty ? ty.pos : code.length, msg: 'the type is BOOL, INT or REAL' };
        let k = 3, init = T === 'BOOL' ? false : 0;
        if (toks[k] && toks[k].v === ':=') {
          const v = toks[k + 1], V = W(v);
          if (!v) throw { col: toks[k].end, msg: 'expected a value after :=' };
          if (T === 'BOOL') { if (V !== 'TRUE' && V !== 'FALSE') throw { col: v.pos, msg: 'a BOOL starts TRUE or FALSE' }; init = V === 'TRUE'; }
          else { if (!/^-?\d*\.?\d+$/.test(v.v)) throw { col: v.pos, msg: `${v.v} is not a number` }; init = T === 'INT' ? Math.trunc(+v.v) : +v.v; }
          k += 2;
        }
        if (toks[k] && toks[k].v === ';') k++;
        if (toks[k]) throw { col: toks[k].pos, msg: `unexpected ${toks[k].v} after the declaration of ${n.v}` };
        if (out.vars.some(x => x.name.toUpperCase() === n.v.toUpperCase())) throw { col: n.pos, msg: `duplicate variable ${n.v}` };
        out.vars.push({ name: n.v, type: T, init, desc: comment.slice(0, 120) });
        return;
      }
      if (k0 === 'PROGRAM') {
        if (sawProgram || mode !== 'top') throw { col: toks[0].pos, msg: 'PROGRAM comes once, at the top' };
        sawProgram = true; const m = W(toks[1]);
        if (m && m !== 'AUTO' && m !== 'MANUAL') throw { col: toks[1].pos, msg: 'PROGRAM AUTO (starts with the simulation) or PROGRAM MANUAL (waits for Start)' };
        out.auto = m !== 'MANUAL'; if (toks[2]) throw { col: toks[2].pos, msg: `unexpected ${toks[2].v}` };
        return;
      }
      if (k0 === 'VAR') { if (mode !== 'top') throw { col: toks[0].pos, msg: 'VAR ... END_VAR goes outside the sequences' }; mode = 'var'; return; }
      if (k0 === 'END_VAR') throw { col: toks[0].pos, msg: 'END_VAR without VAR' };
      if (k0 === 'SEQUENCE') {
        if (mode === 'seq') throw { col: toks[0].pos, msg: `END_SEQUENCE missing before this SEQUENCE (${chart.tag} is still open)` };
        const tg = toks[1];
        if (!tg || tg.str || !/^[A-Za-z][A-Za-z0-9_]{0,15}$/.test(tg.v)) throw { col: tg ? tg.pos : code.length, msg: 'SEQUENCE <tag> "name": the tag is a name such as SEQ1' };
        if (seenTags.has(tg.v.toUpperCase())) throw { col: tg.pos, msg: `duplicate sequence ${tg.v}` };
        seenTags.add(tg.v.toUpperCase());
        chart = { id: oldIds.get(tg.v.toUpperCase()) || chartId(), name: '', tag: tg.v, on: true, fault: 'stop', cycle: '', steps: [], trans: [] }; step = null; mode = 'seq';
        for (let k = 2; k < toks.length; k++) {
          const t = toks[k], K = W(t);
          if (t.str) chart.name = t.v.trim().slice(0, 80);
          else if (K === 'DISABLED') chart.on = false;
          else if (K === 'FAULT') { const f = W(toks[k + 1]); if (f !== 'STOP' && f !== 'WARN') throw { col: toks[k + 1] ? toks[k + 1].pos : t.end, msg: 'FAULT STOP (a watchdog stops the machine) or FAULT WARN (logs only)' }; chart.fault = f.toLowerCase(); k++; }
          else if (K === 'CYCLE') { const s = toks[k + 1]; if (!s || !/^S\d{1,4}$/i.test(s.v)) throw { col: s ? s.pos : t.end, msg: 'CYCLE <step>: the step a cycle starts at (CYCLE S0)' }; chart.cycle = s.v.toUpperCase(); k++; }
          else throw { col: t.pos, msg: `unexpected ${t.v}: SEQUENCE <tag> "name" [DISABLED] [FAULT STOP|WARN] [CYCLE <step>]` };
        }
        out.charts.push(chart); return;
      }
      if (k0 === 'END_SEQUENCE') { if (mode !== 'seq') throw { col: toks[0].pos, msg: 'END_SEQUENCE without SEQUENCE' }; mode = 'top'; chart = null; step = null; return; }
      if (mode !== 'seq') throw { col: toks[0].pos, msg: `unexpected ${toks[0].v}: steps, transitions and actions go inside SEQUENCE ... END_SEQUENCE` };
      if (k0 === 'STEP') {
        const id = toks[1];
        if (!id || !/^S\d{1,4}$/i.test(id.v)) throw { col: id ? id.pos : code.length, msg: 'STEP <id>: a step id is S and a number (S0, S12)' };
        if (chart.steps.some(s => s.id === id.v.toUpperCase())) throw { col: id.pos, msg: `duplicate step ${id.v.toUpperCase()} in ${chart.tag}` };
        step = { id: id.v.toUpperCase(), name: '', init: false, timeout: 0, actions: [] };
        for (let k = 2; k < toks.length; k++) {
          const t = toks[k], K = W(t);
          if (t.str) step.name = t.v.trim().slice(0, 80);
          else if (K === 'INITIAL') step.init = true;
          else if (K === 'TIMEOUT') { const v = timeOf(toks[k + 1]); if (v == null) throw { col: toks[k + 1] ? toks[k + 1].pos : t.end, msg: 'TIMEOUT <time>: 3s, 500ms' }; step.timeout = v; k++; }
          else throw { col: t.pos, msg: `unexpected ${t.v}: STEP <id> [INITIAL] ["name"] [TIMEOUT <time>]` };
        }
        chart.steps.push(step); return;
      }
      if (k0 === 'TRANSITION') {
        let k = 1; const tr = { id: '', from: [], to: [], cond: 'TRUE', delay: 0 };
        if (toks[k] && /^T\d{1,4}$/i.test(toks[k].v) && !toks[k].str) { tr.id = toks[k].v.toUpperCase(); k++; }
        if (tr.id && chart.trans.some(t => t.id === tr.id)) throw { col: toks[1].pos, msg: `duplicate transition ${tr.id} in ${chart.tag}` };
        const list = (kw, into) => {
          if (W(toks[k]) !== kw) throw { col: toks[k] ? toks[k].pos : code.length, msg: `expected ${kw}: TRANSITION [Tn] FROM S0 TO S1 [DELAY <time>] WHEN <condition>` };
          k++;
          for (;;) {
            const s = toks[k]; if (!s || !/^S\d{1,4}$/i.test(s.v) || s.str) throw { col: s ? s.pos : code.length, msg: `expected a step after ${kw} (S0)` };
            into.push(s.v.toUpperCase()); k++;
            if (toks[k] && toks[k].v === ',') { k++; continue; }
            break;
          }
        };
        list('FROM', tr.from); list('TO', tr.to);
        if (W(toks[k]) === 'DELAY') { const v = timeOf(toks[k + 1]); if (v == null) throw { col: toks[k + 1] ? toks[k + 1].pos : toks[k].end, msg: 'DELAY <time>: 0.5s, 200ms' }; tr.delay = v; k += 2; }
        if (W(toks[k]) !== 'WHEN') throw { col: toks[k] ? toks[k].pos : code.length, msg: 'expected WHEN <condition> (WHEN TRUE for none)' };
        const at = toks[k].end, src = code.slice(at).trim(), c0 = at + (code.slice(at).length - code.slice(at).trimStart().length);
        if (!src) throw { col: code.length, msg: 'expected a condition after WHEN' };
        try { parse(src); } catch (e) { throw { col: c0 + e.pos, msg: e.msg }; }
        tr.cond = src; chart.trans.push(tr); return;
      }
      // an action of the current step
      if (!step) throw { col: toks[0].pos, msg: `unexpected ${toks[0].v}: an action goes under a STEP` };
      if (step.actions.length >= 20) throw { col: toks[0].pos, msg: 'a step has at most 20 actions' };
      const Q = k0;
      if (Q === 'LOG' || Q === 'ALARM') {
        if (!toks[1] || !toks[1].str) throw { col: toks[1] ? toks[1].pos : code.length, msg: `${Q} "text": the text in double quotes` };
        if (toks[2]) throw { col: toks[2].pos, msg: `unexpected ${toks[2].v}` };
        step.actions.push({ q: Q, text: toks[1].v.slice(0, 120) }); return;
      }
      if (!['N', 'S', 'R', 'P', 'D', 'L', 'SET', 'INC', 'DEC'].includes(Q)) throw { col: toks[0].pos, msg: `unknown action ${toks[0].v}: N, S, R, P, D, L, SET, INC, DEC, LOG or ALARM (or STEP, TRANSITION, END_SEQUENCE)` };
      const sg = toks[1];
      if (!sg || sg.str || !SIG_RE.test(sg.v)) throw { col: sg ? sg.pos : code.length, msg: `${Q} needs a signal or a variable (${Q === 'INC' || Q === 'DEC' ? `${Q} nParts` : Q === 'SET' ? 'SET AX1.TARGET := 100' : `${Q} CV1.RUN`})` };
      if (Q === 'SET') {
        if (!toks[2] || toks[2].v !== ':=') throw { col: toks[2] ? toks[2].pos : code.length, msg: `expected := after SET ${sg.v}` };
        const at = toks[2].end, src = code.slice(at).trim(), c0 = at + (code.slice(at).length - code.slice(at).trimStart().length);
        if (!src) throw { col: code.length, msg: 'expected a value after :=' };
        try { parse(src); } catch (e) { throw { col: c0 + e.pos, msg: e.msg }; }
        step.actions.push({ q: 'SET', sig: sg.v, expr: src }); return;
      }
      if (Q === 'D' || Q === 'L') {
        if (!toks[2] || toks[2].v !== ',') throw { col: toks[2] ? toks[2].pos : code.length, msg: `${Q} <signal>, <time> (${Q} CV1.RUN, 2s)` };
        const v = timeOf(toks[3]); if (v == null) throw { col: toks[3] ? toks[3].pos : code.length, msg: 'expected a time: 2s, 500ms' };
        if (toks[4]) throw { col: toks[4].pos, msg: `unexpected ${toks[4].v}` };
        step.actions.push({ q: Q, sig: sg.v, t: v }); return;
      }
      if (toks[2]) throw { col: toks[2].pos, msg: `unexpected ${toks[2].v}: ${Q} takes one signal` };
      step.actions.push({ q: Q, sig: sg.v });
    } catch (e) { if (e && typeof e.col === 'number') E(e.col, e.msg); else throw e; }
  });
  if (mode === 'var') errors.push({ line: lines.length, col: 1, msg: 'END_VAR missing' });
  if (mode === 'seq') errors.push({ line: lines.length, col: 1, msg: `END_SEQUENCE missing (${chart.tag} is still open)` });
  if (out.charts.length > 32) errors.push({ line: 1, col: 1, msg: 'a program has at most 32 sequences' });
  return { prog: fixProg(out), errors };
}
