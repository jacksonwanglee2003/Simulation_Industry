// Arrows on the selected part in the Component Designer, one for each free degree of freedom:
// a double arrow for a translation, a curled arrow about the axis for a rotation.
import * as THREE from 'three';
import { S } from '../core/state.js';
import { scene, world } from './scene.js';

const grp = new THREE.Group(); grp.name = 'dof-arrows'; scene.add(grp);
let key = '';
const LIN = 0xe8890c, ROT = 0x7048e8;

function arrow(from, dir, len, color) {
  const a = new THREE.ArrowHelper(dir, from, len, color, len * 0.22, len * 0.12);
  a.line.material.depthTest = false; a.cone.material.depthTest = false; a.renderOrder = 10; return a;
}
function curl(pt, axis, r, color) {
  const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color, depthTest: false });
  const t = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.05, 6, 40, Math.PI * 1.5), m); t.renderOrder = 10; g.add(t);
  const c = new THREE.Mesh(new THREE.ConeGeometry(r * 0.14, r * 0.32, 12), m); c.position.set(r, r * 0.1, 0); c.renderOrder = 10; g.add(c);
  const ax = arrow(new THREE.Vector3(0, 0, -r * 0.6), new THREE.Vector3(0, 0, 1), r * 1.2, color); g.add(ax);
  g.position.copy(pt); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis);
  return g;
}
export function dofOverlay() {
  const D = S.mode === 'design' && S.sel && !S.play && world.t === 0 ? S.dof[S.sel] : null;
  const k = D ? S.sel + JSON.stringify(D.free) : '';
  if (k === key) return; key = k;
  grp.traverse(o => { if (o.geometry) o.geometry.dispose(); }); grp.clear();
  if (!D || !D.free || !D.free.length) return;
  const len = Math.max(60, Math.min(400, (D.L || 100) * 0.9));
  for (const f of D.free) {
    const a = new THREE.Vector3(...f.axis).normalize(), p = new THREE.Vector3(...f.pt);
    if (f.k === 'lin') { grp.add(arrow(p, a, len, LIN), arrow(p, a.clone().negate(), len, LIN)); }
    else grp.add(curl(p, a, len * 0.45, ROT));
  }
  grp.traverse(o => { o.userData.nopick = 1; });
}
