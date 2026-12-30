// Agent C (tester), round 7 verification (after the fixes 354c0e9): edge cases around each fix and regressions they
// could cause.
// - The line-scan turn on a conveyor: every way a line-scan camera or Line Light gets onto a belt (type + params kind,
//   another preset given kind line, pos without rot, a drop on the belt, a rotated conveyor, reverse belt) and the
//   ways it must not (rot given, also [0, 0, 0]; kind area given; a ground drop; a rotary table); one Undo step, Redo,
//   Duplicate; the turned camera images on a rotated conveyor and a reverse belt; the toast says what was done.
// - A camera put on a conveyor as an area camera and then switched to Line-scan (and a ring light to Line): what the
//   person is told.
// - Open: every number choice, max and int of every type defaulted and reported once, round trip passes; option kinds
//   mapped per kind; no (id, param) reported twice; a value under a field's min; files written by the build before
//   round 7 and by the round 7 build before the fixes open unchanged, with defaulted [] and passing round trips.
// - types() / presets(): every preset's params satisfy options, max and int; every default too; get → update round
//   trip of every preset on the floor and on a conveyor.
// - Properties: counts rounded with their min, bl clamped.
// - Icons: tree glyph of every camera / light kind with and without a leftover lens; air cylinder ISO rule at the
//   bore boundary.
// - Search without accents for the core presets' new Vietnamese tags; docs tables show kinds / max / int for every
//   field that has them; docs --check.
import fs from 'fs';
import { spawnSync } from 'child_process';
import { simPage } from './lib/sim-page.mjs';
import { eqIcon } from '../src/ui/icons.js';
import { visionIcon } from '../src/equipment/kinds.js';

const P = await simPage(), { ok, sim, d, w, S, A } = P;
const $ = s => d.querySelector(s), $$ = s => [...d.querySelectorAll(s)];
const J = x => JSON.stringify(x);
const E = async f => { try { await f(); return 'none'; } catch (e) { return `${e.code} ${e.message}`; } };
const norm = s => { const t = d.createElement('div'); t.innerHTML = s; return t.innerHTML; };
const ins = id => sim.run.events({ kind: 'inspect' }).filter(e => e.id === id);
const toastText = () => $('#toast').textContent;
const doc = items => ({ app: 'vsim3d', v: 2, title: 'f', items: items.map((it, i) => ({ name: it.id, pos: [i * 300, 0, 0], rot: [0, 0, 0], parent: null, ...it })), mates: [] });

