// Agent C round 5 — the docs-gap work of round 4 checked against the catalog and the real behaviour:
// - docs/API.md "Equipment types and presets": every preset row and every type's parameters (default, minimum) are
//   what sim.line.presets() / types() give; the preset summaries match their parameters (and, for the linear axes,
//   the travel the axis really makes); the Help topic API cho agent has the same tables;
// - PLACEMENT, each note tried: the camera's lens / aim against View Through Camera, the focus band (wd ± dof/2),
//   the whole / partial edge (fw), "added with on ... lower it by the product height"; the photo eye's beam
//   height; the conveyor frame (feeder end, a product added with on); the Reject Pusher: where it stands when added
//   with on and no pos (API and the library click with the conveyor selected), the rule for a product to leave
//   (y + S + half the width > W/2) on both sides of the limit for a box and a can, where a pushed product goes, a
//   pusher on the floor with H = belt height; pushers in files, duplicated or brought back by Undo keep their
//   place; a camera on a moving carriage: lens / aim follow during the run; fired vs the delayed action.
import { asmHarness } from './lib/asm-harness.mjs';
import fs from 'fs';

const H = await asmHarness({ env: null });
const { ok, w, d } = H, sim = w.sim;
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const md = fs.readFileSync('docs/API.md', 'utf8');
const TYPES = sim.line.types(), PRE = sim.line.presets();
const fmt = v => typeof v === 'string' ? `'${v}'` : String(v);

// ======== the tables in docs/API.md
{
  const sec = md.slice(md.indexOf('### Presets'), md.indexOf('## Reference'));
  const rows = new Map([...sec.matchAll(/^\| `(\w+)` \| `(\w+)` \| ([^|]+) \| ([^|]+) \| ([^|]+) \|$/gm)].map(m => [m[1], { type: m[2], name: m[3].trim(), summary: m[4].trim(), diff: m[5].trim() }]));
  const bad = [];
  for (const p of PRE) {
    const r = rows.get(p.id), T = TYPES.find(t => t.type === p.type);
    const want = Object.entries(p.params).filter(([k, v]) => { const q = T.params.find(x => x.key === k); return q && q.default !== v; }).map(([k, v]) => `${k}: ${fmt(v)}`).join(', ') || "(the type's defaults)";
    if (!r) { bad.push(p.id + ' missing'); continue; }
    if (r.type !== p.type || r.name !== p.name || r.summary !== p.summary || r.diff !== want) bad.push(`${p.id}: ${JSON.stringify(r)} vs ${want}`);
  }
  ok(!bad.length && rows.size === PRE.length, `docs/API.md preset table: one row per preset (${rows.size}), type, name, summary and the params that differ from the type's defaults as presets() gives them · ${bad.join(' | ')}`);
  const tsec = md.slice(md.indexOf('### Types and their parameters'), md.indexOf('## Reference'));
  const bad2 = [];
  for (const T of TYPES) {
    const row = tsec.split('\n').find(l => l.startsWith('| `' + T.type + '` |'));
    if (!row) { bad2.push(T.type + ' missing'); continue; }
    if (!row.includes(T.mount ? '`' + T.mount + '`' : '—')) bad2.push(T.type + ' mount');
    const keys = T.params.map(p => p.key), at = keys.map(k => row.indexOf('`' + k + '` '));
    T.params.forEach((p, i) => {
      if (at[i] < 0) { bad2.push(`${T.type}.${p.key} missing`); return; }
      const seg = row.slice(at[i], i + 1 < keys.length && at[i + 1] > at[i] ? at[i + 1] : undefined);
      if (!seg.includes(`default ${fmt(p.default)}`)) bad2.push(`${T.type}.${p.key} default ${fmt(p.default)} · ${seg.slice(0, 80)}`);
      if (p.min != null && !seg.includes(`≥ ${p.min}`)) bad2.push(`${T.type}.${p.key} min ${p.min}`);
      if (p.unit && !seg.includes(`(${p.unit})`)) bad2.push(`${T.type}.${p.key} unit ${p.unit}`);
    });
  }
  ok(!bad2.length, `docs/API.md type table: every parameter of every type with its default, minimum and unit as types() gives them (${TYPES.length} types) · ${bad2.slice(0, 8).join(' | ')}`);
  const ht = sim.help.topic('api').text;
  ok(PRE.every(p => ht.includes(p.id) && ht.includes(p.summary)) && TYPES.every(t => t.params.every(p => ht.includes(p.key))), 'the Help topic API cho agent has the same preset and parameter tables');
}

