// Measure, the geometry (DOM-free, no three.js, so it runs and is tested on Node): what one entity is
// (length, area, radius...) and what lies between two (minimum distance with the two closest points,
// centre distance, dX/dY/dZ, normal distance, angle), as SolidWorks' Measure tool shows them.
//
// An entity is plain data in one frame (mm, Z up), built by src/mates/measure.js from a picked feature:
//   { kind: 'vertex' | 'point' | 'origin' | 'line' | 'circle' | 'plane' | 'cylinder',
//     center: [x,y,z],            the point the centre distance is measured from
//     n?: [x,y,z],                plane: its normal; line, circle, cylinder: the direction of its axis
//     p?: [x,y,z],                a point on the plane or on the axis (default center)
//     r?: number,                 circle and cylinder radius
//     surface?: 'cylinder'|'cone', curve facets: sag? (mm, the most the facets lie off the true surface)
//     pts?: [[x,y,z]], segs?: [[a, b]], tris?: [[a, b, c]],   what it is made of, for the minimum distance
//     ...info (length, area, start, end, full) }
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const unit = a => { const l = len(a); return l > 1e-12 ? mul(a, 1 / l) : [0, 0, 0]; };
const clamp01 = x => x < 0 ? 0 : x > 1 ? 1 : x;
export const V = { sub, add, mul, dot, cross, len, dist, unit };

// ---- closest points between primitives (Ericson, Real-Time Collision Detection, 5.1)
function ptSeg(p, a, b) {
  const ab = sub(b, a), l2 = dot(ab, ab), t = l2 > 1e-18 ? clamp01(dot(sub(p, a), ab) / l2) : 0;
  return add(a, mul(ab, t));
}
function ptTri(p, a, b, c) {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a);
  const d1 = dot(ab, ap), d2 = dot(ac, ap); if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp); if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) return add(a, mul(ab, d1 / (d1 - d3)));
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp); if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) return add(a, mul(ac, d2 / (d2 - d6)));
  const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return add(b, mul(sub(c, b), (d4 - d3) / ((d4 - d3) + (d5 - d6))));
  const den = 1 / (va + vb + vc); return add(a, add(mul(ab, vb * den), mul(ac, vc * den)));
}
function segSeg(p1, q1, p2, q2) {
  const d1 = sub(q1, p1), d2 = sub(q2, p2), r = sub(p1, p2), a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r);
  let s, t;
  if (a <= 1e-18 && e <= 1e-18) return [p1, p2];
  if (a <= 1e-18) { s = 0; t = clamp01(f / e); }
  else {
    const c = dot(d1, r);
    if (e <= 1e-18) { t = 0; s = clamp01(-c / a); }
    else {
      const b = dot(d1, d2), den = a * e - b * b;
      s = den > 1e-18 ? clamp01((b * f - c * e) / den) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = clamp01(-c / a); } else if (t > 1) { t = 1; s = clamp01((b - c) / a); }
    }
  }
  return [add(p1, mul(d1, s)), add(p2, mul(d2, t))];
}
// Where segment p-q crosses triangle a-b-c, or null.
function segTri(p, q, a, b, c) {
  const ab = sub(b, a), ac = sub(c, a), qp = sub(p, q), n = cross(ab, ac), d = dot(qp, n);
  if (Math.abs(d) < 1e-14) return null;
  const ap = sub(p, a), t = dot(ap, n) / d; if (t < 0 || t > 1) return null;
  const e = cross(qp, ap), v = dot(ac, e) / d; if (v < 0 || v > 1) return null;
  const w = -dot(ab, e) / d; if (w < 0 || v + w > 1) return null;
  return add(p, mul(sub(q, p), t));
}
// The closest points of two primitives (a point, a segment or a triangle: arrays of 1, 2 or 3 points).
function primPair(A, B) {
  let best = null;
  const take = (pa, pb) => { const d = dist(pa, pb); if (!best || d < best[0]) best = [d, pa, pb]; };
  if (A.length === 1 && B.length === 1) take(A[0], B[0]);
  else if (A.length === 1) take(A[0], B.length === 2 ? ptSeg(A[0], B[0], B[1]) : ptTri(A[0], B[0], B[1], B[2]));
  else if (B.length === 1) take(A.length === 2 ? ptSeg(B[0], A[0], A[1]) : ptTri(B[0], A[0], A[1], A[2]), B[0]);
  else {
    const eA = A.length === 2 ? [[A[0], A[1]]] : [[A[0], A[1]], [A[1], A[2]], [A[2], A[0]]];
    const eB = B.length === 2 ? [[B[0], B[1]]] : [[B[0], B[1]], [B[1], B[2]], [B[2], B[0]]];
    for (const [p, q] of eA) for (const [r, s] of eB) { const [x, y] = segSeg(p, q, r, s); take(x, y); }
    if (B.length === 3) { for (const p of A) take(p, ptTri(p, B[0], B[1], B[2])); for (const [p, q] of eA) { const x = segTri(p, q, B[0], B[1], B[2]); if (x) take(x, x); } }
    if (A.length === 3) { for (const p of B) take(ptTri(p, A[0], A[1], A[2]), p); for (const [p, q] of eB) { const x = segTri(p, q, A[0], A[1], A[2]); if (x) take(x, x); } }
  }
  return best;
}
const prims = E => [...(E.pts || []).map(p => [p]), ...(E.segs || []), ...(E.tris || [])];
function bound(P) {
  const c = P.length === 1 ? P[0] : mul(P.reduce((s, p) => add(s, p), [0, 0, 0]), 1 / P.length);
  return { P, c, r: Math.max(...P.map(p => dist(p, c))) };
}
// Minimum distance between two entities from what they are made of: { d, a, b } (the closest points), or
// null when either is made of nothing. Pairs are tried nearest first and the search stops once no pair
// left can be nearer (bounding spheres), so faces of a few hundred triangles stay quick.
export function closest(A, B) {
  const PA = prims(A).map(bound), PB = prims(B).map(bound);
  if (!PA.length || !PB.length) return null;
  const pairs = [];
  for (const x of PA) for (const y of PB) pairs.push([dist(x.c, y.c) - x.r - y.r, x, y]);
  pairs.sort((u, v) => u[0] - v[0]);
  let best = null;
  for (const [lb, x, y] of pairs) {
    if (best && lb > best[0]) break;
    const r = primPair(x.P, y.P); if (!best || r[0] < best[0]) best = r;
    if (best[0] === 0) break;
  }
  return { d: best[0], a: best[1], b: best[2] };
}

