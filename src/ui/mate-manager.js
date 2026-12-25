// Mate PropertyManager: create and edit a mate step by step, with preview and on-canvas markers.
import * as THREE from 'three';
import { dofAll } from '../mates/dof-free.js';
import { S, redoS, undoS } from '../core/state.js';
import { invalidate } from '../core/redraw.js';
import { r1 } from '../core/util.js';
import { joins, mateAttach } from '../document/assembly.js';
import { changed, lockMsg, persist, pushUndo } from '../document/lifecycle.js';
import { item, locked } from '../document/query.js';
import { uid } from '../equipment/catalog.js';
import { couplerRef } from '../mates/advanced.js';
import { featKind, featLocal, featWorld } from '../mates/features.js';
import { moverInfo, slotKeys } from '../mates/geometry.js';
import { lockRel, measure, solveMates } from '../mates/solver.js';
import { MATE, allowed, defType, groupOf, isAdv, slotProblem, slotsOf } from '../mates/types.js';
import { mechRef, needsRef, slotOf } from '../mates/mech.js';
import { flexFor } from '../mates/sub.js';
import { isPtMate, ptSide } from '../mates/dist.js';
import { scene, world } from '../viewport/scene.js';
import { tc } from '../viewport/selection.js';
import { closeMenu } from './context-menu.js';
import { toast } from './dialogs.js';
import { repane } from './properties.js';
import { ui } from './ribbon.js';

