// Mates written as equations, for the solver, the DOF counts and the mechanism alike: Tangent (standard)
// and the SolidWorks mechanical mates Hinge, Slot, Gear, Rack and Pinion and Screw.
//
// Each mate gives a list of [value, kind] rows that are all zero when it holds: kind 'dir' rows are
// unitless (sines of angles, radians), 'pos' rows are in mm. The couplings (Gear, Rack and Pinion,
// Screw) relate how far parts have turned and travelled since a reference pose kept on the mate (m.ref),
// so a gear driven by a motion turns the other one, a pinion moves its rack and a screw its nut.
// The reference is moved up to the current pose whenever the mate holds and a part has turned more
// than a quarter turn (rebaseMech), so a gear can turn without end. No DOM, so it runs in Node tests.
import * as THREE from 'three';
import { featWorld } from './features.js';
import { D2R, V3, clamp, perpPart, rotateAbout, translate } from './geometry.js';

const Q = THREE.Quaternion;
export const MECH = new Set(['tan', 'hinge', 'slot', 'gear', 'rack', 'screw']);
export const isMech = t => MECH.has(t);
// mates whose reference pose (m.ref) is taken when they are made
export const needsRef = m => m.t === 'gear' || m.t === 'rack' || m.t === 'screw' || (m.t === 'hinge' && !!m.lim);

// ---- turning about an axis
const quatOf = (world, id) => { const r = world.rt.get(id); if (!r) return null; r.g.updateWorldMatrix(true, false); return new Q().setFromRotationMatrix(r.g.matrixWorld); };
// The frame a gear pair is measured in: its carrier, the line between the two gear axes. Its Z is the first
// gear's axis and its X points from that axis to the second gear's (for crossed axes, more than 60° apart
// as bevel gears: the second axis square to the first), so it turns with whatever holds the two axes (a housing turned as a whole, a
// library component placed turned in a line, the arm of a planetary train) and neither gear turning about
// its own axis moves it. Gear turns are measured relative to it, as (ω − ω_carrier) in the gear law.
// Returns null when the axes coincide (no carrier to measure from).
function carrierQ(A, B) {
  const z = A.n.clone().normalize(), nb = B.n.clone().normalize();
  const v = Math.abs(z.dot(nb)) > 0.5 ? B.p.clone().sub(A.p) : nb, x = v.clone().sub(z.clone().multiplyScalar(v.dot(z)));
  if (x.length() < 1e-6) return null;
  x.normalize(); const y = z.clone().cross(x);
  return new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}
// Angle (rad, -π..π) of rotation q about the unit axis n: the twist part of q.
function twist(q, n) {
  let x = q.x, y = q.y, z = q.z, w = q.w; if (w < 0) { x = -x; y = -y; z = -z; w = -w; }
  return 2 * Math.atan2(x * n.x + y * n.y + z * n.z, w);
}
const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a <= -Math.PI) a += 2 * Math.PI; return a; };
const q4 = (a, i) => new Q(a[i], a[i + 1], a[i + 2], a[i + 3]);
// a part's turn in the gear pair's carrier frame C, and the relative turn of part a seen from part b
const inFrame = (world, id, C) => { const q = quatOf(world, id); return q && C && C.clone().invert().multiply(q); };
const relQ = (world, a, b) => { const qa = quatOf(world, a), qb = quatOf(world, b); return qa && qb ? qb.invert().multiply(qa) : null; };
const R6 = x => Math.round(x * 1e9) / 1e9;

