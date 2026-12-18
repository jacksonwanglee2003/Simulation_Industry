// Free motions of each part in the Component Designer (dof.js gives the line's (f)/(-)/(+) marks). For every part, the mates that involve it give a set of constraint
// equations; the part's free motions are the small moves (3 translations, 3 rotations) that keep every
// equation at zero while the other parts stay put. 6 − rank of that Jacobian is the part's DOF.
// A part with 0 DOF is fully defined. Free motions are named as translations along an axis or
// rotations about an axis (preferring world axes and the cylinder axes the part is mated to).
import * as THREE from 'three';
import { couplerState } from './advanced.js';
import { featWorld } from './features.js';
import { D2R, M4, V3, rotateAbout, slotKeys, translate } from './geometry.js';

const cross = (a, b) => a.clone().cross(b);
// Constraint equations of one mate: list of [value, kind]; kind 'dir' is unitless, 'pos' is in mm.
function eqs(world, m) {
  const F = k => m[k] && featWorld(world, m[k]);
  const out = [], D = v => out.push([v, 'dir']), P = v => out.push([v, 'pos']);
  const vD = v => { D(v.x); D(v.y); D(v.z); }, vP = v => { P(v.x); P(v.y); P(v.z); };
  const A = F('a'), B = F('b'); if (!A || !B) return out;
  const same = A.k === B.k, plane = x => x.k === 'plane';
  const coinPP = () => { vD(cross(A.n, B.n)); P(A.p.clone().sub(B.p).dot(B.n)); };
  const coinAA = () => { vD(cross(A.n, B.n)); vP(cross(A.p.clone().sub(B.p), B.n)); };
  const coinPA = () => { const Pl = plane(A) ? A : B, Ax = plane(A) ? B : A; D(Ax.n.dot(Pl.n)); P(Ax.p.clone().sub(Pl.p).dot(Pl.n)); };
  switch (m.t) {
    case 'coin': case 'dist': if (same) { if (plane(A)) coinPP(); else coinAA(); } else coinPA(); break;
    case 'conc': coinAA(); break;
    case 'para': if (same) vD(cross(A.n, B.n)); else D(A.n.dot(B.n)); break;
    case 'perp': if (same) D(A.n.dot(B.n)); else vD(cross(A.n, B.n)); break;
    case 'angle': D(A.n.dot(B.n)); break;
    case 'lock': {
      if (!m.rel) break;
      const want = B.mesh.matrixWorld.clone().multiply(new M4().fromArray(m.rel)), ga = world.rt.get(m.a.id)?.g; if (!ga) break;
      vP(new V3().setFromMatrixPosition(ga.matrixWorld).sub(new V3().setFromMatrixPosition(want)));
      const q = new THREE.Quaternion().setFromRotationMatrix(want).invert().multiply(new THREE.Quaternion().setFromRotationMatrix(ga.matrixWorld));
      if (q.w < 0) { q.x = -q.x; q.y = -q.y; q.z = -q.z; }
      D(2 * q.x); D(2 * q.y); D(2 * q.z);
      break;
    }
    case 'profile': coinPP(); vP(cross(A.p.clone().sub(B.p), B.n)); break;
    case 'sym': {
      const C = F('c'); if (!C) break;
      const n = B.n.clone().sub(C.n.clone().multiplyScalar(2 * B.n.dot(C.n))).normalize();
      const p = B.p.clone().sub(C.n.clone().multiplyScalar(2 * B.p.clone().sub(C.p).dot(C.n)));
      vD(cross(A.n, n));
      if (plane(A)) P(A.p.clone().sub(p).dot(n)); else vP(cross(A.p.clone().sub(p), n));
      break;
    }
    case 'width': {
      const C = F('c'), Dd = F('d'); if (!C || !Dd) break;
      vD(cross(C.n, A.n));
      P(A.p.clone().add(B.p).multiplyScalar(0.5).sub(C.p.clone().add(Dd.p).multiplyScalar(0.5)).dot(A.n));
      break;
    }
    case 'coupler': { const c = couplerState(world, m); if (c) P(c.da - c.k * c.db); break; }
  }
  return out;
}

