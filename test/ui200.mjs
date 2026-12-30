// Agent C (tester), round 9: performance and steadiness (spec section 11 ui200, priorities "low GPU, smooth").
// - A line of 6 motor-driven conveyors (AC DOL / VFD / stepper / servo, mixed chains with 2–3 gearboxes each, both
//   tree directions), feeders and transfers, 2 axes and a table driven by motors, a PLC and an IPC: 60 s and 600 s
//   simulated within the ui95 budget; no NaN in poses, shafts, equipment, drive / io / ports reports.
// - The same line with Drive 'set' at the same speeds gives the same events (the motor only sets the speed), and the
//   motor-driven one costs at most about twice the wall time.
// - The shared M() materials, the meshes of the scene and the drive cache do not grow in a run (no per-step
//   allocation of models or materials).
import * as THREE from 'three';
import { simPage } from './lib/sim-page.mjs';
import { World } from '../src/simulation/world.js';
import { newItem } from '../src/equipment/catalog.js';
import { matCount } from '../src/equipment/parts.js';

const P = await simPage(), { ok, sim, d, w, S, A } = P;
const J = x => JSON.stringify(x);
const finite = x => JSON.stringify(x, (k, v) => typeof v === 'number' && !Number.isFinite(v) ? '__BAD__' : v).indexOf('__BAD__') < 0;

// chains: [motor preset, motor params, [gearbox presets and params…], tree direction]
const CHAINS = [
  ['acm075', {}, [['gbPl50', { ratio: 20 }], ['gbHel20', { ratio: 2 }]], 'down'],
  ['acm22vfd', { fo: 40 }, [['gbWorm30', {}], ['gbPl10', { ratio: 3 }]], 'down'],
  ['step23', { fp: 20 }, [['gbPl10', { ratio: 5 }], ['gbHel20', { ratio: 2.5 }]], 'up'],
  ['servoGb', { rpm: 2400 }, [['gbPl10', { ratio: 4 }], ['gbBev20', { ratio: 6 }]], 'down'],
  ['acm037f', { poles: 6 }, [['gbHel20', { ratio: 7.5 }], ['gbPl10', { ratio: 3 }], ['gbWorm30', { ratio: 5 }]], 'down'],
  ['step34', { fp: 12 }, [['gbPl10', { ratio: 3 }], ['gbPl10', { ratio: 4 }], ['gbHel20', { ratio: 2 }]], 'up'],
];
function build(motor) {
  sim.app.new({ title: motor ? 'r9 busy motors' : 'r9 busy set' });
  const convs = [];
  for (let k = 0; k < 6; k++) {
    const c = sim.line.add({ preset: 'conv', pos: [0, k * 900, 0], params: { L: 2400, feed: 1.1, end: 'remove', ngEvery: 4, drive: 'motor' } });
    convs.push(c);
    const [mp, mpar, gears, dir] = CHAINS[k];
    if (dir === 'down') { let h = sim.line.add({ preset: mp, on: c.id, params: mpar }); for (const [gp, gpar] of gears) h = sim.line.add({ preset: gp, on: h.id, params: gpar }); }
    else { let h = c; for (const [gp, gpar] of gears) h = sim.line.add({ preset: gp, on: h.id, params: gpar }); sim.line.add({ preset: mp, on: h.id, params: mpar }); }
    sim.line.add({ preset: 'eye', on: c.id, pos: [300, 0, 0] });
  }
  const L1 = sim.line.add({ type: 'linear', pos: [-3000, 0, 0], params: { drive: 'motor', lead: 20, mode: 'recip', A: -250, B: 250, dA: 0.3, dB: 0.3 } });
  sim.line.add({ preset: 'step23', on: L1.id });
  const L2 = sim.line.add({ type: 'linear', pos: [-3000, 1500, 0], params: { drive: 'motor', lead: 5, mode: 'recip', orient: 'v', L: 600, A: -100, B: 100 } });
  sim.line.add({ preset: 'gbPl10', on: sim.line.add({ preset: 'step17', on: L2.id }).id, params: { ratio: 3 } });
  const R = sim.line.add({ type: 'rotary', pos: [-3000, 3500, 0], params: { drive: 'motor', itab: 10, mode: 'index', step: 45, dwell: 0.4 } });
  sim.line.add({ preset: 'gbPl50', on: sim.line.add({ preset: 'servo750', on: R.id, params: { rpm: 3000 } }).id });
  sim.line.add({ preset: 'plcCx', pos: [3000, -1000, 0] }); sim.line.add({ preset: 'ipcVis', pos: [3600, -1000, 0] });
  sim.line.add({ preset: 'cam', on: convs[0].id, pos: [-300, 0, 480], params: { trig: 'logic' } });
  // the speeds the motors give
  const v = convs.map(c => sim.line.get(c.id).drive.speed), ax = [L1, L2].map(a => sim.line.get(a.id).drive.speed), wr = sim.line.get(R.id).drive.speed;
  if (!motor) {
    // the same line with Drive 'set' at the motors' speeds (exact numbers from the engine, not the rounded API)
    for (const [i, c] of convs.entries()) sim.line.update(c.id, { params: { drive: 'set', v: A.world.ep(S.doc.items.find(x => x.id === c.id)).v } });
    void v;
  }
  return { convs, L1, L2, R, v, ax, wr };
}
const runLine = motor => {
  const b = build(motor), effs = b.convs.map(c => A.world.ep(S.doc.items.find(x => x.id === c.id)).v);
  if (!motor) {
    // the set line keeps the motors attached (idle) and has the same axes / table by motor: only the conveyors differ
  }
  // ids differ between the two documents: name each by its place in the document (a fed product by its conveyor's)
  const idx = new Map(S.doc.items.map((it, k) => [it.id, 'i' + k])), nm = id => id == null ? '' : idx.get(id) || String(id).replace(/^([^-]+)-/, (m, c) => (idx.get(c) || c) + '-');
  let t0 = Date.now(); sim.run.advance(60); const t60 = Date.now() - t0;
  const ev60 = sim.run.events().map(e => `${e.kind}:${nm(e.id)}:${nm(e.product)}:${nm(e.from)}>${nm(e.to)}@${e.t}`).join(' ');
  t0 = Date.now(); sim.run.advance(540); const t600 = Date.now() - t0;
  return { b, effs, t60, t600, ev60 };
};

