// Agent C (tester), round 9 final verify of fix 2 (745e8d3) in the built page (window.sim, keys):
// - R9-4: a free sub-chain topped by a gearbox (a copy by Ctrl+D or sim.line.duplicate, or a detached part of a chain)
//   keeps every link seated the same way round (input on its parent's output, or output on its parent gearbox's
//   input) through edits of its top, its middle and its last part; its top stays where it stands. Every link position of
//   7 chains (conveyor from the motor and from the drum, horizontal axis, vertical axis from the motor and from the
//   screw (axis turned 30°), table from the motor and from the plate).
// - R9-5: removing (sim.line.remove, Delete) or detaching (sim.line.detach, U) any link re-seats the chain left on the
//   equipment in the same Undo step: only seated links move, the top goes back to the drive point only if it sat there;
//   the detached part and those on it stay where they are in the line; Undo / Redo exact; the motor removed; the last
//   gearbox removed; tops not at the drive point (moved by hand, a hand-attached tail, an old servo on a belt) stay.
// - R9-6: a snap moves a chain's top to the drive point only if it sat there before or the snap is onto the equipment
//   itself: old servos (servo400, servoGb) on a Drive 'set' conveyor's belt, an axis carriage (horizontal and vertical)
//   and a table's plate, a motor attached with snap: false, a motor added with a pos, a seated motor moved by hand keep
//   their parent, mount and pose; the gearboxes snap to their shafts; seated tops are still pushed back.
// - After every operation: the drive report of every motor-driven conveyor / axis / table equals the chain math computed
//   here from the parts (drives.js motorData / gearData / servoGear: i and η multiplied downstream, speed from drum,
//   lead or table ratio), no NaN anywhere.
// - F13: the attach / duplicate / update summaries (sim.describe, docs/API.md) and the Help drives text.
// - Save / open round trip of a line holding all of these.
// - R9-7 (fails): a branch on a motor resolved by removing / detaching its seated gearbox leaves the other off the drum.
import * as THREE from 'three';
import fs from 'fs';
import { simPage } from './lib/sim-page.mjs';
import * as G from '../src/equipment/drive-geo.js';
import { gearData, motorData, servoGear } from '../src/equipment/drives.js';

const P = await simPage(), { ok, sim, d, A, S } = P;
const J = x => JSON.stringify(x), D2R = Math.PI / 180;
const item = id => S.doc.items.find(i => i.id === id);
const portW = (id, q) => { const g = A.world.rt.get(id).g; g.updateMatrixWorld(true); return g.matrixWorld.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(...q.pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...q.rot.map(a => a * D2R), 'ZYX')), new THREE.Vector3(1, 1, 1))); };
const pos = m => new THREE.Vector3().setFromMatrixPosition(m), col = (m, k) => new THREE.Vector3().setFromMatrixColumn(m, k).normalize();
const same = (a, b) => pos(a).distanceTo(pos(b)) <= 1e-3 && col(a, 0).dot(col(b, 0)) > 0.999999;
const sameM = (a, b) => pos(a).distanceTo(pos(b)) <= 1e-3 && [0, 1, 2].every(k => col(a, k).dot(col(b, k)) > 0.999999);
const gap = (a, b) => pos(a).distanceTo(pos(b)).toFixed(3);
const IN = id => portW(id, G.ports(item(id)).in), OUT = id => portW(id, G.ports(item(id)).out), DP = id => portW(id, G.drivePoint(item(id)));
const WM = id => { const g = A.world.rt.get(id).g; g.updateMatrixWorld(true); return g.matrixWorld.clone(); };
const bad = x => JSON.stringify(x, (k, v) => typeof v === 'number' && !Number.isFinite(v) ? '§BAD§' : v).includes('§BAD§');
const snap = () => J(S.doc.items.map(i => [i.id, i.parent, i.pos, i.rot, i.p]));
const snapOf = ids => J(ids.map(x => { const i = item(x); return i ? [i.id, i.parent, i.pos, i.rot, i.p] : null; }));
const finiteDoc = () => S.doc.items.every(i => !bad([i.pos, i.rot, i.p]));
const err = fn => { try { fn(); return null; } catch (e) { return e; } };
const isDrv = i => ['motor', 'servo', 'gearbox'].includes(i.type);
// how each link below root sits, seen in the world: 'gear' (a gearbox's input on its parent's output), 'behind' (its
// output on its parent gearbox's input), null (neither)
function ways(rootId) {
  const path = G.drivePath(S.doc.items, item(rootId));
  if (!path) return ['branch'];
  const out = [];
  for (let k = 1; k < path.length; k++) {
    const c = path[k], up = path[k - 1];
    out.push(c.type === 'gearbox' && same(IN(c.id), OUT(up.id)) ? 'gear' : up.type === 'gearbox' && same(OUT(c.id), IN(up.id)) ? 'behind' : null);
  }
  return out;
}
// the output of E's chain on E's drive point, every link seated (either way): [] when so
function eBad(Eid) {
  const k = G.kids(S.doc.items, Eid);
  if (k.length !== 1) return [`${k.length} drive children`];
  const path = G.drivePath(S.doc.items, k[0]); if (!path) return ['branch'];
  const w = ways(k[0].id), out = w.map((x, i) => x ? null : `${path[i + 1].name} not seated`).filter(Boolean);
  const D = G.isMotorPart(k[0]) ? path[path.length - 1] : k[0];
  if (!same(OUT(D.id), DP(Eid))) out.push(`output ${gap(OUT(D.id), DP(Eid))} mm off the drive point`);
  return out;
}
// the chain math, computed here from the parts, against sim.line.get(E).drive (rounded to 0.001)
function mathBad(Eid) {
  const its = S.doc.items, E = item(Eid), dk = id => its.filter(i => i.parent && i.parent.id === id && !i.sup && isDrv(i));
  const dr = sim.line.get(Eid).drive, tops = dk(Eid);
  let st, path = [];
  if (tops.length !== 1) st = tops.length ? 'branch' : 'none';
  else {
    path = [tops[0]];
    for (let c = tops[0]; ;) { const k = dk(c.id); if (k.length > 1) { st = 'branch'; break; } if (!k.length) break; path.push(c = k[0]); }
    if (!st) { const ms = path.filter(i => i.type !== 'gearbox'); st = !ms.length ? 'none' : ms.length > 1 ? 'two' : ms[0] !== path[0] && ms[0] !== path[path.length - 1] ? 'order' : 'ok'; }
  }
  if (dr.status !== st) return [`${E.name}: status ${dr.status}, expected ${st}`];
  if (st !== 'ok') return dr.speed === 0 && dr.ratio === 0 ? [] : [`${E.name}: ${st} with speed ${dr.speed}`];
  const motor = path.find(i => i.type !== 'gearbox'), gears = motor === path[0] ? path.slice(1) : path.slice(0, -1).reverse();
  const st2 = [...(motor.type === 'servo' && servoGear(motor.p) ? [servoGear(motor.p)] : []), ...gears.map(gearData)];
  const md = motorData(motor), i = st2.reduce((a, s) => a * s.ratio, 1), eta = st2.reduce((a, s) => a * s.efficiency, 1), outRpm = md.rpm / i, p = E.p;
  const speed = E.type === 'conveyor' ? outRpm * Math.PI * (+p.drum || 100) / 60 : E.type === 'linear' ? outRpm * (+p.lead || 10) / 60 : 6 * outRpm / Math.max(1, +p.itab || 1);
  const want = { motorRpm: md.rpm, ratio: i, efficiency: eta, outRpm, motorTorque: md.torque, outTorque: md.torque * i * eta, speed }, out = [];
  for (const [k, v] of Object.entries(want)) if (!(Math.abs(dr[k] - v) <= 6e-4 + 1e-12 * Math.abs(v))) out.push(`${E.name} ${k} ${dr[k]} vs ${v}`);
  if (J(dr.gearboxes) !== J(gears.map(g => g.id))) out.push(`${E.name} gearboxes ${J(dr.gearboxes)}`);
  if (dr.motor !== motor.id) out.push(`${E.name} motor`);
  return out;
}
const mathAll = () => S.doc.items.filter(i => ['conveyor', 'linear', 'rotary'].includes(i.type) && i.p.drive === 'motor').flatMap(i => mathBad(i.id));
function build(eq, parts, at = [0, 0, 0]) {
  const E = sim.line.add({ ...(eq.preset ? { preset: eq.preset } : { type: eq.type }), pos: at, rot: eq.rot || [0, 0, 0], params: { drive: 'motor', ...eq.p } });
  const ids = []; let on = E.id;
  for (const pr of parts) { const x = sim.line.add({ preset: pr, on }); ids.push(x.id); on = x.id; }
  return { E: E.id, ids };
}
// a patch that changes a part's size (so its ports move)
const SIZE = it => it.type === 'servo' ? { F: +it.p.F === 130 ? 80 : 130 } : it.type === 'motor' ? (it.p.kind === 'step' ? { st: it.p.st === '34L' ? '17S' : '34L' } : { P: +it.p.P === 2.2 ? 0.37 : 2.2 })
  : ({ pl: { ratio: +it.p.ratio > 100 ? 9 : 120 }, worm: { a: +it.p.a === 110 ? 40 : 110 }, helical: { sz: +it.p.sz === 5 ? 1 : 5 }, bevel: { sz: +it.p.sz === 4 ? 1 : 4 } })[it.p.kind];
