// Agent C round 6 — C67–C71 re-checked with variations, and the rest of B's round-5 fixes against behaviour:
// - C67: the Help API text is what the panel shows, function by function (signature, every parameter with its
//   description, returns, example), the panel shows nothing the text leaves out, every topic both ways; the Help
//   search finds parameters and example calls;
// - C68: linear axes linX / linZ / cyl: A and B at ±(L − Lc)/2 taken, ±1 µm past it BAD_ARG, through add and update,
//   with L / Lc in the same patch; a change of L or Lc alone that leaves A / B past the travel (C75); the panel clamps;
// - C69 / C70: the camera and product notes against behaviour, other working distances, product heights, mounts;
// - C71: BAD_ARG for a value out of range, REFUSED for values in range that the geometry can not take (the case B's
//   mechanical edits of ui74 / ui98 stopped covering: a setDimension the sketch can not take), per the error table;
// - Assembly numbers without a range: a Linear Component Pattern with spacing 0 (C77).
import { asmHarness } from './lib/asm-harness.mjs';
import fs from 'fs';

const unhandled = [];
process.on('unhandledRejection', e => unhandled.push(String(e && e.message || e)));
const H = await asmHarness({ env: null });
const { ok, w, d } = H, sim = w.sim, S = w.__app.S;
const err = async fn => { try { const r = await fn(); return { ok: r }; } catch (e) { return e; } };
const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e;
const norm = s => String(s).replace(/\s+/g, ' ').trim();

// ======== C67: Help API text = panel, function by function
{
  const ALL = sim.describe(), text = norm(sim.help.topic('api').text);
  const miss = [];
  for (const e of ALL) {
    const i = text.indexOf(e.name + '(');
    if (i < 0) { miss.push(e.name + ': no signature'); continue; }
    for (const p of e.params) { if (!text.includes(p.name)) miss.push(`${e.name}: param ${p.name}`); if (p.desc && !text.includes(norm(p.desc))) miss.push(`${e.name}: desc of ${p.name}`); }
    if (e.example && !text.includes(norm(e.example))) miss.push(e.name + ': example');
    if (e.returns && !text.includes(norm(e.returns))) miss.push(e.name + ': returns');
    if (!text.includes(norm(e.summary))) miss.push(e.name + ': summary');
  }
  ok(!miss.length, `C67 the API topic's text has, for every function of describe() (${ALL.length}), its signature, summary, every parameter with its description, returns and example · ${miss.slice(0, 8).join(' | ')}`);
  // both ways, every topic: the words the panel shows (buttons left out) and the words of the text
  const words = s => new Set(s.toLowerCase().split(/[^\p{L}\p{N}_.]+/u).map(x => x.replace(/^\.+|\.+$/g, '')).filter(x => x.length > 1));
  const diff = [];
  for (const t of sim.help.topics()) {
    sim.help.open(t.id);
    const tn = [], tw = d.createTreeWalker(d.getElementById('helpDoc'), 4); let nd; while ((nd = tw.nextNode())) if (!nd.parentElement.closest('button')) tn.push(nd.textContent);
    const P = words(tn.join(' ')), T = words(sim.help.topic(t.id).text);
    const pOnly = [...P].filter(x => !T.has(x)), tOnly = [...T].filter(x => !P.has(x));
    if (pOnly.length || tOnly.length) diff.push(`${t.id}: panel only ${pOnly.slice(0, 5).join(' ')}; text only ${tOnly.slice(0, 5).join(' ')}`);
  }
  sim.help.close();
  ok(!diff.length, `every Help topic (${sim.help.topics().length}): the panel and sim.help.topic(id).text have the same words, both ways · ${diff.join(' | ')}`);
  const hits = {};
  for (const q of ['opts.keepOpen', 'rule.then', 'patch.params', 'opts.onConflict', 'opts.keepWithSeed', 'sim.logic.schema()', 'opts.since']) hits[q] = sim.help.search(q).some(h => h.id === 'api');
  ok(Object.values(hits).every(Boolean), 'Help search finds parameters and example calls of the API topic · ' + JSON.stringify(hits));
}

