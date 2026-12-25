// Measure, the entities: a picked feature (a face, an edge, a vertex, a cylinder axis as sim.mates.features
// gives them, a component's origin or a point) turned into the plain data src/mates/measure-core.js
// measures, in the assembly's frame (world.root: mm, Z up). Parts from the CAD kernel give their exact
// B-rep values (area, length, radius, centre of mass) and their face triangles and edge polylines for the
// minimum distance; other meshes (Layout equipment, Part templates) give the triangles of the mesh that lie
// on the picked face or round the picked axis.
//
// A feature (ref) is one of:
//   { id, mi, k, ... }            a face, axis, edge or vertex, as the mouse or sim.mates.features() picks it
//   { id, auto: 'up' | 'down' }   the top or bottom face of a component
//   { id, origin: true }          the origin of a component (its coordinate system)
//   { pt: [x, y, z] }             a point in the assembly's frame
import * as THREE from 'three';
import { featWorld } from './features.js';
import { V, between, closest, info } from './measure-core.js';

const D = 180 / Math.PI;
// The matrix from a mesh (or group) into the assembly's frame.
function toRoot(world, o) {
  world.root.updateMatrixWorld(true); o.updateWorldMatrix(true, false);
  return world.root.matrixWorld.clone().invert().multiply(o.matrixWorld);
}
const P = (M, v) => new THREE.Vector3(v[0], v[1], v[2]).applyMatrix4(M).toArray();
const Dn = (M, v) => new THREE.Vector3(v[0], v[1], v[2]).transformDirection(M).toArray();

// Triangles of a mesh (index range [i0, i1) of its index, all when none), in the assembly's frame.
function trisOf(mesh, M, i0 = 0, i1 = null) {
  const g = mesh.geometry, pos = g.attributes.position, idx = g.index;
  const n = idx ? idx.count : pos.count, end = i1 == null ? n : Math.min(n, i1), out = [];
  const at = i => { const k = idx ? idx.getX(i) : i; return P(M, [pos.getX(k), pos.getY(k), pos.getZ(k)]); };
  for (let i = i0; i + 2 < end; i += 3) out.push([at(i), at(i + 1), at(i + 2)]);
  return out;
}
const triArea = t => V.len(V.cross(V.sub(t[1], t[0]), V.sub(t[2], t[0]))) / 2;
const triN = t => V.unit(V.cross(V.sub(t[1], t[0]), V.sub(t[2], t[0])));
const centroid = t => V.mul(V.add(V.add(t[0], t[1]), t[2]), 1 / 3);
function areaCentre(tris) {
  let A = 0, c = [0, 0, 0];
  for (const t of tris) { const a = triArea(t); A += a; c = V.add(c, V.mul(centroid(t), a)); }
  return A > 1e-12 ? { area: A, center: V.mul(c, 1 / A) } : null;
}
// The extent of points along an axis (o, u): [tmin, tmax].
function span(pts, o, u) { let a = Infinity, b = -Infinity; for (const p of pts) { const t = V.dot(V.sub(p, o), u); if (t < a) a = t; if (t > b) b = t; } return [a, b]; }
// How far the facets of a round face or edge lie inside the true surface (mm): the largest gap between the
// radius and the middle of a chord (a triangle's edge, or a segment of an edge). A flat facet lies deepest under
// the surface along the middle of its chords around the axis, r·(1 − cos(Δ/2)) for a chord over the angle Δ, so this
// is the exact sag (a triangle's centroid lies only about 2/3 as deep).
function sagOf(prims, o, u, r) {
  let s = 0;
  const gap = c => { const f = V.add(o, V.mul(u, V.dot(V.sub(c, o), u))); s = Math.max(s, r - V.dist(c, f)); };
  for (const t of prims) {
    if (t.length === 3) for (let k = 0; k < 3; k++) gap(V.mul(V.add(t[k], t[(k + 1) % 3]), 0.5));
    else gap(V.mul(V.add(t[0], t[1]), 0.5));
  }
  return s;
}