// ---- what lies between two entities
const AXIAL = new Set(['line', 'circle', 'cylinder']), POINT = new Set(['vertex', 'point', 'origin']);
const DEG = 180 / Math.PI;
const acosD = x => Math.acos(Math.max(-1, Math.min(1, x))) * DEG;
const onAxis = E => E.p || E.center;
// The point of line (o, u) nearest q.
const foot = (q, o, u) => add(o, mul(u, dot(sub(q, o), u)));
// Distance between two lines (o1,u1) and (o2,u2), parallel or not.
function lineLine(o1, u1, o2, u2) {
  const c = cross(u1, u2), l = len(c);
  if (l < 1e-9) return len(sub(sub(o2, o1), mul(u1, dot(sub(o2, o1), u1))));
  return Math.abs(dot(sub(o2, o1), c)) / l;
}
// The exact minimum distance where the curved surface makes the facets' answer a little long: a cylinder
// or a circle against a point, a plane or another axis parallel to it. Taken only when it agrees with the
// facets within their sag, so a face lying off to one side keeps the facets' answer.
function exact(A, B, m) {
  const sag = (A.sag || 0) + (B.sag || 0) + 1e-3;
  const cand = [];
  const one = (X, Y, flip) => {
    const put = (d, pa, pb) => cand.push(flip ? { d, a: pb, b: pa } : { d, a: pa, b: pb });
    if (X.kind === 'plane' && Y.kind === 'plane' && Math.abs(Math.abs(dot(X.n, Y.n)) - 1) < 1e-9 && !flip) {
      const h = dot(sub(m.b, onAxis(X)), X.n), pb = m.b; put(Math.abs(h), sub(pb, mul(X.n, h)), pb);
    }
    if (X.kind === 'plane' && POINT.has(Y.kind)) { const h = dot(sub(Y.center, onAxis(X)), X.n); put(Math.abs(h), sub(Y.center, mul(X.n, h)), Y.center); }
    if (X.kind === 'cylinder' && X.surface !== 'cone') {
      const o = onAxis(X), u = X.n;
      if (POINT.has(Y.kind)) { const q = Y.center, f = foot(q, o, u), rho = dist(q, f); if (rho > 1e-9) put(Math.abs(rho - X.r), add(f, mul(unit(sub(q, f)), X.r)), q); }
      if (Y.kind === 'plane' && Math.abs(dot(u, Y.n)) < 1e-9) {
        const h = dot(sub(o, onAxis(Y)), Y.n);
        if (Math.abs(h) >= X.r) { const f = foot(m.a, o, u), s = Math.sign(h) || 1, pa = sub(f, mul(Y.n, s * X.r)); put(Math.abs(h) - X.r, pa, sub(pa, mul(Y.n, s * (Math.abs(h) - X.r)))); }
      }
      if ((Y.kind === 'line' || (Y.kind === 'cylinder' && Y.surface !== 'cone')) && Math.abs(Math.abs(dot(u, Y.n)) - 1) < 1e-9 && !(Y.kind === 'cylinder' && flip)) {
        const rY = Y.kind === 'cylinder' ? Y.r : 0, f = foot(m.a, o, u), g = foot(f, onAxis(Y), Y.n), w = unit(sub(g, f)), c = dist(f, g);
        if (c >= X.r + rY && c > 1e-9) put(c - X.r - rY, add(f, mul(w, X.r)), sub(g, mul(w, rY)));
      }
    }
    if (X.kind === 'circle' && POINT.has(Y.kind)) {
      const q = Y.center, h = dot(sub(q, X.center), X.n), inPl = sub(q, mul(X.n, h)), rv = sub(inPl, X.center), rho = len(rv);
      if (rho > 1e-9) { const pa = add(X.center, mul(unit(rv), X.r)); put(dist(pa, q), pa, q); }
    }
  };
  one(A, B, false); one(B, A, true);
  let out = m;
  for (const c of cand) if (c.d <= m.d + 1e-9 && m.d - c.d <= sag && c.d < out.d + 1e-12) out = c;
  return out;
}