const mats0 = new Set(); A.world.root.traverse(o => { if (o.material) mats0.add(o.material); });
const M = runLine(true);
{
  const { b, t60, t600 } = M;
  ok(b.convs.every((c, k) => sim.line.get(c.id).drive.status === 'ok') && b.v.every(x => x > 0), 'the 6 mixed chains (both tree directions, servo built-in gearbox, 2–3 gearboxes) are ok · speeds ' + b.v.join(', '));
  ok(t60 < 30000 && t600 < 240000, `6 motor-driven conveyors (16 gearboxes), 2 axes and a table by motor, a PLC and an IPC: 60 s in ${t60} ms, 600 s in ${t600} ms more (ui95 budget 30 s / 240 s)`);
  const st = sim.run.stats();
  ok(st.fed > 100 && st.inLine < 120, `fed ${st.fed}, in the line ${st.inLine}, events ${st.events}`);
  const e = sim.run.equipment();
  ok(finite(e) && e.motors.length === 9 && e.gearboxes.length === 16 && e.motors.filter(m => m.drives).length === 9, `run.equipment() after 600 s: no NaN; 9 motors and 16 gearboxes listed, each with what it drives · motors ${e.motors.length} gearboxes ${e.gearboxes.length}`);
  const conveyorsOn = e.motors.filter(m => b.convs.some(c => c.id === m.drives));
  ok(conveyorsOn.every(m => m.running && m.rpm > 0), 'every conveyor motor is running at 600 s');
  const bad = [];
  for (const it of S.doc.items) { const g = sim.line.get(it.id); if (!finite(g)) bad.push(it.id + ' ' + it.type); }
  for (const p of sim.run.poses()) if (![...p.pos, ...p.rot].every(Number.isFinite)) bad.push('pose ' + p.id);
  for (const r of A.world.rt.values()) { if (r.mov.shaft && !Number.isFinite(r.mov.shaft.rotation.x)) bad.push('shaft ' + r.it.id); if (r.mov.gbShaft && !Number.isFinite(r.mov.gbShaft.rotation.x)) bad.push('gbShaft ' + r.it.id); }
  ok(!bad.length, 'no NaN in any get (drive / io / ports), pose or shaft angle after 600 s · ' + bad.slice(0, 5).join(', '));
  const turning = [...A.world.rt.values()].filter(r => ['motor', 'gearbox', 'servo'].includes(r.it.type) && r.mov.shaft && r.mov.shaft.rotation.x !== 0).length;
  ok(turning === 25, `the shafts of every driving part turn (${turning} of 25)`);
  // materials and meshes do not grow in a run
  const mats = new Set(), meshes = []; A.world.root.traverse(o => { if (o.material) mats.add(o.material); if (o.isMesh) meshes.push(o); });
  const nonProduct = meshes.filter(o => { let x = o; while (x && !x.userData.root) x = x.parent; const it = x && S.doc.items.find(i => i.id === x.userData.root); return it && it.type !== 'product'; }).length;
  sim.run.advance(30);
  const mats2 = new Set(), meshes2 = []; A.world.root.traverse(o => { if (o.material) mats2.add(o.material); if (o.isMesh) meshes2.push(o); });
  const nonProduct2 = meshes2.filter(o => { let x = o; while (x && !x.userData.root) x = x.parent; const it = x && S.doc.items.find(i => i.id === x.userData.root); return it && it.type !== 'product'; }).length;
  ok(nonProduct2 === nonProduct, `30 s more: the equipment's meshes stay (${nonProduct} → ${nonProduct2})`);
  ok([...mats2].filter(m => !mats.has(m)).length <= 2, `no new materials for the equipment in a run (new: ${[...mats2].filter(m => !mats.has(m)).length}, products may bring their colour)`);
  ok(A.world.dc.size <= 9, `the drive cache holds at most one entry per driven equipment (${A.world.dc.size})`);
  sim.run.reset();
}
// the same line with Drive 'set' conveyors at the motors' exact speeds: the same events (feed, transfers, sensors)
const Sset = runLine(false);
ok(Sset.ev60 === M.ev60 && M.ev60.length > 100, `the conveyors set to the motors' exact speeds give the same 60 s of events as the motor-driven ones (${M.ev60.split(' ').length} events)`);
ok(M.t600 < 2 * Sset.t600 + 3000, `the motor-driven line costs at most about twice the wall time of the Drive set line (${M.t600} vs ${Sset.t600} ms for 540 s)`);
sim.run.reset();