const KIND = it => it.type !== 'gearbox' ? SIZE(it) : it.p.kind === 'helical' ? { kind: 'pl', ratio: 50 } : { kind: 'helical', sz: 4 };
const ENEDIT = E => E.type === 'conveyor' ? { drum: +E.p.drum === 180 ? 120 : 180, L: 2600 } : E.type === 'linear' ? { L: 1300, Hb: 120 } : { D: 800, H: 260 };

const CONV = { preset: 'conv', p: {} }, LIN = { type: 'linear', p: { lead: 10 } }, LINV = { type: 'linear', p: { lead: 5, orient: 'v' } }, ROT = { type: 'rotary', p: { itab: 4 } };
const CHAINS = [
  ['conveyor ← motor ← planetary ← worm ← bevel', CONV, ['acm075', 'gbPl10', 'gbWorm30', 'gbBev20']],
  ['conveyor ← bevel ← worm ← planetary ← motor (from the drum)', CONV, ['gbBev20', 'gbWorm30', 'gbPl10', 'acm075']],
  ['horizontal axis ← stepper ← planetary ← helical', LIN, ['step23', 'gbPl10', 'gbHel20']],
  ['vertical axis ← motor ← planetary ← worm', LINV, ['acm075', 'gbPl10', 'gbWorm30']],
  ['vertical axis (turned 30°) ← bevel ← planetary ← servo (from the screw)', { ...LINV, rot: [0, 0, 30] }, ['gbBev20', 'gbPl10', 'servo400']],
  ['table ← servo with gearbox ← planetary ← bevel', ROT, ['servoGb', 'gbPl10', 'gbBev20']],
  ['table ← worm ← helical ← stepper (from the plate)', ROT, ['gbWorm30', 'gbHel20', 'step23']],
];

// ======== every chain is seated and its math right to start with
{
  const bd = [];
  for (const [n, eq, parts] of CHAINS) {
    sim.app.new({ title: 'r9f ' + n }); const L = build(eq, parts, [100, -200, 0]);
    const b = [...eBad(L.E), ...mathBad(L.E)]; if (b.length) bd.push(`${n}: ${b.join(', ')}`);
  }
  ok(!bd.length, `${CHAINS.length} test chains built by snapping: seated (output on the drive point) and their drive report equals the chain math · ` + bd.join(' | '));
}