const DIRN = [[0, 0, 1, 'Top face'], [0, 0, -1, 'Bottom face'], [0, -1, 0, 'Front face'], [0, 1, 0, 'Back face'], [1, 0, 0, 'Right face'], [-1, 0, 0, 'Left face']];
export function featShort(f) {
  if (!f) return '';
  if (f.auto) return f.auto === 'up' ? 'Top face' : 'Bottom face';
  const W = featWorld(world, f); if (!W) return 'Missing entity';
  if (f.k === 'point') return 'Vertex';
  if (f.ek) return f.ek === 'circle' ? 'Circular edge' : 'Edge';
  if (W.k === 'axis') return 'Cylinder axis';
  let best = DIRN[0], bd = -2; for (const d of DIRN) { const x = W.n.x * d[0] + W.n.y * d[1] + W.n.z * d[2]; if (x > bd) { bd = x; best = d; } }
  return bd > 0.9 ? best[3] : 'Angled face';
}
export const featName = f => f ? `${featShort(f)} · ${item(f.id)?.name || '?'}` : '';
const sameF = (x, y) => x && y && JSON.stringify(x) === JSON.stringify(y);
const kindOf = f => featKind(world, f);
export const SLOTK = ['a', 'b', 'c', 'd'];
export const slotList = M => M.tab !== 'std' && M.t ? slotsOf(M.t) : slotsOf('coin');
export function slotHint(t, k) {
  if (t === 'sym') return { a: 'Face or axis that moves', b: 'Face or axis it mirrors', c: 'Plane to mirror about' }[k];
  if (t === 'width') return { a: 'First width face', b: 'Second width face', c: 'First tab face (moves)', d: 'Second tab face (moves)' }[k];
  if (t === 'coupler') return { a: 'Face or axis on the part that follows', b: 'Face or axis on the part that drives it' }[k];
  if (t === 'hinge') return { a: 'Cylindrical face or axis of the part that turns', b: 'Cylindrical face or axis it turns in', c: 'Face of the part that turns, square to the axis', d: 'Face it sits against' }[k];
  if (t === 'slot') return { a: 'Pin: cylindrical face or axis that rides in the slot', b: 'Slot: a face of the slot' }[k];
  if (t === 'gear') return { a: 'Cylindrical face or circular edge of the first gear', b: 'Cylindrical face or circular edge of the second gear' }[k];
  if (t === 'rack') return { a: 'Rack: a straight edge along it', b: 'Pinion: its cylindrical face or circular edge' }[k];
  if (t === 'screw') return { a: 'Cylindrical face or axis of the nut (moves)', b: 'Cylindrical face or axis of the screw' }[k];
  return k === 'a' ? 'Entity on the part that moves' : 'Entity on the reference part';
}
const VDEF = { dist: 0, angle: 90, off: 0, ratio: 1, dmin: 0, dmax: 100, amin: 0, amax: 90, hmin: -90, hmax: 90, sd: 0, sp: 50, ga: 1, gb: 1, pd: 50, pitch: 1 };
export function openMate(first, editId) {
  if (locked()) return lockMsg();
  closeMenu();
  const orig = JSON.stringify(S.doc);
  const M = { a: null, b: null, c: null, d: null, t: null, tab: 'std', v: { ...VDEF }, s: -1, fl: null, lim: 0, con: 'free', orig, base: orig, editId: null, id: 'm' + uid().slice(1), hov: null, res: null };
  if (editId) {
    const m = S.doc.mates.find(x => x.id === editId); if (!m) return;
    Object.assign(M, { a: m.a, b: m.b, c: m.c || null, d: m.d || null, t: m.t, tab: groupOf(m.t), s: m.s || 1, editId, id: m.id, att: m.att ? 1 : 0, rel: m.rel, ref: m.ref, rf: m.rf, fl: m.fl ? 1 : 0, lim: m.lim ? 1 : 0, con: m.con || 'free' });
    for (const f of MATE[m.t].f || []) M.v[f.k] = +m[f.m] || 0;
    if (m.t === 'slot') M.v.sd = M.v.sp = +m.v || 0;
    // the edited mate keeps its place in the list, so the older mates still win over the newer ones
    const d = JSON.parse(orig); M.idx = d.mates.findIndex(x => x.id === editId); d.mates = d.mates.filter(x => x.id !== editId); M.base = JSON.stringify(d);
  } else if (first) M.a = first;
  S.mc = null; S.pat = null; // Move/Rotate Component closes, as SolidWorks closes one PropertyManager for the next
  S.mate = M; S.tab = 'prop'; tc.detach();
  matePreview();
}
export function mateDoc() {
  const M = S.mate; if (!M || !M.t || MATE[M.t].na) return null;
  const m = { id: M.id, t: M.t, s: M.s };
  for (const k of slotKeys(m)) { if (!M[k]) return null; m[k] = M[k]; }
  for (const f of MATE[M.t].f || []) if (!f.show || f.show(M)) m[f.m] = M.v[f.k];
  if (M.t === 'slot') { m.con = M.con || 'free'; if (m.v == null) m.v = 0; }
  if (M.t === 'hinge') { if (M.lim) m.lim = 1; else { m.v = 0; m.v2 = 0; } }
  if (M.t === 'dist' && M.fl) m.fl = 1;
  return m;
}
// Mates that leave the moving part free to move, so it is not attached to the other part.
const NOFOLLOW = new Set(['coupler', 'limdist', 'limang', 'gear', 'rack', 'screw']);
// Restore the design as it was before this mate, add the mate being edited and solve, so the viewport shows the result.
export function matePreview() {
  const M = S.mate;
  S.doc = JSON.parse(M.base); world.doc = S.doc;
  world.rebuild(); world.setFov(!!S.set.fov);
  const m = mateDoc();
  // a mate between two components of a rigid sub-assembly makes it flexible, so they can move to each other
  const fx = m && flexFor(S.doc, m);
  if (fx) { M.base = JSON.stringify(S.doc); toast(`${fx} is now a flexible sub-assembly, so its components can be mated to each other`); }
  if (m) {
    if (m.t === 'lock') m.rel = M.editId && M.rel ? M.rel : lockRel(world, m);
    if (m.t === 'coupler') m.ref = M.editId && M.ref ? M.ref : couplerRef(world, m);
    // Distance between faces facing the same way: the part stays on the side of the face it is on now, as in
    // SolidWorks (Flip Dimension puts it on the other side). Faces facing each other start with the part in
    // front of the other face, where the two don't overlap.
    if (m.t === 'dist' && M.fl == null) { const A = featWorld(world, m.a), B = featWorld(world, m.b); M.fl = !A || !B ? 0 : isPtMate(m, A, B) ? ptSide(m, A, B) : A.k === 'plane' && B.k === 'plane' && A.n.dot(B.n) > 0 && A.p.clone().sub(B.p).dot(B.n) < -1e-9 ? 1 : 0; if (M.fl) m.fl = 1; }
    if (needsRef(m)) { const keep = M.editId && Array.isArray(M.ref) && M.ref.length === (m.t === 'gear' ? 8 : m.t === 'hinge' ? 4 : 5); m.ref = keep ? M.ref : mechRef(world, m); if (m.t === 'gear' && (!keep || M.rf === 2)) m.rf = 2; }
    if (M.idx >= 0 && M.idx <= S.doc.mates.length) S.doc.mates.splice(M.idx, 0, m); else S.doc.mates.push(m);
    const info = moverInfo(world, m);
    if (info && !NOFOLLOW.has(m.t) && S.mode !== 'design') { // in the designer parts stay side by side; mates and drivers move them // the moving side follows the other one in the simulation
      const mv = item(info.id);
      if (!mv.parent) { const L = featLocal(world, info.ref); world.reparent(mv, info.ref.id, L ? L.mesh.userData.grp : undefined); m.att = 1; }
      else if (M.att && mv.parent.id === info.ref.id) m.att = 1; // Edit Feature keeps the attachment this mate made
    }
  }
  S.mres = solveMates(world, S.doc);
  if (S.mode === 'design') S.dof = dofAll(world, S.doc); // DOF updates live while the mate is set up
  M.res = m ? S.mres[m.id] : null;
  setOverlays(); ui(); repane();
}
export function clearSlot(k) {
  const M = S.mate; if (!M.editId) M.fl = null;
  if (M.tab === 'std') { if (k === 'a') M.a = M.b; M.b = null; M.t = null; }
  else M[k] = null;
}
export function mateClick(f) {
  const M = S.mate;
  if (!f) { toast('That spot can\'t be selected. Click a planar face, a cylindrical face or a straight or circular edge.'); return; }
  for (const k of SLOTK) if (sameF(M[k], f)) { clearSlot(k); return matePreview(); }
  const t = M.tab !== 'std' && M.t ? M.t : 'coin', free = slotList(M).find(x => !M[x[0]]);
  if (!free) { toast('All selections are filled. Click a selection again to clear it.'); return; }
  if (t === 'slot' && free[0] === 'b') { const sf = slotFeat(f); if (!sf) { toast('That face is not part of a straight slot. Click a flat side or a round end of the slot.'); return; } f = sf; }
  const why = slotProblem(t, free[0], f, M, kindOf); if (why) { toast(why); return; }
  M[free[0]] = f; if (!M.editId) M.fl = null;
  if (M.tab === 'std' && M.a && M.b) mateTypeDefault();
  else if ((M.t === 'limdist' || M.t === 'limang') && M.a && M.b && (free[0] === 'a' || free[0] === 'b')) limDefaults();
  else if (M.a && M.b && (free[0] === 'a' || free[0] === 'b')) mechDefaults();
  matePreview();
}
export function mateKinds() { const M = S.mate; return [M.a ? featKind(world, M.a) : null, M.b ? featKind(world, M.b) : null]; }
function mateTypeDefault() { const [ka, kb] = mateKinds(), M = S.mate; M_setType(defType(ka, kb, M.a && M.b && M.a.ek === 'line' && M.b.ek === 'line')); }
// The slot a picked face belongs to, as a mate feature: its first end's axis, with the other end (q).
function slotFeat(f) {
  const r = world.rt.get(f.id), m = r && r.own[f.mi], c = m && m.userData.cad;
  if (!c || f.fi == null) return null;
  const sl = slotOf(c.faces, f.fi); if (!sl) return null;
  return { id: f.id, mi: f.mi, k: 'axis', p: sl.p, n: sl.n, q: sl.q, r: sl.r };
}
const r3 = x => Math.round(x * 1000) / 1000;
// Starting values of the mechanical mates and Tangent, from what was picked: gear ratio from the two
// diameters, the pinion's pitch diameter from its cylinder, which side of a face a cylinder touches.
function mechDefaults() {
  const M = S.mate; if (M.editId || !M.t || !M.a || !M.b) return;
  if (M.t === 'gear') { if (M.a.r > 0) M.v.ga = r3(2 * M.a.r); if (M.b.r > 0) M.v.gb = r3(2 * M.b.r); }
  if (M.t === 'rack' && M.b.r > 0) M.v.pd = r3(2 * M.b.r);
  if (M.t === 'tan') {
    baseWorld();
    const A = featWorld(world, M.a), B = featWorld(world, M.b); if (!A || !B) return;
    if (A.k === 'axis' && B.k === 'axis') { const d = A.p.clone().sub(B.p).cross(B.n.clone().normalize()).length(), par = Math.abs(A.n.clone().normalize().dot(B.n.clone().normalize())) > 0.999; M.s = par && d < Math.abs((A.r || 0) - (B.r || 0)) - 1e-6 ? -1 : 1; } // inside only when it already is
    else { const Pl = A.k === 'plane' ? A : B, Cy = Pl === A ? B : A; M.s = Cy.p.clone().sub(Pl.p).dot(Pl.n) < 0 ? -1 : 1; }
  }
}
function baseWorld() { const d0 = JSON.parse(S.mate.base); world.doc = d0; S.doc = d0; world.rebuild(); }
// Starting range for Limit mates: wide enough that nothing jumps when the mate is added.
function limDefaults() {
  const M = S.mate; if (M.editId) return;
  baseWorld();
  const A = featWorld(world, M.a), B = featWorld(world, M.b); if (!A || !B) return;
  if (M.t === 'limang') M.s = A.n.dot(B.n) < 0 ? -1 : 1;
  const r = measure(world, { a: M.a, b: M.b, s: M.s }); if (!r) return;
  if (M.t === 'limdist') { M.v.dmin = Math.min(0, r1(r.mm)); M.v.dmax = Math.max(100, r1(r.mm)); }
  else { M.v.amin = 0; M.v.amax = Math.max(90, Math.ceil(r.deg)); }
}
export function M_setType(t) {
  const M = S.mate;
  if (!MATE[t]) return;
  if (MATE[t].na) return toast(MATE[t].d);
  if (!isAdv(t) && M.a && M.b) { // a standard mate the two selections can't take (Concentric on two flat faces...)
    const [ka, kb] = mateKinds();
    if (ka && kb && !allowed(ka, kb, !!(M.a.ek && M.b.ek)).includes(t)) return toast(`${MATE[t].l} doesn't fit these selections`);
  }
  if (t === 'tan' && M.a && M.b) { const ax = [M.a, M.b].filter(f => kindOf(f) === 'axis'); if (ax.some(f => !(f.r > 0))) return toast('Tangent needs a cylindrical face: pick the round face itself, not a straight edge'); }
  if (isAdv(t)) M.tab = groupOf(t);
  const prev = M.t; M.t = t;
  if (prev !== t && !M.editId) M.fl = null;
  if (isAdv(t)) { // keep only the selections that fit this type
    baseWorld();
    const keep = {}; for (const [k] of slotsOf(t)) if (M[k] && !slotProblem(t, k, M[k], keep, kindOf)) keep[k] = M[k];
    const lost = SLOTK.filter(k => M[k] && !keep[k]).length;
    for (const k of SLOTK) M[k] = keep[k] || null;
    if (lost) toast(`${MATE[t].l} needs other selections, so ${lost} selection${lost > 1 ? 's were' : ' was'} cleared`);
  }
  const [ka, kb] = mateKinds();
  // Coincident and Distance between faces take the alignment that needs the least turning, as in SolidWorks
  // (two faces facing each other: Anti-Aligned; two faces facing the same way, to be flush: Aligned)
  if (t === 'profile') M.s = -1;
  else if (t === 'coupler' || t === 'sym' || t === 'width' || groupOf(t) === 'mech') M.s = 1;
  else {
    baseWorld();
    const A = M.a && featWorld(world, M.a), B = M.b && featWorld(world, M.b);
    M.s = A && B && A.n.dot(B.n) < 0 ? -1 : 1;
  }
  if ((t === 'limdist' || t === 'limang') && prev !== t && M.a && M.b) limDefaults();
  if (prev !== t) mechDefaults();
}
export function setMateTab(tab) {
  const M = S.mate; if (!M || M.tab === tab) return;
  M.tab = tab;
  if (tab === 'std') { M.c = M.d = null; if (M.t && isAdv(M.t)) M.t = null; if (M.a && M.b && !M.t) { const [ka, kb] = mateKinds(); if (ka && kb) mateTypeDefault(); } }
  else if (M.t && groupOf(M.t) !== tab) M.t = null;
}
const mateNames = m => [...new Set(slotKeys(m).map(k => item(m[k].id)?.name).filter(Boolean))];
export function mateOK() {
  const M = S.mate; if (!M) return;
  const m = mateDoc();
  if (!m) { if (SLOTK.some(k => M[k])) return toast(M.t ? `Fill every selection ${MATE[M.t].l} needs, then click OK` : M.a && !M.b ? 'Select a second face or edge on another part, then click OK' : 'Choose a mate type, then click OK'); return mateClose(); }
  let warn = '';
  if (!M.res || !M.res.ok) {
    if (M.res && M.res.why === 'fixed') return toast('Nothing can move: the parts are fixed, or one is mounted on the other. Float one of them first.');
    warn = M.res && M.res.over ? ' It over defines the assembly: the other mates were kept, and this one is marked red in the tree. Edit or delete it.'
      : ' It is not satisfied yet and is marked red in the tree.';
  }
  undoS.push(M.orig); if (undoS.length > 120) undoS.shift(); redoS.length = 0; S.isDemo = false;
  toast(`${M.editId ? 'Edited' : 'Added'} ${MATE[m.t].l} mate: ${mateNames(m).join(', ')}.${warn}`);
  S.mate = null; persist();
  openMate(); // stays open for the next mate, like SolidWorks
  if (M.tab !== 'std' && S.mate) { S.mate.tab = M.tab; repane(); }
}
export function mateCancel() {
  const M = S.mate; if (!M) return;
  S.mate = null; S.doc = JSON.parse(M.orig); world.doc = S.doc;
  setOverlays(); changed();
}
function mateClose() { S.mate = null; setOverlays(); changed(false); }
export function delMate(id) {
  if (locked()) return lockMsg();
  const m = S.doc.mates.find(x => x.id === id); if (!m) return;
  const at = mateAttach(m);
  pushUndo(); S.doc.mates = S.doc.mates.filter(x => x.id !== id);
  let freed = '';
  if (at) { // the part moved with the other one only because of this mate: it is free now, unless another mate joins it to the same host
    const keep = S.doc.mates.find(x => !NOFOLLOW.has(x.t) && joins(x, at.mv.id, at.h.id));
    if (keep) keep.att = 1;
    else { world.reparent(at.mv, null); freed = `; ${at.mv.name} no longer moves with ${at.h.name}`; }
  }
  changed(false);
  toast(`Deleted ${MATE[m.t].l} mate${freed} · Ctrl+Z to undo`);
}