// ======== the preset summaries against their parameters
{
  const P = id => ({ ...TYPES.find(t => t.type === PRE.find(p => p.id === id).type).params.reduce((o, p) => (o[p.key] = p.default, o), {}), ...PRE.find(p => p.id === id).params });
  const sm = id => PRE.find(p => p.id === id).summary;
  const checks = {
    conv: () => sm('conv').startsWith(`${P('conv').L} × ${P('conv').W} mm, ${P('conv').v} mm/s`),
    convFeed: () => sm('convFeed').includes(`every ${P('convFeed').feed} s`),
    convRoll: () => sm('convRoll').startsWith(`${P('convRoll').L} × ${P('convRoll').W} mm`),
    rot: () => sm('rot') === `Ø${P('rot').D}, ${P('rot').step}° index`,
    rotC: () => sm('rotC') === `Ø${P('rotC').D}, ${P('rotC').w}°/s`,
    base: () => sm('base') === `${P('base').L} × ${P('base').W} × ${P('base').H} mm`,
    post: () => sm('post') === `${P('post').S} × ${P('post').S} × ${P('post').H} mm`,
    arm: () => sm('arm') === `${P('arm').L} × ${P('arm').W} × ${P('arm').H} mm`,
    cam: () => sm('cam').startsWith(`${P('cam').fw} × ${P('cam').fh} mm`),
    ring: () => sm('ring') === `Ø${P('ring').D} mm`,
    // r7 machine vision: the key figures of each camera and light preset come from its parameters
    camC: () => sm('camC') === `${P('camC').fw} × ${P('camC').fh} mm · 5 MP ${P('camC').resX} × ${P('camC').resY}`,
    camHi: () => sm('camHi') === `${P('camHi').fw} × ${P('camHi').fh} mm · 20 MP ${P('camHi').resX} × ${P('camHi').resY}`,
    camSmart: () => sm('camSmart').startsWith(`${P('camSmart').fw} × ${P('camSmart').fh} mm · 2 MP ${P('camSmart').resX} × ${P('camSmart').resY}`) && P('camSmart').kind === 'smart',
    camTele: () => sm('camTele').startsWith(`${P('camTele').fw} × ${P('camTele').fh} mm`) && P('camTele').lens === 'tele',
    lsc2k: () => sm('lsc2k') === `${P('lsc2k').fw} mm line · ${P('lsc2k').resX} px, ${P('lsc2k').lr} kHz` && P('lsc2k').kind === 'line',
    lsc4k: () => sm('lsc4k') === `${P('lsc4k').fw} mm line · ${P('lsc4k').resX} px, ${P('lsc4k').lr} kHz` && P('lsc4k').kind === 'line',
    lsc8k: () => sm('lsc8k') === `${P('lsc8k').fw} mm line · ${P('lsc8k').resX} px, ${P('lsc8k').lr} kHz` && P('lsc8k').kind === 'line',
    ringS: () => sm('ringS').startsWith(`Ø${P('ringS').D} mm · ${P('ringS').col}`),
    lowAng: () => sm('lowAng').startsWith(`Ø${P('lowAng').D} × ${P('lowAng').H} mm · red 625 nm`) && P('lowAng').col === 'red' && P('lowAng').kind === 'lowangle',
    dome: () => sm('dome').startsWith(`Ø${P('dome').D} × ${P('dome').H} mm · ${P('dome').col}`) && P('dome').kind === 'dome',
    fdome: () => sm('fdome').startsWith(`${P('fdome').L} × ${P('fdome').W} × ${P('fdome').H} mm`) && P('fdome').kind === 'flatdome',
    coax: () => sm('coax').startsWith(`${P('coax').L} × ${P('coax').L} mm`) && P('coax').kind === 'coaxial',
    back: () => sm('back').startsWith(`${P('back').L} × ${P('back').W} × ${P('back').H} mm`) && P('back').kind === 'back',
    bar: () => sm('bar') === `${P('bar').L} × ${P('bar').W} mm · ${P('bar').col}, tilt ${P('bar').tilt}°` && P('bar').kind === 'bar',
    spot: () => sm('spot') === `Ø${P('spot').D} mm · blue 470 nm` && P('spot').col === 'blue' && P('spot').kind === 'spot',
    lineL: () => sm('lineL').startsWith(`${P('lineL').L} × ${P('lineL').W} mm`) && P('lineL').kind === 'line',
    eye: () => sm('eye').includes(`${P('eye').L} mm`),
    pusher: () => sm('pusher') === `${P('pusher').S} mm stroke, ${P('pusher').v} mm/s`,
    box: () => sm('box') === `${P('box').L} × ${P('box').W} × ${P('box').H} mm`,
    can: () => sm('can') === `Ø${P('can').L} × ${P('can').H} mm`,
  };
  const bad = Object.entries(checks).filter(([, f]) => !f()).map(([k]) => `${k}: ${sm(k)}`);
  ok(!bad.length, 'every preset summary matches its parameters (conveyors, tables, base, post, bracket, camera, ring, eye, pusher, products) · ' + bad.join(' | '));
  // the linear axes: the stroke in the summary is the travel the axis makes (A ↔ B)
  sim.app.setMode('line');
  const travel = {};
  for (const id of ['linX', 'linZ', 'cyl']) {
    sim.app.new({ title: 'travel ' + id });
    const a = sim.line.add({ preset: id, pos: [0, 0, 0] });
    let mn = Infinity, mx = -Infinity;
    for (let i = 0; i < 120; i++) { sim.run.advance(0.1); const v = sim.run.equipment().axes.find(x => x.id === a.id).position; mn = Math.min(mn, v); mx = Math.max(mx, v); }
    sim.run.reset();
    travel[id] = { summary: sm(id), travel: Math.round(mx - mn), AB: Math.abs(P(id).B - P(id).A), max: P(id).L - P(id).Lc };
  }
  ok(Object.values(travel).every(t => parseFloat(t.summary) === t.travel), 'C68 the linear presets\' "N mm stroke" is the travel the axis makes · ' + JSON.stringify(travel));
  sim.app.new({ title: 'clamp' });
  const ax = sim.line.add({ preset: 'linX', pos: [0, 0, 0] });
  let x = null; try { sim.line.update(ax.id, { params: { A: -400, B: 400 } }); } catch (e) { x = e; }
  let mn = Infinity, mx = -Infinity;
  if (!x) { for (let i = 0; i < 100; i++) { sim.run.advance(0.1); const v = sim.run.equipment().axes.find(q => q.id === ax.id).position; mn = Math.min(mn, v); mx = Math.max(mx, v); } sim.run.reset(); }
  const documented = /(L\s*[−-]\s*Lc)/.test(md);
  ok((x && x.code === 'BAD_ARG') || documented || (mn === -400 && mx === 400), `C68 an axis's A / B beyond what the body allows (±(L − Lc)/2 = ±320 for linX) is refused, or the clamp is documented: A −400, B 400 → ${x ? x.code : `taken, the carriage goes ${mn} … ${mx}`}; docs mention L − Lc: ${documented}`);
}