// ======== R9-4: copies (Ctrl+D and sim.line.duplicate) of every link position, then edits of the copy
{
  const f = { orig: [], free: [], seat: [], top: [], undo: [], redo: [], math: [], nan: [] };
  let n = 0, moved = 0;
  for (const [cn, eq, parts] of CHAINS) for (let k = 0; k < parts.length; k++) for (const how of ['Ctrl+D', 'duplicate']) {
    const tag = `${cn} · ${how} of link ${k + 1} (${parts[k]})`;
    sim.app.new({ title: 'r9f dup' }); const L = build(eq, parts, [100, -200, 0]); n++;
    const all = [L.E, ...L.ids], o0 = snapOf(all), s0 = J(sim.line.get(L.E).drive), w0 = ways(L.ids[k]), ids0 = new Set(S.doc.items.map(i => i.id));
    let c;
    if (how === 'Ctrl+D') { sim.app.select(L.ids[k]); P.key('d', { ctrlKey: true }); await P.sleep(5); c = S.sel; }
    else c = sim.line.duplicate(L.ids[k]).id;
    const copies = S.doc.items.filter(i => !ids0.has(i.id));
    if (snapOf(all) !== o0 || J(sim.line.get(L.E).drive) !== s0 || eBad(L.E).length) f.orig.push(tag);
    if (!item(c) || item(c).parent || copies.length !== parts.length - k) { f.free.push(`${tag}: parent ${J(item(c) && item(c).parent)}, ${copies.length} copies`); continue; }
    if (J(ways(c)) !== J(w0)) f.seat.push(`${tag}: copied ${J(ways(c))} vs ${J(w0)}`);
    // edit the copy's top, its middle and its last part: each link stays seated the same way round, the top stays put
    const path = G.drivePath(S.doc.items, item(c)), targets = [[path[0], SIZE], ...(path.length > 2 ? [[path[1], KIND]] : []), ...(path.length > 1 ? [[path[path.length - 1], SIZE]] : [])];
    for (const [t, fn] of targets) {
      const before = snap(), top0 = J([item(c).pos, item(c).rot]), patch = fn(t);
      const e = err(() => sim.line.update(t.id, { params: patch }));
      if (e) { f.seat.push(`${tag} ${t.name} ${J(patch)}: ${e.message}`); continue; }
      const after = snap(); if (after !== before && path.length > 1) moved++;
      if (J(ways(c)) !== J(w0)) f.seat.push(`${tag}: ${t.name} ${J(patch)} → ${J(ways(c))} (was ${J(w0)})`);
      if (J([item(c).pos, item(c).rot]) !== top0) f.top.push(`${tag}: ${t.name} ${J(patch)} moved the copy's top`);
      if (snapOf(all) !== o0) f.orig.push(`${tag}: editing the copy changed the original`);
      if (!finiteDoc()) f.nan.push(tag);
      sim.app.undo(); if (snap() !== before) f.undo.push(`${tag} ${t.name}`);
      sim.app.redo(); if (snap() !== after || J(ways(c)) !== J(w0)) f.redo.push(`${tag} ${t.name}`);
    }
    const mb = mathAll(); if (mb.length) f.math.push(`${tag}: ${mb.join(', ')}`);
  }
  ok(!f.orig.length, `${n} copies (Ctrl+D and sim.line.duplicate of every link of the ${CHAINS.length} chains): the original chain, its poses and its drive report untouched, also by edits of the copy · ` + f.orig.join(' | '));
  ok(!f.free.length, 'each copy stands free (no parent) with the parts mounted on the copied one · ' + f.free.join(' | '));
  ok(!f.seat.length, 'R9-4: every copied link sits on its parent the same way round as in the original; after a size edit of the copy\'s top (gearbox ratio 120 / worm a 110 / helical 5 / bevel 4, motor 2.2 kW, NEMA 34, servo flange 130), a kind edit of its middle and a size edit of its last part it still does · ' + f.seat.slice(0, 8).join(' | '));
  ok(!f.top.length, 'the copy\'s top (free) stays where it stands through those edits · ' + f.top.slice(0, 6).join(' | '));
  ok(!f.undo.length, 'one Undo after each edit of a copy puts params and poses back exactly · ' + f.undo.slice(0, 6).join(' | '));
  ok(!f.redo.length, 'Redo redoes each edit exactly, still seated · ' + f.redo.slice(0, 6).join(' | '));
  ok(!f.math.length && !f.nan.length, 'drive reports equal the chain math after the copies and edits; no NaN · ' + [...f.math, ...f.nan].slice(0, 6).join(' | '));
  ok(moved > 40, `the edits are not empty: ${moved} of them moved links of the copy (re-seated)`);
}

