// Part modeling: 2D sketches (rectangle, circle, polygon, slot, polyline) on a sketch plane, and the
// features built from them (Extrude, Revolve, Cut-Extrude with Blind or Through All depth). No DOM, so it runs in Node tests.
// Units are mm and degrees. Sketch coordinates are (u, v) on the plane; the plane normal is n = u × v.
import * as THREE from 'three';
import { Brush, Evaluator, SUBTRACTION } from 'three-bvh-csg';

const V2 = THREE.Vector2, V3 = THREE.Vector3, D2R = Math.PI / 180;

// Sketch planes: u and v axes in part coordinates (Z up). Front looks from −Y, as in SolidWorks.
export const PLANES = {
  XY: { l: 'Top plane (XY)', u: [1, 0, 0], v: [0, 1, 0] },
  XZ: { l: 'Front plane (XZ)', u: [1, 0, 0], v: [0, 0, 1] },
  YZ: { l: 'Right plane (YZ)', u: [0, 1, 0], v: [0, 0, 1] },
};
// Basis matrix (columns u, v, n) of a plane at an offset along n.
export function planeMatrix(pl, off = 0) {
  const P = PLANES[pl] || PLANES.XY, u = new V3(...P.u), v = new V3(...P.v), n = u.clone().cross(v);
  return new THREE.Matrix4().makeBasis(u, v, n).setPosition(n.clone().multiplyScalar(+off || 0));
}

// Sketch entities and the fields the Part editor shows for each one.
export const ENT = {
  rect: { l: 'Rectangle', f: [['x', 'Center X'], ['y', 'Center Y'], ['w', 'Width', 1], ['h', 'Height', 1], ['r', 'Corner radius', 0]] },
  circle: { l: 'Circle', f: [['x', 'Center X'], ['y', 'Center Y'], ['d', 'Diameter', 1]] },
  ngon: { l: 'Polygon', f: [['x', 'Center X'], ['y', 'Center Y'], ['n', 'Sides', 3], ['d', 'Circumscribed Ø', 1], ['a', 'Rotation (°)']] },
  slot: { l: 'Slot', f: [['x', 'Center X'], ['y', 'Center Y'], ['l', 'Center distance', 0], ['w', 'Width', 1], ['a', 'Rotation (°)']] },
  poly: { l: 'Polyline', f: [] },
};
const num = (x, d = 0) => Number.isFinite(+x) ? +x : d;

// Closed loop of points for one entity, plus the arcs it contains (for picking cylinder axes).
export function entLoop(e) {
  const pts = [], arcs = [];
  const x = num(e.x), y = num(e.y);
  if (e.t === 'rect') {
    const w = Math.max(num(e.w, 1), 0.1) / 2, h = Math.max(num(e.h, 1), 0.1) / 2, r = Math.max(0, Math.min(num(e.r), w - 0.01, h - 0.01));
    if (r < 0.01) pts.push(new V2(x - w, y - h), new V2(x + w, y - h), new V2(x + w, y + h), new V2(x - w, y + h));
    else {
      const cs = [[w - r, -h + r, -90], [w - r, h - r, 0], [-w + r, h - r, 90], [-w + r, -h + r, 180]];
      for (const [cx, cy, a0] of cs) {
        for (let k = 0; k <= 8; k++) { const a = (a0 + k * 90 / 8) * D2R; pts.push(new V2(x + cx + r * Math.cos(a), y + cy + r * Math.sin(a))); }
        arcs.push({ x: x + cx, y: y + cy, r });
      }
    }
  } else if (e.t === 'circle') {
    const r = Math.max(num(e.d, 1), 0.1) / 2, N = 48;
    for (let k = 0; k < N; k++) { const a = k / N * Math.PI * 2; pts.push(new V2(x + r * Math.cos(a), y + r * Math.sin(a))); }
    arcs.push({ x, y, r });
  } else if (e.t === 'ngon') {
    const n = Math.max(3, Math.min(64, Math.round(num(e.n, 6)))), r = Math.max(num(e.d, 1), 0.1) / 2, a0 = num(e.a) * D2R;
    for (let k = 0; k < n; k++) { const a = a0 + k / n * Math.PI * 2; pts.push(new V2(x + r * Math.cos(a), y + r * Math.sin(a))); }
  } else if (e.t === 'slot') {
    const l = Math.max(num(e.l), 0) / 2, r = Math.max(num(e.w, 1), 0.1) / 2, a0 = num(e.a) * D2R, c = Math.cos(a0), s = Math.sin(a0), N = 16;
    const P = (px, py) => new V2(x + px * c - py * s, y + px * s + py * c);
    for (let k = 0; k <= N; k++) { const a = -Math.PI / 2 + k / N * Math.PI; pts.push(P(l + r * Math.cos(a), r * Math.sin(a))); }
    for (let k = 0; k <= N; k++) { const a = Math.PI / 2 + k / N * Math.PI; pts.push(P(-l + r * Math.cos(a), r * Math.sin(a))); }
    const e1 = P(l, 0), e2 = P(-l, 0);
    arcs.push({ x: e1.x, y: e1.y, r }, { x: e2.x, y: e2.y, r });
  } else if (e.t === 'poly') {
    for (const p of e.pts || []) if (Array.isArray(p) && p.length === 2) pts.push(new V2(num(p[0]), num(p[1])));
  }
  return { pts, arcs };
}
export const loopArea = pts => THREE.ShapeUtils.area(pts);
export function inside(p, pts) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}
const loopIn = (a, b) => a.pts.every(p => inside(p, b.pts));