// ======== the camera
sim.app.new({ title: 'cam' });
const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 2000, v: 0 } });
const BELT = sim.line.get(conv.id).params.H;
const camA = sim.line.add({ preset: 'cam', on: conv.id });
{
  const g = sim.line.get(camA.id), wd = g.params.wd;
  ok(near(g.pos[2], wd + 100) && near(g.aim[2], BELT) && near(g.lens[2], BELT + wd), `added with on: pos z = wd + 100 (${g.pos[2]}), the lens wd above the belt, the aim on the belt top`);
  // "so lower it by the product height to see a product's top in focus": try it as written
  const boxH = 80;
  sim.line.update(camA.id, { pos: [0, 0, wd + 100 - boxH] });
  const bx = sim.line.add({ preset: 'box', on: conv.id, pos: [0, 0, 0] });
  const lowered = sim.run.inspect(camA.id).products.find(p => p.id === bx.id);
  sim.line.update(camA.id, { pos: [0, 0, wd + 100 + boxH] });
  const raised = sim.run.inspect(camA.id).products.find(p => p.id === bx.id);
  ok(raised && raised.focus && near(sim.line.get(camA.id).aim[2], BELT + boxH), 'raised by the product height (pos z = wd + 100 + 80) the box top is at the aim and in focus');
  const place = md.slice(md.indexOf('- **Camera.**'), md.indexOf('- **Photo eye.**'));
  const helpLine = sim.help.topic('line').text;
  ok(lowered && lowered.focus && !/hạ camera/.test(helpLine) || (!/lower it by the product height/.test(place) && !/hạ camera/.test(helpLine)), `C69 PLACEMENT says "lower it by the product height" (Help: "hạ camera 80 mm"), but lowered the box is ${lowered && lowered.focus ? 'in focus' : 'out of focus'}: the camera must be raised by the product height`);
  sim.line.remove(bx.id);
}
{
  sim.line.update(camA.id, { pos: [300, 0, 480] });
  const g = sim.line.get(camA.id), wd = g.params.wd, dof = g.params.dof, fw = g.params.fw;
  const v = sim.view.throughCamera(camA.id);
  const fov = 2 * Math.atan(g.params.fh / 2 / (wd + 100)) * 180 / Math.PI;
  ok(near(v.position[0], g.world.pos[0], 1e-3) && near(v.position[2], g.world.pos[2], 1e-3) && near(v.target[0], g.aim[0], 0.1) && near(v.target[2], g.aim[2], 0.1) && near(v.fov, fov, 1e-6) && near(g.lens[2], g.world.pos[2] - 100), `View Through Camera looks from the origin at the aim, framing fh at wd + 100 (fov ${v.fov.toFixed(3)}°): what the docs say the camera sees · ${JSON.stringify({ v, lens: g.lens, aim: g.aim })}`);
  sim.view.set('iso');
  const res = {};
  for (const dz of [-(dof / 2) + 1, -(dof / 2) - 1, dof / 2 - 1, dof / 2 + 1]) {
    const bx = sim.line.add({ preset: 'box', on: conv.id, pos: [300, 0, 0], params: { H: g.aim[2] - BELT + dz } });
    res[dz] = sim.run.inspect(camA.id).products.find(p => p.id === bx.id).focus; sim.line.remove(bx.id);
  }
  ok(res[-(dof / 2) + 1] && !res[-(dof / 2) - 1] && res[dof / 2 - 1] && !res[dof / 2 + 1], `in focus when the top is within wd ± dof/2 (± ${dof / 2}) of the lens · ${JSON.stringify(res)}`);
  const whole = {};
  for (const dx of [0, (fw - 120) / 2 - 1, (fw - 120) / 2 + 1]) {
    const bx = sim.line.add({ preset: 'box', on: conv.id, pos: [300 + dx, 0, 0], params: { H: g.aim[2] - BELT } });
    whole[dx] = sim.run.inspect(camA.id).products.find(p => p.id === bx.id).full; sim.line.remove(bx.id);
  }
  ok(whole[0] && whole[(fw - 120) / 2 - 1] && !whole[(fw - 120) / 2 + 1], `seen whole while the outline is inside the fw (${fw}) field · ${JSON.stringify(whole)}`);
  const cR = sim.line.add({ preset: 'cam', pos: [0, 3000, 1000], rot: [90, 0, 0] }), gR = sim.line.get(cR.id);
  ok(near(gR.lens[1], 3100, 1e-3) && near(gR.aim[1], 3100 + gR.params.wd, 1e-3) && near(gR.lens[2], 1000, 1e-3), 'a camera turned 90° about X: lens and aim along its own −Z (+Y in the line)');
  sim.line.remove(cR.id);
}
// a camera on a moving carriage: lens / aim follow during the run
{
  sim.app.new({ title: 'carriage' });
  const ax = sim.line.add({ preset: 'linX', pos: [0, 0, 800] }), cam = sim.line.add({ preset: 'cam', on: ax.id, pos: [0, 0, 500] });
  const p0 = sim.run.equipment().axes.find(x => x.id === ax.id).position, a0 = sim.line.get(cam.id).aim[0];
  sim.run.advance(1.5);
  const p = sim.run.equipment().axes.find(x => x.id === ax.id).position, a1 = sim.line.get(cam.id).aim[0];
  ok(Math.abs(p - p0) > 10 && near(a0, p0, 0.5) && near(a1, p, 0.5), `a camera on a linear axis carriage: line.get(cam).aim follows the carriage during the run (carriage ${p0} → ${p}, aim x ${a0} → ${a1})`);
  sim.run.reset();
}