// highlight of picked features
export const ovl = new THREE.Group();
const OVC = { a: 0x3d8bfd, b: 0xd6338a, c: 0x2f9e44, d: 0x7048e8, hov: 0xf59f00 };
export function setOverlays() {
  invalidate();
  ovl.children.forEach(o => o.traverse(x => { if (x.geometry) x.geometry.dispose(); }));
  ovl.clear(); ovl.userData.bn = world.buildN;
  const M = S.mate; if (!M) return;
  const list = SLOTK.map(k => [k, M[k]]);
  if (M.hov && !SLOTK.some(k => sameF(M.hov, M[k]))) list.push(['hov', M.hov]);
  for (const [k, f] of list) {
    const L = f && featLocal(world, f); if (!L) continue;
    const mat = new THREE.MeshBasicMaterial({ color: OVC[k], transparent: true, opacity: k === 'hov' ? 0.35 : 0.55, depthWrite: false, side: THREE.DoubleSide });
    const holder = new THREE.Group(); holder.matrixAutoUpdate = false; holder.userData = { L };
    let m;
    if (L.k === 'point') { // a vertex: a small ball, seen through the part
      mat.depthTest = false; mat.opacity = 0.95;
      m = new THREE.Mesh(new THREE.SphereGeometry(3, 12, 8), mat); m.position.copy(L.c);
    } else if (L.k === 'plane') {
      const i = Math.abs(L.n.x) > 0.5 ? 0 : Math.abs(L.n.y) > 0.5 ? 1 : 2, sz = L.s.clone().addScalar(2); sz.setComponent(i, 1);
      if (L.mesh.geometry.type === 'CylinderGeometry') { const r = Math.max(L.s.x, L.s.z) / 2 + 1; m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 48), mat); }
      else m = new THREE.Mesh(new THREE.BoxGeometry(sz.x, sz.y, sz.z), mat);
      m.position.copy(L.c).add(L.n.clone().multiply(L.s).multiplyScalar(0.5)).add(L.n.clone().multiplyScalar(0.8));
    } else {
      mat.depthTest = false; mat.opacity = 0.9;
      const len = Math.max(L.s.x, L.s.y, L.s.z) * 1.6 + 60, r = Math.max(1.5, Math.min(L.s.x, L.s.z) * 0.02);
      m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12), mat);
      m.position.copy(L.c); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), L.n.clone().normalize());
    }
    m.userData.nopick = 1; m.renderOrder = 10; holder.add(m); ovl.add(holder);
  }
  syncOverlays();
}
export function syncOverlays() {
  if (S.mate && ovl.userData.bn !== world.buildN) return setOverlays();
  for (const h of ovl.children) { const me = h.userData.L.mesh; me.updateWorldMatrix(true, false); h.matrix.copy(me.matrixWorld); h.matrixWorldNeedsUpdate = true; }
}

// Event wiring. main.js calls init() once, in the order the original single file ran these lines.
export function init() {
   ovl.renderOrder = 10; scene.add(ovl);
}
