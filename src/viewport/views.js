// Standard views (front, top, right, iso) and Zoom to Fit.
import * as THREE from 'three';
import { V3 } from '../core/util.js';
import { D2R } from '../equipment/catalog.js';
import { controls } from './camera-controls.js';
import { S } from '../core/state.js';
import { CAM_FOV, camera, sun, world } from './scene.js';

function sceneBox() {
  const b = new THREE.Box3(); world.root.updateWorldMatrix(true, true);
  world.root.traverse(o => { if (o.isMesh && !o.userData.nopick) b.expandByObject(o); });
  if (b.isEmpty()) b.set(new V3(-1000, -1000, 0), new V3(1000, 1000, 800));
  return b;
}
export function view(k) {
  S.thru = null; if (camera.fov !== CAM_FOV) { camera.fov = CAM_FOV; camera.updateProjectionMatrix(); }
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

// View Through Camera: the 3D view looks out of a line camera: from its origin along its axis (local -Z), with the
// vertical field of view that frames its field of view height at the working distance (lens 100 mm below the
// origin). The image's up is the camera's local +Y. A standard view (F, 1-4, Zoom to Fit) leaves it; while the
// simulation plays the view follows the camera (on a moving axis) until the mouse turns the view.
export function throughCamera(id) {
  const it = world.item(id), r = world.rt.get(id); if (!it || it.type !== 'camera' || !r) return false;
  r.g.updateWorldMatrix(true, false);
  const o = new V3().setFromMatrixPosition(r.g.matrixWorld), m = r.g.matrixWorld;
  const ax = new V3(0, 0, -1).transformDirection(m), up = new V3(0, 1, 0).transformDirection(m), dist = +it.p.wd + 100;
  // a line-scan camera has no field height: its view frames a strip fw / 8 high around the scan line
  const fh = it.p.kind === 'line' ? +it.p.fw / 8 : +it.p.fh;
  camera.fov = Math.max(1, Math.min(120, 2 * Math.atan(fh / 2 / dist) / D2R)); camera.updateProjectionMatrix();
  camera.position.copy(o);
  // a hair toward the camera's +Y, so the orbit's Z-up gives that as the image's up (and never looks exactly along Z)
  controls.target.copy(o).addScaledVector(ax, dist).addScaledVector(up, dist * 1e-4);
  controls.update(); camera.position.copy(o);
  S.thru = id;
  return true;
}
