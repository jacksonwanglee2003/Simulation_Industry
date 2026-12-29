// Round 7 fixes, in the built app: a line-scan camera and a Line Light put on a conveyor (library click or
// sim.line.add({ on }) without rot) are turned 90° about Z so the line runs across the belt and images products; a rot
// given to add is kept; elsewhere (a base) nothing is turned; types() gives bl's max and int for counts, and add /
// update refuse a value past max or a fraction for a count (BAD_ARG naming it), while a value the item already has
// passes (round trip); the Properties panel clamps bl and rounds a count; a camera with a lens left at 'tele' and kind
// smart: get → update round trip passes, the tree icon is the smart one; docs/API.md and the Help name the kinds,
// max and int; Help line table rows follow the library order; the Linear/Linear Coupler icon is its own.
import fs from 'fs';
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, d, w, S, A } = P;
const $ = s => d.querySelector(s);
const J = x => JSON.stringify(x);
const E = async f => { try { await f(); return { code: 'none' }; } catch (e) { return { code: e.code, message: e.message }; } };
const ins = id => sim.run.events({ kind: 'inspect' }).filter(e => e.id === id);

// ======== a line-scan camera and a Line Light on a conveyor: turned so the line runs across the belt
{
  sim.app.new({ title: 'turn' });
  const ptr = (el, type) => { const e = new w.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerdown' ? 1 : 0, clientX: 900, clientY: 300 }); Object.defineProperty(e, 'pointerId', { value: 1 }); Object.defineProperty(e, 'pointerType', { value: 'mouse' }); el.dispatchEvent(e); };
  const click = id => { const el = $(`#libList .ent[data-pre="${id}"]`); ptr(el, 'pointerdown'); ptr(el, 'pointerup'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };
  const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, feed: 0, v: 150 } });
  sim.app.select(conv.id); click('lsc4k');
  const cam = S.doc.items[S.doc.items.length - 1];
  ok(cam.type === 'camera' && cam.parent && cam.parent.id === conv.id && J(cam.rot) === '[0,0,90]', 'a Line-Scan Camera 4k clicked in the library with a conveyor selected is turned 90° about Z · ' + J(cam.rot));
  sim.app.select(conv.id); click('lineL');
  const ll = S.doc.items[S.doc.items.length - 1];
  ok(ll.type === 'light' && J(ll.rot) === '[0,0,90]', 'a Line Light clicked onto the conveyor is turned the same way · ' + J(ll.rot));
  sim.app.select(conv.id); click('cam');
  const area = S.doc.items[S.doc.items.length - 1];
  sim.app.select(conv.id); click('ring');
  const ring = S.doc.items[S.doc.items.length - 1];
  ok(J(area.rot) === '[0,0,0]' && J(ring.rot) === '[0,0,0]', 'an area camera and a ring light are not turned');
  const api = sim.line.add({ preset: 'lsc2k', on: conv.id }), given = sim.line.add({ preset: 'lsc2k', on: conv.id, rot: [0, 0, 30] });
  ok(J(api.rot) === '[0,0,90]' && J(given.rot) === '[0,0,30]', 'sim.line.add({ on: conveyor }) without rot turns it, a rot given is kept · ' + J([api.rot, given.rot]));
  const base = sim.line.add({ preset: 'base', pos: [3000, 0, 0] }), onBase = sim.line.add({ preset: 'lsc4k', on: base.id });
  ok(J(onBase.rot) === '[0,0,0]', 'on a base (no belt) nothing is turned · ' + J(onBase.rot));
  for (const id of [api.id, given.id, area.id, ring.id, ll.id]) sim.line.remove(id);
  sim.line.update(cam.id, { pos: [0, 0, 80 + 400 + 100], params: { wd: 400 } });
  sim.line.add({ preset: 'box', on: conv.id, pos: [-500, 0, 0] });
  sim.line.add({ preset: 'box', on: conv.id, pos: [-1000, 0, 0] });
  sim.run.advance(12);
  const ev = ins(cam.id);
  ok(ev.length === 2 && ev.every(e => e.scan && e.result === 'OK' && e.products[0].full && e.products[0].focus), 'the clicked camera images each box that crosses its line, whole and in focus · ' + J(ev.map(e => [e.result, e.products[0].full])));
  sim.run.reset();
}

