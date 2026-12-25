// The public API window.sim describes itself completely and fails cleanly:
// - sim.describe(): every function of every namespace has an entry, and every entry is a function; each entry
//   has a summary, typed params (name, type, required, default, desc), returns and an example that calls it;
// - sim.describe(name)[0] gives the entry of describe() (fn.help() is gone: describe is the one reference); docs/API.md is generated from it and up to date;
// - errors are SimErrors with a code from sim.errorCodes and a message that says what to do: bad arguments
//   (types, unknown options, missing ones), unknown ids, the wrong mode (with the setMode call to make), edits
//   during a run (BUSY), refusals with the app's own reason; a failed call changes nothing;
// - results are plain JSON (no three.js objects, no DOM nodes), window.__app is still there.
import fs from 'fs';
import { simPage } from './lib/sim-page.mjs';
import { apiMarkdown, describeBuilt } from '../scripts/gen-api-docs.mjs';
import { EXAMPLE } from '../src/help/content.js';

const P = await simPage(), { ok, sim, w, err, S, A } = P;
ok(sim && typeof sim === 'object' && Object.isFrozen(sim), 'window.sim is there (frozen)');
ok(A && A.S && A.world && A.loadDoc && A.mateOK && A.part && A.asm, 'window.__app is still the tests\' handle, unchanged');
const NS = ['app', 'line', 'mates', 'run', 'view', 'record', 'assembly', 'part', 'library', 'help'];
ok(NS.every(n => sim[n] && typeof sim[n] === 'object' && Object.isFrozen(sim[n])), 'namespaces: ' + NS.join(', '));
const all = sim.describe();
const fnsOf = () => [...NS.flatMap(n => Object.keys(sim[n]).map(k => `sim.${n}.${k}`)), 'sim.describe'];
const names = new Set(all.map(e => e.name));
ok(all.length >= 130, `sim.describe() lists ${all.length} functions`);
ok(fnsOf().every(n => names.has(n)), 'every function of window.sim has a description ' + fnsOf().filter(n => !names.has(n)).join(' '));
ok(all.every(e => { const [, ns, f] = e.name.split('.'); return f ? typeof sim[ns][f] === 'function' : typeof sim[ns] === 'function'; }), 'every description is a function of window.sim');
ok(names.size === all.length, 'no function is described twice');
const TYPES = /^(string|number|boolean|object|array|any|function|number\[3\]|string\[\]|object\[\])(\|(string|number|boolean|object|array|any|function|number\[3\]|string\[\]|object\[\]))*$/;
const bad = all.filter(e => !(e.summary && e.summary.length > 15 && e.returns && e.example && Array.isArray(e.params) && e.params.every(p => p.name && TYPES.test(p.type) && typeof p.required === 'boolean' && 'default' in p && typeof p.desc === 'string')));
ok(!bad.length, 'every entry has a summary, returns, an example and typed params ' + bad.map(e => e.name).join(' '));
const opts = all.flatMap(e => e.params.filter(p => p.name.includes('.')).map(p => [e, p]));
ok(opts.every(([e, p]) => e.params.some(q => q.name === p.name.split('.')[0] && /object/.test(q.type))), `option fields (opts.x) belong to an options object param (${opts.length})`);
const callsIt = e => e.example.includes(e.name.replace(/^sim\./, 'sim.')) || e.example.includes(e.name.split('.').pop() + '(');
ok(all.every(callsIt), 'every example calls its function ' + all.filter(e => !callsIt(e)).map(e => e.name).join(' '));
ok(all.every(e => e.modes === null || (Array.isArray(e.modes) && e.modes.every(m => ['line', 'assembly', 'library', 'part'].includes(m)))), 'modes are null (any) or a list of line, assembly, library, part');
ok(all.filter(e => e.async).every(e => /^Promise/.test(e.returns)) && all.some(e => e.async), 'async functions say they return a Promise');
ok(JSON.stringify(sim.describe('sim.line.add')[0]) === JSON.stringify(all.find(e => e.name === 'sim.line.add')) && JSON.stringify(sim.describe('mates.add')[0]) === JSON.stringify(all.find(e => e.name === 'sim.mates.add')) && sim.mates.add.help === undefined, 'sim.describe(name)[0] gives the same entry as describe() (and fn.help() is gone)');
ok(sim.describe('mates').every(e => e.namespace === 'mates') && sim.describe('mates').length === Object.keys(sim.mates).length, "describe('mates') gives only that namespace");
ok((await err(() => sim.describe('nope'))).code === 'NOT_FOUND', 'describe of an unknown namespace: NOT_FOUND');

