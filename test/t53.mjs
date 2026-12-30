// Agent C (tester), round 9: the World with motor-driven equipment (spec sections 3.1–3.3).
// - A conveyor driven by the worked chain (0.75 kW 4-pole + planetary 20:1, drum 100): belt travel 10 s = 3769.911 mm,
//   a product moves at that speed, a feeder feeds, events equal those of a Drive 'set' conveyor at the same v, transfer
//   times scale with 1 / v (ratio 20 vs 40), Line Logic Stop / Run stops / starts the belt and the motor's rpm.
// - Drive 'set' with drive parts attached (idle) runs exactly as without them; ep(it) === it.p.
// - A chain broken (no motor, motor removed between runs, two motors, suppressed motor) stands still.
// - A linear axis by a stepper (23L, 1/8, 8 kHz, lead 10): 50 mm/s, A→B 500 mm in 10.05 s with acc 1000.
// - A rotary table by a servo 3000 + planetary 50 + itab 10: 36 °/s, index 90° in 2.6 s; Triggered axis / table.
// - Shaft angles: motor rotation.x = 2·s·i/drum (cos / sin), each gearbox = motor / Π i, servo gbShaft, free and idle
//   parts 0, Reset puts angles and belt to 0; drvNow 0 at a dwell, full at the plateau; a ratio edit between runs.
import * as THREE from 'three';
import { World } from '../src/simulation/world.js';
import { newItem } from '../src/equipment/catalog.js';

const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1 } else console.log('ok', m) };
const DT = 1 / 60, near = (a, b, e) => Number.isFinite(a) && Math.abs(a - b) <= e, J = x => JSON.stringify(x);
const run = (w, sec) => { for (let k = 0, n = Math.round(sec / DT); k < n; k++) w.step(DT); };
const mk = (type, id, p = {}, parent = null, extra = {}) => { const it = newItem(type, { p }); it.id = id; it.name = id; if (parent) it.parent = { id: parent, mount: extra.mount || 'body' }; return Object.assign(it, extra); };
const world = items => { const w = new World(new THREE.Scene()); w.doc = { items, logic: [], mates: [] }; w.rebuild(); return w; };
const V = 72 * Math.PI * 100 / 60; // 376.99111843 mm/s
const angSame = (a, b, e = 1e-6) => Math.abs(Math.cos(a) - Math.cos(b)) < e && Math.abs(Math.sin(a) - Math.sin(b)) < e;
const chain = (E, ratio = 20, extra = {}) => [mk('motor', 'm', {}, E), mk('gearbox', 'g', { kind: 'pl', F: 90, ratio, ...extra }, 'm')];

