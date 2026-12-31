// The Program of a line (round 10): variables, Sequences (simplified IEC 61131-3 SFC / GRAFCET charts), the tag of
// every component that has signals and their PLC addresses. Plain JSON kept in the line document (doc.prog, §2 of
// the round 10 spec). This file is pure (no THREE, no DOM): cleaning a file's program, tag names, the tag table,
// PLC addresses, and what is wrong with a program (progProblems). The run is seq.js, the text form prog-text.js,
// the expressions prog-expr.js.
//
//   { v: 1, auto: true, tags: { itemId: 'PE1' }, addr: { 'PE1.ON': 'I0.0' }, addrStyle: 'siemens' | 'mitsubishi',
//     vars: [{ name, type: 'BOOL' | 'INT' | 'REAL', init, desc }],
//     charts: [{ id, name, tag: 'SEQ1', on, fault: 'stop' | 'warn', cycle: 'S0',
//                steps: [{ id: 'S0', name, init, timeout, actions: [{ q, sig?, t?, expr?, text? }] }],
//                trans: [{ id: 'T0', from: ['S0'], to: ['S1'], cond: 'PE1.ON', delay }] }] }
import { hasSig, physOf, signalsOf, sigProblemsIn, tagPrefix } from './mech-io.js';
import { KEYWORDS, parse, refsOf, typeOf } from './prog-expr.js';
import { ioCapacity } from './control.js';
import { sKind } from '../equipment/kinds.js';

export const LIMITS = { charts: 32, steps: 200, trans: 400, actions: 20, vars: 200, tags: 2000, name: 80, expr: 500, text: 120, desc: 120 };
// The action qualifiers / operations and the fields each one has (besides q). Any other field: dropped from files,
// refused by the API.
export const QUALS = ['N', 'S', 'R', 'P', 'D', 'L', 'SET', 'INC', 'DEC', 'LOG', 'ALARM'];
export const ACTION_FIELDS = { N: ['sig'], S: ['sig'], R: ['sig'], P: ['sig'], D: ['sig', 't'], L: ['sig', 't'], SET: ['sig', 'expr'], INC: ['sig'], DEC: ['sig'], LOG: ['text'], ALARM: ['text'] };
export const ACTION_INFO = {
  N: { label: 'N — while active', summary: 'TRUE while the step is active (non-stored): a valve coil, a conveyor run' },
  S: { label: 'S — set', summary: 'Set (stored) when the step is entered; stays TRUE until an R resets it' },
  R: { label: 'R — reset', summary: 'Reset the stored value when the step is entered' },
  P: { label: 'P — pulse', summary: 'TRUE during the entry scan only: a rising edge for a pulse command (index the table, fire, trigger)' },
  D: { label: 'D — delayed', summary: 'TRUE while the step is active once its time reaches t seconds' },
  L: { label: 'L — limited', summary: 'TRUE while the step is active, for its first t seconds' },
  SET: { label: 'SET — assign', summary: 'On entry: sig := expr. sig is a variable or a setpoint (AX1.TARGET, RT1.STATION_SP, CV1.SPEED)' },
  INC: { label: 'INC — count up', summary: 'On entry: an INT variable + 1' },
  DEC: { label: 'DEC — count down', summary: 'On entry: an INT variable − 1' },
  LOG: { label: 'LOG — log a line', summary: 'On entry: an info row in the event log' },
  ALARM: { label: 'ALARM — raise an alarm', summary: "On entry: an alarm, as a watchdog timeout (the chart's Fault: stop → FAULT, warn → logged)" },
};
export const DTYPES = ['BOOL', 'INT', 'REAL'];
export const STYLES = ['siemens', 'mitsubishi'];
// Signals with no component: the operator panel, the system, written OP.START, SYS.T...
export const SYSTEM = [
  { key: 'OP.START', type: 'BOOL', desc: 'Start pressed (TRUE for one scan): in RUN, or going on from STOP, a step can wait for it (from IDLE only the initial steps\' actions see it)' },
  { key: 'OP.STOP', type: 'BOOL', desc: 'Stop pressed in RUN: TRUE in one last scan (a transition or an action can react), then the program freezes and every output holds' },
  { key: 'OP.RESET', type: 'BOOL', desc: 'Reset pressed: in RUN, TRUE in one last scan, then the program goes to IDLE (outputs released, variables back to their initial values)' },
  { key: 'OP.NEXT', type: 'BOOL', desc: 'Next pressed in step mode (TRUE for one scan)' },
  { key: 'OP.RUN', type: 'BOOL', desc: 'The program is in RUN' },
  { key: 'OP.FAULT', type: 'BOOL', desc: 'The program is in FAULT (a watchdog or an ALARM)' },
  { key: 'OP.STEPMODE', type: 'BOOL', desc: 'Step mode is on (a transition fires only after Next)' },
  { key: 'SYS.FIRST', type: 'BOOL', desc: 'The first RUN scan after IDLE' },
  { key: 'SYS.T', type: 'REAL', desc: 'Seconds since the run started' },
  { key: 'SYS.CLK1', type: 'BOOL', desc: '1 Hz clock: TRUE in the first half of each second' },
  { key: 'SYS.SCAN', type: 'REAL', desc: 'Seconds of this scan (1/60 s)' },
];
const SYS = new Map(SYSTEM.map(s => [s.key, s]));
const SYS_SIGS = { OP: SYSTEM.filter(s => s.key.startsWith('OP.')).map(s => s.key.slice(3)), SYS: SYSTEM.filter(s => s.key.startsWith('SYS.')).map(s => s.key.slice(4)) };