// ---- docs/API.md is generated from the same metadata, and is current
const md = fs.readFileSync('docs/API.md', 'utf8');
const gen = apiMarkdown(await describeBuilt(), EXAMPLE);
ok(md === gen, 'docs/API.md is up to date with the API (npm run docs)');
ok(all.every(e => md.includes(`#### ${e.name}\n`)), 'docs/API.md has a section for every function');
ok(Object.keys(sim.errorCodes).every(c => md.includes('`' + c + '`')) && md.includes('## Worked example') && md.includes('## Conventions') && md.includes(EXAMPLE), 'docs/API.md has the conventions, the error codes and the worked example');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
ok(/gen-api-docs/.test(pkg.scripts.docs) && /gen-api-docs/.test(pkg.scripts.build), 'npm run docs and npm run build write docs/API.md');

// ---- error codes
const CODES = Object.keys(sim.errorCodes);
ok(['BAD_ARG', 'NOT_FOUND', 'WRONG_MODE', 'BUSY', 'REFUSED', 'UNSUPPORTED', 'INTERNAL'].every(c => CODES.includes(c)), 'error codes: ' + CODES.join(', '));
const cases = [
  ['a required argument missing', () => sim.line.get(), 'BAD_ARG', /id is required/],
  ['a wrong type', () => sim.line.get(5), 'BAD_ARG', /must be string/],
  ['a vector of the wrong length', () => sim.line.add({ preset: 'conv', pos: [1, 2] }), 'BAD_ARG', /opts\.pos must be number\[3\]/],
  ['an unknown option (a typo)', () => sim.line.add({ preset: 'conv', positon: [0, 0, 0] }), 'BAD_ARG', /unknown option opts\.positon.*Options: preset/],
  ['too many arguments', () => sim.app.state(1), 'BAD_ARG', /takes 0 arguments/],
  ['a value not in the list', () => sim.app.setMode('drawing'), 'BAD_ARG', /'line', 'assembly', 'library', 'part'|"line", "assembly"/],
  ['an unknown preset', () => sim.line.add({ preset: 'nope' }), 'NOT_FOUND', /Presets: conv/],
  ['an unknown parameter', () => sim.line.add({ preset: 'conv', params: { speed: 3 } }), 'BAD_ARG', /no parameter speed\. Parameters: .*\bv\b/],
  ['a parameter below its minimum', () => sim.line.add({ preset: 'conv', params: { L: 10 } }), 'BAD_ARG', /at least 200/],
  ['an unknown component', () => sim.line.get('c-nope'), 'NOT_FOUND', /sim\.line\.list\(\)/],
  ['an unknown mate', () => sim.mates.get('m-nope'), 'NOT_FOUND', /sim\.mates\.list\(\)/],
  ['an unknown mate type', () => sim.mates.add({ type: 'glue', refs: [] }), 'BAD_ARG', /Types: coin/],
  ['the wrong mode', () => sim.assembly.list(), 'WRONG_MODE', /sim\.app\.setMode\('assembly'\)/],
  ['the wrong mode (Part)', () => sim.part.get(), 'WRONG_MODE', /sim\.app\.setMode\('part'\)/],
  ['an unknown topic', () => sim.help.open('nope'), 'NOT_FOUND', /Topics: start/],
  ['an unknown library component', () => sim.library.get('nope'), 'NOT_FOUND', /sim\.library\.list\(\)/],
  ['an async call with a bad argument', () => sim.part.open({ doc: { kind: 'assembly' } }), 'BAD_ARG', /part document/],
];
for (const [what, fn, code, re] of cases) {
  const e = await err(fn);
  ok(e && e instanceof sim.SimError && e.name === 'SimError' && e.code === code && re.test(e.message) && CODES.includes(e.code), `${what}: ${code} · ${e && e.message}`);
}
const je = await err(() => sim.line.get(5));
ok(JSON.parse(JSON.stringify(je)).code === 'BAD_ARG' && JSON.parse(JSON.stringify(je)).message === je.message, 'a SimError turns into plain JSON { code, message }');
ok((await err(() => sim.app.on('change'))).code === 'BAD_ARG', 'a function argument is checked too');
const p = sim.part.open({ doc: { kind: 'x' } }); ok(p && typeof p.then === 'function', 'an async function returns a Promise even when it fails'); await p.catch(() => { });