// ======== max and int: types(), add / update, round trip, Properties
{
  sim.app.new({ title: 'limits' });
  const T = sim.line.types(), f = (t, k) => T.find(x => x.type === t).params.find(p => p.key === k);
  ok(f('camera', 'bl').max === 90 && !('max' in f('camera', 'bw')), 'types(): camera bl max 90, bw none');
  ok(f('belt', 'z1').int === true && f('belt', 'z2').int === true && f('camera', 'resX').int === true && f('camera', 'resY').int === true && f('conveyor', 'ngEvery').int === true && !('int' in f('camera', 'px')), 'types(): int on the counts (teeth, sensor pixels, every N-th NG), not on the pixel size');
  const cam = sim.line.add({ preset: 'cam', pos: [0, 0, 1200] }), bt = sim.line.add({ preset: 'belt', pos: [500, 0, 0] });
  const cases = [
    ['bl 91', () => sim.line.update(cam.id, { params: { bl: 91 } }), /at most 90 mm/],
    ['bl 95 on add', () => sim.line.add({ preset: 'cam', params: { bl: 95 } }), /at most 90/],
    ['resX 1920.5', () => sim.line.update(cam.id, { params: { resX: 1920.5 } }), /whole number/],
    ['z1 20.5', () => sim.line.update(bt.id, { params: { z1: 20.5 } }), /whole number/],
    ['z2 40.2 on add', () => sim.line.add({ preset: 'belt', params: { z2: 40.2 } }), /whole number/],
    ['ngEvery 2.5', () => sim.line.add({ preset: 'conv', params: { ngEvery: 2.5 } }), /whole number/],
  ];
  const bad = [];
  for (const [n, fn, re] of cases) { const e = await E(fn); if (e.code !== 'BAD_ARG' || !re.test(e.message)) bad.push(`${n}: ${e.code} ${e.message || ''}`); }
  ok(!bad.length, 'a value past max or a fraction for a count is BAD_ARG naming it (add and update) · ' + bad.join(' | '));
  const good = await E(() => { sim.line.update(cam.id, { params: { bl: 90, resX: 2448 } }); sim.line.update(bt.id, { params: { z1: 24 } }); });
  ok(good.code === 'none', 'whole counts and bl 90 are taken · ' + good.message);
  // a hand-edited file's value is repaired on open (fix2: clamped to max / rounded, no longer the type's default), so its
  // round trip passes
  const r = await sim.app.loadDocument({ app: 'vsim3d', v: 2, title: 'odd', items: [
    { id: 'c1', type: 'camera', name: 'C', pos: [0, 0, 1200], rot: [0, 0, 0], parent: null, p: { bl: 120, resX: 1000.5 } },
    { id: 'b1', type: 'belt', name: 'B', pos: [500, 0, 0], rot: [0, 0, 0], parent: null, p: { z1: 20.5 } },
    { id: 't1', type: 'camera', name: 'T', pos: [900, 0, 1200], rot: [0, 0, 0], parent: null, p: { kind: 'smart', lens: 'tele' } },
  ], mates: [] });
  const pv = id => sim.line.get(id).params;
  ok(J(r.defaulted.map(x => x.id + '.' + x.param).sort()) === J(['b1.z1', 'c1.bl', 'c1.resX']) && pv('c1').bl === 90 && pv('c1').resX === 1001 && pv('b1').z1 === 21,
    'open: bl 120 → 90 (max), resX 1000.5 → 1001 and z1 20.5 → 21 (rounded), each named; a lens tele on a smart camera is kept (hidden, ignored) · ' + J([r.defaulted, pv('c1').bl, pv('c1').resX, pv('b1').z1]));
  const rt = await E(() => ['c1', 'b1', 't1'].forEach(id => sim.line.update(id, { params: sim.line.get(id).params })));
  ok(rt.code === 'none', 'and every get → update round trip passes · ' + rt.message);
  ok(sim.line.get('t1').optics.focal !== null, 'the smart camera with the lens tele left on it: FA optics');
  S.tab = 'tree'; A.select(null); await P.sleep(10);
  const glyph = $('#pane .tr[data-id="t1"] > span.tic > svg.eq');
  const { eqIcon } = await import('../src/ui/icons.js');
  const norm = s => { const t = d.createElement('div'); t.innerHTML = s; return t.innerHTML; };
  ok(glyph && glyph.outerHTML === norm(eqIcon('camSmart')), 'its tree glyph is the smart camera\'s');
  // Properties: bl clamped to 90, teeth rounded
  S.tab = 'prop';
  const setP = async (id, k, v) => { sim.app.select(id); await P.sleep(20); const el = $(`#pane input[data-k="p.${k}"]`); el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); await P.sleep(10); };
  await setP('c1', 'bl', '150'); await setP('b1', 'z1', '22.6');
  ok(sim.line.get('c1').params.bl === 90 && sim.line.get('b1').params.z1 === 23, 'Properties: bl 150 is clamped to 90, teeth 22.6 rounded to 23 · ' + J([sim.line.get('c1').params.bl, sim.line.get('b1').params.z1]));
}

// ======== docs and Help
{
  const api = fs.readFileSync(new URL('../docs/API.md', import.meta.url), 'utf8');
  const row = t => api.split('\n').find(l => l.startsWith(`| \`${t}\` | `) && !l.startsWith(`| \`${t}\` | \``)) || ''; // the types table (a preset row has the type in backticks next)
  ok(/`lr` Max line rate \(kHz\) \[kinds: 'line'\]/.test(row('camera')) && /`tilt` Tilt about its length \(°\) \[kinds: 'bar', 'line'\]/.test(row('light')), 'docs/API.md: the kinds a param is for');
  ok(/'pass' Each product that passes \(line scan\) \[kinds: 'line'\]/.test(row('camera')) && /`bl` Body length \(mm\), ≥ 10, ≤ 90/.test(row('camera')) && /`z1` Teeth, first pulley, ≥ 10, whole number/.test(row('belt')), 'docs/API.md: an option\'s kinds, bl ≤ 90, teeth whole number');
  ok(/turned 90° about Z for you/.test(api) && /Belt Drive\*\*'s two pulleys turn about Y/.test(api), 'docs/API.md: the line-scan turn on a conveyor and the belt drive axes');
  const txt = sim.help.topic('line').text;
  const order = ['Conveyor', 'Rotary Table', 'Linear Axis', 'Camera', 'Light', 'Photo Eye', 'Reject Pusher', 'Product', 'Base, Post, Bracket', 'Thiết bị cơ khí'].map(n => txt.indexOf(`\n${n} · `));
  ok(order.every(i => i > 0) && order.every((x, i) => i === 0 || x > order[i - 1]), 'Help line table: Light after Camera, the mechanical row last (library order) · ' + J(order));
  ok(/xoay sẵn 90° quanh Z/.test(sim.help.topic('vision').text), 'Help vision: the turn on a conveyor');
}
P.end();
