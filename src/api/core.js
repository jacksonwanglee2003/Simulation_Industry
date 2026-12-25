// The public API's plumbing: SimError, the registry that keeps every function with its description
// (one source of truth for sim.describe(), the Help panel and docs/API.md), argument checks, the mode
// guard and helpers that turn the app's internals into plain JSON (mm, degrees, seconds, Z up).
//
// A function is declared once with def(ns, name, meta, fn):
//   meta = { summary, modes?, params: [{ name, type, required, default, desc }], returns, example }
// Params named 'opts.x' are fields of the options object given as the positional param 'opts'.
// The wrapper checks the params against their types, checks the mode (modes: the modes the function works
// in; others throw WRONG_MODE with the call that switches), and turns any other exception into a SimError.
import * as THREE from 'three';
import { S } from '../core/state.js';
import { locked } from '../document/query.js';
import { onToast } from '../ui/dialogs.js';
import { world } from '../viewport/scene.js';

// Every SimError has details: { retry, fix? }. retry: true only for BUSY (the same call can work once the other
// command has finished); fix: the call that makes the state right first, when there is one (from the message's
// "Call sim.x(...)" or given). details may hold more (for example the code's own facts).
const fixIn = msg => { const m = /\bCall (sim\.[\w.]+\((?:[^()]|\([^()]*\))*\))/.exec(String(msg || '')); return m ? m[1] : null; };
export class SimError extends Error {
  constructor(code, message, details) {
    super(message); this.name = 'SimError'; this.code = code;
    const fix = (details && details.fix) || fixIn(message);
    this.details = { retry: code === 'BUSY', ...(fix ? { fix } : {}), ...(details || {}) };
  }
  toJSON() { return { name: 'SimError', code: this.code, message: this.message, details: this.details }; }
}
// Every error code the API throws, with what it means (listed in describe() and the docs). Only BUSY is worth
// retrying as it is (details.retry true); for the others change the call or do details.fix first.
export const CODES = {
  BAD_ARG: 'An argument is missing, of the wrong type (a non-finite number, a number given as a string, a yes / no value that is not true or false, a blank name) or out of its range (a depth or radius not above 0, an axis position past its travel, a timer under 0.05 s). The message names it and says what it takes. Change the call; nothing was changed.',
  NOT_FOUND: 'No item, mate, feature, rule, topic or library component has that id or name (or no function has that name). Change the call; nothing was changed.',
  WRONG_MODE: 'The function works in other modes. details.fix is the sim.app.setMode(...) call that switches. Nothing was changed.',
  RUNNING: 'The simulation is running or stands paused mid-run, and edits wait for the design: details.fix is sim.run.reset() (it ends the run and puts the design back). A paused run never ends by itself, so do not retry without it. Nothing was changed.',
  BUSY: 'Another command is still working (a Part command whose Promise has not settled, a batch that is ending, or the CAD kernel took too long). Retry the same call once that Promise has settled (details.retry is true). Nothing was changed.',
  REFUSED: 'The app refused the command, for the reason in the message (the same reason the user would see): the state is not right for it (for example no sketch is open, a PropertyManager is open, the component is fixed), the mates do not allow it, or the values, each in its range, do not work together on this geometry (the CAD kernel can not build the feature, the sketch can not take the dimension). Retrying the same call does not help; do details.fix (or what the message says) first. Nothing was changed.',
  ABORTED: 'The person at the app pressed Stop on the "Agent working…" bar while your sim.app.batch worked: the batch was stopped and everything it changed was taken back (as when it fails). A call your fn made that settles after the stop rejects with ABORTED too, and so does any call made while the batch is being taken back (details.stopping true: a client that was not working in that batch tries again once sim.app.state().batch is false). Do not retry as it is (details.retry is false): the person wants the app back, so look at the document (sim.app.state(), the lists) and ask or wait before working again.',
  TIMEOUT: 'A sim.app.batch worked longer than its time limit (opts.timeout, 120 s by default): it was stopped and everything it changed was taken back (as when it fails). A call your fn made that settles after the stop rejects with TIMEOUT too, and so does any call made while the batch is being taken back (details.stopping true: a client that was not working in that batch tries again once sim.app.state().batch is false). Usually fn waited for something that only comes after the batch ends (a \'change\' or \'batch\' event, the person): never await that inside fn. Fix fn (or give a longer opts.timeout for long kernel work) before you retry (details.retry is false).',
  UNSUPPORTED: 'This browser cannot do it (for example no video recording or no WebGL picture).',
  INTERNAL: 'Something unexpected failed inside the app. The message has the original error.',
};
export const fail = (code, msg, details) => { throw new SimError(code, msg, details); };
// An error the caller's own code threw (inside sim.app.batch): the wrapper passes it on unchanged.
export class PassOn { constructor(err) { this.err = err; } }
export const passOn = e => e instanceof SimError ? e : new PassOn(e);

