// Agent C: window.sim read the way an AI agent reads it, only through docs/API.md and sim.describe().
// - The examples of describe() that need no variable of their own run as written, in the first mode the
//   function works in, without an error (no kernel here: Layout, view, run, record, library, help, mates);
// - the Errors example of docs/API.md runs as written;
// - every result has the fields its "returns" line promises, and nothing the line leaves out (a contract an
//   agent can code against): app, line, mates, run, view, record, library, help, assembly open/new;
// - A's Section 4 general rules: sim.app.version().api, the namespaces of every area, a describe entry per function.
import fs from 'fs';
import vm from 'vm';
import { simPage } from './lib/sim-page.mjs';

const P = await simPage({ record: true }), { ok, sim, w, err, S } = P;
const md = fs.readFileSync('docs/API.md', 'utf8');

// ---- A's general rules
ok(typeof sim.app.version().api === 'string' && /^\d+\.\d+/.test(sim.app.version().api), 'sim.app.version().api is a version string (A: "Versioned: sim.app.version().api") · ' + String(sim.app.version().api));
ok(['app', 'line', 'mates', 'run', 'view', 'record', 'assembly', 'part', 'library', 'help'].every(n => sim.describe(n).length > 0), 'every area of A\'s list has a namespace with functions');
ok(sim.describe().every(e => md.includes('#### ' + e.name + '\n')), 'docs/API.md has a section per function');
ok(sim.describe().every(e => e.async === /^Promise/.test(e.returns) || /Promise/.test(e.returns)), 'async in describe() and "Promise" in the returns line agree');

