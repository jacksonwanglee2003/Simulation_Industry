// Rebuilds a part from its feature list on the OpenCascade kernel, the way SolidWorks' FeatureManager
// does: each feature in order, on the body the ones before it made. Runs in the CAD worker and in the
// Node tests. Features:
//   sketch   {plane, sk, face?}                             (no solid; used by the features below;
//            a sketch on a face keeps the face's signature and moves with it when the body changes)
//   extrude  {sketch, end:'blind'|'mid'|'through'|'upto', d, flip, both, face, cut}  (a cut goes against
//            the sketch normal, into the face it was sketched on, unless flipped)
//   revolve  {sketch, axis:'H'|'V'|line id, ang (deg), flip, mid, cut}
//   fillet   {refs:[edge or face sigs], r}
//   chamfer  {refs, d, d2}
//   hole     {face, pts:[[x,y,z]], type:'simple'|'cbore'|'csink', dia, end:'blind'|'through', depth, tip,
//             cbDia, cbDepth, csDia, csAng}
//   lpattern {feats:[ids], dir, flip, n, d, dir2, flip2, n2, d2}   (feats empty: the whole body)
//   cpattern {feats, axis, n, ang, equal}
//   mirror   {feats, plane}
//   import   {step}                                         (a STEP file as the base body)
// Faces and edges are kept as geometric signatures (what mesh.js says about them) and found again in
// the new body after every rebuild; a reference that can't be found makes its feature fail in red.
import { faceInfo, edgeInfo } from './mesh.js';
import { frameOf, profiles, to3 } from './sketch.js';

const V = a => ({ x: a[0], y: a[1], z: a[2] });
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len3 = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => { const l = len3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const D2R = Math.PI / 180;
export const AXES = { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] };
export const PLANE_N = { XY: [0, 0, 1], XZ: [0, 1, 0], YZ: [1, 0, 0] };

class FeatErr extends Error { }
const fail = m => { throw new FeatErr(m); };

// ---------- sketch profiles to faces ----------
// Faces (with holes) of a sketch's closed regions, in 3D. Throws when the sketch has none.
export function sketchFaces(k, f) {
  const pr = profiles(f.sk);
  if (!pr.regions.length) fail(pr.open.length ? 'The sketch has open or crossing curves, so it has no closed profile' : 'The sketch has no closed profile');
  const P = p => V(to3(f.plane, p)), n = frameOf(f.plane).n;
  const wire = L => k.makeWire(L.segs.map(s => s.t === 'line' ? k.makeLineEdge(P(s.a), P(s.b))
    : s.t === 'circle' ? k.makeCircleEdge(P(s.c), V(n), s.r)
    : k.makeArcEdge(P(s.a), P(s.m), P(s.b))));
  return pr.regions.map(R => {
    let face = k.makeFace(wire(R.outer));
    if (R.holes.length) face = k.addHolesInFace(face, R.holes.map(wire));
    return face;
  });
}
// Does the closed profile of a sketch lie on both sides of the line through a and b? A revolve of it
// would make a solid that runs into itself, which the kernel can't build.
function crossesAxis(sk, a, b) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
  const side = p => ux * (p[1] - a[1]) - uy * (p[0] - a[0]);
  let lo = Infinity, hi = -Infinity;
  const add = (v, r = 0) => { lo = Math.min(lo, v - r); hi = Math.max(hi, v + r); };
  for (const R of profiles(sk).regions) for (const loop of [R.outer, ...R.holes]) for (const s of loop.segs) {
    if (s.t === 'circle') add(side(s.c), s.r);
    else if (s.t === 'arc') {
      const t0 = Math.atan2(s.a[1] - s.c[1], s.a[0] - s.c[0]), t1 = Math.atan2(s.b[1] - s.c[1], s.b[0] - s.c[0]);
      let sp = s.ccw ? t1 - t0 : t0 - t1; sp = ((sp % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) || 2 * Math.PI;
      for (let i = 0; i <= 32; i++) { const t = t0 + (s.ccw ? 1 : -1) * sp * i / 32; add(side([s.c[0] + s.r * Math.cos(t), s.c[1] + s.r * Math.sin(t)])); }
    } else { add(side(s.a)); add(side(s.b)); }
  }
  const eps = 1e-6 * Math.max(1, hi - lo);
  return lo < -eps && hi > eps;
}
const one = (k, shapes) => shapes.length === 1 ? shapes[0] : k.makeCompound(shapes);