// The reference pose of a coupling mate, from the parts' current poses.
export function mechRef(world, m) {
  const A = featWorld(world, m.a), B = featWorld(world, m.b); if (!A || !B) return null;
  if (m.t === 'gear') { const C = carrierQ(A, B), qa = inFrame(world, m.a.id, C), qb = inFrame(world, m.b.id, C); return qa && qb ? [...qa.toArray(), ...qb.toArray()].map(R6) : null; }
  if (m.t === 'rack' || m.t === 'screw') {
    const q = m.t === 'rack' ? relQ(world, m.b.id, m.a.id) : relQ(world, m.a.id, m.b.id); if (!q) return null;
    return [R6(travel(m, A, B)), ...q.toArray().map(R6)];
  }
  if (m.t === 'hinge') { const q = relQ(world, m.a.id, m.b.id); return q ? q.toArray().map(R6) : null; }
  return null;
}
// rack: where the rack is along its own direction, seen from the pinion's axis; screw: where the nut is along the screw's axis
function travel(m, A, B) {
  if (m.t === 'rack') return A.p.clone().sub(B.p).dot(A.n.clone().normalize());
  return A.p.clone().sub(B.p).dot(B.n.clone().normalize());
}
// How far each side has turned (rad) and travelled (mm) since the reference: { ta, tb, d } as each type needs.
export function mechState(world, m) {
  const r = m.ref, A = featWorld(world, m.a), B = featWorld(world, m.b); if (!A || !B) return null;
  if (m.t === 'gear') {
    if (!Array.isArray(r) || r.length !== 8) return null;
    const C = carrierQ(A, B); if (!C) return null;
    // a gear mate from before the carrier frame (round 1 measured in the top component's frame): take its
    // reference again where the gears stand, which is where they mesh
    if (m.rf !== 2) { const nr = mechRef(world, m); if (!nr) return null; m.ref = nr; m.rf = 2; return mechState(world, m); }
    const qa = inFrame(world, m.a.id, C), qb = inFrame(world, m.b.id, C); if (!qa || !qb) return null;
    const ci = C.clone().invert(), na = A.n.clone().normalize().applyQuaternion(ci), nb = B.n.clone().normalize().applyQuaternion(ci);
    const sg = na.dot(nb) < -1e-6 ? -1 : 1; // the second axis counted the same way round as the first
    return { ta: wrap(twist(qa.multiply(q4(r, 0).invert()), na)), tb: sg * wrap(twist(qb.multiply(q4(r, 4).invert()), nb)), A, B };
  }
  if (m.t === 'rack' || m.t === 'screw') {
    if (!Array.isArray(r) || r.length !== 5) return null;
    const pin = m.t === 'rack' ? m.b.id : m.a.id, other = m.t === 'rack' ? m.a.id : m.b.id;
    const q = relQ(world, pin, other); if (!q) return null;
    const ax = B.n.clone().normalize().applyQuaternion(quatOf(world, other).invert()); // the pinion's or the screw's axis, in the other part's frame
    return { t: wrap(twist(q.multiply(q4(r, 1).invert()), ax)), d: travel(m, A, B) - r[0], A, B };
  }
  if (m.t === 'hinge') {
    if (!Array.isArray(r) || r.length !== 4) return null;
    const q = relQ(world, m.a.id, m.b.id); if (!q) return null;
    const ax = B.n.clone().normalize().applyQuaternion(quatOf(world, m.b.id).invert());
    return { t: wrap(twist(q.multiply(q4(r, 0).invert()), ax)), A, B };
  }
  return null;
}
const lims = m => { const a = +m.v || 0, b = +m.v2 || 0; return [Math.min(a, b) * D2R, Math.max(a, b) * D2R]; };