export const TAG_RE = /^[A-Za-z][A-Za-z0-9_]{0,15}$/;
export const VAR_RE = /^[A-Za-z][A-Za-z0-9_]{0,23}$/;
const RESERVED = new Set(['OP', 'SYS', ...KEYWORDS]);
// A word no tag, chart tag or variable may be: OP, SYS, the keywords of expressions, S<n> / T<n> (step and transition ids).
export const reserved = name => RESERVED.has(String(name).toUpperCase()) || /^[ST]\d+$/i.test(String(name));
export const chartId = () => 'q' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const EMPTY = Object.freeze({ v: 1, auto: true, tags: Object.freeze({}), addr: Object.freeze({}), addrStyle: 'siemens', vars: Object.freeze([]), charts: Object.freeze([]) });

const obj = o => !!o && typeof o === 'object' && !Array.isArray(o);
const str = (v, n) => (v == null ? '' : String(v)).trim().slice(0, n);
const nn = (v, d = 0) => { const x = +v; return typeof v !== 'boolean' && v !== null && v !== '' && Number.isFinite(x) ? Math.max(0, x) : d; };
const up = s => String(s).toUpperCase();
// the next free S<n> / T<n> / SEQ<n> (smallest n not in used, upper-case keys)
const nextFree = (prefix, used, from = 0) => { let n = from; while (used.has(prefix + n)) n++; return prefix + n; };

