// Advanced mates (Profile Center, Symmetric, Width, Path, Limit Distance/Angle) and the
// Linear/Linear Coupler: the direction and offset each one asks of the moving part.
import * as THREE from 'three';
import { featWorld } from './features.js';
import { D2R, V3, ang, clamp, perpPart, rotateAbout, slotKeys, translate } from './geometry.js';
import { activeMates } from './sub.js';

// The direction of another mate of component id that is square to u (the normal of the face it sits on, the
// axis it turns about), or null. Used where a turn has no single axis: a half turn, or tilting a face away
// from a parallel one for an Angle mate. Turning about that direction keeps the other mate holding.
export function otherAxis(world, m, id, u) {
  for (const o of world.doc ? activeMates(world.doc) : []) {
    if (o === m || o.id === m.id) continue;
    for (const k of slotKeys(o)) {
      const f = o[k]; if (!f || f.id !== id) continue;
      const F = featWorld(world, f); if (F && Math.abs(F.n.dot(u)) < 1e-3) return F.n.clone().normalize();
    }
  }
  return null;
}
// Rotation taking direction u to v (both unit), about otherAxis when it is a half turn.
export function turn(world, m, id, u, v) {
  if (u.dot(v) > -0.9999) return new THREE.Quaternion().setFromUnitVectors(u, v);
  const N = otherAxis(world, m, id, u);
  return N ? new THREE.Quaternion().setFromAxisAngle(N, Math.PI) : new THREE.Quaternion().setFromUnitVectors(u, v);
}
// Unit direction square to n to tilt it toward, for a turn away from base: square to another mate's direction when there is one.
export function tiltDir(world, m, id, n, base) {
  if (Math.abs(n.dot(base)) > 0.9999) { const N = otherAxis(world, m, id, n); if (N) return N.clone().cross(base).normalize(); }
  return perpPart(n, base);
}

