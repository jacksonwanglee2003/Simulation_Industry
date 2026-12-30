// Agent C (tester), round 9 verify pass of fix 1 (1826d0b) in the built page (window.sim, Properties, keys):
// - Re-seat (F1 / R9-1): every edit that changes a part's size or the drive point (gearbox ratio across stages, kind,
//   F, a, sz; motor kind, P, poles, mounting, NEMA size; servo flange, built-in gearbox; conveyor drum, dir, L, W, H;
//   linear axis L, W, Hb, orientation; rotary table D, H) keeps a seated chain seated: every in / out pair and the
//   output on the drive point coincide in world (1e-3 mm, axis dot > 0.999999); the local poses equal those of the
//   same chain built afresh with the new params, and so do the speeds (re-seat changes no speed); one Undo puts params
//   and every pose back exactly, Redo redoes exactly; no NaN. The same through Properties.
// - Hand placements (snap: false, a pos given, a link moved by hand, a root attached by hand) are kept.
// - Chains of 3 gearboxes built from the motor and from the equipment end (F2), a free chain built gearbox first.
// - Duplicates (Ctrl+D and sim.line.duplicate) of chain parts stand free (F3) and the chain they left keeps going;
//   a duplicated conveyor carries a seated chain; edits of the copies.
// - Save / open after re-seat; edits during a run are refused (API, Properties, Undo, Ctrl+D, attach, detach);
//   run.equipment motor / gearbox rpm 0 before a run and after Reset for conveyors, axes and tables (R9-2); the drive
//   cache is the same object through a run (F5) and an edit after Reset is used.
// - Things the earlier tests did not try: removing the middle gearbox, detaching a link, a duplicated / detached
//   downstream sub-chain edited, worm and bevel outputs on a vertical axis (also turned, and orientation edits).
import * as THREE from 'three';
import { simPage } from './lib/sim-page.mjs';
import * as G from '../src/equipment/drive-geo.js';

const P = await simPage(), { ok, sim, d, w, S, A } = P;
const $ = s => d.querySelector(s);
const J = x => JSON.stringify(x), D2R = Math.PI / 180;
const toasts = []; new w.MutationObserver(() => { const t = d.getElementById('toast'); if (t && t.textContent) toasts.push(t.textContent); }).observe(d.getElementById('toast'), { childList: true, characterData: true, subtree: true });
const select = async id => { S.tab = 'prop'; sim.app.select(id); await P.sleep(15); };
const setF = async (k, v) => { const el = $(`#pane [data-k="${k}"]`); if (!el) return false; el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); await P.sleep(15); return true; };
const item = id => S.doc.items.find(i => i.id === id);
const portW = (id, q) => { const g = A.world.rt.get(id).g; g.updateMatrixWorld(true); return g.matrixWorld.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(...q.pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...q.rot.map(a => a * D2R), 'ZYX')), new THREE.Vector3(1, 1, 1))); };
const pos = m => new THREE.Vector3().setFromMatrixPosition(m), xax = m => new THREE.Vector3().setFromMatrixColumn(m, 0).normalize();
const same = (a, b) => pos(a).distanceTo(pos(b)) <= 1e-3 && xax(a).dot(xax(b)) > 0.999999;
const gap = (a, b) => pos(a).distanceTo(pos(b)).toFixed(3);
const IN = id => portW(id, G.ports(item(id)).in), OUT = id => portW(id, G.ports(item(id)).out), DP = id => portW(id, G.drivePoint(item(id)));
const bad = x => JSON.stringify(x, (k, v) => typeof v === 'number' && !Number.isFinite(v) ? '§BAD§' : v).includes('§BAD§');
const snap = () => J(S.doc.items.map(i => [i.id, i.parent, i.pos, i.rot, i.p]));
const err = fn => { try { fn(); return null; } catch (e) { return e; } };
// what is wrong with the chain under root (by its direction), and with its output on E's drive point (E given)
function chainBad(rootId, Eid = null) {
  const its = S.doc.items, root = item(rootId), path = G.drivePath(its, root), out = [];
  if (!path) return ['branch'];
  const down = G.isMotorPart(root);
  for (let k = 1; k < path.length; k++) {
    const c = path[k], up = path[k - 1];
    if (G.isGearPart(c) && (G.isMotorPart(up) || down)) { if (!same(IN(c.id), OUT(up.id))) out.push(`${c.name} in ${gap(IN(c.id), OUT(up.id))} off ${up.name} out`); }
    else if (G.isGearPart(up)) { if (!same(OUT(c.id), IN(up.id))) out.push(`${c.name} out ${gap(OUT(c.id), IN(up.id))} off ${up.name} in`); }
  }
  if (Eid) { const D = down ? path[path.length - 1] : root; if (!same(OUT(D.id), DP(Eid))) out.push(`output ${gap(OUT(D.id), DP(Eid))} off the drive point`); }
  return out;
}
const eBad = Eid => { const k = G.kids(S.doc.items, Eid); return k.length !== 1 ? [`${k.length} drive children`] : chainBad(k[0].id, Eid); };
const SPD = ['status', 'motorRpm', 'ratio', 'efficiency', 'outRpm', 'motorTorque', 'outTorque', 'speed', 'unit', 'warnings'];
const spd = id => { const dr = sim.line.get(id).drive; return dr ? J(SPD.map(k => dr[k])) : 'null'; };
const finiteDoc = () => S.doc.items.every(i => !bad([i.pos, i.rot, i.p]));
// a line: equipment (preset or type, params) and a chain added each on the one before (the first on the equipment)
function build(eq, parts, at = [0, 0, 0]) {
  const E = sim.line.add({ ...(eq.preset ? { preset: eq.preset } : { type: eq.type }), pos: at, rot: eq.rot || [0, 0, 0], params: { drive: 'motor', ...eq.p } });
  const ids = []; let on = E.id;
  for (const [pr, p] of parts) { const x = sim.line.add({ preset: pr, on, ...(p ? { params: p } : {}) }); ids.push(x.id); on = x.id; }
  return { E: E.id, ids };
}
const localSame = (a, b) => G.samePose(a, b);

