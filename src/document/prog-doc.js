// The Program of the open line (S.doc.prog, round 10): sequences, steps, transitions, variables, tags, PLC addresses
// and the text form, each change one Undo step, refused while the simulation runs (as every edit is). The Program
// dock (ui/prog-*.js), the templates and sim.seq / sim.io all go through here. Every function returns something
// falsy when refused (locked, unknown chart / step...), so callers can tell.
import { S } from '../core/state.js';
import { EMPTY, LIMITS, TAG_RE, VAR_RE, addrClass, addrPlan, autoTags, chartId, dropOrphanAddrs, fixChart, fixProg, fixStep, fixTrans, fixVar, pinTags, progOf, progProblems, progRefs, reserved, tagTable } from '../simulation/prog.js';
import { normCase, renameRefs, rewriteRefs } from '../simulation/prog-expr.js';
import { textToProg } from '../simulation/prog-text.js';
import { world } from '../viewport/scene.js';
import { changed, lockMsg, pushUndo } from './lifecycle.js';
import { locked } from './query.js';

export const prog = () => (S.doc && S.doc.prog) || EMPTY;
const up = s => String(s).toUpperCase();
const J = o => JSON.stringify(o);
// An expression typed in the Program dock as the table writes it: tags, signals and keywords upper case, variables
// as declared (pe1.on and not pu1.busy → PE1.ON AND NOT PU1.BUSY). Names are not case sensitive, so nothing changes
// in what it means; the API keeps what a script gives.
export function normExpr(src) {
  const vars = new Map(prog().vars.map(v => [up(v.name), v.name]));
  return normCase(src, U => vars.get(U) || null);
}
export const chartById = id => prog().charts.find(c => c.id === id) || null;
// a chart by id, or by tag (any case)
export const chartOf = idOrTag => chartById(idOrTag) || prog().charts.find(c => up(c.tag) === up(idOrTag)) || null;

// The program as it is stored: cleaned; with a chart, a PLC address or a renamed tag, every component's tag pinned
// (names never shift afterwards, so an address stays on its component when another one is deleted);
// tags of deleted components kept only while the program names them (so Undo of the delete works).
// The address of a deleted component goes with it, so it is free again and no new component inherits it (Undo of
// the delete brings it back: it is in the document snapshot).
export function finish(p0) {
  const p = fixProg(p0), items = S.doc.items, ids = new Set(items.map(i => i.id));
  pinTags(p, items);
  const named = progRefs(p).firsts;
  for (const [id, t] of Object.entries(p.tags)) if (!ids.has(id) && !named.has(up(t))) delete p.tags[id];
  return dropOrphanAddrs(items, p);
}
function store(p) { const o = progOf({ prog: p }); if (o.prog) S.doc.prog = o.prog; else delete S.doc.prog; changed(false); }
// Change the program: fn gets a copy to change and returns the result (falsy: refused, nothing changed). A change
// that leaves the program as it was adds no Undo step.
function edit(fn) {
  if (locked()) { lockMsg(); return null; }
  const p = JSON.parse(J(prog())), r = fn(p);
  if (!r) return r;
  const next = finish(p), had = S.doc.prog ? J(S.doc.prog) : null, now = progOf({ prog: next }).prog;
  if ((now ? J(now) : null) === had) return r;
  pushUndo(); store(next); return r;
}
const inChart = (p, cid) => p.charts.find(c => c.id === cid);
const freeId = (prefix, list) => { const used = new Set(list.map(x => x.id)); let n = 0; while (used.has(prefix + n)) n++; return prefix + n; };
// the first chart tag SEQ<n> free among chart tags, component tags and variables
function freeChartTag(p) {
  const used = new Set([...p.charts.map(c => up(c.tag)), ...[...autoTags(p, S.doc.items).values()].map(up), ...p.vars.map(v => up(v.name))]);
  let n = 1; while (used.has('SEQ' + n)) n++; return 'SEQ' + n;
}

