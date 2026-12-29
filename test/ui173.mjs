// Agent C (tester), round 7: a line-scan camera during a run on a conveyor, through the public API: several products
// in a row, a reverse belt, a belt stopped while a product is on the line, a product pushed off the belt while on the
// line, Line Logic NG → pusher, Stop / Reset clearing the scan state, events / stats / CSV rows, the area camera
// unchanged next to it, a line-scan camera put on a conveyor from the library (no rot given), a hand-edited
// line-scan camera with Trigger Every period.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage();
const { ok, sim, err } = P;
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const J = x => JSON.stringify(x);

// a 3 m belt along +X at 150 mm/s, a 4k line-scan camera over x = 0 turned 90° (its scan line across the belt),
// focused on the top of an 80 mm box
function setup({ conv = {}, cam = {}, boxes = [{ x: -500 }] } = {}) {
  sim.run.reset(); sim.app.new({ title: 'scan' });
  const c = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, feed: 0, v: 150, end: 'stop', ...conv } });
  const H = sim.line.get(c.id).params.H;
  const k = sim.line.add({ preset: 'lsc4k', pos: [0, 0, H + 80 + 400 + 100], rot: [0, 0, 90], params: cam });
  const bs = boxes.map((b, i) => sim.line.add({ preset: 'box', on: c.id, name: b.name || 'Box ' + 'ABCDEFG'[i], pos: [b.x, b.y || 0, 0], params: b.p || {} }));
  return { conv: c, cam: k, boxes: bs, H };
}
const ins = id => sim.run.events({ kind: 'inspect' }).filter(e => e.id === id);

// ======== several products in a row, each imaged once, in order
{
  const { cam, boxes } = setup({ boxes: [{ x: -500 }, { x: -700 }, { x: -900 }, { x: -1100 }] });
  sim.run.advance(12);
  const ev = ins(cam.id);
  ok(ev.length === 4 && ev.map(e => e.products[0].id).join() === boxes.map(b => b.id).join() && ev.every(e => e.scan === true && e.result === 'OK' && e.products[0].full && e.products[0].aspect === 1),
    `four boxes in a row 200 mm apart: four images, one per box, in order, whole, OK · ${J(ev.map(e => [e.products[0].name, e.result, e.products[0].full]))}`);
  ok(ev.length === 4 && ev.every((e, i) => i === 0 || near(e.t - ev[i - 1].t, 200 / 150, 0.05)), `the images come 200 / 150 = 1.33 s apart · ${J(ev.map(e => +e.t.toFixed(2)))}`);
  const st = sim.run.stats(), c = st.cameras.find(x => x.id === cam.id);
  ok(c && c.trigger === 'pass' && c.triggers === 4 && c.full === 4 && c.ok === 4 && c.missed === 0 && st.inspectionTotals.triggers === 4, 'sim.run.stats(): 4 triggers, 4 whole, 4 OK · ' + J(c));
  const csv = sim.run.exportCsv ? sim.run.exportCsv() : '';
  const text = typeof csv === 'string' ? csv : (csv && (csv.events || csv.csv || J(csv))) || '';
  ok(/line scan/i.test(text) || /lines/.test(text), 'the CSV export has the line-scan rows (lines / aspect) · ' + String(text).slice(0, 160).replace(/\n/g, ' ⏎ '));
}

// ======== two boxes touching (both on the line at the same moment)
{
  const { cam, boxes } = setup({ boxes: [{ x: -500 }, { x: -621 }] });
  sim.run.advance(8);
  const ev = ins(cam.id);
  ok(ev.length === 2 && ev.every(e => e.result === 'OK' && e.products.length === 1) && ev.map(e => e.products[0].id).join() === boxes.map(b => b.id).join(), `two boxes 1 mm apart: two separate images, each of its own box · ${J(ev.map(e => [e.products[0].name, e.result]))}`);
}