// Symmetric eigen-decomposition (Jacobi) of a small n×n matrix given as an array of rows.
function eigSym(A) {
  const n = A.length, a = A.map(r => r.slice()), V = A.map((_, i) => A.map((__, j) => +(i === j)));
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += a[i][j] ** 2;
    if (off < 1e-22) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(a[p][q]) < 1e-300) continue;
      const th = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq; }
      for (let k = 0; k < n; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk; }
      for (let k = 0; k < n; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq; }
    }
  }
  return { val: a.map((r, i) => r[i]), vec: A.map((_, j) => V.map(r => r[j])) };
}
const dot6 = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const norm6 = a => Math.sqrt(dot6(a, a));

function partBox(world, id) {
  const r = world.rt.get(id), b = new THREE.Box3();
  r.g.updateWorldMatrix(true, true);
  for (const m of r.own) b.expandByObject(m);
  if (b.isEmpty()) b.setFromCenterAndSize(r.g.getWorldPosition(new V3()), new V3(100, 100, 100));
  return b;
}
const AX = [['X', new V3(1, 0, 0)], ['Y', new V3(0, 1, 0)], ['Z', new V3(0, 0, 1)]];
const R1 = x => Math.round(x * 10) / 10, R4 = x => Math.round(x * 1e4) / 1e4;
function axisName(n) { for (const [l, v] of AX) if (Math.abs(Math.abs(n.dot(v)) - 1) < 1e-4) return (n.dot(v) < 0 ? '−' : '') + l; return null; }
export function dofLabel(f) {
  const n = new V3(...f.axis), an = axisName(n);
  const dir = an || `(${n.toArray().map(x => R1(x * 100) / 100).join(', ')})`;
  if (f.k === 'lin') return `Translate along ${dir}`;
  return `Rotate about ${dir} through (${f.pt.map(x => R1(x)).join(', ')}) mm`;
}