// ======== R9-4 / R9-5: detach of every link position (sim.line.detach and U), then edits of both halves
{
  const f = { stay: [], sub: [], rest: [], onlySeated: [], undo: [], redo: [], subEdit: [], eqEdit: [], math: [], nan: [] };
  let n = 0;
  for (const [cn, eq, parts] of CHAINS) for (let k = 0; k < parts.length; k++) for (const how of k === 1 || k === parts.length - 1 ? ['detach', 'U'] : ['detach']) {
    const tag = `${cn} · ${how} link ${k + 1} (${parts[k]})`;
    sim.app.new({ title: 'r9f detach' }); const L = build(eq, parts, [100, -200, 0]); n++;
    const before = snap(), W0 = L.ids.map(WM), wsub = ways(L.ids[k]), wrest = ways(L.ids[0]).slice(0, Math.max(0, k - 1)), loc0 = L.ids.map(x => ({ pos: item(x).pos, rot: item(x).rot }));
    if (how === 'U') { sim.app.select(L.ids[k]); P.key('u'); await P.sleep(5); } else sim.line.detach(L.ids[k]);
    const after = snap();
    if (item(L.ids[k]).parent) { f.sub.push(`${tag}: not detached`); continue; }
    // the detached part and those on it stay where they are in the line, still seated the same way round
    const mv = L.ids.slice(k).filter((x, j) => !sameM(WM(x), W0[k + j])).map(x => item(x).name);
    if (mv.length) f.stay.push(`${tag}: ${mv.join(', ')} moved`);
    if (J(ways(L.ids[k])) !== J(wsub)) f.sub.push(`${tag}: ${J(ways(L.ids[k]))} vs ${J(wsub)}`);
    // the chain left on the equipment: re-seated with its output on the drive point; only its top may move
    if (k === 0) { if (G.kids(S.doc.items, L.E).length) f.rest.push(`${tag}: drive children left`); }
    else {
      const b = eBad(L.E); if (b.length) f.rest.push(`${tag}: ${b.join(', ')}`);
      if (J(ways(L.ids[0])) !== J(wrest)) f.rest.push(`${tag}: left ${J(ways(L.ids[0]))} vs ${J(wrest)}`);
      const m2 = L.ids.slice(1, k).filter((x, j) => !G.samePose(item(x), loc0[j + 1])).map(x => item(x).name);
      if (m2.length) f.onlySeated.push(`${tag}: ${m2.join(', ')} moved in its parent`);
      if (G.isGearPart(item(L.ids[0])) && !G.samePose(item(L.ids[0]), loc0[0])) f.onlySeated.push(`${tag}: the top gearbox (output already on the drive point) moved`);
    }
    let mb = mathAll(); if (mb.length) f.math.push(`${tag}: ${mb.join(', ')}`);
    sim.app.undo(); if (snap() !== before || eBad(L.E).length) f.undo.push(tag);
    sim.app.redo(); if (snap() !== after) f.redo.push(tag);
    // edit the detached top (and its last part): the sub-chain stays seated the same way round, its top in place
    for (const t of [L.ids[k], ...(parts.length - 1 > k ? [L.ids[parts.length - 1]] : [])]) {
      const wt = WM(L.ids[k]), rest0 = snapOf([L.E, ...L.ids.slice(0, k)]), b0 = snap(), patch = SIZE(item(t));
      sim.line.update(t, { params: patch });
      if (J(ways(L.ids[k])) !== J(wsub) || !sameM(WM(L.ids[k]), wt)) f.subEdit.push(`${tag}: ${item(t).name} ${J(patch)} → ${J(ways(L.ids[k]))}`);
      if (snapOf([L.E, ...L.ids.slice(0, k)]) !== rest0) f.subEdit.push(`${tag}: editing the detached part moved the chain left`);
      sim.app.undo(); if (snap() !== b0) f.undo.push(`${tag} edit ${item(t).name}`); sim.app.redo();
    }
    // a geometry edit of the equipment: the chain left re-seats
    if (k > 0) { sim.line.update(L.E, { params: ENEDIT(item(L.E)) }); const b = eBad(L.E); if (b.length) f.eqEdit.push(`${tag}: ${b.join(', ')}`); }
    mb = mathAll(); if (mb.length) f.math.push(`${tag} after edits: ${mb.join(', ')}`);
    if (!finiteDoc()) f.nan.push(tag);
  }
  ok(!f.stay.length, `${n} detaches (every link of the ${CHAINS.length} chains; U for some): the detached part and the parts on it stay where they are in the line · ` + f.stay.join(' | '));
  ok(!f.sub.length, 'the detached sub-chain keeps each link seated the same way round · ' + f.sub.join(' | '));
  ok(!f.rest.length, 'R9-5: the chain left on the conveyor / axis / table is re-seated: every link seated and its output on the drive point (nothing left when the top was detached) · ' + f.rest.join(' | '));
  ok(!f.onlySeated.length, 'only the top of the chain left moves (a top gearbox, whose output sits on the drive point, does not); the links under it keep their poses on their parents · ' + f.onlySeated.join(' | '));
  ok(!f.undo.length, 'one Undo after each detach puts every pose back exactly (the re-seat is in the same Undo step), and after each edit of the detached part · ' + f.undo.join(' | '));
  ok(!f.redo.length, 'Redo redoes each detach exactly (with its re-seat) · ' + f.redo.join(' | '));
  ok(!f.subEdit.length, 'R9-4: size edits of the detached top and of its last part keep the detached sub-chain seated the same way round with its top in place, and leave the chain on the equipment alone · ' + f.subEdit.join(' | '));
  ok(!f.eqEdit.length, 'then a size / drive point edit of the equipment (drum 180 and L 2600, axis L and Hb, table D and H): the chain left stays seated · ' + f.eqEdit.join(' | '));
  ok(!f.math.length && !f.nan.length, 'after each detach and edit every drive report equals the chain math of what is left (status none when the motor left); no NaN · ' + [...f.math, ...f.nan].slice(0, 6).join(' | '));
}