// ---- equations
const crossN = (a, b) => a.clone().normalize().cross(b.clone().normalize());
// the coupling rows of a gear, rack or screw (mm)
function coupling(world, m) {
  const c = mechState(world, m); if (!c) return null;
  const s = m.s < 0 ? -1 : 1;
  if (m.t === 'gear') return ((+m.v || 0) * c.ta + s * (+m.v2 || 0) * c.tb) / 2;
  if (m.t === 'rack') return c.d - s * (+m.v || 0) / 2 * c.t;
  return c.d - s * (+m.v || 0) * c.t / (2 * Math.PI);
}
// The slot a feature names: its two end axes and the axis direction, in world coordinates.
const slotW = S => S && S.q ? { p1: S.p, p2: S.q, n: S.n.clone().normalize(), L: S.q.clone().sub(S.p).length() } : null;
// opt.dof: for counting degrees of freedom, where a limit (hinge angle limits, a free slot's ends) takes
// nothing away even when the part sits on it: its row is left at zero.
export function mechEqs(world, m, opt = {}) {
  const out = [], D = v => out.push([v, 'dir']), P = v => out.push([v, 'pos']);
  const vD = v => { D(v.x); D(v.y); D(v.z); }, vP = v => { P(v.x); P(v.y); P(v.z); };
  const F = k => m[k] && featWorld(world, m[k]);
  const A = F('a'), B = F('b'); if (!A || !B) return out;
  const s = m.s < 0 ? -1 : 1;
  switch (m.t) {
    case 'tan': {
      if (A.k === 'axis' && B.k === 'axis') { // two cylinders: axes parallel, rims touching (outside, or inside with Anti-Aligned)
        vD(crossN(A.n, B.n));
        const d = A.p.clone().sub(B.p).cross(B.n.clone().normalize()).length(), ra = A.r || 0, rb = B.r || 0;
        P(d - (s > 0 ? ra + rb : Math.abs(ra - rb)));
      } else { // a cylinder on a plane: its axis square to the plane's normal, one radius off the plane
        const Pl = A.k === 'plane' ? A : B, Cy = Pl === A ? B : A;
        D(Cy.n.clone().normalize().dot(Pl.n));
        P(Cy.p.clone().sub(Pl.p).dot(Pl.n) - s * (Cy.r || 0));
      }
      break;
    }
    case 'hinge': {
      vD(crossN(A.n, B.n)); vP(A.p.clone().sub(B.p).cross(B.n.clone().normalize()));
      const C = F('c'), Dd = F('d'); if (C && Dd) P(C.p.clone().sub(Dd.p).dot(Dd.n));
      if (m.lim) { const c = mechState(world, m); if (c) { const [lo, hi] = lims(m); D(opt.dof ? 0 : c.t - clamp(c.t, lo, hi)); } }
      break;
    }
    case 'slot': {
      const S = slotW(B); if (!S || S.L < 1e-6) break;
      vD(crossN(A.n, S.n));
      const u = S.p2.clone().sub(S.p1).divideScalar(S.L), w = S.n.clone().cross(u), rel = A.p.clone().sub(S.p1);
      P(rel.dot(w));
      const t = rel.dot(u), con = m.con || 'free';
      P(con === 'center' ? t - S.L / 2 : con === 'dist' ? t - (+m.v || 0) : con === 'pct' ? t - clamp(+m.v || 0, 0, 100) / 100 * S.L : opt.dof ? 0 : t - clamp(t, 0, S.L));
      break;
    }
    case 'gear': { const c = coupling(world, m); if (c != null) P(c); break; }
    case 'rack': { const c = coupling(world, m); if (c != null) P(c); break; }
    case 'screw': { vD(crossN(A.n, B.n)); vP(A.p.clone().sub(B.p).cross(B.n.clone().normalize())); const c = coupling(world, m); if (c != null) P(c); break; }
  }
  return out;
}
// How far a mate is from holding: { mm, deg }.
export function mechResidual(world, m) {
  let mm = 0, dd = 0;
  for (const [v, k] of mechEqs(world, m)) if (k === 'pos') mm += v * v; else dd += v * v;
  return { mm: Math.sqrt(mm), deg: Math.asin(Math.min(1, Math.sqrt(dd))) / D2R };
}

