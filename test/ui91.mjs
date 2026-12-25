// Agent C round 2 — Good/NG products and the Reject Pusher (A's pick 4), my own station: a conveyor turned 90°,
// every 3rd product NG, a photo eye that triggers a camera, a second photo eye at the pusher with a rule that
// fires only for products inspected NG (the PLC tracking pattern), the pusher on the far side pushing the other
// way. After 30 s every NG product is rejected, no NG product leaves at the belt end, no OK product is rejected.
// Then: NG every 1 / 2 / 3 (deterministic, per conveyor), a pusher fired with nothing in front (no event), a
// short stroke that leaves the product on its belt (no reject), a pusher that pushes onto a second conveyor (to =
// that conveyor, the product carries on there), Reset restores everything, the same names are NG after Reset.
import { simPage } from './lib/sim-page.mjs';

const P = await simPage(), { ok, sim, d, w, err, S, A } = P;
const near = (a, b, e) => Math.abs(a - b) <= e;

sim.app.new({ title: 'Reject station' });
const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], rot: [0, 0, 90], params: { L: 2000, v: 200, feed: 2, ngEvery: 3, end: 'remove' } });
const eye1 = sim.line.add({ preset: 'eye', on: conv.id, pos: [-300, 0, 0], name: 'Eye camera' });
const cam = sim.line.add({ preset: 'cam', on: conv.id, pos: [-360, 0, 80 + 300 + 100], params: { trig: 'logic', fw: 250, fh: 200 } });
const eye2 = sim.line.add({ preset: 'eye', on: conv.id, pos: [400, 0, 0], name: 'Eye reject' });
const pusher = sim.line.add({ preset: 'pusher', on: conv.id, pos: [340, 150, 0], rot: [0, 0, 180], name: 'Kicker' });
sim.logic.add({ name: 'shoot', when: { type: 'sensor', id: eye1.id, edge: 'on' }, then: [{ do: 'camera', id: cam.id }] });
const kick = sim.logic.add({ name: 'kick NG', when: { type: 'sensor', id: eye2.id, edge: 'on', result: 'NG' }, then: [{ do: 'pusher', id: pusher.id }] });
ok(kick.problems.length === 0 && /Eye reject ON \(product NG\) → Fire Kicker/.test(kick.text), `rule: ${kick.text}`);

sim.run.advance(30);
const evs = sim.run.events({ names: true });
const q = new Map(); for (const e of evs) if (e.kind === 'inspect') for (const p of e.products) q.set(p.id, p.result);
const rej = evs.filter(e => e.kind === 'reject'), rem = evs.filter(e => e.kind === 'remove');
const ng = [...q].filter(([, r]) => r === 'NG').map(([id]) => id);
const s = sim.run.stats();
ok(s.fed >= 14 && s.fedNG === Math.floor(s.fed / 3), `fed ${s.fed}, NG ${s.fedNG} (every 3rd)`);
ok(ng.length >= 3 && [...q.values()].length >= 10, `the camera inspected ${q.size} products, ${ng.length} NG`);
ok(ng.every(id => rej.some(e => e.product === id)), `every NG product inspected is rejected (${rej.length} rejects)`);
ok(rej.every(e => q.get(e.product) === 'NG' && e.id === pusher.id && e.from === conv.id && e.to === null), 'only NG products are rejected, by the Kicker, off the conveyor (to: null)');
ok(rem.length >= 5 && rem.every(e => q.get(e.id) === 'OK'), `no NG product leaves at the belt end (${rem.length} OK ones did)`);
ok(rej.every(e => /^Product (3|6|9|12|15)$/.test(e.row.product)), `the rejected ones are Product 3, 6, 9… (${rej.map(e => e.row.product).join(', ')})`);
ok(s.rejected === rej.length && s.rejectedNG === rej.length && s.pushers[0].fired === rej.length && s.pushers[0].rejected === rej.length, `stats: rejected ${s.rejected} (NG ${s.rejectedNG}), Kicker fired ${s.pushers[0].fired}`);
// the rejected product went to the far side: it left the belt toward local −Y (world +X for a conveyor turned 90°)
const names1 = rej.map(e => e.row.product).join();
sim.run.reset();
ok(!S.doc.items.some(i => i.spawned) && sim.run.equipment().pushers[0].position === 0 && sim.run.stats().fed === 0 && sim.run.stats().fedNG === 0, 'Reset: products gone, paddle in, counts 0');
sim.run.advance(30);
ok(sim.run.events({ kind: 'reject', names: true }).map(e => e.row.product).join() === names1, 'a second run rejects the same products (deterministic)');
// watch one push: the product moves sideways with the paddle
sim.run.reset();
let watched = null, maxSide = 0;
const off = sim.app.on('event', e => { if (e.kind === 'sensor' && e.on && e.id === eye2.id && !watched) { const it = S.doc.items.find(i => i.id === e.product); if (it && it.p.q === 'NG') watched = it.id; } });
for (let i = 0; i < 300 && !sim.run.events({ kind: 'reject' }).length; i++) { sim.run.step(); if (watched && S.doc.items.find(x => x.id === watched)) { const p = sim.run.poses({ ids: [watched] })[0].pos; maxSide = Math.max(maxSide, p[0]); } }
off();
ok(watched && maxSide > 100 && sim.run.events({ kind: 'reject' })[0].product === watched, `the NG product was pushed sideways toward the far edge (world X up to ${maxSide.toFixed(0)} mm, sampled every 0.1 s) and off the belt`);
sim.run.reset();

