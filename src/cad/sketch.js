// 2D sketch model, solved by FreeCAD's PlaneGCS (see gcs.js). Pure data and geometry: no DOM, no three.js.
//
// A sketch holds entities and constraints in the sketch plane's own 2D coordinates (mm):
//   line   {id:'L1', t:'line', a:[x,y], b:[x,y]}
//   circle {id:'C2', t:'circle', c:[x,y], r}
//   arc    {id:'A3', t:'arc', c:[x,y], r, a0, a1}   counter-clockwise from angle a0 to a1 (radians)
//   point  {id:'P4', t:'point', p:[x,y]}
// Any entity may carry cons:1 (construction geometry: drawn dashed, never part of a profile).
// Each entity owns its points, as in FreeCAD; a Coincident constraint joins them. A point is named by
// entity and role: 'L1.a', 'L1.b', 'C2.c', 'A3.c', 'A3.s' (start), 'A3.e' (end), 'P4.p'.
// The fixed origin point is 'O' and the fixed axes are the lines 'H' (X) and 'V' (Y).
//
// Constraints are {id:'K5', t, r:[refs], v?, o?} where v is the value of a dimension (mm, or degrees
// for an angle) and o the 2D place of its label. Types: coincident, horizontal, vertical, parallel,
// perpendicular, tangent, equal, symmetric, midpoint, concentric, coradial, collinear, distance, dx, dy, radius,
// diameter, angle, fix.

export const TAU = Math.PI * 2;
export const CON_TYPES = ['coincident', 'horizontal', 'vertical', 'parallel', 'perpendicular', 'tangent', 'equal', 'symmetric', 'midpoint', 'concentric', 'coradial', 'collinear', 'fix', 'distance', 'dx', 'dy', 'radius', 'diameter', 'angle'];
export const DIMS = new Set(['distance', 'dx', 'dy', 'radius', 'diameter', 'angle']);
export const CON_NAMES = {
  coincident: 'Coincident', horizontal: 'Horizontal', vertical: 'Vertical', parallel: 'Parallel', perpendicular: 'Perpendicular',
  tangent: 'Tangent', equal: 'Equal', symmetric: 'Symmetric', midpoint: 'Midpoint', fix: 'Fix', distance: 'Distance', dx: 'Horizontal Distance',
  dy: 'Vertical Distance', radius: 'Radius', diameter: 'Diameter', angle: 'Angle',
  concentric: 'Concentric', coradial: 'Coradial', collinear: 'Collinear',
};

export function newSketch() { return { ents: [], cons: [], n: 0 }; }
const nid = (sk, p) => p + (++sk.n);
const copy = p => [+p[0], +p[1]];
export const clone = sk => JSON.parse(JSON.stringify(sk));