// ---- charts
export function addChart(partial = {}) {
  return edit(p => {
    if (p.charts.length >= LIMITS.charts) return null;
    const c = fixChart({ ...partial, id: partial.id && !p.charts.some(x => x.id === partial.id) ? partial.id : chartId() }, p.charts.length);
    if (!c) return null;
    if (!partial.tag) c.tag = freeChartTag(p);
    p.charts.push(c); return c.id;
  });
}
// patch fields replace the chart's (steps and trans replaced whole)
export function updateChart(id, patch) {
  return edit(p => {
    const k = p.charts.findIndex(c => c.id === id); if (k < 0) return false;
    const c = fixChart({ ...p.charts[k], ...patch, id }, k); if (!c) return false;
    if (patch.tag !== undefined && up(patch.tag) !== up(p.charts[k].tag)) return false; // renameChartTag rewrites references
    if (patch.steps !== undefined && patch.cycle === undefined && !c.steps.some(s => s.id === p.charts[k].cycle)) { const f = c.steps.find(s => s.init); c.cycle = f ? f.id : ''; }
    p.charts[k] = c; return true;
  });
}
export function removeChart(id) { return edit(p => { const k = p.charts.findIndex(c => c.id === id); if (k < 0) return false; p.charts.splice(k, 1); return true; }); }
export function moveChart(id, d) {
  return edit(p => { const k = p.charts.findIndex(c => c.id === id), j = k + d; if (k < 0 || j < 0 || j >= p.charts.length) return false; [p.charts[k], p.charts[j]] = [p.charts[j], p.charts[k]]; return true; });
}
export function dupChart(id) {
  return edit(p => {
    const c = inChart(p, id); if (!c || p.charts.length >= LIMITS.charts) return null;
    const d = JSON.parse(J(c)); d.id = chartId(); d.name = `${c.name} (copy)`.slice(0, LIMITS.name); d.tag = freeChartTag(p);
    p.charts.splice(p.charts.indexOf(c) + 1, 0, d); return d.id;
  });
}

