// Resize handling and the animation frame: advance the simulation, update overlays, render.
import { S } from '../core/state.js';
import { $, nf } from '../core/util.js';
import { cur } from '../document/query.js';
import { advance } from '../document/playback.js';
import { ovl, syncOverlays } from '../ui/mate-manager.js';
import { livePos, repane } from '../ui/properties.js';
import { controls, fitClip } from './camera-controls.js';
import { camera, renderer, scene, selHelper, stage, world } from './scene.js';
import { ownBox } from './selection.js';
import { cadResize, placeLabels } from './cad-view.js';
import { bodyResize } from './body-view.js';

export function resize() {
  const w = stage.clientWidth || 800, h = stage.clientHeight || 600;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  cadResize(); bodyResize();
}
let last = performance.now(), uiT = 0;
export function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1); last = now;
  if (S.play) {
    advance(dt * S.rate);
    if (now - uiT > 120) { uiT = now; $('#simT').textContent = nf(world.t, 2) + ' s'; livePos(); if (!cur() && S.tab === 'prop') { const el = $('#pane table'); if (el) repane(); } }
  } else $('#simT').textContent = nf(world.t, 2) + ' s';
  const it = cur();
  selHelper.visible = S.mode !== 'part' && !S.mate && !!it && ownBox(it.id);
  if (ovl.children.length || S.mate) syncOverlays();
  controls.update(); fitClip();
  if (S.mode === 'part') placeLabels();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

// Event wiring. main.js calls init() once, in the order the original single file ran these lines.
export function init() {
  try { new ResizeObserver(resize).observe(stage); } catch (_) { window.addEventListener('resize', resize); }
}