// ---- cleaning (files; never throws)
export function fixVar(v) {
  if (!obj(v)) return null;
  const name = str(v.name, 24); if (!VAR_RE.test(name)) return null;
  const type = DTYPES.includes(up(v.type || '')) ? up(v.type) : 'BOOL';
  return { name, type, init: fixInit(type, v.init), desc: str(v.desc, LIMITS.desc) };
}
export function fixInit(type, v) {
  if (type === 'BOOL') return v === true || v === 1 || /^(true|1)$/i.test(String(v)) ? true : false;
  const x = +v; if (v === null || v === '' || typeof v === 'boolean' || !Number.isFinite(x)) return 0;
  return type === 'INT' ? Math.trunc(x) : x;
}
export function fixAction(a) {
  if (!obj(a)) return null;
  const q = up(a.q || ''); if (!QUALS.includes(q)) return null;
  if (q === 'LOG' || q === 'ALARM') return { q, text: str(a.text, LIMITS.text) };
  const sig = str(a.sig, 60);
  if (q === 'D' || q === 'L') return { q, sig, t: nn(a.t, 0) };
  if (q === 'SET') return { q, sig, expr: str(a.expr, LIMITS.expr) };
  return { q, sig };
}
const stepRef = s => up(str(s, 8));
export function fixStep(s) {
  if (!obj(s)) return null;
  const id = up(str(s.id, 8));
  return { id: /^S\d{1,4}$/.test(id) ? id : '', name: str(s.name, LIMITS.name), init: s.init === true || s.init === 1,
    timeout: nn(s.timeout, 0), actions: (Array.isArray(s.actions) ? s.actions : []).map(fixAction).filter(Boolean).slice(0, LIMITS.actions) };
}
export function fixTrans(t) {
  if (!obj(t)) return null;
  const id = up(str(t.id, 8)), list = v => (Array.isArray(v) ? v : typeof v === 'string' && v.trim() ? [v] : []).filter(x => typeof x === 'string').map(stepRef).filter(Boolean);
  const from = [...new Set(list(t.from))], to = [...new Set(list(t.to))];
  return { id: /^T\d{1,4}$/.test(id) ? id : '', from, to, cond: str(t.cond, LIMITS.expr) || 'TRUE', delay: nn(t.delay, 0) };
}
export function fixChart(c, i = 0) {
  if (!obj(c)) return null;
  const steps = [], sIds = new Set();
  for (const s of (Array.isArray(c.steps) ? c.steps : []).map(fixStep).filter(Boolean).slice(0, LIMITS.steps)) steps.push(s);
  // ids: valid and unique (a duplicate or missing id gets the next free S<n>)
  for (const s of steps) { if (s.id && !sIds.has(s.id)) sIds.add(s.id); else s.id = ''; }
  for (const s of steps) if (!s.id) { s.id = nextFree('S', sIds); sIds.add(s.id); }
  const trans = [], tIds = new Set();
  for (const t of (Array.isArray(c.trans) ? c.trans : []).map(fixTrans).filter(Boolean).slice(0, LIMITS.trans)) trans.push(t);
  for (const t of trans) { if (t.id && !tIds.has(t.id)) tIds.add(t.id); else t.id = ''; }
  for (const t of trans) if (!t.id) { t.id = nextFree('T', tIds); tIds.add(t.id); }
  const first = steps.find(s => s.init), cy = stepRef(c.cycle || '');
  return { id: str(c.id, 40) || chartId(), name: str(c.name, LIMITS.name) || `Sequence ${i + 1}`, tag: str(c.tag, 16),
    on: c.on !== false && c.on !== 0, fault: c.fault === 'warn' ? 'warn' : 'stop', cycle: cy || (first ? first.id : ''), steps, trans };
}
const addrRe = {
  siemens: { di: /^I\d{1,3}\.[0-7]$/, dq: /^Q\d{1,3}\.[0-7]$/, ai: /^IW\d{1,4}$/, aq: /^QW\d{1,4}$/ },
  mitsubishi: { di: /^X[0-7]{1,4}$/, dq: /^Y[0-7]{1,4}$/, ai: /^D\d{1,4}$/, aq: /^D\d{1,4}$/ },
};
// The class of an address in a style: 'di' | 'dq' | 'ai' | 'aq' | null (not valid). Mitsubishi D registers are both.
export function addrClass(style, a) {
  const R = addrRe[style] || addrRe.siemens, s = up(String(a || '').trim());
  return Object.keys(R).find(k => R[k].test(s)) || null;
}
export const ADDR_FORMAT = { siemens: 'I0.0 (inputs), Q0.0 (outputs), IW64 (analog in), QW64 (analog out)', mitsubishi: 'X0 (inputs, octal), Y0 (outputs, octal), D100 (analog in), D200 (analog out)' };
export function fixProg(o) {
  o = obj(o) ? o : {};
  const addrStyle = o.addrStyle === 'mitsubishi' ? 'mitsubishi' : 'siemens';
  const vars = [], vn = new Set();
  for (const v of (Array.isArray(o.vars) ? o.vars : []).map(fixVar).filter(Boolean)) {
    if (vn.has(up(v.name)) || vars.length >= LIMITS.vars) continue; vn.add(up(v.name)); vars.push(v);
  }
  const tags = {}, tn = new Set();
  if (obj(o.tags)) for (const [id, t0] of Object.entries(o.tags)) {
    const t = str(t0, 16);
    if (!id || !TAG_RE.test(t) || reserved(t) || tn.has(up(t)) || tn.size >= LIMITS.tags) continue;
    tn.add(up(t)); tags[id] = t;
  }
  const charts = [], ids = new Set();
  for (const [i, c0] of (Array.isArray(o.charts) ? o.charts : []).entries()) {
    if (charts.length >= LIMITS.charts) break;
    const c = fixChart(c0, charts.length); if (!c) continue;
    if (ids.has(c.id)) c.id = chartId(); ids.add(c.id);
    void i; charts.push(c);
  }
  // chart tags: valid and unique (else the first free SEQ<n>)
  const ct = new Set();
  for (const c of charts) { if (TAG_RE.test(c.tag) && !reserved(c.tag) && !ct.has(up(c.tag))) ct.add(up(c.tag)); else c.tag = ''; }
  for (const c of charts) if (!c.tag) { c.tag = nextFree('SEQ', ct, 1); ct.add(c.tag); }
  const addr = {}, seen = new Set();
  if (obj(o.addr)) for (const [k0, a0] of Object.entries(o.addr)) {
    const k = up(str(k0, 60)), a = up(str(a0, 12));
    if (!/^[A-Z][A-Z0-9_]*\.[A-Z][A-Z0-9_]*$/.test(k) || !addrClass(addrStyle, a) || seen.has(a) || k in addr) continue;
    seen.add(a); addr[k] = a;
  }
  return { v: 1, auto: o.auto !== false && o.auto !== 0, tags, addr, addrStyle, vars, charts };
}
// The program of a line file as the document keeps it: { prog } when it has charts, variables, addresses or tags,
// {} when not (a line without a program is saved exactly as before).
// With the file's items (save and open), as every program commit does (prog-doc finish): with a chart, a PLC
// address or a pinned tag (a rename) every component's tag is pinned first (pinTags), so a component added since
// the last commit keeps the tag it is shown with (PE3 stays PE3 when the pin of a deleted PE1 goes); then the tag of a component that is not in the
// file is dropped unless the program names it, and so is the address of a signal not in the tag table.
export function progOf(o) {
  if (!o || !obj(o.prog)) return {};
  const p = fixProg(o.prog);
  if (Array.isArray(o.items)) {
    pinTags(p, o.items);
    const ids = new Set(o.items.map(i => i && i.id)), named = progRefs(p).firsts;
    for (const [id, t] of Object.entries(p.tags)) if (!ids.has(id) && !named.has(up(t))) delete p.tags[id];
    dropOrphanAddrs(o.items, p);
  }
  return p.charts.length || p.vars.length || Object.keys(p.addr).length || Object.keys(p.tags).length ? { prog: p } : {};
}

