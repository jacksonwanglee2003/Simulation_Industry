// Mate solver: applies every mate to the parts it moves, measures residuals, cleans saved mates.
import * as THREE from 'three';
import { advDir, advShift, couplerState, moveBy } from './advanced.js';
import { featWorld } from './features.js';
import { D2R, M4, V3, ang, mover, moverInfo, rotateAbout, setWorld, slotKeys, targetDir, targetShift, translate } from './geometry.js';
import { MATE, TOL, isAdv } from './types.js';

// Move one side so the mate holds. Returns how far things moved (mm + deg), or -1 if nothing can move.
function applyMate(world, m) {
  if (m.t === 'path') return 0;
  const side = mover(world, m); if (!side) return -1;
  const info = moverInfo(world, m), g = world.rt.get(info.id).g;
  if (isAdv(m.t)) return moveBy(world, g, side, m);
  const fM = side === 'a' ? m.a : m.b, fF = side === 'a' ? m.b : m.a, swapped = side === 'b';
  if (m.t === 'lock') {
    if (!m.rel) return 0;
    const A = featWorld(world, m.b), B = featWorld(world, m.a); if (!A || !B) return -1;
    const rel = new M4().fromArray(m.rel); // a's root relative to b's feature mesh
    const ga = world.rt.get(m.a.id).g, gb = world.rt.get(m.b.id).g;
    const before = g.matrixWorld.clone();
    if (!swapped) setWorld(ga, A.mesh.matrixWorld.clone().multiply(rel));
    else { const X = ga.matrixWorld.clone().multiply(rel.clone().invert()); setWorld(gb, X.multiply(A.mesh.matrixWorld.clone().invert()).multiply(gb.matrixWorld)); }
    const p0 = new V3().setFromMatrixPosition(before), p1 = new V3().setFromMatrixPosition(g.matrixWorld);
    return p0.distanceTo(p1);
  }
  let F = featWorld(world, fF), Mv = featWorld(world, fM); if (!F || !Mv) return -1;
  let moved = 0;
  const tgt = targetDir(m, F, Mv, swapped);
  if (tgt) {
    const a = ang(Mv.n, tgt);
    if (a > 1e-4) { rotateAbout(g, new THREE.Quaternion().setFromUnitVectors(Mv.n.clone().normalize(), tgt.normalize()), Mv.p); moved += a; Mv = featWorld(world, fM); }
  }
  const sh = targetShift(m, F, Mv, swapped);
  if (sh && sh.length() > 1e-5) { translate(g, sh); moved += sh.length(); }
  return moved;
}

// How far a mate is from holding: { mm, deg }.
export function residual(world, m) {
  if (m.t === 'path') return { mm: 0, deg: 0 };
  const feats = slotKeys(m).map(k => m[k]);
  if (feats.some(f => !f || !featWorld(world, f))) return { mm: Infinity, deg: Infinity, missing: true };
  if (isAdv(m.t)) {
    if (m.t === 'coupler' && !couplerState(world, m)) return { mm: 0, deg: 0 };
    const side = mover(world, m) || 'a', D = advDir(world, m, side), sh = advShift(world, m, side);
    return { mm: sh ? sh.length() : 0, deg: D ? ang(D.from.clone().normalize(), D.to.clone().normalize()) : 0 };
  }
  const A = featWorld(world, m.a), B = featWorld(world, m.b);
  if (m.t === 'lock') {
    if (!m.rel) return { mm: 0, deg: 0 };
    const want = B.mesh.matrixWorld.clone().multiply(new M4().fromArray(m.rel));
    const ga = world.rt.get(m.a.id).g;
    const p0 = new V3().setFromMatrixPosition(want), p1 = new V3().setFromMatrixPosition(ga.matrixWorld);
    const q0 = new THREE.Quaternion().setFromRotationMatrix(want), q1 = new THREE.Quaternion().setFromRotationMatrix(ga.matrixWorld);
    return { mm: p0.distanceTo(p1), deg: q0.angleTo(q1) / D2R };
  }
  // measure with b as the reference (unswapped form)
  const F = B, Mv = A;
  const tgt = targetDir(m, F, Mv, false);
  const deg = tgt ? ang(Mv.n, tgt.normalize()) : 0;
  const sh = targetShift(m, F, Mv, false);
  return { mm: sh ? sh.length() : 0, deg };
}

