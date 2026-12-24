// Collision Detection for Move Component ("Stop at collision", as in SolidWorks): do two parts' solids
// cut into each other? Works on the triangle meshes the viewport draws, in world coordinates, and only
// on the triangles inside the overlap of the two parts' boxes.
// Two tests, either one is a collision:
//  - an edge of one mesh passes through a triangle of the other with both its ends more than eps mm from
//    that triangle's plane;
//  - a point of one part's surface (a triangle's centre, eps mm in from the surface) lies inside the other
//    part's solid (a ray from it crosses the other's surface an odd number of times). This catches parts
//    of the same size pushed into each other, where every edge only grazes the other's faces.
// Faces that only touch (a coincident mate, a pin in a hole of the same size, whose facets differ by up to
// the mesh's deflection) are not a collision. No DOM.
import * as THREE from 'three';

const V = THREE.Vector3;
// World-space triangles of meshes (optionally only those touching box): { T: 9 numbers each, N: unit outward normal each }.
function tris(meshes, box) {
  const T = [], N = [], a = new V(), b = new V(), c = new V(), n = new V(), e = new V(), na = new V(), tb = new THREE.Box3(), nm = new THREE.Matrix3();
  for (const m of meshes) {
    const g = m.geometry, pos = g && g.attributes.position, nor = g && g.attributes.normal; if (!pos) continue;
    m.updateWorldMatrix(true, false);
    const mw = m.matrixWorld, idx = g.index, cnt = idx ? idx.count : pos.count; nm.getNormalMatrix(mw);
    for (let i = 0; i + 2 < cnt; i += 3) {
      const i0 = idx ? idx.getX(i) : i, i1 = idx ? idx.getX(i + 1) : i + 1, i2 = idx ? idx.getX(i + 2) : i + 2;
      a.fromBufferAttribute(pos, i0).applyMatrix4(mw); b.fromBufferAttribute(pos, i1).applyMatrix4(mw); c.fromBufferAttribute(pos, i2).applyMatrix4(mw);
      if (box) { tb.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c); if (!tb.intersectsBox(box)) continue; }
      n.subVectors(b, a).cross(e.subVectors(c, a)); if (n.lengthSq() < 1e-24) continue; n.normalize();
      // the outward side: the mesh's own normals where it has them (the kernel's), else the winding
      if (nor) { na.fromBufferAttribute(nor, i0).add(e.fromBufferAttribute(nor, i1)).add(e.fromBufferAttribute(nor, i2)).applyMatrix3(nm); if (na.dot(n) < 0) n.negate(); }
      T.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z); N.push(n.x, n.y, n.z);
    }
  }
  return { T: new Float64Array(T), N: new Float64Array(N) };
}
// Does segment p→q pass through the inside of triangle i of T, both ends more than eps from its plane?
function crosses(T, i, px, py, pz, qx, qy, qz, eps) {
  const ax = T[i], ay = T[i + 1], az = T[i + 2], e1x = T[i + 3] - ax, e1y = T[i + 4] - ay, e1z = T[i + 5] - az, e2x = T[i + 6] - ax, e2y = T[i + 7] - ay, e2z = T[i + 8] - az;
  let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
  const nl = Math.hypot(nx, ny, nz); if (nl < 1e-12) return false;
  nx /= nl; ny /= nl; nz /= nl;
  const dp = (px - ax) * nx + (py - ay) * ny + (pz - az) * nz, dq = (qx - ax) * nx + (qy - ay) * ny + (qz - az) * nz;
  if (!((dp > eps && dq < -eps) || (dp < -eps && dq > eps))) return false;
  const t = dp / (dp - dq), x = px + (qx - px) * t - ax, y = py + (qy - py) * t - ay, z = pz + (qz - pz) * t - az;
  const d00 = e1x * e1x + e1y * e1y + e1z * e1z, d01 = e1x * e2x + e1y * e2y + e1z * e2z, d11 = e2x * e2x + e2y * e2y + e2z * e2z;
  const d20 = x * e1x + y * e1y + z * e1z, d21 = x * e2x + y * e2y + z * e2z, den = d00 * d11 - d01 * d01;
  if (Math.abs(den) < 1e-18) return false;
  const v = (d11 * d20 - d01 * d21) / den, w = (d00 * d21 - d01 * d20) / den;
  return v > 1e-9 && w > 1e-9 && v + w < 1 - 1e-9;
}
function triHit(A, i, B, j, eps) {
  for (let k = 0; k < 3; k++) { const p = i + 3 * k, q = i + 3 * ((k + 1) % 3); if (crosses(B, j, A[p], A[p + 1], A[p + 2], A[q], A[q + 1], A[q + 2], eps)) return true; }
  for (let k = 0; k < 3; k++) { const p = j + 3 * k, q = j + 3 * ((k + 1) % 3); if (crosses(A, i, B[p], B[p + 1], B[p + 2], B[q], B[q + 1], B[q + 2], eps)) return true; }
  return false;
}
// a uniform grid of the triangles of T over a box
function grid(T, box, div = 16) {
  const s = box.getSize(new V()), cs = Math.max(s.x, s.y, s.z, 1e-3) / div, mn = box.min, cells = new Map();
  const range = i => { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let k = 0; k < 9; k++) { const c = k % 3; if (T[i + k] < lo[c]) lo[c] = T[i + k]; if (T[i + k] > hi[c]) hi[c] = T[i + k]; } return [0, 1, 2].map(c => [Math.floor((lo[c] - mn.getComponent(c)) / cs), Math.floor((hi[c] - mn.getComponent(c)) / cs)]); };
  const key = (x, y, z) => x + ',' + y + ',' + z;
  for (let j = 0; j * 9 < T.length; j++) { const r = range(j * 9); for (let x = r[0][0]; x <= r[0][1]; x++) for (let y = r[1][0]; y <= r[1][1]; y++) for (let z = r[2][0]; z <= r[2][1]; z++) { const k = key(x, y, z); (cells.get(k) || cells.set(k, []).get(k)).push(j); } }
  return { cells, range, key };
}
// Ray p + t·d (t > 0) against triangle j of T (Möller–Trumbore): crosses it?
function rayHits(T, j, p, d) {
  const i = j * 9, ax = T[i], ay = T[i + 1], az = T[i + 2], e1x = T[i + 3] - ax, e1y = T[i + 4] - ay, e1z = T[i + 5] - az, e2x = T[i + 6] - ax, e2y = T[i + 7] - ay, e2z = T[i + 8] - az;
  const hx = d.y * e2z - d.z * e2y, hy = d.z * e2x - d.x * e2z, hz = d.x * e2y - d.y * e2x, det = e1x * hx + e1y * hy + e1z * hz;
  if (Math.abs(det) < 1e-14) return false;
  const f = 1 / det, sx = p.x - ax, sy = p.y - ay, sz = p.z - az, u = f * (sx * hx + sy * hy + sz * hz); if (u < 0 || u > 1) return false;
  const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = f * (d.x * qx + d.y * qy + d.z * qz); if (v < 0 || u + v > 1) return false;
  return f * (e2x * qx + e2y * qy + e2z * qz) > 1e-9;
}
// Is a point of A's surface (inside box), eps in from it, inside the closed mesh B (all its triangles, box Bbox)?
function pointInside(A, B, Bbox, box, eps, budget) {
  const d = new V(1, 0.000731, 0.000419).normalize(), p = new V();
  // B's triangles binned by (y, z) over B's whole box, for rays running along +x
  const s = Bbox.getSize(new V()), cs = Math.max(s.y, s.z, 1e-3) / 24, mn = Bbox.min, bins = new Map(), T = B.T;
  for (let j = 0; j * 9 < T.length; j++) {
    const i = j * 9, y0 = Math.min(T[i + 1], T[i + 4], T[i + 7]), y1 = Math.max(T[i + 1], T[i + 4], T[i + 7]), z0 = Math.min(T[i + 2], T[i + 5], T[i + 8]), z1 = Math.max(T[i + 2], T[i + 5], T[i + 8]);
    for (let y = Math.floor((y0 - mn.y) / cs); y <= Math.floor((y1 - mn.y) / cs); y++) for (let z = Math.floor((z0 - mn.z) / cs); z <= Math.floor((z1 - mn.z) / cs); z++) { const k = y + ',' + z; (bins.get(k) || bins.set(k, []).get(k)).push(j); }
  }
  let tests = 0; const seen = new Set();
  for (let j = 0; j * 9 < A.T.length; j++) {
    const i = j * 9;
    p.set((A.T[i] + A.T[i + 3] + A.T[i + 6]) / 3 - A.N[j * 3] * eps, (A.T[i + 1] + A.T[i + 4] + A.T[i + 7]) / 3 - A.N[j * 3 + 1] * eps, (A.T[i + 2] + A.T[i + 5] + A.T[i + 8]) / 3 - A.N[j * 3 + 2] * eps);
    if (!box.containsPoint(p) || !Bbox.containsPoint(p)) continue;
    const L = Bbox.max.x - p.x, ya = Math.floor((p.y - mn.y) / cs), yb = Math.floor((p.y + d.y * L - mn.y) / cs), za = Math.floor((p.z - mn.z) / cs), zb = Math.floor((p.z + d.z * L - mn.z) / cs);
    seen.clear(); let cnt = 0;
    for (let y = ya; y <= yb; y++) for (let z = za; z <= zb; z++) for (const k of bins.get(y + ',' + z) || []) { if (seen.has(k)) continue; seen.add(k); if (++tests > budget) return false; if (rayHits(T, k, p, d)) cnt++; }
    if (cnt % 2 === 1) return true;
  }
  return false;
}
const meshesOf = x => Array.isArray(x) ? x.filter(o => o.isMesh && o.visible && !o.userData.nopick && o.geometry) : (() => { const out = []; x.traverseVisible(o => { if (o.isMesh && !o.userData.nopick && o.geometry) out.push(o); }); return out; })();
function boxOf(meshes) { const b = new THREE.Box3(); for (const m of meshes) { m.updateWorldMatrix(true, false); if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); b.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld)); } return b; }