// What one entity is, as plain JSON for the PropertyManager and the API (mm, mm², degrees).
const R = (x, k = 1e6) => { const v = Math.round(x * k) / k; return Object.is(v, -0) ? 0 : v; };
const R3 = a => a.map(x => R(x));
export function info(E) {
  const o = { kind: E.kind };
  if (POINT.has(E.kind)) o.point = R3(E.center);
  if (E.kind === 'line') Object.assign(o, { length: R(E.length), start: R3(E.start), end: R3(E.end), dir: R3(E.n), mid: R3(E.center) });
  if (E.kind === 'circle') Object.assign(o, { radius: R(E.r), diameter: R(2 * E.r), center: R3(E.center), axis: R3(E.n), length: R(E.length), full: !!E.full });
  if (E.kind === 'plane') Object.assign(o, { normal: R3(E.n), center: R3(E.center), ...(E.area != null ? { area: R(E.area) } : {}) });
  if (E.kind === 'cylinder') Object.assign(o, { surface: E.surface || 'cylinder', radius: R(E.r), ...(E.surface !== 'cone' ? { diameter: R(2 * E.r) } : {}), axis: R3(E.n), center: R3(E.center), ...(E.area != null ? { area: R(E.area) } : {}), ...(E.length != null ? { length: R(E.length) } : {}) });
  if (E.kind === 'origin' && E.rot) o.rot = E.rot.map(x => R(x, 1e4));
  return o;
}

// What lies between two entities: { distance (minimum), points: [a, b] (where it is measured), center
// (centre distance), delta: [dX, dY, dZ] (centre of B minus centre of A), normal? (perpendicular distance,
// where the two are parallel or one is a point), angle? (between faces, edges and axes, 0–90°) }.
export function between(A, B) {
  let m = closest(A, B) || { d: dist(A.center, B.center), a: A.center, b: B.center };
  m = exact(A, B, m);
  const dl = sub(B.center, A.center), out = { distance: R(m.d), points: [R3(m.a), R3(m.b)], center: R(len(dl)), delta: R3(dl) };
  // normal distance
  let nd = null;
  const pl = (P, Q) => {
    if (POINT.has(Q.kind)) return Math.abs(dot(sub(Q.center, onAxis(P)), P.n));
    if (Q.kind === 'plane') return Math.abs(Math.abs(dot(P.n, Q.n)) - 1) < 1e-6 ? Math.abs(dot(sub(Q.center, onAxis(P)), P.n)) : null;
    if (AXIAL.has(Q.kind)) return Math.abs(dot(P.n, Q.n)) < 1e-6 ? Math.abs(dot(sub(onAxis(Q), onAxis(P)), P.n)) : null;
    return null;
  };
  const ax = (P, Q) => {
    if (POINT.has(Q.kind)) return dist(Q.center, foot(Q.center, onAxis(P), P.n));
    if (AXIAL.has(Q.kind)) return Math.abs(Math.abs(dot(P.n, Q.n)) - 1) < 1e-6 ? lineLine(onAxis(P), P.n, onAxis(Q), Q.n) : null;
    return null;
  };
  if (A.kind === 'plane') nd = pl(A, B); else if (B.kind === 'plane') nd = pl(B, A);
  else if (AXIAL.has(A.kind)) nd = ax(A, B); else if (AXIAL.has(B.kind)) nd = ax(B, A);
  if (nd != null) out.normal = R(nd);
  // angle
  if (A.n && B.n && !POINT.has(A.kind) && !POINT.has(B.kind)) {
    const c = Math.abs(dot(unit(A.n), unit(B.n)));
    const mixed = (A.kind === 'plane') !== (B.kind === 'plane');
    out.angle = R(mixed ? 90 - acosD(c) : acosD(c), 1e4);
  }
  return out;
}
