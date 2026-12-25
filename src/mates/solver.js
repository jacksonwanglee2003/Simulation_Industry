// Mate solver: applies every mate to the parts it moves, measures residuals, cleans saved mates.
import * as THREE from 'three';
import { advDir, advShift, couplerState, moveBy, reflect, tiltDir, turn } from './advanced.js';
import { featWorld } from './features.js';
import { D2R, M4, V3, ang, clamp, distV, groups, isAncestorOrSelf, mover, rotateAbout, setWorld, slotKeys, targetDir, targetShift, translate } from './geometry.js';
import { MATE, TOL, isAdv } from './types.js';
import { isMech, mechApply, mechEqs, mechResidual, rebaseMech } from './mech.js';
import { activeMates, idleMates } from './sub.js';
import { isPtMate, ptApply, ptRows } from './dist.js';

// Move one side so the mate holds. Returns how far things moved (mm + deg), or -1 if nothing can move.
function applyMate(world, m, side = mover(world, m)) {
  if (m.t === 'path') return 0;
  if (!side) return -1;
  const g = world.rt.get(groups(m)[side][0].id).g;
  if (isMech(m.t)) return mechApply(world, m, side);
  if (isAdv(m.t)) return moveBy(world, g, side, m);
  const fM = side === 'a' ? m.a : m.b, fF = side === 'a' ? m.b : m.a, swapped = side === 'b';
  if (m.t === 'lock') {
    if (!m.rel) return 0;
    const A = featWorld(world, m.b), B = featWorld(world, m.a); if (!A || !B) return -1;
    const rel = new M4().fromArray(m.rel); // a's root relative to b's feature mesh
    const ga = world.rt.get(m.a.id).g, gb = world.rt.get(m.b.id).g;
    const before = g.matrixWorld.clone();
    if (!swapped) setWorld(ga, A.mesh.matrixWorld.clone().multiply(rel));
    else { const X = ga.matrixWorld.clone().multiply(rel.clone().invert()); setWorld(gb, X.multiply(A.mesh.matrixWorld.clone().invert()).multiply(gb.matrixWorld)); }
    const p0 = new V3().setFromMatrixPosition(before), p1 = new V3().setFromMatrixPosition(g.matrixWorld);
    return p0.distanceTo(p1);
  }
  let F = featWorld(world, fF), Mv = featWorld(world, fM); if (!F || !Mv) return -1;
  if (isPtMate(m, Mv, F)) return ptApply(m, g, Mv, F, !swapped, () => featWorld(world, fM));
  let moved = 0;
  let tgt = targetDir(m, F, Mv, swapped);
  if (m.t === 'angle' && Math.abs(Mv.n.dot(F.n)) > 0.9999) { // parallel faces: tilt about another mate's direction so that mate still holds
    const th = (+m.v || 0) * D2R, base = F.n.clone().multiplyScalar(m.s || 1);
    tgt = base.clone().multiplyScalar(Math.cos(th)).add(tiltDir(world, m, fM.id, Mv.n, base).multiplyScalar(Math.sin(th))).normalize();
  }
  if (tgt) {
    const a = ang(Mv.n, tgt);
    if (a > 1e-4) { rotateAbout(g, turn(world, m, fM.id, Mv.n.clone().normalize(), tgt.normalize()), Mv.p); moved += a; Mv = featWorld(world, fM); }
  }
  const sh = targetShift(m, F, Mv, swapped);
  if (sh && sh.length() > 1e-5) { translate(g, sh); moved += sh.length(); }
  return moved;
}

