// Agent C: errors, the way an agent meets them.
// - Every function of every namespace, called with wrong arguments in Layout, Assembly and the Library
//   environment (missing, wrong types, unknown options, NaN, unknown ids), throws (or rejects with) a
//   SimError whose code is one of sim.errorCodes and never INTERNAL, and leaves the document, the mode and
//   the open PropertyManagers as they were;
// - WRONG_MODE names a sim.app.setMode(...) call, and making that call is enough: the function no longer
//   throws WRONG_MODE;
// - every documented code can be met: BAD_ARG, NOT_FOUND, WRONG_MODE, RUNNING, BUSY, REFUSED, UNSUPPORTED (no video
//   recorder, no WebGL picture); messages name the argument that is wrong (refs[i], not "opts.refs ... array").
import { simPage } from './lib/sim-page.mjs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const P = await simPage(), { ok, sim, w, d, err, S } = P;
const CODES = Object.keys(sim.errorCodes);
const OPENERS = new Set(['sim.app.setMode', 'sim.app.loadDocument', 'sim.assembly.open', 'sim.part.open', 'sim.library.edit', 'sim.library.openInAssembly', 'sim.assembly.addMotion', 'sim.assembly.close', 'sim.library.close', 'sim.part.close', 'sim.library.save']);
const withTimeout = p => Promise.race([p, new Promise((_, j) => setTimeout(() => j({ timeout: true }), 3000))]);
const wrongFor = t => t === 'string[]' ? 'x' : t.startsWith('string') ? 42 : t.startsWith('number') ? 'x' : t === 'boolean' ? 'yes' : t.startsWith('object') || t === 'array' ? 'x' : t === 'function' ? 'x' : Symbol.for('x');

function argSets(e) {
  const pos = e.params.filter(p => !p.name.includes('.'));
  const sets = [[]];
  pos.forEach((p, i) => {
    const base = pos.slice(0, i).map(q => q.type.startsWith('string') ? 'nope' : q.type.startsWith('object') ? {} : q.type.startsWith('number') ? 1 : q.type === 'string[]' ? ['nope'] : q.type === 'boolean' ? true : undefined);
    if (p.type !== 'any') sets.push([...base, wrongFor(p.type)]);
    if (p.type.startsWith('string')) sets.push([...base, 'nope'], [...base, '']);
    if (p.type.startsWith('number')) sets.push([...base, NaN], [...base, -1e12]);
    const subs = e.params.filter(q => q.name.startsWith(p.name + '.'));
    if (subs.length) {
      sets.push([...base, { zzTypo: 1 }]);
      for (const q of subs) sets.push([...base, { [q.name.split('.')[1]]: q.type === 'any' ? undefined : wrongFor(q.type) }]);
      for (const q of subs.filter(q => q.type === 'number' || q.type === 'number[3]')) sets.push([...base, { [q.name.split('.')[1]]: q.type === 'number' ? Infinity : [NaN, 0, 0] }]);
    }
  });
  sets.push([...pos.map(() => undefined), 'extra']);
  return sets;
}
async function fuzz(mode, setup) {
  sim.app.setMode(mode); if (setup) await setup();
  const probs = [];
  let n = 0;
  for (const e of sim.describe()) {
    if (e.namespace === 'part' || e.name === 'sim.run.play') continue; // part: without the kernel it waits; play runs in real time
    const [, ns, f] = e.name.split('.'); const fn = f ? sim[ns][f] : sim[ns];
    for (const a of argSets(e)) {
      if (a.length === 0 && !e.params.some(p => p.required && !p.name.includes('.'))) continue; // no argument is a valid call
      const before = JSON.stringify(S.doc), m0 = sim.app.getMode();
      let ex = null;
      try { const r = fn(...a); if (r && r.then) await withTimeout(r); } catch (x) { ex = x; }
      n++;
      const tag = `${e.name}(${a.map(x => typeof x === 'symbol' ? 'Symbol' : JSON.stringify(x)).join(', ')})`;
      if (ex && ex.timeout) probs.push(tag + ': timed out');
      else if (ex && !(ex instanceof sim.SimError)) probs.push(`${tag}: not a SimError (${ex && ex.name}: ${ex && ex.message})`);
      else if (ex && (!CODES.includes(ex.code) || ex.code === 'INTERNAL')) probs.push(`${tag}: ${ex.code} ${ex.message}`);
      else if (ex && JSON.stringify(S.doc) !== before && !OPENERS.has(e.name)) probs.push(`${tag}: failed (${ex.code}) but changed the document`);
      if (S.mate) { probs.push(`${tag}: left a Mate PropertyManager open`); sim.mates.cancel(); }
      if (sim.app.getMode() !== m0) { sim.help.close(); try { sim.run.reset(); } catch (_) { } sim.app.setMode(m0); if (setup) await setup(); }
    }
  }
  sim.help.close();
  return { probs, n };
}
for (const [mode, setup] of [
  ['line', () => { if (!S.doc.items.length) sim.line.loadSample(); }],
  ['assembly', null],
  ['library', null],
]) {
  const { probs, n } = await fuzz(mode, setup);
  ok(n > 300 && !probs.length, `${mode}: ${n} calls with wrong arguments, each a SimError with a code (not INTERNAL), nothing changed · ${probs.slice(0, 6).join(' | ')}${probs.length > 6 ? ` … (${probs.length})` : ''}`);
}
sim.app.setMode('line');