// ---------- finding faces and edges again ----------
export function sizeOf(k, s) { const b = k.getBoundingBox(s); return Math.hypot(b.xmax - b.xmin, b.ymax - b.ymin, b.zmax - b.zmin) || 1; }
function table(k, body, kind) {
  const hs = k.getSubShapes(body, kind);
  return hs.map(h => ({ h, i: kind === 'face' ? faceInfo(k, h) : edgeInfo(k, h) }));
}
// Distance of point p from the infinite line through a along u (unit).
const lineDist = (p, a, u) => { const d = sub3(p, a); return len3(sub3(d, mul3(u, dot3(d, u)))); };
const par = (a, b) => Math.abs(dot3(unit(a), unit(b))) > 0.9999;
// Whether face or edge info i is the same surface or curve as signature s (to tol), and a tie-break
// score among those that are (how far its middle moved).
export function same(s, i, tol) {
  if (s.k !== i.k) return null;
  if (s.k === 'plane') return dot3(s.n, i.n) > 0.9999 && Math.abs(dot3(sub3(s.p, i.p), i.n)) < tol ? len3(sub3(s.p, i.p)) : null;
  if (s.k === 'axis') return par(s.n, i.n) && lineDist(s.p, i.p, unit(i.n)) < tol && Math.abs(s.r - i.r) < tol ? len3(sub3(s.p, i.p)) : null;
  if (s.k === 'line') {
    const u = unit(sub3(i.b, i.a)); if (!par(u, sub3(s.b, s.a)) || lineDist(s.m, i.a, u) > tol) return null;
    const t = dot3(sub3(s.m, i.a), u), L = len3(sub3(i.b, i.a));
    return t > -tol && t < L + tol ? len3(sub3(s.m, i.m)) : null;
  }
  if (s.k === 'circle') return par(s.n, i.n) && len3(sub3(s.c, i.c)) < tol && Math.abs(s.r - i.r) < tol ? len3(sub3(s.m, i.m)) : null;
  return len3(sub3(s.p || s.m, i.p || i.m)) < tol ? 0 : null;
}
// After a size change the same face or edge sits elsewhere. Its place relative to the body's bounding
// box (stored with the signature as bb) is mapped onto the new box, and the closest one of the same
// kind and direction is taken if it is clearly the closest.
function mapPt(p, bb, nb) { return [0, 1, 2].map(j => { const w0 = bb[1][j] - bb[0][j], w1 = nb[1][j] - nb[0][j]; return w0 > 1e-9 ? nb[0][j] + (p[j] - bb[0][j]) / w0 * w1 : p[j] + (nb[0][j] - bb[0][j]); }); }
function near(s, i, nb) {
  if (s.k !== i.k) return Infinity;
  const M = p => s.bb ? mapPt(p, s.bb, nb) : p;
  if (s.k === 'plane') return dot3(s.n, i.n) > 0.9999 ? Math.abs(dot3(sub3(M(s.p), i.p), i.n)) + 0.1 * len3(sub3(M(s.p), i.p)) : Infinity;
  if (s.k === 'axis') return par(s.n, i.n) ? lineDist(M(s.p), i.p, unit(i.n)) + Math.abs(s.r - i.r) : Infinity;
  if (s.k === 'line') return par(sub3(i.b, i.a), sub3(s.b, s.a)) ? len3(sub3(M(s.m), i.m)) : Infinity;
  if (s.k === 'circle') return par(s.n, i.n) ? len3(sub3(M(s.c), i.c)) + Math.abs(s.r - i.r) : Infinity;
  return len3(sub3(M(s.p || s.m), i.p || i.m));
}
export function bboxOf(k, s) { const b = k.getBoundingBox(s); return [[b.xmin, b.ymin, b.zmin], [b.xmax, b.ymax, b.zmax]]; }
// The face or edge of body that is the one a signature describes. An exact one is found quietly; one
// that only moved (a feature before it changed size) is taken with a warning; anything else fails.
export function find(k, body, sig, kind, ctx) {
  const T = ctx.tables[kind] || (ctx.tables[kind] = table(k, body, kind));
  const tol = ctx.size * 1e-6 + 1e-6;
  let best = null;
  for (const x of T) { const sc = same(sig, x.i, tol); if (sc !== null && (!best || sc < best.sc)) best = { ...x, sc }; }
  if (best) return best;
  const nb = ctx.bb || (ctx.bb = bboxOf(k, body));
  let b1 = null, b2 = Infinity;
  for (const x of T) { const sc = near(sig, x.i, nb); if (sc === Infinity) continue; if (!b1 || sc < b1.sc) { if (b1) b2 = b1.sc; b1 = { ...x, sc }; } else if (sc < b2) b2 = sc; }
  if (b1 && b1.sc < ctx.size * 0.1 && (b2 === Infinity || b1.sc < b2 * 0.5)) { ctx.warn = `A ${kind} it uses moved; it was matched to the nearest one`; return b1; }
  return null;
}