// ======== re-seat for every kind of edit (sim.line.update), Undo / Redo, against a chain built afresh
{
  const CONV = { preset: 'conv', p: {} }, LIN = { type: 'linear', p: { lead: 10 } }, ROT = { type: 'rotary', p: { itab: 4 } };
  const AG = [['acm075'], ['gbPl10']], SG = [['servo400'], ['gbPl10']], STG = [['step23'], ['gbPl10']];
  const CASES = [
    ['gearbox ratio 10 → 50 (planetary 1 → 2 stages)', CONV, AG, 1, { ratio: 50 }],
    ['gearbox ratio 10 → 120 (1 → 3 stages)', CONV, AG, 1, { ratio: 120 }],
    ['gearbox ratio 10 → 9 (same stages)', CONV, AG, 1, { ratio: 9 }],
    ['gearbox kind planetary → worm', CONV, AG, 1, { kind: 'worm' }],
    ['gearbox kind planetary → bevel', CONV, AG, 1, { kind: 'bevel' }],
    ['gearbox kind planetary → helical', CONV, AG, 1, { kind: 'helical' }],
    ['planetary F 60 → 142', CONV, AG, 1, { F: 142 }],
    ['worm a 50 → 110 (kind in the same patch)', CONV, AG, 1, { kind: 'worm', a: 110 }],
    ['helical size 2 → 5 (kind in the same patch)', CONV, AG, 1, { kind: 'helical', sz: 5 }],
    ['bevel size 2 → 1, ratio 60 (one patch)', CONV, AG, 1, { kind: 'bevel', sz: 1, ratio: 60 }],
    ['motor P 0.75 → 2.2 kW (frame 80 → 100L)', CONV, AG, 0, { P: 2.2 }],
    ['motor P 0.75 → 5.5 kW (frame 132S)', CONV, AG, 0, { P: 5.5 }],
    ['motor poles 4 → 6 (frame 80 → 90S)', CONV, AG, 0, { poles: 6 }],
    ['motor mounting B3 → B5', CONV, AG, 0, { mnt: 'B5' }],
    ['motor mounting B3 → B14', CONV, AG, 0, { mnt: 'B14' }],
    ['motor kind AC → stepper', CONV, AG, 0, { kind: 'step' }],
    ['motor AC → stepper 34L (one patch)', CONV, AG, 0, { kind: 'step', st: '34L' }],
    ['stepper NEMA 23L → 17S', CONV, STG, 0, { st: '17S' }],
    ['stepper NEMA 23L → 34L', LIN, STG, 0, { st: '34L' }],
    ['stepper → AC 1.1 kW B14 (one patch)', ROT, STG, 0, { kind: 'ac', P: 1.1, mnt: 'B14' }],
    ['servo flange 60 → 130', CONV, SG, 0, { F: 130 }],
    ['servo built-in gearbox none → planetary', CONV, SG, 0, { gb: 'pl' }],
    ['servo built-in gearbox planetary 20:1 (one patch)', ROT, SG, 0, { gb: 'pl', ratio: 20 }],
    ['conveyor drum 100 → 200', CONV, AG, -1, { drum: 200 }],
    ['conveyor drum 100 → 30', CONV, AG, -1, { drum: 30 }],
    ['conveyor dir 1 → −1', CONV, AG, -1, { dir: -1 }],
    ['conveyor L 1500 → 4000', CONV, AG, -1, { L: 4000 }],
    ['conveyor W 300 → 800', CONV, AG, -1, { W: 800 }],
    ['conveyor H 750 → 400', CONV, AG, -1, { H: 400 }],
    ['linear axis L 800 → 1500', LIN, STG, -1, { L: 1500 }],
    ['linear axis W 100 → 160', LIN, STG, -1, { W: 160 }],
    ['linear axis Hb 70 → 150', LIN, STG, -1, { Hb: 150 }],
    ['linear axis orientation horizontal → vertical', LIN, STG, -1, { orient: 'v' }],
    ['linear axis vertical → horizontal', { type: 'linear', p: { lead: 10, orient: 'v' } }, STG, -1, { orient: 'h' }],
    ['rotary table D 500 → 900', ROT, AG, -1, { D: 900 }],
    ['rotary table H 180 → 320', ROT, AG, -1, { H: 320 }],
  ];
  const fails = { seat: [], undo: [], redo: [], fresh: [], speed: [], nan: [] };
  for (const [n, eq, parts, t, patch] of CASES) {
    sim.app.new({ title: 'r9v ' + n });
    const L = build(eq, parts, [100, -200, 0]);
    const pre = eBad(L.E);
    if (pre.length) { fails.seat.push(`${n}: not seated before the edit: ${pre.join(', ')}`); continue; }
    const before = snap(), s0 = spd(L.E), id = t < 0 ? L.E : L.ids[t];
    const e = err(() => sim.line.update(id, { params: patch }));
    if (e) { fails.seat.push(`${n}: ${e.message}`); continue; }
    const after = snap(), s1 = spd(L.E), b = eBad(L.E);
    if (b.length) fails.seat.push(`${n}: ${b.join(', ')}`);
    if (!finiteDoc() || bad(sim.line.get(L.E).drive)) fails.nan.push(n);
    sim.app.undo(); if (snap() !== before || spd(L.E) !== s0) fails.undo.push(n);
    sim.app.redo(); if (snap() !== after || eBad(L.E).length) fails.redo.push(n);
    // the same chain built afresh with the new params: the same local poses and the same speeds
    const poses = [L.E, ...L.ids].map(x => ({ pos: item(x).pos, rot: item(x).rot }));
    sim.app.new({ title: 'r9v ref' });
    const eq2 = t < 0 ? { ...eq, p: { ...eq.p, ...patch } } : eq, parts2 = parts.map(([pr, p], k) => [pr, k === t ? { ...(p || {}), ...patch } : p]);
    const R = build(eq2, parts2, [100, -200, 0]);
    const diff = R.ids.map((x, k) => localSame({ pos: item(x).pos, rot: item(x).rot }, poses[k + 1]) ? null : `${item(x).name} ${J(item(x).pos)} vs ${J(poses[k + 1].pos)}`).filter(Boolean);
    if (diff.length) fails.fresh.push(`${n}: ${diff.join(', ')}`);
    if (spd(R.E) !== s1) fails.speed.push(`${n}: ${s1} vs fresh ${spd(R.E)}`);
  }
  ok(!fails.seat.length, `${CASES.length} edits that change a size or the drive point (sim.line.update): the chain stays seated, every shaft on the next and the output on the drive point (1e-3 mm, dot > 0.999999) · ` + fails.seat.join(' | '));
  ok(!fails.fresh.length, 'after each edit the local poses of every link equal those of the same chain built afresh with the new params · ' + fails.fresh.join(' | '));
  ok(!fails.speed.length, 'after each edit the speeds, ratio, torques and warnings equal the fresh chain\'s (re-seat changes no speed) · ' + fails.speed.join(' | '));
  ok(!fails.undo.length, 'one Undo after each edit puts the params and every pose back exactly (and the speeds) · ' + fails.undo.join(' | '));
  ok(!fails.redo.length, 'Redo redoes each edit exactly (params and poses), seated · ' + fails.redo.join(' | '));
  ok(!fails.nan.length, 'no NaN in any pose, param or drive report after the edits · ' + fails.nan.join(' | '));
}

