// Orbit and zoom (OrbitControls) plus our own grab-pan on right and middle drag.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { S } from '../core/state.js';
import { V3 } from '../core/util.js';
import { changed, followApply, followEnd, followStart, pushUndo, solveMoved } from '../document/lifecycle.js';
import { cur } from '../document/query.js';
import { livePos } from '../ui/properties.js';
import { groundAt, pick, ray, rdown, setRay } from './pointer.js';
import { camera, canvas, scene, world } from './scene.js';
import { tc } from './selection.js';

export const controls = new OrbitControls(camera, canvas);

// Depth along the view direction of what is under the cursor: a part, else the floor, else the orbit target.
function depthUnder(e) {
  const fwd = camera.getWorldDirection(new V3());
  const h = pick(e); let p = h ? h.point : null;
  if (!p) { const g = groundAt(e, 0); if (g && g.clone().sub(camera.position).dot(fwd) > 0) p = g; }
  const d = p ? p.clone().sub(camera.position).dot(fwd) : controls.target.clone().sub(camera.position).dot(fwd);
  return { fwd, d: Math.max(d, camera.near * 2) };
}
// Pan like SolidWorks: grab the point under the cursor and keep it there.
export let pan = null; // active right/middle-drag pan, or null
export function panEnd() { pan = null; }
export function panStart(e) {
  if (S.mate && e.button === 1) return;
  camera.updateMatrixWorld();
  const { fwd, d } = depthUnder(e);
  setRay(e);
  const P = new THREE.Plane().setFromNormalAndCoplanarPoint(fwd, camera.position.clone().addScaledVector(fwd, d));
  const p0 = new V3(); if (!ray.ray.intersectPlane(P, p0)) return;
  pan = { btn: e.button, P, p0, x: e.clientX, y: e.clientY };
  controls.enableDamping = false; controls.update(); controls.enableDamping = true; // stop any orbit still coasting
  try { canvas.setPointerCapture(e.pointerId) } catch (_) { }
}
export function panMove(e) {
  if (rdown) { rdown.lx = e.clientX; rdown.ly = e.clientY; }
  camera.updateMatrixWorld();
  setRay(e); const p = new V3(); if (!ray.ray.intersectPlane(pan.P, p)) return;
  const dv = pan.p0.clone().sub(p);
  camera.position.add(dv); controls.target.add(dv); camera.updateMatrixWorld();
}

// Event wiring. main.js calls init() once, in the order the original single file ran these lines.
export function init() {
  controls.enableDamping = true; controls.dampingFactor = 0.12; controls.screenSpacePanning = true;
  // Right and middle drag pan with our own grab-pan below; OrbitControls keeps orbit (left) and zoom (wheel).
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: -1, RIGHT: -1 };
  controls.zoomToCursor = true;
  // Zoom: before OrbitControls zooms to the cursor, put the orbit target at the depth of what is under the cursor.
  // Otherwise repeated zoom-in pulls the target right up to the camera and pan, zoom and orbit all crawl.
  canvas.addEventListener('wheel', e => {
    if (!controls.enabled) return;
    camera.updateMatrixWorld();
    const { fwd, d } = depthUnder(e);
    controls.target.copy(camera.position).addScaledVector(fwd, d);
  }, { capture: true, passive: true });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  tc.addEventListener('dragging-changed', e => {
    controls.enabled = !e.value;
    if (e.value) { pushUndo(); const it = cur(); if (it) followStart(it.id); }
    else { const it = cur(); if (it) world.readBack(it); followApply(); followEnd(); changed(false); }
  });
  tc.addEventListener('objectChange', () => { const it = cur(); if (it) { world.readBack(it); solveMoved(); livePos(); } });
  scene.add(tc.getHelper());
}