// ---------- the rebuild ----------
// Returns { body (shape handle or null), status: {id: {ok, err?, warn?}}, tools, frames } where frames
// holds the new plane of each sketch on a face that moved.
export function buildPart(k, feats, { upto = Infinity } = {}) {
  const byId = new Map(feats.map(f => [f.id, f])), status = {}, tools = {}, frames = {};
  let body = null;
  const ctx0 = () => ({ tables: {}, size: body ? sizeOf(k, body) : 100, warn: null });
  const clean = s => {
    try { s = k.unifySameDomain(s); } catch { /* keep it */ }
    const solids = k.getSubShapes(s, 'solid');
    if (!solids.length) fail('Nothing would be left of the body');
    return one(k, solids);
  };
  const apply = (tool, cut) => {
    if (cut) { if (!body) fail('There is no body to cut yet'); body = clean(k.cut(body, tool)); }
    else body = body ? clean(k.fuse(body, tool)) : clean(tool);
  };
  const far = (o) => { if (!body) return 1e4; const b = k.getBoundingBox(body), c = [(b.xmin + b.xmax) / 2, (b.ymin + b.ymax) / 2, (b.zmin + b.zmax) / 2]; return (sizeOf(k, body) + len3(sub3(c, o))) * 2 + 10; };
  const sketchOf = id => { const s = byId.get(id); if (!s || s.t !== 'sketch') fail('Pick a sketch for this feature'); return s; };

  feats.forEach((f, i) => {
    if (i > upto || f.off) return;
    const ctx = ctx0();
    try {
      switch (f.t) {
        case 'sketch': {
          if (!f.face || typeof f.plane === 'string') break;
          if (!body) fail('The face it was sketched on is gone');
          const hit = find(k, body, f.face, 'face', ctx);
          if (!hit || hit.i.k !== 'plane') fail('The face it was sketched on is gone');
          ctx.warn = null; // a sketch on a face is meant to follow it
          const fr = frameOf(f.plane), n = hit.i.n;
          if (dot3(n, fr.n) < 0.9999) fail('The face it was sketched on turned');
          const gap = dot3(sub3(hit.i.p, fr.o), n);
          if (Math.abs(gap) > ctx.size * 1e-9 + 1e-9) {
            const plane = { ...fr, o: add3(fr.o, mul3(n, gap)) };
            frames[f.id] = plane; byId.set(f.id, { ...f, plane });
          }
          break;
        }
        case 'import': {
          if (!f.step) fail('The STEP file is empty');
          const sh = k.importStep(f.step), solids = k.getSubShapes(sh, 'solid');
          if (!solids.length) fail('The STEP file has no solid bodies');
          tools[f.id] = { shape: one(k, solids), cut: false }; apply(tools[f.id].shape, false); break;
        }
        case 'extrude': {
          const s = sketchOf(f.sketch), fr = frameOf(s.plane), faces = sketchFaces(k, s);
          // a boss grows out of the sketch plane's front; a cut goes in behind it, into the material
          let dir = mul3(fr.n, (f.flip ? -1 : 1) * (f.cut ? -1 : 1)), d = +f.d, shift = 0, cutTo = null;
          if (f.end === 'mid') { shift = -d / 2; }
          else if (f.end === 'through') { d = far(fr.o); if (f.both) { shift = -d; d *= 2; } }
          else if (f.end === 'upto') {
            if (!body) fail('Up to Face needs a body to reach');
            if (!f.face) fail('Pick the face to extrude up to');
            const hit = find(k, body, f.face, 'face', ctx); if (!hit) fail('The face it extrudes up to is gone');
            if (hit.i.k !== 'plane') fail('Up to Face takes a flat face');
            const nd = dot3(hit.i.n, dir), gap = dot3(sub3(hit.i.p, fr.o), dir);
            if (Math.abs(Math.abs(nd) - 1) < 1e-9) { if (gap <= 1e-6) fail('The face is behind the sketch; try Reverse Direction'); d = gap; }
            else { d = far(fr.o); cutTo = { p: hit.i.p, n: hit.i.n }; }
          } else if (!(d > 0)) fail('Enter a depth above 0');
          let prof = one(k, faces);
          if (shift) prof = k.translate(prof, ...mul3(dir, shift));
          let tool = k.extrude(prof, ...mul3(dir, d));
          if (cutTo) { const side = dot3(sub3(fr.o, cutTo.p), cutTo.n) >= 0 ? 1 : -1; tool = k.common(tool, k.halfSpace(V(cutTo.p), V(mul3(cutTo.n, side)))); }
          tools[f.id] = { shape: tool, cut: !!f.cut }; apply(tool, !!f.cut); break;
        }
        case 'revolve': {
          const s = sketchOf(f.sketch), fr = frameOf(s.plane), faces = sketchFaces(k, s);
          let a, b;
          if (f.axis === 'H') { a = [0, 0]; b = [1, 0]; } else if (f.axis === 'V') { a = [0, 0]; b = [0, 1]; }
          else { const e = s.sk.ents.find(x => x.id === f.axis); if (!e || e.t !== 'line') fail('Pick a line of the sketch, or an axis, to revolve about'); a = e.a; b = e.b; }
          if (crossesAxis(s.sk, a, b)) fail('The profile crosses the axis of revolution. Keep the whole profile on one side of the axis (it may touch it)');
          const p = to3(s.plane, a), u = unit(sub3(to3(s.plane, b), p)), dirv = f.flip ? mul3(u, -1) : u;
          const a0 = f.ang === undefined || f.ang === null || f.ang === '' ? 360 : +f.ang;
          if (!(a0 > 0 && a0 <= 360)) fail('Enter an angle above 0 and up to 360°');
          const ang = a0 * D2R;
          let prof = one(k, faces);
          if (f.mid && ang < 2 * Math.PI - 1e-9) prof = k.rotate(prof, { point: V(p), direction: V(dirv) }, -ang / 2);
          const tool = k.revolve(prof, { point: V(p), direction: V(dirv) }, ang);
          tools[f.id] = { shape: tool, cut: !!f.cut }; apply(tool, !!f.cut); break;
        }
        case 'fillet': case 'chamfer': {
          if (!body) fail('There is no body yet');
          if (!f.refs || !f.refs.length) fail('Pick the edges or faces to ' + (f.t === 'fillet' ? 'round' : 'bevel'));
          const edges = [], seen = new Set();
          for (const r of f.refs) {
            const kind = r.k === 'plane' || r.k === 'axis' || r.face ? 'face' : 'edge';
            const hit = find(k, body, r, kind, ctx); if (!hit) fail(`A ${kind} it uses is gone`);
            const es = kind === 'face' ? k.getSubShapes(hit.h, 'edge') : [hit.h];
            for (const e of es) { const h = k.hashCode(e, 1 << 30); if (!seen.has(h)) { seen.add(h); edges.push(e); } }
          }
          const v = f.t === 'fillet' ? +f.r : +f.d;
          if (!(v > 0)) fail(`Enter a ${f.t === 'fillet' ? 'radius' : 'distance'} above 0`);
          try {
            body = clean(f.t === 'fillet' ? k.fillet(body, edges, v) : k.chamfer(body, edges, +f.d2 > 0 ? { distance1: v, distance2: +f.d2 } : v));
          } catch (e) { fail(`The ${f.t} could not be made; try a smaller ${f.t === 'fillet' ? 'radius' : 'distance'}`); }
          break;
        }
        case 'hole': {
          if (!body) fail('There is no body to put a hole in');
          if (!f.face) fail('Pick a flat face for the hole');
          const hit = find(k, body, f.face, 'face', ctx); if (!hit) fail('The face of the hole is gone');
          if (hit.i.k !== 'plane') fail('A hole needs a flat face');
          if (!f.pts || !f.pts.length) fail('Click on the face to place the hole');
          const n = hit.i.n, dirv = mul3(n, -1), ts = [];
          for (const q of f.pts) {
            const P = sub3(q, mul3(n, dot3(sub3(q, hit.i.p), n))); // onto the face's plane
            ts.push(holeTool(k, f, P, dirv, far(P)));
          }
          const tool = one(k, ts);
          tools[f.id] = { shape: tool, cut: true }; apply(tool, true); break;
        }
        case 'lpattern': case 'cpattern': case 'mirror': {
          if (!body) fail('There is no body to copy yet');
          const seeds = (f.feats || []).map(id => {
            const t = tools[id]; if (!t) { const g = byId.get(id); fail(g ? `${g.name} can't be copied (pick extrudes, revolves, holes or patterns)` : 'A feature it copies is gone'); }
            return t;
          });
          const xf = transforms(k, f, body, ctx);
          if (!xf.length) fail('Nothing to copy: set more than one instance');
          const copies = [];
          if (!seeds.length) { const b0 = body; for (const T of xf) copies.push({ shape: T(b0), cut: false }); }
          else for (const T of xf) for (const s of seeds) copies.push({ shape: T(s.shape), cut: s.cut });
          const boss = copies.filter(c => !c.cut).map(c => c.shape), cuts = copies.filter(c => c.cut).map(c => c.shape);
          if (boss.length) body = clean(k.fuseAll([body, ...boss]));
          if (cuts.length) body = clean(k.cutAll(body, cuts));
          // a pattern stands for all its instances, the seed included, so mirroring it copies them all
          const mine = f.t === 'mirror' ? copies : [...seeds, ...copies];
          tools[f.id] = { shape: one(k, mine.map(c => c.shape)), cut: mine.every(c => c.cut) };
          break;
        }
        default: fail('Unknown feature ' + f.t);
      }
      status[f.id] = ctx.warn ? { ok: true, warn: ctx.warn } : { ok: true };
    } catch (e) {
      status[f.id] = { ok: false, err: e instanceof FeatErr ? e.message : 'The kernel could not build it: ' + String(e && e.message || e).slice(0, 160) };
    }
  });
  return { body, status, tools, frames };
}