// Pin every component's tag (p.tags) once the program names components in a way a shift would break: a chart, a
// PLC address, or a tag already pinned (a rename: round 10 fix 4, R10-17, so renaming PE1 does not renumber PE2 and
// PE3). Variables alone pin nothing. Changes p.tags; returns p.
export function pinTags(p, items) {
  if (p.charts.length || Object.keys(p.addr).length || Object.keys(p.tags).length) for (const [id, t] of autoTags(p, items)) p.tags[id] = t;
  return p;
}

// An address lives only as long as its signal is in the tag table: the address of a deleted component (or of a coil
// its valve no longer has) goes with it, so it is free again and no new component inherits it. Undo of the delete
// brings it back (the document snapshot holds it). Changes p.addr; returns p.
export function dropOrphanAddrs(items, p) {
  const keys = Object.keys(p.addr || {}); if (!keys.length) return p;
  const live = new Set(tagTable(items, p).map(r => r.key));
  for (const k of keys) if (!live.has(k)) delete p.addr[k];
  return p;
}

// ---- tags
const tagged = it => it && !it.spawned && !!tagPrefix(it);
// Every component's tag: Map item id → tag, in the items' order (pinned tags first, then the auto names).
export function autoTags(prog, items) {
  prog = prog || EMPTY;
  const pins = prog.tags || {}, used = new Set(Object.values(pins).map(up)), out = new Map();
  for (const c of prog.charts || []) used.add(up(c.tag));
  for (const v of prog.vars || []) used.add(up(v.name));
  for (const it of items || []) {
    if (!tagged(it)) continue;
    if (pins[it.id]) { out.set(it.id, pins[it.id]); continue; }
    const pre = tagPrefix(it); let n = 1; while (used.has(pre + n)) n++;
    used.add(pre + n); out.set(it.id, pre + n);
  }
  return out;
}
export const tagOf = (prog, items, it) => (it && autoTags(prog, items).get(it.id)) || null;

