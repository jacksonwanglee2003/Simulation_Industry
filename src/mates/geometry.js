// Geometry helpers for the mate solver: which part moves, world transforms, rotate and translate.
import * as THREE from 'three';

export const V3 = THREE.Vector3, M4 = THREE.Matrix4, D2R = Math.PI / 180;

export const ang = (a, b) => Math.acos(Math.max(-1, Math.min(1, a.dot(b)))) / D2R;
function anyPerp(n) { const v = Math.abs(n.z) < 0.9 ? new V3(0, 0, 1) : new V3(1, 0, 0); return v.sub(n.clone().multiplyScalar(v.dot(n))).normalize(); }
export function perpPart(v, n) { const u = v.clone().sub(n.clone().multiplyScalar(v.dot(n))); return u.lengthSq() < 1e-10 ? anyPerp(n) : u.normalize(); }
export const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

export function isAncestorOrSelf(world, x, o) {
  if (x === o) return true;
  for (let c = world.item(o); c && c.parent; c = world.item(c.parent.id)) if (c.parent.id === x) return true;
  return false;
}
// The two groups of selections: side 'a' (moves first if it can) and side 'b'. Other references never move.
export function groups(m) {
  if (m.t === 'width') return { a: [m.c, m.d], b: [m.a, m.b], ref: [] };
  if (m.t === 'hinge') return { a: [m.a, m.c], b: [m.b, m.d], ref: [] };
  return { a: [m.a], b: [m.b], ref: m.t === 'sym' ? [m.c] : [] };
}
export const slotKeys = m => m.t === 'sym' ? ['a', 'b', 'c'] : m.t === 'width' || m.t === 'hinge' ? ['a', 'b', 'c', 'd'] : ['a', 'b'];
// Which side of a mate moves: the first selection (a) unless it can't. For Width the tab moves first.
export function mover(world, m) {
  const G = groups(m);
  if (G.a.concat(G.b, G.ref).some(f => !f || !world.item(f.id))) return null;
  const can = s => {
    const x = world.item(G[s][0].id); if (!x || x.fixed) return false;
    if (m.t === 'coupler' && s === 'b' && Math.abs(+m.v || 0) < 1e-9) return false;
    const others = s === 'a' ? G.b.concat(G.ref) : G.a.concat(G.ref);
    return !others.some(f => isAncestorOrSelf(world, x.id, f.id));
  };
  return can('a') ? 'a' : can('b') ? 'b' : null;
}
// The moving component and a feature on the reference side, for the side that moves.
export function moverInfo(world, m) {
  const s = mover(world, m); if (!s) return null;
  const G = groups(m), o = s === 'a' ? 'b' : 'a';
  return { side: s, id: G[s][0].id, ref: G[o][0] };
}

export function setWorld(g, Mw) {
  const L = new M4().copy(g.parent.matrixWorld).invert().multiply(Mw);
  const s = new V3(); L.decompose(g.position, g.quaternion, s);
  g.updateMatrixWorld(true);
}
export function rotateAbout(g, q, pivot) {
  const Mw = new M4().makeTranslation(pivot.x, pivot.y, pivot.z).multiply(new M4().makeRotationFromQuaternion(q)).multiply(new M4().makeTranslation(-pivot.x, -pivot.y, -pivot.z)).multiply(g.matrixWorld);
  setWorld(g, Mw);
}
export function translate(g, d) { setWorld(g, new M4().makeTranslation(d.x, d.y, d.z).multiply(g.matrixWorld)); }

// Target direction for the moving feature, given the fixed one.
export function targetDir(m, F, Mv, swapped) {
  const nF = F.n, s = m.s || 1;
  const same = F.k === Mv.k;
  switch (m.t) {
    case 'coin': case 'dist': return same ? nF.clone().multiplyScalar(s) : perpPart(Mv.n, nF);
    case 'para': return same ? nF.clone().multiplyScalar(s) : perpPart(Mv.n, nF);
    case 'conc': return nF.clone().multiplyScalar(s);
    case 'perp': return same ? perpPart(Mv.n, nF) : nF.clone().multiplyScalar(s);
    case 'angle': { const th = (+m.v || 0) * D2R, base = nF.clone().multiplyScalar(s); const u = perpPart(Mv.n, base); return base.multiplyScalar(Math.cos(th)).add(u.multiplyScalar(Math.sin(th))).normalize(); }
  }
  return null;
}
// The signed offset a Distance mate between faces keeps, along the second face's normal: the distance on
// the side the part was on when the mate was made (fl: Flip Dimension puts it on the other side). Mates
// saved before the flag keep their old meaning (in front of the second face).
export const distV = m => (+m.v || 0) * (m.fl ? -1 : 1);
export function targetShift(m, F, Mv, swapped) {
  const same = F.k === Mv.k;
  if ((m.t === 'coin' || m.t === 'dist') && same && F.k === 'plane') {
    let d = m.t === 'dist' ? distV(m) : 0;
    if (swapped && (m.s || 1) > 0) d = -d;
    return F.n.clone().multiplyScalar(d - Mv.p.clone().sub(F.p).dot(F.n));
  }
  // Coincident between two circular edges: the rims meet, centre on centre (a pin seated in its hole)
  if (m.t === 'coin' && F.ek === 'circle' && Mv.ek === 'circle') return F.p.clone().sub(Mv.p);
  if (m.t === 'conc' || (m.t === 'coin' && same && F.k === 'axis')) {
    const foot = F.p.clone().add(F.n.clone().multiplyScalar(Mv.p.clone().sub(F.p).dot(F.n)));
    return foot.sub(Mv.p);
  }
  if (m.t === 'coin' && !same) {
    if (F.k === 'plane') return F.n.clone().multiplyScalar(-Mv.p.clone().sub(F.p).dot(F.n));
    return Mv.n.clone().multiplyScalar(F.p.clone().sub(Mv.p).dot(Mv.n));
  }
  return null;
}