// Turn the entities into outer profiles with holes: a loop inside an odd number of loops is a hole.
// Returns [{ outer: loop, holes: [loop] }], each loop { pts (counter-clockwise), arcs }.
export function profiles(ents, extraHoles = []) {
  const loops = (ents || []).map(entLoop).filter(l => l.pts.length >= 3 && Math.abs(loopArea(l.pts)) > 1e-3);
  for (const l of loops) if (loopArea(l.pts) < 0) l.pts.reverse();
  loops.sort((a, b) => loopArea(b.pts) - loopArea(a.pts));
  const depth = loops.map((l, i) => loops.filter((o, j) => j < i && loopIn(l, o)).length);
  const out = [];
  loops.forEach((l, i) => { if (depth[i] % 2 === 0) out.push({ outer: l, holes: [], d: depth[i] }); });
  loops.forEach((l, i) => {
    if (depth[i] % 2 === 0) return;
    const host = out.filter(o => o.d === depth[i] - 1 && loopIn(l, o.outer)).sort((a, b) => loopArea(a.outer.pts) - loopArea(b.outer.pts))[0];
    if (host) host.holes.push(l);
  });
  for (const h of extraHoles) {
    const host = out.find(o => loopIn(h, o.outer) && !o.holes.some(x => loopIn(h, x) || loopIn(x, h)));
    if (host) host.holes.push(h);
  }
  return out;
}

const shapeOf = pr => { const s = new THREE.Shape(pr.outer.pts); for (const h of pr.holes) s.holes.push(new THREE.Path([...h.pts].reverse())); return s; };
const r4 = x => { const v = Math.round(x * 1e4) / 1e4; return Math.abs(v) < 1e-9 ? 0 : v; };

// Extruded solid of a sketch between z0 and z0 + d along the plane normal, in part coordinates.
function extrudeGeo(sk, z0, d) {
  const geos = [];
  for (const pr of profiles(sk.ents)) {
    const g = new THREE.ExtrudeGeometry(shapeOf(pr), { depth: d, bevelEnabled: false, curveSegments: 12 });
    g.translate(0, 0, z0); g.applyMatrix4(planeMatrix(sk.pl, sk.off)); g.deleteAttribute('uv'); g.clearGroups();
    geos.push(g);
  }
  return geos;
}
// Cylinder axes a sketch contributes (round outlines, holes and slot ends), in part coordinates.
function sketchCyls(sk) {
  const M = planeMatrix(sk.pl, sk.off), n = new V3().setFromMatrixColumn(M, 2).normalize(), out = [];
  for (const e of sk.ents || []) for (const a of entLoop(e).arcs) out.push({ p: new V3(a.x, a.y, 0).applyMatrix4(M).toArray().map(r4), n: n.toArray().map(r4), r: r4(a.r) });
  return out;
}
// End conditions of extrusions and cuts: where the solid starts (z0) and how deep it is (d), along the normal.
// A cut goes into the material by default, against the normal, so a sketch on a top face cuts down.
export const CUT_END = { blind: 'Blind (set depth)', thru: 'Through All', thru2: 'Through All, both directions' };
function span(f, big) {
  const d = Math.max(num(f.d, 10), 0.1), dir = f.dir || 'fwd';
  if (f.t === 'extrude') return dir === 'mid' ? [-d / 2, d] : dir === 'rev' ? [-d, d] : [0, d];
  const e = 0.05; // a cut starts a hair outside the sketch plane so it opens cleanly on a face there
  if (f.end === 'thru2') return [-big, 2 * big];
  if (f.end === 'thru') return dir === 'rev' ? [-e, big] : [-big, big + e];
  return dir === 'mid' ? [-d / 2, d] : dir === 'rev' ? [-e, d + e] : [-d, d + e];
}