// The copies a pattern or mirror makes, as functions from a shape to its moved copy.
// Each copy is a boolean in the kernel, whose memory is limited, so a pattern has at most MAX_INST.
const MAX_INST = 100;
function axisOf(k, body, r, ctx) {
  if (typeof r === 'string') { if (AXES[r]) return { p: [0, 0, 0], u: AXES[r] }; fail('Pick an axis'); }
  const kind = r.k === 'plane' || r.k === 'axis' ? 'face' : 'edge', hit = find(k, body, r, kind, ctx);
  if (!hit) fail(`The ${kind} it uses for its direction is gone`);
  const i = hit.i;
  if (i.k === 'axis') return { p: i.p, u: unit(i.n) };
  if (i.k === 'circle') return { p: i.c, u: unit(i.n) };
  if (i.k === 'line') return { p: i.a, u: unit(sub3(i.b, i.a)) };
  if (i.k === 'plane') return { p: i.p, u: unit(i.n) };
  fail('Pick a straight edge, a flat face or a round face or edge');
}
function transforms(k, f, body, ctx) {
  const out = [];
  if (f.t === 'lpattern') {
    const d1 = axisOf(k, body, f.dir || 'X', ctx), u1 = mul3(d1.u, f.flip ? -1 : 1), n1 = Math.max(1, f.n | 0), s1 = +f.d || 0;
    const d2 = f.dir2 ? axisOf(k, body, f.dir2, ctx) : null, u2 = d2 ? mul3(d2.u, f.flip2 ? -1 : 1) : null, n2 = d2 ? Math.max(1, f.n2 | 0) : 1, s2 = +f.d2 || 0;
    if (n1 > 1 && !(s1 > 0)) fail('Enter a spacing above 0');
    if (n2 > 1 && !(s2 > 0)) fail('Enter a spacing above 0 for Direction 2');
    if (n1 * n2 > MAX_INST) fail(`Use at most ${MAX_INST} instances in a pattern`);
    for (let i = 0; i < n1; i++) for (let j = 0; j < n2; j++) {
      if (!i && !j) continue;
      const t = add3(mul3(u1, s1 * i), u2 ? mul3(u2, s2 * j) : [0, 0, 0]);
      out.push(s => k.translate(s, t[0], t[1], t[2]));
    }
  } else if (f.t === 'cpattern') {
    const ax = axisOf(k, body, f.axis || 'Z', ctx), n = Math.max(1, f.n | 0), tot = f.ang === undefined || f.ang === null || f.ang === '' ? 360 : +f.ang;
    if (!(tot > 0)) fail('Enter an angle above 0');
    if (n > MAX_INST) fail(`Use at most ${MAX_INST} instances in a pattern`);
    const step = (f.equal === false ? tot : Math.abs(tot - 360) < 1e-9 ? tot / n : tot / Math.max(1, n - 1)) * D2R * (f.flip ? -1 : 1);
    for (let i = 1; i < n; i++) out.push(s => k.rotate(s, { point: V(ax.p), direction: V(ax.u) }, step * i));
  } else {
    let p, n;
    if (typeof f.plane === 'string') { if (!PLANE_N[f.plane]) fail('Pick a mirror plane'); p = [0, 0, 0]; n = PLANE_N[f.plane]; }
    else { const hit = f.plane && find(k, body, f.plane, 'face', ctx); if (!hit || hit.i.k !== 'plane') fail('Pick a flat face or an origin plane to mirror about'); p = hit.i.p; n = hit.i.n; }
    out.push(s => k.mirror(s, V(p), V(n)));
  }
  return out;
}

