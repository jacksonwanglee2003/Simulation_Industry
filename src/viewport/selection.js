// Selection and the move/rotate gizmo (TransformControls).
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { S } from '../core/state.js';
import { cur, locked } from '../document/query.js';
import { D2R } from '../equipment/catalog.js';
import { repane } from '../ui/properties.js';
import { ui } from '../ui/ribbon.js';
import { camera, canvas, selBox, world } from './scene.js';

export const tc = (() => {
  const t = new TransformControls(camera, canvas);
  t.setSize(0.85);
  return t;
})();
export function select(id) {
  S.sel = id || null;
  refreshGizmo(); ui(); repane();
}
export function refreshGizmo() {
  const it = cur();
  if (it && !it.fixed && !S.mate && (S.tool === 'move' || S.tool === 'rotate') && !locked()) {
    tc.setMode(S.tool === 'move' ? 'translate' : 'rotate');
    tc.setSpace(S.tool === 'move' ? 'world' : 'local');
    tc.setTranslationSnap(S.set.snap ? 10 : null); tc.setRotationSnap(S.set.snap ? 15 * D2R : null);
    const g = world.rt.get(it.id)?.g; if (g) tc.attach(g); else tc.detach();
  } else tc.detach();
}
export function ownBox(id) {
  selBox.makeEmpty(); const r = world.rt.get(id); if (!r) return false;
  r.g.updateWorldMatrix(true, true);
  r.g.traverse(o => { if (o.isMesh && o.userData.id === id && !o.userData.nopick) selBox.expandByObject(o); });
  return !selBox.isEmpty();
}