// ======== edits that change only geometry leave every speed as it was
{
  sim.app.new({ title: 'r9v speeds' });
  const L = build({ preset: 'conv', p: {} }, [['acm075'], ['gbPl50', { ratio: 20 }]]);
  const s0 = spd(L.E), bd = [];
  for (const [id, p] of [[L.ids[0], { mnt: 'B14' }], [L.ids[0], { mnt: 'B5' }], [L.E, { W: 700 }], [L.E, { H: 500 }], [L.E, { L: 2500 }], [L.E, { dir: -1 }], [L.ids[1], { F: 142 }]]) {
    sim.line.update(id, { params: p });
    if (spd(L.E) !== s0) bd.push(J(p) + ' ' + spd(L.E));
    if (eBad(L.E).length) bd.push(J(p) + ' ' + eBad(L.E).join(','));
  }
  ok(!bd.length && JSON.parse(s0)[7] === 376.991, 'mounting B14 / B5, conveyor W / H / L / dir, planetary F 142 in a row: speeds unchanged (376.991 mm/s), still seated · ' + bd.join(' | '));
  sim.run.advance(2);
  ok(Math.abs(A.world.belt.get(L.E) - 2 * 376.99111843) < 0.01, 'and the belt runs 754 mm in 2 s');
  sim.run.reset();
}

// ======== the same through Properties: seated, one Undo step, Redo
{
  sim.app.new({ title: 'r9v props' });
  const L = build({ preset: 'conv', p: {} }, [['acm075'], ['gbPl10'], ['gbHel20']]);
  const steps = [[L.ids[1], 'p.ratio', '120'], [L.ids[1], 'p.kind', 'worm'], [L.ids[2], 'p.kind', 'bevel'], [L.ids[0], 'p.P', '3'], [L.ids[0], 'p.mnt', 'B14'], [L.ids[0], 'p.kind', 'step'], [L.E, 'p.drum', '160'], [L.E, 'p.dir', '-1'], [L.E, 'p.H', '600']];
  const bd = [], un = [];
  for (const [id, k, v] of steps) {
    await select(id); const before = snap();
    if (!await setF(k, v)) { bd.push(`${k} field missing`); continue; }
    const after = snap();
    if (after === before) bd.push(`${k} ${v}: nothing changed`);
    const b = eBad(L.E); if (b.length) bd.push(`${k} ${v}: ${b.join(', ')}`);
    sim.app.undo(); if (snap() !== before) un.push(`${k} undo`);
    sim.app.redo(); if (snap() !== after) un.push(`${k} redo`);
  }
  ok(!bd.length, 'Properties edits in a row (gearbox ratio 120, kind worm, the last gearbox bevel, motor 3 kW, B14, stepper, drum 160, dir −1, H 600) on a 2-gearbox chain: seated after each · ' + bd.join(' | '));
  ok(!un.length, 'each Properties edit is one Undo step (params and poses back exactly) and Redo redoes it · ' + un.join(' | '));
  // linear axis orientation and servo gearbox in Properties
  const X = build({ type: 'linear', p: {} }, [['servo400'], ['gbWorm30']], [0, 3000, 0]);
  await select(X.E); await setF('p.orient', 'v');
  const b1 = eBad(X.E);
  await select(X.ids[0]); await setF('p.gb', 'pl');
  const b2 = eBad(X.E);
  ok(!b1.length && !b2.length && item(X.E).p.orient === 'v' && item(X.ids[0]).p.gb === 'pl', 'Properties: linear axis made vertical, then its servo given a built-in gearbox: the servo + worm chain stays seated · ' + [...b1, ...b2].join(' | '));
}

