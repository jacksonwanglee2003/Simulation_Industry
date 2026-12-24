// Coincident and Distance mates on points (vertices) and Distance between axes, as in SolidWorks:
//   Coincident  point–point (the points meet), point–plane (the point on the face's plane),
//               point–axis (the point on the line of an axis or straight edge)
//   Distance    point–point, point–axis (distance from the line), point–plane (offset from the plane, on
//               the side the point is, fl flips it), axis–axis (parallel, the lines that far apart),
//               axis–plane (the axis parallel to the plane, that far from it, on its side)
// Plane–plane Coincident/Distance and the other pairs stay in solver.js. No DOM.
import { V3, perpPart, rotateAbout, translate } from './geometry.js';
import * as THREE from 'three';

const kinds = (A, B) => [A.k, B.k].sort().join('-');
// Is this mate one of the pairs written here?
export function isPtMate(m, A, B) {
  if (!A || !B || (m.t !== 'coin' && m.t !== 'dist')) return false;
  if (A.k === 'point' || B.k === 'point') return true;
  return m.t === 'dist' && (kinds(A, B) === 'axis-axis' || kinds(A, B) === 'axis-plane');
}
const sideV = m => (+m.v || 0) * (m.fl ? -1 : 1);
const perpOf = (v, n) => v.clone().sub(n.clone().multiplyScalar(v.dot(n)));
// Equations: [value, 'dir' | 'pos'], all zero when the mate holds.
export function ptRows(m, A, B) {
  const out = [], D = v => out.push([v, 'dir']), P = v => out.push([v, 'pos']);
  const dist = m.t === 'dist', v = +m.v || 0;
  const pl = A.k === 'plane' ? A : B.k === 'plane' ? B : null, pt = A.k === 'point' ? A : B.k === 'point' ? B : null;
  const ax = A.k === 'axis' ? A : B.k === 'axis' ? B : null;
  const kk = kinds(A, B);
  if (kk === 'point-point') {
    const d = A.p.clone().sub(B.p);
    if (dist) P(d.length() - v); else { P(d.x); P(d.y); P(d.z); }
  } else if (kk === 'plane-point') {
    const n = pl.n.clone().normalize(), off = pt.p.clone().sub(pl.p).dot(n) * (pl === B ? 1 : -1);
    P(off - (dist ? sideV(m) : 0));
  } else if (kk === 'axis-point') {
    const n = ax.n.clone().normalize(), r = perpOf(pt.p.clone().sub(ax.p), n);
    if (dist) P(r.length() - v); else { P(r.x); P(r.y); P(r.z); }
  } else if (kk === 'axis-axis') {
    const na = A.n.clone().normalize(), nb = B.n.clone().normalize(), c = na.clone().cross(nb);
    D(c.x); D(c.y); D(c.z);
    P(perpOf(A.p.clone().sub(B.p), nb).length() - v);
  } else if (kk === 'axis-plane') {
    const n = pl.n.clone().normalize();
    D(ax.n.clone().normalize().dot(n));
    P(ax.p.clone().sub(pl.p).dot(n) * (pl === B ? 1 : -1) - sideV(m));
  }
  return out;
}
// The side a Distance from a plane starts on: the side the point or axis is on now (fl = 1: behind it).
export function ptSide(m, A, B) {
  const pl = A.k === 'plane' ? A : B.k === 'plane' ? B : null, o = pl === A ? B : A;
  if (!pl || o.k === 'plane') return 0;
  return o.p.clone().sub(pl.p).dot(pl.n.clone().normalize()) * (pl === B ? 1 : -1) < -1e-9 ? 1 : 0;
}
// Snap the moving side g (its feature Mv, the other F; mvIsA: the moving feature is m.a) onto the mate,
// as the solver's first pass does. Returns how far it moved (mm + deg).
export function ptApply(m, g, Mv, F, mvIsA, refeat) {
  const dist = m.t === 'dist', v = +m.v || 0;
  let moved = 0;
  const shift = d => { if (d && d.length() > 1e-7) { translate(g, d); moved += d.length(); } };
  const turn = (from, to, piv) => { const a = from.clone().normalize(), b = to.clone().normalize(), c = a.dot(b); if (c > 1 - 1e-12) return; rotateAbout(g, new THREE.Quaternion().setFromUnitVectors(a, b), piv); moved += Math.acos(Math.max(-1, Math.min(1, c))) * 180 / Math.PI; };
  const kk = kinds(Mv, F);
  const A = mvIsA ? Mv : F, B = mvIsA ? F : Mv;
  if (kk === 'axis-axis') { const want = F.n.clone().multiplyScalar(Mv.n.dot(F.n) < 0 ? -1 : 1); turn(Mv.n, want, Mv.p); Mv = refeat(); }
  if (kk === 'axis-plane') {
    if (Mv.k === 'axis') turn(Mv.n, perpPart(Mv.n, F.n), Mv.p); else turn(Mv.n, perpPart(Mv.n, F.n), Mv.p);
    Mv = refeat();
  }
  const sgn = mvIsA ? 1 : -1; // moving a by d changes (A − B) by +d, moving b by −d
  if (kk === 'point-point') {
    const d = A.p.clone().sub(B.p), L = d.length();
    if (!dist) return shift(F.p.clone().sub(Mv.p)), moved;
    const u = L > 1e-9 ? d.clone().divideScalar(L) : new V3(1, 0, 0);
    shift(u.multiplyScalar((v - L) * sgn)); return moved;
  }
  const pl = Mv.k === 'plane' ? Mv : F.k === 'plane' ? F : null;
  if (pl) { // point–plane, axis–plane
    const n = pl.n.clone().normalize(), o = pl === Mv ? F : Mv;
    const plIsB = (pl === F) === mvIsA; // the plane is m.b
    const cur = o.p.clone().sub(pl.p).dot(n) * (plIsB ? 1 : -1), want = dist ? sideV(m) : 0;
    // moving o along n by t changes cur by t·(plIsB ? 1 : −1); moving the plane does the opposite
    const t = (want - cur) * (plIsB ? 1 : -1) * (o === Mv ? 1 : -1);
    shift(n.multiplyScalar(t)); return moved;
  }
  // point–axis, axis–axis: the perpendicular from the axis line to the other point
  const axF = Mv.k === 'axis' && F.k !== 'axis' ? Mv : F, oth = axF === Mv ? F : Mv;
  const n = axF.n.clone().normalize(), r = perpOf(oth.p.clone().sub(axF.p), n), L = r.length();
  const want = dist ? v : 0, u = L > 1e-9 ? r.clone().divideScalar(L) : perpPart(new V3(1, 0.3, 0.2), n);
  const d = u.multiplyScalar(want - L); // moves the other point away from the line
  shift(oth === Mv ? d : d.negate());
  return moved;
}
