// Sketch inference, the way SolidWorks does it while drawing. The pointer snaps, in this order, to
// end points, centers, intersections, midpoints and quadrants; then onto a curve or a sketch axis; then
// along dotted inference lines through existing points (and the grid). A line being drawn also snaps
// its direction: horizontal or vertical, perpendicular to the line it starts on, or tangent to the arc
// it starts on. Each snap says which relations the new point or line takes when the click lands.
// Pure functions on a sketch, so the tests can drive them without a mouse.
import * as K from '../cad/sketch.js';

export const AX = 60;          // length of the drawn sketch axes (mm)
export const SNAP_PX = 9;      // pointer distance for a point snap (screen pixels)
export const CURVE_PX = 6;     // for a curve or axis
export const ALIGN_PX = 6;     // for an inference line through a point
const DIR_TOL = Math.sin(3 * Math.PI / 180), TAN_TOL = Math.sin(4 * Math.PI / 180);
// When two snaps sit on the same spot, an existing point wins over an intersection, then midpoints and quadrants.
const RANK = { end: 0, cen: 0, int: 1, mid: 2, quad: 2 };

function segDist(p, a, b) { const u = K.sub(b, a), t = Math.max(0, Math.min(1, K.dot(K.sub(p, a), u) / (K.dot(u, u) || 1))); const q = K.add(a, K.mul(u, t)); return [K.dist(p, q), q]; }
// Closest point to p on entity e: [distance, point].
export function curveDist(e, p) {
  if (e.t === 'line') return segDist(p, e.a, e.b);
  const v = K.sub(p, e.c), l = K.len(v) || 1e-9, q = K.add(e.c, K.mul(v, e.r / l));
  if (e.t === 'arc') { const t = K.norm(Math.atan2(v[1], v[0]) - e.a0); if (t > K.arcSpan(e)) return [Infinity, q]; }
  return [Math.abs(l - e.r), q];
}

// Every point the pointer can snap to. rels use '$' for the new point; ref is set for an existing point.
export function snapPoints(sk, skip = new Set()) {
  const out = [{ q: [0, 0], kind: 'end', ref: 'O' }];
  const ents = sk.ents.filter(e => !skip.has(e.id));
  for (const e of ents) {
    for (const r of K.ptsOf(e)) out.push({ q: K.pt(sk, r), kind: r.endsWith('.c') ? 'cen' : 'end', ref: r });
    if (e.t === 'line') out.push({ q: K.mul(K.add(e.a, e.b), 0.5), kind: 'mid', rels: [['midpoint', ['$', e.id]]] });
    if (e.t === 'circle' || e.t === 'arc') for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      if (e.t === 'arc' && K.norm(a - e.a0) > K.arcSpan(e) + 1e-9) continue;
      // on the curve, and level with or straight above the center
      out.push({ q: K.polar(e.c, e.r, a), kind: 'quad', rels: [['coincident', ['$', e.id]], [i % 2 ? 'vertical' : 'horizontal', ['$', e.id + '.c']]] });
    }
  }
  const cs = ents.filter(e => e.t !== 'point');
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++)
    for (const q of K.meet(cs[i], cs[j])) out.push({ q, kind: 'int', rels: [['coincident', ['$', cs[i].id]], ['coincident', ['$', cs[j].id]]] });
  return out;
}