// ======== the line-scan turn on a conveyor: every way on, and the ways it must not turn
{
  sim.app.new({ title: 'turn' });
  const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, feed: 0 } });
  const rotOf = x => J(x.rot);
  const on = [
    ['type camera + params kind line', () => sim.line.add({ type: 'camera', on: conv.id, params: { kind: 'line', trig: 'pass' } })],
    ['preset cam + params kind line', () => sim.line.add({ preset: 'cam', on: conv.id, params: { kind: 'line', trig: 'pass' } })],
    ['lsc4k with pos, no rot', () => sim.line.add({ preset: 'lsc4k', on: conv.id, pos: [100, 0, 500] })],
    ['type light + params kind line', () => sim.line.add({ type: 'light', on: conv.id, params: { kind: 'line' } })],
  ];
  const bad = [];
  for (const [n, f] of on) { const x = f(); if (rotOf(x) !== '[0,0,90]') bad.push(`${n}: ${rotOf(x)}`); }
  ok(!bad.length, 'every API way of putting a line-scan camera or Line Light on a conveyor without rot turns it 90° · ' + bad.join(' | '));
  const off = [
    ['rot [0,0,0] given', () => sim.line.add({ preset: 'lsc4k', on: conv.id, rot: [0, 0, 0] }), '[0,0,0]'],
    ['rot [0,0,45] given', () => sim.line.add({ preset: 'lineL', on: conv.id, rot: [0, 0, 45] }), '[0,0,45]'],
    ['lsc4k given kind area', () => sim.line.add({ preset: 'lsc4k', on: conv.id, params: { kind: 'area', trig: 'off' } }), '[0,0,0]'],
    ['bar light', () => sim.line.add({ preset: 'bar', on: conv.id }), '[0,0,0]'],
    ['backlight', () => sim.line.add({ preset: 'back', on: conv.id }), '[0,0,0]'],
    ['on a rotary table', () => sim.line.add({ preset: 'lsc4k', on: sim.line.add({ preset: 'rot', pos: [0, 3000, 0] }).id }), '[0,0,0]'],
  ];
  const bad2 = [];
  for (const [n, f, want] of off) { const x = f(); if (rotOf(x) !== want) bad2.push(`${n}: ${rotOf(x)}`); }
  ok(!bad2.length, 'a rot given is used as given ([0,0,0] too); an area camera, a bar light, a backlight and a table host are not turned · ' + bad2.join(' | '));

  // a drop on the belt (the library drag): turned; a drop on the floor: not
  const g = A.world.rt.get(conv.id).g; g.updateMatrixWorld(true);
  let belt = null; g.traverse(o => { if (!belt && o.isMesh && o.userData && o.userData.id === conv.id) belt = o; });
  const pt = A.camera.position.clone().set(-300, 40, +conv.params.H);
  const u0 = sim.app.state().undo;
  A.addPreset(A.PRESETS.find(p => p.id === 'lsc2k'), { hit: { object: belt, point: pt.clone() } });
  const dropped = S.doc.items.at(-1);
  A.addPreset(A.PRESETS.find(p => p.id === 'lineL'), { hit: { object: belt, point: pt.clone() } });
  const droppedL = S.doc.items.at(-1);
  A.addPreset(A.PRESETS.find(p => p.id === 'lsc2k'), { ground: pt.clone().setZ(0) });
  const ground = S.doc.items.at(-1);
  ok(belt && dropped.parent && dropped.parent.id === conv.id && J(dropped.rot) === '[0,0,90]' && J(droppedL.rot) === '[0,0,90]' && !ground.parent && J(ground.rot) === '[0,0,0]' && sim.app.state().undo - u0 === 3,
    'dropped on the belt, a line-scan camera and a Line Light are turned (one Undo step each); dropped on the floor, not · ' + J([dropped.rot, droppedL.rot, ground.rot, sim.app.state().undo - u0]));

  // Undo / Redo / Duplicate
  const n0 = S.doc.items.length, u1 = sim.app.state().undo;
  const c = sim.line.add({ preset: 'lsc4k', on: conv.id, pos: [-200, 0, 580] });
  const steps = sim.app.state().undo - u1;
  sim.app.undo(); const gone = S.doc.items.length === n0 && !S.doc.items.some(x => x.id === c.id);
  sim.app.redo(); const back = sim.line.get(c.id);
  const du = sim.line.duplicate(c.id);
  ok(steps === 1 && gone && back && J(back.rot) === '[0,0,90]' && J(du.rot) === '[0,0,90]' && du.parent && du.parent.id === conv.id,
    'adding a turned camera is one Undo step (Undo removes it whole), Redo brings it back turned, Duplicate keeps the turn · ' + J([steps, gone, back && back.rot, du.rot]));

  // the toast says what was done: no "turned 90°" when a rot was given and used instead
  sim.line.add({ preset: 'lsc4k', on: conv.id });
  const t1 = toastText();
  sim.line.add({ preset: 'lsc4k', on: conv.id, rot: [0, 0, 30] });
  const t2 = toastText();
  ok(/turned 90°/.test(t1), 'the toast of a library-style add says the camera was turned · ' + t1);
  ok(!/turned 90°/.test(t2), 'with a rot given (and used), the toast does not say it was turned 90° · ' + t2);
}

// ======== the turned camera images on a rotated conveyor and on a reverse belt
{
  const res = [];
  for (const [n, cr, dir] of [['conveyor turned 90° in the line', [0, 0, 90], 1], ['reverse belt', [0, 0, 0], -1], ['conveyor turned 30°, reverse', [0, 0, 30], -1]]) {
    sim.app.new({ title: n });
    const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], rot: cr, params: { L: 3000, feed: 0, dir } });
    const cam = sim.line.add({ preset: 'lsc4k', on: conv.id });
    sim.line.update(cam.id, { pos: [0, 0, 400 + 100 + 80] });
    sim.line.add({ preset: 'box', on: conv.id, pos: [-600 * dir, 0, 0] });
    sim.run.advance(10);
    const ev = ins(cam.id);
    res.push([n, J(ev.map(e => [e.result, e.products[0] && e.products[0].full, e.products[0] && e.products[0].focus]))]);
    sim.run.reset();
  }
  ok(res.every(r => r[1] === '[["OK",true,true]]'), 'the turned line-scan camera images the box whole and in focus on a conveyor turned in the line and on a reverse belt · ' + J(res));
}