// ---- WRONG_MODE: the hint is a call that works
const hints = [];
for (const e of sim.describe().filter(e => e.modes && e.namespace !== 'part')) {
  const wrong = ['line', 'assembly', 'library'].find(m => !e.modes.includes(m)); if (!wrong) continue;
  sim.app.setMode(wrong);
  const [, ns, f] = e.name.split('.');
  // arguments of the right types (the argument check comes first), so only the mode is wrong
  const dummy = (t, sub) => t === 'string[]' ? ['nope'] : t.startsWith('string') ? 'nope' : t.startsWith('number[3]') ? [0, 0, 0] : t.startsWith('number') ? 1 : t === 'boolean' ? true : t === 'string[]' ? ['nope'] : t === 'object[]' ? [{}] : t.startsWith('object') ? sub : 'nope';
  const args = e.params.filter(p => !p.name.includes('.') && p.required).map(p => dummy(p.type, Object.fromEntries(e.params.filter(q => q.name.startsWith(p.name + '.') && q.required).map(q => [q.name.split('.')[1], dummy(q.type, {})]))));
  const x = await err(() => withTimeout(Promise.resolve().then(() => sim[ns][f](...args))));
  const m = x && x.code === 'WRONG_MODE' && x.message.match(/sim\.app\.setMode\('(\w+)'\)/);
  if (!m) { hints.push(`${e.name} in ${wrong}: ${x ? x.code : 'ran'}`); continue; }
  if (!e.modes.includes(m[1])) { hints.push(`${e.name}: the hint names ${m[1]}, it works in ${e.modes}`); continue; }
  sim.app.setMode(m[1]);
  const y = await err(() => withTimeout(Promise.resolve().then(() => sim[ns][f](...args))));
  if (y && y.code === 'WRONG_MODE') hints.push(`${e.name}: still WRONG_MODE after sim.app.setMode('${m[1]}')`);
  sim.help.close(); if (S.mate) sim.mates.cancel();
}
sim.app.setMode('line');
ok(!hints.length, 'every WRONG_MODE names a sim.app.setMode(...) call after which the function runs · ' + hints.join(' | '));
const pe = await err(() => sim.part.get());
ok(pe && pe.code === 'WRONG_MODE' && /sim\.app\.setMode\('part'\)|sim\.part\.open\(\)/.test(pe.message), 'sim.part.get outside Part: WRONG_MODE with the call that opens Part');

// ---- every code can be met
const seen = new Set();
const note = async fn => { const e = await err(fn); if (e && e.code) seen.add(e.code); return e; };
await note(() => sim.line.get(1));
await note(() => sim.line.get('nope'));
await note(() => sim.assembly.list());
sim.run.advance(1); await note(() => sim.line.add({ preset: 'box' })); sim.run.reset();
await note(async () => { const p = sim.part.open(); try { sim.app.new(); } finally { await p; sim.part.close(); } }); // BUSY: a Part command still working (round 11: a second batch joins the first, no longer BUSY)
const fixedOne = sim.line.list().find(i => i.fixed); await note(() => sim.line.move(fixedOne.id, { by: [1, 0, 0] }));
const noRec = await note(() => sim.record.start());
ok(noRec && noRec.code === 'UNSUPPORTED' && !sim.record.status().recording, 'record.start where the browser has no video recorder: UNSUPPORTED · ' + (noRec && noRec.message));
const cv = d.querySelector('#stage canvas'), keep = cv.toDataURL; cv.toDataURL = () => { throw new Error('no WebGL picture'); };
const noPic = await note(() => sim.view.screenshot()); cv.toDataURL = keep;
ok(noPic && noPic.code === 'UNSUPPORTED', 'screenshot when the 3D canvas gives no picture: UNSUPPORTED · ' + (noPic && noPic.code + ' ' + noPic.message));
ok(['BAD_ARG', 'NOT_FOUND', 'WRONG_MODE', 'RUNNING', 'BUSY', 'REFUSED', 'UNSUPPORTED'].every(c => seen.has(c)), 'every documented code but INTERNAL was met · ' + [...seen].join(', '));

// ---- messages name what is wrong
const conv = sim.line.list({ type: 'conveyor' })[0];
const top = { item: conv.id, face: 'top' };
let e = await err(() => sim.mates.add({ type: 'coin', refs: [top, 'belt'] }));
ok(e && e.code === 'BAD_ARG' && /refs\[1\]/.test(e.message), 'a ref that is a string: the message names refs[1] · ' + (e && e.message));
e = await err(() => sim.mates.add({ type: 'coin', refs: [{ id: conv.id }, top] }));
ok(e && e.code === 'BAD_ARG' && /refs\[0\]/.test(e.message) && !/geometry changed|any more/.test(e.message), 'an incomplete ref ({ id } only) is called incomplete, not "its geometry changed" · ' + (e && e.message));
e = await err(() => sim.app.loadDocument({ kind: 'line', items: 5 }));
ok(e && /^sim\.app\.loadDocument/.test(e.message), 'a refused loadDocument says which function refused (as every other message does) · ' + (e && e.message));
e = await err(() => sim.line.update(conv.id, { params: { v: '300' } }));
ok(e && e.code === 'BAD_ARG' && /\bv\b/.test(e.message) && /number/.test(e.message), 'a parameter of the wrong type names the parameter and the type · ' + (e && e.message));

await P.sleep(50);
ok(!unhandled.length, 'no unhandled Promise rejection · ' + unhandled.slice(0, 3).join(' | '));
P.end();