// ---- snapping one side onto the other (the solver's first pass); returns how far it moved (mm + deg)
const feat = (world, m, k) => m[k] && featWorld(world, m[k]);
function turnTo(g, from, to, piv) {
  const a = from.clone().normalize(), b = to.clone().normalize(), c = a.dot(b);
  if (c > 1 - 1e-12) return 0;
  const q = c < -0.9999 ? new Q().setFromAxisAngle(perpPart(new V3(1, 0.3, 0.2), a), Math.PI) : new Q().setFromUnitVectors(a, b);
  rotateAbout(g, q, piv); return Math.acos(clamp(c, -1, 1)) / D2R;
}
const spin = (g, n, a, piv) => { if (Math.abs(a) < 1e-9) return 0; rotateAbout(g, new Q().setFromAxisAngle(n.clone().normalize(), a), piv); return Math.abs(a) / D2R; };
const shift = (g, v) => { if (!v || v.length() < 1e-7) return 0; translate(g, v); return v.length(); };
// an axis brought onto another (sign free): turn, then move onto the line
function ontoAxis(g, world, m, km, kf) {
  let M = feat(world, m, km); const Fx = feat(world, m, kf); if (!M || !Fx) return 0;
  const want = Fx.n.clone().multiplyScalar(M.n.dot(Fx.n) < 0 ? -1 : 1);
  let mv = turnTo(g, M.n, want, M.p); M = feat(world, m, km);
  const n = Fx.n.clone().normalize(), foot = Fx.p.clone().add(n.clone().multiplyScalar(M.p.clone().sub(Fx.p).dot(n)));
  return mv + shift(g, foot.sub(M.p));
}
export function mechApply(world, m, side) {
  const id = (side === 'a' ? m.a : m.b).id, g = world.rt.get(id).g, sw = side === 'b';
  const km = sw ? 'b' : 'a', kf = sw ? 'a' : 'b';
  let moved = 0;
  switch (m.t) {
    case 'tan': {
      let M = feat(world, m, km); const Fx = feat(world, m, kf); if (!M || !Fx) return -1;
      const s = m.s < 0 ? -1 : 1;
      if (M.k === 'axis' && Fx.k === 'axis') {
        moved += turnTo(g, M.n, Fx.n.clone().multiplyScalar(M.n.dot(Fx.n) < 0 ? -1 : 1), M.p); M = feat(world, m, km);
        const n = Fx.n.clone().normalize(), rel = M.p.clone().sub(Fx.p); rel.sub(n.clone().multiplyScalar(rel.dot(n)));
        const want = s > 0 ? (M.r || 0) + (Fx.r || 0) : Math.abs((M.r || 0) - (Fx.r || 0));
        const dir = rel.length() > 1e-9 ? rel.clone().normalize() : perpPart(new V3(1, 0.2, 0.1), n);
        moved += shift(g, dir.multiplyScalar(want - rel.length()));
      } else if (M.k === 'axis') { // the cylinder moves onto the plane
        moved += turnTo(g, M.n, perpPart(M.n, Fx.n), M.p); M = feat(world, m, km);
        moved += shift(g, Fx.n.clone().multiplyScalar(s * (M.r || 0) - M.p.clone().sub(Fx.p).dot(Fx.n)));
      } else { // the plane moves onto the cylinder
        moved += turnTo(g, M.n, perpPart(M.n, Fx.n), M.p); M = feat(world, m, km);
        const n = M.n.clone().normalize();
        moved += shift(g, n.clone().multiplyScalar(-(s * (Fx.r || 0) - Fx.p.clone().sub(M.p).dot(n))));
      }
      return moved;
    }
    case 'hinge': case 'screw': {
      moved += ontoAxis(g, world, m, km, kf);
      if (m.t === 'hinge') {
        const C = feat(world, m, sw ? 'd' : 'c'), Dd = feat(world, m, sw ? 'c' : 'd');
        if (C && Dd) { const n = Dd.n.clone().normalize(); moved += shift(g, n.multiplyScalar(-C.p.clone().sub(Dd.p).dot(n))); }
        if (m.lim) {
          const c = mechState(world, m); if (c) {
            const [lo, hi] = lims(m), d = clamp(c.t, lo, hi) - c.t, B = feat(world, m, 'b');
            if (Math.abs(d) > 1e-9) moved += spin(g, B.n, sw ? -d : d, B.p);
          }
        }
      } else {
        const c = mechState(world, m), err = coupling(world, m); if (c && err != null) {
          const B = feat(world, m, 'b'), n = B.n.clone().normalize();
          moved += shift(g, n.multiplyScalar(sw ? err : -err));
        }
      }
      return moved;
    }
    case 'slot': {
      if (sw) { // the slot's part moves to the pin: bring the slot's axis direction and line to the pin
        let S = slotW(feat(world, m, 'b')); const Pn = feat(world, m, 'a'); if (!S || !Pn) return -1;
        moved += turnTo(g, S.n, Pn.n.clone().multiplyScalar(S.n.dot(Pn.n) < 0 ? -1 : 1), S.p1); S = slotW(feat(world, m, 'b'));
        const u = S.p2.clone().sub(S.p1).divideScalar(S.L || 1), w = S.n.clone().cross(u), rel = Pn.p.clone().sub(S.p1);
        const t = rel.dot(u), con = m.con || 'free', want = con === 'center' ? S.L / 2 : con === 'dist' ? +m.v || 0 : con === 'pct' ? clamp(+m.v || 0, 0, 100) / 100 * S.L : clamp(t, 0, S.L);
        return moved + shift(g, w.multiplyScalar(rel.dot(w)).add(u.multiplyScalar(t - want)));
      }
      let Pn = feat(world, m, 'a'); const S = slotW(feat(world, m, 'b')); if (!Pn || !S) return -1;
      moved += turnTo(g, Pn.n, S.n.clone().multiplyScalar(Pn.n.dot(S.n) < 0 ? -1 : 1), Pn.p); Pn = feat(world, m, 'a');
      const u = S.p2.clone().sub(S.p1).divideScalar(S.L || 1), w = S.n.clone().cross(u), rel = Pn.p.clone().sub(S.p1);
      const t = rel.dot(u), con = m.con || 'free', want = con === 'center' ? S.L / 2 : con === 'dist' ? +m.v || 0 : con === 'pct' ? clamp(+m.v || 0, 0, 100) / 100 * S.L : clamp(t, 0, S.L);
      return moved + shift(g, w.multiplyScalar(-rel.dot(w)).add(u.multiplyScalar(want - t)));
    }
    case 'gear': {
      const c = mechState(world, m), err = coupling(world, m); if (!c || err == null) return 0;
      const ra = (+m.v || 0) / 2, rb = (+m.v2 || 0) / 2, s = m.s < 0 ? -1 : 1;
      if (!sw) { if (ra < 1e-9) return 0; const A = c.A; return spin(g, A.n, -err / ra, A.p); }
      if (rb < 1e-9) return 0;
      const B = c.B, A = c.A, sg = A.n.dot(B.n) < -1e-6 ? -1 : 1;
      return spin(g, B.n, -err / (s * rb) * sg, B.p);
    }
    case 'rack': {
      const c = mechState(world, m), err = coupling(world, m); if (!c || err == null) return 0;
      const s = m.s < 0 ? -1 : 1, rp = (+m.v || 0) / 2;
      if (!sw) return shift(g, c.A.n.clone().normalize().multiplyScalar(-err));
      if (rp < 1e-9) return 0;
      return spin(g, c.B.n, err / (s * rp), c.B.p);
    }
  }
  return 0;
}