// ---- BUSY during a run, REFUSED with the app's reason, a failed call changes nothing
const conv = S.doc.items.find(i => i.type === 'conveyor');
sim.run.step(3);
const busy = await err(() => sim.line.update(conv.id, { params: { v: 99 } }));
ok(busy && busy.code === 'RUNNING' && busy.details.fix === 'sim.run.reset()' && /sim\.run\.reset\(\)/.test(busy.message) && /0\.3 s/.test(busy.message), 'an edit during a run: RUNNING (was BUSY), and the message says to call sim.run.reset() ' + (busy && busy.message));
ok((await err(() => sim.mates.add({ type: 'coin', refs: [{ item: conv.id, face: 'top' }, { item: conv.id, face: 'bottom' }] }))).code === 'RUNNING', 'a mate during a run: RUNNING (was BUSY)');
sim.run.reset();
const fixedOne = S.doc.items.find(i => i.fixed) || S.doc.items[0];
sim.line.update(fixedOne.id, { fixed: true });
const ref = await err(() => sim.line.move(fixedOne.id, { by: [10, 0, 0] }));
ok(ref && ref.code === 'REFUSED' && /is fixed/.test(ref.message) && /fixed: false/.test(ref.message), 'moving a fixed component: REFUSED, says to float it (update { fixed: false })');
const before = JSON.stringify(S.doc), u0 = sim.app.state().undo;
const half = await err(() => sim.line.update(conv.id, { name: 'Renamed', params: { v: 77 }, rot: [0, 0, 'x'] }));
ok(half && half.code === 'BAD_ARG' && JSON.stringify(S.doc) === before && sim.app.state().undo === u0, 'a call with one bad field changes nothing (checked before anything is done)');
const self = await err(() => sim.mates.add({ type: 'coin', refs: [{ item: conv.id, face: 'top' }, { item: conv.id, face: 'bottom' }] }));
ok(self && self.code === 'REFUSED' && /same part/i.test(self.message) && JSON.stringify(S.doc.mates) === JSON.parse(before).mates && !S.mate || (self && self.code === 'REFUSED' && !S.mate && S.doc.mates.length === JSON.parse(before).mates.length), 'a mate on one part: REFUSED with the app\'s reason, no mate made, the PropertyManager closed · ' + (self && self.message));
const mo = await err(() => sim.mates.add({ type: 'coin', refs: [{ item: conv.id, face: 'top' }] }));
ok(mo && mo.code === 'BAD_ARG' && /takes 2 selections/.test(mo.message), 'a mate with one selection: BAD_ARG, says how many it takes');

// ---- plain JSON results
const plain = v => v === null || ['string', 'number', 'boolean'].includes(typeof v) || (Array.isArray(v) ? v.every(plain) : typeof v === 'object' && Object.getPrototypeOf(v) === w.Object.prototype && Object.values(v).every(plain));
const samples = [sim.app.state(), sim.app.version(), sim.line.list(), sim.line.get(conv.id), sim.line.types(), sim.line.presets(), sim.mates.list(), sim.mates.types(), sim.mates.features(conv.id), sim.mates.dof(), sim.run.poses(), sim.run.equipment(), sim.run.time(), sim.view.camera(), sim.view.settings(), sim.library.list(), sim.help.topics(), sim.describe(), sim.app.getDocument()];
ok(samples.every(plain), 'results are plain JSON (plain objects, arrays, strings, numbers, booleans)');
ok(samples.every(s => JSON.stringify(JSON.parse(JSON.stringify(s))) === JSON.stringify(s)), 'and survive JSON.stringify unchanged');
ok(sim.line.list().every(i => typeof i.id === 'string' && i.pos.length === 3 && i.world.pos.length === 3), 'ids are strings, positions are [x, y, z] in mm');
P.end();