// How far a mate is from holding: { mm, deg }.
export function residual(world, m) {
  if (m.t === 'path') return { mm: 0, deg: 0 };
  const feats = slotKeys(m).map(k => m[k]);
  if (feats.some(f => !f || !featWorld(world, f))) return { mm: Infinity, deg: Infinity, missing: true };
  if (isMech(m.t)) return mechResidual(world, m);
  if (isAdv(m.t)) {
    if (m.t === 'coupler' && !couplerState(world, m)) return { mm: 0, deg: 0 };
    const side = mover(world, m) || 'a', D = advDir(world, m, side), sh = advShift(world, m, side);
    return { mm: sh ? sh.length() : 0, deg: D ? ang(D.from.clone().normalize(), D.to.clone().normalize()) : 0 };
  }
  const A = featWorld(world, m.a), B = featWorld(world, m.b);
  if (isPtMate(m, A, B)) { let mm = 0, dd = 0; for (const [v, k] of ptRows(m, A, B)) if (k === 'pos') mm += v * v; else dd += v * v; return { mm: Math.sqrt(mm), deg: Math.asin(Math.min(1, Math.sqrt(dd))) / D2R }; }
  if (m.t === 'lock') {
    if (!m.rel) return { mm: 0, deg: 0 };
    const want = B.mesh.matrixWorld.clone().multiply(new M4().fromArray(m.rel));
    const ga = world.rt.get(m.a.id).g;
    const p0 = new V3().setFromMatrixPosition(want), p1 = new V3().setFromMatrixPosition(ga.matrixWorld);
    const q0 = new THREE.Quaternion().setFromRotationMatrix(want), q1 = new THREE.Quaternion().setFromRotationMatrix(ga.matrixWorld);
    return { mm: p0.distanceTo(p1), deg: q0.angleTo(q1) / D2R };
  }
  // measure with b as the reference (unswapped form)
  const F = B, Mv = A;
  const tgt = targetDir(m, F, Mv, false);
  const deg = tgt ? ang(Mv.n, tgt.normalize()) : 0;
  const sh = targetShift(m, F, Mv, false);
  return { mm: sh ? sh.length() : 0, deg };
}

// Relative transform for a lock mate, taken from the current poses.
export function lockRel(world, m) {
  const B = featWorld(world, m.b), ga = world.rt.get(m.a.id)?.g;
  if (!B || !ga) return null;
  return B.mesh.matrixWorld.clone().invert().multiply(ga.matrixWorld).toArray();
}
// Current distance (mm, unswapped form) or angle (°) between the first two selections, for Limit mates' defaults.
export function measure(world, m) {
  const A = featWorld(world, m.a), B = featWorld(world, m.b); if (!A || !B) return null;
  return { mm: A.p.clone().sub(B.p).dot(B.n), deg: ang(A.n, B.n.clone().multiplyScalar(m.s || 1)) };
}

// ---- the solver
// Every component that isn't fixed can move, as in SolidWorks: whichever side of a mate is free moves,
// not only the first selection. A Gauss-Seidel pass first snaps each mate the way the old pairwise solver
// did, moving the side farther from the fixed parts (so a part mated onto an assembled one comes to it,
// and the assembled one stays put); a damped least-squares pass (Levenberg-Marquardt) over the poses of
// every free component then closes the loops the first pass can't. When the mates can't all hold, the
// older mates win: mates are taken one by one in the order they were made, and one that can't hold with
// the ones before it is left out and reported as over defining, so it moves nothing.
// opt.hold: a component held where it is (the one being dragged). opt.quick: skip the one-by-one pass.
// opt.skip: ids of mates left out (already over defining), still measured and reported.

const L_DIR = 100; // a direction error of 1 counts as 100 mm in the least-squares pass
// a mate whose feature can't be found right now (an automatic face that points elsewhere until another mate turns it) still takes part
const live = (world, m) => m.t !== 'path' && slotKeys(m).every(k => m[k] && world.item(m[k].id));

// Rank of each component: how many mates away it is from a part that doesn't move (fixed or held).
// A group of parts mated together with no fixed part is anchored at the second selection of its first mate.
function ranks(world, doc, list, still) {
  const rk = new Map(), adj = new Map(), add = (a, b) => { if (a === b) return; (adj.get(a) || adj.set(a, new Set()).get(a)).add(b); (adj.get(b) || adj.set(b, new Set()).get(b)).add(a); };
  for (const m of list) { const ids = slotKeys(m).map(k => m[k].id); for (const a of ids) for (const b of ids) add(a, b); }
  for (const it of doc.items) if (it.parent && world.item(it.parent.id)) add(it.id, it.parent.id);
  const bfs = q => { while (q.length) { const id = q.shift(); for (const nb of adj.get(id) || []) if (!rk.has(nb)) { rk.set(nb, rk.get(id) + 1); q.push(nb); } } };
  const q = []; for (const it of doc.items) if (still(it.id)) { rk.set(it.id, 0); q.push(it.id); }
  bfs(q);
  const anchors = new Set();
  for (const m of list) { const b = groups(m).b[0].id; if (!rk.has(b) && !rk.has(groups(m).a[0].id)) { rk.set(b, 0); anchors.add(b); bfs([b]); } }
  return { rk, anchors };
}
// The side of a mate the first pass moves: the free one farther from the fixed parts (the first selection on a tie).
function sideOf(world, m, rank) {
  const G = groups(m), r = s => rank.get(G[s][0].id) || 0;
  const can = s => {
    const x = world.item(G[s][0].id); if (!x || r(s) === 0) return false;
    if (m.t === 'coupler' && s === 'b' && Math.abs(+m.v || 0) < 1e-9) return false;
    const others = s === 'a' ? G.b.concat(G.ref) : G.a.concat(G.ref);
    return !others.some(f => isAncestorOrSelf(world, x.id, f.id));
  };
  const first = r('b') > r('a') ? 'b' : 'a', second = first === 'a' ? 'b' : 'a';
  return can(first) ? first : can(second) ? second : null;
}
function gsPass(world, list, rank, passes) {
  for (let k = 0; k < passes; k++) {
    let tot = 0;
    for (const m of list) { const s = sideOf(world, m, rank); if (!s) continue; const d = applyMate(world, m, s); if (d > 1e-6) tot += d; }
    if (tot < 1e-4) break;
  }
}