// ======== an area camera on a conveyor switched to Line-scan (and a ring light to Line): the person is told
{
  sim.app.new({ title: 'kind' });
  const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, feed: 0 } });
  const cam = sim.line.add({ preset: 'cam', on: conv.id });
  S.tab = 'prop'; sim.app.select(cam.id); await P.sleep(30);
  const sel = $('#pane select[data-k="p.kind"]'); sel.value = 'line'; sel.dispatchEvent(new w.Event('change', { bubbles: true })); await P.sleep(20);
  const r = sim.line.get(cam.id).rot, t = toastText();
  const lt = sim.line.add({ preset: 'ring', on: conv.id, pos: [300, 0, 300] });
  sim.app.select(lt.id); await P.sleep(30);
  const sel2 = $('#pane select[data-k="p.kind"]'); sel2.value = 'line'; sel2.dispatchEvent(new w.Event('change', { bubbles: true })); await P.sleep(20);
  const r2 = sim.line.get(lt.id).rot, t2 = toastText();
  ok((J(r) === '[0,0,90]' || /90°|turn|xoay/i.test(t)) && (J(r2) === '[0,0,90]' || /90°|turn|xoay/i.test(t2)),
    'Camera type → Line-scan (and Light type → Line light) on a conveyor at rot 0, its line along the belt: it is turned, or the message says to turn it 90° · ' + J([r, t, r2, t2]));
  // either way, once turned (by the app or as the message says) it images the box crossing under it
  if (J(r) !== '[0,0,90]') sim.line.update(cam.id, { rot: [0, 0, 90] });
  sim.line.update(cam.id, { pos: [0, 0, sim.line.get(cam.id).params.wd + 100 + 80], params: { trig: 'pass' } });
  sim.line.add({ preset: 'box', on: conv.id, pos: [-600, 0, 0] });
  sim.run.advance(10);
  const ev = ins(cam.id);
  ok(ev.length === 1 && ev[0].result === 'OK', 'and, turned, that camera images the box that crosses under it · ' + J(ev.map(e => [e.result, e.products.map(p => [p.full, p.lines])])));
  sim.run.reset();
}