// Reference frame a coupler measures travel in: the top of the assembly the component sits in, or the ground.
function couplerFrame(world, id) {
  const it = world.item(id); if (!it || !it.parent) return world.root;
  let top = it; for (let k = 0; k < 64 && top.parent && world.item(top.parent.id); k++) top = world.item(top.parent.id);
  const r = world.rt.get(top.id); return r ? r.g : world.root;
}
function inFrame(world, f) {
  const W = featWorld(world, f); if (!W) return null;
  const fr = couplerFrame(world, f.id); fr.updateWorldMatrix(true, false);
  const inv = fr.matrixWorld.clone().invert();
  return { p: W.p.clone().applyMatrix4(inv), n: W.n.clone().transformDirection(inv), fr };
}
// Start positions for a Linear/Linear Coupler, taken from the current poses.
export function couplerRef(world, m) {
  const A = inFrame(world, m.a), B = inFrame(world, m.b); if (!A || !B) return null;
  return [...A.p.toArray(), ...A.n.toArray(), ...B.p.toArray(), ...B.n.toArray()].map(x => Math.round(x * 1e6) / 1e6);
}
export function couplerState(world, m) {
  if (!Array.isArray(m.ref) || m.ref.length !== 12) return null;
  const A = inFrame(world, m.a), B = inFrame(world, m.b); if (!A || !B) return null;
  const r = m.ref, a0 = new V3(r[0], r[1], r[2]), an = new V3(r[3], r[4], r[5]).normalize(), b0 = new V3(r[6], r[7], r[8]), bn = new V3(r[9], r[10], r[11]).normalize();
  return { da: A.p.clone().sub(a0).dot(an), db: B.p.clone().sub(b0).dot(bn), an, bn, A, B, k: (m.s || 1) * (+m.v || 0) };
}
// Shift (world) that makes the coupler hold, moving the given side.
export function couplerShift(world, m, side) {
  const c = couplerState(world, m); if (!c) return null;
  if (side === 'a') { const d = c.k * c.db - c.da; return c.an.clone().transformDirection(c.A.fr.matrixWorld).multiplyScalar(d); }
  if (Math.abs(c.k) < 1e-9) return null;
  const d = c.da / c.k - c.db; return c.bn.clone().transformDirection(c.B.fr.matrixWorld).multiplyScalar(d);
}
export function reflect(P, O) {
  const n = O.n.clone().sub(P.n.clone().multiplyScalar(2 * O.n.dot(P.n))).normalize();
  const p = O.p.clone().sub(P.n.clone().multiplyScalar(2 * O.p.clone().sub(P.p).dot(P.n)));
  return { n, p, k: O.k };
}
// Rotation stage of an advanced mate: { piv, from, to } or null.
export function advDir(world, m, side) {
  const sw = side === 'b';
  if (m.t === 'profile' || m.t === 'limdist' || m.t === 'limang') {
    const Mv = featWorld(world, sw ? m.b : m.a), F = featWorld(world, sw ? m.a : m.b); if (!Mv || !F) return null;
    const base = F.n.clone().multiplyScalar(m.s || 1);
    if (m.t !== 'limang') return { piv: Mv.p, from: Mv.n, to: base };
    const th = ang(Mv.n, base), lo = Math.min(+m.v || 0, +m.v2 || 0), hi = Math.max(+m.v || 0, +m.v2 || 0), c = clamp(th, lo, hi);
    if (Math.abs(c - th) < 1e-6) return null;
    const u = tiltDir(world, m, (sw ? m.b : m.a).id, Mv.n, base), r = c * D2R;
    return { piv: Mv.p, from: Mv.n, to: base.multiplyScalar(Math.cos(r)).add(u.multiplyScalar(Math.sin(r))).normalize() };
  }
  if (m.t === 'sym') {
    const Mv = featWorld(world, sw ? m.b : m.a), O = featWorld(world, sw ? m.a : m.b), P = featWorld(world, m.c); if (!Mv || !O || !P) return null;
    return { piv: Mv.p, from: Mv.n, to: reflect(P, O).n };
  }
  if (m.t === 'width') {
    const T1 = featWorld(world, sw ? m.a : m.c), T2 = featWorld(world, sw ? m.b : m.d), W1 = featWorld(world, sw ? m.c : m.a); if (!T1 || !T2 || !W1) return null;
    const n = W1.n.clone(); if (T1.n.dot(n) < 0) n.negate();
    return { piv: T1.p.clone().add(T2.p).multiplyScalar(0.5), from: T1.n, to: n };
  }
  return null;
}
// Translation stage of an advanced mate (world vector) or null.
export function advShift(world, m, side) {
  const sw = side === 'b';
  if (m.t === 'coupler') return couplerShift(world, m, side);
  if (m.t === 'profile' || m.t === 'limdist') {
    const Mv = featWorld(world, sw ? m.b : m.a), F = featWorld(world, sw ? m.a : m.b); if (!Mv || !F) return null;
    const flip = sw && (m.s || 1) > 0, cur = Mv.p.clone().sub(F.p).dot(F.n);
    if (m.t === 'profile') { const d = (flip ? -1 : 1) * (+m.v || 0); return F.p.clone().add(F.n.clone().multiplyScalar(d)).sub(Mv.p); }
    let lo = Math.min(+m.v || 0, +m.v2 || 0), hi = Math.max(+m.v || 0, +m.v2 || 0);
    if (flip) [lo, hi] = [-hi, -lo];
    const c = clamp(cur, lo, hi); return Math.abs(c - cur) < 1e-9 ? null : F.n.clone().multiplyScalar(c - cur);
  }
  if (m.t === 'sym') {
    const Mv = featWorld(world, sw ? m.b : m.a), O = featWorld(world, sw ? m.a : m.b), P = featWorld(world, m.c); if (!Mv || !O || !P) return null;
    const R = reflect(P, O), d = R.p.clone().sub(Mv.p);
    return Mv.k === 'plane' ? R.n.clone().multiplyScalar(d.dot(R.n)) : d.sub(R.n.clone().multiplyScalar(d.dot(R.n)));
  }
  if (m.t === 'width') {
    const T1 = featWorld(world, sw ? m.a : m.c), T2 = featWorld(world, sw ? m.b : m.d), W1 = featWorld(world, sw ? m.c : m.a), W2 = featWorld(world, sw ? m.d : m.b);
    if (!T1 || !T2 || !W1 || !W2) return null;
    const n = W1.n.clone().normalize();
    const mw = W1.p.clone().add(W2.p).multiplyScalar(0.5).dot(n), mt = T1.p.clone().add(T2.p).multiplyScalar(0.5).dot(n);
    return n.multiplyScalar(mw - mt);
  }
  return null;
}
export function moveBy(world, g, side, m) {
  let moved = 0;
  const D = advDir(world, m, side);
  if (D) { const a = ang(D.from.clone().normalize(), D.to.clone().normalize()); if (a > 1e-4) { rotateAbout(g, turn(world, m, g.userData.root, D.from.clone().normalize(), D.to.clone().normalize()), D.piv); moved += a; } }
  const sh = advShift(world, m, side);
  if (sh && sh.length() > 1e-5) { translate(g, sh); moved += sh.length(); }
  return moved;
}