// ======== C68: linear axes, A / B on the travel
sim.app.setMode('line'); sim.app.new({ title: 'C111 axes' });
{
  const res = [], eps = 0.001;
  for (const id of ['linX', 'linZ', 'cyl']) {
    const pr = sim.line.presets().find(p => p.id === id), lim = (pr.params.L - pr.params.Lc) / 2;
    for (const k of ['A', 'B']) for (const s of [-1, 1]) {
      const v = s * (lim + eps);
      const add = await err(() => sim.line.add({ preset: id, pos: [0, 3000, 0], params: { [k]: v } }));
      if (!(add.code === 'BAD_ARG' && add.message.includes(`±${lim} mm`) && add.message.includes(`params.${k}`))) res.push(`${id} add ${k} ${v}: ${add.code || 'taken'}`);
      if (add.ok) sim.line.remove(add.ok.id);
      const at = await err(() => sim.line.add({ preset: id, pos: [0, 3000, 0], params: { [k]: s * lim } }));
      if (at.code) res.push(`${id} add ${k} ${s * lim}: ${at.code}`);
      else {
        const up = await err(() => sim.line.update(at.ok.id, { params: { [k]: v } }));
        if (up.code !== 'BAD_ARG') res.push(`${id} update ${k} ${v}: ${up.code || 'taken'}`);
        const grow = await err(() => sim.line.update(at.ok.id, { params: { L: pr.params.L + 2, [k]: v } }));
        if (grow.code) res.push(`${id} update L + 2 with ${k} ${v} in the same patch: ${grow.code}`);
        sim.line.remove(at.ok.id);
      }
    }
  }
  ok(!res.length, 'C68 linX, linZ, cyl: A / B exactly at ±(L − Lc)/2 taken by add, 1 µm past it BAD_ARG naming ±limit and the field (add and update, both ends, both signs), taken again when L grows in the same patch · ' + res.join(' | '));
  // C75: L or Lc changed alone
  const ax = sim.line.add({ preset: 'linX', pos: [0, 0, 0], params: { A: -300, B: 300 } });
  const shrink = await err(() => sim.line.update(ax.id, { params: { L: 500 } }));
  const after = sim.line.get(ax.id).params;
  const round = await err(() => sim.line.update(ax.id, { params: sim.line.get(ax.id).params }));
  ok(shrink.code === 'BAD_ARG' || (Math.abs(after.A) <= (after.L - after.Lc) / 2 && !round.code), `C75 line.update(linX, { params: { L: 500 } }) with A −300 / B 300 (travel then ±170): refused (BAD_ARG naming A / B) or A / B brought onto the travel, never kept past it · ${shrink.code || 'taken'}, A ${after.A} B ${after.B} with L ${after.L}; then line.update(id, { params: line.get(id).params }) → ${round.code || 'ok'}`);
  sim.line.remove(ax.id);
  const ax2 = sim.line.add({ preset: 'cyl', pos: [0, 0, 0], params: { A: -100, B: 100 } });
  const grow = await err(() => sim.line.update(ax2.id, { params: { Lc: 150 } })), p2 = sim.line.get(ax2.id).params;
  ok(grow.code === 'BAD_ARG' || Math.abs(p2.B) <= (p2.L - p2.Lc) / 2, `C75 the same for a longer carriage: cyl Lc 60 → 150 with A −100 / B 100 (travel then ±55) · ${grow.code || 'taken'}, A ${p2.A} B ${p2.B}`);
  sim.line.remove(ax2.id);
  // the Properties panel still clamps a typed value, with its Note
  const ax3 = sim.line.add({ preset: 'linX', pos: [0, 0, 0] });
  w.__app.select(ax3.id); H.field('p.A', '-400');
  const pA = S.doc.items.find(i => i.id === ax3.id).p.A;
  ok(pA === -320 || (pA === -400 && /past the travel limit and was clamped/.test(d.getElementById('pane').textContent)), `the Properties panel takes a typed A of −400 without an error and clamps it (stored ${pA}, Note row shown)`);
  H.field('p.L', '1200,5');
  ok(S.doc.items.find(i => i.id === ax3.id).p.L === 1200.5, 'the Properties panel still reads "1200,5" as 1200.5 (a typed field is not the API)');
  sim.line.remove(ax3.id);
}