// ================================================================ conveyor by the worked chain
{
  const c = mk('conveyor', 'c', { L: 6000, run: 1, drive: 'motor', drum: 100, feed: 0 });
  const w = world([c, ...chain('c')]);
  ok(w.ep(c) !== c.p && near(w.ep(c).v, V, 1e-9), `ep: effective belt speed ${w.ep(c).v} = 376.99111843 mm/s`);
  run(w, 10);
  ok(near(w.belt.get('c'), 3769.9111843, 0.01), `belt travel in 10 s = 3769.911 mm ±0.01 (${w.belt.get('c')})`);
  const now = w.drvNow(c);
  ok(now && now.outRpm === 72 && now.motorRpm === 1440, `drvNow while running: motor 1440, output 72 rpm (${J(now)})`);
}
{
  // a product on the belt moves at v; a fed product too
  const c = mk('conveyor', 'c', { L: 6000, run: 1, drive: 'motor', drum: 100, feed: 0 }), pr = mk('product', 'p', {}, 'c', { mount: 'belt', pos: [-2000, 0, 0] });
  const w = world([c, ...chain('c'), pr]); run(w, 2);
  ok(near(pr.pos[0], -2000 + 2 * V, 0.05), `a product on the belt moved 2·v = ${(2 * V).toFixed(3)} mm in 2 s (${(pr.pos[0] + 2000).toFixed(3)})`);
  const cf = mk('conveyor', 'cf', { L: 6000, run: 1, drive: 'motor', drum: 100, feed: 2, end: 'remove' });
  const wf = world([cf, ...chain('cf')]); run(wf, 5);
  ok(wf.spawnN >= 2 && wf.doc.items.filter(i => i.spawned).every(i => Number.isFinite(i.pos[0])), `the feeder of a motor-driven conveyor feeds (${wf.spawnN} products)`);
}
{
  // events of the motor-driven line = those of a Drive 'set' line at the same v (two conveyors, a feeder, a remove end)
  const line = motor => {
    const c1 = mk('conveyor', 'c1', { L: 2000, run: 1, feed: 1.5, end: 'stop', ...(motor ? { drive: 'motor', drum: 100 } : { v: V }) });
    const c2 = mk('conveyor', 'c2', { L: 2000, run: 1, end: 'remove', v: 200 }, null, { pos: [2000, 0, 0] });
    return world([c1, c2, ...(motor ? chain('c1') : [])]);
  };
  const a = line(true), b = line(false); run(a, 30); run(b, 30);
  const sig = W => W.events.map(e => `${e.kind}:${W.names.get(e.id) || e.id}:${e.from}>${e.to}@${e.t.toFixed(6)}`).join(' ');
  ok(sig(a) === sig(b) && a.events.filter(e => e.kind === 'transfer').length >= 5, `a motor-driven conveyor gives exactly the events of a Drive 'set' one at v = 376.99 mm/s (${a.events.length} events, ${a.events.filter(e => e.kind === 'transfer').length} transfers)`);
  // ratio 20 vs 40: the first transfer from a product at the same place takes twice as long
  const tt = ratio => { const c1 = mk('conveyor', 'c1', { L: 2000, run: 1, drive: 'motor', drum: 100 }), c2 = mk('conveyor', 'c2', { L: 2000, run: 0 }, null, { pos: [2000, 0, 0] });
    const pr = mk('product', 'p', {}, 'c1', { mount: 'belt', pos: [-800, 0, 0] }); const w = world([c1, c2, ...chain('c1', ratio), pr]); run(w, 30);
    const e = w.events.find(x => x.kind === 'transfer'); return e ? e.t : NaN; };
  const t20 = tt(20), t40 = tt(40);
  ok(near(t40 / t20, 2, 0.02) && near(t20, (800 + 1000 + 60 + 1) / V, 2 * DT), `transfer time scales with 1/v: ratio 20 → ${t20.toFixed(3)} s, 40 → ${t40.toFixed(3)} s`);
}
{
  // Line Logic Stop / Run
  const c = mk('conveyor', 'c', { L: 6000, run: 1, drive: 'motor', drum: 100 });
  const w = world([c, ...chain('c')]); run(w, 1);
  const s1 = w.belt.get('c'); w.act({ do: 'conveyor', id: 'c', run: 0 }); run(w, 1);
  const s2 = w.belt.get('c'), n2 = w.drvNow(c), th2 = w.rt.get('m').mov.shaft.rotation.x;
  w.act({ do: 'conveyor', id: 'c', run: 1 }); run(w, 1);
  ok(near(s1, V, 0.01) && s2 === s1 + (s2 - s1) && near(s2, s1, 1e-9) && n2.motorRpm === 0 && n2.outRpm === 0 && near(w.belt.get('c'), 2 * V, 0.02), `Line Logic Stop stops the belt and the motor (rpm 0, belt stays ${s2.toFixed(3)}); Run starts it again (${w.belt.get('c').toFixed(3)})`);
  ok(Number.isFinite(th2) && angSame(th2, 2 * s2 * 20 / 100), 'while stopped the motor shaft keeps its angle');
  // run: 0 (State Stopped) with a motor: stands still
  const c0 = mk('conveyor', 'c0', { L: 6000, run: 0, drive: 'motor', drum: 100 }), w0 = world([c0, ...chain('c0')]); run(w0, 2);
  ok(!w0.belt.get('c0') && w0.drvNow(c0).motorRpm === 0, 'a stopped motor-driven conveyor (State Stopped) does not move, motor rpm 0');
}
{
  // Drive 'set' with drive parts attached: exactly as without them; ep(it) === it.p
  const mkLine = parts => { const c = mk('conveyor', 'c', { L: 3000, run: 1, feed: 1, v: 150, end: 'remove' }); return [c, ...(parts ? chain('c') : [])]; };
  const a = world(mkLine(true)), b = world(mkLine(false));
  ok(a.ep(a.doc.items[0]) === a.doc.items[0].p, 'Drive \'set\': ep(it) is it.p itself');
  run(a, 25); run(b, 25);
  const sig = W => W.events.map(e => `${e.kind}:${W.names.get(e.id)}@${e.t.toFixed(6)}`).join(' ');
  ok(sig(a) === sig(b) && a.belt.get('c') === b.belt.get('c') && a.events.length >= 4, `Drive 'set' at 150 mm/s with an (idle) motor and gearbox attached runs exactly as without them (${a.events.length} events)`);
  ok(a.rt.get('m').mov.shaft.rotation.x === 0 && a.rt.get('g').mov.shaft.rotation.x === 0, 'idle motor and gearbox shafts stay at 0');
}
{
  // broken chains stand still
  const bad = [];
  const cases = {
    'no motor': [mk('gearbox', 'g', {}, 'c')],
    'nothing attached': [],
    'two motors': [mk('motor', 'm', {}, 'c'), mk('motor', 'm2', {}, 'm')],
    'motor in the middle': [mk('gearbox', 'g', {}, 'c'), mk('motor', 'm', {}, 'g'), mk('gearbox', 'g2', {}, 'm')],
    'suppressed motor': [mk('motor', 'm', {}, 'c', { sup: true }), mk('gearbox', 'g', {}, 'm')],
    'branch': [mk('motor', 'm', {}, 'c'), mk('gearbox', 'g', {}, 'm'), mk('gearbox', 'g2', {}, 'm')],
  };
  for (const [k, parts] of Object.entries(cases)) {
    const c = mk('conveyor', 'c', { L: 3000, run: 1, drive: 'motor', feed: 1 }), pr = mk('product', 'p', {}, 'c', { mount: 'belt', pos: [0, 0, 0] });
    const w = world([c, ...parts, pr]); run(w, 3);
    if (w.belt.get('c') || pr.pos[0] !== 0 || w.spawnN || w.drvNow(c) !== null) bad.push(`${k}: belt ${w.belt.get('c')} product ${pr.pos[0]} fed ${w.spawnN}`);
    for (const x of parts) { const r = w.rt.get(x.id); if (r && r.mov.shaft && r.mov.shaft.rotation.x !== 0) bad.push(`${k}: ${x.id} turns`); }
  }
  ok(!bad.length, 'a broken chain (no motor, nothing, two motors, motor in the middle, suppressed motor, branch): belt, products and feeder stand still, no shaft turns · ' + bad.join(' | '));
  // the motor removed between runs (as a user deleting it, then Reset + run)
  const c = mk('conveyor', 'c', { L: 3000, run: 1, drive: 'motor' }), w = world([c, ...chain('c')]); run(w, 1);
  const s = w.belt.get('c');
  w.doc.items = w.doc.items.filter(i => i.id !== 'm'); w.resetSim(); w.rebuild(); run(w, 2);
  ok(near(s, V, 0.01) && !w.belt.get('c') && w.rt.get('g').mov.shaft.rotation.x === 0, `motor removed (gearbox left, now its chain's root): the conveyor stands still (${w.belt.get('c')})`);
  // removed mid-run in the engine (the app refuses edits in a run): it stops at the next step, no NaN
  const w2 = world([mk('conveyor', 'c', { L: 3000, run: 1, drive: 'motor' }), ...chain('c')]); run(w2, 1);
  const s0 = w2.belt.get('c'); w2.removeItem(w2.item('m')); run(w2, 1);
  ok(near(w2.belt.get('c'), s0, 1e-9) && [...w2.rt.values()].every(r => !r.mov.shaft || Number.isFinite(r.mov.shaft.rotation.x)), 'motor removed in a run (engine): the belt stops at the next step, no NaN');
}
{
  // linear axis by a stepper: 300 rpm × lead 10 = 50 mm/s; A → B 500 mm in 10.05 s with acc 1000
  const L = mk('linear', 'L', { drive: 'motor', lead: 10, mode: 'recip', L: 900, Lc: 160, A: -250, B: 250, acc: 1000, dA: 0.5, dB: 0.5, delay: 0, v: 999 });
  const st = mk('motor', 'st', { kind: 'step', st: '23L', step: 1.8, ms: 8, fp: 8 }, 'L');
  const w = world([L, st]);
  ok(w.ep(L).v === 50, `effective axis speed 50 mm/s (the axis's own v 999 is not used) (${w.ep(L).v})`);
  ok(near(w.linPos(L, 10.05), 250, 1e-9) && near(w.linPos(L, 10.05 / 2), 0, 1e-9) && w.linPos(L, 10.04) < 250 && near(w.linPos(L, 0.05), -250 + 1.25, 1e-9), `A → B 500 mm in 10.05 s (ta 0.05 s, 1.25 mm ramps): at 5.025 s in the middle (${w.linPos(L, 10.05)} / ${w.linPos(L, 5.025)})`);
  run(w, 5);
  const n = w.drvNow(L);
  ok(near(n.outRpm, 300, 1e-3) && near(n.motorRpm, 300, 1e-3), `drvNow at the plateau: 300 rpm (${J(n)})`);
  const th = w.rt.get('st').mov.shaft.rotation.x;
  ok(angSame(th, 2 * Math.PI * w.linPos(L) / 10), 'stepper shaft angle = 2π · carriage travel / lead');
  run(w, 5.05 + 0.2); // into the dwell at B
  ok(w.drvNow(L).motorRpm === 0 && near(w.linPos(L), 250, 1e-9), `drvNow 0 at the dwell at B (${J(w.drvNow(L))})`);
  // the motor's own torque warning: a stepper past 4.5·nc and the axis still moves (no stall model)
  const L2 = mk('linear', 'L2', { drive: 'motor', lead: 10, mode: 'recip', A: -250, B: 250 }), st2 = mk('motor', 's2', { kind: 'step', st: '23L', ms: 1, fp: 50 }, 'L2');
  const w2 = world([L2, st2]);
  ok(near(w2.ep(L2).v, 15000 / 60 * 10, 1e-9), 'a stepper at 15000 rpm still sets the speed (torque only reported)');
  // Triggered axis: Go to B moves at 50 mm/s
  const Lt = mk('linear', 'Lt', { drive: 'motor', lead: 10, mode: 'trig', A: -250, B: 250, acc: 1000 }), stt = mk('motor', 'stt', { kind: 'step', st: '23L', ms: 8, fp: 8 }, 'Lt');
  const wt = world([Lt, stt]); run(wt, 0.5); wt.act({ do: 'axis', id: 'Lt', to: 'B' }); const t0 = wt.t; run(wt, 11);
  ok(near(wt.linPos(Lt, t0 + 10.05), 250, 1e-6) && wt.linPos(Lt, t0 + 10) < 250, 'Triggered axis by a stepper: Go to B takes 10.05 s');
}
{
  // rotary table by a servo 3000 rpm + planetary 50:1 + itab 10: w = 6·60/10 = 36 °/s; index 90° with acc 360 → 2.6 s
  const R = mk('rotary', 'R', { drive: 'motor', itab: 10, mode: 'index', step: 90, acc: 360, dwell: 1, A: 0, delay: 0, w: 999 });
  const sv = mk('servo', 'sv', { F: 60, gb: 'none', rpm: 3000 }, 'R'), g = mk('gearbox', 'g', { kind: 'pl', F: 90, ratio: 50 }, 'sv');
  const w = world([R, sv, g]);
  ok(w.ep(R).w === 36, `effective table speed 36 °/s (${w.ep(R).w})`);
  ok(near(w.rotAngle(R, 2.6), 90, 1e-9) && w.rotAngle(R, 2.59) < 90 && near(w.rotAngle(R, 1.3), 45, 1e-9) && near(w.rotAngle(R, 3.6), 90, 1e-9) && w.rotAngle(R, 3.7) > 90, 'index 90°: move T = 2.6 s, half way at 1.3 s, dwell 1 s, next index');
  run(w, 1.3);
  const n = w.drvNow(R);
  ok(near(n.outRpm, 60, 1e-3) && near(n.motorRpm, 3000, 0.05), `drvNow at the plateau: gearbox out 60 rpm, servo 3000 rpm (${J(n)})`);
  const th = w.rt.get('sv').mov.shaft.rotation.x, tg = w.rt.get('g').mov.shaft.rotation.x;
  ok(angSame(th, w.rotAngle(R) * Math.PI / 180 * 10 * 50) && angSame(tg, w.rotAngle(R) * Math.PI / 180 * 10), 'servo shaft = table angle × itab × i; gearbox output = table angle × itab');
  run(w, 1.3 + 0.5);
  ok(w.drvNow(R).motorRpm === 0, 'drvNow 0 in the dwell');
  // Triggered table: one index of 90° in 2.6 s
  const Rt = mk('rotary', 'Rt', { drive: 'motor', itab: 10, mode: 'trig', step: 90, acc: 360, A: 0 }), svt = mk('servo', 'svt', { F: 60, rpm: 3000 }, 'Rt'), gt = mk('gearbox', 'gt', { kind: 'pl', F: 90, ratio: 50 }, 'svt');
  const wt = world([Rt, svt, gt]); run(wt, 0.5); wt.act({ do: 'rotary', id: 'Rt' }); run(wt, 2.5);
  const a25 = wt.rotAngle(Rt); run(wt, 0.2);
  ok(a25 < 90 && a25 > 80 && near(wt.rotAngle(Rt), 90, 1e-6), `Triggered table by a servo: an index takes 2.6 s (${a25.toFixed(3)}° at 2.5 s, 90° after)`);
  // continuous table: w constant, angle = w·t
  const Rc = mk('rotary', 'Rc', { drive: 'motor', itab: 1, mode: 'cont', A: 0, delay: 0 }), mc = mk('motor', 'mc', { kind: 'step', st: '23L', ms: 8, fp: 8 }, 'Rc');
  const wc = world([Rc, mc]); run(wc, 2);
  ok(near(wc.rotAngle(Rc), 1800 * 2, 1e-6), `continuous table, direct stepper 300 rpm = 1800 °/s: 3600° in 2 s (${wc.rotAngle(Rc)})`);
}
{
  // shaft angles on a conveyor: motor = 2·s·i/drum; gearbox k = motor / Π i; servo gbShaft = motor / i_servo
  const c = mk('conveyor', 'c', { L: 6000, run: 1, drive: 'motor', drum: 100 });
  const sv = mk('servo', 'sv', { F: 60, gb: 'pl', ratio: 5, rpm: 3000 }, 'c'), g1 = mk('gearbox', 'g1', { kind: 'helical', ratio: 4 }, 'sv'), g2 = mk('gearbox', 'g2', { kind: 'pl', F: 115, ratio: 3 }, 'g1');
  const free = mk('servo', 'fs', { F: 60, gb: 'pl', ratio: 10 }), freeM = mk('motor', 'fm', {}), fg = mk('gearbox', 'fg', {}, 'fm');
  const w = world([c, sv, g1, g2, free, freeM, fg]);
  run(w, 1.234);
  const s = w.belt.get('c'), i = 60, th = 2 * s * i / 100, r = id => w.rt.get(id).mov;
  ok(near(s, w.t * 3000 / 60 * Math.PI * 100 / 60, 1e-6), `servo 3000 rpm / (5·4·3) = 50 rpm → belt ${s.toFixed(3)} mm`);
  ok(angSame(r('sv').shaft.rotation.x, th) && angSame(r('sv').gbShaft.rotation.x, th / 5) && angSame(r('g1').shaft.rotation.x, th / 20) && angSame(r('g2').shaft.rotation.x, th / 60), `shafts: motor 2·s·i/drum, servo gearbox ÷5, helical ÷20, planetary ÷60 = the drum angle 2s/D (${(th / 60).toFixed(4)} rad)`);
  ok(r('fs').shaft.rotation.x === 0 && r('fs').gbShaft.rotation.x === 0 && r('fm').shaft.rotation.x === 0 && r('fg').shaft.rotation.x === 0, 'free servo, free motor and its gearbox stay at 0');
  // dir -1: the shaft turns the other way, the belt travel is still positive
  const cn = mk('conveyor', 'cn', { L: 6000, run: 1, drive: 'motor', drum: 100, dir: -1 }), wn = world([cn, ...chain('cn')]); run(wn, 1);
  ok(near(wn.belt.get('cn'), V, 0.01) && angSame(wn.rt.get('m').mov.shaft.rotation.x, -2 * wn.belt.get('cn') * 20 / 100), 'dir −1: belt travel positive, the motor turns the other way');
  // Reset: angles and belt back to 0
  w.resetSim(); w.pose();
  ok(!w.belt.get('c') && r('sv').shaft.rotation.x === 0 && r('sv').gbShaft.rotation.x === 0 && r('g1').shaft.rotation.x === 0 && r('g2').shaft.rotation.x === 0, 'Reset: belt and every shaft angle back to 0');
  ok(w.drvNow(c).motorRpm === 3000 * (+c.p.run ? 1 : 0) || w.drvNow(c).motorRpm === 0, 'drvNow after Reset is finite');
  // drvNow at t 0 for axes is 0
  const L = mk('linear', 'L', { drive: 'motor', mode: 'recip' }), wl = world([L, mk('motor', 'm', {}, 'L')]);
  ok(wl.drvNow(L).motorRpm === 0, 'drvNow of an axis at t 0: 0');
  // the world matrix of every item is unchanged by a run (only the shaft groups turn)
  const before = new Map([...w.rt].map(([id, x]) => { x.g.updateMatrixWorld(true); return [id, x.g.matrixWorld.elements.slice()]; }));
  run(w, 2); w.root.updateMatrixWorld(true);
  const moved = [...w.rt].filter(([id, x]) => x.it.type !== 'product' && x.g.matrixWorld.elements.some((v, k) => Math.abs(v - before.get(id)[k]) > 1e-9)).map(([id]) => id);
  ok(!moved.length, 'a run moves no item (motor, gearbox, servo, conveyor): only their shaft groups turn · ' + moved.join(','));
}
{
  // a ratio edit between runs (and before a run: t 0 reads the chain afresh, no stale cache)
  const c = mk('conveyor', 'c', { L: 6000, run: 1, drive: 'motor', drum: 100 }), parts = chain('c', 20), w = world([c, ...parts]);
  ok(near(w.ep(c).v, V, 1e-9), 'ratio 20: 376.99 mm/s');
  parts[1].p.ratio = 40;
  ok(near(w.ep(c).v, V / 2, 1e-9), `ratio edited to 40 (no rebuild, t 0): ${w.ep(c).v} mm/s at once`);
  run(w, 2);
  ok(near(w.belt.get('c'), V, 0.01), 'run 2 s at ratio 40: travel = v·2/2');
  w.resetSim(); parts[1].p.ratio = 10; w.rebuild(); run(w, 1);
  ok(near(w.belt.get('c'), 2 * V, 0.02), 'Reset, ratio 10, run 1 s: travel 2·376.99');
  // in a run (engine only; the app refuses edits in a run): the chain read at the run's first step is kept for the run
  // (round 9 fix 1, F5: nothing is recomputed or allocated per step); a rebuild (as every edit makes) reads the new ratio
  const s1 = w.belt.get('c'); parts[1].p.ratio = 20; run(w, 1);
  ok(near(w.belt.get('c') - s1, 2 * V, 0.02), 'ratio edited in an engine run with no rebuild: the run keeps the chain it read (ratio 10: 2·376.99 mm in 1 s)');
  const s2 = w.belt.get('c'); w.rebuild(); run(w, 1);
  ok(near(w.belt.get('c') - s2, V, 0.02), 'after a rebuild the new ratio 20 counts (376.99 mm in 1 s)');
  // the motor switched to a stepper between runs
  w.resetSim(); Object.assign(parts[0].p, { kind: 'step', st: '23L', ms: 8, fp: 8 }); parts[1].p.ratio = 1.5; w.rebuild(); run(w, 1);
  ok(near(w.belt.get('c'), 200 * Math.PI * 100 / 60, 0.02), `motor kind switched to a stepper (300 rpm) / 1.5 → 200 rpm on the drum (${w.belt.get('c').toFixed(3)} mm in 1 s)`);
}
{
  // no NaN anywhere on a mixed line over 60 s
  const items = [
    mk('conveyor', 'c1', { L: 2000, run: 1, drive: 'motor', drum: 80, feed: 1.2, end: 'remove' }), mk('motor', 'm1', { P: 0.37, poles: 6, vfd: 1, fo: 70 }, 'c1'), mk('gearbox', 'g1', { kind: 'worm', ratio: 10 }, 'm1'), mk('gearbox', 'g1b', { kind: 'bevel', ratio: 5 }, 'g1'),
    mk('linear', 'L', { drive: 'motor', lead: 20, mode: 'recip' }), mk('gearbox', 'gl', { kind: 'pl', ratio: 3 }, 'L'), mk('motor', 'ml', { kind: 'step', st: '17L', ms: 16, fp: 30 }, 'gl'),
    mk('rotary', 'R', { drive: 'motor', itab: 30, mode: 'osc', A: 0, B: 90 }), mk('servo', 'sR', { F: 130, gb: 'pl', ratio: 50, rpm: 2000 }, 'R'),
  ];
  const w = world(items); run(w, 60);
  const bad = [];
  for (const [id, r] of w.rt) { r.g.updateMatrixWorld(true); if (r.g.matrixWorld.elements.some(v => !Number.isFinite(v))) bad.push(id); if (r.mov.shaft && !Number.isFinite(r.mov.shaft.rotation.x)) bad.push(id + ' shaft'); }
  for (const E of items.filter(i => ['conveyor', 'linear', 'rotary'].includes(i.type))) { const n = w.drvNow(E); if (!n || !Number.isFinite(n.motorRpm) || !Number.isFinite(n.outRpm)) bad.push(E.id + ' drvNow'); }
  ok(!bad.length && w.events.length > 5, `a mixed motor-driven line over 60 s: no NaN in poses, shafts or drvNow (${w.events.length} events) · ` + bad.join(','));
}