// The errors of a mate as a list of numbers in mm (directions scaled by L_DIR), zero when it holds.
const vD = (out, v) => out.push(v.x * L_DIR, v.y * L_DIR, v.z * L_DIR), vP = (out, v) => out.push(v.x, v.y, v.z);
export function mateErr(world, m) {
  const out = [], F = k => m[k] && featWorld(world, m[k]);
  if (m.t === 'path') return out;
  if (isMech(m.t)) { for (const [v, k] of mechEqs(world, m)) out.push(k === 'dir' ? v * L_DIR : v); return out; }
  const A = F('a'), B = F('b'); if (!A || !B) return out;
  if (isPtMate(m, A, B)) { for (const [v, k] of ptRows(m, A, B)) out.push(k === 'dir' ? v * L_DIR : v); return out; }
  const s = m.s || 1, same = A.k === B.k, nB = B.n.clone().multiplyScalar(s);
  const dirEq = () => vD(out, A.n.clone().sub(nB)), dot0 = () => out.push(A.n.dot(B.n) * L_DIR);
  const onAxis = (X, Y) => vP(out, X.p.clone().sub(Y.p).cross(Y.n));
  switch (m.t) {
    case 'coin': case 'dist':
      if (same) { dirEq(); if (A.k === 'plane') out.push(A.p.clone().sub(B.p).dot(B.n) - (m.t === 'dist' ? distV(m) : 0)); else { onAxis(A, B); if (m.t === 'coin' && A.ek === 'circle' && B.ek === 'circle') out.push(A.p.clone().sub(B.p).dot(B.n)); } }
      else { const Pl = A.k === 'plane' ? A : B, Ax = Pl === A ? B : A; dot0(); if (m.t === 'coin') out.push(Ax.p.clone().sub(Pl.p).dot(Pl.n)); }
      break;
    case 'conc': dirEq(); onAxis(A, B); break;
    case 'para': if (same) dirEq(); else dot0(); break;
    case 'perp': if (same) dot0(); else dirEq(); break;
    case 'angle': out.push((A.n.dot(nB) - Math.cos((+m.v || 0) * D2R)) * L_DIR); break;
    case 'lock': {
      if (!m.rel) break;
      const want = B.mesh.matrixWorld.clone().multiply(new M4().fromArray(m.rel)), ga = world.rt.get(m.a.id).g;
      vP(out, new V3().setFromMatrixPosition(ga.matrixWorld).sub(new V3().setFromMatrixPosition(want)));
      const q = new THREE.Quaternion().setFromRotationMatrix(want).invert().multiply(new THREE.Quaternion().setFromRotationMatrix(ga.matrixWorld));
      if (q.w < 0) { q.x = -q.x; q.y = -q.y; q.z = -q.z; }
      out.push(2 * q.x * L_DIR, 2 * q.y * L_DIR, 2 * q.z * L_DIR);
      break;
    }
    case 'profile': dirEq(); vP(out, A.p.clone().sub(B.p.clone().add(B.n.clone().multiplyScalar(+m.v || 0)))); break;
    case 'limdist': {
      dirEq();
      const cur = A.p.clone().sub(B.p).dot(B.n), lo = Math.min(+m.v || 0, +m.v2 || 0), hi = Math.max(+m.v || 0, +m.v2 || 0);
      out.push(cur - clamp(cur, lo, hi)); break;
    }
    case 'limang': {
      const th = ang(A.n, nB), lo = Math.min(+m.v || 0, +m.v2 || 0), hi = Math.max(+m.v || 0, +m.v2 || 0);
      out.push((th - clamp(th, lo, hi)) * D2R * L_DIR); break;
    }
    case 'sym': {
      const C = F('c'); if (!C) break;
      const R = reflect(C, B); vD(out, A.n.clone().sub(R.n));
      if (A.k === 'plane') out.push(A.p.clone().sub(R.p).dot(R.n)); else onAxis(A, R);
      break;
    }
    case 'width': {
      const C = F('c'), D = F('d'); if (!C || !D) break;
      vD(out, C.n.clone().cross(A.n));
      out.push(A.p.clone().add(B.p).multiplyScalar(0.5).sub(C.p.clone().add(D.p).multiplyScalar(0.5)).dot(A.n.clone().normalize()));
      break;
    }
    case 'coupler': { const c = couplerState(world, m); if (c) out.push(c.da - c.k * c.db); break; }
  }
  return out;
}

