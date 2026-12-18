// Resize handling and the animation frame: advance the simulation, update overlays, render.
// The viewport renders on demand: while nothing changes it skips the draw, so an idle app costs the GPU
// almost nothing. Anything that can change the picture marks it to draw (see core/redraw.js).
import { S } from '../core/state.js';
import { $, nf } from '../core/util.js';
import { drawing, invalidate } from '../core/redraw.js';
import { cur } from '../document/query.js';
import { advance } from '../document/playback.js';
import { ovl, syncOverlays } from '../ui/mate-manager.js';
import { livePos, repane } from '../ui/properties.js';
import { controls, fitClip } from './camera-controls.js';
import { camera, renderer, scene, selHelper, stage, world } from './scene.js';
import { ownBox } from './selection.js';
import { cadResize, placeLabels } from './cad-view.js';
import { bodyResize } from './body-view.js';

export { invalidate };
export function resize() {
  const w = stage.clientWidth || 800, h = stage.clientHeight || 600;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  cadResize(); bodyResize(); invalidate();
}

// A safety net for changes that come from none of the sources below: draw once every HEARTBEAT ms.
const HEARTBEAT = 2000;
let last = performance.now(), uiT = 0, drawnAt = -1e9, camKey = '', shownT = '';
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
    if (now - uiT > 120) { uiT = now; setSimT(); livePos(); if (!cur() && S.tab === 'prop') { const el = $('#pane table'); if (el) repane(); } }
  } else setSimT();
  const k = camSig(); if (k !== camKey) { camKey = k; invalidate(); }
  if (drawing(now) || now - drawnAt > HEARTBEAT) {
    drawnAt = now; stats.draws++;
    const it = cur();
    selHelper.visible = S.mode !== 'part' && !S.mate && !!it && ownBox(it.id);
    if (ovl.children.length || S.mate) syncOverlays();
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
  // Input anywhere can change the model or the view. Moving the mouse only counts over the graphics area,
  // where it highlights what is under the cursor.
  for (const t of ['pointerdown', 'pointerup', 'wheel', 'keydown', 'keyup', 'click', 'dblclick', 'contextmenu', 'drop', 'input', 'change', 'focusin', 'pointerover', 'pointerout'])
    window.addEventListener(t, mark, { capture: true, passive: true });
  stage.addEventListener('pointermove', mark, { capture: true, passive: true });
  controls.addEventListener('change', mark);
  document.addEventListener('visibilitychange', mark);
  // Anything that updates the page (tree, Property Manager, toasts) usually changes the model too.
  try { mo = new MutationObserver(mark); mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true }); } catch (_) { mo = null; }
  invalidate();
}