// Names a program reads and writes, resolved against the line. ctx = progCtx(prog, items) once, then lookup(ctx,
// chart, name) → { cls: 'sig' | 'sys' | 'var' | 'step' | 'chart', key, type, ... } | { error }.
export function progCtx(prog, items) {
  prog = prog || EMPTY;
  const tags = autoTags(prog, items), byTag = new Map(), byId = new Map((items || []).map(i => [i.id, i]));
  for (const [id, t] of tags) { const it = byId.get(id); byTag.set(up(t), { tag: t, it, sigs: new Map(signalsOf(it).map(d => [up(d.sig), d])) }); }
  // a pinned tag whose component was deleted (kept while the program names it, so Undo of the delete works)
  const stale = new Map();
  for (const [id, t] of Object.entries(prog.tags || {})) if (!byId.has(id)) stale.set(up(t), t);
  const vars = new Map((prog.vars || []).map(v => [up(v.name), v])), charts = new Map((prog.charts || []).map(c => [up(c.tag), c]));
  return { prog, items: items || [], tags, byTag, stale, vars, charts };
}
const stepSig = (chart, sid, f, key, label) => {
  const s = chart.steps.find(x => x.id === up(sid));
  if (!s) return { error: `${sid} is not a step of ${label}` };
  if (f === 'X') return { cls: 'step', key, type: 'BOOL', chart, step: s.id, field: 'X' };
  if (f === 'T') return { cls: 'step', key, type: 'REAL', chart, step: s.id, field: 'T' };
  return { error: `a step has the flags X (active) and T (time): ${sid}.X, ${sid}.T` };
};
export function lookup(ctx, chart, name) {
  const parts = String(name).split('.'), P = parts.map(up), key = P.join('.');
  if (parts.length === 1) {
    const v = ctx.vars.get(P[0]); if (v) return { cls: 'var', key: up(v.name), type: v.type, v };
    if (ctx.byTag.has(P[0]) || ctx.stale.has(P[0])) { const e = ctx.byTag.get(P[0]); return { error: `${parts[0]} is a component: name one of its signals (${e ? [...e.sigs.keys()].slice(0, 3).map(s => `${parts[0]}.${s}`).join(', ') : `${parts[0]}.ON`})` }; }
    if (ctx.charts.has(P[0])) return { error: `${parts[0]} is a sequence: name one of its signals (${parts[0]}.CYCLES, ${parts[0]}.S0.X)` };
    if (/^S\d+$/.test(P[0])) return { error: `${parts[0]} is a step: its flags are ${parts[0]}.X (active) and ${parts[0]}.T (time)` };
    return { error: `unknown name ${parts[0]}: not a variable or a tag (the I/O Tags tab lists the tags, Variables the variables)` };
  }
  if (P[0] === 'OP' || P[0] === 'SYS') {
    const s = parts.length === 2 && SYS.get(key);
    return s ? { cls: 'sys', key, type: s.type, sys: s } : { error: `${parts[0]} has no signal ${parts.slice(1).join('.')} (signals: ${SYS_SIGS[P[0]].join(', ')})` };
  }
  if (/^S\d+$/.test(P[0]) && parts.length === 2) return chart ? stepSig(chart, P[0], P[1], key, chart.name) : { error: `${name}: name the sequence too (SEQ1.${parts[0]}.${parts[1]})` };
  const ch = ctx.charts.get(P[0]);
  if (ch) {
    if (parts.length === 3) return stepSig(ch, P[1], P[2], key, ch.name);
    if (P[1] === 'CYCLES') return { cls: 'chart', key, type: 'INT', chart: ch, field: 'CYCLES' };
    if (P[1] === 'CYCLE_T') return { cls: 'chart', key, type: 'REAL', chart: ch, field: 'CYCLE_T' };
    return { error: `${parts[0]} has no signal ${parts[1]} (a sequence has CYCLES, CYCLE_T and its steps: ${parts[0]}.S0.X)` };
  }
  if (parts.length === 3) return { error: `unknown sequence ${parts[0]} (its tag, SEQ1...)` };
  const e = ctx.byTag.get(P[0]);
  if (!e) return ctx.stale.has(P[0]) ? { error: `${parts[0]}: the component was deleted` } : { error: `unknown tag ${parts[0]} (the I/O Tags tab lists the tags)` };
  const d = e.sigs.get(P[1]);
  if (!d) return { error: `${parts[0]} has no signal ${parts[1]} (signals: ${[...e.sigs.keys()].join(', ')})` };
  return { cls: 'sig', key: `${up(e.tag)}.${P[1]}`, type: d.type, def: d, it: e.it, tag: e.tag };
}
// Resolver for prog-expr typeOf (no read: the run adds it).
export const resolver = (ctx, chart) => name => lookup(ctx, chart, name);