// Free motions of one part with every other part held still. Returns { n, free: [{ k, axis, pt, label }] }.
export function partDof(world, doc, id) {
  const it = world.item(id), r = world.rt.get(id);
  if (!it || !r) return null;
  if (it.fixed) return { n: 0, fixed: true, free: [] };
  const ms = (doc.mates || []).filter(m => slotKeys(m).some(k => m[k] && m[k].id === id));
  world.root.updateMatrixWorld(true);
  const box = partBox(world, id), c0 = box.getCenter(new V3()), L = Math.max(box.getSize(new V3()).length() / 2, 10);
  const g = r.g, pos0 = g.position.clone(), q0 = g.quaternion.clone();
  const restore = () => { g.position.copy(pos0); g.quaternion.copy(q0); g.updateMatrixWorld(true); };
  const evalAll = () => { const v = []; for (const m of ms) for (const [x, k] of eqs(world, m)) v.push(k === 'dir' ? x * L : x); return v; };
  const e0 = evalAll(), rows = e0.length;
  if (!rows) return { n: 6, free: freeAll(c0), L };
  const ht = 0.01, hr = 1e-4, cols = [];
  for (let j = 0; j < 6; j++) {
    const go = s => {
      if (j < 3) { const d = new V3(); d.setComponent(j, s * ht); translate(g, d); }
      else rotateAbout(g, new THREE.Quaternion().setFromAxisAngle(AX[j - 3][1], s * hr), c0);
      const v = evalAll(); restore(); return v;
    };
    const p = go(1), m = go(-1), h = j < 3 ? ht : hr * L;
    cols.push(p.map((x, i) => (x - m[i]) / (2 * h)));
  }
  const JtJ = cols.map(a => cols.map(b => dot6(a, b)));
  const { val, vec } = eigSym(JtJ), big = Math.max(...val.map(Math.abs), 1e-12);
  const nullB = vec.filter((_, i) => val[i] < 1e-7 * Math.max(1, big));
  const free = nameFree(world, ms, id, nullB, c0, L);
  return { n: nullB.length, free, L };
}
function freeAll(c0) {
  return [...AX.map(([, v]) => ({ k: 'lin', axis: v.toArray(), pt: c0.toArray().map(R4) })), ...AX.map(([, v]) => ({ k: 'rot', axis: v.toArray(), pt: c0.toArray().map(R4) }))].map(f => ({ ...f, label: dofLabel(f) }));
}
// Express a null-space basis (scaled twists about c0) as named translations and rotations.
function nameFree(world, ms, id, nullB, c0, L) {
  if (!nullB.length) return [];
  const proj = v => { const p = [0, 0, 0, 0, 0, 0]; for (const b of nullB) { const s = dot6(v, b); for (let i = 0; i < 6; i++) p[i] += s * b[i]; } return p; };
  const twist = (t, w) => [t.x, t.y, t.z, w.x * L, w.y * L, w.z * L];
  const cand = [];
  for (const [, v] of AX) cand.push({ k: 'lin', axis: v, pt: c0, tw: twist(v, new V3()) });
  for (const m of ms) for (const k of slotKeys(m)) {
    const W = m[k] && featWorld(world, m[k]); if (!W) continue;
    if (W.k === 'axis') cand.push({ k: 'rot', axis: W.n.clone().normalize(), pt: W.p, tw: twist(cross(W.n.clone().normalize(), c0.clone().sub(W.p)), W.n.clone().normalize()) });
    cand.push({ k: 'lin', axis: W.n.clone().normalize(), pt: c0, tw: twist(W.n.clone().normalize(), new V3()) });
  }
  for (const [, v] of AX) cand.push({ k: 'rot', axis: v, pt: c0, tw: twist(new V3(), v) });
  const acc = [], basis = [];
  for (const c of cand) {
    if (acc.length >= nullB.length) break;
    const n0 = norm6(c.tw); if (n0 < 1e-9) continue;
    const u = c.tw.map(x => x / n0), p = proj(u);
    if (norm6(u.map((x, i) => x - p[i])) > 0.02) continue;
    const res = u.slice(); for (const b of basis) { const s = dot6(res, b); for (let i = 0; i < 6; i++) res[i] -= s * b[i]; }
    const rn = norm6(res); if (rn < 0.1) continue;
    basis.push(res.map(x => x / rn)); acc.push(c);
  }
  // anything left: generic screw motions from the remaining null space
  for (const b of nullB) {
    if (acc.length >= nullB.length) break;
    const res = b.slice(); for (const q of basis) { const s = dot6(res, q); for (let i = 0; i < 6; i++) res[i] -= s * q[i]; }
    const rn = norm6(res); if (rn < 0.1) continue;
    const u = res.map(x => x / rn); basis.push(u);
    const t = new V3(u[0], u[1], u[2]), w = new V3(u[3], u[4], u[5]).divideScalar(L);
    if (w.length() * L < 1e-3) acc.push({ k: 'lin', axis: t.clone().normalize(), pt: c0 });
    else { const pt = c0.clone().add(cross(w, t).divideScalar(w.lengthSq())); acc.push({ k: 'rot', axis: w.clone().normalize(), pt }); }
  }
  return acc.map(c => { const f = { k: c.k, axis: c.axis.toArray().map(R4), pt: c.pt.toArray().map(R4) }; f.label = dofLabel(f); return f; });
}

// DOF of every part in the document: { [id]: { n, fixed, free } }.
export function dofAll(world, doc) {
  const out = {};
  for (const it of doc.items || []) if (it.type === 'part' || it.type === 'cad') { const d = partDof(world, doc, it.id); if (d) out[it.id] = d; }
  return out;
}
// Whether a motion (driver) is still one of the part's free motions.
export function motionFree(world, doc, id, k, axis, pt) {
  const d = partDof(world, doc, id); if (!d || !d.n) return false;
  const a = new V3(...axis).normalize();
  if (k === 'lin') return d.free.some(f => f.k === 'lin' && Math.abs(Math.abs(new V3(...f.axis).dot(a)) - 1) < 1e-3) || d.n >= 3 && d.free.filter(f => f.k === 'lin').length >= 3;
  return d.free.some(f => f.k === 'rot' && Math.abs(Math.abs(new V3(...f.axis).dot(a)) - 1) < 1e-3 && new V3(...f.pt).sub(new V3(...pt)).cross(a).length() < 0.5);
}
export { D2R };