let EVAL = null;
function subtract(geo, tools) {
  if (!EVAL) { EVAL = new Evaluator(); EVAL.attributes = ['position', 'normal']; EVAL.useGroups = false; }
  let a = new Brush(geo); a.updateMatrixWorld();
  for (const t of tools) {
    const b = new Brush(t); b.updateMatrixWorld();
    const tb = new THREE.Box3().setFromBufferAttribute(t.attributes.position);
    if (!a.geometry.boundingBox) a.geometry.computeBoundingBox();
    if (!tb.intersectsBox(a.geometry.boundingBox)) continue;
    a = EVAL.evaluate(a, b, SUBTRACTION); a.updateMatrixWorld();
  }
  return a.geometry;
}

// Build the meshes of a part, in part coordinates. Extrude and Revolve add a body each; a Cut-Extrude
// removes material from every body made before it (Blind, Through All or both directions).
// Returns [{ geometry, fi, pf }]; pf lists the part's cylinder axes so mates can pick them.
export function partMeshes(part) {
  const feats = (part && Array.isArray(part.feats) ? part.feats : []).filter(f => f && f.sk);
  let bodies = []; const cyls = [];
  feats.forEach((f, fi) => {
    const sk = f.sk;
    if (f.t === 'extrude') {
      const [z0, d] = span(f);
      for (const g of extrudeGeo(sk, z0, d)) bodies.push({ g, fi });
      cyls.push(...sketchCyls(sk));
    } else if (f.t === 'revolve') {
      const ang = Math.max(1, Math.min(360, num(f.ang, 360))), M = planeMatrix(sk.pl, sk.off);
      for (const pr of profiles(sk.ents)) {
        const pts = pr.outer.pts.map(p => new V2(Math.max(0, p.x), p.y));
        if (pts.length < 3) continue;
        // LatheGeometry turns about its Y axis, so lathe (x, y, z) maps to plane (u, v, n): the sketch's v axis is the axis.
        const g = new THREE.LatheGeometry([...pts, pts[0].clone()], 48, 0, ang * D2R);
        g.applyMatrix4(M); g.deleteAttribute('uv');
        bodies.push({ g, fi });
      }
      cyls.push({ p: new V3().setFromMatrixPosition(M).toArray().map(r4), n: new V3().setFromMatrixColumn(M, 1).normalize().toArray().map(r4), r: 0 });
    } else if (f.t === 'cut' && bodies.length) {
      const box = new THREE.Box3(); for (const b of bodies) { b.g.computeBoundingBox(); box.union(b.g.boundingBox); }
      const big = box.getSize(new V3()).length() * 2 + 100, [z0, d] = span(f, big);
      const tools = extrudeGeo(sk, z0, d); if (!tools.length) return;
      bodies = bodies.map(b => ({ ...b, g: subtract(b.g, tools) })).filter(b => b.g.attributes.position && b.g.attributes.position.count);
      cyls.push(...sketchCyls(sk));
    }
  });
  for (const b of bodies) { if (!b.g.attributes.normal) b.g.computeVertexNormals(); b.g.computeBoundingBox(); b.g.computeBoundingSphere(); }
  return bodies.map(b => ({ geometry: b.g, fi: b.fi, pf: { cyls } }));
}

// Mate feature from a hit on a part mesh, in part coordinates: { k, n, p } or null.
// lp: hit point, ln: face normal. A hit on a round face gives that cylinder's axis; anything else a plane.
export function partFeat(pf, lp, ln) {
  if (!pf) return null;
  const R = a => a.map(r4), n = ln.clone().normalize();
  for (const c of pf.cyls || []) {
    const cn = new V3(...c.n), d = lp.clone().sub(new V3(...c.p)), rad = d.sub(cn.clone().multiplyScalar(d.dot(cn))), dist = rad.length();
    if (dist < 1e-3 || Math.abs(n.dot(cn)) > 0.2) continue;
    if (c.r && Math.abs(dist - c.r) > Math.max(0.6, c.r * 0.04)) continue;
    if (Math.abs(n.dot(rad.divideScalar(dist))) < 0.8) continue;
    return { k: 'axis', n: c.n.slice(), p: c.p.slice() };
  }
  const s = n.toArray().map(x => Math.abs(x) < 1e-4 ? 0 : Math.abs(Math.abs(x) - 1) < 1e-4 ? Math.sign(x) : x);
  return { k: 'plane', n: R(new V3(...s).normalize().toArray()), p: R(lp.toArray()) };
}

