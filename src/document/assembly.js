// Assembly tree: attach an item to a host mount, detach it, fix or float it, count its mates.
import * as THREE from 'three';
import { S } from '../core/state.js';
import { V3 } from '../core/util.js';
import { groups, slotKeys } from '../mates/geometry.js';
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
// Make `it` move with another component, keeping where it is now.
export function attachTo(it, hostId, grp) {
  if (!it) return;
  if (locked()) return lockMsg();
  if (!canHost(hostId, it)) { toast('A component can\'t be attached to itself or to something mounted on it'); return; }
  pushUndo();
  dropAtt(it.id);
  world.reparent(it, hostId, grp);
  const h = item(hostId);
  changed(false);
  toast(`${it.name} now moves with the ${grpLabel(h, it.parent.mount)} of ${h.name}`);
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