// Do the solids of a and b (each a node or a list of meshes) cut into each other? budget caps the work.
export function nodesCollide(a, b, { eps = 0.25, budget = 4e6 } = {}) {
  const ma = meshesOf(a), mb = meshesOf(b); if (!ma.length || !mb.length) return false;
  const ba = boxOf(ma), bb = boxOf(mb), box = ba.clone().intersect(bb); if (box.isEmpty()) return false;
  const s = box.getSize(new V()); if (Math.min(s.x, s.y, s.z) < eps) return false; // the boxes only touch
  box.expandByScalar(eps);
  const A = tris(ma, box), B = tris(mb, box), na = A.T.length / 9;
  if (!na && !B.T.length) return false;
  // 1. edges through faces
  const G = grid(B.T, box); let tests = 0; const seen = new Set();
  for (let i = 0; i < na; i++) {
    const r = G.range(i * 9); seen.clear();
    for (let x = r[0][0]; x <= r[0][1]; x++) for (let y = r[1][0]; y <= r[1][1]; y++) for (let z = r[2][0]; z <= r[2][1]; z++) {
      for (const j of G.cells.get(G.key(x, y, z)) || []) { if (seen.has(j)) continue; seen.add(j); if (++tests > budget) return false; if (triHit(A.T, i * 9, B.T, j * 9, eps)) return true; }
    }
  }
  // 2. a surface point of one inside the other (the ray count needs each part's whole surface)
  return pointInside(A, tris(mb), bb, box, eps, budget) || pointInside(B, tris(ma), ba, box, eps, budget);
}
// The first other component the component id cuts into, or null. others: ids to test against.
export function collisionOf(world, id, others, opt) {
  const r = world.rt.get(id); if (!r) return null;
  for (const o of others) { if (o === id) continue; const q = world.rt.get(o); if (q && q.g.visible && nodesCollide(r.own, q.own, opt)) return o; }
  return null;
}