// ======== a reverse belt: the products cross the other way and are imaged all the same
{
  const { cam, boxes } = setup({ conv: { dir: -1 }, boxes: [{ x: 500 }, { x: 800 }] });
  sim.run.advance(10);
  const ev = ins(cam.id);
  ok(ev.length === 2 && ev.every(e => e.result === 'OK' && e.products[0].full && e.products[0].aspect === 1) && ev[0].products[0].id === boxes[0].id, `reverse belt (−X): each box crossing the line from the other side is imaged whole, aspect 1 · ${J(ev.map(e => e.products[0]))}`);
}

// ======== the belt stops while a box is on the line, then runs on
{
  const { conv, cam, boxes } = setup({ boxes: [{ x: -500 }] });
  // the box's leading edge reaches the line at 440/150 = 2.93 s: stop the belt at 3.2 s (box half across)
  sim.logic.add({ name: 'stop', when: { type: 'timer', every: 3.2 }, then: [{ do: 'conveyor', id: conv.id, run: false }, { do: 'wait', s: 4 }, { do: 'conveyor', id: conv.id, run: true }] });
  sim.run.advance(6);
  const on = sim.run.inspect(cam.id);
  ok(ins(cam.id).length === 0 && on.products.length === 1 && on.products[0].id === boxes[0].id, `belt stopped with the box on the line: no image yet, the box is on the line · ${J(on)}`);
  sim.run.advance(4);
  const ev = ins(cam.id);
  ok(ev.length === 1 && ev[0].result === 'OK' && ev[0].products[0].full, `the belt runs on and the box leaves the line: one whole image · ${J(ev[0])}`);
  // encoder sync: square pixels whatever the belt did; the stop must not squeeze or stretch the image
  ok(ev.length === 1 && near(ev[0].products[0].aspect, 1, 1e-6), `with an encoder (sync enc) a stop on the line leaves square pixels: aspect 1 · aspect ${ev[0] && ev[0].products[0].aspect}`);
  ok(ev.length === 1 && Math.abs(ev[0].products[0].lines - 120 / (300 / 4096)) < 60, `with an encoder the line count follows the box length (≈ ${Math.round(120 / (300 / 4096))}), not the time it stood still · lines ${ev[0] && ev[0].products[0].lines}`);
}

// ======== Stop / Reset while a product is on the line
{
  const { cam, boxes } = setup({ boxes: [{ x: -500 }] });
  sim.run.advance(3.3);
  ok(sim.run.inspect(cam.id).products.length === 1, 'the box is on the line at 3.3 s');
  sim.run.reset();
  ok(sim.run.inspect(cam.id).products.length === 0 && ins(cam.id).length === 0 && sim.run.stats().cameras.find(c => c.id === cam.id).triggers === 0, 'Reset: the box is back at its start, no images, counts 0');
  sim.run.advance(5);
  const ev = ins(cam.id);
  ok(ev.length === 1 && ev[0].result === 'OK' && ev[0].products[0].full && ev[0].products[0].id === boxes[0].id, `after Reset the next run images the box once, whole (no stale scan from the run before) · ${J(ev)}`);
  // Reset with the box on the line and the camera changed to logic meanwhile: the arm count starts at 0
  sim.run.reset(); sim.line.update(cam.id, { params: { trig: 'logic' } });
  sim.run.step(); sim.run.trigger(cam.id); sim.run.trigger(cam.id);
  sim.run.reset();
  sim.run.advance(5);
  ok(ins(cam.id).length === 0, 'arms given before a Reset are gone after it (no image when nothing armed the camera in this run) · ' + J(ins(cam.id)));
}

// ======== a product pushed off the belt while it is on the line
{
  const { conv, cam, boxes } = setup({ boxes: [{ x: -500 }] });
  const pu = sim.line.add({ preset: 'pusher', on: conv.id, pos: [0, -150, 0] });
  sim.logic.add({ name: 'push', when: { type: 'timer', every: 3.3 }, then: [{ do: 'pusher', id: pu.id }] });
  sim.run.advance(8);
  const ev = ins(cam.id), rej = sim.run.events({ kind: 'reject' });
  ok(rej.length >= 1, 'the pusher took the box off the belt · ' + J(rej));
  ok(ev.length <= 1 && ev.every(e => e.result === 'none' && !e.products[0].full), `a box pushed off while on the line: at most one image, not whole, result none (a missed image) · ${J(ev)}`);
  ok(ev.length === 1 && ev[0].products[0].name === boxes[0].name, `the missed image names the box (${boxes[0].name}) · ${J(ev)}`);
  const c = sim.run.stats().cameras.find(x => x.id === cam.id);
  ok(c.missed === ev.length && c.ok === 0, 'stats: counted as missed, not OK · ' + J(c));
}