// ======== R9-5: remove (sim.line.remove and Delete) of every link position, Undo / Redo exact
{
  const f = { removed: [], rest: [], onlySeated: [], undo: [], redo: [], math: [], nan: [] };
  let n = 0;
  for (const [cn, eq, parts] of CHAINS) for (let k = 0; k < parts.length; k++) for (const how of k === parts.length - 1 ? ['remove', 'Delete'] : ['remove']) {
    const tag = `${cn} · ${how} link ${k + 1} (${parts[k]})`;
    sim.app.new({ title: 'r9f remove' }); const L = build(eq, parts, [100, -200, 0]); n++;
    const before = snap(), s0 = J(sim.line.get(L.E).drive), wrest = ways(L.ids[0]).slice(0, Math.max(0, k - 1)), loc0 = L.ids.map(x => ({ pos: item(x).pos, rot: item(x).rot }));
    let gone;
    if (how === 'Delete') { const n0 = new Set(S.doc.items.map(i => i.id)); sim.app.select(L.ids[k]); P.key('Delete'); await P.sleep(5); gone = [...n0].filter(x => !item(x)); }
    else gone = sim.line.remove(L.ids[k]).removed;
    const after = snap();
    if (J(gone.slice().sort()) !== J(L.ids.slice(k).sort())) f.removed.push(`${tag}: removed ${gone.length}`);
    if (k === 0) { if (G.kids(S.doc.items, L.E).length || sim.line.get(L.E).drive.status !== 'none') f.rest.push(`${tag}: status ${sim.line.get(L.E).drive.status}`); }
    else {
      const b = eBad(L.E); if (b.length) f.rest.push(`${tag}: ${b.join(', ')}`);
      if (J(ways(L.ids[0])) !== J(wrest)) f.rest.push(`${tag}: left ${J(ways(L.ids[0]))}`);
      const m2 = L.ids.slice(1, k).filter((x, j) => !G.samePose(item(x), loc0[j + 1])).map(x => item(x).name);
      if (m2.length) f.onlySeated.push(`${tag}: ${m2.join(', ')} moved in its parent`);
      if (G.isGearPart(item(L.ids[0])) && !G.samePose(item(L.ids[0]), loc0[0])) f.onlySeated.push(`${tag}: the top gearbox moved`);
    }
    const mb = mathAll(); if (mb.length) f.math.push(`${tag}: ${mb.join(', ')}`);
    if (!finiteDoc()) f.nan.push(tag);
    sim.app.undo(); if (snap() !== before || J(sim.line.get(L.E).drive) !== s0 || eBad(L.E).length) f.undo.push(tag);
    sim.app.redo(); if (snap() !== after || (k > 0 && eBad(L.E).length)) f.redo.push(tag);
  }
  ok(!f.removed.length, `${n} removals (every link of the ${CHAINS.length} chains, Delete for the last): the link and the parts on it are removed · ` + f.removed.join(' | '));
  ok(!f.rest.length, 'R9-5: the chain left is re-seated with its output on the drive point (the motor removed from the drum end: the gearboxes left stay seated; the motor at the top removed: nothing left, status none; the last gearbox removed: the motor goes to the drive point) · ' + f.rest.join(' | '));
  ok(!f.onlySeated.length, 'only the top of the chain left moves; links under it keep their poses · ' + f.onlySeated.join(' | '));
  ok(!f.undo.length, 'one Undo after each removal brings back every part, every pose and the drive report exactly · ' + f.undo.join(' | '));
  ok(!f.redo.length, 'Redo redoes each removal exactly (with its re-seat) · ' + f.redo.join(' | '));
  ok(!f.math.length && !f.nan.length, 'drive reports equal the chain math of what is left; no NaN · ' + [...f.math, ...f.nan].slice(0, 6).join(' | '));
  // the simplest case by hand: conveyor ← motor ← planetary; remove the planetary: the motor itself at the drive point
  sim.app.new({ title: 'r9f last gb' });
  const L = build(CONV, ['acm075', 'gbPl10']), m = L.ids[0], mp = J([item(m).pos, item(m).rot]);
  sim.line.remove(L.ids[1]);
  ok(same(OUT(m), DP(L.E)) && J([item(m).pos, item(m).rot]) !== mp && sim.line.get(L.E).drive.ratio === 1 && sim.line.get(L.E).drive.speed === 7539.822, 'conveyor ← motor ← planetary, the planetary removed: the motor shaft moves onto the drum axis; i 1, 7539.822 mm/s · ' + gap(OUT(m), DP(L.E)));
  sim.app.undo();
  ok(J([item(m).pos, item(m).rot]) === mp && item(L.ids[1]) && !eBad(L.E).length, 'Undo: the planetary back and the motor where it was behind it');
}

// ======== R9-5: tops that did not sit at the drive point stay where they are
{
  const bd = [];
  // a motor moved by hand, then a gearbox removed / detached: the motor stays, the gearbox left stays on its shaft
  for (const [n, eq, parts] of CHAINS.filter(c => !['gbBev20', 'gbWorm30'].includes(c[2][0]))) for (const op of ['remove', 'detach']) {
    sim.app.new({ title: 'r9f hand' }); const L = build(eq, parts, [0, 0, 0]);
    sim.line.move(L.ids[0], { by: [0, 0, 15] });
    const mp = J([item(L.ids[0]).pos, item(L.ids[0]).rot]);
    sim.line[op](L.ids[2]);
    if (J([item(L.ids[0]).pos, item(L.ids[0]).rot]) !== mp) bd.push(`${n} ${op}: the motor moved by hand moved`);
    if (ways(L.ids[0])[0] !== 'gear') bd.push(`${n} ${op}: the first gearbox left its shaft`);
    if (mathAll().length) bd.push(`${n} ${op}: ${mathAll().join(', ')}`);
  }
  ok(!bd.length, 'a motor moved 15 mm by hand (not at the drive point), then the second gearbox removed or detached: the motor stays where it was put, the first gearbox stays on its shaft, the math right · ' + bd.join(' | '));
  // a hand-attached tail (snap: false) removed / detached: nothing else moves
  const hb = [];
  for (const op of ['remove', 'detach']) {
    sim.app.new({ title: 'r9f tail' }); const L = build(CONV, ['acm075', 'gbPl10']);
    const h = sim.line.add({ preset: 'gbHel20', pos: [0, 2000, 0] }); sim.line.attach(h.id, { to: L.ids[1], snap: false });
    const s1 = snapOf([L.E, ...L.ids]);
    sim.line[op](h.id);
    if (snapOf([L.E, ...L.ids]) !== s1) hb.push(op + ': the chain moved');
    if (eBad(L.E).length) hb.push(op + ': ' + eBad(L.E).join(', '));
  }
  ok(!hb.length, 'a gearbox attached by hand (snap: false) at the end of a seated chain, then removed or detached: nothing else moves, the chain is seated as it was · ' + hb.join(' | '));
  // an old servo on the belt of a Drive set conveyor with gearboxes on it: remove / detach the second one
  const sb = [];
  for (const op of ['remove', 'detach']) {
    sim.app.new({ title: 'r9f set' });
    const C = sim.line.add({ preset: 'conv', pos: [0, 0, 0] }), sv = sim.line.add({ preset: 'servo400', on: C.id, pos: [200, 0, 0] });
    const g1 = sim.line.add({ preset: 'gbPl10', on: sv.id }), g2 = sim.line.add({ preset: 'gbHel20', on: g1.id });
    sim.line[op](g2.id);
    if (J([item(sv.id).parent.mount, item(sv.id).pos, item(sv.id).rot]) !== J(['belt', [200, 0, 0], [0, 0, 0]])) sb.push(`${op}: servo ${J([item(sv.id).parent, item(sv.id).pos])}`);
    if (ways(sv.id)[0] !== 'gear') sb.push(op + ': the planetary left the servo shaft');
  }
  ok(!sb.length, 'an old servo on a Drive set conveyor\'s belt with two gearboxes, the second removed or detached: the servo stays on the belt where it was, the first gearbox on its shaft · ' + sb.join(' | '));
}