// ======== hand placements are kept
{
  sim.app.new({ title: 'r9v hand' });
  const L = build({ preset: 'conv', p: {} }, [['acm075'], ['gbPl10'], ['gbPl10']]);
  const [m, g1, g2] = L.ids;
  // a third gearbox attached by hand (snap: false) on g2, and one put with a pos on g1's sibling chain? (on g2 with pos)
  const h = sim.line.add({ preset: 'gbHel20', pos: [0, 2000, 0] }); sim.line.attach(h.id, { to: g2, snap: false });
  const hp = J([item(h.id).pos, item(h.id).rot]);
  ok(item(h.id).parent.id === g2 && G.drivePath(S.doc.items, item(m)).length === 4, 'a helical gearbox attached to the last gearbox with snap: false joins the chain (4 links) where it stands');
  sim.line.update(g1, { params: { ratio: 50 } }); sim.line.update(g2, { params: { kind: 'worm' } }); sim.line.update(L.E, { params: { drum: 180 } });
  const hb = !same(IN(g1), OUT(m)) || !same(IN(g2), OUT(g1));
  ok(J([item(h.id).pos, item(h.id).rot]) === hp && !hb, 'edits of g1 (ratio 50), g2 (worm) and the drum: the hand-attached gearbox keeps its pose on g2; the snapped links stay seated');
  // the chain's end is the hand-placed one, so its output is not on the drive point and the motor was not at the seat
  // pose before: the motor (the root) keeps its pose too
  const mp = J([item(m).pos, item(m).rot]);
  sim.line.update(L.E, { params: { H: 900 } });
  ok(J([item(m).pos, item(m).rot]) === mp, 'the root, not at the drive point (its chain ends in a hand-placed part), keeps its pose through a conveyor H edit');
  // a seated link moved by hand stays where it was put (in its parent's frame); the links under it stay seated on it
  sim.line.remove(h.id);
  const g3 = sim.line.add({ preset: 'gbPl10', on: g2 }).id;
  sim.line.move(g2, { by: [0, 0, 15] });
  const g2p = J([item(g2).pos, item(g2).rot]);
  sim.line.update(g1, { params: { ratio: 120 } });
  ok(J([item(g2).pos, item(g2).rot]) === g2p && same(IN(g3), OUT(g2)) && same(IN(g1), OUT(m)), 'a link moved by hand (15 mm up) keeps its pose through an edit of the gearbox before it; the gearbox after it stays seated on it');
  // a root attached by hand to the conveyor (snap: false) with a gearbox attached by hand to it: nothing is seated, so
  // edits of the drum, the ratio and the motor move nothing
  sim.app.new({ title: 'r9v hand root' });
  const C = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { drive: 'motor' } }), mm = sim.line.add({ preset: 'acm075', pos: [300, -900, 0] }), gg = sim.line.add({ preset: 'gbPl10', pos: [900, -900, 0] });
  sim.line.attach(mm.id, { to: C.id, snap: false }); sim.line.attach(gg.id, { to: mm.id, snap: false });
  const hp2 = J([mm.id, gg.id].map(i => [item(i).parent, item(i).pos, item(i).rot]));
  sim.line.update(C.id, { params: { drum: 200 } }); sim.line.update(gg.id, { params: { ratio: 50 } }); sim.line.update(mm.id, { params: { P: 2.2 } });
  ok(J([mm.id, gg.id].map(i => [item(i).parent, item(i).pos, item(i).rot])) === hp2, 'a motor attached by hand to the conveyor and a gearbox attached by hand to it: drum, ratio and motor edits move neither');
  // a gearbox snapped onto that hand-placed motor sits on its shaft, through later edits too
  sim.line.remove(gg.id);
  const g5 = sim.line.add({ preset: 'gbPl10', on: mm.id });
  sim.line.update(C.id, { params: { drum: 120 } }); sim.line.update(g5.id, { params: { ratio: 120 } }); sim.line.update(mm.id, { params: { P: 0.37 } });
  ok(same(IN(g5.id), OUT(mm.id)), 'a gearbox then snapped onto the hand-placed motor sits on its shaft, also after drum, ratio and motor edits');
  // an old-style servo standing on the belt of a Drive 'set' conveyor (spec 5: no snap there, today's behaviour):
  // conveyor edits leave it; a gearbox snapped onto it must not carry it off the belt
  sim.app.new({ title: 'r9v old servo' });
  const C6 = sim.line.add({ preset: 'conv', pos: [0, 0, 0] }), sv = sim.line.add({ preset: 'servo400', on: C6.id, pos: [200, 0, 0] });
  sim.line.update(C6.id, { params: { L: 2500, W: 500 } });
  ok(J([item(sv.id).parent.mount, item(sv.id).pos, item(sv.id).rot]) === J(['belt', [200, 0, 0], [0, 0, 0]]), 'a servo on the belt of a Drive set conveyor keeps its place through conveyor L / W edits');
  sim.line.add({ preset: 'gbPl10', on: sv.id });
  ok(J([item(sv.id).parent.mount, item(sv.id).pos, item(sv.id).rot]) === J(['belt', [200, 0, 0], [0, 0, 0]]), 'R9-6: a gearbox snapped onto that servo leaves the servo where it stands on the belt · servo now ' + J([item(sv.id).parent.mount, item(sv.id).pos, item(sv.id).rot]));
  // a gearbox added with a pos on a motor (no snap) keeps that pos
  const m4 = sim.line.add({ preset: 'acm075', pos: [0, 3000, 0] }), g4 = sim.line.add({ preset: 'gbPl10', on: m4.id, pos: [50, 0, 300] });
  sim.line.update(m4.id, { params: { P: 4 } }); sim.line.update(g4.id, { params: { ratio: 200 } });
  ok(J(item(g4.id).pos) === J([50, 0, 300]) && J(item(g4.id).rot) === J([0, 0, 0]), 'a gearbox added on a motor with a pos keeps it through edits of both');
}