// ---- NG every 1 / 2 / 0
for (const n of [1, 2, 0]) {
  sim.line.update(conv.id, { params: { ngEvery: n } });
  sim.run.advance(20);
  const st = sim.run.stats();
  const exp = n ? Math.floor(st.fed / n) : 0;
  // a product takes (400 − (−300)) / 200 = 3.5 s from the camera to the reject eye: those inspected NG before 16 s are rejected by 20 s
  const ngEarly = sim.run.events({ kind: 'inspect' }).filter(e => e.result === 'NG' && e.t < 16).flatMap(e => e.products.map(p => p.id));
  const rjIds = sim.run.events({ kind: 'reject' }).map(e => e.product);
  ok(st.fedNG === exp && ngEarly.every(id => rjIds.includes(id)) && rjIds.every(id => sim.run.events({ kind: 'inspect' }).some(e => e.result === 'NG' && e.products.some(p => p.id === id))), `NG every ${n || 'none'}: ${st.fedNG} of ${st.fed} NG, every NG one inspected before 16 s is rejected (${rjIds.length}), no other`);
  sim.run.reset();
}
sim.line.update(conv.id, { params: { ngEvery: 3 } });

// ---- two feeders count their NG products separately
const conv2 = sim.line.add({ preset: 'conv', pos: [1500, 0, 0], rot: [0, 0, 90], params: { L: 2000, v: 200, feed: 3, ngEvery: 2, end: 'remove' } });
sim.run.advance(12);
const items = new Map(); for (const i of S.doc.items) if (i.spawned) items.set(i.id, i);
const byConv = c => S.doc.items.filter(i => i.spawned && i.parent && i.parent.id === c);
const st2 = sim.run.stats();
// conveyor 1: 6 fed in 12 s (every 2 s) → 2 NG; conveyor 2: 4 fed (every 3 s) → 2 NG
ok(st2.fedNG === Math.floor(Math.ceil(12 / 2) / 3) + Math.floor(Math.ceil(12 / 3) / 2), `two feeders: NG counted per conveyor (${st2.fedNG} NG of ${st2.fed})`);
ok(byConv(conv2.id).filter(i => i.p.q === 'NG').length >= 1, 'the second conveyor has its own NG products');
sim.run.reset();
sim.line.remove(conv2.id);

// ---- a pusher fired with nothing in front: no event, no error
sim.run.step();
ok(sim.run.fire(pusher.id) === true, 'sim.run.fire with no product in front: it fires');
sim.run.advance(2);
ok(!sim.run.events({ kind: 'reject' }).length && sim.run.equipment().pushers[0].position === 0 && sim.run.equipment().pushers[0].fired === 1 && !P.errs.length, 'no reject event, the paddle is back, fired 1, no error');
sim.run.reset();

// ---- a short stroke leaves the product on its belt: no reject, it reaches the end
sim.line.update(pusher.id, { params: { S: 120 } });
sim.run.advance(30);
const rj = sim.run.events({ kind: 'reject' }), ngRem = sim.run.events({ kind: 'remove', names: true }).filter(e => S.doc.items.every(i => i.id !== e.id));
const pushedBack = sim.run.stats().pushers[0].fired;
ok(rj.length === 0 && pushedBack >= 3, `a 120 mm stroke fires (${pushedBack}×) but does not take the product off a 300 mm belt: no reject event`);
const gone = new Set(sim.run.events({ kind: 'remove' }).map(e => e.id)), ngIns = sim.run.events({ kind: 'inspect' }).filter(e => e.result === 'NG' && e.t < 30 - 7.5).flatMap(e => e.products.map(p => p.id));
ok(gone.size >= 10 && ngIns.length >= 2 && ngIns.every(id => gone.has(id)), `so every product, NG too, reaches the belt end (${gone.size} left; the ${ngIns.length} NG ones inspected before 22.5 s among them)`);
sim.run.reset();
sim.line.update(pusher.id, { params: { S: 300 } });