// Move the reference of each coupling that holds up to the current poses once a part has turned a
// quarter turn since it, so the angles measured never wrap round. Keeps every mate as it is.
export function rebaseMech(world, doc, holds) {
  for (const m of doc.mates || []) {
    if (m.t !== 'gear' && m.t !== 'rack' && m.t !== 'screw') continue;
    const c = mechState(world, m); if (!c || !holds(m)) continue;
    const far = m.t === 'gear' ? Math.max(Math.abs(c.ta), Math.abs(c.tb)) : Math.abs(c.t);
    if (far < Math.PI / 2) continue;
    const r = mechRef(world, m); if (r) { m.ref = r; if (m.t === 'gear') m.rf = 2; }
  }
}

// ---- slots on a part, from its B-rep face table (see cad/mesh.js)
// A straight slot is two half-cylinders of the same radius with parallel axes, joined by flat sides one
// radius from the line between their axes. Given the face picked (an end or a side), the slot it belongs
// to: { p, q (the two end axis points, in the part's coordinates), n (axis direction), r }, or null.
export function slotOf(faces, fi) {
  if (!faces || !faces[fi]) return null;
  const v = a => new V3(...a), ends = [], pairs = [];
  for (let i = 0; i < faces.length; i++) {
    const a = faces[i]; if (!a || a.k !== 'axis' || !(a.r > 0)) continue;
    for (let j = i + 1; j < faces.length; j++) {
      const b = faces[j]; if (!b || b.k !== 'axis' || !(b.r > 0) || Math.abs(a.r - b.r) > 1e-3 * Math.max(1, a.r)) continue;
      const na = v(a.n).normalize(), nb = v(b.n).normalize(); if (Math.abs(na.dot(nb)) < 0.9999) continue;
      const d = v(b.p).sub(v(a.p)); d.sub(na.clone().multiplyScalar(d.dot(na)));
      const L = d.length(); if (L < 1e-3) continue;
      const u = d.clone().divideScalar(L), w = na.clone().cross(u);
      // flat sides one radius off the slot's centre line, square to w
      const sides = [];
      faces.forEach((s, k) => { if (s && s.k === 'plane' && Math.abs(Math.abs(v(s.n).dot(w)) - 1) < 1e-4 && Math.abs(Math.abs(v(s.p).sub(v(a.p)).dot(w)) - a.r) < 1e-3 * Math.max(1, a.r)) { const t = v(s.p).sub(v(a.p)).dot(u); if (t > -1e-3 && t < L + 1e-3) sides.push(k); } });
      if (!sides.length) continue;
      pairs.push({ i, j, L, sides, na, a, b });
    }
  }
  const pick = pairs.filter(P => P.i === fi || P.j === fi || P.sides.includes(fi)).sort((x, y) => x.L - y.L)[0];
  if (!pick) return null;
  ends.push(v(pick.a.p), v(pick.b.p));
  const n = pick.na, q = ends[1].clone().sub(n.clone().multiplyScalar(ends[1].clone().sub(ends[0]).dot(n)));
  const R = x => Math.round(x * 1e6) / 1e6;
  return { p: ends[0].toArray().map(R), q: q.toArray().map(R), n: n.toArray().map(R), r: pick.a.r };
}