// ======== Line Logic: the line-scan result marks the NG box; a photo eye downstream with result NG fires the pusher
{
  const { conv, cam, boxes } = setup({ boxes: [{ x: -500, name: 'A' }, { x: -800, name: 'B', p: { q: 'NG' } }, { x: -1100, name: 'C' }] });
  const eye = sim.line.add({ preset: 'eye', on: conv.id, pos: [700, 0, 0] });
  const pu = sim.line.add({ preset: 'pusher', on: conv.id, pos: [780, -150, 0] });
  sim.logic.add({ name: 'reject NG', when: { type: 'sensor', id: eye.id, edge: 'on', result: 'NG' }, then: [{ do: 'pusher', id: pu.id }] });
  sim.run.advance(20);
  const ev = ins(cam.id), rej = sim.run.events({ kind: 'reject' });
  ok(ev.length === 3 && ev.map(e => e.result).join() === 'OK,NG,OK', 'the line-scan camera reports A OK, B NG, C OK · ' + J(ev.map(e => [e.products[0].name, e.result])));
  ok(rej.length === 1 && rej[0].product === boxes[1].id, 'only the NG box B is pushed off by the rule on the photo eye (result NG) · ' + J(rej));
  const st = sim.run.stats();
  ok(st.rejected === 1 && st.rejectedNG === 1, 'stats: one rejected, and it was NG · ' + J({ rejected: st.rejected, rejectedNG: st.rejectedNG }));
  // the same with a Camera result rule (the pusher at the line fires as soon as the image is done)
  sim.run.reset(); sim.logic.list().forEach(r => sim.logic.remove(r.id));
  sim.logic.add({ name: 'count NG', when: { type: 'camera', id: cam.id, result: 'NG' }, then: [{ do: 'conveyor', id: conv.id, run: false }] });
  sim.run.advance(20);
  const r = sim.logic.list()[0];
  const st2 = sim.run.stats().rules.find(x => x.id === r.id);
  ok(st2 && st2.fired === 1, 'a Camera result NG rule on the line-scan camera fires once (for B) · ' + J(st2));
  sim.run.reset();
}

// ======== feeder-made products: every spawned product is imaged; Reset clears the counts
{
  sim.run.reset(); sim.app.new({ title: 'feed' });
  const c = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, feed: 2, v: 150, end: 'remove', ngEvery: 3 } });
  const H = sim.line.get(c.id).params.H, fH = sim.line.get(c.id).params.fH;
  const cam = sim.line.add({ preset: 'lsc4k', pos: [0, 0, H + fH + 400 + 100], rot: [0, 0, 90] });
  sim.run.advance(40);
  const ev = ins(cam.id), st = sim.run.stats();
  ok(ev.length >= 10 && ev.every(e => e.products[0].full && e.products[0].focus), `products from the feeder: ${ev.length} images, all whole and in focus · ${J(ev.slice(0, 3))}`);
  ok(ev.filter(e => e.result === 'NG').length === Math.floor(ev.length / 3) || ev.filter(e => e.result === 'NG').length === Math.ceil(ev.length / 3) - 0, `every 3rd fed product is NG and the line scan sees it (${ev.filter(e => e.result === 'NG').length} NG of ${ev.length})`);
  ok(st.cameras.find(x => x.id === cam.id).triggers === ev.length, 'stats triggers = images');
  sim.run.reset();
  ok(sim.run.stats().cameras.find(x => x.id === cam.id).triggers === 0 && !ins(cam.id).length, 'Reset clears them');
}