// ======== R9-6: snaps onto chains whose top did not sit at the drive point
{
  const keep = id => J([item(id).parent, item(id).pos, item(id).rot]);
  const bd = [];
  // old servo presets on belts, carriages (horizontal and vertical axes) and plates of Drive set equipment
  const HOSTS = [['conveyor belt', { preset: 'conv' }, 'belt', [200, 0, 0]], ['axis carriage', { type: 'linear' }, 'car', [40, 0, 0]], ['vertical axis carriage', { type: 'linear', params: { orient: 'v' } }, 'car', [40, 0, 0]], ['table plate', { type: 'rotary' }, 'plate', [120, 0, 0]]];
  let n = 0;
  for (const [hn, host, mount, at] of HOSTS) for (const sp of ['servo400', 'servoGb']) for (const how of ['add on', 'attach']) {
    const tag = `${sp} on a ${hn} (${how})`; n++;
    sim.app.new({ title: 'r9f old servo' });
    const E = sim.line.add({ ...host, pos: [0, 0, 0] }), sv = sim.line.add({ preset: sp, on: E.id, pos: at });
    if (item(sv.id).parent.mount !== mount) { bd.push(`${tag}: mount ${item(sv.id).parent.mount}`); continue; }
    const k0 = keep(sv.id), before = snap();
    let g1;
    if (how === 'add on') g1 = sim.line.add({ preset: 'gbPl10', on: sv.id }).id;
    else { g1 = sim.line.add({ preset: 'gbPl10', pos: [0, 2500, 0] }).id; sim.line.attach(g1, { to: sv.id }); }
    const g2 = sim.line.add({ preset: 'gbWorm30', on: g1 }).id;
    if (keep(sv.id) !== k0) bd.push(`${tag}: the servo moved to ${keep(sv.id)}`);
    if (J(ways(sv.id)) !== J(['gear', 'gear'])) bd.push(`${tag}: gearboxes ${J(ways(sv.id))}`);
    sim.line.update(g1, { params: { ratio: 120 } }); sim.line.update(sv.id, { params: { F: 80 } });
    if (keep(sv.id) !== k0 || J(ways(sv.id)) !== J(['gear', 'gear'])) bd.push(`${tag}: after ratio / flange edits ${keep(sv.id)} ${J(ways(sv.id))}`);
    const nu = how === 'attach' ? 5 : 4; for (let u = 0; u < nu; u++) sim.app.undo();
    if (snap() !== before) bd.push(`${tag}: ${nu} Undos not back exactly`);
    if (!finiteDoc()) bd.push(tag + ' NaN');
  }
  ok(!bd.length, `R9-6: ${n} old servos (servo400, servoGb) on a Drive set conveyor's belt, a horizontal and a vertical axis carriage and a table plate, given a planetary (added on it, or attached) and a worm on that: the servo keeps its mount and pose, both gearboxes sit on the shafts; ratio and flange edits keep it so; Undo of every step (add, attach, edits) back exactly · ` + bd.join(' | '));
  // the same old servo when the equipment's Drive is then set to the motor: it is the chain, still not moved by snaps
  const db = [];
  for (const [hn, host, , at] of HOSTS) {
    sim.app.new({ title: 'r9f old servo motor' });
    const E = sim.line.add({ ...host, pos: [0, 0, 0] }), sv = sim.line.add({ preset: 'servo400', on: E.id, pos: at });
    sim.line.update(E.id, { params: { drive: 'motor' } });
    const k0 = keep(sv.id), g = sim.line.add({ preset: 'gbPl10', on: sv.id });
    if (keep(sv.id) !== k0 || ways(sv.id)[0] !== 'gear') db.push(`${hn}: ${keep(sv.id)}`);
    if (sim.line.get(E.id).drive.status !== 'ok' || mathBad(E.id).length) db.push(`${hn}: ${sim.line.get(E.id).drive.status} ${mathBad(E.id).join(',')}`);
    sim.line.update(E.id, { params: ENEDIT(item(E.id)) });
    if (keep(sv.id) !== k0) db.push(`${hn}: moved by an equipment edit`);
  }
  ok(!db.length, 'an old servo on a belt / carriage / plate whose equipment is then driven by the motor: a planetary snapped on it leaves it in place; the chain drives (ok, math right); equipment edits leave it · ' + db.join(' | '));
  // snap: false motors on conveyor, axis and table, a motor added with a pos, a seated motor moved by hand
  const hb = [];
  for (const [n, eq] of [['conveyor', CONV], ['axis', LIN], ['vertical axis', LINV], ['table', ROT]]) for (const way of ['snap: false', 'pos', 'moved by hand']) {
    sim.app.new({ title: 'r9f hand motor' });
    const E = sim.line.add({ ...(eq.preset ? { preset: eq.preset } : { type: eq.type }), pos: [0, 0, 0], params: { drive: 'motor', ...eq.p } });
    let m;
    if (way === 'snap: false') { m = sim.line.add({ preset: 'acm075', pos: [300, -700, 0] }).id; sim.line.attach(m, { to: E.id, snap: false }); }
    else if (way === 'pos') m = sim.line.add({ preset: 'acm075', on: E.id, pos: [300, 0, 40] }).id;
    else { m = sim.line.add({ preset: 'acm075', on: E.id }).id; sim.line.move(m, { by: [0, -60, 0] }); }
    const k0 = keep(m);
    const g1 = sim.line.add({ preset: 'gbPl10', on: m }).id, g2 = sim.line.add({ preset: 'gbBev20', on: g1 }).id;
    if (keep(m) !== k0) hb.push(`${n} ${way}: the motor moved from ${k0} to ${keep(m)}`);
    if (J(ways(m)) !== J(['gear', 'gear'])) hb.push(`${n} ${way}: ${J(ways(m))}`);
    if (mathBad(E.id).length) hb.push(`${n} ${way}: ${mathBad(E.id).join(', ')}`);
    // a gearbox removed or a geometry edit: still nothing moves the motor
    sim.line.update(g1, { params: { ratio: 50 } }); sim.line.update(E.id, { params: ENEDIT(item(E.id)) }); sim.line.remove(g2);
    if (keep(m) !== k0 || ways(m)[0] !== 'gear') hb.push(`${n} ${way}: after edits ${keep(m)} ${J(ways(m))}`);
    if (mathBad(E.id).length) hb.push(`${n} ${way}: ${mathBad(E.id).join(', ')}`);
  }
  ok(!hb.length, 'a motor attached with snap: false, added with a pos, or seated then moved by hand on a conveyor / axis / vertical axis / table: gearboxes snapped on it (planetary, bevel) sit on its shaft and the motor keeps its parent, mount and pose, also through a ratio edit, an equipment edit and a removal; the math right · ' + hb.join(' | '));
  // seated tops are still moved by snaps (the snap onto the equipment itself, a gearbox put on a seated motor)
  const pb = [];
  for (const [n, eq] of [['conveyor', CONV], ['axis', LIN], ['vertical axis', LINV], ['table', ROT]]) {
    sim.app.new({ title: 'r9f seated' });
    const E = sim.line.add({ ...(eq.preset ? { preset: eq.preset } : { type: eq.type }), pos: [0, 0, 0], params: { drive: 'motor', ...eq.p } });
    const m = sim.line.add({ preset: 'step23', pos: [500, -900, 0] }).id;
    sim.line.attach(m, { to: E.id });
    if (eBad(E.id).length) pb.push(`${n}: a motor attached to it: ${eBad(E.id).join(', ')}`);
    const k0 = keep(m);
    sim.line.add({ preset: 'gbPl10', on: m });
    if (eBad(E.id).length || keep(m) === k0) pb.push(`${n}: a planetary on the seated motor: ${eBad(E.id).join(', ')}${keep(m) === k0 ? ' (motor not pushed back)' : ''}`);
    // a free gearbox-first chain attached by its top: all at the drive point
    const f1 = sim.line.add({ preset: 'gbWorm30', pos: [0, 4000, 0] }).id; sim.line.add({ preset: 'acm075', on: f1 });
    const E2 = sim.line.add({ ...(eq.preset ? { preset: eq.preset } : { type: eq.type }), pos: [3000, 0, 0], params: { drive: 'motor', ...eq.p } });
    sim.line.attach(f1, { to: E2.id });
    if (eBad(E2.id).length) pb.push(`${n}: a free worm + motor attached by the worm: ${eBad(E2.id).join(', ')}`);
    if (mathAll().length) pb.push(`${n}: ${mathAll().join(', ')}`);
  }
  ok(!pb.length, 'seated tops still go to the drive point: a stepper attached to a conveyor / axis / vertical axis / table sits there, a planetary put on it pushes it back (output on the drive point), a free worm + motor attached by the worm sits at the drive point · ' + pb.join(' | '));
  // a copied sub-chain with no motor (gearboxes downstream) put on equipment, then a motor on its last gearbox
  sim.app.new({ title: 'r9f copy on eq' });
  const L = build(CONV, ['acm075', 'gbPl10', 'gbWorm30', 'gbBev20']);
  const cp = sim.line.duplicate(L.ids[1]).id, E2 = sim.line.add({ preset: 'conv', pos: [0, 3000, 0], params: { drive: 'motor' } });
  sim.line.attach(cp, { to: E2.id });
  const w1 = ways(cp), last = G.drivePath(S.doc.items, item(cp)).pop();
  sim.line.add({ preset: 'acm075', on: last.id });
  ok(!eBad(E2.id).length && sim.line.get(E2.id).drive.status === 'ok' && sim.line.get(E2.id).drive.ratio === 6000 && !mathBad(E2.id).length, 'a copy of planetary ← worm ← bevel attached to a second conveyor by its planetary (' + J(w1) + '), then a motor put on its bevel: seated at the drive point, ok, i = 6000, math right · ' + [...eBad(E2.id), ...mathBad(E2.id)].join(', '));
}