// ======== the photo eye
{
  const res = {};
  for (const hh of [30, 50]) {
    sim.app.new({ title: 'eye' });
    const c = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 2000, v: 300 } }), e = sim.line.add({ preset: 'eye', on: c.id, pos: [0, 0, 0] });
    sim.line.add({ preset: 'box', on: c.id, pos: [-500, 0, 0], params: { H: hh } });
    sim.run.advance(4);
    const ev = sim.run.events({ kind: 'sensor' });
    res[hh] = { count: sim.run.equipment().photoEyes[0].count, h: sim.line.get(e.id).params.h, durOnOff: ev.length === 2 && ev[1].on === false && ev[1].dur > 0 && !('dur' in ev[0]) };
    sim.run.reset();
  }
  ok(res[30].count === 0 && res[50].count === 1 && res[50].durOnOff, `the beam is h (${res[30].h}) above the surface: a 30 mm box passes under it, a 50 mm box turns it ON (dur on the OFF row only) · ${JSON.stringify(res)}`);
}

// ======== the conveyor frame
{
  const out = {};
  for (const dir of [1, -1]) {
    sim.app.new({ title: 'feed' });
    const c = sim.line.add({ preset: 'convFeed', pos: [0, 0, 0], params: { L: 2000, v: 100, dir, feed: 1 } });
    sim.run.advance(0.5);
    out[dir] = sim.run.poses({ parts: false }).filter(p => p.id !== c.id).map(p => p.pos[0]);
    sim.run.reset();
  }
  ok(out[1][0] === -1000 + 60 + 50 && out[-1][0] === 1000 - 60 - 50, `the feeder puts products at the start end: −L/2 with dir 1, +L/2 with dir −1 (centre after 0.5 s at 100 mm/s: ${out[1]} / ${out[-1]})`);
  sim.app.new({ title: 'centred' });
  const c = sim.line.add({ preset: 'conv', pos: [0, 0, 0] });
  const p1 = sim.line.add({ preset: 'box', on: c.id }), p2 = sim.line.add({ preset: 'box', on: c.id, pos: [200, 80, 0] });
  const conv = md.slice(md.indexOf('- **Conveyor.**'), md.indexOf('- **Camera.**'));
  const says = /product added with `?on`? is centred across the belt/.test(conv), qualified = /no `?pos`?|without `?pos`?/.test(conv.slice(conv.indexOf('centred') - 80, conv.indexOf('centred') + 80));
  ok(p1.pos[1] === 0 && (p2.pos[1] === 0 || !says || qualified), `C70 PLACEMENT "A product added with on is centred across the belt (y 0)": with no pos y is 0, with pos [200, 80, 0] it stays at y ${p2.pos[1]} (the note should say "with no pos")`);
}