// ======== open: every number choice, max and int of every type; kinds; no duplicates; min
{
  sim.app.new({ title: 'open' });
  const T = sim.line.types(), items = [], expect = [];
  let n = 0;
  for (const t of T) for (const f of t.params) {
    // fix2 (R7-14 / review N1): a number choice off its options still gets the default; a value past max is clamped to
    // max and a fraction for a count rounded (then clamped to min), as Properties does, so the file keeps what it meant
    let v = null, want = null;
    if (f.options && typeof f.default === 'number') { v = Math.max(...f.options.map(o => o.value)) + 0.5; want = f.default; }
    else if (f.max != null) { v = f.max + 1; want = f.max; }
    else if (f.int) { v = (f.min || 0) + 1.5; want = Math.max(f.min ?? -Infinity, Math.round(v)); }
    if (v == null) continue;
    const id = 'n' + n++;
    items.push({ id, type: t.type, p: { [f.key]: v } }); expect.push([id, t.type, f.key, want]);
  }
  const r = await sim.app.loadDocument(doc(items));
  const got = new Set(r.defaulted.map(x => x.id + '.' + x.param));
  const miss = expect.filter(([id, , k]) => !got.has(id + '.' + k)).map(x => x[1] + '.' + x[2]);
  const wrong = expect.filter(([id, , k, dflt]) => sim.line.get(id).params[k] !== dflt).map(x => x[1] + '.' + x[2]);
  ok(expect.length >= 25 && !miss.length && !wrong.length && r.defaulted.length === expect.length, `open: every number choice off its options, value past max and fraction for a count (${expect.length}, all types) is repaired (choice → default, past max → max, fraction → rounded) and reported once · missing ${miss} wrong ${wrong}`);
  const rt = []; for (const [id, t] of expect) { const e = await E(() => sim.line.update(id, { params: sim.line.get(id).params })); if (e !== 'none') rt.push(t + ' ' + e); }
  ok(!rt.length, 'and the get → update round trip of each passes · ' + rt.slice(0, 3).join(' | '));

  // options for other kinds, per kind
  const items2 = [], ex2 = [];
  for (const t of T) {
    const kf = t.params.find(p => p.key === 'kind'); if (!kf) continue;
    for (const f of t.params) if (f.options) for (const o of f.options) if (o.kinds) for (const k of kf.options.map(x => x.value)) if (!o.kinds.includes(k)) {
      const id = 'k' + n++; items2.push({ id, type: t.type, p: { kind: k, [f.key]: o.value } }); ex2.push([id, t.type, k, f.key, o.value, f]);
    }
  }
  const r2 = await sim.app.loadDocument(doc(items2));
  const bad = [];
  for (const [id, t, k, key, v, f] of ex2) {
    const now = sim.line.get(id).params[key], o = f.options.find(x => x.value === now), rep = r2.defaulted.some(x => x.id === id && x.param === key);
    // (round 8 fix 3, R8-8) a field the kind does not use (f.kinds: a sensor's Barrel size on a retro one, Beam
    // direction on an encoder) keeps its value, not in effect and not reported; a field it uses is repaired
    if (f.kinds && !f.kinds.includes(k)) { if (now !== v || rep) bad.push(`${t} ${k} ${key} ${v}→${now} (unused field changed)`); }
    else if (now === v || !o || (o.kinds && !o.kinds.includes(k)) || !rep) bad.push(`${t} ${k} ${key} ${v}→${now}`);
    const e = await E(() => sim.line.update(id, { params: sim.line.get(id).params })); if (e !== 'none') bad.push(`${id} rt ${e}`);
  }
  ok(ex2.length >= 3 && !bad.length && sim.line.get(ex2.find(x => x[2] === 'line')[0]).params.trig === 'pass', `open: an option for other kinds (${ex2.length} cases) in a field the item's kind uses becomes one for that kind (a line-scan camera's 'every' → 'pass'), reported (a field it does not use keeps its value), round trip passes · ${bad.join(' | ')}`);

  const r3 = await sim.app.loadDocument(doc([
    { id: 'a', type: 'camera', p: { kind: 'line', trig: 'xyz' } }, { id: 'b', type: 'camera', p: { kind: 'xyz', trig: 'pass' } },
    { id: 'c', type: 'camera', p: { kind: 'line', trig: 'every', lens: 'tele', show: true, resX: 4096.5 } }, { id: 'e', type: 'light', p: { on: false, kind: 'ring', tilt: 30 } },
    { id: 'g', type: 'guide', p: { size: '20', blocks: 3 } },
  ]));
  const keys = r3.defaulted.map(x => x.id + '.' + x.param), dup = keys.filter((k, i) => keys.indexOf(k) !== i);
  const pp = id => sim.line.get(id).params;
  ok(!dup.length && pp('a').trig === 'off' && pp('b').kind === 'area' && pp('b').trig === 'every' && pp('c').trig === 'pass' && pp('c').show === 1 && pp('e').on === 0 && pp('g').size === 20,
    'an (id, param) is reported once even when two fixes touch it; true / false and "20" are read as 1 / 0 and 20 · ' + J([keys, pp('a').trig, pp('b').kind, pp('b').trig, pp('c').trig, pp('g').size]));

  // a value under a field's minimum: defaulted like one past its maximum, or kept and passing the round trip
  const r4 = await sim.app.loadDocument(doc([{ id: 'm1', type: 'camera', p: { resX: 10, wd: -5 } }, { id: 'm2', type: 'belt', p: { z1: 5 } }, { id: 'm3', type: 'conveyor', p: { v: -50 } }]));
  const rt4 = []; for (const id of ['m1', 'm2', 'm3']) { const e = await E(() => sim.line.update(id, { params: sim.line.get(id).params })); if (e !== 'none') rt4.push(e); }
  ok(!rt4.length, 'a file value under a field\'s minimum (camera resX 10, wd −5, teeth 5, belt speed −50): the get → update round trip passes (defaulted on open as a value past max is, or accepted as kept) · defaulted ' + J(r4.defaulted.map(x => x.id + '.' + x.param)) + ' · ' + rt4.join(' | '));
}