// The polyline of B-rep edge ei of a CAD mesh, as segments in the assembly's frame.
function edgeSegs(c, ei, M) {
  const L = c.lines, G = c.lineGroups, out = [];
  if (!L || !G) return out;
  for (let g = 0; g < G.length; g += 3) {
    if (G[g + 2] !== ei) continue;
    for (let j = G[g]; j + 5 < G[g] + G[g + 1]; j += 3) out.push([P(M, [L[j], L[j + 1], L[j + 2]]), P(M, [L[j + 3], L[j + 4], L[j + 5]])]);
  }
  return out;
}
// The B-rep face index of a CAD feature (from fi, else matched by its point and direction).
function faceIndex(c, f) {
  if (Number.isInteger(f.fi) && c.faces[f.fi]) return f.fi;
  let best = -1, bd = Infinity;
  c.faces.forEach((x, i) => {
    if (x.k !== f.k || !x.p || !x.n) return;
    const dn = Math.abs(x.n[0] * f.n[0] + x.n[1] * f.n[1] + x.n[2] * f.n[2]); if (dn < 0.999) return;
    const d = Math.hypot(x.p[0] - f.p[0], x.p[1] - f.p[1], x.p[2] - f.p[2]); if (d < bd) { bd = d; best = i; }
  });
  return bd < 1e-3 ? best : -1;
}
function faceTris(mesh, c, fi, M) {
  const G = c.groups, out = [];
  for (let g = 0; g < G.length; g += 3) if (G[g + 2] === fi) out.push(...trisOf(mesh, M, G[g], G[g] + G[g + 1]));
  return out;
}

