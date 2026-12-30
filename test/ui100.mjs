// Agent C round 4 — the API conventions (src/api/conventions.js, docs/API.md "Conventions", Help "API cho agent")
// checked over EVERY function of sim.describe(), not on a few picked cases:
// - static: async flag = returns a Promise; update<Thing>(id, patch); positional ids named id; remove<Thing> and
//   dissolve return { removed }; move/rotate one shape; none of the old names (components, fix, sensors, help.api...);
// - every function called successfully at least once, through one wrapper that checks each result: a Promise
//   exactly when describe says async, plain JSON (round-trips equal, no hidden property, no undefined, no class
//   instance), the documented fields there (booleans never left out), the same keys on every row of a list,
//   remove → { removed: [ids] }, move/rotate → { id, pos, rot, world, limited, note };
// - every function given bad arguments (an extra argument, a wrong type, an unknown option): BAD_ARG, thrown by a
//   sync function and a rejected Promise from an async one; in a mode it does not work in: WRONG_MODE with a fix
//   that names a real function; every SimError: code listed, message that names the function, details.retry true
//   only for BUSY, details.fix a call of a real function, JSON.stringify of the error has code/message/details;
// - RUNNING: during a paused run every call that opens another environment behaves one way (C50).
import { asmHarness } from './lib/asm-harness.mjs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const H = await asmHarness({
  env: null, setup(w) {
    w.HTMLCanvasElement.prototype.toDataURL = function (t) { return `data:${t || 'image/png'};base64,` + 'A'.repeat(300); };
    class MR {
      static isTypeSupported(t) { return /webm/.test(t); }
      constructor(stream, opt) { this.mimeType = opt.mimeType || 'video/webm'; this.state = 'inactive'; }
      start() { this.state = 'recording'; this.iv = setInterval(() => this.ondataavailable && this.ondataavailable({ data: new w.Blob([new Uint8Array(100)], { type: this.mimeType }) }), 20); }
      stop() { clearInterval(this.iv); this.state = 'inactive'; setTimeout(() => { this.onstop && this.onstop(); }, 5); }
    }
    w.MediaRecorder = MR;
    w.HTMLCanvasElement.prototype.captureStream = () => ({ getTracks: () => [{ stop() { } }] });
  },
});
const { ok, w } = H, sim = w.sim;
const ALL = sim.describe(), D = Object.fromEntries(ALL.map(e => [e.name, e]));
const fnOf = n => n.split('.').slice(1).reduce((o, k) => o && o[k], sim);
const short = n => n.split('.').pop();
const pos = e => e.params.filter(p => !p.name.includes('.'));