// ======== files written before round 7 and by the round 7 build before the fixes
{
  // items as the build before round 7 (94aa5b9) and the round 7 build (78bd44d) saved them
  const old = [
    { id: 'o1', type: 'conveyor', name: 'Conveyor', pos: [0, 0, 0], rot: [0, 0, 0], parent: null, color: '#56a7c8', p: { L: 1600, W: 300, H: 800, style: 'belt', run: 1, v: 200, dir: 1, end: 'stop', feed: 2.5, fShape: 'box', fL: 120, fW: 100, fH: 80, fColor: '#b98b5e', ngEvery: 3 } },
    { id: 'o2', type: 'camera', name: 'Camera', pos: [0, -120, 1200], rot: [0, 0, 0], parent: null, p: { wd: 300, fw: 200, fh: 150, show: 1, dof: 40, trig: 'every', period: 1 } },
    { id: 'o3', type: 'light', name: 'Ring Light', pos: [0, 0, 900], rot: [0, 0, 0], parent: null, p: { D: 120 } },
    { id: 'o4', type: 'sensor', name: 'Photo Eye', pos: [300, 0, 0], rot: [0, 0, 0], parent: { id: 'o1', mount: 'belt' }, p: { L: 400, dir: 'y', h: 40, show: 1 } },
    // round 7 before the fixes: a line-scan camera put on a conveyor stayed at rot 0, a smart camera with a lens left 'tele'
    { id: 'r1', type: 'camera', name: 'Line-Scan Camera 4k', pos: [0, 0, 500], rot: [0, 0, 0], parent: { id: 'o1', mount: 'belt' }, p: { kind: 'line', resX: 4096, px: 7.04, lr: 26, bw: 62, bh: 62, bl: 46.6, wd: 400, fw: 300, trig: 'pass' } },
    { id: 'r2', type: 'camera', name: 'Telecentric', pos: [900, 0, 1200], rot: [0, 0, 0], parent: null, p: { kind: 'smart', lens: 'tele', resX: 2448, resY: 2048, bw: 29, bh: 29, bl: 42, wd: 110, fw: 17, fh: 14, dof: 3 } },
    { id: 'r3', type: 'aircyl', name: 'Air Cylinder', pos: [1500, 0, 0], rot: [0, 0, 0], parent: null, p: { style: 'iso', bore: 16, S: 100, ext: 0 } },
    { id: 'r4', type: 'guide', name: 'Guide', pos: [2000, 0, 0], rot: [0, 0, 0], parent: null, p: { size: 20, blocks: 2 } },
  ];
  const r = await sim.app.loadDocument({ app: 'vsim3d', v: 2, title: 'old', items: old, mates: [] });
  const diff = [];
  for (const it of old) { const g = sim.line.get(it.id); for (const [k, v] of Object.entries(it.p)) if (J(g.params[k]) !== J(v)) diff.push(`${it.id}.${k}`); if (J(g.pos) !== J(it.pos) || J(g.rot) !== J(it.rot)) diff.push(it.id + ' pose'); }
  const rt = []; for (const it of old) { const e = await E(() => sim.line.update(it.id, { params: sim.line.get(it.id).params })); if (e !== 'none') rt.push(it.id + ' ' + e); }
  ok(!r.defaulted.length && !diff.length && !rt.length, 'old files (before round 7, and round 7 before the fixes) open with defaulted [], params and poses as saved (a line-scan camera on a conveyor is not turned on open), round trips pass · ' + J([r.defaulted, diff, rt]));
  const back = await sim.app.loadDocument(sim.app.getDocument());
  ok(!back.defaulted.length && J(sim.line.get('r1').rot) === '[0,0,0]', 'Save → Open of it changes nothing');
}