// The entity for a feature, or null when it is not there (any more).
export function entityOf(world, f) {
  if (!f) return null;
  if (Array.isArray(f.pt)) { const p = f.pt.map(Number); return { kind: 'point', center: p, pts: [p] }; }
  const rt = f.id != null && world.rt.get(f.id); if (!rt) return null;
  if (f.origin) {
    const M = toRoot(world, rt.g), p = new THREE.Vector3(), q = new THREE.Quaternion(); M.decompose(p, q, new THREE.Vector3());
    const e = new THREE.Euler().setFromQuaternion(q, 'ZYX'), c = p.toArray();
    return { kind: 'origin', center: c, pts: [c], rot: [e.x * D, e.y * D, e.z * D] };
  }
  const W = featWorld(world, f); if (!W) return null;
  const mesh = W.mesh, M = toRoot(world, mesh), sc = M.getMaxScaleOnAxis(), c = mesh.userData.cad;
  if (f.k === 'point') { const p = P(M, f.p); return { kind: 'vertex', center: p, pts: [p] }; }
  if (c && f.ek === 'line' && c.edges[f.edge]) {
    const e = c.edges[f.edge], a = P(M, e.a), b = P(M, e.b);
    return { kind: 'line', start: a, end: b, n: V.unit(V.sub(b, a)), p: a, center: e.m ? P(M, e.m) : V.mul(V.add(a, b), 0.5), length: e.l ? e.l * sc : V.dist(a, b), segs: [[a, b]] };
  }
  if (c && f.ek === 'circle' && c.edges[f.edge]) {
    const e = c.edges[f.edge], o = P(M, e.c), n = Dn(M, e.n), r = e.r * sc;
    const segs = edgeSegs(c, f.edge, M);
    return { kind: 'circle', center: o, p: o, n, r, length: e.l ? e.l * sc : 2 * Math.PI * r, full: e.full !== false, segs, ...(segs.length ? {} : { pts: [o] }), sag: sagOf(segs, o, n, r) };
  }
  if (c && !f.auto && (f.k === 'plane' || f.k === 'axis') && f.p) {
    const fi = faceIndex(c, f), face = fi >= 0 ? c.faces[fi] : null;
    if (face) {
      const tris = faceTris(mesh, c, fi, M), a2 = sc * sc;
      if (face.k === 'plane') { const p = P(M, face.p); return { kind: 'plane', center: p, p, n: Dn(M, face.n), area: face.a != null ? face.a * a2 : (areaCentre(tris) || {}).area, tris }; }
      const o = P(M, face.p), u = Dn(M, face.n), r = face.r * sc, pts = tris.flat(), [t0, t1] = pts.length ? span(pts, o, u) : [0, 0];
      return { kind: 'cylinder', surface: face.s === 'cone' ? 'cone' : 'cylinder', center: V.add(o, V.mul(u, (t0 + t1) / 2)), p: o, n: u, r, area: face.a != null ? face.a * a2 : undefined, length: t1 - t0, tris, sag: face.s === 'cone' ? 0 : sagOf(tris, o, u, r) };
    }
  }
  // other meshes: the triangles on the picked face, or round the picked axis
  const inv = world.root.matrixWorld.clone().invert(), wp = W.p.clone().applyMatrix4(inv).toArray(), wn = W.n.clone().transformDirection(inv).toArray();
  const all = trisOf(mesh, M), size = mesh.geometry.boundingSphere ? mesh.geometry.boundingSphere.radius * sc : 100;
  if (W.k === 'plane') {
    const tol = Math.max(1e-3, size * 1e-5);
    const tris = all.filter(t => triArea(t) > 1e-12 && V.dot(triN(t), wn) > 0.999 && t.every(q => Math.abs(V.dot(V.sub(q, wp), wn)) < tol));
    const ac = areaCentre(tris);
    return { kind: 'plane', center: ac ? ac.center : wp, p: wp, n: wn, ...(ac ? { area: ac.area } : {}), ...(tris.length ? { tris } : { pts: [wp] }) };
  }
  // an axis: the side of a cylinder (Layout equipment, Part templates) or a ring
  const u = V.unit(wn), o = wp, prm = mesh.geometry.parameters || {};
  if (mesh.geometry.type === 'TorusGeometry') return { kind: 'circle', center: o, p: o, n: u, r: (prm.radius || 0) * sc, length: 2 * Math.PI * (prm.radius || 0) * sc, full: true, pts: [o] };
  let side = all.filter(t => triArea(t) > 1e-12 && Math.abs(V.dot(triN(t), u)) < 0.2);
  const rad = t => { const q = centroid(t); return V.dist(q, V.add(o, V.mul(u, V.dot(V.sub(q, o), u)))); };
  let r = W.r || (mesh.geometry.type === 'CylinderGeometry' ? Math.max(prm.radiusTop || 0, prm.radiusBottom || 0) * sc : 0);
  if (!r && side.length) { const rs = side.map(t => Math.max(...t.map(q => V.dist(q, V.add(o, V.mul(u, V.dot(V.sub(q, o), u))))))).sort((a, b) => a - b); r = rs[rs.length >> 1]; }
  if (r) side = side.filter(t => Math.abs(rad(t) - r) < Math.max(1, r * 0.1));
  const pts = side.flat(), [t0, t1] = pts.length ? span(pts, o, u) : [0, 0];
  return { kind: 'cylinder', surface: 'cylinder', center: pts.length ? V.add(o, V.mul(u, (t0 + t1) / 2)) : o, p: o, n: u, r, ...(pts.length ? { length: t1 - t0, tris: side, sag: sagOf(side, o, u, r) } : { pts: [o] }) };
}

// What one or two features measure, as plain JSON: { entities: [info...], between?: {...} }, or null when a
// feature is not there.
export function measureFeats(world, feats) {
  const E = feats.map(f => entityOf(world, f));
  if (E.some(e => !e)) return null;
  return { entities: E.map(info), ...(E.length === 2 ? { between: between(E[0], E[1]) } : {}), E };
}

// The true distance (world mm) from a world point to a feature: to its face's triangles (B-rep face of a CAD part,
// or the triangles of the picked face), its edge's segments, its cylinder's side or its vertex; null when the
// feature has no geometry here. sim.mates.features({ near }) sorts by it.
export function distToFeature(world, f, q) {
  const E = entityOf(world, f); if (!E) return null;
  world.root.updateMatrixWorld(true);
  const M = world.root.matrixWorld, p = new THREE.Vector3(q[0], q[1], q[2]).applyMatrix4(M.clone().invert()).toArray();
  const c = closest(E, { kind: 'point', center: p, pts: [p] });
  return c ? c.d * M.getMaxScaleOnAxis() : null;
}
