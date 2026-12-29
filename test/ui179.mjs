// Round 7c (tester agent C): verification of fix round 2 (532e9aa), the edges ui178 does not reach.
// - R7-12: a camera held by a mate is not turned (one Undo step, the message says its mates hold it); Properties on a
//   light (Line light), on a fixed camera, on a floor camera and on one already turned; pos (no rot) or fixed: true in
//   the same patch; kind 'line' given again says nothing; a camera turned this way images a box; an old file's line-scan
//   camera at rot 0 keeps it until its kind is chosen again.
// - R7-14: open leaves a value at exactly min / max alone, rounds a negative fraction then clamps it, reads a string
//   below min, repairs L while keeping an Lc past L − 10, defaults a boolean or array for a number, keeps a number with
//   no max, names a fraction rounded to min, the one-value message; Save → Open repairs nothing more.
// - Files saved by the build before round 7 (94aa5b9) and by round 7 before the fixes (78bd44d, every preset) open with
//   defaulted [] and unchanged params and poses (test/fixtures/line-*.json).
// - The Trigger message on a kind change says "an area camera" (not "a area"), and names a smart camera as one.
import { simPage } from './lib/sim-page.mjs';
import fs from 'fs';

const P = await simPage(), { ok, sim, d, w, S } = P;
const $ = s => d.querySelector(s);
const J = x => JSON.stringify(x);
const E = async f => { try { await f(); return 'none'; } catch (e) { return `${e.code} ${e.message}`; } };
const toasts = []; sim.app.on('toast', e => toasts.push(e.text));
const since = n => toasts.slice(n);
// choose a value in the Properties pane's select (queried each time: the pane is drawn again after a change)
const choose = async (k, v) => { const s = $(`#pane select[data-k="${k}"]`); s.value = v; s.dispatchEvent(new w.Event('change', { bubbles: true })); await P.sleep(20); };

// ======== R7-12 edges through the API
{
  sim.app.new({ title: 'held' });
  const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, feed: 0 } });
  const cam = sim.line.add({ preset: 'cam', on: conv.id, pos: [-600, 0, 400] });
  const base = sim.line.add({ preset: 'base', pos: [0, 2000, 0] });
  sim.line.update(base.id, { fixed: true });
  const fa = sim.mates.features(cam.id, { normal: [1, 0, 0], limit: 1 })[0].ref, fb = sim.mates.features(base.id, { normal: [1, 0, 0], limit: 1 })[0].ref;
  sim.mates.add({ type: 'lock', refs: [fa, fb] });
  const n0 = toasts.length, u0 = sim.app.state().undo;
  const e = await E(() => sim.line.update(cam.id, { params: { kind: 'line', trig: 'pass' } }));
  const g = sim.line.get(cam.id), m = since(n0);
  ok(e === 'none' && g.params.kind === 'line' && J(g.rot) === '[0,0,0]' && sim.app.state().undo - u0 === 1 && m.length === 1 && /turn it 90°/.test(m[0]) && /its mates hold it/.test(m[0]) && !/turned 90°/.test(m.join()),
    'a camera its Lock mate holds: kind set, not turned, one Undo step, one message saying to turn it (its mates hold it) · ' + J([e, g.rot, sim.app.state().undo - u0, m]));
  sim.app.undo();
  ok(sim.line.get(cam.id).params.kind === 'area' && J(sim.line.get(cam.id).rot) === '[0,0,0]', 'Undo takes the kind back');

  const pp = sim.line.add({ preset: 'cam', on: conv.id, pos: [-1200, 0, 400] });
  const r1 = sim.line.update(pp.id, { params: { kind: 'line', trig: 'pass' }, pos: [-1100, 0, 450] });
  ok(J(r1.rot) === '[0,0,90]' && J(r1.pos) === '[-1100,0,450]', 'pos (no rot) in the same patch: turned, and at the pos given · ' + J([r1.rot, r1.pos]));
  const fx = sim.line.add({ preset: 'cam', on: conv.id, pos: [600, 0, 400] });
  const n1 = toasts.length;
  const r2 = sim.line.update(fx.id, { params: { kind: 'line', trig: 'pass' }, fixed: true });
  ok(J(r2.rot) === '[0,0,90]' && r2.fixed && /turned 90°/.test(since(n1).join()), 'fixed: true in the same patch: turned first, then fixed · ' + J([r2.rot, r2.fixed, since(n1)]));
  const n2 = toasts.length;
  sim.line.update(fx.id, { params: { kind: 'line' } });
  ok(!since(n2).length && J(sim.line.get(fx.id).rot) === '[0,0,90]', 'kind line given again to a line-scan camera: nothing changes, no message · ' + J(since(n2)));
}

