// Free motions of each part in the Component Designer (dof.js gives the line's (f)/(-)/(+) marks). For every part, the mates that involve it give a set of constraint
// equations; the part's free motions are the small moves (3 translations, 3 rotations) that keep every
// equation at zero while the other parts stay put. 6 − rank of that Jacobian is the part's DOF.
// A part with 0 DOF is fully defined. Free motions are named as translations along an axis or
// rotations about an axis (preferring world axes and the cylinder axes the part is mated to).
import * as THREE from 'three';
import { couplerState } from './advanced.js';
import { isMech, mechEqs } from './mech.js';
import { featWorld } from './features.js';
import { D2R, M4, V3, rotateAbout, slotKeys, translate } from './geometry.js';
import { refParts } from '../simulation/mechanism.js';
import { activeMates } from './sub.js';
import { isPtMate, ptRows } from './dist.js';

const cross = (a, b) => a.clone().cross(b);
// Constraint equations of one mate: list of [value, kind]; kind 'dir' is unitless, 'pos' is in mm.
function eqs(world, m) {
  if (isMech(m.t)) return mechEqs(world, m, { dof: true });
  const F = k => m[k] && featWorld(world, m[k]);
  const out = [], D = v => out.push([v, 'dir']), P = v => out.push([v, 'pos']);
  const vD = v => { D(v.x); D(v.y); D(v.z); }, vP = v => { P(v.x); P(v.y); P(v.z); };
  const A = F('a'), B = F('b'); if (!A || !B) return out;
  if (isPtMate(m, A, B)) return ptRows(m, A, B);
  const same = A.k === B.k, plane = x => x.k === 'plane';
  const coinPP = () => { vD(cross(A.n, B.n)); P(A.p.clone().sub(B.p).dot(B.n)); };
  const coinAA = () => { vD(cross(A.n, B.n)); vP(cross(A.p.clone().sub(B.p), B.n)); };
  const coinPA = () => { const Pl = plane(A) ? A : B, Ax = plane(A) ? B : A; D(Ax.n.dot(Pl.n)); P(Ax.p.clone().sub(Pl.p).dot(Pl.n)); };
  switch (m.t) {
    case 'coin': case 'dist': if (same) { if (plane(A)) coinPP(); else { coinAA(); if (m.t === 'coin' && A.ek === 'circle' && B.ek === 'circle') P(A.p.clone().sub(B.p).dot(B.n)); } } else coinPA(); break;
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

// Free motions of one part, as dofAll counts them. Returns { n, free: [{ k, axis, pt, label }] }.
export function partDof(world, doc, id) { return dofAll(world, doc)[id] || (world.item(id) ? { n: 6, free: [] } : null); }
// Free motions of one part with every other part held still (the count before dofAll worked on the whole assembly).
export function partDofHeld(world, doc, id) {
  const it = world.item(id), r = world.rt.get(id);
  if (!it || !r) return null;
  if (it.fixed) return { n: 0, fixed: true, free: [] };
  const ms = activeMates(doc).filter(m => slotKeys(m).some(k => m[k] && m[k].id === id));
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

// DOF of every part in the document: { [id]: { n, fixed, free, moves } }, counted on the whole assembly as
// SolidWorks does. The parts that are mated together move together: a carriage with a bracket mated rigidly
// on it can still slide, the bracket comes along. n and free are the part's motions relative to the part it
// hangs from (its reference: the next part toward the fixed ones, see refParts), with that chain held and every
// other part free to follow; these are the motions a driver can be put on. moves is how many ways the part
// can move in the assembly at all, with only the fixed parts held: 0 means fully defined.
export function dofAll(world, doc) {
  const out = {}, items = (doc.items || []).filter(it => (it.type === 'part' || it.type === 'cad') && world.rt.get(it.id));
  world.root.updateMatrixWorld(true);
  for (const it of items) if (it.fixed) out[it.id] = { n: 0, fixed: true, free: [], moves: 0 };
  const movers = items.filter(it => !it.fixed), mates = activeMates(doc);
  // the mechanism's own DOF (what SolidWorks gives for the assembly): the motions every cluster of active
  // parts has together, with the fixed parts held; not one per part (seven gears driven by one pinion: 1)
  let mech = 0;
  Object.defineProperty(out, 'mech', { get: () => mech, enumerable: false });
  if (!movers.length) return out;
  // clusters: parts joined by mates, not counting the fixed parts (they split the assembly)
  const idx = new Map(movers.map((it, i) => [it.id, i])), up = movers.map((_, i) => i);
  const find = i => up[i] === i ? i : (up[i] = find(up[i]));
  for (const m of mates) { const ids = slotKeys(m).map(k => m[k] && idx.get(m[k].id)).filter(i => i !== undefined); for (const i of ids.slice(1)) up[find(i)] = find(ids[0]); }
  const clusters = new Map(); movers.forEach((it, i) => { const r = find(i); (clusters.get(r) || clusters.set(r, []).get(r)).push(it); });
  const { ref } = refParts(doc);
  for (const parts of clusters.values()) {
    const res = clusterDof(world, parts, mates, ref);
    if (parts.some(p => !p.sup)) mech += res.N0 && res.N0.length ? res.N0[0].length : 0;
    // A singular pose (a slider-crank at dead centre, a toggle in line) makes the first-order count miss a
    // motion: the part can't move to first order there, but it moves as soon as the mechanism does. Probe a
    // little way along each free motion of the cluster and count again; a part that moves there is not
    // fully defined.
    if (res.N0 && res.N0.length && res.N0[0].length && Object.values(res.out).some(o => !o.moves)) {
      const ids = parts.map(p => p.id), still = ids.filter(id => !res.out[id].moves);
      // one probe along a mix of every free motion (distinct weights, so no motion cancels another)
      const m0 = res.N0[0].length, col = res.N0.map(r => r.reduce((s, v, c) => s + v * (1 - 0.29 * c / m0), 0));
      const big = Math.max(...col.map(Math.abs));
      if (big > 1e-9) {
        const keep = ids.map(id => { const g = world.rt.get(id).g; return [g.position.clone(), g.quaternion.clone()]; }), k = 0.02 * res.L / big;
        ids.forEach((id, i) => {
          const g = world.rt.get(id).g, o = 6 * i;
          translate(g, new V3(col[o], col[o + 1], col[o + 2]).multiplyScalar(k));
          const w = new V3(col[o + 3], col[o + 4], col[o + 5]).multiplyScalar(k / res.Ls[i]), a = w.length();
          if (a > 1e-12) rotateAbout(g, new THREE.Quaternion().setFromAxisAngle(w.clone().divideScalar(a), a), res.C[i]);
        });
        world.root.updateMatrixWorld(true);
        const pr = clusterDof(world, parts, mates, ref);
        ids.forEach((id, i) => { const g = world.rt.get(id).g; g.position.copy(keep[i][0]); g.quaternion.copy(keep[i][1]); g.updateMatrixWorld(true); });
        world.root.updateMatrixWorld(true);
        for (const id of still) if (pr.out[id] && pr.out[id].moves) res.out[id] = { ...pr.out[id], singular: true };
      }
    }
    Object.assign(out, res.out);
  }
  return out;
}
// DOF of one cluster of parts mated together at the current poses: { out: { [id]: entry }, N0 (its motions), C, Ls, L }.
function clusterDof(world, parts, mates, ref) {
  const out = {};
  const ids = parts.map(p => p.id), pos = new Map(ids.map((id, i) => [id, i]));
  const ms = mates.filter(m => slotKeys(m).some(k => m[k] && pos.has(m[k].id)));
  const box = ids.map(id => partBox(world, id)), C = box.map(b => b.getCenter(new V3())), Ls = box.map(b => Math.max(b.getSize(new V3()).length() / 2, 10));
  const L = Math.max(...Ls);
  const touch = ids.map(id => ms.map((m, k) => slotKeys(m).some(x => m[x] && m[x].id === id) ? k : -1).filter(k => k >= 0));
  const evalM = k => eqs(world, ms[k]).map(([x, kind]) => kind === 'dir' ? x * L : x);
  const base = ms.map((_, k) => evalM(k)), off = []; let rows = 0; for (const b of base) { off.push(rows); rows += b.length; }
  const n = 6 * ids.length, cols = [];
  const ht = 0.01, hr = 1e-4;
  for (let i = 0; i < ids.length; i++) {
    const g = world.rt.get(ids[i]).g, p0 = g.position.clone(), q0 = g.quaternion.clone();
    const restore = () => { g.position.copy(p0); g.quaternion.copy(q0); g.updateMatrixWorld(true); };
    for (let j = 0; j < 6; j++) {
      const go = sg => { if (j < 3) { const d = new V3(); d.setComponent(j, sg * ht); translate(g, d); } else rotateAbout(g, new THREE.Quaternion().setFromAxisAngle(AX[j - 3][1], sg * hr), C[i]); const v = touch[i].map(evalM); restore(); return v; };
      const P = go(1), M = go(-1), h = j < 3 ? ht : hr * Ls[i], col = new Array(rows).fill(0);
      touch[i].forEach((k, q) => { if (P[q].length !== base[k].length || M[q].length !== base[k].length) return; for (let e = 0; e < base[k].length; e++) col[off[k] + e] = (P[q][e] - M[q][e]) / (2 * h); });
      cols.push(col);
    }
  }
  // null space of the cluster's equations (the motions that keep every mate): N0, n × m, orthonormal columns
  const N0 = rows ? nullCols(cols.map(a => cols.map(b => dot(a, b))), n) : Array.from({ length: n }, (_, r) => Array.from({ length: n }, (__, c) => +(r === c)));
  const m0 = N0.length ? N0[0].length : 0;
  const blockOf = (i, basis) => [0, 1, 2, 3, 4, 5].map(r => basis[6 * i + r]); // 6 × m rows of part i
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i], own = ms.filter(m => slotKeys(m).some(k => m[k] && m[k].id === id));
    const moves = m0 ? rankOf(blockOf(i, N0)) : 0;
    // hold the chain of parts this one hangs from, inside the cluster
    const held = []; for (let r = ref.get(id), k = 0; r && k < 64; r = ref.get(r), k++) if (pos.has(r)) held.push(pos.get(r));
    let B = N0;
    if (held.length && m0) {
      const Mh = held.flatMap(h => blockOf(h, N0)); // rows: held coordinates, cols: m0
      const Cn = nullCols(transposeMul(Mh), m0); // m0 × m1
      const m1 = Cn.length ? Cn[0].length : 0;
      B = N0.map(row => Array.from({ length: m1 }, (_, c) => row.reduce((s, v, k) => s + v * Cn[k][c], 0)));
    }
    const Bi = blockOf(i, B), nullB = colBasis(Bi);
    const free = nameFree(world, own, id, nullB, C[i], Ls[i]);
    out[id] = { n: nullB.length, free, L: Ls[i], moves, basis: nullB, c: C[i].toArray() };
  }
  return { out, N0, C, Ls, L };
}
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
// AᵀA of a matrix given by rows.
function transposeMul(rowsA) { const m = rowsA.length ? rowsA[0].length : 0; return Array.from({ length: m }, (_, i) => Array.from({ length: m }, (__, j) => rowsA.reduce((s, r) => s + r[i] * r[j], 0))); }
// Orthonormal basis of the null space of a Gram matrix G (n × n, symmetric): n × m, as rows.
function nullCols(G, n) {
  if (!n) return [];
  const { val, vec } = eigSym(G), big = Math.max(...val.map(Math.abs), 1e-12);
  const keep = vec.filter((_, i) => val[i] < 1e-7 * Math.max(1, big));
  return Array.from({ length: n }, (_, r) => keep.map(v => v[r]));
}
// Rank of a 6 × m block.
function rankOf(rows) { return colBasis(rows).length; }
// Orthonormal basis (as 6-vectors) of the column space of a 6 × m block.
function colBasis(rows) {
  if (!rows.length || !rows[0].length) return [];
  const G = rows.map(a => rows.map(b => dot(a, b))), { val, vec } = eigSym(G);
  return vec.filter((_, i) => val[i] > 1e-6);
}
// Whether a motion (driver: k, ax, pt) is still one of the free motions in a part's dofAll entry D.
export function motionFree(D, d) {
  if (!D || D.fixed || !D.n || !D.basis) return false;
  const a = new V3(...d.ax).normalize(), c = new V3(...D.c), L = D.L;
  const tw = d.k === 'lin' ? [a.x, a.y, a.z, 0, 0, 0] : (() => { const t = cross(a, c.clone().sub(new V3(...d.pt))); return [t.x, t.y, t.z, a.x * L, a.y * L, a.z * L]; })();
  const n0 = norm6(tw); if (n0 < 1e-9) return false;
  const u = tw.map(x => x / n0), p = [0, 0, 0, 0, 0, 0];
  for (const b of D.basis) { const s = dot6(u, b); for (let i = 0; i < 6; i++) p[i] += s * b[i]; }
  return norm6(u.map((x, i) => x - p[i])) < 0.02;
}
export { D2R };