// Solve a small dense system A x = b (A square), by Gaussian elimination with partial pivoting.
function linSolve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-300) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) { let v = M[r][n]; for (let k = r + 1; k < n; k++) v -= M[r][k] * x[k]; x[r] = v / M[r][r]; }
  return x;
}
const depthOf = (world, id) => { let k = 0; for (let c = world.item(id); c && c.parent && k < 64; c = world.item(c.parent.id)) k++; return k; };
// Damped least squares over the poses of the free components: each moves by a small translation and a
// rotation about its own centre per step, until every mate error is closed or no step makes it smaller.
function lmPass(world, list, free, iters = 25, kick = true) {
  const ids = [...new Set(list.flatMap(m => slotKeys(m).map(k => m[k].id)))].filter(free).sort((a, b) => depthOf(world, a) - depthOf(world, b));
  if (!ids.length) return;
  world.root.updateMatrixWorld(true);
  const G = ids.map(id => world.rt.get(id).g);
  const C = ids.map(id => { const r = world.rt.get(id), b = new THREE.Box3(); for (const o of r.own) b.expandByObject(o); return b.isEmpty() ? r.g.getWorldPosition(new V3()) : b.getCenter(new V3()); });
  // the mates each component moves (its own and those of the components nested under it): a column of the
  // Jacobian only needs those mates measured again
  const touch = ids.map(id => list.map((m, k) => slotKeys(m).some(s => isAncestorOrSelf(world, id, m[s].id)) ? k : -1).filter(k => k >= 0));
  let M0 = G.map(g => g.matrixWorld.clone());
  const n = 6 * ids.length, T = new M4(), Q = new THREE.Quaternion(), w = new V3();
  const setX = (x, only = -1) => {
    for (let i = 0; i < ids.length; i++) {
      if (only >= 0 && i !== only) continue;
      const o = 6 * i, c = C[i];
      w.set(x[o + 3], x[o + 4], x[o + 5]).divideScalar(L_DIR);
      const a = w.length(); Q.set(0, 0, 0, 1); if (a > 1e-12) Q.setFromAxisAngle(w.clone().divideScalar(a), a);
      T.makeTranslation(c.x + x[o], c.y + x[o + 1], c.z + x[o + 2]).multiply(new M4().makeRotationFromQuaternion(Q)).multiply(new M4().makeTranslation(-c.x, -c.y, -c.z));
      setWorld(G[i], T.clone().multiply(M0[i]));
    }
  };
  const blocks = () => list.map(m => mateErr(world, m));
  const flat = B => B.flat(), ss = r => r.reduce((s, v) => s + v * v, 0);
  let x = new Array(n).fill(0), B = blocks(), r = flat(B), cost = ss(r), lam = 1e-3;
  for (let it = 0; it < iters && r.length; it++) {
    if (Math.max(...r.map(Math.abs)) < 1e-7) break;
    const off = []; let o = 0; for (const b of B) { off.push(o); o += b.length; }
    const h = 1e-4, J = [];
    for (let j = 0; j < n; j++) {
      const i = Math.floor(j / 6), col = new Array(r.length).fill(0);
      x[j] += h; setX(x, i); const rp = touch[i].map(k => mateErr(world, list[k]));
      x[j] -= 2 * h; setX(x, i); const rm = touch[i].map(k => mateErr(world, list[k]));
      x[j] += h; setX(x, i);
      touch[i].forEach((k, q) => { if (rp[q].length !== B[k].length || rm[q].length !== B[k].length) return; for (let e = 0; e < B[k].length; e++) col[off[k] + e] = (rp[q][e] - rm[q][e]) / (2 * h); });
      J.push(col);
    }
    const JtJ = J.map(a => J.map(b => a.reduce((s, v, i) => s + v * b[i], 0))), g = J.map(a => a.reduce((s, v, i) => s + v * r[i], 0));
    let better = false;
    for (let tries = 0; tries < 8 && !better; tries++) {
      const Am = JtJ.map((row, i) => row.map((v, k) => i === k ? v + lam * (v + 1e-6) : v));
      const d = linSolve(Am, g.map(v => -v)); if (!d || !d.every(Number.isFinite)) { lam *= 10; continue; }
      const xn = x.map((v, i) => v + d[i]); setX(xn);
      const Bn = blocks(), rn = flat(Bn), cn = ss(rn);
      if (rn.length === r.length && cn < cost) { x = xn; B = Bn; r = rn; better = cost - cn > 1e-6 * cost + 1e-12; cost = cn; lam = Math.max(lam / 3, 1e-9); if (!better) break; }
      else { setX(x); lam *= 4; }
    }
    if (!better) break;
    M0 = G.map(g => g.matrixWorld.clone()); x = new Array(n).fill(0); // linearise about the new poses
  }
  setX(x);
  // Stuck where a turn has no slope (two faces exactly parallel or opposite): nudge every part a little and try once more.
  if (kick && r.length && Math.max(...r.map(Math.abs)) > 1e-3) {
    const keep = G.map(g => g.matrix.clone());
    for (let i = 0; i < ids.length; i++) rotateAbout(G[i], new THREE.Quaternion().setFromAxisAngle(new V3(1 + i, 2, 3 - i).normalize(), 0.05), C[i]);
    lmPass(world, list, free, iters, false);
    if (ss(flat(blocks())) >= cost) { G.forEach((g, i) => { keep[i].decompose(g.position, g.quaternion, g.scale); g.updateMatrix(); }); world.root.updateMatrixWorld(true); }
  }
}
function snapPoses(world) { const s = new Map(); for (const [id, r] of world.rt) s.set(id, r.g.matrix.clone()); return s; }
function putPoses(world, s) { for (const [id, M] of s) { const r = world.rt.get(id); if (r) { M.decompose(r.g.position, r.g.quaternion, r.g.scale); r.g.updateMatrix(); } } world.root.updateMatrixWorld(true); }
const holds = (world, m) => { const r = residual(world, m); return !!r.missing || (r.mm <= TOL.mm && r.deg <= TOL.deg); };