// ======== a branch on the motor resolved by a removal / detach (R9-7)
{
  const bd = [], ok2 = [];
  for (const op of ['remove', 'detach']) for (const which of ['the new one', 'the seated one']) {
    sim.app.new({ title: 'r9f branch' });
    const L = build(CONV, ['acm075', 'gbPl10']), g3 = sim.line.add({ preset: 'gbHel20', on: L.ids[0] }).id;
    if (sim.line.get(L.E).drive.status !== 'branch') { bd.push(`${op}: no branch`); continue; }
    sim.line[op](which === 'the new one' ? g3 : L.ids[1]);
    const b = [...eBad(L.E), ...mathBad(L.E)];
    (which === 'the new one' ? ok2 : bd).push(...b.map(x => `${op} ${which}: ${x}`));
  }
  ok(!ok2.length, 'conveyor ← motor ← planetary (seated) and a helical put on the motor too (branch), the helical removed or detached: motor ← planetary seated as before · ' + ok2.join(' | '));
  ok(!bd.length, 'R9-7: the same branch with the seated planetary removed or detached instead: the chain left, motor ← helical, drives (ok) and should be re-seated with its output on the drum axis · ' + bd.join(' | '));
}

// ======== F13: API and Help wording
{
  const sum = n => sim.describe(n)[0].summary, api = fs.readFileSync('docs/API.md', 'utf8');
  const AT = 'on a gearbox with no motor above it, walking up through gearboxes (it stands free, or hangs from a conveyor, axis, table or another component): its output on that gearbox\'s input, so the chain grows towards its motor; a chain of gearboxes put on a motor is turned to run from that motor';
  const DU = 'A copy of a motor, servo or gearbox of a drive chain (on a drive part, or at the drive of a conveyor, axis or table) stands free in the line, not attached, so the chain is not branched: attach it to drive something.';
  const UP = 'A change of a drive part\'s size, kind or ratio, or of a conveyor\'s, axis\'s or table\'s size or drive point, keeps a snapped drive chain seated (its shafts joined, its output on the drive point; parts placed by hand or attached with snap: false keep their poses), in the same Undo step.';
  ok(sum('line.attach').includes(AT) && !sum('line.attach').includes('on a gearbox of a chain that hangs from a conveyor, axis or table with no motor above it'), 'F13: sim.describe(\'line.attach\') has the new gearbox-behind wording, the old one gone');
  ok(sum('line.duplicate').endsWith(DU), 'F13: sim.describe(\'line.duplicate\') says a copy of a drive part stands free');
  ok(sum('line.update').includes(UP + ' One Undo step.'), 'F13: sim.describe(\'line.update\') says size / drive point edits keep a snapped chain seated');
  ok(api.includes(AT) && api.includes(DU) && api.includes(UP) && !api.includes('on a gearbox of a chain that hangs from a conveyor'), 'F13: docs/API.md has the three texts (rebuilt)');
  const tx = sim.help.topic('drives').text;
  ok(tx.includes('mỗi hộp số mới khớp vào trục ra của cái trước; khi phía trên chưa có động cơ (hộp số đứng riêng hay gắn trên thiết bị), hộp số mới lắp phía sau, trục ra vào trục vào của hộp trước, và động cơ lắp sau cùng.'), 'F13: Help drives says how gearboxes join when no motor is above them');
  ok(sim.help.search('lắp phía sau động cơ lắp sau cùng').some(h => h.id === 'drives'), 'Help search finds that text in the drives topic');
}