// ---- steps
export function addStep(cid, step = {}, afterId) {
  return edit(p => {
    const c = inChart(p, cid); if (!c || c.steps.length >= LIMITS.steps) return null;
    const s = fixStep(step || {}); if (!s) return null;
    if (!s.id || c.steps.some(x => x.id === s.id)) s.id = freeId('S', c.steps);
    if (!c.steps.length && step.init === undefined) s.init = true;
    const k = afterId ? c.steps.findIndex(x => x.id === up(afterId)) : -1;
    if (afterId && k < 0) return null;
    c.steps.splice(k < 0 ? c.steps.length : k + 1, 0, s);
    if (!c.cycle && s.init) c.cycle = s.id;
    return s.id;
  });
}
export function updateStep(cid, sid, patch) {
  return edit(p => {
    const c = inChart(p, cid); if (!c) return false;
    const k = c.steps.findIndex(s => s.id === up(sid)); if (k < 0) return false;
    const s = fixStep({ ...c.steps[k], ...patch, id: c.steps[k].id }); if (!s) return false;
    if (patch.id !== undefined && up(patch.id) !== c.steps[k].id) return false; // renumber() renames steps
    c.steps[k] = s; return true;
  });
}
// Remove a step: it leaves the transitions too; a transition left without FROM or TO is removed. join (the Program
// dock's ✕): the chain stays whole, as in an SFC editor:
// - the step has one transition out (from it alone): the transitions into it go on to that transition's TO steps
//   (S1 → S2 → S3 becomes S1 → S3, with the condition of S1's transition) and the transition out goes with the step.
//   The initial step deleted, the step(s) after it start the sequence instead: all of them when the transition out
//   is a parallel split (S0 → S1 + S2: S1 and S2 are both Initial, as the split would have made them active). The
//   Cycle step deleted, the (first) step after it becomes the Cycle step;
// - else, the step's transition out is a join (the last step of a parallel branch, S3 in S3 + S4 → S5) and one
//   transition comes in, from one step to it alone (S1 → S3): the join waits on that step instead (S1 + S4 → S5),
//   the transition in goes with the step;
// - otherwise (a branch out of the step, several ways in...) the step is deleted as without join.
// One Undo step. Returns the removed ids ([stepId, ...transIds]).
export function removeStep(cid, sid, join = false) {
  return edit(p => { const c = inChart(p, cid); return c && c.steps.some(s => s.id === up(sid)) ? removeStepIn(c, sid, join) : null; });
}
// What ✕ (removeStep with join) does to step sid of chart c: { kind: 'chain', o (its transition out), next (the
// steps after it) } | { kind: 'join', i (its transition in), prev (the step before it), outs } | null (a plain
// delete). The Program dock's tooltip says the same.
export function joinPlan(c, sid) {
  const id = up(sid);
  if (!c || !c.steps.some(s => s.id === id)) return null;
  const outs = c.trans.filter(t => t.from.includes(id)), o = outs.length === 1 && outs[0].from.length === 1 ? outs[0] : null;
  const next = o ? o.to.filter(s => s !== id) : [];
  if (next.length) return { kind: 'chain', o, next };
  const ins = c.trans.filter(t => t.to.includes(id) && !t.from.includes(id));
  if (!o && ins.length === 1 && ins[0].from.length === 1 && ins[0].to.length === 1 && outs.some(t => t.from.length > 1)) return { kind: 'join', i: ins[0], prev: ins[0].from[0], outs };
  return null;
}
// (on a draft) take step sid out of chart c and of its transitions (join: see removeStep); → [stepId, ...transIds removed]
export function removeStepIn(c, sid, join = false) {
  const id = up(sid), gone = [], me = c.steps.find(s => s.id === id), j = join ? joinPlan(c, id) : null;
  const alone = me && me.init && !c.steps.some(s => s.init && s !== me); // the only initial step
  if (j && j.kind === 'chain') {
    for (const t of c.trans) if (t !== j.o && t.to.includes(id) && !t.from.includes(id)) t.to = [...new Set(t.to.flatMap(s => s === id ? j.next : [s]))];
    c.trans = c.trans.filter(t => t !== j.o); gone.push(j.o.id);
    // the initial step deleted: the step(s) after it start the sequence instead (all of a parallel split)
    if (alone) for (const s of c.steps) if (j.next.includes(s.id)) s.init = true;
    if (c.cycle === id) c.cycle = j.next[0];
  } else if (j) {
    for (const t of j.outs) t.from = [...new Set(t.from.map(s => s === id ? j.prev : s))];
    c.trans = c.trans.filter(t => t !== j.i); gone.push(j.i.id);
    const ps = c.steps.find(s => s.id === j.prev);
    if (alone && ps) ps.init = true;
    if (c.cycle === id) c.cycle = j.prev;
  }
  c.steps = c.steps.filter(s => s.id !== id);
  c.trans = c.trans.filter(t => {
    t.from = t.from.filter(s => s !== id); t.to = t.to.filter(s => s !== id);
    if (!t.from.length || !t.to.length) { gone.push(t.id); return false; }
    return true;
  });
  if (c.cycle === id) { const f = c.steps.find(s => s.init); c.cycle = f ? f.id : ''; }
  return [id, ...gone];
}
export function moveStep(cid, sid, d) {
  return edit(p => { const c = inChart(p, cid); if (!c) return false; const k = c.steps.findIndex(s => s.id === up(sid)), j = k + d; if (k < 0 || j < 0 || j >= c.steps.length) return false; [c.steps[k], c.steps[j]] = [c.steps[j], c.steps[k]]; return true; });
}
export function dupStep(cid, sid) {
  return edit(p => {
    const c = inChart(p, cid); if (!c || c.steps.length >= LIMITS.steps) return null;
    const k = c.steps.findIndex(s => s.id === up(sid)); if (k < 0) return null;
    const s = JSON.parse(J(c.steps[k])); s.id = freeId('S', c.steps); s.init = false;
    c.steps.splice(k + 1, 0, s); return s.id;
  });
}
// Insert a step in the chain after sid (#stepAdd): the new step comes after it in the list, the transitions that
// left sid now leave the new step, and a transition sid → new step (WHEN TRUE) is added before them.
export function insertStepAfter(cid, sid) {
  return edit(p => {
    const c = inChart(p, cid); if (!c || c.steps.length >= LIMITS.steps || c.trans.length >= LIMITS.trans) return null;
    const id0 = up(sid), k = c.steps.findIndex(s => s.id === id0); if (k < 0) return null;
    const nid = freeId('S', c.steps), tid = freeId('T', c.trans);
    c.steps.splice(k + 1, 0, { id: nid, name: '', init: false, timeout: 0, actions: [] });
    let at = -1;
    c.trans.forEach((t, i) => { if (t.from.includes(id0)) { if (at < 0) at = i; t.from = t.from.map(s => s === id0 ? nid : s); } });
    c.trans.splice(at < 0 ? c.trans.length : at, 0, { id: tid, from: [id0], to: [nid], cond: 'TRUE', delay: 0 });
    return nid;
  });
}