// ---- the registry
export const REG = [];
const TYPES = new Set(['string', 'number', 'boolean', 'object', 'array', 'any', 'function', 'number[3]', 'string[]', 'object[]']);
// A parameter with no description of its own gets the plain one its name says: an options object or a patch lists its
// fields, a positional id says what it is the id of (by namespace).
const ID_OF = { line: 'Component id (sim.line.list())', assembly: 'Component id (sim.assembly.list())', library: 'Library component id (sim.library.list())', part: 'Feature or sketch id or name (sim.part.get().features)' };
function describeParams(ns, meta) {
  for (const p of meta.params || []) {
    if (p.desc) continue;
    const subs = meta.params.filter(q => q.name.startsWith(p.name + '.')).map(q => q.name.slice(p.name.length + 1));
    if (p.name === 'id' && ID_OF[ns]) p.desc = ID_OF[ns];
    else if (subs.length) p.desc = `${p.name === 'patch' ? 'The fields to change (the others stay)' : p.name === 'opts' ? 'Options' : 'Fields'}: ${subs.join(', ')}`;
  }
}
export function def(ns, name, meta, fn) {
  for (const p of meta.params || []) if (!p.type.split('|').every(t => TYPES.has(t))) throw new Error(`api ${ns}.${name}: bad type ${p.type}`);
  describeParams(ns, meta);
  REG.push({ ns, name, meta, fn });
}

// ---- values
const r = (x, k = 1e4) => { const v = Math.round(x * k) / k; return Object.is(v, -0) || Math.abs(v) < 1e-9 ? 0 : v; };
export const round = r;
export const vec = v => [r(v.x), r(v.y), r(v.z)];
export const arr3 = a => a.map(x => r(+x));
const D = 180 / Math.PI;
// World pose of a component: origin (mm) and ZYX Euler angles (degrees), as the Properties panel shows them.
export function worldPose(id) {
  const rt = world.rt.get(id); if (!rt) return null;
  rt.g.updateWorldMatrix(true, false);
  const p = new THREE.Vector3(), q = new THREE.Quaternion(); rt.g.matrixWorld.decompose(p, q, new THREE.Vector3());
  const root = new THREE.Quaternion(); world.root.getWorldQuaternion(root);
  const e = new THREE.Euler().setFromQuaternion(root.invert().multiply(q), 'ZYX');
  const rp = world.root.worldToLocal(p.clone());
  return { pos: vec(rp), rot: [r(e.x * D, 1e3), r(e.y * D, 1e3), r(e.z * D, 1e3)] };
}
export const clone = o => o == null ? o : JSON.parse(JSON.stringify(o));

