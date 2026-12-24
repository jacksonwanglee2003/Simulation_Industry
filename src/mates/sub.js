// Sub-assemblies and suppression, as in SolidWorks. No DOM, so it runs in Node tests.
//
// A sub-assembly is one node of the assembly tree with components under it: a STEP assembly or an
// .asm.json inserted into an assembly, or components grouped by hand. The document keeps it as
//   doc.subs: [{ id, name, flex (0 rigid, 1 flexible), locks: { componentId: 16 numbers }, file? }]
// and each of its components carries sub: that id. Components keep their own world pose, so every
// tool that moves or exports a component works on it as before.
//   Rigid (the SolidWorks default): the sub-assembly moves as one body. Its own mates are solved once,
//   when it is made rigid, and then left out; each component is held to the first one (its anchor) at
//   the pose it had then (locks), so the solver, the DOF counts and the simulation all see one body.
//   Flexible: its components move as its own mates allow, in the parent assembly.
// Suppressed mates (m.sup) and suppressed components (it.sup: hidden, left out of mates, DOF and export)
// take no part in solving; their mates stay in the file and come back when they are unsuppressed.
import * as THREE from 'three';
import { slotKeys } from './geometry.js';

export const subsOf = doc => (doc && Array.isArray(doc.subs) ? doc.subs : []);
export const subById = (doc, id) => subsOf(doc).find(s => s.id === id) || null;
// the components of a sub-assembly, in document order (the first is its anchor)
export const subItems = (doc, sid) => ((doc && doc.items) || []).filter(i => i.sub === sid);
export const subAnchor = (doc, sid) => subItems(doc, sid).find(i => !i.sup) || null;
// Instance numbers, as SolidWorks shows them (gearbox<1>, gearbox<2>): sub.inst, kept when another copy is
// deleted. Files written before it had none: such a sub-assembly takes the first number free in its name.
export function subInst(doc, s) {
  if (!s) return 1;
  if (s.inst >= 1) return s.inst;
  const same = subsOf(doc).filter(x => x.name === s.name), used = new Set(same.filter(x => x.inst >= 1).map(x => x.inst));
  let n = 0;
  for (const x of same) { if (x.inst >= 1) continue; do n++; while (used.has(n)); if (x === s) return n; }
  return 1;
}
export const subLabel = (doc, s) => s ? `${s.name}<${subInst(doc, s)}>` : 'Sub-assembly';
// the next instance number for a new sub-assembly named name
export function nextInst(doc, name) {
  const same = subsOf(doc).filter(x => x.name === name);
  return same.reduce((m, x) => Math.max(m, subInst(doc, x)), 0) + 1;
}
const D2R = Math.PI / 180;
// a component's world placement from its pose (components of an assembly stand on the ground)
export function poseM(it) {
  return new THREE.Matrix4().compose(new THREE.Vector3(...it.pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...it.rot.map(a => a * D2R), 'ZYX')), new THREE.Vector3(1, 1, 1));
}
// Hold every component of a rigid sub-assembly to its anchor where it stands now.
export function takeLocks(doc, sub) {
  const its = subItems(doc, sub.id).filter(i => !i.sup), a = its[0];
  sub.locks = {}; delete sub.anchor;
  if (!a) return sub;
  sub.anchor = a.id;
  const inv = poseM(a).invert();
  for (const it of its.slice(1)) sub.locks[it.id] = inv.clone().multiply(poseM(it)).toArray().map(x => Math.abs(x) < 1e-12 ? 0 : Math.round(x * 1e12) / 1e12);
  return sub;
}
// A rigid sub-assembly whose anchor is gone (deleted, or missing from a file): its locks were taken relative
// to that anchor, so they are taken again relative to the first active component that has one (inv(L(a))·L(k)),
// which keeps every component where the old locks held it. A component with no lock is held where it stands.
const rnd12 = x => Math.abs(x) < 1e-12 ? 0 : Math.round(x * 1e12) / 1e12;
export function rebaseLocks(doc, s) {
  if (!s || s.flex) return s;
  const all = subItems(doc, s.id);
  if (!s.anchor || all.some(i => i.id === s.anchor)) return s;
  const L = id => isRigidM(s.locks && s.locks[id]) ? new THREE.Matrix4().fromArray(s.locks[id]) : null;
  const a = all.find(i => !i.sup && L(i.id));
  if (!a) return takeLocks(doc, s);
  const inv = L(a.id).invert(), locks = {};
  for (const it of all) { if (it === a) continue; const M = L(it.id); if (M) locks[it.id] = inv.clone().multiply(M).toArray().map(rnd12); }
  s.anchor = a.id; s.locks = locks;
  if (!locksHold(doc, s)) takeLocks(doc, s);
  return s;
}
// the sub-assembly of each component that is in a rigid one
function rigidOf(doc) {
  const out = new Map(), subs = new Map(subsOf(doc).filter(s => !s.flex).map(s => [s.id, s]));
  for (const it of doc.items || []) if (it.sub && subs.has(it.sub) && !it.sup) out.set(it.id, it.sub);
  return out;
}
// Is mate m inside one rigid sub-assembly (all its selections on its components)?
export function internalRigid(doc, m, rig = rigidOf(doc)) {
  const ids = slotKeys(m).map(k => m[k] && m[k].id); const s = rig.get(ids[0]);
  return !!s && ids.every(id => rig.get(id) === s);
}
// The components that take part in the assembly now (not suppressed): for DOF totals, BOMs and the like.
export const activeItems = doc => ((doc && doc.items) || []).filter(i => !i.sup);
// The DOF of an assembly, as SolidWorks gives it for a mechanism: the motions its active components have
// together with the fixed ones held (dof.mech, from dofAll), so parts geared to one pinion count once.
// Without it (dof not from dofAll), the sum over its active components of dof[id].n.
export const dofSum = (doc, dof) => dof && Number.isInteger(dof.mech) ? dof.mech : activeItems(doc).reduce((a, i) => a + ((dof && dof[i.id] && dof[i.id].n) || 0), 0);
// Copies of sub-assembly records for copied components (a library entry or an assembly file put into a
// document): each gets a new id, its anchor and locks keyed by the copies' ids (ids: Map old component id →
// new), and the next free instance number in doc (gearbox<2>). items are the copies, still carrying the old
// sub ids: each is pointed at its new record, and one whose sub is not in subs loses it. Records with no
// copied component are left out. Returns the new records, not yet on doc.subs (concat them there).
export function remapSubs(doc, subs, ids, items) {
  const out = [], byOld = new Map(), taken = { subs: subsOf(doc).slice() };
  for (const s of Array.isArray(subs) ? subs : []) {
    if (!s || !s.id || !items.some(i => i.sub === s.id)) continue;
    const o = JSON.parse(JSON.stringify(s));
    o.id = 's' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
    o.name = String(o.name || 'Sub-assembly');
    o.inst = nextInst(taken, o.name); taken.subs.push(o);
    o.locks = Object.fromEntries(Object.entries(s.locks || {}).map(([k, v]) => [ids.get(k), v]).filter(e => e[0]));
    // an anchor that was not copied: its locks are re-based on a copied component below
    if (s.anchor) { if (ids.has(s.anchor)) o.anchor = ids.get(s.anchor); else if (o.flex) delete o.anchor; else o.anchor = '~gone'; }
    byOld.set(s.id, o.id); out.push(o);
  }
  for (const it of items) if (it.sub) { if (byOld.has(it.sub)) it.sub = byOld.get(it.sub); else delete it.sub; }
  // a rigid copy whose locks would not hold (a component the source had none for) is held where it stands
  for (const o of out) if (o.anchor === '~gone') rebaseLocks({ items }, o);
  for (const o of out) if (!o.flex && !locksHold({ items }, o)) takeLocks({ items }, o);
  return out;
}
export const isSup = (doc, id) => { const it = (doc.items || []).find(i => i.id === id); return !it || !!it.sup; };
const ORIGIN = id => ({ id, mi: 0, k: 'plane', p: [0, 0, 0], n: [0, 0, 1] });
// The mates the solver, the DOF counts and the simulation work with: the document's mates without the
// suppressed ones, those on suppressed components and those inside a rigid sub-assembly, plus one Lock
// per component of a rigid sub-assembly that holds it to the anchor (virt: 1, ids start with L~).
export function activeMates(doc) {
  const all = (doc && doc.mates) || [];
  const subs = subsOf(doc), supIt = new Set((doc.items || []).filter(i => i.sup).map(i => i.id));
  if (!subs.length && !supIt.size && !all.some(m => m.sup)) return all;
  const rig = rigidOf(doc);
  const out = all.filter(m => !m.sup && !slotKeys(m).some(k => m[k] && supIt.has(m[k].id)) && !internalRigid(doc, m, rig));
  for (const s of subs) {
    if (s.flex) continue;
    const its = subItems(doc, s.id).filter(i => !i.sup); if (!its.length) continue;
    // the locks are taken relative to the anchor; with the anchor deleted or suppressed, the first component
    // that still has a lock holds the others, through the two locks
    const L = id => { const r = s.locks && s.locks[id]; return Array.isArray(r) && r.length === 16 ? new THREE.Matrix4().fromArray(r) : null; };
    const a0 = s.anchor || its[0].id, here = its.some(i => i.id === a0);
    const a = here ? its.find(i => i.id === a0) : its.find(i => L(i.id)); if (!a) continue;
    const inv = here ? null : L(a.id).invert();
    for (const it of its) {
      if (it === a) continue;
      const M = it.id === a0 ? new THREE.Matrix4() : L(it.id); if (!M) continue;
      const rel = inv ? inv.clone().multiply(M).toArray() : M.toArray();
      out.push({ id: `L~${s.id}~${it.id}`, t: 'lock', s: 1, a: ORIGIN(it.id), b: ORIGIN(a.id), rel, virt: 1, sub: s.id });
    }
  }
  return out;
}
// Mates of the document that take no part right now: { [id]: 'sup' | 'rigid' }.
export function idleMates(doc) {
  const out = {}, rig = rigidOf(doc), supIt = new Set((doc.items || []).filter(i => i.sup).map(i => i.id));
  for (const m of (doc && doc.mates) || []) {
    if (m.sup || slotKeys(m).some(k => m[k] && supIt.has(m[k].id))) out[m.id] = 'sup';
    else if (internalRigid(doc, m, rig)) out[m.id] = 'rigid';
  }
  return out;
}
// Sub-assemblies cleaned for files: only those with components; locks only for their components.
// Items pointing at a sub-assembly that isn't there lose the link. Changes items in place.
export function fixSubs(list, items) {
  const subs = (Array.isArray(list) ? list : []).filter(s => s && s.id).map(s => {
    const o = { id: String(s.id), name: String(s.name || 'Sub-assembly'), flex: s.flex ? 1 : 0 };
    if (Number.isInteger(+s.inst) && +s.inst >= 1) o.inst = +s.inst;
    // an anchor that is not in the file any more is kept for now: its locks are re-based below
    if (s.anchor) o.anchor = String(s.anchor);
    if (s.file) o.file = String(s.file);
    if (s.lib && typeof s.lib === 'object' && s.lib.id) o.lib = { id: String(s.lib.id), v: Number.isFinite(+s.lib.v) ? +s.lib.v : 1 };
    const ids = new Set(items.filter(i => i.sub === o.id).map(i => i.id));
    o.locks = {};
    if (s.locks && typeof s.locks === 'object') for (const [k, v] of Object.entries(s.locks)) if (ids.has(k) && Array.isArray(v) && v.length === 16 && v.every(Number.isFinite)) o.locks[k] = v.map(Number);
    return o;
  });
  // two copies that claim the same instance number: the later one takes the next free number
  const seen = new Set();
  for (const o of subs) { if (!o.inst) continue; const k = o.name + '\u0000' + o.inst; if (seen.has(k)) delete o.inst; else seen.add(k); }
  const have = new Set(subs.map(s => s.id));
  for (const it of items) if (it.sub && !have.has(it.sub)) delete it.sub;
  const out = subs.filter(s => items.some(i => i.sub === s.id));
  for (const s of out) if (s.anchor && !items.some(i => i.id === s.anchor && i.sub === s.id)) { if (s.flex) delete s.anchor; else rebaseLocks({ items }, s); }
  // a rigid sub-assembly that would not hold (a component with no lock, or one that is not a rigid
  // placement, from a hand-edited or damaged file) is held again where its components stand
  for (const s of out) if (!s.flex && !locksHold({ items }, s)) takeLocks({ items }, s);
  return out;
}
// is m (16 numbers, column-major) a rigid placement: a turn with a finite move?
export function isRigidM(m) {
  if (!Array.isArray(m) || m.length !== 16 || !m.every(Number.isFinite)) return false;
  if (Math.abs(m[3]) > 1e-9 || Math.abs(m[7]) > 1e-9 || Math.abs(m[11]) > 1e-9 || Math.abs(m[15] - 1) > 1e-9) return false;
  const c = j => [m[j * 4], m[j * 4 + 1], m[j * 4 + 2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const [x, y, z] = [c(0), c(1), c(2)], E = 1e-6;
  if ([x, y, z].some(v => Math.abs(dot(v, v) - 1) > E) || Math.abs(dot(x, y)) > E || Math.abs(dot(y, z)) > E || Math.abs(dot(x, z)) > E) return false;
  return dot([x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], z) > 0;
}
// does every component of rigid sub-assembly s (but its anchor) have a lock that holds it?
export function locksHold(doc, s) {
  const its = subItems(doc, s.id).filter(i => !i.sup); if (!its.length) return true;
  const all = subItems(doc, s.id), a0 = s.anchor && all.some(i => i.id === s.anchor) ? s.anchor : null;
  // with no anchor recorded the first component is the anchor (files written before anchors were kept)
  const a = a0 || its[0].id;
  return its.every(it => it.id === a || isRigidM(s.locks && s.locks[it.id]));
}

// A mate made between two components of one rigid sub-assembly makes that sub-assembly flexible (in
// SolidWorks the sub-assembly is edited; here its parts are mated in place). Called on the preview's doc.
// Returns the name of the sub-assembly made flexible, or ''.
export function flexFor(doc, m) {
  const ids = [...new Set(slotKeys(m).map(k => m[k] && m[k].id))], its = ids.map(id => (doc.items || []).find(i => i.id === id));
  if (its.some(i => !i || !i.sub) || new Set(its.map(i => i.sub)).size !== 1) return '';
  const s = subById(doc, its[0].sub); if (!s || s.flex) return '';
  s.flex = 1; s.locks = {};
  return s.name;
}