// ======== an area camera next to the line-scan camera behaves as before
{
  const { cam, boxes, H } = setup({ boxes: [{ x: -500 }] });
  const area = sim.line.add({ preset: 'cam', pos: [600, 0, H + 80 + 300 + 100], params: { trig: 'every', period: 0.5 } });
  sim.run.advance(10);
  const a = ins(area.id), l = ins(cam.id);
  ok(l.length === 1 && l[0].scan === true, 'the line-scan camera: one image');
  ok(a.length === 20 && a.every(e => !e.scan) && a.some(e => e.result === 'OK' && e.products[0].full) && a.some(e => e.result === 'none'), `the area camera fires every 0.5 s (20 times in 10 s), no scan flag, OK while the box is whole in its view · ${a.filter(e => e.result === 'OK').length} OK`);
  const st = sim.run.stats().cameras.find(x => x.id === area.id);
  ok(st.trigger === 'every' && st.triggers === 20, 'its stats: trigger every, 20 triggers · ' + J(st));
  sim.run.reset();
}

// ======== a line-scan camera put on a conveyor as the library does (no rot): does it image a product?
{
  sim.run.reset(); sim.app.new({ title: 'lib' });
  const c = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 3000, feed: 0, v: 150 } });
  const cam = sim.line.add({ preset: 'lsc4k', on: c.id, params: { wd: 320 } }); // lens 320 above the belt: an 80 box top at 320 − 80 = 240 … focus by dof below
  sim.line.update(cam.id, { pos: [0, 0, 80 + 400 + 100], params: { wd: 400 } });
  const box = sim.line.add({ preset: 'box', on: c.id, pos: [-500, 0, 0] });
  sim.run.advance(8);
  const ev = ins(cam.id);
  ok(ev.length === 1 && ev[0].result === 'OK' && ev[0].products[0].full, `a Line-Scan Camera 4k added on a conveyor from the library (its rot left as the library sets it) images a box crossing under it · rot ${J(sim.line.get(cam.id).rot)} · events ${J(ev)}`);
  sim.run.reset();
  const lt = sim.line.add({ preset: 'lineL', on: c.id });
  ok(Math.abs(Math.abs(sim.line.get(lt.id).world.rot[2]) - Math.abs(sim.line.get(cam.id).world.rot[2])) < 1e-6, 'a Line Light added on the same conveyor lies along the line-scan camera\'s scan line (same turn about Z) · ' + J([sim.line.get(lt.id).world.rot, sim.line.get(cam.id).world.rot]));
}

// ======== a hand-edited file: a line-scan camera with Trigger Every period (an invalid pair)
{
  const doc = { app: 'vsim3d', v: 2, title: 'bad pair', items: [
    { id: 'cv', type: 'conveyor', name: 'Conveyor', pos: [0, 0, 0], rot: [0, 0, 0], parent: null, p: { L: 3000, feed: 0, v: 150 } },
    { id: 'lc', type: 'camera', name: 'LS', pos: [0, 0, 750 + 80 + 400 + 100], rot: [0, 0, 90], parent: null, p: { kind: 'line', resX: 4096, px: 7.04, lr: 26, wd: 400, fw: 300, trig: 'every', period: 1 } },
    { id: 'bx', type: 'product', name: 'Box', pos: [-500, 0, 0], rot: [0, 0, 0], parent: { id: 'cv', mount: 'belt' }, p: {} },
  ], mates: [] };
  sim.run.reset();
  const r = await sim.app.loadDocument(doc);
  const g = sim.line.get('lc');
  const fixed = g.params.trig !== 'every' || r.defaulted.some(x => x.id === 'lc' && x.param === 'trig');
  ok(fixed, `a line-scan camera saved with trig 'every' (not valid for kind line) is fixed on open (trig → pass, or reported in defaulted) · trig ${g.params.trig}, defaulted ${J(r.defaulted)}`);
  sim.run.advance(6);
  ok(ins('lc').length >= 1, `and it inspects the box that crosses its line (it does not stay silent) · ${ins('lc').length} images`);
  sim.run.reset();
  const e = await err(() => sim.line.update('lc', { params: { period: 2 } }));
  ok(!e || e.code === 'BAD_ARG', 'an update of that camera either passes or names the problem · ' + (e && e.message));
}
P.end();