// ---- argument checks
const typeOf = v => Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v;
function fits(v, t) {
  if (t === 'any') return true;
  if (t === 'number[3]') return Array.isArray(v) && v.length === 3 && v.every(x => typeof x === 'number' && Number.isFinite(x));
  if (t === 'string[]') return Array.isArray(v) && v.every(x => typeof x === 'string');
  if (t === 'object[]') return Array.isArray(v) && v.every(x => x && typeof x === 'object' && !Array.isArray(x));
  if (t === 'number') return typeof v === 'number' && Number.isFinite(v);
  if (t === 'object') return v && typeof v === 'object' && !Array.isArray(v);
  return typeOf(v) === t;
}
// A value as a message shows it: Infinity, NaN, "45" (a string in quotes), null, an object's type.
export const shown = v => typeof v === 'number' ? String(v) : typeof v === 'string' ? JSON.stringify(v.length > 40 ? v.slice(0, 40) + '…' : v) : typeOf(v);
// Why v does not fit any of the types: for an array of objects, which element is wrong.
function misfit(full, name, v, type) {
  const ts = type.split('|');
  if (ts.length === 1 && ts[0] === 'number') return `${full}: ${name} must be a finite number, got ${shown(v)}`;
  if (ts.length === 1 && ts[0] === 'boolean') return `${full}: ${name} must be true or false, got ${shown(v)}`;
  if (Array.isArray(v) && ts.includes('object[]')) { const i = v.findIndex(x => !(x && typeof x === 'object' && !Array.isArray(x))); if (i >= 0) return `${full}: ${name}[${i}] must be an object, not ${typeOf(v[i])}`; }
  if (Array.isArray(v) && ts.includes('string[]')) { const i = v.findIndex(x => typeof x !== 'string'); if (i >= 0) return `${full}: ${name}[${i}] must be a string, not ${typeOf(v[i])}`; }
  if (Array.isArray(v) && ts.includes('number[3]')) return `${full}: ${name} must be number[3] ([x, y, z]: 3 finite numbers), got [${v.slice(0, 4).map(shown).join(', ')}${v.length > 4 ? ', …' : ''}]`;
  return `${full}: ${name} must be ${type.replace(/\|/g, ' or ')}, not ${typeOf(v)}`;
}
// ---- numbers: every number an argument holds is finite, at any depth (an entity's r, a rule's wait s, a field of
// params): NaN and ±Infinity are BAD_ARG ("must be a finite number, got Infinity"), as JSON can not carry them either.
// Documents (a .part.json, an .asm.json, a library file: params marked doc) are read as Open reads a file.
function finiteDeep(full, path, v, seen = new Set()) {
  if (typeof v === 'number') { if (!Number.isFinite(v)) fail('BAD_ARG', `${full}: ${path} must be a finite number, got ${shown(v)}`); return; }
  if (!v || typeof v !== 'object' || seen.has(v) || seen.size > 2000) return;
  const proto = Object.getPrototypeOf(v); if (!Array.isArray(v) && proto !== Object.prototype && proto !== null) return;
  seen.add(v);
  if (Array.isArray(v)) v.forEach((x, i) => finiteDeep(full, `${path}[${i}]`, x, seen));
  else for (const k of Object.keys(v)) finiteDeep(full, `${path}.${k}`, v[k], seen);
}
// A number field that the param table can not type (a field of an entity, a rule, a feature): a finite number, in range.
// num(full, 'entities[0].r', v, { gt: 0 }) → v, or BAD_ARG "… must be a finite number above 0, got -5".
export function num(full, name, v, { gt, min, max, lt, int } = {}) {
  const range = [gt != null ? `above ${gt}` : min != null ? `at least ${min}` : '', lt != null ? `below ${lt}` : max != null ? `at most ${max}` : ''].filter(Boolean).join(' and ');
  const what = `${int ? 'a whole number' : 'a finite number'}${range ? ' ' + range : ''}`;
  if (typeof v !== 'number' || !Number.isFinite(v) || (int && !Number.isInteger(v)) || (gt != null && !(v > gt)) || (min != null && !(v >= min)) || (lt != null && !(v < lt)) || (max != null && !(v <= max)))
    fail('BAD_ARG', `${full}: ${name} must be ${what}, got ${shown(v)}`);
  return v;
}
// A yes / no field that the param table can not type (a feature's flip, an entity's construction): true or false only.
// Never a string or a number ("false" would read as true): bool(full, 'opts.flip', v) → v, or BAD_ARG.
export function bool(full, name, v) {
  if (typeof v !== 'boolean') fail('BAD_ARG', `${full}: ${name} must be true or false, got ${shown(v)}`);
  return v;
}
// ---- names: one rule for every name or title an argument gives (a component, rule, sub-assembly, position, part,
// sketch, feature, document...): it is trimmed; a blank one ('', '  ') is BAD_ARG; left out, the call's default is used.
// A param named name / title (or x.name / x.title) is such a name unless marked key: true (a key looked up, as in
// sim.describe(name) or sim.view.set(name)).
const isName = p => p.type === 'string' && !p.key && /(^|\.)(name|title)$/.test(p.name);
export function nameArg(full, label, v) {
  if (v == null) return v;
  if (typeof v !== 'string') fail('BAD_ARG', `${full}: ${label} must be a string, not ${typeOf(v)}`);
  const t = v.trim(); if (!t) fail('BAD_ARG', `${full}: ${label} must not be blank (names are trimmed; leave it out for the default)`);
  return t;
}
// Checks the arguments against the params and returns them, names trimmed (a copy of an options object when one is).
// null for an optional argument is taken as left out (C102: a JSON or Python bridge sends null / None for an option it
// omits): the handler gets undefined, so its default applies; so does a field of opts given as null (dropped from the
// copy). A field of a patch keeps its null (the handler decides what it means).
export function check(full, meta, args) {
  const pos = (meta.params || []).filter(p => !p.name.includes('.'));
  const out = args.slice();
  pos.forEach((p, i) => {
    const v = args[i];
    if (v === undefined || v === null) { if (p.required) fail('BAD_ARG', `${full}: ${p.name} is required (${p.type}). ${p.desc || ''}`.trim()); if (i < out.length) out[i] = undefined; return; }
    if (!p.type.split('|').some(t => fits(v, t))) fail('BAD_ARG', misfit(full, p.name, v, p.type));
    if (isName(p)) out[i] = nameArg(full, p.name, v);
    const subs = (meta.params || []).filter(q => q.name.startsWith(p.name + '.'));
    if (subs.length && fits(v, 'object')) {
      const known = new Set(subs.map(q => q.name.slice(p.name.length + 1)));
      for (const k of Object.keys(v)) if (!known.has(k)) fail('BAD_ARG', `${full}: unknown option ${p.name}.${k}. Options: ${[...known].join(', ')}`);
      for (const q of subs) {
        const k = q.name.slice(p.name.length + 1), x = v[k];
        if (x === undefined || x === null) {
          if (q.required) fail('BAD_ARG', `${full}: ${q.name} is required (${q.type}). ${q.desc || ''}`.trim());
          if (x === null && p.name === 'opts') { const o2 = { ...out[i] }; delete o2[k]; out[i] = o2; }
          continue;
        }
        if (!q.type.split('|').some(t => fits(x, t))) fail('BAD_ARG', misfit(full, q.name, x, q.type));
        if (!q.doc) finiteDeep(full, q.name, x);
        if (isName(q)) { const t = nameArg(full, q.name, x); if (t !== x) out[i] = { ...(out[i] === v ? v : out[i]), [k]: t }; }
      }
    } else if (!p.doc) finiteDeep(full, p.name, v);
  });
  if (args.length > pos.length && args.slice(pos.length).some(a => a !== undefined)) fail('BAD_ARG', `${full} takes ${pos.length} argument${pos.length === 1 ? '' : 's'} (${pos.map(p => p.name).join(', ') || 'none'})`);
  return out;
}
export const oneOf = (full, name, v, list) => { if (!list.includes(v)) fail('BAD_ARG', `${full}: ${name} must be one of ${list.map(x => JSON.stringify(x)).join(', ')}, not ${JSON.stringify(v)}`); return v; };