// ======== C69 / C70: the camera and product notes
sim.app.new({ title: 'C111 camera' });
{
  const res = [];
  const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 2000, W: 400, v: 0 } });
  const BELT = sim.line.get(conv.id).params.H;
  for (const wd of [150, 300]) for (const Hp of [50, 120]) {
    const cam = sim.line.add({ preset: 'cam', on: conv.id, params: { wd } });
    const g = sim.line.get(cam.id);
    if (!near(g.pos[2], wd + 100) || !near(g.lens[2], BELT + wd)) res.push(`wd ${wd}: added at z ${g.pos[2]}, lens ${g.lens[2]}`);
    const bx = sim.line.add({ preset: 'box', on: conv.id, params: { H: Hp } });
    sim.line.update(cam.id, { pos: [0, 0, wd + 100 + Hp] });
    const up = sim.run.inspect(cam.id).products.find(p => p.id === bx.id);
    sim.line.update(cam.id, { pos: [0, 0, wd + 100 - Hp] });
    const down = sim.run.inspect(cam.id).products.find(p => p.id === bx.id);
    if (!(up && up.focus && !(down && down.focus))) res.push(`wd ${wd} H ${Hp}: raised ${up && up.focus}, lowered ${down && down.focus}`);
    sim.line.remove(bx.id); sim.line.remove(cam.id);
  }
  // on a base: the lens wd above the base top
  const base = sim.line.add({ preset: 'base', pos: [0, 2000, 0] }), top = sim.line.get(base.id).params.H;
  const cb = sim.line.add({ preset: 'cam', on: base.id }), gb = sim.line.get(cb.id);
  if (!near(gb.pos[2], gb.params.wd + 100) || !near(gb.lens[2] - (top ?? gb.lens[2] - gb.params.wd), gb.params.wd)) res.push(`on a base: pos z ${gb.pos[2]}, lens ${gb.lens[2]}, base top ${top}`);
  ok(!res.length, 'C69 the camera note holds for wd 150 / 300 and products 50 / 120 mm high: added with on, pos z = wd + 100 (lens wd above the belt); raised by the product height the top is in focus, lowered it is not; on a base too · ' + res.join(' | '));
  const placement = sim.help.topic('api').text, line = sim.help.topic('line').text;
  ok(/\*\*raise\*\*|raise it by the product height/.test(placement) && !/lower it by the product height/.test(placement) && /nâng camera/.test(line) && !/hạ camera/.test(line), 'the Help API text says raise (wd + 100 + H), the Help topic Bố trí says "nâng camera", neither says lower');
  const readme = fs.readFileSync('README.md', 'utf8');
  ok(!/hạ camera \d+|lower it by the product height/.test(readme), 'README does not tell to lower the camera');
  // C70: products with on
  const p1 = sim.line.add({ preset: 'box', on: conv.id }), p2 = sim.line.add({ preset: 'box', on: conv.id, pos: [200, 80, 0] }), p3 = sim.line.add({ preset: 'can', on: conv.id, pos: [-300, -120, 0] });
  ok(p1.pos[1] === 0 && p2.pos[1] === 80 && p3.pos[1] === -120, `C70 a product added with on and no pos is centred across the belt (y 0); with pos it goes where pos says (y 80, y −120) · ${p1.pos} | ${p2.pos} | ${p3.pos}`);
}