// ---- the Errors example of docs/API.md, verbatim
const errEx = md.match(/## Errors[\s\S]*?```js\n([\s\S]*?)```/)[1];
const logs = [];
new w.Function('sim', 'console', errEx)(sim, { log: (...a) => logs.push(a) });
ok(logs.length === 1 && logs[0][0] === 'NOT_FOUND' && /preset nope/.test(logs[0][1]), 'the Errors example of docs/API.md prints NOT_FOUND and the message · ' + JSON.stringify(logs));

// ---- self-contained examples run as written
const KERNEL = new Set(['part', 'assembly']);
const tried = [], failed = [];
for (const e of sim.describe()) {
  if (KERNEL.has(e.namespace) || e.namespace == null) continue;
    const mode = e.modes ? e.modes[0] : 'line';
  try { if (sim.run.time && sim.app.getMode() !== 'part') { try { sim.run.reset(); } catch (_) { } } sim.mates.cancel && sim.app.getMode() !== 'part' && sim.mates.cancel(); sim.app.setMode(mode); } catch (_) { continue; }
  if (sim.app.getMode() === 'line' && !S.doc.items.length) sim.line.loadSample();
  let r;
  try {
    // a fresh realm, so a name the example leaves undefined is a ReferenceError (not an element of the page)
    r = vm.runInNewContext(`"use strict"; (async () => { ${e.example}\n })()`, { sim, console: { log() { } } });
    r = await Promise.race([r, new Promise((_, j) => setTimeout(() => j({ timeout: true }), 4000))]);
    tried.push(e.name);
  } catch (x) {
    if (x && x.timeout) { failed.push(`${e.name}: timed out`); continue; }
    if (x instanceof w.ReferenceError || (x && x.name === 'ReferenceError')) continue; // uses a variable of the reader's script
    if (x && x.name === 'SimError' && x.code === 'REFUSED') { tried.push(e.name); continue; } // the app's state, not the example
    if (x && x.name === 'SimError') { failed.push(`${e.name}: ${x.code} ${x.message}`); tried.push(e.name); continue; }
    if (x && x.name === 'TypeError' && /undefined|null/.test(x.message)) { failed.push(`${e.name}: TypeError ${x.message}`); tried.push(e.name); continue; }
    failed.push(`${e.name}: ${x && x.name} ${x && x.message}`); tried.push(e.name);
  }
}
try { sim.record.stop(); } catch (_) { }
try { sim.run.reset(); } catch (_) { }
sim.help.close();
ok(tried.length >= 40, `${tried.length} examples of describe() could run on their own`);
ok(!failed.length, 'every self-contained example runs as written · ' + failed.join(' | '));

// ---- the returns line is a contract: the fields it names are there, and the result has no unnamed ones
function keysOf(ret) {
  let s = ret.trim(), arr = false;
  if (s.startsWith('Promise<')) s = s.slice(8);
  if (s.startsWith('[')) { arr = true; s = s.slice(1).trim(); }
  if (!s.startsWith('{')) return null;
  let depth = 0, cur = '';
  const out = [];
  for (const ch of s.slice(1)) {
    if ('{[('.includes(ch)) depth++;
    if ('}])'.includes(ch)) { if (depth === 0) break; depth--; }
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return { arr, keys: out.map(k => k.trim().split(/[:\s]/)[0]).filter(k => k && !k.startsWith('...')).map(k => ({ k: k.replace(/\?$/, ''), opt: k.endsWith('?') })) };
}
function contract(name, r, sub) {
  const ret = sub ? sub : sim.describe(name)[0].returns;
  const ks = keysOf(ret); if (!ks) return ok(false, `${name}: its returns line can be read (${ret})`);
  const o = ks.arr ? (Array.isArray(r) ? r[0] : null) : r;
  if (!o || typeof o !== 'object') return ok(false, `${name}: returns ${ks.arr ? 'a non-empty array of objects' : 'an object'} as documented · got ${JSON.stringify(r)}`);
  const missing = ks.keys.filter(k => !k.opt && !(k.k in o)).map(k => k.k), extra = Object.keys(o).filter(k => !ks.keys.some(x => x.k === k));
  ok(!missing.length && !extra.length, `${name}${sub ? ' (' + sub.slice(0, 30) + '…)' : ''}: the result has the documented fields${missing.length ? ' · missing: ' + missing.join(', ') : ''}${extra.length ? ' · not documented: ' + extra.join(', ') : ''}`);
}
sim.app.setMode('line'); sim.line.loadSample();
const conv = sim.line.list({ type: 'conveyor' })[0].id;
contract('sim.app.version', sim.app.version());
contract('sim.app.state', sim.app.state());
contract('sim.line.types', sim.line.types());
contract('sim.line.presets', sim.line.presets());
contract('sim.line.list', sim.line.list());
contract('sim.line.get', sim.line.get(conv));
contract('sim.line.add', sim.line.add({ preset: 'box', on: conv }), sim.describe('sim.line.get')[0].returns);
contract('sim.mates.types', sim.mates.types());
contract('sim.mates.features', sim.mates.features(conv));
contract('sim.mates.list', sim.mates.list());
contract('sim.mates.dof', sim.mates.dof());
contract('sim.measure.between', sim.measure.between({ a: sim.mates.features(conv)[0], b: sim.mates.features(conv)[1] }));
sim.run.advance(6);
contract('sim.run.time', sim.run.time());
contract('sim.run.poses', sim.run.poses());
const sens = sim.run.equipment();
contract('sim.run.equipment', sens);
contract('sim.run.sensors axes', sens.axes, '[{ id, name, position }]');
contract('sim.run.sensors tables', sens.tables, '[{ id, name, angle }]');
contract('sim.run.sensors conveyors', sens.conveyors, '[{ id, name, running, speed, direction, products }]');
contract('sim.run.sensors cameras', sens.cameras, '[{ id, name, inView: [ids] }]');
const evs = sim.run.events();
ok(evs.length > 0, 'the sample line run for 6 s has events (products passed on)· ' + evs.length);
if (evs.length) contract('sim.run.events', evs);
sim.run.reset();
contract('sim.view.camera', sim.view.camera());
contract('sim.view.screenshot', sim.view.screenshot());
contract('sim.view.settings', sim.view.settings());
contract('sim.record.start', sim.record.start());
contract('sim.record.status', sim.record.status());
contract('sim.record.stop', await sim.record.stop());
const lib = sim.library.list();
contract('sim.library.list', lib);
const lg = sim.library.get(lib[0].id);
const { partList, mateList, motionList, versions, ...entry } = lg;
ok(JSON.stringify(entry) === JSON.stringify(lib[0]) && Array.isArray(partList) && Array.isArray(mateList) && Array.isArray(motionList) && Array.isArray(versions), 'sim.library.get: the list entry plus partList, mateList, motionList, versions');
contract('sim.library.get motionList', motionList, '[{ id, part, kind, mode }]');
contract('sim.library.motionFields', sim.library.motionFields('linear'));
contract('sim.library.export', sim.library.export());
contract('sim.help.topics', sim.help.topics());
contract('sim.help.topic', sim.help.topic('keys'));
contract('sim.help.state', sim.help.state());
contract('sim.help.search', sim.help.search('Mate'));
contract('sim.describe', sim.describe('sim.line.add')); // sim.help.api is gone: describe(name) is the one reference
contract('sim.describe', sim.describe());
// sim.assembly.open and .new say they return sim.app.state()
const ao = await sim.assembly.open();
const st = sim.app.state();
ok(JSON.stringify(Object.keys(ao).sort()) === JSON.stringify(Object.keys(st).sort()), 'sim.assembly.open resolves with sim.app.state(), as documented · got keys ' + Object.keys(ao).join(','));
const an = sim.assembly.new({ title: 'C-test' });
ok(JSON.stringify(Object.keys(an).sort()) === JSON.stringify(Object.keys(sim.app.state()).sort()), 'sim.assembly.new returns sim.app.state(), as documented · got keys ' + Object.keys(an).join(','));
ok(sim.app.state().title === 'C-test' && P.d.getElementById('title').value === 'C-test', 'assembly.new with a title names the assembly');
sim.app.setMode('line');

// ---- plain JSON: results survive JSON and are copies, not live state
const g = sim.line.get(conv); g.params.v = 99999; g.pos[0] = 12345;
ok(sim.line.get(conv).params.v !== 99999 && sim.line.get(conv).pos[0] !== 12345, 'a result is a copy: changing it changes nothing in the app');
const all = { a: sim.line.list(), b: sim.mates.list(), c: sim.run.equipment(), d: sim.library.list(), e: sim.describe() };
ok(JSON.stringify(JSON.parse(JSON.stringify(all))) === JSON.stringify(all), 'results are plain JSON');
P.end();