// Relative transform for a lock mate, taken from the current poses.
export function lockRel(world, m) {
  const B = featWorld(world, m.b), ga = world.rt.get(m.a.id)?.g;
  if (!B || !ga) return null;
  return B.mesh.matrixWorld.clone().invert().multiply(ga.matrixWorld).toArray();
}
// Current distance (mm, unswapped form) or angle (°) between the first two selections, for Limit mates' defaults.
export function measure(world, m) {
  const A = featWorld(world, m.a), B = featWorld(world, m.b); if (!A || !B) return null;
  return { mm: A.p.clone().sub(B.p).dot(B.n), deg: ang(A.n, B.n.clone().multiplyScalar(m.s || 1)) };
}

// Solve all mates. Returns { [mateId]: { ok, mm, deg, why } } and writes moved poses back to items.
export function solveMates(world, doc, passes = 12) {
  const ms = (doc.mates || []);
  const out = {};
  if (!ms.length) return out;
  world.root.updateMatrixWorld(true);
  const moved = new Set();
  for (let k = 0; k < passes; k++) {
    let tot = 0;
    for (const m of ms) {
      const info = moverInfo(world, m); if (!info) continue;
      const d = applyMate(world, m);
      if (d > 1e-6) { tot += d; moved.add(info.id); }
    }
    if (tot < 1e-4) break;
  }
  for (const id of moved) { const it = world.item(id); if (it) world.readBack(it, true); }
  for (const m of ms) {
    const r = residual(world, m);
    const ok = r.mm <= TOL.mm && r.deg <= TOL.deg;
    out[m.id] = { ok, mm: r.mm, deg: r.deg, why: r.missing ? 'missing' : ok ? '' : mover(world, m) ? 'conflict' : 'fixed' };
  }
  return out;
}

// Keep only well-formed mates whose components exist.
export function fixMates(list, ids) {
  if (!Array.isArray(list)) return [];
  const okF = f => f && ids.has(String(f.id)) && (f.auto === 'up' || f.auto === 'down' || (Number.isInteger(f.mi) && (f.k === 'plane' || f.k === 'axis') && Array.isArray(f.n) && f.n.length === 3 && (f.p == null || (Array.isArray(f.p) && f.p.length === 3))));
  const cf = f => f.auto ? { id: String(f.id), auto: f.auto, ...(f.grp ? { grp: String(f.grp) } : {}) } : { id: String(f.id), mi: f.mi, k: f.k, n: f.n.map(x => +x || 0), ...(f.p ? { p: f.p.map(x => +x || 0) } : {}) };
  const nums = (a, n) => Array.isArray(a) && a.length === n ? a.map(x => +x || 0) : null;
  return list.filter(m => m && MATE[m.t] && !MATE[m.t].na && slotKeys(m).every(k => okF(m[k])) && (m.t === 'width' ? m.a.id === m.b.id && m.c.id === m.d.id && m.a.id !== m.c.id : m.a.id !== m.b.id)).map(m => {
    const o = { id: String(m.id || ('m' + Math.random().toString(36).slice(2, 8))), t: m.t };
    for (const k of slotKeys(m)) o[k] = cf(m[k]);
    o.s = +m.s < 0 ? -1 : 1;
    for (const f of MATE[m.t].f || []) o[f.m] = +m[f.m] || 0;
    if (m.t === 'coupler' && !Number.isFinite(+m.v)) o.v = 1;
    if (m.t === 'lock' && nums(m.rel, 16)) o.rel = nums(m.rel, 16);
    if (m.t === 'coupler' && nums(m.ref, 12)) o.ref = nums(m.ref, 12);
    return o;
  });
}