// Solve all mates. Returns { [mateId]: { ok, mm, deg, why, over } } and writes moved poses back to items.
export function solveMates(world, doc, passes = 12, opt = {}) {
  // suppressed mates and the mates inside a rigid sub-assembly stay out; a rigid sub-assembly is held as one body
  const ms = activeMates(doc), idle = idleMates(doc);
  const out = {};
  for (const [id, why] of Object.entries(idle)) out[id] = why === 'sup' ? { ok: true, mm: 0, deg: 0, why: '', sup: true } : null;
  if (!ms.length) { fillIdle(world, doc, idle, out); return out; }
  world.root.updateMatrixWorld(true);
  const skip = opt.skip || new Set(), list = ms.filter(m => live(world, m) && !skip.has(m.id));
  const still = id => { const it = world.item(id); return !it || !!it.fixed || id === opt.hold; };
  const { rk } = ranks(world, doc, list, still);
  const free = id => (rk.get(id) || 0) > 0 && !still(id);
  const start = snapPoses(world);
  const run = L => { if (L.every(m => holds(world, m))) return true; gsPass(world, L, rk, passes); if (!L.every(m => holds(world, m))) { lmPass(world, L, free); gsPass(world, L, rk, 2); } return L.every(m => holds(world, m)); };
  const over = new Set();
  // mates that already hold are left alone, so solving again never nudges anything (undo, redo and opening a file give back the same poses)
  if (!run(list) && !opt.quick && list.length > 1) {
    // older mates first: one that can't hold with those before it is left out
    putPoses(world, start);
    // the mates that hold now go first, so nothing that holds is broken to make room for another;
    // then the others, oldest first
    const now = list.filter(m => holds(world, m)), act = [];
    for (const m of now.concat(list.filter(m => !now.includes(m)))) {
      const before = snapPoses(world); act.push(m);
      if (!run(act)) { act.pop(); putPoses(world, before); over.add(m.id); }
    }
  }
  world.root.updateMatrixWorld(true);
  rebaseMech(world, { mates: ms }, m => holds(world, m));
  for (const it of doc.items) {
    const r = world.rt.get(it.id), M = start.get(it.id); if (!r || !M) continue;
    if (!r.g.matrix.elements.every((v, i) => Math.abs(v - M.elements[i]) < 1e-9)) world.readBack(it, true);
  }
  for (const m of ms) {
    const r = residual(world, m);
    const ok = r.mm <= TOL.mm && r.deg <= TOL.deg;
    if (m.virt) { if (!ok) out[m.id] = { ok, mm: r.mm, deg: r.deg, why: 'conflict', virt: 1 }; continue; } // a rigid sub-assembly's hold is only reported when it breaks
    out[m.id] = { ok, mm: r.mm, deg: r.deg, why: r.missing ? 'missing' : ok ? '' : mover(world, m) ? 'conflict' : 'fixed', ...((over.has(m.id) || skip.has(m.id)) && !ok ? { over: true } : {}) };
  }
  fillIdle(world, doc, idle, out);
  return out;
}
// mates inside a rigid sub-assembly are measured (they were solved when it was made rigid) and marked rigid
function fillIdle(world, doc, idle, out) {
  for (const m of doc.mates || []) {
    if (idle[m.id] !== 'rigid') continue;
    const r = residual(world, m), ok = r.mm <= TOL.mm && r.deg <= TOL.deg || !!r.missing;
    out[m.id] = { ok, mm: r.mm, deg: r.deg, why: ok ? '' : 'conflict', rigid: true };
  }
}