// ---- a pusher that pushes onto a second conveyor beside the first: to = that conveyor, the product carries on
sim.app.new({ title: 'Divert' });
const main = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 2000, v: 200, feed: 2, ngEvery: 2, end: 'remove' } });
const side = sim.line.add({ preset: 'conv', pos: [0, 320, 0], params: { L: 2000, v: 100, end: 'stop' } });
const ey = sim.line.add({ preset: 'eye', on: main.id, pos: [0, 0, 0] });
const pu = sim.line.add({ preset: 'pusher', on: main.id, pos: [-60, -150, 0], params: { S: 330 } });
const cm = sim.line.add({ preset: 'cam', on: main.id, pos: [-60, 0, 480], params: { trig: 'logic', fw: 250, fh: 200 } });
sim.logic.add({ when: { type: 'sensor', id: ey.id, edge: 'on' }, then: [{ do: 'camera', id: cm.id }] });
sim.logic.add({ when: { type: 'camera', id: cm.id, result: 'NG' }, then: [{ do: 'pusher', id: pu.id }] });
sim.run.advance(16);
const dv = sim.run.events({ kind: 'reject' });
ok(dv.length >= 2 && dv.every(e => e.to === side.id && e.from === main.id), `NG products are pushed onto the side conveyor (to: side) (${dv.length})`);
const onSide = S.doc.items.filter(i => i.spawned && i.parent && i.parent.id === side.id);
ok(onSide.length === dv.length && onSide.every(i => i.p.q === 'NG'), `they are on it now, all NG (${onSide.length})`);
const px = sim.run.poses({ ids: [onSide[0].id] })[0].pos[0];
sim.run.advance(1);
ok(sim.run.poses({ ids: [onSide[0].id] })[0].pos[0] > px + 50, 'and the side conveyor carries them on');
ok(onSide.every(i => near(sim.run.poses({ ids: [i.id] })[0].pos[2], 750, 1)), 'standing on its belt (z 750)');
sim.run.reset();
ok(!S.doc.items.some(i => i.spawned) && sim.run.equipment().pushers[0].fired === 0, 'Reset removes them');

// ---- quality field and the API agree; an NG product placed by hand is rejected too
const hand = sim.line.add({ preset: 'box', on: main.id, pos: [-500, 0, 0], params: { q: 'NG' } });
sim.line.update(main.id, { params: { feed: 0 } });
sim.run.advance(5);
ok(sim.run.events({ kind: 'reject' }).some(e => e.product === hand.id), 'a product set NG by hand (Quality) is inspected NG and rejected');
sim.run.reset();
ok(sim.line.get(hand.id).params.q === 'NG' && sim.line.get(hand.id).world.pos[0] === -500, 'Reset: it is back where it was, still NG');
// ---- a fast pusher (pneumatic kickers run 1–3 m/s) and small products: the paddle must not pass through the product
// (it moves more than the product's width in one 1/60 s step) nor push it short (it took it only after passing its face)
for (const [v, W] of [[2000, 30], [3000, 30], [6000, 30], [10000, 100], [20000, 100]]) {
  sim.app.new({ title: 'Fast kicker' });
  const cf = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 2000, v: 0 } });
  const bf = sim.line.add({ preset: 'box', on: cf.id, pos: [0, 0, 0], params: { L: 60, W, H: 50 } });
  const pf = sim.line.add({ preset: 'pusher', on: cf.id, pos: [0, -150, 0], params: { v } });
  sim.run.step(); sim.run.fire(pf.id); sim.run.advance(2);
  const left = S.doc.items.find(i => i.id === bf.id);
  ok(sim.run.events({ kind: 'reject' }).length === 1 && !left, `a ${v} mm/s pusher (300 mm stroke) pushes a ${W} mm wide product off a 300 mm belt (${left ? 'it is still on the belt at y ' + left.pos[1] : 'rejected'})`);
  sim.run.reset();
}

P.end();
