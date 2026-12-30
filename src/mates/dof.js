// Degrees of freedom: how many of a component's six rigid motions (3 moves, 3 turns) its mates still
// leave free, like SolidWorks' fully defined (f) and under defined (-) marks, and which fully defined
// components ride along when the component they are mated to moves.
//
// The count is numerical: every mate of the component is written as a small error vector (the same
// direction and offset errors the solver closes), the component is nudged along each of its six
// motions while everything else stays put, and the rank of the resulting 6-column table is the number
// of motions the mates remove. No DOM, so it runs in Node tests.
import * as THREE from 'three';
import { advDir, advShift } from './advanced.js';
import { featWorld } from './features.js';
import { M4, V3, isAncestorOrSelf, moverInfo, setWorld, slotKeys, targetDir, targetShift } from './geometry.js';
import { isAdv } from './types.js';
import { isMech, mechEqs } from './mech.js';
import { activeMates } from './sub.js';
import { isPtMate, ptRows } from './dist.js';

const ROT = 1e-4, MOVE = 0.01; // test nudges: rad and mm
const zero3 = [0, 0, 0];
const v3 = (v, s = 1) => v ? [v.x * s, v.y * s, v.z * s] : zero3;
const crossN = (a, b) => (a && b ? a.clone().normalize().cross(b.clone().normalize()) : null);

// Error vector of one mate (direction errors unitless, offsets in metres). Same length every call.
function errorOf(world, m) {
  if (m.t === 'path') return [];
  if (m.t === 'lock') {
    if (!m.rel) return [];
    const B = featWorld(world, m.b), ra = world.rt.get(m.a.id); if (!B || !ra) return [0, 0, 0, 0, 0, 0];
    const want = B.mesh.matrixWorld.clone().multiply(new M4().fromArray(m.rel));
    ra.g.updateWorldMatrix(true, false);
    const p0 = new V3().setFromMatrixPosition(want), p1 = new V3().setFromMatrixPosition(ra.g.matrixWorld);
    const q0 = new THREE.Quaternion().setFromRotationMatrix(want), q1 = new THREE.Quaternion().setFromRotationMatrix(ra.g.matrixWorld);
    const dq = q1.multiply(q0.invert()); if (dq.w < 0) { dq.x = -dq.x; dq.y = -dq.y; dq.z = -dq.z; }
    return [...v3(p1.sub(p0), 1e-3), 2 * dq.x, 2 * dq.y, 2 * dq.z];
  }
  if (isMech(m.t)) return mechEqs(world, m, { dof: true }).map(([v, k]) => k === 'pos' ? v * 1e-3 : v);
  if (isAdv(m.t)) {
    const D = advDir(world, m, 'a'), sh = advShift(world, m, 'a');
    return [...v3(D && crossN(D.from, D.to)), ...v3(sh, 1e-3)];
  }
  const F = featWorld(world, m.b), Mv = featWorld(world, m.a); if (!F || !Mv) return [0, 0, 0, 0, 0, 0];
  if (isPtMate(m, Mv, F)) return ptRows(m, Mv, F).map(([v, k]) => k === 'pos' ? v * 1e-3 : v);
  const tgt = targetDir(m, F, Mv, false), sh = targetShift(m, F, Mv, false);
  return [...v3(crossN(Mv.n, tgt)), ...v3(sh, 1e-3)];
}

// Rank of a set of columns, by Gram-Schmidt with a relative tolerance.
function rank(cols) {
  const big = Math.max(1e-12, ...cols.map(c => Math.hypot(...c)));
  const basis = []; let r = 0;
  for (const c0 of [...cols].sort((a, b) => Math.hypot(...b) - Math.hypot(...a))) {
    const c = c0.slice();
    for (const b of basis) { const d = c.reduce((s, x, i) => s + x * b[i], 0); for (let i = 0; i < c.length; i++) c[i] -= d * b[i]; }
    const n = Math.hypot(...c);
    if (n > 1e-4 * big) { basis.push(c.map(x => x / n)); r++; }
  }
  return r;
}

// Mates that position a component: those where it is the side that moves, as in the solver (and in
// SolidWorks, where the first selection moves to the second). A part other parts are mated onto is
// not held by those mates.
const matesOf = (world, doc, id) => activeMates(doc).filter(m => { if (m.t === 'path') return false; const i = moverInfo(world, m); return !!i && i.id === id; });