// ======== static: what describe() says
ok(ALL.length >= 150 && new Set(ALL.map(e => e.name)).size === ALL.length && ALL.every(e => typeof fnOf(e.name) === 'function'), `describe() lists ${ALL.length} functions, each once, each callable`);
ok(ALL.every(e => e.async === /^Promise/.test(e.returns)), 'async is true exactly when returns starts with Promise · ' + ALL.filter(e => e.async !== /^Promise/.test(e.returns)).map(e => e.name).join(' '));
const upd = ALL.filter(e => /^update/.test(short(e.name)));
const badUpd = upd.filter(e => !(pos(e)[0] && pos(e)[0].name === 'id' && pos(e)[1] && pos(e)[1].name === 'patch' && pos(e)[1].required));
ok(badUpd.every(e => e.name === 'sim.library.updateCopies'), `every update<Thing> is (id, patch) (${upd.length}; sim.library.updateCopies(id, opts) is a command, not a patch) · ${badUpd.map(e => e.name + '(' + pos(e).map(p => p.name).join(', ') + ')').join(' ')}`);
const idish = ALL.flatMap(e => pos(e).filter(p => p.type === 'string' && (/\bid\b|\bids?\b/i.test(p.desc) || /Id$/.test(p.name)) && p.name !== 'id').map(p => `${e.name}(${p.name}: ${p.desc})`));
ok(!idish.length, 'a positional parameter that takes an id is named id · ' + idish.join(' · '));
ok(!ALL.some(e => e.params.some(p => /(^|\.)[a-z]+Id$/.test(p.name))), 'no parameter is named xxxId (cameraId, pusherId...) · ' + ALL.flatMap(e => e.params.filter(p => /Id$/.test(p.name)).map(p => e.name + ':' + p.name)).join(' '));
const rem = ALL.filter(e => /^remove|Remove$|^dissolve$/.test(short(e.name)));
ok(rem.length >= 11 && rem.every(e => /^(Promise<)?\{ removed: \[/.test(e.returns)), `every remove<Thing> and dissolve returns { removed: [...] } (${rem.length}: ${rem.map(e => e.name.replace('sim.', '')).join(', ')}) · ` + rem.filter(e => !/^(Promise<)?\{ removed: \[/.test(e.returns)).map(e => e.name + ' → ' + e.returns).join(' '));
const mv = ALL.filter(e => /^(move|rotate)$/.test(short(e.name)));
ok(mv.length === 4 && mv.every(e => e.returns.startsWith('{ id, pos, rot, world: { pos, rot }, limited, note }')), 'line/assembly move/rotate: one result shape { id, pos, rot, world: { pos, rot }, limited, note }');
const OLD = ['sim.assembly.components', 'sim.assembly.component', 'sim.line.fix', 'sim.line.float', 'sim.assembly.fix', 'sim.assembly.hide', 'sim.assembly.suppress', 'sim.assembly.setRigid', 'sim.mates.suppress', 'sim.mates.measure', 'sim.logic.enable', 'sim.library.favourite', 'sim.library.search', 'sim.measure.remove', 'sim.part.sketchDelete', 'sim.run.sensors', 'sim.help.api'];
ok(OLD.every(n => !D[n] && fnOf(n) === undefined) && sim.version === undefined && sim.mates.add.help === undefined, 'none of the old names is there (components, fix/float/hide/suppress, setRigid, enable, favourite, search, mates.measure, measure.remove, sketchDelete, sensors, help.api, sim.version, fn.help)');
ok(ALL.every(e => Object.isFrozen(fnOf(e.name))) && Object.isFrozen(sim) && Object.keys(sim).every(k => typeof sim[k] !== 'object' || Object.isFrozen(sim[k])), 'sim, its namespaces and functions are frozen');

// ======== the checks on every result and every error
const viol = [], errBad = [], seen = new Set(), errSeen = new Set();
const isPlain = o => { const p = Object.getPrototypeOf(o); return p === null || p === Object.prototype || p === w.Object.prototype || p === Array.prototype || p === w.Array.prototype; };
function plain(v, path, out) {
  if (v === undefined) { out.push(path + ' is undefined'); return; }
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return;
  if (typeof v === 'number') { if (!Number.isFinite(v)) out.push(path + ' is ' + v); return; }
  if (typeof v === 'function') { out.push(path + ' is a function'); return; }
  if (typeof v !== 'object') { out.push(path + ' is a ' + typeof v); return; }
  if (!isPlain(v)) { out.push(path + ' is a ' + (v.constructor && v.constructor.name)); return; }
  const names = Object.getOwnPropertyNames(v).filter(k => !(Array.isArray(v) && k === 'length'));
  const hidden = names.filter(k => !Object.prototype.propertyIsEnumerable.call(v, k));
  if (hidden.length) out.push(path + ' has hidden ' + hidden.join(','));
  if (Object.getOwnPropertySymbols(v).length) out.push(path + ' has symbol keys');
  if (Array.isArray(v)) v.forEach((x, i) => plain(x, path + '[' + i + ']', out));
  else for (const k of Object.keys(v)) plain(v[k], path + '.' + k, out);
}
// the top-level fields of a returns line: '{ a, b?, c: {...} }' or '[{ ... }]'
function keysOf(ret) {
  let s = ret.trim().replace(/^Promise<\s*/, '');
  let arr = false;
  if (s.startsWith('[')) { arr = true; s = s.slice(1).trim(); }
  if (!s.startsWith('{')) return null;
  let depth = 0, cur = ''; const out = [];
  for (const ch of s.slice(1)) {
    if ('{[('.includes(ch)) depth++;
    if ('}])'.includes(ch)) { if (depth === 0) break; depth--; }
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  const ks = out.map(k => k.trim().split(/[:\s]/)[0]).filter(k => k && k !== '...' && !k.startsWith('...'));
  return { arr, spread: /\.\.\./.test(out.join(',')), keys: ks.map(k => ({ k: k.replace(/\?$/, ''), opt: k.endsWith('?') })) };
}
// the returns line of a function, following "as sim.x.y" once
function retOf(name) {
  const r = D[name].returns;
  const m = /^(?:Promise<)?\s*(?:the [\w -]+|component|sub-assembly|feature|mate),? as (sim\.\w+\.\w+)/.exec(r);
  if (!m || !D[m[1]]) return r;
  const t = D[m[1]].returns.trim();
  // "as sim.x.list gives it": one row of that list
  return t.startsWith('[') && !r.trim().replace(/^Promise<\s*/, '').startsWith('[') ? t.slice(1) : t;
}
const extras = new Map();
function checkResult(name, r) {
  const e = D[name], out = [];
  if (name === 'sim.app.on') { if (typeof r !== 'function') out.push('on() does not return a function'); }
  else if (!(name === 'sim.app.batch' && r === undefined)) plain(r, 'result', out);
  if (name !== 'sim.app.on' && !out.length) { const j = JSON.parse(JSON.stringify(r === undefined ? null : r)); if (JSON.stringify(j) !== JSON.stringify(r === undefined ? null : r)) out.push('JSON round trip differs'); }
  if (r === undefined && !/^nothing/.test(e.returns) && name !== 'sim.app.batch') out.push('returns undefined');
  const ks = keysOf(retOf(name));
  const w2 = /, with ([\w, ]+)$/.exec(e.returns); // "as sim.x.list gives it, with color, brand..."
  if (ks && w2) for (const k of w2[1].split(/,\s*/)) ks.keys.push({ k, opt: false });
  const rows = ks ? (ks.arr ? (Array.isArray(r) ? r : null) : [r]) : null;
  if (ks && !rows) out.push('not ' + (ks.arr ? 'an array' : 'an object'));
  if (ks && rows) for (const [i, o] of rows.entries()) {
    if (!o || typeof o !== 'object') { out.push(`row ${i} not an object`); continue; }
    const missing = ks.keys.filter(k => !k.opt && o[k.k] === undefined).map(k => k.k);
    if (missing.length) out.push(`row ${i} misses ${missing.join(',')}`);
    if (!ks.spread) { const x = Object.keys(o).filter(k => !ks.keys.some(q => q.k === k)); if (x.length) extras.set(name, x); }
  }
  if (Array.isArray(r) && r.length > 1 && r.every(o => o && typeof o === 'object' && !Array.isArray(o))) {
    const bools = new Set(r.flatMap(o => Object.keys(o).filter(k => typeof o[k] === 'boolean')));
    const optional = ks ? ks.keys.filter(k => k.opt).map(k => k.k) : [];
    const gaps = [...bools].filter(k => !optional.includes(k) && r.some(o => !(k in o)));
    if (gaps.length) out.push('boolean left out on some rows: ' + gaps.join(','));
  }
  if (/^remove|Remove$|^dissolve$/.test(short(name)) && !(r && Array.isArray(r.removed) && r.removed.length && r.removed.every(x => typeof x === 'string'))) out.push('no { removed: [ids] }');
  if (/^(move|rotate)$/.test(short(name)) && JSON.stringify(Object.keys(r).sort()) !== JSON.stringify(['id', 'limited', 'note', 'pos', 'rot', 'world'])) out.push('keys ' + Object.keys(r).join(','));
  const idk = []; (function walk(v) { if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (/^[a-z]+Id$/.test(k)) idk.push(k); walk(x); } })(name === 'sim.app.getDocument' || name === 'sim.library.export' || name === 'sim.library.packAndGo' ? null : r);
  if (idk.length) out.push('id fields named ' + [...new Set(idk)].join(','));
  if (out.length) viol.push(`${name}: ${out.slice(0, 3).join('; ')}`);
}
function checkError(name, x, how) {
  const out = [];
  if (!(x instanceof sim.SimError)) { errBad.push(`${name}: not a SimError (${x && x.message})`); return; }
  errSeen.add(x.code);
  if (!(x.code in sim.errorCodes)) out.push('code ' + x.code + ' not in errorCodes');
  if (!x.details || typeof x.details !== 'object' || typeof x.details.retry !== 'boolean') out.push('details.retry missing');
  else if (x.details.retry !== (x.code === 'BUSY')) out.push(`retry ${x.details.retry} for ${x.code}`);
  if (typeof x.message !== 'string' || x.message.length < 20) out.push('message too short: ' + x.message);
  if (!x.message.includes(name) && !x.message.startsWith('sim.')) out.push('message does not name the call: ' + x.message.slice(0, 80));
  if (x.details && x.details.fix != null) {
    const m = /^(sim\.[\w.]+)\(/.exec(x.details.fix);
    if (!m || !D[m[1]]) out.push('fix is not a call of a function: ' + x.details.fix);
  }
  if (['WRONG_MODE', 'RUNNING'].includes(x.code) && !(x.details && x.details.fix)) out.push(x.code + ' without details.fix');
  if (x.code === 'RUNNING' && x.details.fix !== 'sim.run.reset()') out.push('RUNNING fix ' + x.details.fix);
  const j = JSON.parse(JSON.stringify(x));
  if (!(j.code === x.code && j.message === x.message && j.details && j.details.retry === x.details.retry)) out.push('JSON of the error loses code/message/details');
  if (how === 'async-throw') out.push('an async function threw synchronously');
  if (how === 'sync-reject') out.push('a sync function returned a rejected Promise');
  if (out.length) errBad.push(`${name} ${x.code}: ${out.join('; ')}`);
}
// call a function, check what comes back; returns the result (or throws the SimError)
async function call(name, ...args) {
  const e = D[name]; if (!e) throw new Error('no ' + name);
  let r;
  try { r = fnOf(name)(...args); } catch (x) { checkError(name, x, e.async ? 'async-throw' : 'sync'); throw x; }
  const isP = !!r && typeof r.then === 'function';
  if (isP !== e.async) viol.push(`${name}: ${isP ? 'returned a Promise but async is false' : 'returned no Promise but async is true'}`);
  if (isP) { try { r = await r; } catch (x) { checkError(name, x, e.async ? 'async' : 'sync-reject'); throw x; } }
  seen.add(name);
  checkResult(name, r);
  return r;
}
// a call that must fail: returns the error (checked) or null
async function fails(name, ...args) {
  const e = D[name];
  let r;
  try { r = fnOf(name)(...args); } catch (x) { checkError(name, x, e.async ? 'async-throw' : 'sync'); return x; }
  if (r && typeof r.then === 'function') {
    if (!e.async) viol.push(`${name}: returned a Promise but async is false`);
    try { await r; return null; } catch (x) { checkError(name, x, e.async ? 'async' : 'sync-reject'); return x; }
  }
  return null;
}

// ======== bad arguments, every function (in Layout; the argument check comes before the mode check)
sim.app.setMode('line'); sim.app.new({ title: 'C100' });
const state0 = JSON.stringify(sim.app.state());
const wrongFor = t => t.split('|').includes('string') ? 42 : 'x';
const dummy = t => { const ts = t.split('|'); if (ts.includes('string')) return 'nope'; if (ts.includes('number')) return 1; if (ts.includes('number[3]')) return [0, 0, 0]; if (ts.includes('string[]')) return ['nope']; if (ts.includes('object[]')) return [{}]; if (ts.includes('object')) return {}; if (ts.includes('boolean')) return true; if (ts.includes('function')) return () => { }; return 1; };
const dummies = e => pos(e).map(p => { let v = dummy(p.type); if (v && typeof v === 'object' && !Array.isArray(v)) for (const q of e.params.filter(q => q.name.startsWith(p.name + '.') && q.required)) v[q.name.slice(p.name.length + 1)] = dummy(q.type); return v; });
const badX = [], badT = [], badO = [];
const changedBy = [];
for (const e of ALL) {
  const u0 = JSON.stringify(sim.app.state());
  // one argument too many
  const x1 = await fails(e.name, ...dummies(e), 'EXTRA');
  if (!(x1 && x1.code === 'BAD_ARG' && /takes \d argument/.test(x1.message))) badX.push(`${e.name}: ${x1 ? x1.code + ' ' + x1.message.slice(0, 60) : 'no error'}`);
  // the first parameter of the wrong type
  const p0 = pos(e)[0];
  if (p0 && p0.type !== 'any') {
    const a = dummies(e); a[0] = wrongFor(p0.type);
    const x2 = await fails(e.name, ...a);
    if (!(x2 && x2.code === 'BAD_ARG' && x2.message.includes(p0.name))) badT.push(`${e.name}(${p0.name}: ${JSON.stringify(a[0])}): ${x2 ? x2.code + ' ' + x2.message.slice(0, 60) : 'no error'}`);
  }
  // an unknown option
  const oi = pos(e).findIndex(p => e.params.some(q => q.name.startsWith(p.name + '.')));
  if (oi >= 0) {
    const a = dummies(e); a[oi] = { ...a[oi], zzTypo: 1 };
    const x3 = await fails(e.name, ...a);
    if (!(x3 && x3.code === 'BAD_ARG' && /unknown option/.test(x3.message) && x3.message.includes('zzTypo'))) badO.push(`${e.name}: ${x3 ? x3.code + ' ' + x3.message.slice(0, 60) : 'no error'}`);
  }
  if (JSON.stringify(sim.app.state()) !== u0) changedBy.push(e.name);
}
ok(!badX.length, `every function given one argument too many: BAD_ARG "takes N arguments" (${ALL.length}) · ${badX.join(' | ')}`);
ok(!badT.length, `every function given a wrong type for its first parameter: BAD_ARG naming it · ${badT.join(' | ')}`);
ok(!badO.length, `every function with options given an unknown option: BAD_ARG naming it · ${badO.join(' | ')}`);
{ const st = sim.app.state(); ok(JSON.stringify(st) === state0, 'and none of those calls changed anything (no Undo step, no component, still Layout, the title) · ' + JSON.stringify(st) + ' changed by: ' + changedBy.join(' ')); }

// ======== the wrong mode, every function that has modes (from Layout and from Part)
const wrongMode = [];
for (const where of ['line', 'part']) {
  if (where === 'part') await sim.part.open(); else sim.app.setMode('line');
  for (const e of ALL) {
    if (!e.modes || e.modes.includes(where)) continue;
    const x = await fails(e.name, ...dummies(e));
    const want = `sim.app.setMode('${e.modes[0]}')`;
    if (!(x && x.code === 'WRONG_MODE' && x.details.fix === want && x.message.includes(want))) wrongMode.push(`${where}: ${e.name}: ${x ? x.code + ' ' + (x.details.fix || '') : 'no error'}`);
    if (sim.app.getMode() !== where) { wrongMode.push(`${where}: ${e.name} left the mode (${sim.app.getMode()})`); if (where === 'part') await sim.part.open(); else sim.app.setMode('line'); }
  }
}
ok(!wrongMode.length, 'every function called in a mode it does not list: WRONG_MODE, details.fix = setMode to its first mode, the mode unchanged · ' + wrongMode.slice(0, 8).join(' | '));

// ======== every function, called the right way (results checked by call())
// ---- Layout
sim.app.setMode('line');
await call('sim.app.new', { title: 'C100 line' });
await call('sim.app.version'); await call('sim.app.getMode'); await call('sim.app.state');
await call('sim.line.types'); await call('sim.line.presets');
const conv = await call('sim.line.add', { preset: 'convFeed', pos: [0, 0, 0], params: { L: 3000, v: 200, feed: 2, ngEvery: 3, end: 'remove' } });
const eye = await call('sim.line.add', { preset: 'eye', on: conv.id, pos: [0, 0, 0] });
const cam = await call('sim.line.add', { preset: 'cam', pos: [-60, 0, 1230], params: { trig: 'logic' } });
const pusher = await call('sim.line.add', { preset: 'pusher', on: conv.id, pos: [500, -150, 0] });
const post = await call('sim.line.add', { preset: 'post', pos: [0, 1200, 0] });
const arm = await call('sim.line.add', { preset: 'arm', on: post.id });
await call('sim.line.list'); await call('sim.line.list', { type: 'conveyor' }); await call('sim.line.get', conv.id);
await call('sim.line.update', post.id, { name: 'Post A', color: '#336699', fixed: true, hidden: false });
await call('sim.line.update', post.id, { fixed: false });
await call('sim.line.move', post.id, { by: [100, 0, 0] }); await call('sim.line.move', post.id, { to: [0, 1300, 0] });
await call('sim.line.rotate', post.id, { by: [0, 0, 90] }); await call('sim.line.rotate', post.id, { to: [0, 0, 0] });
const dup = await call('sim.line.duplicate', post.id);
await call('sim.line.detach', arm.id); await call('sim.line.attach', arm.id, { to: post.id });
await call('sim.line.remove', dup.id);
await call('sim.app.select', conv.id); await call('sim.app.select');
const r1 = await call('sim.logic.add', { name: 'Inspect', when: { type: 'sensor', id: eye.id, edge: 'on' }, then: [{ do: 'camera', id: cam.id }] });
const r2 = await call('sim.logic.add', { name: 'Reject', when: { type: 'camera', id: cam.id, result: 'NG' }, delay: 2.8, then: [{ do: 'pusher', id: pusher.id }] });
const r3 = await call('sim.logic.add', { name: 'Spare', enabled: false, when: { type: 'timer', every: 5 }, then: [{ do: 'wait', s: 1 }] });
await call('sim.logic.schema'); await call('sim.logic.list'); await call('sim.logic.get', r1.id); await call('sim.logic.check');
await call('sim.logic.update', r3.id, { enabled: true, name: 'Spare 2' }); await call('sim.logic.remove', r3.id);
// round 10 (B1): the Program (sim.seq) and the I/O tags (sim.io)
await call('sim.seq.schema'); await call('sim.seq.addVar', { name: 'nParts', type: 'INT', init: 0 }); await call('sim.seq.vars');
const sq = await call('sim.seq.add', { name: 'Feed', steps: [{ actions: [{ q: 'N', sig: 'CV1.RUN' }, { q: 'INC', sig: 'nParts' }], next: 'PE1.ON' }, { timeout: 5, next: 'S1.T > 1' }] });
await call('sim.seq.list'); await call('sim.seq.get', sq.tag); await call('sim.seq.update', sq.id, { name: 'Feed 2' });
const st1 = await call('sim.seq.addStep', sq.id, { name: 'Wait' }, { after: 'S1' }); await call('sim.seq.updateStep', st1.ref, { timeout: 2 });
const tr1 = await call('sim.seq.addTrans', sq.id, { from: 'S1', to: 'S2', cond: 'nParts > 3' }); await call('sim.seq.updateTrans', tr1.ref, { delay: 0.5 });
await call('sim.seq.removeTrans', tr1.ref); await call('sim.seq.removeStep', st1.ref); await call('sim.seq.renumber', sq.id);
await call('sim.seq.updateVar', 'nParts', { desc: 'parts' }); await call('sim.seq.addVar', { name: 'bSpare', type: 'BOOL' }); await call('sim.seq.removeVar', 'bSpare');
await call('sim.seq.setText', await call('sim.seq.text')); await call('sim.seq.check'); await call('sim.seq.setAuto', true);
await call('sim.seq.stepMode', true); await call('sim.seq.next'); await call('sim.seq.stepMode', false);
await call('sim.seq.stop'); await call('sim.seq.start'); await call('sim.seq.ack'); await call('sim.seq.reset'); await call('sim.seq.start'); await call('sim.seq.state');
await call('sim.io.list'); await call('sim.io.list', { dir: 'in', used: true }); await call('sim.io.get', 'pe1.on'); await call('sim.io.read', 'nParts');
await call('sim.io.setAddr', 'PE1.ON', 'I0.0'); await call('sim.io.assign', { all: true }); await call('sim.io.setStyle', 'siemens'); await call('sim.io.exportCsv');
await call('sim.io.force', 'PE1.ON', true); await call('sim.io.forces'); await call('sim.io.unforce', 'PE1.ON'); await call('sim.io.force', 'CV1.RUN', false); await call('sim.io.unforceAll');
await call('sim.io.pulse', 'CAM1.TRIG'); await call('sim.io.rename', pusher.id, 'PU_NG');
const sq2 = await call('sim.seq.add', { steps: [{ next: 'TRUE' }] }); await call('sim.seq.remove', sq2.id);
// round 10 (B3): the sequence templates
await call('sim.seq.templates'); const sq3 = await call('sim.seq.fromTemplate', 'conveyor-stop', { sensor: eye.id, conveyor: conv.id }, { wait: 1 }); await call('sim.seq.remove', sq3.id);
await call('sim.mates.types');
const ef = await call('sim.mates.features', conv.id, { kind: 'plane', normal: [0, 0, 1], near: [0, 0, 800], limit: 1 });
const box = await call('sim.line.add', { preset: 'box', pos: [0, -1500, 0] });
await call('sim.mates.allowed', { item: box.id, face: 'bottom' }, ef[0].ref);
const mt = await call('sim.mates.add', { type: 'dist', refs: [{ item: box.id, face: 'bottom' }, ef[0].ref], value: 0 });
await call('sim.mates.list'); await call('sim.mates.get', mt.id); await call('sim.mates.dof');
await call('sim.mates.update', mt.id, { value: 10 }); await call('sim.mates.remove', mt.id); await call('sim.mates.cancel');
await call('sim.measure.open');
await call('sim.measure.pick', { item: eye.id, origin: true }); await call('sim.measure.pick', { item: pusher.id, origin: true });
await call('sim.measure.state'); await call('sim.measure.unpick', 1); await call('sim.measure.clear'); await call('sim.measure.close');
await call('sim.measure.between', { a: ef[0], b: { point: [0, 0, 0] } }); await call('sim.measure.entity', ef[0]);
await call('sim.line.remove', box.id);
await call('sim.app.undo'); await call('sim.app.redo');
await call('sim.app.setTitle', 'C100 line 2'); const lineDoc = await call('sim.app.getDocument');
await call('sim.app.batch', () => { sim.line.add({ preset: 'base', pos: [2000, 2000, 0] }); });
const handler = () => { }; await call('sim.app.on', 'change', handler); await call('sim.app.off', 'change', handler);
// run
await call('sim.run.setRate', 1); await call('sim.run.step', 2); await call('sim.run.advance', 20); await call('sim.run.time');
await call('sim.run.poses'); await call('sim.run.poses', { ids: [conv.id], parts: false });
await call('sim.run.equipment'); await call('sim.run.events'); await call('sim.run.events', { kind: ['inspect', 'reject'], names: true });
await call('sim.run.stats'); await call('sim.run.exportCsv');
await call('sim.run.inspect', cam.id); await call('sim.run.trigger', cam.id); await call('sim.run.fire', pusher.id); await call('sim.run.sensor', eye.id);
await call('sim.run.play'); await call('sim.run.pause'); await call('sim.run.reset');
// view, record, help
await call('sim.view.list'); await call('sim.view.set', 'top'); await call('sim.view.fit'); await call('sim.view.camera');
await call('sim.view.setCamera', { position: [3000, -3000, 2500], target: [0, 0, 500] }); await call('sim.view.throughCamera', cam.id); await call('sim.view.set', 'iso');
await call('sim.view.screenshot', { width: 320 }); await call('sim.view.theme'); await call('sim.view.setTheme', 'dark');
await call('sim.view.settings'); await call('sim.view.setSettings', { grid: true });
await call('sim.record.status'); await call('sim.record.start'); await H.sleep(60); await call('sim.record.status'); await call('sim.record.stop'); await call('sim.record.last');
await call('sim.help.topics'); await call('sim.help.topic', 'mates'); await call('sim.help.open', 'start'); await call('sim.help.open', 'keys');
await call('sim.help.state'); await call('sim.help.back'); await call('sim.help.forward'); await call('sim.help.search', 'Hinge'); await call('sim.help.close');
await call('sim.describe'); await call('sim.describe', 'logic'); await call('sim.describe', 'sim.line.add');
await call('sim.library.list'); await call('sim.library.motionFields', 'rotary');
const pg = await call('sim.library.packAndGo');
// ---- Part
await call('sim.part.open'); await call('sim.part.new', { name: 'Block' });
const sk = await call('sim.part.addSketch', { plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [80, 40] }], keepOpen: true });
await call('sim.part.sketch'); const added = await call('sim.part.sketchAdd', [{ type: 'circle', c: [20, 20], r: 5 }]);
const rel = await call('sim.part.sketchRelate', { type: 'diameter', refs: [added[0].id], value: 12 });
await call('sim.part.setDimension', rel.id, 14); await call('sim.part.sketchRemove', [added[0].id]);
await call('sim.part.exitSketch'); await call('sim.part.editSketch', sk.id); await call('sim.part.cancel');
const ex = await call('sim.part.addFeature', { type: 'extrude', sketch: sk.id, d: 30 });
const top = (await call('sim.part.faces', { normal: [0, 0, 1] }))[0]; await call('sim.part.edges', { type: 'line' });
await call('sim.part.addFeature', { type: 'hole', face: top.ref, pts: [[40, 20, 30]], dia: 10, end: 'through' });
const ch = await call('sim.part.addFeature', { type: 'chamfer', refs: [(await sim.part.edges({ type: 'line' }))[0].ref], d: 2 });
await call('sim.part.updateFeature', ex.id, { d: 32 }); await call('sim.part.updateFeature', ex.id, { d: 30 });
await call('sim.part.removeFeature', ch.id); await call('sim.part.rebuild'); await call('sim.part.get'); await call('sim.part.exportStep');
const blockDoc = sim.app.getDocument();
await call('sim.part.close');
// ---- Assembly
await call('sim.assembly.open'); await call('sim.assembly.new', { title: 'C100 asm' });
const [a] = await call('sim.assembly.insert', { part: blockDoc, name: 'Block' });
const [b] = await call('sim.assembly.insert', { part: blockDoc, name: 'Block' });
await call('sim.assembly.list'); await call('sim.assembly.get', a.id);
const dn = sim.mates.features(b.id, { kind: 'plane', normal: [0, 0, -1], limit: 1 })[0], upf = sim.mates.features(a.id, { kind: 'plane', normal: [0, 0, 1], limit: 1 })[0];
await call('sim.mates.add', { type: 'coin', refs: [dn.ref, upf.ref] });
const axis = id => sim.mates.features(id, { kind: 'axis', radius: 5, limit: 1 })[0].ref;
await call('sim.mates.add', { type: 'conc', refs: [axis(b.id), axis(a.id)] });
await call('sim.assembly.update', b.id, { name: 'Block top', hidden: true }); await call('sim.assembly.update', b.id, { hidden: false });
await call('sim.assembly.rotate', b.id, { by: [0, 0, 30] });
await call('sim.assembly.fixAll', true); await call('sim.assembly.fixAll', false); await call('sim.assembly.update', a.id, { fixed: true });
const [c3] = await sim.assembly.insert({ part: blockDoc, name: 'Block', at: [300, 0, 0] });
await call('sim.assembly.move', c3.id, { by: [10, 0, 0] });
const xEdge = sim.mates.features(a.id, { entity: 'edge', normal: [1, 0, 0], limit: 1 })[0];
const pat = await call('sim.assembly.pattern', { type: 'linear', ids: [c3.id], ref: xEdge.ref, count: 2, spacing: 120, keepWithSeed: false });
const sub = await call('sim.assembly.formSubassembly', [c3.id, pat[0].id], 'Pair');
await call('sim.assembly.subassemblies'); await call('sim.assembly.updateSubassembly', sub.id, { rigid: false }); await call('sim.assembly.dissolve', sub.id);
await call('sim.assembly.remove', pat[0].id); await call('sim.assembly.remove', c3.id);
const stp = await call('sim.assembly.addExplodeStep', { ids: [b.id], distance: 50 });
await call('sim.assembly.explodeSteps'); await call('sim.assembly.explode', false); await call('sim.assembly.removeExplodeStep', stp.id);
const ps = await call('sim.assembly.savePosition', 'P1'); await call('sim.assembly.positions'); await call('sim.assembly.goToPosition', ps.id); await call('sim.assembly.removePosition', ps.id);
await call('sim.assembly.bom'); await call('sim.assembly.interference'); await call('sim.assembly.exportStep');
const lc = await call('sim.assembly.saveToLibrary', { name: 'C100 pair', category: 'Test' });
// ---- Library environment
await call('sim.assembly.addMotion');
const free = sim.mates.dof().find(x => x.dof > 0);
const mo = await call('sim.library.addMotion', free.id, { index: 0, settings: { mode: 'cont', v: 30 } });
await call('sim.library.motions'); await call('sim.library.updateMotion', mo.id, { v: 45 });
await call('sim.library.removeMotion', mo.id); await call('sim.library.addMotion', free.id);
const saved = await call('sim.library.save', { name: 'C100 pair' });
await call('sim.library.get', saved.id); await call('sim.library.versions', saved.id);
await call('sim.library.update', saved.id, { favourite: true, tags: 'c100' });
const cp = await call('sim.library.duplicate', saved.id, 'C100 copy');
const file = await call('sim.library.export', { ids: [cp.id] });
await call('sim.library.remove', cp.id); await call('sim.library.import', file, { onConflict: 'both' });
await call('sim.library.revert', saved.id, 1);
await call('sim.library.edit', saved.id); await call('sim.library.close');
await call('sim.library.openInAssembly', saved.id); await call('sim.assembly.close');
// ---- back to Layout: a library component in the line
await call('sim.app.setMode', 'line');
const [lk] = await call('sim.library.insert', saved.id, { pos: [0, 3000, 0] });
await call('sim.library.updateCopies', lk.id, { all: true });
await call('sim.app.loadDocument', lineDoc);
await call('sim.line.loadSample');
const missing = ALL.map(e => e.name).filter(n => !seen.has(n));
ok(!missing.length, `every function was called successfully at least once (${seen.size}/${ALL.length}) · not: ${missing.join(' ')}`);
ok(!viol.length, `every result: a Promise exactly when async, plain JSON (no hidden / undefined / class), the documented fields, booleans on every row, { removed }, the move shape · ${viol.join(' | ')}`);
ok(![...extras.keys()].length, 'no result has fields its returns line does not document · ' + [...extras].map(([k, v]) => `${k}: ${v.join(',')}`).join(' | '));

// ======== RUNNING: every call that changes the line, and the calls that open another environment (C50)
sim.app.setMode('line'); sim.line.loadSample();
const L = sim.line.list(), c0 = L.find(i => i.type === 'conveyor').id, lib0 = sim.library.list()[0].id;
sim.run.advance(2);
const editors = {
  'sim.line.add': [{ preset: 'box' }], 'sim.line.update': [c0, { name: 'x' }], 'sim.line.move': [c0, { by: [1, 0, 0] }], 'sim.line.rotate': [c0, { by: [0, 0, 5] }],
  'sim.line.remove': [c0], 'sim.line.duplicate': [c0], 'sim.line.detach': [c0], 'sim.line.attach': [L[1].id, { to: c0 }], 'sim.line.loadSample': [],
  'sim.app.undo': [], 'sim.app.redo': [], 'sim.app.new': [], 'sim.app.setTitle': ['x'], 'sim.app.loadDocument': [{ app: 'vsim3d', v: 2, items: [] }], 'sim.app.batch': [() => 1],
  'sim.logic.add': [{ when: { type: 'start' }, then: [{ do: 'wait', s: 1 }] }],
  'sim.seq.add': [{ steps: [{ next: 'TRUE' }] }], 'sim.seq.addVar': [{ name: 'nRun', type: 'INT' }], 'sim.seq.setText': ['PROGRAM AUTO\n'], 'sim.seq.setAuto': [false], 'sim.io.setStyle': ['mitsubishi'], 'sim.io.assign': [],
  'sim.library.insert': [lib0, { pos: [0, 3000, 0] }],
};
const notRunning = [];
for (const [n, a] of Object.entries(editors)) { const x = await fails(n, ...a); if (!(x && x.code === 'RUNNING')) notRunning.push(`${n}: ${x ? x.code : 'ran'}`); }
ok(!notRunning.length && sim.run.time().state === 'paused' && sim.run.time().time === 2, 'paused mid-run, every call that changes the line: RUNNING with details.fix sim.run.reset() · ' + notRunning.join(' '));
const envCalls = { 'sim.app.setMode assembly': () => sim.app.setMode('assembly'), 'sim.app.setMode part': () => sim.app.setMode('part'), 'sim.app.setMode library': () => sim.app.setMode('library'), 'sim.assembly.open': () => sim.assembly.open(), 'sim.part.open': () => sim.part.open(), 'sim.library.edit': () => sim.library.edit(lib0), 'sim.library.openInAssembly': () => sim.library.openInAssembly(lib0) };
const envRes = {};
for (const [n, f] of Object.entries(envCalls)) {
  if (sim.app.getMode() !== 'line') sim.app.setMode('line');
  if (sim.run.time().state !== 'paused') sim.run.advance(2);
  let code = 'switched'; try { await f(); } catch (x) { code = x.code; }
  envRes[n] = code + (code === 'switched' ? ' (run ' + (sim.app.getMode() === 'part' ? '?' : (sim.app.setMode('line'), sim.run.time().state)) + ')' : '');
}
const kinds = new Set(Object.values(envRes).map(v => v.split(' ')[0]));
ok(kinds.size === 1, 'C50: paused mid-run, the calls that open another environment all do the same (all RUNNING, or all end the run and switch) · ' + Object.entries(envRes).map(([k, v]) => `${k}: ${v}`).join(' · '));
if (sim.app.getMode() !== 'line') sim.app.setMode('line');
sim.run.reset();

// ======== the errors seen
ok(!errBad.length, `every SimError (${errSeen.size} codes met: ${[...errSeen].join(', ')}): listed code, a message that names the call, details.retry true only for BUSY, a fix that is a real call, WRONG_MODE/RUNNING with a fix, JSON keeps it, sync/async as described · ${errBad.slice(0, 10).join(' | ')}`);
ok(!unhandled.length, 'no unhandled rejections ' + unhandled.join(' | '));
H.end();