// ======== engine: M() materials and per-step allocations
{
  const mk = (type, id, p = {}, parent = null) => { const it = newItem(type, { p }); it.id = id; it.name = id; if (parent) it.parent = { id: parent, mount: 'body' }; return it; };
  const items = [mk('conveyor', 'c', { L: 3000, drive: 'motor', feed: 1, end: 'remove' }), mk('motor', 'm', { kind: 'step', fp: 20 }, 'c'), mk('gearbox', 'g', { kind: 'worm', ratio: 10 }, 'm'), mk('gearbox', 'g2', { kind: 'bevel', ratio: 5 }, 'g'),
    mk('rotary', 'R', { drive: 'motor', itab: 5, mode: 'cont' }), mk('servo', 's', { gb: 'pl', ratio: 20 }, 'R'), mk('plc', 'p'), mk('ipc', 'i', { kind: 'panel' })];
  const wd = new World(new THREE.Scene()); wd.doc = { items, logic: [], mates: [] }; wd.rebuild();
  // a first run makes the fed products' materials (as with Drive set); after it nothing new
  for (let k = 0; k < 600; k++) wd.step(1 / 60);
  wd.doc.items = wd.doc.items.filter(i => !i.spawned); wd.resetSim(); wd.rebuild();
  const n0 = matCount(); let objs0 = 0; wd.root.traverse(() => objs0++);
  for (let k = 0; k < 600; k++) wd.step(1 / 60);
  const n1 = matCount(); let objs1 = 0, prods = 0; wd.root.traverse(o => { objs1++; }); for (const it of wd.doc.items) if (it.type === 'product') { wd.rt.get(it.id).g.traverse(() => prods++); }
  wd.rebuild(); const n2 = matCount();
  ok(n1 === n0 && n2 === n0, `engine: M() makes no new shared material in a second 10 s run (after Reset) or a rebuild (${n0} → ${n1} → ${n2})`);
  ok(objs1 - prods === objs0, `engine: the scene graph grows only by the products fed (${objs0} → ${objs1} with ${prods} product objects)`);
  // the effective params are memoised for the run (round 9 fix 1, F5: a run allocates nothing for drives after its
  // first step; edits are refused in a run): the same object step after step, a fresh one after a rebuild or Reset
  const c = items[0], a = wd.ep(c), b2 = wd.ep(c); wd.step(1 / 60); const c3 = wd.ep(c); wd.rebuild(); const c4 = wd.ep(c);
  ok(a === b2 && c3 === a && c4 !== a && c4.v === a.v, 'engine: ep() is the same object within a run (memoised), recomputed after a rebuild');
}
P.end();
