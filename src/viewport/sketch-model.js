// The solid body's edges in a sketch, as SolidWorks does it. While a sketch tool draws, the pointer snaps
// to the body's vertices, and to the edges that lie in the sketch plane, their midpoints and centers
// (modelSnaps, fed to infer()). Convert Entities projects model edges, or the boundary of a face, into
// the sketch as lines, circles and arcs fixed in place (convertSpecs, then addSpecs).
// Works on the kernel mesh (src/cad/mesh.js): edges, lines and lineGroups, faces and groups.
import * as K from '../cad/sketch.js';
import { shown } from './body-view.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

// Per mesh: each edge's polyline (model coordinates) and the mesh size.
const meta = new WeakMap();
function metaOf(d) {
  let m = meta.get(d); if (m) return m;
  const polys = new Map(), L = d.lines, G = d.lineGroups;
  for (let g = 0; g < G.length; g += 3) {
    const s = G[g], n = G[g + 1], i = G[g + 2], pts = polys.get(i) || [];
    for (let j = s; j + 2 < s + n; j += 3) {
      const p = [L[j], L[j + 1], L[j + 2]], q = pts[pts.length - 1];
      if (!q || q[0] !== p[0] || q[1] !== p[1] || q[2] !== p[2]) pts.push(p);
    }
    polys.set(i, pts);
  }
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < d.pos.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], d.pos[i + k]); hi[k] = Math.max(hi[k], d.pos[i + k]); }
  const size = d.pos.length ? Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) : 100;
  m = { polys, tol: size * 1e-4 + 1e-4, faceEdges: new Map() };
  meta.set(d, m); return m;
}
export const edgePoly = (d, i) => metaOf(d).polys.get(i) || [];

// The body drawn now (the one picked on), or null.
export function bodyData() { const { main } = shown(); return main && main.mesh ? main.mesh : null; }

// Snap targets from the body for a sketch on plane: {pts: [{q, kind, edge}], segs: [{a, b, edge}]} in
// sketch coordinates: the edges that lie in the sketch plane, with their end points, midpoints (lines) and
// centers (circles and arcs). Edges off the plane are left out, so hidden or far geometry does not pull.
const snapCache = new WeakMap();
export function modelSnaps(plane, d = bodyData()) {
  if (!d) return null;
  const key = JSON.stringify(plane);
  let c = snapCache.get(d); if (!c) { c = new Map(); snapCache.set(d, c); }
  if (c.has(key)) return c.get(key);
  const { polys, tol } = metaOf(d), fr = K.frameOf(plane), h = p => dot(sub3(p, fr.o), fr.n);
  const pts = [], segs = [], seen = new Set();
  const addPt = (q, kind, edge) => { const k = kind + Math.round(q[0] / tol) + ',' + Math.round(q[1] / tol); if (seen.has(k)) return; seen.add(k); pts.push({ q, kind, edge }); };
  d.edges.forEach((info, i) => {
    const P3 = polys.get(i); if (!P3 || P3.length < 2) return;
    if (!P3.every(p => Math.abs(h(p)) < tol)) return;
    const P2 = P3.map(p => K.to2(plane, p)), a = P2[0], b = P2[P2.length - 1];
    if (info.k === 'line') { addPt(K.to2(plane, info.a), 'end', i); addPt(K.to2(plane, info.b), 'end', i); }
    else if (K.dist(a, b) >= tol) { addPt(a, 'end', i); addPt(b, 'end', i); }
    for (let j = 0; j + 1 < P2.length; j++) if (K.dist(P2[j], P2[j + 1]) > 1e-9) segs.push({ a: P2[j], b: P2[j + 1], edge: i });
    if (info.k === 'line') addPt(K.mul(K.add(K.to2(plane, info.a), K.to2(plane, info.b)), 0.5), 'mid', i);
    if (info.k === 'circle') addPt(K.to2(plane, info.c), 'cen', i);
  });
  const out = { pts, segs };
  c.set(key, out); return out;
}

// The edges bounding face fi: those whose polyline runs over the face's own mesh vertices.
export function faceEdges(d, fi) {
  const m = metaOf(d); if (m.faceEdges.has(fi)) return m.faceEdges.get(fi);
  const q = m.tol * 10, kp = p => Math.round(p[0] / q) + ',' + Math.round(p[1] / q) + ',' + Math.round(p[2] / q);
  const keys = new Set(), G = d.groups, idx = d.idx, P = d.pos;
  for (let g = 0; g < G.length; g += 3) if (G[g + 2] === fi) for (let j = G[g]; j < G[g] + G[g + 1]; j++) { const v = idx[j] * 3; keys.add(kp([P[v], P[v + 1], P[v + 2]])); }
  const out = [];
  for (const [i, pts] of m.polys) if (pts.length && pts.every(p => keys.has(kp(p)))) out.push(i);
  out.sort((a, b) => a - b);
  m.faceEdges.set(fi, out); return out;
}