// ======== presets and types: valid by their own rules; round trip of every preset on the floor and on a conveyor
{
  sim.app.new({ title: 'presets' });
  const T = sim.line.types(), PR = sim.line.presets();
  const valid = (t, k, v) => { const f = T.find(x => x.type === t).params.find(p => p.key === k); if (!f) return true; if (f.options) return f.options.some(o => o.value === v); if (typeof v !== 'number') return !!f.color; return (f.min == null || v >= f.min) && (f.max == null || v <= f.max) && (!f.int || Number.isInteger(v)); };
  const badD = T.flatMap(t => t.params.filter(f => !valid(t.type, f.key, f.default)).map(f => `${t.type}.${f.key}`));
  const badP = PR.flatMap(p => Object.entries(p.params).filter(([k, v]) => !valid(p.type, k, v)).map(([k, v]) => `${p.id}.${k}=${v}`));
  ok(!badD.length && !badP.length, 'every type default and every preset param satisfies its options, min, max and int · ' + J([badD, badP]));
  const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0] });
  const rt = [];
  for (const p of PR) {
    for (const where of ['floor', 'conv']) {
      if (where === 'conv' && ['conveyor', 'base'].includes(p.type)) continue;
      const e = await E(() => { const x = sim.line.add({ preset: p.id, ...(where === 'conv' ? { on: conv.id } : { pos: [Math.random() * 1000, 3000, 0] }) }); const g = sim.line.get(x.id); sim.line.update(x.id, { params: g.params, pos: g.pos, rot: g.rot }); });
      if (e !== 'none') rt.push(`${p.id}@${where}: ${e}`);
    }
  }
  ok(!rt.length, `get → update (params, pos, rot) round trip of every preset (${PR.length}) on the floor and on a conveyor · ` + rt.slice(0, 3).join(' | '));
}

// ======== Properties: counts rounded with their minimum, bl clamped
{
  sim.app.new({ title: 'props' });
  const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { feed: 2 } });
  const cam = sim.line.add({ preset: 'lsc4k', pos: [0, 0, 1200] }), bt = sim.line.add({ preset: 'belt', pos: [500, 2000, 0] });
  S.tab = 'prop';
  const setP = async (id, k, v) => { sim.app.select(id); await P.sleep(20); const el = $(`#pane input[data-k="p.${k}"]`); if (!el) return 'no field'; el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); await P.sleep(10); return toastText(); };
  const t1 = await setP(bt.id, 'z1', '9.4'), z1 = sim.line.get(bt.id).params.z1;
  await setP(conv.id, 'ngEvery', '2.5'); const ng = sim.line.get(conv.id).params.ngEvery;
  await setP(cam.id, 'resX', '4096.4'); const rx = sim.line.get(cam.id).params.resX;
  const t4 = await setP(cam.id, 'bl', '90.5'), bl = sim.line.get(cam.id).params.bl;
  ok(z1 === 10 && Number.isInteger(ng) && ng >= 2 && rx === 4096 && bl === 90 && /maximum is 90/.test(t4), 'Properties: teeth 9.4 → 10 (min), every N-th 2.5 → a whole number, pixels 4096.4 → 4096, bl 90.5 → 90 with a message · ' + J([z1, ng, rx, bl, t1, t4]));
  const rt = await E(() => [conv.id, cam.id, bt.id].forEach(id => sim.line.update(id, { params: sim.line.get(id).params })));
  ok(rt === 'none', 'and what Properties wrote passes the API round trip · ' + rt);
}

// ======== icons: every camera / light kind with and without a lens left 'tele'; air cylinder bore boundary
{
  sim.app.new({ title: 'icons' });
  const cases = [];
  for (const kind of ['area', 'smart', 'line']) for (const lens of ['fa', 'tele']) {
    const c = sim.line.add({ type: 'camera', pos: [cases.length * 300, 0, 1200], params: { kind: 'area', lens, trig: 'off' } });
    if (kind !== 'area') sim.line.update(c.id, { params: { kind } });
    cases.push([c.id, kind === 'area' && lens === 'tele' ? 'camTele' : { area: 'camArea', smart: 'camSmart', line: 'camLine' }[kind], `camera ${kind}/${lens}`]);
  }
  for (const kind of ['ring', 'lowangle', 'dome', 'flatdome', 'coaxial', 'back', 'bar', 'spot', 'line']) {
    const l = sim.line.add({ type: 'light', pos: [cases.length * 300, 0, 900], params: { kind } });
    cases.push([l.id, visionIcon('light', { kind }), `light ${kind}`]);
  }
  for (const [bore, style, want] of [[25, 'iso', 'cylCompact'], [32, 'iso', 'cylIso'], [63, 'compact', 'cylCompact'], [12, 'iso', 'cylCompact']]) {
    const a = sim.line.add({ type: 'aircyl', pos: [cases.length * 300, 0, 0], params: { bore, style } });
    cases.push([a.id, want, `aircyl ${style} ${bore}`]);
  }
  S.tab = 'tree'; A.select(null); await P.sleep(20);
  const wrong = cases.filter(([id, k]) => { const g = $(`#pane .tr[data-id="${id}"] > span.tic > svg.eq`); return !g || g.outerHTML !== norm(eqIcon(k)); }).map(c => c[2]);
  ok(!wrong.length, `the tree glyph of every camera kind (with and without a lens left 'tele'), every light kind and the air cylinder at the ISO bore boundary (${cases.length}) · wrong: ${wrong.join(', ')}`);
  const opt = sim.line.get(cases.find(c => c[2] === 'camera line/tele')[0]).optics;
  ok(opt.focal !== null && opt.lineRateAt100 > 0 && !('magnification' in opt), 'a line-scan camera with a lens left \'tele\': optics of a line-scan camera (focal, line rate), no magnification · ' + J(opt));
}