// ======== R7-12 edges through Properties
{
  sim.app.new({ title: 'props' });
  const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, feed: 0 } });
  S.tab = 'prop';
  const lt = sim.line.add({ preset: 'ring', on: conv.id, pos: [600, 0, 300] });
  sim.app.select(lt.id); await P.sleep(30);
  let n = toasts.length, u = sim.app.state().undo;
  await choose('p.kind', 'line');
  ok(J(sim.line.get(lt.id).rot) === '[0,0,90]' && sim.app.state().undo - u === 1 && /Line light on Conveyor: turned 90°/.test(since(n).pop() || ''),
    'Properties: Light type → Line light on a conveyor turns it, one Undo step, the message says so · ' + J([sim.line.get(lt.id).rot, sim.app.state().undo - u, since(n)]));
  sim.app.undo();
  ok(J(sim.line.get(lt.id).rot) === '[0,0,0]' && sim.line.get(lt.id).params.kind !== 'line', 'one Undo takes the Line light back to the ring light at rot 0');

  const fx = sim.line.add({ preset: 'cam', on: conv.id, pos: [900, 0, 400] }); sim.line.update(fx.id, { fixed: true });
  sim.app.select(fx.id); await P.sleep(30);
  n = toasts.length; u = sim.app.state().undo;
  await choose('p.kind', 'line');
  ok(J(sim.line.get(fx.id).rot) === '[0,0,0]' && sim.line.get(fx.id).params.kind === 'line' && sim.app.state().undo - u === 1 && /Float it first/.test(since(n).pop() || '') && !/turned 90°/.test(since(n).join()),
    'Properties on a fixed camera: kind set, not turned, the message says to Float it first and turn it · ' + J([sim.line.get(fx.id).rot, since(n)]));

  const fl = sim.line.add({ preset: 'cam', pos: [0, 3000, 1200] });
  sim.app.select(fl.id); await P.sleep(30); n = toasts.length;
  await choose('p.kind', 'line');
  const rr = sim.line.add({ preset: 'cam', on: conv.id, pos: [1200, 0, 400], rot: [0, 0, 45] });
  sim.app.select(rr.id); await P.sleep(30);
  await choose('p.kind', 'line');
  const msgs = since(n).filter(t => /turn/.test(t));
  ok(J(sim.line.get(fl.id).rot) === '[0,0,0]' && J(sim.line.get(rr.id).rot) === '[0,0,45]' && !msgs.length,
    'Properties on a floor camera and on one already turned 45°: not turned, no turn message · ' + J([sim.line.get(fl.id).rot, sim.line.get(rr.id).rot, msgs]));
}

// ======== a camera turned by update images a box
{
  sim.app.new({ title: 'run' });
  const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, feed: 0, v: 200 } });
  const cam = sim.line.add({ preset: 'cam', on: conv.id, pos: [300, 0, 500] });
  sim.line.update(cam.id, { params: { kind: 'line', trig: 'pass' } });
  sim.line.add({ preset: 'box', on: conv.id, pos: [-1000, 0, 0] });
  sim.run.advance(15);
  const ev = sim.run.events({ kind: 'inspect' }).filter(e => e.id === cam.id);
  ok(ev.length === 1 && ev[0].result === 'OK' && ev[0].scan, 'a camera made line-scan by update on a conveyor (turned) images the box crossing it · ' + J(ev.map(e => [e.result, e.scan])));
  sim.run.reset();
}

// ======== an old file's line-scan camera at rot 0 on a conveyor
{
  await sim.app.loadDocument({ app: 'vsim3d', v: 2, title: 'o', items: [
    { id: 'cv', type: 'conveyor', name: 'Conv', pos: [0, 0, 0], rot: [0, 0, 0], parent: null, p: {} },
    { id: 'lc', type: 'camera', name: 'LC', pos: [0, 0, 500], rot: [0, 0, 0], parent: { id: 'cv', mount: 'belt' }, p: { kind: 'line', trig: 'pass' } }], mates: [] });
  const r0 = J(sim.line.get('lc').rot);
  sim.line.update('lc', { params: { wd: 350 } });
  const r1 = J(sim.line.get('lc').rot);
  S.tab = 'prop'; sim.app.select('lc'); await P.sleep(30);
  await choose('p.kind', 'area'); await choose('p.kind', 'line');
  ok(r0 === '[0,0,0]' && r1 === '[0,0,0]' && J(sim.line.get('lc').rot) === '[0,0,90]', 'an old file\'s line-scan camera at rot 0 opens and stays at rot 0 when another parameter changes; Camera type chosen again (area → line-scan) turns it · ' + J([r0, r1, sim.line.get('lc').rot]));
}

// ======== the Trigger message on a kind change
{
  sim.app.new({ title: 'trig' });
  const cam = sim.line.add({ preset: 'cam', pos: [0, 0, 1200], params: { kind: 'line', trig: 'pass' } });
  S.tab = 'prop'; sim.app.select(cam.id); await P.sleep(30);
  let n = toasts.length; await choose('p.kind', 'area'); const a = since(n).join(' | ');
  sim.line.update(cam.id, { params: { kind: 'line', trig: 'pass' } }); sim.app.select(cam.id); await P.sleep(30);
  n = toasts.length; await choose('p.kind', 'smart'); const s = since(n).join(' | ');
  ok(/for an area camera/.test(a) && !/for a area/.test(a) && !/area camera/.test(s), 'Camera type line-scan → area says "for an area camera", → smart does not call it an area camera · ' + J([a, s]));
}

