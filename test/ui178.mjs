// Fix round 2 (agent B), in the built app:
// - R7-12: a camera or light on a conveyor whose kind is changed to 'line' (Properties or sim.line.update) while its rot
//   is still [0, 0, 0] is turned to [0, 0, 90] in the same Undo step, and the message says so; a rot given in the same
//   patch wins, an item already turned is left as it is, one not on a conveyor is not turned, a fixed one stays and the
//   message says to turn it.
// - R7-13: the add toast says "turned 90°" only when the app turned it.
// - R7-14 / review N1-N2: on open a value below a field's min is raised to it, past its max lowered to it, a fraction for
//   a count rounded; each named once in defaulted and the Open message; the get → update round trip passes; a linear
//   axis with a longer carriage (maxOf) still opens as it is.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, d, w, S } = P;
const $ = s => d.querySelector(s);
const J = x => JSON.stringify(x);
const E = async f => { try { await f(); return 'none'; } catch (e) { return `${e.code} ${e.message}`; } };
const toasts = []; sim.app.on('toast', e => toasts.push(e.text));
const last = () => toasts[toasts.length - 1] || '';

// ======== sim.line.update(kind 'line') on a conveyor
{
  sim.app.new({ title: 'kind' });
  const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, feed: 0 } });
  const cam = sim.line.add({ preset: 'cam', on: conv.id, pos: [-600, 0, 400] });
  const u0 = sim.app.state().undo;
  const r = sim.line.update(cam.id, { params: { kind: 'line', trig: 'pass' } });
  ok(J(r.rot) === '[0,0,90]' && sim.app.state().undo - u0 === 1 && /turned 90°/.test(last()), 'update kind line on a conveyor at rot 0: turned to [0,0,90] in one Undo step, the message says so · ' + J([r.rot, sim.app.state().undo - u0, last()]));
  sim.app.undo();
  const back = sim.line.get(cam.id);
  ok(back.params.kind === 'area' && J(back.rot) === '[0,0,0]', 'Undo takes back the kind and the turn together · ' + J([back.params.kind, back.rot]));
  sim.app.redo();
  ok(J(sim.line.get(cam.id).rot) === '[0,0,90]' && sim.line.get(cam.id).params.kind === 'line', 'Redo brings both back');

  const c2 = sim.line.add({ preset: 'cam', on: conv.id, pos: [0, 0, 400] });
  const r2 = sim.line.update(c2.id, { params: { kind: 'line', trig: 'pass' }, rot: [0, 0, 30] });
  ok(J(r2.rot) === '[0,0,30]' && !/turned 90°/.test(last()), 'a rot given in the same patch is used instead, and nothing says it was turned · ' + J([r2.rot, last()]));
  const c2b = sim.line.add({ preset: 'cam', on: conv.id, pos: [150, 0, 400] });
  const r2b = sim.line.update(c2b.id, { params: { kind: 'line', trig: 'pass' }, rot: [0, 0, 0] });
  ok(J(r2b.rot) === '[0,0,0]', 'rot [0,0,0] given in the same patch is used as given too · ' + J(r2b.rot));
  const c3 = sim.line.add({ preset: 'cam', on: conv.id, pos: [300, 0, 400], rot: [0, 0, 45] });
  const r3 = sim.line.update(c3.id, { params: { kind: 'line', trig: 'pass' } });
  ok(J(r3.rot) === '[0,0,45]', 'a camera already turned another way is left as it is · ' + J(r3.rot));
  const lt = sim.line.add({ preset: 'ring', on: conv.id, pos: [600, 0, 300] });
  const r4 = sim.line.update(lt.id, { params: { kind: 'line' } });
  ok(J(r4.rot) === '[0,0,90]', 'a ring light made a Line light on a conveyor is turned too · ' + J(r4.rot));
  const flo = sim.line.add({ preset: 'cam', pos: [0, 2000, 1200] });
  const base = sim.line.add({ preset: 'base', pos: [1000, 2000, 0] });
  const onb = sim.line.add({ preset: 'cam', on: base.id });
  const r5 = sim.line.update(flo.id, { params: { kind: 'line', trig: 'pass' } }), r6 = sim.line.update(onb.id, { params: { kind: 'line', trig: 'pass' } });
  ok(J(r5.rot) === '[0,0,0]' && J(r6.rot) === '[0,0,0]', 'on the floor or on a base: not turned · ' + J([r5.rot, r6.rot]));
  const fx = sim.line.add({ preset: 'cam', on: conv.id, pos: [900, 0, 400] });
  sim.line.update(fx.id, { fixed: true });
  const r7 = sim.line.update(fx.id, { params: { kind: 'line', trig: 'pass' } });
  ok(J(r7.rot) === '[0,0,0]' && /turn it 90°/.test(last()) && /fixed/.test(last()), 'a fixed camera is not turned; the message says to turn it 90° · ' + J([r7.rot, last()]));
  // kind back to area and to line again: the camera turned before stays as it is
  sim.line.update(cam.id, { params: { kind: 'area', trig: 'every' } });
  const r8 = sim.line.update(cam.id, { params: { kind: 'line', trig: 'pass' } });
  ok(J(r8.rot) === '[0,0,90]', 'area and back to line: the turn it has is kept (not turned again) · ' + J(r8.rot));
  // the get → update round trip of a turned camera changes nothing
  const before = J(sim.line.get(cam.id));
  sim.line.update(cam.id, { params: sim.line.get(cam.id).params, rot: sim.line.get(cam.id).rot });
  ok(J(sim.line.get(cam.id)) === before, 'get → update round trip of the turned camera changes nothing');
}