// ======== chains of 3 gearboxes from both ends; a free chain built gearbox first
{
  sim.app.new({ title: 'r9v both ends' });
  // from the motor: E ← motor ← planetary ← worm ← bevel
  const A3 = build({ preset: 'conv', p: { L: 3000 } }, [['acm075'], ['gbPl10'], ['gbWorm30'], ['gbBev20']]);
  ok(!eBad(A3.E).length && sim.line.get(A3.E).drive.status === 'ok' && sim.line.get(A3.E).drive.ratio === 10 * 30 * 20, 'from the motor: conveyor ← motor ← planetary 10 ← worm 30 ← bevel 20: seated, ok, i = 6000 · ' + eBad(A3.E).join(', '));
  // from the equipment end: E ← bevel ← worm ← planetary ← motor (each gearbox put on the one before goes behind it)
  const B3 = build({ preset: 'conv', p: { L: 3000 } }, [['gbBev20'], ['gbWorm30'], ['gbPl10'], ['acm075']], [0, 3000, 0]);
  const dB = sim.line.get(B3.E).drive;
  ok(!eBad(B3.E).length && dB.status === 'ok' && dB.ratio === 6000 && G.isGearPart(G.kids(S.doc.items, B3.E)[0]), 'from the equipment: conveyor ← bevel ← worm ← planetary ← motor (behind, behind, motor): seated, ok, i = 6000 · ' + eBad(B3.E).join(', '));
  ok(Math.abs(dB.speed - sim.line.get(A3.E).drive.speed) < 1e-9 && Math.abs(dB.outTorque - sim.line.get(A3.E).drive.outTorque) < 1e-9, `both build orders give the same speed and torque (${dB.speed} mm/s, ${dB.outTorque} Nm)`);
  // edits in the middle and at the ends of both chains
  const bd = [];
  for (const [L, mid, mot] of [[A3, A3.ids[2], A3.ids[0]], [B3, B3.ids[1], B3.ids[3]]]) {
    for (const [id, p] of [[mid, { kind: 'pl', ratio: 120, F: 90 }], [mid, { kind: 'helical', sz: 4 }], [mot, { kind: 'step', st: '34S' }], [mot, { kind: 'ac', P: 3, mnt: 'B5' }], [L.E, { drum: 250, dir: -1 }]]) {
      const before = snap();
      sim.line.update(id, { params: p });
      const b = eBad(L.E); if (b.length) bd.push(`${item(L.E).name} ${J(p)}: ${b.join(', ')}`);
      if (sim.line.get(L.E).drive.status !== 'ok') bd.push(`${J(p)} status ${sim.line.get(L.E).drive.status}`);
      sim.app.undo(); if (snap() !== before) bd.push(`${J(p)}: Undo not exact`); sim.app.redo();
    }
  }
  ok(!bd.length, 'both chains: the middle gearbox made a 3-stage planetary then a size 4 helical, the motor a NEMA 34 stepper then a 3 kW B5 AC motor, the drum 250 and dir −1: seated and ok after each, each one Undo step · ' + bd.join(' | '));
  ok(Math.abs(sim.line.get(A3.E).drive.speed - sim.line.get(B3.E).drive.speed) < 1e-9, 'after the same edits both chains still give the same speed');
  // a free chain built gearbox first (F2): g1, g2 on g1 (behind), the motor on g2; edits keep it seated
  const f1 = sim.line.add({ preset: 'gbPl10', pos: [0, 7000, 0] }), f2 = sim.line.add({ preset: 'gbHel20', on: f1.id }), f3 = sim.line.add({ preset: 'gbWorm30', on: f2.id }), fm = sim.line.add({ preset: 'step23', on: f3.id });
  const c0 = chainBad(f1.id);
  sim.line.update(f2.id, { params: { sz: 5 } }); sim.line.update(fm.id, { params: { kind: 'ac', P: 0.37 } }); sim.line.update(f1.id, { params: { ratio: 101 } });
  ok(!c0.length && !chainBad(f1.id).length && J(item(f1.id).pos) === J([0, 7000, 0]), 'a free chain built from a gearbox (planetary ← helical ← worm ← stepper, each behind): seated; helical size 5, motor AC 0.37 kW, top planetary 101:1: still seated, the top where it stands · ' + [...c0, ...chainBad(f1.id)].join(', '));
  // then put its top on a table: the whole chain goes to the drive point
  const T = sim.line.add({ type: 'rotary', pos: [3000, 7000, 0], params: { drive: 'motor' } });
  sim.line.attach(f1.id, { to: T.id });
  ok(!eBad(T.id).length && sim.line.get(T.id).drive.status === 'ok', 'that free chain attached to a rotary table by its top: output on the table\'s input, every link seated, ok · ' + eBad(T.id).join(', '));
}