// ======== R7-14 edges on open
{
  const doc = items => ({ app: 'vsim3d', v: 2, title: 'f', items: items.map((it, i) => ({ name: it.id, pos: [i * 400, 0, 0], rot: [0, 0, 0], parent: null, ...it })), mates: [] });
  const n0 = toasts.length;
  const r = await sim.app.loadDocument(doc([
    { id: 'a', type: 'camera', p: { wd: 10, bl: 90, resX: 64 } },
    { id: 'b', type: 'conveyor', p: { ngEvery: -2.5, v: '-5', L: '199.6' } },
    { id: 'c', type: 'linear', p: { L: 100, Lc: 10 } },
    { id: 'e', type: 'linear', p: { L: 100, Lc: 400 } },
    { id: 'g', type: 'camera', p: { resX: true, wd: [] } },
    { id: 'h', type: 'camera', p: { resX: 1e9 } },
    { id: 'i', type: 'conveyor', p: { ngEvery: 0.4 } },
  ]));
  const p = id => sim.line.get(id).params, got = r.defaulted.map(x => x.id + '.' + x.param).sort();
  const dc = sim.line.types().find(t => t.type === 'camera').params;
  ok(J(got) === J(['b.L', 'b.ngEvery', 'b.v', 'c.L', 'c.Lc', 'e.L', 'g.resX', 'g.wd', 'i.ngEvery']), 'repaired once each, and nothing at exactly min / max or with no max · ' + J(got));
  ok(p('a').wd === 10 && p('a').bl === 90 && p('a').resX === 64 && p('h').resX === 1e9, 'exactly min / max kept, a count with no max kept');
  ok(p('b').ngEvery === 0 && p('b').v === 0 && p('b').L === 200 && p('i').ngEvery === 0, 'negative fraction rounded then clamped (−2.5 → 0), a string below min clamped ("-5" → 0, "199.6" → 200), a fraction rounded to min named (0.4 → 0) · ' + J([p('b'), p('i').ngEvery]));
  ok(p('c').L === 150 && p('c').Lc === 30 && p('e').L === 150 && p('e').Lc === 400, 'L and Lc below min raised; L raised with an Lc past L − 10 that stays as it is · ' + J([p('c').L, p('c').Lc, p('e').L, p('e').Lc]));
  ok(p('g').resX === dc.find(f => f.key === 'resX').default && p('g').wd === dc.find(f => f.key === 'wd').default, 'true / [] for a number: the type default');
  const rt = []; for (const id of 'abcegi') { const x = await E(() => sim.line.update(id, { params: sim.line.get(id).params })); if (x !== 'none') rt.push(id + ' ' + x); }
  const r2 = await sim.app.loadDocument(sim.app.getDocument());
  ok(!rt.length && !r2.defaulted.length, 'round trips pass, and Save → Open repairs nothing more · ' + J([rt, r2.defaulted]));
  const r3 = await sim.app.loadDocument(doc([{ id: 'z', type: 'camera', p: { wd: 3 } }]));
  const t = toasts.slice(n0).filter(x => /^Opened/.test(x)).pop() || '';
  ok(J(r3.defaulted.map(x => x.param)) === '["wd"]' && /1 value was invalid and was repaired \(clamped to the range, rounded or set to the default\): z wd$/.test(t), 'one repaired value: the singular message names it · ' + t);
}

// ======== files saved by older builds
for (const [f, label] of [['test/fixtures/line-94aa5b9.json', 'the build before round 7 (94aa5b9)'], ['test/fixtures/line-78bd44d.json', 'round 7 before the fixes (78bd44d, every preset)']]) {
  const doc = JSON.parse(fs.readFileSync(f, 'utf8'));
  const r = await sim.app.loadDocument(doc);
  const diff = [];
  for (const it of doc.items) {
    const g = sim.line.get(it.id);
    for (const [k, v] of Object.entries(it.p || {})) if (J(g.params[k]) !== J(v)) diff.push(`${it.name}.${k} ${J(v)}→${J(g.params[k])}`);
    for (const a of ['pos', 'rot']) if (it[a].some((x, i) => Math.abs(x - g[a][i]) > 1e-3)) diff.push(`${it.name} ${a} ${J(it[a])}→${J(g[a])}`);
  }
  const rt = []; for (const it of doc.items) { const x = await E(() => sim.line.update(it.id, { params: sim.line.get(it.id).params })); if (x !== 'none') rt.push(it.name + ' ' + x); }
  const r2 = await sim.app.loadDocument(sim.app.getDocument());
  ok(!r.defaulted.length && !diff.length && !rt.length && !r2.defaulted.length, `a file saved by ${label} opens with defaulted [], params and poses unchanged, round trips pass, Save → Open repairs nothing · ` + J([r.defaulted, diff.slice(0, 4), rt.slice(0, 3), r2.defaulted]));
}
P.end();