// A drill-shaped solid for one hole: its section revolved about the hole's axis.
// The section starts a little above the face so the cut goes cleanly through it.
export function holeTool(k, f, P, d, big) {
  const R = (+f.dia || 0) / 2; if (!(R > 0)) fail('Enter a hole diameter above 0');
  const through = f.end === 'through', D = through ? big : +f.depth;
  if (!(D > 0)) fail('Enter a hole depth above 0');
  const tipA = through ? 0 : (f.tip === undefined ? 118 : +f.tip), z0 = -Math.max(R * 0.05, 0.05);
  const sec = [[0, z0]];
  if (f.type === 'cbore') {
    const Rc = (+f.cbDia || 0) / 2, Dc = +f.cbDepth || 0;
    if (!(Rc > R)) fail('Make the counterbore wider than the hole'); if (!(Dc > 0 && Dc < D)) fail('The counterbore must be shallower than the hole');
    sec.push([Rc, z0], [Rc, Dc], [R, Dc]);
  } else if (f.type === 'csink') {
    const Rs = (+f.csDia || 0) / 2, a = (+f.csAng || 90) * D2R / 2;
    if (!(Rs > R)) fail('Make the countersink wider than the hole'); if (!(a > 0 && a < Math.PI / 2)) fail('Enter a countersink angle between 0 and 180°');
    const h = (Rs - R) / Math.tan(a); if (h >= D) fail('The countersink is deeper than the hole');
    sec.push([Rs, z0], [Rs, 0], [R, h]);
  } else sec.push([R, z0]);
  sec.push([R, D]);
  if (tipA > 0 && tipA < 180) sec.push([0, D + R / Math.tan(tipA * D2R / 2)]); else sec.push([0, D]);
  // the section lies in a plane through the axis
  const ref = Math.abs(d[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], u = unit(cross3(cross3(d, ref), d));
  const p3 = ([r, z]) => V(add3(add3(P, mul3(u, r)), mul3(d, z)));
  const edges = sec.map((q, i) => k.makeLineEdge(p3(q), p3(sec[(i + 1) % sec.length])));
  const face = k.makeFace(k.makeWire(edges));
  return k.revolve(face, { point: V(P), direction: V(d) }, 2 * Math.PI);
}

// The plane of a sketch on a flat face: its origin is the part origin dropped onto the face, X runs
// level where it can (along the part's X on a face that looks up or down) and the normal points out.
export function faceFrame(info) {
  const n = unit(info.n), o = mul3(n, dot3(info.p, n));
  const x = Math.abs(n[2]) > 0.9 ? unit(sub3([1, 0, 0], mul3(n, n[0]))) : unit(cross3([0, 0, 1], n));
  return { o, x, y: cross3(n, x), n };
}

// Signature of a face or edge from what mesh.js says about it, for storing in a feature.
export function sigOf(info, face) {
  const s = JSON.parse(JSON.stringify(info));
  if (face) s.face = 1;
  return s;
}