// ======== save / open round trip of a line holding all of these
{
  sim.app.new({ title: 'r9f save' });
  const A1 = build(CONV, ['acm075', 'gbPl10', 'gbWorm30', 'gbBev20']);
  sim.line.detach(A1.ids[2]); sim.line.update(A1.ids[2], { params: { a: 110 } });
  const A2 = build(ROT, ['gbWorm30', 'gbHel20', 'step23'], [0, 3000, 0]);
  const cp = sim.line.duplicate(A2.ids[1]).id; sim.line.update(cp, { params: { sz: 5 } });
  const A3 = build(LINV, ['acm075', 'gbPl10', 'gbWorm30'], [3000, 0, 0]); sim.line.remove(A3.ids[2]);
  const C = sim.line.add({ preset: 'conv', pos: [3000, 3000, 0] }), sv = sim.line.add({ preset: 'servoGb', on: C.id, pos: [200, 0, 0] }); sim.line.add({ preset: 'gbPl10', on: sv.id });
  const X = sim.line.add({ type: 'linear', pos: [6000, 0, 0], params: { drive: 'motor' } }), m = sim.line.add({ preset: 'step23', pos: [6000, -600, 0] }).id;
  sim.line.attach(m, { to: X.id, snap: false }); sim.line.add({ preset: 'gbHel20', on: m });
  const roots = [A1.ids[0], A1.ids[2], A2.ids[0], cp, A3.ids[0], sv.id, m];
  const s1 = snap(), w1 = J(roots.map(ways)), d1 = J([A1.E, A2.E, A3.E, X.id].map(i => sim.line.get(i).drive));
  ok(!mathAll().length && !roots.some(r => ways(r).includes(null)) && finiteDoc(), 'a line with a detached and edited sub-chain, an edited copy, a removed link, an old servo with a gearbox and a snap: false motor with a gearbox: all seated, math right · ' + J(roots.map(ways)) + ' ' + mathAll().join(', '));
  const doc = JSON.parse(J(sim.app.getDocument())); sim.app.new({ title: 'x' }); const r = sim.app.loadDocument(doc);
  ok((!r || !r.defaulted || !r.defaulted.length) && snap() === s1 && J(roots.map(ways)) === w1 && J([A1.E, A2.E, A3.E, X.id].map(i => sim.line.get(i).drive)) === d1, 'save (through JSON) and open: the same tree, params, poses, link ways and drive reports');
  sim.run.advance(1);
  ok(Math.abs(A.world.belt.get(A1.E) - sim.line.get(A1.E).drive.speed) < 0.01 && !bad(sim.run.equipment()), `the reopened line runs: the conveyor whose worm was detached moves ${sim.line.get(A1.E).drive.speed} mm in 1 s (motor → planetary), no NaN`);
  sim.run.reset();
}
P.end();