// ======== Properties: Camera type → Line-scan, one Undo step
{
  sim.app.new({ title: 'props' });
  const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, feed: 0 } });
  const cam = sim.line.add({ preset: 'cam', on: conv.id, params: { trig: 'every' } });
  S.tab = 'prop'; sim.app.select(cam.id); await P.sleep(30);
  const u0 = sim.app.state().undo;
  const sel = $('#pane select[data-k="p.kind"]'); sel.value = 'line'; sel.dispatchEvent(new w.Event('change', { bubbles: true })); await P.sleep(20);
  const g = sim.line.get(cam.id);
  ok(J(g.rot) === '[0,0,90]' && g.params.trig === 'pass' && sim.app.state().undo - u0 === 1 && /turned 90°/.test(last()) && /Each product that passes/.test(last()),
    'Properties: Camera type → Line-scan on a conveyor turns it, sets the trigger, one Undo step, one message naming both · ' + J([g.rot, g.params.trig, sim.app.state().undo - u0, last()]));
  sim.app.undo();
  ok(J(sim.line.get(cam.id).rot) === '[0,0,0]' && sim.line.get(cam.id).params.kind === 'area', 'one Undo takes it all back');
}

// ======== the add toast
{
  sim.app.new({ title: 'toast' });
  const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0] });
  sim.line.add({ preset: 'lsc4k', on: conv.id, rot: [0, 0, 90] }); const t1 = last();
  sim.line.add({ preset: 'lsc4k', on: conv.id, rot: [0, 0, 0] }); const t2 = last();
  sim.line.add({ preset: 'lsc4k', on: conv.id, pos: [100, 0, 500] }); const t3 = last();
  ok(!/turned 90°/.test(t1) && !/turned 90°/.test(t2) && /turned 90°/.test(t3), 'the add message says "turned 90°" only when the app turned it (no rot given) · ' + J([t1, t2, t3]));
}

// ======== open: clamped, rounded, defaulted; each named once; round trips pass
{
  const doc = items => ({ app: 'vsim3d', v: 2, title: 'f', items: items.map((it, i) => ({ name: it.id, pos: [i * 400, 0, 0], rot: [0, 0, 0], parent: null, ...it })), mates: [] });
  const n0 = toasts.length;
  const r = await sim.app.loadDocument(doc([
    { id: 'c', type: 'camera', p: { wd: -5, resX: 10.6, resY: 0.2, bl: 120 } },
    { id: 'b', type: 'belt', p: { z1: 5, z2: 40.5 } },
    { id: 'v', type: 'conveyor', p: { v: -50, ngEvery: 2.5 } },
    { id: 'x', type: 'linear', p: { L: 300, Lc: 400 } },
    { id: 'k', type: 'camera', p: { kind: 'xyz', bl: 'abc' } },
  ]));
  const p = id => sim.line.get(id).params;
  const got = r.defaulted.map(x => x.id + '.' + x.param).sort();
  const want = ['b.z1', 'b.z2', 'c.bl', 'c.resX', 'c.resY', 'c.wd', 'k.bl', 'k.kind', 'v.ngEvery', 'v.v'];
  const dflt = sim.line.types().find(t => t.type === 'camera').params;
  ok(J(got) === J(want), 'every repaired parameter is named once · ' + J(got));
  ok(p('c').wd === 10 && p('c').resX === 64 && p('c').resY === 1 && p('c').bl === 90 && p('b').z1 === 10 && p('b').z2 === 41 && p('v').v === 0 && p('v').ngEvery === 3,
    'below min → min (wd −5 → 10, resX 10.6 → 11 → 64, z1 5 → 10, v −50 → 0), past max → max (bl 120 → 90), fractions rounded (z2 40.5 → 41, ngEvery 2.5 → 3, resY 0.2 → 0 → 1) · ' + J([p('c'), p('b').z1, p('b').z2, p('v').v, p('v').ngEvery]));
  ok(p('k').kind === dflt.find(f => f.key === 'kind').default && p('k').bl === dflt.find(f => f.key === 'bl').default, 'an invalid choice or no number at all still gets the type default');
  ok(p('x').Lc === 400 && !got.some(k => k.startsWith('x.')), 'a linear axis with Lc past L − 10 (maxOf) opens as it is');
  const tt = toasts.slice(n0).find(t => /^Opened/.test(t)) || '';
  ok(/10 values were invalid and were repaired \(clamped to the range, rounded or set to the default\)/.test(tt), 'the Open message says how many values were repaired, and how · ' + tt);
  const rt = []; for (const id of ['c', 'b', 'v', 'x', 'k']) { const e = await E(() => sim.line.update(id, { params: sim.line.get(id).params })); if (e !== 'none') rt.push(id + ' ' + e); }
  ok(!rt.length, 'and every get → update round trip passes · ' + rt.join(' | '));
}
P.end();