// Part templates in the Component Designer library.
const ext = (pl, ents, d, o = {}) => ({ t: 'extrude', sk: { pl, off: 0, ents }, d, dir: 'fwd', ...o });
export const PART_PRESETS = [
  { id: 'pBox', name: 'Block', sub: 'Rectangle extruded 50 mm', part: { feats: [ext('XY', [{ t: 'rect', x: 0, y: 0, w: 200, h: 100, r: 0 }], 50)] } },
  { id: 'pCyl', name: 'Cylinder', sub: 'Ø100 × 120 mm', part: { feats: [ext('XY', [{ t: 'circle', x: 0, y: 0, d: 100 }], 120)] } },
  { id: 'pPlate', name: 'Plate with Holes', sub: '300 × 200 × 15 mm, 4 × Ø12', part: { feats: [ext('XY', [{ t: 'rect', x: 0, y: 0, w: 300, h: 200, r: 10 }, ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => ({ t: 'circle', x: a * 125, y: b * 75, d: 12 }))], 15)] } },
  { id: 'pRail', name: 'Rail', sub: '600 mm guide rail', part: { feats: [ext('XY', [{ t: 'rect', x: 0, y: 0, w: 600, h: 40, r: 0 }], 30)] } },
  { id: 'pCarriage', name: 'Carriage', sub: 'Block with a slot for a rail', part: { feats: [ext('YZ', [{ t: 'poly', pts: [[-50, 0], [-20, 0], [-20, 30], [20, 30], [20, 0], [50, 0], [50, 50], [-50, 50]] }], 100, { dir: 'mid' })] } },
  { id: 'pL', name: 'L-Bracket', sub: '100 × 80, 10 mm thick', part: { feats: [ext('XZ', [{ t: 'poly', pts: [[0, 0], [100, 0], [100, 10], [10, 10], [10, 80], [0, 80]] }], 60, { dir: 'mid' })] } },
  { id: 'pShaft', name: 'Stepped Shaft', sub: 'Revolved profile, Ø40 / Ø25', part: { feats: [{ t: 'revolve', sk: { pl: 'XZ', off: 0, ents: [{ t: 'poly', pts: [[0, 0], [20, 0], [20, 120], [12.5, 120], [12.5, 200], [0, 200]] }] }, ang: 360 }] } },
  { id: 'pPocket', name: 'Block with Pocket', sub: 'Blind cut 20 mm deep and a Ø20 hole', part: { feats: [ext('XY', [{ t: 'rect', x: 0, y: 0, w: 200, h: 120, r: 0 }], 50), { t: 'cut', sk: { pl: 'XY', off: 50, ents: [{ t: 'rect', x: -30, y: 0, w: 80, h: 60, r: 8 }] }, end: 'blind', d: 20, dir: 'fwd' }, { t: 'cut', sk: { pl: 'XY', off: 50, ents: [{ t: 'circle', x: 60, y: 0, d: 20 }] }, end: 'thru', d: 10, dir: 'fwd' }] } },
  { id: 'pDisc', name: 'Disc with Bore', sub: 'Ø200 × 20 mm, Ø30 bore', part: { feats: [ext('XY', [{ t: 'circle', x: 0, y: 0, d: 200 }, { t: 'circle', x: 0, y: 0, d: 30 }], 20)] } },
  { id: 'pSketch', name: 'Custom Sketch', sub: 'Start from a polyline you draw', part: { feats: [ext('XY', [{ t: 'poly', pts: [[-60, -40], [60, -40], [60, 0], [0, 40], [-60, 40]] }], 40)] } },
];
export const defaultPart = () => JSON.parse(JSON.stringify(PART_PRESETS[0].part));

// Keep only well-formed features and entities (files and library entries from elsewhere).
export function fixPart(part) {
  const feats = part && Array.isArray(part.feats) ? part.feats : [];
  const ent = e => {
    if (!e || !ENT[e.t]) return null;
    const o = { t: e.t };
    if (e.t === 'poly') { o.pts = (Array.isArray(e.pts) ? e.pts : []).filter(p => Array.isArray(p) && p.length === 2).map(p => [num(p[0]), num(p[1])]); return o.pts.length >= 3 ? o : null; }
    for (const [k] of ENT[e.t].f) o[k] = num(e[k]);
    return o;
  };
  const out = feats.filter(f => f && ['extrude', 'revolve', 'cut'].includes(f.t) && f.sk).map(f => {
    const o = { t: f.t, sk: { pl: PLANES[f.sk.pl] ? f.sk.pl : 'XY', off: num(f.sk.off), ents: (Array.isArray(f.sk.ents) ? f.sk.ents : []).map(ent).filter(Boolean) } };
    if (f.t !== 'revolve') { o.d = Math.max(num(f.d, 10), 0.1); o.dir = ['fwd', 'rev', 'mid'].includes(f.dir) ? f.dir : 'fwd'; }
    if (f.t === 'cut') o.end = CUT_END[f.end] ? f.end : 'blind';
    if (f.t === 'revolve') o.ang = Math.max(1, Math.min(360, num(f.ang, 360)));
    return o;
  });
  return { feats: out.length ? out : defaultPart().feats };
}