// Every name a program writes or reads (upper-case keys: PE1.ON, NPARTS, SEQ2.S1.X) and every first part (tags).
export function progRefs(prog) {
  const keys = new Set(), firsts = new Set();
  const add = n => { const u = up(n); keys.add(u); firsts.add(u.split('.')[0]); };
  const exprs = s => { try { for (const r of refsOf(parse(s))) add(r.text); } catch (e) { /* a broken expression names nothing for sure */ } };
  for (const c of (prog || EMPTY).charts) {
    for (const s of c.steps) for (const a of s.actions) { if (a.sig) add(a.sig); if (a.expr) exprs(a.expr); }
    for (const t of c.trans) exprs(t.cond);
  }
  return { keys, firsts };
}

// ---- problems (§8): [{ level: 'error' | 'warn', chart: id | null, step?, trans?, action?: k (1-based), msg }]
const RULE_OUT = { conveyor: ['RUN'], linear: ['GO_A', 'GO_B'], rotary: ['INDEX'], camera: ['TRIG'], pusher: ['FIRE'] };
export function progProblems(prog, items, logic) {
  prog = prog || EMPTY;
  const ctx = progCtx(prog, items), out = [];
  const P = (level, chart, msg, extra) => out.push({ level, chart, ...(extra || {}), msg });
  // program level: variables, chart tags
  const vseen = new Set(), tagNames = new Set([...ctx.byTag.keys(), ...ctx.stale.keys()]);
  for (const v of prog.vars) {
    const u = up(v.name);
    if (reserved(v.name)) P('error', null, `Variable ${v.name}: the name is a reserved word`);
    else if (tagNames.has(u)) P('error', null, `Variable ${v.name}: the name is used by a tag`);
    else if (ctx.charts.has(u)) P('error', null, `Variable ${v.name}: the name is used by a sequence tag`);
    if (vseen.has(u)) P('error', null, `duplicate variable ${v.name}`); vseen.add(u);
  }
  const cseen = new Set();
  for (const c of prog.charts) {
    const u = up(c.tag);
    if (cseen.has(u)) P('error', c.id, `duplicate chart tag ${c.tag}`); cseen.add(u);
    if (reserved(c.tag)) P('error', c.id, `Chart tag ${c.tag}: a reserved word`);
    else if (tagNames.has(u)) P('error', c.id, `Chart tag ${c.tag}: the name is used by a component's tag`);
  }
  // outputs the Line Logic rules write: id → set of signals
  const ruled = new Map();
  for (const r of logic || []) if (r && r.on !== false) for (const a of r.then || []) {
    const it = a.id && (items || []).find(i => i.id === a.id), sigs = it && RULE_OUT[it.type]; if (!sigs) continue;
    const s = ruled.get(it.id) || new Set(); (a.do === 'axis' ? [a.to === 'A' ? 'GO_A' : 'GO_B'] : sigs).forEach(x => s.add(x)); ruled.set(it.id, s);
  }
  const warnedRule = new Set();
  for (const c of prog.charts) chartProblems(c, ctx, ruled, warnedRule, P);
  return out;
}
function chartProblems(c, ctx, ruled, warnedRule, P) {
  const E = (msg, x) => P('error', c.id, msg, x), W = (msg, x) => P('warn', c.id, msg, x);
  const ids = new Set(c.steps.map(s => s.id)), res = resolver(ctx, c);
  if (!c.steps.some(s => s.init)) E('No initial step: tick Initial on the step the sequence starts from');
  if (c.cycle && !ids.has(c.cycle)) E(`CYCLE ${c.cycle} is not a step of ${c.name}`);
  const expr = (src, label, x, want) => {
    let ast;
    try { ast = parse(src); } catch (e) { E(`${label}, col ${e.pos + 1}: ${e.msg}`, x); return; }
    try {
      const t = typeOf(ast, res);
      if (want === 'BOOL' && t !== 'BOOL') E(`${label}: ${String(src).trim()} is a number: compare it (${String(src).trim()} > 50)`, x);
      if (want === 'NUM' && t === 'BOOL') E(`${label}: a number is needed, ${String(src).trim()} is BOOL`, x);
    } catch (e) { E(`${label}, col ${e.pos + 1}: ${e.msg}`, x); }
  };
  for (const s of c.steps) s.actions.forEach((a, k0) => {
    const k = k0 + 1, x = { step: s.id, action: k }, lab = `Step ${s.id}, action ${k}`;
    if (a.q === 'LOG' || a.q === 'ALARM') { if (!a.text) W(`${lab}: ${a.q} has no text`, x); return; }
    if (!a.sig) { E(`${lab}: ${a.q} needs a signal or a variable`, x); return; }
    const r = lookup(ctx, c, a.sig);
    if (r.error) { E(`${lab}: ${/^unknown tag /.test(r.error) ? `${a.sig.split('.')[0]} is not a tag of this line` : r.error}`, x); return; }
    const isOut = r.cls === 'sig' && r.def.dir === 'out';
    if (r.cls === 'sig' && r.def.dir === 'in') { E(`${lab}: ${a.sig} is an input: a program reads it, it does not write it`, x); return; }
    if (r.cls === 'sys' || r.cls === 'step' || r.cls === 'chart') { E(`${lab}: ${a.sig} is a ${r.cls === 'sys' ? 'system signal' : 'sequence flag'}: a program reads it, it does not write it`, x); return; }
    if (a.q === 'SET') {
      if (!(r.cls === 'var' || (isOut && r.def.mode === 'setpoint'))) { E(`${lab}: SET needs a variable or a setpoint (AX1.TARGET, RT1.STATION_SP, CV1.SPEED)`, x); return; }
      expr(a.expr || '', `${lab}: SET value`, x, r.type === 'BOOL' ? 'BOOL' : 'NUM');
    } else if (a.q === 'INC' || a.q === 'DEC') {
      if (!(r.cls === 'var' && r.type === 'INT')) { E(`${lab}: ${a.q} needs an INT variable`, x); return; }
    } else {
      if (!(r.type === 'BOOL' && (r.cls === 'var' || (isOut && r.def.mode !== 'setpoint')))) { E(`${lab}: ${a.q} needs a BOOL output or BOOL variable`, x); return; }
      if ((a.q === 'D' || a.q === 'L') && !(a.t > 0)) E(`${lab}: D and L need a time above 0`, x);
      // a double solenoid coil acts on its rising edge, so P on EXT / RET (CLOSE / OPEN) is right there
      const biCoil = !!r.it && (r.it.type === 'aircyl' || r.it.type === 'gripper') && r.it.p && r.it.p.valve === 'bi';
      if (isOut && a.q === 'P' && r.def.mode === 'level' && !biCoil) W(`${lab}: P on ${a.sig} (a level output) acts for one scan (1/60 s): use N, or S and R`, x);
      if (isOut && a.q === 'S' && r.def.mode === 'pulse') W(`${lab}: S on ${a.sig} (a pulse command) acts once; use P`, x);
    }
    if (r.cls === 'sig') {
      for (const p of sigProblemsIn(ctx.items, r.it, r.def.sig, r.tag) || []) (p.level === 'error' ? E : W)(`${lab}: ${p.msg}`, x);
      const rs = ruled.get(r.it.id);
      if (rs && rs.has(up(r.def.sig)) && !warnedRule.has(r.key)) { warnedRule.add(r.key); W(`${r.key} is also written by Line Logic rules: the last change wins`, x); }
    }
  });
  for (const t of c.trans) {
    const x = { trans: t.id };
    if (!t.from.length) E(`${t.id} has no FROM step`, x);
    if (!t.to.length) E(`${t.id} has no TO step`, x);
    for (const s of t.from) if (!ids.has(s)) E(`${t.id} comes from ${s}, which is not a step of ${c.name}`, x);
    for (const s of t.to) if (!ids.has(s)) E(`${t.id} goes to ${s}, which is not a step of ${c.name}`, x);
    expr(t.cond, `${t.id} condition`, x, 'BOOL');
  }
  // structure: dead ends, unreachable steps, joins nothing activates together
  for (const s of c.steps) if (!c.trans.some(t => t.from.includes(s.id))) W(`Step ${s.id} has no transition out: ${c.name} stops there`, { step: s.id });
  const reach = from => {
    const seen = new Set(from), todo = [...from];
    while (todo.length) { const s = todo.pop(); for (const t of c.trans) if (t.from.includes(s)) for (const n of t.to) if (!seen.has(n)) { seen.add(n); todo.push(n); } }
    return seen;
  };
  const inits = c.steps.filter(s => s.init).map(s => s.id);
  if (inits.length) { const r = reach(inits); for (const s of c.steps) if (!r.has(s.id)) W(`Step ${s.id} cannot be reached from an initial step`, { step: s.id }); }
  const splits = c.trans.filter(t => t.to.length > 1).map(t => reach(t.to));
  if (inits.length > 1) splits.push(reach(inits));
  for (const t of c.trans) if (t.from.length > 1 && t.from.every(s => ids.has(s)) && !splits.some(r => t.from.every(s => r.has(s))))
    W(`${t.id} joins ${t.from.slice(0, -1).join(', ')} and ${t.from[t.from.length - 1]}, which no parallel split activates together: it can never fire`, { trans: t.id });
}
// The problems of one chart (and the program-level ones when chart is null).
export const chartProbs = (all, id) => all.filter(p => p.chart === id);

