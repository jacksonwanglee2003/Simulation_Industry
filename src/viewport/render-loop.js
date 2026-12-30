// Resize handling and the animation frame: advance the simulation, update overlays, render.
// The viewport renders on demand: while nothing changes it skips the draw, so an idle app costs the GPU
// almost nothing. Anything that can change the picture marks it to draw (see core/redraw.js).
import { S } from '../core/state.js';
import { $, nf } from '../core/util.js';
import { drawing, invalidate, live } from '../core/redraw.js';
import { cur } from '../document/query.js';
import { advance } from '../document/playback.js';
import { ovl, syncOverlays } from '../ui/mate-manager.js';
import { livePos, refreshOverview } from '../ui/properties.js';
import { refreshStats } from '../ui/stats.js';
import { dockOpen, refreshProg } from '../ui/prog-dock.js';
import { throughCamera } from './views.js';
import { controls, fitClip } from './camera-controls.js';
import { camera, renderer, scene, selHelper, stage, world } from './scene.js';
import { ownBox, tc } from './selection.js';
import { cadResize, placeLabels } from './cad-view.js';
import { bodyResize } from './body-view.js';
import { syncMeasure } from '../ui/measure-pm.js';

export { invalidate };
export function resize() {
  let w = stage.clientWidth || 800, h = stage.clientHeight || 600;
  // While a video records, keep both sides even: H.264 encoders want an even frame size.
  if (live.on) { w -= w % 2; h -= h % 2; }
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  cadResize(); bodyResize(); invalidate();
}

// A safety net for changes that come from none of the sources below: draw once every HEARTBEAT ms.
const HEARTBEAT = 2000;
let statT = 0, progT = 0, last = performance.now(), uiT = 0, drawnAt = -1e9, camKey = '', shownT = '';
export const stats = { frames: 0, draws: 0 };
let mo = null;
// The camera as a short string, to notice a view change made by code (a standard view, Zoom to Fit).
function camSig() {
  const p = camera.position, q = camera.quaternion, t = controls.target;
  return [p.x, p.y, p.z, q.x, q.y, q.z, q.w, t.x, t.y, t.z, camera.zoom, camera.fov, camera.aspect].map(v => Math.round(v * 1000)).join(',');
}
function setSimT() { const s = nf(world.t, 2) + ' s'; if (s !== shownT) { shownT = s; $('#simT').textContent = s; } }
export function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1); last = now;
  stats.frames++;
  if (S.play) {
    invalidate();
    advance(dt * S.rate);
    if (S.thru) throughCamera(S.thru); // View Through Camera follows a camera that moves (on an axis)
    // the Program dock: at most 4 times a second, classes and texts only (ui/prog-dock.js)
    if (now - progT > 250 && dockOpen()) { progT = now; refreshProg(); }
    if (now - uiT > 120) { uiT = now; setSimT(); livePos(); if (S.pm === 'stats' && S.mode === 'line') { if (now - statT > 250) { statT = now; refreshStats(); } } else if (!cur() && S.tab === 'prop' && !(S.pm && S.mode === 'line')) refreshOverview(); }
  } else setSimT();
  const k = camSig(); if (k !== camKey) { camKey = k; invalidate(); }
  if (drawing(now) || now - drawnAt > HEARTBEAT) {
    drawnAt = now; stats.draws++;
    const it = cur();
    selHelper.visible = S.mode !== 'part' && !S.mate && !!it && ownBox(it.id);
    if (ovl.children.length || S.mate) syncOverlays();
    if (S.meas) syncMeasure();
    controls.update(); fitClip();
    if (S.mode === 'part') placeLabels();
    renderer.render(scene, camera);
    camKey = camSig();
  }
  // Page changes made by this frame (labels moved, the time shown) are not new changes.
  if (mo) mo.takeRecords();
  requestAnimationFrame(frame);
}

// Event wiring. main.js calls init() once, in the order the original single file ran these lines.
export function init() {
  try { new ResizeObserver(resize).observe(stage); } catch (_) { window.addEventListener('resize', resize); }
  const mark = () => invalidate();
  // Clicks, keys and the wheel can change the model or the view. Moving the mouse alone does not: a highlight
  // under the cursor or a sketch preview marks the view itself when it changes (see invalidate's callers).
  // A move with a button held is a drag, which moves the view or a part.
  for (const t of ['pointerdown', 'pointerup', 'wheel', 'keydown', 'keyup', 'click', 'dblclick', 'contextmenu', 'drop', 'input', 'change', 'focusin'])
    window.addEventListener(t, mark, { capture: true, passive: true });
  stage.addEventListener('pointermove', e => { if (e.buttons) invalidate(); }, { capture: true, passive: true });
  controls.addEventListener('change', mark);
  controls.addEventListener('start', () => { S.thru = null; }); // turning the view by hand stops following a camera
  tc.addEventListener('change', mark); // the move/rotate gizmo lights the axis under the cursor
  document.addEventListener('visibilitychange', mark);
  // Anything that updates the page (tree, Property Manager) usually changes the model too. The readouts that
  // follow the mouse (coordinates, the cursor shape, a dragged library item), the run time and run-state chip and toasts
  // do not.
  const quiet = new Set(['co', 'simT', 'simS', 'toast', 'ghost', 'dock', 'sbForce']); // the Program dock is outside the 3D view
  const counts = r => {
    for (let n = r.target; n && n !== document.body; n = n.parentNode) if (n.id && quiet.has(n.id)) return false;
    return !(r.type === 'attributes' && r.attributeName === 'class' && r.target === stage);
  };
  try { mo = new MutationObserver(rs => { if (rs.some(counts)) invalidate(); }); mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true }); } catch (_) { mo = null; }
  invalidate();
}
