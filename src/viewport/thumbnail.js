// A small picture of what the viewport shows, for a library entry (as the asset browsers of CAD tools show a
// preview for each part). Iso view fitted to the model, helpers hidden, scaled down into a JPEG data URL.
// Returns '' where the browser can't give one (no WebGL, no 2D canvas, as in the tests).
import { canvas, camera, renderer, scene, selHelper } from './scene.js';
import { controls } from './camera-controls.js';
import { tc } from './selection.js';
import { view } from './views.js';

export function thumbnail(w = 160, h = 120) {
  const keep = { pos: camera.position.clone(), tgt: controls.target.clone(), sel: selHelper.visible, tc: tc.getHelper().visible };
  try {
    view('iso');
    selHelper.visible = false; tc.getHelper().visible = false;
    renderer.render(scene, camera);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext && c.getContext('2d'); if (!g || !canvas.width || !canvas.height) return '';
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    const s = Math.max(w / canvas.width, h / canvas.height), dw = canvas.width * s, dh = canvas.height * s;
    g.drawImage(canvas, (w - dw) / 2, (h - dh) / 2, dw, dh);
    const url = c.toDataURL('image/jpeg', 0.82);
    return /^data:image\/jpeg;base64,/.test(url) ? url : '';
  } catch (_) { return ''; }
  finally {
    camera.position.copy(keep.pos); controls.target.copy(keep.tgt); controls.update();
    selHelper.visible = keep.sel; tc.getHelper().visible = keep.tc;
  }
}