// ======== duplicates
{
  sim.app.new({ title: 'r9v dup' });
  const L = build({ preset: 'conv', p: {} }, [['acm075'], ['gbPl10'], ['gbWorm30'], ['gbBev20']]);
  const [m, g1, g2, g3] = L.ids, s0 = spd(L.E), w0 = J([L.E, ...L.ids].map(i => [item(i).parent, item(i).pos, item(i).rot]));
  // Ctrl+D of the middle gearbox
  const n0 = S.doc.items.length; toasts.length = 0;
  sim.app.select(g2); P.key('d', { ctrlKey: true }); await P.sleep(20);
  const c2 = item(S.sel), c3 = c2 && S.doc.items.find(i => i.parent && i.parent.id === c2.id);
  ok(S.doc.items.length === n0 + 2 && c2 && !c2.parent && c3 && c3.type === 'gearbox' && toasts.some(t => /standing free: attach it to drive something/.test(t)), 'Ctrl+D of the middle gearbox (worm): it and the bevel under it are copied, the copy stands free, the toast says so · ' + toasts.join(' | '));
  ok(J([L.E, ...L.ids].map(i => [item(i).parent, item(i).pos, item(i).rot])) === w0 && spd(L.E) === s0 && !eBad(L.E).length, 'the original chain is untouched: poses, speeds, seated');
  const wp = new THREE.Vector3(); A.world.rt.get(c2.id).g.getWorldPosition(wp); const wo = new THREE.Vector3(); A.world.rt.get(g2).g.getWorldPosition(wo);
  ok(Math.abs(wp.distanceTo(wo) - 200) < 0.01 && same(IN(c3.id), OUT(c2.id)), 'the copy stands 200 mm from the original, its bevel still on its output (relative poses kept)');
  // the copy is a free chain topped by a gearbox whose child was seated downstream: an edit of the copy's size
  sim.line.update(c2.id, { params: { kind: 'pl', ratio: 50 } });
  ok(same(IN(c3.id), OUT(c2.id)), 'R9-4: the copied worm made a 2-stage planetary: the copied bevel stays seated on its output · ' + gap(IN(c3.id), OUT(c2.id)) + ' mm');
  // sim.line.duplicate of the motor (the root on the conveyor): the whole chain copied, standing free, seated
  const cm = sim.line.duplicate(m);
  const cpath = G.drivePath(S.doc.items, item(cm.id));
  ok(!item(cm.id).parent && cpath.length === 4 && !chainBad(cm.id).length && /standing free/.test(toasts[toasts.length - 1]) && sim.line.get(L.E).drive.status === 'ok', 'sim.line.duplicate of the motor: motor + 3 gearboxes copied, standing free, seated among themselves; the conveyor stays ok');
  sim.line.update(cpath[1].id, { params: { ratio: 120 } }); sim.line.update(cm.id, { params: { mnt: 'B14' } });
  ok(!chainBad(cm.id).length, 'edits of the copied chain (its planetary 120:1, its motor B14) keep it seated · ' + chainBad(cm.id).join(', '));
  // duplicate the conveyor: the copy carries a seated chain; editing the copy does not touch the original
  const cc = sim.line.duplicate(L.E);
  ok(!eBad(cc.id).length && spd(cc.id) === s0 && G.drivePath(S.doc.items, G.kids(S.doc.items, cc.id)[0]).length === 4, 'sim.line.duplicate of the conveyor: its copy has the 4-link chain, seated at its drive point, the same speeds');
  sim.line.update(cc.id, { params: { drum: 220 } });
  ok(!eBad(cc.id).length && J([L.E, ...L.ids].map(i => [item(i).parent, item(i).pos, item(i).rot])) === w0, 'the copied conveyor\'s drum 220: its chain re-seated, the original\'s untouched');
  // a gearbox at the drive of a conveyor (chain from the equipment end) duplicated: free
  const B = build({ preset: 'conv', p: {} }, [['gbHel20'], ['gbPl10'], ['acm075']], [0, 4000, 0]);
  const cb = sim.line.duplicate(B.ids[0]);
  ok(!item(cb.id).parent && G.drivePath(S.doc.items, item(cb.id)).length === 3 && !chainBad(cb.id).length && sim.line.get(B.E).drive.status === 'ok', 'sim.line.duplicate of the gearbox at a conveyor\'s drive (chain from the equipment end): the copy and its 2 parts stand free, seated; the conveyor stays ok');
  sim.line.update(cb.id, { params: { sz: 4 } });
  ok(!chainBad(cb.id).length, 'the copy\'s helical made size 4: its chain stays seated · ' + chainBad(cb.id).join(', '));
  // one Undo takes a duplicate away
  const n1 = S.doc.items.length; sim.app.undo();
  ok(S.doc.items.length === n1 && item(cb.id).p.sz === 2, 'one Undo takes the size edit back');
  sim.app.undo();
  ok(S.doc.items.length === n1 - 3 && !item(cb.id) && sim.line.get(B.E).drive.status === 'ok', 'the next Undo takes the 3 copied parts away');
}

// ======== save / open after re-seat
{
  sim.app.new({ title: 'r9v save' });
  const L = build({ preset: 'conv', p: {} }, [['acm075'], ['gbPl10'], ['gbBev20']]);
  const X = build({ type: 'linear', p: { orient: 'v' } }, [['gbWorm30'], ['step23']], [0, 3000, 0]);
  sim.line.update(L.ids[1], { params: { ratio: 120 } }); sim.line.update(L.E, { params: { drum: 150, dir: -1 } }); sim.line.update(X.ids[1], { params: { st: '34L' } });
  const s1 = snap(), sp = [spd(L.E), spd(X.E)];
  const doc = sim.app.getDocument(); sim.app.new({ title: 'x' }); const r = sim.app.loadDocument(doc);
  ok((!r || !r.defaulted || !r.defaulted.length) && snap() === s1 && J([spd(L.E), spd(X.E)]) === J(sp) && !eBad(L.E).length && !eBad(X.E).length, 'save / open after re-seats: the same tree, params, poses and speeds; both chains seated · ' + J(r && r.defaulted));
  sim.run.advance(1);
  ok(Math.abs(A.world.belt.get(L.E) - sim.line.get(L.E).drive.speed) < 0.01 && A.world.rt.get(L.ids[0]).mov.shaft.rotation.x !== 0, 'the reopened line runs at the chain\'s speed and its motor shaft turns');
  sim.run.reset();
}