// ======== the Reject Pusher
{
  sim.app.new({ title: 'pusher' });
  const c3 = sim.line.add({ preset: 'conv', pos: [0, 0, 0] }), c4 = sim.line.add({ preset: 'convRoll', pos: [0, 2000, 0] }), base = sim.line.add({ preset: 'base', pos: [3000, 0, 0] });
  const p3 = sim.line.add({ preset: 'pusher', on: c3.id }), p4 = sim.line.add({ preset: 'pusher', on: c4.id }), pb = sim.line.add({ preset: 'pusher', on: base.id }), pp = sim.line.add({ preset: 'pusher', on: c3.id, pos: [500, -220, 0] });
  ok(JSON.stringify([p3.pos, p3.rot]) === '[[0,-150,0],[0,0,0]]' && JSON.stringify(p4.pos) === '[0,-200,0]' && JSON.stringify(pb.pos) === '[0,0,0]' && JSON.stringify(pp.pos) === '[500,-220,0]', `on: conveyor and no pos: at the near belt edge y −W/2 (W 300 → ${p3.pos[1]}, W 400 → ${p4.pos[1]}), facing across; on a base: its origin; with pos: where it is put`);
  // the library click with the conveyor selected
  const pe = (type, x, y) => { const e = new w.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0, buttons: 1 }); Object.defineProperty(e, 'pointerId', { value: 1 }); return e; };
  sim.app.select(c4.id);
  const n0 = sim.line.list().length, en = d.querySelector('#libList [data-pre="pusher"]');
  if (en) { en.dispatchEvent(pe('pointerdown', 5, 5)); en.dispatchEvent(pe('pointerup', 5, 5)); }
  const added = sim.line.list().slice(n0)[0];
  ok(en && added && added.type === 'pusher' && added.parent && added.parent.id === c4.id && JSON.stringify(added.pos) === '[0,-200,0]', `the library entry clicked with the 400 mm conveyor selected: the pusher is mounted at its near belt edge · ${JSON.stringify(added && { pos: added.pos, parent: added.parent })}`);
  // duplicate, undo: the place is kept; a file with a centred pusher is not moved
  const dp = sim.line.duplicate(pp.id);
  ok(dp.pos[0] === 500 && dp.pos[1] === -20 && dp.parent.id === pp.parent.id, 'a duplicated pusher stands 200 mm beside it on the same conveyor, as duplicate says (the original is not moved)');
  sim.line.remove(p3.id); sim.app.undo();
  ok(JSON.stringify(sim.line.get(p3.id).pos) === '[0,-150,0]', 'a removed pusher brought back by Undo is where it was');
  const doc = sim.app.getDocument(); doc.items.find(i => i.id === p3.id).pos = [0, 0, 0]; doc.items.find(i => i.id === p4.id).pos = [300, 0, 0];
  await sim.app.loadDocument(doc);
  ok(JSON.stringify(sim.line.get(p3.id).pos) === '[0,0,0]' && JSON.stringify(sim.line.get(p4.id).pos) === '[300,0,0]', 'pushers in an older file (centred on the belt, as they were added before) are not moved when it is opened');
}
{
  // the rule for leaving: y + S + half the product width > W/2
  const run = (S, preset, carrier) => {
    sim.app.new({ title: 'stroke' });
    const c = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 2000, v: 0 } });
    const c2 = carrier ? sim.line.add({ preset: 'conv', pos: [0, 320, 0], params: { L: 2000, v: 0 } }) : null;
    const p = sim.line.add({ preset: 'pusher', on: c.id, params: { S } });
    const b = sim.line.add({ preset, on: c.id, pos: [0, 0, 0] });
    sim.logic.add({ when: { type: 'start' }, then: [{ do: 'pusher', id: p.id }] });
    sim.run.advance(3);
    const r = sim.run.events({ kind: 'reject' }); sim.run.reset();
    return r.length ? (r[0].to === null ? 'off' : r[0].to === (c2 && c2.id) ? 'to the next conveyor' : r[0].to) : 'stays';
  };
  const res = { 'box S245': run(245, 'box'), 'box S255': run(255, 'box'), 'can S255': run(255, 'can'), 'can S265': run(265, 'can'), 'box S300 beside a conveyor': run(300, 'box', true) };
  ok(res['box S245'] === 'stays' && res['box S255'] === 'off' && res['can S255'] === 'stays' && res['can S265'] === 'off' && res['box S300 beside a conveyor'] === 'to the next conveyor', `a product leaves when −W/2 + S + half its width > W/2 (box W 100: S 245 / 255; can Ø80: S 255 / 265), and goes to the carrier under it · ${JSON.stringify(res)}`);
  sim.app.new({ title: 'floor pusher' });
  const c = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 2000, v: 0 } });
  const p = sim.line.add({ preset: 'pusher', pos: [0, -150, 0], params: { H: sim.line.get(c.id).params.H } });
  sim.line.add({ preset: 'box', on: c.id, pos: [0, 0, 0] });
  sim.logic.add({ when: { type: 'start' }, then: [{ do: 'pusher', id: p.id }] });
  sim.run.advance(3);
  ok(sim.run.events({ kind: 'reject' }).length === 1, 'a pusher standing on the floor beside the belt with H = the belt height rejects (the hint of H)');
  sim.run.reset();
}