// ---------- geometry helpers ----------
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const mul = (a, s) => [a[0] * s, a[1] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
export const len = a => Math.hypot(a[0], a[1]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const polar = (c, r, t) => [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)];
export const norm = t => ((t % TAU) + TAU) % TAU;
const ang = v => Math.atan2(v[1], v[0]);
// Angle t measured counter-clockwise from a0, in [0, 2π).
const along = (a0, t) => norm(t - a0);
export const arcSpan = e => { const s = norm(e.a1 - e.a0); return s < 1e-9 ? TAU : s; };

// ---------- entities ----------
export function ent(sk, id) { return sk.ents.find(e => e.id === id) || null; }
export function addLine(sk, a, b, cons) { const e = { id: nid(sk, 'L'), t: 'line', a: copy(a), b: copy(b) }; if (cons) e.cons = 1; sk.ents.push(e); return e; }
export function addCircle(sk, c, r, cons) { const e = { id: nid(sk, 'C'), t: 'circle', c: copy(c), r: +r }; if (cons) e.cons = 1; sk.ents.push(e); return e; }
export function addArc(sk, c, r, a0, a1, cons) { const e = { id: nid(sk, 'A'), t: 'arc', c: copy(c), r: +r, a0: +a0, a1: +a1 }; if (cons) e.cons = 1; sk.ents.push(e); return e; }
export function addPoint(sk, p, cons) { const e = { id: nid(sk, 'P'), t: 'point', p: copy(p) }; if (cons) e.cons = 1; sk.ents.push(e); return e; }
export function addCon(sk, t, r, v, o) {
  const k = { id: nid(sk, 'K'), t, r: [...r] };
  if (v !== undefined && v !== null) k.v = v;
  if (o) k.o = copy(o);
  if (t === 'angle' && o && angleSup(sk, k.r, o)) k.sup = 1;
  sk.cons.push(k); return k;
}
// An angle dimension measures the sector its label sits in, as SolidWorks does. The solver keeps the
// angle from the first line's direction to the second's; in the two sectors between a line and the
// other one reversed, the angle shown is its supplement (k.sup).
export function angleSup(sk, r, o) {
  const [p, q] = lineEnds(sk, r[0]), [s, t] = lineEnds(sk, r[1]);
  const u = sub(q, p), v = sub(t, s), den = cross(u, v); if (Math.abs(den) < 1e-12) return false;
  const w = sub(o, add(p, mul(u, cross(sub(s, p), v) / den)));
  return (cross(w, v) / den) * (cross(u, w) / den) < 0;
}
// The angle shown for an angle dimension, 0..180.
export const angleShown = k => k.sup ? 180 - Math.abs(k.v) : Math.abs(k.v);
// The solver value for an angle typed as shown, keeping the turn's direction.
export const angleFromShown = (k, d) => Math.sign(k.v || 1) * (k.sup ? 180 - Math.abs(d) : Math.abs(d));
// Circle (or arc) through three points, or null when they are in a line.
export function circle3(p0, p1, p2) {
  const ax = p0[0], ay = p0[1], bx = p1[0], by = p1[1], cx = p2[0], cy = p2[1];
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-9) return null;
  const a2 = ax * ax + ay * ay, b2 = bx * bx + by * by, c2 = cx * cx + cy * cy;
  const c = [(a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d, (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d];
  return { c, r: dist(c, p0) };
}
// Arc from p0 to p1 that passes through pm. Its start is p0 when that runs counter-clockwise, else p1.
export function arc3(sk, p0, p1, pm, cons) {
  const k = circle3(p0, p1, pm); if (!k) return null;
  let a0 = ang(sub(p0, k.c)), a1 = ang(sub(p1, k.c));
  const am = ang(sub(pm, k.c));
  if (along(a0, am) > along(a0, a1)) [a0, a1] = [a1, a0];
  return addArc(sk, k.c, k.r, a0, a0 + along(a0, a1), cons);
}
// Rectangle from two opposite corners: four lines, joined, two horizontal and two vertical.
export function addRect(sk, p, q, cons) {
  const c = [copy(p), [q[0], p[1]], copy(q), [p[0], q[1]]];
  const L = [0, 1, 2, 3].map(i => addLine(sk, c[i], c[(i + 1) % 4], cons));
  for (let i = 0; i < 4; i++) addCon(sk, 'coincident', [L[i].id + '.b', L[(i + 1) % 4].id + '.a']);
  addCon(sk, 'horizontal', [L[0].id]); addCon(sk, 'horizontal', [L[2].id]);
  addCon(sk, 'vertical', [L[1].id]); addCon(sk, 'vertical', [L[3].id]);
  return L;
}
// Straight slot from the two arc centers and a point on its side (which gives the width).
export function addSlot(sk, p1, p2, pw, cons) {
  const d = sub(p2, p1), l = len(d); if (l < 1e-9) return null;
  const u = mul(d, 1 / l), n = [-u[1], u[0]];
  const h = Math.max(Math.abs(dot(sub(pw, p1), n)), 1e-3);
  const t = ang(n);
  const A1 = addArc(sk, p1, h, t, t + Math.PI, cons), A2 = addArc(sk, p2, h, t + Math.PI, t + TAU, cons);
  const L1 = addLine(sk, add(p1, mul(n, h)), add(p2, mul(n, h)), cons), L2 = addLine(sk, sub(p2, mul(n, h)), sub(p1, mul(n, h)), cons);
  const C = addLine(sk, p1, p2, 1);
  addCon(sk, 'coincident', [L1.id + '.a', A1.id + '.s']); addCon(sk, 'coincident', [L1.id + '.b', A2.id + '.e']);
  addCon(sk, 'coincident', [L2.id + '.a', A2.id + '.s']); addCon(sk, 'coincident', [L2.id + '.b', A1.id + '.e']);
  for (const L of [L1, L2]) for (const A of [A1, A2]) addCon(sk, 'tangent', [L.id, A.id]);
  addCon(sk, 'equal', [A1.id, A2.id]);
  addCon(sk, 'coincident', [C.id + '.a', A1.id + '.c']); addCon(sk, 'coincident', [C.id + '.b', A2.id + '.c']);
  return [A1, A2, L1, L2, C];
}

// ---------- references ----------
// The fixed references every sketch starts with.
export const REF_PTS = { O: [0, 0], 'H.a': [0, 0], 'H.b': [1, 0], 'V.a': [0, 0], 'V.b': [0, 1] };
export const isPt = r => r === 'O' || r.includes('.');
export function kind(sk, r) {
  if (isPt(r)) return 'pt';
  if (r === 'H' || r === 'V') return 'line';
  const e = ent(sk, r); return e ? e.t : null;
}
export function pt(sk, r) {
  if (REF_PTS[r]) return REF_PTS[r];
  const [id, role] = r.split('.'), e = ent(sk, id); if (!e) return null;
  if (e.t === 'line') return role === 'a' ? e.a : role === 'b' ? e.b : null;
  if (e.t === 'point') return role === 'p' ? e.p : null;
  if (role === 'c') return e.c;
  if (e.t === 'arc') return role === 's' ? polar(e.c, e.r, e.a0) : role === 'e' ? polar(e.c, e.r, e.a1) : null;
  return null;
}
// Points an entity owns, by reference.
export function ptsOf(e) {
  return e.t === 'line' ? [e.id + '.a', e.id + '.b'] : e.t === 'point' ? [e.id + '.p'] : e.t === 'circle' ? [e.id + '.c'] : [e.id + '.c', e.id + '.s', e.id + '.e'];
}
// Line ends for a line reference, including the axes.
function lineEnds(sk, r) { return r === 'H' || r === 'V' ? [REF_PTS[r + '.a'], REF_PTS[r + '.b']] : [ent(sk, r).a, ent(sk, r).b]; }
// The entity a reference belongs to ('L1.a' -> 'L1').
export const owner = r => r.split('.')[0];
// Does constraint k mention entity id (directly or through one of its points)?
export const touches = (k, id) => k.r.some(r => owner(r) === id);

// ---------- measuring, for dimension defaults ----------
export function measure(sk, t, r) {
  const K = r.map(x => kind(sk, x));
  if (t === 'radius') return ent(sk, r[0]).r;
  if (t === 'diameter') return 2 * ent(sk, r[0]).r;
  if (t === 'angle') { const [a1, b1] = lineEnds(sk, r[0]), [a2, b2] = lineEnds(sk, r[1]); const u = sub(b1, a1), v = sub(b2, a2); return Math.atan2(cross(u, v), dot(u, v)) * 180 / Math.PI; }
  const P = r.length === 1 ? lineEnds(sk, r[0]) : null;
  const p = P ? P[0] : K[0] === 'pt' ? pt(sk, r[0]) : null, q = P ? P[1] : K[1] === 'pt' ? pt(sk, r[1]) : null;
  if (t === 'dx') return q[0] - p[0];
  if (t === 'dy') return q[1] - p[1];
  if (p && q) return dist(p, q);
  // point to line, or two parallel lines
  const [pp, lr] = K[0] === 'pt' ? [pt(sk, r[0]), r[1]] : K[1] === 'pt' ? [pt(sk, r[1]), r[0]] : [lineEnds(sk, r[1])[0], r[0]];
  const [a, b] = lineEnds(sk, lr), u = sub(b, a);
  return Math.abs(cross(u, sub(pp, a))) / len(u);
}

// Which constraints fit a selection of references (SolidWorks' Add Relations list):
//   one line: Horizontal, Vertical, Fix · one point, circle or arc: Fix
//   points (the origin too): Horizontal, Vertical, Fix, and Coincident for two
//   lines: Horizontal, Vertical, Collinear, Parallel, Equal, Fix, and Perpendicular for two
//   circles and arcs: Concentric, Coradial, Equal, Fix, and Tangent for two
//   a point and a line: Coincident, Midpoint, Fix · a point and a circle or arc: Coincident, Concentric, Fix
//   a line and a circle or arc: Tangent, Fix · two points, two lines or two circles and a center line: Symmetric
// Fix holds every selected item that is not the origin or an axis; anything else selected together offers Fix.
export const isRef = x => x === 'O' || x === 'H' || x === 'V' || x.startsWith('H.') || x.startsWith('V.');
// A sketch point picked as an entity ('P3') stands for its point ('P3.p').
export const normRef = (sk, r) => { const e = !isPt(r) && ent(sk, r); return e && e.t === 'point' ? r + '.p' : r; };
export function applicable(sk, r) {
  r = r.map(x => normRef(sk, x));
  const K = r.map(x => kind(sk, x)); if (!r.length || K.some(k => !k)) return [];
  const n = r.length, c = k => K.filter(x => x === k).length;
  const curve = k => k === 'circle' || k === 'arc', out = [];
  const pts = c('pt'), lines = c('line'), curves = K.filter(curve).length, axis = r.includes('H') || r.includes('V');
  if (n === 1) {
    if (K[0] === 'line' && !axis) out.push('horizontal', 'vertical', 'distance');
    if (curve(K[0])) out.push(K[0] === 'circle' ? 'diameter' : 'radius', K[0] === 'circle' ? 'radius' : 'diameter');
  } else if (pts === n) {
    out.push('horizontal', 'vertical');
    if (n === 2) out.push('coincident', 'distance', 'dx', 'dy');
    if (n === 3) out.push('symmetric');
  } else if (lines === n) {
    if (!axis) out.push('horizontal', 'vertical');
    out.push('collinear', 'parallel', 'equal');
    if (n === 2) {
      out.push('perpendicular', 'angle');
      const [a1, b1] = lineEnds(sk, r[0]), [a2, b2] = lineEnds(sk, r[1]);
      const u = sub(b1, a1), v = sub(b2, a2);
      if (Math.abs(cross(u, v)) < 1e-6 * len(u) * len(v)) out.push('distance');
    }
    if (n === 3 && symMirror(sk, r)) out.push('symmetric');
  } else if (curves === n) {
    out.push('concentric', 'coradial', 'equal');
    if (n === 2) out.push('tangent');
  } else if (n === 2 && pts === 1 && lines === 1) {
    out.push('coincident', 'distance'); if (!axis) out.push('midpoint');
  } else if (n === 2 && pts === 1 && curves === 1) out.push('coincident', 'concentric');
  else if (n === 2 && lines === 1 && curves === 1) out.push('tangent');
  else if (n === 3 && lines === 1 && (pts === 2 || (c('circle') === 2))) out.push('symmetric');
  if (r.some(x => !isRef(x))) out.push('fix');
  return [...new Set(out)];
}
// The center line of a Symmetric on three lines: the one construction line among them.
function symMirror(sk, r) {
  const cl = r.filter(x => kind(sk, x) === 'line' && !isRef(x) && ent(sk, x).cons);
  return cl.length === 1 ? cl[0] : null;
}
// Puts the refs of a new constraint in the order the solver mapping expects (point first, line before curve).
export function orderRefs(sk, t, r) {
  const rank = { pt: 0, line: 1, circle: 2, arc: 3, point: 0 };
  if (t === 'symmetric') {
    const ls = r.filter(x => kind(sk, x) === 'line');
    // three points: the one in the middle is the mirror, wherever it was in the picking order
    const mid = () => { const P = r.map(x => pt(sk, x)), off = i => { const [a, b] = P.filter((_, j) => j !== i); return dist(P[i], mul(add(a, b), 0.5)) / (dist(a, b) || 1); }; return r[[0, 1, 2].reduce((b, i) => off(i) < off(b) ? i : b, 2)]; };
    const m = ls.length === 3 ? symMirror(sk, r) || ls[2] : ls[0] || (r.length === 3 && r.every(x => kind(sk, x) === 'pt') ? mid() : r[2]);
    return [...r.filter(x => x !== m), m];
  }
  if (['coincident', 'tangent', 'distance', 'midpoint', 'concentric', 'coradial'].includes(t)) return [...r].sort((a, b) => rank[kind(sk, a)] - rank[kind(sk, b)]);
  // a chain of points keeps the origin first, so the relations read "... , Origin" from it
  if ((t === 'horizontal' || t === 'vertical') && r.includes('O')) return ['O', ...r.filter(x => x !== 'O')];
  return [...r];
}
// The same relation on the same items is already there.
function hasCon(sk, t, r) {
  const key = [...r].sort().join('|');
  return sk.cons.some(k => k.t === t && [...k.r].sort().join('|') === key);
}
// Adds a constraint of type t on refs r, with a dimension value taken from the geometry when none is given.
export function constrain(sk, t, r, v, o) {
  r = orderRefs(sk, t, r.map(x => normRef(sk, x)));
  // Fix stores the held points, then each circle's or arc's radius, then each arc's [start, end] angles.
  // The origin and the axes are fixed already, so a Fix that takes them in holds only the rest.
  if (t === 'fix') r = r.filter(x => !isRef(x));
  if (!r.length) return null;
  if (t === 'fix' && r.length > 1) { let k = null; for (const x of r) k = constrain(sk, t, [x], undefined, o) || k; return k; }
  if (t === 'fix') v = [].concat(...r.map(x => fixPts(sk, x).map(p => copy(pt(sk, p)))), ...r.filter(x => ['circle', 'arc'].includes(kind(sk, x))).map(x => [ent(sk, x).r]), ...r.filter(x => kind(sk, x) === 'arc').map(x => [[ent(sk, x).a0, ent(sk, x).a1]]));
  else if (DIMS.has(t) && (v === undefined || v === null)) v = Math.round(measure(sk, t, r) * 1000) / 1000;
  // Relations on more than two items go in as pairs from the first one (several lines horizontal each on
  // their own). A pair that is already there is not added twice; null when nothing was new.
  const pair = (a, b) => hasCon(sk, t, [a, b]) ? null : addCon(sk, t, [a, b]);
  const chain = () => { let k = null; for (let i = 1; i < r.length; i++) k = pair(r[0], r[i]) || k; return k; };
  if ((t === 'horizontal' || t === 'vertical') && r.every(x => kind(sk, x) === 'line')) { let k = null; for (const x of r) k = (hasCon(sk, t, [x]) ? null : addCon(sk, t, [x])) || k; return k; }
  if (['equal', 'parallel', 'collinear', 'concentric', 'coradial', 'horizontal', 'vertical'].includes(t) && r.length > 2) return chain();
  if (!DIMS.has(t) && hasCon(sk, t, r)) return null;
  if (t === 'symmetric' && r.every(x => kind(sk, x) === 'line')) {
    // which ends of the two lines face each other across the center line
    const [a1, b1] = lineEnds(sk, r[0]), [a2, b2] = lineEnds(sk, r[1]), [m0, m1] = lineEnds(sk, r[2]);
    const refl = p => { const u = sub(m1, m0), q = sub(p, m0), l2 = dot(u, u), f = add(m0, mul(u, dot(q, u) / l2)); return sub(mul(f, 2), p); };
    const sw = dist(refl(a1), b2) + dist(refl(b1), a2) < dist(refl(a1), a2) + dist(refl(b1), b2);
    const k = addCon(sk, t, r); if (sw) k.sw = 1; return k;
  }
  return addCon(sk, t, r, v, o);
}
// Points a Fix holds, for a point, line, circle or arc reference.
function fixPts(sk, r) {
  if (isPt(r)) return [r];
  const e = ent(sk, r); return e.t === 'line' ? [r + '.a', r + '.b'] : [r + '.c'];
}

// ---------- removing ----------
// Deletes entities and the constraints that mention them, and constraints by id.
export function remove(sk, ids) {
  const s = new Set(ids);
  sk.ents = sk.ents.filter(e => !s.has(e.id));
  sk.cons = sk.cons.filter(k => !s.has(k.id) && !k.r.some(r => s.has(owner(r))));
}

// ---------- to and from the solver ----------
// Builds PlaneGCS primitives. map takes each solver constraint id back to its sketch constraint.
// omit: solver constraint ids to leave out (parts of a Fix that other relations already give).
export function toPrims(sk, extra = [], omit, split) {
  const P = [], map = {};
  const point = (id, p, fixed = false) => P.push({ id, type: 'point', x: p[0], y: p[1], fixed });
  for (const [id, p] of Object.entries(REF_PTS)) point(id, p, true);
  P.push({ id: 'H', type: 'line', p1_id: 'H.a', p2_id: 'H.b' }, { id: 'V', type: 'line', p1_id: 'V.a', p2_id: 'V.b' });
  for (const e of sk.ents) {
    if (e.t === 'line') { point(e.id + '.a', e.a); point(e.id + '.b', e.b); P.push({ id: e.id, type: 'line', p1_id: e.id + '.a', p2_id: e.id + '.b' }); }
    else if (e.t === 'point') point(e.id + '.p', e.p);
    else if (e.t === 'circle') { point(e.id + '.c', e.c); P.push({ id: e.id, type: 'circle', c_id: e.id + '.c', radius: e.r }); }
    else if (e.t === 'arc') {
      point(e.id + '.c', e.c); point(e.id + '.s', polar(e.c, e.r, e.a0)); point(e.id + '.e', polar(e.c, e.r, e.a1));
      P.push({ id: e.id, type: 'arc', c_id: e.id + '.c', radius: e.r, start_angle: e.a0, end_angle: e.a0 + arcSpan(e), start_id: e.id + '.s', end_id: e.id + '.e' });
      P.push({ id: e.id + '#rules', type: 'arc_rules', a_id: e.id });
    }
  }
  // Fix goes last, so where it repeats what other relations say, the solver names the Fix as the repeat
  // and so does a relation run() split into its conditions, so the part that repeats is the one named
  const late = k => k.t === 'fix' || (split && split.has(k.id));
  for (const k of [...sk.cons.filter(k => !late(k)), ...sk.cons.filter(late), ...extra]) {
    const G = gcsOf(sk, k, split && split.has(k.id));
    G.forEach((g, i) => { g.id = k.id + '#' + i; if (omit && omit.has(g.id)) return; map[g.id] = k.id; P.push(g); });
  }
  return { prims: P, map };
}
// Solver constraints for one sketch constraint. An unknown or broken one gives none.
export function gcsOf(sk, k, split = false) {
  const r = k.r, K = r.map(x => kind(sk, x)), tmp = k.tmp ? { temporary: true } : {};
  if (K.some(x => !x)) return [];
  const pid = x => x === 'O' ? 'O' : x; // point ids are the references themselves
  const deg = Math.PI / 180, out = [];
  const T = (o) => out.push({ ...o, ...tmp });
  // Symmetric is two conditions. The solver takes them as one (p2p_symmetric); when that one is a repeat of
  // what other relations already say (both points level with the origin, then Symmetric about it), run() in
  // gcs.js asks for them split: about a point m, m is on the line p1-p2 and as far from both; about a center
  // line, both its ends are as far from p1 as from p2. Then only the repeated part is left out.
  const symP = (p1, p2, m) => {
    if (!split) return T({ type: 'p2p_symmetric_ppp', p1_id: p1, p2_id: p2, p_id: m });
    T({ type: 'point_on_line_ppp', p_id: m, lp1_id: p1, lp2_id: p2 }); T({ type: 'point_on_perp_bisector_ppp', p_id: m, lp1_id: p1, lp2_id: p2 });
  };
  const symL = (p1, p2, l) => {
    if (!split) return T({ type: 'p2p_symmetric_ppl', p1_id: p1, p2_id: p2, l_id: l });
    for (const e of ['.a', '.b']) T({ type: 'point_on_perp_bisector_ppp', p_id: l + e, lp1_id: p1, lp2_id: p2 });
  };
  switch (k.t) {
    case 'coincident':
      if (K[1] === 'pt') T({ type: 'p2p_coincident', p1_id: pid(r[0]), p2_id: pid(r[1]) });
      else if (K[1] === 'line') T({ type: 'point_on_line_pl', p_id: pid(r[0]), l_id: r[1] });
      else if (K[1] === 'circle') T({ type: 'point_on_circle', p_id: pid(r[0]), c_id: r[1] });
      else if (K[1] === 'arc') T({ type: 'point_on_arc', p_id: pid(r[0]), a_id: r[1] });
      break;
    case 'horizontal': case 'vertical': {
      const h = k.t === 'horizontal' ? 'horizontal' : 'vertical';
      if (r.length === 1) T({ type: h + '_l', l_id: r[0] }); else T({ type: h + '_pp', p1_id: pid(r[0]), p2_id: pid(r[1]) });
      break;
    }
    case 'parallel': T({ type: 'parallel', l1_id: r[0], l2_id: r[1] }); break;
    case 'collinear': // the second line's two ends lie on the first line
      T({ type: 'point_on_line_pl', p_id: pid(r[1] + '.a'), l_id: r[0] }); T({ type: 'point_on_line_pl', p_id: pid(r[1] + '.b'), l_id: r[0] });
      break;
    case 'concentric': case 'coradial': { // same center; coradial also the same radius
      const c = (x, kx) => kx === 'pt' ? pid(x) : x + '.c';
      T({ type: 'p2p_coincident', p1_id: c(r[0], K[0]), p2_id: c(r[1], K[1]) });
      if (k.t === 'coradial') {
        const s = K.join('-');
        if (s === 'circle-circle') T({ type: 'equal_radius_cc', c1_id: r[0], c2_id: r[1] });
        else if (s === 'circle-arc') T({ type: 'equal_radius_ca', c1_id: r[0], a2_id: r[1] });
        else if (s === 'arc-circle') T({ type: 'equal_radius_ca', c1_id: r[1], a2_id: r[0] });
        else if (s === 'arc-arc') T({ type: 'equal_radius_aa', a1_id: r[0], a2_id: r[1] });
      }
      break;
    }
    case 'perpendicular': T({ type: 'perpendicular_ll', l1_id: r[0], l2_id: r[1] }); break;
    case 'tangent': {
      const s = K.join('-');
      // Curves joined end to end: a tangent plus a coincident at the tangent point is degenerate for the
      // solver, so (as FreeCAD does) the joint takes an angle-via-point constraint instead.
      const j = endJoint(sk, r[0], r[1]);
      if (j) { T({ type: 'angle_via_point', crv1_id: r[0], crv2_id: r[1], p_id: j, angle: tanAngle(sk, r[0], r[1], pt(sk, j)) }); break; }
      if (s === 'line-circle') T({ type: 'tangent_lc', l_id: r[0], c_id: r[1] });
      else if (s === 'line-arc') T({ type: 'tangent_la', l_id: r[0], a_id: r[1] });
      else if (s === 'circle-circle') T({ type: 'tangent_cc', c1_id: r[0], c2_id: r[1] });
      else if (s === 'circle-arc') T({ type: 'tangent_ca', c_id: r[0], a_id: r[1] });
      else if (s === 'arc-circle') T({ type: 'tangent_ca', c_id: r[1], a_id: r[0] });
      else if (s === 'arc-arc') T({ type: 'tangent_aa', a1_id: r[0], a2_id: r[1] });
      break;
    }
    case 'equal': {
      const s = K.join('-');
      if (s === 'line-line') T({ type: 'equal_length', l1_id: r[0], l2_id: r[1] });
      else if (s === 'circle-circle') T({ type: 'equal_radius_cc', c1_id: r[0], c2_id: r[1] });
      else if (s === 'circle-arc') T({ type: 'equal_radius_ca', c1_id: r[0], a2_id: r[1] });
      else if (s === 'arc-circle') T({ type: 'equal_radius_ca', c1_id: r[1], a2_id: r[0] });
      else if (s === 'arc-arc') T({ type: 'equal_radius_aa', a1_id: r[0], a2_id: r[1] });
      break;
    }
    case 'symmetric':
      if (K[0] === 'line' && K[1] === 'line') { // two lines about a center line: their ends in pairs
        const [p, q] = k.sw ? ['b', 'a'] : ['a', 'b'];
        symL(r[0] + '.a', r[1] + '.' + p, r[2]); symL(r[0] + '.b', r[1] + '.' + q, r[2]);
      } else if (K[0] === 'circle' && K[1] === 'circle') { // two circles: centers mirrored, same size
        symL(r[0] + '.c', r[1] + '.c', r[2]);
        T({ type: 'equal_radius_cc', c1_id: r[0], c2_id: r[1] });
      } else if (K[2] === 'line') symL(pid(r[0]), pid(r[1]), r[2]);
      else symP(pid(r[0]), pid(r[1]), pid(r[2]));
      break;
    case 'midpoint': // the point halfway along the line: symmetric to its two ends about the point
      if (K[1] === 'line' && r[1] !== 'H' && r[1] !== 'V') symP(r[1] + '.a', r[1] + '.b', pid(r[0]));
      break;
    case 'distance':
      if (r.length === 1) T({ type: 'p2p_distance', p1_id: r[0] + '.a', p2_id: r[0] + '.b', distance: +k.v });
      else if (K[0] === 'pt' && K[1] === 'pt') T({ type: 'p2p_distance', p1_id: pid(r[0]), p2_id: pid(r[1]), distance: +k.v });
      else if (K[0] === 'pt') T({ type: 'p2l_distance', p_id: pid(r[0]), l_id: r[1], distance: +k.v });
      else { T({ type: 'parallel', l1_id: r[0], l2_id: r[1] }); T({ type: 'p2l_distance', p_id: r[1] + '.a', l_id: r[0], distance: +k.v }); }
      break;
    case 'dx': case 'dy': {
      const [a, b] = r.length === 1 ? [r[0] + '.a', r[0] + '.b'] : r, prop = k.t === 'dx' ? 'x' : 'y';
      T({ type: 'difference', param1: { o_id: pid(a), prop }, param2: { o_id: pid(b), prop }, difference: +k.v });
      break;
    }
    case 'radius': T(K[0] === 'circle' ? { type: 'circle_radius', c_id: r[0], radius: +k.v } : { type: 'arc_radius', a_id: r[0], radius: +k.v }); break;
    case 'diameter': T(K[0] === 'circle' ? { type: 'circle_diameter', c_id: r[0], diameter: +k.v } : { type: 'arc_diameter', a_id: r[0], diameter: +k.v }); break;
    case 'angle': T({ type: 'l2l_angle_ll', l1_id: r[0], l2_id: r[1], angle: +k.v * deg }); break;
    case 'fix': {
      const ps = [].concat(...r.map(x => fixPts(sk, x))), v = k.v || [];
      ps.forEach((p, i) => { const q = v[i] || pt(sk, p); T({ type: 'coordinate_x', p_id: pid(p), x: q[0] }); T({ type: 'coordinate_y', p_id: pid(p), y: q[1] }); });
      const rad = r.filter(x => ['circle', 'arc'].includes(K[r.indexOf(x)]));
      // the stored radius is a number (older files may hold it as [r])
      let ai = 0;
      rad.forEach((x, i) => {
        const R = v[ps.length + i], e = ent(sk, x), rr = Array.isArray(R) ? R[0] : R != null ? +R : e.r;
        T(e.t === 'circle' ? { type: 'circle_radius', c_id: x, radius: rr } : { type: 'arc_radius', a_id: x, radius: rr });
        if (e.t !== 'arc') return;
        // an arc's ends: with the center and radius held, one coordinate of each end pins its angle (the
        // one that moves most along the arc there), so the arc is fully defined without redundancy
        const ang = v[ps.length + rad.length + ai++], c = v[ps.indexOf(x + '.c')] || e.c;
        [[x + '.s', Array.isArray(ang) ? ang[0] : e.a0], [x + '.e', Array.isArray(ang) ? ang[1] : e.a1]].forEach(([p, a]) => {
          const q = polar(c, rr, a);
          if (Math.abs(Math.sin(a)) >= Math.abs(Math.cos(a))) T({ type: 'coordinate_x', p_id: pid(p), x: q[0] });
          else T({ type: 'coordinate_y', p_id: pid(p), y: q[1] });
        });
      });
      break;
    }
    // temporary pulls used while dragging
    case 'tx': T({ type: 'coordinate_x', p_id: pid(r[0]), x: k.v }); break;
    case 'ty': T({ type: 'coordinate_y', p_id: pid(r[0]), y: k.v }); break;
    case 'tr': T(K[0] === 'circle' ? { type: 'circle_radius', c_id: r[0], radius: k.v } : { type: 'arc_radius', a_id: r[0], radius: k.v }); break;
  }
  return out;
}
// The end point (of b) where curves a and b are joined by a Coincident, or null.
function endJoint(sk, a, b) {
  const ends = id => { const e = ent(sk, id); return !e ? [] : e.t === 'line' ? [id + '.a', id + '.b'] : e.t === 'arc' ? [id + '.s', id + '.e'] : []; };
  const A = ends(a), B = ends(b);
  for (const k of sk.cons) if (k.t === 'coincident' && k.r.length === 2) {
    const [p, q] = k.r;
    if (A.includes(p) && B.includes(q)) return q;
    if (A.includes(q) && B.includes(p)) return p;
  }
  return null;
}
// Direction of travel along a curve at point p (a line runs a to b, an arc counter-clockwise).
function tangentAt(sk, id, p) {
  const e = ent(sk, id);
  if (e.t === 'line') return sub(e.b, e.a);
  const v = sub(p, e.c); return [-v[1], v[0]];
}
// 0 when the two curves run the same way through p, π when they run opposite ways.
function tanAngle(sk, a, b, p) { return dot(tangentAt(sk, a, p), tangentAt(sk, b, p)) >= 0 ? 0 : Math.PI; }

// Copies solved primitives back into the sketch.
export function readBack(sk, prims) {
  const byId = new Map(prims.map(p => [p.id, p]));
  const P = id => { const p = byId.get(id); return p ? [p.x, p.y] : null; };
  for (const e of sk.ents) {
    if (e.t === 'line') { e.a = P(e.id + '.a') || e.a; e.b = P(e.id + '.b') || e.b; }
    else if (e.t === 'point') e.p = P(e.id + '.p') || e.p;
    else if (e.t === 'circle') { e.c = P(e.id + '.c') || e.c; const g = byId.get(e.id); if (g) e.r = Math.abs(g.radius); }
    else if (e.t === 'arc') {
      e.c = P(e.id + '.c') || e.c; const g = byId.get(e.id);
      // the solver may flip an arc to a negative radius; the same arc then runs half a turn round
      const f = g && g.radius < 0 ? Math.PI : 0;
      if (g) { e.r = Math.abs(g.radius); const a0 = norm(g.start_angle + f), s = along(g.start_angle, g.end_angle); e.a0 = a0; e.a1 = a0 + (s > 1e-9 ? s : TAU); }
    }
  }
}

// ---------- intersections and trim ----------
function segParam(a, b, p) { const d = sub(b, a); return dot(sub(p, a), d) / dot(d, d); }
// Points where entity e meets entity f (curves only), as 2D points.
export function meet(e, f) {
  const out = [];
  const onF = p => {
    if (f.t === 'line') { const t = segParam(f.a, f.b, p); return t > -1e-9 && t < 1 + 1e-9; }
    if (f.t === 'arc') return along(f.a0, ang(sub(p, f.c))) <= arcSpan(f) + 1e-9;
    return true;
  };
  const onE = p => {
    if (e.t === 'line') { const t = segParam(e.a, e.b, p); return t > -1e-9 && t < 1 + 1e-9; }
    if (e.t === 'arc') return along(e.a0, ang(sub(p, e.c))) <= arcSpan(e) + 1e-9;
    return true;
  };
  const lineLine = (a, b, c, d) => {
    const u = sub(b, a), v = sub(d, c), den = cross(u, v);
    if (Math.abs(den) < 1e-12) return [];
    const t = cross(sub(c, a), v) / den; return [add(a, mul(u, t))];
  };
  const lineCirc = (a, b, c, r) => {
    const u = sub(b, a), w = sub(a, c), A = dot(u, u), B = 2 * dot(u, w), C = dot(w, w) - r * r, D = B * B - 4 * A * C;
    if (D < -1e-9) return [];
    const s = Math.sqrt(Math.max(D, 0));
    return (s < 1e-12 ? [(-B) / (2 * A)] : [(-B - s) / (2 * A), (-B + s) / (2 * A)]).map(t => add(a, mul(u, t)));
  };
  const circCirc = (c1, r1, c2, r2) => {
    const d = dist(c1, c2); if (d < 1e-12 || d > r1 + r2 + 1e-9 || d < Math.abs(r1 - r2) - 1e-9) return [];
    const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d), h = Math.sqrt(Math.max(r1 * r1 - a * a, 0));
    const u = mul(sub(c2, c1), 1 / d), m = add(c1, mul(u, a)), n = [-u[1], u[0]];
    return h < 1e-12 ? [m] : [add(m, mul(n, h)), sub(m, mul(n, h))];
  };
  const isC = x => x.t === 'circle' || x.t === 'arc';
  let P = [];
  if (e.t === 'line' && f.t === 'line') P = lineLine(e.a, e.b, f.a, f.b);
  else if (e.t === 'line' && isC(f)) P = lineCirc(e.a, e.b, f.c, f.r);
  else if (isC(e) && f.t === 'line') P = lineCirc(f.a, f.b, e.c, e.r);
  else if (isC(e) && isC(f)) P = circCirc(e.c, e.r, f.c, f.r);
  for (const p of P) if (onE(p) && onF(p)) out.push(p);
  return out;
}
// Parameter of point p along entity e: 0..1 for a line, the counter-clockwise angle from a0 for an arc,
// and the plain angle for a circle.
function param(e, p) { return e.t === 'line' ? segParam(e.a, e.b, p) : e.t === 'arc' ? along(e.a0, ang(sub(p, e.c))) : norm(ang(sub(p, e.c))); }
function at(e, t) { return e.t === 'line' ? add(e.a, mul(sub(e.b, e.a), t)) : polar(e.c, e.r, (e.t === 'arc' ? e.a0 : 0) + t); }

// Trims the piece of entity id that holds point p, between its nearest crossings with other entities
// (SolidWorks' Trim to Closest). Returns false when there is nothing to trim.
export function trim(sk, id, p) {
  const e = ent(sk, id); if (!e || e.t === 'point') return false;
  const cuts = []; // {t, f: other entity id, q: point}
  for (const f of sk.ents) if (f !== e && f.t !== 'point') for (const q of meet(e, f)) cuts.push({ t: param(e, q), f: f.id, q });
  const tp = param(e, p);
  const span = e.t === 'line' ? 1 : e.t === 'arc' ? arcSpan(e) : TAU, eps = e.t === 'line' ? 1e-7 : 1e-7;
  const inner = (e.t === 'circle' ? cuts : cuts.filter(c => c.t > eps && c.t < span - eps)).sort((a, b) => a.t - b.t);
  // The point-on-curve (or point-to-point) joint for a new end at cut c.
  // When the cut lands on an end point of the other curve, a point-to-point Coincident replaces any
  // point-on-curve one that end had on this entity (keeping both would over-define the sketch).
  let pieces = [id];
  const joint = (ref, c) => {
    const f = ent(sk, c.f);
    for (const r of ptsOf(f)) if (r !== f.id + '.c' && dist(pt(sk, r), c.q) < 1e-6) {
      sk.cons = sk.cons.filter(k => !(k.t === 'coincident' && k.r[0] === r && pieces.includes(k.r[1])));
      return addCon(sk, 'coincident', [ref, r]);
    }
    return addCon(sk, 'coincident', [ref, c.f]);
  };
  if (e.t === 'circle') {
    if (inner.length < 2) { remove(sk, [id]); return true; }
    // keep the rest of the circle as an arc that skips the picked piece
    let i = inner.findIndex(c => c.t > tp); if (i < 0) i = 0;
    const c1 = inner[(i - 1 + inner.length) % inner.length], c2 = inner[i]; // picked piece runs c1 -> c2
    e.t = 'arc'; e.a0 = norm(c2.t); e.a1 = e.a0 + along(c2.t, c1.t);
    // constraints only a full circle can take stay meaningful on the arc; Fix keeps the center and radius
    joint(id + '.s', c2); joint(id + '.e', c1);
    return true;
  }
  const lo = [...inner].reverse().find(c => c.t < tp), hi = inner.find(c => c.t > tp);
  if (!lo && !hi) { remove(sk, [id]); return true; }
  const endA = e.t === 'line' ? 'a' : 's', endB = e.t === 'line' ? 'b' : 'e';
  // a moved end loses what held it, and a Fix on the whole entity no longer matches its new extent
  const dropEnd = end => { sk.cons = sk.cons.filter(k => !k.r.includes(id + '.' + end) && !(k.t === 'fix' && k.r.includes(id))); };
  const setEnd = (end, t) => {
    if (e.t === 'line') e[end] = at(e, t);
    else if (end === 's') { const a0 = e.a0 + t; e.a1 = e.a0 + arcSpan(e); e.a0 = a0; }
    else e.a1 = e.a0 + t;
  };
  // constraints that fix the length or extent of the piece no longer hold after a trim
  const lengthy = k => (k.t === 'distance' && k.r.length === 1 && k.r[0] === id) || ((k.t === 'dx' || k.t === 'dy') && k.r.length === 1 && k.r[0] === id) || (k.t === 'equal' && e.t === 'line' && k.r.includes(id));
  if (!lo) { dropEnd(endA); sk.cons = sk.cons.filter(k => !lengthy(k)); setEnd(endA, hi.t); joint(id + '.' + endA, hi); return true; }
  if (!hi) { dropEnd(endB); sk.cons = sk.cons.filter(k => !lengthy(k)); setEnd(endB, lo.t); joint(id + '.' + endB, lo); return true; }
  // split: e keeps the start up to lo, a new entity runs from hi to the old end
  let n;
  if (e.t === 'line') n = addLine(sk, at(e, hi.t), e.b, e.cons);
  else n = addArc(sk, e.c, e.r, e.a0 + hi.t, e.a0 + arcSpan(e), e.cons);
  pieces = [id, n.id];
  for (const k of sk.cons) k.r = k.r.map(r => r === id + '.' + endB ? n.id + '.' + endB : r);
  sk.cons = sk.cons.filter(k => !lengthy(k) && !(k.t === 'fix' && k.r.includes(id)));
  // shape relations hold for both pieces
  for (const k of [...sk.cons]) if (k.r.includes(id) && ['horizontal', 'vertical', 'parallel', 'perpendicular', 'angle', 'radius', 'diameter', 'equal'].includes(k.t) && !(k.t === 'equal' && e.t === 'line')) {
    if (k.t === 'radius' || k.t === 'diameter') { addCon(sk, 'equal', [id, n.id]); continue; }
    addCon(sk, k.t, k.r.map(r => r === id ? n.id : r), k.v);
  }
  setEnd(endB, lo.t);
  if (e.t === 'line') { addCon(sk, 'parallel', [id, n.id]); addCon(sk, 'coincident', [n.id + '.a', id]); }
  else { addCon(sk, 'coincident', [n.id + '.c', id + '.c']); if (!sk.cons.some(k => k.t === 'equal' && k.r.includes(id) && k.r.includes(n.id))) addCon(sk, 'equal', [id, n.id]); }
  joint(id + '.' + endB, lo); joint(n.id + '.' + endA, hi);
  return true;
}

// ---------- profiles ----------
// Closed loops of the non-construction curves, nested into regions {outer, holes} for Extrude and Cut.
// Each loop is {segs, poly, area}: segs run head to tail, as
//   {t:'line', a, b} | {t:'arc', c, r, a, b, m, ccw} | {t:'circle', c, r}
// and poly is a polyline through it (arcs sampled) with the signed area (counter-clockwise > 0).
// open lists entity ids that end loose or branch, so the user can be told what to fix.
export function profiles(sk, tol) {
  const curves = sk.ents.filter(e => !e.cons && e.t !== 'point');
  const size = Math.max(1, ...curves.map(e => e.t === 'line' ? Math.max(...e.a.map(Math.abs), ...e.b.map(Math.abs)) : Math.max(...e.c.map(Math.abs)) + e.r));
  tol = tol || size * 1e-6;
  const loops = [], open = [];
  for (const e of curves) if (e.t === 'circle') loops.push(mkLoop([{ t: 'circle', c: e.c, r: e.r, id: e.id }]));
  const edges = curves.filter(e => e.t !== 'circle').map(e => {
    const a = e.t === 'line' ? e.a : polar(e.c, e.r, e.a0), b = e.t === 'line' ? e.b : polar(e.c, e.r, e.a0 + arcSpan(e));
    return { e, a, b };
  });
  // cluster end points
  const nodes = [];
  const node = p => { let i = nodes.findIndex(q => dist(q.p, p) <= tol); if (i < 0) { nodes.push({ p, ed: [] }); i = nodes.length - 1; } return i; };
  for (const ed of edges) { ed.na = node(ed.a); ed.nb = node(ed.b); nodes[ed.na].ed.push(ed); nodes[ed.nb].ed.push(ed); }
  const seen = new Set();
  for (const ed0 of edges) {
    if (seen.has(ed0)) continue;
    // gather the connected component
    const comp = [], stack = [ed0]; seen.add(ed0);
    while (stack.length) { const ed = stack.pop(); comp.push(ed); for (const n of [ed.na, ed.nb]) for (const x of nodes[n].ed) if (!seen.has(x)) { seen.add(x); stack.push(x); } }
    const bad = comp.some(ed => nodes[ed.na].ed.length !== 2 || nodes[ed.nb].ed.length !== 2 || (ed.na === ed.nb && comp.length > 1));
    if (bad) { open.push(...comp.map(ed => ed.e.id)); continue; }
    // walk the loop
    const segs = []; let ed = ed0, from = ed0.na;
    for (let k = 0; k < comp.length; k++) {
      const fwd = ed.na === from, e = ed.e;
      if (e.t === 'line') segs.push({ t: 'line', a: fwd ? e.a : e.b, b: fwd ? e.b : e.a, id: e.id });
      else { const m = polar(e.c, e.r, e.a0 + arcSpan(e) / 2); segs.push({ t: 'arc', c: e.c, r: e.r, a: fwd ? ed.a : ed.b, b: fwd ? ed.b : ed.a, m, ccw: fwd, id: e.id }); }
      const to = fwd ? ed.nb : ed.na; from = to;
      ed = nodes[to].ed.find(x => x !== ed) || ed;
    }
    loops.push(mkLoop(segs));
  }
  // nest: a loop inside an even number of others is an outer boundary, the loops right inside it are its holes
  for (const L of loops) {
    const q = L.probe;
    L.inside = loops.filter(M => M !== L && Math.abs(M.area) > Math.abs(L.area) && inPoly(M.poly, q));
    L.depth = L.inside.length;
  }
  const regions = loops.filter(L => L.depth % 2 === 0).map(L => ({ outer: L, holes: loops.filter(M => M.depth === L.depth + 1 && M.inside.includes(L)) }));
  return { regions, loops, open: [...new Set(open)] };
}
function sampleSeg(s) {
  if (s.t === 'line') return [s.a];
  const a0 = s.t === 'circle' ? 0 : ang(sub(s.a, s.c)), span = s.t === 'circle' ? TAU : s.ccw ? along(a0, ang(sub(s.b, s.c))) || TAU : -along(ang(sub(s.b, s.c)), a0) || -TAU;
  const n = Math.max(8, Math.ceil(Math.abs(span) / (Math.PI / 36)));
  const out = []; for (let i = 0; i < n; i++) out.push(polar(s.c, s.r, a0 + span * i / n));
  return out;
}
function mkLoop(segs) {
  const poly = [].concat(...segs.map(sampleSeg));
  let A = 0; for (let i = 0; i < poly.length; i++) A += cross(poly[i], poly[(i + 1) % poly.length]);
  const s = segs[0], probe = s.t === 'line' ? mul(add(s.a, s.b), 0.5) : s.t === 'circle' ? polar(s.c, s.r, 0) : s.m;
  return { segs, poly, area: A / 2, probe };
}
export function inPoly(poly, p) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}

// ---------- plane frames ----------
// Sketch planes as origin plus 2D axes in model space. XY, XZ and YZ are the origin planes; a face plane
// stores its own frame.
export const PLANES = {
  XY: { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] },
  XZ: { o: [0, 0, 0], x: [1, 0, 0], y: [0, 0, 1], n: [0, -1, 0] },
  YZ: { o: [0, 0, 0], x: [0, 1, 0], y: [0, 0, 1], n: [1, 0, 0] },
};
export const frameOf = plane => typeof plane === 'string' ? PLANES[plane] : plane;
export function to3(plane, p) { const f = frameOf(plane); return [0, 1, 2].map(i => f.o[i] + f.x[i] * p[0] + f.y[i] * p[1]); }
export function to2(plane, q) { const f = frameOf(plane), d = [0, 1, 2].map(i => q[i] - f.o[i]); return [d[0] * f.x[0] + d[1] * f.x[1] + d[2] * f.x[2], d[0] * f.y[0] + d[1] * f.y[1] + d[2] * f.y[2]]; }