// Keep only well-formed mates whose components exist.
export function fixMates(list, ids) {
  if (!Array.isArray(list)) return [];
  const okF = f => f && ids.has(String(f.id)) && (f.auto === 'up' || f.auto === 'down' || (Number.isInteger(f.mi) && (f.k === 'plane' || f.k === 'axis' || (f.k === 'point' && Array.isArray(f.p))) && Array.isArray(f.n) && f.n.length === 3 && (f.p == null || (Array.isArray(f.p) && f.p.length === 3))));
  const cf = f => f.auto ? { id: String(f.id), auto: f.auto, ...(f.grp ? { grp: String(f.grp) } : {}) } : { id: String(f.id), mi: f.mi, k: f.k, n: f.n.map(x => +x || 0), ...(f.p ? { p: f.p.map(x => +x || 0) } : {}),
    ...(f.ek === 'circle' || f.ek === 'line' ? { ek: f.ek, ...(Number.isInteger(f.edge) ? { edge: f.edge } : {}) } : {}), ...(+f.r > 0 ? { r: +f.r } : {}), ...(Array.isArray(f.q) && f.q.length === 3 ? { q: f.q.map(x => +x || 0) } : {}) };
  const nums = (a, n) => Array.isArray(a) && a.length === n ? a.map(x => +x || 0) : null;
  return list.filter(m => m && MATE[m.t] && !MATE[m.t].na && slotKeys(m).every(k => okF(m[k])) && (m.t === 'width' ? m.a.id === m.b.id && m.c.id === m.d.id && m.a.id !== m.c.id : m.a.id !== m.b.id)).map(m => {
    const o = { id: String(m.id || ('m' + Math.random().toString(36).slice(2, 8))), t: m.t };
    for (const k of slotKeys(m)) o[k] = cf(m[k]);
    o.s = +m.s < 0 ? -1 : 1;
    for (const f of MATE[m.t].f || []) o[f.m] = +m[f.m] || 0;
    if (m.t === 'coupler' && !Number.isFinite(+m.v)) o.v = 1;
    if (m.t === 'lock' && nums(m.rel, 16)) o.rel = nums(m.rel, 16);
    if (m.t === 'coupler' && nums(m.ref, 12)) o.ref = nums(m.ref, 12);
    const rn = { gear: 8, rack: 5, screw: 5, hinge: 4 }[m.t];
    if (rn && nums(m.ref, rn)) o.ref = nums(m.ref, rn);
    if (m.t === 'gear' && o.ref && m.rf === 2) o.rf = 2; // gear reference measured in the carrier frame
    if (m.t === 'hinge' && m.lim) o.lim = 1;
    if ((m.t === 'dist' || m.t === 'coin') && m.fl) o.fl = 1; // Flip Dimension: the part on the other side of the face
    if (m.sup) o.sup = 1; // suppressed
    if (m.att) o.att = 1; // this mate made the moving part move with the other part (Layout): deleting it frees the part
    if (m.t === 'slot') o.con = ['free', 'center', 'dist', 'pct'].includes(m.con) ? m.con : 'free';
    return o;
  });
}