// ======== C71: BAD_ARG out of range, REFUSED in range that the geometry can not take
await sim.part.open(); sim.part.new({ name: 'C111 ranges' });
{
  const codes = {};
  const sk = await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'rect', p1: [0, 0], p2: [60, 40] }] });
  const ex = await sim.part.addFeature({ type: 'extrude', sketch: sk.id, d: 20 });
  const top = (await sim.part.faces({ normal: [0, 0, 1] }))[0];
  for (const [n, o] of [['fillet r 0', { type: 'fillet', refs: [{ edge: 0 }], r: 0 }], ['hole dia -1', { type: 'hole', face: top.ref, pts: [[10, 10, 20]], dia: -1, depth: 5 }], ['revolve ang 361', { type: 'revolve', sketch: sk.id, axis: 'H', ang: 361 }], ['lpattern d 0', { type: 'lpattern', feats: [ex.id], dir: 'X', n: 2, d: 0 }]]) codes[n] = (await err(() => sim.part.addFeature(o))).code || 'taken';
  for (const [n, o] of [['fillet r 500 (too big)', { type: 'fillet', refs: [{ edge: 0 }], r: 500 }], ['hole dia 500 (nothing left)', { type: 'hole', face: top.ref, pts: [[10, 10, 20]], dia: 500, depth: 5 }], ['lpattern n 1 (nothing to copy)', { type: 'lpattern', feats: [ex.id], dir: 'X', n: 1, d: 10 }]]) codes[n] = (await err(() => sim.part.addFeature(o))).code || 'taken';
  await sim.part.addSketch({ plane: 'XY', entities: [{ type: 'line', a: [100, 0], b: [140, 0] }, { type: 'circle', c: [200, 0], r: 5 }], keepOpen: true });
  const dia = sim.part.sketchRelate({ type: 'diameter', refs: ['C2'], value: 10 });
  sim.part.sketchRelate({ type: 'fix', refs: ['C2'] });
  codes['sketchRelate angle 0'] = (await err(() => sim.part.sketchRelate({ type: 'angle', refs: ['L1', 'H'], value: 0 }))).code || 'taken';
  codes['setDimension(dia, -5)'] = (await err(() => sim.part.setDimension(dia.id, -5))).code || 'taken';
  const p0 = JSON.stringify(S.part), u0 = sim.app.state().undo, r0 = sim.app.state().rev;
  const fixed = await err(() => sim.part.setDimension(dia.id, 30));
  codes['setDimension(dia, 30) of a fixed circle (in range, the sketch can not take it)'] = fixed.code || 'taken';
  const same = JSON.stringify(S.part) === p0 && sim.app.state().undo === u0 && sim.app.state().rev === r0;
  codes['radius on a circle that has a diameter (over-defines)'] = (await err(() => sim.part.sketchRelate({ type: 'radius', refs: ['C2'], value: 8 }))).code || 'taken';
  await sim.part.exitSketch();
  const want = { 'fillet r 0': 'BAD_ARG', 'hole dia -1': 'BAD_ARG', 'revolve ang 361': 'BAD_ARG', 'lpattern d 0': 'BAD_ARG', 'sketchRelate angle 0': 'BAD_ARG', 'setDimension(dia, -5)': 'BAD_ARG', 'fillet r 500 (too big)': 'REFUSED', 'hole dia 500 (nothing left)': 'REFUSED', 'lpattern n 1 (nothing to copy)': 'REFUSED', 'setDimension(dia, 30) of a fixed circle (in range, the sketch can not take it)': 'REFUSED', 'radius on a circle that has a diameter (over-defines)': 'REFUSED' };
  ok(Object.entries(want).every(([k, v]) => codes[k] === v), 'C71 per the error table: a value out of its range is BAD_ARG; values in range the geometry or the sketch can not take are REFUSED · ' + JSON.stringify(codes));
  ok(same, 'the REFUSED setDimension changed nothing (part, Undo, rev) — the case ui74 / ui98 covered before their C71 edit');
  const tbl = sim.errorCodes;
  ok(/out of its range/.test(tbl.BAD_ARG) && /each in its range, do not work together/.test(tbl.REFUSED), 'the error table says so: BAD_ARG "out of its range", REFUSED "values, each in its range, do not work together"');
}

// ======== C77: Assembly numbers without a range
{
  const blk = sim.app.getDocument();
  await sim.assembly.open(); sim.assembly.new({ title: 'C111 pattern' });
  const [a] = await sim.assembly.insert({ part: blk, at: [0, 0, 0] });
  const edge = sim.mates.features(a.id, { entity: 'edge', limit: 1 })[0];
  const res = {};
  for (const [n, o] of [['spacing 0', { count: 2, spacing: 0 }], ['spacing -50', { count: 2, spacing: -50 }]]) {
    const r = await err(() => sim.assembly.pattern({ type: 'linear', ids: [a.id], ref: edge.ref, ...o }));
    res[n] = r.code || `taken, copy at ${JSON.stringify(sim.assembly.get(r.ok[0].id).world.pos)}`;
    if (r.ok) for (const c of r.ok) sim.assembly.remove(c.id);
  }
  ok(res['spacing 0'] === 'BAD_ARG', `C77 a Linear Component Pattern with spacing 0 puts the copy on the seed (a full clash) and is taken, while the Part's Linear Pattern refuses d 0 (BAD_ARG, C71) · ${JSON.stringify(res)}`);
  const lim = {};
  for (const v of [0, -1, 1.5]) { const r = await err(() => sim.mates.features(a.id, { limit: v })); lim[v] = r.code || r.ok.length; }
  ok(Object.values(lim).every(v => v === 'BAD_ARG'), `C77 mates.features limit 0 / −1 / 1.5 ("At most this many") is BAD_ARG, not every feature · ${JSON.stringify(lim)} (of ${sim.mates.features(a.id).length})`);
}

ok(!unhandled.length, 'no unhandled rejections ' + unhandled.join(' | '));
H.end();