// Free degrees of freedom of one component relative to the parts it is mated to: 0 to 6.
export function dofOf(world, doc, id) {
  const it = world.item(id), r = world.rt.get(id); if (!it || !r) return 6;
  if (it.fixed) return 0;
  const ms = matesOf(world, doc, id); if (!ms.length) return 6;
  const g = r.g; world.root.updateMatrixWorld(true);
  const M0 = g.matrixWorld.clone(), o = new V3().setFromMatrixPosition(M0);
  const err = () => ms.flatMap(m => errorOf(world, m));
  const pose = (j, s) => {
    let T;
    if (j < 3) { const ax = new V3(); ax.setComponent(j, 1); T = new M4().makeTranslation(o.x, o.y, o.z).multiply(new M4().makeRotationAxis(ax, s * ROT)).multiply(new M4().makeTranslation(-o.x, -o.y, -o.z)); }
    else { const d = new V3(); d.setComponent(j - 3, s * MOVE); T = new M4().makeTranslation(d.x, d.y, d.z); }
    setWorld(g, T.multiply(M0)); g.updateMatrixWorld(true);
  };
  const cols = [];
  try {
    for (let j = 0; j < 6; j++) {
      pose(j, 1); const ep = err(); pose(j, -1); const em = err();
      const h = j < 3 ? 2 * ROT : 2 * MOVE * 1e-3; // per rad, per metre
      cols.push(ep.map((x, i) => (x - em[i]) / h));
    }
  } finally { setWorld(g, M0); g.updateMatrixWorld(true); }
  if (!cols[0].length) return 6;
  return 6 - rank(cols);
}

// The part of a component a feature sits on: the carriage, plate or other mount it rides on, or its body. A motor's or
// gearbox's shaft (a Group marked userData.spin, round 9) is its body: it only turns while it drives equipment.
function nodeOf(world, f) {
  const r = world.rt.get(f.id), F = featWorld(world, f); if (!r || !F) return null;
  const mounts = new Set([...Object.values(r.mounts || {}), ...Object.values(r.mov || {})].filter(x => x && x.isObject3D && !x.userData.spin));
  for (let x = F.mesh; x && x !== r.g; x = x.parent) if (mounts.has(x)) return x;
  return r.g;
}

// Constraint state of every component: { id: { dof, fixed, over, partners: Set of nodes } }.
// over: one of its mates can't be satisfied (pass the solver's results as res).
export function dofMap(world, doc, res = {}) {
  const out = {};
  for (const it of doc.items) {
    const ms = matesOf(world, doc, it.id), partners = new Set();
    for (const m of ms) for (const k of slotKeys(m)) {
      const f = m[k]; if (!f || f.id === it.id || isAncestorOrSelf(world, it.id, f.id)) continue;
      const n = nodeOf(world, f); if (n) partners.add(n);
    }
    const over = ms.some(m => res[m.id] && !res[m.id].ok && res[m.id].why === 'conflict');
    out[it.id] = { dof: dofOf(world, doc, it.id), fixed: !!it.fixed, over, mates: ms.length, partners };
  }
  return out;
}

// Which fully defined components follow which part. A component with no free motion follows the
// part its mates tie it to, when they all tie it to one part (directly or through other followers).
// lead: the component being moved by hand, which leads and never follows.
// Returns [{ id, node, rel }] in the order to apply, rel being its pose relative to that node.
export function captureFollow(world, doc, lead = null, res = {}) {
  const D = dofMap(world, doc, res), follow = new Map();
  const anchor = n => { for (let k = 0; n && k < 64; k++) { const id = n.userData && n.userData.root; if (!id || !follow.has(id)) return n; n = follow.get(id); } return n; };
  for (let more = true; more;) {
    more = false;
    for (const [id, d] of Object.entries(D)) {
      if (id === lead || follow.has(id) || d.fixed || d.dof !== 0 || !d.partners.size) continue;
      const roots = new Set([...d.partners].map(anchor));
      if (roots.size !== 1) continue;
      const n = [...roots][0], nid = n.userData && n.userData.root;
      if (nid === id || n === world.rt.get(id).g) continue;
      follow.set(id, n); more = true;
    }
  }
  world.root.updateMatrixWorld(true);
  const depth = id => { let k = 0; for (let n = follow.get(id); n && k < 64; k++) { const p = n.userData && n.userData.root; n = p && follow.get(p); } return k; };
  return [...follow.keys()].sort((a, b) => depth(a) - depth(b)).map(id => {
    const node = follow.get(id), g = world.rt.get(id).g;
    return { id, node, rel: node.matrixWorld.clone().invert().multiply(g.matrixWorld) };
  });
}

// Put every follower back at its pose relative to the part it follows. Returns the ids moved.
export function applyFollow(world, cap) {
  const moved = [];
  if (!cap) return moved;
  for (const c of cap) {
    const r = world.rt.get(c.id), it = world.item(c.id); if (!r || !it || !c.node.parent) continue;
    c.node.updateWorldMatrix(true, false); r.g.updateWorldMatrix(true, false);
    const W = c.node.matrixWorld.clone().multiply(c.rel);
    if (W.elements.every((x, i) => Math.abs(x - r.g.matrixWorld.elements[i]) < 1e-9)) continue;
    setWorld(r.g, W); world.readBack(it, true); moved.push(c.id);
  }
  return moved;
}