// ---- modes
// The API's names for the app's environments: 'line' (Layout), 'assembly', 'library' (the Library
// environment, where components get motion) and 'part'.
export function mode() {
  if (S.mode === 'part') return 'part';
  if (S.mode === 'design') return S.design && S.design.env === 'asm' ? 'assembly' : 'library';
  return 'line';
}
export const MODES = ['line', 'assembly', 'library', 'part'];
export function guardMode(full, modes) {
  if (!modes || modes.includes(mode())) return;
  fail('WRONG_MODE', `${full} works in ${modes.map(m => `'${m}'`).join(' or ')} mode, and the app is in '${mode()}' mode. Call sim.app.setMode('${modes[0]}') first.`);
}
// Edits are refused (RUNNING) while a simulation runs or stands paused mid-run, as the app refuses them (the
// run's poses are not the design's). sim.run.reset() puts the design back.
// The Part calls that return a Promise run one after another (part.js); while one of them is still working,
// a call that changes the part or leaves the Part environment throws BUSY.
// rev: the rev published (sim.app.state().rev, 'change' events) while Part calls are pending: it stays where it was
// when the first of them started, and moves on (one 'change') when the last has settled. A call that fails and is
// rolled back so never shows a rev that is then taken back: the published rev only goes up, and no value is used twice.
export const partQ = { pending: 0, rev: 0 };
// A batch (sim.app.batch) holds the published rev the same way while its fn works: one 'change' when it ends, none
// when it fails and its roll-back leaves the document as it was.
// epoch: goes up when an outermost batch starts and when it ends, so what is left of an older one (a nested batch whose
// fn still works after the outermost ended) can tell it is stale. halt: a Promise that resolves when the outermost batch
// ends (with its stop's error, ABORTED or TIMEOUT, when it was stopped): a nested batch still waiting then stops waiting.
export const batchQ = { n: 0, rev: 0, calls: null, subs: [], closing: false, signal: null, epoch: 0, halt: null };
// A batch that was stopped (Stop, its time limit: app.js) marks its list of calls dead (calls.dead: the SimError,
// ABORTED or TIMEOUT). A call of that batch that settles later rejects with it (index.js wrap), a call made while the
// batch is taken back is refused with it, and a Part call of it checks before it changes the part (part.js live).
// stopErrOf(L, full): the error for one call of the list L (null when L is not dead).
// now: the call is being made while the stopped batch is taken back (the stop window), not one of it settling later.
// It may come from that batch's fn or from another client (plain JS can not tell them apart), so its message says
// what to do in both cases (S10): the batch's fn stops (its signal is aborted); another client tries again once
// sim.app.state().batch is false.
export const stopErrOf = (L, full, now = false) => !(L && L.dead) ? null : now
  ? new SimError(L.dead.code, `${full}: refused, nothing changed: a batch is being stopped and taken back (${L.dead.code === 'TIMEOUT' ? 'it took longer than its time limit' : 'the person at the app pressed Stop'}). From that batch's fn: stop working (its signal is aborted) and do not retry as it is. From any other client: try again when sim.app.state().batch is false (at most about 10 s; or wait for the 'batch' event with state 'end').`, { retry: false, stopping: true })
  : new SimError(L.dead.code, `${full}: ${L.dead.code === 'TIMEOUT' ? 'the batch it was made in took longer than its time limit' : 'the person pressed Stop on the batch it was made in'}, so it was stopped and taken back: this call changed nothing that stays.`, { retry: false });
