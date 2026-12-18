// Orbit and zoom (OrbitControls) plus our own grab-pan on right and middle drag.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { S } from '../core/state.js';
import { V3 } from '../core/util.js';
import { changed, followApply, followEnd, followStart, pushUndo, solveMoved } from '../document/lifecycle.js';
import { cur } from '../document/query.js';
import { livePos } from '../ui/properties.js';
import { ray, rdown, setRay } from './pointer.js';
import { camera, canvas, scene, stage, world } from './scene.js';
import { tc } from './selection.js';

export const controls = new OrbitControls(camera, canvas);

// What the mouse works on: the part body and planes in Part, the layout items elsewhere. Only visible meshes count,
// so the hidden floor, helpers and overlays never set the depth.
const shown = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
function content() { return S.mode === 'part' ? scene.getObjectByName('cad') : world.root; }
export function hitUnder(e) {
  const root = content(); if (!root) return null;
  setRay(e);
  for (const h of ray.intersectObject(root, true)) {
    const o = h.object;
    if (!o.isMesh || o.isLineSegments2 || o.userData.nopick || o.userData.deco || !shown(o)) continue;
    return h;
  }
  return null;
}
// Middle of what is on screen, for empty space: the box of the visible content.
export function contentCenter() {
  const root = content(), b = new THREE.Box3();
  if (root) { root.updateWorldMatrix(true, true); root.traverse(o => { if (o.isMesh && !o.isLineSegments2 && !o.userData.nopick && shown(o)) b.expandByObject(o); }); }
  return b.isEmpty() ? null : b.getCenter(new V3());
}
// Depth along the view direction that zoom and pan work at, as SolidWorks does: the model under the cursor, else
// the middle of the model. The floor plane is not used: near the camera its depth is tiny, and zoom and pan crawled.
function depthUnder(e) {
  const fwd = camera.getWorldDirection(new V3());
  const at = p => p.clone().sub(camera.position).dot(fwd);
  const h = hitUnder(e);
  let d = h ? at(h.point) : -1;
  if (!(d > 0)) { const c = contentCenter(); d = c ? at(c) : -1; }
  if (!(d > 0)) d = at(controls.target);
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
  pan = { btn: e.button, mask: e.button === 1 ? 4 : 2, P, p0, x: e.clientX, y: e.clientY };
  try { canvas.setPointerCapture(e.pointerId) } catch (_) { }
}
export function panMove(e) {
  // the button was let go where we could not hear it (outside the window, another button pressed meanwhile): stop
  if (e.pointerType === 'mouse' && !(e.buttons & pan.mask)) { panEnd(); try { canvas.releasePointerCapture(e.pointerId) } catch (_) { } return; }
  if (rdown) { rdown.lx = e.clientX; rdown.ly = e.clientY; }
  camera.updateMatrixWorld();
  setRay(e); const p = new V3(); if (!ray.ray.intersectPlane(pan.P, p)) return;
  const dv = pan.p0.clone().sub(p);
  camera.position.add(dv); controls.target.add(dv); camera.updateMatrixWorld();
}

// Ends an orbit that OrbitControls still thinks is held. Its own pointerup can be lost when the button is let go
// outside the page (or outside the frame of the online version); then the view turned by itself on the next move.
export function orbitRelease() {
  const ids = controls._pointers;
  if (!ids || !ids.length) return false;
  for (const id of ids) { try { canvas.releasePointerCapture(id) } catch (_) { } }
  ids.length = 0;
  for (const k in controls._pointerPositions) delete controls._pointerPositions[k];
  const doc = canvas.ownerDocument;
  doc.removeEventListener('pointermove', controls._onPointerMove); doc.removeEventListener('pointerup', controls._onPointerUp);
  controls.state = -1; controls.dispatchEvent({ type: 'end' });
  return true;
}
// One wheel notch is about 15 % closer, as in SolidWorks; the same for wheels that count lines or pages
// (Firefox) and for touchpads, whose many small steps add up to the same. A single event is capped.
export const ZOOM_SPEED = 3;
function wheelEvent(e) {
  let dy = e.deltaY;
  if (e.deltaMode === 1) dy *= 33; else if (e.deltaMode === 2) dy *= 300;
  if (e.ctrlKey && !controls._controlActive) dy *= 4; // pinch on a touchpad
  dy = Math.max(-300, Math.min(300, dy));
  return { clientX: e.clientX, clientY: e.clientY, deltaY: dy };
}
// Near and far clip follow the distance to what is looked at, so zooming far in or out never cuts the model away.
export function fitClip() {
  const r = camera.position.distanceTo(controls.target) || 1000;
  const near = Math.max(r / 400, 0.05), far = Math.max(r * 100, S.mode === 'line' ? 60000 : 0);
  if (Math.abs(near - camera.near) > camera.near * 0.05 || Math.abs(far - camera.far) > camera.far * 0.05) {
    camera.near = near; camera.far = far; camera.updateProjectionMatrix();
  }
}

// Event wiring. main.js calls init() once, in the order the original single file ran these lines.
export function init() {
  // No coasting after the mouse lets go: the view stops where the mouse stops, as in SolidWorks.
  controls.enableDamping = false; controls.screenSpacePanning = true;
  controls.zoomSpeed = ZOOM_SPEED; controls._customWheelEvent = wheelEvent;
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
  // The wheel over a dimension or relation label, the view toolbar or a hint over the view zooms the view too;
  // before, it went to the label and nothing happened.
  stage.addEventListener('wheel', e => {
    if (e.target === canvas || e.target.closest('input,select,textarea')) return;
    e.preventDefault();
    canvas.dispatchEvent(new WheelEvent('wheel', { clientX: e.clientX, clientY: e.clientY, deltaX: e.deltaX, deltaY: e.deltaY, deltaMode: e.deltaMode, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, bubbles: false, cancelable: true }));
  }, { passive: false });
  // A move with no button held while an orbit or pan is still on means the release was lost: end it first, before
  // OrbitControls turns the view by the distance the mouse went meanwhile.
  window.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || e.buttons) return;
    orbitRelease();
    if (pan) { panEnd(); try { canvas.releasePointerCapture(e.pointerId) } catch (_) { } }
    // the move/rotate gizmo too: finish its drag where the mouse let go
    if (tc.dragging) { try { tc._onPointerUp({ pointerId: e.pointerId, pointerType: 'mouse', button: 0, clientX: e.clientX, clientY: e.clientY }) } catch (_) { } }
    if (!controls.enabled && !tc.dragging) controls.enabled = true; // a click that turned the view off never ended
  }, { capture: true });
  // The page lost the mouse (another window, a dialog of the browser): nothing stays held.
  window.addEventListener('blur', () => { orbitRelease(); if (pan) panEnd(); });
  tc.addEventListener('dragging-changed', e => {
    controls.enabled = !e.value;
    if (e.value) { pushUndo(); const it = cur(); if (it) followStart(it.id); }
    else { const it = cur(); if (it) world.readBack(it); followApply(); followEnd(); changed(false); }
  });
  tc.addEventListener('objectChange', () => { const it = cur(); if (it) { world.readBack(it); solveMoved(); livePos(); } });
  scene.add(tc.getHelper());
}
