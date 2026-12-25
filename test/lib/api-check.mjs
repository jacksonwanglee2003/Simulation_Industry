// Agent C round 5 — the generic result / error checker of ui100, shared: call(name, ...args) checks a result against
// the function's describe() entry (Promise exactly when async, plain JSON, documented fields there, no field the
// returns line does not document, { removed }, the move shape, no xxxId fields); fails(name, ...args) checks the
// SimError (listed code, message naming the call, details.retry only for BUSY, a fix that is a real call...).
export function apiChecker(sim, w) {
const ALL = sim.describe(), D = Object.fromEntries(ALL.map(e => [e.name, e]));
const fnOf = n => n.split('.').slice(1).reduce((o, k) => o && o[k], sim);
const short = n => n.split('.').pop();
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

return { call, fails, viol, errBad, seen, errSeen, extras, D, ALL, fnOf };
}
