// The public API for scripts and AI agents: window.sim. Each namespace is a file of this folder; every
// function is declared once with its description (def() in core.js), and this file builds the object:
// sim.<ns>.<fn>, each call checked against its description (argument types, the mode) and any failure
// turned into a SimError with a code. sim.describe() lists every function; docs/API.md is generated from it
// (npm run docs). window.__app stays as the tests' handle on the internals.
import { CODES, PassOn, REG, SimError, batchQ, check, curSub, def, guardMode, stopErrOf, trackCall } from './core.js';
import { describeAll, entryName } from './describe.js';
import { S, agent, holdUndo, reapHolds } from '../core/state.js';
import { emitError } from './app.js';
import { flushRunEvents } from '../document/playback.js';
import './line.js';
import './mates.js';
import './run.js';
import './logic.js';
import './seq.js';
import './io.js';
import './seq-templates.js';
import './view.js';
import './record.js';
import './assembly.js';
import './part.js';
import './library.js';
import './help.js';
import './measure.js';

def('', 'describe', {
  summary: "Every function of the API with its description: name, summary, the modes it works in (null: any), params ({ name, type, required, default, desc }; names like opts.x are fields of the options object opts), returns, async (true: it always returns a Promise; false: never), and an example. Plain JSON, the source of docs/API.md and the Help topic \"API cho agent\" (the one place the API describes itself). With a namespace ('logic' or 'sim.logic') only that namespace; with a function name ('logic.add' or 'sim.logic.add') a list of that one function. Always a list; a name that names nothing (also '') is NOT_FOUND.",
  params: [{ name: 'name', type: 'string', key: true, desc: "A namespace ('app', 'line', 'mates', 'run', 'logic', 'seq', 'io', 'view', 'record', 'assembly', 'part', 'library', 'help', 'measure', also 'sim.line') or one function ('line.add', 'sim.line.add', 'describe')" }],
  returns: "[{ name, namespace, summary, modes, params, returns, async, example }] (namespace: the namespace of sim the function is in, 'line' for sim.line.add; null for the one top-level function, sim.describe itself)",
  example: "sim.describe('mates').map(f => f.name); sim.describe('line.add')[0].params",
}, ns => {
  const all = describeAll(); if (ns == null) return all;
  const n = String(ns).replace(/^sim\./, '');
  if (n && REG.some(e => e.ns === n)) return all.filter(e => e.namespace === n);
  const one = n ? all.filter(e => e.name === 'sim.' + n) : [];
  if (one.length) return one;
  throw new SimError('NOT_FOUND', `sim.describe: no namespace or function ${ns}. Namespaces: ${[...new Set(REG.map(e => e.ns).filter(Boolean))].join(', ')}; a function: '<namespace>.<name>', e.g. 'line.add'`);
});

const toSim = (full, err) => {
  const e = err instanceof SimError ? err : new SimError('INTERNAL', `${full}: ${err && err.message ? err.message : String(err)}`);
  if (!e.reported) { Object.defineProperty(e, 'reported', { value: true }); try { emitError({ source: 'api', fn: full, code: e.code, message: e.message }); } catch (_) { } }
  return e;
};
// One function, one kind of result: a function described as returning a Promise always returns one (its
// argument and mode errors reject it too); the others never return one.
// The calls that only read (and listen): they work while a stopped batch is being taken back. Every other call made then
// is refused with the stop's code (core.js stopErrOf), as it would join the batch that is being taken back.
const READS = new Set(['sim.describe', 'sim.app.state', 'sim.app.version', 'sim.app.on', 'sim.app.off']);
function wrap(e) {
  const full = entryName(e), async = /^Promise/.test(e.meta.returns || ''), reads = READS.has(full);
  const out = err => err instanceof PassOn ? err.err : toSim(full, err);
  // A call that fails changes nothing, so it leaves rev (sim.app.state().rev) as it was and fires no 'change'
  // (a refused command may have opened and cancelled a PropertyManager on the way). Synchronous failures only:
  // while a Promise is pending the user or another call may change the document for real.
  // The Undo cap is held until the call ends (its Promise settles), so the steps it groups by their index in the
  // stack (oneStep, partStep, batch) stay right with a full history. Inside a batch every Promise the call returns
  // is tracked, a rejected one for an argument or mode error too (core.js trackCall).
  const f = (...args) => {
    reapHolds(); // safety: a hold whose owner is gone (a Modify box of a sketch no longer edited) ends here at the latest
    const rev0 = S.rev, calls = batchQ.calls, owner = calls ? curSub() : null, end = holdUndo();
    let working = false;
    agent.api++; // the UI events this call dispatches (a toolbar button it clicks) are the API's, not the person's
    try {
      if (!reads) { const x = stopErrOf(calls, full, true); if (x) throw x; }
      args = check(full, e.meta, args);
      guardMode(full, e.meta.modes);
      const r = e.fn(...args);
      if (r && typeof r.then === 'function') {
        // a call of a batch that was stopped meanwhile: what it did was taken back, so it says so (whatever it found)
        const pr = r.then(v => { end(); const x = stopErrOf(calls, full); if (x) throw toSim(full, x); return v; }, err => { end(); throw stopErrOf(calls, full) ? toSim(full, stopErrOf(calls, full)) : out(err); });
        working = true; return trackCall(pr, calls, owner);
      }
      return async ? Promise.resolve(r) : r;
    } catch (err) {
      if (!(err instanceof PassOn) && S.rev !== rev0) S.rev = rev0;
      if (async) return trackCall(Promise.reject(out(err)), calls, owner); throw out(err);
    } finally { agent.api--; if (!working) end(); try { flushRunEvents(); } catch (_) { } } // events a call made (sim.run.trigger's inspect...) reach 'event' listeners (C105)
  };
  Object.defineProperty(f, 'name', { value: e.name });
  return Object.freeze(f);
}
const sim = { SimError, errorCodes: { ...CODES } };
for (const e of REG) {
  if (!e.ns) { sim[e.name] = wrap(e); continue; }
  (sim[e.ns] || (sim[e.ns] = {}))[e.name] = wrap(e);
}
for (const k of Object.keys(sim)) if (k !== 'SimError' && typeof sim[k] === 'object') Object.freeze(sim[k]);
Object.freeze(sim.errorCodes);
export default Object.freeze(sim);
