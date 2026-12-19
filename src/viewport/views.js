// Standard views (front, top, right, iso) and Zoom to Fit.
import * as THREE from 'three';
import { V3 } from '../core/util.js';
import { D2R } from '../equipment/catalog.js';
import { controls } from './camera-controls.js';
import { camera, sun, world } from './scene.js';

function sceneBox() {
  const b = new THREE.Box3(); world.root.updateWorldMatrix(true, true);
  world.root.traverse(o => { if (o.isMesh && !o.userData.nopick) b.expandByObject(o); });
  if (b.isEmpty()) b.set(new V3(-1000, -1000, 0), new V3(1000, 1000, 800));
  return b;
}
export function view(k) {
  const b = sceneBox(), c = b.getCenter(new V3()), size = Math.max(b.getSize(new V3()).length(), 800);
  const dirs = { iso: [-0.75, -1, 0.85], top: [0, -0.0001, 1], front: [0, -1, 0.0001], side: [1, 0, 0.0001] };
  const d = new V3(...(dirs[k] || dirs.iso)).normalize();
  const asp = Math.max(camera.aspect, 0.4);
  const dist = size / 2 / Math.tan(camera.fov * D2R / 2) / Math.min(asp, 1) * 1.05;
  camera.position.copy(c).addScaledVector(d, dist);
  controls.target.copy(c);
  camera.near = Math.max(dist / 200, 1); camera.far = dist * 30; camera.updateProjectionMatrix();
  controls.update();
  const s = size * 0.75;
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, far: size * 6 + 6000 });
  sun.target.position.copy(c); sun.position.copy(c).add(new V3(0.28, -0.25, 1).normalize().multiplyScalar(size * 2 + 2500));
  sun.shadow.camera.updateProjectionMatrix();
}