// ======== edits during a run are refused; rpm 0 before a run and after Reset; the drive cache in a run
{
  sim.app.new({ title: 'r9v run' });
  const L = build({ preset: 'conv', p: {} }, [['acm075'], ['gbPl50', { ratio: 20 }]]);
  const X = build({ type: 'linear', p: {} }, [['step23']], [0, 3000, 0]);
  const T = build({ type: 'rotary', p: { itab: 10 } }, [['servoGb']], [3000, 3000, 0]);
  const zero = () => { const e = sim.run.equipment(); return e.motors.every(m => m.rpm === 0 && m.outRpm === 0 && m.running === false) && e.gearboxes.every(g => g.inRpm === 0 && g.outRpm === 0); };
  const e0 = sim.run.equipment();
  ok(e0.motors.length === 3 && e0.gearboxes.length === 1 && zero(), 'before a run: the 3 motors (conveyor AC, axis stepper, table servo) and the gearbox report 0 rpm, not running · ' + J(e0.motors.map(m => [m.rpm, m.outRpm, m.running])));
  sim.run.advance(1.3);
  const e1 = sim.run.equipment(), mc = e1.motors.find(m => m.drives === L.E);
  ok(mc.rpm === 1440 && mc.outRpm === 72 && mc.running === true && e1.gearboxes[0].inRpm === 1440 && e1.gearboxes[0].outRpm === 72 && e1.motors.some(m => m.drives === X.E && m.rpm > 0) && !bad(e1), 'in the run: conveyor motor 1440 → 72 rpm, gearbox 1440 → 72; the axis stepper turns; no NaN');
  const d1 = A.world.dc.get(L.E); sim.run.advance(0.5);
  ok(d1 && A.world.dc.get(L.E) === d1, 'the conveyor\'s drive chain is the same object through the run (cached: nothing allocated per step)');
  // edits during the run
  const before = snap(), n0 = S.doc.items.length;
  const eu = err(() => sim.line.update(L.ids[1], { params: { ratio: 50 } })), ea = err(() => sim.line.attach(L.ids[1], { to: X.E })), ed = err(() => sim.line.detach(L.ids[1])), ep = err(() => sim.line.duplicate(L.ids[0])), er = err(() => sim.line.remove(L.ids[1]));
  ok([eu, ea, ed, ep, er].every(e => e && e.code === 'RUNNING'), 'during the run sim.line.update / attach / detach / duplicate / remove of chain parts: RUNNING · ' + [eu, ea, ed, ep, er].map(e => e && e.code).join(','));
  await select(L.ids[1]);
  const fld = $('#pane [data-k="p.ratio"]');
  await setF('p.ratio', '50');
  sim.app.select(L.ids[0]); P.key('d', { ctrlKey: true }); await P.sleep(15);
  P.key('z', { ctrlKey: true }); await P.sleep(15);
  const eun = err(() => sim.app.undo());
  ok(fld && fld.disabled && snap() === before && S.doc.items.length === n0 && eun && eun.code === 'RUNNING', 'Properties (field disabled; a change event does nothing), Ctrl+D and Ctrl+Z during the run change nothing; sim.app.undo is RUNNING');
  const v = A.world.belt.get(L.E); sim.run.advance(1);
  ok(Math.abs(A.world.belt.get(L.E) - v - 376.99111843) < 0.01, 'the belt keeps running at 376.99 mm/s after the refused edits');
  sim.run.reset();
  ok(zero() && A.world.dc.size === 0, 'after Reset: every motor and the gearbox 0 rpm, not running; the drive cache empty');
  // an edit after Reset is used in the next run
  sim.line.update(L.ids[1], { params: { ratio: 40 } });
  ok(!eBad(L.E).length, 'the ratio 40 after Reset: seated');
  sim.run.advance(1);
  ok(Math.abs(A.world.belt.get(L.E) - 376.99111843 / 2) < 0.01 && sim.run.equipment().motors.find(m => m.drives === L.E).outRpm === 36, 'the next run uses it: 188.5 mm/s, 36 rpm out');
  sim.run.reset();
}

// ======== removing the middle gearbox; detaching a link
{
  sim.app.new({ title: 'r9v remove' });
  const L = build({ preset: 'conv', p: {} }, [['acm075'], ['gbPl10'], ['gbWorm30'], ['gbBev20']]);
  const [m, g1, g2, g3] = L.ids, before = snap();
  const r = sim.line.remove(g2);
  ok(J(r.removed.sort()) === J([g2, g3].sort()) && sim.line.get(L.E).drive.status === 'ok' && sim.line.get(L.E).drive.ratio === 10, 'removing the middle gearbox removes it and the one on it; the chain motor → planetary drives the conveyor (ok, i 10)');
  const rb = eBad(L.E);
  sim.line.update(L.E, { params: { drum: 140 } });
  ok(!rb.length && !eBad(L.E).length, 'R9-5: after removing the middle gearbox the shorter chain\'s output sits on the drive point, also after a later drum edit · ' + rb.join(', ') + ' / ' + eBad(L.E).join(', '));
  sim.app.undo(); sim.app.undo();
  ok(snap() === before && !eBad(L.E).length, 'two Undos bring back the whole chain, seated, exactly');
  // detach the first gearbox: it and those on it stay where they are (in the line)
  const wp = id => { const v = new THREE.Vector3(); A.world.rt.get(id).g.getWorldPosition(v); return v; };
  const w1 = wp(g1), w3 = wp(g3);
  sim.line.detach(g1);
  ok(!item(g1).parent && wp(g1).distanceTo(w1) < 1e-3 && wp(g3).distanceTo(w3) < 1e-3 && same(IN(g2), OUT(g1)) && same(IN(g3), OUT(g2)), 'detach of the first gearbox: it and the two on it stay where they are, still on each other\'s shafts');
  ok(sim.line.get(L.E).drive.status === 'ok' && sim.line.get(L.E).drive.ratio === 1, 'the motor alone drives the conveyor (ok, i 1)');
  ok(!eBad(L.E).length, 'R9-5: the motor left alone on the conveyor sits at its drive point · ' + eBad(L.E).join(', '));
  // the detached sub-chain (a gearbox at the top, its gearboxes seated downstream) edited
  sim.line.update(g1, { params: { ratio: 120 } });
  ok(same(IN(g2), OUT(g1)), 'R9-4: the detached planetary made 3-stage: the worm stays seated on its output · ' + gap(IN(g2), OUT(g1)) + ' mm');
  // that edit undone, the sub-chain put back on the motor: it snaps downstream again and the whole chain is re-seated
  sim.app.undo();
  sim.line.attach(g1, { to: m });
  ok(!eBad(L.E).length && sim.line.get(L.E).drive.ratio === 10 * 30 * 20, 'attached back to the motor: motor → planetary → worm → bevel seated at the drive point, i = 6000 · ' + eBad(L.E).join(', '));
}