// Sketch geometry for model edges ids projected onto plane: [{t:'line', a, b} | {t:'circle', c, r} |
// {t:'arc', c, r, a0, a1}]. A line seen end-on gives nothing; a circle in a plane parallel to the sketch
// stays a circle or an arc; any other curve becomes a chain of up to 32 lines.
export function convertSpecs(plane, ids, d = bodyData()) {
  if (!d) return [];
  const { tol } = metaOf(d), fr = K.frameOf(plane), out = [];
  for (const i of ids) {
    const info = d.edges[i], P3 = edgePoly(d, i); if (!info || P3.length < 2) continue;
    if (info.k === 'line') {
      const a = K.to2(plane, info.a), b = K.to2(plane, info.b);
      if (K.dist(a, b) > tol) out.push({ t: 'line', a, b, edge: i });
      continue;
    }
    if (info.k === 'circle' && Math.abs(Math.abs(dot(info.n, fr.n)) - 1) < 1e-6) {
      const c = K.to2(plane, info.c), r = info.r, P2 = P3.map(p => K.to2(plane, p));
      const a = P2[0], b = P2[P2.length - 1];
      if (info.full || K.dist(a, b) < tol) { out.push({ t: 'circle', c, r, edge: i }); continue; }
      const ang = p => Math.atan2(p[1] - c[1], p[0] - c[0]);
      let a0 = ang(a), a1 = ang(b);
      const m = P2[Math.floor(P2.length / 2)];
      // the arc runs counter-clockwise from a0 to a1; swap the ends when the middle of the edge is not on that side
      if (K.norm(ang(m) - a0) > K.norm(a1 - a0)) [a0, a1] = [a1, a0];
      out.push({ t: 'arc', c, r, a0, a1, edge: i });
      continue;
    }
    // any other curve, or a circle seen at an angle: a chain of lines through the projected polyline,
    // or one line when the curve is seen edge-on (all of it on one line in the sketch)
    let P2 = P3.map(p => K.to2(plane, p));
    const farFrom = q => P2.reduce((m, p) => K.dist(p, q) > K.dist(m, q) ? p : m, q);
    const fa = farFrom(P2[0]), fb = farFrom(fa), far = [fa, fb], fd = K.dist(fa, fb);
    if (fd > tol) {
      const u = K.mul(K.sub(far[1], far[0]), 1 / fd);
      if (P2.every(p => Math.abs(K.cross(u, K.sub(p, far[0]))) < tol)) { out.push({ t: 'line', a: far[0], b: far[1], edge: i }); continue; }
    } else continue;
    if (P2.length > 33) { const step = (P2.length - 1) / 32, s = []; for (let k = 0; k <= 32; k++) s.push(P2[Math.round(k * step)]); P2 = s; }
    for (let k = 0; k + 1 < P2.length; k++) if (K.dist(P2[k], P2[k + 1]) > tol) out.push({ t: 'line', a: P2[k], b: P2[k + 1], edge: i });
  }
  return out;
}

// Is there already a curve like s in the sketch?
function has(sk, s, tol) {
  const near = (p, q) => K.dist(p, q) < tol;
  return sk.ents.some(e => {
    if (e.t !== s.t) return false;
    if (s.t === 'line') return (near(e.a, s.a) && near(e.b, s.b)) || (near(e.a, s.b) && near(e.b, s.a));
    if (!near(e.c, s.c) || Math.abs(e.r - s.r) > tol) return false;
    if (s.t === 'circle') return true;
    return near(K.polar(e.c, e.r, e.a0), K.polar(s.c, s.r, s.a0)) && near(K.polar(e.c, e.r, e.a1), K.polar(s.c, s.r, s.a1));
  });
}
// Adds the specs that are not in the sketch yet, each fixed where it is. Returns the new entities.
export function addSpecs(sk, specs, cons) {
  const out = [], tol = 1e-4;
  for (const s of specs) {
    if (has(sk, s, tol)) continue;
    const e = s.t === 'line' ? K.addLine(sk, s.a, s.b, cons) : s.t === 'circle' ? K.addCircle(sk, s.c, s.r, cons) : K.addArc(sk, s.c, s.r, s.a0, s.a1, cons);
    K.constrain(sk, 'fix', [e.id]);
    out.push(e);
  }
  return out;
}