// ======== library search without accents finds the core presets by their new tags
{
  const search = async q => { $('#q').value = q; $('#q').dispatchEvent(new w.Event('input', { bubbles: true })); await P.sleep(20); return $$('#libList .ent[data-pre]').map(e => e.dataset.pre); };
  const cases = [['bang tai', ['conv', 'convFeed', 'convRoll']], ['ban xoay', ['rot', 'rotC']], ['cam bien quang', ['eye']], ['san pham', ['box', 'can']], ['truc tuyen tinh', ['linX', 'linZ']], ['chan de', ['base']]];
  const bad = [];
  for (const [q, want] of cases) { const got = await search(q); if (!want.every(x => got.includes(x))) bad.push(`${q} → ${got.join(',')}`); }
  await search('');
  ok(!bad.length, 'searching the core presets without accents (bang tai, ban xoay, cam bien quang, san pham, truc tuyen tinh, chan de) finds them · ' + bad.join(' | '));
}

// ======== docs tables: kinds, max and int for every field that has them; docs --check
{
  const api = fs.readFileSync(new URL('../docs/API.md', import.meta.url), 'utf8');
  const tsec = api.slice(api.indexOf('### Types and their parameters'), api.indexOf('## Reference'));
  const bad = [];
  for (const t of sim.line.types()) {
    const row = tsec.split('\n').find(l => l.startsWith('| `' + t.type + '` |')) || '';
    const keys = t.params.map(p => p.key);
    t.params.forEach((f, i) => {
      const a = row.indexOf('`' + f.key + '` '), b = i + 1 < keys.length ? row.indexOf('`' + keys[i + 1] + '` ', a + 1) : undefined, seg = a < 0 ? '' : row.slice(a, b);
      if (!seg) { bad.push(`${t.type}.${f.key} missing`); return; }
      if (f.kinds && !seg.includes(`[kinds: ${f.kinds.map(k => `'${k}'`).join(', ')}]`)) bad.push(`${t.type}.${f.key} kinds`);
      if (f.max != null && !seg.includes(`≤ ${f.max}`)) bad.push(`${t.type}.${f.key} max`);
      if (f.int && !seg.includes('whole number')) bad.push(`${t.type}.${f.key} int`);
      if (!f.int && seg.includes('whole number')) bad.push(`${t.type}.${f.key} not int`);
      for (const o of f.options || []) if (o.kinds && !seg.includes(`${typeof o.value === 'string' ? `'${o.value}'` : o.value} ${o.label} [kinds: ${o.kinds.map(k => `'${k}'`).join(', ')}]`)) bad.push(`${t.type}.${f.key}=${o.value} kinds`);
    });
  }
  ok(!bad.length, 'docs/API.md types table: every field with kinds, max or int, and every option with kinds, says so · ' + bad.slice(0, 6).join(' | '));
  const r = spawnSync(process.execPath, ['scripts/gen-api-docs.mjs', '--check'], { encoding: 'utf8' });
  ok(r.status === 0, 'docs --check: docs/API.md is up to date · ' + (r.stdout + r.stderr).trim().split('\n').pop());
}
P.end();