// One batch at a time is a transaction: the outermost one. A batch started while it is open (from its fn, before or
// after an await, or from anywhere else) joins it: its changes are part of the outermost batch's one Undo step and it
// never takes anything back on its own. Every call made while the outermost batch is open is tracked in its list
// (batchQ.calls), and it waits for all of them. Who answers for a call's failure (its owner):
// subs: the batches whose fn is running synchronously right now (the JS call stack), innermost last; null stands for
// the outermost batch. A call made while a nested batch's fn runs synchronously (before fn's first await) is that
// nested batch's: its unhandled failure rejects the nested batch's Promise (which is itself a call of the batch that
// started it, so a handler on it contains the failure). Every other call is the outermost batch's (owner null): a
// call made after an await, in a timer or from outside. Plain JS has no async context, so nothing finer is guessed.
// closing: the outermost batch has stopped waiting (it is ending or being taken back): a batch started now is BUSY.
export const curSub = () => batchQ.subs.length ? batchQ.subs[batchQ.subs.length - 1] : null;
// The calls that return a Promise made while a batch is open (index.js wrap tracks them in batchQ.calls, its argument
// and mode errors included): the outermost batch waits for every one of them before it ends (they are part of its one
// Undo step), and one of them that fails fails the batch (all of it is taken back), unless a rejection handler was
// attached to its Promise: then the failure is fn's to handle. A handler is anything that would see the rejection:
// await (in a try / catch or not: an await fn does not catch makes fn throw), .catch(f), .then(f, g), Promise.all and
// the like, also on a Promise made from it by .then / .finally. finally() alone handles nothing.
// The Promise the caller gets is a CallPromise that notes this; the batch's own waiting does not count.
const NOTE = new WeakMap(), pthen = Promise.prototype.then;
export class CallPromise extends Promise {
  then(a, b) {
    const c = NOTE.get(this);
    if (c && !c.quiet && typeof b === 'function') c.handled = true;
    const d = super.then(a, b);
    if (c && d instanceof CallPromise) NOTE.set(d, c);
    return d;
  }
  finally(f) {
    const c = NOTE.get(this); if (c) c.quiet++;
    try { return super.finally(f); } finally { if (c) c.quiet--; }
  }
}
// p: the call's Promise; L: batchQ.calls when the call started (so the outermost batch's own Promise is never in its
// own list); owner: curSub() when the call started. Returns the Promise to give the caller (p itself outside a batch).
export function trackCall(p, L, owner = null) {
  if (!L || L !== batchQ.calls) return p;
  const c = { handled: false, quiet: 0, owner };
  const w = new CallPromise((res, rej) => pthen.call(p, res, rej));
  NOTE.set(w, c);
  // settled: null when it worked, { e } when it failed (the batch waits on this, which is no handler of fn's)
  c.settled = new Promise(res => pthen.call(w, () => res(null), e => res({ e })));
  L.push(c);
  return w;
}
export const publicRev = () => batchQ.n ? batchQ.rev : partQ.pending ? partQ.rev : S.rev;
export const partFree = full => { if (partQ.pending) fail('BUSY', `${full}: another Part command is still working. Await its Promise first.`); };
// A batch stays in one mode (S6): while a batch is working (sim.app.batch, also when the call comes from outside
// its fn), a call that switches the environment or opens another document there is REFUSED, so the batch's changes
// stay one Undo step. Nothing is changed.
export function noSwitch(full) {
  if (batchQ.n) fail('REFUSED', `${full}: a batch is working, and a batch stays in one mode (no setMode, open or close inside it: its changes are one Undo step). Call it after the batch has ended.`);
}
// A call that leaves the open document for another environment (setMode, assembly.open, part.open, library.edit,
// library.openInAssembly, close): refused during a run (RUNNING) and with a Mate PropertyManager open (REFUSED), as
// the calls that open another document are. The app's own buttons end the run / cancel the PropertyManager instead.
export function leaving(full) {
  noSwitch(full); partFree(full); idle(full);
  if (S.mode !== 'part' && S.mate) fail('REFUSED', `${full}: a Mate PropertyManager is open. Call sim.mates.cancel() first.`);
}
export function idle(full) { if (S.mode !== 'part' && S.doc && locked()) fail('RUNNING', `${full}: the simulation is running or paused at ${r(world.t, 100)} s. Call sim.run.reset() first (edits are not allowed during a run).`); }

// ---- what the app said: the toasts during a call, for error messages and results
const heard = [];
onToast(t => { heard.push(t); if (heard.length > 50) heard.shift(); });
export function listen(fn) {
  const n0 = heard.length; let out;
  try { out = fn(); } finally { listen.last = heard.slice(n0); }
  return out;
}
listen.last = [];
// The same for a call that returns a Promise: what the app said until it resolved.
export async function listenAsync(fn) {
  const n0 = heard.length;
  try { return await fn(); } finally { listen.last = heard.slice(n0); }
}
export const said = () => listen.last.length ? listen.last[listen.last.length - 1] : '';
export const lastToast = () => heard.length ? heard[heard.length - 1] : '';

// Wait until fn() is true (polling), or fail with BUSY after ms.
export async function until(fn, ms = 60000, what = 'the command') {
  const t0 = Date.now();
  while (!fn()) { if (Date.now() - t0 > ms) fail('BUSY', `Timed out after ${Math.round(ms / 1000)} s waiting for ${what}`); await new Promise(res => setTimeout(res, 25)); }
}