// ---- transitions
export function addTrans(cid, tr = {}) {
  return edit(p => {
    const c = inChart(p, cid); if (!c || c.trans.length >= LIMITS.trans) return null;
    const t = fixTrans(tr || {}); if (!t) return null;
    if (!t.id || c.trans.some(x => x.id === t.id)) t.id = freeId('T', c.trans);
    c.trans.push(t); return t.id;
  });
}
export function updateTrans(cid, tid, patch) {
  return edit(p => {
    const c = inChart(p, cid); if (!c) return false;
    const k = c.trans.findIndex(t => t.id === up(tid)); if (k < 0) return false;
    if (patch.id !== undefined && up(patch.id) !== c.trans[k].id) return false;
    const t = fixTrans({ ...c.trans[k], ...patch, id: c.trans[k].id }); if (!t) return false;
    c.trans[k] = t; return true;
  });
}
export function removeTrans(cid, tid) { return edit(p => { const c = inChart(p, cid); if (!c) return false; const k = c.trans.findIndex(t => t.id === up(tid)); if (k < 0) return false; c.trans.splice(k, 1); return true; }); }
// Move a transition up / down in the list (its priority among those leaving the same step).
export function moveTrans(cid, tid, d) {
  return edit(p => { const c = inChart(p, cid); if (!c) return false; const k = c.trans.findIndex(t => t.id === up(tid)), j = k + d; if (k < 0 || j < 0 || j >= c.trans.length) return false; [c.trans[k], c.trans[j]] = [c.trans[j], c.trans[k]]; return true; });
}
// Steps S0... and transitions T0... in list order; every reference rewritten (transitions, CYCLE, S3.X / S3.T in this
// chart's expressions, SEQ1.S3.X in every chart's).
export function renumber(cid) { return edit(p => { const c = inChart(p, cid); return c ? renumberIn(p, c) : false; }); }
// (on a draft) renumber chart c of program p
export function renumberIn(p, c) {
  {
    const m = new Map(c.steps.map((s, i) => [s.id, 'S' + i]));
    c.steps.forEach(s => { s.id = m.get(s.id); });
    c.trans.forEach((t, i) => { t.id = 'T' + i; t.from = t.from.map(s => m.get(s) || s); t.to = t.to.map(s => m.get(s) || s); });
    if (c.cycle) c.cycle = m.get(c.cycle) || c.cycle;
    const own = up(c.tag);
    for (const x of p.charts) {
      const fn = parts => {
        const P = parts.map(up);
        if (x === c && P.length === 2 && m.has(P[0])) return [m.get(P[0]), parts[1]];
        if (P.length === 3 && P[0] === own && m.has(P[1])) return [parts[0], m.get(P[1]), parts[2]];
        return null;
      };
      rewriteAll(x, fn);
    }
    return true;
  }
}
// every expression and signal of a chart through a reference rewriter; returns the number of names rewritten
function rewriteAll(c, fn) {
  let n = 0;
  for (const t of c.trans) { const r = rewriteRefs(t.cond, fn); t.cond = r.text; n += r.n; }
  for (const s of c.steps) for (const a of s.actions) {
    if (a.expr) { const r = rewriteRefs(a.expr, fn); a.expr = r.text; n += r.n; }
    if (a.sig) { const r = rewriteRefs(a.sig, fn); if (r.n) { a.sig = r.text; n += r.n; } }
  }
  return n;
}

