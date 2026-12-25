// The public API for scripts and AI agents: window.sim. Each namespace is a file of this folder; every
// function is declared once with its description (def() in core.js), and this file builds the object:
// sim.<ns>.<fn>, each call checked against its description (argument types, the mode) and any failure
// turned into a SimError with a code. sim.describe() lists every function; docs/API.md is generated from it
// (npm run docs). window.__app stays as the tests' handle on the internals.
import { CODES, REG, SimError, check, def, guardMode } from './core.js';
import { describeAll, entryJSON, entryName } from './describe.js';
import { API_VERSION, emitError } from './app.js';
import './line.js';
import './mates.js';
import './run.js';
import './logic.js';
import './view.js';
import './record.js';
import './assembly.js';
import './part.js';
import './library.js';
import './help.js';
import './measure.js';

def('', 'describe', {
  summary: "Every function of the API with its description: name, summary, the modes it works in (null: any), params ({ name, type, required, default, desc }; names like opts.x are fields of the options object opts), returns, whether it is async, and an example. Plain JSON, the source of docs/API.md and the Help topic \"API cho agent\". With a namespace ('logic') only that namespace; with a function name ('logic.add' or 'sim.logic.add') a list of that one function. Always a list.",
  params: [{ name: 'name', type: 'string', desc: "A namespace ('app', 'line', 'mates', 'run', 'logic', 'view', 'record', 'assembly', 'part', 'library', 'help', 'measure') or one function ('line.add', 'sim.line.add', 'describe')" }],
  returns: '[{ name, namespace, summary, modes, params, returns, async, example }]',
  example: "sim.describe('mates').map(f => f.name); sim.describe('line.add')[0].params",
}, ns => {
  const all = describeAll(); if (ns == null) return all;
  if (REG.some(e => e.ns === ns)) return all.filter(e => e.namespace === ns);
  const full = 'sim.' + String(ns).replace(/^sim\./, ''), one = all.filter(e => e.name === full);
  if (one.length) return one;
  throw new SimError('NOT_FOUND', `sim.describe: no namespace or function ${ns}. Namespaces: ${[...new Set(REG.map(e => e.ns).filter(Boolean))].join(', ')}; a function: '<namespace>.<name>', e.g. 'line.add'`);
});

const toSim = (full, err) => {
  const e = err instanceof SimError ? err : new SimError('INTERNAL', `${full}: ${err && err.message ? err.message : String(err)}`);
  if (!e.reported) { Object.defineProperty(e, 'reported', { value: true }); try { emitError({ source: 'api', fn: full, code: e.code, message: e.message }); } catch (_) { } }
  return e;
};
function wrap(e) {
  const full = entryName(e);
  const f = (...args) => {
    try {
      check(full, e.meta, args);
      guardMode(full, e.meta.modes);
      const r = e.fn(...args);
      return r && typeof r.then === 'function' ? r.catch(err => { throw toSim(full, err); }) : r;
    } catch (err) { throw toSim(full, err); }
  };
  Object.defineProperty(f, 'name', { value: e.name });
  f.help = () => entryJSON(e);
  return Object.freeze(f);
}
const sim = { version: API_VERSION, SimError, errorCodes: { ...CODES } };
for (const e of REG) {
  if (!e.ns) { sim[e.name] = wrap(e); continue; }
  (sim[e.ns] || (sim[e.ns] = {}))[e.name] = wrap(e);
}
for (const k of Object.keys(sim)) if (k !== 'SimError' && typeof sim[k] === 'object') Object.freeze(sim[k]);
Object.freeze(sim.errorCodes);
export default Object.freeze(sim);
