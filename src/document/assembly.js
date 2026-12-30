// Assembly tree: attach an item to a host mount, detach it, fix or float it, count its mates.
import * as THREE from 'three';
import { S } from '../core/state.js';
import { V3 } from '../core/util.js';
import { groups, slotKeys } from '../mates/geometry.js';
import { DRIVEN_TYPES, chainPoses, driveHost, isDrivePart, kids, reseat, samePose, seatPose, snapPose, snapRole, topOf } from '../equipment/drive-geo.js';
import { toast } from '../ui/dialogs.js';
import { selBox, world } from '../viewport/scene.js';
import { ownBox, tc } from '../viewport/selection.js';
import { changed, lockMsg, pushUndo } from './lifecycle.js';
import { T, item, locked, partName } from './query.js';

export function canHost(hostId, it) {
  const h = item(hostId); if (!h) return false;
  if (hostId === it.id) return false;
  return !world.descendants(it.id).some(d => d.id === hostId);
}
export const grpLabel = (h, grp) => h && h.type === 'custom' && partName(h, grp) ? 'part ' + partName(h, grp) : grp && grp !== 'body' && T(h).mountLabel ? T(h).mountLabel.toLowerCase() : 'body';
// Make `it` move with another component, keeping where it is now; a drive part (motor, servo, gearbox) attached to
// another drive part or to a conveyor, linear axis or rotary table snaps shaft to shaft instead (snap: false keeps the
// pose for those too). One Undo step either way.
export function attachTo(it, hostId, grp, snap = true) {
  if (!it) return;
  if (locked()) return lockMsg();
  if (!canHost(hostId, it)) { toast('A component can\'t be attached to itself or to something mounted on it'); return; }
  const h = item(hostId);
  if (snap && snapRole(it, h)) {
    pushUndo(); dropAtt(it.id);
    const msg = snapOnto(it, h);
    changed(); toast(msg); return;
  }
  pushUndo();
  dropAtt(it.id);
  world.reparent(it, hostId, grp);
  changed(false);
  toast(`${it.name} now moves with the ${grpLabel(h, it.parent.mount)} of ${h.name}`);
}
// Snap a drive part onto h (drive-geo.js snapRole; the caller has checked it and made the Undo step and rebuilds the
// scene): under h's body, its input on h's output (a gearbox), its output on h's input (a motor behind a gearbox), or
// at the drive point of the conveyor, axis or table h; then the chain hanging from that equipment is re-seated, so
// its output sits on the drum, screw or table input (a gearbox added to a motor already there pushes the motor back).
// Returns the message to show.
export function snapOnto(it, h) {
  const items = S.doc.items, role = snapRole(it, h, items);
  // the links seated before the snap, in the chain it joins and in its own: they are seated again by the chain's
  // direction after it (a chain of gearboxes put on a motor now runs from that motor)
  const was = new Set([...seated(items, topOf(items, h)), ...seated(items, topOf(items, it))]);
  it.parent = { id: h.id, mount: 'body' };
  const s = role === 'host' ? seatPose(items, it, h) : snapPose(it, h, items);
  if (s) { it.pos = s.pos; it.rot = s.rot; }
  was.add(it.id);
  setPoses(chainPoses(items, topOf(items, it)), was);
  const E = role === 'host' ? h : driveHost(items, it);
  const rs = E && reseat(items, E), root = rs && item(rs.id);
  if (root) { root.parent = { id: E.id, mount: 'body' }; root.pos = rs.pos; root.rot = rs.rot; }
  const tail = !E || E.p.drive === 'motor' ? '' : role === 'host' ? `: set its Drive to "By the attached motor" to drive it` : `: set the Drive of ${E.name} to "By the attached motor" to drive it`;
  return (role === 'host' ? `Put ${it.name} at the drive of ${h.name}` : `Snapped ${it.name} to the shaft of ${h.name}`) + tail;
}
// The ids of the links below root that sit where a snap puts them (drive-geo.js chainPoses, on the body of their parent).
function seated(items, root) {
  const ids = new Set();
  if (!root || !isDrivePart(root)) return ids;
  for (const q of chainPoses(items, root)) { const c = item(q.id); if (c && (c.parent.mount || 'body') === 'body' && samePose(c, q)) ids.add(c.id); }
  return ids;
}
// Put the links named in ids at their poses (chainPoses).
function setPoses(poses, ids) {
  for (const q of poses) if (ids.has(q.id)) { const c = item(q.id); c.pos = q.pos; c.rot = q.rot; }
}
// Keeping a snapped chain seated through an edit that changes a part's size or the drive point (a gear ratio across a
// stage boundary, a gearbox's kind or size, a motor's kind, power, poles, size or mounting, a servo's flange or gearbox,
// a conveyor's drum, direction or size, an axis's or table's size or orientation): seatState(it) before the edit
// records which links of the chain it is in (or that hangs from it) are seated and whether the chain's top sits at its
// equipment's drive point; reseatAfter(state) after the edit, in the same Undo step, seats those again (hand-placed
// parts and snap: false attachments stay where they are). null when it is in no chain.
export function seatState(it) {
  const items = S.doc.items, E = DRIVEN_TYPES.includes(it.type) ? it : isDrivePart(it) ? driveHost(items, it) : null;
  const top = E && kids(items, E.id), root = top && top.length === 1 ? top[0] : isDrivePart(it) ? topOf(items, it) : null;
  if (!root) return null;
  const rs = E && root.parent && root.parent.id === E.id && reseat(items, E);
  return { root, E, was: seated(items, root), rootSat: !!(rs && rs.id === root.id && (root.parent.mount || 'body') === 'body' && samePose(root, rs)) };
}
export function reseatAfter(st) {
  if (!st) return;
  const items = S.doc.items;
  setPoses(chainPoses(items, st.root), st.was);
  const rs = st.rootSat && reseat(items, st.E);
  if (rs && rs.id === st.root.id) { st.root.pos = rs.pos; st.root.rot = rs.rot; }
}
export function detach(it) {
  if (!it || (!it.parent && !mateCount(it.id))) return;
  if (locked()) return lockMsg();
  pushUndo();
  const n = mateCount(it.id);
  S.doc.mates = S.doc.mates.filter(m => !inMate(m, it.id));
  if (it.parent) world.reparent(it, null);
  changed(false);
  toast(`Detached ${it.name}${n ? ` and removed its ${n} mate${n > 1 ? 's' : ''}` : ''}. It stays where it is.`);
}
// A mate's OK in Layout sets "Moves with" on the moving part when it stands on the ground, and marks the mate
// (att): deleting that mate frees the part again. mateAttach gives the part and its host while that still holds.
export function mateAttach(m) {
  if (!m || !m.att) return null;
  const G = groups(m);
  for (const [s, o] of [['a', 'b'], ['b', 'a']]) { const mv = G[s][0] && item(G[s][0].id), h = G[o][0] && item(G[o][0].id); if (mv && h && mv.parent && mv.parent.id === h.id) return { mv, h }; }
  return null;
}
// Does the mate join these two components, one on each side?
export function joins(m, a, b) { const G = groups(m), x = G.a[0] && G.a[0].id, y = G.b[0] && G.b[0].id; return (x === a && y === b) || (x === b && y === a); }
// "Moves with" of this part is changed by hand (Properties, attach): its mates no longer own the attachment.
export function dropAtt(id) { for (const m of S.doc.mates) if (m.att) { const at = mateAttach(m); if (!at || at.mv.id === id) delete m.att; } }
export const inMate = (m, id) => slotKeys(m).some(k => m[k] && m[k].id === id);
export const mateCount = id => S.doc.mates.filter(m => inMate(m, id)).length;
// The component directly under an item's footprint, if it sits on one.
function findSupport(it) {
  const r = world.rt.get(it.id); if (!r || !ownBox(it.id)) return null;
  const b = selBox.clone(), c = b.getCenter(new V3());
  const skip = new Set([it.id, ...world.descendants(it.id).map(d => d.id)]);
  const rc = new THREE.Raycaster(new V3(c.x, c.y, b.min.z + 2), new V3(0, 0, -1), 0, 40);
  for (const h of rc.intersectObject(world.root, true)) {
    const o = h.object;
    if (!o.isMesh || o.userData.nopick || !o.userData.id || skip.has(o.userData.id) || !o.visible) continue;
    return { id: o.userData.id, grp: o.userData.grp };
  }
  return null;
}
export function setFixed(it, v) {
  if (!it) return;
  if (locked()) return lockMsg();
  if (!!it.fixed === !!v) return;
  pushUndo();
  let sup = null;
  // in the line a fixed product sits on what's under it; in an assembly Fix only holds the part where it is, as in SolidWorks
  if (v && !it.parent && S.mode !== 'design') { sup = findSupport(it); if (sup && canHost(sup.id, it)) world.reparent(it, sup.id, sup.grp); else sup = null; }
  if (v) it.fixed = 1; else delete it.fixed;
  if (v && tc.object === world.rt.get(it.id)?.g) tc.detach();
  changed(false);
  if (v) {
    const h = it.parent && item(it.parent.id);
    toast(h ? `Fixed ${it.name} on the ${grpLabel(h, it.parent.mount)} of ${h.name}` : `Fixed ${it.name} in place`);
  } else toast(`${it.name} is floating and can be moved`);
}