// ---- variables
export function addVar(v) {
  return edit(p => {
    const f = fixVar(v); if (!f || p.vars.length >= LIMITS.vars || p.vars.some(x => up(x.name) === up(f.name))) return null;
    p.vars.push(f); return f.name;
  });
}
// A new name rewrites every reference to the variable (expressions token by token, action signals).
export function updateVar(name, patch) {
  return edit(p => {
    const k = p.vars.findIndex(v => up(v.name) === up(name)); if (k < 0) return false;
    const old = p.vars[k], typeChanged = patch.type !== undefined && up(patch.type) !== old.type;
    const f = fixVar({ ...old, ...patch, ...(typeChanged && patch.init === undefined ? { init: undefined } : {}) }); if (!f) return false;
    if (up(f.name) !== up(old.name)) {
      if (p.vars.some((v, i) => i !== k && up(v.name) === up(f.name))) return false;
      renameVarIn(p, old.name, f.name);
    }
    p.vars[k] = f; return true;
  });
}
// (on a draft) every reference to variable old now names nw; → the count
export function renameVarIn(p, old, nw) {
  let n = 0; const fn = parts => parts.length === 1 && up(parts[0]) === up(old) ? [nw] : null;
  for (const c of p.charts) n += rewriteAll(c, fn);
  return n;
}
export function removeVar(name) { return edit(p => { const k = p.vars.findIndex(v => up(v.name) === up(name)); if (k < 0) return false; p.vars.splice(k, 1); return true; }); }