// ---- the tag table (§3.5): every signal of every tagged component, then the system signals
export function tagTable(items, prog) {
  prog = prog || EMPTY;
  const tags = autoTags(prog, items), rows = [], addr = prog.addr || {};
  for (const it of items || []) {
    const tag = tags.get(it.id); if (!tag) continue;
    const kind = it.type === 'sensor' ? sKind(it.p || {}) : (it.p && it.p.kind) || null;
    for (const d of signalsOf(it)) {
      if (!hasSig(it, d)) continue; // a single solenoid valve has no RET / OPEN coil: no row, no address, no wire
      const key = `${up(tag)}.${up(d.sig)}`;
      rows.push({ key, tag, sig: d.sig, id: it.id, name: it.name, type: it.type, kind, dir: d.dir, dtype: d.type, mode: d.mode || null, unit: d.unit || '', phys: physOf(items, it, d), desc: d.desc || '', addr: addr[key] || null });
    }
  }
  for (const s of SYSTEM) {
    const [tag, sig] = s.key.split('.');
    rows.push({ key: s.key, tag, sig, id: null, name: tag === 'OP' ? 'Operator panel' : 'System', type: null, kind: null, dir: 'in', dtype: s.type, mode: null, unit: s.type === 'REAL' ? 's' : '', phys: null, desc: s.desc, addr: addr[s.key] || null });
  }
  return rows;
}
const cell = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
// The tag table as CSV (a PLC symbol table): tag,address,signal,equipment,dir,type,unit,description.
export function ioCsv(items, prog) {
  const head = ['tag', 'address', 'signal', 'equipment', 'dir', 'type', 'unit', 'description'];
  return [head.join(','), ...tagTable(items, prog).map(r => [r.tag, r.addr || '', r.sig, r.name, r.dir, r.dtype, r.unit, r.desc].map(cell).join(','))].join('\n') + '\n';
}