// ======== fired vs the delayed action
{
  sim.app.new({ title: 'fired' });
  const c = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 2000, v: 0 } });
  const p = sim.line.add({ preset: 'pusher', on: c.id });
  sim.line.add({ preset: 'box', on: c.id });
  const r = sim.logic.add({ when: { type: 'start' }, delay: 2, then: [{ do: 'pusher', id: p.id }] });
  sim.run.advance(1);
  const f1 = sim.logic.get(r.id).fired, rj1 = sim.run.events({ kind: 'reject' }).length;
  sim.run.advance(2);
  const rj2 = sim.run.events({ kind: 'reject' }).length;
  ok(f1 === 1 && rj1 === 0 && rj2 === 1, `fired counts the trigger at once (1 s: fired ${f1}, rejects ${rj1}); the delayed action comes later (3 s: rejects ${rj2})`);
  sim.run.reset();
}
// ======== the Help topics have the key points in Vietnamese
{
  const L = sim.help.topic('line').text, A = sim.help.topic('automation').text;
  ok(/100 mm/.test(L) && /Working distance/.test(L) && /\+Y|−W\/2|-W\/2|mép/.test(L + A) && /fired/.test(A), 'the Help topics Bố trí dây chuyền and Cảm biến, logic và kiểm tra have the placing key points (lens 100 mm, wd, the pusher, fired)');
}
H.end();