// ---- tags
// Why a name can not be a tag (a component's or a chart's), or '' when it can. self: the item id / chart id renamed.
export function tagRefusal(p, tag, self) {
  if (!TAG_RE.test(tag)) return `${JSON.stringify(tag)} is not a tag: a letter, then letters, digits or _ (16 at most), as PE1, CV_IN`;
  if (reserved(tag)) return `${tag} is a reserved word (OP, SYS, TRUE, FALSE, AND, OR, XOR, NOT, RE, FE, ABS, MIN, MAX, S<n>, T<n>)`;
  const u = up(tag), tags = autoTags(p, S.doc.items), ids = new Set(S.doc.items.map(i => i.id));
  for (const [id, t] of tags) if (id !== self && up(t) === u) { const it = S.doc.items.find(i => i.id === id); return `${tag} is the tag of ${it ? it.name : id}`; }
  for (const [id, t] of Object.entries(p.tags)) if (id !== self && up(t) === u && ids.has(id)) return `${tag} is already a tag`;
  const c = p.charts.find(x => x.id !== self && up(x.tag) === u); if (c) return `${tag} is the tag of the sequence ${c.name}`;
  if (p.vars.some(v => up(v.name) === u)) return `${tag} is the name of a variable`;
  return '';
}
// rewrite the first part OLD of every name in the program (and the address keys); returns the count
function retag(p, oldU, nw) {
  let n = 0;
  for (const c of p.charts) {
    for (const t of c.trans) { const r = renameRefs(t.cond, (u, dot) => u === oldU && dot ? nw : null); t.cond = r.text; n += r.n; }
    for (const s of c.steps) for (const a of s.actions) {
      if (a.expr) { const r = renameRefs(a.expr, (u, dot) => u === oldU && dot ? nw : null); a.expr = r.text; n += r.n; }
      if (a.sig && a.sig.includes('.') && up(a.sig.split('.')[0]) === oldU) { a.sig = nw + a.sig.slice(a.sig.indexOf('.')); n++; }
    }
  }
  const addr = {};
  for (const [k, v] of Object.entries(p.addr)) { const [h, ...r] = k.split('.'); addr[h === oldU ? [up(nw), ...r].join('.') : k] = v; }
  p.addr = addr;
  return n;
}
// Rename a component's tag: every reference is rewritten (one Undo step). → { ok, renamed, msg }
export function renameTag(itemId, tag) {
  const it = S.doc.items.find(i => i.id === itemId);
  if (!it) return { ok: false, renamed: 0, msg: `no component ${itemId}` };
  const old = autoTags(prog(), S.doc.items).get(itemId);
  if (!old) return { ok: false, renamed: 0, msg: `${it.name} has no signals, so it has no tag` };
  tag = String(tag == null ? '' : tag).trim();
  if (tag === old) return { ok: true, renamed: 0, msg: '' };
  if (locked()) { lockMsg(); return { ok: false, renamed: 0, msg: 'Simulation in progress. Click Reset (Home) to edit.' }; }
  let n = 0, msg = '';
  const r = edit(p => {
    // every component keeps the tag it is shown with (R10-17): pinned before this one's name (or a deleted
    // component's) is freed, so renaming PE1 → PE9 leaves PE2 and PE3 as they are (one Undo step with the rename)
    for (const [id, t] of autoTags(p, S.doc.items)) if (!p.tags[id]) p.tags[id] = t;
    // the addresses of deleted components go first, so the tag taken over does not revive one (R10-12)
    dropOrphanAddrs(S.doc.items, p);
    // a stale entry of a deleted component with this name goes: the user re-points the tag
    const ids = new Set(S.doc.items.map(i => i.id));
    for (const [id, t] of Object.entries(p.tags)) if (!ids.has(id) && up(t) === up(tag)) delete p.tags[id];
    msg = tagRefusal(p, tag, itemId); if (msg) return false;
    n = up(old) === up(tag) ? 0 : retag(p, up(old), tag);
    p.tags[itemId] = tag;
    return true;
  });
  if (!r) return { ok: false, renamed: 0, msg: msg || 'not renamed' };
  // forces follow the tag (runtime only)
  if (world.forces && up(old) !== up(tag)) for (const [k, v] of [...world.forces]) { const [h, ...rest] = k.split('.'); if (h === up(old)) { world.forces.delete(k); world.forces.set([up(tag), ...rest].join('.'), v); } }
  return { ok: true, renamed: n, msg: '' };
}
export function renameChartTag(cid, tag) {
  const c = chartById(cid); if (!c) return { ok: false, renamed: 0, msg: `no sequence ${cid}` };
  tag = String(tag == null ? '' : tag).trim();
  if (tag === c.tag) return { ok: true, renamed: 0, msg: '' };
  if (locked()) { lockMsg(); return { ok: false, renamed: 0, msg: 'Simulation in progress. Click Reset (Home) to edit.' }; }
  let n = 0, msg = '';
  const r = edit(p => { const x = inChart(p, cid); msg = tagRefusal(p, tag, cid); if (msg) return false; n = retagChartIn(p, x, tag); return true; });
  return r ? { ok: true, renamed: n, msg: '' } : { ok: false, renamed: 0, msg: msg || 'not renamed' };
}

// (on a draft) chart x of program p gets tag; every SEQ… reference is rewritten. → the count
export function retagChartIn(p, x, tag) {
  const oldU = up(x.tag); let n = 0;
  if (oldU !== up(tag)) for (const y of p.charts) n += rewriteAll(y, parts => up(parts[0]) === oldU && parts.length > 1 ? [tag, ...parts.slice(1)] : null);
  x.tag = tag; return n;
}