// ---- PLC addresses (§3.4): labels only, they never change the simulation
const fmt = {
  siemens: { di: n => `I${n >> 3}.${n & 7}`, dq: n => `Q${n >> 3}.${n & 7}`, ai: n => `IW${64 + 2 * n}`, aq: n => `QW${64 + 2 * n}` },
  mitsubishi: { di: n => `X${n.toString(8)}`, dq: n => `Y${n.toString(8)}`, ai: n => `D${100 + n}`, aq: n => `D${200 + n}` },
};
export const addrFormat = (style, cls, n) => (fmt[style] || fmt.siemens)[cls](n);
// The addresses of every signal with a PLC class (phys) of the tagged components, numbered from 0 per class in item
// and table order; all false: only the signals the program names. Returns { addr (the new map), report }.
export function addrPlan(items, prog, style, all = false) {
  prog = prog || EMPTY; style = style === 'mitsubishi' ? 'mitsubishi' : 'siemens';
  const refs = progRefs(prog).keys, n = { di: 0, dq: 0, ai: 0, aq: 0 }, addr = {}, used = new Set();
  const phys = new Set(), live = new Set();
  for (const r of tagTable(items, prog)) {
    live.add(r.key);
    if (!r.phys || !(r.phys in n)) continue;
    phys.add(r.key);
    if (!all && !refs.has(r.key)) continue;
    const a = addrFormat(style, r.phys, n[r.phys]++); addr[r.key] = a; used.add(a);
  }
  // an address typed on a signal with no PLC class (a system signal) stays when it fits the style and is free; the
  // address of a signal no longer in the table (a deleted component's) goes
  for (const [k, a] of Object.entries(prog.addr || {})) if (live.has(k) && !phys.has(k) && !(k in addr) && addrClass(style, a) && !used.has(a)) { addr[k] = a; used.add(a); }
  const capacity = { di: 0, dq: 0, ai: 0, aq: 0 };
  for (const it of items || []) if (it && it.type === 'plc' && !it.spawned && !it.sup) { const c = ioCapacity(it.p || {}); for (const k of Object.keys(capacity)) capacity[k] += c[k]; }
  return { addr, report: { style, ...n, capacity, short: Object.keys(n).filter(k => n[k] > capacity[k]) } };
}