// ======== a branched chain (two gearboxes on one motor) edited: nothing moves, nothing breaks
{
  sim.app.new({ title: 'r9v branch' });
  const L = build({ preset: 'conv', p: {} }, [['acm075'], ['gbPl10']]);
  const gb2 = sim.line.add({ preset: 'gbHel20', on: L.ids[0] });
  const st = sim.line.get(L.E).drive.status, before = J(S.doc.items.map(i => [i.id, i.pos, i.rot]));
  const e1 = err(() => sim.line.update(L.ids[1], { params: { ratio: 120 } })), e2 = err(() => sim.line.update(L.E, { params: { drum: 200 } })), e3 = err(() => sim.line.update(L.ids[0], { params: { P: 4 } }));
  ok(st === 'branch' && !e1 && !e2 && !e3 && J(S.doc.items.map(i => [i.id, i.pos, i.rot])) === before && finiteDoc() && sim.line.get(L.E).drive.status === 'branch' && !bad(sim.line.get(L.E).drive), 'two gearboxes on one motor (status branch): ratio, drum and motor edits throw nothing, move nothing, no NaN · ' + st + ' ' + [e1, e2, e3].map(e => e && e.message).join(','));
  sim.line.remove(gb2.id);
  ok(sim.line.get(L.E).drive.status === 'ok' && finiteDoc(), 'the second gearbox removed: the chain is ok again (no NaN)');
}

// ======== worm and bevel outputs on a vertical axis
{
  sim.app.new({ title: 'r9v vertical' });
  const down = id => { const x = xax(OUT(id)); return x.z < -0.999999; };
  const bd = [];
  for (const [n, parts, rot] of [
    ['motor ← worm', [['acm075'], ['gbWorm30']], [0, 0, 0]], ['motor ← bevel', [['step34'], ['gbBev20']], [0, 0, 0]],
    ['worm ← motor (from the axis)', [['gbWorm30'], ['acm037f']], [0, 0, 30]], ['bevel ← planetary ← servo (from the axis)', [['gbBev20'], ['gbPl10'], ['servo400']], [0, 0, -45]],
    ['motor ← planetary ← worm (axis turned 30°)', [['acm075'], ['gbPl10'], ['gbWorm30']], [0, 0, 30]],
  ]) {
    const X = build({ type: 'linear', rot, p: { orient: 'v' } }, parts, [bd.length * 1500, 0, 0]);
    const k = G.kids(S.doc.items, X.E)[0], path = G.drivePath(S.doc.items, k), D = G.isMotorPart(k) ? path[path.length - 1] : k;
    if (eBad(X.E).length) bd.push(`${n}: ${eBad(X.E).join(', ')}`);
    if (!down(D.id)) bd.push(`${n}: output not pointing down`);
    if (sim.line.get(X.E).drive.status !== 'ok') bd.push(`${n}: ${sim.line.get(X.E).drive.status}`);
    // edits: the axis length and Hb, the right-angle gearbox's size, back to horizontal and vertical again
    const ra = path.find(i => i.type === 'gearbox' && ['worm', 'bevel'].includes(i.p.kind));
    for (const [id, p] of [[X.E, { L: 1100 }], [ra.id, ra.p.kind === 'worm' ? { a: 90 } : { sz: 4 }], [X.E, { orient: 'h' }], [X.E, { orient: 'v', Hb: 140 }]]) {
      sim.line.update(id, { params: p });
      if (eBad(X.E).length) bd.push(`${n} ${J(p)}: ${eBad(X.E).join(', ')}`);
    }
    if (!down(D.id)) bd.push(`${n}: output not pointing down after the edits`);
    if (!finiteDoc()) bd.push(n + ' NaN');
  }
  ok(!bd.length, 'worm and bevel outputs on vertical axes (chains from the motor and from the axis, axis turned 0 / 30 / −45°): output on the drive point pointing down; after L, gearbox size, orientation h and back to v with Hb edits: still seated, pointing down · ' + bd.join(' | '));
  // a run of a vertical stepper + worm axis: the carriage moves, the worm shaft turns
  sim.app.new({ title: 'r9v vrun' });
  const V = build({ type: 'linear', p: { orient: 'v', lead: 5 } }, [['gbWorm30', { ratio: 10 }], ['step23']]);
  sim.run.advance(1.5);
  const ax = sim.run.equipment().axes.find(a => a.id === V.E);
  ok(ax && Number.isFinite(ax.position) && A.world.rt.get(V.ids[0]).mov.shaft.rotation.x !== 0 && !bad(sim.run.equipment()), 'a vertical axis driven by stepper → worm runs: carriage position finite, the worm output shaft turns · ' + (ax && ax.position));
  sim.run.reset();
}
P.end();