// ---- PLC addresses
// Why addr can not be the address of key in this program, or ''.
export function addrRefusal(p, key, addr) {
  const k = up(key), rows = tagTable(S.doc.items, p), row = rows.find(r => r.key === k);
  if (!row) return `no signal ${key} (the I/O Tags tab lists the signals)`;
  const a = up(String(addr).trim()), cls = addrClass(p.addrStyle, a);
  if (!cls) return `${addr} is not a ${p.addrStyle === 'mitsubishi' ? 'Mitsubishi' : 'Siemens'} address: ${p.addrStyle === 'mitsubishi' ? 'X0 (inputs, octal), Y0 (outputs, octal), D100 (analog in), D200 (analog out)' : 'I0.0 (inputs), Q0.0 (outputs), IW64 (analog in), QW64 (analog out)'}`;
  const want = row.phys ? [row.phys] : row.dir === 'in' ? ['di', 'ai'] : ['dq', 'aq'];
  const fits = want.includes(cls) || (p.addrStyle === 'mitsubishi' && /^D/.test(a) && want.some(w => w === 'ai' || w === 'aq'));
  if (!fits) return `${k} is ${row.dir === 'in' ? 'an input' : 'an output'}${row.phys ? ` (${row.phys.toUpperCase()})` : ''}: ${a} is ${{ di: 'a digital input', dq: 'a digital output', ai: 'an analog input', aq: 'an analog output' }[cls]} address`;
  // an address kept for a signal no longer in the table (a deleted component's, until the next commit drops it) is free
  const other = Object.entries(p.addr).find(([kk, v]) => v === a && kk !== k && rows.some(r => r.key === kk));
  if (other) return `${a} is already the address of ${other[0]}`;
  return '';
}
export function setAddr(key, addr) {
  const k = up(key); let msg = '';
  if (locked()) { lockMsg(); return { ok: false, msg: 'Simulation in progress. Click Reset (Home) to edit.' }; }
  const r = edit(p => {
    if (addr == null || String(addr).trim() === '') { if (!(k in p.addr)) return true; delete p.addr[k]; return true; }
    msg = addrRefusal(p, k, addr); if (msg) return false;
    dropOrphanAddrs(S.doc.items, p); // an orphan holding this address goes first (finish keeps the first of two)
    p.addr[k] = up(String(addr).trim()); return true;
  });
  return { ok: !!r, msg };
}
// The address style; addresses that do not fit the new style are cleared. → { cleared }
export function setAddrStyle(style) {
  let cleared = 0;
  const r = edit(p => {
    p.addrStyle = style === 'mitsubishi' ? 'mitsubishi' : 'siemens';
    for (const [k, a] of Object.entries(p.addr)) if (!addrClass(p.addrStyle, a)) { delete p.addr[k]; cleared++; }
    return true;
  });
  return r ? { cleared } : null;
}
// Number the PLC addresses (§3.4) in the style (default: the program's); all: every signal a PLC would wire, else
// only those the program names. → { style, di, dq, ai, aq, capacity, short }
export function assignAddrs(style, all = false) {
  let rep = null;
  const r = edit(p => {
    const st = style || p.addrStyle, plan = addrPlan(S.doc.items, p, st, all);
    p.addrStyle = plan.report.style; p.addr = plan.addr; rep = plan.report; return true;
  });
  return r ? rep : null;
}

// ---- the whole program
export function setAuto(on) { return edit(p => { p.auto = !!on; return true; }); }
// Replace the program by its text (one Undo step). → { ok, errors: [{ line, col, msg }], problems } (errors: nothing
// changed; problems: progProblems of the program now, which runs with its warnings and skips charts with errors)
export function setText(text) {
  const { prog: p, errors } = textToProg(text, prog());
  if (errors.length) return { ok: false, errors, problems: [] };
  const r = edit(q => { q.auto = p.auto; q.vars = p.vars; q.charts = p.charts; return true; });
  return { ok: !!r, errors: [], problems: progProblems(prog(), S.doc.items, S.doc.logic) };
}
// A copy of the program to change (the API checks a draft, then stores it with replaceProg: one Undo step).
export const draft = () => JSON.parse(J(prog()));
// Store a whole program (a draft) as it is: one Undo step (none when nothing changed); falsy when refused.
export function replaceProg(p) { return edit(q => { for (const k of Object.keys(q)) delete q[k]; Object.assign(q, JSON.parse(J(p))); return true; }); }
// Replace the whole program (templates, the API).
export function setProg(p) { return !!edit(q => { const f = fixProg(p); Object.assign(q, { auto: f.auto, vars: f.vars, charts: f.charts, ...(p && p.tags ? { tags: f.tags } : {}), ...(p && p.addr ? { addr: f.addr, addrStyle: f.addrStyle } : {}) }); return true; }); }
export { VAR_RE };