// Where the pointer at p (sketch mm) lands. px: mm per screen pixel. Options: skip (entity ids being drawn),
// from (points of the tool in progress, for inference lines), grid (step in mm, 0 for none), free (no
// inference lines or grid, as with Shift held).
// ext: the solid body's snap targets (modelSnaps in sketch-model.js), tried after the sketch's own points
// and curves; a snap on them carries edge (the model edge's index) and adds no relation.
// Returns {p, kind, ref, rels, lock, guides, edge}: kind is end, cen, mid, quad, int, on, align or null;
// lock is true when the point sits on existing geometry; guides are dotted inference lines [from, to].
export function infer(sk, p, px, { skip = [], from = [], grid = 0, free = false, ext = null } = {}) {
  const sk2 = new Set(skip);
  let best = null;
  for (const c of snapPoints(sk, sk2)) {
    const d = K.dist(p, c.q); if (d >= SNAP_PX * px) continue;
    const sc = d + RANK[c.kind] * 1e-3 * px;
    if (!best || sc < best.sc) best = { ...c, sc };
  }
  if (best) return { p: [...best.q], kind: best.kind, ref: best.ref || null, rels: best.ref ? [['coincident', ['$', best.ref]]] : best.rels, lock: true, guides: [] };
  const model = (q, kind, edge) => ({ p: [...q], kind, ref: null, rels: [], lock: true, guides: [], edge });
  if (ext) {
    let bm = null;
    for (const c of ext.pts) { const d = K.dist(p, c.q); if (d < SNAP_PX * px && (!bm || d + RANK[c.kind] * 1e-3 * px < bm.sc)) bm = { c, sc: d + RANK[c.kind] * 1e-3 * px }; }
    if (bm) return model(bm.c.q, bm.c.kind, bm.c.edge);
  }
  let bc = null;
  for (const e of sk.ents) {
    if (e.t === 'point' || sk2.has(e.id)) continue;
    const [d, q] = curveDist(e, p); if (d < CURVE_PX * px && (!bc || d < bc.d)) bc = { d, q, id: e.id };
  }
  if (bc) return { p: bc.q, kind: 'on', ref: bc.id, rels: [['coincident', ['$', bc.id]]], lock: true, guides: [] };
  if (ext) {
    let bs = null;
    for (const g of ext.segs) { const [d, q] = segDist(p, g.a, g.b); if (d < CURVE_PX * px && (!bs || d < bs.d)) bs = { d, q, edge: g.edge }; }
    if (bs) return model(bs.q, 'on', bs.edge);
  }
  if (Math.abs(p[1]) < CURVE_PX * px && p[0] > -2 * px && p[0] < AX) return { p: [p[0], 0], kind: 'on', ref: 'H', rels: [['coincident', ['$', 'H']]], lock: true, guides: [] };
  if (Math.abs(p[0]) < CURVE_PX * px && p[1] > -2 * px && p[1] < AX) return { p: [0, p[1]], kind: 'on', ref: 'V', rels: [['coincident', ['$', 'V']]], lock: true, guides: [] };
  if (free) return { p: [...p], kind: null, ref: null, rels: [], lock: false, guides: [] };
  // dotted inference lines: level with, or straight above or below, an existing point
  let ax = null, ay = null;
  const cands = [[0, 0]];
  for (const e of sk.ents) if (!sk2.has(e.id)) for (const r of K.ptsOf(e)) cands.push(K.pt(sk, r));
  for (const q of from) cands.push(q);
  if (ext) for (const c of ext.pts) cands.push(c.q);
  for (const q of cands) {
    const dx = Math.abs(p[0] - q[0]), dy = Math.abs(p[1] - q[1]);
    if (dx < ALIGN_PX * px && dy > SNAP_PX * px && (!ax || dx < ax.d)) ax = { d: dx, q };
    if (dy < ALIGN_PX * px && dx > SNAP_PX * px && (!ay || dy < ay.d)) ay = { d: dy, q };
  }
  const q = [...p];
  if (grid) { q[0] = Math.round(q[0] / grid) * grid; q[1] = Math.round(q[1] / grid) * grid; }
  if (ax) q[0] = ax.q[0];
  if (ay) q[1] = ay.q[1];
  const guides = [];
  if (ax) guides.push([ax.q, q]);
  if (ay) guides.push([ay.q, q]);
  return { p: q, kind: guides.length ? 'align' : null, ref: null, rels: [], lock: false, guides };
}

// The entity a line starting at the point ref continues from: the line or arc whose end it is.
export function startEnt(sk, ref) {
  if (!ref || !K.isPt(ref) || ref === 'O') return null;
  const [id, role] = ref.split('.'), e = K.ent(sk, id);
  if (!e) return null;
  if (e.t === 'line' && (role === 'a' || role === 'b')) return e;
  if (e.t === 'arc' && (role === 's' || role === 'e')) return e;
  return null;
}
// Direction inference for a line from a towards b. Returns {b, rel}: rel is [type, refs] with '$L' for the
// new line (horizontal, vertical, perpendicular or tangent), or null when the direction is free.
export function lineDir(a, b, from) {
  const d = K.sub(b, a), l = K.len(d); if (l < 1e-9) return { b, rel: null };
  const s = d[1] / l, c = d[0] / l;
  if (Math.abs(s) < DIR_TOL) return { b: [b[0], a[1]], rel: ['horizontal', ['$L']] };
  if (Math.abs(c) < DIR_TOL) return { b: [a[0], b[1]], rel: ['vertical', ['$L']] };
  if (!from) return { b, rel: null };
  let t = null, type = null;
  if (from.t === 'line') { const u = K.sub(from.b, from.a), lu = K.len(u); if (lu > 1e-9) { t = [-u[1] / lu, u[0] / lu]; type = 'perpendicular'; } }
  else if (from.t === 'arc') { const u = K.sub(a, from.c), lu = K.len(u); if (lu > 1e-9) { t = [-u[1] / lu, u[0] / lu]; type = 'tangent'; } }
  if (!t) return { b, rel: null };
  if (Math.abs(K.cross(t, [c, s])) >= TAN_TOL) return { b, rel: null };
  const k = K.dot(d, t);
  return { b: K.add(a, K.mul(t, k)), rel: [type, ['$L', from.id]] };
}
